-- A coach's page, deepened (20270121100000_coach_page_deeper.sql): offers and FAQs, results only with the
-- client's yes, a team's listed coaches, lead magnets with seven-day download keys, forms on their own with a
-- closing date and a cap, and who may call what.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/coach-page-deeper.sql
-- The parts that make a lead run only where the Sales area's function is in place.
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000d0c01', 'deepcoach@test.invalid'),
  ('00000000-0000-0000-0000-0000000d0c02', 'deepclient@test.invalid'),
  ('00000000-0000-0000-0000-0000000d0c03', 'teamcoach@test.invalid'),
  ('00000000-0000-0000-0000-0000000d0c04', 'stranger@test.invalid');
insert into public.coach_pages (coach_id, slug, name, about, open, state) values
  ('00000000-0000-0000-0000-0000000d0c01', 'deep-test-page', 'Ciara Walsh', 'I coach.', true, 'published'),
  ('00000000-0000-0000-0000-0000000d0c03', 'deep-team-coach', 'Tom Ryan', '', true, 'draft');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('00000000-0000-0000-0000-0000000d1101', '00000000-0000-0000-0000-0000000d0c01', '00000000-0000-0000-0000-0000000d0c02',
   'deep-link-1', 'active', 'Ciara', 'Sean M');
update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';

do $$
declare
  j jsonb;
  rid uuid;
  st text;
  k text;
  me constant uuid := '00000000-0000-0000-0000-0000000d0c01';
  cl constant uuid := '00000000-0000-0000-0000-0000000d0c02';
  tc constant uuid := '00000000-0000-0000-0000-0000000d0c03';
  lk constant uuid := '00000000-0000-0000-0000-0000000d1101';
  tm uuid;
  mg uuid;
  fm uuid;
begin
  -- offers and FAQs: kept within their limits, and an unanswered FAQ is never served
  update public.coach_pages set
    plans = '[{"n": "Online coaching", "l": "Training and food, checked weekly", "pts": ["A programme", "Weekly check-ins"], "from": "from €120 a month"}]',
    faqs = '[{"q": "How do check-ins work?", "a": "Every Sunday you answer five questions."}, {"q": "Do I need a gym?", "a": ""}]',
    ord = '{about,offers,results,faqs,team}'
   where coach_id = me;
  begin
    update public.coach_pages set plans = '[{"n": "", "l": "no name"}]' where coach_id = me;
    raise exception 'an offer with no name was kept';
  exception when check_violation then null;
  end;
  begin
    update public.coach_pages set plans = '[{"n": "A", "from": "from a really long figure that runs on and on"}]' where coach_id = me;
    raise exception 'a long figure was kept';
  exception when check_violation then null;
  end;
  begin
    update public.coach_pages set ord = '{about,prices}' where coach_id = me;
    raise exception 'an unknown section was kept';
  exception when check_violation then null;
  end;
  j := public.coach_page_web('deep-test-page');
  if j -> 'plans' -> 0 ->> 'from' <> 'from €120 a month' then raise exception 'the offer was not served: %', j -> 'plans'; end if;
  if jsonb_array_length(j -> 'faqs') <> 1 then raise exception 'an unanswered FAQ was served'; end if;

  -- a result: asked by the coach, shown only after the client's yes, gone when taken back
  perform pg_temp.as_user(me::text);
  begin
    perform public.coach_result_put(null, lk, 'See https://spam.example', 'Sean', '');
    raise exception 'a result with a link was kept';
  exception when raise_exception then
    if sqlerrm <> 'bad_words' then raise; end if;
  end;
  rid := public.coach_result_put(null, lk, 'Deadlift up 40 kg in 12 weeks, training three days a week.', 'Sean', '+40 kg');
  if jsonb_array_length(public.coach_page_web('deep-test-page') -> 'results') <> 0 then raise exception 'a result showed before the client said yes'; end if;
  -- someone else's client cannot be asked about
  perform pg_temp.as_user(tc::text);
  begin
    perform public.coach_result_put(null, lk, 'Not mine', '', '');
    raise exception 'a coach asked about another coach''s client';
  exception when raise_exception then
    if sqlerrm <> 'not_your_client' then raise; end if;
  end;
  -- the client sees exactly the words, and a stranger sees nothing
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000d0c04');
  if exists (select 1 from public.coach_results_about_me()) then raise exception 'a stranger saw a result ask'; end if;
  begin
    perform public.coach_result_answer(rid, 'yes');
    raise exception 'a stranger said yes';
  exception when raise_exception then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
  perform pg_temp.as_user(cl::text);
  if (select words from public.coach_results_about_me() where id = rid) <> 'Deadlift up 40 kg in 12 weeks, training three days a week.' then
    raise exception 'the client did not see the words';
  end if;
  -- a no is not passed back to the coach as a no
  perform public.coach_result_answer(rid, 'no');
  perform pg_temp.as_user(me::text);
  if (select state from public.coach_results_mine() where id = rid) <> 'asked' then raise exception 'a no was shown to the coach'; end if;
  perform pg_temp.as_user(cl::text);
  st := public.coach_result_answer(rid, 'yes');
  j := public.coach_page_web('deep-test-page');
  if j -> 'results' -> 0 ->> 'fig' <> '+40 kg' or j -> 'results' -> 0 ? 'link_id' then raise exception 'the agreed result was not served as it should be: %', j -> 'results'; end if;
  if to_regclass('public.email_consents') is not null and not exists (
       select 1 from public.email_consents c where c.ws = me and c.email = 'deepclient@test.invalid' and c.what = 'win' and c.how = 'app' and c.agreed) then
    raise exception 'the yes was not recorded as consent';
  end if;
  -- the coach changing the words asks again, and it leaves the page until answered
  perform pg_temp.as_user(me::text);
  perform public.coach_result_put(rid, lk, 'Deadlift up 40 kg in 12 weeks.', 'Sean', '+40 kg');
  if jsonb_array_length(public.coach_page_web('deep-test-page') -> 'results') <> 0 then raise exception 'changed words stayed on the page'; end if;
  perform pg_temp.as_user(cl::text);
  perform public.coach_result_answer(rid, 'yes');
  perform public.coach_result_answer(rid, 'back');
  if jsonb_array_length(public.coach_page_web('deep-test-page') -> 'results') <> 0 then raise exception 'a result taken back stayed on the page'; end if;
  if to_regclass('public.email_consents') is not null and not exists (
       select 1 from public.email_consents c where c.ws = me and c.what = 'win' and not c.agreed) then
    raise exception 'taking it back was not recorded';
  end if;
  -- the coaching ending takes a result off
  perform public.coach_result_answer(rid, 'yes');
  update public.coach_links set status = 'ended', ended_at = now() where id = lk;
  if (select state from public.coach_page_results where id = rid) <> 'back' then raise exception 'the coaching ending left the result on'; end if;
  update public.coach_links set status = 'active', ended_at = null where id = lk;

  -- a team's page lists only the coaches who switched it on
  insert into public.coach_teams (owner_id, name, owner_name) values (me, 'Walsh Coaching', 'Ciara') returning id into tm;
  insert into public.coach_team_members (team_id, coach_id, code, name, status, joined_at)
    values (tm, tc, 'deep-team-code', 'Tom', 'active', now());
  if jsonb_array_length(public.coach_page_web('deep-test-page') -> 'team') <> 0 then raise exception 'a coach was listed without choosing it'; end if;
  perform pg_temp.as_user(tc::text);
  perform public.coach_team_list_me(true, 'Strength and running');
  j := public.coach_page_web('deep-test-page') -> 'team' -> 0;
  if j ->> 'name' <> 'Tom Ryan' or j ->> 'line' <> 'Strength and running' then raise exception 'the listed coach was wrong: %', j; end if;
  update public.coach_team_members set status = 'invited' where team_id = tm;
  if jsonb_array_length(public.coach_page_web('deep-test-page') -> 'team') <> 0 then raise exception 'a coach who left stayed listed'; end if;

  -- a lead magnet: a draft is not served, a live one is; a code is one place
  perform pg_temp.as_user(me::text);
  insert into public.coach_page_magnets (coach_id, code, title, line) values (me, 'meal-guide', 'The 5-day meal guide', 'Five days of simple meals.')
    returning id into mg;
  begin
    update public.coach_page_magnets set live = true where id = mg;
    raise exception 'a magnet with no file went live';
  exception when raise_exception then
    if sqlerrm <> 'no_file' then raise; end if;
  end;
  begin
    update public.coach_page_magnets set path = '00000000-0000-0000-0000-0000000d0c03/x.pdf' where id = mg;
    -- the policy, not the check, stops this for a signed-in coach; the owner of the table is not bound by it
  end;
  update public.coach_page_magnets set path = me::text || '/meal-guide.pdf', file_name = 'Meal guide.pdf', live = true where id = mg;
  if public.coach_page_item('deep-test-page', 'meal-guide') ->> 'kind' <> 'magnet' then raise exception 'the live magnet was not served'; end if;
  if public.coach_page_item('deep-test-page', 'meal-guide') ? 'path' then raise exception 'the file''s place was served'; end if;
  begin
    insert into public.coach_page_forms (coach_id, code, title) values (me, 'meal-guide', 'Clash');
    raise exception 'a form took a magnet''s code';
  exception when raise_exception then
    if sqlerrm <> 'code_taken' then raise; end if;
  end;
  begin
    insert into public.coach_page_forms (coach_id, code, title) values (me, 'enquire', 'Reserved');
    raise exception 'a reserved code was taken';
  exception when check_violation then null;
  end;

  -- a form on its own: questions within their shape, a date and a cap
  begin
    insert into public.coach_page_forms (coach_id, code, title, qs) values (me, 'bad-qs', 'Bad', '[{"q": "Pick", "k": "one", "opts": ["only one"]}]');
    raise exception 'a choice with one option was kept';
  exception when check_violation then null;
  end;
  insert into public.coach_page_forms (coach_id, code, title, qs, cap, live) values (me, 'jan-group', 'January group',
    '[{"q": "Which days suit you?", "k": "one", "opts": ["Weekdays", "Weekends"]}, {"q": "Have you trained before?", "k": "yn"}, {"q": "Anything else?", "k": "text"}]',
    1, true) returning id into fm;
  j := public.coach_page_web('deep-test-page');
  if jsonb_array_length(j -> 'magnets') <> 1 or jsonb_array_length(j -> 'forms') <> 1 then raise exception 'the page did not list its magnet and form: %', j; end if;

  if to_regprocedure('public.sales_lead_inbound(uuid, jsonb)') is not null then
    -- a magnet: a lead from 'download', a key that downloads, a wrong key that does not
    j := public.coach_page_take('deep-test-page', 'meal-guide', '{"first": "Orla", "email": "orla@test.invalid", "news": true}', 'net-1');
    if not (j ->> 'ok')::boolean or coalesce(j ->> 'key', '') !~ '^[0-9a-f]{36}$' then raise exception 'the magnet send failed: %', j; end if;
    k := j ->> 'key';
    if not exists (select 1 from public.coach_leads l where l.ws = me and l.email = 'orla@test.invalid' and l.src = 'download' and l.src_tag = 'meal-guide') then
      raise exception 'the download did not make a lead with its source';
    end if;
    if public.coach_page_download(k) ->> 'path' <> me::text || '/meal-guide.pdf' then raise exception 'the key did not download'; end if;
    if public.coach_page_download(k || 'a') is not null then raise exception 'a wrong key downloaded'; end if;
    if exists (select 1 from public.coach_page_dl_keys where key_hash = k) then raise exception 'the key was kept as it is'; end if;
    update public.coach_page_dl_keys set until = now() - interval '1 second';
    if public.coach_page_download(k) is not null then raise exception 'an old key downloaded'; end if;
    if (select sum(dl) from public.coach_page_item_figs where item = mg) <> 1 then raise exception 'the download was not counted once'; end if;
    -- with email campaigns in place the ticked box waits for the person to confirm by email
    if to_regclass('public.email_confirms') is not null then
      if not exists (select 1 from public.email_confirms c where c.ws = me and c.email = 'orla@test.invalid' and c.wording = 'download-1' and c.done_at is null) then
        raise exception 'the marketing box on a download was not kept waiting to be confirmed';
      end if;
      if exists (select 1 from public.email_consents c where c.ws = me and c.email = 'orla@test.invalid' and c.what = 'marketing') then
        raise exception 'the marketing box on a download counted before it was confirmed';
      end if;
    elsif to_regclass('public.email_consents') is not null and not exists (
         select 1 from public.email_consents c where c.ws = me and c.email = 'orla@test.invalid' and c.what = 'marketing' and c.wording = 'download-1') then
      raise exception 'the marketing box on a download was not recorded';
    end if;
    -- a form: answers kept in order and to its own choices, then full at its cap
    j := public.coach_page_take('deep-test-page', 'jan-group',
      '{"first": "Pat", "email": "pat@test.invalid", "answers": ["Weekends", "Maybe", "Mornings are best"]}', 'net-2');
    if not (j ->> 'ok')::boolean or j ? 'key' then raise exception 'the form send failed: %', j; end if;
    if (select jsonb_array_length(e.body -> 'answers') from public.coach_lead_events e
          join public.coach_leads l on l.id = e.lead_id
         where l.email = 'pat@test.invalid' and e.kind = 'enquiry') is distinct from 2 then
      raise exception 'an answer outside the form''s choices was kept';
    end if;
    if not (public.coach_page_item('deep-test-page', 'jan-group') ->> 'full')::boolean then raise exception 'the form did not fill at its cap'; end if;
    begin
      perform public.coach_page_take('deep-test-page', 'jan-group', '{"first": "Una", "email": "una@test.invalid"}', 'net-3');
      raise exception 'a full form took a send';
    exception when raise_exception then
      if sqlerrm <> 'closed' then raise; end if;
    end;
    -- a team's page: "Which coach?" is kept only when it names a coach the page lists
    update public.coach_team_members set status = 'active' where team_id = tm;
    perform public.coach_page_enquire('deep-test-page', '{"first": "Ann", "email": "ann@test.invalid", "which": "Tom Ryan"}', 'net-4');
    perform public.coach_page_enquire('deep-test-page', '{"first": "Bob", "email": "bob@test.invalid", "which": "Not listed"}', 'net-5');
    if (select e.body -> 'answers' -> 0 ->> 'a' from public.coach_lead_events e join public.coach_leads l on l.id = e.lead_id
         where l.email = 'ann@test.invalid' and e.kind = 'enquiry') is distinct from 'Tom Ryan' then
      raise exception 'the coach chosen on a team page was not kept';
    end if;
    if (select e.body ? 'answers' from public.coach_lead_events e join public.coach_leads l on l.id = e.lead_id
         where l.email = 'bob@test.invalid' and e.kind = 'enquiry') then
      raise exception 'a coach the page does not list was kept';
    end if;
    -- a form past its date is closed
    update public.coach_page_forms set cap = null, closes = current_date - 2 where id = fm;
    begin
      perform public.coach_page_take('deep-test-page', 'jan-group', '{"first": "Una", "email": "una@test.invalid"}', 'net-3');
      raise exception 'a form past its date took a send';
    exception when raise_exception then
      if sqlerrm <> 'closed' then raise; end if;
    end;
  end if;

  -- who may call what
  if has_function_privilege('anon', 'public.coach_page_take(text, text, jsonb, text)', 'execute') then raise exception 'a visitor can send directly'; end if;
  if has_function_privilege('authenticated', 'public.coach_page_download(text)', 'execute') then raise exception 'anyone can turn a key into a file'; end if;
  if has_table_privilege('authenticated', 'public.coach_page_results', 'select') then raise exception 'results can be read directly'; end if;
  if has_table_privilege('anon', 'public.coach_page_dl_keys', 'select') then raise exception 'download keys can be read'; end if;
  if not has_function_privilege('anon', 'public.coach_page_item(text, text, text)', 'execute') then raise exception 'a visitor cannot open a magnet'; end if;
  if has_function_privilege('anon', 'public.coach_page_team(uuid)', 'execute') then raise exception 'a team can be read by id'; end if;
  raise notice 'all checks passed';
end $$;
rollback;
