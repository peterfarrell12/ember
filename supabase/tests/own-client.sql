-- A coach as their own client: made in one step or by accepting their own invitation, never counted toward
-- their plan or a team's count, both sides of the one conversation told apart, and nobody told about themselves.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/own-client.sql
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
  return sqlerrm = why;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000aa01', 'coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000aa02', 'aoife@test.invalid'),
  ('00000000-0000-0000-0000-00000000aa03', 'second-coach@test.invalid'),
  ('00000000-0000-0000-0000-00000000aa04', 'third-coach@test.invalid');
-- the coach has a device, so a notification could be queued
insert into public.push_subs (user_id, kind, token) values
  ('00000000-0000-0000-0000-00000000aa01', 'web', 'https://push.test.invalid/own-coach');

do $$
declare
  me constant text := '00000000-0000-0000-0000-00000000aa01';
  own uuid; inv record; l public.coach_links; n integer; d jsonb; m public.coach_messages; other uuid;
begin
  -- the limits are on and the coach is on Starter (5 clients), with five people already invited
  update public.ember_settings set value = 'true'::jsonb where key = 'coach_limits';
  -- and plans are on sale to everyone, so a coach with none is held to the limit too
  update public.ember_settings set value = '"on"'::jsonb where key = 'plan_sales';
  insert into public.entitlements (user_id, product, source, status, tier)
    values (me::uuid, 'coach', 'stripe', 'active', 'starter'),
           ('00000000-0000-0000-0000-00000000aa03', 'coach', 'stripe', 'active', 'starter');
  perform pg_temp.as_user(me);
  for i in 1..5 loop
    perform public.coach_invite('Dara Coach', 'Client ' || i);
  end loop;
  if not pg_temp.refused($q$select public.coach_invite('Dara Coach', 'One too many')$q$, 'plan_limit') then
    raise exception 'the plan should be full at five';
  end if;

  -- a welcome waits for every new client
  perform public.coach_starter_save(jsonb_build_object('parts', jsonb_build_object('msg', jsonb_build_object('t', 'Welcome aboard.'))));

  -- with the plan full, the coach still becomes their own client, and gets what a new client gets
  own := public.coach_self_add('Dara Coach', 'Dara', '{"food": true, "training": true, "weight": true, "recovery": true}');
  select * into l from public.coach_links where id = own;
  if l.coach_id <> me::uuid or l.client_id <> me::uuid or l.status <> 'active' or l.accepted_at is null then
    raise exception 'the link should be the coach to themselves, active: %', row_to_json(l);
  end if;
  if l.client_name <> 'Dara' or (l.share ->> 'food')::boolean is not true then
    raise exception 'the name and what is shared should be as given: %', row_to_json(l);
  end if;
  if l.welcomed_at is null then raise exception 'the starter kit should have been handed over'; end if;
  select a.data into d from public.coach_assign a where a.link_id = own;
  if d -> 'msg' ->> 't' <> 'Welcome aboard.' then raise exception 'the welcome should be set: %', d; end if;

  -- never counted: the plan still says five, and the count the app is shown says five
  if public.coach_clients_used(me::uuid) <> 5 then
    raise exception 'their own link was counted: %', public.coach_clients_used(me::uuid);
  end if;
  if (public.my_plan() -> 'coach' ->> 'used')::int <> 5 then raise exception 'my_plan counted their own link'; end if;

  -- nobody is told they accepted their own invitation
  if exists (select 1 from public.push_queue where key = 'join:' || own) then
    raise exception 'a coach was told about themselves';
  end if;

  -- only one: a second is refused, and so is accepting an invitation of their own while it stands
  if not pg_temp.refused($q$select public.coach_self_add('Dara Coach', 'Dara', '{}')$q$, 'already_coached') then
    raise exception 'a second link to oneself was made';
  end if;

  -- the link is read through the API by its one person, on both sides
  set local role authenticated;
  select count(*) into n from public.coach_links where id = own;
  reset role;
  if n <> 1 then raise exception 'the coach cannot read their own link'; end if;

  -- the conversation: which side wrote a message is kept, and the coach's side is the default
  set local role authenticated;
  insert into public.coach_messages (link_id, body) values (own, 'From the coach');
  insert into public.coach_messages (link_id, body, side) values (own, 'From the client', 'client');
  reset role;
  select * into m from public.coach_messages where link_id = own and body = 'From the coach';
  if m.side is distinct from 'coach' then raise exception 'the coach''s side should be the default, got %', m.side; end if;
  select * into m from public.coach_messages where link_id = own and body = 'From the client';
  if m.side is distinct from 'client' then raise exception 'the client''s side was lost, got %', m.side; end if;
  -- each is announced as the other side would see it
  select count(*) into n from public.push_queue q where q.user_id = me::uuid and q.kind = 'msg' and q.title = 'Dara Coach';
  if n <> 1 then raise exception 'the coach''s message should reach the client once, got %', n; end if;
  select count(*) into n from public.push_queue q where q.user_id = me::uuid and q.kind = 'msg' and q.title = 'Dara';
  if n <> 1 then raise exception 'the client''s message should reach the coach once, got %', n; end if;

  -- the client's half of the link works: stop sharing and share again, and the coach is not told
  perform public.coach_link_update(own, 'pause');
  select * into l from public.coach_links where id = own;
  if l.status <> 'paused' then raise exception 'stopping sharing should pause it'; end if;
  if exists (select 1 from public.push_queue where key like 'left:' || own || ':%') then
    raise exception 'a coach was told they stopped sharing with themselves';
  end if;
  perform public.coach_link_update(own, 'resume');

  -- on any other link the side is always empty, whatever is sent
  select i.id, i.code into inv from public.coach_links i where i.coach_id = me::uuid and i.client_name = 'Client 1';
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000aa02');
  perform public.coach_accept(inv.code, 'Aoife', '{}');
  set local role authenticated;
  insert into public.coach_messages (link_id, body, side) values (inv.id, 'Hello coach', 'coach');
  reset role;
  select * into m from public.coach_messages where link_id = inv.id and body = 'Hello coach';
  if m.side is not null then raise exception 'a side was kept on an ordinary link: %', m.side; end if;
  -- an ordinary client is still announced
  if not exists (select 1 from public.push_queue where key = 'join:' || inv.id) then
    raise exception 'an ordinary client accepting should still tell the coach';
  end if;

  -- ending it: no former client's record of oneself, and nobody told
  perform pg_temp.as_user(me);
  perform public.coach_link_update(own, 'end');
  select * into l from public.coach_links where id = own;
  if l.status <> 'ended' then raise exception 'the coach could not end their own link'; end if;
  if exists (select 1 from public.coach_former where link_id = own) then
    raise exception 'a coach was kept as their own former client';
  end if;

  -- the other way in: a second coach makes an invitation and accepts it themselves, by its code
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000aa03');
  select i.id, i.code into inv from public.coach_invite('Second Coach', 'Me') i;
  d := public.coach_invite_info(inv.code);
  if (d ->> 'own')::boolean is not true then raise exception 'the invitation should say it is their own'; end if;
  other := public.coach_accept(inv.code, 'Me', '{"food": true}');
  select * into l from public.coach_links where id = other;
  if l.client_id <> l.coach_id or l.status <> 'active' then raise exception 'accepting their own invitation failed'; end if;
  if public.coach_clients_used('00000000-0000-0000-0000-00000000aa03') <> 0 then
    raise exception 'an accepted invitation of their own was counted';
  end if;
  -- someone who is their own client cannot also be someone else's: one coach at a time
  perform pg_temp.as_user(me);
  select i.id, i.code into inv from public.coach_links i where i.coach_id = me::uuid and i.client_name = 'Client 2';
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000aa03');
  if not pg_temp.refused(format('select public.coach_accept(%L, ''Me'', ''{}'')', inv.code), 'already_coached') then
    raise exception 'one coach at a time should still hold';
  end if;
  -- and someone coached by another cannot add themselves
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000aa02');
  if not pg_temp.refused($q$select public.coach_self_add('Aoife', 'Aoife', '{}')$q$, 'already_coached') then
    raise exception 'someone with a coach became their own client too';
  end if;

  -- a coach with no plan at all (limit 0 while limits are on) can still try the client's side
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000aa04');
  if not pg_temp.refused($q$select public.coach_invite('Third Coach', 'Someone')$q$, 'plan_limit') then
    raise exception 'a coach with no plan should not be able to invite';
  end if;
  perform public.coach_self_add('Third Coach', '', '{}');
  select * into l from public.coach_links where coach_id = '00000000-0000-0000-0000-00000000aa04';
  if l.client_name <> 'Third Coach' then raise exception 'the name should fall back to the coach''s: %', l.client_name; end if;

  -- a team's count of a coach's clients leaves the coach out
  perform pg_temp.as_user(me);
  perform public.coach_self_add('Dara Coach', 'Dara', '{}');
  insert into public.coach_teams (id, owner_id, name, owner_name)
    values ('30000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000aa03', 'The Team', 'Second Coach');
  insert into public.coach_team_members (team_id, coach_id, name, status, code, joined_at)
    values ('30000000-0000-0000-0000-0000000000a1', me::uuid, 'Dara Coach', 'active', 'TEAMOWN1', now());
  d := public.coach_team_mine();
  if (d ->> 'clients')::int <> 1 then raise exception 'the team count should be Aoife alone, got %', d ->> 'clients'; end if;
end;
$$;

select 'all checks passed' as result;
rollback;
