-- A message sent twice under one id is one message: the second insert is refused as a duplicate, an older app that
-- sends no id still works, and the same id from someone else is their own. A group message asked for again answers
-- with the one already there. Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/send-once.sql
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000c1d01', 'coach@once.invalid'),
  ('00000000-0000-0000-0000-0000000c1d02', 'aoife@once.invalid'),
  ('00000000-0000-0000-0000-0000000c1d03', 'other@once.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name) values
  ('c1d00000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c1d01', '00000000-0000-0000-0000-0000000c1d02', 'ONCEAAA1', 'active', 'Dara', 'Aoife Byrne');
insert into public.coach_groups (id, coach_id, name, kind) values
  ('c1d00000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000c1d01', 'January group', 'chat');
insert into public.coach_group_members (group_id, link_id, state, name, joined_at) values
  ('c1d00000-0000-0000-0000-0000000000a1', 'c1d00000-0000-0000-0000-000000000001', 'joined', 'Aoife', now());

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
set local role authenticated;

do $$
declare
  coach constant text := '00000000-0000-0000-0000-0000000c1d01';
  aoife constant text := '00000000-0000-0000-0000-0000000c1d02';
  other constant text := '00000000-0000-0000-0000-0000000c1d03';
  l constant uuid := 'c1d00000-0000-0000-0000-000000000001';
  g constant uuid := 'c1d00000-0000-0000-0000-0000000000a1';
  c1 constant uuid := gen_random_uuid();
  a bigint;
  b bigint;
  ok boolean;
begin
  perform pg_temp.as_user(aoife);
  insert into public.coach_messages (link_id, body, cid) values (l, 'Session done', c1);
  ok := false;
  begin
    insert into public.coach_messages (link_id, body, cid) values (l, 'Session done', c1);
  exception when unique_violation then ok := true;
  end;
  if not ok then raise exception 'the same id twice must be refused'; end if;
  if (select count(*) from public.coach_messages where link_id = l) <> 1 then raise exception 'there once'; end if;

  -- an older app sends no id: two alike are two messages, as they always were
  insert into public.coach_messages (link_id, body) values (l, 'Hi'), (l, 'Hi');
  if (select count(*) from public.coach_messages where link_id = l and body = 'Hi') <> 2 then raise exception 'no id, no rule'; end if;

  -- an id is its writer's own: the coach using the same one is not refused
  perform pg_temp.as_user(coach);
  insert into public.coach_messages (link_id, body, cid) values (l, 'Well done', c1);

  -- a group: the same id answers with the message that is there
  perform pg_temp.as_user(aoife);
  a := public.coach_group_say_once(c1, g, 'Morning all');
  b := public.coach_group_say_once(c1, g, 'Morning all');
  if a is null or a <> b then raise exception 'the same message, got % and %', a, b; end if;
  b := public.coach_group_say_once(gen_random_uuid(), g, 'Morning all');
  if a = b then raise exception 'a new id is a new message'; end if;

  -- who may write is still coach_group_say's to decide
  perform pg_temp.as_user(other);
  ok := false;
  begin
    perform public.coach_group_say_once(gen_random_uuid(), g, 'Let me in');
  exception when others then ok := true;
  end;
  if not ok then raise exception 'someone outside the group cannot write in it'; end if;
end;
$$;

reset role;
do $$
begin
  if (select count(*) from public.coach_group_posts where group_id = 'c1d00000-0000-0000-0000-0000000000a1' and body = 'Morning all') <> 2 then
    raise exception 'two messages in the group';
  end if;
  if has_function_privilege('anon', 'public.coach_group_say_once(uuid, uuid, text, jsonb, text, bigint, boolean, timestamptz)', 'execute') then
    raise exception 'nobody signed out can write';
  end if;
end;
$$;
rollback;
\echo 'send once: ok'
