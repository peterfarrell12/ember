-- Check-ins that send themselves: the clock (coach_ck_tick) against a real database.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/checkin-rounds.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

-- act as a signed-in person: Supabase's auth.uid() reads the request's claims
create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true),
         set_config('test.uid', u, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0ac', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e01', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e02', 'niamh@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e03', 'cian@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', '00000000-0000-0000-0000-0000000c1e01', 'T1', 'active', 'Coach', 'Aoife Brennan'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000c0ac', '00000000-0000-0000-0000-0000000c1e02', 'T2', 'active', 'Coach', 'Niamh'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000c0ac', '00000000-0000-0000-0000-0000000c1e03', 'T3', 'paused', 'Coach', 'Cian');

-- due today at midnight where each client is: Aoife sends herself, Niamh's programme is on hold, Cian paused
create temp table t_ck as select jsonb_build_object(
  'form', jsonb_build_object('title', 'Weekly check-in', 'qs', jsonb_build_array(jsonb_build_object('t', 'How was it?', 'k', 'long'))),
  'every', 1,
  'wd', extract(isodow from now() at time zone 'Europe/Dublin')::int - 1,
  'tm', '00:00',
  'auto', jsonb_build_object('on', true, 'text', 'Hi {NAME}, your check-in is ready.'),
  'late', jsonb_build_object('on', true, 'n', 2, 'text', 'Hi {name}, still waiting on your check-in.')) as ck;
insert into public.coach_assign (link_id, data) select '10000000-0000-0000-0000-000000000001', jsonb_build_object('checkin', ck) from t_ck;
insert into public.coach_assign (link_id, data) select '10000000-0000-0000-0000-000000000002', jsonb_build_object('checkin', ck, 'hold', jsonb_build_object('on', true)) from t_ck;
insert into public.coach_assign (link_id, data) select '10000000-0000-0000-0000-000000000003', jsonb_build_object('checkin', ck) from t_ck;

do $$
declare n integer; m record;
begin
  -- the round opens once, with the coach's own words and the first name, and only for the active client
  n := public.coach_ck_tick();
  if n <> 1 then raise exception 'expected one round, got %', n; end if;
  if public.coach_ck_tick() <> 0 then raise exception 'a second tick opened or sent again'; end if;
  select * into m from public.coach_messages where link_id = '10000000-0000-0000-0000-000000000001';
  if m.body <> 'Hi Aoife, your check-in is ready.' then raise exception 'message was: %', m.body; end if;
  if m.sender <> '00000000-0000-0000-0000-00000000c0ac' or m.ref ->> 'k' <> 'ck' then raise exception 'not from the coach, or no ref'; end if;
  if (select count(*) from public.coach_messages) <> 1 then raise exception 'a held or paused client got a message'; end if;
  if (select sent_at is null or msg_id <> m.id from public.coach_ck_rounds where link_id = '10000000-0000-0000-0000-000000000001')
    then raise exception 'the round does not say it was sent'; end if;

  -- not reminded before the coach's number of days
  if public.coach_ck_tick() <> 0 then raise exception 'reminded too early'; end if;
  -- two days on, the reminder goes once
  update public.coach_ck_rounds set due_at = due_at - interval '2 days 1 minute', created_at = created_at - interval '2 days 1 minute';
  if public.coach_ck_tick() <> 1 then raise exception 'no reminder after two days'; end if;
  if public.coach_ck_tick() <> 0 then raise exception 'reminded twice'; end if;
  if (select body from public.coach_messages order by id desc limit 1) <> 'Hi Aoife, still waiting on your check-in.'
    then raise exception 'wrong reminder'; end if;

  -- the client opens it, then answers: the round says so
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c1e01');
  perform public.coach_ck_opened();
  perform public.coach_tz('Europe/London');
  perform public.coach_checkin_send(date_trunc('week', now() at time zone 'Europe/Dublin')::date, '[]'::jsonb, '{}'::jsonb, 'checkin', 'Weekly check-in');
  if (select opened_at is null or answered_at is null from public.coach_ck_rounds where link_id = '10000000-0000-0000-0000-000000000001')
    then raise exception 'opened or answered not recorded'; end if;
  if (select tz from public.coach_links where id = '10000000-0000-0000-0000-000000000001') <> 'Europe/London'
    then raise exception 'time zone not saved'; end if;
  begin
    perform public.coach_tz('Mars/Olympus');
    raise exception 'a made-up time zone was taken';
  exception when raise_exception then
    if sqlerrm <> 'not_allowed' then raise; end if;
  end;

  -- an answer already in this week means no round and no message
  delete from public.coach_ck_rounds;
  delete from public.coach_messages;
  if public.coach_ck_tick() <> 0 then raise exception 'opened a round for a week already answered'; end if;

  -- a schedule with odd values does not stop the clock for anyone else
  update public.coach_assign set data = jsonb_set(data, '{checkin,every}', '"lots"') where link_id = '10000000-0000-0000-0000-000000000001';
  update public.coach_assign set data = data - 'hold' where link_id = '10000000-0000-0000-0000-000000000002';
  update public.coach_assign set data = jsonb_set(data, '{checkin,wd}', '"x"') where link_id = '10000000-0000-0000-0000-000000000002';
  if public.coach_ck_tick() <> 1 then raise exception 'the clock stopped on an odd schedule'; end if;
  if (select body from public.coach_messages where link_id = '10000000-0000-0000-0000-000000000002') <> 'Hi Niamh, your check-in is ready.'
    then raise exception 'Niamh did not get hers'; end if;

  -- a new client's first check-in: the one that came with the coach's start is not asked for the day they joined
  -- or one before it, and is from the next day it falls due; one the coach set by hand afterwards is asked as set
  delete from public.coach_ck_rounds where link_id = '10000000-0000-0000-0000-000000000003';
  update public.coach_links set status = 'active', accepted_at = now() where id = '10000000-0000-0000-0000-000000000003';
  update public.coach_assign set data = jsonb_set(data, '{checkin,v}', to_jsonb((extract(epoch from now()) * 1000)::bigint))
    where link_id = '10000000-0000-0000-0000-000000000003';
  if public.coach_ck_tick() <> 0 then raise exception 'a new client was asked on the day they joined'; end if;
  update public.coach_links set accepted_at = now() - interval '7 days' where id = '10000000-0000-0000-0000-000000000003';
  update public.coach_assign set data = jsonb_set(data, '{checkin,v}', to_jsonb((extract(epoch from now() - interval '7 days') * 1000)::bigint))
    where link_id = '10000000-0000-0000-0000-000000000003';
  if public.coach_ck_tick() <> 1 then raise exception 'the first check-in was not asked a week after they joined'; end if;
  delete from public.coach_ck_rounds where link_id = '10000000-0000-0000-0000-000000000003';
  update public.coach_links set accepted_at = now() where id = '10000000-0000-0000-0000-000000000003';
  update public.coach_assign set data = jsonb_set(data, '{checkin,v}', to_jsonb((extract(epoch from now()) * 1000)::bigint + 60000))
    where link_id = '10000000-0000-0000-0000-000000000003';
  if public.coach_ck_tick() <> 1 then raise exception 'one set by hand after they joined was not asked'; end if;
  delete from public.coach_ck_rounds where link_id = '10000000-0000-0000-0000-000000000003';
  update public.coach_links set status = 'paused' where id = '10000000-0000-0000-0000-000000000003';

  -- what each person can read: the coach their clients' rounds, a client only their own
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c1e01');
  set local role authenticated;
  if (select count(*) from public.coach_ck_rounds) <> 0 then raise exception 'Aoife can read Niamh''s round'; end if;
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c0ac');
  set local role authenticated;
  if (select count(*) from public.coach_ck_rounds) <> 1 then raise exception 'the coach cannot read the round'; end if;
  begin
    perform public.coach_ck_tick();
    raise exception 'a signed-in person could run the clock';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.coach_ck_rounds set answered_at = now();
    raise exception 'a signed-in person could write a round';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise warning 'all checks passed';
end $$;
rollback;
