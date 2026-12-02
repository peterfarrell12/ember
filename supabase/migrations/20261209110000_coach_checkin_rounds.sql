-- Check-ins that go out on schedule by themselves (feature 6 of the founders' call, 2 December 2026).
--
-- Until now nothing on the server ran by itself: a client's app worked out when their check-in was due, and
-- the coach's "check-in not in" rule ran only in the coach's browser. This adds a clock (pg_cron, part of
-- Supabase) and one function it runs every 15 minutes, coach_ck_tick(), which:
--   1. opens each client's check-in round when it falls due, at the day and time the coach chose, in the
--      client's own time zone, and, if the coach asked for it, puts the coach's own "your check-in is ready"
--      message in the conversation;
--   2. sends the coach's own reminder, once, when a round is still not answered so many days after it opened.
-- Only the coach's own words are sent. Ember AI writes none of it.
--
-- What the schedule is comes from what the coach already set for the client (coach_assign, part "checkin":
-- the form, how often, the day, and now the time, "auto" and "late"). A programme the coach has paused
-- (part "hold") and a link the client has paused or ended get nothing.
--
--   coach_ck_rounds  one row per link and week a check-in was due: when it was due, sent, opened, answered
--                    and reminded. Only the server writes it. The coach reads their clients' rows, the client
--                    their own. No diary figures are in it.
--   coach_links.tz   the client's time zone, saved by their own app; Europe/Dublin until it is.

alter table public.coach_links add column tz text check (tz is null or char_length(tz) <= 60);

create table public.coach_ck_rounds (
  link_id     uuid not null references public.coach_links on delete cascade,
  week        date not null,
  due_at      timestamptz not null,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  msg_id      bigint,
  opened_at   timestamptz,
  answered_at timestamptz,
  reminded_at timestamptz,
  primary key (link_id, week)
);
alter table public.coach_ck_rounds enable row level security;
create policy "rounds: the coach and the client on the link" on public.coach_ck_rounds
  for select to authenticated using (
    exists (
      select 1 from public.coach_links l
      where l.id = link_id and (select auth.uid()) in (l.coach_id, l.client_id)
    )
  );
revoke all on public.coach_ck_rounds from anon, authenticated;
grant select on public.coach_ck_rounds to authenticated;

-- ---------- what the client's app tells the server ----------
-- their time zone, so 09:00 means 09:00 where they are
create function public.coach_tz(p_tz text) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if p_tz is null or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_tz) then
    raise exception 'not_allowed';
  end if;
  update public.coach_links l set tz = p_tz
    where l.client_id = (select auth.uid()) and l.status in ('active', 'paused') and l.tz is distinct from p_tz;
end;
$$;
-- they opened the check-in that is waiting
create function public.coach_ck_opened() returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update public.coach_ck_rounds r set opened_at = now()
    from public.coach_links l
    where r.link_id = l.id and l.client_id = (select auth.uid()) and l.status = 'active'
      and r.opened_at is null and r.answered_at is null;
end;
$$;
revoke all on function public.coach_tz(text) from public, anon;
revoke all on function public.coach_ck_opened() from public, anon;
grant execute on function public.coach_tz(text) to authenticated;
grant execute on function public.coach_ck_opened() to authenticated;

-- an answer closes every round of that link up to its week (a late answer closes the one it was late for)
create function public.coach_ck_answered() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind = 'checkin' then
    update public.coach_ck_rounds r set answered_at = now()
      where r.link_id = new.link_id and r.answered_at is null and r.week <= new.week;
  end if;
  return new;
end;
$$;
revoke all on function public.coach_ck_answered() from public, anon, authenticated;
create trigger coach_ck_answered after insert or update of answers on public.coach_checkins
  for each row execute function public.coach_ck_answered();

-- ---------- the schedule, read safely from what the coach set ----------
-- The coach's app writes these values, but anyone can call coach_assign_put, so each is checked here and
-- anything odd falls back to the default rather than stopping the clock for everyone.
create function public.coach_ck_int(p jsonb, lo integer, hi integer, dflt integer) returns integer
  language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(p) = 'number' and (p::text) ~ '^[0-9]{1,3}$'
              then least(greatest((p::text)::integer, lo), hi) else dflt end;
$$;
create function public.coach_ck_text(p jsonb, p_name text) returns text
  language sql immutable set search_path = ''
as $$
  -- the coach's own words, cut to 600 characters, with {name} as the client's first name
  select case when jsonb_typeof(p) = 'string' and btrim(p #>> '{}') <> ''
              then left(regexp_replace(left(btrim(p #>> '{}'), 600), '\{name\}', p_name, 'gi'), 4000) end;
$$;
revoke all on function public.coach_ck_int(jsonb, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.coach_ck_text(jsonb, text) from public, anon, authenticated;

-- ---------- the clock ----------
create function public.coach_ck_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  ck jsonb;
  loc timestamp;
  wk date;
  due_loc timestamp;
  tm text;
  last_wk date;
  first_name text;
  body text;
  mid bigint;
  n integer := 0;
begin
  -- 1. rounds that fall due now
  for r in
    select l.id, l.coach_id, l.client_name, coalesce(l.tz, 'Europe/Dublin') as tz, a.data -> 'checkin' as ck
      from public.coach_links l
      join public.coach_assign a on a.link_id = l.id
      where l.status = 'active' and l.client_id is not null
        and jsonb_typeof(a.data -> 'checkin' -> 'form' -> 'qs') = 'array'
        and jsonb_array_length(a.data -> 'checkin' -> 'form' -> 'qs') > 0
        and coalesce(a.data -> 'hold' -> 'on', 'false'::jsonb) <> 'true'::jsonb
  loop
    begin
      ck := r.ck;
      tm := case when (ck ->> 'tm') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then ck ->> 'tm' else '09:00' end;
      loc := now() at time zone r.tz;
      wk := date_trunc('week', loc)::date;
      due_loc := (wk + public.coach_ck_int(ck -> 'wd', 0, 6, 0)) + tm::time;
      continue when loc < due_loc;
      -- the last period that had a round or an answer; nothing new until "every" weeks have passed since it
      select greatest(
               (select max(x.week) from public.coach_ck_rounds x where x.link_id = r.id),
               (select max(c.week) from public.coach_checkins c where c.link_id = r.id and c.kind = 'checkin'))
        into last_wk;
      continue when last_wk is not null and wk - last_wk < 7 * public.coach_ck_int(ck -> 'every', 1, 4, 1);
      insert into public.coach_ck_rounds (link_id, week, due_at)
        values (r.id, wk, due_loc at time zone r.tz)
        on conflict do nothing;
      continue when not found;
      n := n + 1;
      first_name := coalesce(nullif(split_part(btrim(r.client_name), ' ', 1), ''), 'there');
      body := public.coach_ck_text(ck -> 'auto' -> 'text', first_name);
      if coalesce(ck -> 'auto' -> 'on', 'false'::jsonb) = 'true'::jsonb and body is not null then
        -- marked as sent in the same step as the message is written: a round can never send twice
        insert into public.coach_messages (link_id, sender, body, ref)
          values (r.id, r.coach_id, body,
                  jsonb_build_object('k', 'ck', 'auto', 1, 'n', left(coalesce(ck -> 'form' ->> 'title', 'Check-in'), 60)))
          returning id into mid;
        update public.coach_ck_rounds x set sent_at = now(), msg_id = mid where x.link_id = r.id and x.week = wk;
      end if;
    exception when others then
      -- one client's odd schedule must not stop everyone else's
      raise warning 'coach_ck_tick: link %: %', r.id, sqlerrm;
    end;
  end loop;

  -- 2. reminders for the latest round of each client, still not answered after the coach's number of days
  for r in
    select x.link_id, x.week, l.coach_id, l.client_name, a.data -> 'checkin' as ck
      from public.coach_ck_rounds x
      join public.coach_links l on l.id = x.link_id
      join public.coach_assign a on a.link_id = l.id
      where x.answered_at is null and x.reminded_at is null
        and l.status = 'active'
        and coalesce(a.data -> 'hold' -> 'on', 'false'::jsonb) <> 'true'::jsonb
        and coalesce(a.data -> 'checkin' -> 'late' -> 'on', 'false'::jsonb) = 'true'::jsonb
        and x.week = (select max(y.week) from public.coach_ck_rounds y where y.link_id = x.link_id)
        -- counted from when it was due, or from when it was opened if the coach set it after that
        and now() >= greatest(x.due_at, x.created_at)
                     + make_interval(days => public.coach_ck_int(a.data -> 'checkin' -> 'late' -> 'n', 1, 7, 2))
        and not exists (
          select 1 from public.coach_checkins c where c.link_id = x.link_id and c.kind = 'checkin' and c.week >= x.week)
  loop
    begin
      first_name := coalesce(nullif(split_part(btrim(r.client_name), ' ', 1), ''), 'there');
      body := public.coach_ck_text(r.ck -> 'late' -> 'text', first_name);
      update public.coach_ck_rounds x set reminded_at = now() where x.link_id = r.link_id and x.week = r.week;
      if body is not null then
        insert into public.coach_messages (link_id, sender, body, ref)
          values (r.link_id, r.coach_id, body,
                  jsonb_build_object('k', 'ck', 'auto', 2, 'n', left(coalesce(r.ck -> 'form' ->> 'title', 'Check-in'), 60)));
        n := n + 1;
      end if;
    exception when others then
      raise warning 'coach_ck_tick: reminder for link %: %', r.link_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_ck_tick() from public, anon, authenticated;

-- every 15 minutes, on the database itself: no server of our own and nothing extra to pay
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('ember-checkins', '*/15 * * * *', 'select public.coach_ck_tick()');
