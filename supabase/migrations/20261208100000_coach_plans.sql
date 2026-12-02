-- Coach plans: Starter, Pro and Unlimited, the client limit each one sets, and Premium included for a coach's
-- clients (owner's decision, 2 December 2026).
--
--   Starter    5 clients        Pro    50 clients        Unlimited    no limit
--
-- A client counts while their link is invited, active or paused; an ended client does not, and sample
-- clients are not links at all. The limit is checked here, on the server, when an invitation is made and
-- when one is accepted, so the app cannot get round it. Nothing is ever taken away: a coach over their
-- limit (after moving to a smaller plan) keeps every client and only cannot add another.
--
-- A plan is a row of `entitlements` with product 'coach' and a tier. It is written by the `pay` function on
-- the word of Stripe (source 'stripe'), or by the owner for a pilot coach (source 'gift'). The app can read
-- its own row and cannot write any.
--
-- Limits apply only once the owner switches them on (ember_settings 'coach_limits'), after Stripe is live:
-- until then every coach keeps working as before, with no limit.
--
-- A payment that fails leaves the plan 'late'. For 14 days nothing changes; after that the coach can still
-- read everything and message clients, but cannot invite anyone or send new plans or library items.

alter table public.entitlements
  add column tier text check (tier is null or tier in ('starter', 'pro', 'unlimited')),
  add column trial boolean not null default false,
  add column late_since timestamptz;
alter table public.entitlements drop constraint entitlements_source_check;
alter table public.entitlements add constraint entitlements_source_check
  check (source in ('stripe', 'apple', 'google', 'gift'));
grant select (tier, trial, late_since) on public.entitlements to authenticated;

-- when a plan first went late, so the 14 days of grace count from then
create function public.entitlements_late() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  if new.status = 'late' then
    new.late_since := case when tg_op = 'UPDATE' and old.status = 'late' then coalesce(old.late_since, now()) else now() end;
  else
    new.late_since := null;
  end if;
  return new;
end;
$$;
create trigger entitlements_late before insert or update on public.entitlements
  for each row execute function public.entitlements_late();

-- Settings only the owner changes, in the SQL editor. Nobody reads them through the API.
create table public.ember_settings (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.ember_settings enable row level security;
revoke all on public.ember_settings from anon, authenticated;
insert into public.ember_settings (key, value) values ('coach_limits', 'false'::jsonb);

-- Pilot coaches, and the founding price they keep for a year (owner's decision). The owner adds a row; the
-- `pay` function reads it when the coach subscribes. Nobody reads it through the API.
create table public.coach_founding (
  coach_id uuid primary key references auth.users on delete cascade,
  until    timestamptz not null default now() + interval '1 year',
  note     text not null default '' check (char_length(note) <= 200),
  added_at timestamptz not null default now()
);
alter table public.coach_founding enable row level security;
revoke all on public.coach_founding from anon, authenticated;

-- The plan a coach is on, as it stands for limits. 'none' when they have none or it has run out.
create function public.coach_plan_now(p_coach uuid) returns jsonb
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
      'grace_until', case when e.status = 'late' then e.late_since + interval '14 days' end,
      'live', e.tier is not null and (
        (e.status in ('active', 'cancelling') and (e.source <> 'gift' or e.period_end is null or e.period_end > now()))
        or (e.status = 'late' and e.late_since + interval '14 days' > now())
      )
    )
    from public.entitlements e
    where e.user_id = p_coach and e.product = 'coach'
  ), jsonb_build_object('tier', null, 'live', false));
$$;
revoke all on function public.coach_plan_now(uuid) from public, anon, authenticated;

create function public.coach_limits_on() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.ember_settings s where s.key = 'coach_limits'), false);
$$;
revoke all on function public.coach_limits_on() from public, anon, authenticated;

-- How many clients a coach may have: null for no limit. Keep these figures the same as PLANS in
-- web/src/app/plans.js (a unit test reads both).
create function public.coach_client_limit(p_coach uuid) returns integer
  language plpgsql stable security definer set search_path = ''
as $$
declare
  p jsonb;
begin
  if not public.coach_limits_on() then return null; end if;
  p := public.coach_plan_now(p_coach);
  if not coalesce((p ->> 'live')::boolean, false) then return 0; end if;
  return case p ->> 'tier' when 'starter' then 5 when 'pro' then 50 else null end;
end;
$$;
revoke all on function public.coach_client_limit(uuid) from public, anon, authenticated;

create function public.coach_clients_used(p_coach uuid) returns integer
  language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.coach_links l
   where l.coach_id = p_coach and l.status in ('invited', 'active', 'paused');
$$;
revoke all on function public.coach_clients_used(uuid) from public, anon, authenticated;

-- May this coach set up something new for clients (a plan, a library item)? Messages are never stopped.
create function public.coach_may_send(p_coach uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select not public.coach_limits_on() or coalesce((public.coach_plan_now(p_coach) ->> 'live')::boolean, false);
$$;
revoke all on function public.coach_may_send(uuid) from public, anon, authenticated;

-- What the signed-in person's plan is, for the app to show: their own coach plan with its limit and count,
-- and whether they have Premium (their own, as a coach, or through their coach).
create function public.my_plan() returns jsonb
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
       or (e.status = 'late' and e.late_since + interval '14 days' > now()))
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
    'limits', public.coach_limits_on(),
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
revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;

-- ---------- the limit, where clients are added ----------

create or replace function public.coach_invite(p_coach_name text, p_client_name text, p_email text default null)
  returns table (id uuid, code text)
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  lim integer;
  new_id uuid;
  new_code text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if (select count(*) from public.coach_links l where l.coach_id = me and l.status <> 'ended') >= 300 then
    raise exception 'too_many_clients';
  end if;
  lim := public.coach_client_limit(me);
  if lim is not null and public.coach_clients_used(me) >= lim then
    raise exception 'plan_limit';
  end if;
  for attempt in 1..8 loop
    new_code := public.new_coach_code();
    begin
      insert into public.coach_links (coach_id, code, coach_name, client_name, email)
        values (me, new_code, btrim(p_coach_name), left(btrim(coalesce(p_client_name, '')), 40), nullif(lower(btrim(coalesce(p_email, ''))), ''))
        returning coach_links.id into new_id;
      exit;
    exception when unique_violation then
      new_id := null;
    end;
  end loop;
  if new_id is null then raise exception 'no_code'; end if;
  return query select new_id, new_code;
end;
$$;

-- Accepting: the invitation already counted, so this only refuses when the coach has since moved to a plan
-- too small for the clients they already have.
create or replace function public.coach_accept(p_code text, p_name text, p_share jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  found public.coach_links;
  lim integer;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into found from public.coach_links l where l.code = upper(btrim(p_code)) and l.status = 'invited' for update;
  if found.id is null then raise exception 'not_found'; end if;
  if found.coach_id = me then raise exception 'own_invite'; end if;
  if exists (select 1 from public.coach_links l where l.client_id = me and l.status in ('active', 'paused')) then
    raise exception 'already_coached';
  end if;
  lim := public.coach_client_limit(found.coach_id);
  if lim is not null and (
    select count(*) from public.coach_links l
     where l.coach_id = found.coach_id and l.status in ('active', 'paused')
  ) >= lim then
    raise exception 'coach_full';
  end if;
  update public.coach_links l set
    client_id = me, status = 'active', accepted_at = now(),
    client_name = left(coalesce(nullif(btrim(p_name), ''), l.client_name, ''), 40),
    share = public.coach_share_clean(coalesce(p_share, '{}'::jsonb))
    where l.id = found.id;
  insert into public.coach_assign (link_id) values (found.id) on conflict do nothing;
  return found.id;
end;
$$;

-- Sending something new waits on a live plan once limits are on. Reading and messages are never stopped.
create or replace function public.coach_assign_put(p_link uuid, p_part text, p_val jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  merged jsonb;
begin
  if p_part !~ '^[a-z]{1,12}$' then raise exception 'not_allowed'; end if;
  if not exists (select 1 from public.coach_links l where l.id = p_link and l.coach_id = me and l.status in ('active', 'paused')) then
    raise exception 'not_found';
  end if;
  if not public.coach_may_send(me) then raise exception 'plan_lapsed'; end if;
  select coalesce((select a.data from public.coach_assign a where a.link_id = p_link), '{}'::jsonb)
    || jsonb_build_object(p_part, coalesce(p_val, '{}'::jsonb) || jsonb_build_object('v', floor(extract(epoch from clock_timestamp()) * 1000)::bigint))
    into merged;
  if octet_length(merged::text) > 600000 then raise exception 'too_large'; end if;
  insert into public.coach_assign (link_id, data, updated_at) values (p_link, merged, now())
    on conflict (link_id) do update set data = excluded.data, updated_at = now();
end;
$$;

create or replace function public.coach_item_send(p_item uuid, p_links uuid[]) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  n integer;
begin
  if not exists (select 1 from public.coach_items i where i.id = p_item and i.coach_id = me) then
    raise exception 'not_found';
  end if;
  if not public.coach_may_send(me) then raise exception 'plan_lapsed'; end if;
  insert into public.coach_item_sends (item_id, link_id, direct)
    select p_item, l.id, true from public.coach_links l
     where l.id = any (p_links) and l.coach_id = me and l.client_id is not null
    on conflict (item_id, link_id) do update set direct = true;
  get diagnostics n = row_count;
  return n;
end;
$$;
