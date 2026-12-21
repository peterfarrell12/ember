-- Sales, rebuilt (round 4): the Instagram inbox behind a switch (ig_*). The instagram function's own half is in
-- instagram-handler.test.mjs. Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-instagram.sql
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
  ('00000000-0000-0000-0000-000000000ea0', 'coach@ig.invalid'),
  ('00000000-0000-0000-0000-000000000ea9', 'other@ig.invalid');
insert into public.coach_leads (ws, first, ig, src, stage, kind) values
  ('00000000-0000-0000-0000-000000000ea0', 'Orla', 'orla.runs', 'ig', 'new', 'new');

do $$
declare
  me constant uuid := '00000000-0000-0000-0000-000000000ea0';
  r jsonb;
  th uuid;
  th2 uuid;
  lid uuid;
begin
  assert (select value #>> '{}' from public.ember_settings where key = 'ig_inbox') = 'testers', 'starts on testers';
  assert not public.ig_offered(me), 'nobody is a tester until the owner adds them';
  assert pg_temp.refused($q$select public.ig_link_put('00000000-0000-0000-0000-000000000ea0', '17841400000000001', 'coachann', 'tok', now() + interval '60 days')$q$, 'not_offered'), 'not connected while not offered';
  insert into public.ig_testers (user_id) values (me);
  perform public.ig_link_put(me, '17841400000000001', 'CoachAnn', 'tok-1', now() + interval '60 days');

  -- the API reads none of it
  perform pg_temp.as_user(me::text);
  set local role authenticated;
  assert pg_temp.refused('select * from public.ig_links', 'permission denied'), 'the token is nobody''s to read';
  assert pg_temp.refused('select * from public.ig_messages', 'permission denied'), 'messages only through functions';
  r := public.ig_state();
  assert (r ->> 'offered')::boolean and (r ->> 'connected')::boolean and r ->> 'username' = 'coachann', 'connected as them';
  assert r::text not like '%tok-1%', 'the state never carries the token';
  reset role;

  -- a message in from someone new; twice is once
  r := public.ig_message_in('17841400000000001', '9001', 'm1', 'them', 'Hi, how much is coaching?', now() - interval '2 hours');
  th := (r ->> 'thread')::uuid;
  assert (r ->> 'fresh')::boolean, 'a new conversation';
  assert public.ig_message_in('17841400000000001', '9001', 'm1', 'them', 'Hi, how much is coaching?', now()) ->> 'skip' = 'seen', 'the same message twice is kept once';
  assert public.ig_message_in('17841400000000999', '9001', 'm9', 'them', 'x', now()) ->> 'skip' = 'no_link', 'an account nobody connected';
  -- the sender's name matches a lead already there: joined by itself, and the message is on their timeline
  perform public.ig_thread_name(th, 'Orla.Runs', 'Orla Byrne');
  select lead_id into lid from public.ig_threads where id = th;
  assert lid = (select id from public.coach_leads where first = 'Orla'), 'joined to Orla by her Instagram name';
  assert exists (select 1 from public.coach_lead_events e where e.lead_id = lid and e.kind = 'talk'
                   and e.body ->> 'ch' = 'ig' and e.body ->> 'dir' = 'them'), 'her message is on her timeline';

  -- someone else: listed, read, then added to Sales as a new lead with the messages so far
  r := public.ig_message_in('17841400000000001', '9002', 'm2', 'them', 'Saw your reel', now() - interval '30 hours');
  th2 := (r ->> 'thread')::uuid;
  perform public.ig_thread_name(th2, 'niamh_lifts', 'Niamh Kelly');
  perform pg_temp.as_user(me::text);
  set local role authenticated;
  r := public.ig_threads_list();
  assert jsonb_array_length(r) = 2, 'two conversations';
  assert (select sum((x ->> 'unread')::int) from jsonb_array_elements(r) x) = 2, 'two unread';
  r := public.ig_thread_read(th2);
  assert jsonb_array_length(r -> 'messages') = 1 and r #>> '{messages,0,t}' = 'Saw your reel', 'its message';
  assert (public.ig_state() ->> 'unread')::int = 1, 'reading it marks it read';
  lid := public.ig_thread_lead(th2, null, '', '');
  assert pg_temp.refused(format('select public.ig_thread_lead(%L, null, %L, %L)', th2, 'X', ''), 'joined'), 'joined only once';
  reset role;
  assert (select first from public.coach_leads where id = lid) = 'Niamh', 'named from Instagram';
  assert (select ig from public.coach_leads where id = lid) = 'niamh_lifts' and (select src from public.coach_leads where id = lid) = 'ig', 'their Instagram name and source';
  assert (select count(*) from public.coach_lead_events e where e.lead_id = lid and e.kind = 'talk') = 1, 'the message so far, once';

  -- a reply only inside the 24 hours since their last message
  assert public.ig_send_claim(me, th) ->> 'other' = '9001', 'Orla wrote two hours ago: a reply can go';
  assert public.ig_send_claim(me, th2) ->> 'error' = 'window_shut', 'Niamh wrote 30 hours ago: it cannot';
  perform public.ig_sent(me, th, 'out-1', 'Happy to help!', me);
  perform public.ig_sent(me, th, 'out-1', 'Happy to help!', me);
  assert (select count(*) from public.ig_messages where thread_id = th and dir = 'us') = 1, 'a reply kept once';
  assert (select last_dir from public.coach_leads where first = 'Orla') = 'us', 'the lead shows the team wrote last';
  assert (select kind from public.coach_leads where first = 'Orla') = 'working', 'answering someone new starts working them';

  -- someone outside reads nothing
  perform pg_temp.as_user('00000000-0000-0000-0000-000000000ea9');
  set local role authenticated;
  assert jsonb_array_length(public.ig_threads_list()) = 0, 'another person sees no conversation';
  assert pg_temp.refused(format('select public.ig_thread_read(%L)', th), 'not_found'), 'nor reads one';
  reset role;

  -- the switch off hides it; disconnecting removes conversations and messages, the timeline keeps its lines
  update public.ember_settings set value = '"off"'::jsonb where key = 'ig_inbox';
  perform pg_temp.as_user(me::text);
  set local role authenticated;
  assert jsonb_array_length(public.ig_threads_list()) = 0, 'off is off';
  reset role;
  update public.ember_settings set value = '"testers"'::jsonb where key = 'ig_inbox';
  perform pg_temp.as_user(me::text);
  set local role authenticated;
  perform public.ig_disconnect();
  reset role;
  assert not exists (select 1 from public.ig_threads where ws = me) and not exists (select 1 from public.ig_links where ws = me), 'all gone';
  assert exists (select 1 from public.coach_lead_events e where e.lead_id = lid and e.kind = 'talk'), 'the lead keeps its timeline';
end;
$$;

select 'all checks passed' as result;
rollback;
