-- Groups and journey challenges (owner's approval, 2 December 2026: "Plan: coach groups and challenges").
--
-- A coach makes as many groups of their own clients as they like. Each group has a feed the coach posts to
-- (words, a link to a video or a page, pinned or for later) and can carry one challenge: a journey along a
-- route, where each habit a client keeps that day earns a way to travel and some kilometres, to a finish
-- everyone can reach. There is no ranking.
--
--   coach_groups         one row a group. Only the coach reads and writes the table.
--   coach_group_members  who was asked, who joined, under what name. The coach asks; only the client answers,
--                        through coach_group_answer(). Only the coach reads the table.
--   coach_group_posts    what the coach posts. Only the coach reads and writes the table.
--   coach_group_reacts   one reaction a member leaves on a post, written through coach_group_react().
--   coach_group_seen     when a member last opened the group, so the coach can see who has seen a post.
--   coach_group_days     a member's day in the challenge: which counted habits they kept (a small number,
--                        never what they ate or did) and the kilometres that came to. Written only through
--                        coach_group_publish(), which works the kilometres out itself.
--
-- A client never reads these tables. Their app asks coach_groups_for(link) for the groups they were asked to
-- or joined, and coach_group_view(group) for one they joined: the posts, the other members who joined and do
-- not travel privately (their chosen name, their kilometres and how they travel this week), and nothing else.
-- Another member's days, their real name and their email are never given out.

create table public.coach_groups (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null check (char_length(name) between 2 and 40),
  about      text not null default '' check (char_length(about) <= 300),
  colour     text not null default 'ember' check (colour in ('ember', 'gold', 'good', 'ice', 'primary')),
  to_all     boolean not null default false, -- every client is asked, new ones included
  closed     boolean not null default false, -- read only: the coach posts nothing new and no day is counted
  challenge  jsonb check (
    challenge is null or (jsonb_typeof(challenge) = 'object' and octet_length(challenge::text) <= 2000)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coach_groups_coach on public.coach_groups (coach_id, created_at);
alter table public.coach_groups enable row level security;

create function public.coach_groups_count() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select count(*) from public.coach_groups g where g.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_groups_count() from public, anon;
grant execute on function public.coach_groups_count() to authenticated;

create policy "groups: a coach reads their own" on public.coach_groups
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "groups: a coach adds their own, up to 100" on public.coach_groups
  for insert to authenticated with check (coach_id = (select auth.uid()) and public.coach_groups_count() < 100);
create policy "groups: a coach changes their own" on public.coach_groups
  for update to authenticated using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
create policy "groups: a coach removes their own" on public.coach_groups
  for delete to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_groups from anon, authenticated;
grant select, delete on public.coach_groups to authenticated;
grant insert (id, name, about, colour, to_all, challenge) on public.coach_groups to authenticated;
grant update (name, about, colour, to_all, closed, challenge, updated_at) on public.coach_groups to authenticated;

create table public.coach_group_members (
  group_id   uuid not null references public.coach_groups on delete cascade,
  link_id    uuid not null references public.coach_links on delete cascade,
  state      text not null default 'asked' check (state in ('asked', 'joined', 'declined')),
  name       text not null default '' check (char_length(name) <= 24),
  private    boolean not null default false, -- travels without being drawn on the group's map
  muted      boolean not null default false,
  asked_at   timestamptz not null default now(),
  joined_at  timestamptz,
  primary key (group_id, link_id)
);
create index coach_group_members_link on public.coach_group_members (link_id);
alter table public.coach_group_members enable row level security;

create policy "members: the coach of the group reads them" on public.coach_group_members
  for select to authenticated using (
    exists (select 1 from public.coach_groups g where g.id = group_id and g.coach_id = (select auth.uid()))
  );
create policy "members: the coach asks their own client" on public.coach_group_members
  for insert to authenticated with check (
    state = 'asked' and name = '' and joined_at is null
    and exists (select 1 from public.coach_groups g where g.id = group_id and g.coach_id = (select auth.uid()))
    and exists (
      select 1 from public.coach_links l
       where l.id = link_id and l.coach_id = (select auth.uid()) and l.client_id is not null
         and l.status in ('active', 'paused')
    )
  );
create policy "members: the coach takes someone out" on public.coach_group_members
  for delete to authenticated using (
    exists (select 1 from public.coach_groups g where g.id = group_id and g.coach_id = (select auth.uid()))
  );
revoke all on public.coach_group_members from anon, authenticated;
grant select, delete on public.coach_group_members to authenticated;
grant insert (group_id, link_id) on public.coach_group_members to authenticated;

create table public.coach_group_posts (
  id         bigint generated always as identity primary key,
  group_id   uuid not null references public.coach_groups on delete cascade,
  body       text not null default '' check (char_length(body) <= 4000),
  -- a link the post carries: { k: 'video' | 'link', url, n }. Its picture is never fetched.
  ref        jsonb check (ref is null or (jsonb_typeof(ref) = 'object' and octet_length(ref::text) <= 1000)),
  pinned     boolean not null default false,
  at         timestamptz not null default now(), -- when members see it; later than now is a post for later
  created_at timestamptz not null default now(),
  check (char_length(body) > 0 or ref is not null)
);
create index coach_group_posts_group on public.coach_group_posts (group_id, at desc);
alter table public.coach_group_posts enable row level security;

create function public.coach_group_mine(p_group uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.coach_groups g where g.id = p_group and g.coach_id = (select auth.uid()));
$$;
revoke all on function public.coach_group_mine(uuid) from public, anon;
grant execute on function public.coach_group_mine(uuid) to authenticated;

create policy "posts: the coach of the group" on public.coach_group_posts
  for all to authenticated using (public.coach_group_mine(group_id)) with check (public.coach_group_mine(group_id));
revoke all on public.coach_group_posts from anon, authenticated;
grant select, delete on public.coach_group_posts to authenticated;
grant insert (group_id, body, ref, pinned, at) on public.coach_group_posts to authenticated;
grant update (body, ref, pinned, at) on public.coach_group_posts to authenticated;

create table public.coach_group_reacts (
  post_id    bigint not null references public.coach_group_posts on delete cascade,
  link_id    uuid not null references public.coach_links on delete cascade,
  kind       text not null check (kind in ('heart', 'up', 'flame', 'tick', 'q')),
  created_at timestamptz not null default now(),
  primary key (post_id, link_id)
);
alter table public.coach_group_reacts enable row level security;
create policy "reactions: the coach of the group reads them" on public.coach_group_reacts
  for select to authenticated using (
    exists (select 1 from public.coach_group_posts p where p.id = post_id and public.coach_group_mine(p.group_id))
  );
revoke all on public.coach_group_reacts from anon, authenticated;
grant select on public.coach_group_reacts to authenticated;

create table public.coach_group_seen (
  group_id uuid not null references public.coach_groups on delete cascade,
  link_id  uuid not null references public.coach_links on delete cascade,
  seen_at  timestamptz not null default now(),
  primary key (group_id, link_id)
);
alter table public.coach_group_seen enable row level security;
create policy "seen: the coach of the group reads it" on public.coach_group_seen
  for select to authenticated using (public.coach_group_mine(group_id));
revoke all on public.coach_group_seen from anon, authenticated;
grant select on public.coach_group_seen to authenticated;

create table public.coach_group_days (
  group_id   uuid not null references public.coach_groups on delete cascade,
  link_id    uuid not null references public.coach_links on delete cascade,
  cid        text not null check (char_length(cid) between 1 and 40), -- which challenge
  day        date not null,
  kept       smallint not null check (kept between 0 and 31), -- 1 food, 2 coach's habit, 4 steps or water, 8 moved, 16 all
  km         smallint not null check (km between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (group_id, link_id, cid, day)
);
create index coach_group_days_group on public.coach_group_days (group_id, cid, day);
alter table public.coach_group_days enable row level security;
create policy "days: the coach of the group reads them" on public.coach_group_days
  for select to authenticated using (public.coach_group_mine(group_id));
revoke all on public.coach_group_days from anon, authenticated;
grant select on public.coach_group_days to authenticated;

-- which of the caller's links is in this group, and joined, with a coach who is still theirs
create function public.coach_group_link(p_group uuid, p_joined boolean) returns uuid
  language sql stable security definer set search_path = ''
as $$
  select l.id
    from public.coach_groups g
    join public.coach_links l on l.coach_id = g.coach_id
    left join public.coach_group_members m on m.group_id = g.id and m.link_id = l.id
   where g.id = p_group
     and l.client_id = (select auth.uid())
     and l.status in ('active', 'paused')
     and (case when p_joined then m.state = 'joined' else (m.state is not null or g.to_all) end)
   limit 1;
$$;
revoke all on function public.coach_group_link(uuid, boolean) from public, anon;

-- the client: the groups they were asked to, joined or turned down, newest first
create function public.coach_groups_for(p_link uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'name', g.name, 'about', g.about, 'colour', g.colour, 'closed', g.closed,
           'challenge', g.challenge,
           'state', coalesce(m.state, 'asked'), 'me', coalesce(m.name, ''), 'private', coalesce(m.private, false),
           'muted', coalesce(m.muted, false),
           'members', (select count(*) from public.coach_group_members x where x.group_id = g.id and x.state = 'joined'),
           'new', case when coalesce(m.state, 'asked') = 'joined' then (
             select count(*) from public.coach_group_posts p
              where p.group_id = g.id and p.at <= now()
                and p.at > coalesce((select s.seen_at from public.coach_group_seen s where s.group_id = g.id and s.link_id = l.id), m.joined_at)
           ) else 0 end
         ) order by g.created_at desc), '[]'::jsonb)
    from public.coach_links l
    join public.coach_groups g on g.coach_id = l.coach_id
    left join public.coach_group_members m on m.group_id = g.id and m.link_id = l.id
   where l.id = p_link
     and l.client_id = (select auth.uid())
     and l.status in ('active', 'paused')
     and (m.state is not null or g.to_all);
$$;
revoke all on function public.coach_groups_for(uuid) from public, anon;
grant execute on function public.coach_groups_for(uuid) to authenticated;

-- the client: join under a name of their choosing, change that name, travel privately or not, mute; or turn
-- it down, which also leaves it: their reactions and their days in the challenge go with them
create function public.coach_group_answer(p_group uuid, p_join boolean, p_name text default '',
                                          p_private boolean default false, p_muted boolean default false)
  returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  lk uuid := public.coach_group_link(p_group, false);
  nm text := btrim(coalesce(p_name, ''));
begin
  if lk is null then raise exception 'not_found'; end if;
  if p_join then
    if char_length(nm) not between 1 and 24 then raise exception 'name'; end if;
    insert into public.coach_group_members (group_id, link_id, state, name, private, muted, joined_at)
      values (p_group, lk, 'joined', nm, coalesce(p_private, false), coalesce(p_muted, false), now())
      on conflict (group_id, link_id) do update
        set state = 'joined', name = nm, private = coalesce(p_private, false), muted = coalesce(p_muted, false),
            joined_at = coalesce(public.coach_group_members.joined_at, now());
  else
    insert into public.coach_group_members (group_id, link_id, state, name, joined_at)
      values (p_group, lk, 'declined', '', null)
      on conflict (group_id, link_id) do update set state = 'declined', name = '', private = false, joined_at = null;
    delete from public.coach_group_reacts r using public.coach_group_posts p
      where r.post_id = p.id and p.group_id = p_group and r.link_id = lk;
    delete from public.coach_group_days d where d.group_id = p_group and d.link_id = lk;
    delete from public.coach_group_seen s where s.group_id = p_group and s.link_id = lk;
  end if;
end;
$$;
revoke all on function public.coach_group_answer(uuid, boolean, text, boolean, boolean) from public, anon;
grant execute on function public.coach_group_answer(uuid, boolean, text, boolean, boolean) to authenticated;

-- the client: what a group they joined shows them, and the time they opened it is noted for the coach
create function public.coach_group_view(p_group uuid) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  lk uuid := public.coach_group_link(p_group, true);
  ch jsonb;
  v_cid text;
  wk date := date_trunc('week', current_date)::date;
begin
  if lk is null then raise exception 'not_found'; end if;
  insert into public.coach_group_seen (group_id, link_id, seen_at) values (p_group, lk, now())
    on conflict (group_id, link_id) do update set seen_at = now();
  select g.challenge into ch from public.coach_groups g where g.id = p_group;
  v_cid := ch ->> 'id';
  return jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'body', p.body, 'ref', p.ref, 'pinned', p.pinned, 'at', p.at,
               'rx', (select coalesce(jsonb_object_agg(k.kind, k.n), '{}'::jsonb) from (
                        select r.kind, count(*) n from public.coach_group_reacts r where r.post_id = p.id group by r.kind
                      ) k),
               'mine', (select r.kind from public.coach_group_reacts r where r.post_id = p.id and r.link_id = lk)
             ) order by p.pinned desc, p.at desc)
        from (select * from public.coach_group_posts x where x.group_id = p_group and x.at <= now()
               order by x.pinned desc, x.at desc limit 200) p
    ), '[]'::jsonb),
    -- the others on the map: their chosen name, their kilometres and their best way this week; never their days
    'map', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', m.name, 'me', m.link_id = lk,
               'km', coalesce((select sum(d.km) from public.coach_group_days d
                                where d.group_id = p_group and d.link_id = m.link_id and d.cid = v_cid), 0),
               'way', coalesce((select max(d.kept) filter (where d.km > 0) from public.coach_group_days d
                                 where d.group_id = p_group and d.link_id = m.link_id and d.cid = v_cid and d.day >= wk), 0)
             ) order by m.joined_at)
        from public.coach_group_members m
       where m.group_id = p_group and m.state = 'joined' and (not m.private or m.link_id = lk)
    ), '[]'::jsonb),
    'private', (select count(*) from public.coach_group_members m
                 where m.group_id = p_group and m.state = 'joined' and m.private and m.link_id <> lk),
    -- the group's own total, for a journey travelled together
    'total', coalesce((select sum(d.km) from public.coach_group_days d where d.group_id = p_group and d.cid = v_cid), 0),
    -- days in a row, up to yesterday or today, on which everyone who had joined by then kept at least one habit
    'streak', (
      with days as (
        select gs::date d from generate_series(current_date - 60, current_date, interval '1 day') gs
      ), ok as (
        select days.d,
               (select count(*) from public.coach_group_members m
                 where m.group_id = p_group and m.state = 'joined' and m.joined_at::date <= days.d) as n,
               (select count(*) from public.coach_group_days x
                 where x.group_id = p_group and x.cid = v_cid and x.day = days.d and x.km > 0
                   and exists (select 1 from public.coach_group_members m
                                where m.group_id = p_group and m.link_id = x.link_id and m.state = 'joined')) as did
          from days
      )
      select count(*) from ok
       where ok.d > coalesce((select max(o.d) from ok o where o.n > 0 and o.did < o.n and o.d < current_date), current_date - 61)
         and ok.n > 0 and ok.did >= ok.n
    )
  );
end;
$$;
revoke all on function public.coach_group_view(uuid) from public, anon;
grant execute on function public.coach_group_view(uuid) to authenticated;

-- the client: leave a reaction on a post in a group they joined; an empty kind takes it back
create function public.coach_group_react(p_post bigint, p_kind text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  gid uuid;
  lk uuid;
begin
  select p.group_id into gid from public.coach_group_posts p where p.id = p_post and p.at <= now();
  lk := public.coach_group_link(gid, true);
  if gid is null or lk is null then raise exception 'not_found'; end if;
  if coalesce(p_kind, '') = '' then
    delete from public.coach_group_reacts where post_id = p_post and link_id = lk;
  else
    insert into public.coach_group_reacts (post_id, link_id, kind) values (p_post, lk, p_kind)
      on conflict (post_id, link_id) do update set kind = excluded.kind, created_at = now();
  end if;
end;
$$;
revoke all on function public.coach_group_react(bigint, text) from public, anon;
grant execute on function public.coach_group_react(bigint, text) to authenticated;

-- how far a day goes: the habits the challenge counts that were kept, and every one of them kept as a bonus
create function public.coach_group_km(p_kept integer, p_counts integer) returns integer
  language sql immutable set search_path = ''
as $$
  select (case when p_kept & p_counts & 1 > 0 then 10 else 0 end)
       + (case when p_kept & p_counts & 2 > 0 then 15 else 0 end)
       + (case when p_kept & p_counts & 4 > 0 then 15 else 0 end)
       + (case when p_kept & p_counts & 8 > 0 then 25 else 0 end)
       + (case when p_counts & 15 > 0 and p_kept & p_counts & 15 = p_counts & 15 then 35 else 0 end);
$$;

-- the client: their own days in the group's challenge, as [{ d, kept }] for the last week. The kilometres are
-- worked out here from what the challenge counts; a day outside the challenge, or more than a week back, is
-- left alone.
create function public.coach_group_publish(p_group uuid, p_days jsonb) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  lk uuid := public.coach_group_link(p_group, true);
  ch jsonb;
  counts integer;
  st date;
  en date;
  x jsonb;
  dd date;
  kept integer;
  n integer := 0;
begin
  if lk is null then raise exception 'not_found'; end if;
  select g.challenge into ch from public.coach_groups g where g.id = p_group and not g.closed;
  if ch is null or jsonb_typeof(p_days) <> 'array' then return 0; end if;
  counts := coalesce((ch ->> 'counts')::integer, 0) & 15;
  st := (ch ->> 'start')::date;
  en := st + greatest(1, least(coalesce((ch ->> 'days')::integer, 28), 90)) - 1;
  for x in select * from jsonb_array_elements(p_days) limit 14 loop
    begin
      dd := (x ->> 'd')::date;
      kept := coalesce((x ->> 'kept')::integer, 0);
    exception when others then
      continue;
    end;
    if dd < st or dd > en or dd < current_date - 7 or dd > current_date + 1 or kept not between 0 and 31 then
      continue;
    end if;
    kept := kept & counts;
    if counts > 0 and kept = counts then kept := kept | 16; end if;
    if kept = 0 then
      -- a day with nothing kept is not stored: an entry taken back takes the day with it
      delete from public.coach_group_days d
        where d.group_id = p_group and d.link_id = lk and d.cid = ch ->> 'id' and d.day = dd;
    else
      insert into public.coach_group_days (group_id, link_id, cid, day, kept, km, updated_at)
        values (p_group, lk, ch ->> 'id', dd, kept, public.coach_group_km(kept, counts), now())
        on conflict (group_id, link_id, cid, day) do update
          set kept = excluded.kept, km = excluded.km, updated_at = now();
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_group_publish(uuid, jsonb) from public, anon;
grant execute on function public.coach_group_publish(uuid, jsonb) to authenticated;

-- ending the coaching takes the client out of the coach's groups, with what they left there
create function public.coach_groups_on_link_end() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'ended' and old.status <> 'ended' then
    delete from public.coach_group_members where link_id = new.id;
    delete from public.coach_group_reacts where link_id = new.id;
    delete from public.coach_group_days where link_id = new.id;
    delete from public.coach_group_seen where link_id = new.id;
  end if;
  return new;
end;
$$;
create trigger coach_groups_link_end after update of status on public.coach_links
  for each row execute function public.coach_groups_on_link_end();
