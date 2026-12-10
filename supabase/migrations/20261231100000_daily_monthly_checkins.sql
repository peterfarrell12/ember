-- Daily and monthly check-ins (plan "Check-ins for everyone", part B, Peter's approval of 10 December 2026:
-- https://claude.ai/artifact/XaTWjeRubpNq1RdKFJ1azK).
--
-- 1. A daily check-in is a form kind of its own, 'daily', with the day it was asked as its period, one a day, as
--    a form on a calendar day ('form') already is. Nobody replies to it, so it needs no push to the coach: the
--    coach reads the day's answers on the Check-ins page. It is not on the server's clock: the client's app asks
--    it on the days the coach chose (web/src/app/cksched.js).
-- 2. A weekly check-in can be monthly: the coach's setting keeps every = 4 (so an older app still asks it every
--    four weeks) and gains mo = true with md, the date (1 to 28, or 0 for the last day of the month). The clock
--    opens that round on that date at the coach's time in the client's own time zone, once a month; the round's
--    week is the Monday of the week the date falls in, as every round's is, so answers close it as before.
--
-- coach_checkin_send is the one from 20261209160000_coach_day_forms.sql with 'daily' added; coach_ck_tick is the
-- one from 20261209110000_coach_checkin_rounds.sql with the monthly branch; push_on_checkin is the one from
-- 20261222100000_push.sql, also leaving out 'daily'.

alter table public.coach_checkins drop constraint coach_checkins_kind_check;
alter table public.coach_checkins
  add constraint coach_checkins_kind_check
  check (kind in ('checkin', 'consult', 'self', 'screen', 'agree', 'pkg', 'form', 'daily'));

create or replace function public.coach_checkin_send(p_week date, p_answers jsonb, p_figures jsonb, p_kind text default 'checkin', p_title text default '')
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  mine uuid;
  out_id uuid;
begin
  select l.id into mine from public.coach_links l where l.client_id = me and l.status = 'active';
  if mine is null then raise exception 'no_coach'; end if;
  if p_kind not in ('checkin', 'consult', 'self', 'screen', 'agree', 'pkg', 'form', 'daily') then raise exception 'not_allowed'; end if;
  if octet_length(coalesce(p_answers, '[]'::jsonb)::text) + octet_length(coalesce(p_figures, '{}'::jsonb)::text) > 60000 then
    raise exception 'too_large';
  end if;
  if exists (select 1 from public.coach_checkins c where c.link_id = mine and c.kind = p_kind and c.week = p_week and c.feedback is not null) then
    raise exception 'already_answered';
  end if;
  insert into public.coach_checkins (link_id, week, kind, title, answers, figures)
    values (mine, p_week, p_kind, left(coalesce(p_title, ''), 80), coalesce(p_answers, '[]'::jsonb), coalesce(p_figures, '{}'::jsonb))
    on conflict (link_id, kind, week) do update
      set answers = excluded.answers, figures = excluded.figures, title = excluded.title, created_at = now()
    returning id into out_id;
  return out_id;
end;
$$;

-- a check-in or form in: to the coach (not a client's own self check-in, and not a daily one, which waits for
-- no reply and would otherwise push the coach once for every client every day)
create or replace function public.push_on_checkin() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  if new.kind in ('self', 'daily') then return new; end if;
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is null then return new; end if;
  perform public.push_add(l.coach_id, 'checkin', 'ck:' || new.id, public.push_first(l.client_name),
                          case when new.kind = 'checkin' then 'Sent a check-in' else 'Sent a form' end,
                          'ck:' || new.id, 'ck:' || l.id);
  return new;
exception when others then
  raise warning 'push_on_checkin: %', sqlerrm;
  return new;
end;
$$;

-- the clock, with a monthly check-in opened on its date
create or replace function public.coach_ck_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  ck jsonb;
  loc timestamp;
  wk date;
  due_d date;
  md integer;
  due_loc timestamp;
  tm text;
  last_wk date;
  first_name text;
  body text;
  mid bigint;
  n integer := 0;
begin
  -- 1. rounds that fall due now
  for r in
    select l.id, l.coach_id, l.client_name, coalesce(l.tz, 'Europe/Dublin') as tz, a.data -> 'checkin' as ck
      from public.coach_links l
      join public.coach_assign a on a.link_id = l.id
      where l.status = 'active' and l.client_id is not null
        and jsonb_typeof(a.data -> 'checkin' -> 'form' -> 'qs') = 'array'
        and jsonb_array_length(a.data -> 'checkin' -> 'form' -> 'qs') > 0
        and coalesce(a.data -> 'hold' -> 'on', 'false'::jsonb) <> 'true'::jsonb
  loop
    begin
      ck := r.ck;
      tm := case when (ck ->> 'tm') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then ck ->> 'tm' else '09:00' end;
      loc := now() at time zone r.tz;
      select greatest(
               (select max(x.week) from public.coach_ck_rounds x where x.link_id = r.id),
               (select max(c.week) from public.coach_checkins c where c.link_id = r.id and c.kind = 'checkin'))
        into last_wk;
      if coalesce(ck -> 'mo', 'false'::jsonb) in ('true'::jsonb, '1'::jsonb) then
        -- monthly: this month's date (md 1 to 28, or 0 for the last day), once a month
        md := public.coach_ck_int(ck -> 'md', 0, 28, 1);
        due_d := case when md = 0
                      then (date_trunc('month', loc) + interval '1 month' - interval '1 day')::date
                      else date_trunc('month', loc)::date + (md - 1) end;
        due_loc := due_d + tm::time;
        continue when loc < due_loc;
        wk := date_trunc('week', due_d)::date;
        -- already opened or answered in this month's week, or later
        continue when last_wk is not null and last_wk >= wk;
      else
        wk := date_trunc('week', loc)::date;
        due_loc := (wk + public.coach_ck_int(ck -> 'wd', 0, 6, 0)) + tm::time;
        continue when loc < due_loc;
        -- the last period that had a round or an answer; nothing new until "every" weeks have passed since it
        continue when last_wk is not null and wk - last_wk < 7 * public.coach_ck_int(ck -> 'every', 1, 4, 1);
      end if;
      insert into public.coach_ck_rounds (link_id, week, due_at)
        values (r.id, wk, due_loc at time zone r.tz)
        on conflict do nothing;
      continue when not found;
      n := n + 1;
      first_name := coalesce(nullif(split_part(btrim(r.client_name), ' ', 1), ''), 'there');
      body := public.coach_ck_text(ck -> 'auto' -> 'text', first_name);
      if coalesce(ck -> 'auto' -> 'on', 'false'::jsonb) = 'true'::jsonb and body is not null then
        -- marked as sent in the same step as the message is written: a round can never send twice
        insert into public.coach_messages (link_id, sender, body, ref)
          values (r.id, r.coach_id, body,
                  jsonb_build_object('k', 'ck', 'auto', 1, 'n', left(coalesce(ck -> 'form' ->> 'title', 'Check-in'), 60)))
          returning id into mid;
        update public.coach_ck_rounds x set sent_at = now(), msg_id = mid where x.link_id = r.id and x.week = wk;
      end if;
    exception when others then
      -- one client's odd schedule must not stop everyone else's
      raise warning 'coach_ck_tick: link %: %', r.id, sqlerrm;
    end;
  end loop;

  -- 2. reminders for the latest round of each client, still not answered after the coach's number of days
  for r in
    select x.link_id, x.week, l.coach_id, l.client_name, a.data -> 'checkin' as ck
      from public.coach_ck_rounds x
      join public.coach_links l on l.id = x.link_id
      join public.coach_assign a on a.link_id = l.id
      where x.answered_at is null and x.reminded_at is null
        and l.status = 'active'
        and coalesce(a.data -> 'hold' -> 'on', 'false'::jsonb) <> 'true'::jsonb
        and coalesce(a.data -> 'checkin' -> 'late' -> 'on', 'false'::jsonb) = 'true'::jsonb
        and x.week = (select max(y.week) from public.coach_ck_rounds y where y.link_id = x.link_id)
        -- counted from when it was due, or from when it was opened if the coach set it after that
        and now() >= greatest(x.due_at, x.created_at)
                     + make_interval(days => public.coach_ck_int(a.data -> 'checkin' -> 'late' -> 'n', 1, 7, 2))
        and not exists (
          select 1 from public.coach_checkins c where c.link_id = x.link_id and c.kind = 'checkin' and c.week >= x.week)
  loop
    begin
      first_name := coalesce(nullif(split_part(btrim(r.client_name), ' ', 1), ''), 'there');
      body := public.coach_ck_text(r.ck -> 'late' -> 'text', first_name);
      update public.coach_ck_rounds x set reminded_at = now() where x.link_id = r.link_id and x.week = r.week;
      if body is not null then
        insert into public.coach_messages (link_id, sender, body, ref)
          values (r.link_id, r.coach_id, body,
                  jsonb_build_object('k', 'ck', 'auto', 2, 'n', left(coalesce(r.ck -> 'form' ->> 'title', 'Check-in'), 60)));
        n := n + 1;
      end if;
    exception when others then
      raise warning 'coach_ck_tick: reminder for link %: %', r.link_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_ck_tick() from public, anon, authenticated;
