-- A message goes once, however often a phone has to try.
--
-- On a weak signal a message can reach the database while the answer that it did never reaches the phone. The app
-- then has to send it again, and until now the second try was a second message. Each message now carries an id
-- its writer's app made for it (cid) when Send was pressed, and the same id from the same person is the same
-- message: a second insert is refused as a duplicate, which the app reads as "it is there".
--
-- The id says nothing about anyone. Older copies of the app send none and work as before.

alter table public.coach_messages add column cid uuid;
create unique index coach_messages_once on public.coach_messages (sender, cid) where cid is not null;
grant insert (link_id, body, ref, media, side, cid) on public.coach_messages to authenticated;

alter table public.coach_group_posts add column cid uuid;
create unique index coach_group_posts_once on public.coach_group_posts (author, cid) where cid is not null;

-- coach_group_say, asked for once: the same id again answers with the message that is already there. Everything
-- about who may write, and what, is still coach_group_say's.
create function public.coach_group_say_once(p_cid uuid, p_group uuid, p_body text, p_ref jsonb default null,
                                            p_photo text default null, p_reply bigint default null,
                                            p_pinned boolean default false, p_at timestamptz default null)
  returns bigint
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  got bigint;
begin
  if me is null or p_cid is null then raise exception 'not_found'; end if;
  -- two tries at the same moment (two tabs, or a slow first try) wait for each other
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_cid::text, 0));
  select p.id into got from public.coach_group_posts p where p.author = me and p.cid = p_cid;
  if got is not null then return got; end if;
  got := public.coach_group_say(p_group, p_body, p_ref, p_photo, p_reply, p_pinned, p_at);
  update public.coach_group_posts p set cid = p_cid where p.id = got;
  return got;
end;
$$;
revoke all on function public.coach_group_say_once(uuid, uuid, text, jsonb, text, bigint, boolean, timestamptz) from public, anon;
grant execute on function public.coach_group_say_once(uuid, uuid, text, jsonb, text, bigint, boolean, timestamptz) to authenticated;
