-- A coach's page on the web (20270114110000_coach_page_web.sql): the switch, what anyone may read, preview keys,
-- reserved and moved addresses, tracked links, visit counts, and an enquiry with its limits and first source.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/coach-page-web.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000b0c01', 'pagecoach@test.invalid'),
  ('00000000-0000-0000-0000-0000000b0c02', 'other@test.invalid');
insert into public.coach_pages (coach_id, slug, name, about, open) values
  ('00000000-0000-0000-0000-0000000b0c01', 'web-test-page', 'Niamh Daly', 'I coach busy people.', true);

do $$
declare
  j jsonb;
  k text;
  cnt integer;
  ok boolean;
  me constant uuid := '00000000-0000-0000-0000-0000000b0c01';
begin
  -- a page starts as a draft and nobody sees it
  if (select state from public.coach_pages where coach_id = me) <> 'draft' then raise exception 'a page did not start as a draft'; end if;
  if public.coach_page_web('web-test-page') is not null then raise exception 'a draft was shown'; end if;

  -- published, but public pages are off: still not shown, not counted
  update public.coach_pages set state = 'published' where coach_id = me;
  if (select published_at from public.coach_pages where coach_id = me) is null then raise exception 'published_at was not set'; end if;
  update public.ember_settings set value = 'false'::jsonb where key = 'pages_public';
  if public.coach_page_web('web-test-page') is not null then raise exception 'shown while public pages are off'; end if;
  perform public.coach_page_count('web-test-page', '');
  if exists (select 1 from public.coach_page_visits where coach_id = me) then raise exception 'counted while off'; end if;

  -- a preview key shows the coach's own page in any state, and only theirs
  perform pg_temp.as_user(me::text);
  k := public.coach_page_preview_key();
  update public.coach_pages set state = 'draft' where coach_id = me;
  j := public.coach_page_web('web-test-page', k);
  if j is null or not (j ->> 'preview')::boolean then raise exception 'the preview key did not show the draft'; end if;
  if public.coach_page_web('web-test-page', k || 'x') is not null then raise exception 'a wrong key showed the draft'; end if;
  update public.coach_pages set state = 'published' where coach_id = me;

  -- public pages on: shown, with only the public fields
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';
  j := public.coach_page_web('WEB-test-page ');
  if j is null or j ->> 'name' <> 'Niamh Daly' then raise exception 'the published page was not shown: %', j; end if;
  if j ? 'coach_id' then raise exception 'the coach''s id was shown'; end if;
  if (j ->> 'preview')::boolean then raise exception 'marked preview without a key'; end if;

  -- reserved addresses cannot be taken
  begin
    update public.coach_pages set slug = 'pricing' where coach_id = me;
    raise exception 'a reserved address was taken';
  exception when check_violation then null;
  end;

  -- a changed address keeps the old one pointing at the new, and nobody else can take it for 90 days
  update public.coach_pages set slug = 'niamh-daly-web' where coach_id = me;
  j := public.coach_page_web('web-test-page');
  if j ->> 'moved' <> 'niamh-daly-web' then raise exception 'the old address did not point at the new: %', j; end if;
  begin
    insert into public.coach_pages (coach_id, slug, name) values ('00000000-0000-0000-0000-0000000b0c02', 'web-test-page', 'Other');
    raise exception 'another coach took a moved address';
  exception when unique_violation then null;
  end;
  -- the coach can take their own old address back
  update public.coach_pages set slug = 'web-test-page' where coach_id = me;
  if exists (select 1 from public.coach_page_moves where slug = 'web-test-page') then raise exception 'the move stayed after taking it back'; end if;

  -- tracked links and visits
  insert into public.coach_page_links (coach_id, code, label, ch) values (me, 'reel-2-dec', 'Reel, 2 Dec', 'ig');
  begin
    insert into public.coach_page_links (coach_id, code, label, ch) values (me, 'bad', 'Bad', 'myspace');
    raise exception 'a channel outside the list was kept';
  exception when check_violation then null;
  end;
  perform public.coach_page_count('web-test-page', 'reel-2-dec');
  perform public.coach_page_count('web-test-page', 'reel-2-dec');
  perform public.coach_page_count('web-test-page', 'nobody-made-this');
  perform public.coach_page_count('web-test-page', '');
  select v.n into cnt from public.coach_page_visits v where v.coach_id = me and v.code = 'reel-2-dec';
  if cnt <> 2 then raise exception 'the link counted %', cnt; end if;
  select v.n into cnt from public.coach_page_visits v where v.coach_id = me and v.code = '';
  if cnt <> 2 then raise exception 'visits with no link counted %', cnt; end if;
  if exists (select 1 from public.coach_page_visits where code = 'nobody-made-this') then raise exception 'an unknown code was kept'; end if;
  -- a page counts 5,000 visits a day at most, so a reload loop cannot run its figures up
  update public.coach_page_visits set n = 5000 where coach_id = me and code = '';
  perform public.coach_page_count('web-test-page', 'reel-2-dec');
  select sum(v.n) into cnt from public.coach_page_visits v where v.coach_id = me;
  if cnt <> 5002 then raise exception 'counted past the cap: %', cnt; end if;
  update public.coach_page_visits set n = 2 where coach_id = me and code = '';

  -- the sitemap lists a listed page and leaves out an unlisted one
  if not exists (select 1 from public.coach_page_sitemap() s where s.slug = 'web-test-page') then raise exception 'not in the sitemap'; end if;
  update public.coach_pages set listed = false where coach_id = me;
  if exists (select 1 from public.coach_page_sitemap() s where s.slug = 'web-test-page') then raise exception 'an unlisted page was in the sitemap'; end if;

  -- an enquiry
  begin
    perform public.coach_page_enquire('web-test-page', '{"first": "Aoife", "email": "not an email"}', 'net-a');
    raise exception 'a bad email was taken';
  exception when raise_exception then
    if sqlerrm <> 'no_email' then raise; end if;
  end;
  begin
    perform public.coach_page_enquire('web-test-page', '{"first": "http://spam.example", "email": "a@b.ie"}', 'net-a');
    raise exception 'a link in the name was taken';
  exception when raise_exception then
    if sqlerrm <> 'bad_name' then raise; end if;
  end;
  if to_regprocedure('public.sales_lead_inbound(uuid, jsonb)') is null then
    begin
      perform public.coach_page_enquire('web-test-page', '{"first": "Aoife", "email": "aoife@test.invalid"}', 'net-b');
      raise exception 'an enquiry went through with no Sales area';
    exception when raise_exception then
      if sqlerrm <> 'sales_off' then raise; end if;
    end;
  else
    j := public.coach_page_enquire('web-test-page',
      '{"first": "Aoife", "last": "Byrne", "email": "Aoife@Test.invalid", "note": "Help with strength", "s": "reel-2-dec", "heard": "social", "news": true}', 'net-b');
    if not (j ->> 'ok')::boolean then raise exception 'the enquiry failed: %', j; end if;
    if not exists (select 1 from public.coach_leads l where l.ws = me and l.email = 'aoife@test.invalid' and l.src = 'ig' and l.src_tag = 'reel-2-dec') then
      raise exception 'the lead was not made with its source';
    end if;
    -- a second send through another link keeps the first source
    insert into public.coach_page_links (coach_id, code, label, ch) values (me, 'gym-poster', 'Gym poster', 'qr');
    perform public.coach_page_enquire('web-test-page', '{"first": "Aoife", "email": "aoife@test.invalid", "s": "gym-poster"}', 'net-c');
    if (select count(*) from public.coach_leads l where l.ws = me and l.email = 'aoife@test.invalid') <> 1 then raise exception 'one person became two leads'; end if;
    if not exists (select 1 from public.coach_leads l where l.ws = me and l.email = 'aoife@test.invalid' and l.src = 'ig') then
      raise exception 'the first source was overwritten';
    end if;
    -- the coach's figures by link: two visits and one lead through the reel's link
    perform pg_temp.as_user(me::text);
    if not exists (select 1 from public.coach_page_figs(current_date - 30) f where f.code = 'reel-2-dec' and f.visits = 2 and f.leads = 1) then
      raise exception 'the figures by link are wrong: %', (select json_agg(f) from public.coach_page_figs(current_date - 30) f);
    end if;
    if to_regclass('public.email_consents') is not null then
      if to_regclass('public.email_confirms') is not null then
        -- with email campaigns in place a ticked box waits for the person to confirm by email (once, however
        -- many times the form is sent), and counts only then
        if (select count(*) from public.email_confirms c where c.ws = me and c.email = 'aoife@test.invalid' and c.wording = 'enquiry-1' and c.done_at is null) <> 1 then
          raise exception 'the marketing box was not kept waiting to be confirmed';
        end if;
        if exists (select 1 from public.email_consents c where c.ws = me and c.email = 'aoife@test.invalid' and c.what = 'marketing') then
          raise exception 'the marketing box counted before it was confirmed';
        end if;
      else
        if not exists (select 1 from public.email_consents c where c.ws = me and c.email = 'aoife@test.invalid' and c.what = 'marketing' and c.how = 'form' and c.wording = 'enquiry-1') then
          raise exception 'the marketing box was not recorded';
        end if;
        if (select count(*) from public.email_consents c where c.ws = me and c.email = 'aoife@test.invalid' and c.what = 'marketing') <> 1 then
          raise exception 'marketing was recorded without the box ticked';
        end if;
      end if;
    end if;
  end if;

  -- five sends an hour from one network
  for i in 1..5 loop
    ok := public.coach_page_limit('n:net-z', interval '1 hour', 5);
  end loop;
  if public.coach_page_limit('n:net-z', interval '1 hour', 5) then raise exception 'a sixth send in the hour was allowed'; end if;

  -- closed to applications: the form is refused
  update public.coach_pages set open = false where coach_id = me;
  begin
    perform public.coach_page_enquire('web-test-page', '{"first": "Bea", "email": "bea@test.invalid"}', 'net-d');
    raise exception 'a closed page took an enquiry';
  exception when raise_exception then
    if sqlerrm <> 'closed' then raise; end if;
  end;

  -- who may call what
  if not has_function_privilege('anon', 'public.coach_page_web(text, text)', 'execute') then raise exception 'a visitor cannot read a page'; end if;
  if has_function_privilege('anon', 'public.coach_page_enquire(text, jsonb, text)', 'execute') then raise exception 'a visitor can call the enquiry directly'; end if;
  if has_function_privilege('authenticated', 'public.coach_page_enquire(text, jsonb, text)', 'execute') then raise exception 'a signed-in person can call the enquiry directly'; end if;
  if has_table_privilege('anon', 'public.coach_page_visits', 'select') then raise exception 'a visitor can read visits'; end if;
  if has_table_privilege('authenticated', 'public.coach_page_moves', 'select') then raise exception 'the moves table can be read'; end if;
  if has_table_privilege('authenticated', 'public.coach_page_limits', 'select') then raise exception 'the limits can be read'; end if;
  -- only an admin turns public pages on
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000b0c02');
  begin
    perform public.coach_pages_public_set(true);
    raise exception 'someone who is not an admin turned public pages on';
  exception when raise_exception then
    if sqlerrm <> 'not_admin' then raise; end if;
  end;
  raise notice 'all checks passed';
end $$;
rollback;
