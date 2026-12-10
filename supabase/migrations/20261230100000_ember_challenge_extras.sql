-- Ember challenges, the second round (owner's approval, 10 December 2026, of "Ember challenges: options and
-- plans": https://claude.ai/artifact/7p8sSXi14tr11nLRBLzJLR, all five recommendations).
--
-- What this adds, and nothing here changes what anyone already joined:
--   - notify: a traveller's own switch, off until they turn it on, for two notifications: the evening before a
--     challenge starts, and a stop reached. Neither says a figure. They go through push_add() under a kind of
--     their own, 'challenge', so the person's quiet hours and their Off hold as for every other notification.
--   - the finishers wall: the names of those who finished and chose to be seen, in the order they JOINED, never
--     the order they finished. Still nobody is ranked.
--   - the 2027 calendar as drafts: nobody but an Ember admin sees a draft, and an admin opens each when it is time.
--     The stops are landmarks() of each route at its finish (groups.js), the finish suggestFinish() of its days.
--
-- Still true: nobody reads the ember_challenge* tables through the API, and a coach never reads any of this.

alter table public.ember_challenge_members add column notify boolean not null default false;

-- one more kind of notification. The app's lists (PUSH_COACH, PUSH_CLIENT, PUSH_OWN in push.js) must match
create or replace function public.push_kinds() returns text[]
  language sql immutable set search_path = ''
as $$
  select array['msg', 'checkin', 'cklate', 'call', 'callsoon', 'lead', 'joined', 'pay', 'later', 'alert', 'ckdue',
               'challenge'];
$$;

-- The switch itself: only the person's own, only for a challenge they are in.
create function public.ember_challenge_notify(p_id uuid, p_on boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update public.ember_challenge_members m set notify = coalesce(p_on, false)
    where m.challenge_id = p_id and m.user_id = (select auth.uid());
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.ember_challenge_notify(uuid, boolean) from public, anon;
grant execute on function public.ember_challenge_notify(uuid, boolean) to authenticated;

-- The list and the view say how the switch stands; the view also carries the finishers wall.
create or replace function public.ember_challenges_list() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(
    public.ember_challenge_json(c) || jsonb_build_object(
      'n', (select count(*) from public.ember_challenge_members x where x.challenge_id = c.id),
      'me', case when m.user_id is null then null else jsonb_build_object(
        'name', m.name, 'seen', m.seen, 'coach', m.coach_ok, 'km', m.km, 'fin', m.finished_on, 'hidden', m.hidden,
        'notify', m.notify) end)
    order by c.start_on, c.created_at), '[]'::jsonb)
  from public.ember_challenges c
  left join public.ember_challenge_members m on m.challenge_id = c.id and m.user_id = (select auth.uid())
  where (select auth.uid()) is not null
    and c.state <> 'draft'
    and (m.user_id is not null or (c.state = 'open' and c.start_on + c.days - 1 >= current_date - 30));
$$;

create or replace function public.ember_challenge_view(p_id uuid) returns jsonb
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
      'hidden', m.hidden, 'notify', m.notify, 'joined', m.joined_at::date,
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
  -- the finishers who chose to be seen, in the order they joined (never the order they finished)
  res := res || jsonb_build_object('wall', coalesce((
    select jsonb_agg(jsonb_build_object('name', q.name, 'me', q.user_id = me) order by q.joined_at, lower(q.name))
    from (
      select x.name, x.user_id, x.joined_at
      from public.ember_challenge_members x
      where x.challenge_id = p_id and x.finished_on is not null and x.seen and not x.hidden and x.name <> ''
        and not exists (select 1 from public.ember_challenge_reports r
          where r.challenge_id = p_id and r.user_id = x.user_id and r.by = me)
      order by x.joined_at
      limit 60
    ) q), '[]'::jsonb));
  return res;
end;
$$;

-- Sending one's days, as before, and then: a stop reached for the first time is told to someone who asked.
create or replace function public.ember_challenge_publish(p_id uuid, p_days jsonb) returns integer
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
  was integer;
  got integer;
  tell boolean;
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
  select m.km, m.notify into was, tell from public.ember_challenge_members m
    where m.challenge_id = p_id and m.user_id = me;
  select coalesce(sum(d.km), 0) into total from public.ember_challenge_days d
    where d.challenge_id = p_id and d.user_id = me;
  update public.ember_challenge_members m
    set km = total,
        last_day = (select max(d.day) from public.ember_challenge_days d where d.challenge_id = p_id and d.user_id = me),
        finished_on = case when total >= c.finish then coalesce(m.finished_on, least(current_date, en)) else null end
    where m.challenge_id = p_id and m.user_id = me;
  -- a stop reached for the first time, for someone who asked to be told: once a stop, and never a figure
  got := (select count(*) from unnest(c.stops) s where s <= total);
  if tell and got > 1 and got > (select count(*) from unnest(c.stops) s where s <= coalesce(was, 0)) then
    perform public.push_add(me, 'challenge', 'ech:' || p_id || ':s' || got, 'Ember challenge',
      case when total >= c.finish then 'You reached the finish of ' || c.name || '.'
           else 'You reached a new stop on ' || c.name || '. Your stamp is waiting.' end,
      'ech:' || p_id, 'ech:' || p_id);
  end if;
  return n;
end;
$$;

-- The evening before a challenge starts (18:00 to 20:59 in the person's own time, Ireland's where it is not
-- known): once, to those who joined and asked to be told.
create function public.ember_challenge_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select m.user_id, c.id, c.name
      from public.ember_challenges c
      join public.ember_challenge_members m on m.challenge_id = c.id and m.notify
      left join public.push_prefs p on p.user_id = m.user_id
      where c.state = 'open'
        and c.start_on between current_date and current_date + 2
        and (now() at time zone public.push_tz(p.tz))::date = c.start_on - 1
        and extract(hour from now() at time zone public.push_tz(p.tz)) between 18 and 20
  loop
    if public.push_add(r.user_id, 'challenge', 'ech:' || r.id || ':eve', 'Ember challenge',
                       r.name || ' starts tomorrow. What you log from the morning counts.',
                       'ech:' || r.id, 'ech:' || r.id) then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.ember_challenge_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and to_regclass('vault.secrets') is not null then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-challenges', '*/15 * * * *', 'select public.ember_challenge_tick()');
  end if;
end;
$$;

-- An admin's bell: how many reported names wait for a look. Nothing else, so it is cheap to ask at each visit.
create function public.ember_admin_waiting() returns integer
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.ember_is_admin() then return 0; end if;
  return (select count(distinct (r.challenge_id, r.user_id)) from public.ember_challenge_reports r)::integer;
end;
$$;
revoke all on function public.ember_admin_waiting() from public, anon;
grant execute on function public.ember_admin_waiting() to authenticated;

-- The 2027 calendar, as drafts (owner's choice: a flagship each quarter and short ones between).
insert into public.ember_challenges (name, about, route, start_on, days, counts, finish, stops, state)
values
  ('The Ring of Kerry in February',
   'A fortnight round the Iveragh peninsula, out from Killarney and back again. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'kerry', '2027-02-15', 14, 15, 910, array[0,116,189,328,403,490,546,647,784,910], 'draft'),
  ('St Patrick''s week: Dublin to Galway',
   'Seven days coast to coast, from Dublin to Galway, in time for the 17th. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'coast', '2027-03-08', 7, 15, 460, array[0,72,115,211,328,410,460], 'draft'),
  ('Mizen to Malin in April',
   'The length of Ireland in twenty-eight days, from Mizen Head to Malin Head. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'mizen', '2027-04-05', 28, 15, 1820, array[0,128,390,598,707,971,1103,1193,1317,1487,1633,1820], 'draft'),
  ('The Wicklow Way in May',
   'A fortnight through the Wicklow hills, from Marlay Park to Clonegal. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'wicklow', '2027-05-17', 14, 15, 910, array[0,116,245,379,453,689,786,910], 'draft'),
  ('The Causeway Coast in June',
   'A fortnight along the north coast, from Belfast to Derry. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'causeway', '2027-06-07', 14, 15, 910, array[0,91,176,268,351,454,497,564,622,771,910], 'draft'),
  ('The Shannon in July',
   'Twenty-eight days up the Shannon, from Loop Head to the Shannon Pot. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'shannon', '2027-07-05', 28, 15, 1820, array[0,204,366,577,712,933,1055,1155,1223,1403,1608,1820], 'draft'),
  ('Back to it: the West Highland Way',
   'A fortnight to get going again after the summer, from Milngavie to Fort William. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'whw', '2027-09-06', 14, 15, 910, array[0,131,177,255,339,419,516,593,714,789,910], 'draft'),
  ('The Thames Path in October',
   'Twenty-eight days down the Thames, from its source to the Thames Barrier. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'thames', '2027-10-04', 28, 15, 1820, array[0,132,265,574,666,804,994,1098,1313,1540,1704,1820], 'draft'),
  ('The Camino in Advent',
   'Twenty-one days on the Camino, from Saint-Jean-Pied-de-Port to Santiago de Compostela, done before Christmas. Log your food, keep a habit, hit a target, move: every one takes you further.',
   'camino', '2027-11-30', 21, 15, 1370, array[0,38,113,187,275,496,830,922,1019,1105,1173,1370], 'draft');
