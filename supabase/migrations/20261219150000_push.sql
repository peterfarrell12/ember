-- Push notifications for coaches and clients (owner's approval, 7 December 2026, of plan 3 of "Coach
-- walkthrough, 7 Dec: the plans": https://claude.ai/artifact/Fgbv7ruqV8HSWc8LCPmT8e).
--
-- Ember's own: a browser through web push, the iPhone app through Apple's service, the Android app through
-- Google's. Nothing here costs money each month and no third party is told anything beyond the words a
-- notification shows.
--
-- How it fits together:
--   push_subs   the devices a person allowed to notify them, written only through push_sub_save (their own)
--   push_prefs  what each person wants to hear about, and when not to be disturbed (their own)
--   push_queue  each notification, written once before it is sent, so nothing goes twice. Nobody reads it
--               through the API; the `push` server function claims rows with the service role
--   push_add    the one way into the queue. It drops a notification the person turned off, or for someone
--               with no device, and moves one that falls in their quiet hours to the end of them
--   triggers    on the tables where things happen (a message, a check-in, a booking, an application, an
--               invitation accepted, a payment), so no existing function changed
--   push_tick   every minute: a check-in gone late, a call starting within the hour, and a call to the
--               function only when something is due
--
-- What a notification may say (the owner's rule): a person's first name and the kind of thing, never a figure,
-- a food, a weight or a message's words, unless the person turns previews on, and then only a message's first
-- 140 characters. Nothing about a cycle, ever.

-- ---------- devices ----------
create table public.push_subs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users on delete cascade,
  kind       text not null check (kind in ('web', 'apns', 'fcm')),
  token      text not null unique check (char_length(token) between 10 and 1000), -- web: the endpoint
  p256dh     text check (p256dh is null or char_length(p256dh) <= 200),
  auth       text check (auth is null or char_length(auth) <= 100),
  label      text not null default '' check (char_length(label) <= 60),
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
create policy "push devices: a person reads their own" on public.push_subs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "push devices: a person removes their own" on public.push_subs
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_subs from anon, authenticated;
grant select, delete on public.push_subs to authenticated;

-- ---------- what each person wants ----------
-- kinds: { kind: 'push' | 'bell' | 'off' }; a kind not named is 'push'. 'bell' means in Ember only.
create table public.push_prefs (
  user_id    uuid primary key references auth.users on delete cascade,
  kinds      jsonb not null default '{}'::jsonb check (jsonb_typeof(kinds) = 'object'),
  quiet      boolean not null default true,
  quiet_from smallint not null default 22 check (quiet_from between 0 and 23),
  quiet_to   smallint not null default 7 check (quiet_to between 0 and 23),
  previews   boolean not null default false,
  tz         text check (tz is null or char_length(tz) <= 60),
  updated_at timestamptz not null default now()
);
alter table public.push_prefs enable row level security;
create policy "push settings: a person reads their own" on public.push_prefs
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_prefs from anon, authenticated;
grant select on public.push_prefs to authenticated;

-- ---------- the queue ----------
create table public.push_queue (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users on delete cascade,
  kind       text not null,
  key        text not null,
  title      text not null check (char_length(title) <= 80),
  body       text not null check (char_length(body) <= 200),
  url        text not null default '' check (char_length(url) <= 120),
  tag        text not null default '' check (char_length(tag) <= 120),
  due_at     timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  tries      smallint not null default 0,
  unique (user_id, key)
);
create index push_queue_due on public.push_queue (due_at) where sent_at is null;
alter table public.push_queue enable row level security;
-- no policy: nobody reads or writes it through the API
revoke all on public.push_queue from anon, authenticated;

-- ---------- Ember's own key for web push ----------
-- Made by the push function the first time it runs (WebCrypto, P-256) and kept here, so no person ever
-- handles the private half. Nobody reads this table through the API; the app is given the public half only,
-- by push_web_key(). The minute's tick calls the function once while there is no key yet.
create table public.push_keys (
  name       text primary key check (name = 'vapid'),
  pub        text not null check (char_length(pub) between 80 and 100),
  priv       text not null check (char_length(priv) between 40 and 50),
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;

create function public.push_web_key() returns text
  language sql stable security definer set search_path = ''
as $$
  select k.pub from public.push_keys k where k.name = 'vapid';
$$;
revoke all on function public.push_web_key() from public, anon;
grant execute on function public.push_web_key() to authenticated;

-- the function's side: read the key, or keep a new one (the first kept wins, so two runs agree)
create function public.push_vapid(p_pub text default null, p_priv text default null)
  returns table (pub text, priv text)
  language plpgsql security definer set search_path = ''
as $$
begin
  if p_pub is not null and p_priv is not null then
    insert into public.push_keys (name, pub, priv) values ('vapid', p_pub, p_priv) on conflict (name) do nothing;
  end if;
  return query select k.pub, k.priv from public.push_keys k where k.name = 'vapid';
end;
$$;
revoke all on function public.push_vapid(text, text) from public, anon, authenticated;
grant execute on function public.push_vapid(text, text) to service_role;

-- ---------- small helpers ----------
create function public.push_kinds() returns text[]
  language sql immutable set search_path = ''
as $$
  select array['msg', 'checkin', 'cklate', 'call', 'callsoon', 'lead', 'joined', 'pay', 'later', 'alert', 'ckdue'];
$$;

-- a time zone the database knows, or Ireland's
create function public.push_tz(p text) returns text
  language sql stable set search_path = ''
as $$
  select case when p is not null and exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p)
              then p else 'Europe/Dublin' end;
$$;

-- the first name only, as a locked screen shows it
create function public.push_first(p text, p_else text default 'A client') returns text
  language sql immutable set search_path = ''
as $$
  select coalesce(nullif(left(split_part(btrim(coalesce(p, '')), ' ', 1), 40), ''), p_else);
$$;

-- when a notification due at `p_at` may go: at once, or at the end of the person's quiet hours
create function public.push_quiet_end(p_at timestamptz, p_tz text, p_quiet boolean, p_from integer, p_to integer)
  returns timestamptz
  language plpgsql stable set search_path = ''
as $$
declare
  z text := public.push_tz(p_tz);
  loc timestamp := p_at at time zone z;
  h integer := extract(hour from loc)::integer;
  quiet boolean;
  ends timestamp;
begin
  if not coalesce(p_quiet, false) or p_from = p_to then return p_at; end if;
  quiet := case when p_from > p_to then h >= p_from or h < p_to else h >= p_from and h < p_to end;
  if not quiet then return p_at; end if;
  ends := date_trunc('day', loc) + make_interval(hours => p_to);
  if ends <= loc then ends := ends + interval '1 day'; end if;
  return ends at time zone z;
end;
$$;

-- a short time of day in the person's own zone: "10:30"
create function public.push_hm(p_at timestamptz, p_tz text) returns text
  language sql stable set search_path = ''
as $$
  select to_char(p_at at time zone public.push_tz(p_tz), 'HH24:MI');
$$;

-- ask the server function to send what is due. Never fails the statement that called it: where the vault or
-- pg_net are missing (a bare local database), it does nothing and the minute's tick picks the row up
create function public.push_kick() returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  s text;
  u text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into s using 'ember_cron_secret';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into u using 'ember_functions_url';
  if s is null or u is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000)'
    using rtrim(u, '/') || '/push',
          jsonb_build_object('Content-Type', 'application/json', 'x-ember-cron', s),
          '{"run": "due"}'::jsonb;
exception when others then
  raise warning 'push_kick: %', sqlerrm;
end;
$$;

-- ---------- the one way in ----------
create function public.push_add(
  p_user uuid, p_kind text, p_key text, p_title text, p_body text,
  p_url text default '', p_tag text default '', p_due timestamptz default now(), p_preview text default null
) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  pr public.push_prefs;
  due timestamptz;
begin
  if p_user is null or not exists (select 1 from public.push_subs s where s.user_id = p_user) then
    return false;
  end if;
  select * into pr from public.push_prefs p where p.user_id = p_user;
  if coalesce(pr.kinds ->> p_kind, 'push') <> 'push' then return false; end if;
  due := public.push_quiet_end(coalesce(p_due, now()), pr.tz, coalesce(pr.quiet, true),
                               coalesce(pr.quiet_from, 22), coalesce(pr.quiet_to, 7));
  insert into public.push_queue (user_id, kind, key, title, body, url, tag, due_at)
    values (p_user, p_kind, left(p_key, 200), left(coalesce(p_title, ''), 80),
            left(case when coalesce(pr.previews, false) and nullif(btrim(coalesce(p_preview, '')), '') is not null
                      then btrim(p_preview) else coalesce(p_body, '') end, 140),
            left(coalesce(p_url, ''), 120), left(coalesce(p_tag, ''), 120), due)
    on conflict (user_id, key) do nothing;
  if not found then return false; end if;
  if due <= now() + interval '1 minute' then perform public.push_kick(); end if;
  return true;
end;
$$;

-- ---------- what a person's own app calls ----------
-- this device may notify me. A device belongs to whoever registered it last
create function public.push_sub_save(p_kind text, p_token text, p_p256dh text default null,
                                     p_auth text default null, p_label text default '', p_tz text default null)
  returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_kind not in ('web', 'apns', 'fcm') or char_length(coalesce(p_token, '')) not between 10 and 1000 then
    raise exception 'bad device';
  end if;
  if p_kind = 'web' and (p_token !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '') then
    raise exception 'bad device';
  end if;
  insert into public.push_subs (user_id, kind, token, p256dh, auth, label)
    values (me, p_kind, p_token, left(p_p256dh, 200), left(p_auth, 100), left(coalesce(p_label, ''), 60))
    on conflict (token) do update
      set user_id = excluded.user_id, kind = excluded.kind, p256dh = excluded.p256dh, auth = excluded.auth,
          label = excluded.label, seen_at = now();
  -- at most ten devices a person; the longest unseen goes
  delete from public.push_subs s where s.id in (
    select x.id from public.push_subs x where x.user_id = me order by x.seen_at desc offset 10);
  insert into public.push_prefs (user_id, tz) values (me, nullif(left(coalesce(p_tz, ''), 60), ''))
    on conflict (user_id) do update set tz = coalesce(excluded.tz, public.push_prefs.tz);
end;
$$;
revoke all on function public.push_sub_save(text, text, text, text, text, text) from public, anon;
grant execute on function public.push_sub_save(text, text, text, text, text, text) to authenticated;

-- this device no longer: turned off, or signing out
create function public.push_sub_drop(p_token text) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.push_subs s where s.token = p_token and s.user_id = auth.uid();
$$;
revoke all on function public.push_sub_drop(text) from public, anon;
grant execute on function public.push_sub_drop(text) to authenticated;

-- what I want to hear about. Only known kinds and the three levels are kept
create function public.push_prefs_save(p_kinds jsonb, p_quiet boolean, p_from integer, p_to integer,
                                       p_previews boolean, p_tz text default null)
  returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  k jsonb := '{}'::jsonb;
  e record;
begin
  if me is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p_kinds) = 'object' then
    for e in select * from jsonb_each_text(p_kinds) loop
      if e.key = any (public.push_kinds()) and e.value in ('push', 'bell', 'off') then
        k := k || jsonb_build_object(e.key, e.value);
      end if;
    end loop;
  end if;
  insert into public.push_prefs (user_id, kinds, quiet, quiet_from, quiet_to, previews, tz, updated_at)
    values (me, k, coalesce(p_quiet, true), least(greatest(coalesce(p_from, 22), 0), 23),
            least(greatest(coalesce(p_to, 7), 0), 23), coalesce(p_previews, false),
            nullif(left(coalesce(p_tz, ''), 60), ''), now())
    on conflict (user_id) do update
      set kinds = excluded.kinds, quiet = excluded.quiet, quiet_from = excluded.quiet_from,
          quiet_to = excluded.quiet_to, previews = excluded.previews,
          tz = coalesce(excluded.tz, public.push_prefs.tz), updated_at = now();
end;
$$;
revoke all on function public.push_prefs_save(jsonb, boolean, integer, integer, boolean, text) from public, anon;
grant execute on function public.push_prefs_save(jsonb, boolean, integer, integer, boolean, text) to authenticated;

-- a row the coach put aside with Later: bring it back as a notification at that time. Its words are the
-- coach's own app's ("Aoife", "Check-in to answer"), to the coach alone. Asking again moves it
create function public.push_later(p_key text, p_at timestamptz, p_title text, p_body text, p_url text default '')
  returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if char_length(coalesce(p_key, '')) not between 1 and 80 or p_at is null
     or p_at > now() + interval '31 days' then
    raise exception 'bad later';
  end if;
  delete from public.push_queue q where q.user_id = me and q.key = 'later:' || p_key and q.sent_at is null;
  return public.push_add(me, 'later', 'later:' || p_key, left(coalesce(p_title, ''), 60),
                         left(coalesce(p_body, ''), 120), left(coalesce(p_url, ''), 120), 'later:' || p_key,
                         greatest(p_at, now()));
end;
$$;
revoke all on function public.push_later(text, timestamptz, text, text, text) from public, anon;
grant execute on function public.push_later(text, timestamptz, text, text, text) to authenticated;

-- Undo, or the row was dealt with before its time
create function public.push_later_drop(p_key text) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.push_queue q where q.user_id = auth.uid() and q.key = 'later:' || p_key and q.sent_at is null;
$$;
revoke all on function public.push_later_drop(text) from public, anon;
grant execute on function public.push_later_drop(text) to authenticated;

-- ---------- what the server function calls (service role only) ----------
-- claim what is due, at most p_n, each with its person's devices. Claimed is sent: a row is never sent twice
create function public.push_claim(p_n integer default 200)
  returns table (id bigint, kind text, title text, body text, url text, tag text, subs jsonb)
  language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with c as (
    update public.push_queue q set sent_at = now(), tries = q.tries + 1
      where q.id in (select x.id from public.push_queue x
                       where x.sent_at is null and x.due_at <= now() and x.tries < 3
                       order by x.due_at limit greatest(1, least(coalesce(p_n, 200), 500))
                       for update skip locked)
      returning q.id, q.user_id, q.kind, q.title, q.body, q.url, q.tag)
  select c.id, c.kind, c.title, c.body, c.url, c.tag,
         coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'token', s.token,
                                                       'p256dh', s.p256dh, 'auth', s.auth))
                     from public.push_subs s where s.user_id = c.user_id), '[]'::jsonb)
    from c;
end;
$$;
-- devices that said they are gone
create function public.push_gone(p_ids uuid[]) returns void
  language sql security definer set search_path = ''
as $$
  delete from public.push_subs s where s.id = any (p_ids);
$$;
-- rows no device took, for a passing reason: once more in five minutes (three tries in all)
create function public.push_retry(p_ids bigint[]) returns void
  language sql security definer set search_path = ''
as $$
  update public.push_queue q set sent_at = null, due_at = now() + interval '5 minutes'
    where q.id = any (p_ids) and q.tries < 3;
$$;
revoke all on function public.push_claim(integer) from public, anon, authenticated;
revoke all on function public.push_gone(uuid[]) from public, anon, authenticated;
revoke all on function public.push_retry(bigint[]) from public, anon, authenticated;
grant execute on function public.push_claim(integer) to service_role;
grant execute on function public.push_gone(uuid[]) to service_role;
grant execute on function public.push_retry(bigint[]) to service_role;
revoke all on function public.push_add(uuid, text, text, text, text, text, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.push_kick() from public, anon, authenticated;
revoke all on function public.push_quiet_end(timestamptz, text, boolean, integer, integer) from public, anon, authenticated;

-- ---------- when things happen ----------
-- Each trigger is wrapped so that a notification that cannot be made never stops the thing itself.

-- a message: to the other person on the link
create function public.push_on_message() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is null or l.status = 'ended' then return new; end if;
  if new.sender = l.coach_id then
    -- the check-in's own message on its day: the client is told "Your check-in is ready" by the round instead
    if new.ref ->> 'k' = 'ck' and new.ref ->> 'auto' = '1' then return new; end if;
    perform public.push_add(l.client_id, 'msg', 'msg:' || new.id, left(l.coach_name, 40), 'Sent you a message',
                            'msg', 'msg:' || l.id, now(), new.body);
  elsif new.sender = l.client_id then
    perform public.push_add(l.coach_id, 'msg', 'msg:' || new.id, public.push_first(l.client_name),
                            'Sent you a message', 'msg:' || l.id, 'msg:' || l.id, now(), new.body);
  end if;
  return new;
exception when others then
  raise warning 'push_on_message: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_message after insert on public.coach_messages
  for each row execute function public.push_on_message();

-- a check-in or a form in: to the coach
create function public.push_on_checkin() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  if new.kind = 'self' then return new; end if;
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is null then return new; end if;
  perform public.push_add(l.coach_id, 'checkin', 'ck:' || new.id, public.push_first(l.client_name),
                          case when new.kind = 'checkin' then 'Sent a check-in' else 'Sent a form' end,
                          'ck:' || new.id, 'ck:' || l.id);
  return new;
exception when others then
  raise warning 'push_on_checkin: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_checkin after insert on public.coach_checkins
  for each row execute function public.push_on_checkin();

-- a check-in round opened on its day: to the client
create function public.push_on_round() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
begin
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is null or l.status <> 'active' then return new; end if;
  perform public.push_add(l.client_id, 'ckdue', 'ckdue:' || l.id || ':' || new.week, left(l.coach_name, 40),
                          'Your check-in is ready', 'ckdue', 'ckdue:' || l.id);
  return new;
exception when others then
  raise warning 'push_on_round: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_round after insert on public.coach_ck_rounds
  for each row execute function public.push_on_round();

-- a call booked: to the coach
create function public.push_on_slot() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
  z text;
begin
  if new.link_id is null or old.link_id is not distinct from new.link_id then return new; end if;
  select * into l from public.coach_links x where x.id = new.link_id;
  select p.tz into z from public.push_prefs p where p.user_id = new.coach_id;
  perform public.push_add(new.coach_id, 'call', 'call:' || new.id || ':' || new.link_id,
                          public.push_first(l.client_name),
                          'Booked a call, ' || to_char(new.starts_at at time zone public.push_tz(z), 'Dy FMDD Mon, HH24:MI'),
                          'calls', 'call:' || new.id);
  return new;
exception when others then
  raise warning 'push_on_slot: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_slot after update of link_id on public.coach_slots
  for each row execute function public.push_on_slot();

-- someone asking to be coached: to the coach
create function public.push_on_application() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  perform public.push_add(new.coach_id, 'lead', 'app:' || new.id, public.push_first(new.name, 'Someone'),
                          'Asked to be coached by you', 'leads', 'leads');
  return new;
exception when others then
  raise warning 'push_on_application: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_application after insert on public.coach_applications
  for each row execute function public.push_on_application();

-- an invitation accepted: to the coach
create function public.push_on_accept() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if old.accepted_at is not null or new.accepted_at is null then return new; end if;
  perform public.push_add(new.coach_id, 'joined', 'join:' || new.id, public.push_first(new.client_name),
                          'Accepted your invitation', 'c:' || new.id, 'c:' || new.id);
  return new;
exception when others then
  raise warning 'push_on_accept: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_accept after update of accepted_at on public.coach_links
  for each row execute function public.push_on_accept();

-- a payment started, failed or stopped: to the coach, never with the sum
create function public.push_on_pay() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  who text;
begin
  if new.status is not distinct from old.status or new.status not in ('active', 'late', 'cancelling') then
    return new;
  end if;
  select public.push_first(l.client_name) into who from public.coach_links l where l.id = new.link_id;
  perform public.push_add(new.coach_id, 'pay', 'pay:' || new.id || ':' || new.status, coalesce(who, 'A client'),
                          case new.status when 'active' then 'Started paying'
                                          when 'late' then 'A payment did not go through'
                                          else 'Stopped paying' end,
                          'pay', 'pay:' || new.id);
  return new;
exception when others then
  raise warning 'push_on_pay: %', sqlerrm;
  return new;
end;
$$;
create trigger push_on_pay after update of status on public.pay_requests
  for each row execute function public.push_on_pay();

-- ---------- every minute ----------
create function public.push_tick() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  -- a check-in two days past its day with nothing in: once, to the coach, the day it goes late
  for r in
    select x.link_id, x.week, l.coach_id, l.client_name
      from public.coach_ck_rounds x
      join public.coach_links l on l.id = x.link_id
      where x.answered_at is null and l.status = 'active'
        and now() between x.due_at + interval '2 days' and x.due_at + interval '3 days'
        and x.week = (select max(y.week) from public.coach_ck_rounds y where y.link_id = x.link_id)
        and not exists (select 1 from public.coach_checkins c
                          where c.link_id = x.link_id and c.kind = 'checkin' and c.week >= x.week)
  loop
    if public.push_add(r.coach_id, 'cklate', 'late:' || r.link_id || ':' || r.week, public.push_first(r.client_name),
                       'Check-in is late', 'c:' || r.link_id, 'late:' || r.link_id) then
      n := n + 1;
    end if;
  end loop;

  -- a call within the hour: to both, each in their own time
  for r in
    select s.id, s.coach_id, s.starts_at, l.client_id, l.client_name, l.coach_name, l.tz as ctz, p.tz as mtz
      from public.coach_slots s
      join public.coach_links l on l.id = s.link_id
      left join public.push_prefs p on p.user_id = s.coach_id
      where s.starts_at > now() and s.starts_at <= now() + interval '60 minutes' and l.status <> 'ended'
  loop
    perform public.push_add(r.coach_id, 'callsoon', 'soon:' || r.id, public.push_first(r.client_name),
                            'Call at ' || public.push_hm(r.starts_at, r.mtz), 'calls', 'soon:' || r.id,
                            now(), null);
    perform public.push_add(r.client_id, 'callsoon', 'soon:' || r.id, left(r.coach_name, 40),
                            'Call at ' || public.push_hm(r.starts_at, coalesce(r.ctz, r.mtz)), 'calls',
                            'soon:' || r.id, now(), null);
  end loop;

  -- what was sent more than a month ago is forgotten
  delete from public.push_queue q where q.created_at < now() - interval '30 days';

  -- the function is called only when something is due, or once to make Ember's web push key
  if not exists (select 1 from public.push_keys)
     or exists (select 1 from public.push_queue q where q.sent_at is null and q.due_at <= now() and q.tries < 3) then
    perform public.push_kick();
  end if;
  return n;
end;
$$;
revoke all on function public.push_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and to_regclass('vault.secrets') is not null then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-push', '* * * * *', 'select public.push_tick()');
  end if;
end;
$$;
