-- Sales, round 2: calls and the lead's own side. Open times follow the hours, the gaps, the notice and what
-- is taken; a time is never given twice; the team books, moves and cancels; someone signed out can do
-- nothing until the pages are switched on, and then only book, move and cancel their own call, ask about
-- coaching and answer a form sent to them once. A setter sees only the calls of leads they may see.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-calls.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.as_nobody() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true),
         set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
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
  ('00000000-0000-0000-0000-0000000006a1', 'owner@calls.invalid'),
  ('00000000-0000-0000-0000-0000000006a2', 'setter@calls.invalid'),
  ('00000000-0000-0000-0000-0000000006a3', 'setter2@calls.invalid'),
  ('00000000-0000-0000-0000-0000000006a4', 'stranger@calls.invalid');
-- a seat in the workspace: the Sales table while it exists, the team's roles once the Team area has replaced it
create function pg_temp.seat(p_ws uuid, p_user uuid, p_code text, p_name text, p_setter boolean, p_closer boolean)
returns void language plpgsql as $$
declare
  t uuid;
begin
  if to_regclass('public.coach_sales_seats') is not null then
    execute 'insert into public.coach_sales_seats (ws, user_id, code, name, setter, closer, status, joined_at)
             values ($1, $2, $3, $4, $5, $6, ''active'', now())'
      using p_ws, p_user, p_code, p_name, p_setter, p_closer;
    return;
  end if;
  execute 'select id from public.coach_teams where owner_id = $1' into t using p_ws;
  if t is null then
    execute 'insert into public.coach_teams (owner_id, name, owner_name) values ($1, ''Sales test'', ''Owner'') returning id'
      into t using p_ws;
  end if;
  execute 'insert into public.coach_team_members (team_id, coach_id, code, name, roles, status, joined_at)
           values ($1, $2, $3, $4, $5, ''active'', now())'
    using t, p_user, rpad(p_code, 8, '0'), p_name,
      array_remove(array[case when p_setter then 'setter' end, case when p_closer then 'closer' end], null);
end;
$$;
select pg_temp.seat('00000000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-0000000006a2', 'SCT1', 'Sam Setter', true, false);
select pg_temp.seat('00000000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-0000000006a3', 'SCT2', 'Second Setter', true, false);
insert into public.coach_pages (coach_id, slug, name) values
  ('00000000-0000-0000-0000-0000000006a1', 'coach-calls-test', 'Coach Ann');

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000006a1';
  u_setter constant text := '00000000-0000-0000-0000-0000000006a2';
  u_setter2 constant text := '00000000-0000-0000-0000-0000000006a3';
  u_stranger constant text := '00000000-0000-0000-0000-0000000006a4';
  r jsonb;
  a uuid;
  b uuid;
  c1 uuid;
  c2 uuid;
  f jsonb;
  k text;
  k2 text;
  n integer;
  -- a weekday a week out, so notice and "how far ahead" never get in the way, in the owner's time zone
  day_ date := (now() at time zone 'Europe/Dublin')::date + 7;
  dow text;
  t0 timestamptz;
  t1 timestamptz;
  times jsonb;
begin
  dow := extract(dow from day_)::int::text;
  t0 := (day_ + time '09:00') at time zone 'Europe/Dublin';
  t1 := (day_ + time '10:00') at time zone 'Europe/Dublin';

  -- ---- settings: one call type of 30 minutes with 15 after, hours 09:00 to 11:00 that day ----
  perform pg_temp.as_user(u_owner);
  perform public.sales_settings_save(jsonb_build_object(
    'calls', jsonb_build_object('tz', 'Europe/Dublin',
      'week', jsonb_build_object(dow, jsonb_build_array(jsonb_build_array('09:00', '11:00'))),
      'types', jsonb_build_array(
        jsonb_build_object('id', 'disc', 'n', 'Discovery call', 'mins', 30, 'after', 15, 'notice', 2, 'ahead', 30,
          'link', 'https://meet.example.test/ann', 'qs', jsonb_build_array('goal', 'gone')),
        jsonb_build_object('id', 'priv', 'n', 'Strategy call', 'mins', 45, 'pub', false),
        jsonb_build_object('id', 'old', 'n', 'Old call', 'mins', 30, 'on', false))),
    'qual', jsonb_build_array(
      jsonb_build_object('id', 'goal', 'q', 'What are you training for?', 'k', 'text', 'r', true),
      jsonb_build_object('id', 'budget', 'q', 'Budget', 'k', 'pick', 'o', jsonb_build_array('Under 200', '200 or more'))),
    'pub', jsonb_build_object('on', true, 'form', true, 'qs', jsonb_build_array('budget'))));

  times := public.sales_times(u_owner::uuid, 'disc', day_, day_);
  assert times = to_jsonb(array[t0, t0 + interval '30 min', t0 + interval '60 min', t0 + interval '90 min']),
    'four starts in two hours: ' || times::text;
  assert public.sales_times(u_owner::uuid, 'disc', day_ + 1, day_ + 1) = '[]'::jsonb, 'no hours, no times';
  assert public.sales_times(u_owner::uuid, 'old', day_, day_) = '[]'::jsonb, 'a type switched off offers nothing';
  assert jsonb_array_length(public.sales_times(u_owner::uuid, 'priv', day_, day_)) = 3, 'a 45 minute call starts on the half hour while it still fits';
  perform pg_temp.as_user(u_stranger);
  assert pg_temp.refused(format('select public.sales_times(%L, %L, %L, %L)', u_owner, 'disc', day_, day_), 'not_allowed'),
    'someone outside the workspace is told nothing';

  -- ---- the team books for a lead ----
  perform pg_temp.as_user(u_owner);
  a := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Aoife","email":"aoife@calls.invalid"}') ->> 'id')::uuid;
  b := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Brian","email":"brian@calls.invalid"}') ->> 'id')::uuid;
  perform public.sales_lead_assign(a, u_setter::uuid, null);
  perform public.sales_lead_assign(b, u_setter2::uuid, null);
  assert pg_temp.refused(format('select public.sales_call_book(%L, %L)', a, '{"type":"nope","at":"2030-01-01T10:00:00Z"}'), 'no_type'),
    'a call needs a type';
  assert pg_temp.refused(format('select public.sales_call_book(%L, %L)', a,
    jsonb_build_object('type', 'disc', 'at', now() - interval '1 day')), 'no_time'), 'not in the past';
  c1 := public.sales_call_book(a, jsonb_build_object('type', 'disc', 'at', t0));
  assert (select l.kind from public.coach_leads l where l.id = a) = 'booked', 'booking moves the lead to Call booked';
  assert (select c.first and c.closer = u_owner::uuid and c.mins = 30 from public.coach_calls c where c.id = c1),
    'the first call, taken by the owner';
  assert (select count(*) from public.coach_lead_tasks t where t.lead_id = a and t.what = 'Confirm tomorrow''s call'
            and t.due = day_ - 1 and t.done_at is null) = 1, 'a task to confirm it the day before';
  assert (select count(*) from public.coach_lead_events e where e.lead_id = a and e.kind = 'call') = 1, 'and it is in the history';
  -- 09:00 to 09:30 with 15 after takes the 09:00 and 09:30 starts
  times := public.sales_times(u_owner::uuid, 'disc', day_, day_);
  assert times = to_jsonb(array[t0 + interval '60 min', t0 + interval '90 min']), 'the gap after is kept: ' || times::text;
  assert pg_temp.refused(format('select public.sales_call_book(%L, %L)', b,
    jsonb_build_object('type', 'disc', 'at', t0 + interval '30 min')), 'taken'), 'never on top of another call or its gap';
  -- outside the hours on show is the team's choice
  c2 := public.sales_call_book(b, jsonb_build_object('type', 'disc', 'at', t0 + interval '6 hours', 'link', 'https://meet.example.test/other'));
  assert (select c.body ->> 'link' from public.coach_calls c where c.id = c2) = 'https://meet.example.test/other', 'a link for this call';
  assert (select c.setter from public.coach_calls c where c.id = c2) = u_setter2::uuid, 'the setter as they stood when it was booked';

  -- ---- who sees which calls ----
  assert jsonb_array_length(public.sales_calls(u_owner::uuid, now(), now() + interval '30 days')) = 2, 'the owner sees both';
  perform pg_temp.as_user(u_setter);
  r := public.sales_calls(u_owner::uuid, now(), now() + interval '30 days');
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'lead' = a::text, 'a setter sees the call of their own lead, not another setter''s';
  assert pg_temp.refused(format('select public.sales_call_cancel(%L)', c2), 'not_found'), 'and cannot call it off';
  perform pg_temp.as_user(u_stranger);
  assert pg_temp.refused(format('select public.sales_calls(%L, now(), now() + interval ''30 days'')', u_owner), 'not_allowed'),
    'a stranger sees none';

  -- ---- moving and calling off ----
  perform pg_temp.as_user(u_owner);
  assert pg_temp.refused(format('select public.sales_call_move(%L, %L)', c1, t0 + interval '6 hours 15 min'), 'taken'),
    'a move cannot land on another call';
  perform public.sales_call_move(c1, t1 + interval '1 day');
  assert (select count(*) from public.coach_lead_tasks t where t.lead_id = a and t.what = 'Confirm tomorrow''s call'
            and t.done_at is null and t.due = day_) = 1
     and (select count(*) from public.coach_lead_tasks t where t.lead_id = a and t.what = 'Confirm tomorrow''s call') = 1,
    'the task to confirm follows the call';
  perform public.sales_call_cancel(c1, 'Away that week');
  assert (select l.kind from public.coach_leads l where l.id = a) = 'working', 'called off, the lead is back to being worked';
  assert (select c.cancelled_by from public.coach_calls c where c.id = c1) = 'team'
     and (select count(*) from public.coach_lead_tasks t where t.lead_id = a and t.what = 'Confirm tomorrow''s call') = 0,
    'who called it off is kept and the task goes';
  assert pg_temp.refused(format('select public.sales_call_move(%L, %L)', c1, t1), 'closed'), 'a cancelled call does not move';
  assert jsonb_array_length(public.sales_times(u_owner::uuid, 'disc', day_, day_)) = 4, 'and its time is free again';

  -- ---- the lead's side is off whenever Ember's owner has it off (it is on since 20270217100000) ----
  assert (select (value)::text = 'true' from public.ember_settings where key = 'sales_public'), 'on as shipped';
  update public.ember_settings set value = 'false'::jsonb where key = 'sales_public';
  perform pg_temp.as_nobody();
  assert public.sales_pub_page('coach-calls-test') ->> 'error' = 'off', 'the page says it is off';
  assert public.sales_pub_times('coach-calls-test', 'disc', day_, day_) = '[]'::jsonb, 'no times';
  r := public.sales_pub_book('coach-calls-test', jsonb_build_object('type', 'disc', 'at', t0, 'first', 'Cara',
    'email', 'cara@calls.invalid', 'agree', true, 'answers', '{"goal":"A marathon"}'::jsonb));
  assert r ->> 'error' = 'off', 'no booking';
  assert public.sales_pub_enquire('coach-calls-test', '{"first":"Cara","email":"cara@calls.invalid","agree":true}') ->> 'error' = 'off',
    'no enquiry';
  assert (select count(*) from public.coach_leads l where l.email = 'cara@calls.invalid') = 0, 'and nothing was written';

  update public.ember_settings set value = 'true'::jsonb where key = 'sales_public';

  -- ---- the page: the coach, the public call types with their questions, nothing else ----
  r := public.sales_pub_page('coach-calls-test');
  assert r ->> 'name' = 'Coach Ann' and jsonb_array_length(r -> 'types') = 1 and r #>> '{types,0,id}' = 'disc',
    'only the type that is on and public: ' || r::text;
  assert jsonb_array_length(r #> '{types,0,qs}') = 1 and r #>> '{types,0,qs,0,id}' = 'goal',
    'its questions come from the workspace''s list; one that is not there is not asked';
  assert not (r #> '{types,0}') ? 'link', 'the meeting link is not on the public page';
  assert r #>> '{enquiry,qs,0,id}' = 'budget', 'the enquiry form with its question';
  assert public.sales_pub_page('nobody-here') ->> 'error' = 'not_found', 'an address nobody has';
  assert jsonb_array_length(public.sales_pub_times('coach-calls-test', 'disc', day_, day_)) = 4, 'the open times';
  assert public.sales_pub_times('coach-calls-test', 'priv', day_, day_) = '[]'::jsonb, 'a private type has none for a visitor';

  -- ---- booking: consent, a real open time, the needed answers ----
  f := jsonb_build_object('type', 'disc', 'at', t0, 'first', 'Cara', 'last', 'Daly', 'email', 'Cara@Calls.invalid',
    'tz', 'America/New_York', 'answers', '{"goal":"A marathon","budget":"made up"}'::jsonb);
  assert public.sales_pub_book('coach-calls-test', f) ->> 'error' = 'no_consent', 'nothing without the tick';
  f := f || '{"agree":true,"cv":"lead-1"}';
  assert public.sales_pub_book('coach-calls-test', f || jsonb_build_object('at', t0 + interval '10 min')) ->> 'error' = 'taken',
    'a time that is not one of the open ones';
  assert public.sales_pub_book('coach-calls-test', f - 'answers') ->> 'error' = 'answers', 'a needed answer is needed';
  assert public.sales_pub_book('coach-calls-test', f || '{"email":"not an email"}') ->> 'error' = 'no_email', 'an email is needed';
  assert public.sales_pub_book('coach-calls-test', f || '{"site":"http://spam.example"}') = '{"ok":true}'::jsonb
     and (select count(*) from public.coach_leads l where l.email = 'cara@calls.invalid') = 0,
    'a filled trap field is told all is well and nothing is written';
  r := public.sales_pub_book('coach-calls-test', f);
  assert (r ->> 'ok')::boolean and length(r ->> 'key') = 36, 'booked, with the key of their own link: ' || r::text;
  k := r ->> 'key';
  assert (select count(*) from public.coach_leads l where l.ws = u_owner::uuid and l.email = 'cara@calls.invalid'
            and l.kind = 'booked' and l.src = 'book' and l.qual = '{"goal":"A marathon"}'::jsonb
            and l.consent #>> '{book,v}' = 'lead-1' and l.last_dir = 'them') = 1,
    'a lead, in Call booked, with the answer that was asked for and the consent recorded';
  assert (select c.body ->> 'by' = 'lead' and c.lead_tz = 'America/New_York' and c.key_hash <> k
            from public.coach_calls c join public.coach_leads l on l.id = c.lead_id where l.email = 'cara@calls.invalid'),
    'the call says the lead booked it; only the hash of the key is kept';
  assert public.sales_pub_book('coach-calls-test', f || '{"first":"Dan","email":"dan@calls.invalid"}') ->> 'error' = 'taken',
    'the same time is never given twice';
  -- the same person again is the same lead, and holds two calls to come at most
  r := public.sales_pub_book('coach-calls-test', f || jsonb_build_object('at', t0 + interval '60 min'));
  assert (r ->> 'ok')::boolean and (select count(*) from public.coach_leads l where l.email = 'cara@calls.invalid') = 1, 'one person, one lead';
  k2 := r ->> 'key';
  assert public.sales_pub_book('coach-calls-test', f || jsonb_build_object('at', t0 + interval '90 min')) ->> 'error' = 'taken'
      or public.sales_pub_book('coach-calls-test', f || jsonb_build_object('at', t0 + interval '90 min')) ->> 'error' = 'has_call',
    'no third call';

  -- ---- their own link: see it, move it, cancel it ----
  r := public.sales_pub_call(k);
  assert r ->> 'n' = 'Discovery call' and r ->> 'coach' = 'Coach Ann' and r ->> 'link' = 'https://meet.example.test/ann'
     and r ->> 'first' = 'Cara' and not (r ->> 'cancelled')::boolean, 'the holder sees their call and where to join: ' || r::text;
  assert public.sales_pub_call('0000') ->> 'error' = 'not_found', 'a wrong key opens nothing';
  assert public.sales_pub_cancel(k2) = '{"ok":true}'::jsonb, 'the second is cancelled from its link';
  assert (select c.cancelled_by from public.coach_calls c where c.key_hash = encode(sha256(convert_to(k2, 'UTF8')), 'hex')) = 'lead',
    'and it says the lead did';
  assert (select l.kind from public.coach_leads l where l.email = 'cara@calls.invalid') = 'booked', 'still booked: the first call stands';
  times := public.sales_pub_call_times(k, day_, day_);
  assert times ? to_char(t0 at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"') and jsonb_array_length(times) = 4,
    'a call can move to any open time, its own included: ' || times::text;
  assert public.sales_pub_move(k, t0 + interval '7 min') ->> 'error' = 'taken', 'only to an open time';
  assert (public.sales_pub_move(k, t0 + interval '90 min') ->> 'ok')::boolean, 'moved';
  assert (select count(*) from public.coach_lead_events e join public.coach_leads l on l.id = e.lead_id
           where l.email = 'cara@calls.invalid' and e.kind = 'call_moved' and e.body ->> 'by' = 'lead') = 1, 'the move is in the history';
  assert public.sales_pub_cancel(k) = '{"ok":true}'::jsonb and public.sales_pub_cancel(k) = '{"ok":true}'::jsonb, 'cancelled, and again changes nothing';
  assert (select l.kind = 'working' and l.last_line = 'Cancelled their call' from public.coach_leads l where l.email = 'cara@calls.invalid'),
    'with no call left they are back to being worked, and the card says why';
  assert public.sales_pub_move(k, t0) ->> 'error' = 'closed', 'a cancelled call does not move';

  -- ---- the enquiry form ----
  r := public.sales_pub_enquire('coach-calls-test', '{"first":"Eve","email":"eve@calls.invalid","agree":true,"note":"Do you coach beginners?","answers":{"budget":"Under 200"},"tag":"ig-bio"}');
  assert (r ->> 'ok')::boolean, 'an enquiry: ' || r::text;
  assert (select l.kind = 'new' and l.src = 'form' and l.src_tag = 'ig-bio' and l.qual ->> 'budget' = 'Under 200'
             and l.last_line = 'Do you coach beginners?' from public.coach_leads l where l.email = 'eve@calls.invalid'),
    'a new lead, with where they came from and what they asked';
  r := public.sales_pub_enquire('coach-calls-test', '{"first":"Aoife","email":"aoife@calls.invalid","agree":true}');
  assert (r ->> 'ok')::boolean and (select count(*) from public.coach_leads l where l.email = 'aoife@calls.invalid') = 1,
    'someone already known is not added twice, and the visitor is not told';
  -- the coach's own switch
  perform pg_temp.as_user(u_owner);
  perform public.sales_settings_save(public.sales_settings(u_owner::uuid) || '{"pub":{"on":false}}');
  perform pg_temp.as_nobody();
  assert public.sales_pub_page('coach-calls-test') ->> 'error' = 'off', 'a coach can switch their own pages off';
  assert public.sales_pub_call(k) ->> 'n' = 'Discovery call', 'a link already handed out still opens';

  -- ---- a form for one lead ----
  perform pg_temp.as_user(u_owner);
  assert pg_temp.refused(format('select public.sales_form_send(%L, %L)', a, '{"kind":"screen","secs":[{"qs":[{"id":"q1","q":"Any heart condition?"}]}]}'),
    'no_screening'), 'a health screening is never sent to a lead';
  assert pg_temp.refused(format('select public.sales_form_send(%L, %L)', a, '{"secs":[]}'), 'bad_form'), 'a form needs a question';
  r := public.sales_form_send(a, '{"title":"Before we talk","intro":"Five minutes.","secs":[{"t":"You","qs":[{"id":"why","q":"Why now?","k":"long","r":true},{"id":"days","q":"Days a week","k":"num"},{"id":"gym","q":"Gym or home?","k":"pick","o":["Gym","Home"]}]}]}');
  k := r ->> 'key';
  perform pg_temp.as_user(u_setter2);
  assert pg_temp.refused(format('select public.sales_form_send(%L, %L)', a, '{"secs":[{"qs":[{"id":"q1","q":"Hello?"}]}]}'), 'not_found'),
    'a setter sends no form to another setter''s lead';
  perform pg_temp.as_user(u_setter);
  perform public.sales_form_send(a, '{"secs":[{"qs":[{"id":"q1","q":"Hello?"}]}]}');
  perform pg_temp.as_nobody();
  r := public.sales_pub_form(k);
  assert r #>> '{form,title}' = 'Before we talk' and r ->> 'first' = 'Aoife' and not (r ->> 'done')::boolean, 'the link opens the form: ' || r::text;
  assert public.sales_pub_form_answer(k, '{"agree":true,"answers":{"days":"4"}}') ->> 'error' = 'answers', 'a needed answer is needed';
  assert public.sales_pub_form_answer(k, '{"answers":{"why":"A wedding"}}') ->> 'error' = 'no_consent', 'and the tick';
  assert (public.sales_pub_form_answer(k, '{"agree":true,"answers":{"why":"A wedding","days":"four","gym":"Garden","extra":"x"}}') ->> 'ok')::boolean, 'answered';
  assert (select fm.answers from public.coach_lead_forms fm where fm.lead_id = a and fm.answered_at is not null) = '{"why":"A wedding"}'::jsonb,
    'only answers to what was asked, of the right kind, are kept';
  assert public.sales_pub_form_answer(k, '{"agree":true,"answers":{"why":"Again"}}') ->> 'error' = 'closed', 'once only';
  assert (public.sales_pub_form(k) ->> 'done')::boolean, 'and the link says it is done';
  perform pg_temp.as_user(u_owner);
  r := public.sales_forms(u_owner::uuid, a);
  assert jsonb_array_length(r) = 2, 'both forms sent to them';
  r := public.sales_forms(u_owner::uuid);
  assert jsonb_array_length(r) = 1 and r #>> '{0,answers,why}' = 'A wedding' and r #>> '{0,name}' = 'Aoife', 'the answered one, for the table';
  perform pg_temp.as_user(u_setter);
  n := jsonb_array_length(public.sales_forms(u_owner::uuid, b));
  assert n = 0, 'a setter reads no form of another setter''s lead';

  -- ---- how a call went ----
  perform pg_temp.as_user(u_owner);
  assert pg_temp.refused(format('select public.sales_call_outcome(%L, %L)', c2, 'showed'), 'too_soon'), 'not before the call';
  update public.coach_calls set starts_at = now() - interval '2 hours' where id = c2;
  perform pg_temp.as_user(u_setter);
  assert pg_temp.refused(format('select public.sales_call_outcome(%L, %L)', c2, 'showed'), 'not_found'), 'not by someone who cannot see the lead';
  perform pg_temp.as_user(u_owner);
  perform public.sales_call_outcome(c2, 'no_show');
  assert (select l.kind = 'working' and l.noshow from public.coach_leads l where l.id = b), 'a no-show goes back to being worked, marked';
  assert (select count(*) from public.coach_lead_tasks t where t.lead_id = b and t.what like 'They missed the call%' and t.who = u_setter2::uuid) = 1,
    'with a task for their setter to book again';
  perform public.sales_call_outcome(c2, 'no_show');
  assert (select count(*) from public.coach_lead_tasks t where t.lead_id = b and t.what like 'They missed the call%') = 1, 'said twice, done once';
  r := public.sales_figures(u_owner::uuid, (now() - interval '1 day')::date, (now() + interval '1 day')::date);
  assert (r #>> '{rows,0,due}')::int = 1 and (r #>> '{rows,0,showed}')::int = 0 and (r #>> '{rows,0,noout}')::int = 0,
    'the figures count it as a call that was due and did not show: ' || r::text;
  -- taken back (a mis-tap, and the app's Undo sends an empty word): they are where they were
  perform public.sales_call_outcome(c2, '');
  assert (select l.kind = 'booked' and not l.noshow from public.coach_leads l where l.id = b), 'taken back, they are booked again and unmarked';
  assert (select count(*) from public.coach_lead_tasks t where t.lead_id = b and t.what like 'They missed the call%') = 0, 'and the task to book again is gone';
  assert (select c.outcome is null and c.outcome_at is null and not c.body ? 'was' from public.coach_calls c where c.id = c2), 'the call has no outcome';
  perform public.sales_call_outcome(c2, 'showed');
  assert (select l.kind = 'showed' from public.coach_leads l where l.id = b), 'showed moves them on';
  perform public.sales_call_outcome(c2, null);
  assert (select l.kind = 'booked' from public.coach_leads l where l.id = b), 'and that can be taken back too';
  perform public.sales_call_outcome(c2, 'no_show');
  assert (select l.kind = 'working' and l.noshow from public.coach_leads l where l.id = b), 'said again, it stands';
  r := public.sales_pub_state(u_owner::uuid);
  assert (r ->> 'live')::boolean and not (r ->> 'on')::boolean and r ->> 'slug' = 'coach-calls-test', 'the state of the lead''s pages: ' || r::text;

  -- ---- nobody reads the tables ----
  assert not has_table_privilege('authenticated', 'public.coach_lead_forms', 'select')
     and not has_table_privilege('anon', 'public.coach_lead_forms', 'select')
     and not has_table_privilege('anon', 'public.coach_calls', 'select')
     and not has_table_privilege('anon', 'public.coach_sales_hits', 'select'), 'no table is open';
  assert not has_function_privilege('anon', 'public.sales_calls(uuid, timestamptz, timestamptz)', 'execute')
     and not has_function_privilege('anon', 'public.sales_call_book(uuid, jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.sales_open_times(uuid, text, date, date, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.sales_call_make(public.coach_leads, jsonb, timestamptz, text, jsonb, text, text, text)', 'execute'),
    'someone signed out can call only the sales_pub functions';
end;
$$;
select 'all checks passed' as result;
rollback;
