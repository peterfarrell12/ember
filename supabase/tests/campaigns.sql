-- Email campaigns: contacts, a list brought in with the coach's statement, confirm by email, who a campaign
-- reaches and who it leaves out, the test send, sending, scheduling, stopping, sending again and the log.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/campaigns.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = error;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000ca0c1', 'coach@camp.invalid'),
  ('00000000-0000-0000-0000-0000000ca0c2', 'Aoife@Camp.invalid'),
  ('00000000-0000-0000-0000-0000000ca0c3', 'cian@camp.invalid'),
  ('00000000-0000-0000-0000-0000000ca0c4', 'coach2@camp.invalid'),
  ('00000000-0000-0000-0000-0000000ca0c5', 'Lena@Lead.test');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('ca000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000ca0c1', '00000000-0000-0000-0000-0000000ca0c2',
   'CAMPAAA1', 'active', 'Dara Coach', 'Aoife Byrne'),
  ('ca000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000ca0c1', '00000000-0000-0000-0000-0000000ca0c3',
   'CAMPAAA2', 'active', 'Dara Coach', 'Cian');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
-- what the `mail` function does with what is due: claim it, and call it sent
create function pg_temp.deliver() returns integer language plpgsql as $$
declare
  r record;
  n integer := 0;
begin
  update public.email_queue set send_at = now() - interval '1 second' where state = 'queued';
  for r in select * from public.email_claim(50) loop
    perform public.email_sent(r.id, 'camp-' || r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000ca0c1';
  aoife uuid := '00000000-0000-0000-0000-0000000ca0c2';
  coach2 uuid := '00000000-0000-0000-0000-0000000ca0c4';
  lena uuid := '00000000-0000-0000-0000-0000000ca0c5';
  link1 text := 'l:ca000000-0000-0000-0000-000000000001';
  say jsonb := '{"how":"site","when":"2025 to 2026","note":"My old newsletter form","v":"import-1","yes":true}';
  r jsonb;
  j jsonb;
  t text;
  tok text;
  n bigint;
  k integer;
  id1 uuid;
  id2 uuid;
  id3 uuid;
  f text;
  has_leads boolean := to_regclass('public.coach_leads') is not null;
begin
  -- ---------- the app reaches the tables and the inner functions by no road ----------
  foreach f in array array['email_contacts', 'email_confirms', 'email_campaigns', 'email_sends'] loop
    if has_table_privilege('authenticated', 'public.' || f, 'select') or has_table_privilege('anon', 'public.' || f, 'select')
       or has_table_privilege('authenticated', 'public.' || f, 'insert') then
      raise exception 'the app can reach %', f;
    end if;
  end loop;
  foreach f in array array[
    'mkt_people(uuid)', 'mkt_leads(uuid)', 'mkt_state(uuid, text)', 'mkt_news_ask(uuid, text, text, text, jsonb)',
    'mkt_news_peek(text)', 'mkt_news_confirm(text)', 'mkt_email_of(uuid, text)', 'mkt_stated(uuid, text, jsonb, text)',
    'mkt_audience_rows(uuid, jsonb)', 'mkt_ready(uuid)', 'mkt_campaign_json(public.email_campaigns)',
    'mkt_campaign_go(uuid)', 'mkt_campaign_body(uuid)', 'mkt_tick()', 'mkt_confirm_on()']
  loop
    if has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('anon', 'public.' || f, 'execute') then
      raise exception 'the app can call %', f;
    end if;
  end loop;
  foreach f in array array[
    'mkt_contacts()', 'mkt_contact(text)', 'mkt_contact_save(jsonb)', 'mkt_contact_delete(text)', 'mkt_import(jsonb)',
    'mkt_audience(jsonb)', 'mkt_campaigns()', 'mkt_campaign(uuid)', 'mkt_campaign_save(uuid, jsonb)',
    'mkt_campaign_delete(uuid)', 'mkt_campaign_test(uuid)', 'mkt_campaign_send(uuid, timestamptz)',
    'mkt_campaign_cancel(uuid)', 'mkt_campaign_log(uuid)', 'mkt_fields()']
  loop
    if has_function_privilege('anon', 'public.' || f, 'execute') then raise exception 'anyone can call %', f; end if;
    if not has_function_privilege('authenticated', 'public.' || f, 'execute') then raise exception 'a coach cannot call %', f; end if;
  end loop;
  if (select stream from public.email_kind_list where kind = 'news_confirm') <> 'account' then
    raise exception 'news_confirm is not an account email';
  end if;

  -- ---------- email switched on for this coach ----------
  perform public.email_ready(true, 'resend', 'coach.embertrain.test');
  update public.ember_settings set value = 'true'::jsonb where key = 'email_marketing';
  insert into public.email_senders (coach_id, from_name, reply_to, reply_ok, biz, addr)
    values (coach, 'Dara Coach', 'dara@studio.test', true, 'Dara Coaching', '1 Main Street, Castlerea')
    on conflict (coach_id) do update set from_name = excluded.from_name, reply_to = excluded.reply_to, reply_ok = true,
      biz = excluded.biz, addr = excluded.addr;

  -- ---------- contacts: clients by name only, a list brought in ----------
  perform pg_temp.as_user(coach);
  j := public.mkt_contacts();
  if jsonb_array_length(j) <> 2 then raise exception 'two clients were expected as contacts, got %', j; end if;
  if j::text ilike '%camp.invalid%' then raise exception 'a client''s address reached the coach: %', j; end if;
  if (select x ->> 'st' from jsonb_array_elements(j) x where x ->> 'k' = link1) <> 'none' then
    raise exception 'a client who never switched news on is not "none"';
  end if;

  -- a list with no statement: kept as contacts, nobody may be emailed
  r := public.mkt_import(jsonb_build_object('rows', jsonb_build_array(
         jsonb_build_object('first', 'Niamh', 'last', 'Daly', 'email', ' Niamh@List.test ', 'tags', jsonb_build_array('spring')),
         jsonb_build_object('first', 'Bad', 'email', 'not an address'))));
  if (r ->> 'added')::int <> 1 or (r ->> 'bad')::int <> 1 or (r ->> 'stated')::int <> 0 then
    raise exception 'import without a statement: %', r;
  end if;
  if public.mkt_state(coach, 'niamh@list.test') <> 'none' then raise exception 'a list with no statement gave a consent'; end if;

  -- a statement that is not ticked, or says no when, is no statement
  r := public.mkt_import(jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('email', 'niamh@list.test')),
         'say', say - 'yes'));
  if (r ->> 'stated')::int <> 0 then raise exception 'an unticked statement counted'; end if;
  r := public.mkt_import(jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('email', 'niamh@list.test')),
         'say', say || '{"when":" "}'));
  if (r ->> 'stated')::int <> 0 then raise exception 'a statement with no "when" counted'; end if;

  -- someone who unsubscribed from this coach before the list came in
  perform public.email_consent_put(coach, 'gone@list.test', 'marketing', 'form', 'enquiry-1', '{"confirmed_at":"x"}', true);
  perform public.email_consent_put(coach, 'gone@list.test', 'marketing', 'unsub', '', '{}', false);
  perform public.email_suppress_add(coach, 'gone@list.test', 'unsub');
  -- and an address that does not exist, for anyone
  perform public.email_suppress_add(null, 'dead@list.test', 'bounce');

  r := public.mkt_import(jsonb_build_object('say', say, 'rows', jsonb_build_array(
         jsonb_build_object('first', 'Niamh', 'email', 'niamh@list.test', 'tags', jsonb_build_array('vip')),
         jsonb_build_object('first', 'Oisin', 'email', 'oisin@list.test'),
         jsonb_build_object('first', 'Gone', 'email', 'gone@list.test'),
         jsonb_build_object('first', 'Dead', 'email', 'dead@list.test'),
         jsonb_build_object('first', 'Left', 'email', 'left@list.test', 'unsub', true),
         jsonb_build_object('first', 'Aoife', 'email', 'aoife@camp.invalid'))));
  if (r ->> 'added')::int <> 5 or (r ->> 'there')::int <> 1 or (r ->> 'never')::int <> 1 then raise exception 'import counts: %', r; end if;
  if (r ->> 'stated')::int <> 2 then raise exception 'the statement should cover Niamh and Oisin only: %', r; end if;
  if public.mkt_state(coach, 'aoife@camp.invalid') <> 'none' then raise exception 'a coach''s statement stood in for a client''s own switch'; end if;
  if public.mkt_state(coach, 'niamh@list.test') <> 'ok' then raise exception 'the coach''s statement did not stand'; end if;
  if public.mkt_state(coach, 'gone@list.test') <> 'withdrawn' then raise exception 'a statement brought back someone who unsubscribed'; end if;
  if public.mkt_state(coach, 'dead@list.test') <> 'suppressed' then raise exception 'a statement brought back a dead address'; end if;
  if public.mkt_state(coach, 'left@list.test') <> 'withdrawn' then raise exception 'the file''s unsubscribed mark was lost'; end if;
  select c.how, c.detail -> 'said' ->> 'how', c.detail -> 'said' ->> 'by' into t, f, tok
    from public.email_consents c where c.ws = coach and c.email = 'niamh@list.test' order by c.id desc limit 1;
  if t <> 'coach' or f <> 'site' or tok <> 'import' then raise exception 'the record is not "stated by the coach": % % %', t, f, tok; end if;
  if not ((select tags from public.email_contacts where ws = coach and email = 'niamh@list.test') @> array['spring', 'vip']) then
    raise exception 'tags were not added to';
  end if;

  -- the client whose address was also on the list is one person, the client, and still by name only
  j := public.mkt_contacts();
  if j::text ilike '%camp.invalid%' then raise exception 'a client''s address came back through the list: %', j; end if;

  -- another coach sees none of it, and cannot open one
  perform pg_temp.as_user(coach2);
  if jsonb_array_length(public.mkt_contacts()) <> 0 then raise exception 'another coach read the contacts'; end if;
  if (public.mkt_contact('e:niamh@list.test') -> 'consents') <> '[]'::jsonb then raise exception 'another coach read a consent'; end if;
  perform pg_temp.as_user(coach);

  -- by hand, with and without a statement; tags on a client
  t := public.mkt_contact_save('{"first":"Ruth","email":"ruth@hand.test","tags":["gym"]}'::jsonb);
  if t <> 'e:ruth@hand.test' or public.mkt_state(coach, 'ruth@hand.test') <> 'none' then raise exception 'a contact by hand: %', t; end if;
  perform public.mkt_contact_save(jsonb_build_object('k', 'e:ruth@hand.test', 'tags', jsonb_build_array('gym', 'vip'), 'say', say || '{"how":"person"}'));
  if public.mkt_state(coach, 'ruth@hand.test') <> 'ok' then raise exception 'a statement by hand did not stand'; end if;
  perform public.mkt_contact_save(jsonb_build_object('k', link1, 'tags', jsonb_build_array('vip')));
  j := public.mkt_contact('e:ruth@hand.test');
  if jsonb_array_length(j -> 'consents') <> 1 or j -> 'consents' -> 0 -> 'said' ->> 'by' <> 'hand' then raise exception 'the contact sheet: %', j; end if;
  begin
    perform public.mkt_contact_save(jsonb_build_object('k', 'l:ca000000-0000-0000-0000-0000000000ff', 'tags', '[]'::jsonb));
    raise exception 'tags were set on a link that is not this coach''s';
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;

  -- ---------- confirm by email: a box ticked on a form counts only once the link is pressed ----------
  perform public.email_consent_put(coach, 'Tara@Form.test', 'marketing', 'form', 'enquiry-1', '{"page":"dara","first":"Tara"}', true);
  if exists (select 1 from public.email_consents c where c.ws = coach and c.email = 'tara@form.test') then
    raise exception 'a ticked box counted before it was confirmed';
  end if;
  if public.mkt_state(coach, 'tara@form.test') <> 'wait' then raise exception 'a ticked box is not waiting'; end if;
  select q.vars ->> 'n', count(*) over () into tok, n from public.email_queue q
    where q.ws = coach and q.kind = 'news_confirm' and q.to_email = 'tara@form.test';
  if n <> 1 or tok !~ '^[0-9a-f]{64}$' then raise exception 'the confirm email was not queued once'; end if;
  -- ticked again the same day: no second email
  perform public.email_consent_put(coach, 'tara@form.test', 'marketing', 'form', 'enquiry-1', '{}', true);
  if (select count(*) from public.email_queue q where q.kind = 'news_confirm' and q.to_email = 'tara@form.test') <> 1 then
    raise exception 'the confirm email went twice in a day';
  end if;
  -- the coach's own statement does not stand in for the person's press... it is a record of its own
  if (public.mkt_news_peek(tok) ->> 'done')::boolean then raise exception 'a link not pressed reads as done'; end if;
  if public.mkt_news_peek(repeat('0', 64)) is not null then raise exception 'a made-up link was known'; end if;
  r := public.mkt_news_confirm(tok);
  if not (r ->> 'done')::boolean or r ->> 'biz' <> 'Dara Coaching' then raise exception 'confirming: %', r; end if;
  if public.mkt_state(coach, 'tara@form.test') <> 'ok' then raise exception 'a confirmed box does not stand'; end if;
  select c.detail into j from public.email_consents c where c.ws = coach and c.email = 'tara@form.test';
  if not (j ? 'confirmed_at' and j ? 'asked_at' and j ->> 'page' = 'dara') then raise exception 'the confirmed record: %', j; end if;
  perform public.mkt_news_confirm(tok);
  if (select count(*) from public.email_consents c where c.ws = coach and c.email = 'tara@form.test') <> 1 then
    raise exception 'a link pressed twice wrote two records';
  end if;
  -- a reply consent, and an app switch, are not held back
  perform public.email_consent_put(coach, 'tara@form.test', 'reply', 'form', 'enquiry-1', '{}', true);
  if (select count(*) from public.email_consents c where c.ws = coach and c.email = 'tara@form.test') <> 2 then
    raise exception 'a reply consent was held back';
  end if;
  -- someone who unsubscribed brings themselves back by the form and the link, and only so
  perform public.email_consent_put(coach, 'gone@list.test', 'marketing', 'form', 'enquiry-1', '{}', true);
  select c.token into tok from public.email_confirms c where c.ws = coach and c.email = 'gone@list.test' and c.done_at is null;
  if tok is null or public.email_consent_state(coach, 'gone@list.test') = 'ok' then raise exception 'the form alone brought someone back'; end if;
  perform public.mkt_news_confirm(tok);
  if public.mkt_state(coach, 'gone@list.test') <> 'ok' then raise exception 'the person could not bring themselves back'; end if;
  perform public.email_consent_put(coach, 'gone@list.test', 'marketing', 'unsub', '', '{}', false);
  perform public.email_suppress_add(coach, 'gone@list.test', 'unsub');
  -- a dead address is never asked
  if public.mkt_news_ask(coach, 'dead@list.test') <> 'no' then raise exception 'a dead address was asked to confirm'; end if;
  -- with the owner's switch off, a box counts at once
  update public.ember_settings set value = 'false'::jsonb where key = 'email_confirm';
  perform public.email_consent_put(coach, 'quick@form.test', 'marketing', 'form', 'enquiry-1', '{}', true);
  if public.mkt_state(coach, 'quick@form.test') <> 'ok' then raise exception 'confirm off: the box did not count'; end if;
  update public.ember_settings set value = 'true'::jsonb where key = 'email_confirm';

  -- a client turns their own switch on
  perform pg_temp.as_user(aoife);
  perform public.coach_news_set(true);
  perform pg_temp.as_user(coach);

  -- ---------- who a campaign would reach ----------
  r := public.mkt_audience('{}'::jsonb);
  -- ok: niamh, oisin, ruth, aoife (client, once), plus tara/quick/gone only if they are contacts (they are not)
  if (r ->> 'n')::int <> 4 then raise exception 'everyone: %', r; end if;
  if (r -> 'by' ->> 'withdrawn')::int <> 2 or (r -> 'by' ->> 'suppressed')::int <> 1 or (r -> 'by' ->> 'none')::int <> 1 then
    raise exception 'who is left out and why: %', r;
  end if;
  if r ->> 'ready' <> 'ok' or (r ->> 'cap')::int <> 200 then raise exception 'ready and the day''s limit: %', r; end if;
  if (public.mkt_audience('{"tags":["vip"]}'::jsonb) ->> 'n')::int <> 3 then raise exception 'by tag: %', public.mkt_audience('{"tags":["vip"]}'::jsonb); end if;
  if (public.mkt_audience('{"who":"client"}'::jsonb) ->> 'n')::int <> 1 then raise exception 'clients only'; end if;
  if (public.mkt_audience('{"who":"own","tags":["gym"]}'::jsonb) ->> 'n')::int <> 1 then raise exception 'the list''s own, by tag'; end if;
  if (public.mkt_audience(jsonb_build_object('only', jsonb_build_array(link1, 'e:oisin@list.test'))) ->> 'n')::int <> 2 then
    raise exception 'chosen people';
  end if;

  if has_leads then
    insert into public.coach_leads (ws, first, last, email, stage, kind, src, tags)
      values (coach, 'Lia', 'Lead', 'Lia@Lead.test', 'new', 'new', 'ig', array['spring']),
             (coach, 'Niamh', 'Daly', 'niamh@list.test', 'won', 'won', 'ref', '{}');
    j := public.mkt_contacts();
    if (select count(*) from jsonb_array_elements(j) x where x ->> 'email' = 'niamh@list.test') <> 1 then
      raise exception 'a lead who is also on the list is two rows';
    end if;
    if (select x ->> 'kind' from jsonb_array_elements(j) x where x ->> 'email' = 'niamh@list.test') <> 'lead' then
      raise exception 'a lead on the list is not a lead';
    end if;
    if (public.mkt_audience('{"who":"lead"}'::jsonb) ->> 'n')::int <> 1 then raise exception 'leads only (Lia has no consent)'; end if;
    if (public.mkt_audience('{"src":["ig"]}'::jsonb) -> 'by' ->> 'none')::int <> 1 then raise exception 'by source'; end if;
    if (public.mkt_audience('{"stages":["won"]}'::jsonb) ->> 'n')::int <> 1 then raise exception 'by stage'; end if;
    if (public.mkt_audience('{"tags":["spring"]}'::jsonb) ->> 'n')::int <> 1 then raise exception 'a lead''s own tags and the coach''s together'; end if;
  end if;

  -- ---------- a campaign: saved as the coach works ----------
  j := public.mkt_campaign_save(null, '{"name":"Spring"}'::jsonb);
  id1 := (j ->> 'id')::uuid;
  if j ->> 'state' <> 'draft' or (j ->> 'tested')::boolean then raise exception 'a new campaign: %', j; end if;
  if public.mkt_campaign_send(id1) ->> 'no' <> 'empty' then raise exception 'an empty campaign was not refused'; end if;
  if public.mkt_campaign_test(id1) ->> 'no' <> 'empty' then raise exception 'an empty campaign was tested'; end if;
  j := public.mkt_campaign_save(id1, jsonb_build_object('subject', E'Spring\nplaces', 'preview', 'Three places left',
         'blocks', '[{"t":"h","x":"Hi {first_name}"},{"t":"p","x":"Three places left for spring."}]'::jsonb,
         'aud', '{"tags":["vip"]}'::jsonb));
  if j ->> 'subject' <> 'Spring places' then raise exception 'a line break stayed in the subject: %', j ->> 'subject'; end if;
  begin
    perform public.mkt_campaign_save(id1, jsonb_build_object('blocks', (select jsonb_agg('{"t":"p","x":"a"}'::jsonb) from generate_series(1, 41))));
    raise exception 'forty-one blocks were kept';
  exception when check_violation then null;
  end;
  perform pg_temp.as_user(coach2);
  if public.mkt_campaign(id1) is not null then raise exception 'another coach read a campaign'; end if;
  begin
    perform public.mkt_campaign_save(id1, '{"name":"Mine now"}'::jsonb);
    raise exception 'another coach changed a campaign';
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
  perform pg_temp.as_user(coach);

  -- ---------- no test, no send; a test goes only to the coach ----------
  if public.mkt_campaign_send(id1) ->> 'no' <> 'no_test' then raise exception 'sent without a test'; end if;
  r := public.mkt_campaign_test(id1);
  if not (r ? 'id') or r ->> 'to' <> 'dara@studio.test' then raise exception 'the test: %', r; end if;
  select count(*), min(q.to_email) into n, t from public.email_queue q where q.ws = coach and q.kind = 'sender_test';
  if n <> 1 or t <> 'dara@studio.test' then raise exception 'a test went somewhere other than the coach: % %', n, t; end if;
  if not (public.mkt_campaign(id1) ->> 'tested')::boolean then raise exception 'the test was not remembered'; end if;
  -- changed after the test: the test is of another version
  perform public.mkt_campaign_save(id1, '{"subject":"Spring: three places"}'::jsonb);
  if (public.mkt_campaign(id1) ->> 'tested')::boolean then raise exception 'a changed campaign still reads as tested'; end if;
  if public.mkt_campaign_send(id1) ->> 'no' <> 'no_test' then raise exception 'a changed campaign went on an old test'; end if;
  -- who it goes to can change without a new test
  perform public.mkt_campaign_test(id1);
  perform public.mkt_campaign_save(id1, '{"aud":{}}'::jsonb);
  if not (public.mkt_campaign(id1) ->> 'tested')::boolean then raise exception 'changing who it goes to asked for a new test'; end if;

  -- each lock holds
  update public.ember_settings set value = 'false'::jsonb where key = 'email_marketing';
  if public.mkt_campaign_send(id1) ->> 'no' <> 'marketing_off' then raise exception 'sent with marketing off'; end if;
  update public.ember_settings set value = 'true'::jsonb where key = 'email_marketing';
  update public.email_senders set reply_ok = false where coach_id = coach;
  if public.mkt_campaign_send(id1) ->> 'no' <> 'no_sender' then raise exception 'sent with no confirmed reply address'; end if;
  update public.email_senders set reply_ok = true, paused_at = now(), paused_why = 'ember' where coach_id = coach;
  if public.mkt_campaign_send(id1) ->> 'no' <> 'paused' then raise exception 'sent while paused'; end if;
  update public.email_senders set paused_at = null, paused_why = null where coach_id = coach;
  if public.mkt_campaign_send(id1, now() + interval '120 days') ->> 'no' <> 'too_far' then raise exception 'scheduled four months out'; end if;

  -- ---------- scheduled, cancelled: it does not go ----------
  r := public.mkt_campaign_send(id1, now() + interval '2 hours');
  if not (r ? 'scheduled') or public.mkt_campaign(id1) ->> 'state' <> 'scheduled' then raise exception 'scheduling: %', r; end if;
  perform public.mkt_tick();
  if exists (select 1 from public.email_sends s where s.campaign_id = id1) then raise exception 'a scheduled campaign went early'; end if;
  perform public.mkt_campaign_cancel(id1);
  update public.email_campaigns set send_at = now() - interval '1 minute' where id = id1;
  perform public.mkt_tick();
  if exists (select 1 from public.email_sends s where s.campaign_id = id1) or public.mkt_campaign(id1) ->> 'state' <> 'draft' then
    raise exception 'a cancelled campaign went';
  end if;
  -- scheduled, then changed: off the clock
  perform public.mkt_campaign_send(id1, now() + interval '2 hours');
  perform public.mkt_campaign_save(id1, '{"preview":"Two places left"}'::jsonb);
  if public.mkt_campaign(id1) ->> 'state' <> 'draft' then raise exception 'a scheduled campaign changed and stayed on the clock'; end if;
  -- scheduled, and its time comes while email is not ready: it waits and says why, then goes
  perform public.mkt_campaign_test(id1);
  perform public.mkt_campaign_send(id1, now() + interval '2 hours');
  update public.email_campaigns set send_at = now() - interval '1 minute' where id = id1;
  update public.ember_settings set value = 'false'::jsonb where key = 'email_marketing';
  perform public.mkt_tick();
  if public.mkt_campaign(id1) ->> 'note' <> 'marketing_off' or public.mkt_campaign(id1) ->> 'state' <> 'scheduled' then
    raise exception 'a scheduled campaign that cannot go does not say why: %', public.mkt_campaign(id1);
  end if;
  update public.ember_settings set value = 'true'::jsonb where key = 'email_marketing';
  perform public.mkt_tick();
  j := public.mkt_campaign(id1);
  if j ->> 'state' <> 'sending' then raise exception 'a scheduled campaign did not go: %', j; end if;

  -- ---------- sent: only to those who may be emailed, each once, the rest written down with why ----------
  n := case when has_leads then 4 else 4 end;
  if (j -> 'n' ->> 'to')::int <> n then raise exception 'it was queued to % people, not %: %', j -> 'n' ->> 'to', n, j; end if;
  if exists (select 1 from public.email_queue q where q.kind = 'campaign'
               and q.to_email in ('gone@list.test', 'dead@list.test', 'left@list.test', 'lia@lead.test')) then
    raise exception 'a campaign was queued to someone who may not be emailed';
  end if;
  if (select count(*) from public.email_queue q where q.kind = 'campaign' and q.to_email = 'aoife@camp.invalid') <> 1 then
    raise exception 'the client was not sent it once at their account''s address';
  end if;
  if exists (select 1 from public.email_queue q where q.kind = 'campaign' and (q.vars ? 'body' or q.vars ? 'blocks')) then
    raise exception 'the words were copied into every row of the queue';
  end if;
  if exists (select 1 from public.email_queue q where q.kind = 'campaign' and q.send_at <= now() + interval '1 minute') then
    raise exception 'a campaign''s rows would each call the mail function';
  end if;
  if (select why from public.email_sends s where s.campaign_id = id1 and s.email = 'gone@list.test') <> 'withdrawn'
     or (select why from public.email_sends s where s.campaign_id = id1 and s.email = 'dead@list.test') <> 'suppressed' then
    raise exception 'who was left out is not written down with why';
  end if;
  -- locked now: it cannot be changed, sent again or deleted
  begin
    perform public.mkt_campaign_save(id1, '{"subject":"Changed after sending"}'::jsonb);
    raise exception 'a campaign changed after it went';
  exception when others then
    if sqlerrm <> 'locked' then raise; end if;
  end;
  if public.mkt_campaign_send(id1) ->> 'no' <> 'locked' then raise exception 'a campaign went twice'; end if;
  perform public.mkt_campaign_delete(id1);
  if public.mkt_campaign(id1) is null then raise exception 'a sent campaign was deleted'; end if;

  -- what the mail function reads to lay it out
  j := public.mkt_campaign_body(id1);
  if j ->> 'subject' <> 'Spring: three places' or jsonb_array_length(j -> 'blocks') <> 2 or j ->> 'coach' <> 'Dara Coach' then
    raise exception 'the body the mail function reads: %', j;
  end if;

  -- someone unsubscribes between Send and the minute it goes: theirs is dropped
  perform public.email_consent_put(coach, 'oisin@list.test', 'marketing', 'unsub', '', '{}', false);
  perform public.email_suppress_add(coach, 'oisin@list.test', 'unsub');
  k := pg_temp.deliver();
  if (select count(*) from public.email_queue q where q.kind = 'campaign' and q.state = 'sent') <> n - 1 then
    raise exception 'delivered % of %', (select count(*) from public.email_queue q where q.kind = 'campaign' and q.state = 'sent'), n - 1;
  end if;
  perform public.mkt_tick();
  j := public.mkt_campaign(id1);
  if j ->> 'state' <> 'sent' or (j -> 'n' ->> 'gone')::int <> n - 1 then raise exception 'after it went: %', j; end if;

  -- ---------- the log: delivered, bounced, unsubscribed; a client by name ----------
  perform public.email_event('camp-' || (select q.id from public.email_queue q where q.kind = 'campaign' and q.to_email = 'niamh@list.test'), 'delivered', 'niamh@list.test', false);
  perform public.email_event('camp-' || (select q.id from public.email_queue q where q.kind = 'campaign' and q.to_email = 'ruth@hand.test'), 'bounced', 'ruth@hand.test', true);
  perform public.email_consent_put(coach, 'aoife@camp.invalid', 'marketing', 'unsub', '', '{}', false);
  perform public.email_suppress_add(coach, 'aoife@camp.invalid', 'unsub');
  j := public.mkt_campaign_log(id1);
  if j::text ilike '%camp.invalid%' then raise exception 'the log shows a client''s address: %', j; end if;
  if (select x ->> 'st' from jsonb_array_elements(j) x where x ->> 'email' = 'niamh@list.test') <> 'delivered'
     or (select x ->> 'st' from jsonb_array_elements(j) x where x ->> 'email' = 'ruth@hand.test') <> 'bounced'
     or (select x ->> 'st' from jsonb_array_elements(j) x where x ->> 'k' = link1) <> 'unsub'
     or (select x ->> 'st' from jsonb_array_elements(j) x where x ->> 'email' = 'gone@list.test') <> 'out' then
    raise exception 'the log: %', j;
  end if;
  j := public.mkt_campaign(id1) -> 'n';
  if (j ->> 'delivered')::int <> 1 or (j ->> 'bounced')::int <> 1 or (j ->> 'unsub')::int <> 1 then raise exception 'the counts: %', j; end if;
  if public.mkt_contact('e:niamh@list.test') -> 'sent' -> 0 ->> 'name' <> 'Spring' then
    raise exception 'a contact''s sheet does not list what they were sent: %', public.mkt_contact('e:niamh@list.test');
  end if;

  -- ---------- send again: only to people the first one did not reach ----------
  perform public.mkt_contact_save(jsonb_build_object('first', 'New', 'email', 'new@hand.test', 'say', say));
  j := public.mkt_campaign_save(null, jsonb_build_object('again_of', id1, 'name', 'Spring, again', 'subject', 'Spring: last places',
         'blocks', '[{"t":"p","x":"Last places."}]'::jsonb));
  id2 := (j ->> 'id')::uuid;
  if (j ->> 'again_of')::uuid <> id1 then raise exception 'again_of was not kept'; end if;
  perform public.mkt_campaign_test(id2);
  r := public.mkt_campaign_send(id2);
  if (r ->> 'to')::int <> 1 then raise exception 'send again reached % people, not the one new person: %', r ->> 'to', r; end if;
  if exists (select 1 from public.email_queue q where q.vars ->> 'c' = id2::text and q.kind = 'campaign' and q.to_email <> 'new@hand.test') then
    raise exception 'send again went to someone who got the first';
  end if;

  -- ---------- stop one that is going ----------
  j := public.mkt_campaign_save(null, jsonb_build_object('name', 'Stopped', 'subject', 'Stop me',
         'blocks', '[{"t":"p","x":"Words."}]'::jsonb, 'aud', '{"who":"own"}'::jsonb));
  id3 := (j ->> 'id')::uuid;
  perform public.mkt_campaign_test(id3);
  r := public.mkt_campaign_send(id3);
  if (r ->> 'to')::int < 1 then raise exception 'nothing to stop: %', r; end if;
  r := public.mkt_campaign_cancel(id3);
  if (r ->> 'stopped')::int < 1 or public.mkt_campaign(id3) ->> 'state' <> 'stopped' then raise exception 'stopping: %', r; end if;
  if exists (select 1 from public.email_queue q where q.vars ->> 'c' = id3::text and q.kind = 'campaign' and q.state = 'queued') then
    raise exception 'a stopped campaign still has email waiting';
  end if;

  -- ten tests a day
  for k in 1..12 loop
    r := public.mkt_campaign_test(id2);
  end loop;
  if r ->> 'no' <> 'too_many' then raise exception 'an eleventh test went: %', r; end if;

  -- a draft is deleted; a box never confirmed is dropped after a fortnight
  j := public.mkt_campaign_save(null, '{"name":"Throwaway"}'::jsonb);
  perform public.mkt_campaign_delete((j ->> 'id')::uuid);
  if public.mkt_campaign((j ->> 'id')::uuid) is not null then raise exception 'a draft was not deleted'; end if;
  update public.email_confirms set asked_at = now() - interval '15 days' where done_at is null;
  perform public.email_consent_put(coach, 'late@form.test', 'marketing', 'form', 'enquiry-1', '{}', true);
  update public.email_confirms set asked_at = now() - interval '15 days' where email = 'late@form.test';
  perform public.mkt_tick();
  if exists (select 1 from public.email_confirms c where c.email = 'late@form.test') then raise exception 'an unconfirmed box was kept'; end if;

  -- taken off the list: the consent records stay
  perform public.mkt_contact_delete('e:niamh@list.test');
  if exists (select 1 from public.email_contacts x where x.ws = coach and x.email = 'niamh@list.test') then raise exception 'a contact was not removed'; end if;
  if not exists (select 1 from public.email_consents c where c.ws = coach and c.email = 'niamh@list.test') then
    raise exception 'removing a contact removed their consent record';
  end if;

  -- ---------- a lead becomes a client: their consent neither doubles nor drops (round 2, B7) ----------
  -- Lena ticked the box on a form and pressed the link, as a lead. She then accepts an invitation with the
  -- same address. From that moment she is one contact, a client, and her own switch starts as she left it.
  perform public.email_consent_put(coach, 'lena@lead.test', 'marketing', 'form', 'enquiry-1', '{"first":"Lena"}', true);
  select c.token into tok from public.email_confirms c where c.ws = coach and c.email = 'lena@lead.test' and c.done_at is null;
  perform public.mkt_news_confirm(tok);
  if has_leads then
    insert into public.coach_leads (ws, first, last, email, stage, kind, src)
      values (coach, 'Lena', 'Lead', 'lena@lead.test', 'won', 'won', 'ig');
  else
    perform public.mkt_contact_save('{"first":"Lena","email":"lena@lead.test"}'::jsonb);
  end if;
  n := (public.mkt_audience('{}'::jsonb) ->> 'n')::bigint;
  if public.mkt_state(coach, 'lena@lead.test') <> 'ok' then raise exception 'B7: the lead''s consent does not stand'; end if;
  insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
    ('ca000000-0000-0000-0000-000000000005', coach, lena, 'CAMPAAA5', 'active', 'Dara Coach', 'Lena Lead', now());
  -- one row, and it is the client's: the address no longer reaches the coach's app
  j := public.mkt_contacts();
  if (select count(*) from jsonb_array_elements(j) x where x ->> 'k' = 'l:ca000000-0000-0000-0000-000000000005') <> 1 then
    raise exception 'B7: a lead who became a client is not one client row: %', j;
  end if;
  if j::text ilike '%lena@lead.test%' then raise exception 'B7: a new client''s address still reaches the coach''s app'; end if;
  -- not dropped: still in the group, counted once
  if (public.mkt_audience('{}'::jsonb) ->> 'n')::bigint <> n then
    raise exception 'B7: becoming a client changed who a campaign reaches: % then %', n, public.mkt_audience('{}'::jsonb) ->> 'n';
  end if;
  if (select count(*) from public.mkt_audience_rows(coach, '{}'::jsonb) x where x.email = 'lena@lead.test' and x.st = 'ok') <> 1 then
    raise exception 'B7: a lead who became a client would be emailed twice, or not at all';
  end if;
  -- her own switch starts as she left it, and from here it decides
  perform pg_temp.as_user(lena);
  if not public.coach_news_get() then raise exception 'B7: the client''s switch did not start as the lead left it'; end if;
  perform public.coach_news_set(false);
  perform pg_temp.as_user(coach);
  if (select count(*) from public.mkt_audience_rows(coach, '{}'::jsonb) x where x.email = 'lena@lead.test' and x.st = 'ok') <> 0 then
    raise exception 'B7: a client who switched news off is still in the group';
  end if;
  -- and the coach's statement cannot switch it back on for her
  perform public.mkt_contact_save(jsonb_build_object('k', 'l:ca000000-0000-0000-0000-000000000005', 'tags', '[]'::jsonb, 'say', say));
  if public.mkt_state(coach, 'lena@lead.test') = 'ok' then raise exception 'B7: a coach''s statement stood for a client'; end if;

  raise notice 'all checks passed';
end;
$$;
reset client_min_messages;
rollback;
