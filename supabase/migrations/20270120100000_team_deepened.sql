-- A coaching team, deepened (build thread 17; owner's approval, 15 December 2026, of "Team, deepened: the plan":
-- https://claude.ai/artifact/K6QekaBJcBGW3CZdsfMP7L, with its seven decisions as recommended).
--
-- What this adds to 20261226100000_coach_teams.sql:
--   * People have roles. A member's row carries a set of roles (coach, setter, closer); the owner holds every
--     role. An invitation names the roles it offers and stops working after 14 days. A member who is removed,
--     or leaves, is kept as Removed with a date, so past figures still name them.
--   * Twenty coaches at most, counted over joined people who coach: invitations still out, and setters or
--     closers who do not coach, take no place.
--   * Figures by coach (coach_team_figures): clients, new and ended, check-ins answered on time, the median
--     reply time. Counted from dates and states on the server; no client is opened or named. Rates are left
--     out for a coach with fewer than five clients. A coach is given their own row only.
--   * A new client given to one coach by the team's owner (coach_team_invite_for): the invitation is that
--     coach's, so the client accepts that coach by name and the coach's own starter kit is what they get.
--   * The team question before accepting: coach_invite_peek also names the team the coach works in.
--   * Moving a client from one coach to another (coach_team_moves): the client's coach, or the owner for a
--     client who agreed to the team, asks; the new coach takes them on; the client agrees, or nothing moves.
--     On the day a new link opens with the new coach, sharing as before; what was set carries over; past
--     check-ins only if the client ticked it; the old conversation, and everything the old coach keeps of
--     their own, stay with the old coach.
--   * The owner, and each coach, told what needs them: a notification kind of its own, `team`.
--
-- The rules that still hold: the owner reads a client only where that client switched it on (coach_team_sees),
-- never a cycle and never a progress photo; a client who has not agreed is counted and never named, even in a
-- move the owner did not start; a setter or closer is given nothing that reads a client; nothing here goes to
-- Ember AI. Nobody reads these tables through the API: everything is a coach_team_* function.

-- ---------- roles, a Removed state, and invitations that run out ----------
alter table public.coach_team_members
  add column if not exists roles text[] not null default array['coach']::text[],
  add column if not exists expires_at timestamptz,
  add column if not exists removed_at timestamptz,
  add column if not exists gone_by text check (gone_by in ('owner', 'self'));
alter table public.coach_team_members drop constraint if exists coach_team_members_roles_check;
alter table public.coach_team_members add constraint coach_team_members_roles_check
  check (cardinality(roles) between 1 and 3 and roles <@ array['coach', 'setter', 'closer']::text[]);
alter table public.coach_team_members drop constraint if exists coach_team_members_status_check;
alter table public.coach_team_members add constraint coach_team_members_status_check
  check (status in ('invited', 'active', 'removed'));
-- an invitation already out gets its fortnight from today
update public.coach_team_members set expires_at = now() + interval '14 days'
 where status = 'invited' and expires_at is null;

-- the clean set of roles an app sent: known names only, coach first, never empty
create function public.coach_team_roles_clean(p text[]) returns text[]
  language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(r order by array_position(array['coach', 'setter', 'closer'], r)), array['coach'])
    from (select distinct r from unnest(coalesce(p, array[]::text[])) r
           where r in ('coach', 'setter', 'closer')) x;
$$;
revoke all on function public.coach_team_roles_clean(text[]) from public, anon, authenticated;

-- How many joined people in a team coach: the number the twenty is counted over.
create function public.coach_team_coaches(p_team uuid) returns integer
  language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.coach_team_members m
   where m.team_id = p_team and m.status = 'active' and 'coach' = any(m.roles);
$$;
revoke all on function public.coach_team_coaches(uuid) from public, anon, authenticated;

-- The roles a person holds in a workspace: the owner (the workspace is their own user id) holds every one;
-- anyone else holds the roles of their joined row in the team that owner runs. Empty for nobody. Sales reads
-- this (sales_role), so there is one list of people and one place their roles live.
create function public.team_roles(p_ws uuid, p_user uuid) returns text[]
  language sql stable security definer set search_path = ''
as $$
  select case
    when p_ws is null or p_user is null then array[]::text[]
    when p_ws = p_user then array['owner', 'coach', 'setter', 'closer']
    else coalesce((select m.roles from public.coach_team_members m
                     join public.coach_teams t on t.id = m.team_id and t.owner_id = p_ws
                    where m.coach_id = p_user and m.status = 'active'), array[]::text[])
  end;
$$;
revoke all on function public.team_roles(uuid, uuid) from public, anon, authenticated;

-- May this person, as a team's owner, see this link? As before, and the client's coach must still coach in
-- the team: a member whose coach role was taken away has no clients, but the rule says so anyway.
create or replace function public.coach_team_sees(p_link uuid, p_who uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from public.coach_links l
      join public.coach_teams t on t.id = l.team_ok and t.owner_id = p_who
      join public.coach_team_members m on m.team_id = t.id and m.coach_id = l.coach_id and m.status = 'active'
                                      and 'coach' = any(m.roles)
     where l.id = p_link and l.status = 'active' and l.client_id is not null
  );
$$;

-- A member removed or leaving takes their clients' agreement with them, as deleting the row always did.
create function public.coach_team_member_out() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'active' and new.status = 'removed' and old.coach_id is not null then
    update public.coach_links l set team_ok = null, team_ok_at = null
     where l.coach_id = old.coach_id and l.team_ok = old.team_id;
    update public.coach_team_moves v set state = 'cancelled', updated_at = now()
     where v.team_id = old.team_id and v.state in ('asked', 'taken', 'agreed')
       and old.coach_id in (v.from_coach, v.to_coach);
  end if;
  return new;
end;
$$;
revoke all on function public.coach_team_member_out() from public, anon, authenticated;

-- ---------- moves ----------
create table public.coach_team_moves (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.coach_teams on delete cascade,
  link_id     uuid not null references public.coach_links on delete cascade,
  from_coach  uuid not null references auth.users on delete cascade,
  to_coach    uuid not null references auth.users on delete cascade,
  on_day      date not null,
  -- for the record, from a fixed list
  reason      text not null default 'other'
              check (reason in ('fit', 'capacity', 'leaving', 'away', 'asked', 'other')),
  -- what the old coach writes for the new one; the client reads it before agreeing
  note        text not null default '' check (char_length(note) <= 2000),
  -- asked: waiting on the new coach; taken: waiting on the client; agreed: waiting for the day
  state       text not null default 'asked'
              check (state in ('asked', 'taken', 'agreed', 'done', 'declined', 'cancelled')),
  -- who said no: the new coach or the client
  declined_by text check (declined_by in ('coach', 'client')),
  asked_by    uuid not null,
  -- the client ticked "Let them read my past check-ins"
  ck          boolean not null default false,
  new_link    uuid references public.coach_links on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- one move under way for a client at a time
create unique index coach_team_moves_open on public.coach_team_moves (link_id)
  where state in ('asked', 'taken', 'agreed');
create index coach_team_moves_team on public.coach_team_moves (team_id, updated_at desc);
alter table public.coach_team_moves enable row level security;
revoke all on public.coach_team_moves from anon, authenticated;

create trigger coach_team_member_out after update of status on public.coach_team_members
  for each row execute function public.coach_team_member_out();

-- a link that ended as a move, and the link it came from
alter table public.coach_links drop constraint if exists coach_links_ended_by_check;
alter table public.coach_links add constraint coach_links_ended_by_check
  check (ended_by in ('coach', 'client', 'move'));
alter table public.coach_links add column if not exists moved_from uuid;
alter table public.coach_former drop constraint if exists coach_former_why_check;
alter table public.coach_former add constraint coach_former_why_check
  check (why in ('coach', 'client', 'deleted', 'move'));

-- ---------- the notification kind ----------
-- push_kind_list is 20270114100000_push_phones.sql's: a kind is one row there (never a new push_kinds())
insert into public.push_kind_list (k, who) values ('team', 'coach') on conflict do nothing;

-- A first name for a member, as the team reads it.
create function public.coach_team_first(p_team uuid, p_user uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select public.push_first(t.owner_name) from public.coach_teams t where t.id = p_team and t.owner_id = p_user),
    (select public.push_first(m.name) from public.coach_team_members m
      where m.team_id = p_team and m.coach_id = p_user order by m.status = 'active' desc, m.joined_at desc limit 1),
    'A coach');
$$;
revoke all on function public.coach_team_first(uuid, uuid) from public, anon, authenticated;

-- ---------- the owner: inviting, roles, removing ----------
drop function if exists public.coach_team_invite(text);
-- Invite someone with the roles they are offered. Twenty invitations out at most; the twenty coaches are
-- counted when someone joins.
create function public.coach_team_invite(p_name text, p_roles text[] default array['coach']::text[]) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  team uuid;
  rs text[] := public.coach_team_roles_clean(p_roles);
  new_id uuid;
  new_code text;
begin
  select t.id into team from public.coach_teams t where t.owner_id = me;
  if team is null then raise exception 'not_found'; end if;
  if char_length(btrim(coalesce(p_name, ''))) = 0 then raise exception 'not_allowed'; end if;
  if (select count(*) from public.coach_team_members m
       where m.team_id = team and m.status = 'invited' and m.expires_at > now()) >= 20 then
    raise exception 'too_many_out';
  end if;
  if 'coach' = any(rs) and public.coach_team_coaches(team) >= 20 then raise exception 'too_many'; end if;
  for attempt in 1..8 loop
    new_code := public.new_coach_code();
    begin
      insert into public.coach_team_members (team_id, code, name, roles, expires_at)
        values (team, new_code, left(btrim(p_name), 40), rs, now() + interval '14 days')
        returning id into new_id;
      exit;
    exception when unique_violation then
      new_id := null;
    end;
  end loop;
  if new_id is null then raise exception 'no_code'; end if;
  return jsonb_build_object('id', new_id, 'code', new_code, 'roles', to_jsonb(rs));
end;
$$;

-- The owner changes someone's roles. Taking away coaching is refused while they still have clients; nobody
-- changes their own (the owner holds every role and is no member row).
create function public.coach_team_role(p_member uuid, p_roles text[]) returns text[]
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_team_members;
  rs text[] := public.coach_team_roles_clean(p_roles);
begin
  select x.* into m from public.coach_team_members x
    join public.coach_teams t on t.id = x.team_id and t.owner_id = me
   where x.id = p_member and x.status in ('invited', 'active') for update of x;
  if m.id is null then raise exception 'not_found'; end if;
  if m.status = 'active' and 'coach' = any(m.roles) and not ('coach' = any(rs)) and exists (
    select 1 from public.coach_links l
     where l.coach_id = m.coach_id and l.status in ('invited', 'active', 'paused') and l.client_id is distinct from l.coach_id
  ) then
    raise exception 'has_clients';
  end if;
  if m.status = 'active' and not ('coach' = any(m.roles)) and 'coach' = any(rs)
     and public.coach_team_coaches(m.team_id) >= 20 then
    raise exception 'too_many';
  end if;
  update public.coach_team_members x set roles = rs where x.id = m.id;
  if m.status = 'active' and m.roles is distinct from rs then
    perform public.push_add(m.coach_id, 'team', 'role:' || m.id || ':' || extract(epoch from now())::bigint,
                            (select t.name from public.coach_teams t where t.id = m.team_id),
                            'Your role in the team changed', 'team', 'team');
  end if;
  return rs;
end;
$$;

-- The owner takes someone out of the team (kept as Removed), or takes back an invitation (gone).
create or replace function public.coach_team_remove(p_member uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_team_members;
begin
  select x.* into m from public.coach_team_members x
    join public.coach_teams t on t.id = x.team_id and t.owner_id = me
   where x.id = p_member and x.status in ('invited', 'active') for update of x;
  if m.id is null then raise exception 'not_found'; end if;
  if m.status = 'invited' then
    delete from public.coach_team_members x where x.id = m.id;
  else
    update public.coach_team_members x set status = 'removed', removed_at = now(), gone_by = 'owner'
     where x.id = m.id;
  end if;
end;
$$;

-- ---------- joining and leaving ----------
create or replace function public.coach_team_peek(p_code text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  m public.coach_team_members;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select x.* into m from public.coach_team_members x where x.code = upper(btrim(p_code)) and x.status = 'invited';
  if m.id is null then raise exception 'not_found'; end if;
  if m.expires_at is not null and m.expires_at <= now() then raise exception 'expired'; end if;
  select x.* into t from public.coach_teams x where x.id = m.team_id;
  return jsonb_build_object('team', t.name, 'owner', t.owner_name, 'own', t.owner_id = me,
                            'roles', to_jsonb(m.roles), 'name', m.name);
end;
$$;

create or replace function public.coach_team_join(p_code text, p_name text) returns uuid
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
  if found.expires_at is not null and found.expires_at <= now() then raise exception 'expired'; end if;
  if exists (select 1 from public.coach_teams t where t.id = found.team_id and t.owner_id = me) then
    raise exception 'own_invite';
  end if;
  if exists (select 1 from public.coach_teams t where t.owner_id = me) then raise exception 'has_team'; end if;
  if public.coach_team_of(me) is not null then raise exception 'in_team'; end if;
  if 'coach' = any(found.roles) and public.coach_team_coaches(found.team_id) >= 20 then
    raise exception 'too_many';
  end if;
  update public.coach_team_members m
     set coach_id = me, status = 'active', joined_at = now(),
         name = left(coalesce(nullif(btrim(p_name), ''), m.name, ''), 40)
   where m.id = found.id;
  perform public.push_add((select t.owner_id from public.coach_teams t where t.id = found.team_id), 'team',
                          'joined:' || found.id, public.push_first(coalesce(nullif(btrim(p_name), ''), found.name)),
                          'Joined the team', 'team', 'team');
  return found.team_id;
end;
$$;

create or replace function public.coach_team_leave() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_team_members;
begin
  select * into m from public.coach_team_members x where x.coach_id = me and x.status = 'active' for update;
  if m.id is null then raise exception 'not_found'; end if;
  update public.coach_team_members x set status = 'removed', removed_at = now(), gone_by = 'self' where x.id = m.id;
  perform public.push_add((select t.owner_id from public.coach_teams t where t.id = m.team_id), 'team',
                          'left:' || m.id, public.push_first(m.name), 'Left the team', 'team', 'team');
end;
$$;

-- ---------- what the team is, for the owner and for a member ----------
create or replace function public.coach_team_mine() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  m public.coach_team_members;
begin
  if me is null then return null; end if;
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is not null then
    return jsonb_build_object(
      'role', 'owner', 'id', t.id, 'name', t.name, 'owner_name', t.owner_name, 'max', 20,
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', m2.id, 'coach', m2.coach_id, 'name', m2.name, 'status', m2.status,
                 'roles', to_jsonb(m2.roles),
                 'code', case when m2.status = 'invited' then m2.code end,
                 'created_at', m2.created_at, 'joined_at', m2.joined_at,
                 'expires_at', case when m2.status = 'invited' then m2.expires_at end,
                 'removed_at', m2.removed_at, 'gone_by', m2.gone_by,
                 'clients', case when m2.status = 'active' then (select count(*) from public.coach_links l
                              where l.coach_id = m2.coach_id and l.status = 'active' and l.client_id is not null
                                and l.client_id <> l.coach_id) else 0 end,
                 'agreed', case when m2.status = 'active' then (select count(*) from public.coach_links l
                             where l.coach_id = m2.coach_id and l.status = 'active' and l.team_ok = t.id
                               and l.client_id <> l.coach_id) else 0 end)
               order by array_position(array['active', 'invited', 'removed'], m2.status), m2.created_at)
          from public.coach_team_members m2
         where m2.team_id = t.id
           and (m2.status <> 'removed' or m2.removed_at > now() - interval '400 days')), '[]'::jsonb));
  end if;
  select x.* into m from public.coach_team_members x where x.coach_id = me and x.status = 'active';
  if m.id is null then return null; end if;
  select x.* into t from public.coach_teams x where x.id = m.team_id;
  return jsonb_build_object(
    'role', 'coach', 'id', t.id, 'name', t.name, 'owner_name', t.owner_name, 'member', m.id,
    'roles', to_jsonb(m.roles), 'my_name', m.name, 'joined_at', m.joined_at,
    'clients', (select count(*) from public.coach_links l
                 where l.coach_id = me and l.status = 'active' and l.client_id is not null
                   and l.client_id <> l.coach_id),
    'agreed', (select count(*) from public.coach_links l
                where l.coach_id = me and l.status = 'active' and l.team_ok = t.id
                  and l.client_id <> l.coach_id),
    -- who else coaches in the team, so a coach can choose whom to move a client to: names only
    'coaches', coalesce((
      select jsonb_agg(jsonb_build_object('coach', x.coach_id, 'name', x.name) order by x.name)
        from (select m2.coach_id, m2.name from public.coach_team_members m2
               where m2.team_id = t.id and m2.status = 'active' and 'coach' = any(m2.roles) and m2.coach_id <> me
              union all
              select t.owner_id, t.owner_name) x), '[]'::jsonb));
end;
$$;

-- ---------- figures by coach ----------
-- Counted from dates and states, over everyone a coach looks after, without opening any of them:
--   clients     links active or paused now (a coach's link to themselves never counts)
--   new         links accepted in the period, not counting a client moved in
--   moved_in    clients who came by a move in the period; moved_out the same the other way
--   ended       links ended in the period, not by a move
--   ck_due      weekly check-ins that came in during the period and were answered, or have waited 48 hours
--   ck_on_time  of those, answered within 48 hours of coming in
--   ck_late     weekly check-ins waiting more than 48 hours now (the last 14 days)
--   reply_n     conversations the client started in the period that the coach answered
--   reply_mins  the median minutes from the client's first message to the coach's next one
-- A rate (ck_on_time against ck_due, reply_mins) is left out for a coach with fewer than five clients, so a
-- figure never points at one person; counts still show. The owner gets every coach (themselves included,
-- and anyone removed during the period); a coach gets their own row and nothing of anyone else's.
create function public.coach_team_figures(p_days integer default 28) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  owner boolean := false;
  days integer := case when p_days in (7, 28, 90) then p_days else 28 end;
  since timestamptz := now() - make_interval(days => case when p_days in (7, 28, 90) then p_days else 28 end);
  rows jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is not null then
    owner := true;
  else
    select x.* into t from public.coach_teams x where x.id = public.coach_team_of(me);
    if t.id is null then raise exception 'not_found'; end if;
  end if;
  with who as (
    select t.owner_id as coach, t.owner_name as name, 'active'::text as status, null::timestamptz as removed_at, true as is_owner
     where owner
    union all
    select m.coach_id, m.name, m.status, m.removed_at, false
      from public.coach_team_members m
     where m.team_id = t.id and m.coach_id is not null and 'coach' = any(m.roles)
       and (m.status = 'active' or (m.status = 'removed' and m.removed_at >= since))
       and (owner or m.coach_id = me)
  ),
  links as (
    select l.* from public.coach_links l join who w on w.coach = l.coach_id
     where l.client_id is not null and l.client_id <> l.coach_id
  ),
  ck as (
    select l.coach_id, c.created_at, c.feedback_at
      from public.coach_checkins c join links l on l.id = c.link_id
     where c.kind = 'checkin'
  ),
  msg as (
    select l.coach_id, l.client_id, m.link_id, m.sender, m.created_at,
           lag(m.sender) over (partition by m.link_id order by m.id) as prev
      from public.coach_messages m join links l on l.id = m.link_id
     where m.created_at >= since - interval '7 days'
  ),
  starts as (
    select g.coach_id, g.link_id, g.created_at,
           (select min(n.created_at) from public.coach_messages n
             where n.link_id = g.link_id and n.created_at > g.created_at and n.sender = g.coach_id) as answered
      from msg g
     where g.sender = g.client_id and g.prev is distinct from g.client_id and g.created_at >= since
  ),
  per as (
    select w.coach, w.name, w.status, w.removed_at, w.is_owner,
      (select count(*) from links l where l.coach_id = w.coach and l.status in ('active', 'paused'))::int as clients,
      (select count(*) from links l where l.coach_id = w.coach and l.accepted_at >= since and l.moved_from is null)::int as new_n,
      (select count(*) from links l where l.coach_id = w.coach and l.accepted_at >= since and l.moved_from is not null)::int as moved_in,
      (select count(*) from links l where l.coach_id = w.coach and l.ended_at >= since and l.ended_by = 'move')::int as moved_out,
      (select count(*) from links l where l.coach_id = w.coach and l.ended_at >= since and l.ended_by is distinct from 'move')::int as ended,
      (select count(*) from ck c where c.coach_id = w.coach and c.created_at >= since
          and (c.feedback_at is not null or c.created_at < now() - interval '48 hours'))::int as ck_due,
      (select count(*) from ck c where c.coach_id = w.coach and c.created_at >= since
          and c.feedback_at is not null and c.feedback_at - c.created_at <= interval '48 hours')::int as ck_ok,
      (select count(*) from ck c where c.coach_id = w.coach and c.feedback_at is null
          and c.created_at < now() - interval '48 hours' and c.created_at > now() - interval '14 days')::int as ck_late,
      (select count(*) from starts s where s.coach_id = w.coach and s.answered is not null)::int as reply_n,
      (select percentile_cont(0.5) within group (order by extract(epoch from (s.answered - s.created_at)) / 60)
         from starts s where s.coach_id = w.coach and s.answered is not null) as reply_mins
      from who w
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'coach', p.coach, 'name', p.name, 'status', p.status, 'removed_at', p.removed_at, 'owner', p.is_owner,
           'clients', p.clients, 'new', p.new_n, 'moved_in', p.moved_in, 'moved_out', p.moved_out,
           'ended', p.ended, 'ck_due', p.ck_due, 'ck_late', p.ck_late, 'reply_n', p.reply_n,
           'small', p.clients < 5,
           'ck_on_time', case when p.clients >= 5 then p.ck_ok end,
           'reply_mins', case when p.clients >= 5 and p.reply_mins is not null then round(p.reply_mins::numeric) end)
         order by p.is_owner desc, p.name), '[]'::jsonb)
    into rows from per p;
  return jsonb_build_object('days', days, 'from', since, 'to', now(), 'owner', owner, 'coaches', rows);
end;
$$;

-- ---------- a new client given to one coach ----------
-- The owner adds a client for a coach in the team: the invitation is that coach's own, under the name their
-- clients know them by, and counts toward that coach as any invitation of theirs does. The coach is told.
create function public.coach_team_invite_for(p_coach uuid, p_client_name text, p_email text default null)
  returns table (id uuid, code text)
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  m public.coach_team_members;
  cname text;
  lim integer;
  new_id uuid;
  new_code text;
begin
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is null then raise exception 'not_found'; end if;
  select x.* into m from public.coach_team_members x
   where x.team_id = t.id and x.coach_id = p_coach and x.status = 'active' and 'coach' = any(x.roles);
  if m.id is null then raise exception 'not_in_team'; end if;
  if char_length(btrim(coalesce(p_client_name, ''))) = 0 then raise exception 'not_allowed'; end if;
  if (select count(*) from public.coach_links l where l.coach_id = p_coach and l.status <> 'ended') >= 300 then
    raise exception 'too_many_clients';
  end if;
  lim := public.coach_client_limit(p_coach);
  if lim is not null and public.coach_clients_used(p_coach) >= lim then raise exception 'plan_limit'; end if;
  cname := left(coalesce(nullif(btrim((select p.name from public.coach_pages p where p.coach_id = p_coach)), ''),
                         nullif(btrim(m.name), ''), 'Your coach'), 40);
  for attempt in 1..8 loop
    new_code := public.new_coach_code();
    begin
      insert into public.coach_links (coach_id, code, coach_name, client_name, email)
        values (p_coach, new_code, cname, left(btrim(p_client_name), 40),
                nullif(lower(btrim(coalesce(p_email, ''))), ''))
        returning coach_links.id into new_id;
      exit;
    exception when unique_violation then
      new_id := null;
    end;
  end loop;
  if new_id is null then raise exception 'no_code'; end if;
  perform public.push_add(p_coach, 'team', 'assigned:' || new_id, public.push_first(t.owner_name),
                          'Assigned you a new client', 'clients', 'team');
  return query select new_id, new_code;
end;
$$;

-- Who an invitation is from, before signing in: as before, and the team the coach works in, so the person
-- accepting can be asked about it there and then. Names only.
create or replace function public.coach_invite_peek(p_code text) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('coach_name', l.coach_name, 'photo', coalesce(p.photo, ''))
         || coalesce((select jsonb_build_object('team', t.name, 'team_owner', t.owner_name)
                        from public.coach_team_members m join public.coach_teams t on t.id = m.team_id
                       where m.coach_id = l.coach_id and m.status = 'active' and 'coach' = any(m.roles)), '{}'::jsonb)
    from public.coach_links l
    left join public.coach_pages p on p.coach_id = l.coach_id
   where l.code = upper(btrim(p_code)) and l.status = 'invited' and char_length(btrim(p_code)) between 6 and 12;
$$;

-- ---------- moving a client ----------
-- Asked by the client's own coach, or by the owner for a client who agreed to the team. The new coach is
-- another coach in the team, or the owner. On the day, or later; never earlier than today.
create function public.coach_team_move_ask(p_link uuid, p_to uuid, p_day date, p_reason text, p_note text)
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_links;
  t public.coach_teams;
  new_id uuid;
  st text := 'asked';
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into l from public.coach_links x where x.id = p_link and x.status = 'active' for update;
  if l.id is null or l.client_id is null or l.client_id = l.coach_id then raise exception 'not_found'; end if;
  -- the team the client's coach is in (or runs)
  select x.* into t from public.coach_teams x
   where x.owner_id = l.coach_id
      or x.id = (select m.team_id from public.coach_team_members m
                  where m.coach_id = l.coach_id and m.status = 'active' and 'coach' = any(m.roles));
  if t.id is null then raise exception 'not_found'; end if;
  if not (me = l.coach_id or (me = t.owner_id and public.coach_team_sees(l.id, me))) then
    raise exception 'not_found';
  end if;
  if p_to = l.coach_id or not (p_to = t.owner_id or exists (
    select 1 from public.coach_team_members m
     where m.team_id = t.id and m.coach_id = p_to and m.status = 'active' and 'coach' = any(m.roles))) then
    raise exception 'not_in_team';
  end if;
  if p_day is null or p_day < (now() at time zone 'Europe/Dublin')::date then raise exception 'bad_day'; end if;
  if char_length(coalesce(p_note, '')) > 2000 then raise exception 'not_allowed'; end if;
  -- someone moving a client to themselves has taken them on in asking
  if p_to = me then st := 'taken'; end if;
  insert into public.coach_team_moves (team_id, link_id, from_coach, to_coach, on_day, reason, note, state, asked_by)
    values (t.id, l.id, l.coach_id, p_to, p_day,
            case when p_reason in ('fit', 'capacity', 'leaving', 'away', 'asked') then p_reason else 'other' end,
            btrim(coalesce(p_note, '')), st, me)
    returning id into new_id;
  if st = 'asked' then
    perform public.push_add(p_to, 'team', 'move:' || new_id, public.coach_team_first(t.id, me),
                            'Asked you to take on a client', 'team', 'team');
  else
    perform public.push_add(l.client_id, 'msg', 'move:' || new_id, public.push_first(l.coach_name),
                            'Has a question about your coaching', '', 'msg:' || l.id);
  end if;
  if me <> l.coach_id then
    perform public.push_add(l.coach_id, 'team', 'movefrom:' || new_id, public.coach_team_first(t.id, me),
                            'Asked to move one of your clients', 'team', 'team');
  end if;
  return new_id;
exception when unique_violation then
  raise exception 'move_open';
end;
$$;

-- The new coach takes the client on, or says no.
create function public.coach_team_move_take(p_id uuid, p_yes boolean) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v public.coach_team_moves;
  l public.coach_links;
begin
  select * into v from public.coach_team_moves x where x.id = p_id and x.to_coach = me and x.state = 'asked' for update;
  if v.id is null then raise exception 'not_found'; end if;
  if not coalesce(p_yes, false) then
    update public.coach_team_moves x set state = 'declined', declined_by = 'coach', updated_at = now() where x.id = v.id;
    perform public.push_add(v.asked_by, 'team', 'movedone:' || v.id, public.coach_team_first(v.team_id, me),
                            'Cannot take on that client', 'team', 'team');
    return 'declined';
  end if;
  update public.coach_team_moves x set state = 'taken', updated_at = now() where x.id = v.id;
  select * into l from public.coach_links x where x.id = v.link_id;
  -- the client is asked in their app: said as a question about their coaching, never what it is
  perform public.push_add(l.client_id, 'msg', 'move:' || v.id, public.push_first(l.coach_name),
                          'Has a question about your coaching', '', 'msg:' || l.id);
  return 'taken';
end;
$$;

-- Whoever asked, the client's coach or the owner takes a move back while it is still under way.
create function public.coach_team_move_cancel(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  update public.coach_team_moves v set state = 'cancelled', updated_at = now()
   where v.id = p_id and v.state in ('asked', 'taken', 'agreed')
     and (me in (v.asked_by, v.from_coach, v.to_coach)
          or me = (select t.owner_id from public.coach_teams t where t.id = v.team_id));
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- The move happens: the old link ends as a move, and a new one opens with the new coach. Internal only.
create function public.coach_team_move_do(p_id uuid) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v public.coach_team_moves;
  l public.coach_links;
  t public.coach_teams;
  cname text;
  new_id uuid;
  new_code text;
begin
  select * into v from public.coach_team_moves x where x.id = p_id and x.state = 'agreed' for update;
  if v.id is null then return null; end if;
  select * into l from public.coach_links x where x.id = v.link_id for update;
  select * into t from public.coach_teams x where x.id = v.team_id;
  -- the move no longer stands: the coaching ended, the coach changed, or the new coach left the team
  if l.id is null or l.status not in ('active', 'paused') or l.coach_id <> v.from_coach or t.id is null
     or not (v.to_coach = t.owner_id or exists (
       select 1 from public.coach_team_members m
        where m.team_id = t.id and m.coach_id = v.to_coach and m.status = 'active' and 'coach' = any(m.roles))) then
    update public.coach_team_moves x set state = 'cancelled', updated_at = now() where x.id = v.id;
    return null;
  end if;
  cname := left(coalesce(
    nullif(btrim((select p.name from public.coach_pages p where p.coach_id = v.to_coach)), ''),
    case when v.to_coach = t.owner_id then nullif(btrim(t.owner_name), '') end,
    nullif(btrim((select m.name from public.coach_team_members m
                   where m.team_id = t.id and m.coach_id = v.to_coach and m.status = 'active')), ''),
    'Your coach'), 40);
  update public.coach_links x set status = 'ended', ended_at = now(), ended_by = 'move' where x.id = l.id;
  for attempt in 1..8 loop
    new_code := public.new_coach_code();
    begin
      -- a link paused by the client ("Stop sharing") stays paused with the new coach; a shared cycle is a
      -- choice made for one coach on its own screen, so it is never passed on
      insert into public.coach_links (coach_id, client_id, code, status, coach_name, client_name, share, email,
                                      accepted_at, paused_at, team_ok, team_ok_at, tz, welcomed_at, moved_from)
        values (v.to_coach, l.client_id, new_code, l.status, cname, l.client_name,
                coalesce(l.share, '{}'::jsonb) - 'cycle', l.email,
                now(), l.paused_at, l.team_ok, l.team_ok_at, l.tz, now(), l.id)
        returning coach_links.id into new_id;
      exit;
    exception when unique_violation then
      new_id := null;
    end;
  end loop;
  if new_id is null then raise exception 'no_code'; end if;
  -- what was set for them stays in place until the new coach changes it; the copy their app sends carries on
  insert into public.coach_assign (link_id, data)
    select new_id, coalesce(a.data, '{}'::jsonb) - 'cyask' from public.coach_assign a where a.link_id = l.id
    on conflict (link_id) do update set data = excluded.data;
  insert into public.coach_assign (link_id) values (new_id) on conflict do nothing;
  insert into public.coach_status (link_id, data, updated_at)
    select new_id, coalesce(s.data, '{}'::jsonb) - 'cy', s.updated_at from public.coach_status s where s.link_id = l.id
    on conflict (link_id) do nothing;
  -- past check-ins and the replies to them, only when the client ticked it: copies, so the old coach keeps theirs
  if v.ck then
    insert into public.coach_checkins
      select (jsonb_populate_record(null::public.coach_checkins,
                to_jsonb(c) || jsonb_build_object('id', gen_random_uuid(), 'link_id', new_id))).*
        from public.coach_checkins c where c.link_id = l.id;
  end if;
  delete from public.coach_assign a where a.link_id = l.id;
  delete from public.coach_status s where s.link_id = l.id;
  update public.coach_team_moves x set state = 'done', new_link = new_id, updated_at = now() where x.id = v.id;
  perform public.push_add(v.to_coach, 'team', 'movein:' || v.id, public.push_first(l.client_name),
                          'Is now your client', 'clients', 'c:' || new_id);
  perform public.push_add(v.from_coach, 'team', 'moveout:' || v.id, public.push_first(l.client_name),
                          'Has moved to ' || public.coach_team_first(t.id, v.to_coach), 'team', 'team');
  if t.owner_id not in (v.from_coach, v.to_coach) then
    perform public.push_add(t.owner_id, 'team', 'moveok:' || v.id, public.coach_team_first(t.id, v.from_coach),
                            'A client move is done', 'team', 'team');
  end if;
  return new_id;
end;
$$;
revoke all on function public.coach_team_move_do(uuid) from public, anon, authenticated;

-- For the client: a move waiting on them, or agreed and waiting for its day. Names, the day and the note.
create function public.coach_team_move_for_me() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'id', v.id, 'state', v.state, 'day', v.on_day, 'note', v.note, 'ck', v.ck,
           'from', l.coach_name, 'team', t.name, 'owner', t.owner_name,
           'to', coalesce(nullif(btrim((select p.name from public.coach_pages p where p.coach_id = v.to_coach)), ''),
                          case when v.to_coach = t.owner_id then t.owner_name end,
                          (select m.name from public.coach_team_members m
                            where m.team_id = t.id and m.coach_id = v.to_coach and m.status = 'active'),
                          'A coach in the team'),
           'by_owner', v.asked_by = t.owner_id and v.asked_by <> v.from_coach)
    from public.coach_team_moves v
    join public.coach_links l on l.id = v.link_id
    join public.coach_teams t on t.id = v.team_id
   where l.client_id = (select auth.uid()) and l.status in ('active', 'paused') and v.state in ('taken', 'agreed')
   order by v.created_at desc limit 1;
$$;

-- The client agrees, or says not now; an agreed move can still be taken back until its day.
-- Agreeing on or after the day moves them at once.
create function public.coach_team_move_answer(p_id uuid, p_yes boolean, p_ck boolean default false) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v public.coach_team_moves;
begin
  select x.* into v from public.coach_team_moves x join public.coach_links l on l.id = x.link_id
   where x.id = p_id and l.client_id = me and x.state in ('taken', 'agreed') for update of x;
  if v.id is null then raise exception 'not_found'; end if;
  if v.state = 'agreed' and coalesce(p_yes, false) then return 'agreed'; end if;
  if not coalesce(p_yes, false) then
    update public.coach_team_moves x set state = 'declined', declined_by = 'client', updated_at = now() where x.id = v.id;
    perform public.push_add(v.asked_by, 'team', 'movedone:' || v.id, 'A client', 'Said not now to a move',
                            'team', 'team');
    if v.to_coach <> v.asked_by then
      perform public.push_add(v.to_coach, 'team', 'movedone:' || v.id, 'A client', 'Said not now to a move',
                              'team', 'team');
    end if;
    return 'declined';
  end if;
  update public.coach_team_moves x set state = 'agreed', ck = coalesce(p_ck, false), updated_at = now()
   where x.id = v.id;
  if v.on_day <= (now() at time zone 'Europe/Dublin')::date then
    perform public.coach_team_move_do(v.id);
    return 'done';
  end if;
  return 'agreed';
end;
$$;

-- Agreed moves whose day has come. Every fifteen minutes.
create function public.coach_team_move_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in select v.id from public.coach_team_moves v
            where v.state = 'agreed' and v.on_day <= (now() at time zone 'Europe/Dublin')::date
            order by v.created_at limit 200 loop
    begin
      if public.coach_team_move_do(r.id) is not null then n := n + 1; end if;
    exception when others then
      raise warning 'coach_team_move_tick %: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_team_move_tick() from public, anon, authenticated;

-- The moves the caller can see: the owner every move in the team over the last 90 days; a coach the moves
-- they are on either side of. A client is named only to whoever may know them: their own coach, the coach
-- taking them on, and the owner where the client agreed to the team (or the owner is one of the two coaches).
create function public.coach_team_moves_mine() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', v.id, 'state', v.state, 'day', v.on_day, 'reason', v.reason, 'declined_by', v.declined_by,
             'from', v.from_coach, 'to', v.to_coach, 'asked_by', v.asked_by,
             'from_name', public.coach_team_first(v.team_id, v.from_coach),
             'to_name', public.coach_team_first(v.team_id, v.to_coach),
             'created_at', v.created_at, 'updated_at', v.updated_at,
             'link', case when me in (v.from_coach, v.to_coach) then coalesce(v.new_link, v.link_id) end,
             'client', case when me in (v.from_coach, v.to_coach)
                              or (me = t.owner_id and (l.team_ok = t.id or v.asked_by = me)) then l.client_name end,
             -- the note is for the new coach once the client agreed, and for whoever wrote it
             'note', case when me = v.asked_by or (me = v.to_coach and v.state in ('agreed', 'done')) then v.note end)
           order by (v.state in ('asked', 'taken', 'agreed')) desc, v.updated_at desc)
      from public.coach_team_moves v
      join public.coach_teams t on t.id = v.team_id
      join public.coach_links l on l.id = v.link_id
     where (t.owner_id = me or me in (v.from_coach, v.to_coach))
       and (v.state in ('asked', 'taken', 'agreed') or v.updated_at > now() - interval '90 days')), '[]'::jsonb);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'coach_team_invite(text, text[])', 'coach_team_role(uuid, text[])', 'coach_team_figures(integer)',
    'coach_team_invite_for(uuid, text, text)', 'coach_team_move_ask(uuid, uuid, date, text, text)',
    'coach_team_move_take(uuid, boolean)', 'coach_team_move_cancel(uuid)', 'coach_team_move_for_me()',
    'coach_team_move_answer(uuid, boolean, boolean)', 'coach_team_moves_mine()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- ---------- a link ending as a move ----------
-- As in 20261227150500_coach_own_client.sql, and a move is nobody stopping: no notification that the client
-- left (the move tells both coaches itself), and the old coach's record of them says they moved.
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
    if new.ended_by is distinct from 'coach' and new.ended_by is distinct from 'move' then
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

-- ---------- the owner wrote in a conversation ----------
-- As in 20261226100000_coach_teams.sql, and the coach is told too, in the bell: the owner's first name and
-- that they wrote, never the words.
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
    perform public.push_add(l.coach_id, 'team', 'tmsg:' || new.id, public.push_first(who),
                            'Wrote to ' || public.push_first(l.client_name), 'c:' || l.id, 'c:' || l.id);
  end if;
  return new;
exception when others then
  raise warning 'push_on_team_message: %', sqlerrm;
  return new;
end;
$$;

-- ---------- the clock ----------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-team-moves', '*/15 * * * *', 'select public.coach_team_move_tick()');
  end if;
end;
$$;


-- ---------- the seam with Sales: who does what lives with the team ----------
-- Agreed with "Build the Sales area" on 15 December 2026: Team owns people and roles. Sales keeps its contract
-- (sales_role answers 'owner', 'setter', 'closer', 'both' or null; sales_sees and sales_money mean what they
-- meant; sales_home's people are { id, seat, name, setter, closer, status }), now read from the team's
-- members through team_roles, and the seats table it began with goes. A setter or closer who is not a coach
-- never counts toward the twenty, a plan, or Team's clients.
create or replace function public.sales_role(p_ws uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select case
    when (select auth.uid()) is null or p_ws is null then null
    when p_ws = (select auth.uid()) then 'owner'
    else (select case when 'setter' = any(r) and 'closer' = any(r) then 'both' when 'setter' = any(r) then 'setter'
                      when 'closer' = any(r) then 'closer' end
            from (select public.team_roles(p_ws, (select auth.uid())) as r) x)
  end;
$$;

create or replace function public.sales_home() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  mine as (
    select me.id as ws from me where me.id is not null
    union
    -- a team the caller works in as a setter or closer: the team's owner's workspace
    select t.owner_id from public.coach_team_members s join public.coach_teams t on t.id = s.team_id, me
     where s.coach_id = me.id and s.status = 'active' and s.roles && array['setter', 'closer']::text[]
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'ws', m.ws,
    'role', public.sales_role(m.ws),
    'settings', coalesce((select s.body from public.coach_sales_settings s where s.ws = m.ws), '{}'::jsonb),
    'stages', public.sales_stages(m.ws),
    -- the people as Sales has always had them, now read from the team: its setters and closers
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', s.coach_id, 'seat', s.id, 'name', s.name,
                 'setter', 'setter' = any(s.roles), 'closer', 'closer' = any(s.roles), 'status', s.status)
                 order by s.created_at)
                 from public.coach_team_members s join public.coach_teams t on t.id = s.team_id
                where t.owner_id = m.ws and s.status <> 'removed' and s.roles && array['setter', 'closer']::text[]
                  and (s.status = 'active' or (public.sales_role(m.ws) = 'owner' and s.expires_at > now()))),
                 '[]'::jsonb)
  ) order by (m.ws = (select id from me)) desc), '[]'::jsonb)
  from mine m;
$$;

create or replace function public.sales_lead_assign(p_id uuid, p_setter uuid, p_closer uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
  role text;
  ok_setter boolean;
  ok_closer boolean;
begin
  select * into l from public.coach_leads x where x.id = p_id for update;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  role := public.sales_role(l.ws);
  ok_setter := p_setter is null or p_setter = l.ws or 'setter' = any(public.team_roles(l.ws, p_setter));
  ok_closer := p_closer is null or p_closer = l.ws or 'closer' = any(public.team_roles(l.ws, p_closer));
  if not ok_setter or not ok_closer then raise exception 'not_in_team'; end if;
  if role <> 'owner' then
    -- a seat may take a lead nobody has, or hand on one that is theirs; the closer is the owner's to change
    if p_closer is distinct from l.closer then raise exception 'not_allowed'; end if;
    if not (l.setter is null and p_setter = me) and not (l.setter = me) then raise exception 'not_allowed'; end if;
  end if;
  if p_setter is not distinct from l.setter and p_closer is not distinct from l.closer then return; end if;
  update public.coach_leads set setter = p_setter, closer = p_closer where id = l.id;
  perform public.sales_event(l.id, l.ws, 'owner', jsonb_build_object('setter', p_setter, 'closer', p_closer,
    'was', jsonb_build_object('setter', l.setter, 'closer', l.closer)));
end;
$$;

create or replace function public.sales_task_save(p_lead uuid, p_id uuid, p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
  t public.coach_lead_tasks;
  what_ text := left(btrim(coalesce(p ->> 'what', '')), 200);
  due_ date := case when coalesce(p ->> 'due', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'due')::date end;
  tm_ text := case when coalesce(p ->> 'tm', '') ~ '^[0-2][0-9]:[0-5][0-9]$' then p ->> 'tm' else '' end;
  who_ uuid := case when coalesce(p ->> 'who', '') ~ '^[0-9a-f-]{36}$' then (p ->> 'who')::uuid end;
  new_id uuid;
begin
  select * into l from public.coach_leads x where x.id = p_lead;
  if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
  if what_ = '' then raise exception 'empty'; end if;
  if due_ is null then raise exception 'no_day'; end if;
  if who_ is not null and who_ <> l.ws and not (public.team_roles(l.ws, who_) && array['setter', 'closer']::text[]) then
    raise exception 'not_in_team';
  end if;
  if p_id is null then
    insert into public.coach_lead_tasks (lead_id, ws, what, due, tm, who, created_by)
      values (l.id, l.ws, what_, due_, tm_, coalesce(who_, l.setter, me), me) returning id into new_id;
    perform public.sales_event(l.id, l.ws, 'task', jsonb_build_object('what', what_, 'due', due_));
    return new_id;
  end if;
  select * into t from public.coach_lead_tasks x where x.id = p_id and x.lead_id = l.id;
  if t.id is null then raise exception 'not_found'; end if;
  update public.coach_lead_tasks set what = what_, due = due_, tm = tm_, who = coalesce(who_, who) where id = t.id;
  if due_ <> t.due then
    perform public.sales_event(l.id, l.ws, 'task_moved', jsonb_strip_nulls(jsonb_build_object('what', what_, 'due', due_,
      'was', t.due, 'why', nullif(left(btrim(coalesce(p ->> 'why', '')), 120), ''))));
  end if;
  return t.id;
end;
$$;

-- Ask Ember AI (PR 133) read coach_sales_seats in ai_seat_of; same answers, now from team roles.
create or replace function public.ai_seat_of(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  with r as (
    select array_agg(distinct x) as roles
    from public.coach_team_members m, unnest(m.roles) x
    where m.coach_id = p_user and m.status = 'active' and x in ('setter', 'closer')
  )
  select case
    when exists (select 1 from public.coach_links l
                  where l.coach_id = p_user and l.status in ('invited', 'active', 'paused')) then null
    when exists (select 1 from public.coach_team_members m
                  where m.coach_id = p_user and m.status = 'active' and 'coach' = any(m.roles)) then null
    when r.roles @> array['setter', 'closer'] then 'both'
    when r.roles @> array['setter'] then 'setter'
    when r.roles @> array['closer'] then 'closer'
  end
  from r;
$$;

drop table public.coach_sales_seats;
