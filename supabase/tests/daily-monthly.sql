-- Daily and monthly check-ins (20261231100000_daily_monthly_checkins.sql) against a real database.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/daily-monthly.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true),
         set_config('test.uid', u, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000d0ac', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000d1e01', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000d1e02', 'niamh@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000d0ac', '00000000-0000-0000-0000-0000000d1e01', 'D1', 'active', 'Coach', 'Aoife Brennan'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000d0ac', '00000000-0000-0000-0000-0000000d1e02', 'D2', 'active', 'Coach', 'Niamh');

do $$
declare
  loc timestamp := now() at time zone 'Europe/Dublin';
  dom integer := extract(day from loc)::int;
  last_day boolean := (loc::date + 1) = (date_trunc('month', loc) + interval '1 month')::date;
  md integer;
  ck jsonb;
  pushed_before integer;
begin
  -- 1. a daily check-in: one a day, by its day, and the coach is not pushed for it
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000d1e01');
  select count(*) into pushed_before from public.push_queue;
  perform public.coach_checkin_send(current_date, '[{"q":"How are you feeling today?","a":"4"}]'::jsonb, '{}'::jsonb, 'daily', 'Daily check-in');
  perform public.coach_checkin_send(current_date, '[{"q":"How are you feeling today?","a":"2"}]'::jsonb, '{}'::jsonb, 'daily', 'Daily check-in');
  perform public.coach_checkin_send(current_date - 1, '[{"q":"How are you feeling today?","a":"3"}]'::jsonb, '{}'::jsonb, 'daily', 'Daily check-in');
  if (select count(*) from public.coach_checkins where kind = 'daily') <> 2 then raise exception 'expected one daily answer a day'; end if;
  if (select answers -> 0 ->> 'a' from public.coach_checkins where kind = 'daily' and week = current_date) <> '2'
    then raise exception 'a second answer the same day did not take the place of the first'; end if;
  if (select count(*) from public.push_queue) <> pushed_before then raise exception 'the coach was pushed for a daily answer'; end if;
  -- a weekly one still pushes (the trigger was only taught to leave out daily)
  perform public.coach_checkin_send(date_trunc('week', loc)::date, '[]'::jsonb, '{}'::jsonb, 'checkin', 'Weekly check-in');
  -- a kind nobody allowed is still refused
  begin
    perform public.coach_checkin_send(current_date, '[]'::jsonb, '{}'::jsonb, 'hourly', '');
    raise exception 'an unknown kind was taken';
  exception when raise_exception then
    if sqlerrm <> 'not_allowed' then raise; end if;
  end;

  -- 2. a monthly check-in opens on its date, once, in that week
  -- the date is today (or the last day, when today is it); on the 29th or 30th of a longer month there is no
  -- date to use, so that part is passed over
  md := case when dom <= 28 then dom when last_day then 0 else null end;
  if md is not null then
    ck := jsonb_build_object(
      'form', jsonb_build_object('title', 'Monthly review', 'qs', jsonb_build_array(jsonb_build_object('t', 'How was the month?', 'k', 'long'))),
      'every', 4, 'wd', 0, 'mo', true, 'md', md, 'tm', '00:00',
      'auto', jsonb_build_object('on', true, 'text', 'Hi {name}, your monthly review is ready.'));
    insert into public.coach_assign (link_id, data) values ('20000000-0000-0000-0000-000000000002', jsonb_build_object('checkin', ck))
      on conflict (link_id) do update set data = excluded.data;
    if public.coach_ck_tick() <> 1 then raise exception 'the monthly round did not open on its date'; end if;
    if (select week from public.coach_ck_rounds where link_id = '20000000-0000-0000-0000-000000000002') <> date_trunc('week', loc)::date
      then raise exception 'the round is not filed under its week'; end if;
    if (select body from public.coach_messages where link_id = '20000000-0000-0000-0000-000000000002') <> 'Hi Niamh, your monthly review is ready.'
      then raise exception 'the coach''s words did not go'; end if;
    if public.coach_ck_tick() <> 0 then raise exception 'the monthly round opened twice'; end if;
  end if;

  -- 3. a monthly date still to come this month opens nothing yet
  if dom < 28 then
    update public.coach_assign set data = jsonb_set(data, '{checkin,md}', to_jsonb(dom + 1))
      where link_id = '20000000-0000-0000-0000-000000000002';
    delete from public.coach_ck_rounds where link_id = '20000000-0000-0000-0000-000000000002';
    if public.coach_ck_tick() <> 0 then raise exception 'a monthly round opened before its date'; end if;
  end if;

  -- 4. a weekly check-in on the same clock is unchanged: Aoife answered this week, so nothing opens
  insert into public.coach_assign (link_id, data) values ('20000000-0000-0000-0000-000000000001',
    jsonb_build_object('checkin', jsonb_build_object(
      'form', jsonb_build_object('title', 'Weekly check-in', 'qs', jsonb_build_array(jsonb_build_object('t', 'How was it?', 'k', 'long'))),
      'every', 1, 'wd', extract(isodow from loc)::int - 1, 'tm', '00:00')))
    on conflict (link_id) do update set data = excluded.data;
  if public.coach_ck_tick() <> 0 then raise exception 'a weekly round opened for a week already answered'; end if;
  raise warning 'all checks passed';
end $$;
rollback;
