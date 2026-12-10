-- Ember challenges, the second round: the notifications switch is off until a person turns it on; a stop reached
-- and the evening before a start are each told once, with no figure, and not at all when the kind is off; the
-- finishers wall holds only those who chose to be seen, in the order they joined; an admin is told how many
-- reported names wait; and the 2027 calendar is there as drafts nobody else sees.
-- Runs in one transaction and rolls everything back. A clean run prints only "all checks passed".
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
  ('00000000-0000-0000-0000-0000000082a1', 'admin2@test.invalid'),
  ('00000000-0000-0000-0000-0000000082a2', 'aoife2@test.invalid'),
  ('00000000-0000-0000-0000-0000000082a3', 'brian2@test.invalid'),
  ('00000000-0000-0000-0000-0000000082a4', 'ciara2@test.invalid'),
  ('00000000-0000-0000-0000-0000000082a5', 'dara2@test.invalid');
insert into public.ember_admins (user_id) values ('00000000-0000-0000-0000-0000000082a1');
-- Brian and Dara each have a device; Aoife and Ciara have none
insert into public.push_subs (user_id, kind, token) values
  ('00000000-0000-0000-0000-0000000082a3', 'web', 'https://push.example.test/brian-2'),
  ('00000000-0000-0000-0000-0000000082a5', 'web', 'https://push.example.test/dara-2');

do $$
declare
  admin constant text := '00000000-0000-0000-0000-0000000082a1';
  aoife constant text := '00000000-0000-0000-0000-0000000082a2';
  brian constant text := '00000000-0000-0000-0000-0000000082a3';
  ciara constant text := '00000000-0000-0000-0000-0000000082a4';
  dara constant text := '00000000-0000-0000-0000-0000000082a5';
  cid uuid;
  soon uuid;
  v jsonb;
  z text;
  q public.push_queue;
begin
  if not ('challenge' = any (public.push_kinds())) then raise exception 'the kind is missing'; end if;

  -- the 2027 calendar: nine drafts, seen by nobody but an admin
  if (select count(*) from public.ember_challenges c where c.state = 'draft' and c.start_on between '2027-02-01' and '2027-12-31') <> 9 then
    raise exception 'the 2027 drafts are not all there';
  end if;
  if exists (select 1 from public.ember_challenges c
             where c.stops[1] <> 0 or c.stops[cardinality(c.stops)] <> c.finish) then
    raise exception 'a draft has stops that do not run from 0 to its finish';
  end if;
  set local role authenticated;
  perform pg_temp.as_user(aoife);
  if exists (select 1 from jsonb_array_elements(public.ember_challenges_list()) x where x ->> 'state' = 'draft') then
    raise exception 'a draft was listed to someone';
  end if;
  if public.ember_admin_waiting() <> 0 then raise exception 'someone who is no admin was told a count'; end if;

  -- an open challenge under way: three stops and a finish at 100 km
  perform pg_temp.as_user(admin);
  cid := public.ember_admin_challenge_save(jsonb_build_object('name', 'A short walk', 'route', 'coast',
    'start', (current_date - 2)::text, 'days', 7, 'counts', 15, 'finish', 100, 'stops', '[0, 10, 50, 100]'::jsonb,
    'state', 'open'));

  -- nothing is switched on by joining
  perform pg_temp.as_user(brian);
  perform public.ember_challenge_join(cid, '', false, false);
  v := (select x from jsonb_array_elements(public.ember_challenges_list()) x where x ->> 'id' = cid::text);
  if (v -> 'me' ->> 'notify')::boolean then raise exception 'notifications were on without being asked for'; end if;
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', (current_date - 1)::text, 'kept', 1)));
  reset role;
  if exists (select 1 from public.push_queue p where p.user_id = brian::uuid) then raise exception 'told without asking'; end if;

  -- switched on: the next stop reached is told once, names the challenge and carries no figure
  set local role authenticated;
  perform pg_temp.as_user(brian);
  perform public.ember_challenge_notify(cid, true);
  if not (public.ember_challenge_view(cid) -> 'me' ->> 'notify')::boolean then raise exception 'the switch did not save'; end if;
  perform public.ember_challenge_publish(cid, jsonb_build_array(
    jsonb_build_object('d', (current_date - 1)::text, 'kept', 1), jsonb_build_object('d', current_date::text, 'kept', 14)));
  reset role;
  select * into q from public.push_queue p where p.user_id = brian::uuid and p.kind = 'challenge';
  if q.id is null then raise exception 'a stop reached was not told'; end if;
  if q.body !~ 'A short walk' or q.body ~ '\d' or q.title ~ '\d' then raise exception 'the notification says a figure: %', q.body; end if;
  if q.url <> 'ech:' || cid then raise exception 'the notification opens the wrong place: %', q.url; end if;
  set local role authenticated;
  perform pg_temp.as_user(brian);
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', current_date::text, 'kept', 14)));
  reset role;
  if (select count(*) from public.push_queue p where p.user_id = brian::uuid) <> 1 then raise exception 'the same stop was told twice'; end if;

  -- the finish is told as the finish
  set local role authenticated;
  perform pg_temp.as_user(brian);
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', (current_date - 2)::text, 'kept', 15)));
  reset role;
  if not exists (select 1 from public.push_queue p where p.user_id = brian::uuid and p.body like 'You reached the finish of A short walk.') then
    raise exception 'the finish was not told';
  end if;

  -- the kind turned off under Settings: nothing, whatever the challenge's own switch says
  insert into public.push_prefs (user_id, kinds) values (dara::uuid, '{"challenge": "off"}');
  set local role authenticated;
  perform pg_temp.as_user(dara);
  perform public.ember_challenge_join(cid, 'Dara D', true, false);
  perform public.ember_challenge_notify(cid, true);
  perform public.ember_challenge_publish(cid, jsonb_build_array(
    jsonb_build_object('d', (current_date - 1)::text, 'kept', 15), jsonb_build_object('d', current_date::text, 'kept', 15)));
  reset role;
  if exists (select 1 from public.push_queue p where p.user_id = dara::uuid) then raise exception 'a kind turned off was sent'; end if;

  -- someone who is not in it has no switch
  set local role authenticated;
  perform pg_temp.as_user(ciara);
  if not pg_temp.refused(format('select public.ember_challenge_notify(%L, true)', cid), 'not_found') then
    raise exception 'someone outside a challenge set its switch';
  end if;

  -- the finishers wall: Aoife (seen) and Dara (seen) finished, Brian finished unseen, Ciara is seen and not there yet
  perform pg_temp.as_user(aoife);
  perform public.ember_challenge_join(cid, 'Aoife A', true, false);
  perform public.ember_challenge_publish(cid, jsonb_build_array(jsonb_build_object('d', current_date::text, 'kept', 15)));
  perform pg_temp.as_user(ciara);
  perform public.ember_challenge_join(cid, 'Ciara', true, false);
  reset role;
  -- Dara joined before Aoife, though Aoife's name comes first and Dara went further
  update public.ember_challenge_members m set joined_at = now() - interval '2 hours' where m.challenge_id = cid and m.user_id = dara::uuid;
  update public.ember_challenge_members m set joined_at = now() - interval '1 hour' where m.challenge_id = cid and m.user_id = aoife::uuid;
  set local role authenticated;
  perform pg_temp.as_user(ciara);
  v := public.ember_challenge_view(cid);
  if (v -> 'wall') <> '[{"name": "Dara D", "me": false}, {"name": "Aoife A", "me": false}]'::jsonb then
    raise exception 'the wall is not the seen finishers in the order they joined: %', v -> 'wall';
  end if;
  if (v ->> 'fin')::integer <> 3 then raise exception 'the count of finishers is wrong: %', v ->> 'fin'; end if;
  if v::text ~* 'rank|position' then raise exception 'something reads as a ranking'; end if;
  perform pg_temp.as_user(dara);
  if not (public.ember_challenge_view(cid) -> 'wall' -> 0 ->> 'me')::boolean then raise exception 'one''s own name is not marked'; end if;
  -- a reported name leaves the reporter's wall at once, and the admin is told how many wait
  perform pg_temp.as_user(ciara);
  perform public.ember_challenge_report(cid, 'Dara D');
  if (public.ember_challenge_view(cid) -> 'wall') <> '[{"name": "Aoife A", "me": false}]'::jsonb then
    raise exception 'a reported name stayed on the reporter''s wall';
  end if;
  perform pg_temp.as_user(admin);
  if public.ember_admin_waiting() <> 1 then raise exception 'the admin was not told a name waits'; end if;

  -- the evening before: a challenge that starts tomorrow somewhere it is now between 18:00 and 20:59
  select name into z from pg_catalog.pg_timezone_names
    where name like '%/%' and name not like 'posix/%' and name not like 'Etc/%'
      and extract(hour from now() at time zone name) = 19
    order by name limit 1;
  if z is null then raise exception 'no time zone is at 19:00 now'; end if;
  soon := public.ember_admin_challenge_save(jsonb_build_object('name', 'Tomorrow''s walk', 'route', 'coast',
    'start', (((now() at time zone z)::date) + 1)::text, 'days', 7, 'counts', 15, 'finish', 100,
    'stops', '[0, 10, 50, 100]'::jsonb, 'state', 'open'));
  reset role;
  insert into public.push_prefs (user_id, tz) values (brian::uuid, z);
  update public.push_prefs set tz = z, kinds = '{}' where user_id = dara::uuid;
  delete from public.push_queue;
  set local role authenticated;
  perform pg_temp.as_user(brian);
  perform public.ember_challenge_join(soon, '', false, false);
  perform public.ember_challenge_notify(soon, true);
  perform pg_temp.as_user(dara);
  perform public.ember_challenge_join(soon, '', false, false); -- in it, and did not ask to be told
  reset role;
  if public.ember_challenge_tick() <> 1 then raise exception 'the evening before was not told to exactly the one who asked'; end if;
  select * into q from public.push_queue p where p.user_id = brian::uuid;
  if q.body <> 'Tomorrow''s walk starts tomorrow. What you log from the morning counts.' then raise exception 'the reminder reads: %', q.body; end if;
  if public.ember_challenge_tick() <> 0 then raise exception 'the reminder went twice'; end if;
  if exists (select 1 from public.push_queue p where p.user_id = dara::uuid) then raise exception 'someone who did not ask was reminded'; end if;

  -- nobody calls the tick or reads the switch through the API
  if has_function_privilege('authenticated', 'public.ember_challenge_tick()', 'execute') then raise exception 'the tick is open'; end if;
  if has_table_privilege('authenticated', 'public.ember_challenge_members', 'select') then raise exception 'the members table is readable'; end if;
end;
$$;
select 'all checks passed' as result;
rollback;
