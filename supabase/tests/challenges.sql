-- Ember challenges: anyone signed in can join one Ember opened; the kilometres are the database's own sum; a
-- person is shown to others only if they chose, and only on the same stretch; totals show from three
-- travellers up; three reports hide a name; only an Ember admin sets anything up; nobody reads the tables.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/challenges.sql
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
  ('00000000-0000-0000-0000-0000000081a1', 'admin@test.invalid'),
  ('00000000-0000-0000-0000-0000000081a2', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-0000000081a3', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-0000000081a4', 'ciara@test.invalid'),
  ('00000000-0000-0000-0000-0000000081a5', 'dara@test.invalid'),
  ('00000000-0000-0000-0000-0000000081a6', 'eoin@test.invalid');
insert into public.ember_admins (user_id) values ('00000000-0000-0000-0000-0000000081a1');

do $$
declare
  admin constant text := '00000000-0000-0000-0000-0000000081a1';
  aoife constant text := '00000000-0000-0000-0000-0000000081a2';
  brian constant text := '00000000-0000-0000-0000-0000000081a3';
  ciara constant text := '00000000-0000-0000-0000-0000000081a4';
  dara constant text := '00000000-0000-0000-0000-0000000081a5';
  eoin constant text := '00000000-0000-0000-0000-0000000081a6';
  cid uuid;
  draft uuid;
  v jsonb;
  l jsonb;
  d0 text := (current_date - 3)::text;
  body jsonb;
begin
  -- the January challenge is there from the migration, open
  if not exists (select 1 from public.ember_challenges where route = 'waw' and start_on = '2027-01-04' and state = 'open'
      and stops[1] = 0 and stops[cardinality(stops)] = finish) then
    raise exception 'the January challenge was not seeded';
  end if;

  set local role authenticated;

  -- only an admin sets one up
  perform pg_temp.as_user(aoife);
  if public.ember_is_admin() then raise exception 'aoife is not an admin'; end if;
  if not pg_temp.refused($q$select public.ember_admin_challenges()$q$, 'not_admin') then raise exception 'a stranger read the admin list'; end if;
  if not pg_temp.refused($q$select public.ember_admin_challenge_save('{"name":"x","route":"waw","start":"2027-02-01","days":28,"counts":15,"finish":1800,"stops":[0,1800]}')$q$, 'not_admin') then
    raise exception 'a stranger made a challenge';
  end if;
  if not pg_temp.refused($q$select * from public.ember_challenges$q$, 'permission denied') then raise exception 'the table is readable'; end if;
  if not pg_temp.refused($q$select * from public.ember_challenge_members$q$, 'permission denied') then raise exception 'members are readable'; end if;
  if not pg_temp.refused($q$select * from public.ember_challenge_days$q$, 'permission denied') then raise exception 'days are readable'; end if;
  if not pg_temp.refused($q$insert into public.ember_admins (user_id) values ('00000000-0000-0000-0000-0000000081a2')$q$, 'permission denied') then
    raise exception 'anyone can make themselves an admin';
  end if;

  perform pg_temp.as_user(admin);
  if not public.ember_is_admin() then raise exception 'the admin is not an admin'; end if;
  -- a challenge under way: started three days ago, 14 days, stops at 0, 100, 300, 600
  body := jsonb_build_object('name', 'Test way', 'about', 'A test', 'route', 'coast', 'start', d0, 'days', 14,
    'counts', 15, 'finish', 600, 'stops', '[0,100,300,600]'::jsonb, 'state', 'open');
  cid := public.ember_admin_challenge_save(body);
  draft := public.ember_admin_challenge_save(body || '{"name":"A draft","state":"draft"}');
  if not pg_temp.refused(format($q$select public.ember_admin_challenge_save(%L)$q$, (body || '{"stops":[0,700,300,600]}')::text), 'stops') then
    raise exception 'stops out of order were taken';
  end if;

  -- a draft is seen by nobody and cannot be joined
  perform pg_temp.as_user(aoife);
  l := public.ember_challenges_list();
  if exists (select 1 from jsonb_array_elements(l) x where x ->> 'id' = draft::text) then raise exception 'a draft is listed'; end if;
  if not exists (select 1 from jsonb_array_elements(l) x where x ->> 'id' = cid::text and x -> 'me' = 'null'::jsonb) then raise exception 'the open challenge is not listed'; end if;
  if not pg_temp.refused(format($q$select public.ember_challenge_join(%L, '', false, false)$q$, draft), 'not_found') then raise exception 'a draft was joined'; end if;
  -- not in it: nothing to see, nothing to send
  if not pg_temp.refused(format($q$select public.ember_challenge_view(%L)$q$, cid), 'not_found') then raise exception 'a stranger saw the view'; end if;
  if not pg_temp.refused(format($q$select public.ember_challenge_publish(%L, '[]')$q$, cid), 'not_found') then raise exception 'a stranger published'; end if;

  -- names: to be seen needs one; nothing that reads as a way to reach someone
  if not pg_temp.refused(format($q$select public.ember_challenge_join(%L, '', true, false)$q$, cid), 'name') then raise exception 'seen with no name'; end if;
  if not pg_temp.refused(format($q$select public.ember_challenge_join(%L, 'me@mail.ie', true, false)$q$, cid), 'name') then raise exception 'an email as a name'; end if;
  if not pg_temp.refused(format($q$select public.ember_challenge_join(%L, 'call 0871234567', true, false)$q$, cid), 'name') then raise exception 'a phone number as a name'; end if;
  perform public.ember_challenge_join(cid, '  Aoife   B ', true, true);
  l := public.ember_challenges_list();
  if (select x -> 'me' ->> 'name' from jsonb_array_elements(l) x where x ->> 'id' = cid::text) <> 'Aoife B' then raise exception 'the name was not tidied'; end if;

  -- days: the database's own sum; a future day, a day before the start and an old day are left out
  if public.ember_challenge_publish(cid, jsonb_build_array(
      jsonb_build_object('d', d0, 'kept', 15),
      jsonb_build_object('d', (current_date - 2)::text, 'kept', 1),
      jsonb_build_object('d', (current_date - 9)::text, 'kept', 15),
      jsonb_build_object('d', (current_date + 5)::text, 'kept', 15),
      jsonb_build_object('d', 'nonsense', 'kept', 15))) <> 2 then
    raise exception 'the wrong days were taken';
  end if;
  v := public.ember_challenge_view(cid);
  if (v -> 'me' ->> 'km')::int <> 110 then raise exception 'km should be 100 + 10, got %', v -> 'me' ->> 'km'; end if;
  if v ? 'total' or v ? 'legs' then raise exception 'a total with one traveller'; end if;
  -- a day taken back takes its kilometres with it
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', (current_date - 2)::text, 'kept', 0)));
  if ((public.ember_challenge_view(cid)) -> 'me' ->> 'km')::int <> 100 then raise exception 'a day taken back still counts'; end if;

  -- Brian is seen, Ciara is not, Dara is seen but further on
  perform pg_temp.as_user(brian);
  perform public.ember_challenge_join(cid, 'Brian', true, false);
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', d0, 'kept', 15), jsonb_build_object('d', (current_date - 1)::text, 'kept', 8)));
  perform pg_temp.as_user(ciara);
  perform public.ember_challenge_join(cid, 'Ciara', false, false);
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', d0, 'kept', 15)));
  perform pg_temp.as_user(dara);
  perform public.ember_challenge_join(cid, 'Dara', true, false);
  perform public.ember_challenge_publish(cid, jsonb_build_array(
    jsonb_build_object('d', d0, 'kept', 15), jsonb_build_object('d', (current_date - 2)::text, 'kept', 15),
    jsonb_build_object('d', (current_date - 1)::text, 'kept', 15), jsonb_build_object('d', current_date::text, 'kept', 15)));

  perform pg_temp.as_user(aoife);
  v := public.ember_challenge_view(cid);
  if (v ->> 'n')::int <> 4 or (v ->> 'total')::int <> 100 + 125 + 100 + 400 then raise exception 'total is wrong: %', v; end if;
  -- stretches by stops reached: 100, 125, 100 km have reached two stops; 400 km three
  if v -> 'legs' <> '[0,3,1,0]'::jsonb then raise exception 'legs are wrong: %', v -> 'legs'; end if;
  -- on Aoife's stretch only Brian is named: Ciara is unseen, Dara is on another stretch; never herself
  if jsonb_array_length(v -> 'near') <> 1 or v -> 'near' -> 0 ->> 'name' <> 'Brian' then raise exception 'near is wrong: %', v -> 'near'; end if;
  if (v -> 'near' -> 0 ->> 'way')::int & 8 = 0 then raise exception 'the way Brian travelled is missing'; end if;

  -- the finish: Dara reaches it once the days add up
  perform pg_temp.as_user(dara);
  perform public.ember_challenge_publish(cid, jsonb_build_array(
    jsonb_build_object('d', (current_date - 3)::text, 'kept', 15), jsonb_build_object('d', (current_date + 1)::text, 'kept', 15)));
  -- five days of 100 would be 500: not there yet (and the day before the start was never taken)
  if ((public.ember_challenge_view(cid)) -> 'me' ->> 'fin') is not null and ((public.ember_challenge_view(cid)) -> 'me' ->> 'km')::int < 600 then
    raise exception 'finished short of the finish';
  end if;

  -- reports: the reporter stops seeing the name at once; three different people hide it for everyone
  perform pg_temp.as_user(aoife);
  perform public.ember_challenge_report(cid, 'brian');
  perform public.ember_challenge_report(cid, 'brian');
  if jsonb_array_length((public.ember_challenge_view(cid)) -> 'near') <> 0 then raise exception 'the reporter still sees the name'; end if;
  perform pg_temp.as_user(ciara);
  if jsonb_array_length((public.ember_challenge_view(cid)) -> 'near') <> 2 then raise exception 'ciara should see Aoife B and Brian'; end if;
  perform public.ember_challenge_report(cid, 'Brian');
  perform pg_temp.as_user(eoin);
  perform public.ember_challenge_join(cid, '', false, false);
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', d0, 'kept', 15)));
  if not exists (select 1 from jsonb_array_elements((public.ember_challenge_view(cid)) -> 'near') x where x ->> 'name' = 'Brian') then raise exception 'two reports hid a name'; end if;
  perform public.ember_challenge_report(cid, 'Brian');
  perform pg_temp.as_user(dara);
  perform public.ember_challenge_join(cid, 'Dara', true, false);
  perform pg_temp.as_user(brian);
  if not ((public.ember_challenge_view(cid)) -> 'me' ->> 'hidden')::boolean then raise exception 'three reports did not hide the name'; end if;
  -- the admin sees the reported name and keeps it, or takes it off
  perform pg_temp.as_user(admin);
  v := (select x from jsonb_array_elements(public.ember_admin_challenges()) x where x ->> 'id' = cid::text);
  if (v ->> 'n')::int <> 5 or v -> 'reported' -> 0 ->> 'name' <> 'Brian' or (v -> 'reported' -> 0 ->> 'n')::int <> 3 then raise exception 'the admin list is wrong: %', v; end if;
  perform public.ember_admin_name(cid, 'Brian', false);
  perform pg_temp.as_user(brian);
  v := public.ember_challenge_view(cid);
  if v -> 'me' ->> 'name' <> '' or (v -> 'me' ->> 'seen')::boolean then raise exception 'the name was not taken off'; end if;
  if (v -> 'me' ->> 'km')::int <> 125 then raise exception 'taking a name off touched the days'; end if;

  -- once people have joined, the route and the finish stay; the name can change; it cannot be deleted
  perform pg_temp.as_user(admin);
  perform public.ember_admin_challenge_save(body || jsonb_build_object('id', cid, 'name', 'Renamed', 'finish', 50, 'stops', '[0,50]'::jsonb, 'route', 'waw'));
  v := (select x from jsonb_array_elements(public.ember_admin_challenges()) x where x ->> 'id' = cid::text);
  if v ->> 'name' <> 'Renamed' or (v ->> 'finish')::int <> 600 or v ->> 'route' <> 'coast' then raise exception 'a joined challenge was reshaped: %', v; end if;
  if not pg_temp.refused(format($q$select public.ember_admin_challenge_del(%L)$q$, cid), 'has_members') then raise exception 'a joined challenge was deleted'; end if;
  perform public.ember_admin_challenge_del(draft);

  -- leaving takes the days; closing stops joining and counting
  perform pg_temp.as_user(ciara);
  perform public.ember_challenge_leave(cid);
  if not pg_temp.refused(format($q$select public.ember_challenge_view(%L)$q$, cid), 'not_found') then raise exception 'still in after leaving'; end if;
  perform pg_temp.as_user(admin);
  perform public.ember_admin_challenge_save(body || jsonb_build_object('id', cid, 'state', 'closed'));
  perform pg_temp.as_user(ciara);
  if not pg_temp.refused(format($q$select public.ember_challenge_join(%L, '', false, false)$q$, cid), 'closed') then raise exception 'a closed challenge was joined'; end if;
  perform pg_temp.as_user(aoife);
  if public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', current_date::text, 'kept', 15))) <> 0 then raise exception 'a closed challenge still counts'; end if;
  -- someone in a closed challenge still sees it listed and can read it
  if not exists (select 1 from jsonb_array_elements(public.ember_challenges_list()) x where x ->> 'id' = cid::text) then raise exception 'a closed challenge left its travellers'; end if;

  reset role;
  if (select count(*) from public.ember_challenge_days d where d.user_id = ciara::uuid) <> 0 then raise exception 'days were left behind'; end if;
  -- deleting an account takes the person out
  delete from auth.users where id = aoife::uuid;
  if exists (select 1 from public.ember_challenge_members m where m.user_id = aoife::uuid) then raise exception 'a deleted account is still travelling'; end if;
end;
$$;
select 'all checks passed' as result;
rollback;
