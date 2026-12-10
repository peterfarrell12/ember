-- A coach as their own client (owner's approval, 9 December 2026, of decision 2 in "Fixes from Cillian's
-- 9 Dec call: the plan": allow it). A coach wants to see exactly what a client sees: the welcome, an offer
-- arriving, a check-in to fill in. So a coach may be the client on one link of their own. Their own diary (the
-- Me side of the app) is then that client.
--
-- The rules:
--   - It never counts toward the coach's plan: not in coach_clients_used, not in the count coach_accept makes,
--     and not in a team's count of a coach's clients.
--   - It needs no place on the plan to be made: coach_self_add makes the link in one step, without an
--     invitation waiting. Accepting one's own invitation by its code works too.
--   - One coach at a time still holds (coach_links_one_coach): someone coached by another coach cannot also be
--     their own client.
--   - Both sides of the conversation are one account, so a message there says which side wrote it
--     (coach_messages.side). On every other link side is empty and nothing changes.
--   - Nobody is told about themselves: no "accepted your invitation", no "stopped sharing", and no former
--     client's record when it ends.
-- Everything else (the starter kit, what is set, check-ins, the shared copy) is the same link as any client's,
-- so the coach sees what a client would.

-- ---------- a link may be to oneself ----------
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.coach_links'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%coach_id <> client_id%'
  loop
    execute format('alter table public.coach_links drop constraint %I', c.conname);
  end loop;
end;
$$;

-- ---------- never counted ----------
create or replace function public.coach_clients_used(p_coach uuid) returns integer
  language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.coach_links l
   where l.coach_id = p_coach and l.status in ('invited', 'active', 'paused')
     and l.client_id is distinct from l.coach_id;
$$;

-- Accepting: as before (20261214100000_coach_starter_kit.sql), except that a coach may accept their own
-- invitation, which takes no place on their plan; and their own link is not counted against anyone else's.
create or replace function public.coach_accept(p_code text, p_name text, p_share jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  found public.coach_links;
  lim integer;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into found from public.coach_links l where l.code = upper(btrim(p_code)) and l.status = 'invited' for update;
  if found.id is null then raise exception 'not_found'; end if;
  if exists (select 1 from public.coach_links l where l.client_id = me and l.status in ('active', 'paused')) then
    raise exception 'already_coached';
  end if;
  if found.coach_id <> me then
    lim := public.coach_client_limit(found.coach_id);
    if lim is not null and (
      select count(*) from public.coach_links l
       where l.coach_id = found.coach_id and l.status in ('active', 'paused')
         and l.client_id is distinct from l.coach_id
    ) >= lim then
      raise exception 'coach_full';
    end if;
  end if;
  update public.coach_links l set
    client_id = me, status = 'active', accepted_at = now(),
    client_name = left(coalesce(nullif(btrim(p_name), ''), l.client_name, ''), 40),
    share = public.coach_share_clean(coalesce(p_share, '{}'::jsonb))
    where l.id = found.id;
  insert into public.coach_assign (link_id) values (found.id) on conflict do nothing;
  -- the welcome: never a reason for accepting to fail
  begin
    perform public.coach_starter_apply(found.id);
  exception when others then
    null;
  end;
  return found.id;
end;
$$;

-- A coach becomes their own client in one step: no invitation waits, so it needs no place on their plan.
-- They get what every new client of theirs gets (the starter kit), under the same rule as anyone's.
create function public.coach_self_add(p_coach_name text, p_name text, p_share jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  new_id uuid;
  new_code text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if char_length(btrim(coalesce(p_coach_name, ''))) not between 1 and 40 then raise exception 'not_allowed'; end if;
  if exists (select 1 from public.coach_links l where l.client_id = me and l.status in ('active', 'paused')) then
    raise exception 'already_coached';
  end if;
  for attempt in 1..8 loop
    new_code := public.new_coach_code();
    begin
      insert into public.coach_links (coach_id, client_id, code, status, coach_name, client_name, share, accepted_at)
        values (me, me, new_code, 'active', btrim(p_coach_name),
                left(coalesce(nullif(btrim(p_name), ''), btrim(p_coach_name)), 40),
                public.coach_share_clean(coalesce(p_share, '{}'::jsonb)), now())
        returning coach_links.id into new_id;
      exit;
    exception when unique_violation then
      -- the code was taken (try another), or two calls raced and the first one won
      if exists (select 1 from public.coach_links l where l.client_id = me and l.status in ('active', 'paused')) then
        raise exception 'already_coached';
      end if;
      new_id := null;
    end;
  end loop;
  if new_id is null then raise exception 'no_code'; end if;
  insert into public.coach_assign (link_id) values (new_id) on conflict do nothing;
  begin
    perform public.coach_starter_apply(new_id);
  exception when others then
    null;
  end;
  return new_id;
end;
$$;
revoke all on function public.coach_self_add(text, text, jsonb) from public, anon;
grant execute on function public.coach_self_add(text, text, jsonb) to authenticated;

-- ---------- which side wrote a message ----------
-- Only on a coach's link to themselves, where the sender is the same account either way. The app says which
-- view the message was written in; anything the server writes for the coach (a rule, a check-in's own message,
-- a broadcast) is the coach's. On every other link it is always empty.
alter table public.coach_messages add column side text check (side in ('coach', 'client'));
grant insert (link_id, body, ref, media, side) on public.coach_messages to authenticated;

create function public.coach_messages_side() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is not null and l.client_id = l.coach_id and new.sender = l.coach_id then
    new.side := coalesce(new.side, 'coach');
  else
    new.side := null;
  end if;
  return new;
end;
$$;
revoke all on function public.coach_messages_side() from public, anon, authenticated;
create trigger coach_messages_side before insert on public.coach_messages
  for each row execute function public.coach_messages_side();

-- The notification for a message: as in 20261225130700_chat_media.sql, with the side read on a coach's own
-- link, so what they write as the client reaches them as a client's message would.
create or replace function public.push_on_message() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
  what text := case new.media ->> 'k'
                 when 'video' then 'Sent you a video'
                 when 'voice' then 'Sent you a voice note'
                 when 'photo' then 'Sent you a photo'
                 else 'Sent you a message'
               end;
  words text := nullif(new.body, '');
begin
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is null or l.status = 'ended' then return new; end if;
  if new.sender = l.coach_id and new.side is distinct from 'client' then
    -- the check-in's own message on its day: the client is told "Your check-in is ready" by the round instead
    if new.ref ->> 'k' = 'ck' and new.ref ->> 'auto' = '1' then return new; end if;
    perform public.push_add(l.client_id, 'msg', 'msg:' || new.id, left(l.coach_name, 40), what,
                            'msg', 'msg:' || l.id, now(), words);
  elsif new.sender = l.client_id then
    perform public.push_add(l.coach_id, 'msg', 'msg:' || new.id, public.push_first(l.client_name),
                            what, 'msg:' || l.id, 'msg:' || l.id, now(), words);
  end if;
  return new;
exception when others then
  raise warning 'push_on_message: %', sqlerrm;
  return new;
end;
$$;

-- ---------- nobody is told about themselves ----------
-- An invitation accepted: to the coach, unless the coach accepted their own.
create or replace function public.push_on_accept() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if old.accepted_at is not null or new.accepted_at is null then return new; end if;
  if new.client_id = new.coach_id then return new; end if;
  perform public.push_add(new.coach_id, 'joined', 'join:' || new.id, public.push_first(new.client_name),
                          'Accepted your invitation', 'c:' || new.id, 'c:' || new.id);
  return new;
exception when others then
  raise warning 'push_on_accept: %', sqlerrm;
  return new;
end;
$$;

-- Sharing stopped or the coaching ended: as in 20261224100000_coaching_ends.sql, and nothing at all for a
-- coach's link to themselves (no notification, and no former client's record of oneself).
create or replace function public.coach_links_on_part() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.client_id = new.coach_id then return new; end if;
  if new.status = 'paused' and old.status = 'active' then
    perform public.push_add(new.coach_id, 'joined', 'left:' || new.id || ':' || extract(epoch from now())::bigint,
                            public.push_first(new.client_name), 'Stopped sharing with you', 'c:' || new.id, 'c:' || new.id);
  elsif new.status = 'ended' and old.status in ('active', 'paused') then
    insert into public.coach_former (coach_id, link_id, name, started_at, ended_at, why)
      values (new.coach_id, new.id, new.client_name, new.accepted_at, coalesce(new.ended_at, now()),
              coalesce(new.ended_by, 'client'))
      on conflict (link_id) do nothing;
    if new.ended_by is distinct from 'coach' then
      perform public.push_add(new.coach_id, 'joined', 'gone:' || new.id, public.push_first(new.client_name),
                              'Ended their coaching with you', 'former', 'c:' || new.id);
    end if;
  end if;
  return new;
exception when others then
  raise warning 'coach_links_on_part: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.coach_links_on_gone() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if old.status not in ('active', 'paused') or old.client_id is null then return old; end if;
  if old.client_id = old.coach_id then return old; end if;
  if not exists (select 1 from auth.users u where u.id = old.coach_id) then return old; end if;
  insert into public.coach_former (coach_id, link_id, name, started_at, ended_at, why)
    values (old.coach_id, old.id, old.client_name, old.accepted_at, now(), 'deleted')
    on conflict (link_id) do nothing;
  perform public.push_add(old.coach_id, 'joined', 'gone:' || old.id, public.push_first(old.client_name),
                          'Deleted their Ember account', 'former', 'c:' || old.id);
  return old;
exception when others then
  raise warning 'coach_links_on_gone: %', sqlerrm;
  return old;
end;
$$;

-- ---------- a team's count of a coach's clients leaves the coach out ----------
-- As in 20261226100000_coach_teams.sql.
create or replace function public.coach_team_mine() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
begin
  if me is null then return null; end if;
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is not null then
    return jsonb_build_object(
      'role', 'owner', 'id', t.id, 'name', t.name, 'owner_name', t.owner_name,
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', m.id, 'coach', m.coach_id, 'name', m.name, 'status', m.status,
                 'code', case when m.status = 'invited' then m.code end,
                 'joined_at', m.joined_at,
                 'clients', (select count(*) from public.coach_links l
                              where l.coach_id = m.coach_id and l.status = 'active' and l.client_id is not null
                                and l.client_id <> l.coach_id),
                 'agreed', (select count(*) from public.coach_links l
                             where l.coach_id = m.coach_id and l.status = 'active' and l.team_ok = t.id
                               and l.client_id <> l.coach_id))
               order by m.status, m.created_at)
          from public.coach_team_members m where m.team_id = t.id), '[]'::jsonb));
  end if;
  select x.* into t from public.coach_teams x where x.id = public.coach_team_of(me);
  if t.id is null then return null; end if;
  return jsonb_build_object(
    'role', 'coach', 'id', t.id, 'name', t.name, 'owner_name', t.owner_name,
    'clients', (select count(*) from public.coach_links l
                 where l.coach_id = me and l.status = 'active' and l.client_id is not null
                   and l.client_id <> l.coach_id),
    'agreed', (select count(*) from public.coach_links l
                where l.coach_id = me and l.status = 'active' and l.team_ok = t.id
                  and l.client_id <> l.coach_id));
end;
$$;
