-- Ask Ember AI: a coach's memory (read, saved, deleted and forgotten only by its owner, and only through its
-- functions), what Ember AI may be told about one lead (never a surname, an email, a phone number or money;
-- never a lead the caller may not see), and who only holds a seat.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/ask-ai.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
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
  ('00000000-0000-0000-0000-0000000041a1', 'owner@ask.invalid'),
  ('00000000-0000-0000-0000-0000000041a2', 'setter@ask.invalid'),
  ('00000000-0000-0000-0000-0000000041a3', 'setter2@ask.invalid'),
  ('00000000-0000-0000-0000-0000000041a4', 'stranger@ask.invalid'),
  ('00000000-0000-0000-0000-0000000041a5', 'coachseat@ask.invalid'),
  ('00000000-0000-0000-0000-0000000041a6', 'client@ask.invalid');
-- the owner's team (roles live with the team since the team was deepened)
insert into public.coach_teams (id, owner_id, name, owner_name) values
  ('00000000-0000-0000-0000-0000000041b0', '00000000-0000-0000-0000-0000000041a1', 'Ask test', 'Owner');
insert into public.coach_team_members (team_id, coach_id, code, name, roles, status, joined_at) values
  ('00000000-0000-0000-0000-0000000041b0', '00000000-0000-0000-0000-0000000041a2', 'ASKT0001', 'Sam Setter', array['setter'], 'active', now()),
  ('00000000-0000-0000-0000-0000000041b0', '00000000-0000-0000-0000-0000000041a3', 'ASKT0002', 'Second Setter', array['setter', 'closer'], 'active', now()),
  ('00000000-0000-0000-0000-0000000041b0', '00000000-0000-0000-0000-0000000041a5', 'ASKT0003', 'Coach With Seat', array['closer'], 'active', now());
-- the fifth person is a coach in their own right, with a client
insert into public.coach_links (coach_id, client_id, code, status, coach_name)
  values ('00000000-0000-0000-0000-0000000041a5', '00000000-0000-0000-0000-0000000041a6', 'ASKLNK01', 'active', 'Coach');

do $$
declare
  u_owner constant text := '00000000-0000-0000-0000-0000000041a1';
  u_setter constant text := '00000000-0000-0000-0000-0000000041a2';
  u_setter2 constant text := '00000000-0000-0000-0000-0000000041a3';
  u_stranger constant text := '00000000-0000-0000-0000-0000000041a4';
  u_coachseat constant text := '00000000-0000-0000-0000-0000000041a5';
  r jsonb;
  a uuid;
  b uuid;
  m uuid;
  n integer;
begin
  -- ---- memory ----
  perform pg_temp.as_user(u_owner);
  assert public.ai_memory_list() = '[]'::jsonb, 'nothing saved to begin with';
  m := public.ai_memory_save('{"kind":"fact","head":"price","t":"From 199 euro a month"}');
  assert public.ai_memory_save('{"kind":"fact","head":"price","t":"From 249 euro a month"}') = m, 'a fixed heading holds one line';
  perform public.ai_memory_save('{"kind":"fact","head":"nonsense","t":"  I coach   busy parents  "}');
  perform public.ai_memory_save('{"kind":"avoid","head":"price","t":"journey"}');
  assert public.ai_memory_save('{"kind":"avoid","t":"Journey"}') is not null, 'the same word again is the same line';
  r := public.ai_memory_list();
  assert jsonb_array_length(r) = 3, 'three lines: ' || r::text;
  assert r @> '[{"kind":"fact","head":"price","t":"From 249 euro a month"}]', 'the price was replaced';
  assert r @> '[{"kind":"fact","head":"free","t":"I coach busy parents"}]', 'an unknown heading is a free line, tidied';
  assert r @> '[{"kind":"avoid","head":"","t":"journey"}]', 'a word to avoid has no heading';
  assert pg_temp.refused($q$select public.ai_memory_save('{"kind":"voice","t":"x"}')$q$, 'bad_kind'), 'the reserved kinds cannot be written yet';
  assert pg_temp.refused($q$select public.ai_memory_save('{"kind":"fact","t":"   "}')$q$, 'empty'), 'nothing is not saved';
  for n in 1..10 loop perform public.ai_memory_save(jsonb_build_object('kind', 'fact', 't', 'Free fact ' || n)); end loop;
  assert pg_temp.refused($q$select public.ai_memory_save('{"kind":"fact","t":"one too many"}')$q$, 'full'), 'twelve facts at most';
  assert public.ai_memory_save('{"kind":"fact","head":"price","t":"From 299"}') = m, 'a full list still takes a change to a heading';

  -- nobody reads the table, and nobody reads or removes another's lines
  set local role authenticated;
  assert pg_temp.refused('select count(*) from public.coach_ai_memory', 'permission denied'), 'the table is closed';
  assert pg_temp.refused($q$select public.ai_memory_of('00000000-0000-0000-0000-0000000041a1')$q$, 'permission denied'), 'the server`s reader is the server`s';
  reset role;
  perform pg_temp.as_user(u_setter);
  assert public.ai_memory_list() = '[]'::jsonb, 'someone in a seat does not read the owner`s memory';
  perform public.ai_memory_delete(m);
  assert public.ai_memory_forget() = 0, 'and forgets nothing of theirs';
  perform pg_temp.as_user(u_owner);
  assert jsonb_array_length(public.ai_memory_list()) = 13, 'all still there';
  assert jsonb_array_length(public.ai_memory_of(u_owner::uuid)) = 13, 'the server is given the same lines';
  perform public.ai_memory_delete(m);
  assert jsonb_array_length(public.ai_memory_list()) = 12, 'one deleted';
  -- a reserved line, as the content work will write them, goes with Forget everything and is never listed
  insert into public.coach_ai_memory (owner, kind, t) values (u_owner::uuid, 'voice', 'Short and direct');
  assert jsonb_array_length(public.ai_memory_list()) = 12, 'a reserved kind is not listed';
  assert public.ai_memory_forget() = 13, 'forget everything takes every line';
  assert (select count(*) from public.coach_ai_memory where owner = u_owner::uuid) = 0, 'nothing left';

  -- ---- one lead for Ember AI ----
  a := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Aoife Mary","last":"Brennan","email":"aoife@example.com","phone":"0871234567","ig":"aoife.b","src":"ig","value":1200}') ->> 'id')::uuid;
  perform public.sales_lead_assign(a, u_setter::uuid, null);
  perform public.sales_lead_log(a, 'note', '{"t":"Asked about price. Aoife Brennan said she would think about it."}');
  perform public.sales_lead_log(a, 'talk', '{"t":"I want to be stronger before my wedding. Thanks, Aoife BRENNAN","dir":"them","ch":"ig"}');
  perform public.sales_lead_log(a, 'talk', '{"t":"Our own reply to her","dir":"us","ch":"ig"}');
  insert into public.coach_calls (lead_id, ws, starts_at, outcome, result) values (a, u_owner::uuid, now() - interval '2 days', 'showed', 'follow_up');
  insert into public.coach_calls (lead_id, ws, starts_at, outcome) values (a, u_owner::uuid, now() - interval '9 days', 'no_show');
  insert into public.coach_lead_events (lead_id, ws, by, kind, body) values (a, u_owner::uuid, null, 'enquiry', '{"t":"Do you take beginners on your page offer"}');
  b := (public.sales_lead_save(u_owner::uuid, null, '{"first":"Brian","last":"Li","email":"brian@example.com"}') ->> 'id')::uuid;
  perform public.sales_lead_assign(b, u_setter2::uuid, null);

  r := public.sales_lead_for_ai(a);
  assert r ->> 'first' = 'Aoife', 'first name only: ' || (r ->> 'first');
  assert r ->> 'ws' = u_owner, 'the workspace, for its memory';
  assert coalesce(r ->> 'stage', '') <> '' and (r ->> 'days')::integer = 0, 'stage by its name, and the days in it';
  assert r ->> 'src' = 'ig', 'where they came from';
  assert r ->> 'wrote' like '%stronger before my wedding%', 'what they wrote';
  assert r ->> 'wrote' not like '%Our own reply%', 'not what the coach said';
  assert r ->> 'wrote' like '%take beginners%', 'an enquiry from their page is what they wrote too';
  assert jsonb_array_length(r -> 'notes') = 1 and r #>> '{notes,0,t}' like 'Asked about price%', 'the dated notes';
  assert r #>> '{calls,0,outcome}' = 'no show' and r #>> '{calls,1,outcome}' = 'showed, follow up', 'call outcomes, oldest first: ' || (r -> 'calls')::text;
  assert r::text !~* 'brennan', 'never the surname, even where it was written: ' || r::text;
  assert r::text !~* 'aoife@example|0871234567|aoife\.b|1200', 'never the email, phone, handle or value';
  assert not (r ?| array['last', 'email', 'phone', 'ig', 'value', 'handle', 'contact']), 'and no such key';

  -- the wall round a lead holds
  perform pg_temp.as_user(u_setter);
  assert public.sales_lead_for_ai(a) ->> 'first' = 'Aoife', 'a setter is answered about their own lead';
  assert pg_temp.refused(format('select public.sales_lead_for_ai(%L)', b), 'not_found'), 'and not about another setter`s';
  perform pg_temp.as_user(u_stranger);
  assert pg_temp.refused(format('select public.sales_lead_for_ai(%L)', a), 'not_found'), 'a stranger finds nothing';
  assert pg_temp.refused($q$select public.sales_lead_for_ai('00000000-0000-0000-0000-000000000000')$q$, 'not_found'), 'nor a lead that is not there';

  -- ---- who only holds a seat ----
  assert public.ai_seat_of(u_owner::uuid) is null, 'an owner holds no seat';
  assert public.ai_seat_of(u_setter::uuid) = 'setter', 'a setter';
  assert public.ai_seat_of(u_setter2::uuid) = 'both', 'a setter who also closes';
  assert public.ai_seat_of(u_coachseat::uuid) is null, 'a coach with clients of their own keeps their own desk';
  assert public.ai_seat_of(u_stranger::uuid) is null, 'nobody else';
  assert public.ai_desk_of(u_setter::uuid) = 40, 'a seat`s allowance is the seat`s';
  update public.coach_team_members set status = 'removed', removed_at = now(), gone_by = 'owner' where coach_id = u_setter::uuid;
  assert public.ai_seat_of(u_setter::uuid) is null, 'a seat taken away is no seat';
  set local role authenticated;
  assert pg_temp.refused(format('select public.ai_seat_of(%L)', u_owner), 'permission denied'), 'the app cannot ask who holds a seat';
  reset role;
end $$;
select 'all checks passed' as result;
rollback;
