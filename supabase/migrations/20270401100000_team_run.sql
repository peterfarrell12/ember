-- Running a team week to week ("Team: the research and the improved feature set", 18 December 2026,
-- https://claude.ai/artifact/Epc6we9Qf2o2zhomFZBnpK, built at Peter's word without the usual approval step).
--
-- What this adds, on top of 20261226100000_coach_teams.sql and 20270120100000_team_deepened.sql:
--   * Room per coach: the owner sets the most clients a coach should have (cap). It is a warning, never a block.
--   * Away: a coach, or the owner for them, sets the days they are away and a note in their own words. If the
--     coach ticks "Tell my clients", the note goes to each of their clients as a message on the first day, marked
--     as sent by itself, exactly as the coach wrote it (coach_team_away_tick). The owner covers: nothing new is
--     opened to anyone, since a client's yes to the team already names the owner and "when your coach is away".
--   * Handing over: the owner asks a coach to hand their clients over (hand_asked_at). The moves themselves are
--     the ones that were always there, one a client, each with the client's own yes.
--   * Spot checks: each week the owner is offered up to five answered check-ins, at random, from clients who
--     agreed to the team, and marks each Good or Worth a word with a note the coach reads (coach_team_spots).
--   * Team activity: a dated record of what happened in the team (coach_team_events), written by triggers and
--     these functions, read by the owner only. It never names a client.
--
-- The rules that hold: nobody reads these tables through the API, everything is a coach_team_* function; the
-- owner still reads only clients who agreed; a client who has not agreed is counted, never named; nothing here
-- goes to Ember AI.

-- ---------- columns ----------
alter table public.coach_team_members
  add column if not exists cap integer check (cap is null or cap between 1 and 300),
  add column if not exists away_from date,
  add column if not exists away_to date,
  add column if not exists away_note text check (away_note is null or char_length(away_note) <= 600),
  add column if not exists away_tell boolean not null default false,
  add column if not exists away_told date,
  add column if not exists hand_asked_at timestamptz;
alter table public.coach_team_members drop constraint if exists coach_team_members_away_check;
alter table public.coach_team_members add constraint coach_team_members_away_check
  check ((away_from is null and away_to is null) or (away_from is not null and away_to is not null and away_to >= away_from));

-- ---------- the record of what happened ----------
create table public.coach_team_events (
  id      bigint generated always as identity primary key,
  team_id uuid not null references public.coach_teams on delete cascade,
  at      timestamptz not null default now(),
  -- invited, joined, left, removed, roles, cap, away, back, hand_ask, move_asked, move_done, move_declined, spot
  kind    text not null,
  who     uuid,   -- who did it, where it is known
  about   uuid,   -- the person it is about (a member's user id), never a client
  detail  jsonb not null default '{}'::jsonb
);
create index coach_team_events_team on public.coach_team_events (team_id, at desc);
alter table public.coach_team_events enable row level security;
revoke all on public.coach_team_events from anon, authenticated;

create function public.coach_team_note(p_team uuid, p_kind text, p_about uuid, p_detail jsonb default '{}'::jsonb)
  returns void language sql security definer set search_path = ''
as $$
  insert into public.coach_team_events (team_id, kind, who, about, detail)
  values (p_team, p_kind, (select auth.uid()), p_about, coalesce(p_detail, '{}'::jsonb));
$$;
revoke all on function public.coach_team_note(uuid, text, uuid, jsonb) from public, anon, authenticated;

create function public.coach_team_members_log() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.coach_team_note(new.team_id, 'invited', null, jsonb_build_object('name', new.name, 'roles', to_jsonb(new.roles)));
    return new;
  end if;
  if old.status = 'invited' and new.status = 'active' then
    perform public.coach_team_note(new.team_id, 'joined', new.coach_id, '{}'::jsonb);
  end if;
  if old.status = 'active' and new.status = 'removed' then
    perform public.coach_team_note(new.team_id, case when new.gone_by = 'self' then 'left' else 'removed' end, new.coach_id, '{}'::jsonb);
  end if;
  if new.status = 'active' and old.roles is distinct from new.roles then
    perform public.coach_team_note(new.team_id, 'roles', new.coach_id, jsonb_build_object('roles', to_jsonb(new.roles)));
  end if;
  if old.cap is distinct from new.cap then
    perform public.coach_team_note(new.team_id, 'cap', new.coach_id, jsonb_build_object('cap', new.cap));
  end if;
  if new.away_from is not null and (old.away_from is distinct from new.away_from or old.away_to is distinct from new.away_to) then
    perform public.coach_team_note(new.team_id, 'away', new.coach_id,
      jsonb_build_object('from', new.away_from, 'until', new.away_to, 'tell', new.away_tell));
  elsif new.away_from is null and old.away_from is not null then
    perform public.coach_team_note(new.team_id, 'back', new.coach_id, '{}'::jsonb);
  end if;
  return new;
exception when others then
  raise warning 'coach_team_members_log: %', sqlerrm;
  return new;
end;
$$;
create trigger coach_team_members_log after insert or update on public.coach_team_members
  for each row execute function public.coach_team_members_log();

create function public.coach_team_moves_log() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.coach_team_note(new.team_id, 'move_asked', new.from_coach,
      jsonb_build_object('to', new.to_coach, 'reason', new.reason));
  elsif old.state is distinct from new.state and new.state in ('done', 'declined') then
    perform public.coach_team_note(new.team_id, case when new.state = 'done' then 'move_done' else 'move_declined' end,
      new.from_coach, jsonb_build_object('to', new.to_coach, 'by', new.declined_by));
  end if;
  return new;
exception when others then
  raise warning 'coach_team_moves_log: %', sqlerrm;
  return new;
end;
$$;
create trigger coach_team_moves_log after insert or update on public.coach_team_moves
  for each row execute function public.coach_team_moves_log();

-- ---------- room per coach ----------
create function public.coach_team_cap(p_member uuid, p_cap integer) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_team_members;
begin
  select x.* into m from public.coach_team_members x
    join public.coach_teams t on t.id = x.team_id and t.owner_id = me
   where x.id = p_member and x.status = 'active' and 'coach' = any(x.roles) for update of x;
  if m.id is null then raise exception 'not_found'; end if;
  if p_cap is not null and (p_cap < 1 or p_cap > 300) then raise exception 'bad_cap'; end if;
  update public.coach_team_members x set cap = p_cap where x.id = m.id;
  return p_cap;
end;
$$;

-- ---------- away ----------
-- p_member null: the coach themselves. The owner may set it for any active member of their team. p_from null
-- clears it. At most 60 days, starting today or later (a day already begun may be today).
create function public.coach_team_away(p_member uuid, p_from date, p_to date, p_note text, p_tell boolean)
  returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_team_members;
  today date := (now() at time zone 'Europe/Dublin')::date;
  note text := btrim(coalesce(p_note, ''));
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_member is null then
    select x.* into m from public.coach_team_members x where x.coach_id = me and x.status = 'active' for update;
  else
    select x.* into m from public.coach_team_members x
      join public.coach_teams t on t.id = x.team_id and t.owner_id = me
     where x.id = p_member and x.status = 'active' for update of x;
  end if;
  if m.id is null then raise exception 'not_found'; end if;
  if p_from is null then
    update public.coach_team_members x
       set away_from = null, away_to = null, away_note = null, away_tell = false, away_told = null
     where x.id = m.id;
    return jsonb_build_object('away', false);
  end if;
  if p_to is null or p_to < p_from or p_from < today or p_to > p_from + 60 then raise exception 'bad_day'; end if;
  if char_length(note) > 600 then raise exception 'not_allowed'; end if;
  if coalesce(p_tell, false) and note = '' then raise exception 'no_note'; end if;
  update public.coach_team_members x
     set away_from = p_from, away_to = p_to, away_note = nullif(note, ''), away_tell = coalesce(p_tell, false),
         -- a note already sent for this first day is not sent again; a new first day sends it again
         away_told = case when x.away_from = p_from then x.away_told end
   where x.id = m.id;
  return jsonb_build_object('away', true, 'from', p_from, 'to', p_to, 'tell', coalesce(p_tell, false));
end;
$$;

-- The note goes once, on the first day, to every client the coach has (active links, never the coach as
-- their own client), as the coach wrote it and marked as sent by itself. A day that has ended clears itself.
create function public.coach_team_away_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Dublin')::date;
  m public.coach_team_members;
  n integer := 0;
  k integer;
begin
  update public.coach_team_members x
     set away_from = null, away_to = null, away_note = null, away_tell = false, away_told = null
   where x.away_to is not null and x.away_to < today;
  for m in select * from public.coach_team_members x
             where x.status = 'active' and x.away_tell and x.away_note is not null
               and x.away_from <= today and x.away_to >= today and x.away_told is distinct from x.away_from
             for update loop
    insert into public.coach_messages (link_id, sender, body, ref)
      select l.id, m.coach_id, m.away_note, '{"a": 1, "k": "away"}'::jsonb
        from public.coach_links l
       where l.coach_id = m.coach_id and l.status = 'active' and l.client_id is not null and l.client_id <> l.coach_id;
    get diagnostics k = row_count;
    n := n + k;
    update public.coach_team_members x set away_told = m.away_from where x.id = m.id;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_team_away_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-team-away', '*/15 * * * *', 'select public.coach_team_away_tick()');
  end if;
end;
$$;

-- ---------- asking a coach to hand their clients over ----------
create function public.coach_team_hand_ask(p_member uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  m public.coach_team_members;
begin
  select x.* into m from public.coach_team_members x
    join public.coach_teams t on t.id = x.team_id and t.owner_id = me
   where x.id = p_member and x.status = 'active' for update of x;
  if m.id is null then raise exception 'not_found'; end if;
  update public.coach_team_members x set hand_asked_at = now() where x.id = m.id;
  perform public.coach_team_note(m.team_id, 'hand_ask', m.coach_id, '{}'::jsonb);
  perform public.push_add(m.coach_id, 'team', 'hand:' || m.id || ':' || to_char(now(), 'YYYYMMDD'),
                          public.coach_team_first(m.team_id, me), 'Asked you to hand your clients over', 'team', 'team');
end;
$$;

-- the coach puts the ask away once their clients are handed over, or they have spoken to the owner
create function public.coach_team_hand_done() returns void
  language sql security definer set search_path = ''
as $$
  update public.coach_team_members x set hand_asked_at = null
   where x.coach_id = (select auth.uid()) and x.status = 'active';
$$;

-- ---------- what the team is: coach_team_mine, now with room, away and the hand-over ask ----------
create or replace function public.coach_team_mine() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  m public.coach_team_members;
  today date := (now() at time zone 'Europe/Dublin')::date;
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
                 'cap', m2.cap,
                 'away_from', case when m2.away_to >= today then m2.away_from end,
                 'away_to', case when m2.away_to >= today then m2.away_to end,
                 'away_tell', m2.away_tell and m2.away_to >= today,
                 'hand_asked_at', m2.hand_asked_at,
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
    'cap', m.cap,
    'away_from', case when m.away_to >= today then m.away_from end,
    'away_to', case when m.away_to >= today then m.away_to end,
    'away_note', case when m.away_to >= today then m.away_note end,
    'away_tell', m.away_tell and m.away_to >= today,
    'hand_asked_at', m.hand_asked_at,
    'clients', (select count(*) from public.coach_links l
                 where l.coach_id = me and l.status = 'active' and l.client_id is not null
                   and l.client_id <> l.coach_id),
    'agreed', (select count(*) from public.coach_links l
                where l.coach_id = me and l.status = 'active' and l.team_ok = t.id
                  and l.client_id <> l.coach_id),
    -- who else coaches in the team, so a coach can choose whom to move a client to: names, and room
    'coaches', coalesce((
      select jsonb_agg(jsonb_build_object('coach', x.coach_id, 'name', x.name, 'cap', x.cap, 'clients', x.n,
                                          'away', x.away) order by x.name)
        from (select m2.coach_id, m2.name, m2.cap,
                     (select count(*) from public.coach_links l where l.coach_id = m2.coach_id and l.status = 'active'
                        and l.client_id is not null and l.client_id <> l.coach_id) as n,
                     (m2.away_from <= today and m2.away_to >= today) as away
                from public.coach_team_members m2
               where m2.team_id = t.id and m2.status = 'active' and 'coach' = any(m2.roles) and m2.coach_id <> me
              union all
              select t.owner_id, t.owner_name, null::integer,
                     (select count(*) from public.coach_links l where l.coach_id = t.owner_id and l.status = 'active'
                        and l.client_id is not null and l.client_id <> l.coach_id),
                     false) x), '[]'::jsonb));
end;
$$;

-- ---------- the client: their coach's team, and whether their coach is away and told them ----------
create or replace function public.coach_team_for_me() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_links;
  t public.coach_teams;
  m public.coach_team_members;
  today date := (now() at time zone 'Europe/Dublin')::date;
begin
  select * into l from public.coach_links x where x.client_id = me and x.status in ('active', 'paused');
  if l.id is null then return null; end if;
  select x.* into t from public.coach_teams x where x.id = public.coach_team_of(l.coach_id);
  if t.id is null then return null; end if;
  select x.* into m from public.coach_team_members x where x.coach_id = l.coach_id and x.status = 'active';
  return jsonb_build_object('id', t.id, 'name', t.name, 'owner_name', t.owner_name,
                            'ok', l.team_ok is not distinct from t.id, 'at', l.team_ok_at,
                            -- only once the coach chose to tell their clients, and only while it lasts
                            'away_to', case when m.away_tell and m.away_from <= today and m.away_to >= today
                                            then m.away_to end);
end;
$$;

-- ---------- spot checks ----------
create table public.coach_team_spots (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.coach_teams on delete cascade,
  checkin_id uuid not null unique references public.coach_checkins on delete cascade,
  coach_id   uuid not null references auth.users on delete cascade,
  verdict    text not null check (verdict in ('good', 'word')),
  note       text not null default '' check (char_length(note) <= 1000),
  at         timestamptz not null default now(),
  seen_at    timestamptz
);
create index coach_team_spots_team on public.coach_team_spots (team_id, at desc);
create index coach_team_spots_coach on public.coach_team_spots (coach_id, at desc);
alter table public.coach_team_spots enable row level security;
revoke all on public.coach_team_spots from anon, authenticated;

-- the week a spot check belongs to: Monday, Dublin time
create function public.coach_team_week() returns date
  language sql stable set search_path = ''
as $$
  select date_trunc('week', (now() at time zone 'Europe/Dublin'))::date;
$$;

-- Up to five answered weekly check-ins of the last 14 days, from clients who agreed to the team, with a coach
-- in it (never the owner's own clients), not looked at yet. The pick is random but stays the same all week.
create function public.coach_team_spot_pick() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  wk date := public.coach_team_week();
  done integer;
begin
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is null then raise exception 'not_found'; end if;
  select count(*) into done from public.coach_team_spots s where s.team_id = t.id and s.at >= wk;
  return jsonb_build_object(
    'week', wk, 'done', done, 'goal', 5,
    'pool', (select count(*) from public.coach_checkins c join public.coach_links l on l.id = c.link_id
              join public.coach_team_members m on m.coach_id = l.coach_id and m.team_id = t.id and m.status = 'active'
             where l.team_ok = t.id and l.status = 'active' and c.kind = 'checkin' and c.feedback is not null
               and c.feedback_at > now() - interval '14 days'),
    'rows', coalesce((
      select jsonb_agg(r) from (
        select jsonb_build_object(
                 'id', c.id, 'link', l.id, 'client', l.client_name, 'coach', l.coach_id,
                 'coach_name', public.coach_team_first(t.id, l.coach_id),
                 'week', c.week, 'title', c.title, 'answers', c.answers, 'feedback', c.feedback,
                 'created_at', c.created_at, 'feedback_at', c.feedback_at) as r
          from public.coach_checkins c
          join public.coach_links l on l.id = c.link_id
          join public.coach_team_members m on m.coach_id = l.coach_id and m.team_id = t.id and m.status = 'active'
         where l.team_ok = t.id and l.status = 'active' and c.kind = 'checkin' and c.feedback is not null
           and c.feedback_at > now() - interval '14 days'
           and not exists (select 1 from public.coach_team_spots s where s.checkin_id = c.id)
         order by md5(c.id::text || wk::text)
         limit greatest(0, 5 - done)) z), '[]'::jsonb));
end;
$$;

create function public.coach_team_spot_put(p_checkin uuid, p_verdict text, p_note text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  l public.coach_links;
  new_id uuid;
  note text := btrim(coalesce(p_note, ''));
begin
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is null then raise exception 'not_found'; end if;
  if p_verdict not in ('good', 'word') then raise exception 'not_allowed'; end if;
  if char_length(note) > 1000 then raise exception 'not_allowed'; end if;
  if p_verdict = 'word' and note = '' then raise exception 'no_note'; end if;
  select l2.* into l from public.coach_checkins c join public.coach_links l2 on l2.id = c.link_id
   where c.id = p_checkin and c.feedback is not null and l2.team_ok = t.id
     and exists (select 1 from public.coach_team_members m where m.coach_id = l2.coach_id and m.team_id = t.id and m.status = 'active');
  if l.id is null then raise exception 'not_found'; end if;
  insert into public.coach_team_spots (team_id, checkin_id, coach_id, verdict, note)
    values (t.id, p_checkin, l.coach_id, p_verdict, note)
    on conflict (checkin_id) do update set verdict = excluded.verdict, note = excluded.note, at = now(), seen_at = null
    returning id into new_id;
  perform public.coach_team_note(t.id, 'spot', l.coach_id, jsonb_build_object('verdict', p_verdict));
  perform public.push_add(l.coach_id, 'team', 'spot:' || new_id, public.coach_team_first(t.id, me),
                          case when p_verdict = 'good' then 'Liked one of your check-in replies'
                               else 'Left you a note on a check-in reply' end, 'team', 'team');
  return new_id;
end;
$$;

-- The owner: every spot check of the last 90 days. A coach: their own, and reading them marks them seen.
create function public.coach_team_spots() returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  out jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is not null then
    return coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'checkin', s.checkin_id, 'coach', s.coach_id,
               'coach_name', public.coach_team_first(t.id, s.coach_id),
               'client', case when l.team_ok = t.id then l.client_name end,
               'week', c.week, 'verdict', s.verdict, 'note', s.note, 'at', s.at, 'seen', s.seen_at is not null)
             order by s.at desc)
        from public.coach_team_spots s
        join public.coach_checkins c on c.id = s.checkin_id
        join public.coach_links l on l.id = c.link_id
       where s.team_id = t.id and s.at > now() - interval '90 days'), '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'checkin', s.checkin_id, 'client', l.client_name, 'link', l.id, 'week', c.week,
           'verdict', s.verdict, 'note', s.note, 'at', s.at, 'seen', s.seen_at is not null)
         order by s.at desc), '[]'::jsonb) into out
    from public.coach_team_spots s
    join public.coach_checkins c on c.id = s.checkin_id
    join public.coach_links l on l.id = c.link_id
   where s.coach_id = me and s.at > now() - interval '90 days';
  update public.coach_team_spots s set seen_at = now() where s.coach_id = me and s.seen_at is null;
  return out;
end;
$$;

-- ---------- team activity ----------
-- What happened in the team, newest first, for the owner. A member is named by first name; a client never.
create function public.coach_team_activity(p_days integer default 30) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  t public.coach_teams;
  days integer := least(greatest(coalesce(p_days, 30), 1), 90);
begin
  select * into t from public.coach_teams x where x.owner_id = me;
  if t.id is null then raise exception 'not_found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', e.id, 'at', e.at, 'kind', e.kind,
             'who', case when e.who is null then null when e.who = me then 'You' else public.coach_team_first(t.id, e.who) end,
             'about', case when e.about is null then coalesce(e.detail->>'name', '')
                           when e.about = me then 'You' else public.coach_team_first(t.id, e.about) end,
             'to', case when e.detail ? 'to' then public.coach_team_first(t.id, (e.detail->>'to')::uuid) end,
             'detail', e.detail - 'to' - 'name')
           order by e.at desc, e.id desc)
      from (select * from public.coach_team_events x
             where x.team_id = t.id and x.at > now() - make_interval(days => days)
             order by x.at desc limit 200) e), '[]'::jsonb);
end;
$$;

-- ---------- who may call what ----------
do $$
declare f text;
begin
  foreach f in array array[
    'coach_team_cap(uuid, integer)', 'coach_team_away(uuid, date, date, text, boolean)',
    'coach_team_hand_ask(uuid)', 'coach_team_hand_done()', 'coach_team_mine()', 'coach_team_for_me()',
    'coach_team_spot_pick()', 'coach_team_spot_put(uuid, text, text)', 'coach_team_spots()',
    'coach_team_activity(integer)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.coach_team_week() from public, anon;
revoke all on function public.coach_team_members_log() from public, anon, authenticated;
revoke all on function public.coach_team_moves_log() from public, anon, authenticated;
