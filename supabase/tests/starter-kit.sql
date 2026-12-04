-- A new client's welcome from the server (coach_starter_save, coach_accept, coach_invite_peek).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/starter-kit.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0ac', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000c0ad', 'other@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e01', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e02', 'niamh@test.invalid');
insert into public.coach_links (id, coach_id, code, status, coach_name, client_name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', 'KITAAAA1', 'invited', 'Dara Coach', ''),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000c0ad', 'KITAAAA2', 'invited', 'Other Coach', '');
insert into public.coach_items (id, coach_id, kind, title, body) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', 'package', 'Start', '{}'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000c0ac', 'package', 'Next', '{}'),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000c0ac', 'guide', 'Lesson', '{}'),
  ('20000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000c0ad', 'package', 'Someone else''s', '{}');

do $$
declare d jsonb; l public.coach_links; n integer; today date := (now() at time zone 'Europe/Dublin')::date;
begin
  -- before signing in: the name and nothing else; a code that is not waiting says nothing
  d := public.coach_invite_peek('kitaaaa1');
  if d ->> 'coach_name' <> 'Dara Coach' or d ->> 'photo' <> '' then raise exception 'peek was %', d; end if;
  if public.coach_invite_peek('NOPE1234') is not null then raise exception 'peek answered for an unknown code'; end if;

  -- the coach saves the kit; a part with a bad name is refused
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c0ac');
  begin
    perform public.coach_starter_save('{"parts": {"Bad Name": {}}}');
    raise exception 'a bad part name was accepted';
  exception when others then
    if sqlerrm <> 'not_allowed' then raise; end if;
  end;
  perform public.coach_starter_save(jsonb_build_object(
    'parts', jsonb_build_object(
      'msg', jsonb_build_object('t', 'Welcome aboard.'),
      'consult', jsonb_build_object('form', jsonb_build_object('title', 'Consultation', 'qs', jsonb_build_array()), 'wd', 0, 'every', 1),
      'checkin', jsonb_build_object('form', jsonb_build_object('title', 'Weekly', 'qs', jsonb_build_array()), 'wd', 4, 'every', 1)),
    'pkg', jsonb_build_object('when', 'now',
      'chain', jsonb_build_array(
        jsonb_build_object('id', '20000000-0000-0000-0000-000000000001', 'off', 0),
        jsonb_build_object('id', '20000000-0000-0000-0000-000000000002', 'off', 28),
        jsonb_build_object('id', '20000000-0000-0000-0000-000000000009', 'off', 0)),
      'iids', jsonb_build_array('20000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000009'))));

  -- nobody reads the kit through the API
  set local role authenticated;
  select count(*) into n from public.coach_starter;
  reset role;
  if n <> 0 then raise exception 'the kit can be read through the API'; end if;

  -- the client accepts: everything is there in the same moment
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c1e01');
  perform public.coach_accept('KITAAAA1', 'Aoife', '{"food": true}');
  select * into l from public.coach_links where id = '10000000-0000-0000-0000-000000000001';
  if l.status <> 'active' or l.welcomed_at is null then raise exception 'not active and welcomed'; end if;
  select data into d from public.coach_assign where link_id = l.id;
  if d -> 'msg' ->> 't' <> 'Welcome aboard.' or d -> 'msg' ->> 'd' <> to_char(today, 'YYYY-MM-DD') or (d -> 'msg' ->> 'v') is null
    then raise exception 'welcome was %', d -> 'msg'; end if;
  if d -> 'consult' -> 'form' ->> 'title' <> 'Consultation' or d -> 'checkin' ->> 'wd' <> '4' then raise exception 'forms were %', d; end if;
  if (select start_on from public.coach_item_sends where link_id = l.id and item_id = '20000000-0000-0000-0000-000000000001') <> today
    then raise exception 'the package did not start today'; end if;
  if (select start_on from public.coach_item_sends where link_id = l.id and item_id = '20000000-0000-0000-0000-000000000002') <> today + 28
    then raise exception 'the package that follows did not start after it'; end if;
  if not exists (select 1 from public.coach_item_sends where link_id = l.id and item_id = '20000000-0000-0000-0000-000000000003' and direct)
    then raise exception 'the lesson was not sent'; end if;
  if exists (select 1 from public.coach_item_sends where item_id = '20000000-0000-0000-0000-000000000009')
    then raise exception 'another coach''s item was sent'; end if;

  -- a coach with no kit: accepting works as before, and the coach's app still has the welcome to do
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c1e02');
  perform public.coach_accept('KITAAAA2', 'Niamh', '{}');
  select * into l from public.coach_links where id = '10000000-0000-0000-0000-000000000002';
  if l.status <> 'active' or l.welcomed_at is not null then raise exception 'no kit: wrong state'; end if;
  if (select data from public.coach_assign where link_id = l.id) <> '{}'::jsonb then raise exception 'no kit, but something was assigned'; end if;
  raise warning 'all checks passed';
end;
$$;
rollback;
