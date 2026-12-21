-- Community's home: community_home() answers for the caller's own groups only, finds a question nobody answered,
-- someone new to welcome, invitations nobody answered, a chat gone quiet and travellers gone quiet, counts the
-- week, and never names anyone but by the name they chose. The app's sample copy is held to the same cases in
-- web/test/cmyhome.test.mjs. Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/community-home.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.needs(r jsonb, k text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(r -> 'needs') x where x ->> 'k' = k;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000c0e01', 'coach@cmy.invalid'),
  ('00000000-0000-0000-0000-0000000c0e02', 'aoife@cmy.invalid'),
  ('00000000-0000-0000-0000-0000000c0e03', 'conor@cmy.invalid'),
  ('00000000-0000-0000-0000-0000000c0e04', 'niamh@cmy.invalid'),
  ('00000000-0000-0000-0000-0000000c0e05', 'other@cmy.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('c0e00000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c0e01', '00000000-0000-0000-0000-0000000c0e02', 'CMYAAAA1', 'active', 'Dara', 'Aoife Byrne'),
  ('c0e00000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000c0e01', '00000000-0000-0000-0000-0000000c0e03', 'CMYAAAA2', 'active', 'Dara', 'Conor Walsh'),
  ('c0e00000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000c0e01', '00000000-0000-0000-0000-0000000c0e04', 'CMYAAAA3', 'active', 'Dara', 'Niamh Kelly');

do $$
declare
  u_coach constant text := '00000000-0000-0000-0000-0000000c0e01';
  coach constant uuid := '00000000-0000-0000-0000-0000000c0e01';
  l1 constant uuid := 'c0e00000-0000-0000-0000-000000000001';
  l2 constant uuid := 'c0e00000-0000-0000-0000-000000000002';
  l3 constant uuid := 'c0e00000-0000-0000-0000-000000000003';
  chat uuid;
  quiet uuid;
  jr uuid;
  q bigint;
  r jsonb;
  x jsonb;
begin
  -- an old chat with two members: Aoife asked a question five hours ago, Conor joined two days ago
  insert into public.coach_groups (coach_id, name, kind, created_at) values (coach, 'January group', 'chat', now() - interval '20 days')
    returning id into chat;
  insert into public.coach_group_members (group_id, link_id, state, name, joined_at, asked_at) values
    (chat, l1, 'joined', 'Aoife', now() - interval '15 days', now() - interval '16 days'),
    (chat, l2, 'joined', 'Conor B', now() - interval '2 days', now() - interval '3 days'),
    (chat, l3, 'asked', '', null, now() - interval '9 days');
  insert into public.coach_group_posts (group_id, author, link_id, body, pinned, at) values
    (chat, coach, null, 'Welcome all, read this first.', true, now() - interval '10 days');
  insert into public.coach_group_posts (group_id, author, link_id, body, pinned, at) values
    (chat, '00000000-0000-0000-0000-0000000c0e02', l1, 'Is it fine to swap Thursday to Saturday?', false, now() - interval '5 hours')
    returning id into q;
  insert into public.coach_group_posts (group_id, author, link_id, body, at) values
    (chat, '00000000-0000-0000-0000-0000000c0e03', l2, 'Too early for this one?', now() - interval '1 hour');

  -- a second chat the coach has left quiet for nine days
  insert into public.coach_groups (coach_id, name, kind, created_at) values (coach, 'Run club', 'chat', now() - interval '30 days')
    returning id into quiet;
  insert into public.coach_group_members (group_id, link_id, state, name, joined_at) values
    (quiet, l1, 'joined', 'Aoife', now() - interval '29 days');
  insert into public.coach_group_posts (group_id, author, link_id, body, at) values
    (quiet, coach, null, 'Sunday 10k?', now() - interval '9 days'),
    (quiet, coach, null, 'Scheduled for next week', now() + interval '3 days');

  -- a journey five days in: Aoife kept yesterday, Conor nothing since the start
  insert into public.coach_groups (coach_id, name, kind, challenge) values (coach, 'Wild Atlantic', 'journey',
    jsonb_build_object('id', 'c1', 'start', current_date - 5, 'days', 28, 'counts', 3))
    returning id into jr;
  insert into public.coach_group_members (group_id, link_id, state, name, joined_at) values
    (jr, l1, 'joined', 'Aoife', now() - interval '6 days'),
    (jr, l2, 'joined', 'Conor B', now() - interval '6 days');
  insert into public.coach_group_days (group_id, link_id, cid, day, kept, km) values
    (jr, l1, 'c1', current_date - 1, 3, 4), (jr, l2, 'c1', current_date - 5, 1, 2);

  -- another coach's chat is never in the answer
  insert into public.coach_groups (coach_id, name, kind) values ('00000000-0000-0000-0000-0000000c0e05', 'Not mine', 'chat');

  perform pg_temp.as_user(u_coach);
  r := public.community_home();

  if jsonb_array_length(r -> 'groups') <> 3 then raise exception 'three groups of my own: %', r -> 'groups'; end if;
  if exists (select 1 from jsonb_array_elements(r -> 'groups') g where g ->> 'name' = 'Not mine') then
    raise exception 'another coach''s group shown';
  end if;

  -- the question: five hours old, unanswered; Conor's one hour old is not yet
  x := pg_temp.needs(r, 'question');
  if jsonb_array_length(x) <> 1 or (x -> 0 ->> 'post')::bigint <> q or x -> 0 ->> 'name' <> 'Aoife' then
    raise exception 'question: %', x;
  end if;
  if r::text like '%Aoife Byrne%' or r::text like '%cmy.invalid%' then raise exception 'a real name or email given out'; end if;

  -- welcome: Conor joined two days ago and the coach has not posted since; Aoife joined over a fortnight ago
  x := pg_temp.needs(r, 'welcome');
  if jsonb_array_length(x) <> 1 or x -> 0 ->> 'name' <> 'Conor B' or (x -> 0 ->> 'link')::uuid <> l2 then
    raise exception 'welcome: %', x;
  end if;

  -- an invitation nine days old
  x := pg_temp.needs(r, 'asked');
  if jsonb_array_length(x) <> 1 or (x -> 0 ->> 'n')::int <> 1 then raise exception 'asked: %', x; end if;

  -- the quiet chat: nine days since the coach posted (the scheduled one does not count); the January group is not quiet
  x := pg_temp.needs(r, 'quiet');
  if jsonb_array_length(x) <> 2 then raise exception 'quiet: two chats, the coach last posted 9 and 10 days ago: %', x; end if;

  -- travellers gone quiet: Conor
  x := pg_temp.needs(r, 'travel');
  if jsonb_array_length(x) <> 1 or (x -> 0 ->> 'n')::int <> 1 then raise exception 'travel: %', x; end if;

  -- the week: two members in chats, two took part (Aoife and Conor wrote), no coach posts, two travellers
  if (r -> 'week' ->> 'members')::int <> 2 or (r -> 'week' ->> 'active')::int <> 2
     or (r -> 'week' ->> 'posts')::int <> 0 or (r -> 'week' ->> 'travellers')::int <> 2 then
    raise exception 'week: %', r -> 'week';
  end if;

  -- set up: two chats, both with members, one with a pinned welcome, one journey
  if (r -> 'setup' ->> 'chats')::int <> 2 or (r -> 'setup' ->> 'joined')::int <> 2
     or (r -> 'setup' ->> 'pinned')::int <> 1 or (r -> 'setup' ->> 'journeys')::int <> 1 then
    raise exception 'setup: %', r -> 'setup';
  end if;

  -- the coach answers: the question goes, the welcome goes, the January group stays not quiet
  insert into public.coach_group_posts (group_id, author, link_id, body, at) values
    (chat, coach, null, 'Welcome Conor! And yes Aoife, Saturday is fine.', now());
  r := public.community_home();
  if jsonb_array_length(pg_temp.needs(r, 'question')) <> 0 then raise exception 'answered question still shown'; end if;
  if jsonb_array_length(pg_temp.needs(r, 'welcome')) <> 0 then raise exception 'welcomed member still shown'; end if;
  if jsonb_array_length(pg_temp.needs(r, 'quiet')) <> 1 then raise exception 'a chat just posted in is not quiet'; end if;
  if (r -> 'week' ->> 'posts')::int <> 1 then raise exception 'the coach''s post this week counted'; end if;

  -- a report: shown as a count, and the reported question is not asked again
  insert into public.coach_group_reports (post_id, by_user) values (q, '00000000-0000-0000-0000-0000000c0e03');
  r := public.community_home();
  x := pg_temp.needs(r, 'report');
  if jsonb_array_length(x) <> 1 or (x -> 0 ->> 'n')::int <> 1 then raise exception 'report: %', x; end if;

  -- someone else sees only their own
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c0e05');
  r := public.community_home();
  if jsonb_array_length(r -> 'groups') <> 1 or jsonb_array_length(r -> 'needs') <> 0 then
    raise exception 'another coach sees: %', r;
  end if;

  raise notice 'all checks passed';
end;
$$;

rollback;
