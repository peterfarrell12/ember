-- Instagram comments beside the Instagram inbox (Peter's word, 21 December 2026, "want everything built"; the part
-- round 4 of "Sales, rebuilt" left out). Behind the same switch as the messages: ember_settings ig_inbox and
-- ig_testers, through ig_offered. It needs one permission more, instagram_business_manage_comments, so an account
-- connected before this has to connect again (ig_links.comments says whether comments were allowed).
--
-- The rules:
--   - Nobody reads ig_comments through the API: everything is an ig_* function.
--   - A comment is kept as text, once, the newest 300 a workspace; the coach's own are never kept. Disconnecting, or
--     connecting another Instagram account, removes them all.
--   - Ember answers nothing by itself: a reply goes only when the coach presses Send. On the post it is public and
--     goes once from here; as a private message it goes once a comment and only within seven days of it, which are
--     Instagram's own rules (ig_comment_claim refuses anything else).
--   - A private reply opens, or joins, the conversation in ig_threads, where the usual 24 hours then hold.
--   - Someone who comments and is already a lead by their Instagram name is joined to them, and the comment is a note
--     on their page. It is a note and not a message, so it never counts as them answering, or as waiting on the coach.
--     Anyone else becomes a lead only by Add to Sales.

alter table public.ig_links add column comments boolean not null default false;

create table public.ig_comments (
  id         uuid primary key default gen_random_uuid(),
  ws         uuid not null references public.ig_links on delete cascade,
  cid        text not null check (cid ~ '^[0-9_]{3,60}$'),
  other_id   text not null default '' check (other_id = '' or other_id ~ '^[0-9]{3,30}$'),
  username   text not null default '' check (char_length(username) <= 40),
  t          text not null check (char_length(t) <= 2200),
  at         timestamptz not null default now(),
  media_id   text not null default '' check (char_length(media_id) <= 60),
  post       text not null default '' check (char_length(post) <= 140),
  link       text not null default '' check (link = '' or link like 'https://www.instagram.com/%'),
  lead_id    uuid references public.coach_leads on delete set null,
  seen       boolean not null default false,
  pub_t      text not null default '' check (char_length(pub_t) <= 1000),
  pub_claim  timestamptz,
  priv_t     text not null default '' check (char_length(priv_t) <= 1000),
  priv_claim timestamptz,
  unique (ws, cid)
);
create index ig_comments_ws on public.ig_comments (ws, at desc);
alter table public.ig_comments enable row level security;
revoke all on public.ig_comments from anon, authenticated;

/* Another Instagram account in place of the last: its comments go, as its conversations do, and whether comments are
   allowed is asked again. */
create function public.ig_comments_clear() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.ig_id <> old.ig_id then
    delete from public.ig_comments c where c.ws = new.ws;
    new.comments := false;
  end if;
  return new;
end;
$$;
revoke all on function public.ig_comments_clear() from public, anon, authenticated;
create trigger ig_comments_clear before update on public.ig_links
  for each row execute function public.ig_comments_clear();

/* The coach's own view, now with comments: whether they were allowed, and how many are new. */
create or replace function public.ig_state() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'offered', public.ig_offered((select auth.uid())),
    'connected', l.ws is not null,
    'username', coalesce(l.username, ''),
    'since', l.connected_at,
    'comments', coalesce(l.comments, false),
    'unread', coalesce((select sum(t.unread) from public.ig_threads t where t.ws = (select auth.uid())), 0),
    'comments_new', (select count(*) from public.ig_comments c where c.ws = (select auth.uid()) and not c.seen))
  from (select 1) one left join public.ig_links l on l.ws = (select auth.uid());
$$;
revoke all on function public.ig_state() from public, anon;
grant execute on function public.ig_state() to authenticated;

/* The comments, newest first, each with what was answered and until when a private message can go. Reading the list
   marks them seen; "new" in the answer is as they stood before. */
create function public.ig_comments_list() returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  res jsonb;
begin
  if me is null or not public.ig_offered(me) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'username', c.username, 't', c.t, 'at', c.at, 'post', c.post, 'link', c.link, 'lead', c.lead_id,
           'new', not c.seen, 'pub', c.pub_t, 'priv', c.priv_t,
           'dm_until', c.at + interval '7 days') order by c.at desc), '[]'::jsonb)
    into res from public.ig_comments c where c.ws = me;
  update public.ig_comments set seen = true where ws = me and not seen;
  return res;
end;
$$;
revoke all on function public.ig_comments_list() from public, anon;
grant execute on function public.ig_comments_list() to authenticated;

/* A line on a lead's page: a comment of theirs, or the coach's answer under it. A note, so no reply time reads it. */
create function public.ig_comment_note(p_lead uuid, p_t text, p_at timestamptz, p_by uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_leads;
begin
  update public.coach_leads set last_at = greatest(coalesce(last_at, p_at), p_at) where id = p_lead returning * into l;
  if l.id is null then return; end if;
  insert into public.coach_lead_events (lead_id, ws, by, kind, body, at)
    values (l.id, l.ws, p_by, 'note', jsonb_build_object('t', left(p_t, 2000), 'ch', 'ig'), p_at);
end;
$$;
revoke all on function public.ig_comment_note(uuid, text, timestamptz, uuid) from public, anon, authenticated;

/* Join everything one person commented to their lead, oldest first, each on the lead's page once. */
create function public.ig_comments_join(p_ws uuid, p_username text, p_lead uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.ig_comments;
begin
  for c in select * from public.ig_comments x
            where x.ws = p_ws and x.username = p_username and p_username <> '' and x.lead_id is null
            order by x.at for update loop
    update public.ig_comments set lead_id = p_lead where id = c.id;
    perform public.ig_comment_note(p_lead, 'Commented on Instagram: ' || c.t, c.at, null);
    if c.pub_t <> '' then
      perform public.ig_comment_note(p_lead, 'Answered under their comment: ' || c.pub_t, coalesce(c.pub_claim, c.at), p_ws);
    end if;
  end loop;
end;
$$;
revoke all on function public.ig_comments_join(uuid, text, uuid) from public, anon, authenticated;

/* Add to Sales from a comment: the lead already there by that Instagram name, or a new one. */
create function public.ig_comment_lead(p_comment uuid) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.ig_comments;
  t public.ig_threads;
  lid uuid;
begin
  select * into c from public.ig_comments x where x.id = p_comment and x.ws = (select auth.uid()) for update;
  if c.id is null or not public.ig_offered(c.ws) then raise exception 'not_found'; end if;
  if c.lead_id is not null then raise exception 'joined'; end if;
  if c.username = '' then raise exception 'no_name'; end if;
  lid := public.sales_same(c.ws, '', '', c.username);
  if lid is null then
    insert into public.coach_leads (ws, first, ig, src, stage, kind)
      values (c.ws, c.username, c.username, 'ig', public.sales_stage_of(c.ws, 'new'), 'new') returning id into lid;
    insert into public.coach_lead_events (lead_id, ws, by, kind, body)
      values (lid, c.ws, (select auth.uid()), 'created', jsonb_build_object('how', 'ig', 'src', 'ig'));
  end if;
  perform public.ig_comments_join(c.ws, c.username, lid);
  -- a conversation with the same person joins them too, with its messages
  select * into t from public.ig_threads x where x.ws = c.ws and x.username = c.username and x.lead_id is null limit 1;
  if t.id is not null then perform public.ig_thread_name(t.id, t.username, t.name); end if;
  return lid;
end;
$$;
revoke all on function public.ig_comment_lead(uuid) from public, anon;
grant execute on function public.ig_comment_lead(uuid) to authenticated;

/* ---------- the instagram function's own (service role only) ---------- */

/* Whether the account allowed comments, as Instagram said when it was connected. */
create function public.ig_comments_allowed(p_ws uuid, p_on boolean) returns void
  language sql security definer set search_path = ''
as $$
  update public.ig_links set comments = coalesce(p_on, false) where ws = p_ws;
$$;
revoke all on function public.ig_comments_allowed(uuid, boolean) from public, anon, authenticated;
grant execute on function public.ig_comments_allowed(uuid, boolean) to service_role;

/* A comment in, from Instagram's notice. Twice is once (by its id); the coach's own are left out. Answers whether the
   post it is on still has to be asked about. */
create function public.ig_comment_in(p_ig_id text, p_cid text, p_other text, p_username text, p_t text, p_media text,
                                     p_at timestamptz) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  k public.ig_links;
  c public.ig_comments;
  o public.ig_comments;
  u text := lower(left(regexp_replace(coalesce(p_username, ''), '[^A-Za-z0-9._]', '', 'g'), 40));
  other text := case when coalesce(p_other, '') ~ '^[0-9]{3,30}$' then p_other else '' end;
  txt text := left(btrim(coalesce(p_t, '')), 2200);
  media text := left(regexp_replace(coalesce(p_media, ''), '[^0-9_]', '', 'g'), 60);
  lid uuid;
begin
  select * into k from public.ig_links l where l.ig_id = p_ig_id;
  if k.ws is null or not public.ig_offered(k.ws) then return jsonb_build_object('skip', 'no_link'); end if;
  if coalesce(p_cid, '') !~ '^[0-9_]{3,60}$' then return jsonb_build_object('skip', 'bad'); end if;
  if other = k.ig_id or (u <> '' and u = k.username) then return jsonb_build_object('skip', 'own'); end if;
  if txt = '' then txt := '(A comment Ember cannot show: open Instagram to see it)'; end if;
  select * into o from public.ig_comments x where x.ws = k.ws and x.media_id = media and media <> '' and x.link <> '' limit 1;
  insert into public.ig_comments (ws, cid, other_id, username, t, at, media_id, post, link)
    values (k.ws, p_cid, other, u, txt, least(coalesce(p_at, now()), now()), media, coalesce(o.post, ''), coalesce(o.link, ''))
    on conflict (ws, cid) do nothing returning * into c;
  if c.id is null then return jsonb_build_object('skip', 'seen'); end if;
  if u <> '' then lid := public.sales_same(k.ws, '', '', u); end if;
  if lid is not null then perform public.ig_comments_join(k.ws, u, lid); end if;
  -- the newest 300 are kept
  delete from public.ig_comments x where x.ws = k.ws and x.id not in
    (select y.id from public.ig_comments y where y.ws = k.ws order by y.at desc limit 300);
  return jsonb_build_object('comment', c.id, 'ws', k.ws, 'ask_post', media <> '' and o.id is null);
end;
$$;
revoke all on function public.ig_comment_in(text, text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ig_comment_in(text, text, text, text, text, text, timestamptz) to service_role;

/* Which post it is on: the first words of its caption and its address on Instagram. No picture is taken. */
create function public.ig_comment_post(p_ws uuid, p_media text, p_post text, p_link text) returns void
  language sql security definer set search_path = ''
as $$
  update public.ig_comments
     set post = left(btrim(regexp_replace(coalesce(p_post, ''), '\s+', ' ', 'g')), 140),
         link = case when p_link like 'https://www.instagram.com/%' and char_length(p_link) <= 300 then p_link else '' end
   where ws = p_ws and media_id = p_media and p_media <> '';
$$;
revoke all on function public.ig_comment_post(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ig_comment_post(uuid, text, text, text) to service_role;

/* Before an answer goes: the coach's own comment, not answered that way yet, and in time. The claim is held for two
   minutes, so two presses never send twice, and one that was cut off can be tried again. */
create function public.ig_comment_claim(p_ws uuid, p_comment uuid, p_how text) returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.ig_comments;
  l public.ig_links;
begin
  if p_how not in ('pub', 'priv') then return jsonb_build_object('error', 'bad_request'); end if;
  select * into c from public.ig_comments x where x.id = p_comment and x.ws = p_ws for update;
  if c.id is null or not public.ig_offered(p_ws) then return jsonb_build_object('error', 'not_found'); end if;
  select * into l from public.ig_links x where x.ws = p_ws;
  if not l.comments then return jsonb_build_object('error', 'no_comments'); end if;
  if (p_how = 'pub' and (c.pub_t <> '' or c.pub_claim > now() - interval '2 minutes'))
     or (p_how = 'priv' and (c.priv_t <> '' or c.priv_claim > now() - interval '2 minutes')) then
    return jsonb_build_object('error', 'answered');
  end if;
  if p_how = 'priv' and c.at < now() - interval '7 days' then return jsonb_build_object('error', 'too_late'); end if;
  if p_how = 'pub' then update public.ig_comments set pub_claim = now() where id = c.id;
  else update public.ig_comments set priv_claim = now() where id = c.id; end if;
  return jsonb_build_object('cid', c.cid, 'token', l.token, 'expires_at', l.expires_at, 'ig_id', l.ig_id, 'username', l.username);
end;
$$;
revoke all on function public.ig_comment_claim(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ig_comment_claim(uuid, uuid, text) to service_role;

/* Instagram said no: the claim is given back. */
create function public.ig_comment_release(p_ws uuid, p_comment uuid, p_how text) returns void
  language sql security definer set search_path = ''
as $$
  update public.ig_comments
     set pub_claim = case when p_how = 'pub' and pub_t = '' then null else pub_claim end,
         priv_claim = case when p_how = 'priv' and priv_t = '' then null else priv_claim end
   where id = p_comment and ws = p_ws;
$$;
revoke all on function public.ig_comment_release(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ig_comment_release(uuid, uuid, text) to service_role;

/* An answer that went. On the post it is a line on the lead's page; a private one is a message in the conversation
   with them (p_other as Instagram named them, p_mid the message), opened here if there was none. */
create function public.ig_comment_sent(p_ws uuid, p_comment uuid, p_how text, p_t text, p_other text, p_mid text, p_by uuid)
  returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  c public.ig_comments;
  th public.ig_threads;
  txt text := left(btrim(coalesce(p_t, '')), 1000);
begin
  update public.ig_comments
     set pub_t = case when p_how = 'pub' then txt else pub_t end,
         priv_t = case when p_how = 'priv' then txt else priv_t end
   where id = p_comment and ws = p_ws returning * into c;
  if c.id is null then raise exception 'not_found'; end if;
  if p_how = 'pub' then
    if c.lead_id is not null then
      perform public.ig_comment_note(c.lead_id, 'Answered under their comment: ' || txt, now(), p_by);
      update public.coach_leads set first_touch = least(coalesce(first_touch, now()), now()) where id = c.lead_id;
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if coalesce(p_other, '') !~ '^[0-9]{3,30}$' or coalesce(p_mid, '') = '' then return jsonb_build_object('ok', true); end if;
  insert into public.ig_threads (ws, other_id, last_dir) values (p_ws, p_other, 'us') on conflict (ws, other_id) do nothing;
  select * into th from public.ig_threads x where x.ws = p_ws and x.other_id = p_other;
  if th.username = '' then perform public.ig_thread_name(th.id, c.username, th.name); end if;
  perform public.ig_sent(p_ws, th.id, p_mid, txt, p_by);
  return jsonb_build_object('ok', true, 'thread', th.id);
end;
$$;
revoke all on function public.ig_comment_sent(uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.ig_comment_sent(uuid, uuid, text, text, text, text, uuid) to service_role;
