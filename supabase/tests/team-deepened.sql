-- A coaching team, deepened (20270120100000_team_deepened.sql): roles, invitations that run out, the twenty
-- counted over joined coaches, Removed kept, figures by coach without naming anyone, a new client given to one
-- coach, and a client moved from one coach to another only with their yes.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/team-deepened.sql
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
  ('00000000-0000-0000-0000-0000000072a1', 'owner@test.invalid'),
  ('00000000-0000-0000-0000-0000000072a2', 'johnny@test.invalid'),
  ('00000000-0000-0000-0000-0000000072a3', 'liam@test.invalid'),
  ('00000000-0000-0000-0000-0000000072a4', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000072a5', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-0000000072a6', 'niamh@test.invalid'),
  ('00000000-0000-0000-0000-0000000072a7', 'dara@test.invalid');
-- Johnny coaches Aoife, Brian and four more (six clients, so his rates show); Liam coaches nobody yet
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, share, accepted_at) values
  ('10000000-0000-0000-0000-0000000072b1', '00000000-0000-0000-0000-0000000072a2', '00000000-0000-0000-0000-0000000072a4', 'TD1', 'active', 'Johnny', 'Aoife Byrne', '{"food":true,"weight":true,"cycle":1}', now() - interval '30 days'),
  ('10000000-0000-0000-0000-0000000072b2', '00000000-0000-0000-0000-0000000072a2', '00000000-0000-0000-0000-0000000072a5', 'TD2', 'active', 'Johnny', 'Brian Kelly', '{"food":true}', now() - interval '3 days');
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000073' || lpad(i::text, 2, '0'))::uuid, 'c' || i || '@test.invalid'
    from generate_series(1, 4) i;
insert into public.coach_links (coach_id, client_id, code, status, coach_name, client_name, accepted_at)
  select '00000000-0000-0000-0000-0000000072a2', ('00000000-0000-0000-0000-0000000073' || lpad(i::text, 2, '0'))::uuid,
         'TDX' || i, 'active', 'Johnny', 'Client ' || i, now() - interval '60 days'
    from generate_series(1, 4) i;
insert into public.coach_assign (link_id, data) values
  ('10000000-0000-0000-0000-0000000072b1', '{"t":{"k":1900},"cyask":{"at":"2026-12-01"}}');
insert into public.coach_status (link_id, data) values
  ('10000000-0000-0000-0000-0000000072b1', '{"name":"Aoife Byrne","st":{"logged7":6},"cy":{"lv":1,"p":["2026-11-20"]}}');
-- two check-ins: one answered within a day, one waiting three days
insert into public.coach_checkins (link_id, week, kind, answers, feedback, created_at, feedback_at) values
  ('10000000-0000-0000-0000-0000000072b1', current_date - 7, 'checkin', '[{"q":"How was the week?","a":"Good"}]', 'Well done', now() - interval '7 days', now() - interval '6 days 12 hours'),
  ('10000000-0000-0000-0000-0000000072b2', current_date - 3, 'checkin', '[{"q":"How was the week?","a":"Hard"}]', null, now() - interval '3 days', null);
-- a conversation Aoife started, answered an hour later
insert into public.coach_messages (link_id, sender, body, created_at) values
  ('10000000-0000-0000-0000-0000000072b1', '00000000-0000-0000-0000-0000000072a4', 'Quick question', now() - interval '2 days'),
  ('10000000-0000-0000-0000-0000000072b1', '00000000-0000-0000-0000-0000000072a2', 'Go on', now() - interval '2 days' + interval '1 hour');
-- everyone has a device, so notifications can be queued
insert into public.push_subs (user_id, kind, token)
  select u, 'web', 'https://push.test.invalid/' || u from (values
    ('00000000-0000-0000-0000-0000000072a1'::uuid), ('00000000-0000-0000-0000-0000000072a2'::uuid),
    ('00000000-0000-0000-0000-0000000072a3'::uuid), ('00000000-0000-0000-0000-0000000072a4'::uuid)) v(u);

do $$
declare
  owner constant text := '00000000-0000-0000-0000-0000000072a1';
  johnny constant text := '00000000-0000-0000-0000-0000000072a2';
  liam constant text := '00000000-0000-0000-0000-0000000072a3';
  aoife constant text := '00000000-0000-0000-0000-0000000072a4';
  brian constant text := '00000000-0000-0000-0000-0000000072a5';
  niamh constant text := '00000000-0000-0000-0000-0000000072a6';
  dara constant text := '00000000-0000-0000-0000-0000000072a7';
  aoife_link constant uuid := '10000000-0000-0000-0000-0000000072b1';
  brian_link constant uuid := '10000000-0000-0000-0000-0000000072b2';
  team uuid; j jsonb; r jsonb; cj text; cl text; cn text; cd text; mv uuid; nl uuid; n integer; q record; inv record;
begin
  perform pg_temp.as_user(owner);
  team := public.coach_team_make('McCahey Coaching', 'Cillian');
  cj := public.coach_team_invite('Johnny') ->> 'code';
  cl := public.coach_team_invite('Liam', array['coach']) ->> 'code';
  j := public.coach_team_invite('Niamh', array['setter', 'bogus']);
  cn := j ->> 'code';
  if j -> 'roles' <> '["setter"]'::jsonb then raise exception 'unknown roles are dropped: %', j; end if;
  cd := public.coach_team_invite('Dara', array['closer']) ->> 'code';
  if not pg_temp.refused('select public.coach_team_invite('''')', 'not_allowed') then
    raise exception 'an invitation needs a name';
  end if;

  -- an invitation says what it offers, and runs out after 14 days
  perform pg_temp.as_user(niamh);
  j := public.coach_team_peek(cn);
  if j -> 'roles' <> '["setter"]'::jsonb then raise exception 'the code names its roles: %', j; end if;
  update public.coach_team_members set expires_at = now() - interval '1 minute' where code = cd;
  perform pg_temp.as_user(dara);
  if not pg_temp.refused(format('select public.coach_team_join(%L, ''Dara'')', cd), 'expired') then
    raise exception 'an old code no longer works';
  end if;

  perform pg_temp.as_user(johnny);
  perform public.coach_team_join(cj, 'Johnny');
  perform pg_temp.as_user(liam);
  perform public.coach_team_join(cl, 'Liam');
  perform pg_temp.as_user(niamh);
  perform public.coach_team_join(cn, 'Niamh');

  -- one place roles live: the owner holds every role, a setter their own, a stranger none
  if public.team_roles(owner::uuid, owner::uuid) <> array['owner', 'coach', 'setter', 'closer'] then
    raise exception 'the owner holds every role';
  end if;
  if public.team_roles(owner::uuid, niamh::uuid) <> array['setter'] then raise exception 'Niamh is a setter'; end if;
  if cardinality(public.team_roles(owner::uuid, dara::uuid)) <> 0 then raise exception 'Dara never joined'; end if;

  -- a setter sees no client and is no coach in the count of twenty
  perform pg_temp.as_user(niamh);
  j := public.coach_team_mine();
  if j -> 'roles' <> '["setter"]'::jsonb then raise exception 'a member is told their roles: %', j; end if;
  if not pg_temp.refused('select public.coach_team_clients()', 'not_found') then
    raise exception 'a setter lists no client';
  end if;
  if public.coach_team_coaches(team) <> 2 then raise exception 'two coaches, the setter not counted'; end if;

  -- the twenty is counted over joined coaches: fill it and the next coach is refused, a setter is not
  perform pg_temp.as_user(owner);
  insert into auth.users (id, email)
    select ('00000000-0000-0000-0000-0000000074' || lpad(i::text, 2, '0'))::uuid, 'k' || i || '@test.invalid'
      from generate_series(1, 18) i;
  insert into public.coach_team_members (team_id, coach_id, code, name, status, joined_at)
    select team, ('00000000-0000-0000-0000-0000000074' || lpad(i::text, 2, '0'))::uuid, 'FILL' || lpad(i::text, 4, '0'),
           'Coach ' || i, 'active', now()
      from generate_series(1, 18) i;
  if not pg_temp.refused('select public.coach_team_invite(''One more'')', 'too_many') then
    raise exception 'twenty coaches is the most';
  end if;
  perform public.coach_team_invite('Another setter', array['setter']);
  -- a member who coaches is taken out: kept as Removed, and a place is free again
  perform public.coach_team_remove((select id from public.coach_team_members where code = 'FILL0001'));
  if (select status from public.coach_team_members where code = 'FILL0001') <> 'removed'
     or (select removed_at from public.coach_team_members where code = 'FILL0001') is null then
    raise exception 'a removed member is kept as Removed with a date';
  end if;
  perform public.coach_team_invite('One more');
  delete from public.coach_team_members where code like 'FILL%';

  -- roles change: not one's coaching while clients are there
  if not pg_temp.refused(format('select public.coach_team_role(%L, array[''closer''])',
       (select id from public.coach_team_members where coach_id = johnny::uuid)), 'has_clients') then
    raise exception 'coaching is not taken from someone with clients';
  end if;
  perform public.coach_team_role((select id from public.coach_team_members where coach_id = johnny::uuid),
                                 array['coach', 'closer']);
  if public.team_roles(owner::uuid, johnny::uuid) <> array['coach', 'closer'] then raise exception 'Johnny closes too'; end if;
  perform pg_temp.as_user(liam);
  if not pg_temp.refused(format('select public.coach_team_role(%L, array[''coach''])',
       (select id from public.coach_team_members where coach_id = johnny::uuid)), 'not_found') then
    raise exception 'only the owner changes a role';
  end if;

  -- figures by coach: counted, nobody named, rates only from five clients
  perform pg_temp.as_user(owner);
  j := public.coach_team_figures(28);
  r := (select x from jsonb_array_elements(j -> 'coaches') x where x ->> 'coach' = johnny);
  if (r ->> 'clients')::int <> 6 or (r ->> 'new')::int <> 1 or (r ->> 'ck_due')::int <> 2
     or (r ->> 'ck_on_time')::int <> 1 or (r ->> 'ck_late')::int <> 1 or (r ->> 'reply_mins')::int <> 60 then
    raise exception 'Johnny''s figures: %', r;
  end if;
  if j::text like '%Aoife%' or j::text like '%Brian%' then raise exception 'figures name no client'; end if;
  r := (select x from jsonb_array_elements(j -> 'coaches') x where x ->> 'coach' = liam);
  if not (r ->> 'small')::boolean or r -> 'ck_on_time' <> 'null'::jsonb then
    raise exception 'under five clients a rate is left out: %', r;
  end if;
  if not exists (select 1 from jsonb_array_elements(j -> 'coaches') x where (x ->> 'owner')::boolean) then
    raise exception 'the owner coaches too, and has a row';
  end if;
  if exists (select 1 from jsonb_array_elements(j -> 'coaches') x where x ->> 'coach' = niamh) then
    raise exception 'a setter has no coaching figures';
  end if;
  perform pg_temp.as_user(liam);
  j := public.coach_team_figures(7);
  if jsonb_array_length(j -> 'coaches') <> 1 or j -> 'coaches' -> 0 ->> 'coach' <> liam then
    raise exception 'a coach sees only their own figures: %', j;
  end if;

  -- a new client given to Liam by the owner: Liam's invitation, under Liam's name, and Liam is told
  perform pg_temp.as_user(owner);
  select * into inv from public.coach_team_invite_for(liam::uuid, 'Ciara Walsh', 'ciara@test.invalid');
  if (select coach_id::text from public.coach_links where id = inv.id) <> liam
     or (select coach_name from public.coach_links where id = inv.id) <> 'Liam' then
    raise exception 'the invitation is the chosen coach''s own';
  end if;
  if not exists (select 1 from public.push_queue where user_id = liam::uuid and kind = 'team' and key = 'assigned:' || inv.id) then
    raise exception 'the coach is told a client was given to them';
  end if;
  if not pg_temp.refused(format('select * from public.coach_team_invite_for(%L, ''X'')', niamh), 'not_in_team') then
    raise exception 'a client is given only to someone who coaches';
  end if;
  -- whoever opens that invitation is told the team, so they can be asked as they accept
  perform pg_temp.as_user(dara);
  j := public.coach_invite_peek(inv.code);
  if j ->> 'team' <> 'McCahey Coaching' or j ->> 'team_owner' <> 'Cillian' then
    raise exception 'the invitation names the team: %', j;
  end if;

  -- a move the owner cannot start: Aoife has not agreed to the team, so the owner may not name her
  perform pg_temp.as_user(owner);
  if not pg_temp.refused(format('select public.coach_team_move_ask(%L, %L, current_date, ''fit'', '''')', aoife_link, liam), 'not_found') then
    raise exception 'the owner moves only a client who agreed';
  end if;
  -- her own coach asks; Liam takes her on; she agrees and ticks her check-ins
  perform pg_temp.as_user(johnny);
  mv := public.coach_team_move_ask(aoife_link, liam::uuid, current_date, 'capacity', 'Strong on food, needs a push on sleep.');
  if not pg_temp.refused(format('select public.coach_team_move_ask(%L, %L, current_date, ''fit'', '''')', aoife_link, liam), 'move_open') then
    raise exception 'one move at a time for a client';
  end if;
  perform pg_temp.as_user(aoife);
  if public.coach_team_move_for_me() is not null then raise exception 'she is asked only once Liam takes her on'; end if;
  perform pg_temp.as_user(liam);
  j := public.coach_team_moves_mine();
  if j -> 0 ->> 'client' <> 'Aoife Byrne' or j -> 0 -> 'note' <> 'null'::jsonb then
    raise exception 'the new coach sees who, and reads the note only once she agrees: %', j;
  end if;
  perform public.coach_team_move_take(mv, true);
  -- the owner sees a move, without her name
  perform pg_temp.as_user(owner);
  j := public.coach_team_moves_mine();
  if jsonb_array_length(j) <> 1 or j -> 0 -> 'client' <> 'null'::jsonb then
    raise exception 'the owner is not told the name of a client who did not agree: %', j;
  end if;
  perform pg_temp.as_user(aoife);
  j := public.coach_team_move_for_me();
  if j ->> 'to' <> 'Liam' or j ->> 'from' <> 'Johnny' or j ->> 'note' not like 'Strong on food%' then
    raise exception 'she reads who, from whom and the note: %', j;
  end if;
  if public.coach_team_move_answer(mv, true, true) <> 'done' then raise exception 'agreeing on the day moves her'; end if;

  -- after: a new link with Liam, the old one ended as a move, what was set carried over, her check-ins copied
  select id into nl from public.coach_links where client_id = aoife::uuid and status = 'active';
  if (select coach_id::text from public.coach_links where id = nl) <> liam
     or (select moved_from from public.coach_links where id = nl) <> aoife_link then
    raise exception 'she is Liam''s client now';
  end if;
  if (select status || '/' || ended_by from public.coach_links where id = aoife_link) <> 'ended/move' then
    raise exception 'the old link ends as a move';
  end if;
  if (select data -> 't' ->> 'k' from public.coach_assign where link_id = nl) <> '1900' then
    raise exception 'what was set for her carries over';
  end if;
  -- a cycle she shares with Johnny is never passed on: not the level, not the copy, not his question
  if (select share ? 'cycle' from public.coach_links where id = nl)
     or (select data ? 'cy' from public.coach_status where link_id = nl)
     or (select data ? 'cyask' from public.coach_assign where link_id = nl) then
    raise exception 'a move never hands her cycle to the new coach';
  end if;
  if (select share ->> 'weight' from public.coach_links where id = nl) <> 'true' then
    raise exception 'the rest of what she shares carries over';
  end if;
  if (select count(*) from public.coach_checkins where link_id = nl) <> 1
     or (select count(*) from public.coach_checkins where link_id = aoife_link) <> 1 then
    raise exception 'her check-ins are copied, and Johnny keeps his';
  end if;
  if exists (select 1 from public.coach_messages where link_id = nl) then
    raise exception 'the old conversation stays with the old coach';
  end if;
  if (select why from public.coach_former where link_id = aoife_link) <> 'move' then
    raise exception 'Johnny''s record says she moved';
  end if;
  if exists (select 1 from public.push_queue where key = 'gone:' || aoife_link) then
    raise exception 'a move is not told as the client ending it';
  end if;
  -- Johnny no longer reads her; Liam does
  perform pg_temp.as_user(johnny);
  set local role authenticated;
  select count(*) into n from public.coach_links where id = nl;
  reset role;
  if n <> 0 then raise exception 'the old coach does not see the new link'; end if;

  -- a move to a later day waits for its day; and one turned down by the client changes nothing
  perform pg_temp.as_user(johnny);
  mv := public.coach_team_move_ask(brian_link, liam::uuid, current_date + 3, 'fit', '');
  perform pg_temp.as_user(liam);
  perform public.coach_team_move_take(mv, true);
  perform pg_temp.as_user(brian);
  if public.coach_team_move_answer(mv, true, false) <> 'agreed' then raise exception 'a later day waits'; end if;
  if (select status from public.coach_links where id = brian_link) <> 'active' then raise exception 'nothing moves before the day'; end if;
  -- he can take an agreed move back before its day
  if public.coach_team_move_answer(mv, false) <> 'declined' then raise exception 'an agreed move can be taken back'; end if;
  if (select state from public.coach_team_moves where id = mv) <> 'declined' then raise exception 'taken back'; end if;
  perform pg_temp.as_user(johnny);
  mv := public.coach_team_move_ask(brian_link, liam::uuid, current_date + 3, 'fit', '');
  perform pg_temp.as_user(liam);
  perform public.coach_team_move_take(mv, true);
  perform pg_temp.as_user(brian);
  perform public.coach_team_move_answer(mv, true, false);
  -- he stops sharing before the day: the move goes ahead and he is still not sharing with Liam
  update public.coach_links set status = 'paused', paused_at = now() where id = brian_link;
  update public.coach_team_moves set on_day = current_date where id = mv;
  if public.coach_team_move_tick() <> 1 then raise exception 'the clock moves him on his day'; end if;
  if (select count(*) from public.coach_checkins c join public.coach_links l on l.id = c.link_id
       where l.client_id = brian::uuid and l.status in ('active', 'paused')) <> 0 then
    raise exception 'check-ins go across only when ticked';
  end if;
  if (select status from public.coach_links where client_id = brian::uuid and moved_from = brian_link) <> 'paused' then
    raise exception 'a link he paused stays paused with the new coach';
  end if;

  -- a no from the new coach, and a no from the client
  perform pg_temp.as_user(liam);
  mv := public.coach_team_move_ask(nl, johnny::uuid, current_date, 'other', '');
  perform pg_temp.as_user(johnny);
  if public.coach_team_move_take(mv, false) <> 'declined' then raise exception 'the new coach can say no'; end if;
  perform pg_temp.as_user(liam);
  mv := public.coach_team_move_ask(nl, johnny::uuid, current_date, 'other', '');
  perform pg_temp.as_user(johnny);
  perform public.coach_team_move_take(mv, true);
  perform pg_temp.as_user(aoife);
  if public.coach_team_move_answer(mv, false) <> 'declined' then raise exception 'she can say not now'; end if;
  if (select coach_id::text from public.coach_links where id = nl) <> liam or
     (select status from public.coach_links where id = nl) <> 'active' then
    raise exception 'nothing moved';
  end if;

  -- a member leaving is kept as Removed, and their part in a move under way is taken back
  perform pg_temp.as_user(liam);
  mv := public.coach_team_move_ask(nl, johnny::uuid, current_date + 5, 'other', '');
  perform pg_temp.as_user(johnny);
  perform public.coach_team_leave();
  if (select state from public.coach_team_moves where id = mv) <> 'cancelled' then
    raise exception 'a move to someone who left is called off';
  end if;
  if (select status || '/' || gone_by from public.coach_team_members where coach_id = johnny::uuid) <> 'removed/self' then
    raise exception 'leaving keeps the row as Removed';
  end if;
  perform pg_temp.as_user(owner);
  if not exists (select 1 from jsonb_array_elements(public.coach_team_mine() -> 'members') x
                  where x ->> 'coach' = johnny and x ->> 'status' = 'removed') then
    raise exception 'the owner still sees who was in the team';
  end if;
end;
$$;
select 'all checks passed' as result;
rollback;
