-- How Ember is used, and what people tell us about it: to measure the coach pilot (activation, weekly use,
-- support issues, retention) and to decide what to build next.
--
-- Both stay in this project's own database in the EU. Nothing goes to an outside analytics service.
--
-- usage_daily: counts, not a log. One row per person, day, role and kind of action ("food_logged",
-- "checkin_sent"), holding how many times that day. No times of day, no screens visited in order, and never a
-- value: not what was eaten, not a weight, not a message. Only for people who switched "Share how you use Ember"
-- on (the use flag on their consent document), which the database checks itself, and a person can wipe their
-- rows at any time (usage_forget, called when they switch it off). Deleted with the account.
--
-- feedback: what a person chose to write and send from the feedback sheet, with what kind of note it is and the
-- screen it was sent from. Five a day. The writer can read their own; only the owner reads the rest, in the
-- dashboard. Deleted with the account.
--
-- The pilot's figures are worked out by the views in the schema `pilot`, which the API does not serve: the owner
-- reads them in the dashboard's SQL editor.

create table public.usage_daily (
  user_id  uuid not null references auth.users on delete cascade,
  day      date not null,
  role     text not null check (role in ('self', 'client', 'coach')),
  name     text not null check (name ~ '^[a-z][a-z0-9_]{1,39}$'),
  n        integer not null check (n between 1 and 1000),
  platform text not null default 'web' check (platform in ('web', 'ios', 'android')),
  version  text not null default '' check (char_length(version) <= 40),
  primary key (user_id, day, role, name)
);
create index usage_daily_day on public.usage_daily (day);

create table public.feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  kind       text not null check (kind in ('problem', 'idea', 'like', 'other')),
  body       text not null check (char_length(body) between 3 and 1000),
  role       text not null default 'self' check (role in ('self', 'client', 'coach')),
  screen     text not null default '' check (char_length(screen) <= 40),
  platform   text not null default 'web' check (platform in ('web', 'ios', 'android')),
  version    text not null default '' check (char_length(version) <= 40),
  contact    boolean not null default false  -- the person said we may reply to them about this
);
create index feedback_user on public.feedback (user_id, created_at);

alter table public.usage_daily enable row level security;
alter table public.feedback enable row level security;

create policy "a person reads their own feedback" on public.feedback
  for select to authenticated using ((select auth.uid()) = user_id);

-- Written only through the functions below.
revoke all on public.usage_daily from anon, authenticated;
revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;

-- Whether the caller switched on "Share how you use Ember". Their consent document says so.
create function public.usage_allowed() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_docs d
    where d.user_id = (select auth.uid()) and d.kind = 'meta' and d.id = 'consent'
      and (d.data ->> 'use') = 'true'
  );
$$;

-- Add today's counts: p_counts is {"food_logged": 2, "app_open": 1}. The day is Ireland's, set here, not by the
-- app. Counts for one kind of action stop at 1000 a day. Does nothing for someone who has not switched it on.
create function public.usage_add(p_counts jsonb, p_role text, p_platform text, p_version text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me  uuid := (select auth.uid());
  k   text;
  v   jsonb;
  dy  date := (now() at time zone 'Europe/Dublin')::date;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  -- checked first, so a bad call is refused whether or not the person shares usage
  if jsonb_typeof(p_counts) <> 'object' or (select count(*) from jsonb_object_keys(p_counts)) > 40
    or coalesce(p_role, '') not in ('self', 'client', 'coach') or coalesce(p_platform, '') not in ('web', 'ios', 'android')
    or exists (select 1 from jsonb_each(p_counts) e
      where e.key !~ '^[a-z][a-z0-9_]{1,39}$' or jsonb_typeof(e.value) <> 'number' or (e.value #>> '{}')::numeric < 1)
  then
    raise exception 'bad_counts';
  end if;
  if not (select public.usage_allowed()) then return; end if;
  for k, v in select * from jsonb_each(p_counts) loop
    insert into public.usage_daily as u (user_id, day, role, name, n, platform, version)
    values (me, dy, p_role, k, least(1000, floor((v #>> '{}')::numeric))::integer, p_platform, left(coalesce(p_version, ''), 40))
    on conflict (user_id, day, role, name) do update
      set n = least(1000, u.n + excluded.n), platform = excluded.platform, version = excluded.version;
  end loop;
end;
$$;

-- Wipe everything counted for the caller. Called when they switch sharing off.
create function public.usage_forget() returns void
  language sql security definer set search_path = ''
as $$
  delete from public.usage_daily where user_id = (select auth.uid());
$$;

-- Send feedback. Five a day per person, so the box cannot be flooded.
create function public.feedback_send(
  p_kind text, p_body text, p_role text, p_screen text, p_platform text, p_version text, p_contact boolean
) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if (select count(*) from public.feedback f where f.user_id = me and f.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_much_feedback';
  end if;
  insert into public.feedback (user_id, kind, body, role, screen, platform, version, contact)
  values (me, p_kind, btrim(p_body), p_role, left(coalesce(p_screen, ''), 40), p_platform, left(coalesce(p_version, ''), 40),
    coalesce(p_contact, false));
end;
$$;

revoke all on function public.usage_allowed() from public, anon;
revoke all on function public.usage_add(jsonb, text, text, text) from public, anon;
revoke all on function public.usage_forget() from public, anon;
revoke all on function public.feedback_send(text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.usage_allowed() to authenticated;
grant execute on function public.usage_add(jsonb, text, text, text) to authenticated;
grant execute on function public.usage_forget() to authenticated;
grant execute on function public.feedback_send(text, text, text, text, text, text, boolean) to authenticated;

-- ---------- the pilot's figures, for the owner ----------
-- In their own schema, which the API does not serve (supabase/config.toml lists only public), and with no grants
-- to the app's roles. Open them in the dashboard's SQL editor: select * from pilot.weekly;
-- Everything here counts only the people who share how they use Ember, except signups and feedback.
create schema if not exists pilot;
revoke all on schema pilot from public, anon, authenticated;

-- People active each week (Monday start), by role, and how many times the main things were done.
create view pilot.weekly as
select date_trunc('week', day)::date as week, role,
  count(distinct user_id) as active_people,
  count(distinct user_id) filter (where name = 'food_logged') as logged_food,
  count(distinct user_id) filter (where name = 'workout_done') as trained,
  sum(n) filter (where name = 'checkin_sent') as checkins_sent,
  sum(n) filter (where name = 'checkin_replied') as checkins_replied,
  sum(n) filter (where name = 'message_sent') as messages_sent,
  sum(n) filter (where name = 'client_invited') as clients_invited
from public.usage_daily
group by 1, 2
order by 1 desc, 2;

-- Activation: of the people first seen each week, how many logged food or trained within their first 7 days,
-- and (for coaches) invited a client in that time.
create view pilot.activation as
with first as (
  select user_id, min(day) as d0 from public.usage_daily group by user_id
), r as (
  select user_id, (array_agg(role order by n desc))[1] as role from public.usage_daily group by user_id
)
select date_trunc('week', f.d0)::date as week, r.role,
  count(*) as new_people,
  count(*) filter (where exists (select 1 from public.usage_daily u where u.user_id = f.user_id
    and u.day < f.d0 + 7 and u.name in ('food_logged', 'workout_done'))) as logged_in_first_week,
  count(*) filter (where exists (select 1 from public.usage_daily u where u.user_id = f.user_id
    and u.day < f.d0 + 7 and u.name = 'client_invited')) as invited_a_client_in_first_week
from first f join r using (user_id)
group by 1, 2
order by 1 desc, 2;

-- Retention: of each starting week's people, how many were active again 1, 2, 3 and 4 weeks later.
create view pilot.retention as
with first as (
  select user_id, date_trunc('week', min(day))::date as w0 from public.usage_daily group by user_id
), wk as (
  select distinct user_id, date_trunc('week', day)::date as w from public.usage_daily
)
select f.w0 as start_week, count(*) as people,
  count(*) filter (where exists (select 1 from wk where wk.user_id = f.user_id and wk.w = f.w0 + 7)) as week_1,
  count(*) filter (where exists (select 1 from wk where wk.user_id = f.user_id and wk.w = f.w0 + 14)) as week_2,
  count(*) filter (where exists (select 1 from wk where wk.user_id = f.user_id and wk.w = f.w0 + 21)) as week_3,
  count(*) filter (where exists (select 1 from wk where wk.user_id = f.user_id and wk.w = f.w0 + 28)) as week_4
from first f
group by 1
order by 1 desc;

-- Which features get used: people and times, per kind of action, over the last 28 days.
create view pilot.features as
select role, name, count(distinct user_id) as people, sum(n) as times
from public.usage_daily
where day > (now() at time zone 'Europe/Dublin')::date - 28
group by 1, 2
order by 1, 3 desc, 4 desc;

-- Support: feedback by week and kind, beside the error reports the app sent (client_errors).
create view pilot.support as
with f as (
  select date_trunc('week', created_at)::date as week,
    count(*) filter (where kind = 'problem') as problems,
    count(*) filter (where kind = 'idea') as ideas,
    count(*) filter (where kind = 'like') as likes,
    count(*) filter (where kind = 'other') as other
  from public.feedback group by 1
), e as (
  select date_trunc('week', at)::date as week, count(*) as error_reports, count(distinct user_id) as people_with_errors
  from public.client_errors group by 1
)
select coalesce(f.week, e.week) as week, coalesce(problems, 0) as problems, coalesce(ideas, 0) as ideas,
  coalesce(likes, 0) as likes, coalesce(other, 0) as other,
  coalesce(error_reports, 0) as error_reports, coalesce(people_with_errors, 0) as people_with_errors
from f full join e on f.week = e.week
order by 1 desc;

-- Signups each week and how many of them share usage, so the other views can be read as a share of the whole.
create view pilot.signups as
select date_trunc('week', u.created_at)::date as week, count(*) as signed_up,
  count(*) filter (where exists (select 1 from public.user_docs d where d.user_id = u.id and d.kind = 'meta'
    and d.id = 'consent' and (d.data ->> 'use') = 'true')) as share_usage
from auth.users u
group by 1
order by 1 desc;

-- The feedback itself, newest first, with the sender's email only where they said we may reply.
create view pilot.feedback_inbox as
select f.created_at, f.kind, f.role, f.screen, f.platform, f.version, f.body,
  case when f.contact then u.email end as reply_to
from public.feedback f join auth.users u on u.id = f.user_id
order by f.created_at desc;

revoke all on all tables in schema pilot from public, anon, authenticated;
