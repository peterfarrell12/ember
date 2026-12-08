-- How coaching ends: who ended it is written down, the coach keeps a short record of a former client, and is
-- told (once a device is registered) when a client stops sharing, ends it or deletes their account.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/coaching-ends.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000ee01', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000ee02', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000ee03', 'brian@test.invalid'),
  ('00000000-0000-0000-0000-00000000ee04', 'ciara@test.invalid'),
  ('00000000-0000-0000-0000-00000000ee05', 'other-coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000ee06', 'dara@test.invalid');
insert into public.coach_links (id, coach_id, client_id, code, status, coach_name, client_name, accepted_at) values
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000ee02', 'EN1', 'active', 'Coach', 'Aoife Byrne', now() - interval '30 days'),
  ('10000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000ee03', 'EN2', 'active', 'Coach', 'Brian', now() - interval '20 days'),
  ('10000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000ee04', 'EN3', 'active', 'Coach', 'Ciara', now() - interval '10 days'),
  ('10000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-00000000ee05', '00000000-0000-0000-0000-00000000ee06', 'EN4', 'active', 'Other', 'Dara', now() - interval '10 days'),
  ('10000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-00000000ee01', null, 'EN5', 'invited', 'Coach', 'Never came', null);
-- the coach has a device, so a notification can be queued
insert into public.push_subs (user_id, kind, token) values
  ('00000000-0000-0000-0000-00000000ee01', 'web', 'https://push.test.invalid/ends-coach');

do $$
declare l public.coach_links; f public.coach_former; n integer; q record;
begin
  -- a client stops sharing: when is written down, the coach is told, and nothing is kept as "former"
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ee02');
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000e1', 'pause');
  select * into l from public.coach_links where id = '10000000-0000-0000-0000-0000000000e1';
  if l.status <> 'paused' or l.paused_at is null then raise exception 'stopping sharing should be dated'; end if;
  select count(*) into n from public.push_queue where user_id = '00000000-0000-0000-0000-00000000ee01' and key like 'left:%';
  if n <> 1 then raise exception 'the coach should be told once that sharing stopped, got %', n; end if;
  select * into q from public.push_queue where user_id = '00000000-0000-0000-0000-00000000ee01' and key like 'left:%';
  if q.title <> 'Aoife' or q.body <> 'Stopped sharing with you' then
    raise exception 'a first name and what happened, nothing else: % / %', q.title, q.body;
  end if;
  if exists (select 1 from public.coach_former) then raise exception 'stopping sharing is not the coaching ending'; end if;
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000e1', 'resume');
  select * into l from public.coach_links where id = '10000000-0000-0000-0000-0000000000e1';
  if l.status <> 'active' or l.paused_at is not null then raise exception 'sharing again clears the date'; end if;

  -- the coach ends it: written down as the coach's, kept as a former client, and nobody is notified
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ee01');
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000e1', 'end');
  select * into l from public.coach_links where id = '10000000-0000-0000-0000-0000000000e1';
  if l.status <> 'ended' or l.ended_by <> 'coach' then raise exception 'ended by the coach, got % %', l.status, l.ended_by; end if;
  select * into f from public.coach_former where link_id = l.id;
  if f.id is null or f.name <> 'Aoife Byrne' or f.why <> 'coach' or f.started_at is null then
    raise exception 'the former client record is wrong: %', row_to_json(f);
  end if;
  if exists (select 1 from public.push_queue where key = 'gone:' || l.id) then
    raise exception 'a coach is not notified of what they did themselves';
  end if;

  -- the database still lets a client end it (nobody is held on a link): the coach is told
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ee03');
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000e2', 'end');
  select * into l from public.coach_links where id = '10000000-0000-0000-0000-0000000000e2';
  if l.ended_by <> 'client' then raise exception 'ended by the client, got %', l.ended_by; end if;
  if (select why from public.coach_former where link_id = l.id) <> 'client' then raise exception 'former: ended by the client'; end if;
  select * into q from public.push_queue where key = 'gone:' || l.id;
  if q.title <> 'Brian' or q.body <> 'Ended their coaching with you' then raise exception 'the coach should be told: %', row_to_json(q); end if;

  -- an invitation withdrawn was never coaching: no record
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ee01');
  perform public.coach_link_update('10000000-0000-0000-0000-0000000000e5', 'end');
  if exists (select 1 from public.coach_former where link_id = '10000000-0000-0000-0000-0000000000e5') then
    raise exception 'a withdrawn invitation is not a former client';
  end if;

  -- who reads the list: the coach, and nobody else
  select count(*) into n from public.coach_former where coach_id = '00000000-0000-0000-0000-00000000ee01';
  if n <> 2 then raise exception 'two former clients so far, got %', n; end if;
end $$;

-- as the people themselves, through the row rules
set local role authenticated;
do $$
declare n integer;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ee02');
  select count(*) into n from public.coach_former;
  if n <> 0 then raise exception 'a former client must not read the coach''s list, saw %', n; end if;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ee05');
  select count(*) into n from public.coach_former;
  if n <> 0 then raise exception 'another coach must not read the list, saw %', n; end if;
  delete from public.coach_former;
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000ee01');
  select count(*) into n from public.coach_former;
  if n <> 2 then raise exception 'the coach reads their own two, got %', n; end if;
  begin
    insert into public.coach_former (coach_id, link_id, name, why)
      values ('00000000-0000-0000-0000-00000000ee01', gen_random_uuid(), 'Made up', 'coach');
    raise exception 'a coach must not be able to write a record';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.coach_former set name = 'Changed';
    raise exception 'a coach must not be able to change a record';
  exception when insufficient_privilege then null;
  end;
  -- and may delete one
  delete from public.coach_former where link_id = '10000000-0000-0000-0000-0000000000e2';
  select count(*) into n from public.coach_former;
  if n <> 1 then raise exception 'one record deleted, % left', n; end if;
end $$;
reset role;

-- a client's account is deleted: the coach is told and keeps the short record
delete from auth.users where id = '00000000-0000-0000-0000-00000000ee04';
do $$
declare f public.coach_former; q record;
begin
  if exists (select 1 from public.coach_links where id = '10000000-0000-0000-0000-0000000000e3') then
    raise exception 'the link should have gone with the account';
  end if;
  select * into f from public.coach_former where link_id = '10000000-0000-0000-0000-0000000000e3';
  if f.id is null or f.name <> 'Ciara' or f.why <> 'deleted' then raise exception 'a deleted account leaves a record: %', row_to_json(f); end if;
  select * into q from public.push_queue where key = 'gone:10000000-0000-0000-0000-0000000000e3';
  if q.title <> 'Ciara' or q.body <> 'Deleted their Ember account' then raise exception 'the coach should be told: %', row_to_json(q); end if;
end $$;

-- a coach's own account is deleted: it goes cleanly, and leaves nothing behind
delete from auth.users where id = '00000000-0000-0000-0000-00000000ee05';
delete from auth.users where id = '00000000-0000-0000-0000-00000000ee01';
do $$
begin
  if exists (select 1 from public.coach_former) then raise exception 'a deleted coach leaves no former clients'; end if;
  if exists (select 1 from public.coach_links where code like 'EN%') then raise exception 'the links should be gone'; end if;
end $$;

select 'all checks passed' as result;
rollback;
