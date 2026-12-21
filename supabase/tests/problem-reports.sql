-- Problem reports and what broke: who may send, read and answer, what is kept of a report, faults put together,
-- fixed and come back, and the admin's notification. One transaction, rolled back. Against the local Supabase:
--   cd supabase && npm run test:reports
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like '%' || why || '%';
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000b201', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000b202', 'client@test.invalid'),
  ('00000000-0000-0000-0000-00000000b203', 'admin@test.invalid');
insert into public.ember_admins (user_id) values ('00000000-0000-0000-0000-00000000b203');
insert into public.push_subs (user_id, kind, token) values
  ('00000000-0000-0000-0000-00000000b203', 'web', 'https://push.test.invalid/reports');
insert into storage.objects (bucket_id, name) values
  ('report-pictures', '00000000-0000-0000-0000-00000000b202/11111111-1111-4111-8111-111111111111.jpg');

do $$
declare
  coach constant text := '00000000-0000-0000-0000-00000000b201';
  client constant text := '00000000-0000-0000-0000-00000000b202';
  adm constant text := '00000000-0000-0000-0000-00000000b203';
  id1 uuid; id2 uuid; j jsonb; k text; n int;
begin
  perform pg_temp.as_user(client);
  id1 := public.report_send(jsonb_build_object('kind', 'problem', 'body', '  The button did nothing ', 'role', 'client',
    'screen', 'hub', 'platform', 'ios', 'version', 'abc1234', 'contact', false,
    'photo', client || '/11111111-1111-4111-8111-111111111111.jpg',
    'detail', jsonb_build_object('acts', jsonb_build_array('tab', 'cyOpen', 'add food', 'saveEntry'), 'w', 390, 'h', 844,
      'dark', true, 'online', true, 'agent', repeat('x', 900), 'weight', 81.4,
      'errs', jsonb_build_array(jsonb_build_object('n', 'TypeError', 'm', repeat('m', 900), 's', 'f a.js:1:1', 'food', 'porridge')))));
  select detail into j from public.feedback where id = id1;
  if j -> 'acts' <> '["tab", "saveEntry"]'::jsonb then raise exception 'only plain names, and none of the cycle: %', j; end if;
  if j ? 'weight' or j::text like '%porridge%' then raise exception 'something else was kept: %', j; end if;
  if char_length(j ->> 'agent') <> 300 or char_length(j -> 'errs' -> 0 ->> 'm') <> 300 then raise exception 'not cut: %', j; end if;
  if (select body from public.feedback where id = id1) <> 'The button did nothing' then raise exception 'not trimmed'; end if;
  if (select photo from public.feedback where id = id1) = '' then raise exception 'their own picture was lost'; end if;

  -- a picture of someone else's, or one that is not there, is not taken
  perform pg_temp.as_user(coach);
  id2 := public.report_send(jsonb_build_object('kind', 'idea', 'body', 'A dark icon', 'role', 'coach', 'contact', true,
    'photo', client || '/11111111-1111-4111-8111-111111111111.jpg'));
  if (select photo from public.feedback where id = id2) <> '' then raise exception 'another person''s picture was taken'; end if;
  if not public.report_picture_ok(coach || '/11111111-1111-4111-8111-111111111111.jpg')
    or public.report_picture_ok(client || '/11111111-1111-4111-8111-111111111111.jpg')
    or public.report_picture_ok(coach || '/holiday.png') then raise exception 'whose folder a picture may go in'; end if;
  if not pg_temp.refused($q$select public.report_send('{"kind":"problem","body":"ab"}')$q$, 'body') then raise exception 'too short was taken'; end if;
  if not pg_temp.refused($q$select public.report_send('{"kind":"rude","body":"hello"}')$q$, 'kind') then raise exception 'a kind not listed was taken'; end if;

  -- a person reads only their own; nobody but an admin reads the list, the faults or changes anything
  if jsonb_array_length(public.report_mine()) <> 1 then raise exception 'mine is not one'; end if;
  foreach k in array array['select public.report_admin_list()', 'select public.error_admin_list()', 'select public.report_admin_waiting()',
    format('select public.report_admin_set(%L, %L, null)', id1, 'fixed'), format('select public.error_admin_mark(%L, true)', repeat('a', 32))] loop
    if not pg_temp.refused(k, 'not_allowed') then raise exception 'open to anyone: %', k; end if;
  end loop;

  -- the admin was told of the problem, not of the idea, and with nothing of what was written
  select count(*) into n from public.push_queue where user_id = adm::uuid and kind = 'report';
  if n <> 1 then raise exception 'told % times', n; end if;
  if exists (select 1 from public.push_queue where kind = 'report' and (title || body) like '%button%') then
    raise exception 'the notification says what was written'; end if;

  perform pg_temp.as_user(adm);
  j := public.report_admin_waiting();
  if (j ->> 'reports')::int < 2 then raise exception 'waiting: %', j; end if;
  select x into j from jsonb_array_elements(public.report_admin_list()) x where x ->> 'id' = id1::text;
  if j ->> 'email' <> '' then raise exception 'an address given without a yes'; end if;
  select x into j from jsonb_array_elements(public.report_admin_list()) x where x ->> 'id' = id2::text;
  if j ->> 'email' <> 'coach@test.invalid' then raise exception 'the address is missing'; end if;

  -- an answer reaches the person once, and is unread again when it changes
  perform public.report_admin_set(id1, 'fixed', 'Fixed this morning.');
  perform pg_temp.as_user(client);
  j := public.report_mine() -> 0;
  if j ->> 'state' <> 'fixed' or not (j ->> 'reply_new')::boolean then raise exception 'the answer: %', j; end if;
  perform public.report_seen();
  if (public.report_mine() -> 0 ->> 'reply_new')::boolean then raise exception 'still unread'; end if;
  perform pg_temp.as_user(adm);
  perform public.report_admin_set(id1, 'closed');
  if (select reply from public.feedback where id = id1) <> 'Fixed this morning.' then raise exception 'the answer was lost'; end if;
  perform pg_temp.as_user(client);
  if (public.report_mine() -> 0 ->> 'reply_new')::boolean then raise exception 'unread with nothing new to read'; end if;

  -- one fault from two people is one row; fixed stays fixed for an old build, and comes back with a new one
  insert into public.client_errors (user_id, at, version, screen, name, message, stack, act) values
    (coach::uuid, now() - interval '3 hours', 'v1', 'home', 'TypeError', 'x is undefined', 'f a.js:1:1', 'saveEntry'),
    (client::uuid, now() - interval '2 hours', 'v1', 'hub', 'TypeError', 'x is undefined', 'g a.js:2:2', 'saveEntry');
  k := public.client_error_key('TypeError', 'x is undefined', 'saveEntry');
  perform pg_temp.as_user(adm);
  select x into j from jsonb_array_elements(public.error_admin_list()) x where x ->> 'key' = k;
  if (j ->> 'people')::int <> 2 or j ->> 'state' <> 'open' or j ->> 'stack' <> 'g a.js:2:2' then raise exception 'the fault: %', j; end if;
  perform public.error_admin_mark(k, true);
  update public.client_error_marks set at = now() - interval '1 hour' where key = k;
  insert into public.client_errors (user_id, version, screen, name, message, act) values (client::uuid, 'v1', 'hub', 'TypeError', 'x is undefined', 'saveEntry');
  select x into j from jsonb_array_elements(public.error_admin_list()) x where x ->> 'key' = k;
  if j ->> 'state' <> 'fixed' then raise exception 'an old build brought it back'; end if;
  insert into public.client_errors (user_id, version, screen, name, message, act) values (client::uuid, 'v2', 'hub', 'TypeError', 'x is undefined', 'saveEntry');
  select x into j from jsonb_array_elements(public.error_admin_list()) x where x ->> 'key' = k;
  if j ->> 'state' <> 'back' then raise exception 'a new build did not'; end if;

  -- twenty a day
  perform pg_temp.as_user(client);
  for n in 1..19 loop perform public.report_send('{"kind":"other","body":"again"}'); end loop;
  if not pg_temp.refused($q$select public.report_send('{"kind":"other","body":"again"}')$q$, 'too_much_feedback') then
    raise exception 'no limit'; end if;
end;
$$;

-- as the app's own role: an error is added for yourself only, with a plain button name and none of the cycle's
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000b201');
insert into public.client_errors (name, message, act) values ('Error', 'fine', 'saveEntry'), ('Error', 'fine', '');
do $$
begin
  if not pg_temp.refused($q$insert into public.client_errors (name, act) values ('Error', 'cyStart')$q$, 'row-level security') then
    raise exception 'a cycle button was named'; end if;
  if not pg_temp.refused($q$insert into public.client_errors (name, act) values ('Error', 'two eggs')$q$, 'row-level security') then
    raise exception 'words were taken as a button'; end if;
  if not pg_temp.refused('select * from public.client_error_marks', 'permission denied') then raise exception 'marks are open'; end if;
  if (select count(*) from storage.objects where bucket_id = 'report-pictures') <> 0 then raise exception 'another''s picture is open'; end if;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000b203');
  if (select count(*) from storage.objects where bucket_id = 'report-pictures') <> 1 then raise exception 'an admin cannot open it'; end if;
end;
$$;
reset role;
rollback;
\echo problem reports: all checks passed
