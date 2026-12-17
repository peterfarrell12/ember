-- Marketing: the sources report from visit to client, a booking that keeps its link, the page's one yes or
-- no about booking, the enquiry's one confirmation, and what an Ember admin is told keeps it all off.
-- The app's own copy of the report's rules is held to the same cases in web/test/marketing.test.mjs.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/marketing.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.as_nobody() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like '%' || why || '%';
end;
$$;
create function pg_temp.row_of(r jsonb, kind_ text, key_ text) returns jsonb language sql as $$
  select x from jsonb_array_elements(r -> 'rows') x
   where x ->> 'kind' = kind_ and coalesce(x ->> 'code', x ->> 'src') = key_ limit 1;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0a1', 'owner@mkt.invalid'),
  ('00000000-0000-0000-0000-00000000c0a2', 'setter@mkt.invalid'),
  ('00000000-0000-0000-0000-00000000c0a3', 'stranger@mkt.invalid'),
  ('00000000-0000-0000-0000-00000000c0a4', 'admin@mkt.invalid');
insert into public.coach_pages (coach_id, slug, name, about, open, state, book) values
  ('00000000-0000-0000-0000-00000000c0a1', 'mkt-test-page', 'Coach Mara', 'About', true, 'published', 'https://cal.example.test/mara');
insert into public.coach_page_links (coach_id, code, label, ch) values
  ('00000000-0000-0000-0000-00000000c0a1', 'bio', 'Link in bio', 'ig'),
  ('00000000-0000-0000-0000-00000000c0a1', 'poster', 'Gym poster', 'qr');
insert into public.ember_admins (user_id) values ('00000000-0000-0000-0000-00000000c0a4');

-- the setter's seat in the owner's team, as the Sales tests make one
do $$
declare
  t uuid;
begin
  insert into public.coach_teams (owner_id, name, owner_name) values ('00000000-0000-0000-0000-00000000c0a1', 'Mara''s team', 'Mara') returning id into t;
  insert into public.coach_team_members (team_id, coach_id, code, name, roles, status, joined_at)
    values (t, '00000000-0000-0000-0000-00000000c0a2', 'MKTSEAT1', 'Sam Setter', array['setter'], 'active', now());
end;
$$;

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-00000000c0a1';
  u_setter constant text := '00000000-0000-0000-0000-00000000c0a2';
  u_stranger constant text := '00000000-0000-0000-0000-00000000c0a3';
  u_admin constant text := '00000000-0000-0000-0000-00000000c0a4';
  ws_ constant uuid := '00000000-0000-0000-0000-00000000c0a1';
  today_ date := (now() at time zone 'Europe/Dublin')::date;
  day_ date := (now() at time zone 'Europe/Dublin')::date + 7;
  dow text;
  t0 timestamptz;
  r jsonb;
  x jsonb;
  j jsonb;
  a uuid;
  h uuid;
  w uuid;
  n integer;
  plain jsonb;
begin
  dow := extract(dow from day_)::int::text;
  t0 := (day_ + time '09:00') at time zone 'Europe/Dublin';
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';
  -- Sales switched the lead's side on (20270217100000): this test starts from Ember's switch off, to walk both
  update public.ember_settings set value = 'false'::jsonb where key = 'sales_public';

  -- ---- what came in: three visits through the bio link, one to the plain address, one to a code nobody made
  perform public.coach_page_count('mkt-test-page', 'bio');
  perform public.coach_page_count('mkt-test-page', 'bio');
  perform public.coach_page_count('mkt-test-page', 'bio');
  perform public.coach_page_count('mkt-test-page', '');
  -- an enquiry through ?s=bio, one with another site's words and no link of the coach's, one with nothing
  j := public.coach_page_enquire('mkt-test-page', '{"first":"Aoife","email":"aoife@mkt.invalid","s":"bio"}', 'net-1');
  assert (j ->> 'ok')::boolean, 'the enquiry went in';
  j := public.coach_page_enquire('mkt-test-page',
    '{"first":"Una","email":"una@mkt.invalid","utm":{"src":"tt","source":"tiktok","campaign":"Spring Reset"}}', 'net-2');
  j := public.coach_page_enquire('mkt-test-page', '{"first":"Pat","email":"pat@mkt.invalid"}', 'net-3');
  select l.id into a from public.coach_leads l where l.ws = ws_ and l.email = 'aoife@mkt.invalid';
  assert (select l.src || '|' || l.src_tag from public.coach_leads l where l.id = a) = 'ig|bio', 'the link''s channel and code are on the lead';
  assert (select l.src || '|' || l.src_tag from public.coach_leads l where l.email = 'una@mkt.invalid') = 'tt|spring-reset',
    'another site''s words give a channel and a tag';

  -- one added by hand, as a referral, and one won by hand with a payment typed in
  perform pg_temp.as_user(u_owner);
  h := (public.sales_lead_save(ws_, null, '{"first":"Hugh","src":"ref"}') ->> 'id')::uuid;
  w := (public.sales_lead_save(ws_, null, '{"first":"Wynn","src":"ref"}') ->> 'id')::uuid;
  perform public.sales_lead_move(w, public.sales_stage_of(ws_, 'won'), '{"value":"900"}');
  perform public.sales_pay_put((select s.id from public.coach_sales s where s.lead_id = w),
    jsonb_build_object('amount', '300', 'on', today_::text, 'how', 'bank'));

  -- ---- the report, for the owner ----
  r := public.mkt_sources(today_ - 6, today_);
  x := pg_temp.row_of(r, 'link', 'bio');
  assert (x ->> 'visits')::int = 3 and (x ->> 'leads')::int = 1 and x ->> 'src' = 'ig' and x ->> 'label' = 'Link in bio',
    'the bio link: three visits, one enquiry: ' || coalesce(x::text, 'no row');
  x := pg_temp.row_of(r, 'link', 'poster');
  assert x is not null and (x ->> 'visits')::int = 0 and (x ->> 'leads')::int = 0, 'a link in use is listed with nothing behind it';
  x := pg_temp.row_of(r, 'nolink', 'tt');
  assert (x ->> 'leads')::int = 1 and not x ? 'visits', 'a lead with only another site''s words is counted under its channel, with no visit figure';
  x := pg_temp.row_of(r, 'page', 'page');
  assert (x ->> 'visits')::int = 1 and (x ->> 'leads')::int = 1, 'the plain address: ' || coalesce(x::text, 'no row');
  x := pg_temp.row_of(r, 'hand', 'ref');
  assert (x ->> 'leads')::int = 2 and (x ->> 'won')::int = 1 and (x ->> 'collected')::numeric = 300 and not x ? 'visits',
    'added by hand, one won with what was collected: ' || coalesce(x::text, 'no row');
  assert r -> 'rows' -> 0 ->> 'kind' = 'hand', 'what brought a client leads the table';
  -- the totals are Sales' own for the same dates
  plain := public.sales_figures(ws_, today_ - 6, today_, '') -> 'rows' -> 0;
  assert (r #>> '{total,leads}')::int = (plain ->> 'leads')::int and (r #>> '{total,won}')::int = (plain ->> 'won')::int
     and (r #>> '{total,collected}')::numeric = (plain ->> 'collected')::numeric and (r #>> '{total,leads}')::int = 5,
    'the totals are sales_figures'' own: ' || (r -> 'total')::text || ' against ' || plain::text;
  assert (r #>> '{total,visits}')::int = 4, 'four visits in all';

  -- a retired link keeps its row while something is behind it, and drops out once there is nothing
  update public.coach_page_links set gone = true where coach_id = ws_;
  r := public.mkt_sources(today_ - 6, today_);
  assert (pg_temp.row_of(r, 'link', 'bio') ->> 'gone')::boolean, 'a retired link keeps its past, marked';
  assert pg_temp.row_of(r, 'link', 'poster') is null, 'a retired link with nothing behind it is not listed';
  update public.coach_page_links set gone = false where coach_id = ws_;
  -- another period holds none of it
  r := public.mkt_sources(today_ - 400, today_ - 300);
  assert (r #>> '{total,leads}')::int = 0 and pg_temp.row_of(r, 'hand', 'ref') is null and pg_temp.row_of(r, 'link', 'bio') is not null,
    'an older period: the links, and nothing else';
  assert pg_temp.refused(format('select public.mkt_sources(%L, %L)', today_, today_ - 1), 'bad_period'), 'dates the wrong way round';

  -- ---- a setter: their own leads only, no money, no visits ----
  update public.coach_leads set setter = u_setter::uuid where id in (a, w);
  perform pg_temp.as_user(u_setter);
  r := public.mkt_sources(today_ - 6, today_, ws_);
  assert (r #>> '{total,leads}')::int = 2 and not (r -> 'total') ? 'collected' and not (r -> 'total') ? 'visits',
    'a setter is told about their own leads, with no money and no visits: ' || (r -> 'total')::text;
  x := pg_temp.row_of(r, 'link', 'bio');
  assert (x ->> 'leads')::int = 1 and not x ? 'visits' and not x ? 'collected', 'and the link their lead came through';
  assert pg_temp.row_of(r, 'link', 'poster') is null, 'a link none of their leads used is not theirs to see';
  perform pg_temp.as_user(u_stranger);
  assert pg_temp.refused(format('select public.mkt_sources(%L, %L, %L)', today_ - 6, today_, ws_), 'not_allowed'),
    'someone outside the workspace is told nothing';
  perform pg_temp.as_nobody();
  assert pg_temp.refused(format('select public.mkt_sources(%L, %L)', today_ - 6, today_), 'not_signed_in'), 'nor someone signed out';

  -- ---- one door to a call ----
  assert not (public.coach_page_web('mkt-test-page') ->> 'booking')::boolean, 'no booking page: the page says so';
  perform pg_temp.as_user(u_owner);
  perform public.sales_settings_save(jsonb_build_object(
    'calls', jsonb_build_object('tz', 'Europe/Dublin',
      'week', jsonb_build_object(dow, jsonb_build_array(jsonb_build_array('09:00', '11:00'))),
      'types', jsonb_build_array(jsonb_build_object('id', 'disc', 'n', 'First call', 'mins', 30, 'notice', 2, 'ahead', 30))),
    'pub', jsonb_build_object('on', true)));
  perform pg_temp.as_nobody();
  assert not (public.coach_page_web('mkt-test-page') ->> 'booking')::boolean, 'the coach''s switch alone is not enough';
  update public.ember_settings set value = 'true'::jsonb where key = 'sales_public';
  assert (public.coach_page_web('mkt-test-page') ->> 'booking')::boolean, 'with Ember''s switch too, the page books through Ember';
  assert public.coach_page_web('mkt-test-page') ->> 'book' = 'https://cal.example.test/mara', 'and the outside link is still told';
  -- the page draws the next open times itself (round 1 of the rethink): Sales' own times, six at most, no name
  j := public.coach_page_web('mkt-test-page') -> 'times';
  assert j ->> 'type' = 'disc' and (j ->> 'mins')::int = 30 and j ->> 'tz' = 'Europe/Dublin', 'the times say which call: ' || coalesce(j::text, 'null');
  assert jsonb_array_length(j -> 'at') between 1 and 6, 'some times, never more than six';
  assert (j -> 'at') = (select jsonb_agg(q.e) from (select e.e from jsonb_array_elements(public.sales_pub_times('mkt-test-page', 'disc',
            (now() at time zone 'UTC')::date, (now() at time zone 'UTC')::date + 14)) e(e) limit 6) q),
    'the same times a lead is shown on the booking page';
  assert public.coach_page_web('mkt-test-page') ->> 'look' = 'clean' and (public.coach_page_web('mkt-test-page') ->> 'peek')::boolean,
    'a page starts on the clean look, with the app shown';

  -- Aoife enquired through the bio link; now she books through the same link: one lead, in the booked stage
  j := public.sales_pub_book('mkt-test-page', jsonb_build_object('type', 'disc', 'at', t0, 'first', 'Aoife',
    'email', 'aoife@mkt.invalid', 'agree', true, 'tag', 'bio'));
  assert (j ->> 'ok')::boolean, 'the booking went in: ' || j::text;
  assert (select count(*) from public.coach_leads l where l.ws = ws_ and l.email = 'aoife@mkt.invalid') = 1, 'one person, one lead';
  assert (select l.kind || '|' || l.src || '|' || l.src_tag from public.coach_leads l where l.id = a) = 'booked|ig|bio',
    'she is booked, and where she first came from is kept';
  -- someone new books straight from the page's bio link: the lead is filed under the link, not "booking page"
  j := public.sales_pub_book('mkt-test-page', jsonb_build_object('type', 'disc', 'at', t0 + interval '60 min', 'first', 'Bea',
    'email', 'bea@mkt.invalid', 'agree', true, 'tag', 'BIO'));
  assert (j ->> 'ok')::boolean, 'the second booking went in: ' || j::text;
  assert (select l.kind || '|' || l.src || '|' || l.src_tag from public.coach_leads l where l.email = 'bea@mkt.invalid') = 'booked|ig|bio',
    'a booking through a tracked link keeps the link';
  -- a word that is no link of the coach's stays a booking-page lead with that word as its tag
  j := public.sales_pub_book('mkt-test-page', jsonb_build_object('type', 'disc', 'at', t0 + interval '30 min', 'first', 'Cy',
    'email', 'cy@mkt.invalid', 'agree', true, 'tag', 'flyer'));
  assert (select l.src || '|' || l.src_tag from public.coach_leads l where l.email = 'cy@mkt.invalid') = 'book|flyer',
    'any other word is kept as it was';
  perform pg_temp.as_user(u_owner);
  r := public.mkt_sources(today_ - 6, today_);
  x := pg_temp.row_of(r, 'link', 'bio');
  assert (x ->> 'leads')::int = 2 and (x ->> 'booked')::int = 2, 'the bio link now shows two enquiries and two calls booked: ' || x::text;
  x := pg_temp.row_of(r, 'page', 'book');
  assert (x ->> 'leads')::int = 1 and (x ->> 'booked')::int = 1 and not x ? 'visits', 'and the booking page its own';
  -- with booking switched off again the page goes back to the outside link
  perform public.sales_settings_save(public.sales_settings(ws_) || '{"pub":{"on":false}}');
  assert not (public.coach_page_web('mkt-test-page') ->> 'booking')::boolean, 'booking off: the outside link again';
  assert public.coach_page_web('mkt-test-page') -> 'times' = 'null'::jsonb, 'and no times are drawn';

  -- ---- the enquiry's one confirmation ----
  -- with email off nothing is queued
  assert (select count(*) from public.email_queue q where q.ws = ws_ and q.kind = 'enquiry') = 0, 'email is off: nothing was queued';
  perform public.email_ready(true, 'test', 'mail.embertrain.test');
  j := public.coach_page_enquire('mkt-test-page', '{"first":"Dee","email":"dee@mkt.invalid","news":true}', 'net-4');
  select count(*) into n from public.email_queue q where q.ws = ws_ and q.kind = 'enquiry' and q.to_email = 'dee@mkt.invalid';
  assert n = 1, 'one confirmation to the person who asked, not ' || n;
  assert (select q.stream from public.email_queue q where q.kind = 'enquiry' and q.to_email = 'dee@mkt.invalid') = 'account',
    'it is an account email, so it carries no marketing footer';
  -- she sends the form again inside the hour: still one
  j := public.coach_page_enquire('mkt-test-page', '{"first":"Dee","email":"dee@mkt.invalid"}', 'net-4');
  select count(*) into n from public.email_queue q where q.ws = ws_ and q.kind = 'enquiry' and q.to_email = 'dee@mkt.invalid';
  assert n = 1, 'a second send inside the hour is not a second email, got ' || n;
  -- the marketing box waits for her to confirm: nothing of the coach's stream is queued to her
  assert (select count(*) from public.email_queue q where q.to_email = 'dee@mkt.invalid' and q.stream = 'coach') = 0,
    'nothing from the coach''s stream goes on a ticked box alone';
  perform public.email_ready(false, '', '');

  -- ---- what keeps it off, for an Ember admin ----
  update public.ember_settings set value = 'false'::jsonb where key in ('pages_public', 'sales_public');
  perform pg_temp.as_user(u_owner);
  assert pg_temp.refused('select public.mkt_admin_state()', 'not_allowed'), 'a coach is not told';
  perform pg_temp.as_user(u_admin);
  r := public.mkt_admin_state();
  assert not (r ->> 'pages')::boolean and not (r ->> 'email')::boolean and not (r ->> 'marketing')::boolean
     and not (r ->> 'sales')::boolean and (r ->> 'confirm')::boolean and (r ->> 'published')::int >= 1,
    'every lock reads off, and the confirmation rule on: ' || r::text;
  -- the coach's own strip: a word each, and never which setting it waits on
  perform pg_temp.as_user(u_owner);
  r := public.mkt_live();
  assert r - 'slug' = '{"page":"waiting","form":"waiting","booking":"closed","email":"none"}'::jsonb,
    'published and waiting on Ember; booking set up and switched off by the coach; no sender yet: ' || r::text;
  perform public.sales_settings_save(public.sales_settings(ws_) || '{"pub":{"on":true}}');
  assert public.mkt_live() ->> 'booking' = 'waiting', 'the coach''s switch on: booking waits on Ember';
  perform pg_temp.as_user(u_admin);
  assert public.mkt_live() - 'slug' = '{"page":"none","form":"none","booking":"none","email":"none"}'::jsonb,
    'someone with nothing set up is told so';
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';
  perform pg_temp.as_user(u_owner);
  r := public.mkt_live();
  assert r ->> 'page' = 'live' and r ->> 'form' = 'live' and r ->> 'booking' = 'waiting', 'one switch flips the page and its form only: ' || r::text;
  update public.coach_pages set open = false where coach_id = ws_;
  assert public.mkt_live() ->> 'form' = 'closed' and public.mkt_live() ->> 'page' = 'live', 'a page not taking enquiries says so';
  assert not has_function_privilege('anon', 'public.mkt_live()', 'execute'), 'signed out, nothing';
  perform pg_temp.as_user(u_admin);
  r := public.mkt_admin_state();
  assert (r ->> 'pages')::boolean and not (r ->> 'sales')::boolean, 'one switch turned on flips one answer';
  assert not has_function_privilege('anon', 'public.mkt_admin_state()', 'execute')
     and not has_function_privilege('anon', 'public.mkt_sources(date, date, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.mkt_page_booking(uuid)', 'execute'),
    'someone signed out can call none of it';

end;
$$;

select 'all checks passed' as result;
rollback;
