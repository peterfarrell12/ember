-- Community, round 2: a weekly rhythm, live calls and polls in a group chat
-- ("Community: the research and the improved feature set", 17 December 2026, built overnight at the owner's word).
--
-- A weekly post (coach_group_rhythms) is the coach's own words, posted by the server on a weekday at a time in the
-- coach's time zone, once a week. It is the coach's words, so it may go by itself (the rule for automations); nothing
-- here is written by Ember AI, and a closed group or a journey gets nothing.
-- A live call and a poll are posts with a ref of kind 'call' or 'poll', written only by the coach. A member answers
-- (coach_group_answers): one answer a post, changed or taken back until the call has started or the poll is closed.
-- What anyone is shown is counts only, never who: a member sees a poll's counts once they have answered, a call's
-- count of who is going at once; the coach sees the counts. Nobody reads these tables: everything is a function.

-- ---------------------------------------------------------------- the weekly post
create table public.coach_group_rhythms (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.coach_groups on delete cascade,
  wd         smallint not null check (wd between 0 and 6),          -- 0 Sunday, as Postgres' dow
  tm         time not null,
  tz         text not null default 'Europe/Dublin',
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  pin        boolean not null default false,
  on_        boolean not null default true,
  last_week  date,                                                   -- the Monday of the last week it posted
  last_post  bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coach_group_rhythms_group on public.coach_group_rhythms (group_id);
alter table public.coach_group_rhythms enable row level security;
revoke all on public.coach_group_rhythms from anon, authenticated;

-- the Monday of the week a moment falls in, in a time zone
create function public.coach_rhythm_week(p_at timestamptz, p_tz text) returns date
  language sql immutable set search_path = ''
as $$
  select (date_trunc('week', p_at at time zone p_tz))::date;
$$;

-- the coach's weekly posts: one group's, or every group's
create function public.coach_group_rhythms_mine(p_group uuid default null) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'group', r.group_id, 'wd', r.wd, 'tm', to_char(r.tm, 'HH24:MI'), 'tz', r.tz,
           'body', r.body, 'pin', r.pin, 'on', r.on_, 'last', r.last_week) order by r.created_at), '[]'::jsonb)
    from public.coach_group_rhythms r
    join public.coach_groups g on g.id = r.group_id
   where g.coach_id = (select auth.uid())
     and (p_group is null or r.group_id = p_group);
$$;
revoke all on function public.coach_group_rhythms_mine(uuid) from public, anon;
grant execute on function public.coach_group_rhythms_mine(uuid) to authenticated;

-- add or change one (three a group at most); answers its id
create function public.coach_group_rhythm_save(p_group uuid, p_id uuid, p_wd int, p_tm text, p_tz text,
                                               p_body text, p_pin boolean default false, p_on boolean default true)
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  gr public.coach_groups;
  b text := btrim(coalesce(p_body, ''));
  z text := coalesce(nullif(btrim(p_tz), ''), 'Europe/Dublin');
  t time;
  rid uuid;
begin
  select * into gr from public.coach_groups g where g.id = p_group and g.coach_id = (select auth.uid());
  if gr.id is null then raise exception 'not_found'; end if;
  if gr.kind = 'journey' then raise exception 'kind'; end if;
  if p_wd is null or p_wd not between 0 and 6 then raise exception 'day'; end if;
  begin
    t := p_tm::time;
  exception when others then raise exception 'time';
  end;
  if t is null then raise exception 'time'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = z) then z := 'Europe/Dublin'; end if;
  if b = '' then raise exception 'empty'; end if;
  if char_length(b) > 2000 then raise exception 'long'; end if;
  if p_id is null then
    if (select count(*) from public.coach_group_rhythms r where r.group_id = p_group) >= 3 then raise exception 'full'; end if;
    insert into public.coach_group_rhythms (group_id, wd, tm, tz, body, pin, on_, last_week)
      values (p_group, p_wd, t, z, b, coalesce(p_pin, false), coalesce(p_on, true),
              -- a weekly post made after this week's time has gone starts next week, never at once
              case when (now() at time zone z)::date - public.coach_rhythm_week(now(), z) > (p_wd + 6) % 7
                     or ((now() at time zone z)::date - public.coach_rhythm_week(now(), z) = (p_wd + 6) % 7
                         and (now() at time zone z)::time >= t)
                   then public.coach_rhythm_week(now(), z) end)
      returning id into rid;
  else
    update public.coach_group_rhythms r
       set wd = p_wd, tm = t, tz = z, body = b, pin = coalesce(p_pin, false), on_ = coalesce(p_on, true),
           updated_at = now()
     where r.id = p_id and r.group_id = p_group
     returning r.id into rid;
    if rid is null then raise exception 'not_found'; end if;
  end if;
  return rid;
end;
$$;
revoke all on function public.coach_group_rhythm_save(uuid, uuid, int, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.coach_group_rhythm_save(uuid, uuid, int, text, text, text, boolean, boolean) to authenticated;

create function public.coach_group_rhythm_delete(p_id uuid) returns boolean
  language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.coach_group_rhythms r
   using public.coach_groups g
   where r.id = p_id and g.id = r.group_id and g.coach_id = (select auth.uid());
  return found;
end;
$$;
revoke all on function public.coach_group_rhythm_delete(uuid) from public, anon;
grant execute on function public.coach_group_rhythm_delete(uuid) to authenticated;

-- the server's clock: every weekly post that is due goes once this week, in the coach's own words.
-- A post is due once its weekday and time have come in its time zone this week and it has not gone this week;
-- one missed by more than a day (the clock was down) waits for next week rather than arriving late.
create function public.coach_group_rhythm_tick() returns int
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  wk date;
  due timestamp;
  pid bigint;
  n int := 0;
begin
  for r in
    select x.*, g.coach_id
      from public.coach_group_rhythms x
      join public.coach_groups g on g.id = x.group_id
     where x.on_ and not g.closed and g.kind = 'chat'
     for update of x skip locked
  loop
    wk := public.coach_rhythm_week(now(), r.tz);
    if r.last_week is not null and r.last_week >= wk then continue; end if;
    due := (wk + ((r.wd + 6) % 7))::timestamp + r.tm;
    if (now() at time zone r.tz) < due then continue; end if;
    if (now() at time zone r.tz) > due + interval '1 day' then
      update public.coach_group_rhythms set last_week = wk where id = r.id;
      continue;
    end if;
    insert into public.coach_group_posts (group_id, author, link_id, body, ref, pinned, at)
      values (r.group_id, r.coach_id, null, r.body, jsonb_build_object('k', 'auto', 'id', r.id), r.pin, now())
      returning id into pid;
    if r.pin then
      update public.coach_group_posts p set pinned = false
       where p.group_id = r.group_id and p.pinned and p.id <> pid and p.ref ->> 'k' = 'auto' and p.ref ->> 'id' = r.id::text;
    end if;
    update public.coach_group_rhythms set last_week = wk, last_post = pid where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_group_rhythm_tick() from public, anon, authenticated;

-- ---------------------------------------------------------------- calls and polls
-- what a post's ref may be: a link (as before), a call or a poll (the coach's only)
create function public.coach_group_ref_ok(p_ref jsonb, p_coach boolean) returns boolean
  language plpgsql immutable set search_path = ''
as $$
declare
  k text := p_ref ->> 'k';
  o jsonb := p_ref -> 'o';
begin
  if p_ref is null then return true; end if;
  if jsonb_typeof(p_ref) <> 'object' or octet_length(p_ref::text) > 1000 then return false; end if;
  if k = 'call' then
    if not p_coach then return false; end if;
    if char_length(coalesce(p_ref ->> 't', '')) not between 1 and 80 then return false; end if;
    begin
      perform (p_ref ->> 'at')::timestamptz;
    exception when others then return false;
    end;
    if p_ref ->> 'at' is null then return false; end if;
    if coalesce((p_ref ->> 'mins')::int, 0) not between 5 and 240 then return false; end if;
    if coalesce(p_ref ->> 'url', '') <> '' and p_ref ->> 'url' !~ '^https://' then return false; end if;
    if char_length(coalesce(p_ref ->> 'place', '')) > 120 then return false; end if;
    return true;
  end if;
  if k = 'poll' then
    if not p_coach then return false; end if;
    if jsonb_typeof(o) <> 'array' or jsonb_array_length(o) not between 2 and 6 then return false; end if;
    if exists (select 1 from jsonb_array_elements(o) e
                where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) not between 1 and 80) then
      return false;
    end if;
    return true;
  end if;
  return coalesce(p_ref ->> 'url', '') ~ '^https://';
end;
$$;

-- the same function as before, with the ref checked by coach_group_ref_ok
create or replace function public.coach_group_say(p_group uuid, p_body text, p_ref jsonb default null,
                                                  p_photo text default null, p_reply bigint default null,
                                                  p_pinned boolean default false, p_at timestamptz default null)
  returns bigint
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  coach boolean := public.coach_group_mine(p_group);
  lk uuid;
  gr public.coach_groups;
  mem public.coach_group_members;
  b text := btrim(coalesce(p_body, ''));
  id bigint;
begin
  select * into gr from public.coach_groups g where g.id = p_group;
  if gr.id is null then raise exception 'not_found'; end if;
  if gr.kind = 'journey' then raise exception 'kind'; end if;
  if not coach then
    lk := public.coach_group_link(p_group, true);
    if lk is null then raise exception 'not_found'; end if;
    select * into mem from public.coach_group_members m where m.group_id = p_group and m.link_id = lk;
    if gr.talk = 'coach' then raise exception 'coach_only'; end if;
    if mem.silenced_until is not null and mem.silenced_until > now() then raise exception 'silenced'; end if;
    if char_length(b) > 2000 then raise exception 'long'; end if;
  end if;
  if gr.closed then raise exception 'closed'; end if;
  if char_length(b) > 4000 then raise exception 'long'; end if;
  if (select count(*) from public.coach_group_posts p where p.author = me and p.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'slow';
  end if;
  if p_photo is not null and (
       (storage.foldername(p_photo))[1] <> me::text or (storage.foldername(p_photo))[2] <> p_group::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'group-photos' and o.name = p_photo)
     ) then
    raise exception 'photo';
  end if;
  if not public.coach_group_ref_ok(p_ref, coach) then raise exception 'ref'; end if;
  if p_ref ->> 'k' = 'poll' and b = '' then raise exception 'empty'; end if;     -- a poll's words are its question
  if p_reply is not null and not exists (select 1 from public.coach_group_posts p where p.id = p_reply and p.group_id = p_group) then
    p_reply := null;
  end if;
  if b = '' and p_ref is null and p_photo is null then raise exception 'empty'; end if;
  insert into public.coach_group_posts (group_id, author, link_id, body, ref, photo, reply_to, pinned, at)
    values (p_group, me, lk, b, p_ref, p_photo, p_reply,
            coach and coalesce(p_pinned, false),
            case when coach and p_at is not null and p_at > now() then p_at else now() end)
    returning coach_group_posts.id into id;
  delete from public.coach_group_typing t where t.group_id = p_group and t.user_id = me;
  return id;
end;
$$;

-- a member's answer to a call (0 going, 1 not going) or a poll (the option's place)
create table public.coach_group_answers (
  post_id    bigint not null references public.coach_group_posts on delete cascade,
  link_id    uuid not null references public.coach_links on delete cascade,
  choice     smallint not null check (choice between 0 and 5),
  at         timestamptz not null default now(),
  primary key (post_id, link_id)
);
alter table public.coach_group_answers enable row level security;
revoke all on public.coach_group_answers from anon, authenticated;

-- answer, change or (null) take back. Only a member who joined, only while the group is open and the call has
-- not started; a poll stays open while the group is (the coach can close a poll by deleting it)
create function public.coach_group_vote(p_post bigint, p_choice int) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  p public.coach_group_posts;
  gr public.coach_groups;
  lk uuid;
  k text;
begin
  select * into p from public.coach_group_posts x where x.id = p_post;
  if p.id is null or p.at > now() then raise exception 'not_found'; end if;
  select * into gr from public.coach_groups g where g.id = p.group_id;
  lk := public.coach_group_link(p.group_id, true);
  if lk is null then raise exception 'not_found'; end if;
  if gr.closed then raise exception 'closed'; end if;
  k := p.ref ->> 'k';
  if k = 'call' then
    if (p.ref ->> 'at')::timestamptz <= now() then raise exception 'past'; end if;
    if p_choice is not null and p_choice not in (0, 1) then raise exception 'choice'; end if;
  elsif k = 'poll' then
    if p_choice is not null and (p_choice < 0 or p_choice >= jsonb_array_length(p.ref -> 'o')) then raise exception 'choice'; end if;
  else
    raise exception 'kind';
  end if;
  if p_choice is null then
    delete from public.coach_group_answers a where a.post_id = p_post and a.link_id = lk;
  else
    insert into public.coach_group_answers (post_id, link_id, choice) values (p_post, lk, p_choice)
      on conflict (post_id, link_id) do update set choice = excluded.choice, at = now();
  end if;
  return public.coach_group_tallies(p.group_id, array[p_post]) -> 0;
end;
$$;

-- the counts for a group's calls and polls: [{ post, n: [count per choice], mine, shown }]
-- a member sees a poll's counts once they have answered (shown false and n empty before); a call's at once.
-- Nobody is ever told who answered what.
create function public.coach_group_tallies(p_group uuid, p_posts bigint[] default null) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  coach boolean := public.coach_group_mine(p_group);
  lk uuid;
begin
  if not coach then
    lk := public.coach_group_link(p_group, true);
    if lk is null then raise exception 'not_found'; end if;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'post', p.id,
             'mine', my.choice,
             'shown', coach or p.ref ->> 'k' = 'call' or my.choice is not null,
             'n', case when coach or p.ref ->> 'k' = 'call' or my.choice is not null then
                    (select jsonb_agg((select count(*) from public.coach_group_answers a
                                        where a.post_id = p.id and a.choice = c) order by c)
                       from generate_series(0, case when p.ref ->> 'k' = 'call' then 1
                                                    else jsonb_array_length(p.ref -> 'o') - 1 end) c)
                  else '[]'::jsonb end) order by p.id)
      from public.coach_group_posts p
      left join public.coach_group_answers my on my.post_id = p.id and my.link_id = lk
     where p.group_id = p_group
       and p.ref ->> 'k' in ('call', 'poll')
       and (coach or p.at <= now())
       and (p_posts is null or p.id = any (p_posts))), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_group_tallies(uuid, bigint[]) from public, anon;
grant execute on function public.coach_group_tallies(uuid, bigint[]) to authenticated;
revoke all on function public.coach_group_vote(bigint, int) from public, anon;
grant execute on function public.coach_group_vote(bigint, int) to authenticated;

-- leaving a group takes a member's answers with them, as it does their reactions
create function public.coach_group_answers_leave() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  m public.coach_group_members := case when tg_op = 'DELETE' then old else new end;
begin
  if tg_op = 'DELETE' or new.state is distinct from 'joined' then
    delete from public.coach_group_answers a
     using public.coach_group_posts p
     where a.post_id = p.id and p.group_id = m.group_id and a.link_id = m.link_id;
  end if;
  return null;
end;
$$;
create trigger coach_group_answers_leave after update of state or delete on public.coach_group_members
  for each row execute function public.coach_group_answers_leave();

-- every fifteen minutes, where the database has a clock
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-group-rhythm', '*/15 * * * *', 'select public.coach_group_rhythm_tick()');
  end if;
end;
$$;
