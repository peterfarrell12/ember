-- A new client's first check-in falls due after they join, never for a day gone by.
-- What a coach sets for every new client is handed over the moment they accept (coach_starter_apply). Until now the
-- clock (coach_ck_tick) then opened that week's round at once if its weekday had passed: someone who joined on a
-- Wednesday was asked on the spot for Monday's check-in, and reminded two days later. The coach was told the first
-- one falls due the week after, so that is what happens now. Everything else in the function is as it was in
-- 20270224100000_checkin_excused.sql: a later migration that writes it out again keeps these lines too.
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
    select l.id, l.coach_id, l.client_name, l.accepted_at, coalesce(l.tz, 'Europe/Dublin') as tz, a.data -> 'checkin' as ck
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
      -- a new client's first check-in: the one that came with the coach's start is not asked for a day at or before
      -- the one they joined on (someone who joins on Wednesday is not asked for Monday's). One the coach set by
      -- hand afterwards is asked as they set it. The app follows the same rule (ckBeforeJoin, firstCkAhead).
      continue when last_wk is null and r.accepted_at is not null
        and (ck ->> 'v') ~ '^[0-9]{1,15}$'
        and (ck ->> 'v')::bigint <= extract(epoch from r.accepted_at) * 1000 + 5000
        and due_loc::date <= (r.accepted_at at time zone r.tz)::date;
      -- the coach excused this week: no round, so nothing is sent or reminded
      continue when coalesce(public.coach_ck_excused(ck, wk), false);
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
        and not coalesce(public.coach_ck_excused(a.data -> 'checkin', x.week), false)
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
