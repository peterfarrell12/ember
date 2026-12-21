-- Sales, rebuilt: round 4, the Instagram inbox behind a switch (owner's approval, 17 December 2026, decision 2 of
-- "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp: "start now, behind a switch, with
-- Cillian as tester"). One Meta app, shared with Marketing; the permissions instagram_business_basic and
-- instagram_business_manage_messages.
--
-- The rules:
--   - Off for everyone until the owner says. ember_settings ig_inbox is 'off', 'testers' or 'on' and starts on
--     'testers'; only an account in ig_testers (added by the owner in SQL) is offered it while it is 'testers'. And
--     nothing works until the Meta app's secrets are set (the instagram function answers ig_off without them).
--   - The token is kept in ig_links, which nobody reads through the API: only the instagram function does.
--   - A message is kept as text, newest 200 a conversation; disconnecting removes the link, every conversation and
--     every message (the lead's timeline keeps what was copied into it, as the coach's own record).
--   - A conversation is joined to a lead by the coach (Add to Sales, or Join to an existing lead), or by itself when
--     the sender's Instagram name is already a lead's. Once joined, each message is also a line on the lead's
--     timeline (kind talk, ch ig), so reply times and How they read count it.
--   - Ember sends nothing by itself: a reply goes only when the coach presses Send, and only inside Instagram's
--     24 hours since the lead's last message (ig_send_claim refuses outside it).

insert into public.ember_settings (key, value) values ('ig_inbox', '"testers"'::jsonb) on conflict (key) do nothing;

create table public.ig_testers (
  user_id  uuid primary key references auth.users on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.ig_testers enable row level security;
revoke all on public.ig_testers from anon, authenticated;

create table public.ig_links (
  ws          uuid primary key references auth.users on delete cascade,
  ig_id       text not null unique check (ig_id ~ '^[0-9]{3,30}$'),
  username    text not null default '' check (char_length(username) <= 40),
  token       text not null check (char_length(token) <= 600),
  expires_at  timestamptz not null,
  connected_at timestamptz not null default now()
);
alter table public.ig_links enable row level security;
revoke all on public.ig_links from anon, authenticated;

create table public.ig_states (
  state      text primary key check (char_length(state) between 16 and 64),
  ws         uuid not null references auth.users on delete cascade,
  back       text not null check (char_length(back) <= 200),
  created_at timestamptz not null default now()
);
alter table public.ig_states enable row level security;
revoke all on public.ig_states from anon, authenticated;

create table public.ig_threads (
  id         uuid primary key default gen_random_uuid(),
  ws         uuid not null references auth.users on delete cascade,
  other_id   text not null check (other_id ~ '^[0-9]{3,30}$'),
  username   text not null default '' check (char_length(username) <= 40),
  name       text not null default '' check (char_length(name) <= 80),
  lead_id    uuid references public.coach_leads on delete set null,
  last_in_at timestamptz,
  last_at    timestamptz not null default now(),
  last_line  text not null default '' check (char_length(last_line) <= 140),
  last_dir   text not null default 'them' check (last_dir in ('us', 'them')),
  unread     int not null default 0,
  unique (ws, other_id)
);
create index ig_threads_ws on public.ig_threads (ws, last_at desc);
alter table public.ig_threads enable row level security;
revoke all on public.ig_threads from anon, authenticated;

create table public.ig_messages (
  id        bigint generated always as identity primary key,
  thread_id uuid not null references public.ig_threads on delete cascade,
  mid       text not null unique check (char_length(mid) <= 300),
  dir       text not null check (dir in ('us', 'them')),
  t         text not null check (char_length(t) <= 2000),
  at        timestamptz not null default now(),
  by        uuid
);
create index ig_messages_thread on public.ig_messages (thread_id, at);
alter table public.ig_messages enable row level security;
revoke all on public.ig_messages from anon, authenticated;

/* Is the inbox offered to this person: the owner's switch, and the testers list while it says so. */
create function public.ig_offered(p_user uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select case coalesce((select e.value #>> '{}' from public.ember_settings e where e.key = 'ig_inbox'), 'off')
           when 'on' then true
           when 'testers' then exists (select 1 from public.ig_testers t where t.user_id = p_user)
           else false end;
$$;
revoke all on function public.ig_offered(uuid) from public, anon, authenticated;

/* The coach's own view of it: offered, connected and as whom. Owner of the workspace only. */
create function public.ig_state() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'offered', public.ig_offered((select auth.uid())),
    'connected', l.ws is not null,
    'username', coalesce(l.username, ''),
    'since', l.connected_at,
    'unread', coalesce((select sum(t.unread) from public.ig_threads t where t.ws = (select auth.uid())), 0))
  from (select 1) one left join public.ig_links l on l.ws = (select auth.uid());
$$;
revoke all on function public.ig_state() from public, anon;
grant execute on function public.ig_state() to authenticated;

/* The conversations, newest first, with whether a reply can still go (Instagram's 24 hours). */
create function public.ig_threads_list() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'username', t.username, 'name', t.name, 'lead', t.lead_id,
           'last_at', t.last_at, 'last_line', t.last_line, 'last_dir', t.last_dir, 'unread', t.unread,
           'open_until', t.last_in_at + interval '24 hours') order by t.last_at desc), '[]'::jsonb)
    from (select * from public.ig_threads x where x.ws = (select auth.uid())
           and public.ig_offered((select auth.uid())) order by x.last_at desc limit 200) t;
$$;
revoke all on function public.ig_threads_list() from public, anon;
grant execute on function public.ig_threads_list() to authenticated;

/* One conversation's messages, oldest first; reading it marks it read. */
create function public.ig_thread_read(p_thread uuid) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  t public.ig_threads;
begin
  select * into t from public.ig_threads x where x.id = p_thread and x.ws = (select auth.uid());
  if t.id is null or not public.ig_offered(t.ws) then raise exception 'not_found'; end if;
  update public.ig_threads set unread = 0 where id = t.id;
  return jsonb_build_object(
    'id', t.id, 'username', t.username, 'name', t.name, 'lead', t.lead_id,
    'open_until', t.last_in_at + interval '24 hours',
    'messages', coalesce((select jsonb_agg(jsonb_build_object('dir', m.dir, 't', m.t, 'at', m.at) order by m.at)
                            from (select * from public.ig_messages m where m.thread_id = t.id
                                   order by m.at desc limit 200) m), '[]'::jsonb));
end;
$$;
revoke all on function public.ig_thread_read(uuid) from public, anon;
grant execute on function public.ig_thread_read(uuid) to authenticated;

/* A message on a joined conversation goes on the lead's timeline too, as the team's composer would write it. */
create function public.ig_to_timeline(p_thread uuid, p_dir text, p_t text, p_at timestamptz, p_by uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
  to_stage text;
begin
  select c.* into l from public.ig_threads t join public.coach_leads c on c.id = t.lead_id where t.id = p_thread for update of c;
  if l.id is null then return; end if;
  insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
    values (l.id, l.ws, p_by, 'talk', jsonb_build_object('t', left(p_t, 4000), 'ch', 'ig', 'dir', p_dir, 'paste', false), p_at);
  update public.coach_leads
     set last_at = greatest(coalesce(last_at, p_at), p_at),
         last_line = case when last_at is null or p_at >= last_at then left(p_t, 140) else last_line end,
         last_dir = case when last_at is null or p_at >= last_at then p_dir else last_dir end,
         first_touch = case when p_dir = 'us' then least(coalesce(first_touch, p_at), p_at) else first_touch end
   where id = l.id;
  if p_dir = 'us' and l.kind = 'new' then
    to_stage := public.sales_stage_of(l.ws, 'working');
    update public.coach_leads set stage = to_stage, kind = 'working', stage_at = now() where id = l.id;
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (l.id, l.ws, null, 'stage', jsonb_build_object('from', l.stage, 'to', to_stage, 'fk', 'new', 'tk', 'working'));
  end if;
end;
$$;
revoke all on function public.ig_to_timeline(uuid, text, text, timestamptz, uuid) from public, anon, authenticated;

/* Join a conversation to a lead: an existing one of the workspace, or a new one made from it (p_lead null). The
   messages so far go on the lead's timeline once, oldest first. */
create function public.ig_thread_lead(p_thread uuid, p_lead uuid, p_first text default '', p_last text default '')
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  t public.ig_threads;
  lid uuid := p_lead;
  first_ text := left(btrim(coalesce(p_first, '')), 40);
  m record;
begin
  select * into t from public.ig_threads x where x.id = p_thread and x.ws = (select auth.uid()) for update;
  if t.id is null or not public.ig_offered(t.ws) then raise exception 'not_found'; end if;
  if t.lead_id is not null then raise exception 'joined'; end if;
  if lid is not null then
    if not exists (select 1 from public.coach_leads l where l.id = lid and l.ws = t.ws) then raise exception 'not_found'; end if;
    update public.coach_leads set ig = t.username where id = lid and ig = '' and t.username <> '';
  else
    if first_ = '' then first_ := left(coalesce(nullif(split_part(t.name, ' ', 1), ''), t.username), 40); end if;
    if first_ = '' then raise exception 'no_name'; end if;
    lid := public.sales_same(t.ws, '', '', t.username);
    if lid is null then
      insert into public.coach_leads (ws, first, last, ig, src, stage, kind)
        values (t.ws, first_, left(btrim(coalesce(p_last, '')), 40), t.username, 'ig',
                public.sales_stage_of(t.ws, 'new'), 'new')
        returning id into lid;
      insert into public.coach_lead_events (lead_id, ws, by, kind, body)
        values (lid, t.ws, (select auth.uid()), 'created', jsonb_build_object('how', 'ig', 'src', 'ig'));
    end if;
  end if;
  update public.ig_threads set lead_id = lid where id = t.id;
  for m in select * from public.ig_messages x where x.thread_id = t.id order by x.at loop
    perform public.ig_to_timeline(t.id, m.dir, m.t, m.at, m."by");
  end loop;
  return lid;
end;
$$;
revoke all on function public.ig_thread_lead(uuid, uuid, text, text) from public, anon;
grant execute on function public.ig_thread_lead(uuid, uuid, text, text) to authenticated;

/* ---------- the instagram function's own (service role only) ---------- */

/* A message in or out, from Instagram's notice. Twice is once (by mid). Answers the thread and whether it is new. */
create function public.ig_message_in(p_ig_id text, p_other text, p_mid text, p_dir text, p_t text, p_at timestamptz)
  returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  ws_ uuid;
  t public.ig_threads;
  fresh boolean := false;
  at_ timestamptz := least(coalesce(p_at, now()), now());
  txt text := left(btrim(coalesce(p_t, '')), 2000);
begin
  select l.ws into ws_ from public.ig_links l where l.ig_id = p_ig_id;
  if ws_ is null or not public.ig_offered(ws_) then return jsonb_build_object('skip', 'no_link'); end if;
  if p_other !~ '^[0-9]{3,30}$' or p_dir not in ('us', 'them') then return jsonb_build_object('skip', 'bad'); end if;
  if txt = '' then txt := '(A message Ember cannot show: open Instagram to see it)'; end if;
  if exists (select 1 from public.ig_messages m where m.mid = left(p_mid, 300)) then
    return jsonb_build_object('skip', 'seen');
  end if;
  insert into public.ig_threads (ws, other_id) values (ws_, p_other) on conflict (ws, other_id) do nothing returning * into t;
  if t.id is not null then fresh := true; else
    select * into t from public.ig_threads x where x.ws = ws_ and x.other_id = p_other for update;
  end if;
  insert into public.ig_messages (thread_id, mid, dir, t, at) values (t.id, left(p_mid, 300), p_dir, txt, at_);
  update public.ig_threads
     set last_at = greatest(last_at, at_),
         last_line = case when at_ >= last_at or fresh then left(txt, 140) else last_line end,
         last_dir = case when at_ >= last_at or fresh then p_dir else last_dir end,
         last_in_at = case when p_dir = 'them' then greatest(coalesce(last_in_at, at_), at_) else last_in_at end,
         unread = case when p_dir = 'them' then unread + 1 else unread end
   where id = t.id;
  -- the newest 200 are kept
  delete from public.ig_messages m where m.thread_id = t.id and m.id not in
    (select x.id from public.ig_messages x where x.thread_id = t.id order by x.at desc limit 200);
  perform public.ig_to_timeline(t.id, p_dir, txt, at_, null);
  return jsonb_build_object('thread', t.id, 'ws', ws_, 'fresh', fresh, 'named', t.username <> '');
end;
$$;
revoke all on function public.ig_message_in(text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ig_message_in(text, text, text, text, text, timestamptz) to service_role;

/* The sender's Instagram name, once looked up; a lead with that name is joined to the conversation by itself. */
create function public.ig_thread_name(p_thread uuid, p_username text, p_name text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  t public.ig_threads;
  u text := lower(left(regexp_replace(coalesce(p_username, ''), '[^A-Za-z0-9._]', '', 'g'), 40));
  lid uuid;
begin
  update public.ig_threads set username = u, name = left(btrim(coalesce(p_name, '')), 80)
   where id = p_thread returning * into t;
  if t.id is null or t.lead_id is not null or u = '' then return; end if;
  lid := public.sales_same(t.ws, '', '', u);
  if lid is null then return; end if;
  update public.ig_threads set lead_id = lid where id = t.id;
  perform public.ig_to_timeline(t.id, m.dir, m.t, m.at, m."by")
     from (select * from public.ig_messages x where x.thread_id = t.id order by x.at) m;
end;
$$;
revoke all on function public.ig_thread_name(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ig_thread_name(uuid, text, text) to service_role;

/* Before a reply goes: the coach's own conversation, inside the 24 hours. Answers what the function needs. */
create function public.ig_send_claim(p_ws uuid, p_thread uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  t public.ig_threads;
  l public.ig_links;
begin
  select * into t from public.ig_threads x where x.id = p_thread and x.ws = p_ws;
  if t.id is null or not public.ig_offered(p_ws) then return jsonb_build_object('error', 'not_found'); end if;
  select * into l from public.ig_links x where x.ws = p_ws;
  if l.ws is null then return jsonb_build_object('error', 'not_connected'); end if;
  if t.last_in_at is null or t.last_in_at < now() - interval '24 hours' then
    return jsonb_build_object('error', 'window_shut');
  end if;
  return jsonb_build_object('other', t.other_id, 'token', l.token, 'expires_at', l.expires_at,
    'ig_id', l.ig_id, 'username', l.username);
end;
$$;
revoke all on function public.ig_send_claim(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ig_send_claim(uuid, uuid) to service_role;

/* A reply that went: kept, and on the lead's timeline as the coach's. */
create function public.ig_sent(p_ws uuid, p_thread uuid, p_mid text, p_t text, p_by uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  txt text := left(btrim(coalesce(p_t, '')), 2000);
begin
  if not exists (select 1 from public.ig_threads x where x.id = p_thread and x.ws = p_ws) then raise exception 'not_found'; end if;
  insert into public.ig_messages (thread_id, mid, dir, t, by) values (p_thread, left(p_mid, 300), 'us', txt, p_by)
    on conflict (mid) do nothing;
  if not found then return; end if;
  update public.ig_threads set last_at = now(), last_line = left(txt, 140), last_dir = 'us', unread = 0 where id = p_thread;
  perform public.ig_to_timeline(p_thread, 'us', txt, now(), p_by);
end;
$$;
revoke all on function public.ig_sent(uuid, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.ig_sent(uuid, uuid, text, text, uuid) to service_role;

/* Connecting, and the token kept fresh. A different Instagram account replaces the conversations of the last. */
create function public.ig_link_put(p_ws uuid, p_ig_id text, p_username text, p_token text, p_expires timestamptz)
  returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ig_offered(p_ws) then raise exception 'not_offered'; end if;
  delete from public.ig_threads t where t.ws = p_ws
     and exists (select 1 from public.ig_links l where l.ws = p_ws and l.ig_id <> p_ig_id);
  insert into public.ig_links (ws, ig_id, username, token, expires_at)
    values (p_ws, p_ig_id, lower(left(coalesce(p_username, ''), 40)), p_token, p_expires)
    on conflict (ws) do update set ig_id = excluded.ig_id, username = excluded.username, token = excluded.token,
       expires_at = excluded.expires_at,
       connected_at = case when public.ig_links.ig_id = excluded.ig_id then public.ig_links.connected_at else now() end;
end;
$$;
revoke all on function public.ig_link_put(uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ig_link_put(uuid, text, text, text, timestamptz) to service_role;

/* Disconnecting: the link, every conversation and every message go. The lead's timeline keeps its lines. */
create function public.ig_disconnect() returns void
  language sql security definer set search_path = ''
as $$
  delete from public.ig_threads where ws = (select auth.uid());
  delete from public.ig_links where ws = (select auth.uid());
$$;
revoke all on function public.ig_disconnect() from public, anon;
grant execute on function public.ig_disconnect() to authenticated;

/* For the function: whether the inbox is offered to this coach, and their token to name a sender with. */
create function public.ig_state_for(p_ws uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('offered', public.ig_offered(p_ws));
$$;
revoke all on function public.ig_state_for(uuid) from public, anon, authenticated;
grant execute on function public.ig_state_for(uuid) to service_role;

create function public.ig_link_token(p_ws uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('token', l.token) from public.ig_links l where l.ws = p_ws;
$$;
revoke all on function public.ig_link_token(uuid) from public, anon, authenticated;
grant execute on function public.ig_link_token(uuid) to service_role;
