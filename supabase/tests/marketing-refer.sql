-- A client's referral link: made only with a published page and an active coach who is not themselves, an
-- enquiry through it marked for the coach by first name and initial and counted for the client, a dead token
-- an ordinary enquiry, and the token gone when it is switched off or the coaching ends.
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
  ('00000000-0000-0000-0000-00000000f0a1', 'coach@ref.invalid'),
  ('00000000-0000-0000-0000-00000000f0a2', 'client@ref.invalid'),
  ('00000000-0000-0000-0000-00000000f0a3', 'other@ref.invalid'),
  ('00000000-0000-0000-0000-00000000f0a4', 'coach2@ref.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000f0a1', '00000000-0000-0000-0000-00000000f0a2', 'REFLINK1', 'active', 'Mara', 'Ciara Murphy'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000f0a1', '00000000-0000-0000-0000-00000000f0a1', 'REFSELF1', 'active', 'Mara', 'Mara');
insert into public.coach_pages (coach_id, slug, name, about, open, state, refer_line) values
  ('00000000-0000-0000-0000-00000000f0a1', 'ref-test-page', 'Coach Mara', 'About', true, 'draft', 'Thank you for passing my name on.'),
  ('00000000-0000-0000-0000-00000000f0a4', 'ref-other-page', 'Coach Two', 'About', true, 'published', '');

do $$
declare
  u_coach constant text := '00000000-0000-0000-0000-00000000f0a1';
  u_client constant text := '00000000-0000-0000-0000-00000000f0a2';
  u_other constant text := '00000000-0000-0000-0000-00000000f0a3';
  ws_ constant uuid := '00000000-0000-0000-0000-00000000f0a1';
  j jsonb;
  tok text;
  tok2 text;
  ev jsonb;
begin
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';

  -- nothing to share while the page is a draft, for someone with no coach, or for the coach as their own client
  perform pg_temp.as_user(u_client);
  assert public.coach_ref_mine() is null, 'a draft page is not shared';
  assert pg_temp.refused('select public.coach_ref_on()', 'no_page'), 'no link is made for a draft page';
  perform pg_temp.as_server();
  update public.coach_pages set state = 'published' where coach_id = ws_;
  perform pg_temp.as_user(u_other);
  assert public.coach_ref_mine() is null, 'someone with no coach has nothing to share';
  perform pg_temp.as_user(u_coach);
  assert public.coach_ref_mine() is null, 'a coach as their own client has no link';

  -- the client: nothing is made until they ask for it
  perform pg_temp.as_user(u_client);
  j := public.coach_ref_mine();
  assert j ->> 'slug' = 'ref-test-page' and not (j ->> 'on')::boolean and j ->> 'token' is null and (j ->> 'n')::int = 0,
    'before it is switched on there is a page and no link: ' || j::text;
  assert j ->> 'line' = 'Thank you for passing my name on.', 'the coach''s own line comes with it';
  j := public.coach_ref_on();
  tok := j ->> 'token';
  assert tok ~ '^r[0-9a-f]{20}$' and (j ->> 'on')::boolean, 'a link is made: ' || j::text;
  assert (public.coach_ref_on() ->> 'token') = tok, 'asking again keeps the same link';
  assert position('ciara' in lower(tok)) = 0, 'the token names nobody';
  assert not has_table_privilege('authenticated', 'public.coach_page_refs', 'select')
     and not has_table_privilege('anon', 'public.coach_page_refs', 'select'), 'nobody reads the table';
  assert not has_function_privilege('authenticated', 'public.coach_page_enquire_form(text, jsonb, text)', 'execute')
     and not has_function_privilege('anon', 'public.coach_page_enquire(text, jsonb, text)', 'execute'), 'only the server sends an enquiry';

  -- an enquiry through it
  perform pg_temp.as_server();
  j := public.coach_page_enquire('ref-test-page', jsonb_build_object('first', 'Niamh', 'email', 'niamh@ref.invalid', 'by', tok), 'net-r1');
  assert (j ->> 'ok')::boolean, 'the enquiry went in: ' || j::text;
  select e.body into ev from public.coach_lead_events e
    join public.coach_leads l on l.id = e.lead_id
    where l.email = 'niamh@ref.invalid' and e.kind = 'enquiry';
  assert ev ->> 'by' = 'Ciara M.', 'the coach reads a first name and an initial, never the token: ' || ev::text;
  assert (select l.src || '|' || l.src_tag from public.coach_leads l where l.email = 'niamh@ref.invalid') = 'client|referral',
    'with no tracked link the source is a client, labelled referral';
  assert not exists (select 1 from public.coach_lead_events e where e.body::text like '%' || tok || '%'), 'the token is kept nowhere on the lead';

  -- the client is told a number and nothing else
  perform pg_temp.as_user(u_client);
  j := public.coach_ref_mine();
  assert (j ->> 'n')::int = 1, 'one person got in touch: ' || j::text;
  assert j::text not like '%niamh%' and j::text not like '%Niamh%', 'never who';

  -- the coach's report has the row
  perform pg_temp.as_user(u_coach);
  j := public.mkt_sources(current_date - 1, current_date + 1);
  assert exists (select 1 from jsonb_array_elements(j -> 'rows') x where x ->> 'src' = 'client' and (x ->> 'leads')::int = 1),
    'the sources report has a referrals row: ' || j::text;

  -- a tracked link keeps its own source, and the referral is still marked and counted
  perform pg_temp.as_server();
  insert into public.coach_page_links (coach_id, code, label, ch) values (ws_, 'bio', 'Link in bio', 'ig');
  j := public.coach_page_enquire('ref-test-page', jsonb_build_object('first', 'Orla', 'email', 'orla@ref.invalid', 'by', tok, 's', 'bio'), 'net-r2');
  assert (select l.src || '|' || l.src_tag from public.coach_leads l where l.email = 'orla@ref.invalid') = 'ig|bio', 'the link''s source stands';
  assert (select n from public.coach_page_refs where link_id = '00000000-0000-0000-0000-0000000000f1') = 2, 'and it is counted';

  -- a name typed into a link is kept as typed, as before
  j := public.coach_page_enquire('ref-test-page', '{"first":"Pia","email":"pia@ref.invalid","by":"Ciara"}', 'net-r3');
  assert (select e.body ->> 'by' from public.coach_lead_events e join public.coach_leads l on l.id = e.lead_id
            where l.email = 'pia@ref.invalid' and e.kind = 'enquiry') = 'Ciara', 'a typed name is untouched';

  -- the token on another coach's page is nothing there
  j := public.coach_page_enquire('ref-other-page', jsonb_build_object('first', 'Quin', 'email', 'quin@ref.invalid', 'by', tok), 'net-r4');
  assert (j ->> 'ok')::boolean, 'an ordinary enquiry to the other coach';
  assert (select e.body ->> 'by' from public.coach_lead_events e join public.coach_leads l on l.id = e.lead_id
            where l.email = 'quin@ref.invalid' and e.kind = 'enquiry') is null, 'another coach is told nothing by it';

  -- switched off: the token is dead, an enquiry with it is an ordinary one, the count stays
  perform pg_temp.as_user(u_client);
  perform public.coach_ref_off();
  j := public.coach_ref_mine();
  assert not (j ->> 'on')::boolean and j ->> 'token' is null and (j ->> 'n')::int = 2, 'off, with the count kept: ' || j::text;
  perform pg_temp.as_server();
  j := public.coach_page_enquire('ref-test-page', jsonb_build_object('first', 'Rory', 'email', 'rory@ref.invalid', 'by', tok), 'net-r5');
  assert (j ->> 'ok')::boolean, 'a dead token is still an enquiry';
  assert (select e.body ->> 'by' from public.coach_lead_events e join public.coach_leads l on l.id = e.lead_id
            where l.email = 'rory@ref.invalid' and e.kind = 'enquiry') is null, 'and is marked by nobody';
  assert (select l.src from public.coach_leads l where l.email = 'rory@ref.invalid') = 'page', 'with no source made up for it';
  assert (select n from public.coach_page_refs where link_id = '00000000-0000-0000-0000-0000000000f1') = 2, 'and not counted';

  -- on again is a new token; the coaching ending kills it
  perform pg_temp.as_user(u_client);
  tok2 := public.coach_ref_on() ->> 'token';
  assert tok2 ~ '^r[0-9a-f]{20}$' and tok2 <> tok, 'switched on again, the old link does not come back';
  perform pg_temp.as_server();
  update public.coach_links set status = 'ended' where id = '00000000-0000-0000-0000-0000000000f1';
  assert (select token from public.coach_page_refs where link_id = '00000000-0000-0000-0000-0000000000f1') is null, 'the coaching ended and the token went';
  perform pg_temp.as_user(u_client);
  assert public.coach_ref_mine() is null, 'and there is nothing to share';
end;
$$;

select 'all checks passed' as result;
rollback;
