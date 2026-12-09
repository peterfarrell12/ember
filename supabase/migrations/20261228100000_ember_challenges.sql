-- Ember challenges: journeys Ember itself sets up, that anyone with an account can join, with a coach or
-- without (owner's request, 9 December 2026: "it can be something any regular user can take part of, i.e. Ember
-- can set up challenges"; plan: https://claude.ai/artifact/1hLwY9E9LqYmAJLyaKr1AD).
--
-- A challenge is a journey along a route to a finish everyone can reach. The app sends which of the four counted
-- behaviours were kept each day (a number from 0 to 15) and the database works the kilometres out itself with
-- coach_group_km(), exactly as a coach's journey does. No food, weight or other figure is ever sent.
--
-- The rules:
--   - Nobody reads these tables through the API: everything is an ember_challenge_* function.
--   - A person is shown to other travellers only if they chose to be (seen), under a name they chose, and then
--     only to those on the same stretch of the route, 24 at most, in the order of their names. Nobody is ranked.
--   - What everyone travelled together is given only once three people are in, so one person's distance can
--     never be worked out from it.
--   - A name three different people report is hidden until an Ember admin looks at it.
--   - A coach never reads any of this: a client's app puts their own progress in the copy it sends, when the
--     client switched that on (coach_ok is only remembered here so it follows the person between devices).
--   - An Ember admin is a row of ember_admins, added by the owner in SQL. Admin functions refuse everyone else.
--   - Deleting an account removes the person's membership and days (the foreign keys cascade).
--
-- Everything here is new: no existing table, function or policy is changed.

create table public.ember_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.ember_admins enable row level security;
revoke all on public.ember_admins from anon, authenticated;

create function public.ember_is_admin() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.ember_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.ember_is_admin() from public, anon;
grant execute on function public.ember_is_admin() to authenticated;

create table public.ember_challenges (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  about text not null default '' check (char_length(about) <= 280),
  route text not null check (route ~ '^[a-z]{2,12}$'),
  start_on date not null,
  days integer not null check (days between 7 and 90),
  counts integer not null check (counts between 1 and 15),
  finish integer not null check (finish between 10 and 9000),
  -- the kilometre each stop of the route sits at, first 0 and last the finish (worked out by the app's landmarks())
  stops integer[] not null check (cardinality(stops) between 2 and 24),
  state text not null default 'draft' check (state in ('draft', 'open', 'closed')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ember_challenges enable row level security;
revoke all on public.ember_challenges from anon, authenticated;

create table public.ember_challenge_members (
  challenge_id uuid not null references public.ember_challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 24),
  seen boolean not null default false,
  coach_ok boolean not null default false,
  hidden boolean not null default false,
  km integer not null default 0,
  last_day date,
  finished_on date,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index ember_challenge_members_user on public.ember_challenge_members (user_id);
alter table public.ember_challenge_members enable row level security;
revoke all on public.ember_challenge_members from anon, authenticated;

create table public.ember_challenge_days (
  challenge_id uuid not null,
  user_id uuid not null,
  day date not null,
  kept integer not null check (kept between 1 and 31),
  km integer not null,
  updated_at timestamptz not null default now(),
  primary key (challenge_id, user_id, day),
  foreign key (challenge_id, user_id) references public.ember_challenge_members (challenge_id, user_id) on delete cascade
);
alter table public.ember_challenge_days enable row level security;
revoke all on public.ember_challenge_days from anon, authenticated;

create table public.ember_challenge_reports (
  challenge_id uuid not null,
  user_id uuid not null,
  by uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (challenge_id, user_id, by),
  foreign key (challenge_id, user_id) references public.ember_challenge_members (challenge_id, user_id) on delete cascade
);
alter table public.ember_challenge_reports enable row level security;
revoke all on public.ember_challenge_reports from anon, authenticated;

-- a challenge as the app is given it
create function public.ember_challenge_json(c public.ember_challenges) returns jsonb
  language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'about', c.about, 'route', c.route, 'start', c.start_on, 'days', c.days,
    'counts', c.counts, 'finish', c.finish, 'stops', to_jsonb(c.stops), 'state', c.state);
$$;
revoke all on function public.ember_challenge_json(public.ember_challenges) from public, anon, authenticated;

-- a name as it may be shown to strangers: short, and nothing that reads as a way to reach someone
create function public.ember_challenge_name(p_name text) returns text
  language plpgsql immutable set search_path = ''
as $$
declare
  n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if char_length(n) > 24 or n ~ '[@<>/\\]' or n ~* '(https?:|www\.)' or n ~ '\d{6,}' then
    raise exception 'name';
  end if;
  return n;
end;
$$;
revoke all on function public.ember_challenge_name(text) from public, anon, authenticated;

-- The challenges a person can see: those open (until a month after their last day), and any they are in.
create function public.ember_challenges_list() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(
    public.ember_challenge_json(c) || jsonb_build_object(
      'n', (select count(*) from public.ember_challenge_members x where x.challenge_id = c.id),
      'me', case when m.user_id is null then null else jsonb_build_object(
        'name', m.name, 'seen', m.seen, 'coach', m.coach_ok, 'km', m.km, 'fin', m.finished_on, 'hidden', m.hidden) end)
    order by c.start_on, c.created_at), '[]'::jsonb)
  from public.ember_challenges c
  left join public.ember_challenge_members m on m.challenge_id = c.id and m.user_id = (select auth.uid())
  where (select auth.uid()) is not null
    and c.state <> 'draft'
    and (m.user_id is not null or (c.state = 'open' and c.start_on + c.days - 1 >= current_date - 30));
$$;
revoke all on function public.ember_challenges_list() from public, anon;
grant execute on function public.ember_challenges_list() to authenticated;

-- Join, or change how one is in it. Nothing is assumed: seen and coach_ok are what the person chose.
create function public.ember_challenge_join(p_id uuid, p_name text, p_seen boolean, p_coach boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.ember_challenges;
  n text := public.ember_challenge_name(p_name);
  was public.ember_challenge_members;
begin
  if me is null then raise exception 'not_found'; end if;
  select * into c from public.ember_challenges x where x.id = p_id and x.state <> 'draft';
  if c.id is null then raise exception 'not_found'; end if;
  if coalesce(p_seen, false) and char_length(n) < 2 then raise exception 'name'; end if;
  select * into was from public.ember_challenge_members m where m.challenge_id = p_id and m.user_id = me;
  if was.user_id is null then
    if c.state <> 'open' or current_date > c.start_on + c.days - 1 then raise exception 'closed'; end if;
    insert into public.ember_challenge_members (challenge_id, user_id, name, seen, coach_ok)
      values (p_id, me, n, coalesce(p_seen, false), coalesce(p_coach, false));
  else
    update public.ember_challenge_members m
      set name = n, seen = coalesce(p_seen, false), coach_ok = coalesce(p_coach, false),
          hidden = case when lower(n) = lower(was.name) then m.hidden else false end
      where m.challenge_id = p_id and m.user_id = me;
    -- a new name starts clean
    if lower(n) <> lower(was.name) then
      delete from public.ember_challenge_reports r where r.challenge_id = p_id and r.user_id = me;
    end if;
  end if;
end;
$$;
revoke all on function public.ember_challenge_join(uuid, text, boolean, boolean) from public, anon;
grant execute on function public.ember_challenge_join(uuid, text, boolean, boolean) to authenticated;

-- Leave: the membership, the days and any reports go with it.
create function public.ember_challenge_leave(p_id uuid) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.ember_challenge_members m where m.challenge_id = p_id and m.user_id = (select auth.uid());
$$;
revoke all on function public.ember_challenge_leave(uuid) from public, anon;
grant execute on function public.ember_challenge_leave(uuid) to authenticated;

-- Send one's own days: [{ d, kept }]. Only the last week, only inside the challenge, and the kilometres are the
-- database's own sum. Returns how many days were taken.
create function public.ember_challenge_publish(p_id uuid, p_days jsonb) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.ember_challenges;
  en date;
  x jsonb;
  dd date;
  kept integer;
  n integer := 0;
  total integer;
begin
  if me is null or not exists (
    select 1 from public.ember_challenge_members m where m.challenge_id = p_id and m.user_id = me
  ) then raise exception 'not_found'; end if;
  select * into c from public.ember_challenges x where x.id = p_id and x.state = 'open';
  if c.id is null or jsonb_typeof(p_days) <> 'array' then return 0; end if;
  en := c.start_on + c.days - 1;
  for x in select * from jsonb_array_elements(p_days) limit 14 loop
    begin
      dd := (x ->> 'd')::date;
      kept := coalesce((x ->> 'kept')::integer, 0);
    exception when others then
      continue;
    end;
    if dd < c.start_on or dd > en or dd < current_date - 7 or dd > current_date + 1 or kept not between 0 and 31 then
      continue;
    end if;
    kept := kept & c.counts;
    if kept = c.counts then kept := kept | 16; end if;
    if kept = 0 then
      delete from public.ember_challenge_days d where d.challenge_id = p_id and d.user_id = me and d.day = dd;
    else
      insert into public.ember_challenge_days (challenge_id, user_id, day, kept, km, updated_at)
        values (p_id, me, dd, kept, public.coach_group_km(kept, c.counts), now())
        on conflict (challenge_id, user_id, day) do update
          set kept = excluded.kept, km = excluded.km, updated_at = now();
    end if;
    n := n + 1;
  end loop;
  select coalesce(sum(d.km), 0) into total from public.ember_challenge_days d
    where d.challenge_id = p_id and d.user_id = me;
  update public.ember_challenge_members m
    set km = total,
        last_day = (select max(d.day) from public.ember_challenge_days d where d.challenge_id = p_id and d.user_id = me),
        finished_on = case when total >= c.finish then coalesce(m.finished_on, least(current_date, en)) else null end
    where m.challenge_id = p_id and m.user_id = me;
  return n;
end;
$$;
revoke all on function public.ember_challenge_publish(uuid, jsonb) from public, anon;
grant execute on function public.ember_challenge_publish(uuid, jsonb) to authenticated;

-- What a traveller sees: their own days, how many are on the road, what everyone travelled together (from
-- three up), how many are on each stretch, who chose to be seen on their own stretch, and how many finished.
create function public.ember_challenge_view(p_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.ember_challenges;
  m public.ember_challenge_members;
  n integer;
  mine integer;
  res jsonb;
begin
  select * into c from public.ember_challenges x where x.id = p_id and x.state <> 'draft';
  select * into m from public.ember_challenge_members x where x.challenge_id = p_id and x.user_id = me;
  if c.id is null or m.user_id is null then raise exception 'not_found'; end if;
  select count(*) into n from public.ember_challenge_members x where x.challenge_id = p_id;
  -- the stretch a distance is on: how many stops have been reached
  mine := (select count(*) from unnest(c.stops) s where s <= m.km);
  res := jsonb_build_object(
    'me', jsonb_build_object('name', m.name, 'seen', m.seen, 'coach', m.coach_ok, 'km', m.km, 'fin', m.finished_on,
      'hidden', m.hidden,
      'days', coalesce((select jsonb_agg(jsonb_build_object('d', d.day, 'kept', d.kept, 'km', d.km) order by d.day)
        from public.ember_challenge_days d where d.challenge_id = p_id and d.user_id = me), '[]'::jsonb)),
    'n', n,
    'fin', (select count(*) from public.ember_challenge_members x where x.challenge_id = p_id and x.finished_on is not null),
    'week', (select count(*) from public.ember_challenge_members x where x.challenge_id = p_id and x.last_day >= current_date - 6));
  if n >= 3 then
    res := res || jsonb_build_object(
      'total', (select coalesce(sum(x.km), 0) from public.ember_challenge_members x where x.challenge_id = p_id),
      'legs', (select to_jsonb(array_agg(coalesce(b.k, 0) order by g.i))
        from generate_series(1, cardinality(c.stops)) g(i)
        left join (
          select (select count(*) from unnest(c.stops) s where s <= x.km) as leg, count(*) as k
          from public.ember_challenge_members x where x.challenge_id = p_id group by 1
        ) b on b.leg = g.i));
  end if;
  res := res || jsonb_build_object('near', coalesce((
    select jsonb_agg(jsonb_build_object('name', q.name, 'km', q.km, 'way', q.way) order by lower(q.name))
    from (
      select x.name, x.km,
        coalesce((select bit_or(d.kept) from public.ember_challenge_days d
          where d.challenge_id = p_id and d.user_id = x.user_id and d.day >= current_date - 6), 0) as way
      from public.ember_challenge_members x
      where x.challenge_id = p_id and x.user_id <> me and x.seen and not x.hidden and x.name <> ''
        and (select count(*) from unnest(c.stops) s where s <= x.km) = mine
        and not exists (select 1 from public.ember_challenge_reports r
          where r.challenge_id = p_id and r.user_id = x.user_id and r.by = me)
      order by md5(x.user_id::text || p_id::text)
      limit 24
    ) q), '[]'::jsonb));
  return res;
end;
$$;
revoke all on function public.ember_challenge_view(uuid) from public, anon;
grant execute on function public.ember_challenge_view(uuid) to authenticated;

-- Report a name. Whoever reports it stops seeing it at once; three different people hide it for everyone.
create function public.ember_challenge_report(p_id uuid, p_name text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  who uuid;
begin
  if me is null or not exists (
    select 1 from public.ember_challenge_members m where m.challenge_id = p_id and m.user_id = me
  ) then raise exception 'not_found'; end if;
  for who in
    select m.user_id from public.ember_challenge_members m
    where m.challenge_id = p_id and m.user_id <> me and m.seen and lower(m.name) = lower(btrim(coalesce(p_name, '')))
    limit 5
  loop
    insert into public.ember_challenge_reports (challenge_id, user_id, by) values (p_id, who, me)
      on conflict do nothing;
    if (select count(*) from public.ember_challenge_reports r where r.challenge_id = p_id and r.user_id = who) >= 3 then
      update public.ember_challenge_members m set hidden = true where m.challenge_id = p_id and m.user_id = who;
    end if;
  end loop;
end;
$$;
revoke all on function public.ember_challenge_report(uuid, text) from public, anon;
grant execute on function public.ember_challenge_report(uuid, text) to authenticated;

/* ---------- Ember's own side ---------- */

-- Every challenge, drafts included, with how it is going and the names people reported.
create function public.ember_admin_challenges() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  return (
    select coalesce(jsonb_agg(
      public.ember_challenge_json(c) || jsonb_build_object(
        'n', (select count(*) from public.ember_challenge_members x where x.challenge_id = c.id),
        'week', (select count(*) from public.ember_challenge_members x where x.challenge_id = c.id and x.last_day >= current_date - 6),
        'named', (select count(*) from public.ember_challenge_members x where x.challenge_id = c.id and x.seen and x.name <> ''),
        'fin', (select count(*) from public.ember_challenge_members x where x.challenge_id = c.id and x.finished_on is not null),
        'total', (select coalesce(sum(x.km), 0) from public.ember_challenge_members x where x.challenge_id = c.id),
        'reported', coalesce((
          select jsonb_agg(jsonb_build_object('name', q.name, 'n', q.k, 'hidden', q.hidden) order by q.k desc, lower(q.name))
          from (
            select x.name, x.hidden, count(r.by) as k
            from public.ember_challenge_members x
            join public.ember_challenge_reports r on r.challenge_id = x.challenge_id and r.user_id = x.user_id
            where x.challenge_id = c.id group by x.user_id, x.name, x.hidden
          ) q), '[]'::jsonb))
      order by c.start_on desc, c.created_at desc), '[]'::jsonb)
    from public.ember_challenges c);
end;
$$;
revoke all on function public.ember_admin_challenges() from public, anon;
grant execute on function public.ember_admin_challenges() to authenticated;

-- Make a challenge, or change one. Once anyone has joined, only its name, its line and its state can change:
-- the route, dates, what counts and the finish are what they joined.
create function public.ember_admin_challenge_save(p jsonb) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  cid uuid := nullif(p ->> 'id', '')::uuid;
  st text := coalesce(nullif(p ->> 'state', ''), 'draft');
  ks integer[];
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  if cid is not null and exists (select 1 from public.ember_challenge_members m where m.challenge_id = cid) then
    update public.ember_challenges c
      set name = btrim(p ->> 'name'), about = btrim(coalesce(p ->> 'about', '')), state = st, updated_at = now()
      where c.id = cid;
    return cid;
  end if;
  select array_agg(v::integer order by o) into ks from jsonb_array_elements_text(p -> 'stops') with ordinality t(v, o);
  if ks is null or ks[1] <> 0 or ks[cardinality(ks)] <> (p ->> 'finish')::integer
     or exists (select 1 from generate_series(2, cardinality(ks)) i where ks[i] < ks[i - 1]) then
    raise exception 'stops';
  end if;
  if cid is null then
    insert into public.ember_challenges (name, about, route, start_on, days, counts, finish, stops, state, created_by)
      values (btrim(p ->> 'name'), btrim(coalesce(p ->> 'about', '')), p ->> 'route', (p ->> 'start')::date,
        (p ->> 'days')::integer, (p ->> 'counts')::integer, (p ->> 'finish')::integer, ks, st, (select auth.uid()))
      returning id into cid;
  else
    update public.ember_challenges c
      set name = btrim(p ->> 'name'), about = btrim(coalesce(p ->> 'about', '')), route = p ->> 'route',
          start_on = (p ->> 'start')::date, days = (p ->> 'days')::integer, counts = (p ->> 'counts')::integer,
          finish = (p ->> 'finish')::integer, stops = ks, state = st, updated_at = now()
      where c.id = cid;
    if not found then raise exception 'not_found'; end if;
  end if;
  return cid;
end;
$$;
revoke all on function public.ember_admin_challenge_save(jsonb) from public, anon;
grant execute on function public.ember_admin_challenge_save(jsonb) to authenticated;

-- Remove a challenge nobody has joined. One with travellers is closed instead, so nothing of theirs is lost.
create function public.ember_admin_challenge_del(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  if exists (select 1 from public.ember_challenge_members m where m.challenge_id = p_id) then
    raise exception 'has_members';
  end if;
  delete from public.ember_challenges c where c.id = p_id;
end;
$$;
revoke all on function public.ember_admin_challenge_del(uuid) from public, anon;
grant execute on function public.ember_admin_challenge_del(uuid) to authenticated;

-- A reported name: take it off (the person travels on, unseen, until they choose another), or keep it.
create function public.ember_admin_name(p_id uuid, p_name text, p_keep boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then raise exception 'not_admin'; end if;
  delete from public.ember_challenge_reports r using public.ember_challenge_members m
    where r.challenge_id = p_id and m.challenge_id = p_id and m.user_id = r.user_id and lower(m.name) = lower(p_name);
  if coalesce(p_keep, false) then
    update public.ember_challenge_members m set hidden = false
      where m.challenge_id = p_id and lower(m.name) = lower(p_name);
  else
    update public.ember_challenge_members m set name = '', seen = false, hidden = false
      where m.challenge_id = p_id and lower(m.name) = lower(p_name);
  end if;
end;
$$;
revoke all on function public.ember_admin_name(uuid, text, boolean) from public, anon;
grant execute on function public.ember_admin_name(uuid, text, boolean) to authenticated;

-- The first one: the Wild Atlantic Way, 28 days from Monday 4 January 2027 (the January template in groups.js;
-- the stops are landmarks() of that route at an 1,800 km finish).
insert into public.ember_challenges (name, about, route, start_on, days, counts, finish, stops, state)
values (
  'The Wild Atlantic Way in January',
  'Twenty-eight days up the west coast, from the Old Head of Kinsale to Malin Head. Log your food, keep a habit, hit a target, move: every one takes you further.',
  'waw', '2027-01-04', 28, 15, 1800,
  array[0, 224, 348, 508, 662, 802, 905, 1074, 1168, 1405, 1509, 1800],
  'open');
