-- Broadcasts on the server: who they reach, once only, weekly in each client's own time, quiet hours, the
-- outbox delivered on time, and the copy by email only to those who agreed.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/broadcasts.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000ca5c1', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-0000000ca5c2', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000ca5c3', 'cian@test.invalid'),
  ('00000000-0000-0000-0000-0000000ca5c4', 'paused@test.invalid'),
  ('00000000-0000-0000-0000-0000000ca5c5', 'other@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, tz, quiet_from, quiet_to) values
  ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000ca5c1', '00000000-0000-0000-0000-0000000ca5c2',
   'CASTAAA1', 'active', 'Dara Coach', 'Aoife Byrne', 'Europe/Dublin', 0, 0),
  ('50000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000ca5c1', '00000000-0000-0000-0000-0000000ca5c3',
   'CASTAAA2', 'active', 'Dara Coach', 'Cian', 'Asia/Dubai', 0, 0),
  ('50000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000ca5c1', '00000000-0000-0000-0000-0000000ca5c4',
   'CASTAAA3', 'paused', 'Dara Coach', 'Pat', null, 0, 0),
  ('50000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000ca5c5', '00000000-0000-0000-0000-0000000ca5c3',
   'CASTAAA4', 'ended', 'Other Coach', 'Cian', null, 0, 0);

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.msgs(p_link uuid) returns integer language sql as $$
  select count(*)::integer from public.coach_messages m where m.link_id = p_link;
$$;

do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000ca5c1';
  aoife uuid := '00000000-0000-0000-0000-0000000ca5c2';
  other uuid := '00000000-0000-0000-0000-0000000ca5c5';
  la uuid := '50000000-0000-0000-0000-000000000001';
  lc uuid := '50000000-0000-0000-0000-000000000002';
  lp uuid := '50000000-0000-0000-0000-000000000003';
  lo uuid := '50000000-0000-0000-0000-000000000004';
  j jsonb;
  cid uuid;
  wk uuid;
  m public.coach_messages;
  s timestamp;
  n integer;
  occ text;
begin
  -- the app reads its own broadcasts and writes them only through the functions
  if has_table_privilege('authenticated', 'public.coach_casts', 'insert')
     or has_table_privilege('authenticated', 'public.coach_casts', 'update')
     or has_table_privilege('authenticated', 'public.coach_cast_sends', 'insert')
     or has_function_privilege('authenticated', 'public.coach_cast_tick()', 'execute')
     or has_function_privilege('authenticated', 'public.coach_cast_deliver(uuid, uuid, text, boolean)', 'execute')
     or has_function_privilege('authenticated', 'public.coach_cast_go(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.coach_cast_save(jsonb)', 'execute') then
    raise exception 'the app can write broadcasts directly or run the clock';
  end if;

  -- now, to everyone: the two active clients, never the paused one, a first name each, said to be to several
  perform pg_temp.as_user(coach);
  j := public.coach_cast_save(jsonb_build_object('body', 'Morning {name}, no class Monday.', 'mode', 'now',
         'everyone', true, 'links', '[]'::jsonb, 'names', jsonb_build_object(la::text, 'Aoife'), 'email', true));
  if (j ->> 'sent')::int <> 2 then raise exception 'now went to % clients, not 2', j ->> 'sent'; end if;
  cid := (j ->> 'id')::uuid;
  select * into m from public.coach_messages x where x.link_id = la order by x.id desc limit 1;
  if m.body <> 'Morning Aoife, no class Monday.' or m.sender <> coach or m.ref ->> 'g' <> '1' or m.ref ->> 'k' <> 'cast'
     or m.ref ->> 'c' <> cid::text or m.ref ? 'a' then
    raise exception 'the message is wrong: % %', m.body, m.ref;
  end if;
  -- a client the app gave no name for is greeted by the name on the link
  select * into m from public.coach_messages x where x.link_id = lc order by x.id desc limit 1;
  if m.body <> 'Morning Cian, no class Monday.' then raise exception 'a client was greeted as %', m.body; end if;
  if pg_temp.msgs(lp) <> 0 then raise exception 'a paused client was sent a broadcast'; end if;
  if (select state from public.coach_casts where id = cid) <> 'done' then raise exception 'a sent broadcast is not done'; end if;
  -- email is not switched on in a fresh database: each send says so, and nothing failed because of it
  if exists (select 1 from public.coach_cast_sends where cast_id = cid and email <> 'email_off') then
    raise exception 'the email copy was not refused cleanly: %',
      (select array_agg(email) from public.coach_cast_sends where cast_id = cid);
  end if;
  -- sending it again by hand at the same occasion does nothing
  if public.coach_cast_deliver(cid, la, 'once', true) then raise exception 'a broadcast went twice'; end if;

  -- one chosen client: not said to be to several; another coach's link is dropped from the list
  j := public.coach_cast_save(jsonb_build_object('body', 'Just you', 'mode', 'now', 'everyone', false,
         'links', jsonb_build_array(la, lo)));
  if (j ->> 'sent')::int <> 1 then raise exception 'one chosen went to %', j ->> 'sent'; end if;
  if (select ref ? 'g' from public.coach_messages where link_id = la order by id desc limit 1) then
    raise exception 'a broadcast to one was marked as to several';
  end if;
  if (select links from public.coach_casts where id = (j ->> 'id')::uuid) <> array[la] then
    raise exception 'another coach''s client was kept on the list';
  end if;

  -- everyone but those left out (archived in the coach's own record)
  j := public.coach_cast_save(jsonb_build_object('body', 'Not Aoife', 'mode', 'now', 'everyone', true, 'links', jsonb_build_array(la)));
  if (j ->> 'sent')::int <> 1 or (select body from public.coach_messages where link_id = la order by id desc limit 1) = 'Not Aoife' then
    raise exception 'a client left out was sent it';
  end if;

  -- another coach sees none of it and cannot change it
  perform pg_temp.as_user(other);
  set local role authenticated;
  if exists (select 1 from public.coach_casts) or exists (select 1 from public.coach_cast_sends) then
    raise exception 'another coach can read the broadcasts';
  end if;
  reset role;
  begin
    perform public.coach_cast_state(cid, 'stopped');
    raise exception 'another coach changed a broadcast';
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
end;
$$;

do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000ca5c1';
  la uuid := '50000000-0000-0000-0000-000000000001';
  lc uuid := '50000000-0000-0000-0000-000000000002';
  j jsonb;
  cid uuid;
  wk uuid;
  s timestamp;
  before integer;
begin
  perform pg_temp.as_user(coach);
  -- later: the time must be ahead, within three months; taken back before it goes, it never goes
  begin
    perform public.coach_cast_save(jsonb_build_object('body', 'x', 'mode', 'later', 'everyone', true, 'send_at', now()));
    raise exception 'a time already gone was taken';
  exception when others then
    if sqlerrm <> 'bad_time' then raise; end if;
  end;
  j := public.coach_cast_save(jsonb_build_object('body', 'Later {name}', 'mode', 'later', 'everyone', true,
         'send_at', now() + interval '1 hour'));
  cid := (j ->> 'id')::uuid;
  if public.coach_cast_state(cid, 'cancelled') <> 'cancelled' then raise exception 'a waiting broadcast was not taken back'; end if;
  update public.coach_casts set send_at = now() - interval '1 minute' where id = cid;
  before := pg_temp.msgs(la);
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before then raise exception 'a broadcast taken back still went'; end if;
  begin
    perform public.coach_cast_delete(cid);
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;

  -- one whose time has come goes on the clock, once however often it looks
  j := public.coach_cast_save(jsonb_build_object('body', 'Due {name}', 'mode', 'later', 'everyone', true,
         'send_at', now() + interval '1 hour'));
  cid := (j ->> 'id')::uuid;
  update public.coach_casts set send_at = now() - interval '1 minute' where id = cid;
  before := pg_temp.msgs(la);
  perform public.coach_cast_tick();
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before + 1 then raise exception 'a broadcast due went % times', pg_temp.msgs(la) - before; end if;
  if public.coach_cast_state(cid, 'cancelled') <> 'done' then raise exception 'a sent broadcast could be taken back'; end if;
  perform public.coach_cast_delete(cid);
  if exists (select 1 from public.coach_casts where id = cid) then raise exception 'it could not be taken off the log'; end if;
  if (select body from public.coach_messages where link_id = la order by id desc limit 1) <> 'Due Aoife' then
    raise exception 'taking it off the log took the message';
  end if;

  -- weekly, in each client's own time: Aoife's minute has just gone in Dublin
  s := date_trunc('minute', now() at time zone 'Europe/Dublin') - interval '1 minute';
  j := public.coach_cast_save(jsonb_build_object('body', 'Weekly {name}', 'mode', 'week', 'everyone', true,
         'wd', extract(isodow from s)::int - 1, 'tm', to_char(s, 'HH24:MI')));
  wk := (j ->> 'id')::uuid;
  -- a broadcast started now does not go for a time already gone this week
  before := pg_temp.msgs(la);
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before then raise exception 'a weekly one went for a time before it started'; end if;
  update public.coach_casts set starts_at = now() - interval '1 day' where id = wk;
  perform public.coach_cast_tick();
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before + 1 then raise exception 'the weekly one went % times to Aoife', pg_temp.msgs(la) - before; end if;
  if (select ref ->> 'a' from public.coach_messages where link_id = la order by id desc limit 1) <> '1' then
    raise exception 'a weekly one is not marked as scheduled';
  end if;
  if not exists (select 1 from public.coach_cast_sends where cast_id = wk and link_id = la and occ = (s::date)::text) then
    raise exception 'the occasion is not the client''s own date';
  end if;

  -- quiet hours: a weekly one waits; a new week's occasion inside them does not go
  delete from public.coach_cast_sends where cast_id = wk;
  update public.coach_links set quiet_from = extract(hour from now() at time zone 'Europe/Dublin')::int,
                                quiet_to = (extract(hour from now() at time zone 'Europe/Dublin')::int + 1) % 24
    where id = la;
  before := pg_temp.msgs(la);
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before then raise exception 'a weekly one went in quiet hours'; end if;
  update public.coach_links set quiet_from = 0, quiet_to = 0 where id = la;

  -- skipped, paused and stopped weeks send nothing
  perform public.coach_cast_skip(wk, s::date);
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before then raise exception 'a skipped week went'; end if;
  perform public.coach_cast_skip(wk, null);
  if public.coach_cast_state(wk, 'paused') <> 'paused' then raise exception 'it did not pause'; end if;
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before then raise exception 'a paused weekly one went'; end if;
  perform public.coach_cast_state(wk, 'live');
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before + 1 then raise exception 'starting it again did not send this week'; end if;
  -- stopped by mistake, it can be taken back for ten minutes, and not after
  if public.coach_cast_state(wk, 'stopped') <> 'stopped' or public.coach_cast_state(wk, 'live') <> 'live' then
    raise exception 'a weekly one stopped by mistake could not be taken back';
  end if;
  perform public.coach_cast_state(wk, 'stopped');
  update public.coach_casts set updated_at = now() - interval '11 minutes' where id = wk;
  if public.coach_cast_state(wk, 'live') <> 'stopped' then
    raise exception 'a weekly one stopped long ago came back';
  end if;

  -- who a weekly one reaches is kept up to date by the app
  j := public.coach_cast_save(jsonb_build_object('body', 'Tagged', 'mode', 'week', 'everyone', false,
         'links', jsonb_build_array(la), 'wd', 0, 'tm', '07:00'));
  if public.coach_cast_auds(jsonb_build_array(jsonb_build_object('id', j ->> 'id', 'everyone', false,
       'links', jsonb_build_array(la, lc)))) <> 1 then
    raise exception 'the audience was not refreshed';
  end if;
  if (select cardinality(links) from public.coach_casts where id = (j ->> 'id')::uuid) <> 2 then
    raise exception 'the audience refreshed wrongly';
  end if;
end;
$$;

-- the outbox: a message written for later reaches the conversation on the clock, with nobody opening Ember
do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000ca5c1';
  la uuid := '50000000-0000-0000-0000-000000000001';
  lp uuid := '50000000-0000-0000-0000-000000000003';
  before integer := pg_temp.msgs(la);
begin
  insert into public.coach_outbox (link_id, sender, body, send_at, ref) values
    (la, coach, 'From the outbox', now() - interval '2 minutes', '{"k": "cast", "g": 1}'),
    (lp, coach, 'Paused link', now() - interval '2 minutes', null),
    (la, coach, 'Not yet', now() + interval '1 hour', null);
  perform public.coach_cast_tick();
  if pg_temp.msgs(la) <> before + 1
     or (select body from public.coach_messages where link_id = la order by id desc limit 1) <> 'From the outbox' then
    raise exception 'the outbox was not delivered on time';
  end if;
  if pg_temp.msgs(lp) <> 0 or (select count(*) from public.coach_outbox) <> 2 then
    raise exception 'the outbox delivered to a paused link or early';
  end if;
end;
$$;

-- the copy by email: only to a client who agreed, through the one way in
do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000ca5c1';
  aoife uuid := '00000000-0000-0000-0000-0000000ca5c2';
  la uuid := '50000000-0000-0000-0000-000000000001';
  lc uuid := '50000000-0000-0000-0000-000000000002';
  j jsonb;
  q public.email_queue;
begin
  update public.email_state set ready = true, shared = 'coach.test.invalid';
  insert into public.email_senders (coach_id, from_name, reply_to, reply_ok, biz, addr)
    values (coach, 'Dara Coach', 'dara@studio.test', true, 'Dara Coaching', '1 Main Street');
  update public.ember_settings set value = 'true'::jsonb where key = 'email_marketing';
  perform pg_temp.as_user(aoife);
  perform public.coach_news_set(true);
  perform pg_temp.as_user(coach);
  j := public.coach_cast_save(jsonb_build_object('body', 'News {name}', 'mode', 'now', 'everyone', true, 'email', true,
         'names', jsonb_build_object(la::text, 'Aoife')));
  if (j ->> 'emailed')::int <> 1 then raise exception 'emailed % not 1', j ->> 'emailed'; end if;
  if (select email from public.coach_cast_sends where cast_id = (j ->> 'id')::uuid and link_id = lc) <> 'no_consent' then
    raise exception 'a client who had not agreed was not refused';
  end if;
  select * into q from public.email_queue x where x.kind = 'coach_news' and x.ws = coach order by x.id desc limit 1;
  if q.to_email <> 'aoife@test.invalid' or q.stream <> 'coach' or q.vars ->> 'body' not like 'News Aoife%'
     or q.vars ->> 'body' not like '%several of Dara''s clients.' then
    raise exception 'the email copy is wrong: % %', q.to_email, q.vars;
  end if;
  -- without the switch on the broadcast, no email
  j := public.coach_cast_save(jsonb_build_object('body', 'No email', 'mode', 'now', 'everyone', true));
  if (j ->> 'emailed')::int <> 0 then raise exception 'an email went with the switch off'; end if;
end;
$$;

-- what the coach's app kept is moved once
do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000ca5c1';
  la uuid := '50000000-0000-0000-0000-000000000001';
  p jsonb;
begin
  perform pg_temp.as_user(coach);
  p := jsonb_build_array(
    jsonb_build_object('legacy', 'old1', 'body', 'Old one', 'at', now() - interval '3 days', 'to', jsonb_build_array(la)),
    jsonb_build_object('legacy', 'old2', 'body', 'Old weekly', 'week', jsonb_build_object('wd', 2, 'tm', '08:00', 'q', now() + interval '2 days'),
                       'everyone', true, 'links', '[]'::jsonb));
  if public.coach_cast_import(p) <> 2 or public.coach_cast_import(p) <> 0 then raise exception 'moving was not once only'; end if;
  if (select starts_at from public.coach_casts where legacy = 'old2') < now() + interval '2 days' then
    raise exception 'a moved weekly one could go again for the week already lined up';
  end if;
  if (select count(*) from public.coach_cast_sends s join public.coach_casts c on c.id = s.cast_id where c.legacy = 'old1') <> 1 then
    raise exception 'the old log lost who it went to';
  end if;
  raise notice 'all checks passed';
end;
$$;

rollback;
