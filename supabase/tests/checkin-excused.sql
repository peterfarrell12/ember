-- A check-in excused (Clients, B2): the clock opens no round for a week the coach excused, and sends no reminder
-- for a round whose week was excused after it opened. Runs in one transaction and rolls everything back.
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0ad', 'coach-exc@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e11', 'orla@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e12', 'sean@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('10000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-00000000c0ad', '00000000-0000-0000-0000-0000000c1e11', 'X1', 'active', 'Coach', 'Orla'),
  ('10000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-00000000c0ad', '00000000-0000-0000-0000-0000000c1e12', 'X2', 'active', 'Coach', 'Sean');

-- due today at midnight where each client is; Orla's week is excused, Sean's is not
create temp table t_ck as select jsonb_build_object(
  'form', jsonb_build_object('title', 'Weekly check-in', 'qs', jsonb_build_array(jsonb_build_object('t', 'How was it?', 'k', 'long'))),
  'every', 1,
  'wd', extract(isodow from now() at time zone 'Europe/Dublin')::int - 1,
  'tm', '00:00',
  'auto', jsonb_build_object('on', true, 'text', 'Hi {name}, your check-in is ready.'),
  'late', jsonb_build_object('on', true, 'n', 2, 'text', 'Hi {name}, still waiting on your check-in.')) as ck,
  date_trunc('week', now() at time zone 'Europe/Dublin')::date as wk;
insert into public.coach_assign (link_id, data)
  select '10000000-0000-0000-0000-000000000011', jsonb_build_object('checkin', ck || jsonb_build_object('exc', jsonb_build_array(wk::text))) from t_ck;
insert into public.coach_assign (link_id, data)
  select '10000000-0000-0000-0000-000000000012', jsonb_build_object('checkin', ck) from t_ck;

do $$
declare wk date := (select wk from t_ck);
begin
  if not public.coach_ck_excused(jsonb_build_object('exc', jsonb_build_array(wk::text)), wk) then raise exception 'excused not read'; end if;
  if public.coach_ck_excused(jsonb_build_object('exc', 'nope'), wk) then raise exception 'a non-array read as excused'; end if;
  if coalesce(public.coach_ck_excused('{}'::jsonb, wk), false) then raise exception 'no list read as excused'; end if;

  -- only Sean's round opens; Orla is sent nothing
  if public.coach_ck_tick() <> 1 then raise exception 'expected one round'; end if;
  if exists (select 1 from public.coach_ck_rounds where link_id = '10000000-0000-0000-0000-000000000011')
    then raise exception 'an excused week opened a round'; end if;
  if exists (select 1 from public.coach_messages where link_id = '10000000-0000-0000-0000-000000000011')
    then raise exception 'an excused client was sent a message'; end if;

  -- Sean's week is excused after his round opened: no reminder goes
  update public.coach_assign set data = jsonb_set(data, '{checkin,exc}', jsonb_build_array(wk::text))
    where link_id = '10000000-0000-0000-0000-000000000012';
  update public.coach_ck_rounds set due_at = due_at - interval '2 days 1 minute', created_at = created_at - interval '2 days 1 minute';
  if public.coach_ck_tick() <> 0 then raise exception 'an excused week was reminded'; end if;
  if (select reminded_at from public.coach_ck_rounds where link_id = '10000000-0000-0000-0000-000000000012') is not null
    then raise exception 'the round says reminded'; end if;

  -- taken back: the reminder goes as usual
  update public.coach_assign set data = data #- '{checkin,exc}' where link_id = '10000000-0000-0000-0000-000000000012';
  if public.coach_ck_tick() <> 1 then raise exception 'no reminder once the excuse was taken back'; end if;
end $$;

select 'all checks passed';
rollback;
