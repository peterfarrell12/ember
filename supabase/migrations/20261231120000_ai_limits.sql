-- Ember AI's limits by side, a coach's desk allowance, use by kind, an Ember admin's screen and the 80% warning.
-- The owner's approval, 15 December 2026, of "Ember AI allowances and limits: the plan"
-- (https://claude.ai/artifact/Wz5UwAM8vZad1vHDifH41R), all ten figures as recommended.
--
--   - Two sides, each with its own day's ceiling in US dollars: `coach` (the tasks marked feature "coach") and
--     `me` (everything else). A busy coach morning can no longer switch off a client's food photo.
--   - A coach's desk allowance a day, counted apart from the 40 of their own diary (ai_usage.desk_calls).
--   - Use recorded by task and kind, never a word of what was asked or answered (ai_usage_kinds).
--   - Every figure is one setting, `ai_limits` in ember_settings, changed by an Ember admin without a release.
--     The server function cleans it (supabase/functions/_shared/ai-limits.js) so a bad value never lifts a limit.
--   - An Ember admin is told once a day per side at 80% of its ceiling (a bell row and a push, no person in it).
--   - A setter's or closer's allowance of their own: ai_seat_of() says who has a seat. It answers nothing until
--     the Sales area records seats, and that thread replaces it.

alter table public.ai_usage add column desk_calls integer not null default 0;

create table public.ai_usage_kinds (
  user_id  uuid not null references auth.users on delete cascade,
  day      date not null,
  task     text not null check (task ~ '^[a-z_]{1,40}$'),
  kind     text not null default 'other' check (kind ~ '^[a-z-]{1,20}$'),
  side     text not null check (side in ('coach', 'me')),
  calls    integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  primary key (user_id, day, task)
);
create index ai_usage_kinds_day on public.ai_usage_kinds (day, side);
alter table public.ai_usage_kinds enable row level security;
create policy "read own use by kind" on public.ai_usage_kinds
  for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.ai_usage_kinds from anon, authenticated;
grant select on public.ai_usage_kinds to authenticated;

-- the figures, as recommended; an Ember admin changes them from the app
insert into public.ember_settings (key, value) values ('ai_limits', '{
  "ceiling": { "coach": 30, "me": 15 },
  "diary": 40,
  "desk": { "none": 150, "starter": 100, "pro": 150, "unlimited": 250 },
  "seat": 40,
  "warn": 0.8,
  "off": { "coach": false, "me": false }
}'::jsonb) on conflict (key) do nothing;

-- the setting as stored, for the server function, which cleans it
create function public.ai_limits_raw() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.value from public.ember_settings s where s.key = 'ai_limits'), '{}'::jsonb);
$$;

-- a whole number from the setting, or its default when missing or out of range (never "no limit")
create function public.ai_lim_int(p jsonb, p_dflt integer) returns integer
  language plpgsql immutable set search_path = ''
as $$
declare n numeric;
begin
  if p is null or jsonb_typeof(p) <> 'number' then return p_dflt; end if;
  n := (p #>> '{}')::numeric;
  if n < 0 or n > 2000 then return p_dflt; end if;
  return round(n)::integer;
end;
$$;

-- Who has a seat on someone else's sales team: 'setter', 'closer' or null. Nobody yet: the Sales area's
-- seats replace this function (keep its name and shape).
create function public.ai_seat_of(p_user uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select null::text;
$$;

-- Someone who coaches: they have a page, a starter kit, a client or an invitation, a place in a team, or a plan.
-- Only they have a desk allowance; anyone else's coach-side request counts on their own diary's.
create function public.ai_is_coach(p_user uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.coach_pages x where x.coach_id = p_user)
      or exists (select 1 from public.coach_starter x where x.coach_id = p_user)
      or exists (select 1 from public.coach_links x where x.coach_id = p_user)
      or exists (select 1 from public.coach_team_members x where x.coach_id = p_user)
      or coalesce(public.coach_plan_now(p_user) ->> 'tier', '') <> '';
$$;

-- A person's desk allowance a day: a seat's figure, else their plan's once plans are on, else the figure for
-- every coach; -1 for someone who does not coach (their coach-side requests count on their own diary).
-- Keep in step with deskAllowance in ai-limits.js.
create function public.ai_desk_of(p_user uuid) returns integer
  language plpgsql stable security definer set search_path = ''
as $$
declare
  v jsonb := public.ai_limits_raw();
  tier text;
begin
  if public.ai_seat_of(p_user) is not null then return public.ai_lim_int(v -> 'seat', 40); end if;
  if not public.ai_is_coach(p_user) then return -1; end if;
  if public.coach_limits_on() then
    tier := public.coach_plan_now(p_user) ->> 'tier';
  end if;
  return case coalesce(tier, 'none')
    when 'starter' then public.ai_lim_int(v -> 'desk' -> 'starter', 100)
    when 'pro' then public.ai_lim_int(v -> 'desk' -> 'pro', 150)
    when 'unlimited' then public.ai_lim_int(v -> 'desk' -> 'unlimited', 250)
    else public.ai_lim_int(v -> 'desk' -> 'none', 150) end;
end;
$$;

-- Hold one request against a person's allowance before Ember AI is asked, in one statement, so requests sent at
-- the same moment cannot all pass the last place: true when it was held. The row is locked while it is counted.
create function public.ai_claim(p_user uuid, p_day date, p_side text, p_max integer) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  side text := case when p_side = 'coach' then 'coach' else 'me' end;
  u public.ai_usage;
begin
  insert into public.ai_usage (user_id, day) values (p_user, p_day) on conflict (user_id, day) do nothing;
  select * into u from public.ai_usage x where x.user_id = p_user and x.day = p_day for update;
  if (case when side = 'coach' then u.desk_calls else u.calls - u.desk_calls end) >= coalesce(p_max, 0) then
    return false;
  end if;
  update public.ai_usage x set calls = x.calls + 1,
         desk_calls = x.desk_calls + case when side = 'coach' then 1 else 0 end
   where x.user_id = p_user and x.day = p_day;
  return true;
end;
$$;

-- Give a held request back when Ember AI could not be reached: nothing was answered, so nothing is used.
create function public.ai_release(p_user uuid, p_day date, p_side text) returns void
  language sql security definer set search_path = ''
as $$
  update public.ai_usage x set calls = greatest(0, x.calls - 1),
         desk_calls = greatest(0, x.desk_calls - case when p_side = 'coach' then 1 else 0 end)
   where x.user_id = p_user and x.day = p_day;
$$;

-- One call: the day's total as before (calls counts every request, desk_calls the coach's), and its task.
-- A request already held by ai_claim (p_held) adds only its cost and its task.
create function public.record_ai_use(p_user uuid, p_day date, p_task text, p_kind text, p_side text,
                                     p_input bigint, p_output bigint, p_searches integer, p_cost numeric,
                                     p_held boolean default false)
  returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  side text := case when p_side = 'coach' then 'coach' else 'me' end;
  n integer := case when coalesce(p_held, false) then 0 else 1 end;
begin
  insert into public.ai_usage (user_id, day, calls, desk_calls, input_tokens, output_tokens, searches, cost_usd)
  values (p_user, p_day, n, case when side = 'coach' then n else 0 end, p_input, p_output, p_searches, p_cost)
  on conflict (user_id, day) do update set
    calls = public.ai_usage.calls + excluded.calls,
    desk_calls = public.ai_usage.desk_calls + excluded.desk_calls,
    input_tokens = public.ai_usage.input_tokens + excluded.input_tokens,
    output_tokens = public.ai_usage.output_tokens + excluded.output_tokens,
    searches = public.ai_usage.searches + excluded.searches,
    cost_usd = public.ai_usage.cost_usd + excluded.cost_usd;
  insert into public.ai_usage_kinds (user_id, day, task, kind, side, calls, cost_usd)
  values (p_user, p_day,
          case when coalesce(p_task, '') ~ '^[a-z_]{1,40}$' then p_task else 'other' end,
          case when coalesce(p_kind, '') ~ '^[a-z-]{1,20}$' then p_kind else 'other' end,
          side, 1, p_cost)
  on conflict (user_id, day, task) do update set
    calls = public.ai_usage_kinds.calls + 1,
    cost_usd = public.ai_usage_kinds.cost_usd + excluded.cost_usd;
end;
$$;

-- What everyone together has spent on one side today. Before this migration nothing was recorded by side;
-- on the day it goes live the everyday side also counts what was spent earlier that day.
create function public.ai_spend_side(p_day date, p_side text) returns numeric
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select sum(k.cost_usd) from public.ai_usage_kinds k where k.day = p_day and k.side = p_side), 0)
    + case when p_side = 'me' then coalesce((
        select sum(u.cost_usd) from public.ai_usage u where u.day = p_day
      ), 0) - coalesce((select sum(k.cost_usd) from public.ai_usage_kinds k where k.day = p_day), 0)
      else 0 end;
$$;

-- A person's requests today on one side: their desk, or their own diary.
create function public.ai_calls_side(p_user uuid, p_day date, p_side text) returns integer
  language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case when p_side = 'coach' then u.desk_calls else u.calls - u.desk_calls end
      from public.ai_usage u where u.user_id = p_user and u.day = p_day
  ), 0);
$$;

-- The signed-in person's own allowance today, both sides, and this month by kind: counts only.
create function public.ai_my_allowance() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  d date := (now() at time zone 'utc')::date;
  v jsonb := public.ai_limits_raw();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  return jsonb_build_object(
    'day', d,
    'diary', jsonb_build_object('used', public.ai_calls_side(me, d, 'me'), 'of', public.ai_lim_int(v -> 'diary', 40)),
    'desk', jsonb_build_object('used', public.ai_calls_side(me, d, 'coach'), 'of', greatest(public.ai_desk_of(me), 0)),
    'off', jsonb_build_object('coach', coalesce(v -> 'off' ->> 'coach', 'false') = 'true',
                              'me', coalesce(v -> 'off' ->> 'me', 'false') = 'true'),
    'month', coalesce((
      select jsonb_agg(jsonb_build_object('kind', x.kind, 'side', x.side, 'calls', x.n) order by x.n desc)
        from (select k.kind, k.side, sum(k.calls)::integer n from public.ai_usage_kinds k
               where k.user_id = me and k.day >= date_trunc('month', d)::date
               group by k.kind, k.side) x
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------- an Ember admin ----------

-- Today's spend by side against the setting, this month by task, and how many people used each side today.
-- Never a name or anything about a person.
create function public.ai_admin_today() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare d date := (now() at time zone 'utc')::date;
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  return jsonb_build_object(
    'day', d,
    'limits', public.ai_limits_raw(),
    'spend', jsonb_build_object('coach', public.ai_spend_side(d, 'coach'), 'me', public.ai_spend_side(d, 'me')),
    'people', jsonb_build_object(
      'coach', (select count(distinct k.user_id) from public.ai_usage_kinds k where k.day = d and k.side = 'coach'),
      'me', (select count(distinct k.user_id) from public.ai_usage_kinds k where k.day = d and k.side = 'me')),
    'month', coalesce((
      select jsonb_agg(jsonb_build_object('task', x.task, 'kind', x.kind, 'side', x.side, 'calls', x.n,
                                          'cost', round(x.c, 4)) order by x.c desc)
        from (select k.task, min(k.kind) kind, min(k.side) side, sum(k.calls)::integer n, sum(k.cost_usd) c
                from public.ai_usage_kinds k where k.day >= date_trunc('month', d)::date group by k.task) x
    ), '[]'::jsonb),
    'warned', coalesce((select jsonb_agg(w.side) from public.ai_warnings w where w.day = d), '[]'::jsonb)
  );
end;
$$;

-- An Ember admin saves the figures. The app sends them cleaned; the server function cleans them again.
create function public.ai_admin_set(p jsonb) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 2000 then raise exception 'bad_limits'; end if;
  insert into public.ember_settings (key, value, updated_at) values ('ai_limits', p, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;

-- ---------- the 80% warning ----------
create table public.ai_warnings (
  day   date not null,
  side  text not null check (side in ('coach', 'me')),
  share numeric not null,
  at    timestamptz not null default now(),
  primary key (day, side)
);
alter table public.ai_warnings enable row level security;
revoke all on public.ai_warnings from anon, authenticated;

-- one more kind of notification, for Ember admins only. The app's lists (push.js) must match
-- Push kinds became rows of push_kind_list (push thread, 20270114100000_push_phones.sql). Where that table is
-- there, 'aiwarn' is one row of it; on a database that does not have it yet, push_kinds() is written out with
-- 'aiwarn' added, and the later migration copies what it returns into the table. Either order ends the same.
do $do$
begin
  if to_regclass('public.push_kind_list') is not null then
    insert into public.push_kind_list (k, who) values ('aiwarn', 'admin') on conflict do nothing;
  else
    execute $f$
create or replace function public.push_kinds() returns text[]
  language sql immutable set search_path = ''
as $$
  select array['msg', 'checkin', 'cklate', 'call', 'callsoon', 'lead', 'joined', 'pay', 'later', 'alert', 'ckdue',
               'challenge', 'aiwarn'];
$$;
$f$;
  end if;
end
$do$;

-- Called by the server function on the request that carries a side past the share: once a day per side.
create function public.ai_warn(p_day date, p_side text, p_share numeric) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  a record;
  words text := case when p_side = 'coach' then 'Ember AI for coaches' else 'Ember AI for everyday use' end
                || ' has used ' || round(coalesce(p_share, 0.8) * 100) || '% of today''s limit';
begin
  if p_side not in ('coach', 'me') then return; end if;
  insert into public.ai_warnings (day, side, share) values (p_day, p_side, coalesce(p_share, 0.8))
    on conflict (day, side) do nothing;
  if not found then return; end if;
  for a in select x.user_id from public.ember_admins x loop
    begin
      perform public.push_add(a.user_id, 'aiwarn', 'aiw:' || p_day || ':' || p_side, 'Ember AI', words, 'aiw', 'aiw');
    exception when others then null; -- a notification that cannot be made never stops the warning itself
    end;
  end loop;
end;
$$;

revoke all on function public.ai_limits_raw() from public, anon, authenticated;
revoke all on function public.ai_lim_int(jsonb, integer) from public, anon, authenticated;
revoke all on function public.ai_seat_of(uuid) from public, anon, authenticated;
revoke all on function public.ai_desk_of(uuid) from public, anon, authenticated;
revoke all on function public.record_ai_use(uuid, date, text, text, text, bigint, bigint, integer, numeric, boolean) from public, anon, authenticated;
revoke all on function public.ai_spend_side(date, text) from public, anon, authenticated;
revoke all on function public.ai_calls_side(uuid, date, text) from public, anon, authenticated;
revoke all on function public.ai_warn(date, text, numeric) from public, anon, authenticated;
revoke all on function public.ai_claim(uuid, date, text, integer) from public, anon, authenticated;
revoke all on function public.ai_release(uuid, date, text) from public, anon, authenticated;
revoke all on function public.ai_is_coach(uuid) from public, anon, authenticated;
grant execute on function public.ai_limits_raw() to service_role;
grant execute on function public.ai_desk_of(uuid) to service_role;
grant execute on function public.record_ai_use(uuid, date, text, text, text, bigint, bigint, integer, numeric, boolean) to service_role;
grant execute on function public.ai_spend_side(date, text) to service_role;
grant execute on function public.ai_calls_side(uuid, date, text) to service_role;
grant execute on function public.ai_warn(date, text, numeric) to service_role;
grant execute on function public.ai_claim(uuid, date, text, integer) to service_role;
grant execute on function public.ai_release(uuid, date, text) to service_role;

revoke all on function public.ai_my_allowance() from public, anon;
revoke all on function public.ai_admin_today() from public, anon;
revoke all on function public.ai_admin_set(jsonb) from public, anon;
grant execute on function public.ai_my_allowance() to authenticated;
grant execute on function public.ai_admin_today() to authenticated;
grant execute on function public.ai_admin_set(jsonb) to authenticated;
