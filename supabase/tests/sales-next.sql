-- Sales, the researched feature set: time to first reply in working time, the show rate said exactly, and
-- what follows in the same wave. Every rule here is the database's; the app's stand-in is held to the same
-- cases in web/test/salesreport.test.mjs.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-next.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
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
  ('00000000-0000-0000-0000-0000000009a1', 'owner@next.invalid'),
  ('00000000-0000-0000-0000-0000000009a2', 'stranger@next.invalid');

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000009a1';
  ws constant uuid := '00000000-0000-0000-0000-0000000009a1';
  r jsonb;
  x jsonb;
  a uuid;
  b uuid;
  c uuid;
  d uuid;
  e uuid;
  -- Monday 14 December 2026, nine in the morning in Dublin (UTC in winter)
  mon constant timestamptz := '2026-12-14 09:00:00+00';
begin
  perform pg_temp.as_user(u_owner);

  -- ---- working minutes: Monday to Friday, nine to six, until the owner says otherwise ----
  assert public.sales_work_mins(ws, mon + interval '1 hour', mon + interval '105 minutes') = 45, 'inside the day, minute for minute';
  assert public.sales_work_mins(ws, mon + interval '8 hours 30 minutes', mon + interval '24 hours 30 minutes') = 60, 'overnight is not counted';
  assert public.sales_work_mins(ws, mon - interval '3 days' + interval '8 hours', mon + interval '1 hour') = 120, 'nor the weekend';
  assert public.sales_work_mins(ws, mon - interval '2 days', mon - interval '1 day') = 0, 'a weekend enquiry has no clock yet';
  assert public.sales_work_mins(ws, mon, mon - interval '1 hour') = 0, 'nothing backwards';
  assert public.sales_work_mins(ws, '2026-06-15 07:00:00+00', '2026-06-15 08:30:00+00') = 30, 'summer time: nine in Dublin is eight UTC';
  assert (public.sales_reply_set(ws) ->> 'mins')::int = 60, 'an hour until set';

  -- the owner's own hours: Saturday and Sunday, ten to two, in London
  perform public.sales_settings_save('{"reply":{"mins":15,"days":[5,6,9],"from":"10:00","to":"14:00"},"tz":"Europe/London"}');
  r := public.sales_reply_set(ws);
  assert (r ->> 'mins')::int = 15 and r -> 'days' = '[5,6]'::jsonb and r ->> 'from' = '10:00' and r ->> 'tz' = 'Europe/London', 'the owner''s hours, cleaned';
  assert public.sales_work_mins(ws, mon, mon + interval '9 hours') = 0, 'a Monday is not a working day now';
  assert public.sales_work_mins(ws, mon - interval '2 days', mon - interval '1 day') = 240, 'a Saturday is';
  perform public.sales_settings_save('{"reply":{"mins":1,"from":"18:00","to":"09:00","days":"x"}}');
  r := public.sales_reply_set(ws);
  assert (r ->> 'mins')::int = 5 and r ->> 'from' = '09:00' and r ->> 'to' = '18:00' and r -> 'days' = '[0,1,2,3,4]'::jsonb, 'anything unsound falls back';
  perform public.sales_settings_save('{}');

  -- ---- first replies and the show rate, from sales_figures ----
  a := (public.sales_lead_save(ws, null, '{"first":"Aoife","src":"ig"}') ->> 'id')::uuid;
  b := (public.sales_lead_save(ws, null, '{"first":"Brian","src":"ig"}') ->> 'id')::uuid;
  c := (public.sales_lead_save(ws, null, '{"first":"Cara","src":"ref"}') ->> 'id')::uuid;
  d := (public.sales_lead_save(ws, null, '{"first":"Dan","src":"ref"}') ->> 'id')::uuid;
  e := (public.sales_lead_save(ws, null, '{"first":"Eve","src":"ref"}') ->> 'id')::uuid;
  update public.coach_leads set created_at = mon where id in (a, b);
  update public.coach_leads set created_at = mon + interval '1 hour' where id = c;
  update public.coach_leads set created_at = mon + interval '2 hours' where id = d;
  update public.coach_leads set created_at = mon, imported = true where id = e;
  -- answered after 60, 180 and 30 working minutes; Dan not yet; Eve was imported, so her arrival was not seen
  update public.coach_leads set first_touch = mon + interval '1 hour' where id = a;
  update public.coach_leads set first_touch = mon + interval '3 hours' where id = b;
  update public.coach_leads set first_touch = mon + interval '90 minutes' where id = c;
  update public.coach_leads set first_touch = mon + interval '12 minutes' where id = e;
  r := public.sales_figures(ws, '2026-12-14', '2026-12-14', '');
  x := r -> 'rows' -> 0;
  assert (x ->> 'leads')::int = 5 and (x ->> 'contacted')::int = 4, 'five came in, four answered';
  assert (x ->> 'replied')::int = 3 and (x ->> 'replyMed')::int = 60, 'three timed, the middle one an hour';
  r := public.sales_figures(ws, '2026-12-14', '2026-12-14', 'src');
  assert (select (y ->> 'replyMed')::int from jsonb_array_elements(r -> 'rows') y where y ->> 'k' = 'ig') = 120, 'by source: the middle of 60 and 180';
  assert (select (y ->> 'replyMed')::int from jsonb_array_elements(r -> 'rows') y where y ->> 'k' = 'ref') = 30, 'and 30 for the other';
  r := public.sales_figures(ws, '2026-11-01', '2026-11-30', '');
  assert (r -> 'rows' -> 0 ->> 'replied')::int = 0 and r -> 'rows' -> 0 -> 'replyMed' = 'null'::jsonb, 'nobody answered, no time said';

  -- a call booked for someone nobody had answered is their first reply; it never moves an earlier one
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at) values (d, ws, mon + interval '3 hours', mon + interval '150 minutes');
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at) values (a, ws, mon + interval '4 hours', mon + interval '5 hours');
  assert (select first_touch from public.coach_leads where id = d) = mon + interval '150 minutes', 'booking a call answers them';
  assert (select first_touch from public.coach_leads where id = a) = mon + interval '1 hour', 'the first reply stays the first';
  -- a call the person booked themselves is not the team answering them
  update public.coach_leads set first_touch = null where id = d;
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at, body, cancelled_at) values (d, ws, mon + interval '7 hours', mon + interval '130 minutes', '{"by":"lead"}', now());
  assert (select first_touch from public.coach_leads where id = d) is null, 'their own booking answers nobody';
  update public.coach_leads set first_touch = mon + interval '150 minutes' where id = d;

  -- showed out of showed and no shows: no answer yet, and a call still to come, are in neither
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at, outcome, outcome_at) values
    (b, ws, mon + interval '5 hours', mon, 'showed', now()),
    (c, ws, mon + interval '6 hours', mon, 'no_show', now());
  insert into public.coach_calls (lead_id, ws, starts_at, booked_at) values (e, ws, now() + interval '2 days', now());
  r := public.sales_figures(ws, '2026-12-14', (now() + interval '3 days')::date, '');
  x := r -> 'rows' -> 0;
  assert (x ->> 'due')::int = 5 and (x ->> 'showed')::int = 1 and (x ->> 'noshow')::int = 1 and (x ->> 'noout')::int = 2,
    'five due: one showed, one did not, two unanswered, one to come';

  -- a stranger still reads nothing, and nobody calls the helpers directly
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000009a2');
  assert pg_temp.refused(format('select public.sales_figures(%L, %L, %L)', ws, '2026-12-14', '2026-12-14'), 'not_allowed'), 'a stranger reads no figures';
  set local role authenticated;
  assert pg_temp.refused(format('select public.sales_work_mins(%L, now(), now())', ws), 'permission denied'), 'nor the working clock';
  assert pg_temp.refused(format('select public.sales_reply_set(%L)', ws), 'permission denied'), 'nor the hours';
  reset role;
end;
$$;

-- ---- what a lead is emailed about their booking, and what the team is notified of ----
do $$
#variable_conflict use_variable
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000009a1';
  ws constant uuid := '00000000-0000-0000-0000-0000000009a1';
  l uuid;
  l2 uuid;
  k uuid;
  k2 uuid;
  mk text;
  t0 timestamptz := date_trunc('hour', now()) + interval '5 days';
  r jsonb;
  n integer;
begin
  perform pg_temp.as_user(u_owner);
  insert into public.push_subs (user_id, kind, token) values (ws, 'fcm', 'a-device-token-for-the-owner');
  l := (public.sales_lead_save(ws, null, '{"first":"Fiona","last":"Walsh","email":"fiona@next.invalid","src":"ig"}') ->> 'id')::uuid;
  l2 := (public.sales_lead_save(ws, null, '{"first":"Gary","src":"ig"}') ->> 'id')::uuid;

  -- with Ember's switch off, or email not switched on, a booking queues no email
  update public.ember_settings set value = 'false'::jsonb where key = 'sales_public';
  insert into public.coach_calls (lead_id, ws, starts_at, body) values (l, ws, t0, '{"n":"Discovery call"}') returning id into k;
  assert not exists (select 1 from public.email_queue q where q.ws = ws), 'nothing queued while the lead''s side is off';
  assert (select mail_hash from public.coach_calls where id = k) is not null, 'the call has its email key all the same';
  delete from public.coach_calls where id = k;
  update public.ember_settings set value = 'true'::jsonb where key = 'sales_public';
  insert into public.coach_calls (lead_id, ws, starts_at, body) values (l, ws, t0, '{"n":"Discovery call"}') returning id into k;
  assert not exists (select 1 from public.email_queue q where q.ws = ws), 'nor while email is not switched on';
  delete from public.coach_calls where id = k;
  delete from public.push_queue where user_id = ws;
  perform public.email_ready(true, 'resend', 'coach.embertrain.test');

  -- booked: one confirmation now, a reminder the day before and one an hour before
  insert into public.coach_calls (lead_id, ws, starts_at, mins, lead_tz, body)
    values (l, ws, t0, 30, 'Europe/London', '{"n":"Discovery call","where":"Video call","link":"https://meet.example.test/abc"}')
    returning id into k;
  assert (select count(*) from public.email_queue q where q.ws = ws and q.kind = 'call_booked' and q.to_email = 'fiona@next.invalid') = 1, 'one confirmation';
  assert (select array_agg(q.send_at order by q.send_at) from public.email_queue q where q.ws = ws and q.kind = 'call_reminder')
         = array[t0 - interval '24 hours', t0 - interval '1 hour'], 'a reminder the day before and one an hour before';
  select q.vars into r from public.email_queue q where q.ws = ws and q.kind = 'call_booked';
  assert r ->> 'first' = 'Fiona' and r ->> 'n' = 'Discovery call' and r ->> 'tz' = 'Europe/London' and (r ->> 'mins')::int = 30
     and r ->> 'join' = 'https://meet.example.test/abc' and r ->> 'when' ~ ' at \d\d:\d\d$', 'names, the time in their zone, where and the link';
  assert not (r ? 'last') and not (r ? 'email') and not (r ? 'worth'), 'and nothing else about them';
  mk := r ->> 'key';
  assert mk ~ '^[0-9a-f]{36}$' and public.sales_call_by_key(mk) = k, 'the key in the email opens that call';
  assert public.sales_pub_call(mk) ->> 'n' = 'Discovery call', 'on the lead''s own page';
  assert public.sales_pub_call(repeat('0', 36)) ->> 'error' = 'not_found' and public.sales_call_by_key('') is null, 'and no other key does';

  -- the team: a call booked by someone else is said; 15 minutes before and ten minutes past are waiting
  assert (select count(*) from public.push_queue q where q.user_id = ws and q.kind = 'sale_call' and q.key = 'scb:' || k) = 1, 'the owner is told a call was booked';
  assert (select q.title || '|' || q.body from public.push_queue q where q.key = 'scb:' || k) = 'Fiona|Booked a call', 'a first name and the kind of thing only';
  assert (select count(*) from public.push_queue q where q.user_id = ws and q.sent_at is null and (q.key like 'scs:' || k || ':%' or q.key like 'scn:' || k || ':%')) = 2, 'and the two that wait for its time';
  assert (select q.body from public.push_queue q where q.key like 'scn:' || k || ':%') like 'Did they show?%', 'ten minutes past: did they show';

  -- moved: the old reminders are taken back, so exactly one set is left, with one email saying it moved
  update public.coach_calls set starts_at = t0 + interval '2 days', moved_at = now() where id = k;
  assert (select array_agg(q.send_at order by q.send_at) from public.email_queue q where q.ws = ws and q.kind = 'call_reminder' and q.state = 'queued')
         = array[t0 + interval '1 day', t0 + interval '47 hours'], 'a moved call leaves exactly one set of reminders';
  assert (select count(*) from public.email_queue q where q.ws = ws and q.kind = 'call_moved') = 1, 'and one email that it moved';
  assert (select q.vars ->> 'key' from public.email_queue q where q.ws = ws and q.kind = 'call_moved') = mk, 'with the same link';
  assert (select count(*) from public.push_queue q where q.user_id = ws and q.sent_at is null and (q.key like 'scs:' || k || ':%' or q.key like 'scn:' || k || ':%')) = 2, 'the waiting notifications moved with it';
  -- moved again and back within the minute: still one set
  update public.coach_calls set starts_at = t0 + interval '3 days' where id = k;
  update public.coach_calls set starts_at = t0 + interval '2 days' where id = k;
  assert (select count(*) from public.email_queue q where q.ws = ws and q.kind = 'call_reminder' and q.state = 'queued') = 2, 'however often it moves';

  -- a reminder already sent is never taken back, and never sent twice for the same time
  update public.email_queue q set state = 'sent', sent_at = now() where q.ws = ws and q.kind = 'call_reminder' and q.ref like '%:r24:%';
  update public.coach_calls set starts_at = t0 + interval '3 days' where id = k;
  update public.coach_calls set starts_at = t0 + interval '2 days' where id = k;
  assert (select count(*) from public.email_queue q where q.ws = ws and q.kind = 'call_reminder' and q.ref like '%:r24:' || floor(extract(epoch from t0 + interval '2 days'))::bigint || '"') = 1, 'a sent reminder is not repeated';

  -- a call booked close to its time: no day-before reminder, and none at all inside the hour
  insert into public.coach_calls (lead_id, ws, starts_at) values (l, ws, now() + interval '3 hours') returning id into k2;
  assert (select array_agg(q.vars ->> 'lead') from public.email_queue q where q.kind = 'call_reminder' and q.ref like '"call:' || k2 || ':%') = array['hour'], 'three hours out: only the hour-before one';
  delete from public.coach_calls where id = k2;
  insert into public.coach_calls (lead_id, ws, starts_at) values (l, ws, now() + interval '30 minutes') returning id into k2;
  assert not exists (select 1 from public.email_queue q where q.kind = 'call_reminder' and q.ref like '"call:' || k2 || ':%' and q.state = 'queued'), 'half an hour out: none';

  -- how it went has been said: the waiting notifications and reminders go
  update public.coach_calls set outcome = 'showed', outcome_at = now() where id = k2;
  assert not exists (select 1 from public.push_queue q where q.sent_at is null and q.key like 'sc_:' || k2 || ':%'), 'nobody is asked whether they showed once it is said';

  -- called off: every waiting email about it is taken back and one says it is off
  update public.coach_calls set cancelled_at = now(), cancelled_by = 'team' where id = k;
  assert not exists (select 1 from public.email_queue q where q.ws = ws and q.state = 'queued' and q.kind in ('call_reminder', 'call_moved', 'call_booked') and q.ref like '"call:' || k || ':%'), 'a cancelled call leaves nothing waiting';
  assert (select count(*) from public.email_queue q where q.ws = ws and q.kind = 'call_cancelled') = 1, 'but one email that it is off';
  assert not exists (select 1 from public.push_queue q where q.sent_at is null and q.key like 'sc_:' || k || ':%' and q.key not like 'scb:%'), 'and no notification waits for it';

  -- someone with no email is booked like anyone else, with nothing queued; the workspace can switch emails off
  select count(*) into n from public.email_queue;
  insert into public.coach_calls (lead_id, ws, starts_at) values (l2, ws, t0);
  assert (select count(*) from public.email_queue) = n, 'no address, no email';
  perform public.sales_settings_save('{"calls":{"mail":false}}');
  insert into public.coach_calls (lead_id, ws, starts_at) values (l, ws, t0 + interval '9 days');
  assert (select count(*) from public.email_queue) = n, 'the workspace said no booking emails';
  perform public.sales_settings_save('{}');

  -- an enquiry: one email to them, once, and one notification
  insert into public.coach_lead_events (lead_id, ws, kind, body) values (l, ws, 'enquiry', '{"t":"Hello"}');
  insert into public.coach_lead_events (lead_id, ws, kind, body) values (l, ws, 'enquiry', '{"t":"Hello again","again":true}');
  assert (select count(*) from public.email_queue q where q.ws = ws and q.kind = 'enquiry' and q.to_email = 'fiona@next.invalid') = 1, 'one "we got your message", however often they ask';
  assert (select q.title || '|' || q.body || '|' || q.url from public.push_queue q where q.key = 'sle:' || l) = 'Fiona|Asked about coaching|sl:' || l, 'and the owner is told once';

  -- someone who took a download is sent it by the coach's page, so no second email goes from here
  select count(*) into n from public.email_queue;
  update public.coach_leads x set email = 'gary@next.invalid', src = 'download' where x.id = l2;
  insert into public.coach_lead_events (lead_id, ws, kind, body) values (l2, ws, 'enquiry', '{}');
  assert (select count(*) from public.email_queue) = n, 'a download asks for no confirmation of its own';
  assert (select q.body from public.push_queue q where q.key = 'sle:' || l2) = 'Took your download', 'and the owner is told what it was';

  -- what keeps it off is an admin's to read
  assert pg_temp.refused('select public.sales_admin_state()', 'not_allowed'), 'not a coach''s';
  insert into public.ember_admins (user_id) values (ws);
  r := public.sales_admin_state();
  assert (r ->> 'pub')::boolean and (r ->> 'email')::boolean and (r ->> 'waiting')::int >= 1, 'the switches as they stand';

  -- what stood in the way, counted: lost reasons and the objections raised on calls, by their fixed words
  update public.coach_leads x set kind = 'lost', stage = 'lost', lost_reason = 'price', stage_at = now() where x.id = l2;
  update public.coach_calls c set body = c.body || '{"obj":["price","timing"]}'
   where c.id = (select c2.id from public.coach_calls c2 where c2.lead_id = l and c2.cancelled_at is null order by c2.starts_at limit 1);
  r := public.sales_why(ws, current_date - 1, current_date + 30);
  assert r -> 'lost' = '[{"k":"price","n":1}]'::jsonb, 'one lost to the price: ' || r::text;
  assert r -> 'obj' = '[{"k":"price","n":1},{"k":"timing","n":1}]'::jsonb, 'two objections on one call: ' || r::text;
  assert public.sales_why(ws, current_date - 30, current_date - 20) = jsonb_build_object('from', current_date - 30, 'to', current_date - 20, 'lost', '[]'::jsonb, 'obj', '[]'::jsonb), 'nothing in a period nothing happened in';
  assert pg_temp.refused(format('select public.sales_why(%L, current_date, current_date - 1)', ws), 'bad_period'), 'a period runs forwards';

  -- after they book: the coach's line as text, and a link only when it is https
  perform public.sales_settings_save('{"pub":{"after":"  Bring a week of what you eat.  ","afterLink":"http://plain.example/x"}}');
  assert public.sales_pub_after(ws) = '{"line":"Bring a week of what you eat.","link":""}'::jsonb, 'a link that is not https is not shown: ' || coalesce(public.sales_pub_after(ws)::text, 'null');
  perform public.sales_settings_save('{"pub":{"after":"","afterLink":"https://video.example/intro"}}');
  assert public.sales_pub_after(ws) ->> 'link' = 'https://video.example/intro', 'the coach''s own link';
  assert public.sales_pub_call(mk) #>> '{after,link}' = 'https://video.example/intro', 'and it is on the lead''s own call page';
  perform public.sales_settings_save('{}');
  assert public.sales_pub_after(ws) is null, 'nothing written, nothing shown';

  set local role authenticated;
  assert pg_temp.refused(format('select public.sales_pub_after(%L)', ws), 'permission denied'), 'the helper is the server''s';
  assert pg_temp.refused(format('select public.sales_mail_key(%L)', k), 'permission denied'), 'nobody works out a key';
  assert pg_temp.refused('select * from public.sales_mail_secret', 'permission denied'), 'or reads the secret';
  assert pg_temp.refused(format('select public.sales_call_by_key(%L)', mk), 'permission denied'), 'or looks a call up by one';
  reset role;
end;
$$;

select 'all checks passed' as result;
rollback;
