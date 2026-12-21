-- Push notifications: devices, settings, quiet hours, what each happening queues, and that nothing goes twice.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/push.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000f00c1', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000f00c2', 'client@test.invalid'),
  ('00000000-0000-0000-0000-0000000f00c3', 'nodevice@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, tz) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000f00c1', '00000000-0000-0000-0000-0000000f00c2',
   'PUSHAAA1', 'active', 'Dara Coach', 'Aoife Byrne', 'Europe/Dublin'),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000f00c1', '00000000-0000-0000-0000-0000000f00c3',
   'PUSHAAA2', 'active', 'Dara Coach', 'Cian', null);

-- act as someone, as the app's signed-in session does
create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.queued(p_user uuid, p_key text) returns public.push_queue language sql as $$
  select * from public.push_queue q where q.user_id = p_user and q.key = p_key;
$$;

do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000f00c1';
  client uuid := '00000000-0000-0000-0000-0000000f00c2';
  lonely uuid := '00000000-0000-0000-0000-0000000f00c3';
  link uuid := '40000000-0000-0000-0000-000000000001';
  q public.push_queue;
  mid bigint;
  n integer;
  t timestamptz;
  c record;
begin
  -- the app cannot read or write the queue, nor claim from it
  if has_table_privilege('authenticated', 'public.push_queue', 'select')
     or has_table_privilege('authenticated', 'public.push_queue', 'insert')
     or has_function_privilege('authenticated', 'public.push_claim(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.push_add(uuid, text, text, text, text, text, text, timestamptz, text)', 'execute')
     or has_table_privilege('authenticated', 'public.push_subs', 'insert')
     or has_table_privilege('authenticated', 'public.push_keys', 'select')
     or has_function_privilege('authenticated', 'public.push_vapid(text, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.push_web_key()', 'execute') then
    raise exception 'the app can reach the queue or write devices directly';
  end if;

  -- Ember's web push key: kept once, the first wins, and the app is given only the public half
  perform public.push_vapid(repeat('P', 87), repeat('d', 43));
  perform public.push_vapid(repeat('Q', 87), repeat('e', 43));
  if public.push_web_key() <> repeat('P', 87) then raise exception 'the web push key was replaced'; end if;

  -- quiet hours: 22 to 7 in Dublin. 23:30 moves to 07:00 next morning, 06:00 to 07:00 that day, 12:00 stays
  t := public.push_quiet_end('2026-12-07 23:30:00+00', 'Europe/Dublin', true, 22, 7);
  if t <> '2026-12-08 07:00:00+00' then raise exception 'late night went to %', t; end if;
  t := public.push_quiet_end('2026-12-08 06:00:00+00', 'Europe/Dublin', true, 22, 7);
  if t <> '2026-12-08 07:00:00+00' then raise exception 'early morning went to %', t; end if;
  t := public.push_quiet_end('2026-12-08 12:00:00+00', 'Europe/Dublin', true, 22, 7);
  if t <> '2026-12-08 12:00:00+00' then raise exception 'midday moved to %', t; end if;
  t := public.push_quiet_end('2026-12-07 23:30:00+00', 'Europe/Dublin', false, 22, 7);
  if t <> '2026-12-07 23:30:00+00' then raise exception 'quiet hours off still moved it'; end if;
  -- a daytime quiet stretch (13 to 14) and a zone nobody has heard of (read as Ireland)
  t := public.push_quiet_end('2026-07-01 12:30:00+00', 'Nowhere/Else', true, 13, 14);
  if t <> '2026-07-01 13:00:00+00' then raise exception 'a summer lunchtime went to %', t; end if;
  if public.push_first('  Aoife Byrne ') <> 'Aoife' or public.push_first('') <> 'A client' then
    raise exception 'first names wrong';
  end if;

  -- devices: saved by the person, refused when not a real one, and moved to whoever registered it last
  perform pg_temp.as_user(coach);
  perform public.push_sub_save('web', 'https://push.example.test/coach-1', 'BPkey', 'authkey', 'Chrome on a Mac', 'Europe/Dublin');
  perform public.push_sub_save('apns', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', null, null, 'iPhone', null);
  begin
    perform public.push_sub_save('web', 'http://not-secure.test/x', 'k', 'a', '', null);
    raise exception 'an http endpoint was taken';
  exception when others then
    if sqlerrm <> 'bad device' then raise; end if;
  end;
  perform pg_temp.as_user(client);
  perform public.push_sub_save('fcm', 'client-android-token-1', null, null, 'Android', null);
  if (select count(*) from public.push_subs where user_id = coach) <> 2 then raise exception 'the coach has the wrong devices'; end if;
  -- quiet hours off for both, so what follows is due at once
  perform public.push_prefs_save('{"lead": "off", "alert": "bell", "nonsense": "push", "pay": "loud"}'::jsonb, false, 22, 7, false, null);
  if (select kinds from public.push_prefs where user_id = client) <> '{"lead": "off", "alert": "bell"}'::jsonb then
    raise exception 'unknown kinds or levels were kept: %', (select kinds from public.push_prefs where user_id = client);
  end if;
  perform pg_temp.as_user(coach);
  perform public.push_prefs_save('{"lead": "off"}'::jsonb, false, 22, 7, false, null);
  if (select tz from public.push_prefs where user_id = coach) <> 'Europe/Dublin' then raise exception 'saving settings lost the zone'; end if;

  -- a message from the client: to the coach, first name and kind, never the words
  perform pg_temp.as_user(client);
  insert into public.coach_messages (link_id, sender, body) values (link, client, 'I weighed 71.2 kg today') returning id into mid;
  q := pg_temp.queued(coach, 'msg:' || mid);
  if q.id is null or q.title <> 'Aoife' or q.body <> 'Sent you a message' or q.url <> 'msg:' || link then
    raise exception 'message to the coach queued as %', row_to_json(q);
  end if;
  -- with previews on, the first words; the client is never told about their own message
  perform pg_temp.as_user(coach);
  perform public.push_prefs_save('{"lead": "off"}'::jsonb, false, 22, 7, true, null);
  insert into public.coach_messages (link_id, sender, body) values (link, client, 'Can we move the call?') returning id into mid;
  if (pg_temp.queued(coach, 'msg:' || mid)).body <> 'Can we move the call?' then raise exception 'preview not used'; end if;
  if exists (select 1 from public.push_queue where user_id = client and key like 'msg:%') then
    raise exception 'the sender was told about their own message';
  end if;
  -- a message from the coach: to the client, under the coach's name. The check-in's own message is left to the round
  insert into public.coach_messages (link_id, sender, body) values (link, coach, 'Great week') returning id into mid;
  q := pg_temp.queued(client, 'msg:' || mid);
  if q.title <> 'Dara Coach' or q.body <> 'Sent you a message' then raise exception 'message to the client queued as %', row_to_json(q); end if;
  insert into public.coach_messages (link_id, sender, body, ref) values (link, coach, 'Check-in time', '{"k": "ck", "auto": 1}') returning id into mid;
  if (pg_temp.queued(client, 'msg:' || mid)).id is not null then
    raise exception 'the check-in message was pushed as a message as well';
  end if;
  -- a video with no words: says it is a video, and nothing more
  insert into public.coach_messages (link_id, sender, body, media)
    values (link, coach, '', jsonb_build_object('k', 'video', 'path', coach || '/' || link || '/v.mp4', 'mime', 'video/mp4'))
    returning id into mid;
  q := pg_temp.queued(client, 'msg:' || mid);
  if q.body <> 'Sent you a video' then raise exception 'a video queued as %', row_to_json(q); end if;

  -- someone with no device: nothing is queued at all
  insert into public.coach_messages (link_id, sender, body) values ('40000000-0000-0000-0000-000000000002', coach, 'Hello') returning id into mid;
  if exists (select 1 from public.push_queue where user_id = lonely) then raise exception 'queued for someone with no device'; end if;

  -- a check-in in, a form in, and the round that opens a check-in
  insert into public.coach_checkins (id, link_id, week, kind) values ('50000000-0000-0000-0000-000000000001', link, '2026-11-30', 'checkin');
  if (pg_temp.queued(coach, 'ck:50000000-0000-0000-0000-000000000001')).body <> 'Sent a check-in' then raise exception 'check-in not queued'; end if;
  insert into public.coach_checkins (id, link_id, week, kind) values ('50000000-0000-0000-0000-000000000002', link, '2026-11-30', 'consult');
  if (pg_temp.queued(coach, 'ck:50000000-0000-0000-0000-000000000002')).body <> 'Sent a form' then raise exception 'form not queued'; end if;
  insert into public.coach_ck_rounds (link_id, week, due_at) values (link, '2026-12-07', now());
  if (pg_temp.queued(client, 'ckdue:' || link || ':2026-12-07')).body <> 'Your check-in is ready' then raise exception 'round not queued'; end if;

  -- a kind turned off is never queued
  insert into public.coach_applications (id, coach_id, user_id, name) values ('60000000-0000-0000-0000-000000000001', coach, lonely, 'Sam Doyle');
  if exists (select 1 from public.push_queue where user_id = coach and kind = 'lead') then raise exception 'a lead was queued though off'; end if;

  -- a call booked, and a payment started, never with the sum
  insert into public.coach_slots (id, coach_id, starts_at) values ('70000000-0000-0000-0000-000000000001', coach, now() + interval '30 minutes');
  update public.coach_slots set link_id = link, booked_at = now() where id = '70000000-0000-0000-0000-000000000001';
  if (pg_temp.queued(coach, 'call:70000000-0000-0000-0000-000000000001:' || link)).body not like 'Booked a call, %' then
    raise exception 'booking not queued';
  end if;
  insert into public.pay_requests (id, code, coach_id, link_id, name, amount, currency, every)
    values ('80000000-0000-0000-0000-000000000001', 'PAYCODE0000000000000001', coach, link, 'Monthly coaching', 9900, 'eur', 'month');
  update public.pay_requests set status = 'active' where id = '80000000-0000-0000-0000-000000000001';
  q := pg_temp.queued(coach, 'pay:80000000-0000-0000-0000-000000000001:active');
  if q.body <> 'Started paying' or q.body like '%99%' then raise exception 'payment queued as %', row_to_json(q); end if;

  -- an invitation accepted
  update public.coach_links set accepted_at = now() where id = link;
  if (pg_temp.queued(coach, 'join:' || link)).body <> 'Accepted your invitation' then raise exception 'accept not queued'; end if;

  -- the minute's tick: a call within the hour to both, each once however often it runs
  perform public.push_tick();
  perform public.push_tick();
  if (select count(*) from public.push_queue where key = 'soon:70000000-0000-0000-0000-000000000001') <> 2 then
    raise exception 'call reminders: %', (select count(*) from public.push_queue where key like 'soon:%');
  end if;
  -- a check-in two days past its day, unanswered: late, to the coach, once
  insert into public.coach_ck_rounds (link_id, week, due_at) values (link, '2026-12-14', now() - interval '50 hours');
  perform public.push_tick();
  perform public.push_tick();
  if (select count(*) from public.push_queue where user_id = coach and kind = 'cklate') <> 1 then raise exception 'late check-in not queued once'; end if;

  -- Later: at the time asked, moved when asked again, and taken back by Undo
  perform pg_temp.as_user(coach);
  perform public.push_later('row-1', now() + interval '1 day', 'Aoife', 'Check-in to answer', 'c:' || link);
  perform public.push_later('row-1', now() + interval '3 days', 'Aoife', 'Check-in to answer', 'c:' || link);
  q := pg_temp.queued(coach, 'later:row-1');
  if q.due_at < now() + interval '2 days' then raise exception 'Later was not moved'; end if;
  perform public.push_later_drop('row-1');
  if (pg_temp.queued(coach, 'later:row-1')).id is not null then raise exception 'Undo did not take Later back'; end if;
  -- quiet hours hold what falls inside them. They are set round the hour it is now, so they end at least an
  -- hour away whatever time the test runs (0 to 23 ended within the minute when it ran at 22:59)
  n := extract(hour from now() at time zone 'Europe/Dublin')::integer;
  perform public.push_prefs_save('{}'::jsonb, true, n, (n + 2) % 24, false, 'Europe/Dublin');
  perform public.push_later('row-2', now(), 'Aoife', 'Check-in to answer', '');
  if (pg_temp.queued(coach, 'later:row-2')).due_at < now() + interval '59 minutes' then
    raise exception 'quiet hours did not hold the notification';
  end if;

  -- claiming: what is due comes once, with the person's devices, and never again
  n := 0;
  for c in select * from public.push_claim(500) loop
    n := n + 1;
    if c.kind = 'msg' and c.title = 'Aoife' and jsonb_array_length(c.subs) <> 2 then raise exception 'the coach''s devices not given'; end if;
  end loop;
  if n < 8 then raise exception 'only % claimed', n; end if;
  if exists (select 1 from public.push_claim(500)) then raise exception 'claimed twice'; end if;
  -- a passing failure is tried again later; a device that is gone is removed
  perform public.push_retry(array[(pg_temp.queued(coach, 'join:' || link)).id]);
  if (pg_temp.queued(coach, 'join:' || link)).sent_at is not null then raise exception 'retry did not reopen the row'; end if;
  perform public.push_gone(array[(select id from public.push_subs where token = 'client-android-token-1')]);
  if exists (select 1 from public.push_subs where user_id = client) then raise exception 'a gone device was kept'; end if;

  -- a device given up, and only by its owner
  perform pg_temp.as_user(client);
  perform public.push_sub_drop('https://push.example.test/coach-1');
  if not exists (select 1 from public.push_subs where token = 'https://push.example.test/coach-1') then
    raise exception 'someone else removed the coach''s device';
  end if;
  perform pg_temp.as_user(coach);
  perform public.push_sub_drop('https://push.example.test/coach-1');
  if exists (select 1 from public.push_subs where token = 'https://push.example.test/coach-1') then raise exception 'drop did not remove it'; end if;
  raise notice 'all checks passed';
end;
$$;

rollback;
