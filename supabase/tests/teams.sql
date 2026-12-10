-- Coaching teams: an owner sees a coach's client only once that client has agreed, sees what the coach sees
-- less the cycle, can write into the conversation, and changes nothing. A coach does not see another coach's
-- clients, and nobody outside the team sees anything.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/teams.sql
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
  ('00000000-0000-0000-0000-0000000071a1', 'owner@test.invalid'),
  ('00000000-0000-0000-0000-0000000071a2', 'johnny@test.invalid'),
  ('00000000-0000-0000-0000-0000000071a3', 'liam@test.invalid'),
  ('00000000-0000-0000-0000-0000000071a4', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000071a5', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-0000000071a6', 'ciara@test.invalid'),
  ('00000000-0000-0000-0000-0000000071a7', 'stranger@test.invalid');
-- Johnny coaches Aoife and Brian; Liam coaches Ciara
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, share, accepted_at) values
  ('10000000-0000-0000-0000-0000000071b1', '00000000-0000-0000-0000-0000000071a2', '00000000-0000-0000-0000-0000000071a4', 'TM1', 'active', 'Johnny', 'Aoife Byrne', '{"food":true,"weight":true,"cycle":2}', now() - interval '30 days'),
  ('10000000-0000-0000-0000-0000000071b2', '00000000-0000-0000-0000-0000000071a2', '00000000-0000-0000-0000-0000000071a5', 'TM2', 'active', 'Johnny', 'Brian', '{"food":true}', now() - interval '20 days'),
  ('10000000-0000-0000-0000-0000000071b3', '00000000-0000-0000-0000-0000000071a3', '00000000-0000-0000-0000-0000000071a6', 'TM3', 'active', 'Liam', 'Ciara', '{"training":true}', now() - interval '10 days');
insert into public.coach_status (link_id, data) values
  ('10000000-0000-0000-0000-0000000071b1', '{"name":"Aoife Byrne","goal":"Reach 62 kg","st":{"logged7":6},"ev":[],"share":{"food":true,"weight":true,"cycle":2},"cy":{"lv":2},"msgs":[{"t":"hi"}],"view":{"profile":{"kg":64}}}'),
  ('10000000-0000-0000-0000-0000000071b2', '{"name":"Brian","st":{"logged7":2},"ev":[]}');
insert into public.coach_weeks (link_id, week, data) values
  ('10000000-0000-0000-0000-0000000071b1', '2026-11-30', '{"kcal":1800}');
insert into public.coach_checkins (link_id, week, kind, answers, feedback) values
  ('10000000-0000-0000-0000-0000000071b1', '2026-11-30', 'checkin', '[{"q":"How was the week?","a":"Good"}]', 'Well done');
insert into public.coach_messages (link_id, sender, body) values
  ('10000000-0000-0000-0000-0000000071b1', '00000000-0000-0000-0000-0000000071a2', 'Morning Aoife'),
  ('10000000-0000-0000-0000-0000000071b1', '00000000-0000-0000-0000-0000000071a4', 'Morning Johnny');
-- Aoife has a device, so a notification can be queued
insert into public.push_subs (user_id, kind, token) values
  ('00000000-0000-0000-0000-0000000071a4', 'web', 'https://push.test.invalid/team-aoife');

do $$
declare
  owner constant text := '00000000-0000-0000-0000-0000000071a1';
  johnny constant text := '00000000-0000-0000-0000-0000000071a2';
  liam constant text := '00000000-0000-0000-0000-0000000071a3';
  aoife constant text := '00000000-0000-0000-0000-0000000071a4';
  brian constant text := '00000000-0000-0000-0000-0000000071a5';
  ciara constant text := '00000000-0000-0000-0000-0000000071a6';
  stranger constant text := '00000000-0000-0000-0000-0000000071a7';
  aoife_link constant text := '10000000-0000-0000-0000-0000000071b1';
  team uuid; j jsonb; c1 text; c2 text; n integer; q record; mid bigint;
begin
  -- the owner makes a team and invites two coaches
  perform pg_temp.as_user(owner);
  team := public.coach_team_make('McCahey Coaching', 'Cillian');
  if not pg_temp.refused('select public.coach_team_make(''Again'', ''Cillian'')', 'has_team') then
    raise exception 'one team for an owner';
  end if;
  c1 := public.coach_team_invite('Johnny') ->> 'code';
  c2 := public.coach_team_invite('Liam') ->> 'code';
  if not pg_temp.refused(format('select public.coach_team_join(%L, ''Me'')', c1), 'own_invite') then
    raise exception 'an owner cannot join their own team as a coach';
  end if;

  -- a coach reads who it is from, and joins
  perform pg_temp.as_user(johnny);
  j := public.coach_team_peek(c1);
  if j ->> 'team' <> 'McCahey Coaching' or j ->> 'owner' <> 'Cillian' or (j ->> 'own')::boolean then
    raise exception 'the invitation should name the team and its owner: %', j;
  end if;
  perform public.coach_team_join(c1, 'Johnny M');
  if not pg_temp.refused(format('select public.coach_team_join(%L, ''Johnny'')', c2), 'in_team') then
    raise exception 'a coach is in one team at a time';
  end if;
  if not pg_temp.refused('select public.coach_team_make(''Mine'', ''Johnny'')', 'in_team') then
    raise exception 'a coach in a team cannot start another';
  end if;
  j := public.coach_team_mine();
  if j ->> 'role' <> 'coach' or (j ->> 'clients')::int <> 2 or (j ->> 'agreed')::int <> 0 or j ? 'members' then
    raise exception 'a coach sees their team and their own two counts: %', j;
  end if;
  -- a coach is not the owner: nothing of the team''s clients
  if not pg_temp.refused('select public.coach_team_clients()', 'not_found') then
    raise exception 'a coach in a team must not list the team''s clients';
  end if;
  perform pg_temp.as_user(liam);
  perform public.coach_team_join(c2, '');

  -- before anyone agrees the owner sees counts, and no client
  perform pg_temp.as_user(owner);
  j := public.coach_team_mine();
  if jsonb_array_length(j -> 'members') <> 2 or (j -> 'members' -> 0 ->> 'clients')::int + (j -> 'members' -> 1 ->> 'clients')::int <> 3 then
    raise exception 'the owner should see two coaches and three clients between them: %', j;
  end if;
  if jsonb_array_length(public.coach_team_clients()) <> 0 then raise exception 'nobody has agreed yet'; end if;
  if not pg_temp.refused(format('select public.coach_team_client(%L)', aoife_link), 'not_found') then
    raise exception 'a client who has not agreed cannot be opened';
  end if;
  if not pg_temp.refused(format('select public.coach_team_messages(%L)', aoife_link), 'not_found') then
    raise exception 'nor their conversation read';
  end if;
  if not pg_temp.refused(format('select public.coach_team_send(%L, ''Hello'')', aoife_link), 'not_found') then
    raise exception 'nor written to';
  end if;

  -- the client is told about the team, and switches it on
  perform pg_temp.as_user(aoife);
  j := public.coach_team_for_me();
  if j ->> 'name' <> 'McCahey Coaching' or j ->> 'owner_name' <> 'Cillian' or (j ->> 'ok')::boolean then
    raise exception 'the client should see the team, not yet agreed: %', j;
  end if;
  perform public.coach_team_agree(true);
  if not (public.coach_team_for_me() ->> 'ok')::boolean then raise exception 'agreeing should stick'; end if;

  -- now the owner sees her, and only her
  perform pg_temp.as_user(owner);
  j := public.coach_team_clients();
  if jsonb_array_length(j) <> 1 or j -> 0 ->> 'name' <> 'Aoife Byrne' or j -> 0 ->> 'coach' <> johnny then
    raise exception 'the owner should see Aoife under Johnny: %', j;
  end if;
  if (j -> 0 -> 'share') ? 'cycle' then raise exception 'the owner is not told a cycle is shared'; end if;
  j := public.coach_team_client(aoife_link::uuid);
  if (j -> 'data') ? 'cy' or (j -> 'data' -> 'share') ? 'cycle' or (j -> 'share') ? 'cycle' or (j -> 'data') ? 'msgs' then
    raise exception 'the cycle never reaches the owner: %', j;
  end if;
  if j -> 'data' -> 'view' -> 'profile' ->> 'kg' <> '64' or jsonb_array_length(j -> 'weeks') <> 1
     or j -> 'checkins' -> 0 ->> 'feedback' <> 'Well done' then
    raise exception 'the owner reads the shared copy, the weeks and the check-ins: %', j;
  end if;
  if not pg_temp.refused('select public.coach_team_client(''10000000-0000-0000-0000-0000000071b2'')', 'not_found') then
    raise exception 'Brian has not agreed';
  end if;
  -- the tables themselves stay shut to the owner
  set local role authenticated;
  select count(*) into n from public.coach_status;
  if n <> 0 then raise exception 'the owner must not read coach_status directly, got %', n; end if;
  select count(*) into n from public.coach_links;
  if n <> 0 then raise exception 'nor coach_links, got %', n; end if;
  reset role;

  -- the owner reads the conversation and writes into it, as the owner
  j := public.coach_team_messages(aoife_link::uuid);
  if jsonb_array_length(j) <> 2 or j -> 0 ->> 'by' <> 'coach' or j -> 1 ->> 'by' <> 'client' then
    raise exception 'the conversation, with who wrote each: %', j;
  end if;
  mid := public.coach_team_send(aoife_link::uuid, 'Great week, Aoife');
  select * into q from public.push_queue where key = 'msg:' || mid;
  if q.user_id::text <> aoife or q.title <> 'Cillian' then
    raise exception 'the client is told under the owner''s name: %', row_to_json(q);
  end if;
  -- the two people on the link both read it
  perform pg_temp.as_user(johnny);
  set local role authenticated;
  select count(*) into n from public.coach_messages where link_id = aoife_link::uuid and sender::text = owner;
  reset role;
  if n <> 1 then raise exception 'the coach should read what the owner wrote to their client'; end if;
  -- the owner still sets nothing for the client
  perform pg_temp.as_user(owner);
  if not pg_temp.refused(format('select public.coach_assign_put(%L, ''t'', ''{}'')', aoife_link), 'not_found') then
    raise exception 'the owner must not set anything for a coach''s client';
  end if;

  -- another coach in the team, and a stranger, see nothing
  perform pg_temp.as_user(liam);
  if not pg_temp.refused(format('select public.coach_team_client(%L)', aoife_link), 'not_found') then
    raise exception 'a coach does not see another coach''s client';
  end if;
  perform pg_temp.as_user(stranger);
  if not pg_temp.refused(format('select public.coach_team_messages(%L)', aoife_link), 'not_found') then
    raise exception 'a stranger sees nothing';
  end if;
  if public.coach_team_mine() is not null then raise exception 'a stranger has no team'; end if;

  -- she stops sharing with her coach: the owner loses her at once; sharing again brings her back
  perform pg_temp.as_user(aoife);
  perform public.coach_link_update(aoife_link::uuid, 'pause');
  perform pg_temp.as_user(owner);
  if jsonb_array_length(public.coach_team_clients()) <> 0 then raise exception 'stopping sharing stops it for the owner'; end if;
  perform pg_temp.as_user(aoife);
  perform public.coach_link_update(aoife_link::uuid, 'resume');
  -- she switches the team off
  perform public.coach_team_agree(false);
  perform pg_temp.as_user(owner);
  if jsonb_array_length(public.coach_team_clients()) <> 0 then raise exception 'switching it off takes her away'; end if;
  perform pg_temp.as_user(aoife);
  perform public.coach_team_agree(true);

  -- her coach leaves the team: her agreement goes with him, and she is no longer told of a team
  perform pg_temp.as_user(johnny);
  perform public.coach_team_leave();
  perform pg_temp.as_user(owner);
  if jsonb_array_length(public.coach_team_clients()) <> 0 then raise exception 'a coach who left takes their clients'; end if;
  if exists (select 1 from public.coach_links where id = aoife_link::uuid and team_ok is not null) then
    raise exception 'the agreement should be cleared when the coach leaves';
  end if;
  perform pg_temp.as_user(aoife);
  if public.coach_team_for_me() is not null then raise exception 'no team to tell her about now'; end if;

  -- the owner closes the team
  perform pg_temp.as_user(ciara);
  perform public.coach_team_agree(true);
  perform pg_temp.as_user(owner);
  if jsonb_array_length(public.coach_team_clients()) <> 1 then raise exception 'Ciara agreed'; end if;
  perform public.coach_team_drop();
  if exists (select 1 from public.coach_team_members) or exists (select 1 from public.coach_links where team_ok is not null) then
    raise exception 'closing the team clears its coaches and every agreement';
  end if;
end;
$$;
select 'all checks passed' as result;
rollback;
