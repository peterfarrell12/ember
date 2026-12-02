-- Groups become group chats (owner's approval, 2 December 2026: "proper groups with chat / vault upload").
--
-- What changes:
--   coach_group_posts     every message in a group, the coach's and the members'. A member's message names their
--                         link (link_id) and who wrote it (author); the coach's have no link. A member is shown by
--                         the name they chose, and once they leave as "A former member". Deleting an account takes
--                         its messages with it.
--   coach_group_reacts    one reaction a person leaves on a message, the coach's as well, kept by user.
--   coach_group_typing    who is writing now. Nobody reads it; coach_group_chat() says "typing" by name.
--   coach_group_reports   a member reports a message to the coach. It is hidden from them at once; the coach decides.
--   coach_group_files     the group's files: an upload of the coach's (in coach-files) or an item of their Library.
--   group-photos          a private bucket for the photos people post in a chat, in <user>/<group>/; only the
--                         group's coach and its members can open one, through a link that lasts six hours.
--
-- The rules that hold: a client never reads these tables, only what coach_group_chat() and coach_group_files_for()
-- give a member of that group; a member's real name, email, food, weight and photos of their own never reach a
-- group; the coach can remove any message, silence a member or keep the group to themselves (talk = 'coach');
-- nobody writes more than 20 messages a minute; nothing in a group goes to Ember AI.

alter table public.coach_groups add column talk text not null default 'all' check (talk in ('all', 'coach'));
alter table public.coach_groups add column coach_seen_at timestamptz;
grant insert (talk) on public.coach_groups to authenticated;
grant update (talk) on public.coach_groups to authenticated;

-- the coach can stop one member writing for a while, or for good ('infinity')
alter table public.coach_group_members add column silenced_until timestamptz;

-- every message: the coach's posts already here are the coach's messages
alter table public.coach_group_posts add column author uuid references auth.users on delete cascade;
update public.coach_group_posts p set author = g.coach_id from public.coach_groups g where g.id = p.group_id;
alter table public.coach_group_posts alter column author set not null;
alter table public.coach_group_posts alter column author set default auth.uid();
alter table public.coach_group_posts add column link_id uuid references public.coach_links on delete cascade;
alter table public.coach_group_posts add column photo text check (photo is null or char_length(photo) <= 200);
alter table public.coach_group_posts add column reply_to bigint references public.coach_group_posts on delete set null;
alter table public.coach_group_posts drop constraint coach_group_posts_check;
alter table public.coach_group_posts
  add constraint coach_group_posts_check check (char_length(body) > 0 or ref is not null or photo is not null);
create index coach_group_posts_author on public.coach_group_posts (author, created_at);

-- reactions are kept by person, so the coach can react too
alter table public.coach_group_reacts add column user_id uuid references auth.users on delete cascade;
update public.coach_group_reacts r set user_id = l.client_id from public.coach_links l where l.id = r.link_id;
delete from public.coach_group_reacts where user_id is null;
alter table public.coach_group_reacts alter column user_id set not null;
alter table public.coach_group_reacts drop constraint coach_group_reacts_pkey;
alter table public.coach_group_reacts add primary key (post_id, user_id);
alter table public.coach_group_reacts alter column link_id drop not null;

create table public.coach_group_typing (
  group_id uuid not null references public.coach_groups on delete cascade,
  user_id  uuid not null references auth.users on delete cascade,
  at       timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.coach_group_typing enable row level security;
revoke all on public.coach_group_typing from anon, authenticated;

create table public.coach_group_reports (
  id       bigint generated always as identity primary key,
  post_id  bigint not null references public.coach_group_posts on delete cascade,
  by_user  uuid not null references auth.users on delete cascade,
  reason   text not null default '' check (char_length(reason) <= 200),
  at       timestamptz not null default now(),
  unique (post_id, by_user)
);
alter table public.coach_group_reports enable row level security;
create policy "reports: the coach of the group reads them" on public.coach_group_reports
  for select to authenticated using (
    exists (select 1 from public.coach_group_posts p where p.id = post_id and public.coach_group_mine(p.group_id))
  );
create policy "reports: the coach of the group clears them" on public.coach_group_reports
  for delete to authenticated using (
    exists (select 1 from public.coach_group_posts p where p.id = post_id and public.coach_group_mine(p.group_id))
  );
revoke all on public.coach_group_reports from anon, authenticated;
grant select, delete on public.coach_group_reports to authenticated;

create table public.coach_group_files (
  id       uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.coach_groups on delete cascade,
  item_id  uuid references public.coach_items on delete cascade, -- something from the coach's Library
  path     text check (path is null or char_length(path) <= 200), -- or a file uploaded to coach-files
  name     text not null check (char_length(name) between 1 and 120),
  mime     text not null default '' check (char_length(mime) <= 80),
  size     integer not null default 0,
  at       timestamptz not null default now(),
  check ((item_id is null) <> (path is null)),
  unique (group_id, item_id)
);
create index coach_group_files_group on public.coach_group_files (group_id, at desc);
alter table public.coach_group_files enable row level security;
create policy "group files: the coach of the group" on public.coach_group_files
  for all to authenticated using (public.coach_group_mine(group_id)) with check (
    public.coach_group_mine(group_id)
    and (item_id is null or exists (select 1 from public.coach_items i where i.id = item_id and i.coach_id = (select auth.uid())))
    and (path is null or (storage.foldername(path))[1] = (select auth.uid())::text)
  );
revoke all on public.coach_group_files from anon, authenticated;
grant select, delete on public.coach_group_files to authenticated;
grant insert (group_id, item_id, path, name, mime, size) on public.coach_group_files to authenticated;
grant update (name) on public.coach_group_files to authenticated;

-- who the caller is in a group: 'coach', 'member' (joined) or null, and their link when a member
create function public.coach_group_role(p_group uuid) returns text
  language sql stable security definer set search_path = ''
as $$
  select case when public.coach_group_mine(p_group) then 'coach'
              when public.coach_group_link(p_group, true) is not null then 'member' end;
$$;
revoke all on function public.coach_group_role(uuid) from public, anon;
grant execute on function public.coach_group_role(uuid) to authenticated;

-- a member's reaction: the old one took a link; now anyone in the group, coach included
drop function public.coach_group_react(bigint, text);
create function public.coach_group_react(p_post bigint, p_kind text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  g uuid;
  lk uuid;
begin
  select p.group_id into g from public.coach_group_posts p where p.id = p_post and p.at <= now();
  if g is null then raise exception 'not_found'; end if;
  if not public.coach_group_mine(g) then
    lk := public.coach_group_link(g, true);
    if lk is null then raise exception 'not_found'; end if;
  end if;
  if coalesce(p_kind, '') = '' then
    delete from public.coach_group_reacts where post_id = p_post and user_id = me;
  else
    if p_kind not in ('heart', 'up', 'flame', 'tick', 'q') then raise exception 'kind'; end if;
    insert into public.coach_group_reacts (post_id, user_id, link_id, kind) values (p_post, me, lk, p_kind)
      on conflict (post_id, user_id) do update set kind = excluded.kind, created_at = now();
  end if;
end;
$$;
revoke all on function public.coach_group_react(bigint, text) from public, anon;
grant execute on function public.coach_group_react(bigint, text) to authenticated;

-- write in a group. The coach can pin and send for later; a member writes as themselves, if the group lets them
create function public.coach_group_say(p_group uuid, p_body text, p_ref jsonb default null, p_photo text default null,
                                       p_reply bigint default null, p_pinned boolean default false,
                                       p_at timestamptz default null) returns bigint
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
  if p_ref is not null and (jsonb_typeof(p_ref) <> 'object' or coalesce(p_ref ->> 'url', '') !~ '^https://' or octet_length(p_ref::text) > 1000) then
    raise exception 'ref';
  end if;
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
revoke all on function public.coach_group_say(uuid, text, jsonb, text, bigint, boolean, timestamptz) from public, anon;
grant execute on function public.coach_group_say(uuid, text, jsonb, text, bigint, boolean, timestamptz) to authenticated;

-- take a message away: its writer, or the coach of the group. Returns the photo it carried, for the app to remove
create function public.coach_group_unsay(p_post bigint) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  p public.coach_group_posts;
begin
  select * into p from public.coach_group_posts x where x.id = p_post;
  if p.id is null or not (p.author = me or public.coach_group_mine(p.group_id)) then raise exception 'not_found'; end if;
  delete from public.coach_group_posts x where x.id = p_post;
  return p.photo;
end;
$$;
revoke all on function public.coach_group_unsay(bigint) from public, anon;
grant execute on function public.coach_group_unsay(bigint) to authenticated;

-- the coach pins or unpins a message
create function public.coach_group_pin(p_post bigint, p_on boolean) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  update public.coach_group_posts p set pinned = coalesce(p_on, false)
   where p.id = p_post and public.coach_group_mine(p.group_id);
  if not found then raise exception 'not_found'; end if;
end;
$$;
revoke all on function public.coach_group_pin(bigint, boolean) from public, anon;
grant execute on function public.coach_group_pin(bigint, boolean) to authenticated;

-- a member reports a message to the coach; it is hidden from them straight away
create function public.coach_group_report(p_post bigint, p_reason text default '') returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  g uuid;
begin
  select p.group_id into g from public.coach_group_posts p where p.id = p_post;
  if g is null or public.coach_group_link(g, true) is null then raise exception 'not_found'; end if;
  insert into public.coach_group_reports (post_id, by_user, reason)
    values (p_post, (select auth.uid()), left(btrim(coalesce(p_reason, '')), 200))
    on conflict (post_id, by_user) do nothing;
end;
$$;
revoke all on function public.coach_group_report(bigint, text) from public, anon;
grant execute on function public.coach_group_report(bigint, text) to authenticated;

-- the coach stops a member writing until a time (null lets them write again)
create function public.coach_group_silence(p_group uuid, p_link uuid, p_until timestamptz) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.coach_group_mine(p_group) then raise exception 'not_found'; end if;
  update public.coach_group_members m set silenced_until = p_until where m.group_id = p_group and m.link_id = p_link;
end;
$$;
revoke all on function public.coach_group_silence(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.coach_group_silence(uuid, uuid, timestamptz) to authenticated;

-- An open group chat asks this every couple of seconds: the messages (all, or those after p_after), the reactions,
-- who is typing, and for the coach how many members have seen each message and what was reported. Opening it marks
-- the group read for the caller. A member sees the others by the names they chose, and never what they reported.
create function public.coach_group_chat(p_group uuid, p_after bigint default 0, p_typing boolean default false)
  returns jsonb
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  coach boolean := public.coach_group_mine(p_group);
  lk uuid;
  gr public.coach_groups;
  mem public.coach_group_members;
begin
  select * into gr from public.coach_groups g where g.id = p_group;
  if not coach then
    lk := public.coach_group_link(p_group, true);
    if lk is null then raise exception 'not_found'; end if;
    select * into mem from public.coach_group_members m where m.group_id = p_group and m.link_id = lk;
    insert into public.coach_group_seen (group_id, link_id, seen_at) values (p_group, lk, now())
      on conflict (group_id, link_id) do update set seen_at = now();
  else
    update public.coach_groups g set coach_seen_at = now() where g.id = p_group;
  end if;
  if p_typing then
    insert into public.coach_group_typing (group_id, user_id, at) values (p_group, me, now())
      on conflict (group_id, user_id) do update set at = now();
  end if;
  return jsonb_build_object(
    'talk', gr.talk,
    'closed', gr.closed,
    'silenced', case when coach then null else mem.silenced_until end,
    'msgs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'coach', p.link_id is null,
               'mine', p.author = me,
               'name', case when p.link_id is null then '' else coalesce(
                         (select m.name from public.coach_group_members m
                           where m.group_id = p_group and m.link_id = p.link_id and m.state = 'joined'), '') end,
               'l', case when coach then p.link_id end,
               'body', p.body, 'ref', p.ref, 'photo', p.photo, 'pinned', p.pinned, 'at', p.at,
               'reply', (select jsonb_build_object('id', q.id, 'body', left(q.body, 120), 'photo', q.photo is not null,
                                                   'coach', q.link_id is null,
                                                   'name', case when q.link_id is null then '' else coalesce(
                                                     (select m.name from public.coach_group_members m
                                                       where m.group_id = p_group and m.link_id = q.link_id
                                                         and m.state = 'joined'), '') end)
                           from public.coach_group_posts q where q.id = p.reply_to),
               'seen', case when coach then (
                         select count(*) from public.coach_group_seen s
                           join public.coach_group_members m on m.group_id = s.group_id and m.link_id = s.link_id
                          where s.group_id = p_group and m.state = 'joined' and s.seen_at >= p.at) end,
               'reports', case when coach then (select count(*) from public.coach_group_reports r where r.post_id = p.id) end
             ) order by p.at, p.id)
        from (select * from public.coach_group_posts x
               where x.group_id = p_group and x.id > coalesce(p_after, 0)
                 and (coach or x.at <= now())
                 and not exists (select 1 from public.coach_group_reports r where r.post_id = x.id and r.by_user = me)
               order by x.at desc, x.id desc limit 300) p
    ), '[]'::jsonb),
    -- every reaction on the last 300 messages: [id, kind, mine]
    'rx', coalesce((
      select jsonb_agg(jsonb_build_array(r.post_id, r.kind, r.user_id = me))
        from public.coach_group_reacts r
        join (select x.id from public.coach_group_posts x where x.group_id = p_group
               order by x.at desc, x.id desc limit 300) q on q.id = r.post_id
    ), '[]'::jsonb),
    -- who else is writing now, by the name the group knows them by
    'typing', coalesce((
      select jsonb_agg(case when t.user_id = gr.coach_id then 'coach' else coalesce(m.name, '') end)
        from public.coach_group_typing t
        left join public.coach_links l on l.client_id = t.user_id and l.coach_id = gr.coach_id
        left join public.coach_group_members m on m.group_id = p_group and m.link_id = l.id and m.state = 'joined'
       where t.group_id = p_group and t.user_id <> me and t.at > now() - interval '6 seconds'
         and (t.user_id = gr.coach_id or m.link_id is not null)
    ), '[]'::jsonb),
    'last', (select max(x.id) from public.coach_group_posts x where x.group_id = p_group)
  );
end;
$$;
revoke all on function public.coach_group_chat(uuid, bigint, boolean) from public, anon;
grant execute on function public.coach_group_chat(uuid, bigint, boolean) to authenticated;

-- the group's files, for its coach or a member: uploads and Library items, newest first
create function public.coach_group_files_for(p_group uuid) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.coach_group_role(p_group) is null then raise exception 'not_found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'path', f.path, 'at', f.at,
             'item', case when i.id is not null then jsonb_build_object('id', i.id, 'kind', i.kind, 'title', i.title, 'body', i.body) end
           ) order by f.at desc)
      from public.coach_group_files f
      left join public.coach_items i on i.id = f.item_id
     where f.group_id = p_group and (f.item_id is null or i.id is not null)
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.coach_group_files_for(uuid) from public, anon;
grant execute on function public.coach_group_files_for(uuid) to authenticated;

-- a member may open a file of the group's, or one a Library item in the group names, as well as what was sent to them
create or replace function public.coach_file_ok(p_name text) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from public.coach_items i
      join public.coach_links l on l.coach_id = i.coach_id
      left join public.coach_item_sends s on s.item_id = i.id and s.link_id = l.id
     where i.coach_id::text = (storage.foldername(p_name))[1]
       and (i.body ->> 'path' = p_name or i.body ->> 'photo' = p_name)
       and l.client_id = (select auth.uid())
       and l.status in ('active', 'paused')
       and (i.to_all or coalesce(s.direct, false))
  ) or exists (
    select 1
      from public.coach_group_files f
      left join public.coach_items i on i.id = f.item_id
     where (f.path = p_name or i.body ->> 'path' = p_name or i.body ->> 'photo' = p_name)
       and public.coach_group_link(f.group_id, true) is not null
  );
$$;

-- the client's list of groups: what is new now counts every message from someone else
create or replace function public.coach_groups_for(p_link uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'name', g.name, 'about', g.about, 'colour', g.colour, 'closed', g.closed,
           'challenge', g.challenge, 'talk', g.talk,
           'state', coalesce(m.state, 'asked'), 'me', coalesce(m.name, ''), 'private', coalesce(m.private, false),
           'muted', coalesce(m.muted, false),
           'members', (select count(*) from public.coach_group_members x where x.group_id = g.id and x.state = 'joined'),
           'new', case when coalesce(m.state, 'asked') = 'joined' then (
             select count(*) from public.coach_group_posts p
              where p.group_id = g.id and p.at <= now() and p.author <> (select auth.uid())
                and p.at > coalesce((select s.seen_at from public.coach_group_seen s where s.group_id = g.id and s.link_id = l.id), m.joined_at)
                and not exists (select 1 from public.coach_group_reports r where r.post_id = p.id and r.by_user = (select auth.uid()))
           ) else 0 end,
           'last', (select max(p.at) from public.coach_group_posts p where p.group_id = g.id and p.at <= now())
         ) order by g.created_at desc), '[]'::jsonb)
    from public.coach_links l
    join public.coach_groups g on g.coach_id = l.coach_id
    left join public.coach_group_members m on m.group_id = g.id and m.link_id = l.id
   where l.id = p_link
     and l.client_id = (select auth.uid())
     and l.status in ('active', 'paused')
     and (m.state is not null or g.to_all);
$$;

-- the coach's own unread count for each of their groups, and what is waiting to be looked at
create function public.coach_groups_unread() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(g.id, jsonb_build_object(
           'new', (select count(*) from public.coach_group_posts p
                    where p.group_id = g.id and p.author <> g.coach_id and p.at > coalesce(g.coach_seen_at, g.created_at)),
           'reports', (select count(*) from public.coach_group_reports r
                         join public.coach_group_posts p on p.id = r.post_id where p.group_id = g.id),
           'last', (select max(p.at) from public.coach_group_posts p where p.group_id = g.id and p.at <= now())
         )), '{}'::jsonb)
    from public.coach_groups g where g.coach_id = (select auth.uid());
$$;
revoke all on function public.coach_groups_unread() from public, anon;
grant execute on function public.coach_groups_unread() to authenticated;

-- leaving: reactions, days, typing and reports go; messages stay, shown as from "A former member", unless the
-- person deletes them first. (The old answer already removed reactions by link, days and seen.)
create or replace function public.coach_group_answer(p_group uuid, p_join boolean, p_name text default '',
                                                     p_private boolean default false, p_muted boolean default false)
  returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  lk uuid := public.coach_group_link(p_group, false);
  nm text := btrim(coalesce(p_name, ''));
begin
  if lk is null then raise exception 'not_found'; end if;
  if p_join then
    if char_length(nm) not between 1 and 24 then raise exception 'name'; end if;
    insert into public.coach_group_members (group_id, link_id, state, name, private, muted, joined_at)
      values (p_group, lk, 'joined', nm, coalesce(p_private, false), coalesce(p_muted, false), now())
      on conflict (group_id, link_id) do update
        set state = 'joined', name = nm, private = coalesce(p_private, false), muted = coalesce(p_muted, false),
            joined_at = coalesce(public.coach_group_members.joined_at, now());
  else
    insert into public.coach_group_members (group_id, link_id, state, name, joined_at)
      values (p_group, lk, 'declined', '', null)
      on conflict (group_id, link_id) do update set state = 'declined', name = '', private = false, joined_at = null;
    delete from public.coach_group_reacts r using public.coach_group_posts p
      where r.post_id = p.id and p.group_id = p_group and r.user_id = (select auth.uid());
    delete from public.coach_group_days d where d.group_id = p_group and d.link_id = lk;
    delete from public.coach_group_seen s where s.group_id = p_group and s.link_id = lk;
    delete from public.coach_group_typing t where t.group_id = p_group and t.user_id = (select auth.uid());
    delete from public.coach_group_reports r using public.coach_group_posts p
      where r.post_id = p.id and p.group_id = p_group and r.by_user = (select auth.uid());
  end if;
end;
$$;

-- photos posted in a chat: private, in <user>/<group>/, pictures only, 10 MB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-photos', 'group-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create function public.group_photo_group(p_name text) returns uuid
  language plpgsql immutable set search_path = ''
as $$
begin
  return ((storage.foldername(p_name))[2])::uuid;
exception when others then
  return null;
end;
$$;

create function public.group_photo_ok(p_name text, p_write boolean) returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  g uuid;
begin
  begin
    g := ((storage.foldername(p_name))[2])::uuid;
  exception when others then
    return false;
  end;
  if p_write then
    return (storage.foldername(p_name))[1] = (select auth.uid())::text and public.coach_group_role(g) is not null;
  end if;
  return public.coach_group_role(g) is not null;
end;
$$;
revoke all on function public.group_photo_ok(text, boolean) from public, anon;
grant execute on function public.group_photo_ok(text, boolean) to authenticated;

create policy "group photos: people in the group open them" on storage.objects for select to authenticated
  using (bucket_id = 'group-photos' and public.group_photo_ok(name, false));
create policy "group photos: people in the group add their own" on storage.objects for insert to authenticated
  with check (bucket_id = 'group-photos' and public.group_photo_ok(name, true));
create policy "group photos: the writer or the coach removes one" on storage.objects for delete to authenticated
  using (
    bucket_id = 'group-photos' and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.coach_group_mine(public.group_photo_group(name))
    )
  );

-- account deletion: photos posted in groups go first too, as the person's other files do
create or replace function public.delete_my_account() returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text) then
    raise exception 'photos must be removed first';
  end if;
  if exists (select 1 from storage.objects where bucket_id in ('coach-files', 'coach-videos', 'group-photos') and (storage.foldername(name))[1] = auth.uid()::text) then
    raise exception 'files must be removed first';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
