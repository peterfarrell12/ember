-- Marketing's ready-made groups from Sales' outcomes: each group's count against seeded leads, with one
-- person who unsubscribed and one with no consent left out for the right reason.
-- Runs in one transaction and rolls everything back; a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000d0a1', 'owner@grp.invalid'),
  ('00000000-0000-0000-0000-00000000d0a2', 'past@grp.invalid'),
  ('00000000-0000-0000-0000-00000000d0a3', 'now@grp.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000d0a1', '00000000-0000-0000-0000-00000000d0a2', 'GRPPAST1', 'ended', 'Mara', 'Pat Past'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000d0a1', '00000000-0000-0000-0000-00000000d0a3', 'GRPNOW01', 'active', 'Mara', 'Nia Now');

do $$
declare
  ws_ constant uuid := '00000000-0000-0000-0000-00000000d0a1';
  r jsonb;
  id_ uuid;
begin
  -- said not now: two agreed, one never agreed, one unsubscribed
  insert into public.coach_leads (ws, first, email, stage, kind, created_at) values
    (ws_, 'Ann', 'ann@grp.invalid', 'nurture', 'nurture', now() - interval '20 days'),
    (ws_, 'Bob', 'bob@grp.invalid', 'nurture', 'nurture', now() - interval '20 days'),
    (ws_, 'Cat', 'cat@grp.invalid', 'nurture', 'nurture', now() - interval '20 days'),
    (ws_, 'Dan', 'dan@grp.invalid', 'nurture', 'nurture', now() - interval '20 days');
  -- enquired, never booked: Eve (10 days, no call) is in; Fay has a call; Gus came in 2 days ago
  insert into public.coach_leads (ws, first, email, stage, kind, created_at) values
    (ws_, 'Eve', 'eve@grp.invalid', 'new', 'new', now() - interval '10 days'),
    (ws_, 'Gus', 'gus@grp.invalid', 'new', 'new', now() - interval '2 days');
  insert into public.coach_leads (ws, first, email, stage, kind, created_at)
    values (ws_, 'Fay', 'fay@grp.invalid', 'working', 'working', now() - interval '10 days') returning id into id_;
  insert into public.coach_calls (lead_id, ws, starts_at) values (id_, ws_, now() - interval '3 days');
  -- went quiet: Hal 40 days ago is in; Ivy 5 days ago is not; Jo was lost on price
  insert into public.coach_leads (ws, first, email, stage, kind, lost_reason, stage_at, created_at) values
    (ws_, 'Hal', 'hal@grp.invalid', 'lost', 'lost', 'quiet', now() - interval '40 days', now() - interval '60 days'),
    (ws_, 'Ivy', 'ivy@grp.invalid', 'lost', 'lost', 'quiet', now() - interval '5 days', now() - interval '60 days'),
    (ws_, 'Jo', 'jo@grp.invalid', 'lost', 'lost', 'price', now() - interval '40 days', now() - interval '60 days');
  -- a past client (the coaching ended) who is also a won lead, and a client of today
  insert into public.coach_leads (ws, first, email, stage, kind, link_id, created_at) values
    (ws_, 'Pat', 'past@grp.invalid', 'won', 'won', '00000000-0000-0000-0000-0000000000e1', now() - interval '200 days'),
    (ws_, 'Nia', 'now@grp.invalid', 'won', 'won', '00000000-0000-0000-0000-0000000000e2', now() - interval '100 days');

  perform public.email_consent_put(ws_, e, 'marketing', 'coach', '', '{"said":{"how":"asked"}}'::jsonb, true)
    from unnest(array['ann@grp.invalid', 'bob@grp.invalid', 'dan@grp.invalid', 'eve@grp.invalid', 'fay@grp.invalid',
                      'gus@grp.invalid', 'hal@grp.invalid', 'ivy@grp.invalid', 'jo@grp.invalid', 'past@grp.invalid']) e;
  perform public.email_suppress_add(ws_, 'dan@grp.invalid', 'unsub');

  perform pg_temp.as_user(ws_::text);

  r := public.mkt_audience('{"ready":"notnow"}'::jsonb);
  assert (r ->> 'n')::int = 2, 'not now: Ann and Bob get it: ' || r::text;
  assert (r -> 'by' ->> 'none')::int = 1, 'not now: Cat never agreed and is left out as none: ' || r::text;
  assert (r -> 'by' ->> 'withdrawn')::int = 1, 'not now: Dan unsubscribed and is left out as withdrawn: ' || r::text;

  r := public.mkt_audience('{"ready":"nobook"}'::jsonb);
  assert (r ->> 'n')::int = 1 and (select count(*) from jsonb_object_keys(r -> 'by')) = 1,
    'never booked: only Eve (Fay has a call, Gus is two days in): ' || r::text;

  r := public.mkt_audience('{"ready":"quiet"}'::jsonb);
  assert (r ->> 'n')::int = 1 and (select count(*) from jsonb_object_keys(r -> 'by')) = 1,
    'went quiet: only Hal (Ivy is five days ago, Jo was the price): ' || r::text;

  r := public.mkt_audience('{"ready":"past"}'::jsonb);
  assert (r ->> 'n')::int = 1 and (select count(*) from jsonb_object_keys(r -> 'by')) = 1,
    'past clients: only Pat, whose own consent stands; today''s client is not past: ' || r::text;
  assert (select count(*) from public.mkt_audience_rows(ws_, '{"ready":"past"}'::jsonb) x where x.kind = 'client') = 0,
    'a past client is never a client row';

  -- a word outside the list is nobody, and with no word the group is as it always was
  r := public.mkt_audience('{"ready":"everyone-please"}'::jsonb);
  assert (r ->> 'n')::int = 0 and r -> 'by' = '{}'::jsonb, 'an unknown group is nobody: ' || r::text;
  assert (public.mkt_audience('{"who":"lead"}'::jsonb) ->> 'n')::int = 9,
    'with no ready word, the leads who agreed are all there: ' || public.mkt_audience('{"who":"lead"}'::jsonb)::text;
  -- a ready group still narrows with the other choices
  assert (public.mkt_audience('{"ready":"notnow","only":["e:ann@grp.invalid"]}'::jsonb) ->> 'n')::int = 1, 'only narrows a ready group';

  -- a direct message is a place of its own: the word is kept, a link can be made for it, and an enquiry
  -- through that link is counted under it in the sources report
  assert public.site_src('dm') = 'dm' and public.site_src('DM ') = 'dm', 'dm is one of the site''s words';
  assert 'dm' = any (public.coach_page_channels()), 'a tracked link can be for direct messages';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  update public.ember_settings set value = 'true'::jsonb where key = 'pages_public';
  insert into public.coach_pages (coach_id, slug, name, about, open, state)
    values (ws_, 'grp-test-page', 'Coach Mara', 'About', true, 'published');
  insert into public.coach_page_links (coach_id, code, label, ch) values (ws_, 'dm', 'DMs', 'dm');
  r := public.coach_page_enquire('grp-test-page', '{"first":"Kim","email":"kim@grp.invalid","s":"dm"}', 'net-9');
  assert (r ->> 'ok')::boolean, 'the enquiry through the DMs link went in: ' || r::text;
  assert (select l.src || '|' || l.src_tag from public.coach_leads l where l.email = 'kim@grp.invalid') = 'dm|dm',
    'the lead carries the channel dm and the link''s code';
  perform pg_temp.as_user(ws_::text);
  r := public.mkt_sources(current_date - 1, current_date + 1);
  assert exists (select 1 from jsonb_array_elements(r -> 'rows') x
                  where x ->> 'kind' = 'link' and x ->> 'code' = 'dm' and x ->> 'src' = 'dm' and (x ->> 'leads')::int = 1),
    'the report has a DMs row with one enquiry: ' || r::text;
end;
$$;

select 'all checks passed' as result;
rollback;
