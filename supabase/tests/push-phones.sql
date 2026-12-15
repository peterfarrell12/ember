-- Push on phones: the kinds table and a group chat's message (20270114100000_push_phones.sql).
-- Runs in one transaction and rolls everything back; `npm run test:push` runs it after push.sql.
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000f01c1', 'gcoach@test.invalid'),
  ('00000000-0000-0000-0000-0000000f01c2', 'gone@test.invalid'),
  ('00000000-0000-0000-0000-0000000f01c3', 'gtwo@test.invalid'),
  ('00000000-0000-0000-0000-0000000f01c4', 'gmuted@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('41000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000f01c1', '00000000-0000-0000-0000-0000000f01c2',
   'PUSHGRP1', 'active', 'Dara Coach', 'Aoife Byrne'),
  ('41000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000f01c1', '00000000-0000-0000-0000-0000000f01c3',
   'PUSHGRP2', 'active', 'Dara Coach', 'Cian Daly'),
  ('41000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000f01c1', '00000000-0000-0000-0000-0000000f01c4',
   'PUSHGRP3', 'active', 'Dara Coach', 'Niamh Walsh');
insert into public.coach_groups (id, coach_id, name) values
  ('42000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000f01c1', 'Morning crew');
insert into public.coach_group_members (group_id, link_id, state, name, joined_at, muted) values
  ('42000000-0000-0000-0000-000000000001', '41000000-0000-0000-0000-000000000001', 'joined', 'Aoife', now() - interval '2 days', false),
  ('42000000-0000-0000-0000-000000000001', '41000000-0000-0000-0000-000000000002', 'joined', 'Cian', now() - interval '2 days', false),
  ('42000000-0000-0000-0000-000000000001', '41000000-0000-0000-0000-000000000003', 'joined', 'Niamh', now() - interval '2 days', true);

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.n_group(p_user uuid) returns integer language sql as $$
  select count(*)::integer from public.push_queue q where q.user_id = p_user and q.kind = 'group';
$$;

do $$
declare
  coach uuid := '00000000-0000-0000-0000-0000000f01c1';
  one uuid := '00000000-0000-0000-0000-0000000f01c2';
  two uuid := '00000000-0000-0000-0000-0000000f01c3';
  muted uuid := '00000000-0000-0000-0000-0000000f01c4';
  grp uuid := '42000000-0000-0000-0000-000000000001';
  q public.push_queue;
  pid bigint;
  u uuid;
begin
  -- the kinds: read from the table, which the app cannot reach; every kind there was is still there
  if has_table_privilege('authenticated', 'public.push_kind_list', 'select')
     or has_table_privilege('authenticated', 'public.push_kind_list', 'insert') then
    raise exception 'the app can reach the list of kinds';
  end if;
  if not (array['msg', 'checkin', 'cklate', 'call', 'callsoon', 'lead', 'joined', 'pay', 'later', 'alert', 'ckdue',
                'challenge', 'group'] <@ public.push_kinds()) then
    raise exception 'a kind went missing: %', public.push_kinds();
  end if;
  -- a new kind is one line
  insert into public.push_kind_list (k, who) values ('zz_test', 'coach') on conflict do nothing;
  if not ('zz_test' = any (public.push_kinds())) then raise exception 'a kind added by one line is not known'; end if;
  perform pg_temp.as_user(coach);
  perform public.push_sub_save('apns', 'gcoach-iphone-token-0001', null, null, 'iPhone', null);
  perform public.push_prefs_save('{"zz_test": "bell", "group": "push"}'::jsonb, false, 22, 7, true, null);
  if (select p.kinds ->> 'zz_test' from public.push_prefs p where p.user_id = coach) is distinct from 'bell' then
    raise exception 'a choice for the new kind was not kept';
  end if;

  -- every one with a device; previews on for the coach, to show the words still never go
  foreach u in array array[one, two, muted] loop
    perform pg_temp.as_user(u);
    perform public.push_sub_save('fcm', 'fcm-token-for-' || u, null, null, 'Android', null);
    perform public.push_prefs_save('{}'::jsonb, false, 22, 7, true, null);
  end loop;

  -- Aoife writes: the coach and Cian are told, not Aoife, not Niamh (muted)
  insert into public.coach_group_posts (group_id, body, author, link_id)
    values (grp, 'My secret words 82 kg', one, '41000000-0000-0000-0000-000000000001') returning id into pid;
  if pg_temp.n_group(coach) <> 1 or pg_temp.n_group(two) <> 1 then raise exception 'the coach or a member was not told'; end if;
  if pg_temp.n_group(one) <> 0 then raise exception 'the writer was told about their own message'; end if;
  if pg_temp.n_group(muted) <> 0 then raise exception 'a muted member was told'; end if;
  select * into q from public.push_queue x where x.user_id = coach and x.kind = 'group';
  if q.title <> 'Morning crew' or q.body <> 'New message' then
    raise exception 'it said "%" / "%"', q.title, q.body;
  end if;
  if q.url <> 'gc:' || grp then raise exception 'the coach''s tap goes to %', q.url; end if;
  select * into q from public.push_queue x where x.user_id = two and x.kind = 'group';
  if q.url <> 'gm:' || grp or q.body <> 'New message' then raise exception 'the member''s row is wrong: % %', q.url, q.body; end if;

  -- a second message before anyone opens it: still one a group
  insert into public.coach_group_posts (group_id, body, author) values (grp, 'And another', coach);
  if pg_temp.n_group(two) <> 1 then raise exception 'a second notification before opening the group'; end if;
  if pg_temp.n_group(coach) <> 1 then raise exception 'the coach was told about their own message'; end if;
  if pg_temp.n_group(one) <> 1 then raise exception 'Aoife was not told about the coach''s message'; end if;

  -- Cian opens the group; the next message is a new notification for him alone
  insert into public.coach_group_seen (group_id, link_id, seen_at)
    values (grp, '41000000-0000-0000-0000-000000000002', now() + interval '1 second')
    on conflict (group_id, link_id) do update set seen_at = excluded.seen_at;
  insert into public.coach_group_posts (group_id, body, author) values (grp, 'Third', coach);
  if pg_temp.n_group(two) <> 2 then raise exception 'opening the group did not let the next one through'; end if;
  if pg_temp.n_group(one) <> 1 then raise exception 'Aoife was told twice without opening'; end if;

  -- Group chats set to Bell only: nothing is queued
  perform pg_temp.as_user(one);
  perform public.push_prefs_save('{"group": "bell"}'::jsonb, false, 22, 7, false, null);
  delete from public.push_queue x where x.user_id = one;
  insert into public.coach_group_posts (group_id, body, author) values (grp, 'Fourth', coach);
  if pg_temp.n_group(one) <> 0 then raise exception 'Bell only was pushed'; end if;

  -- a message posted for later, then taken down before its time: its notification goes with it
  delete from public.push_queue x where x.kind = 'group';
  insert into public.coach_group_posts (group_id, body, author, at)
    values (grp, 'Tomorrow', coach, now() + interval '1 day') returning id into pid;
  if pg_temp.n_group(two) <> 1 then raise exception 'a post for later queued nothing'; end if;
  if (select q2.due_at from public.push_queue q2 where q2.user_id = two and q2.kind = 'group') < now() + interval '23 hours' then
    raise exception 'a post for later was queued for now';
  end if;
  delete from public.coach_group_posts p where p.id = pid;
  if pg_temp.n_group(two) <> 0 then raise exception 'a deleted post still notifies'; end if;

  raise notice 'all checks passed';
end;
$$;

rollback;
