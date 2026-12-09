-- Video feedback, voice notes and photos in the conversation between a coach and a client (Cillian's feedback,
-- piece C7, approved by Peter on 8 December 2026).
--
--   coach_messages.media  the file a message carries: { k: 'video' | 'voice' | 'photo', path, mime, s (seconds),
--                         w, h, b (bytes) }. A message with a file may have no words.
--   chat-media            a private bucket for voice notes and photos, both sides, 10 MB a file.
--   chat-video            a private bucket for a coach's videos, 50 MB a file (the free plan's largest upload).
--
-- A file lives at <sender>/<link>/<name>. The sender can always open their own. The other person on the link can
-- open it only while a message on that link names it and the link is active or paused: the same rule as a photo
-- shared with a coach. A message can name only a file in its own sender's folder for its own link, so naming a
-- path never opens anyone else's file. Only the coach of a link adds a video.

-- ---------- the message carries a file ----------
alter table public.coach_messages add column media jsonb;
alter table public.coach_messages
  add constraint coach_messages_media_shape check (
    media is null or (
      jsonb_typeof(media) = 'object'
      and octet_length(media::text) <= 500
      and media ->> 'k' in ('video', 'voice', 'photo')
      and char_length(coalesce(media ->> 'path', '')) between 10 and 300
    )
  );
-- words may be left out when a file is there
alter table public.coach_messages drop constraint coach_messages_body_check;
alter table public.coach_messages
  add constraint coach_messages_body_check check (
    char_length(body) <= 4000 and (char_length(body) >= 1 or media is not null)
  );
grant insert (link_id, body, ref, media) on public.coach_messages to authenticated;

-- the file a message names must be the sender's own, for this link, and a video comes only from the coach
create function public.chat_media_mine(p_link uuid, p_media jsonb) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select p_media is null or (
    split_part(p_media ->> 'path', '/', 1) = (select auth.uid())::text
    and split_part(p_media ->> 'path', '/', 2) = p_link::text
    and (
      p_media ->> 'k' <> 'video'
      or exists (select 1 from public.coach_links l where l.id = p_link and l.coach_id = (select auth.uid()))
    )
  );
$$;
revoke all on function public.chat_media_mine(uuid, jsonb) from public, anon;
grant execute on function public.chat_media_mine(uuid, jsonb) to authenticated;

drop policy "messages: sent as yourself, on a link that is active" on public.coach_messages;
create policy "messages: sent as yourself, on a link that is active" on public.coach_messages
  for insert to authenticated with check (
    sender = (select auth.uid())
    and exists (
      select 1 from public.coach_links l
      where l.id = link_id and l.status = 'active' and (select auth.uid()) in (l.coach_id, l.client_id)
    )
    and public.chat_media_mine(link_id, media)
  );

-- ---------- the two buckets ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('chat-media', 'chat-media', false, 10485760,
   array['image/jpeg', 'image/png', 'image/webp', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/aac']),
  ('chat-video', 'chat-video', false, 52428800, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create function public.chat_media_ok(p_bucket text, p_name text, p_write boolean) returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  owner text := (storage.foldername(p_name))[1];
  lk uuid;
  l public.coach_links;
begin
  if me is null then return false; end if;
  begin
    lk := ((storage.foldername(p_name))[2])::uuid;
  exception when others then
    return false;
  end;
  select * into l from public.coach_links x where x.id = lk;
  if l.id is null or me not in (l.coach_id, l.client_id) then return false; end if;
  if p_write then
    -- your own folder, a link that is active, a video only from its coach, and a ceiling on how many
    return owner = me::text
      and l.status = 'active'
      and (p_bucket <> 'chat-video' or me = l.coach_id)
      and (select count(*) from storage.objects o
            where o.bucket_id = p_bucket and (storage.foldername(o.name))[1] = me::text)
          < case when p_bucket = 'chat-video' then 500 else 3000 end;
  end if;
  if owner = me::text then return true; end if;
  -- the other person: only what a message on this link names, while the link is active or paused
  return l.status in ('active', 'paused')
    and exists (
      select 1 from public.coach_messages m
       where m.link_id = l.id and m.media ->> 'path' = p_name and m.sender::text = owner
    );
end;
$$;
revoke all on function public.chat_media_ok(text, text, boolean) from public, anon;
grant execute on function public.chat_media_ok(text, text, boolean) to authenticated;

create policy "chat media: the two people on the link open what a message names" on storage.objects
  for select to authenticated
  using (bucket_id in ('chat-media', 'chat-video') and public.chat_media_ok(bucket_id, name, false));
create policy "chat media: added to your own folder on an active link" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('chat-media', 'chat-video') and public.chat_media_ok(bucket_id, name, true));
create policy "chat media: the sender removes their own" on storage.objects
  for delete to authenticated
  using (bucket_id in ('chat-media', 'chat-video') and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- account deletion: these files go first, as the person's other uploads do ----------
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
  if exists (select 1 from storage.objects
              where bucket_id in ('coach-files', 'coach-videos', 'group-photos', 'chat-media', 'chat-video')
                and (storage.foldername(name))[1] = auth.uid()::text) then
    raise exception 'files must be removed first';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- ---------- the notification says what kind of thing came, never what is in it ----------
create or replace function public.push_on_message() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  l public.coach_links;
  what text := case new.media ->> 'k'
                 when 'video' then 'Sent you a video'
                 when 'voice' then 'Sent you a voice note'
                 when 'photo' then 'Sent you a photo'
                 else 'Sent you a message'
               end;
  words text := nullif(new.body, '');
begin
  select * into l from public.coach_links x where x.id = new.link_id;
  if l.id is null or l.status = 'ended' then return new; end if;
  if new.sender = l.coach_id then
    -- the check-in's own message on its day: the client is told "Your check-in is ready" by the round instead
    if new.ref ->> 'k' = 'ck' and new.ref ->> 'auto' = '1' then return new; end if;
    perform public.push_add(l.client_id, 'msg', 'msg:' || new.id, left(l.coach_name, 40), what,
                            'msg', 'msg:' || l.id, now(), words);
  elsif new.sender = l.client_id then
    perform public.push_add(l.coach_id, 'msg', 'msg:' || new.id, public.push_first(l.client_name),
                            what, 'msg:' || l.id, 'msg:' || l.id, now(), words);
  end if;
  return new;
exception when others then
  raise warning 'push_on_message: %', sqlerrm;
  return new;
end;
$$;
