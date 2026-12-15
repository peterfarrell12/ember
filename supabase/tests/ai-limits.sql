-- Ember AI's limits: use recorded by task and side, a coach's desk counted apart from their own diary, each side's
-- spend for the day, the allowance by plan, what a person reads of their own, an admin's screen and the warning.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/ai-limits.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm = why;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000a101', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000a102', 'person@test.invalid'),
  ('00000000-0000-0000-0000-00000000a103', 'admin@test.invalid');
insert into public.push_subs (user_id, kind, token) values
  ('00000000-0000-0000-0000-00000000a103', 'web', 'https://push.test.invalid/ai-admin');

do $$
declare
  coach constant uuid := '00000000-0000-0000-0000-00000000a101';
  person constant uuid := '00000000-0000-0000-0000-00000000a102';
  adm constant uuid := '00000000-0000-0000-0000-00000000a103';
  d constant date := (now() at time zone 'utc')::date;
  j jsonb; n integer; s numeric;
begin
  -- the recommended figures are there
  j := public.ai_limits_raw();
  if (j -> 'ceiling' ->> 'coach')::numeric <> 30 or (j -> 'ceiling' ->> 'me')::numeric <> 15
     or (j ->> 'diary')::int <> 40 or (j -> 'desk' ->> 'none')::int <> 150 then
    raise exception 'the recommended figures are not the setting: %', j;
  end if;

  -- a coach's request on their desk and one on their own diary are counted apart, and both by task
  perform public.record_ai_use(coach, d, 'client_brief', 'read', 'coach', 100, 50, 0, 0.02);
  perform public.record_ai_use(coach, d, 'client_brief', 'read', 'coach', 100, 50, 0, 0.02);
  perform public.record_ai_use(coach, d, 'parse_text', 'logging', 'me', 100, 50, 0, 0.01);
  if public.ai_calls_side(coach, d, 'coach') <> 2 then raise exception 'desk calls are not 2'; end if;
  if public.ai_calls_side(coach, d, 'me') <> 1 then raise exception 'diary calls are not 1'; end if;
  select calls into n from public.ai_usage where user_id = coach and day = d;
  if n <> 3 then raise exception 'the day''s total is not every call: %', n; end if;
  select calls into n from public.ai_usage_kinds where user_id = coach and day = d and task = 'client_brief';
  if n <> 2 then raise exception 'use by task is not counted: %', n; end if;

  -- a task name or kind that is not a plain word is filed as other, never stored as given
  perform public.record_ai_use(person, d, 'Drop table; --', 'what?', 'me', 1, 1, 0, 0.005);
  if not exists (select 1 from public.ai_usage_kinds where user_id = person and task = 'other' and kind = 'other') then
    raise exception 'an odd task name was not filed as other';
  end if;

  -- each side's spend today; something recorded before this migration counts on the everyday side
  insert into public.ai_usage (user_id, day, calls, cost_usd) values (adm, d, 1, 0.5);
  s := public.ai_spend_side(d, 'coach');
  if s <> 0.04 then raise exception 'coach side spend is %', s; end if;
  s := public.ai_spend_side(d, 'me');
  if s <> 0.515 then raise exception 'everyday side spend is %', s; end if;

  -- someone who does not coach has no desk (-1); a starter kit makes a coach
  if public.ai_desk_of(person) <> -1 then raise exception 'someone who does not coach has a desk'; end if;
  insert into public.coach_starter (coach_id) values (coach);

  -- a request is held against the allowance before it is asked, and given back if nothing was answered
  if not public.ai_claim(person, d, 'me', 3) then raise exception 'the first place was not held'; end if;
  if public.ai_calls_side(person, d, 'me') <> 2 then raise exception 'a held request is not counted'; end if;
  if not public.ai_claim(person, d, 'me', 3) then raise exception 'the last place was not held'; end if;
  if public.ai_claim(person, d, 'me', 3) then raise exception 'a request past the allowance was held'; end if;
  perform public.ai_release(person, d, 'me');
  if public.ai_calls_side(person, d, 'me') <> 2 then raise exception 'a request was not given back'; end if;
  perform public.record_ai_use(person, d, 'parse_text', 'logging', 'me', 1, 1, 0, 0.001, true);
  if public.ai_calls_side(person, d, 'me') <> 2 then raise exception 'a held request was counted twice'; end if;
  if not public.ai_claim(coach, d, 'coach', 3) then raise exception 'a desk request was not held'; end if;
  if public.ai_calls_side(coach, d, 'coach') <> 3 then raise exception 'a desk request was not held on the desk'; end if;
  perform public.ai_release(coach, d, 'coach');

  -- the desk allowance: everyone's figure while plans are off, the plan's once they are on, a broken figure
  -- falls back to the default and never lifts the limit
  if public.ai_desk_of(coach) <> 150 then raise exception 'desk is not 150 with plans off'; end if;
  update public.ember_settings set value = 'true'::jsonb where key = 'coach_limits';
  insert into public.entitlements (user_id, product, source, status, tier)
    values (coach, 'coach', 'stripe', 'active', 'starter');
  if public.ai_desk_of(coach) <> 100 then raise exception 'Starter is not 100: %', public.ai_desk_of(coach); end if;
  update public.ember_settings set value = jsonb_set(value, '{desk,starter}', '"lots"') where key = 'ai_limits';
  if public.ai_desk_of(coach) <> 100 then raise exception 'a broken figure changed the allowance'; end if;
  update public.ember_settings set value = jsonb_set(value, '{desk,starter}', '99999') where key = 'ai_limits';
  if public.ai_desk_of(coach) <> 100 then raise exception 'a figure out of range lifted the allowance'; end if;
  update public.ember_settings set value = jsonb_set(value, '{desk,starter}', '120') where key = 'ai_limits';
  if public.ai_desk_of(coach) <> 120 then raise exception 'a changed figure was not read'; end if;
  -- a plan added as a row needs no release: with no figure of its own it takes everyone's, then its own
  insert into public.ember_plans (tier, name, amount, clients, sort) values ('studio', 'Studio', 49900, null, 4);
  update public.entitlements set tier = 'studio' where user_id = coach and product = 'coach';
  if public.ai_desk_of(coach) <> 150 then raise exception 'a new plan did not take everyone''s figure: %', public.ai_desk_of(coach); end if;
  update public.ember_settings set value = jsonb_set(value, '{desk,studio}', '300') where key = 'ai_limits';
  if public.ai_desk_of(coach) <> 300 then raise exception 'a new plan''s own figure was not read'; end if;
  update public.entitlements set tier = 'starter' where user_id = coach and product = 'coach';

  -- a person reads their own allowance, never anyone else's
  perform pg_temp.as_user(coach::text);
  set local role authenticated;
  j := public.ai_my_allowance();
  if (j -> 'desk' ->> 'used')::int <> 2 or (j -> 'desk' ->> 'of')::int <> 120
     or (j -> 'diary' ->> 'used')::int <> 1 or (j -> 'diary' ->> 'of')::int <> 40 then
    raise exception 'the coach''s own allowance reads wrong: %', j;
  end if;
  if jsonb_array_length(j -> 'month') <> 2 then raise exception 'this month by kind: %', j -> 'month'; end if;
  select count(*) into n from public.ai_usage_kinds;
  if n <> 2 then raise exception 'a person sees % rows of use by kind, not only their own', n; end if;
  if not pg_temp.refused('select public.ai_spend_side(current_date, ''me'')', 'permission denied for function ai_spend_side') then
    raise exception 'a person could read the day''s spend';
  end if;
  if not pg_temp.refused('select public.record_ai_use(auth.uid(), current_date, ''x'', ''x'', ''me'', 0, 0, 0, -5)', 'permission denied for function record_ai_use') then
    raise exception 'a person could record use';
  end if;

  -- only an admin reads the day's figures or changes them
  if not pg_temp.refused('select public.ai_admin_today()', 'not_admin') then raise exception 'a coach read the admin figures'; end if;
  if not pg_temp.refused('select public.ai_admin_set(''{}''::jsonb)', 'not_admin') then raise exception 'a coach set the limits'; end if;
  reset role;
  insert into public.ember_admins (user_id) values (adm);
  perform pg_temp.as_user(adm::text);
  set local role authenticated;
  j := public.ai_admin_today();
  if (j -> 'spend' ->> 'coach')::numeric <> 0.04 or (j -> 'people' ->> 'coach')::int <> 1 then
    raise exception 'the admin''s day reads wrong: %', j;
  end if;
  if jsonb_array_length(j -> 'month') <> 3 then raise exception 'month by task: %', j -> 'month'; end if;
  if j::text ~ 'test\.invalid|00000000-0000' then raise exception 'the admin''s figures name a person'; end if;
  if not pg_temp.refused('select public.ai_admin_set(''[1,2]''::jsonb)', 'bad_limits') then raise exception 'a list was saved as the limits'; end if;
  perform public.ai_admin_set('{"ceiling":{"coach":40,"me":15},"off":{"coach":true,"me":false}}'::jsonb);
  reset role;
  if (public.ai_limits_raw() -> 'off' ->> 'coach') <> 'true' then raise exception 'the off switch did not save'; end if;

  -- the warning: once a day a side, a notification to each admin with no person in it
  perform public.ai_warn(d, 'coach', 0.8);
  perform public.ai_warn(d, 'coach', 0.85);
  select count(*) into n from public.ai_warnings where day = d and side = 'coach';
  if n <> 1 then raise exception 'the warning was kept % times', n; end if;
  select count(*) into n from public.push_queue where user_id = adm and kind = 'aiwarn';
  if n <> 1 then raise exception 'the admin was pushed % times', n; end if;
  if exists (select 1 from public.push_queue where kind = 'aiwarn' and user_id <> adm) then
    raise exception 'someone who is not an admin was told';
  end if;
  perform public.ai_warn(d, 'nobody', 0.8);
  if exists (select 1 from public.ai_warnings where side not in ('coach', 'me')) then raise exception 'a made-up side was kept'; end if;
end $$;

select 'all checks passed';
rollback;
