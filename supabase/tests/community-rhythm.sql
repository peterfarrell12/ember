-- Community, round 2: a weekly post goes once a week in the coach's own words and never into a closed group;
-- a weekly post made after its time this week waits for next week; a call and a poll are the coach's only; a member
-- answers once and can change it; a poll's counts are shown only after answering, and nobody is ever told who;
-- leaving takes a member's answers with them. Runs in one transaction and rolls everything back. Against the local
-- Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/community-rhythm.sql
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000c1e01', 'coach@rhy.invalid'),
  ('00000000-0000-0000-0000-0000000c1e02', 'aoife@rhy.invalid'),
  ('00000000-0000-0000-0000-0000000c1e03', 'conor@rhy.invalid'),
  ('00000000-0000-0000-0000-0000000c1e05', 'other@rhy.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('c1e00000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c1e01', '00000000-0000-0000-0000-0000000c1e02', 'RHYAAAA1', 'active', 'Dara', 'Aoife Byrne'),
  ('c1e00000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000c1e01', '00000000-0000-0000-0000-0000000c1e03', 'RHYAAAA2', 'active', 'Dara', 'Conor Walsh');

do $$
declare
  u_coach constant text := '00000000-0000-0000-0000-0000000c1e01';
  u_aoife constant text := '00000000-0000-0000-0000-0000000c1e02';
  u_conor constant text := '00000000-0000-0000-0000-0000000c1e03';
  coach constant uuid := '00000000-0000-0000-0000-0000000c1e01';
  l1 constant uuid := 'c1e00000-0000-0000-0000-000000000001';
  l2 constant uuid := 'c1e00000-0000-0000-0000-000000000002';
  chat uuid;
  shut uuid;
  rid uuid;
  poll bigint;
  call bigint;
  oldcall bigint;
  n int;
  r jsonb;
  dow int := extract(dow from now() at time zone 'UTC');
  ok boolean;
begin
  insert into public.coach_groups (coach_id, name, kind) values (coach, 'January group', 'chat') returning id into chat;
  insert into public.coach_groups (coach_id, name, kind, closed) values (coach, 'Old group', 'chat', true) returning id into shut;
  insert into public.coach_group_members (group_id, link_id, state, name, joined_at) values
    (chat, l1, 'joined', 'Aoife', now() - interval '5 days'),
    (chat, l2, 'joined', 'Conor B', now() - interval '5 days');

  -- the weekly post: one due today at midnight UTC, one for a closed group, one for a day not come
  insert into public.coach_group_rhythms (group_id, wd, tm, tz, body) values
    (chat, dow, '00:00', 'UTC', 'Monday check: one win from last week?') returning id into rid;
  insert into public.coach_group_rhythms (group_id, wd, tm, tz, body) values (shut, dow, '00:00', 'UTC', 'Never sent');
  n := public.coach_group_rhythm_tick();
  if n <> 1 then raise exception 'one weekly post goes, got %', n; end if;
  if (select count(*) from public.coach_group_posts p where p.group_id = chat and p.body = 'Monday check: one win from last week?'
        and p.link_id is null and p.author = coach and p.ref ->> 'k' = 'auto') <> 1 then
    raise exception 'the weekly post is the coach''s, marked as automatic';
  end if;
  if exists (select 1 from public.coach_group_posts p where p.group_id = shut) then raise exception 'a closed group gets nothing'; end if;
  if public.coach_group_rhythm_tick() <> 0 then raise exception 'once a week, not twice'; end if;

  perform pg_temp.as_user(u_coach);
  -- made today after its time: waits for next week
  rid := public.coach_group_rhythm_save(chat, null, dow, '00:00', 'UTC', 'Friday photo', false, true);
  if (select last_week from public.coach_group_rhythms where id = rid) is null then
    raise exception 'a weekly post made after this week''s time starts next week';
  end if;
  if public.coach_group_rhythm_tick() <> 0 then raise exception 'nothing goes at once when it is made'; end if;
  if jsonb_array_length(public.coach_group_rhythms_mine(chat)) <> 2 then raise exception 'the coach lists them'; end if;
  rid := public.coach_group_rhythm_save(chat, null, (dow + 1) % 7, '09:00', 'Not/AZone', 'Third', false, true);
  if (select tz from public.coach_group_rhythms where id = rid) <> 'Europe/Dublin' then raise exception 'an unknown zone is Dublin'; end if;
  ok := false;
  begin
    perform public.coach_group_rhythm_save(chat, null, 1, '09:00', 'UTC', 'Fourth', false, true);
  exception when others then ok := sqlerrm = 'full';
  end;
  if not ok then raise exception 'three a group at most'; end if;
  if not public.coach_group_rhythm_delete(rid) then raise exception 'the coach deletes one'; end if;

  -- a call and a poll, the coach's
  poll := public.coach_group_say(chat, 'Which day suits for the long walk?',
            jsonb_build_object('k', 'poll', 'o', jsonb_build_array('Saturday', 'Sunday', 'Either')));
  call := public.coach_group_say(chat, 'Live Q and A',
            jsonb_build_object('k', 'call', 't', 'Live Q and A', 'at', now() + interval '2 days', 'mins', 30, 'url', 'https://meet.example.com/abc'));
  oldcall := public.coach_group_say(chat, '',
            jsonb_build_object('k', 'call', 't', 'Last week', 'at', now() + interval '1 minute', 'mins', 30, 'place', 'The park'));
  update public.coach_group_posts set ref = jsonb_set(ref, '{at}', to_jsonb(now() - interval '1 day')) where id = oldcall;
  ok := false;
  begin
    perform public.coach_group_say(chat, 'Bad', jsonb_build_object('k', 'poll', 'o', jsonb_build_array('Only one')));
  exception when others then ok := sqlerrm = 'ref';
  end;
  if not ok then raise exception 'a poll needs two options'; end if;
  ok := false;
  begin
    perform public.coach_group_say(chat, '', jsonb_build_object('k', 'call', 't', 'x', 'at', now(), 'mins', 30, 'url', 'http://insecure.example.com'));
  exception when others then ok := sqlerrm = 'ref';
  end;
  if not ok then raise exception 'a call link is https'; end if;

  -- a member may not post one
  perform pg_temp.as_user(u_aoife);
  ok := false;
  begin
    perform public.coach_group_say(chat, 'My poll', jsonb_build_object('k', 'poll', 'o', jsonb_build_array('a', 'b')));
  exception when others then ok := sqlerrm = 'ref';
  end;
  if not ok then raise exception 'only the coach posts a poll'; end if;

  -- before answering a poll, no counts; a call's count at once
  r := public.coach_group_tallies(chat);
  if jsonb_array_length(r) <> 3 then raise exception 'three calls and polls, got %', r; end if;
  if (select x -> 'shown' from jsonb_array_elements(r) x where (x ->> 'post')::bigint = poll) <> 'false'::jsonb
     or (select jsonb_array_length(x -> 'n') from jsonb_array_elements(r) x where (x ->> 'post')::bigint = poll) <> 0 then
    raise exception 'a poll''s counts wait until the member answers: %', r;
  end if;
  r := public.coach_group_vote(poll, 1);
  if r -> 'n' <> '[0,1,0]'::jsonb or (r ->> 'mine')::int <> 1 then raise exception 'answered: the counts show, %', r; end if;
  if r::text ~ 'Aoife|c1e00000' then raise exception 'nobody is told who: %', r; end if;
  r := public.coach_group_vote(poll, 0);
  if r -> 'n' <> '[1,0,0]'::jsonb then raise exception 'an answer can change, %', r; end if;
  r := public.coach_group_vote(call, 0);
  if r -> 'n' <> '[1,0]'::jsonb then raise exception 'going, %', r; end if;
  ok := false;
  begin
    perform public.coach_group_vote(oldcall, 0);
  exception when others then ok := sqlerrm = 'past';
  end;
  if not ok then raise exception 'a call that has started takes no answer'; end if;
  ok := false;
  begin
    perform public.coach_group_vote(poll, 5);
  exception when others then ok := sqlerrm = 'choice';
  end;
  if not ok then raise exception 'only one of the options'; end if;

  -- Hub's list: the call to come and the poll, with Aoife's own answers only; the call that has ended is not in it
  r := public.coach_group_asks_mine();
  if jsonb_array_length(r) <> 2 then raise exception 'one call and one poll in Hub, got %', r; end if;
  if (select (x ->> 'mine')::int from jsonb_array_elements(r) x where x ->> 'k' = 'poll') <> 0
     or (select x ->> 'name' from jsonb_array_elements(r) x where x ->> 'k' = 'poll') <> 'Aoife' then
    raise exception 'her own answer and the name she chose, %', r;
  end if;

  perform pg_temp.as_user(u_conor);
  r := public.coach_group_asks_mine();
  if (select x -> 'mine' from jsonb_array_elements(r) x where x ->> 'k' = 'poll') <> 'null'::jsonb then
    raise exception 'Conor has not answered yet, and is not told Aoife did: %', r;
  end if;
  perform public.coach_group_vote(poll, 2);
  perform public.coach_group_vote(call, 1);

  -- the coach sees the counts, never who
  perform pg_temp.as_user(u_coach);
  r := public.coach_group_tallies(chat);
  if (select x -> 'n' from jsonb_array_elements(r) x where (x ->> 'post')::bigint = poll) <> '[1,0,1]'::jsonb
     or (select x -> 'n' from jsonb_array_elements(r) x where (x ->> 'post')::bigint = call) <> '[1,1]'::jsonb then
    raise exception 'the coach sees counts, %', r;
  end if;

  -- another coach reads nothing
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000c1e05');
  ok := false;
  begin
    perform public.coach_group_tallies(chat);
  exception when others then ok := sqlerrm = 'not_found';
  end;
  if not ok then raise exception 'another coach reads no counts'; end if;
  if jsonb_array_length(public.coach_group_rhythms_mine(null)) <> 0 then raise exception 'nor another coach''s weekly posts'; end if;

  -- leaving takes the answers
  reset role;
  update public.coach_group_members set state = 'declined' where group_id = chat and link_id = l2;
  if exists (select 1 from public.coach_group_answers where link_id = l2) then raise exception 'leaving takes the answers'; end if;
end;
$$;

select 'all checks passed';
rollback;
