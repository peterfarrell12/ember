-- Ember Call: a video call between a coach and a lead or client, held in Ember (Peter's request of 21 December
-- 2026, "everything built today"; the research and the rules are in docs/EMBER_CALL.md).
--
-- The call itself goes straight between the two browsers (WebRTC). Nothing of the picture or the sound passes
-- through Ember or is kept. The database is only the meeting place: the two sides leave each other the short
-- messages a browser needs to find the other (the offer, the answer, the network addresses), and read them
-- once a second. A call is always one of two things that already exist:
--   a Sales call (coach_calls), which the lead joins with the key of their own call page, with no account, and
--   a time a client booked with their coach (coach_slots), which both join signed in.
--
-- The words of a call are written down only when BOTH sides have ticked that they agree, each on their own
-- screen, in the words of the version below; either can take it back during the call and it stops. Only the
-- coach's own browser records, the sound is sent once to the `call` server function, written down (Deepgram,
-- in the EU) and handed back; it is not kept anywhere. The coach reads the words, may ask Ember AI for notes,
-- and the words are kept only if the coach ticks Keep (ember_call_words); otherwise they are gone when the
-- screen closes. A client sees that words of their call were kept and can remove them.
--
-- Nobody reads these tables through the API: everything is an ember_call_* function.

create table public.ember_calls (
  id        uuid primary key default gen_random_uuid(),
  ws        uuid not null references auth.users on delete cascade,
  kind      text not null check (kind in ('sales', 'client')),
  call_id   uuid unique references public.coach_calls on delete cascade,
  slot_id   uuid unique references public.coach_slots on delete cascade,
  guest     uuid references auth.users on delete cascade,
  starts_at timestamptz not null,
  mins      integer not null,
  opened_at timestamptz not null default now(),
  ended_at  timestamptz,
  -- the last time each side asked for news: in the call while it is under 20 seconds old
  seen_h    timestamptz,
  seen_g    timestamptz,
  -- each side's yes to the words being written down: { at, v }, or null
  rec_h     jsonb,
  rec_g     jsonb,
  check ((kind = 'sales') = (call_id is not null)),
  check ((kind = 'client') = (slot_id is not null))
);
alter table public.ember_calls enable row level security;
revoke all on public.ember_calls from anon, authenticated;

create table public.ember_call_signals (
  id    bigserial primary key,
  room  uuid not null references public.ember_calls on delete cascade,
  side  text not null check (side in ('h', 'g')),
  kind  text not null check (kind in ('hello', 'offer', 'answer', 'ice', 'bye')),
  body  jsonb not null default '{}'::jsonb check (pg_column_size(body) <= 16000),
  at    timestamptz not null default now()
);
create index ember_call_signals_room on public.ember_call_signals (room, id);
alter table public.ember_call_signals enable row level security;
revoke all on public.ember_call_signals from anon, authenticated;

-- the words of a call the coach chose to keep
create table public.ember_call_words (
  id        uuid primary key default gen_random_uuid(),
  ws        uuid not null references auth.users on delete cascade,
  kind      text not null check (kind in ('sales', 'client')),
  lead_id   uuid references public.coach_leads on delete cascade,
  client_id uuid references auth.users on delete cascade,
  room      uuid references public.ember_calls on delete set null,
  call_at   timestamptz not null,
  kept_at   timestamptz not null default now(),
  kept_by   uuid references auth.users on delete set null,
  title     text not null default '' check (char_length(title) <= 80),
  words     text not null check (char_length(words) between 1 and 120000),
  rec       jsonb not null
);
create index ember_call_words_lead on public.ember_call_words (lead_id) where lead_id is not null;
create index ember_call_words_client on public.ember_call_words (ws, client_id) where client_id is not null;
alter table public.ember_call_words enable row level security;
revoke all on public.ember_call_words from anon, authenticated;

-- the version of the words each side agrees to; change the words in callroom.js, change this
create function public.ember_call_rec_v() returns text
  language sql immutable set search_path = ''
as $$ select 'call-rec-1'::text $$;
grant execute on function public.ember_call_rec_v() to anon, authenticated;

-- which side the caller is on: 'h' the coach (or a setter or closer who may see the lead), 'g' the lead with
-- the key of their own call or the client signed in, null nobody
create function public.ember_call_side(r public.ember_calls, p_key text) returns text
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
begin
  if r.id is null then return null; end if;
  if r.kind = 'client' then
    if me is not null and me = r.ws then return 'h'; end if;
    if me is not null and me = r.guest then return 'g'; end if;
    return null;
  end if;
  if me is not null then
    select x.* into l from public.coach_leads x
      join public.coach_calls c on c.lead_id = x.id where c.id = r.call_id;
    if l.id is not null and public.sales_sees(l) then return 'h'; end if;
  end if;
  if coalesce(p_key, '') <> '' and public.sales_pub_live() and public.sales_call_by_key(p_key) = r.call_id then
    return 'g';
  end if;
  return null;
end;
$$;
revoke all on function public.ember_call_side(public.ember_calls, text) from public, anon, authenticated;

-- what one side is told about the call: never the other's surname, email or anything else
create function public.ember_call_view(r public.ember_calls, s text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  other text;
  me_name text;
  coach text := coalesce((select g.name from public.coach_pages g where g.coach_id = r.ws), '');
begin
  if r.kind = 'sales' then
    select l.first into other from public.coach_leads l join public.coach_calls c on c.lead_id = l.id where c.id = r.call_id;
    if s = 'g' then me_name := other; other := coalesce(nullif(coach, ''), 'Your coach'); end if;
  else
    select case when s = 'h' then split_part(btrim(k.client_name), ' ', 1) else k.coach_name end,
           case when s = 'h' then k.coach_name else split_part(btrim(k.client_name), ' ', 1) end
      into other, me_name
      from public.coach_slots t join public.coach_links k on k.id = t.link_id where t.id = r.slot_id;
  end if;
  return jsonb_build_object(
    'id', r.id, 'side', s, 'kind', r.kind, 'at', r.starts_at, 'mins', r.mins,
    'other', coalesce(nullif(btrim(other), ''), case when s = 'h' then 'Them' else 'Your coach' end),
    'me', coalesce(me_name, ''),
    'here', jsonb_build_object(
      'h', coalesce(r.seen_h > now() - interval '20 seconds', false),
      'g', coalesce(r.seen_g > now() - interval '20 seconds', false)),
    'rec', jsonb_build_object('h', r.rec_h is not null and r.rec_h ->> 'v' = public.ember_call_rec_v(),
                              'g', r.rec_g is not null and r.rec_g ->> 'v' = public.ember_call_rec_v()),
    'v', public.ember_call_rec_v(),
    'ended', r.ended_at is not null);
end;
$$;
revoke all on function public.ember_call_view(public.ember_calls, text) from public, anon, authenticated;

-- Open the room of a call, made the first time either side asks. A Sales call is opened by the team with its
-- id, or by the lead with their key (p_ref null). A client's booked time by the coach or the client, signed in.
-- Open from half an hour before the start until an hour after it was due to end.
create function public.ember_call_open(p_kind text, p_ref uuid, p_key text default null) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.coach_calls;
  t public.coach_slots;
  k public.coach_links;
  l public.coach_leads;
  r public.ember_calls;
  s text;
  at_ timestamptz;
  mins_ integer;
begin
  if p_kind = 'sales' then
    if p_ref is not null then
      select * into c from public.coach_calls x where x.id = p_ref;
      select * into l from public.coach_leads x where x.id = c.lead_id;
      if c.id is null or l.id is null or me is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
    else
      if not public.sales_pub_live() then raise exception 'off'; end if;
      select * into c from public.coach_calls x where x.id = public.sales_call_by_key(p_key);
      if c.id is null then raise exception 'not_found'; end if;
    end if;
    if c.cancelled_at is not null then raise exception 'cancelled'; end if;
    at_ := c.starts_at; mins_ := c.mins;
  elsif p_kind = 'client' then
    select * into t from public.coach_slots x where x.id = p_ref;
    select * into k from public.coach_links x where x.id = t.link_id;
    if t.id is null or k.id is null or me is null or me not in (k.coach_id, k.client_id) then raise exception 'not_found'; end if;
    if k.coach_id = k.client_id then raise exception 'not_found'; end if;
    if k.status <> 'active' then raise exception 'not_active'; end if;
    at_ := t.starts_at; mins_ := t.mins;
  else
    raise exception 'bad_kind';
  end if;
  if now() < at_ - interval '30 minutes' then raise exception 'too_early'; end if;
  if now() > at_ + make_interval(mins => mins_ + 60) then raise exception 'over'; end if;

  if p_kind = 'sales' then
    insert into public.ember_calls (ws, kind, call_id, starts_at, mins)
      values (c.ws, 'sales', c.id, at_, mins_)
      on conflict (call_id) do update set starts_at = excluded.starts_at, mins = excluded.mins
      returning * into r;
  else
    insert into public.ember_calls (ws, kind, slot_id, guest, starts_at, mins)
      values (k.coach_id, 'client', t.id, k.client_id, at_, mins_)
      on conflict (slot_id) do update set starts_at = excluded.starts_at, mins = excluded.mins
      returning * into r;
  end if;
  s := public.ember_call_side(r, p_key);
  if s is null then raise exception 'not_found'; end if;
  -- the coach opening it again after ending it opens it again
  if s = 'h' and r.ended_at is not null then
    update public.ember_calls set ended_at = null, rec_h = null, rec_g = null where id = r.id returning * into r;
  end if;
  return public.ember_call_view(r, s);
end;
$$;
revoke all on function public.ember_call_open(text, uuid, text) from public;
grant execute on function public.ember_call_open(text, uuid, text) to anon, authenticated;

-- Once a second from each side: the news since p_after from the other side, and where things stand. Asking is
-- also how a side says it is still there.
create function public.ember_call_take(p_id uuid, p_key text, p_after bigint) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.ember_calls;
  s text;
begin
  select * into r from public.ember_calls x where x.id = p_id;
  s := public.ember_call_side(r, p_key);
  if s is null then raise exception 'not_found'; end if;
  if s = 'h' then update public.ember_calls set seen_h = now() where id = r.id returning * into r;
  else update public.ember_calls set seen_g = now() where id = r.id returning * into r; end if;
  return public.ember_call_view(r, s) || jsonb_build_object('sig', coalesce((
    select jsonb_agg(jsonb_build_object('id', g.id, 'kind', g.kind, 'body', g.body) order by g.id)
      from (select * from public.ember_call_signals x
             where x.room = r.id and x.side <> s and x.id > coalesce(p_after, 0)
             order by x.id limit 200) g), '[]'::jsonb));
end;
$$;
revoke all on function public.ember_call_take(uuid, text, bigint) from public;
grant execute on function public.ember_call_take(uuid, text, bigint) to anon, authenticated;

-- One message for the other side's browser. 800 a call at most.
create function public.ember_call_send(p_id uuid, p_key text, p_kind text, p_body jsonb) returns bigint
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.ember_calls;
  s text;
  n bigint;
begin
  select * into r from public.ember_calls x where x.id = p_id;
  s := public.ember_call_side(r, p_key);
  if s is null then raise exception 'not_found'; end if;
  if r.ended_at is not null then raise exception 'ended'; end if;
  if p_kind not in ('hello', 'offer', 'answer', 'ice', 'bye') then raise exception 'bad_kind'; end if;
  if (select count(*) from public.ember_call_signals x where x.room = r.id) >= 800 then raise exception 'too_many'; end if;
  insert into public.ember_call_signals (room, side, kind, body)
    values (r.id, s, p_kind, coalesce(p_body, '{}'::jsonb)) returning id into n;
  -- sending is also being there
  if s = 'h' then update public.ember_calls set seen_h = now() where id = r.id;
  else update public.ember_calls set seen_g = now() where id = r.id; end if;
  return n;
end;
$$;
revoke all on function public.ember_call_send(uuid, text, text, jsonb) from public;
grant execute on function public.ember_call_send(uuid, text, text, jsonb) to anon, authenticated;

-- A side's yes (or no) to the words being written down, in the words of version p_v.
create function public.ember_call_consent(p_id uuid, p_key text, p_yes boolean, p_v text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.ember_calls;
  s text;
  yes jsonb;
begin
  select * into r from public.ember_calls x where x.id = p_id;
  s := public.ember_call_side(r, p_key);
  if s is null then raise exception 'not_found'; end if;
  if p_yes and coalesce(p_v, '') <> public.ember_call_rec_v() then raise exception 'old_words'; end if;
  if p_yes and r.ended_at is not null then raise exception 'ended'; end if;
  yes := case when p_yes then jsonb_build_object('at', now(), 'v', p_v) else null end;
  if s = 'h' then update public.ember_calls set rec_h = yes where id = r.id returning * into r;
  else update public.ember_calls set rec_g = yes where id = r.id returning * into r; end if;
  return public.ember_call_view(r, s);
end;
$$;
revoke all on function public.ember_call_consent(uuid, text, boolean, text) from public;
grant execute on function public.ember_call_consent(uuid, text, boolean, text) to anon, authenticated;

-- Leaving. The coach's leaving ends the call; the other side's says goodbye and can come back.
create function public.ember_call_leave(p_id uuid, p_key text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.ember_calls;
  s text;
begin
  select * into r from public.ember_calls x where x.id = p_id;
  s := public.ember_call_side(r, p_key);
  if s is null then raise exception 'not_found'; end if;
  insert into public.ember_call_signals (room, side, kind) values (r.id, s, 'bye');
  if s = 'h' then
    update public.ember_calls set ended_at = now(), seen_h = null where id = r.id;
  else
    update public.ember_calls set seen_g = null where id = r.id;
  end if;
end;
$$;
revoke all on function public.ember_call_leave(uuid, text) from public;
grant execute on function public.ember_call_leave(uuid, text) to anon, authenticated;

-- The coach keeps the words of a call, only where both sides said yes in the current words.
create function public.ember_call_keep(p_id uuid, p_words text, p_title text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  r public.ember_calls;
  lead_ uuid;
  id_ uuid;
begin
  select * into r from public.ember_calls x where x.id = p_id;
  if public.ember_call_side(r, null) is distinct from 'h' then raise exception 'not_found'; end if;
  if r.rec_h is null or r.rec_g is null then raise exception 'no_consent'; end if;
  if char_length(btrim(coalesce(p_words, ''))) = 0 then raise exception 'empty'; end if;
  if r.kind = 'sales' then select c.lead_id into lead_ from public.coach_calls c where c.id = r.call_id; end if;
  insert into public.ember_call_words (ws, kind, lead_id, client_id, room, call_at, kept_by, title, words, rec)
    values (r.ws, r.kind, lead_, r.guest, r.id, r.starts_at, (select auth.uid()),
            left(btrim(coalesce(p_title, '')), 80), left(p_words, 120000),
            jsonb_build_object('h', r.rec_h, 'g', r.rec_g))
    returning id into id_;
  return id_;
end;
$$;
revoke all on function public.ember_call_keep(uuid, text, text) from public, anon;
grant execute on function public.ember_call_keep(uuid, text, text) to authenticated;

-- The words kept: for one lead (the team who may see them), for one client (their coach), or the client's own
-- (p_lead and p_client both null: the calls of theirs whose words a coach kept).
create function public.ember_call_words_list(p_lead uuid, p_client uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  l public.coach_leads;
begin
  if me is null then raise exception 'not_found'; end if;
  if p_lead is not null then
    select * into l from public.coach_leads x where x.id = p_lead;
    if l.id is null or not public.sales_sees(l) then raise exception 'not_found'; end if;
    return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'at', w.call_at, 'title', w.title, 'words', w.words,
      'kept', w.kept_at) order by w.call_at desc) from public.ember_call_words w where w.lead_id = p_lead), '[]'::jsonb);
  end if;
  if p_client is not null then
    return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'at', w.call_at, 'title', w.title, 'words', w.words,
      'kept', w.kept_at) order by w.call_at desc) from public.ember_call_words w
      where w.ws = me and w.client_id = p_client and w.kind = 'client'), '[]'::jsonb);
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'at', w.call_at, 'title', w.title, 'words', w.words,
    'kept', w.kept_at) order by w.call_at desc) from public.ember_call_words w where w.client_id = me), '[]'::jsonb);
end;
$$;
revoke all on function public.ember_call_words_list(uuid, uuid) from public, anon;
grant execute on function public.ember_call_words_list(uuid, uuid) to authenticated;

-- Removing kept words: the coach whose call it was (or the team who may see the lead), or the client it was with.
create function public.ember_call_words_drop(p_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  w public.ember_call_words;
  l public.coach_leads;
begin
  select * into w from public.ember_call_words x where x.id = p_id;
  if w.id is null or me is null then raise exception 'not_found'; end if;
  if w.lead_id is not null then select * into l from public.coach_leads x where x.id = w.lead_id; end if;
  if not coalesce(me = w.ws or me = w.client_id or (l.id is not null and public.sales_sees(l)), false) then
    raise exception 'not_found';
  end if;
  delete from public.ember_call_words where id = w.id;
end;
$$;
revoke all on function public.ember_call_words_drop(uuid) from public, anon;
grant execute on function public.ember_call_words_drop(uuid) to authenticated;

-- Messages between browsers are needed only while a call is on: gone after six hours.
create function public.ember_call_tidy() returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.ember_call_signals where at < now() - interval '6 hours';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.ember_call_tidy() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ember-call-tidy', '17 * * * *', 'select public.ember_call_tidy()');
  end if;
end;
$$;
