-- A coach's own service figures (Clients, Wave B, B3), for any coach, in a team or not: coach_team_figures answers
-- only inside a team (it raises not_found for a coach with none), so a coach working alone had no way to see them.
-- Counted exactly as coach_team_figures counts a coach's row, so a team's figures and a coach's own agree
-- (supabase/tests/service-figures.sql holds them to each other):
--   ck_due     weekly check-ins that came in during the period and have been answered, or have waited 48 hours
--   ck_ok      of those, answered within 48 hours
--   ck_late    unanswered for more than 48 hours, in the last fortnight
--   reply_n    times a client started writing during the period and the coach answered
--   reply_mins the median minutes from a client's first message of a run to the coach's next one
-- and one of its own:
--   first_n    clients who accepted during the period and have sent a first check-in
--   first_days the median days from accepting to that first check-in
-- The caller's own links only, never a coach as their own client; no client is named; a figure with nothing behind
-- it is null, never nought. Whether a rate is shown as a rate (five or more behind it) is the app's call.

create function public.coach_service_figures(p_days integer default 28) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  days integer := case when p_days in (7, 28, 90) then p_days else 28 end;
  since timestamptz := now() - make_interval(days => case when p_days in (7, 28, 90) then p_days else 28 end);
  out jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  with links as (
    select l.* from public.coach_links l
     where l.coach_id = me and l.client_id is not null and l.client_id <> l.coach_id
  ),
  ck as (
    select c.link_id, c.created_at, c.feedback_at
      from public.coach_checkins c join links l on l.id = c.link_id
     where c.kind = 'checkin'
  ),
  msg as (
    select l.client_id, m.link_id, m.sender, m.created_at,
           lag(m.sender) over (partition by m.link_id order by m.id) as prev
      from public.coach_messages m join links l on l.id = m.link_id
     where m.created_at >= since - interval '7 days'
  ),
  starts as (
    select g.link_id, g.created_at,
           (select min(n.created_at) from public.coach_messages n
             where n.link_id = g.link_id and n.created_at > g.created_at and n.sender = me) as answered
      from msg g
     where g.sender = g.client_id and g.prev is distinct from g.client_id and g.created_at >= since
  ),
  firsts as (
    select l.id, extract(epoch from ((select min(c.created_at) from ck c where c.link_id = l.id) - l.accepted_at)) / 86400 as d
      from links l
     where l.accepted_at >= since and l.moved_from is null
  )
  select jsonb_build_object(
      'days', days, 'from', since, 'to', now(),
      'clients', (select count(*) from links l where l.status in ('active', 'paused'))::int,
      'ck_due', (select count(*) from ck c where c.created_at >= since
                   and (c.feedback_at is not null or c.created_at < now() - interval '48 hours'))::int,
      'ck_ok', (select count(*) from ck c where c.created_at >= since
                  and c.feedback_at is not null and c.feedback_at - c.created_at <= interval '48 hours')::int,
      'ck_late', (select count(*) from ck c where c.feedback_at is null
                    and c.created_at < now() - interval '48 hours' and c.created_at > now() - interval '14 days')::int,
      'reply_n', (select count(*) from starts s where s.answered is not null)::int,
      'reply_day', (select count(*) from starts s where s.answered is not null and s.answered - s.created_at <= interval '24 hours')::int,
      'reply_mins', (select round(percentile_cont(0.5) within group (order by extract(epoch from (s.answered - s.created_at)) / 60)::numeric)
                       from starts s where s.answered is not null),
      'first_n', (select count(*) from firsts f where f.d is not null)::int,
      'first_days', (select round(percentile_cont(0.5) within group (order by f.d)::numeric, 1) from firsts f where f.d is not null))
    into out;
  return out;
end;
$$;
revoke all on function public.coach_service_figures(integer) from public, anon;
grant execute on function public.coach_service_figures(integer) to authenticated;
