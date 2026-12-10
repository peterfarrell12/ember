-- Adding a client in one screen, and "Remind me" rules (20261225100000_add_client_moments.sql).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/add-client.sql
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
  ('00000000-0000-0000-0000-0000000c1e02', 'niamh@test.invalid'),
  ('00000000-0000-0000-0000-0000000c1e03', 'cian@test.invalid');
insert into public.coach_links (id, coach_id, code, status, coach_name, client_name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', 'ADDAAAA1', 'invited', 'Dara Coach', 'Aoife Byrne'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000c0ac', 'ADDAAAA2', 'invited', 'Dara Coach', 'Niamh'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000c0ad', 'ADDAAAA3', 'invited', 'Other Coach', 'Cian');
insert into public.coach_items (id, coach_id, kind, title, body) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0ac', 'package', 'Everyone''s', '{}'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000c0ac', 'package', 'Aoife''s', '{}');

do $$
declare d jsonb; n integer; ok boolean; today date := (now() at time zone 'Europe/Dublin')::date;
  rid uuid; run bigint; st text;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c0ac');
  perform public.coach_starter_save(jsonb_build_object(
    'parts', jsonb_build_object(
      'msg', jsonb_build_object('t', 'Welcome aboard.'),
      'checkin', jsonb_build_object('form', jsonb_build_object('title', 'Weekly', 'qs', jsonb_build_array()), 'wd', 4, 'every', 1)),
    'pkg', jsonb_build_object('when', 'now', 'chain', jsonb_build_array(
      jsonb_build_object('id', '20000000-0000-0000-0000-000000000001', 'off', 0)))));

  -- what is refused: an unknown part, a bad day, another coach's invitation, a photo request asking for something else
  foreach st in array array['{"x": 1}', '{"wd": 7}', '{"prog": {"q": {}}}', '{"pkg": "some"}', '{"upd": {"what": ["diary"]}}'] loop
    ok := false;
    begin
      perform public.coach_invite_start('10000000-0000-0000-0000-000000000001', st::jsonb);
    exception when others then ok := sqlerrm = 'not_allowed';
    end;
    if not ok then raise exception '% was accepted', st; end if;
  end loop;
  ok := false;
  begin
    perform public.coach_invite_start('10000000-0000-0000-0000-000000000003', '{"wd": 1}');
  exception when others then ok := sqlerrm = 'not_found';
  end;
  if not ok then raise exception 'a coach set a start on someone else''s invitation'; end if;

  -- Aoife: Monday check-ins, a programme, her own package and start photos
  perform public.coach_invite_start('10000000-0000-0000-0000-000000000001', jsonb_build_object(
    'wd', 0,
    'prog', jsonb_build_object('p', jsonb_build_object('n', '3-day full body', 'days', jsonb_build_array())),
    'pkg', jsonb_build_object('when', 'now', 'chain', jsonb_build_array(
      jsonb_build_object('id', '20000000-0000-0000-0000-000000000002', 'off', 0))),
    'upd', jsonb_build_object('what', jsonb_build_array('photo', 'meas'), 'why', 'Before we start.')));
  -- Niamh: no package at all
  perform public.coach_invite_start('10000000-0000-0000-0000-000000000002', '{"pkg": "none"}');

  -- only the coach reads them
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c1e01');
  set local role authenticated;
  select count(*) into n from public.coach_invite_starts;
  reset role;
  if n <> 0 then raise exception 'a client could read invitation starts'; end if;

  -- Aoife accepts: her own choices arrive with the kit, the kit's package does not
  perform public.coach_accept('ADDAAAA1', 'Aoife', '{"food": true}');
  select data into d from public.coach_assign where link_id = '10000000-0000-0000-0000-000000000001';
  if d -> 'msg' ->> 't' <> 'Welcome aboard.' then raise exception 'no welcome: %', d; end if;
  if d -> 'checkin' ->> 'wd' <> '0' then raise exception 'check-in day was %', d -> 'checkin' ->> 'wd'; end if;
  if d -> 'prog' -> 'p' ->> 'n' <> '3-day full body' or (d -> 'prog' ->> 'v') is null then raise exception 'programme was %', d -> 'prog'; end if;
  if d -> 'upd' -> 'what' <> '["photo", "meas"]'::jsonb or d -> 'upd' ->> 'd' <> to_char(today, 'YYYY-MM-DD') or d -> 'upd' ->> 'why' <> 'Before we start.'
    then raise exception 'start photos were %', d -> 'upd'; end if;
  if not exists (select 1 from public.coach_item_sends where link_id = '10000000-0000-0000-0000-000000000001' and item_id = '20000000-0000-0000-0000-000000000002')
    then raise exception 'her own package did not start'; end if;
  if exists (select 1 from public.coach_item_sends where link_id = '10000000-0000-0000-0000-000000000001' and item_id = '20000000-0000-0000-0000-000000000001')
    then raise exception 'the kit''s package started as well'; end if;

  -- Niamh accepts: the kit, with no package and the kit's own check-in day
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c1e02');
  perform public.coach_accept('ADDAAAA2', 'Niamh', '{}');
  select data into d from public.coach_assign where link_id = '10000000-0000-0000-0000-000000000002';
  if d -> 'checkin' ->> 'wd' <> '4' or d ? 'prog' or d ? 'upd' then raise exception 'Niamh got %', d; end if;
  if exists (select 1 from public.coach_item_sends where link_id = '10000000-0000-0000-0000-000000000002')
    then raise exception 'Niamh was started on a package'; end if;

  -- a start can only be set while the invitation waits
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c0ac');
  ok := false;
  begin
    perform public.coach_invite_start('10000000-0000-0000-0000-000000000002', '{"wd": 1}');
  exception when others then ok := sqlerrm = 'not_found';
  end;
  if not ok then raise exception 'a start was set after accepting'; end if;

  -- "Remind me": always asks, never sent by the server, and done without a message
  ok := false;
  begin
    insert into public.coach_rules (coach_id, kind, n, act, body, ask) values
      ('00000000-0000-0000-0000-00000000c0ac', 'joined', 28, 'coach', 'Book the review call.', false);
  exception when check_violation then ok := true;
  end;
  if not ok then raise exception 'a note to the coach was saved without asking first'; end if;
  insert into public.coach_rules (coach_id, kind, n, act, body, ask) values
    ('00000000-0000-0000-0000-00000000c0ac', 'joined', 28, 'coach', 'Book the review call.', true) returning id into rid;
  insert into public.coach_rules (coach_id, kind, act, body) values
    ('00000000-0000-0000-0000-00000000c0ac', 'birthday', 'msg', 'Happy birthday.'),
    ('00000000-0000-0000-0000-00000000c0ac', 'firstmeal', 'msg', 'Well done.'),
    ('00000000-0000-0000-0000-00000000c0ac', 'pb', 'msg', 'A personal best.');
  insert into public.coach_rule_runs (rule_id, coach_id, link_id, occ, kind, act, state, body)
    values (rid, '00000000-0000-0000-0000-00000000c0ac', '10000000-0000-0000-0000-000000000001', 'j28', 'joined', 'coach', 'pending', 'Book Aoife''s review call.')
    returning id into run;
  if public.coach_rule_auto(run) <> 'pending' then raise exception 'the server did a note to the coach'; end if;
  select count(*) into n from public.coach_messages where link_id = '10000000-0000-0000-0000-000000000001';
  if public.coach_rule_send(run) <> 'sent' then raise exception 'the coach could not mark it done'; end if;
  if (select count(*) from public.coach_messages where link_id = '10000000-0000-0000-0000-000000000001') <> n
    then raise exception 'a note to the coach was sent to the client'; end if;
  raise warning 'all checks passed';
end;
$$;
rollback;
