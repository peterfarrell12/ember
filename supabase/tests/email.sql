-- Email sending: the one way in and every refusal, consent records, the never-email list, the client's
-- switch, limits, delivery notices and pausing, the unsubscribe link and the reply address.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/email.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = error;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e00c1', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000e00c2', 'Client@Test.invalid'),
  ('00000000-0000-0000-0000-0000000e00c3', 'other@test.invalid'),
  ('00000000-0000-0000-0000-0000000e00c4', 'coach2@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('4e000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000e00c1', '00000000-0000-0000-0000-0000000e00c2',
   'MAILAAA1', 'active', 'Dara Coach', 'Aoife Byrne'),
  ('4e000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000e00c1', '00000000-0000-0000-0000-0000000e00c3',
   'MAILAAA2', 'active', 'Dara Coach', 'Cian');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
-- a row straight into the queue as already sent, to count against limits and rates
create function pg_temp.sent(p_ws uuid, p_to text, p_n integer, p_delivered boolean default true) returns void language sql as $$
  insert into public.email_queue (ws, kind, stream, to_email, state, sent_at, tries, provider_id, delivered_at)
    select p_ws, 'campaign', 'coach', p_to, 'sent', now(), 1, 'fill-' || p_ws || '-' || p_to || '-' || g,
           case when p_delivered then now() end
      from generate_series(1, p_n) g;
$$;

do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000e00c1';
  client uuid := '00000000-0000-0000-0000-0000000e00c2';
  other uuid := '00000000-0000-0000-0000-0000000e00c3';
  coach2 uuid := '00000000-0000-0000-0000-0000000e00c4';
  link uuid := '4e000000-0000-0000-0000-000000000001';
  r jsonb;
  j jsonb;
  t text;
  n bigint;
  k integer;
  code text;
  c record;
  f text;
begin
  -- the app reaches none of it directly: not the queue, not the way in, not what the server function calls
  foreach f in array array[
    'email_add(uuid, text, text, jsonb, jsonb, timestamptz)', 'email_consent_put(uuid, text, text, text, text, jsonb, boolean)',
    'email_consent_state(uuid, text)', 'email_suppress_add(uuid, text, text)', 'email_left(uuid)', 'email_kick()',
    'email_reply_ask(uuid)', 'email_ready(boolean, text, text)', 'email_claim(integer)', 'email_sent(bigint, text)',
    'email_failed(bigint, boolean)', 'email_event(text, text, text, boolean)', 'email_unsub_peek(text)', 'email_unsub(text)',
    'email_reply_confirm(text)', 'email_domain_put(uuid, text, text, text, jsonb)', 'email_domain_of(uuid)',
    'email_domains_due(integer)', 'email_tick()', 'email_limit(text)', 'email_domain_room()',
    'email_domain_taken(text, uuid)', 'email_domain_seen(uuid)']
  loop
    if has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('anon', 'public.' || f, 'execute') then
      raise exception 'the app can call %', f;
    end if;
  end loop;
  foreach f in array array['email_queue', 'email_senders', 'email_links', 'email_state'] loop
    if has_table_privilege('authenticated', 'public.' || f, 'select') or has_table_privilege('anon', 'public.' || f, 'select') then
      raise exception 'the app can read %', f;
    end if;
  end loop;
  if has_table_privilege('authenticated', 'public.email_consents', 'insert')
     or has_table_privilege('authenticated', 'public.email_consents', 'update')
     or has_table_privilege('authenticated', 'public.email_consents', 'delete')
     or has_table_privilege('authenticated', 'public.email_suppress', 'delete')
     or has_table_privilege('authenticated', 'public.email_suppress', 'insert') then
    raise exception 'the app can write consent or the never-email list';
  end if;

  -- addresses
  if public.email_clean('  Aoife@Example.IE ') <> 'aoife@example.ie' or public.email_clean('no at sign') is not null
     or public.email_clean('a@b') is not null or public.email_clean('a b@c.ie') is not null
     or public.email_clean(E'a@b.ie\nBcc: x@y.ie') is not null or public.email_clean('<a@b.ie>') is not null then
    raise exception 'an address was cleaned wrongly';
  end if;

  -- lock 1: with no service, nothing is queued, whatever the kind
  if public.email_on() then raise exception 'email is on before the function said so'; end if;
  r := public.email_add(coach, 'reply_confirm', 'coach@test.invalid', '{}');
  if r ->> 'no' <> 'email_off' then raise exception 'queued with email off: %', r; end if;
  if (select count(*) from public.email_queue) <> 0 then raise exception 'the queue is not empty'; end if;
  perform public.email_ready(true, 'resend', 'coach.embertrain.test');
  if not public.email_on() then raise exception 'email_ready did not switch it on'; end if;

  if public.email_add(coach, 'nonsense', 'a@b.ie') ->> 'no' <> 'bad_kind' then raise exception 'a kind nobody knows was taken'; end if;
  -- a feature adds its own kind with one insert, and a second insert of it changes nothing
  insert into public.email_kind_list (kind, stream) values ('test_kind', 'account') on conflict (kind) do nothing;
  insert into public.email_kind_list (kind, stream) values ('test_kind', 'coach') on conflict (kind) do nothing;
  if (select k.stream from public.email_kinds() k where k.kind = 'test_kind') <> 'account' then raise exception 'a kind changed its stream'; end if;
  begin
    update public.email_kind_list set stream = 'account' where kind = 'campaign';
    raise exception 'a coach kind was moved to the account stream';
  exception when others then
    if sqlerrm not like 'an email kind keeps%' then raise; end if;
  end;
  -- (the campaigns work adds `news_confirm` in its own migration, counted in its own test)
  if (select count(*) from public.email_kinds() k where k.kind <> 'news_confirm') <> 6 then raise exception 'the kinds are not the five and the one added'; end if;
  delete from public.email_kind_list where kind = 'test_kind';
  if public.email_add(coach, 'campaign', 'not an address') ->> 'no' <> 'bad_address' then raise exception 'a bad address was taken'; end if;
  -- lock 3: a coach with no sender, then with one whose reply address is not confirmed
  if public.email_add(coach, 'campaign', 'client@test.invalid') ->> 'no' <> 'no_sender' then raise exception 'sent with no sender'; end if;

  -- the coach's sender
  perform pg_temp.as_user(coach);
  j := public.email_sender_get();
  if (j ->> 'on')::boolean is not true or (j ->> 'marketing')::boolean or (j ->> 'reply_ok')::boolean
     or j ->> 'shared' <> 'c0000000000@coach.embertrain.test' or j ? 'reply_code' then
    raise exception 'a new coach''s sender reads wrongly: %', j;
  end if;
  begin
    perform public.email_sender_save('{"reply_to": "nope"}');
    raise exception 'a bad reply address was saved';
  exception when others then
    if sqlerrm <> 'bad_address' then raise; end if;
  end;
  j := public.email_sender_save(jsonb_build_object('from_name', E'Dara <b>Coach</b>\n', 'reply_to', 'Dara@Studio.test',
                                                    'biz', 'Dara Coaching', 'addr', '1 Main Street, Castlerea'));
  if j ->> 'from_name' <> 'Dara  b Coach /b' or j ->> 'reply_to' <> 'dara@studio.test' or (j ->> 'reply_ok')::boolean
     or j ->> 'asked' <> 'sent' then
    raise exception 'the sender was saved wrongly: %', j;
  end if;
  perform public.email_sender_save('{"from_name": "Dara Coach"}');
  -- the confirmation is queued on the account stream, to that address, once in five minutes
  select q.vars ->> 'code' into code from public.email_queue q
    where q.ws = coach and q.kind = 'reply_confirm' and q.stream = 'account' and q.to_email = 'dara@studio.test';
  if code is null or char_length(code) <> 64 then raise exception 'no confirmation was queued'; end if;
  if public.email_reply_resend() <> 'too_soon' then raise exception 'a second confirmation went straight away'; end if;
  if public.email_add(coach, 'campaign', 'client@test.invalid') ->> 'no' <> 'no_sender' then
    raise exception 'sent before the reply address was confirmed';
  end if;
  if public.email_reply_confirm(repeat('0', 64)) or public.email_reply_confirm('short') then raise exception 'a wrong code confirmed'; end if;
  if not public.email_reply_confirm(code) then raise exception 'the right code did not confirm'; end if;
  if public.email_reply_confirm(code) then raise exception 'a code worked twice'; end if;
  if not (public.email_sender_get() ->> 'reply_ok')::boolean then raise exception 'the reply address is not confirmed'; end if;
  -- changing the address asks again
  j := public.email_sender_save('{"reply_to": "new@studio.test"}');
  if (j ->> 'reply_ok')::boolean then raise exception 'a changed reply address stayed confirmed'; end if;
  update public.email_senders set reply_to = 'dara@studio.test', reply_ok = true where coach_id = coach;

  -- a test goes only to the coach's own address, and needs neither the owner's switch nor consent
  if public.email_add(coach, 'sender_test', 'client@test.invalid') ->> 'no' <> 'bad_address' then
    raise exception 'a test went to someone else';
  end if;
  r := public.email_test();
  if not r ? 'id' then raise exception 'the coach''s test was refused: %', r; end if;
  for k in 1..4 loop perform public.email_test(); end loop;
  if public.email_test() ->> 'no' <> 'too_many' then raise exception 'a sixth test in a day was taken'; end if;

  -- lock 2: the owner's switch
  if public.email_add(coach, 'campaign', 'client@test.invalid') ->> 'no' <> 'marketing_off' then
    raise exception 'a campaign was queued with the owner''s switch off';
  end if;
  update public.ember_settings set value = 'true'::jsonb where key = 'email_marketing';

  -- consent: nothing without it
  if public.email_add(coach, 'campaign', 'client@test.invalid') ->> 'no' <> 'no_consent' then
    raise exception 'a campaign was queued with no consent';
  end if;
  if public.email_consent_state(coach, 'client@test.invalid') <> 'none' then raise exception 'consent from nowhere'; end if;

  -- the client's switch: off until they turn it on; the coach sees on or off and nothing else
  perform pg_temp.as_user(client);
  if public.coach_news_get() then raise exception 'the switch starts on'; end if;
  if not public.coach_news_set(true) then raise exception 'the switch did not go on'; end if;
  if not public.coach_news_get() then raise exception 'the switch does not read on'; end if;
  select * into c from public.email_consents x where x.ws = coach order by x.id desc limit 1;
  if c.email <> 'client@test.invalid' or c.what <> 'marketing' or not c.agreed or c.how <> 'app'
     or c.wording <> 'client-news-1' or c.detail ->> 'link' <> link::text then
    raise exception 'the consent record is wrong: %', c;
  end if;
  begin
    perform pg_temp.as_user(coach2);
    perform public.coach_news_set(true);
    raise exception 'someone with no coach turned the switch on';
  exception when others then
    if sqlerrm <> 'no_coach' then raise; end if;
  end;
  perform pg_temp.as_user(coach);
  if (select count(*) from public.coach_news_clients()) <> 2
     or not (select news from public.coach_news_clients() where link_id = link)
     or (select news from public.coach_news_clients() where link_id <> link) then
    raise exception 'the coach''s list of who takes news is wrong';
  end if;
  perform pg_temp.as_user(coach2);
  if (select count(*) from public.coach_news_clients()) <> 0 then raise exception 'another coach sees the list'; end if;

  -- a record is never changed
  begin
    update public.email_consents set agreed = false where ws = coach;
    raise exception 'a consent record was changed';
  exception when others then
    if sqlerrm <> 'a consent record is never changed' then raise; end if;
  end;

  -- now it queues, once for the same ref
  r := public.email_add(coach, 'campaign', ' Client@Test.invalid ', '{"subject": "News", "body": "Hello"}', '{"c": 1}');
  if not r ? 'id' or r ? 'again' then raise exception 'a campaign with consent was refused: %', r; end if;
  j := public.email_add(coach, 'campaign', 'client@test.invalid', '{"subject": "News"}', '{"c": 1}');
  if j ->> 'id' <> r ->> 'id' or not (j ->> 'again')::boolean then raise exception 'the same email was queued twice: %', j; end if;
  -- one for later stays for later
  r := public.email_add(coach, 'sequence', 'client@test.invalid', '{}', '{"s": 1}', now() + interval '2 days');
  if (select send_at from public.email_queue where id = (r ->> 'id')::bigint) < now() + interval '47 hours' then
    raise exception 'a later email was made due now';
  end if;

  -- switching off withdraws, drops what was waiting, and nothing more is queued
  perform pg_temp.as_user(client);
  perform public.coach_news_set(false);
  if (select count(*) from public.email_queue where ws = coach and to_email = 'client@test.invalid' and state = 'queued') <> 0 then
    raise exception 'email still waits for someone who switched it off';
  end if;
  if public.email_consent_state(coach, 'client@test.invalid') <> 'withdrawn'
     or public.email_add(coach, 'campaign', 'client@test.invalid') ->> 'no' <> 'no_consent' then
    raise exception 'a withdrawal did not stop the email';
  end if;
  if (select count(*) from public.email_consents where ws = coach and email = 'client@test.invalid') <> 2 then
    raise exception 'the withdrawal replaced the record instead of adding one';
  end if;
  perform public.coach_news_set(true);

  -- claiming: claimed is sent, with the sender and an unsubscribe key; nothing is claimed twice
  r := public.email_add(coach, 'campaign', 'client@test.invalid', '{"subject": "A"}', '{"c": 2}');
  select count(*) into k from public.email_claim(50);
  if k < 2 then raise exception 'claimed % rows', k; end if;
  select * into c from public.email_queue where id = (r ->> 'id')::bigint;
  if c.state <> 'sent' or c.tries <> 1 then raise exception 'a claimed row is not marked sent'; end if;
  if (select count(*) from public.email_claim(50)) <> 0 then raise exception 'something was claimed twice'; end if;
  if (select count(*) from public.email_links where ws = coach and email = 'client@test.invalid') <> 1 then
    raise exception 'no unsubscribe key was made';
  end if;
  if (select first_sent_on from public.email_senders where coach_id = coach) <> current_date then
    raise exception 'the first day of sending was not kept';
  end if;
  -- the code in a confirmation link goes once the email has
  perform public.email_sent((select id from public.email_queue where kind = 'reply_confirm' and ws = coach limit 1), 're_1');
  if exists (select 1 from public.email_queue where kind = 'reply_confirm' and vars ? 'code' and provider_id is not null) then
    raise exception 'a sent confirmation keeps its code';
  end if;
  -- a passing failure is tried again in ten minutes, three times in all; a lasting one is not
  perform public.email_failed((r ->> 'id')::bigint, true);
  select * into c from public.email_queue where id = (r ->> 'id')::bigint;
  if c.state <> 'queued' or c.send_at < now() + interval '9 minutes' then raise exception 'no second try was set'; end if;
  update public.email_queue set send_at = now() where id = c.id;
  perform public.email_claim(5);
  perform public.email_failed(c.id, false);
  if (select state from public.email_queue where id = c.id) <> 'failed' then raise exception 'a lasting failure was not marked'; end if;

  -- limits: 200 a day for a new sender on the shared address
  perform pg_temp.sent(coach, 'client@test.invalid', 198);
  if public.email_left(coach) not between 1 and 2 then raise exception 'left today is %', public.email_left(coach); end if;
  k := public.email_left(coach);
  perform public.email_add(coach, 'campaign', 'client@test.invalid', '{}', '{"c": 10}');
  perform public.email_add(coach, 'campaign', 'client@test.invalid', '{}', '{"c": 11}');
  perform public.email_add(coach, 'campaign', 'client@test.invalid', '{}', '{"c": 12}');
  if (select count(*) from public.email_claim(50)) <> k then raise exception 'the daily limit did not hold'; end if;
  if (select count(*) from public.email_queue where ws = coach and state = 'queued' and send_at <= now()) <> 3 - k then
    raise exception 'what was over the limit did not stay for tomorrow';
  end if;
  -- after the first fortnight it is 1,000; on a checked domain of their own 500
  update public.email_senders set first_sent_on = current_date - 20 where coach_id = coach;
  if public.email_left(coach) <> 800 then raise exception 'after warm-up left is %', public.email_left(coach); end if;
  perform public.email_domain_put(coach, 'mail.studio.test', 'dom_1', 'ok', '[{"type": "TXT"}]');
  if public.email_left(coach) <> 300 then raise exception 'on their own domain left is %', public.email_left(coach); end if;
  if (select sender ->> 'domain' from public.email_claim(1)) <> 'mail.studio.test' then
    raise exception 'a claimed row does not name the coach''s own domain';
  end if;
  -- a record that went missing pauses sending from it, and its return lifts that pause only
  perform public.email_domain_put(coach, 'mail.studio.test', 'dom_1', 'failed', '[]');
  if (select paused_why from public.email_senders where coach_id = coach) <> 'dns' then raise exception 'a failed domain did not pause'; end if;
  if public.email_add(coach, 'campaign', 'client@test.invalid', '{}', '{"c": 20}') ->> 'no' <> 'paused' then
    raise exception 'a paused coach queued a campaign';
  end if;
  perform public.email_domain_put(coach, 'mail.studio.test', 'dom_1', 'ok', '[]');
  if (select paused_at from public.email_senders where coach_id = coach) is not null then raise exception 'the pause was not lifted'; end if;
  perform public.email_domain_put(coach, null, null, 'none', '[]');
  if (select mode from public.email_senders where coach_id = coach) <> 'shared' then raise exception 'removing a domain left the mode'; end if;

  -- everyone together on the shared address
  update public.ember_settings set value = value || '{"shared_all": 200}'::jsonb where key = 'email_limits';
  perform public.email_add(coach, 'campaign', 'client@test.invalid', '{}', '{"c": 30}');
  if (select count(*) from public.email_claim(50) x where x.stream = 'coach' and x.kind <> 'sender_test') <> 0 then
    raise exception 'the shared address went over its own limit';
  end if;
  update public.ember_settings set value = value || '{"shared_all": 2000}'::jsonb where key = 'email_limits';
  -- the owner's switch going off holds what was queued
  update public.ember_settings set value = 'false'::jsonb where key = 'email_marketing';
  if (select count(*) from public.email_claim(50) x where x.kind = 'campaign') <> 0 then
    raise exception 'a campaign went with the owner''s switch off';
  end if;
  update public.ember_settings set value = 'true'::jsonb where key = 'email_marketing';

  -- what must wait is never in front of what can go: 600 of a paused coach's emails, due first, and behind
  -- them an account email and another coach's news
  update public.email_senders set paused_at = now(), paused_why = 'ember' where coach_id = coach;
  insert into public.email_queue (ws, kind, stream, to_email, ref, send_at)
    select coach, 'campaign', 'coach', 'held' || g || '@test.invalid', 'held:' || g, now() - interval '1 hour'
      from generate_series(1, 600) g;
  insert into public.email_queue (ws, kind, stream, to_email, ref) values (null, 'reply_confirm', 'account', 'behind@test.invalid', 'behind');
  if (select count(*) from public.email_claim(50) x where x.to_email = 'behind@test.invalid') <> 1 then
    raise exception 'a paused coach''s waiting email held up an account email';
  end if;
  if (select count(*) from public.email_queue where ws = coach and ref like 'held:%' and state = 'queued') <> 600 then
    raise exception 'a paused coach''s email did not wait';
  end if;
  update public.email_senders set paused_at = null, paused_why = null where coach_id = coach;
  delete from public.email_queue where ref like 'held:%' or ref = 'behind';

  -- delivery notices
  delete from public.email_queue where ws = coach and state = 'queued';
  r := public.email_add(coach, 'campaign', 'client@test.invalid', '{}', '{"c": 40}');
  perform public.email_claim(5);
  perform public.email_sent((r ->> 'id')::bigint, 're_40');
  t := public.email_event('re_40', 'delivered', 'client@test.invalid');
  if t <> 'delivered' or (select delivered_at from public.email_queue where provider_id = 're_40') is null then
    raise exception 'a delivery was not kept';
  end if;
  -- a hard bounce: the address is never tried again by anyone
  perform public.email_consent_put(coach, 'gone@nowhere.test', 'marketing', 'coach');
  r := public.email_add(coach, 'campaign', 'gone@nowhere.test', '{}', '{"c": 41}');
  perform public.email_add(coach, 'campaign', 'gone@nowhere.test', '{}', '{"c": 42}', now() + interval '1 day');
  perform public.email_claim(5);
  perform public.email_sent((r ->> 'id')::bigint, 're_41');
  t := public.email_event('re_41', 'bounced', 'gone@nowhere.test', true);
  if t <> 'bounced' then raise exception 'a hard bounce read wrongly'; end if;
  if not exists (select 1 from public.email_suppress where ws is null and email = 'gone@nowhere.test' and why = 'bounce') then
    raise exception 'a hard bounce is not on the list';
  end if;
  if exists (select 1 from public.email_queue where to_email = 'gone@nowhere.test' and state = 'queued') then
    raise exception 'email still waits for an address that does not exist';
  end if;
  if public.email_add(coach2, 'reply_confirm', 'gone@nowhere.test') ->> 'no' <> 'suppressed'
     or public.email_consent_state(coach, 'gone@nowhere.test') <> 'suppressed' then
    raise exception 'an address that does not exist was tried again';
  end if;
  -- three soft bounces in a row: that coach stops, nobody else
  perform public.email_consent_put(coach, 'full@box.test', 'marketing', 'coach');
  for k in 1..3 loop
    r := public.email_add(coach, 'campaign', 'full@box.test', '{}', jsonb_build_object('soft', k));
    perform public.email_claim(5);
    update public.email_queue set sent_at = now() + (k || ' seconds')::interval, provider_id = 're_s' || k where id = (r ->> 'id')::bigint;
    perform public.email_event('re_s' || k, 'bounced', 'full@box.test', false);
    if k < 3 and exists (select 1 from public.email_suppress where email = 'full@box.test') then
      raise exception 'one soft bounce put an address on the list';
    end if;
  end loop;
  if not exists (select 1 from public.email_suppress where ws = coach and email = 'full@box.test' and why = 'soft') then
    raise exception 'three soft bounces did not stop the email';
  end if;

  -- a complaint: on the coach's list, a withdrawal recorded, and one press does not pause a coach
  update public.email_queue set sent_at = now() + interval '1 minute' where provider_id = 're_40';
  t := public.email_event('re_40', 'complained', null);
  if t <> 'complained' then raise exception 'one complaint paused the coach'; end if;
  if not exists (select 1 from public.email_suppress where ws = coach and email = 'client@test.invalid' and why = 'complaint')
     or public.email_consent_state(coach, 'client@test.invalid') <> 'suppressed'
     or (select how from public.email_consents where ws = coach and email = 'client@test.invalid' order by id desc limit 1) <> 'complaint' then
    raise exception 'a complaint was not recorded';
  end if;
  if public.email_add(coach, 'campaign', 'client@test.invalid') ->> 'no' <> 'suppressed' then
    raise exception 'email went to someone who complained';
  end if;
  -- the list survives the coach adding them again; only the person brings themselves back
  perform public.email_consent_put(coach, 'client@test.invalid', 'marketing', 'coach');
  if public.email_add(coach, 'campaign', 'client@test.invalid') ->> 'no' <> 'suppressed' then
    raise exception 'a coach''s new record overrode the never-email list';
  end if;
  -- a second complaint in about 400 delivered is over 0.3%: paused
  perform public.email_consent_put(coach, 'second@test.invalid', 'marketing', 'coach');
  r := public.email_add(coach, 'campaign', 'second@test.invalid', '{}', '{"c": 50}');
  update public.email_senders set first_sent_on = current_date - 20 where coach_id = coach;
  perform public.email_claim(5);
  update public.email_queue set provider_id = 're_50', delivered_at = now(), sent_at = now() + interval '2 minutes' where id = (r ->> 'id')::bigint;
  t := public.email_event('re_50', 'complained', 'second@test.invalid');
  if t <> 'paused' or (select paused_why from public.email_senders where coach_id = coach) <> 'complaints' then
    raise exception 'two complaints did not pause the coach';
  end if;
  perform pg_temp.as_user(coach);
  j := public.email_sender_get();
  if j ->> 'paused_why' <> 'complaints' or (j ->> 'left')::integer <> 0 or (j ->> 'complaints')::integer <> 2
     or (j ->> 'never')::integer < 3 then
    raise exception 'the paused sender reads wrongly: %', j;
  end if;
  -- a paused coach's own test still goes; a domain coming good does not lift a complaints pause
  perform public.email_domain_put(coach, 'mail.studio.test', 'dom_1', 'ok', '[]');
  if (select paused_at from public.email_senders where coach_id = coach) is null then raise exception 'a complaints pause was lifted by DNS'; end if;
  perform public.email_domain_put(coach, null, null, 'none', '[]');
  update public.email_senders set paused_at = null, paused_why = null where coach_id = coach;

  -- hard bounces: five or more and over 5% of the last 200 pauses
  delete from public.email_queue where ws = coach;
  perform pg_temp.sent(coach, 'x@fill.test', 60);
  for k in 1..5 loop
    update public.email_queue set provider_id = 're_h' || k
      where id = (select id from public.email_queue where ws = coach and provider_id like 'fill-%' limit 1);
    t := public.email_event('re_h' || k, 'bounced', 'h' || k || '@fill.test', true);
    if k < 5 and t <> 'bounced' then raise exception 'paused after % hard bounces', k; end if;
  end loop;
  if t <> 'paused' or (select paused_why from public.email_senders where coach_id = coach) <> 'bounces' then
    raise exception 'five hard bounces in sixty did not pause the coach';
  end if;
  update public.email_senders set paused_at = null, paused_why = null where coach_id = coach;
  -- a notice for an email nobody knows still stops a dead address
  t := public.email_event('re_unknown', 'bounced', 'dead@else.test', true);
  if t <> 'bounced'
     or not exists (select 1 from public.email_suppress where ws is null and email = 'dead@else.test') then
    raise exception 'an unknown hard bounce was lost';
  end if;
  if public.email_event('re_unknown', 'complained', 'who@else.test') <> 'unknown' then raise exception 'an unknown complaint did something'; end if;

  -- the unsubscribe link: one press, no sign-in, and a second press changes nothing
  -- (marked confirmed: with email campaigns in place a form's box is first confirmed by email, see campaigns.sql)
  perform public.email_consent_put(coach, 'reader@test.invalid', 'marketing', 'form', 'form-1', '{"confirmed_at": "test"}');
  r := public.email_add(coach, 'campaign', 'reader@test.invalid', '{}', '{"c": 60}');
  perform public.email_add(coach, 'sequence', 'reader@test.invalid', '{}', '{"s": 61}', now() + interval '3 days');
  perform public.email_claim(5);
  select l.token into t from public.email_links l where l.ws = coach and l.email = 'reader@test.invalid';
  if public.email_unsub_peek(repeat('z', 64)) is not null or public.email_unsub(repeat('z', 64)) is not null then
    raise exception 'a key nobody holds unsubscribed someone';
  end if;
  j := public.email_unsub_peek(t);
  if j ->> 'biz' <> 'Dara Coaching' or (j ->> 'done')::boolean then raise exception 'the link reads wrongly: %', j; end if;
  j := public.email_unsub(t);
  if not (j ->> 'done')::boolean then raise exception 'the link did not unsubscribe'; end if;
  perform public.email_unsub(t);
  if (select count(*) from public.email_consents where ws = coach and email = 'reader@test.invalid' and how = 'unsub') <> 1
     or (select count(*) from public.email_suppress where ws = coach and email = 'reader@test.invalid') <> 1 then
    raise exception 'a second press added a second record';
  end if;
  if exists (select 1 from public.email_queue where ws = coach and to_email = 'reader@test.invalid' and state = 'queued') then
    raise exception 'email still waits for someone who unsubscribed';
  end if;
  if public.email_add(coach, 'campaign', 'reader@test.invalid') ->> 'no' <> 'suppressed' then
    raise exception 'email went to someone who unsubscribed';
  end if;
  -- an email about their own booking is not marketing: an account kind still goes to them
  if not public.email_add(coach, 'reply_confirm', 'reader@test.invalid', '{}', '{"x": 1}') ? 'id' then
    raise exception 'unsubscribing from a coach''s news stopped an account email';
  end if;

  -- the client who unsubscribed by the link comes back only by their own switch
  update public.email_suppress set why = 'unsub' where ws = coach and email = 'client@test.invalid';
  perform pg_temp.as_user(client);
  perform public.coach_news_set(true);
  if not public.coach_news_get() then raise exception 'their own switch did not bring them back'; end if;
  -- the coaching ends: the switch goes off with it
  perform public.email_add(coach, 'sequence', 'client@test.invalid', '{}', '{"s": 70}', now() + interval '1 day');
  update public.coach_links set status = 'ended' where id = link;
  if public.email_consent_state(coach, 'client@test.invalid') <> 'withdrawn'
     or (select how from public.email_consents where ws = coach and email = 'client@test.invalid' order by id desc limit 1) <> 'ended'
     or exists (select 1 from public.email_queue where ws = coach and to_email = 'client@test.invalid' and state = 'queued') then
    raise exception 'the coaching ending left the switch on';
  end if;

  -- a coach reads their own records and list, and nobody else's
  set local role authenticated;
  perform pg_temp.as_user(coach2);
  if (select count(*) from public.email_consents) <> 0 or (select count(*) from public.email_suppress) <> 0 then
    raise exception 'another coach reads these records';
  end if;
  perform pg_temp.as_user(coach);
  if (select count(*) from public.email_consents) = 0 or (select count(*) from public.email_suppress) = 0 then
    raise exception 'a coach cannot read their own records';
  end if;
  reset role;

  perform public.email_domain_put(coach, 'mail.studio.test', 'dom_1', 'waiting', '[]');
  -- room for coaches' own domains is the owner's figure, and a domain is one coach's
  if public.email_domain_room() then raise exception 'there is room past the owner''s figure'; end if;
  if not public.email_domain_taken('mail.studio.test', coach2) or public.email_domain_taken('mail.studio.test', coach) then
    raise exception 'whose domain it is reads wrongly';
  end if;
  -- with no shared address set up, a coach on the shared address queues nothing
  perform public.email_ready(true, 'resend', '');
  update public.email_senders set mode = 'shared' where coach_id = coach;
  if public.email_add(coach, 'sender_test', 'dara@studio.test') ->> 'no' <> 'email_off' then
    raise exception 'a coach email was queued with no shared address';
  end if;
  perform public.email_ready(true, 'resend', 'coach.embertrain.test');

  -- domains due a look: a checked one after a week, a waiting one after an hour
  perform public.email_domain_put(coach, 'mail.studio.test', 'dom_1', 'waiting', '[]');
  if (select count(*) from public.email_domains_due(5)) <> 0 then raise exception 'a domain just checked is due'; end if;
  update public.email_senders set checked_at = now() - interval '2 hours' where coach_id = coach;
  if (select count(*) from public.email_domains_due(5)) <> 1 then raise exception 'a waiting domain is not due after an hour'; end if;

  raise notice 'all checks passed';
end;
$$;
rollback;
