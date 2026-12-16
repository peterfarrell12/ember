-- Marketing's follow-up sets: a run walked to its end, stopped by each stop reason, one set a person, and a
-- set switched off sending nothing more.
-- Runs in one transaction and rolls everything back; a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
-- a lead through the page's door, agreed and confirmed
create function pg_temp.lead(ws_ uuid, first_ text, email_ text, src_ text default 'page') returns uuid language plpgsql as $$
declare id_ uuid;
begin
  id_ := public.sales_lead_inbound(ws_, jsonb_build_object('first', first_, 'email', email_, 'src', src_));
  perform public.email_consent_put(ws_, email_, 'marketing', 'coach', '', '{"said":{"how":"asked"}}'::jsonb, true);
  return id_;
end; $$;
-- every run due now
create function pg_temp.due() returns void language sql as $$
  update public.mkt_set_runs set next_at = now() - interval '1 minute' where state = 'on';
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000d5a1', 'owner@sets.invalid'),
  ('00000000-0000-0000-0000-00000000d5a2', 'other@sets.invalid'),
  ('00000000-0000-0000-0000-00000000d5a3', 'client@sets.invalid');

do $$
declare
  ws_ constant uuid := '00000000-0000-0000-0000-00000000d5a1';
  r jsonb;
  f text;
  e1 uuid; e2 uuid; e3 uuid;
  a uuid; b uuid; c uuid; d uuid; g uuid; h uuid; i uuid; kim uuid; m uuid;
  n integer;
  t timestamptz;
begin
  -- ---------- nobody reads the tables, and the clock is the server's ----------
  foreach f in array array['mkt_sets', 'mkt_set_runs'] loop
    if has_table_privilege('authenticated', 'public.' || f, 'select') or has_table_privilege('anon', 'public.' || f, 'select') then
      raise exception 'the app can read %', f;
    end if;
  end loop;
  foreach f in array array['mkt_set_tick()', 'mkt_set_start(uuid, text, uuid)', 'mkt_set_stop_why(public.mkt_set_runs)'] loop
    if has_function_privilege('authenticated', 'public.' || f, 'execute') then raise exception 'the app can call %', f; end if;
  end loop;

  perform public.email_ready(true, 'resend', 'coach.embertrain.test');
  update public.ember_settings set value = 'true'::jsonb where key = 'email_marketing';
  insert into public.email_senders (coach_id, from_name, reply_to, reply_ok, biz, addr)
    values (ws_, 'Mara Coach', 'mara@studio.test', true, 'Mara Coaching', '1 Main Street, Castlerea');

  perform pg_temp.as_user(ws_::text);
  r := public.mkt_sets();
  assert jsonb_array_length(r) = 3 and r -> 0 ->> 'k' = 'download' and not (r -> 1 ->> 'on')::boolean, 'three sets, all off: ' || r::text;

  -- ---------- a set cannot go on empty, with a prompt left, or untested ----------
  assert public.mkt_set_on('enquiry', true) ->> 'no' = 'empty', 'an empty set went on';
  e1 := (public.mkt_set_email_add('enquiry', '{"gap":0,"name":"Hello","subject":"[Your subject]","blocks":[{"t":"p","x":"Hi {first_name}, [one line about you]"}]}'::jsonb) ->> 'id')::uuid;
  e2 := (public.mkt_set_email_add('enquiry', '{"gap":2,"name":"A story","subject":"How it works","blocks":[{"t":"p","x":"Here is how I work."}]}'::jsonb) ->> 'id')::uuid;
  e3 := (public.mkt_set_email_add('enquiry', '{"gap":3,"name":"Last","subject":"Still thinking?","blocks":[{"t":"p","x":"No rush."}]}'::jsonb) ->> 'id')::uuid;
  assert (select count(*) from jsonb_array_elements(public.mkt_campaigns()) x) = 0, 'a set''s emails are in the campaigns list';
  r := public.mkt_set_on('enquiry', true);
  assert r ->> 'no' = 'prompt' and (r ->> 'step')::int = 1, 'a prompt left did not stop it: ' || r::text;
  perform public.mkt_campaign_save(e1, '{"subject":"Thanks for asking","blocks":[{"t":"p","x":"Hi {first_name}, good to hear from you."}]}'::jsonb);
  r := public.mkt_set_on('enquiry', true);
  assert r ->> 'no' = 'no_test' and (r ->> 'step')::int = 1, 'an untested email did not stop it: ' || r::text;
  perform public.mkt_campaign_test(e1);
  perform public.mkt_campaign_test(e2);
  perform public.mkt_campaign_test(e3);
  -- an email of a set is never sent as a campaign
  begin
    update public.email_campaigns set state = 'scheduled', send_at = now() where id = e1;
    raise exception 'a set''s email was sent as a campaign';
  exception when others then
    if sqlerrm <> 'locked' then raise; end if;
  end;
  perform public.mkt_set_put('enquiry', '{"days":[0,1,2,3,4,5,6],"tm":"09:00","tz":"Europe/Dublin"}'::jsonb);
  r := public.mkt_set_on('enquiry', true);
  assert (r ->> 'on')::boolean, 'the set did not go on: ' || r::text;
  -- on, its words stand
  begin
    perform public.mkt_campaign_save(e2, '{"subject":"Changed"}'::jsonb);
    raise exception 'an email was changed while its set was on';
  exception when others then
    if sqlerrm <> 'locked' then raise; end if;
  end;
  -- the download set, with one email
  perform public.mkt_campaign_test((public.mkt_set_email_add('download', '{"gap":1,"subject":"Did it help?","blocks":[{"t":"p","x":"One thing to try."}]}'::jsonb) ->> 'id')::uuid);
  perform public.mkt_set_put('download', '{"days":[0,1,2,3,4,5,6]}'::jsonb);
  assert (public.mkt_set_on('download', true) ->> 'on')::boolean, 'the download set did not go on';

  -- ---------- when an email may go ----------
  -- Friday 4 Dec 2026 at 10:00 in Dublin, weekdays only, 09:00, a gap of one day: Monday 7 Dec at 09:00
  t := public.mkt_set_when('2026-12-04 10:00+00', 1, '{0,1,2,3,4}', '09:00', 'Europe/Dublin');
  assert t = '2026-12-07 09:00+00', 'the weekend was not stepped over: ' || t::text;
  t := public.mkt_set_when('2026-12-04 10:00+00', 0, '{0,1,2,3,4}', '09:00', 'Europe/Dublin');
  assert t = '2026-12-07 09:00+00', 'an email went before now: ' || t::text;
  t := public.mkt_set_when('2026-12-04 08:00+00', 0, '{0,1,2,3,4}', '09:00', 'Europe/Dublin');
  assert t = '2026-12-04 09:00+00', 'the same morning was missed: ' || t::text;

  -- ---------- who starts ----------
  a := pg_temp.lead(ws_, 'Ann', 'ann@sets.invalid');
  b := pg_temp.lead(ws_, 'Bob', 'bob@sets.invalid');
  c := pg_temp.lead(ws_, 'Cat', 'cat@sets.invalid');
  d := pg_temp.lead(ws_, 'Dan', 'dan@sets.invalid');
  g := pg_temp.lead(ws_, 'Gus', 'gus@sets.invalid');
  h := pg_temp.lead(ws_, 'Hal', 'hal@sets.invalid');
  i := pg_temp.lead(ws_, 'Ivy', 'ivy@sets.invalid');
  -- Kim asked and never ticked the box: no run
  kim := public.sales_lead_inbound(ws_, '{"first":"Kim","email":"kim@sets.invalid"}'::jsonb);
  -- Moe downloaded, then also enquired: one set, not two
  m := pg_temp.lead(ws_, 'Moe', 'moe@sets.invalid', 'download');
  perform public.sales_lead_inbound(ws_, '{"first":"Moe","email":"moe@sets.invalid"}'::jsonb);
  perform public.mkt_set_tick();
  assert (select count(*) from public.mkt_set_runs x where x.ws = ws_ and x.k = 'enquiry' and x.state = 'on') = 7,
    'seven people who agreed are on the enquiry set: ' || (select jsonb_agg(jsonb_build_array(x.k, x.name, x.state)) from public.mkt_set_runs x)::text;
  assert not exists (select 1 from public.mkt_set_runs x where x.lead_id = kim), 'someone who never agreed was started';
  assert (select count(*) from public.mkt_set_runs x where x.lead_id = m) = 1, 'a person on two sets'' triggers got two runs';
  assert (select count(*) from public.email_queue q where q.ws = ws_ and q.kind = 'sequence') = 0, 'something went before its time';
  -- a second tick starts nobody twice
  perform public.mkt_set_tick();
  assert (select count(*) from public.mkt_set_runs x where x.ws = ws_) = 8, 'a second look started someone again';

  -- ---------- each way a run stops for good ----------
  insert into public.coach_calls (lead_id, ws, starts_at) values (b, ws_, now() + interval '2 days');       -- a call booked
  update public.coach_leads set kind = 'lost', stage = 'lost' where id = c;                                  -- a stage change
  perform public.email_suppress_add(ws_, 'dan@sets.invalid', 'unsub');                                       -- unsubscribed
  perform public.email_suppress_add(ws_, 'gus@sets.invalid', 'bounce');                                      -- bounced
  insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name)            -- became a client
    values ('00000000-0000-0000-0000-0000000005e1', ws_, '00000000-0000-0000-0000-00000000d5a3', 'SETSCL01', 'active', 'Mara', 'Hal');
  update public.coach_leads set link_id = '00000000-0000-0000-0000-0000000005e1' where id = h;
  perform pg_temp.as_user(ws_::text);
  r := public.mkt_set_of_lead(i);
  assert r ->> 'k' = 'enquiry' and (r ->> 'of')::int = 3 and (r ->> 'sent')::int = 0, 'the lead''s page is not told the set: ' || r::text;
  perform public.mkt_set_stop((r ->> 'run')::uuid);                                                          -- the coach stopped it
  perform pg_temp.due();
  perform public.mkt_set_tick();
  assert (select x.why from public.mkt_set_runs x where x.lead_id = b) = 'booked', 'a call booked did not stop it';
  assert (select x.why from public.mkt_set_runs x where x.lead_id = c) = 'stage', 'a stage change did not stop it';
  assert (select x.why from public.mkt_set_runs x where x.lead_id = d) = 'unsub', 'an unsubscribe did not stop it';
  assert (select x.why from public.mkt_set_runs x where x.lead_id = g) = 'bounced', 'a bounce did not stop it';
  assert (select x.why from public.mkt_set_runs x where x.lead_id = h) = 'client', 'becoming a client did not stop it';
  assert (select x.why from public.mkt_set_runs x where x.lead_id = i) = 'coach', 'Stop on the lead''s page did not stop it';
  assert public.mkt_set_of_lead(i) is null, 'a stopped run is still on the lead''s page';
  select count(*) into n from public.email_queue q where q.ws = ws_ and q.kind = 'sequence';
  assert n = 2, 'only Ann and Moe should have been sent the first email, got ' || n;
  assert not exists (select 1 from public.email_queue q where q.ws = ws_ and q.kind = 'sequence'
                       and q.to_email <> all (array['ann@sets.invalid', 'moe@sets.invalid'])), 'a stopped person was emailed';

  -- ---------- a run walked to its end ----------
  assert (select x.sent from public.mkt_set_runs x where x.lead_id = a) = 1, 'Ann has had one';
  assert (select x.next_at from public.mkt_set_runs x where x.lead_id = a) > now() + interval '1 day', 'the gap of two days was not kept';
  -- Moe's download set had one email: done
  assert (select x.state from public.mkt_set_runs x where x.lead_id = m) = 'done', 'a set of one email did not finish';
  perform pg_temp.due(); perform public.mkt_set_tick();
  perform pg_temp.due(); perform public.mkt_set_tick();
  assert (select x.state from public.mkt_set_runs x where x.lead_id = a) = 'done' and (select x.sent from public.mkt_set_runs x where x.lead_id = a) = 3,
    'Ann did not reach the end';
  assert (select count(*) from public.email_queue q where q.ws = ws_ and q.kind = 'sequence' and q.to_email = 'ann@sets.invalid') = 3,
    'Ann was sent three emails';
  assert (select array_agg(q.vars ->> 'c' order by q.id) from public.email_queue q where q.kind = 'sequence' and q.to_email = 'ann@sets.invalid')
       = array[e1::text, e2::text, e3::text], 'the emails did not go in order';
  -- the words are never in the queue: the id and the first name only
  assert not exists (select 1 from public.email_queue q where q.kind = 'sequence' and q.vars::text ilike '%good to hear%'), 'words in the queue';
  perform pg_temp.due(); perform public.mkt_set_tick();
  assert (select count(*) from public.email_queue q where q.ws = ws_ and q.kind = 'sequence' and q.to_email = 'ann@sets.invalid') = 3,
    'a finished run was sent more';
  -- finished, Moe is free for the enquiry set she also triggered
  assert (select count(*) from public.mkt_set_runs x where x.lead_id = m) = 2, 'after one set ended the other did not start';
  r := public.mkt_set_log('enquiry');
  assert jsonb_array_length(r) = 8 and exists (select 1 from jsonb_array_elements(r) x where x ->> 'name' = 'Ann' and x ->> 'st' = 'done'),
    'the log: ' || r::text;
  assert jsonb_array_length(public.mkt_campaign_log(e1)) >= 2, 'an email''s own log is empty';

  -- ---------- switched off, nothing more goes ----------
  select count(*) into n from public.email_queue q where q.ws = ws_ and q.kind = 'sequence';
  r := public.mkt_set_on('enquiry', false);
  assert (r ->> 'stopped')::int = 1, 'switching off stops whoever is part-way: ' || r::text;
  perform pg_temp.due(); perform public.mkt_set_tick();
  assert (select count(*) from public.email_queue q where q.ws = ws_ and q.kind = 'sequence') = n, 'a set switched off sent something';
  assert (select x.why from public.mkt_set_runs x where x.lead_id = m and x.k = 'enquiry') = 'off', 'the run does not say why';
  -- off, it can be changed; and a sixth email is refused
  perform public.mkt_campaign_save(e2, '{"subject":"How I work"}'::jsonb);
  perform public.mkt_set_email_add('enquiry', '{}'::jsonb);
  perform public.mkt_set_email_add('enquiry', '{}'::jsonb);
  begin
    perform public.mkt_set_email_add('enquiry', '{}'::jsonb);
    raise exception 'a sixth email was added';
  exception when others then
    if sqlerrm <> 'too_many' then raise; end if;
  end;

  -- ---------- not now: the day they said to come back ----------
  perform public.mkt_campaign_test((public.mkt_set_email_add('notnow', '{"gap":0,"subject":"Is now better?","blocks":[{"t":"p","x":"You said to come back to you."}]}'::jsonb) ->> 'id')::uuid);
  assert (public.mkt_set_on('notnow', true) ->> 'on')::boolean, 'the not now set did not go on';
  update public.coach_leads set kind = 'nurture', stage = 'nurture', back_on = current_date + 5 where id = kim;
  perform public.email_consent_put(ws_, 'kim@sets.invalid', 'marketing', 'coach', '', '{"said":{"how":"asked"}}'::jsonb, true);
  perform public.mkt_set_tick();
  assert not exists (select 1 from public.mkt_set_runs x where x.lead_id = kim), 'not now started before the day';
  update public.coach_leads set back_on = current_date where id = kim;
  perform public.mkt_set_tick();
  assert (select x.k from public.mkt_set_runs x where x.lead_id = kim and x.state = 'on') = 'notnow', 'not now did not start on the day';

  -- ---------- with marketing email off, nothing is queued and the run waits ----------
  update public.ember_settings set value = 'false'::jsonb where key = 'email_marketing';
  select count(*) into n from public.email_queue q where q.ws = ws_ and q.kind = 'sequence';
  perform pg_temp.due(); perform public.mkt_set_tick();
  assert (select count(*) from public.email_queue q where q.ws = ws_ and q.kind = 'sequence') = n, 'something was queued with marketing email off';
  assert (select x.state from public.mkt_set_runs x where x.lead_id = kim) = 'on', 'the run did not wait';

  -- ---------- another coach reads none of it ----------
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000d5a2');
  assert jsonb_array_length(public.mkt_set_log('enquiry')) = 0, 'another coach read the log';
  assert public.mkt_set_of_lead(a) is null, 'another coach read a lead''s set';
end;
$$;

select 'all checks passed' as result;
rollback;
