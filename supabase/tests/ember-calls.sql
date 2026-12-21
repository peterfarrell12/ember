-- Ember Call: who can open a call, the messages between the two browsers, the two yeses, leaving, and the
-- words a coach keeps. Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/ember-calls.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.as_nobody() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true),
         set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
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
  ('00000000-0000-0000-0000-0000000007a1', 'coach@ecall.invalid'),
  ('00000000-0000-0000-0000-0000000007a2', 'client@ecall.invalid'),
  ('00000000-0000-0000-0000-0000000007a3', 'stranger@ecall.invalid');
insert into public.coach_pages (coach_id, slug, name) values ('00000000-0000-0000-0000-0000000007a1', 'coach-ecall-test', 'Coach Una');
insert into public.coach_leads (id, ws, first, last) values
  ('00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007a1', 'Lorcan', 'Secretname');
-- a Sales call in ten minutes, with the key of the lead's own page, and one in a week
insert into public.coach_calls (id, lead_id, ws, starts_at, mins, key_hash) values
  ('00000000-0000-0000-0000-0000000007c1', '00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007a1',
   now() + interval '10 minutes', 30, encode(sha256(convert_to('lead-key-aaaaaaaaaaaaaaaaaaaaaaaa', 'UTF8')), 'hex')),
  ('00000000-0000-0000-0000-0000000007c2', '00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007a1',
   now() + interval '7 days', 30, encode(sha256(convert_to('lead-key-bbbbbbbbbbbbbbbbbbbbbbbb', 'UTF8')), 'hex'));
insert into public.coach_links (id, coach_id, client_id, code, coach_name, client_name, status) values
  ('00000000-0000-0000-0000-0000000007d1', '00000000-0000-0000-0000-0000000007a1', '00000000-0000-0000-0000-0000000007a2',
   'ECALLT01', 'Una Coach', 'Cara Client', 'active');
insert into public.coach_slots (id, coach_id, starts_at, mins, link_id, booked_at) values
  ('00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-0000000007a1', now() + interval '5 minutes', 30,
   '00000000-0000-0000-0000-0000000007d1', now());

do $$
declare
  u_coach constant text := '00000000-0000-0000-0000-0000000007a1';
  u_client constant text := '00000000-0000-0000-0000-0000000007a2';
  u_str constant text := '00000000-0000-0000-0000-0000000007a3';
  lkey constant text := 'lead-key-aaaaaaaaaaaaaaaaaaaaaaaa';
  r jsonb;
  room uuid;
  croom uuid;
  n bigint;
  w uuid;
begin
  -- ---- a Sales call: the coach opens it, the lead joins with their key ----
  perform pg_temp.as_user(u_str);
  assert pg_temp.refused($q$select public.ember_call_open('sales', '00000000-0000-0000-0000-0000000007c1')$q$, 'not_found'),
    'someone outside the workspace cannot open it';
  perform pg_temp.as_user(u_coach);
  assert pg_temp.refused($q$select public.ember_call_open('sales', '00000000-0000-0000-0000-0000000007c2')$q$, 'too_early'),
    'a call a week out does not open yet';
  r := public.ember_call_open('sales', '00000000-0000-0000-0000-0000000007c1');
  room := (r ->> 'id')::uuid;
  assert r ->> 'side' = 'h' and r ->> 'other' = 'Lorcan', 'the coach is the host and sees the first name: ' || r::text;
  assert r::text not like '%Secretname%', 'never a surname';

  perform pg_temp.as_nobody();
  assert pg_temp.refused($q$select public.ember_call_open('sales', null, 'not-the-key-xxxxxxxxxxxxxxx')$q$, 'not_found'),
    'a wrong key opens nothing';
  assert pg_temp.refused(format('select public.ember_call_take(%L, %L, 0)', room, ''), 'not_found'),
    'no key, no news';
  r := public.ember_call_open('sales', null, lkey);
  assert (r ->> 'id')::uuid = room and r ->> 'side' = 'g' and r ->> 'other' = 'Coach Una', 'the lead joins the same room: ' || r::text;

  -- ---- messages between the browsers: each side reads only the other's ----
  n := public.ember_call_send(room, lkey, 'hello', '{}');
  perform pg_temp.as_user(u_coach);
  r := public.ember_call_take(room, null, 0);
  assert jsonb_array_length(r -> 'sig') = 1 and r #>> '{sig,0,kind}' = 'hello', 'the coach hears the hello';
  assert (r #>> '{here,g}')::boolean, 'and sees the lead is here';
  perform public.ember_call_send(room, null, 'offer', '{"sdp":"v=0"}');
  assert jsonb_array_length(public.ember_call_take(room, null, n) -> 'sig') = 0, 'a side never reads its own';
  assert pg_temp.refused(format('select public.ember_call_send(%L, null, %L, %L)', room, 'chat', '{}'), 'bad_kind'),
    'only the messages a browser needs';
  perform pg_temp.as_nobody();
  r := public.ember_call_take(room, lkey, n);
  assert r #>> '{sig,0,kind}' = 'offer' and r #>> '{sig,0,body,sdp}' = 'v=0', 'the lead gets the offer';

  -- ---- the words: both must say yes, in the current words ----
  perform pg_temp.as_user(u_coach);
  assert pg_temp.refused(format('select public.ember_call_consent(%L, null, true, %L)', room, 'old-words'), 'old_words'),
    'a yes to older words is refused';
  r := public.ember_call_consent(room, null, true, public.ember_call_rec_v());
  assert (r #>> '{rec,h}')::boolean and not (r #>> '{rec,g}')::boolean, 'one yes is not two';
  assert pg_temp.refused(format('select public.ember_call_keep(%L, %L, %L)', room, 'Hello there', 'Call'), 'no_consent'),
    'nothing is kept on one yes';
  perform pg_temp.as_nobody();
  r := public.ember_call_consent(room, lkey, true, public.ember_call_rec_v());
  assert (r #>> '{rec,h}')::boolean and (r #>> '{rec,g}')::boolean, 'both said yes';
  assert pg_temp.refused(format('select public.ember_call_keep(%L, %L, %L)', room, 'x', 'Call'), 'not_found'),
    'the lead cannot keep words';

  -- ---- the lead leaves and can come back; the coach ends it ----
  perform public.ember_call_leave(room, lkey);
  perform pg_temp.as_user(u_coach);
  r := public.ember_call_take(room, null, 0);
  assert not (r #>> '{here,g}')::boolean and not (r ->> 'ended')::boolean, 'leaving is not ending';
  perform public.ember_call_leave(room, null);
  perform pg_temp.as_nobody();
  assert (public.ember_call_take(room, lkey, 0) ->> 'ended')::boolean, 'the coach leaving ends it';
  assert pg_temp.refused(format('select public.ember_call_send(%L, %L, %L, %L)', room, lkey, 'ice', '{}'), 'ended'),
    'nothing more is sent into an ended call';

  -- ---- the coach keeps the words, and the team sees them on the lead ----
  perform pg_temp.as_user(u_coach);
  w := public.ember_call_keep(room, '[0:01] Una: Hello' || chr(10) || '[0:03] Lorcan: Hi', 'Discovery call');
  assert jsonb_array_length(public.ember_call_words_list('00000000-0000-0000-0000-0000000007b1', null)) = 1, 'kept on the lead';
  perform pg_temp.as_user(u_str);
  assert pg_temp.refused($q$select public.ember_call_words_list('00000000-0000-0000-0000-0000000007b1', null)$q$, 'not_found'),
    'nobody else reads them';
  assert pg_temp.refused(format('select public.ember_call_words_drop(%L)', w), 'not_found'), 'nor removes them';
  perform pg_temp.as_user(u_coach);
  r := public.ember_call_open('sales', '00000000-0000-0000-0000-0000000007c1');
  assert not (r ->> 'ended')::boolean and not (r #>> '{rec,h}')::boolean, 'opened again: a fresh start, no yes carried over';

  -- ---- Ember's switch for the lead's pages closes the lead's side at once ----
  update public.ember_settings set value = 'false'::jsonb where key = 'sales_public';
  perform pg_temp.as_nobody();
  assert pg_temp.refused(format('select public.ember_call_take(%L, %L, 0)', room, lkey), 'not_found'), 'switched off';
  update public.ember_settings set value = 'true'::jsonb where key = 'sales_public';

  -- ---- a client's booked call: both signed in ----
  perform pg_temp.as_user(u_str);
  assert pg_temp.refused($q$select public.ember_call_open('client', '00000000-0000-0000-0000-0000000007e1')$q$, 'not_found'),
    'only the two of them';
  perform pg_temp.as_user(u_client);
  r := public.ember_call_open('client', '00000000-0000-0000-0000-0000000007e1');
  croom := (r ->> 'id')::uuid;
  assert r ->> 'side' = 'g' and r ->> 'other' = 'Una Coach', 'the client joins: ' || r::text;
  perform pg_temp.as_user(u_coach);
  r := public.ember_call_open('client', '00000000-0000-0000-0000-0000000007e1');
  assert (r ->> 'id')::uuid = croom and r ->> 'side' = 'h' and r ->> 'other' = 'Cara', 'the same room, first name only';
  perform public.ember_call_consent(croom, null, true, public.ember_call_rec_v());
  perform pg_temp.as_user(u_client);
  perform public.ember_call_consent(croom, null, true, public.ember_call_rec_v());
  perform public.ember_call_consent(croom, null, false, null);
  perform pg_temp.as_user(u_coach);
  assert pg_temp.refused(format('select public.ember_call_keep(%L, %L, %L)', croom, 'x', 'Call'), 'no_consent'),
    'a yes taken back means nothing is kept';
  perform pg_temp.as_user(u_client);
  perform public.ember_call_consent(croom, null, true, public.ember_call_rec_v());
  perform pg_temp.as_user(u_coach);
  w := public.ember_call_keep(croom, 'The words', 'Check-in call');
  assert jsonb_array_length(public.ember_call_words_list(null, u_client::uuid)) = 1, 'the coach sees them on the client';
  perform pg_temp.as_user(u_client);
  assert jsonb_array_length(public.ember_call_words_list(null, null)) = 1, 'the client sees what was kept of their call';
  perform public.ember_call_words_drop(w);
  perform pg_temp.as_user(u_coach);
  assert jsonb_array_length(public.ember_call_words_list(null, u_client::uuid)) = 0, 'and can remove it';

  -- ---- a booked call stays in the client's app until it is over ----
  perform pg_temp.as_user(null);
  insert into public.coach_slots (id, coach_id, starts_at, mins, link_id, booked_at) values
    ('00000000-0000-0000-0000-0000000007e2', u_coach::uuid, now() - interval '10 minutes', 30,
     '00000000-0000-0000-0000-0000000007d1', now()),
    ('00000000-0000-0000-0000-0000000007e3', u_coach::uuid, now() - interval '31 minutes', 30,
     '00000000-0000-0000-0000-0000000007d1', now()),
    ('00000000-0000-0000-0000-0000000007e4', u_coach::uuid, now() - interval '9 minutes', 30, null, null);
  perform pg_temp.as_user(u_client);
  assert exists (select 1 from public.coach_slots_for('00000000-0000-0000-0000-0000000007d1')
                  where id = '00000000-0000-0000-0000-0000000007e2' and mine), 'a call under way is still theirs to join';
  assert not exists (select 1 from public.coach_slots_for('00000000-0000-0000-0000-0000000007d1')
                      where id = '00000000-0000-0000-0000-0000000007e3'), 'one that is over is gone';
  assert not exists (select 1 from public.coach_slots_for('00000000-0000-0000-0000-0000000007d1')
                      where id = '00000000-0000-0000-0000-0000000007e4'), 'an open time that has started cannot be booked';

  -- ---- a paused coaching opens no call ----
  update public.coach_links set status = 'paused' where id = '00000000-0000-0000-0000-0000000007d1';
  assert pg_temp.refused($q$select public.ember_call_open('client', '00000000-0000-0000-0000-0000000007e1')$q$, 'not_active'),
    'paused';

  -- ---- nobody reads the tables ----
  perform pg_temp.as_user(u_coach);
  assert pg_temp.refused('set local role authenticated; select * from public.ember_call_words', 'permission denied'),
    'the table is closed';

  raise notice 'all checks passed';
end;
$$;
set local client_min_messages = notice;
do $$ begin raise notice 'all checks passed'; end $$;
rollback;
