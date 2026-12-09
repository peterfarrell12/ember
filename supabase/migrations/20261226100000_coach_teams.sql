-- Coaching teams (Cillian's feedback of 8 December 2026, piece C1; the owner's approval to build the same day).
--
-- A coaching business can be several coaches under one owner. Each client still belongs to one coach: the
-- link, what is shared and everything the coach sets are unchanged. What a team adds is one more reader, the
-- team's owner, and only for a client who has said yes:
--
--   coach_teams         one row per team, owned by one coach
--   coach_team_members  the coaches the owner invited, each joining with a code, as a client joins a coach
--   coach_links.team_ok the team a CLIENT has agreed may see what they share with their coach. Empty until
--                       they switch it on, and only they can. It names the team, so a coach moving to another
--                       team, or a new team, asks again.
--
-- The rules that hold:
--   * The owner reads the same things the coach reads and nothing more: the copy the client's own app sends
--     (coach_status), the weekly summaries, the check-ins and the conversation. Never the client's rows.
--   * Only while the link is active, the coach is an active member and the client has agreed. A client who
--     stops sharing with their coach has stopped for the owner too, at once.
--   * Never a client's cycle (it is shared with one coach, on a screen of its own) and never a progress
--     photo (shared one at a time, with one coach).
--   * A client who has not agreed is not named to the owner: the owner is told how many of a coach's clients
--     there are, and how many agreed.
--   * The owner may message a client who agreed. It goes into the one conversation the client and their coach
--     already read, written as the owner, so nothing is said behind the coach's back.
--   * The owner changes nothing for a client: every function that sets something still asks for the coach.
--   * A coach in a team does not see another coach's clients.
--
-- Nobody reads these tables through the API: everything goes through the coach_team_* functions below.

create table public.coach_teams (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null unique references auth.users on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  -- the owner's name as coaches and clients read it
  owner_name text not null check (char_length(btrim(owner_name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.coach_team_members (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.coach_teams on delete cascade,
  coach_id   uuid references auth.users on delete cascade,
  code       text not null unique,
  name       text not null default '' check (char_length(name) <= 40),
  status     text not null default 'invited' check (status in ('invited', 'active')),
  created_at timestamptz not null default now(),
  joined_at  timestamptz
);
create index coach_team_members_team on public.coach_team_members (team_id, status);
-- a coach is in one team at a time
create unique index coach_team_members_one on public.coach_team_members (coach_id) where status = 'active';

alter table public.coach_teams enable row level security;
alter table public.coach_team_members enable row level security;
revoke all on public.coach_teams from anon, authenticated;
revoke all on public.coach_team_members from anon, authenticated;

alter table public.coach_links
  add column if not exists team_ok uuid references public.coach_teams on delete set null,
  add column if not exists team_ok_at timestamptz;

-- ---------- who is in which team ----------
-- the team a coach is an active member of (not the one they own)
create function public.coach_team_of(p_coach uuid) returns uuid
  language sql stable security definer set search_path = ''
as $$
  select m.team_id from public.coach_team_members m where m.coach_id = p_coach and m.status = 'active';
$$;
revoke all on function public.coach_team_of(uuid) from public, anon, authenticated;

-- May this person, as a team's owner, see this link? The one place the rule is written.
create function public.coach_team_sees(p_link uuid, p_who uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from public.coach_links l
      join public.coach_teams t on t.id = l.team_ok and t.owner_id = p_who
      join public.coach_team_members m on m.team_id = t.id and m.coach_id = l.coach_id and m.status = 'active'
     where l.id = p_link and l.status = 'active' and l.client_id is not null
  );
$$;
revoke all on function public.coach_team_sees(uuid, uuid) from public, anon, authenticated;

-- a coach who leaves a team, or is removed from it, takes their clients' agreement with them
create function public.coach_team_member_gone() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if old.coach_id is not null then
    update public.coach_links l set team_ok = null, team_ok_at = null
     where l.coach_id = old.coach_id and l.team_ok = old.team_id;
  end if;
  return old;
end;
$$;
create trigger coach_team_member_gone after delete on public.coach_team_members
  for each row execute function public.coach_team_member_gone();

-- ---------- the owner: making and keeping a team ----------
create function public.coach_team_make(p_name text, p_owner_name text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  new_id uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if public.coach_team_of(me) is not null then raise exception 'in_team'; end if;
  if exists (select 1 from public.coach_teams t where t.owner_id = me) then raise exception 'has_team'; end if;
  insert into public.coach_teams (owner_id, name, owner_name)
    values (me, left(btrim(coalesce(p_name, '')), 40), left(btrim(coalesce(p_owner_name, '')), 40))
    returning id into new_id;
  return new_id;
end;
$$;

create function public.coach_team_set(p_name text, p_owner_name text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  update public.coach_teams t
     set name = left(btrim(coalesce(p_name, '')), 40), owner_name = left(btrim(coalesce(p_owner_name, '')), 40)
   where t.owner_id = me;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- Invite a coach: a code to hand over, as a client is invited. At most 20 coaches in a team.
create function public.coach_team_invite(p_name text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  team uuid;
  new_id uuid;
  new_code text;
begin
  select t.id into team from public.coach_teams t where t.owner_id = me;
  if team is null then raise exception 'not_found'; end if;
  if (select count(*) from public.coach_team_members m where m.team_id = team) >= 20 then
    raise exception 'too_many';
  end if;
  for attempt in 1..8 loop
    new_code := public.new_coach_code();
    begin
      insert into public.coach_team_members (team_id, code, name)
        values (team, new_code, left(btrim(coalesce(p_name, '')), 40))
        returning id into new_id;
      exit;
    exception when unique_violation then
      new_id := null;
    end;
  end loop;
  if new_id is null then raise exception 'no_code'; end if;
  return jsonb_build_object('id', new_id, 'code', new_code);
end;
$$;

-- The owner takes a coach out of the team, or takes back an invitation.
create function public.coach_team_remove(p_member uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  delete from public.coach_team_members m
   using public.coach_teams t
   where m.id = p_member and t.id = m.team_id and t.owner_id = me;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- The owner closes the team: every coach is out of it and every client's agreement goes with it.
create function public.coach_team_drop() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  delete from public.coach_teams t where t.owner_id = me;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- ---------- a coach: joining and leaving ----------
-- Who an invitation to a team is from, for the screen that asks whether to join.
create function public.coach_team_peek(p_code text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select t2.* into t
    from public.coach_team_members m join public.coach_teams t2 on t2.id = m.team_id
   where m.code = upper(btrim(p_code)) and m.status = 'invited';
  if t.id is null then raise exception 'not_found'; end if;
  return jsonb_build_object('team', t.name, 'owner', t.owner_name, 'own', t.owner_id = me);
end;
$$;

create function public.coach_team_join(p_code text, p_name text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  found public.coach_team_members;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into found from public.coach_team_members m
   where m.code = upper(btrim(p_code)) and m.status = 'invited' for update;
  if found.id is null then raise exception 'not_found'; end if;
  if exists (select 1 from public.coach_teams t where t.id = found.team_id and t.owner_id = me) then
    raise exception 'own_invite';
  end if;
  if exists (select 1 from public.coach_teams t where t.owner_id = me) then raise exception 'has_team'; end if;
  if public.coach_team_of(me) is not null then raise exception 'in_team'; end if;
  update public.coach_team_members m
     set coach_id = me, status = 'active', joined_at = now(),
         name = left(coalesce(nullif(btrim(p_name), ''), m.name, ''), 40)
   where m.id = found.id;
  return found.team_id;
end;
$$;

create function public.coach_team_leave() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  delete from public.coach_team_members m where m.coach_id = me and m.status = 'active';
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- The team the caller owns or is in, or null. The owner gets the coaches, each with how many clients they
-- have and how many of those agreed; a coach gets the team's name, its owner's name and their own two counts.
create function public.coach_team_mine() returns jsonb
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
                              where l.coach_id = m.coach_id and l.status = 'active' and l.client_id is not null),
                 'agreed', (select count(*) from public.coach_links l
                             where l.coach_id = m.coach_id and l.status = 'active' and l.team_ok = t.id))
               order by m.status, m.created_at)
          from public.coach_team_members m where m.team_id = t.id), '[]'::jsonb));
  end if;
  select x.* into t from public.coach_teams x where x.id = public.coach_team_of(me);
  if t.id is null then return null; end if;
  return jsonb_build_object(
    'role', 'coach', 'id', t.id, 'name', t.name, 'owner_name', t.owner_name,
    'clients', (select count(*) from public.coach_links l
                 where l.coach_id = me and l.status = 'active' and l.client_id is not null),
    'agreed', (select count(*) from public.coach_links l
                where l.coach_id = me and l.status = 'active' and l.team_ok = t.id));
end;
$$;

-- ---------- the client's say ----------
-- For someone with a coach: the team that coach works in, and whether they have agreed to its owner seeing
-- what they share. Null when their coach is in no team.
create function public.coach_team_for_me() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_links;
  t public.coach_teams;
begin
  select * into l from public.coach_links x where x.client_id = me and x.status in ('active', 'paused');
  if l.id is null then return null; end if;
  select x.* into t from public.coach_teams x where x.id = public.coach_team_of(l.coach_id);
  if t.id is null then return null; end if;
  return jsonb_build_object('id', t.id, 'name', t.name, 'owner_name', t.owner_name,
                            'ok', l.team_ok is not distinct from t.id, 'at', l.team_ok_at);
end;
$$;

-- The client switches it on or off. On names the team their coach is in today; off takes it away at once.
create function public.coach_team_agree(p_on boolean) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_links;
  team uuid;
begin
  select * into l from public.coach_links x where x.client_id = me and x.status in ('active', 'paused') for update;
  if l.id is null then raise exception 'no_coach'; end if;
  if not coalesce(p_on, false) then
    update public.coach_links x set team_ok = null, team_ok_at = null where x.id = l.id;
    return false;
  end if;
  team := public.coach_team_of(l.coach_id);
  if team is null then raise exception 'not_found'; end if;
  update public.coach_links x set team_ok = team, team_ok_at = now() where x.id = l.id;
  return true;
end;
$$;

-- ---------- what the owner reads ----------
-- Every client who agreed, across the team's coaches: who they are with, what they share and the short
-- summary their app sends. Never their cycle. The full copy is asked for one client at a time.
create function public.coach_team_clients() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  team uuid;
begin
  select t.id into team from public.coach_teams t where t.owner_id = me;
  if team is null then raise exception 'not_found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'link', l.id, 'coach', l.coach_id, 'uid', l.client_id,
             'name', coalesce(nullif(s.data ->> 'name', ''), nullif(l.client_name, ''), 'Client'),
             'share', l.share - 'cycle', 'since', l.accepted_at, 'at', s.updated_at,
             'goal', coalesce(s.data ->> 'goal', ''),
             'st', coalesce(s.data -> 'st', '{}'::jsonb), 'ev', coalesce(s.data -> 'ev', '[]'::jsonb),
             'ck', (select jsonb_build_object('week', c.week, 'at', c.created_at, 'answered', c.feedback is not null)
                      from public.coach_checkins c
                     where c.link_id = l.id and c.kind = 'checkin' order by c.week desc limit 1))
           order by l.client_name)
      from public.coach_links l
      join public.coach_team_members m on m.team_id = team and m.coach_id = l.coach_id and m.status = 'active'
      left join public.coach_status s on s.link_id = l.id
     where l.team_ok = team and l.status = 'active' and l.client_id is not null), '[]'::jsonb);
end;
$$;

-- One client in full: the copy their app sends, twelve weeks of summaries and their last check-ins with the
-- coach's replies. The same things their coach reads, less their cycle; progress photos are not included.
create function public.coach_team_client(p_link uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_links;
  s public.coach_status;
  d jsonb;
begin
  if me is null or not public.coach_team_sees(p_link, me) then raise exception 'not_found'; end if;
  select * into l from public.coach_links x where x.id = p_link;
  select * into s from public.coach_status x where x.link_id = p_link;
  d := coalesce(s.data, '{}'::jsonb) - 'cy' - 'msgs';
  if d ? 'share' then d := jsonb_set(d, '{share}', (d -> 'share') - 'cycle'); end if;
  return jsonb_build_object(
    'link', l.id, 'coach', l.coach_id, 'uid', l.client_id, 'share', l.share - 'cycle',
    'since', l.accepted_at, 'at', s.updated_at, 'data', d,
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week', w.week, 'data', w.data) order by w.week)
        from (select * from public.coach_weeks x where x.link_id = p_link order by x.week desc limit 12) w), '[]'::jsonb),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'week', c.week, 'kind', c.kind, 'title', c.title, 'answers', c.answers,
               'figures', c.figures, 'feedback', c.feedback, 'created_at', c.created_at,
               'feedback_at', c.feedback_at) order by c.week desc)
        from (select * from public.coach_checkins x
               where x.link_id = p_link and x.kind in ('checkin', 'consult', 'form', 'pkg')
               order by x.week desc limit 8) c), '[]'::jsonb));
end;
$$;

-- The conversation the client and their coach have, for the owner to read before writing into it.
create function public.coach_team_messages(p_link uuid, p_after bigint default 0) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_links;
begin
  if me is null or not public.coach_team_sees(p_link, me) then raise exception 'not_found'; end if;
  select * into l from public.coach_links x where x.id = p_link;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'body', m.body, 'ref', m.ref, 'created_at', m.created_at,
             'by', case when m.sender = me then 'me' when m.sender = l.client_id then 'client'
                        when m.sender = l.coach_id then 'coach' else 'team' end) order by m.id)
      from (select * from public.coach_messages x
             where x.link_id = p_link and x.id > coalesce(p_after, 0) order by x.id desc limit 200) m), '[]'::jsonb);
end;
$$;

-- The owner writes to a client who agreed. It joins the one conversation, as the owner.
create function public.coach_team_send(p_link uuid, p_body text) returns bigint
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  new_id bigint;
begin
  if me is null or not public.coach_team_sees(p_link, me) then raise exception 'not_found'; end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 4000 then raise exception 'not_allowed'; end if;
  insert into public.coach_messages (link_id, sender, body) values (p_link, me, btrim(p_body))
    returning id into new_id;
  return new_id;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'coach_team_make(text, text)', 'coach_team_set(text, text)', 'coach_team_invite(text)',
    'coach_team_remove(uuid)', 'coach_team_drop()', 'coach_team_peek(text)', 'coach_team_join(text, text)',
    'coach_team_leave()', 'coach_team_mine()', 'coach_team_for_me()', 'coach_team_agree(boolean)',
    'coach_team_clients()', 'coach_team_client(uuid)', 'coach_team_messages(uuid, bigint)',
    'coach_team_send(uuid, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- ---------- a message from the owner reaches the client's phone ----------
-- A trigger of its own, so the one for the two people on the link (push_on_message) is left exactly as it is.
-- A message from the team's owner is told to the client under the owner's name; the coach reads it in the
-- conversation and is not notified.
create or replace function public.push_on_team_message() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
  who text;
begin
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is null or l.status = 'ended' or l.team_ok is null then return new; end if;
  if new.sender = l.coach_id or new.sender = l.client_id then return new; end if;
  select t.owner_name into who from public.coach_teams t where t.id = l.team_ok and t.owner_id = new.sender;
  if who is not null then
    perform public.push_add(l.client_id, 'msg', 'msg:' || new.id, left(who, 40), 'Sent you a message',
                            'msg', 'msg:' || l.id, now(), new.body);
  end if;
  return new;
exception when others then
  raise warning 'push_on_team_message: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.push_on_team_message() from public, anon, authenticated;
create trigger push_on_team_message after insert on public.coach_messages
  for each row execute function public.push_on_team_message();
