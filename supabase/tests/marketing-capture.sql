-- The Marketing rethink's round 3: a quiz (a form of the coach's own with results) and an address for other apps.
-- A quiz's shape is checked, its result is the one most chosen; an address's key is answered once and kept only as
-- a hash, five a coach, and a send to it makes a lead through sales_lead_inbound with a health answer dropped.
-- Runs in one transaction and rolls everything back; a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.as_server() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{"role":"service_role"}', true);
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
  ('00000000-0000-0000-0000-00000000c3a1', 'coach@capture.invalid'),
  ('00000000-0000-0000-0000-00000000c3a2', 'other@capture.invalid');
insert into public.coach_pages (coach_id, slug, name, about, open, state) values
  ('00000000-0000-0000-0000-00000000c3a1', 'capture-test-page', 'Coach Ruth', 'About', true, 'published');

do $$
declare
  u_coach constant text := '00000000-0000-0000-0000-00000000c3a1';
  u_other constant text := '00000000-0000-0000-0000-00000000c3a2';
  ws_ constant uuid := '00000000-0000-0000-0000-00000000c3a1';
  qs_ constant jsonb := '[
    {"q":"What would you most like to change?","k":"one","opts":["Lose some body fat","Get stronger","Have more energy"],"r":[0,1,2]},
    {"q":"Which sounds most like you?","k":"one","opts":["Eating all over the place","Hardly train","Start well then stop"],"r":[0,1,2]},
    {"q":"Anything else?","k":"text"}]';
  quiz_ constant jsonb := '{"results":[{"t":"Start with your food","x":"Food first."},{"t":"Start with your training","x":"Train first."},{"t":"Start with your habits","x":""}]}';
  j jsonb;
  k text;
  k2 text;
  lead public.coach_leads;
  ev jsonb;
begin
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';

  -- a quiz is a form with results; a broken one is refused by the table itself
  perform pg_temp.as_user(u_coach);
  insert into public.coach_page_forms (coach_id, code, title, qs, quiz, live)
    values (ws_, 'focus', 'What should I focus on?', qs_, quiz_, true);
  assert pg_temp.refused($q$insert into public.coach_page_forms (coach_id, code, title, qs, quiz)
    values ('00000000-0000-0000-0000-00000000c3a1', 'one-result', 'x', '[{"q":"a","k":"one","opts":["a","b"],"r":[0,0]}]',
            '{"results":[{"t":"Only one"}]}')$q$, 'quiz_ok'), 'one result is not a quiz';
  assert pg_temp.refused($q$insert into public.coach_page_forms (coach_id, code, title, qs, quiz)
    values ('00000000-0000-0000-0000-00000000c3a1', 'far', 'x', '[{"q":"a","k":"one","opts":["a","b"],"r":[0,3]}]',
            '{"results":[{"t":"A"},{"t":"B"}]}')$q$, 'quiz_ok'), 'a choice cannot point past the results';
  assert pg_temp.refused($q$insert into public.coach_page_forms (coach_id, code, title, qs, quiz)
    values ('00000000-0000-0000-0000-00000000c3a1', 'short', 'x', '[{"q":"a","k":"one","opts":["a","b"],"r":[0]}]',
            '{"results":[{"t":"A"},{"t":"B"}]}')$q$, 'quiz_ok'), 'every choice points somewhere';
  assert pg_temp.refused($q$insert into public.coach_page_forms (coach_id, code, title, qs, quiz)
    values ('00000000-0000-0000-0000-00000000c3a1', 'nowhere', 'x', '[{"q":"a","k":"text"}]',
            '{"results":[{"t":"A"},{"t":"B"}]}')$q$, 'quiz_ok'), 'a quiz with nothing pointing has no result';
  assert (select count(*) from jsonb_array_elements(public.coach_page_items_mine() -> 'forms') f where f ? 'quiz' and f -> 'quiz' is not null and f ->> 'code' = 'focus') = 1,
    'the coach''s own list carries the quiz';

  -- the result: the one most chosen, the first of those tied; nothing for answers that point nowhere
  assert not has_function_privilege('authenticated', 'public.coach_page_quiz_result(text, text, jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.coach_page_quiz_result(text, text, jsonb)', 'execute'), 'only the server counts a result';
  perform pg_temp.as_server();
  j := public.coach_page_quiz_result('capture-test-page', 'focus', '["Get stronger","Hardly train","Anything"]');
  assert j ->> 't' = 'Start with your training', 'two for training: ' || j::text;
  j := public.coach_page_quiz_result('capture-test-page', 'focus', '["Have more energy","Eating all over the place",""]');
  assert j ->> 't' = 'Start with your food', 'a tie goes to the first: ' || j::text;
  assert public.coach_page_quiz_result('capture-test-page', 'focus', '["Not a choice","",""]') is null, 'answers that point nowhere give none';
  assert public.coach_page_quiz_result('capture-test-page', 'nope', '[]') is null, 'no such form gives none';

  -- an address for other apps: the key once, a hash kept, five a coach, the coach's own only
  perform pg_temp.as_user(u_coach);
  j := public.mkt_hook_make('Zapier');
  k := j ->> 'key';
  assert k ~ '^[0-9a-f]{36}$', 'a 36-character key: ' || j::text;
  assert not exists (select 1 from public.coach_hooks h where h.key_hash = k), 'the key itself is not kept';
  assert (select count(*) from public.coach_hooks h where h.key_hash = encode(extensions.digest(k, 'sha256'), 'hex')) = 1, 'its hash is';
  assert position(k in public.mkt_hooks()::text) = 0 and not (public.mkt_hooks() -> 0 ? 'key'), 'the list never gives the key';
  assert not has_table_privilege('authenticated', 'public.coach_hooks', 'select')
     and not has_table_privilege('anon', 'public.coach_hooks', 'select'), 'nobody reads the table';
  assert not has_function_privilege('authenticated', 'public.coach_hook_take(text, jsonb, text)', 'execute')
     and not has_function_privilege('anon', 'public.coach_hook_take(text, jsonb, text)', 'execute'), 'only the server takes a send';
  perform public.mkt_hook_make('Make'); perform public.mkt_hook_make('Typeform'); perform public.mkt_hook_make('Tally');
  k2 := public.mkt_hook_make('Fifth') ->> 'key';
  assert pg_temp.refused($q$select public.mkt_hook_make('Sixth')$q$, 'too_many'), 'five is the most';
  perform pg_temp.as_user(u_other);
  assert jsonb_array_length(public.mkt_hooks()) = 0, 'another coach sees none of them';
  perform public.mkt_hook_drop((select id from public.coach_hooks where label = 'Make'));
  assert (select count(*) from public.coach_hooks where coach_id = ws_) = 5, 'another coach cannot remove one';

  -- a send: a lead in Sales, tagged with the address's name, a health answer left out
  perform pg_temp.as_server();
  j := public.coach_hook_take(k, jsonb_build_object('first', 'Aoife', 'last', 'Byrne', 'email', 'Aoife@Capture.invalid',
         'phone', '+353 87 123 4567', 'ig', '@aoife.trains',
         'answers', jsonb_build_array(jsonb_build_object('q', 'What would you like help with?', 'a', 'Getting stronger'),
                                      jsonb_build_object('q', 'Any injuries or medical conditions?', 'a', 'A bad knee'))), 'net-c1');
  assert (j ->> 'ok')::boolean, 'taken: ' || j::text;
  select * into lead from public.coach_leads l where l.ws = ws_ and l.email = 'aoife@capture.invalid';
  assert lead.id is not null and lead.src = 'other' and lead.src_tag = 'app-zapier', 'a lead tagged with the address: ' || row_to_json(lead)::text;
  assert lead.ig = 'aoife.trains', 'the Instagram name is kept';
  select string_agg(e.body::text, ' ') into ev from public.coach_lead_events e where e.lead_id = lead.id;
  assert position('Getting stronger' in ev::text) > 0, 'the answer is kept: ' || ev::text;
  assert position('knee' in ev::text) = 0 and position('medical' in ev::text) = 0, 'the health answer is not: ' || ev::text;
  assert (select n from public.coach_hooks where label = 'Zapier' and coach_id = ws_) = 1, 'the address counts it';

  -- refused: no name, no email, an unknown key, a removed address, and everything while pages are off
  assert public.coach_hook_health('Any knee or back problems?') and public.coach_hook_health('Are you on any meds?')
     and public.coach_hook_health('Seeing a physio?') and public.coach_hook_health('Menopause symptoms?')
     and not public.coach_hook_health('What would you like help with?') and not public.coach_hook_health('How did you hear about me?'),
    'health questions are told apart from ordinary ones';
  assert pg_temp.refused(format('select public.coach_hook_take(%L, %L, %L)', k, '{"email":"a@capture.invalid"}', ''), 'no_name'), 'a name is needed';
  assert pg_temp.refused(format('select public.coach_hook_take(%L, %L, %L)', k, '{"first":"A","email":"nope"}', ''), 'no_email'), 'an email is needed';
  assert pg_temp.refused(format('select public.coach_hook_take(%L, %L, %L)', repeat('0', 36), '{"first":"A","email":"a@capture.invalid"}', ''), 'gone'), 'an unknown key is gone';
  perform pg_temp.as_user(u_coach);
  perform public.mkt_hook_drop((select id from public.coach_hooks where label = 'Fifth' and coach_id = ws_));
  perform pg_temp.as_server();
  assert pg_temp.refused(format('select public.coach_hook_take(%L, %L, %L)', k2, '{"first":"A","email":"a@capture.invalid"}', ''), 'gone'), 'a removed address is gone';
  update public.ember_settings set value = 'false'::jsonb where key = 'pages_public';
  assert pg_temp.refused(format('select public.coach_hook_take(%L, %L, %L)', k, '{"first":"B","email":"b@capture.invalid"}', ''), 'not_open'), 'nothing is taken while pages are off';
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';

end;
$$;

select 'all checks passed' as result;
rollback;
