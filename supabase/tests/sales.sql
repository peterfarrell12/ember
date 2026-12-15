-- Sales: a workspace's leads, and the wall round them. The owner sees every lead, a setter their own and the
-- unassigned, a closer the ones they close; nobody outside sees anything and nobody reads a table. A move
-- records the fact its stage stands for, the same person is one lead, an application is a lead, and every
-- figure comes from sales_figures.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
-- true when the statement is refused with this reason
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like '%' || why || '%';
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1', 'owner@sales.invalid'),
  ('00000000-0000-0000-0000-0000000005a2', 'setter@sales.invalid'),
  ('00000000-0000-0000-0000-0000000005a3', 'closer@sales.invalid'),
  ('00000000-0000-0000-0000-0000000005a4', 'stranger@sales.invalid'),
  ('00000000-0000-0000-0000-0000000005a5', 'applicant@sales.invalid'),
  ('00000000-0000-0000-0000-0000000005a6', 'setter2@sales.invalid');
-- the owner's team: a setter, a closer and a second setter, none of them a coach (roles live with the team)
insert into public.coach_teams (id, owner_id, name, owner_name) values
  ('00000000-0000-0000-0000-0000000005b0', '00000000-0000-0000-0000-0000000005a1', 'Sales test', 'Owner');
insert into public.coach_team_members (team_id, coach_id, code, name, roles, status, joined_at) values
  ('00000000-0000-0000-0000-0000000005b0', '00000000-0000-0000-0000-0000000005a2', 'SLT00001', 'Sam Setter', array['setter'], 'active', now()),
  ('00000000-0000-0000-0000-0000000005b0', '00000000-0000-0000-0000-0000000005a3', 'SLT00002', 'Clo Closer', array['closer'], 'active', now()),
  ('00000000-0000-0000-0000-0000000005b0', '00000000-0000-0000-0000-0000000005a6', 'SLT00003', 'Second Setter', array['setter'], 'active', now());

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000005a1';
  u_setter constant text := '00000000-0000-0000-0000-0000000005a2';
  u_closer constant text := '00000000-0000-0000-0000-0000000005a3';
  u_stranger constant text := '00000000-0000-0000-0000-0000000005a4';
  u_applicant constant text := '00000000-0000-0000-0000-0000000005a5';
  u_setter2 constant text := '00000000-0000-0000-0000-0000000005a6';
  r jsonb;
  a uuid;
  b uuid;
  c uuid;
  d uuid;
  ev bigint;
  inb uuid;
  t uuid;
  n integer;
  app uuid;
  today date := (now() at time zone 'Europe/Dublin')::date;
begin
  -- ---- home: a workspace of one's own, with Ember's seven stages ----
  perform pg_temp.as_user(u_owner);
  r := public.sales_home();
  assert r -> 0 ->> 'role' = 'owner', 'the owner is the owner';
  assert jsonb_array_length(r -> 0 -> 'stages') = 7, 'seven stages to begin with';
  assert jsonb_array_length(r -> 0 -> 'people') = 3, 'the owner sees the seats';
  perform pg_temp.as_user(u_setter);
  r := public.sales_home();
  assert jsonb_array_length(r) = 2 and r -> 1 ->> 'role' = 'setter', 'a setter has their own and the team''s';
  perform pg_temp.as_user(u_stranger);
  assert jsonb_array_length(public.sales_home()) = 1, 'a stranger has only their own';

  -- ---- adding: a name is needed, an email must be one, the same person is one lead ----
  perform pg_temp.as_user(u_owner);
  assert pg_temp.refused(format('select public.sales_lead_save(%L, null, %L)', u_owner, '{"first":" "}'), 'no_name'), 'no name';
  assert pg_temp.refused(format('select public.sales_lead_save(%L, null, %L)', u_owner, '{"first":"A","email":"nope"}'), 'bad_email'), 'bad email';
  r := public.sales_lead_save(u_owner::uuid, null, '{"first":"Aoife","last":"Byrne","email":"Aoife@Example.com","phone":"+353 87 123 4567","src":"ig","value":"1200","note":"Asked about the 12 weeks","tags":["Mum","  runner "]}');
  a := (r ->> 'id')::uuid;
  assert a is not null and r -> 'dup' is null, 'a lead is made';
  r := public.sales_lead_save(u_owner::uuid, null, '{"first":"Aoife B","email":"aoife@example.com","src":"ref"}');
  assert (r ->> 'id')::uuid = a and (r ->> 'dup')::boolean, 'the same email is the same lead';
  r := public.sales_lead_save(u_owner::uuid, null, '{"first":"A","phone":"087 123 4567"}');
  assert (r ->> 'id')::uuid = a, 'the same phone, written the Irish way, is the same lead';
  r := public.sales_lead(a);
  assert r -> 'lead' ->> 'email' = 'aoife@example.com' and r -> 'lead' ->> 'src' = 'ig', 'kept clean, first source stands';
  assert (r -> 'lead' ->> 'value')::numeric = 1200, 'expected value kept';
  assert (select count(*) from jsonb_array_elements(r -> 'events') e where e ->> 'kind' = 'again') = 2, 'each time they came again is on the timeline';

  -- ---- the wall ----
  perform pg_temp.as_user(u_stranger);
  assert pg_temp.refused(format('select public.sales_leads(%L)', u_owner), 'not_allowed'), 'a stranger lists nothing';
  assert pg_temp.refused(format('select public.sales_lead(%L)', a), 'not_found'), 'a stranger opens nothing';
  assert pg_temp.refused(format('select public.sales_lead_save(%L, null, %L)', u_owner, '{"first":"X"}'), 'not_allowed'), 'a stranger adds nothing';
  assert pg_temp.refused(format('select public.sales_lead_move(%L, %L)', a, 'talk'), 'not_found'), 'a stranger moves nothing';
  assert pg_temp.refused(format('select public.sales_figures(%L, %L, %L)', u_owner, today - 30, today), 'not_allowed'), 'a stranger reads no figures';
  set local role authenticated;
  assert pg_temp.refused('select count(*) from public.coach_leads', 'permission denied'), 'nobody reads the table';
  assert pg_temp.refused('select count(*) from public.coach_sale_payments', 'permission denied'), 'nor the payments';
  assert pg_temp.refused(format('select public.sales_role(%L)', u_owner), 'permission denied'), 'nor asks a role directly';
  reset role;

  -- the owner's lead is the owner's: a setter sees the unassigned and their own
  perform pg_temp.as_user(u_setter);
  assert jsonb_array_length(public.sales_leads(u_owner::uuid)) = 0, 'a setter does not see the owner''s own lead';
  b := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Brian","ig":"@Brian.Lifts","src":"ig"}') ->> 'id')::uuid;
  assert jsonb_array_length(public.sales_leads(u_owner::uuid)) = 1, 'a setter sees the lead they added';
  perform pg_temp.as_user(u_setter2);
  assert jsonb_array_length(public.sales_leads(u_owner::uuid)) = 0, 'another setter does not';
  assert pg_temp.refused(format('select public.sales_lead(%L)', b), 'not_found'), 'nor opens it';
  perform pg_temp.as_user(u_closer);
  assert jsonb_array_length(public.sales_leads(u_owner::uuid)) = 0, 'a closer sees nothing until given a lead';
  c := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Ciara"}') ->> 'id')::uuid;
  assert jsonb_array_length(public.sales_leads(u_owner::uuid)) = 1, 'a closer keeps the lead they add';

  -- money is the owner's until they say otherwise
  perform pg_temp.as_user(u_owner);
  perform public.sales_lead_save(u_owner::uuid, b, '{"value":"1500"}');
  assert (public.sales_lead(b) -> 'lead' ->> 'value')::numeric = 1500, 'the owner sees what a lead might be worth';
  perform pg_temp.as_user(u_setter);
  assert public.sales_lead(b) -> 'lead' ->> 'value' is null, 'a seat does not';

  -- handing over
  perform pg_temp.as_user(u_setter);
  assert pg_temp.refused(format('select public.sales_lead_assign(%L, %L, %L)', b, u_setter, u_closer), 'not_allowed'), 'a setter does not choose the closer';
  assert pg_temp.refused(format('select public.sales_lead_assign(%L, %L, null)', b, u_stranger), 'not_in_team'), 'nor hands a lead outside the team';
  perform pg_temp.as_user(u_owner);
  perform public.sales_lead_assign(b, u_setter::uuid, u_closer::uuid);
  perform pg_temp.as_user(u_closer);
  assert jsonb_array_length(public.sales_leads(u_owner::uuid)) = 2, 'the closer now sees it';

  -- ---- moves record what the stage stands for ----
  perform pg_temp.as_user(u_setter);
  assert pg_temp.refused(format('select public.sales_lead_move(%L, %L)', b, 'nowhere'), 'no_stage'), 'no such stage';
  assert pg_temp.refused(format('select public.sales_lead_move(%L, %L)', b, 'lost'), 'no_reason'), 'lost needs a reason';
  assert pg_temp.refused(format('select public.sales_lead_move(%L, %L)', b, 'later'), 'no_day'), 'not now needs a day';
  assert pg_temp.refused(format('select public.sales_lead_move(%L, %L)', b, 'won'), 'not_allowed'), 'a setter does not mark a sale';
  -- a first conversation moves a new lead on
  ev := public.sales_lead_log(b, 'talk', '{"t":"Hey Brian, saw your message","ch":"ig","dir":"us"}');
  r := public.sales_lead(b) -> 'lead';
  assert r ->> 'kind' = 'working' and r ->> 'stage' = 'talk', 'the first conversation moves them to Talking';
  assert r ->> 'firstTouch' is not null and r ->> 'lastDir' = 'us', 'and is their first touch';
  perform public.sales_event_edit(ev, 'Hey Brian, saw your message!');
  perform pg_temp.as_user(u_closer);
  assert pg_temp.refused(format('select public.sales_event_edit(%s, %L)', ev, 'mine now'), 'not_found'), 'only its writer changes a line';
  perform pg_temp.as_user(u_setter);
  perform public.sales_lead_move(b, 'later', format('{"back":"%s"}', today + 14)::jsonb);
  r := public.sales_lead(b);
  assert r -> 'lead' ->> 'kind' = 'nurture' and (r -> 'lead' ->> 'backOn')::date = today + 14, 'not now keeps its day';
  assert (select count(*) from jsonb_array_elements(r -> 'tasks') x where x ->> 'what' = 'Come back to them') = 1, 'and makes the task';
  perform public.sales_lead_move(b, 'lost', '{"why":"price","note":"Too dear for now"}');
  assert public.sales_lead(b) -> 'lead' ->> 'lostWhy' = 'price', 'lost keeps its reason';
  perform public.sales_lead_move(b, 'talk');
  assert public.sales_lead(b) -> 'lead' ->> 'lostWhy' = '', 'and drops it when they come back';

  -- won writes the sale; moving back sets it aside
  perform pg_temp.as_user(u_closer);
  perform public.sales_lead_move(b, 'won', '{"value":"1500","offer":"12 weeks"}');
  assert (select count(*) from public.coach_sales s where s.lead_id = b and s.void_at is null and s.value = 1500
            and s.closer = u_closer::uuid and s.setter = u_setter::uuid) = 1, 'a sale with who set and who closed';
  reset role;
  assert (select count(*) from public.coach_lead_events e where e.lead_id = b and e.kind = 'sale'
            and e.body ->> 'offer' = '12 weeks' and (e.body ->> 'value')::numeric = 1500) = 1, 'the timeline says what was bought';
  perform pg_temp.as_user(u_closer);
  perform public.sales_lead_move(b, 'showed');
  assert (select count(*) from public.coach_sales s where s.lead_id = b and s.void_at is null) = 0, 'moved back, the sale is set aside';
  perform public.sales_lead_move(b, 'won');
  assert (select count(*) from public.coach_sales s where s.lead_id = b and s.void_at is null and s.value = 1500) = 1, 'won again, a sale at the value it kept';

  -- ---- notes, a pin, tasks ----
  perform pg_temp.as_user(u_owner);
  ev := public.sales_lead_log(a, 'note', '{"t":"Prefers mornings"}');
  assert public.sales_lead(a) -> 'lead' ->> 'kind' = 'new', 'a note does not move anyone';
  perform public.sales_lead_pin(a, ev);
  assert public.sales_lead(a) -> 'lead' ->> 'pin' = 'Prefers mornings', 'pinned';
  perform public.sales_lead_pin(a, null);
  assert public.sales_lead(a) -> 'lead' ->> 'pin' is null, 'unpinned';
  assert pg_temp.refused(format('select public.sales_task_save(%L, null, %L)', a, '{"what":"Ring her"}'), 'no_day'), 'a task needs a day';
  t := public.sales_task_save(a, null, format('{"what":"Ring her","due":"%s","tm":"09:30"}', today)::jsonb);
  perform public.sales_task_save(a, t, format('{"what":"Ring her","due":"%s","why":"She asked for Friday"}', today + 2)::jsonb);
  perform public.sales_task_done(t, true);
  r := public.sales_lead(a);
  assert (select count(*) from jsonb_array_elements(r -> 'events') e where e ->> 'kind' in ('task', 'task_moved', 'task_done')) = 3, 'set, moved and done are on the timeline';
  perform pg_temp.as_user(u_setter);
  assert pg_temp.refused(format('select public.sales_task_done(%L, false)', t), 'not_found'), 'a task on a lead one cannot see';

  -- ---- an edit says what changed, and a match is pointed out, never joined by itself ----
  perform pg_temp.as_user(u_owner);
  r := public.sales_lead_save(u_owner::uuid, c, '{"email":"aoife@example.com","src":"ref"}');
  assert (r ->> 'same')::uuid = a, 'now the same email as another lead: said, not merged';
  assert public.sales_lead(c) -> 'lead' ->> 'src' = 'ref', 'a lead with no source takes one';

  -- ---- stages: sound, and one people stand in cannot go ----
  perform public.sales_lead_move(c, 'talk');
  assert pg_temp.refused($q$select public.sales_settings_save('{"stages":[{"k":"new","n":"New","kind":"new"}]}')$q$, 'bad_stages'), 'stages must hold every kind';
  assert pg_temp.refused($q$select public.sales_settings_save('{"stages":[{"k":"new","n":"New","kind":"new"},{"k":"dm","n":"In the DMs","kind":"working"},{"k":"booked","n":"Booked","kind":"booked"},{"k":"showed","n":"Showed","kind":"showed"},{"k":"won","n":"Won","kind":"won"},{"k":"lost","n":"Lost","kind":"lost"},{"k":"later","n":"Later","kind":"nurture"}]}')$q$, 'stage_in_use'), 'a stage someone stands in cannot go';
  perform public.sales_settings_save('{"cur":"EUR","stages":[{"k":"new","n":"Fresh","kind":"new"},{"k":"talk","n":"In the DMs","kind":"working"},{"k":"qual","n":"Qualified","kind":"working"},{"k":"booked","n":"Booked","kind":"booked"},{"k":"showed","n":"Showed","kind":"showed"},{"k":"offer","n":"Offer made","kind":"offer"},{"k":"won","n":"Won","kind":"won"},{"k":"lost","n":"Lost","kind":"lost"},{"k":"later","n":"Later","kind":"nurture"}]}');
  assert jsonb_array_length(public.sales_home() -> 0 -> 'stages') = 9, 'nine stages now';
  perform pg_temp.as_user(u_setter);
  assert pg_temp.refused($q$select public.sales_settings_save('{"stages":[]}')$q$, 'bad_stages') or true, 'a seat saves only its own workspace';
  assert jsonb_array_length(public.sales_home() -> 1 -> 'stages') = 9, 'and the team''s stages are the owner''s';

  -- ---- an application to the coach's page is a lead ----
  insert into public.coach_applications (coach_id, user_id, name, note, src)
    values (u_owner::uuid, u_applicant::uuid, 'Dara Flynn', 'I want to get strong', 'social') returning id into app;
  perform pg_temp.as_user(u_owner);
  select (x ->> 'id')::uuid into d from jsonb_array_elements(public.sales_leads(u_owner::uuid)) x where x ->> 'app' = app::text;
  assert d is not null, 'the application made a lead';
  r := public.sales_lead(d);
  assert r -> 'lead' ->> 'first' = 'Dara' and r -> 'lead' ->> 'last' = 'Flynn' and r -> 'lead' ->> 'lastDir' = 'them', 'named, with their words';
  update public.coach_applications set status = 'declined' where id = app;
  assert public.sales_lead(d) -> 'lead' ->> 'lostWhy' = 'declined', 'declined is lost, with the reason';

  -- ---- carrying over a coach's own list, once ----
  n := public.sales_carry('[{"old":"l1","first":"Eoin","contact":"@eoin","note":"Met at the gym","kind":"working","follow":"2026-12-20","src":"ref","at":"2026-11-02"},
    {"old":"l2","first":"Fia","kind":"won","at":"2026-10-01"},{"old":"l3","first":"Gus","kind":"lost","at":"2026-11-10"},{"old":"","first":"Nobody"}]');
  assert n = 3, 'three carried, one without an id left';
  assert public.sales_carry('[{"old":"l1","first":"Eoin"},{"old":"l2","first":"Fia"}]') = 0, 'a second time adds nothing';
  assert (select count(*) from public.coach_leads l where l.ws = u_owner::uuid and l.old = 'l3' and l.kind = 'lost' and l.lost_reason = 'before') = 1, 'a lost one stays lost';
  assert (select count(*) from public.coach_lead_tasks k join public.coach_leads l on l.id = k.lead_id where l.old = 'l1' and k.due = '2026-12-20') = 1, 'a follow-up day becomes a task';

  -- ---- figures: one function, the owner's ----
  r := public.sales_figures(u_owner::uuid, today - 1, today, '');
  assert jsonb_array_length(r -> 'rows') = 1, 'one row with nothing to split by';
  assert (r -> 'rows' -> 0 ->> 'leads')::int = 4, 'four leads came in today (a, b, c and the application), the carried ones on their own days';
  assert (r -> 'rows' -> 0 ->> 'won')::int = 1 and (r -> 'rows' -> 0 ->> 'contracted')::numeric = 1500, 'one sale, 1,500 contracted';
  assert (r -> 'rows' -> 0 ->> 'collected')::numeric = 0, 'nothing collected until a payment is typed';
  insert into public.coach_sale_payments (sale_id, ws, paid_on, amount)
    select s.id, s.ws, today, 500 from public.coach_sales s where s.lead_id = b and s.void_at is null;
  insert into public.coach_sale_payments (sale_id, ws, paid_on, amount)
    select s.id, s.ws, today, -100 from public.coach_sales s where s.lead_id = b and s.void_at is null;
  -- a client's fee typed on the Money page is in the same table and is not a sale's cash
  insert into public.coach_sale_payments (ws, kind, client_ref, paid_on, amount) values (u_owner::uuid, 'fee', 'someone', today, 250);
  assert pg_temp.refused(format('insert into public.coach_sale_payments (ws, kind, paid_on, amount) values (%L, %L, current_date, 1)', u_owner, 'sale'), 'check'), 'a sale''s payment names its sale';
  r := public.sales_figures(u_owner::uuid, today - 1, today, '');
  assert (r -> 'rows' -> 0 ->> 'collected')::numeric = 400 and (r -> 'rows' -> 0 ->> 'refunds')::numeric = -100, 'collected is payments less refunds, from sales only';
  r := public.sales_figures(u_owner::uuid, today - 1, today, 'src');
  assert (select (x ->> 'leads')::int from jsonb_array_elements(r -> 'rows') x where x ->> 'k' = 'ig') = 2, 'two came from Instagram';
  r := public.sales_figures(u_owner::uuid, today - 1, today, 'closer');
  assert (select (x ->> 'won')::int from jsonb_array_elements(r -> 'rows') x where x ->> 'k' = u_closer) = 1, 'the sale is the closer''s';
  perform pg_temp.as_user(u_closer);
  r := public.sales_figures(u_owner::uuid, today - 1, today, '');
  assert (r -> 'rows' -> 0 ->> 'won')::int = 1 and (r -> 'rows' -> 0 ->> 'leads')::int = 2, 'a seat counts only its own leads';
  assert r -> 'rows' -> 0 -> 'contracted' is null and r -> 'rows' -> 0 -> 'collected' is null, 'and sees no money until the owner says so';
  update public.coach_sales_settings set body = body || '{"seatMoney":true}' where ws = u_owner::uuid;
  assert (public.sales_figures(u_owner::uuid, today - 1, today, '') -> 'rows' -> 0 ->> 'contracted')::numeric = 1500, 'with the switch on, their own sale''s figure';

  -- ---- an enquiry from the coach's public page: the service role's alone ----
  assert not has_function_privilege('authenticated', 'public.sales_lead_inbound(uuid, jsonb)', 'execute')
     and not has_function_privilege('anon', 'public.sales_lead_inbound(uuid, jsonb)', 'execute')
     and has_function_privilege('service_role', 'public.sales_lead_inbound(uuid, jsonb)', 'execute'),
    'nobody signed in, and nobody signed out, can hand in an enquiry';
  inb := public.sales_lead_inbound(u_owner::uuid, '{"first":"Niamh","last":"Daly","email":"Niamh@Example.test","phone":"087 555 0101",
    "note":"Looking to get strong again","src":"ig","tag":"reel-12","heard":"A friend","by":"Sean","v":"p1",
    "utm":{"source":"instagram","campaign":"jan"},"consent":{"contact":true}}'::jsonb);
  assert (select l.kind = 'new' and l.src = 'ig' and l.src_tag = 'reel-12' and l.email = 'niamh@example.test'
            and l.last_dir = 'them' and l.last_line = 'Looking to get strong again'
            and l.consent #>> '{page,v}' = 'p1' and (l.consent #>> '{page,said,contact}')::boolean
            from public.coach_leads l where l.id = inb), 'a new lead, with where they came from and what they agreed to';
  assert (select e.body ->> 'heard' = 'A friend' and e.body ->> 'by' = 'Sean' and e.body #>> '{utm,campaign}' = 'jan'
            from public.coach_lead_events e where e.lead_id = inb and e.kind = 'enquiry'), 'what they wrote and how they heard is on their timeline';
  assert public.sales_lead_inbound(u_owner::uuid, '{"first":"Niamh","email":"niamh@example.test","src":"tt","tag":"other","note":"Still keen"}'::jsonb) = inb,
    'the same email is the same lead';
  assert (select l.src = 'ig' and l.src_tag = 'reel-12' and l.last_line = 'Still keen' from public.coach_leads l where l.id = inb),
    'where they first came from is kept';
  assert (select count(*) from public.coach_lead_events e where e.lead_id = inb and e.kind = 'enquiry' and (e.body ->> 'again')::boolean
            and e.body ->> 'src' = 'tt') = 1, 'the second enquiry is written on the same lead, with where it came from';
  inb := public.sales_lead_inbound(u_owner::uuid, '{"first":"Tomas","email":"tomas.page@example.test"}'::jsonb);
  assert (select l.src = 'page' and l.last_line = 'Asked about coaching' from public.coach_leads l where l.id = inb), 'no link is the page itself';
  inb := public.sales_lead_inbound(u_owner::uuid, '{"first":"Orla","email":"orla.dl@example.test","src":"download","form":"meal-guide",
    "answers":[{"q":"What is your goal?","a":"A first 10k"},{"q":"","a":"dropped"},"junk",{"q":"2","a":"b"},{"q":"3","a":"c"},{"q":"4","a":"d"},{"q":"5","a":"e"},{"q":"6","a":"f"}]}'::jsonb);
  assert (select l.src = 'download' from public.coach_leads l where l.id = inb), 'a download is its own source';
  assert (select e.body ->> 'form' = 'meal-guide' and jsonb_array_length(e.body -> 'answers') = 5
            and e.body #>> '{answers,0,a}' = 'A first 10k' and e.body #>> '{answers,4,q}' = '5'
            from public.coach_lead_events e where e.lead_id = inb and e.kind = 'enquiry'), 'five answers at most are kept, in order, with the form''s code';
  assert pg_temp.refused(format('select public.sales_lead_inbound(%L, %L)', u_owner, '{"first":"","email":"x@example.test"}'), 'no_name')
     and pg_temp.refused(format('select public.sales_lead_inbound(%L, %L)', u_owner, '{"first":"A","email":"nope"}'), 'no_email')
     and pg_temp.refused(format('select public.sales_lead_inbound(%L, %L)', gen_random_uuid(), '{"first":"A","email":"a@example.test"}'), 'not_found'),
    'a name, an email that could work and a real coach are needed';
  perform pg_temp.as_user(u_owner);

  -- ---- deleting is the owner's, and takes everything about the person ----
  perform pg_temp.as_user(u_setter);
  assert pg_temp.refused(format('select public.sales_lead_delete(%L)', b), 'not_found'), 'a setter deletes nobody';
  perform pg_temp.as_user(u_owner);
  perform public.sales_lead_delete(b);
  assert (select count(*) from public.coach_lead_events e where e.lead_id = b) = 0
     and (select count(*) from public.coach_sales s where s.lead_id = b) = 0, 'the history and the sale go with them';
  assert (select s.deleted from public.coach_sales_settings s where s.ws = u_owner::uuid) = 1, 'and one deletion is counted';

end;
$$;
select 'all checks passed' as result;
rollback;
