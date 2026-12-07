-- Groups split in two: Group chats and Journeys (owner's approval, 7 December 2026, of plan 15 of "Coach walkthrough
-- part two, 7 Dec: the plans" and its mock, "Group chats and Journeys: the mock").
--
-- Until now one group held a chat, files, members and, optionally, a journey. Now a journey is a thing of its own:
-- a row of coach_groups with kind 'journey'. It keeps everything a group already had for its journey and the rules
-- already proved for it (who is asked, joining under a chosen name, travelling privately, the database's own sum of
-- kilometres, leaving and the coaching ending), with no chat: nothing can be written in a journey. A chat never
-- carries a journey any more. A journey can be started for a group chat's members, and then names the chat in
-- chat_id, so each page can open the other; the members are asked to the journey separately and choose again.
--
-- Today's groups that carry a journey are split here: the journey moves to a new row of its own, with the same
-- members as they answered (their chosen names, private and muted as they were) and their days, and the chat keeps
-- its messages, files and members. Nothing is deleted: messages, photos, files and reactions stay on the chat.
--
-- Safe to run twice: each step checks before it acts, and the split only finds chats that still carry a journey.

alter table public.coach_groups
  add column if not exists kind text not null default 'chat' check (kind in ('chat', 'journey')),
  add column if not exists chat_id uuid references public.coach_groups on delete set null;
create index if not exists coach_groups_chat on public.coach_groups (chat_id) where chat_id is not null;

grant insert (kind, chat_id) on public.coach_groups to authenticated;
grant update (chat_id) on public.coach_groups to authenticated;

-- a journey's chat_id must be one of the same coach's chats
create or replace function public.coach_groups_chat_ok() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.chat_id is not null and (
       new.kind <> 'journey'
       or not exists (select 1 from public.coach_groups c
                       where c.id = new.chat_id and c.coach_id = new.coach_id and c.kind = 'chat')
     ) then
    raise exception 'chat';
  end if;
  return new;
end;
$$;
drop trigger if exists coach_groups_chat_ok on public.coach_groups;
create trigger coach_groups_chat_ok before insert or update of chat_id, kind on public.coach_groups
  for each row execute function public.coach_groups_chat_ok();

-- move each journey out of its group
do $$
declare
  g public.coach_groups;
  j uuid;
begin
  for g in select * from public.coach_groups where kind = 'chat' and challenge is not null loop
    insert into public.coach_groups (coach_id, name, about, colour, to_all, closed, challenge, kind, chat_id,
                                     created_at, updated_at)
      values (g.coach_id,
              left(coalesce(nullif(btrim(g.challenge ->> 'name'), ''), g.name), 40) || case
                when char_length(coalesce(nullif(btrim(g.challenge ->> 'name'), ''), g.name)) < 2 then ' journey' else '' end,
              '', g.colour, g.to_all, g.closed, g.challenge, 'journey', g.id, g.created_at, now())
      returning id into j;
    insert into public.coach_group_members (group_id, link_id, state, name, private, muted, asked_at, joined_at)
      select j, m.link_id, m.state, m.name, m.private, m.muted, m.asked_at, m.joined_at
        from public.coach_group_members m where m.group_id = g.id
      on conflict do nothing;
    update public.coach_group_days set group_id = j where group_id = g.id;
    update public.coach_groups set challenge = null where id = g.id;
  end loop;
end;
$$;

-- from now on a chat has no journey and a journey always has one
alter table public.coach_groups drop constraint if exists coach_groups_kind_challenge;
alter table public.coach_groups add constraint coach_groups_kind_challenge
  check ((kind = 'chat' and challenge is null) or (kind = 'journey' and challenge is not null));

-- nothing is written in a journey: the same function as before, refusing a journey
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

-- and the coach cannot post into a journey by the table either
drop policy if exists "posts: the coach of the group" on public.coach_group_posts;
create policy "posts: the coach of the group" on public.coach_group_posts
  for all to authenticated using (public.coach_group_mine(group_id))
  with check (
    public.coach_group_mine(group_id)
    and exists (select 1 from public.coach_groups g where g.id = group_id and g.kind = 'chat')
  );

-- the client's list: each says whether it is a chat or a journey, and a journey which chat it came with
create or replace function public.coach_groups_for(p_link uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'name', g.name, 'about', g.about, 'colour', g.colour, 'closed', g.closed,
           'challenge', g.challenge, 'talk', g.talk, 'kind', g.kind, 'chat_id', g.chat_id,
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
