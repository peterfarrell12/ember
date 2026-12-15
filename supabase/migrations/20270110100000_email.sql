-- Email sending (build thread 4; owner's approval, 15 December 2026, of "Email sending: the plan":
-- https://claude.ai/artifact/NEkATYV9KazwWiGZ9bm6YK, with Resend as the service).
--
-- One way for Ember to send email, used by every thread that needs one. It follows push notifications:
--   email_senders   how each coach's email is signed: a from-name, a reply address they confirmed, the
--                   business name and contact address in the footer, and their own domain if they use one
--   email_consents  one row per thing a person agreed to, or took back. Added to, never changed
--   email_suppress  the never-email-again list. Nothing but the person can take an address off it
--   email_links     the key in each person's unsubscribe link
--   email_queue     every email, written once before it is sent, so nothing goes twice. Nobody reads it
--                   through the API; the `mail` server function claims rows with the service role
--   email_add       the one way into the queue
--   email_tick      every minute: asks the function to send what is due
--
-- Two streams that never share a standing: `account` (an email about the person's own enquiry, booking or
-- coaching, in fixed words) and `coach` (a coach's news, campaigns and sequences, in the coach's words).
--
-- Three locks, each shut until someone opens it:
--   1. the service's key and DNS, which only the `mail` function can see; it tells the database (email_ready)
--   2. ember_settings 'email_marketing', false until the owner sets it true after the solicitor's read:
--      until then every coach-stream email is refused here, whatever a screen says
--   3. each coach's own reply address, confirmed by a link
--
-- What an email may never hold: a weight, a food, a training figure, a check-in answer, or anything about
-- health or a cycle. An account kind has a fixed layout that takes names, a link and a time only.

-- ---------- settings the owner changes in SQL ----------
insert into public.ember_settings (key, value) values
  ('email_marketing', 'false'::jsonb),
  ('email_limits', jsonb_build_object(
     'shared_first', 200,   -- a coach on the shared address, a day, for their first `shared_days` of sending
     'shared_days', 14,
     'shared_after', 1000,  -- and after that
     'own', 500,            -- a coach on their own checked domain, a day
     'own_max', 1,          -- how many coaches may have a domain of their own (the service's plan sets it)
     'shared_all', 2000,    -- every coach together on the shared address, a day
     'warn', 0.001,         -- complaints over the last 1,000 delivered: tell the coach
     'pause', 0.003,        -- and stop their sending
     'bounce', 0.05))       -- hard bounces over their last 200 sent: stop their sending
  on conflict (key) do nothing;

-- what the `mail` function last said about its own secrets
create table public.email_state (
  one        boolean primary key default true check (one),
  ready      boolean not null default false,
  provider   text not null default '' check (char_length(provider) <= 20),
  shared     text not null default '' check (char_length(shared) <= 120), -- the shared stream's domain
  checked_at timestamptz
);
alter table public.email_state enable row level security;
revoke all on public.email_state from anon, authenticated;
insert into public.email_state (one) values (true);

create function public.email_on() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.ready from public.email_state s), false);
$$;
revoke all on function public.email_on() from public, anon;
grant execute on function public.email_on() to authenticated, service_role;

create function public.email_marketing_on() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.ember_settings s where s.key = 'email_marketing'), false);
$$;
revoke all on function public.email_marketing_on() from public, anon;
grant execute on function public.email_marketing_on() to authenticated, service_role;

create function public.email_limit(p_key text) returns numeric
  language sql stable security definer set search_path = ''
as $$
  select coalesce((select (s.value ->> p_key)::numeric from public.ember_settings s where s.key = 'email_limits'),
                  case p_key when 'shared_first' then 200 when 'shared_days' then 14 when 'shared_after' then 1000
                             when 'own' then 500 when 'own_max' then 1 when 'shared_all' then 2000 when 'warn' then 0.001
                             when 'pause' then 0.003 when 'bounce' then 0.05 end);
$$;
revoke all on function public.email_limit(text) from public, anon, authenticated;

-- the kinds of email there are, and the stream each goes on. A new kind is a line here and a layout in
-- supabase/functions/_shared/mail-layouts.js
create function public.email_kinds() returns table (kind text, stream text)
  language sql immutable set search_path = ''
as $$
  values ('reply_confirm', 'account'),  -- a coach confirms the address replies go to
         ('sender_test', 'coach'),      -- a coach's test to themselves
         ('coach_news', 'coach'),       -- a broadcast's copy by email
         ('campaign', 'coach'),
         ('sequence', 'coach');
$$;

-- an address as it is kept: trimmed, small letters, or null when it cannot be one
create function public.email_clean(p text) returns text
  language sql immutable set search_path = ''
as $$
  select case when lower(btrim(coalesce(p, ''))) ~ '^[^@\s<>",;:()\\]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
                   and char_length(btrim(p)) <= 254
              then lower(btrim(p)) end;
$$;

-- ---------- how a coach's email is signed ----------
create table public.email_senders (
  coach_id      uuid primary key references auth.users on delete cascade,
  from_name     text not null default '' check (char_length(from_name) <= 60),
  reply_to      text check (reply_to is null or char_length(reply_to) <= 254),
  reply_ok      boolean not null default false,
  reply_code    text,                 -- the sha-256 of the code in the confirmation link
  reply_asked   timestamptz,
  biz           text not null default '' check (char_length(biz) <= 80),
  addr          text not null default '' check (char_length(addr) <= 200),
  mode          text not null default 'shared' check (mode in ('shared', 'own')),
  domain        text check (domain is null or char_length(domain) <= 120),
  domain_ref    text check (domain_ref is null or char_length(domain_ref) <= 80),
  domain_state  text not null default 'none' check (domain_state in ('none', 'waiting', 'ok', 'failed')),
  records       jsonb not null default '[]'::jsonb check (jsonb_typeof(records) = 'array'),
  checked_at    timestamptz,
  paused_at     timestamptz,
  paused_why    text check (paused_why is null or paused_why in ('complaints', 'bounces', 'dns', 'ember')),
  first_sent_on date,
  updated_at    timestamptz not null default now()
);
create unique index email_senders_domain on public.email_senders (domain) where domain is not null;
alter table public.email_senders enable row level security;
-- no policy: a coach reads theirs through email_sender_get, which leaves the link's code out
revoke all on public.email_senders from anon, authenticated;

-- ---------- consent ----------
-- what: 'reply' (to be answered about an enquiry), 'marketing' (the coach's email), 'win' (a win of the
-- client's being used, with exactly what was agreed in `detail`). agreed false is a withdrawal.
-- how: 'form' (a form on the coach's page), 'app' (a switch in the person's own app), 'coach' (stated by the
-- coach, as on an import), 'unsub' (the link in an email), 'complaint', 'ended' (the coaching ended).
create table public.email_consents (
  id      bigint generated always as identity primary key,
  ws      uuid not null references auth.users on delete cascade,
  email   text not null check (char_length(email) <= 254),
  what    text not null check (what in ('reply', 'marketing', 'win')),
  agreed  boolean not null default true,
  how     text not null check (how in ('form', 'app', 'coach', 'unsub', 'complaint', 'ended')),
  wording text not null default '' check (char_length(wording) <= 40), -- the version of the words shown
  detail  jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 4000),
  at      timestamptz not null default now()
);
create index email_consents_who on public.email_consents (ws, email, what, id desc);
alter table public.email_consents enable row level security;
create policy "consent records: a coach reads their own" on public.email_consents
  for select to authenticated using (ws = (select auth.uid()));
revoke all on public.email_consents from anon, authenticated;
grant select on public.email_consents to authenticated;

-- a record is added, never changed; it goes only with the coach's whole account
create function public.email_consents_keep() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  raise exception 'a consent record is never changed';
end;
$$;
create trigger email_consents_keep before update on public.email_consents
  for each row execute function public.email_consents_keep();

-- ---------- never email again ----------
-- ws null is for everyone: an address that does not exist (a hard bounce). The rest are one coach's.
create table public.email_suppress (
  id    bigint generated always as identity primary key,
  ws    uuid references auth.users on delete cascade,
  email text not null check (char_length(email) <= 254),
  why   text not null check (why in ('unsub', 'bounce', 'complaint', 'soft')),
  at    timestamptz not null default now()
);
create unique index email_suppress_one on public.email_suppress
  (coalesce(ws, '00000000-0000-0000-0000-000000000000'::uuid), email);
alter table public.email_suppress enable row level security;
create policy "never email again: a coach reads their own" on public.email_suppress
  for select to authenticated using (ws = (select auth.uid()));
revoke all on public.email_suppress from anon, authenticated;
grant select on public.email_suppress to authenticated;

-- ---------- the key in an unsubscribe link ----------
create table public.email_links (
  token text primary key check (char_length(token) = 64),
  ws    uuid not null references auth.users on delete cascade,
  email text not null,
  unique (ws, email)
);
alter table public.email_links enable row level security;
revoke all on public.email_links from anon, authenticated;

-- ---------- the queue ----------
create table public.email_queue (
  id           bigint generated always as identity primary key,
  ws           uuid references auth.users on delete cascade,  -- the coach whose email it is; null for Ember's own
  kind         text not null,
  stream       text not null check (stream in ('account', 'coach')),
  to_email     text not null check (char_length(to_email) <= 254),
  vars         jsonb not null default '{}'::jsonb check (jsonb_typeof(vars) = 'object' and pg_column_size(vars) <= 40000),
  ref          text check (ref is null or char_length(ref) <= 200),
  send_at      timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  state        text not null default 'queued' check (state in ('queued', 'sent', 'failed', 'dropped')),
  sent_at      timestamptz,
  tries        smallint not null default 0,
  provider_id  text check (provider_id is null or char_length(provider_id) <= 120),
  delivered_at timestamptz,
  bounced      text check (bounced is null or bounced in ('hard', 'soft')),
  complained   boolean not null default false
);
create unique index email_queue_once on public.email_queue
  (coalesce(ws, '00000000-0000-0000-0000-000000000000'::uuid), kind, to_email, ref) where ref is not null;
create index email_queue_due on public.email_queue (send_at) where state = 'queued';
create index email_queue_ws on public.email_queue (ws, sent_at desc) where stream = 'coach';
create index email_queue_provider on public.email_queue (provider_id) where provider_id is not null;
alter table public.email_queue enable row level security;
revoke all on public.email_queue from anon, authenticated;

-- ---------- consent: the functions other threads call ----------
-- add a record. Server only: a screen reaches it through a function of its own that knows who is asking.
create function public.email_consent_put(p_ws uuid, p_email text, p_what text, p_how text,
                                         p_wording text default '', p_detail jsonb default '{}'::jsonb,
                                         p_agreed boolean default true)
  returns bigint
  language plpgsql security definer set search_path = ''
as $$
declare
  e text := public.email_clean(p_email);
  n bigint;
begin
  if p_ws is null or e is null then raise exception 'bad_consent'; end if;
  insert into public.email_consents (ws, email, what, agreed, how, wording, detail)
    values (p_ws, e, p_what, coalesce(p_agreed, true), p_how, left(coalesce(p_wording, ''), 40),
            case when jsonb_typeof(p_detail) = 'object' then p_detail else '{}'::jsonb end)
    returning id into n;
  return n;
end;
$$;
revoke all on function public.email_consent_put(uuid, text, text, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.email_consent_put(uuid, text, text, text, text, jsonb, boolean) to service_role;

-- may this coach send this address marketing email? 'ok', 'none' (never agreed), 'withdrawn', 'suppressed'
create function public.email_consent_state(p_ws uuid, p_email text) returns text
  language plpgsql stable security definer set search_path = ''
as $$
declare
  e text := public.email_clean(p_email);
  c public.email_consents;
begin
  if e is null then return 'none'; end if;
  if exists (select 1 from public.email_suppress s where s.email = e and (s.ws is null or s.ws = p_ws)) then
    return 'suppressed';
  end if;
  select * into c from public.email_consents x
    where x.ws = p_ws and x.email = e and x.what = 'marketing' order by x.id desc limit 1;
  if c.id is null then return 'none'; end if;
  return case when c.agreed then 'ok' else 'withdrawn' end;
end;
$$;
revoke all on function public.email_consent_state(uuid, text) from public, anon, authenticated;
grant execute on function public.email_consent_state(uuid, text) to service_role;

-- put an address on the never-email list. The first reason stands
create function public.email_suppress_add(p_ws uuid, p_email text, p_why text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  e text := public.email_clean(p_email);
begin
  if e is null then return; end if;
  insert into public.email_suppress (ws, email, why) values (p_ws, e, p_why) on conflict do nothing;
  -- what was waiting to go to them on the coach's stream is dropped
  update public.email_queue q set state = 'dropped'
    where q.state = 'queued' and q.to_email = e and (p_ws is null or (q.ws = p_ws and q.stream = 'coach'));
end;
$$;
revoke all on function public.email_suppress_add(uuid, text, text) from public, anon, authenticated;

-- ---------- limits ----------
-- how many coach-stream emails this coach may still have sent today
create function public.email_left(p_ws uuid) returns integer
  language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.email_senders;
  cap integer;
  used integer;
begin
  select * into s from public.email_senders x where x.coach_id = p_ws;
  if s.coach_id is null or s.paused_at is not null then return 0; end if;
  cap := case
    when s.mode = 'own' and s.domain_state = 'ok' then public.email_limit('own')
    when s.first_sent_on is null or s.first_sent_on > current_date - public.email_limit('shared_days')::integer
      then public.email_limit('shared_first')
    else public.email_limit('shared_after') end;
  select count(*) into used from public.email_queue q
    where q.ws = p_ws and q.stream = 'coach' and q.kind <> 'sender_test' and q.state = 'sent'
      and q.sent_at >= date_trunc('day', now());
  return greatest(cap - used, 0);
end;
$$;
revoke all on function public.email_left(uuid) from public, anon, authenticated;

-- ask the server function to send what is due. Never fails the statement that called it
create function public.email_kick() returns void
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
    using rtrim(u, '/') || '/mail',
          jsonb_build_object('Content-Type', 'application/json', 'x-ember-cron', s),
          '{"do": "due"}'::jsonb;
exception when others then
  raise warning 'email_kick: %', sqlerrm;
end;
$$;
revoke all on function public.email_kick() from public, anon, authenticated;

-- ---------- the one way in ----------
-- Returns {"id": n} when it is queued (or was already, for the same ref), else {"no": why}:
--   bad_kind, bad_address, email_off (no service yet), marketing_off (the owner's switch), no_sender (the
--   coach's from details or reply address are not ready), paused, suppressed, no_consent.
-- A caller treats a refusal as "not emailed", never as its own failure.
create function public.email_add(p_ws uuid, p_kind text, p_to text, p_vars jsonb default '{}'::jsonb,
                                 p_ref jsonb default null, p_send_at timestamptz default null)
  returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  st text;
  e text := public.email_clean(p_to);
  s public.email_senders;
  r text := case when p_ref is null or p_ref = 'null'::jsonb then null else left(p_ref::text, 200) end;
  n bigint;
  due timestamptz := greatest(coalesce(p_send_at, now()), now());
begin
  select k.stream into st from public.email_kinds() k where k.kind = p_kind;
  if st is null then return jsonb_build_object('no', 'bad_kind'); end if;
  if e is null then return jsonb_build_object('no', 'bad_address'); end if;
  if not public.email_on() then return jsonb_build_object('no', 'email_off'); end if;
  -- an address that does not exist is never tried again, on either stream
  if exists (select 1 from public.email_suppress x where x.email = e and x.ws is null) then
    return jsonb_build_object('no', 'suppressed');
  end if;
  if st = 'coach' then
    if p_ws is null then return jsonb_build_object('no', 'no_sender'); end if;
    select * into s from public.email_senders x where x.coach_id = p_ws;
    if s.coach_id is null or not s.reply_ok or btrim(s.from_name) = '' or btrim(s.biz) = '' or btrim(s.addr) = '' then
      return jsonb_build_object('no', 'no_sender');
    end if;
    -- with no shared address set up yet, only a coach on their own checked domain can send
    if coalesce((select x.shared from public.email_state x), '') = '' and not (s.mode = 'own' and s.domain_state = 'ok') then
      return jsonb_build_object('no', 'email_off');
    end if;
    if p_kind = 'sender_test' then
      -- a coach's test goes to their own confirmed address and nowhere else, so it needs no consent
      if e <> s.reply_to then return jsonb_build_object('no', 'bad_address'); end if;
    else
      if not public.email_marketing_on() then return jsonb_build_object('no', 'marketing_off'); end if;
      if s.paused_at is not null then return jsonb_build_object('no', 'paused'); end if;
      if exists (select 1 from public.email_suppress x where x.email = e and x.ws = p_ws) then
        return jsonb_build_object('no', 'suppressed');
      end if;
      if public.email_consent_state(p_ws, e) <> 'ok' then return jsonb_build_object('no', 'no_consent'); end if;
    end if;
  end if;
  insert into public.email_queue (ws, kind, stream, to_email, vars, ref, send_at)
    values (p_ws, p_kind, st, e, case when jsonb_typeof(p_vars) = 'object' then p_vars else '{}'::jsonb end, r, due)
    on conflict do nothing
    returning id into n;
  if n is null then
    select q.id into n from public.email_queue q
      where q.kind = p_kind and q.to_email = e and q.ref = r and q.ws is not distinct from p_ws;
    return jsonb_build_object('id', n, 'again', true);
  end if;
  if due <= now() + interval '1 minute' then perform public.email_kick(); end if;
  return jsonb_build_object('id', n);
end;
$$;
revoke all on function public.email_add(uuid, text, text, jsonb, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.email_add(uuid, text, text, jsonb, jsonb, timestamptz) to service_role;

-- ---------- a coach's sender: what their own app calls ----------
create function public.email_sender_get() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.email_senders;
  st public.email_state;
  del integer;
  comp integer;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into s from public.email_senders x where x.coach_id = me;
  select * into st from public.email_state;
  select count(*) filter (where y.delivered_at is not null), count(*) filter (where y.complained)
    into del, comp
    from (select q.delivered_at, q.complained from public.email_queue q
            where q.ws = me and q.stream = 'coach' and q.state = 'sent' order by q.sent_at desc limit 1000) y;
  return jsonb_build_object(
    'on', coalesce(st.ready, false),
    'marketing', public.email_marketing_on(),
    'shared', case when coalesce(st.shared, '') <> '' then 'c' || left(replace(me::text, '-', ''), 10) || '@' || st.shared end,
    'from_name', coalesce(s.from_name, ''),
    'reply_to', s.reply_to,
    'reply_ok', coalesce(s.reply_ok, false),
    'reply_asked', s.reply_asked,
    'biz', coalesce(s.biz, ''),
    'addr', coalesce(s.addr, ''),
    'mode', coalesce(s.mode, 'shared'),
    'domain', s.domain,
    'domain_state', coalesce(s.domain_state, 'none'),
    'records', coalesce(s.records, '[]'::jsonb),
    'checked_at', s.checked_at,
    'paused_at', s.paused_at,
    'paused_why', s.paused_why,
    'first_sent_on', s.first_sent_on,
    'left', case when s.coach_id is null then public.email_limit('shared_first')::integer else public.email_left(me) end,
    'sent_today', (select count(*) from public.email_queue q
                     where q.ws = me and q.stream = 'coach' and q.kind <> 'sender_test' and q.state = 'sent'
                       and q.sent_at >= date_trunc('day', now())),
    'limits', jsonb_build_object('shared_first', public.email_limit('shared_first'), 'shared_days', public.email_limit('shared_days'),
                                 'shared_after', public.email_limit('shared_after'), 'own', public.email_limit('own'),
                                 'warn', public.email_limit('warn'), 'pause', public.email_limit('pause')),
    'delivered', del,
    'complaints', comp,
    'own_room', s.domain_ref is not null or public.email_domain_room(),
    'never', (select count(*) from public.email_suppress x where x.ws = me));
end;
$$;
revoke all on function public.email_sender_get() from public, anon;
grant execute on function public.email_sender_get() to authenticated;

-- send (or send again) the link that confirms the reply address. At most once in five minutes
create function public.email_reply_ask(p_coach uuid) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  s public.email_senders;
  code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  r jsonb;
begin
  select * into s from public.email_senders x where x.coach_id = p_coach for update;
  if s.coach_id is null or s.reply_to is null then return 'no_address'; end if;
  if s.reply_ok then return 'confirmed'; end if;
  if not public.email_on() then return 'email_off'; end if;
  if s.reply_asked is not null and s.reply_asked > now() - interval '5 minutes' then return 'too_soon'; end if;
  r := public.email_add(p_coach, 'reply_confirm', s.reply_to,
                        jsonb_build_object('name', s.from_name, 'code', code),
                        jsonb_build_object('k', 'reply', 'c', left(code, 12)));
  if r ? 'no' then return r ->> 'no'; end if;
  update public.email_senders x
    set reply_code = encode(sha256(convert_to(code, 'UTF8')), 'hex'), reply_asked = now()
    where x.coach_id = p_coach;
  return 'sent';
end;
$$;
revoke all on function public.email_reply_ask(uuid) from public, anon, authenticated;

-- save the from details. A changed reply address must be confirmed again
create function public.email_sender_save(p jsonb) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  old public.email_senders;
  rt text;
  asked text := null;
  one_line constant text := '[[:cntrl:]<>"]';
begin
  if me is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'bad_sender'; end if;
  select * into old from public.email_senders x where x.coach_id = me;
  rt := case when p ? 'reply_to' then public.email_clean(p ->> 'reply_to') else old.reply_to end;
  if p ? 'reply_to' and btrim(coalesce(p ->> 'reply_to', '')) <> '' and rt is null then raise exception 'bad_address'; end if;
  insert into public.email_senders (coach_id, from_name, reply_to, biz, addr, mode)
    values (me,
            left(btrim(regexp_replace(coalesce(p ->> 'from_name', ''), one_line, ' ', 'g')), 60),
            rt,
            left(btrim(regexp_replace(coalesce(p ->> 'biz', ''), one_line, ' ', 'g')), 80),
            left(btrim(regexp_replace(coalesce(p ->> 'addr', ''), one_line, ' ', 'g')), 200),
            case when p ->> 'mode' = 'own' then 'own' else 'shared' end)
    on conflict (coach_id) do update set
      from_name = case when p ? 'from_name' then excluded.from_name else public.email_senders.from_name end,
      reply_to = excluded.reply_to,
      reply_ok = public.email_senders.reply_ok and excluded.reply_to is not distinct from public.email_senders.reply_to,
      reply_code = case when excluded.reply_to is not distinct from public.email_senders.reply_to then public.email_senders.reply_code end,
      reply_asked = case when excluded.reply_to is not distinct from public.email_senders.reply_to then public.email_senders.reply_asked end,
      biz = case when p ? 'biz' then excluded.biz else public.email_senders.biz end,
      addr = case when p ? 'addr' then excluded.addr else public.email_senders.addr end,
      mode = case when p ? 'mode' then excluded.mode else public.email_senders.mode end,
      updated_at = now();
  if rt is not null and rt is distinct from old.reply_to then asked := public.email_reply_ask(me); end if;
  return public.email_sender_get() || jsonb_build_object('asked', asked);
end;
$$;
revoke all on function public.email_sender_save(jsonb) from public, anon;
grant execute on function public.email_sender_save(jsonb) to authenticated;

create function public.email_reply_resend() returns text
  language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  return public.email_reply_ask(auth.uid());
end;
$$;
revoke all on function public.email_reply_resend() from public, anon;
grant execute on function public.email_reply_resend() to authenticated;

-- a coach's test to themselves: proves their sender end to end. Five a day
create function public.email_test() returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  s public.email_senders;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into s from public.email_senders x where x.coach_id = me;
  if s.coach_id is null or s.reply_to is null then return jsonb_build_object('no', 'no_sender'); end if;
  if (select count(*) from public.email_queue q
        where q.ws = me and q.kind = 'sender_test' and q.created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('no', 'too_many');
  end if;
  return public.email_add(me, 'sender_test', s.reply_to, '{}'::jsonb,
                          jsonb_build_object('k', 'test', 'at', extract(epoch from clock_timestamp())));
end;
$$;
revoke all on function public.email_test() from public, anon;
grant execute on function public.email_test() to authenticated;

-- ---------- the client's switch: "Email me news from my coach" ----------
-- Off until they turn it on. On is a consent record in the words they were shown; off is a withdrawal.
-- Turning it on is the person themselves coming back, so it also takes them off the coach's never-email list
-- (never off the list of addresses that do not exist).
create function public.coach_news_set(p_on boolean, p_wording text default 'client-news-1') returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  l public.coach_links;
  e text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into l from public.coach_links x
    where x.client_id = me and x.status in ('active', 'paused') order by x.accepted_at desc nulls last limit 1;
  if l.id is null then raise exception 'no_coach'; end if;
  select public.email_clean(u.email) into e from auth.users u where u.id = me;
  if e is null then raise exception 'no_email'; end if;
  perform public.email_consent_put(l.coach_id, e, 'marketing', 'app', p_wording, jsonb_build_object('link', l.id),
                                   coalesce(p_on, false));
  if coalesce(p_on, false) then
    delete from public.email_suppress s where s.ws = l.coach_id and s.email = e and s.why in ('unsub', 'complaint', 'soft');
  else
    update public.email_queue q set state = 'dropped'
      where q.state = 'queued' and q.ws = l.coach_id and q.to_email = e and q.stream = 'coach';
  end if;
  return coalesce(p_on, false);
end;
$$;
revoke all on function public.coach_news_set(boolean, text) from public, anon;
grant execute on function public.coach_news_set(boolean, text) to authenticated;

create function public.coach_news_get() returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  l public.coach_links;
  e text;
begin
  if me is null then return false; end if;
  select * into l from public.coach_links x
    where x.client_id = me and x.status in ('active', 'paused') order by x.accepted_at desc nulls last limit 1;
  if l.id is null then return false; end if;
  select public.email_clean(u.email) into e from auth.users u where u.id = me;
  return public.email_consent_state(l.coach_id, e) = 'ok';
end;
$$;
revoke all on function public.coach_news_get() from public, anon;
grant execute on function public.coach_news_get() to authenticated;

-- what the coach sees: for each of their clients, on or off, and nothing else (never the address)
create function public.coach_news_clients() returns table (link_id uuid, news boolean)
  language sql stable security definer set search_path = ''
as $$
  select l.id, public.email_consent_state(l.coach_id, u.email) = 'ok'
    from public.coach_links l
    join auth.users u on u.id = l.client_id
    where l.coach_id = auth.uid() and l.status in ('active', 'paused');
$$;
revoke all on function public.coach_news_clients() from public, anon;
grant execute on function public.coach_news_clients() to authenticated;

-- the coaching ends: the switch goes off with it
create function public.email_on_link_end() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  e text;
begin
  if new.status = 'ended' and old.status <> 'ended' and new.client_id is not null then
    select public.email_clean(u.email) into e from auth.users u where u.id = new.client_id;
    if e is not null and public.email_consent_state(new.coach_id, e) = 'ok' then
      perform public.email_consent_put(new.coach_id, e, 'marketing', 'ended', '', jsonb_build_object('link', new.id), false);
      update public.email_queue q set state = 'dropped'
        where q.state = 'queued' and q.ws = new.coach_id and q.to_email = e and q.stream = 'coach';
    end if;
  end if;
  return new;
exception when others then
  raise warning 'email_on_link_end: %', sqlerrm;
  return new;
end;
$$;
create trigger email_on_link_end after update of status on public.coach_links
  for each row execute function public.email_on_link_end();

-- ---------- what the `mail` function calls (service role only) ----------
-- the function says whether its secrets are in, and which domain the shared stream sends from
create function public.email_ready(p_on boolean, p_provider text default '', p_shared text default '') returns void
  language sql security definer set search_path = ''
as $$
  update public.email_state s
    set ready = coalesce(p_on, false), provider = left(coalesce(p_provider, ''), 20),
        shared = left(coalesce(p_shared, ''), 120), checked_at = now();
$$;

-- claim what is due, at most p_n. Claimed is sent: a row is never sent twice. A coach-stream row whose coach
-- has reached today's limit, or once the shared address has reached its own, stays for tomorrow, in order.
create function public.email_claim(p_n integer default 50)
  returns table (id bigint, ws uuid, kind text, stream text, to_email text, vars jsonb, sender jsonb, token text)
  language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  s public.email_senders;
  tk text;
  took integer := 0;
  lefts jsonb := '{}'::jsonb;
  shared_left integer;
  n integer;
  own boolean;
  mk boolean := public.email_marketing_on();
begin
  if not public.email_on() then return; end if;
  select public.email_limit('shared_all')::integer - count(*) into shared_left
    from public.email_queue q
    join public.email_senders x on x.coach_id = q.ws
    where q.stream = 'coach' and q.kind <> 'sender_test' and q.state = 'sent' and q.sent_at >= date_trunc('day', now())
      and not (x.mode = 'own' and x.domain_state = 'ok');
  for r in
    select q.* from public.email_queue q
      where q.state = 'queued' and q.send_at <= now() and q.tries < 3
      order by q.send_at, q.id limit 500 for update skip locked
  loop
    exit when took >= greatest(1, least(coalesce(p_n, 50), 200));
    s := null;
    tk := null;
    if r.ws is not null then select * into s from public.email_senders x where x.coach_id = r.ws; end if;
    if r.stream = 'coach' then
      if s.coach_id is null then
        update public.email_queue q set state = 'dropped' where q.id = r.id;
        continue;
      end if;
      if r.kind <> 'sender_test' then
        -- the owner's switch went off, or the coach was paused, after it was queued: it waits
        if s.paused_at is not null or not mk then continue; end if;
        own := s.mode = 'own' and s.domain_state = 'ok';
        n := coalesce((lefts ->> r.ws::text)::integer, public.email_left(r.ws));
        if n <= 0 or (not own and shared_left <= 0) then continue; end if;
        lefts := lefts || jsonb_build_object(r.ws::text, n - 1);
        if not own then shared_left := shared_left - 1; end if;
        insert into public.email_links (token, ws, email)
          values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), r.ws, r.to_email)
          on conflict on constraint email_links_ws_email_key do nothing;
        select l.token into tk from public.email_links l where l.ws = r.ws and l.email = r.to_email;
        update public.email_senders x set first_sent_on = current_date
          where x.coach_id = r.ws and x.first_sent_on is null;
      end if;
    end if;
    update public.email_queue q set state = 'sent', sent_at = now(), tries = q.tries + 1 where q.id = r.id;
    took := took + 1;
    id := r.id; ws := r.ws; kind := r.kind; stream := r.stream; to_email := r.to_email; vars := r.vars; token := tk;
    sender := case when s.coach_id is null then null else jsonb_build_object(
      'from_name', s.from_name, 'reply_to', case when s.reply_ok then s.reply_to end, 'biz', s.biz, 'addr', s.addr,
      'domain', case when s.mode = 'own' and s.domain_state = 'ok' then s.domain end) end;
    return next;
  end loop;
end;
$$;

-- the service took it
create function public.email_sent(p_id bigint, p_provider_id text) returns void
  language sql security definer set search_path = ''
as $$
  -- the code in a confirmation link is not kept once the email has gone
  update public.email_queue q
    set provider_id = left(p_provider_id, 120),
        vars = case when q.kind = 'reply_confirm' then q.vars - 'code' else q.vars end
    where q.id = p_id;
$$;
-- the service did not: for a passing reason, once more in ten minutes (three tries in all); else it failed
create function public.email_failed(p_id bigint, p_again boolean) returns void
  language sql security definer set search_path = ''
as $$
  update public.email_queue q
    set state = case when coalesce(p_again, false) and q.tries < 3 then 'queued' else 'failed' end,
        sent_at = null,
        send_at = case when coalesce(p_again, false) and q.tries < 3 then now() + interval '10 minutes' else q.send_at end
    where q.id = p_id and q.state = 'sent';
$$;

-- a delivery notice from the service: 'delivered', 'bounced' (p_hard says for good) or 'complained'.
-- A hard bounce puts the address on everyone's never-email list; a complaint, or three soft bounces in a row,
-- on that coach's. Too many complaints or bounces pause the coach's sending. Returns what it did.
create function public.email_event(p_provider_id text, p_what text, p_email text, p_hard boolean default false)
  returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  q public.email_queue;
  e text := public.email_clean(p_email);
  del integer;
  comp integer;
  sent integer;
  hard integer;
begin
  select * into q from public.email_queue x where x.provider_id = p_provider_id limit 1;
  e := coalesce(e, q.to_email);
  if p_what = 'delivered' then
    update public.email_queue x set delivered_at = coalesce(x.delivered_at, now()) where x.id = q.id;
    return 'delivered';
  end if;
  if p_what = 'bounced' then
    update public.email_queue x set bounced = case when coalesce(p_hard, false) then 'hard' else 'soft' end where x.id = q.id;
    if coalesce(p_hard, false) then
      perform public.email_suppress_add(null, e, 'bounce');
    elsif q.ws is not null and q.stream = 'coach' and
          (select count(*) filter (where y.bounced = 'soft') = 3 from
             (select z.bounced from public.email_queue z
                where z.ws = q.ws and z.to_email = q.to_email and z.stream = 'coach' and z.state = 'sent'
                order by z.sent_at desc limit 3) y) then
      perform public.email_suppress_add(q.ws, e, 'soft');
    end if;
    if q.ws is not null and q.stream = 'coach' then
      select count(*), count(*) filter (where y.bounced = 'hard') into sent, hard
        from (select z.bounced from public.email_queue z
                where z.ws = q.ws and z.stream = 'coach' and z.state = 'sent' and z.kind <> 'sender_test'
                order by z.sent_at desc limit 200) y;
      if hard >= 5 and hard::numeric / greatest(sent, 1) > public.email_limit('bounce') then
        update public.email_senders s set paused_at = now(), paused_why = 'bounces'
          where s.coach_id = q.ws and s.paused_at is null;
        return 'paused';
      end if;
    end if;
    return 'bounced';
  end if;
  if p_what = 'complained' then
    if q.id is null or q.ws is null then return 'unknown'; end if;
    update public.email_queue x set complained = true where x.id = q.id;
    perform public.email_suppress_add(q.ws, e, 'complaint');
    perform public.email_consent_put(q.ws, e, 'marketing', 'complaint', '', '{}'::jsonb, false);
    select count(*) filter (where y.delivered_at is not null), count(*) filter (where y.complained) into del, comp
      from (select z.delivered_at, z.complained from public.email_queue z
              where z.ws = q.ws and z.stream = 'coach' and z.state = 'sent'
              order by z.sent_at desc limit 1000) y;
    -- two at least, so one person's press does not stop a coach who has sent forty emails
    if comp >= 2 and comp::numeric / greatest(del, 1) >= public.email_limit('pause') then
      update public.email_senders s set paused_at = now(), paused_why = 'complaints'
        where s.coach_id = q.ws and s.paused_at is null;
      return 'paused';
    end if;
    return 'complained';
  end if;
  return 'unknown';
end;
$$;

-- the link in an email: who would be unsubscribed from whom
create function public.email_unsub_peek(p_token text) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'biz', coalesce(nullif(s.biz, ''), nullif(s.from_name, ''), 'this coach'),
           'done', exists (select 1 from public.email_suppress x where x.ws = l.ws and x.email = l.email))
    from public.email_links l
    left join public.email_senders s on s.coach_id = l.ws
    where l.token = p_token;
$$;

-- one press, at once, with no sign-in
create function public.email_unsub(p_token text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.email_links;
begin
  select * into l from public.email_links x where x.token = p_token;
  if l.token is null then return null; end if;
  if not exists (select 1 from public.email_suppress x where x.ws = l.ws and x.email = l.email) then
    perform public.email_consent_put(l.ws, l.email, 'marketing', 'unsub', '', '{}'::jsonb, false);
    perform public.email_suppress_add(l.ws, l.email, 'unsub');
  end if;
  return public.email_unsub_peek(p_token);
end;
$$;

-- the link a coach was sent to confirm their reply address. Good for a day
create function public.email_reply_confirm(p_code text) returns boolean
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  if char_length(coalesce(p_code, '')) <> 64 then return false; end if;
  update public.email_senders s set reply_ok = true, reply_code = null
    where s.reply_code = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
      and s.reply_asked > now() - interval '1 day';
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- a coach's own domain, as the service reports it
create function public.email_domain_put(p_coach uuid, p_domain text, p_ref text, p_state text, p_records jsonb)
  returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.email_senders (coach_id, mode, domain, domain_ref, domain_state, records, checked_at)
    values (p_coach, 'own', p_domain, p_ref, coalesce(p_state, 'none'), coalesce(p_records, '[]'::jsonb), now())
    on conflict (coach_id) do update set
      domain = excluded.domain, domain_ref = excluded.domain_ref, domain_state = excluded.domain_state,
      records = excluded.records, checked_at = now(),
      -- adding a domain chooses it (until it is checked, email still goes from the shared address);
      -- checking one again leaves the coach's choice alone
      mode = case when excluded.domain is null then 'shared'
                  when excluded.domain is distinct from public.email_senders.domain then 'own'
                  else public.email_senders.mode end,
      -- a record that went missing stops sending from that domain until it is back
      paused_at = case when excluded.domain_state = 'failed' and public.email_senders.domain_state = 'ok'
                         and public.email_senders.mode = 'own' and public.email_senders.paused_at is null then now()
                       when excluded.domain_state = 'ok' and public.email_senders.paused_why = 'dns' then null
                       else public.email_senders.paused_at end,
      paused_why = case when excluded.domain_state = 'failed' and public.email_senders.domain_state = 'ok'
                          and public.email_senders.mode = 'own' and public.email_senders.paused_at is null then 'dns'
                        when excluded.domain_state = 'ok' and public.email_senders.paused_why = 'dns' then null
                        else public.email_senders.paused_why end,
      updated_at = now();
end;
$$;
create function public.email_domain_of(p_coach uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('domain', s.domain, 'ref', s.domain_ref, 'state', s.domain_state, 'reply_ok', s.reply_ok)
    from public.email_senders s where s.coach_id = p_coach;
$$;
-- is there room for one more coach's own domain? The owner raises 'own_max' when the service's plan allows
create function public.email_domain_room() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select (select count(*) from public.email_senders s where s.domain_ref is not null) < public.email_limit('own_max');
$$;
create function public.email_domain_taken(p_domain text, p_coach uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.email_senders s where s.domain = p_domain and s.coach_id <> p_coach);
$$;
-- the service could not be asked just now: look again in its turn, not every minute
create function public.email_domain_seen(p_coach uuid) returns void
  language sql security definer set search_path = ''
as $$
  update public.email_senders s set checked_at = now() where s.coach_id = p_coach;
$$;
-- the checked domains not looked at for a week, a few at a time
create function public.email_domains_due(p_n integer default 5) returns table (coach_id uuid, domain text, ref text)
  language sql stable security definer set search_path = ''
as $$
  select s.coach_id, s.domain, s.domain_ref from public.email_senders s
    where s.domain_ref is not null and s.domain_state in ('ok', 'waiting')
      and s.checked_at < now() - case when s.domain_state = 'ok' then interval '7 days' else interval '1 hour' end
    order by s.checked_at limit greatest(1, least(coalesce(p_n, 5), 20));
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'email_ready(boolean, text, text)', 'email_claim(integer)', 'email_sent(bigint, text)',
    'email_failed(bigint, boolean)', 'email_event(text, text, text, boolean)', 'email_unsub_peek(text)',
    'email_unsub(text)', 'email_reply_confirm(text)', 'email_domain_put(uuid, text, text, text, jsonb)',
    'email_domain_of(uuid)', 'email_domains_due(integer)', 'email_domain_room()', 'email_domain_taken(text, uuid)',
    'email_domain_seen(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;

-- ---------- every minute ----------
create function public.email_tick() returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  -- what was sent more than six months ago is forgotten (the rates look at the last 1,000)
  delete from public.email_queue q where q.created_at < now() - interval '180 days';
  -- the function is called when something is due, when a domain is due a look, or once an hour so the
  -- database knows whether email is switched on
  if exists (select 1 from public.email_queue q where q.state = 'queued' and q.send_at <= now() and q.tries < 3)
     or exists (select 1 from public.email_state s where s.checked_at is null or s.checked_at < now() - interval '1 hour')
     or exists (select 1 from public.email_domains_due(1)) then
    perform public.email_kick();
  end if;
end;
$$;
revoke all on function public.email_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and to_regclass('vault.secrets') is not null then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-email', '* * * * *', 'select public.email_tick()');
  end if;
end;
$$;
