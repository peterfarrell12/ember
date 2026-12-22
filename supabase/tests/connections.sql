-- Connections: an address a tool, what a tool sends made into a lead or a call, and nothing twice.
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
  ('00000000-0000-0000-0000-00000000c4a1', 'coach@connect.invalid'),
  ('00000000-0000-0000-0000-00000000c4a2', 'other@connect.invalid');

do $$
declare
  u_coach constant text := '00000000-0000-0000-0000-00000000c4a1';
  ws_ constant uuid := '00000000-0000-0000-0000-00000000c4a1';
  soon constant timestamptz := date_trunc('hour', now()) + interval '5 days';
  j jsonb;
  k text;
  k2 text;
  n0 integer;
  lead public.coach_leads;
  c public.coach_calls;
begin
  -- email is on for everyone here, so a silence below is a choice and not a switch
  update public.ember_settings set value = 'true'::jsonb where key = 'sales_public';
  insert into public.email_state (ready) select true where not exists (select 1 from public.email_state);
  update public.email_state set ready = true;

  assert not has_function_privilege('authenticated', 'public.coach_connect_take(text, jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.coach_connect_take(text, jsonb)', 'execute')
     and not has_function_privilege('authenticated', 'public.connect_make_for(uuid, text, text, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.connect_may(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.connect_booked(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.sales_lead_inbound(uuid, jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.connect_make(text, text)', 'execute')
     and not has_function_privilege('anon', 'public.connect_list()', 'execute'), 'only the server takes a send';

  perform pg_temp.as_user(u_coach);
  assert pg_temp.refused($q$select public.connect_make('nope', 'x')$q$, 'bad_tool'), 'a tool Ember knows';
  assert pg_temp.refused($q$select public.connect_make('tally', ' ')$q$, 'no_label'), 'a name is needed';
  k := public.connect_make('tally', 'Tally') ->> 'key';
  assert k ~ '^[0-9a-f]{36}$', 'a key, answered once';
  k2 := public.connect_make('tally', 'Tally') ->> 'key';
  assert k2 <> k and jsonb_array_length(public.connect_list()) = 1, 'a new key takes the old one''s place';
  assert public.connect_list()::text not like '%' || k2 || '%' and not (public.connect_list() -> 0 ? 'key_hash'), 'the key is never shown again';
  for i in 1..5 loop perform public.connect_make('other', 'App ' || i); end loop;
  assert pg_temp.refused($q$select public.connect_make('other', 'x')$q$, 'too_many')
     and pg_temp.refused($q$select public.mkt_hook_make('x')$q$, 'too_many'), 'five a coach names';
  assert public.connect_make('typeform', 'Typeform') ? 'key', 'a tool of its own is not one of the five';
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000c4a2');
  assert public.connect_list() = '[]'::jsonb, 'nobody else''s';

  perform pg_temp.as_server();
  assert pg_temp.refused(format($q$select public.coach_connect_take(%L, '{"k":"test"}')$q$, k), 'gone'), 'the old key is stopped';

  -- a test adds nobody
  assert public.coach_connect_take(k2, '{"k":"test"}') ->> 'how' = 'test', 'a test is a test';
  assert (select tested_at is not null and n = 0 from public.coach_hooks h where h.coach_id = ws_ and tool = 'tally'), 'and says so';

  -- a form's answers
  j := public.coach_connect_take(k2, '{"k":"lead","first":"Aoife","last":"Byrne","email":"Aoife@Mail.ie","phone":"087 123 4567","id":"r1",
    "answers":[{"q":"Goal","a":"Get stronger"},{"q":"Any injuries?","a":"Bad knee"}],"tags":["warm"],"note":"Coaching form"}');
  assert j ->> 'how' = 'lead', j::text;
  select * into lead from public.coach_leads l where l.ws = ws_;
  assert lead.email = 'aoife@mail.ie' and lead.src = 'other' and lead.src_tag = 'app-tally' and lead.kind = 'new' and lead.tags = '{warm}', row_to_json(lead)::text;
  assert (select e.body::text like '%Get stronger%' and e.body::text not like '%knee%' from public.coach_lead_events e
           where e.lead_id = lead.id and e.kind = 'enquiry'), 'an answer about health is never kept';
  assert public.coach_connect_take(k2, '{"k":"lead","first":"Aoife","email":"aoife@mail.ie","id":"r1"}') ->> 'how' = 'again', 'the same send twice';
  assert (select n from public.coach_hooks h where h.coach_id = ws_ and tool = 'tally') = 1, 'counted once';

  -- what cannot be used is said on the address, and cleared by the next that can
  assert public.coach_connect_take(k2, '{"k":"lead","first":"Nobody"}') ->> 'error' = 'no_contact', 'nothing to reach them by';
  assert public.coach_connect_take(k2, '{"k":"lead","first":"see https://x.co","email":"a@b.ie"}') ->> 'error' = 'bad_name', 'a link is not a name';
  assert (select last_err = 'bad_name' and err_at is not null from public.coach_hooks h where h.coach_id = ws_ and tool = 'tally'), 'said on the address';
  -- ManyChat may know only an Instagram name
  j := public.coach_connect_take(k2, '{"k":"lead","ig":"@niamh.lifts","src":"ig"}');
  assert j ->> 'how' = 'lead', j::text;
  assert (select l.ig = 'niamh.lifts' and l.src = 'ig' and l.email = '' from public.coach_leads l where l.ws = ws_ and l.ig <> ''), 'by their Instagram name';
  assert (select last_err = '' from public.coach_hooks h where h.coach_id = ws_ and tool = 'tally'), 'cleared';
  -- then gives an email: still one person
  perform public.coach_connect_take(k2, '{"k":"lead","first":"Niamh","ig":"niamh.lifts","email":"niamh@mail.ie"}');
  assert (select count(*) = 1 and bool_and(email = 'niamh@mail.ie') from public.coach_leads l where l.ws = ws_ and l.ig = 'niamh.lifts'), 'one person';
  -- the coach's own page still needs an email
  assert pg_temp.refused($q$select public.sales_lead_inbound('00000000-0000-0000-0000-00000000c4a1', '{"first":"A","phone":"0871111111"}')$q$, 'no_email'), 'a page asks for an email';

  -- bookings
  k := public.connect_make_for(ws_, 'calendly', 'Calendly') ->> 'key';
  select count(*) into n0 from public.email_queue;
  assert n0 > 0, 'someone from a form is written to, as anyone who asks is';
  j := public.coach_connect_take(k, jsonb_build_object('k','booking','first','Conor','email','conor@mail.ie','ext','cal/1','at',soon,'mins',30,
    'name','Discovery call','link','https://zoom.us/j/1','tz','Europe/Dublin'));
  assert j ->> 'how' = 'booked', j::text;
  select * into c from public.coach_calls x where x.ws = ws_ and x.ext = 'cal/1';
  select * into lead from public.coach_leads l where l.id = c.lead_id;
  assert c.starts_at = soon and c.body ->> 'link' = 'https://zoom.us/j/1' and c.type = 'calendly' and lead.kind = 'booked', row_to_json(c)::text;
  assert public.coach_connect_take(k, jsonb_build_object('k','booking','first','Conor','email','conor@mail.ie','ext','cal/1','at',soon,'mins',30)) ->> 'how' = 'again', 'sent twice';
  -- moved: the tool says the old was called off, then where the new one is
  assert public.coach_connect_take(k, '{"k":"cancel","ext":"cal/1"}') ->> 'how' = 'off', 'called off';
  assert (select l.kind from public.coach_leads l where l.id = lead.id) = 'working', 'back to being worked';
  j := public.coach_connect_take(k, jsonb_build_object('k','booking','first','Conor','email','conor@mail.ie','ext','cal/2','was','cal/1','at',soon + interval '1 day','mins',45));
  assert j ->> 'how' = 'moved', j::text;
  select * into c from public.coach_calls x where x.id = c.id;
  assert c.cancelled_at is null and c.starts_at = soon + interval '1 day' and c.mins = 45 and c.ext = 'cal/2', row_to_json(c)::text;
  assert (select l.kind from public.coach_leads l where l.id = lead.id) = 'booked', 'booked again';
  assert (select count(*) from public.coach_calls x where x.ws = ws_) = 1, 'one call';
  assert (select count(*) from public.coach_lead_tasks t where t.lead_id = lead.id and t.done_at is null) = 1, 'one task to confirm it';
  assert public.coach_connect_take(k, '{"k":"cancel","ext":"cal/2","why":"Sick"}') ->> 'how' = 'off', 'called off for good';
  assert public.coach_connect_take(k, '{"k":"cancel","ext":"cal/2"}') ->> 'how' = 'off'
     and (select count(*) from public.coach_lead_events e where e.lead_id = lead.id and e.kind = 'call_off') = 2, 'a second notice adds nothing';
  assert public.coach_connect_take(k, '{"k":"cancel","ext":"cal/unknown"}') ->> 'how' = 'none', 'a booking from before';
  assert public.coach_connect_take(k, '{"k":"booking","first":"X","email":"x@mail.ie","ext":"cal/3","at":"not a time"}') ->> 'error' = 'unread', 'no time, no call';
  assert public.coach_connect_take(k, '{"k":"cancel"}') ->> 'error' = 'unread', 'nothing Ember could read';
  assert (select count(*) from public.email_queue) = n0, 'Ember emails nobody about a booking made in another app';
  -- late and repeated notices change nothing
  assert public.coach_connect_take(k, jsonb_build_object('k','booking','first','Conor','email','conor@mail.ie','ext','cal/1','at',soon,'mins',30)) ->> 'how' = 'again', 'the first booking, late';
  assert public.coach_connect_take(k, jsonb_build_object('k','booking','first','Conor','email','conor@mail.ie','ext','cal/2','was','cal/1','at',soon,'mins',30)) ->> 'how' = 'again', 'a cancelled one stays off';
  assert public.coach_connect_take(k, jsonb_build_object('k','booking','first','U','email','u@mail.ie','ext','cal/unknown','at',soon,'mins',30)) ->> 'how' = 'again', 'called off before it came';
  assert (select count(*) filter (where cancelled_at is null) = 0 and count(*) = 1 from public.coach_calls x where x.ws = ws_), 'no call came back';
  -- whose booking it is comes from its shape, whatever address it was sent to
  k2 := public.connect_make_for(ws_, 'tally', 'Tally') ->> 'key';
  perform public.coach_connect_take(k2, jsonb_build_object('k','booking','tool','calcom','first','Ger','email','ger@mail.ie','ext','cal:9','at',soon,'mins',30));
  assert (select x.type = 'calcom' from public.coach_calls x where x.ws = ws_ and x.ext = 'cal:9'), 'booked in Cal.com';
  -- a client of the coach's is not somebody new
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c4ff', 'client@mail.ie');
  insert into public.coach_links (coach_id, client_id, code, status, coach_name)
    values (ws_, '00000000-0000-0000-0000-00000000c4ff', 'CONNTEST1', 'active', 'Coach');
  assert public.coach_connect_take(k, jsonb_build_object('k','booking','first','Cl','email','client@mail.ie','ext','cal/c','at',soon,'mins',30)) ->> 'how' = 'client', 'a client';
  assert not exists (select 1 from public.coach_leads l where l.ws = ws_ and l.email = 'client@mail.ie'), 'not a lead';
  -- health said in an answer, a note or the rest of the question is left out; a goal is kept
  perform public.coach_connect_take(k2, '{"k":"lead","first":"Dee","email":"dee@mail.ie","note":"I have diabetes and a bad knee","answers":[
    {"q":"Anything we should know?","a":"I am pregnant"},{"q":"Do you","a":"Yes, two","h":"Do you have any injuries?"},{"q":"Main goal","a":"Lose weight and run 5k"}]}');
  assert (select string_agg(e::text, ' ') !~* 'diabet|knee|pregnan|Yes, two' and string_agg(e::text, ' ') ~ 'Lose weight'
            from public.coach_lead_events e join public.coach_leads l on l.id = e.lead_id where l.email = 'dee@mail.ie'), 'health is left out';
  -- the coach's own tags are never pushed out
  update public.coach_leads l set tags = '{z1,z2,z3,z4,z5,z6,z7,z8}' where l.email = 'dee@mail.ie';
  perform public.coach_connect_take(k2, '{"k":"lead","first":"Dee","email":"dee@mail.ie","tags":["a1","a2"]}');
  assert (select l.tags = '{z1,z2,z3,z4,z5,z6,z7,z8}' from public.coach_leads l where l.email = 'dee@mail.ie'), 'tags';
  raise notice 'ok';
end;
$$;
rollback;
\echo all checks passed
