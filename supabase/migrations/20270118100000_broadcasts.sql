-- Broadcasts on the server (build thread 18; owner's approval, 15 December 2026, of "Broadcasts on the server:
-- the plan", https://claude.ai/artifact/EuEDWy23XSJwCZXvo1yPFS, with every decision as recommended).
--
--   coach_casts       one row a broadcast: the coach's words, who it is for, now, a time or every week, an
--                     optional Library item and whether a copy goes by email. Only its coach reads it, and it
--                     is written only through the coach_cast_* functions below.
--   coach_cast_sends  one row a client for each time a broadcast goes. Its key (broadcast, occasion, client)
--                     is what makes each one go once, however often the clock looks. It names the message it
--                     became and whether an email copy was queued, or why not. Kept for twelve months.
--   coach_cast_tick() the clock, every minute: sends what is due, each week's broadcast in each client's own
--                     time zone, and moves every message written for later (coach_outbox) into its
--                     conversation, which until now happened only when one of the two opened Ember.
--
-- Who a broadcast is for stays the coach's own business: tags and archived clients live in the coach's own
-- record, so the coach's app keeps the answer on the broadcast as link ids (for everyone, the clients to leave
-- out; otherwise the clients themselves), and the first name each client is greeted by. A tag never reaches
-- the server.
--
-- The rules that hold: only the coach's own words go by themselves (Ember AI's draft fills the coach's box and
-- goes only when the coach presses Send); a weekly broadcast waits for the end of the client's quiet hours and
-- is marked Scheduled (ref.a), mute does not stop it because it is the coach writing, not a rule; a message is
-- never stopped by a lapsed plan (as everywhere else); a copy by email goes only through email_add on the
-- coach's stream, so the client's "Email me news" consent, the never-email list, the owner's switches and the
-- limits all hold; nothing about a client but a first name is in a broadcast or its email.

create table public.coach_casts (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null default auth.uid() references auth.users on delete cascade,
  body       text not null check (char_length(body) between 1 and 2000),
  aud        jsonb not null default '{}'::jsonb check (jsonb_typeof(aud) = 'object' and octet_length(aud::text) <= 4000),
  everyone   boolean not null default false,
  links      uuid[] not null default '{}' check (cardinality(links) <= 1000),
  names      jsonb not null default '{}'::jsonb check (jsonb_typeof(names) = 'object' and octet_length(names::text) <= 40000),
  item_id    uuid references public.coach_items on delete set null,
  item_n     text check (item_n is null or char_length(item_n) <= 80),
  mode       text not null check (mode in ('once', 'week')),
  send_at    timestamptz,                                  -- once: when it goes
  wd         smallint check (wd between 0 and 6),          -- week: Monday is 0
  tm         text check (tm ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  email      boolean not null default false,
  state      text not null default 'live' check (state in ('live', 'paused', 'stopped', 'done', 'cancelled')),
  starts_at  timestamptz not null default now(),           -- week: nothing before this goes
  skip_on    date,                                         -- week: the day whose message is skipped
  legacy     text check (legacy is null or char_length(legacy) <= 40), -- the id it had in the coach's own record
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (mode = 'once' and send_at is not null or mode = 'week' and wd is not null and tm is not null)
);
create index coach_casts_coach on public.coach_casts (coach_id, created_at desc);
create index coach_casts_due on public.coach_casts (state, mode, send_at) where state = 'live';
create unique index coach_casts_legacy on public.coach_casts (coach_id, legacy) where legacy is not null;
alter table public.coach_casts enable row level security;
create policy "casts: a coach reads their own" on public.coach_casts
  for select to authenticated using (coach_id = (select auth.uid()));
revoke all on public.coach_casts from anon, authenticated;
grant select on public.coach_casts to authenticated;

create table public.coach_cast_sends (
  cast_id    uuid not null references public.coach_casts on delete cascade,
  occ        text not null check (char_length(occ) <= 12),   -- 'once', or the client's own date for a weekly one
  link_id    uuid not null references public.coach_links on delete cascade,
  message_id bigint,
  email      text check (email is null or char_length(email) <= 20), -- 'q' queued, else why not
  at         timestamptz not null default now(),
  primary key (cast_id, occ, link_id)
);
create index coach_cast_sends_at on public.coach_cast_sends (at);
alter table public.coach_cast_sends enable row level security;
create policy "cast sends: the coach of the broadcast reads them" on public.coach_cast_sends
  for select to authenticated using (
    exists (select 1 from public.coach_casts c where c.id = cast_id and c.coach_id = (select auth.uid()))
  );
revoke all on public.coach_cast_sends from anon, authenticated;
grant select on public.coach_cast_sends to authenticated;

-- ---------- who a broadcast reaches now ----------
create function public.coach_cast_targets(p_cast uuid) returns setof public.coach_links
  language sql stable security definer set search_path = ''
as $$
  select l.* from public.coach_links l
    join public.coach_casts c on c.id = p_cast
    where l.coach_id = c.coach_id and l.status = 'active' and l.client_id is not null
      and case when c.everyone then not (l.id = any (c.links)) else l.id = any (c.links) end;
$$;
revoke all on function public.coach_cast_targets(uuid) from public, anon, authenticated;

-- ---------- one client, one occasion ----------
-- Returns true when it went. The send row is written first, so a second look at the same occasion does nothing.
create function public.coach_cast_deliver(p_cast uuid, p_link uuid, p_occ text, p_many boolean) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.coach_casts;
  l public.coach_links;
  it public.coach_items;
  first text;
  words text;
  ref jsonb;
  mid bigint;
  e text;
  r jsonb;
  mail text;
  why text := null;
begin
  select * into c from public.coach_casts x where x.id = p_cast;
  select * into l from public.coach_links x where x.id = p_link;
  if c.id is null or l.id is null or l.coach_id <> c.coach_id or l.status <> 'active' or l.client_id is null then
    return false;
  end if;
  insert into public.coach_cast_sends (cast_id, occ, link_id) values (c.id, p_occ, l.id)
    on conflict do nothing;
  if not found then return false; end if;

  first := coalesce(nullif(left(btrim(coalesce(c.names ->> l.id::text, '')), 40), ''),
                    public.push_first(l.client_name, 'there'));
  words := left(regexp_replace(c.body, '\{name\}', replace(first, '\', '\\'), 'gi'), 4000);
  -- a Library item rides along only where this client can open it: sent to everyone, or to them by name
  if c.item_id is not null then
    select * into it from public.coach_items i
      where i.id = c.item_id and i.coach_id = c.coach_id
        and (i.to_all or exists (select 1 from public.coach_item_sends s
                                   where s.item_id = i.id and s.link_id = l.id and s.direct));
  end if;
  ref := case when it.id is not null then jsonb_build_object('k', 'item', 'id', it.id::text, 'n', left(it.title, 80))
              else jsonb_build_object('k', 'cast') end
         || jsonb_build_object('c', c.id::text)
         || case when p_many then '{"g": 1}'::jsonb else '{}'::jsonb end
         || case when c.mode = 'week' then '{"a": 1}'::jsonb else '{}'::jsonb end;
  -- to one client, now or later, with nothing carried, it is an ordinary message and says nothing else
  if not p_many and it.id is null and c.mode = 'once' then ref := null; end if;
  insert into public.coach_messages (link_id, sender, body, ref) values (l.id, c.coach_id, words, ref)
    returning id into mid;

  -- a copy by email, only through the one way in, which refuses anyone who has not agreed
  if c.email then
    if l.client_id = l.coach_id then
      why := 'self';
    else
      select u.email into e from auth.users u where u.id = l.client_id;
      mail := words
        || case when it.id is not null
                then E'\n\n' || public.push_first(l.coach_name, 'Your coach') || ' also shared "' || left(it.title, 80) || '" with you in Ember.'
                else '' end
        || case when p_many
                then E'\n\nThis message went to several of ' || public.push_first(l.coach_name, 'your coach') || E'''s clients.'
                else '' end;
      begin
        r := public.email_add(c.coach_id, 'coach_news', e,
                              jsonb_build_object('body', mail, 'app', 1),
                              jsonb_build_object('k', 'cast', 'id', c.id::text, 'o', p_occ, 'l', l.id::text));
        why := case when r ? 'id' then 'q' else left(coalesce(r ->> 'no', 'failed'), 20) end;
      exception when others then
        why := 'failed';
      end;
    end if;
  end if;
  update public.coach_cast_sends s set message_id = mid, email = why
    where s.cast_id = c.id and s.occ = p_occ and s.link_id = l.id;
  return true;
end;
$$;
revoke all on function public.coach_cast_deliver(uuid, uuid, text, boolean) from public, anon, authenticated;

-- a once-only broadcast to everyone it reaches now; marked done whatever happened
create function public.coach_cast_go(p_cast uuid) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer := 0;
  many boolean;
  t record;
begin
  update public.coach_casts set state = 'done', updated_at = now() where id = p_cast and state = 'live';
  if not found then return 0; end if;
  many := (select count(*) from public.coach_cast_targets(p_cast)) > 1;
  for t in select x.id from public.coach_cast_targets(p_cast) x loop
    if public.coach_cast_deliver(p_cast, t.id, 'once', many) then n := n + 1; end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_cast_go(uuid) from public, anon, authenticated;

-- the occasion a weekly broadcast has for one client now, if any: the client's own date, when its time has
-- come in their time zone, within eighteen hours (so the end of quiet hours still catches it) and not before
-- the broadcast started
create function public.coach_cast_occ(p_cast public.coach_casts, p_link public.coach_links) returns text
  language plpgsql stable set search_path = ''
as $$
declare
  z text := public.push_tz(p_link.tz);
  loc timestamp := now() at time zone z;
  d date;
  at timestamptz;
begin
  d := loc::date - ((extract(isodow from loc)::integer - 1 - p_cast.wd + 7) % 7);
  if d + p_cast.tm::time > loc then d := d - 7; end if;
  at := (d + p_cast.tm::time) at time zone z;
  if at < p_cast.starts_at or now() >= at + interval '18 hours' then return null; end if;
  if p_cast.skip_on is not null and d = p_cast.skip_on then return null; end if;
  -- inside the client's quiet hours it waits for them to end
  if public.push_quiet_end(now(), z, true, p_link.quiet_from, p_link.quiet_to) > now() then return null; end if;
  return d::text;
end;
$$;
revoke all on function public.coach_cast_occ(public.coach_casts, public.coach_links) from public, anon, authenticated;

-- ---------- the clock ----------
create function public.coach_cast_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer := 0;
  m integer;
  c public.coach_casts;
  l public.coach_links;
  occ text;
  many boolean;
begin
  -- messages written for later, for every conversation, at their time
  with due as (
    delete from public.coach_outbox o
      using public.coach_links k
      where o.link_id = k.id and o.send_at <= now() and k.status = 'active' and o.sender = k.coach_id
      returning o.link_id, o.sender, o.body, o.ref, o.send_at
  )
  insert into public.coach_messages (link_id, sender, body, ref, created_at)
    select link_id, sender, body, ref, send_at from due order by send_at;
  get diagnostics m = row_count;
  n := n + m;

  for c in select * from public.coach_casts x
             where x.state = 'live' and x.mode = 'once' and x.send_at <= now() order by x.send_at limit 200 loop
    n := n + public.coach_cast_go(c.id);
  end loop;

  for c in select * from public.coach_casts x where x.state = 'live' and x.mode = 'week' loop
    many := (select count(*) from public.coach_cast_targets(c.id)) > 1;
    for l in select * from public.coach_cast_targets(c.id) loop
      occ := public.coach_cast_occ(c, l);
      if occ is not null and public.coach_cast_deliver(c.id, l.id, occ, many) then n := n + 1; end if;
    end loop;
  end loop;

  -- the record of who was sent what is kept a year; the messages stay in the conversations
  delete from public.coach_cast_sends s
    where s.ctid in (select x.ctid from public.coach_cast_sends x where x.at < now() - interval '365 days' limit 1000);
  return n;
end;
$$;
revoke all on function public.coach_cast_tick() from public, anon, authenticated;

-- ---------- what the coach's app calls ----------
-- the links named must be the coach's own; anything else is dropped
create function public.coach_cast_mine(p_links jsonb) returns uuid[]
  language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(l.id), '{}') from public.coach_links l
    where l.coach_id = auth.uid()
      and l.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(p_links) = 'array' then p_links else '[]'::jsonb end));
$$;
revoke all on function public.coach_cast_mine(jsonb) from public, anon, authenticated;

-- A new broadcast, or a change to a weekly one (with id). p:
--   body, aud (the coach's own description of who, shown back to them), everyone, links, names,
--   item, mode ('now' | 'later' | 'week'), send_at, wd, tm, email
-- Now: it goes at once, and the answer says to how many and how many emails were queued.
create function public.coach_cast_save(p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  md text := p ->> 'mode';
  words text := btrim(coalesce(p ->> 'body', ''));
  lk uuid[] := public.coach_cast_mine(p -> 'links');
  it public.coach_items;
  at timestamptz;
  cid uuid;
  cur public.coach_casts;
  sent integer;
begin
  if me is null then raise exception 'not signed in'; end if;
  if char_length(words) not between 1 and 2000 then raise exception 'empty'; end if;
  if md not in ('now', 'later', 'week') then raise exception 'not_allowed'; end if;
  if nullif(p ->> 'item', '') is not null then
    select * into it from public.coach_items i where i.id = (p ->> 'item')::uuid and i.coach_id = me;
  end if;

  if nullif(p ->> 'id', '') is not null then
    -- a change to a weekly broadcast: its words, who, what rides along, when, the email switch
    select * into cur from public.coach_casts x where x.id = (p ->> 'id')::uuid and x.coach_id = me for update;
    if cur.id is null or cur.mode <> 'week' or cur.state not in ('live', 'paused') or md <> 'week' then
      raise exception 'not_found';
    end if;
    update public.coach_casts set
      body = words, aud = coalesce(p -> 'aud', aud), everyone = coalesce((p ->> 'everyone')::boolean, false),
      links = lk, names = coalesce(nullif(p -> 'names', 'null'::jsonb), '{}'::jsonb),
      item_id = it.id, item_n = left(it.title, 80),
      wd = (p ->> 'wd')::smallint, tm = p ->> 'tm', email = coalesce((p ->> 'email')::boolean, false),
      updated_at = now()
      where id = cur.id;
    return jsonb_build_object('id', cur.id);
  end if;

  if md = 'later' then
    at := (p ->> 'send_at')::timestamptz;
    if at is null or at < now() + interval '1 minute' or at > now() + interval '92 days' then raise exception 'bad_time'; end if;
  elsif md = 'week' then
    if (select count(*) from public.coach_casts x where x.coach_id = me and x.mode = 'week' and x.state in ('live', 'paused')) >= 20 then
      raise exception 'too_many';
    end if;
  end if;
  if (select count(*) from public.coach_casts x where x.coach_id = me and x.created_at > now() - interval '1 day') >= 100 then
    raise exception 'too_many';
  end if;

  insert into public.coach_casts (coach_id, body, aud, everyone, links, names, item_id, item_n, mode, send_at, wd, tm, email)
    values (me, words, coalesce(p -> 'aud', '{}'::jsonb), coalesce((p ->> 'everyone')::boolean, false), lk,
            coalesce(nullif(p -> 'names', 'null'::jsonb), '{}'::jsonb), it.id, left(it.title, 80),
            case when md = 'week' then 'week' else 'once' end,
            case md when 'now' then now() when 'later' then at end,
            case when md = 'week' then (p ->> 'wd')::smallint end,
            case when md = 'week' then p ->> 'tm' end,
            coalesce((p ->> 'email')::boolean, false))
    returning id into cid;

  if md = 'now' then
    sent := public.coach_cast_go(cid);
    return jsonb_build_object('id', cid, 'sent', sent,
      'emailed', (select count(*) from public.coach_cast_sends s where s.cast_id = cid and s.email = 'q'));
  end if;
  return jsonb_build_object('id', cid);
end;
$$;
revoke all on function public.coach_cast_save(jsonb) from public, anon;
grant execute on function public.coach_cast_save(jsonb) to authenticated;

-- pause, start again, stop (weekly); take back (once, before it goes). Returns the state it is in now.
create function public.coach_cast_state(p_id uuid, p_state text) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c public.coach_casts;
begin
  select * into c from public.coach_casts x where x.id = p_id and x.coach_id = me for update;
  if c.id is null then raise exception 'not_found'; end if;
  -- a weekly one stopped by mistake can be taken back (the Undo on the toast) within ten minutes
  if c.mode = 'week' and c.state in ('live', 'paused') and p_state in ('live', 'paused', 'stopped')
     or c.mode = 'week' and c.state = 'stopped' and p_state = 'live' and c.updated_at > now() - interval '10 minutes'
     or c.mode = 'once' and c.state = 'live' and p_state = 'cancelled' then
    update public.coach_casts set state = p_state, updated_at = now() where id = c.id;
    return p_state;
  end if;
  return c.state;
end;
$$;
revoke all on function public.coach_cast_state(uuid, text) from public, anon;
grant execute on function public.coach_cast_state(uuid, text) to authenticated;

-- skip one week's message (the date it falls on), or null to skip none
create function public.coach_cast_skip(p_id uuid, p_on date) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update public.coach_casts set skip_on = p_on, updated_at = now()
    where id = p_id and coach_id = auth.uid() and mode = 'week';
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.coach_cast_skip(uuid, date) from public, anon;
grant execute on function public.coach_cast_skip(uuid, date) to authenticated;

-- who each waiting broadcast reaches, kept up to date by the coach's app as tags and archives change.
-- p: [{id, everyone, links, names}]
create function public.coach_cast_auds(p jsonb) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  x jsonb;
  n integer := 0;
begin
  if me is null or jsonb_typeof(p) <> 'array' then return 0; end if;
  for x in select * from jsonb_array_elements(p) limit 50 loop
    update public.coach_casts set
      everyone = coalesce((x ->> 'everyone')::boolean, false),
      links = public.coach_cast_mine(x -> 'links'),
      names = coalesce(nullif(x -> 'names', 'null'::jsonb), '{}'::jsonb),
      updated_at = now()
      where id = (x ->> 'id')::uuid and coach_id = me and state in ('live', 'paused');
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_cast_auds(jsonb) from public, anon;
grant execute on function public.coach_cast_auds(jsonb) to authenticated;

-- take one off the coach's log; the messages stay in the conversations. Not one still to go.
create function public.coach_cast_delete(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.coach_casts where id = p_id and coach_id = auth.uid() and state not in ('live', 'paused');
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.coach_cast_delete(uuid) from public, anon;
grant execute on function public.coach_cast_delete(uuid) to authenticated;

-- Broadcasts the coach's app kept in the coach's own record, moved here once. p: [{
--   legacy, body, at, to: [links], n (the item's title), rep }]  for what was sent or lined up, and
--   [{ legacy, body, week: {wd, tm, q}, item, everyone, links, names, aud }] for each weekly one.
-- Something already lined up for later stays in coach_outbox, which the clock now delivers on time; a weekly
-- one starts after the one already lined up, so nobody is sent it twice. Moving again changes nothing.
create function public.coach_cast_import(p jsonb) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  x jsonb;
  cid uuid;
  n integer := 0;
  lk uuid[];
begin
  if me is null or jsonb_typeof(p) <> 'array' then return 0; end if;
  for x in select * from jsonb_array_elements(p) limit 80 loop
    if coalesce(x ->> 'legacy', '') = '' or char_length(btrim(coalesce(x ->> 'body', ''))) not between 1 and 2000 then
      continue;
    end if;
    if exists (select 1 from public.coach_casts c where c.coach_id = me and c.legacy = left(x ->> 'legacy', 40)) then
      continue;
    end if;
    if jsonb_typeof(x -> 'week') = 'object' then
      insert into public.coach_casts (coach_id, body, aud, everyone, links, names, item_id, mode, wd, tm, starts_at, legacy)
        values (me, btrim(x ->> 'body'), coalesce(x -> 'aud', '{}'::jsonb), coalesce((x ->> 'everyone')::boolean, false),
                public.coach_cast_mine(x -> 'links'), coalesce(nullif(x -> 'names', 'null'::jsonb), '{}'::jsonb),
                (select i.id from public.coach_items i where i.id::text = x ->> 'item' and i.coach_id = me),
                'week', (x -> 'week' ->> 'wd')::smallint, x -> 'week' ->> 'tm',
                greatest(now(), coalesce((nullif(x -> 'week' ->> 'q', ''))::timestamptz + interval '1 minute', now())),
                left(x ->> 'legacy', 40));
    else
      lk := public.coach_cast_mine(x -> 'to');
      insert into public.coach_casts (coach_id, body, links, item_n, mode, send_at, state, legacy, created_at)
        values (me, btrim(x ->> 'body'), lk, left(nullif(x ->> 'n', ''), 80), 'once',
                coalesce((x ->> 'at')::timestamptz, now()), 'done', left(x ->> 'legacy', 40),
                least(now(), coalesce((x ->> 'at')::timestamptz, now())))
        returning id into cid;
      insert into public.coach_cast_sends (cast_id, occ, link_id, at)
        select cid, 'once', u, coalesce((x ->> 'at')::timestamptz, now()) from unnest(lk) u
        on conflict do nothing;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.coach_cast_import(jsonb) from public, anon;
grant execute on function public.coach_cast_import(jsonb) to authenticated;

-- every minute, where the database has a clock
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-casts', '* * * * *', 'select public.coach_cast_tick()');
  end if;
end;
$$;
