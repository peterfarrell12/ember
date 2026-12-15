-- Ember's plans from one place: the tiers' rows set the client limit, the settings set the grace, who is
-- offered a plan follows plan_sales, and a coach's failed plan payment queues one push with no figure in it.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/ember-plans.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e00c1', 'plancoach@test.invalid'),
  ('00000000-0000-0000-0000-0000000e00c2', 'planother@test.invalid');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
-- the plan as the pay function writes it, on Stripe's word
create function pg_temp.plan(p uuid, p_tier text, p_status text) returns void language sql as $$
  insert into public.entitlements (user_id, product, source, status, tier, stripe_subscription)
    values (p, 'coach', 'stripe', p_status, p_tier, 'sub_' || p_tier)
  on conflict (user_id, product) do update set status = excluded.status, tier = excluded.tier, source = 'stripe';
$$;

do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000e00c1';
  other uuid := '00000000-0000-0000-0000-0000000e00c2';
  f jsonb;
  p jsonb;
  n integer;
  q public.push_queue;
  failed boolean;
begin
  -- nobody reads the tables through the API; anyone may read the facts, which hold no person
  if has_table_privilege('authenticated', 'public.ember_plans', 'select')
     or has_table_privilege('anon', 'public.ember_plans', 'select')
     or has_table_privilege('authenticated', 'public.ember_plan_testers', 'select')
     or has_table_privilege('authenticated', 'public.ember_settings', 'select')
     or has_function_privilege('authenticated', 'public.plan_sales_for(uuid)', 'execute')
     or not has_function_privilege('anon', 'public.plan_facts()', 'execute')
     or not has_function_privilege('service_role', 'public.plan_sales_for(uuid)', 'execute') then
    raise exception 'the plan tables or functions are open to the wrong people';
  end if;

  -- the starting figures are the owner's of 2 December 2026
  f := public.plan_facts();
  if (f ->> 'trial_days')::int <> 14 or (f ->> 'grace_days')::int <> 14 then raise exception 'the lengths are %', f; end if;
  if (select jsonb_agg(t -> 'tier') from jsonb_array_elements(f -> 'tiers') t) <> '["starter", "pro", "unlimited"]'::jsonb then
    raise exception 'the tiers are %', f -> 'tiers';
  end if;
  if f #>> '{tiers,0,amount}' <> '2999' or f #>> '{tiers,1,clients}' <> '50' or f #> '{tiers,2,clients}' <> 'null'::jsonb then
    raise exception 'the figures are %', f -> 'tiers';
  end if;

  -- who is offered a plan: testers only to begin with, then nobody, then everybody
  if public.plan_sales_for(coach) then raise exception 'a plan was offered to someone who is not a tester'; end if;
  insert into public.ember_plan_testers (user_id, note) values (coach, 'test');
  if not public.plan_sales_for(coach) or public.plan_sales_for(other) then raise exception 'testers are not told apart'; end if;
  update public.ember_settings set value = '"off"' where key = 'plan_sales';
  if public.plan_sales_for(coach) then raise exception 'off still sells'; end if;
  update public.ember_settings set value = '"on"' where key = 'plan_sales';
  if not public.plan_sales_for(other) then raise exception 'on does not sell'; end if;
  update public.ember_settings set value = '"testers"' where key = 'plan_sales';
  perform pg_temp.as_user(coach);
  if not (public.my_plan() ->> 'sales')::boolean then raise exception 'my_plan does not say a tester is offered plans'; end if;
  perform pg_temp.as_user(other);
  if (public.my_plan() ->> 'sales')::boolean then raise exception 'my_plan offers plans to anyone'; end if;

  -- the client limit is the tier's row
  update public.ember_settings set value = 'true' where key = 'coach_limits';
  perform pg_temp.plan(coach, 'starter', 'active');
  if public.coach_client_limit(coach) <> 5 then raise exception 'starter allows %', public.coach_client_limit(coach); end if;
  -- while plans are shown to testers alone, the limits hold nobody who cannot choose one
  if public.coach_client_limit(other) is not null or not public.coach_may_send(other) then
    raise exception 'someone who cannot choose a plan is held to a limit';
  end if;
  perform pg_temp.as_user(other);
  if (public.my_plan() ->> 'limits')::boolean then raise exception 'my_plan tells them limits are on'; end if;
  update public.ember_settings set value = '"on"' where key = 'plan_sales';
  if public.coach_client_limit(other) <> 0 or public.coach_may_send(other) then
    raise exception 'on sale to everyone, someone with no plan is not held to the limit';
  end if;
  update public.ember_settings set value = '"testers"' where key = 'plan_sales';
  perform pg_temp.plan(coach, 'unlimited', 'active');
  if public.coach_client_limit(coach) is not null then raise exception 'unlimited has a limit'; end if;
  perform pg_temp.plan(coach, 'pro', 'active');
  if public.coach_client_limit(coach) <> 50 then raise exception 'pro allows %', public.coach_client_limit(coach); end if;
  -- a pricing decision is a change of figures: the row changes and the limit follows, with no code
  update public.ember_plans set clients = 30, amount = 7900 where tier = 'pro';
  if public.coach_client_limit(coach) <> 30 then raise exception 'the limit did not follow the row'; end if;
  perform pg_temp.as_user(coach);
  if (public.my_plan() #>> '{coach,limit}')::int <> 30 then raise exception 'my_plan did not follow the row'; end if;
  -- a new tier needs no migration, and a tier somebody is on cannot be deleted, only taken off sale or renamed
  insert into public.ember_plans (tier, name, amount, clients, sort) values ('studio', 'Studio', 14900, 120, 4);
  perform pg_temp.plan(coach, 'studio', 'active');
  if public.coach_client_limit(coach) <> 120 then raise exception 'a new tier has no limit of its own'; end if;
  failed := false;
  begin
    delete from public.ember_plans where tier = 'studio';
  exception when foreign_key_violation then failed := true;
  end;
  if not failed then raise exception 'a tier in use was deleted'; end if;
  failed := false;
  begin
    perform pg_temp.plan(other, 'gold', 'active');
  exception when foreign_key_violation then failed := true;
  end;
  if not failed then raise exception 'a tier that does not exist was written'; end if;
  update public.ember_plans set tier = 'team' where tier = 'studio';
  if (select e.tier from public.entitlements e where e.user_id = coach) <> 'team' then raise exception 'a renamed tier left its coach behind'; end if;
  update public.ember_plans set on_sale = false where tier = 'team';
  if public.coach_client_limit(coach) <> 120 then raise exception 'a tier off sale lost its limit'; end if;
  if (select (t ->> 'on_sale')::boolean from jsonb_array_elements(public.plan_facts() -> 'tiers') t where t ->> 'tier' = 'team') then
    raise exception 'off sale is not said';
  end if;

  -- a failed payment: nothing changes for the days of grace, then inviting and sending wait
  insert into public.push_subs (user_id, kind, token) values (coach, 'web', 'https://push.example/plan-test-device');
  perform pg_temp.plan(coach, 'team', 'late');
  p := public.coach_plan_now(coach);
  if not (p ->> 'live')::boolean then raise exception 'late took the plan away at once'; end if;
  if (p ->> 'grace_until')::timestamptz - (p ->> 'late_since')::timestamptz <> interval '14 days' then
    raise exception 'the grace is %', (p ->> 'grace_until')::timestamptz - (p ->> 'late_since')::timestamptz;
  end if;
  if not public.coach_may_send(coach) then raise exception 'a late plan cannot send within the grace'; end if;
  -- the setting is the grace
  update public.ember_settings set value = '7' where key = 'coach_grace_days';
  p := public.coach_plan_now(coach);
  if (p ->> 'grace_until')::timestamptz - (p ->> 'late_since')::timestamptz <> interval '7 days' then
    raise exception 'the grace did not follow the setting';
  end if;
  update public.ember_settings set value = '14' where key = 'coach_grace_days';
  -- the owner moves the date back to try the lapse; the pay function writing the row again does not move it
  update public.entitlements set late_since = now() - interval '15 days' where user_id = coach;
  perform pg_temp.plan(coach, 'team', 'late');
  if (select e.late_since from public.entitlements e where e.user_id = coach) > now() - interval '14 days' then
    raise exception 'the day a plan went late moved';
  end if;
  if (public.coach_plan_now(coach) ->> 'live')::boolean then raise exception 'a plan 15 days late is still live'; end if;
  if public.coach_client_limit(coach) <> 0 or public.coach_may_send(coach) then
    raise exception 'a lapsed plan can still invite or send';
  end if;
  perform pg_temp.as_user(coach);
  failed := false;
  begin
    perform public.coach_invite('Dara Coach', 'Someone New', null);
  exception when others then failed := sqlerrm = 'plan_limit';
  end;
  if not failed then raise exception 'a lapsed plan invited someone'; end if;

  -- the push: once for that failure, of its own kind, and nothing in it but that a payment failed
  select count(*) into n from public.push_queue x where x.user_id = coach and x.kind = 'plan';
  if n <> 1 then raise exception '% plan notifications for one failure', n; end if;
  select * into q from public.push_queue x where x.user_id = coach and x.kind = 'plan';
  if q.title <> 'Ember' or q.body <> 'A payment for your plan did not go through' or q.url <> 'plan' then
    raise exception 'the notification says "%" / "%" / %', q.title, q.body, q.url;
  end if;
  if q.body ~ '[0-9€£$]' or q.body ~* 'team|studio|pro|starter' then raise exception 'a figure or a plan is named: %', q.body; end if;
  if not ('plan' = any (public.push_kinds())) then raise exception 'the kind is missing'; end if;
  -- paid, then failing again another day, is a new failure; a gift ending and Premium are never pushed this way
  perform pg_temp.plan(coach, 'team', 'active');
  if (select e.late_since from public.entitlements e where e.user_id = coach) is not null then raise exception 'paid kept the late date'; end if;
  insert into public.push_subs (user_id, kind, token) values (other, 'web', 'https://push.example/plan-test-other');
  insert into public.entitlements (user_id, product, source, status, tier) values (other, 'coach', 'gift', 'late', 'pro');
  insert into public.entitlements (user_id, product, source, status) values (other, 'plus', 'stripe', 'late');
  if exists (select 1 from public.push_queue x where x.user_id = other) then raise exception 'a gift or Premium was pushed as a plan'; end if;
  -- a coach who turned the kind off is sent nothing
  perform pg_temp.as_user(coach);
  delete from public.push_queue x where x.user_id = coach;
  insert into public.push_prefs (user_id, kinds) values (coach, '{"plan": "off"}')
    on conflict (user_id) do update set kinds = excluded.kinds;
  update public.entitlements set status = 'late' where user_id = coach and product = 'coach';
  if exists (select 1 from public.push_queue x where x.user_id = coach) then raise exception 'Off was not respected'; end if;

  raise notice 'all checks passed';
end;
$$;
rollback;
