-- Running a team (20270401100000_team_run.sql): room per coach, away with the coach's own note sent once on
-- the first day, the owner asking a coach to hand over, weekly spot checks of check-in replies from clients
-- who agreed (and never anyone else's), and the team's record of what happened, which never names a client.
-- Runs in one transaction and rolls everything back. Each check raises an exception when it fails, so a clean
-- run prints only "all checks passed".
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
  ('00000000-0000-0000-0000-0000000081a1', 'owner@run.invalid'),
  ('00000000-0000-0000-0000-0000000081a2', 'johnny@run.invalid'),
  ('00000000-0000-0000-0000-0000000081a3', 'liam@run.invalid'),
  ('00000000-0000-0000-0000-0000000081a4', 'aoife@run.invalid'),
  ('00000000-0000-0000-0000-0000000081a5', 'brian@run.invalid'),
  ('00000000-0000-0000-0000-0000000081a6', 'stranger@run.invalid');
-- Johnny coaches Aoife (who will agree to the team) and Brian (who will not)
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, share, accepted_at) values
  ('10000000-0000-0000-0000-0000000081b1', '00000000-0000-0000-0000-0000000081a2', '00000000-0000-0000-0000-0000000081a4', 'TR1', 'active', 'Johnny', 'Aoife Byrne', '{"food":true}', now() - interval '30 days'),
  ('10000000-0000-0000-0000-0000000081b2', '00000000-0000-0000-0000-0000000081a2', '00000000-0000-0000-0000-0000000081a5', 'TR2', 'active', 'Johnny', 'Brian Kelly', '{"food":true}', now() - interval '20 days');
insert into public.coach_checkins (id, link_id, week, kind, answers, feedback, created_at, feedback_at) values
  ('20000000-0000-0000-0000-0000000081c1', '10000000-0000-0000-0000-0000000081b1', current_date - 6, 'checkin', '[{"q":"How was the week?","a":"Good"}]', 'Well done, keep it up', now() - interval '6 days', now() - interval '5 days'),
  ('20000000-0000-0000-0000-0000000081c2', '10000000-0000-0000-0000-0000000081b2', current_date - 6, 'checkin', '[{"q":"How was the week?","a":"Hard"}]', 'Sorry to hear it', now() - interval '6 days', now() - interval '5 days'),
  ('20000000-0000-0000-0000-0000000081c3', '10000000-0000-0000-0000-0000000081b1', current_date - 13, 'checkin', '[{"q":"How was the week?","a":"Fine"}]', null, now() - interval '13 days', null);

do $$
declare
  owner constant text := '00000000-0000-0000-0000-0000000081a1';
  johnny constant text := '00000000-0000-0000-0000-0000000081a2';
  liam constant text := '00000000-0000-0000-0000-0000000081a3';
  aoife constant text := '00000000-0000-0000-0000-0000000081a4';
  brian constant text := '00000000-0000-0000-0000-0000000081a5';
  stranger constant text := '00000000-0000-0000-0000-0000000081a6';
  team uuid; j jsonb; cj text; cl text; mj uuid; ml uuid; n integer; today date := (now() at time zone 'Europe/Dublin')::date;
begin
  perform pg_temp.as_user(owner);
  team := public.coach_team_make('McCahey Coaching', 'Cillian');
  cj := public.coach_team_invite('Johnny') ->> 'code';
  cl := public.coach_team_invite('Liam') ->> 'code';
  perform pg_temp.as_user(johnny);
  perform public.coach_team_join(cj, 'Johnny');
  perform pg_temp.as_user(liam);
  perform public.coach_team_join(cl, 'Liam');
  select id into mj from public.coach_team_members where coach_id = johnny::uuid;
  select id into ml from public.coach_team_members where coach_id = liam::uuid;
  perform pg_temp.as_user(aoife);
  perform public.coach_team_agree(true);

  -- ----- room per coach: the owner only, within 1 to 300, and read back on the team -----
  perform pg_temp.as_user(owner);
  if public.coach_team_cap(mj, 25) <> 25 then raise exception 'the cap is kept'; end if;
  if not pg_temp.refused(format('select public.coach_team_cap(%L, 0)', mj), 'bad_cap') then
    raise exception 'a cap of nought is refused';
  end if;
  j := public.coach_team_mine();
  if (select (m ->> 'cap')::int from jsonb_array_elements(j -> 'members') m where m ->> 'id' = mj::text) <> 25 then
    raise exception 'the owner reads the cap: %', j;
  end if;
  perform pg_temp.as_user(johnny);
  if not pg_temp.refused(format('select public.coach_team_cap(%L, 40)', mj), 'not_found') then
    raise exception 'a coach cannot set their own cap';
  end if;
  -- a coach sees each other coach's room, so a move goes where there is space
  perform pg_temp.as_user(liam);
  j := public.coach_team_mine();
  if (select (c ->> 'cap')::int from jsonb_array_elements(j -> 'coaches') c where c ->> 'name' = 'Johnny') <> 25
     or (select (c ->> 'clients')::int from jsonb_array_elements(j -> 'coaches') c where c ->> 'name' = 'Johnny') <> 2 then
    raise exception 'a coach reads the room of the others: %', j;
  end if;

  -- ----- away -----
  perform pg_temp.as_user(johnny);
  if not pg_temp.refused(format('select public.coach_team_away(null, %L, %L, '''', true)', today, today + 3), 'no_note') then
    raise exception 'telling clients needs a note';
  end if;
  if not pg_temp.refused(format('select public.coach_team_away(null, %L, %L, ''x'', false)', today - 1, today + 3), 'bad_day') then
    raise exception 'away cannot start in the past';
  end if;
  if not pg_temp.refused(format('select public.coach_team_away(null, %L, %L, ''x'', false)', today, today + 90), 'bad_day') then
    raise exception 'away is at most 60 days';
  end if;
  perform public.coach_team_away(null, today, today + 3, 'Away until Monday. Cillian is looking after anything urgent.', true);
  j := public.coach_team_mine();
  if (j ->> 'away_to')::date <> today + 3 or not (j ->> 'away_tell')::boolean then raise exception 'the coach reads their away: %', j; end if;
  -- the note goes once, to every client, marked as sent by itself
  n := public.coach_team_away_tick();
  if n <> 2 then raise exception 'the note went to both clients, not %', n; end if;
  if (select count(*) from public.coach_messages where sender = johnny::uuid and ref ->> 'k' = 'away' and (ref ->> 'a')::int = 1) <> 2 then
    raise exception 'the note is marked as sent by itself';
  end if;
  if public.coach_team_away_tick() <> 0 then raise exception 'the note is sent once'; end if;
  -- the client reads that their coach is away; Liam's clients and strangers do not
  perform pg_temp.as_user(brian);
  if (public.coach_team_for_me() ->> 'away_to')::date <> today + 3 then raise exception 'a client sees their coach is away'; end if;
  -- the owner can set it for a coach, and clear it
  perform pg_temp.as_user(owner);
  perform public.coach_team_away(ml, today + 1, today + 2, '', false);
  j := public.coach_team_mine();
  if (select m ->> 'away_from' from jsonb_array_elements(j -> 'members') m where m ->> 'id' = ml::text)::date <> today + 1 then
    raise exception 'the owner sets away for a coach';
  end if;
  perform public.coach_team_away(ml, null, null, null, false);
  perform pg_temp.as_user(stranger);
  if not pg_temp.refused(format('select public.coach_team_away(%L, %L, %L, ''x'', false)', mj, today, today + 1), 'not_found') then
    raise exception 'nobody else sets a coach away';
  end if;
  -- a day that has ended clears itself
  update public.coach_team_members set away_from = today - 5, away_to = today - 1 where id = mj;
  perform public.coach_team_away_tick();
  if (select away_from from public.coach_team_members where id = mj) is not null then raise exception 'an ended away clears'; end if;

  -- ----- the hand-over ask -----
  perform pg_temp.as_user(owner);
  perform public.coach_team_hand_ask(mj);
  perform pg_temp.as_user(johnny);
  if public.coach_team_mine() ->> 'hand_asked_at' is null then raise exception 'the coach reads the ask'; end if;
  perform public.coach_team_hand_done();
  if public.coach_team_mine() ->> 'hand_asked_at' is not null then raise exception 'the coach puts the ask away'; end if;

  -- ----- spot checks: only check-ins answered, from clients who agreed -----
  perform pg_temp.as_user(owner);
  j := public.coach_team_spot_pick();
  if jsonb_array_length(j -> 'rows') <> 1 or j -> 'rows' -> 0 ->> 'id' <> '20000000-0000-0000-0000-0000000081c1' then
    raise exception 'only Aoife''s answered check-in is offered: %', j;
  end if;
  if (j -> 'rows' -> 0 ->> 'feedback') <> 'Well done, keep it up' then raise exception 'the coach''s reply is shown'; end if;
  if not pg_temp.refused('select public.coach_team_spot_put(''20000000-0000-0000-0000-0000000081c2'', ''good'', '''')', 'not_found') then
    raise exception 'Brian did not agree, so his check-in is not the owner''s to look at';
  end if;
  if not pg_temp.refused('select public.coach_team_spot_put(''20000000-0000-0000-0000-0000000081c1'', ''word'', '''')', 'no_note') then
    raise exception 'worth a word needs a note';
  end if;
  perform public.coach_team_spot_put('20000000-0000-0000-0000-0000000081c1', 'word', 'Lovely tone. Name one thing for next week too.');
  j := public.coach_team_spot_pick();
  if jsonb_array_length(j -> 'rows') <> 0 or (j ->> 'done')::int <> 1 then raise exception 'a looked-at check-in is not offered again: %', j; end if;
  perform pg_temp.as_user(johnny);
  if not pg_temp.refused('select public.coach_team_spot_pick()', 'not_found') then raise exception 'only the owner picks'; end if;
  j := public.coach_team_spots();
  if jsonb_array_length(j) <> 1 or j -> 0 ->> 'note' <> 'Lovely tone. Name one thing for next week too.' or (j -> 0 ->> 'seen')::boolean then
    raise exception 'the coach reads the note: %', j;
  end if;
  if (public.coach_team_spots() -> 0 ->> 'seen')::boolean is not true then raise exception 'reading marks it seen'; end if;
  perform pg_temp.as_user(liam);
  if jsonb_array_length(public.coach_team_spots()) <> 0 then raise exception 'Liam sees nothing of Johnny''s'; end if;

  -- ----- the record: what happened, never a client -----
  perform pg_temp.as_user(owner);
  j := public.coach_team_activity(30);
  if not exists (select 1 from jsonb_array_elements(j) e where e ->> 'kind' = 'joined' and e ->> 'about' = 'Johnny') then
    raise exception 'joining is recorded: %', j;
  end if;
  if not exists (select 1 from jsonb_array_elements(j) e where e ->> 'kind' = 'cap') then raise exception 'a cap is recorded'; end if;
  if not exists (select 1 from jsonb_array_elements(j) e where e ->> 'kind' = 'away' and e ->> 'about' = 'Johnny') then raise exception 'away is recorded'; end if;
  if not exists (select 1 from jsonb_array_elements(j) e where e ->> 'kind' = 'spot') then raise exception 'a spot check is recorded'; end if;
  if j::text like '%Aoife%' or j::text like '%Brian%' then raise exception 'the record never names a client'; end if;
  perform pg_temp.as_user(johnny);
  if not pg_temp.refused('select public.coach_team_activity(30)', 'not_found') then raise exception 'only the owner reads the record'; end if;

  -- nobody reads the new tables through the API
  if has_table_privilege('authenticated', 'public.coach_team_spots', 'select')
     or has_table_privilege('authenticated', 'public.coach_team_events', 'select') then
    raise exception 'the tables are closed';
  end if;
end;
$$;

select 'all checks passed' as result;
rollback;
