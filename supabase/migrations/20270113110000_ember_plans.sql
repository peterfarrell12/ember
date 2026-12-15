-- Ember's own plans, their figures in one place (build thread 5, "Stripe plans in test mode: the plan",
-- owner's approval 15 December 2026: https://claude.ai/artifact/7RdbRVto4fo5R3CnLJux3y).
--
-- Until now the tiers, their client limits, the free fortnight and the fortnight of grace were written into
-- functions here, into the `pay` function and into the app. They move to one table and two settings, so the
-- pricing decision is a change of figures: update a row (docs/PLANS.md has the statements), run
-- supabase/functions/pay/setup-prices.mjs once, and nothing else.
--
--   ember_plans           a row a tier: its key, name, monthly price before VAT, client limit, order, on sale
--   coach_trial_days      ember_settings: the free days a coach's first plan starts with
--   coach_grace_days      ember_settings: the days a failed payment changes nothing
--   plan_sales            ember_settings: 'off', 'testers' or 'on'. Who is offered a plan to buy at all.
--   ember_plan_testers    the accounts offered one while plan_sales is 'testers'
--
-- The price a person is charged is still Stripe's own, found by the tier's lookup key; the amount here is what
-- the price script makes at Stripe, and what the app says before Stripe has answered.
--
-- Nobody reads these tables through the API. The app is told the tiers by plan_facts() (names, limits and
-- prices: nothing about any person) and where it stands by my_plan().
--
-- Also here: a coach whose own plan payment fails is sent one push, of a kind of its own ('plan'), that says
-- no figure, no plan and no date. The line on Coach Command and the bell row are the app's (08o-pay.js).

create table public.ember_plans (
  tier       text primary key check (tier ~ '^[a-z][a-z0-9]{1,23}$'),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  amount     integer not null check (amount between 100 and 10000000),  -- a month, smallest unit, before VAT
  currency   text not null default 'eur' check (currency ~ '^[a-z]{3}$'),
  clients    integer check (clients is null or clients between 1 and 100000),  -- null: no limit
  sort       integer not null default 0,
  on_sale    boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.ember_plans enable row level security;
revoke all on public.ember_plans from anon, authenticated;

-- the owner's figures of 2 December 2026
insert into public.ember_plans (tier, name, amount, clients, sort) values
  ('starter', 'Starter', 2999, 5, 1),
  ('pro', 'Pro', 9900, 50, 2),
  ('unlimited', 'Unlimited', 29900, null, 3);

insert into public.ember_settings (key, value) values
  ('coach_trial_days', '14'::jsonb),
  ('coach_grace_days', '14'::jsonb),
  ('plan_sales', '"testers"'::jsonb)
on conflict (key) do nothing;

-- Accounts offered a plan while plan_sales is 'testers'. The owner adds a row in the SQL editor.
create table public.ember_plan_testers (
  user_id  uuid primary key references auth.users on delete cascade,
  note     text not null default '' check (char_length(note) <= 200),
  added_at timestamptz not null default now()
);
alter table public.ember_plan_testers enable row level security;
revoke all on public.ember_plan_testers from anon, authenticated;

-- a plan's tier is any tier in the table, so a tier added, renamed or retired needs no migration. A tier
-- somebody is on cannot be deleted: take it off sale instead.
alter table public.entitlements drop constraint if exists entitlements_tier_check;
alter table public.entitlements add constraint entitlements_tier_fkey
  foreign key (tier) references public.ember_plans (tier) on update cascade;

-- When a plan went late is kept from the first failure, as before; and the owner (nobody else can write this
-- table) may now set it by hand, which is how the days of grace are tried without waiting for them.
create or replace function public.entitlements_late() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.status = 'late' then
    new.late_since := case when tg_op = 'UPDATE' and old.status = 'late'
                           then coalesce(new.late_since, old.late_since, now()) else now() end;
  else
    new.late_since := null;
  end if;
  return new;
end;
$$;

-- ---------- the settings, read ----------
create function public.ember_setting_days(p_key text, p_default integer) returns integer
  language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case when jsonb_typeof(s.value) = 'number' and (s.value #>> '{}')::numeric between 0 and 365
                then (s.value #>> '{}')::numeric::integer end
      from public.ember_settings s where s.key = p_key
  ), p_default);
$$;
revoke all on function public.ember_setting_days(text, integer) from public, anon, authenticated;

create function public.plan_grace() returns interval
  language sql stable security definer set search_path = ''
as $$
  select make_interval(days => public.ember_setting_days('coach_grace_days', 14));
$$;
revoke all on function public.plan_grace() from public, anon, authenticated;

-- Is this person offered a plan to buy? What they already pay for is never hidden by this.
create function public.plan_sales_for(p_user uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select case coalesce((select s.value #>> '{}' from public.ember_settings s where s.key = 'plan_sales'), 'off')
    when 'on' then true
    when 'testers' then exists (select 1 from public.ember_plan_testers t where t.user_id = p_user)
    else false end;
$$;
revoke all on function public.plan_sales_for(uuid) from public, anon, authenticated;
grant execute on function public.plan_sales_for(uuid) to service_role;

-- Do the limits apply to this coach? Only once the owner has switched them on, and then only to someone who
-- can choose a plan or already has one: while plans are shown to testers alone, nobody else can be held to a
-- limit they have no way to lift.
create function public.coach_limits_for(p_coach uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select public.coach_limits_on()
     and (public.plan_sales_for(p_coach)
          or exists (select 1 from public.entitlements e where e.user_id = p_coach and e.product = 'coach'));
$$;
revoke all on function public.coach_limits_for(uuid) from public, anon, authenticated;
grant execute on function public.coach_limits_for(uuid) to service_role;

-- The tiers on sale and the two lengths, for anyone: what a pricing page would say, and nothing about a person.
create function public.plan_facts() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'trial_days', public.ember_setting_days('coach_trial_days', 14),
    'grace_days', public.ember_setting_days('coach_grace_days', 14),
    'tiers', coalesce((
      select jsonb_agg(jsonb_build_object('tier', p.tier, 'name', p.name, 'amount', p.amount,
                                          'currency', p.currency, 'clients', p.clients, 'on_sale', p.on_sale)
                       order by p.sort, p.amount)
        from public.ember_plans p
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.plan_facts() from public;
grant execute on function public.plan_facts() to anon, authenticated, service_role;

-- ---------- the plan a coach is on, with the grace read from the setting ----------
create or replace function public.coach_plan_now(p_coach uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'tier', e.tier,
      'status', e.status,
      'source', e.source,
      'trial', e.trial,
      'period_end', e.period_end,
      'late_since', e.late_since,
      'grace_until', case when e.status = 'late' then e.late_since + public.plan_grace() end,
      'live', e.tier is not null and (
        (e.status in ('active', 'cancelling') and (e.source <> 'gift' or e.period_end is null or e.period_end > now()))
        or (e.status = 'late' and e.late_since + public.plan_grace() > now())
      )
    )
    from public.entitlements e
    where e.user_id = p_coach and e.product = 'coach'
  ), jsonb_build_object('tier', null, 'live', false));
$$;

-- How many clients a coach may have: null for no limit. The figure is the tier's row.
create or replace function public.coach_client_limit(p_coach uuid) returns integer
  language plpgsql stable security definer set search_path = ''
as $$
declare
  p jsonb;
begin
  if not public.coach_limits_for(p_coach) then return null; end if;
  p := public.coach_plan_now(p_coach);
  if not coalesce((p ->> 'live')::boolean, false) then return 0; end if;
  return (select t.clients from public.ember_plans t where t.tier = p ->> 'tier');
end;
$$;

create or replace function public.my_plan() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  coach_plan jsonb;
  own_plus boolean;
  via_coach boolean;
  after_end timestamptz;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  coach_plan := public.coach_plan_now(me);
  select exists (
    select 1 from public.entitlements e
     where e.user_id = me and e.product = 'plus' and (e.status in ('active', 'cancelling')
       or (e.status = 'late' and e.late_since + public.plan_grace() > now()))
  ) into own_plus;
  -- a client of a coach whose plan is live
  select exists (
    select 1 from public.coach_links l
     where l.client_id = me and l.status in ('active', 'paused')
       and coalesce((public.coach_plan_now(l.coach_id) ->> 'live')::boolean, false)
  ) into via_coach;
  -- coaching ended in the last 14 days: Premium carries on until 14 days after
  if not via_coach then
    select max(l.ended_at) + interval '14 days' into after_end from public.coach_links l
     where l.client_id = me and l.status = 'ended' and l.ended_at > now() - interval '14 days'
       and coalesce((public.coach_plan_now(l.coach_id) ->> 'live')::boolean, false);
  end if;
  return jsonb_build_object(
    'limits', public.coach_limits_for(me),
    'sales', public.plan_sales_for(me),
    'coach', coach_plan || jsonb_build_object(
      'limit', public.coach_client_limit(me),
      'used', public.coach_clients_used(me),
      'founding', exists (select 1 from public.coach_founding f where f.coach_id = me and f.until > now())
    ),
    'premium', coalesce((coach_plan ->> 'live')::boolean, false) or own_plus or via_coach or after_end is not null,
    'premium_via', case
      when coalesce((coach_plan ->> 'live')::boolean, false) then 'coach_plan'
      when via_coach then 'coach'
      when after_end is not null then 'coach_ended'
      when own_plus then 'own'
      else null end,
    'premium_until', after_end,
    'own_plus', own_plus
  );
end;
$$;

create or replace function public.coach_may_send(p_coach uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select not public.coach_limits_for(p_coach) or coalesce((public.coach_plan_now(p_coach) ->> 'live')::boolean, false);
$$;

-- ---------- a coach's own plan payment fails: one push, with no figure ----------
-- one more kind of notification. The app's lists (push.js) must match
create or replace function public.push_kinds() returns text[]
  language sql immutable set search_path = ''
as $$
  select array['msg', 'checkin', 'cklate', 'call', 'callsoon', 'lead', 'joined', 'pay', 'later', 'alert', 'ckdue',
               'challenge', 'aiwarn', 'plan'];
$$;

-- Once for each time a plan goes late (the key carries the day it did), to the coach whose plan it is.
create function public.push_on_plan_late() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.product <> 'coach' or new.source <> 'stripe' or new.status <> 'late' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'late' then return new; end if;
  perform public.push_add(new.user_id, 'plan',
                          'plan:late:' || to_char(coalesce(new.late_since, now()) at time zone 'utc', 'YYYYMMDD'),
                          'Ember', 'A payment for your plan did not go through', 'plan', 'plan');
  return new;
exception when others then
  raise warning 'push_on_plan_late: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_plan_late after insert or update of status on public.entitlements
  for each row execute function public.push_on_plan_late();
