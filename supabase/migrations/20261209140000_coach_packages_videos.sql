-- Packages and videos in a coach's library.
--
--   package  a phase of coaching built once: lessons, habits, forms and notes laid out by day ("Ignite phase").
--            Its body holds the steps; the schedule is worked out by the app from the body and a start date
--            (web/src/app/packages.js). A package is started for chosen clients, never for everyone, because
--            each client has a start date of their own.
--   video    a lesson the coach uploaded. The file lives in a private bucket, coach-videos, one folder for each
--            coach, and is opened the same way as a coach's other files: only by the coach, and by a client
--            something naming the file was sent to (coach_file_ok), through a link that lasts six hours.
--
-- Each client's start date, and the day a package was paused for them, sit on the row that says it was sent
-- to them (coach_item_sends). Only the coach writes them. The client is given them with the item, and nothing
-- about anyone else's.

alter table public.coach_items drop constraint coach_items_kind_check;
alter table public.coach_items
  add constraint coach_items_kind_check
  check (kind in ('link', 'guide', 'list', 'recipe', 'book', 'menu', 'file', 'package', 'video'));

alter table public.coach_item_sends add column start_on date;
alter table public.coach_item_sends add column paused_on date;

-- the coach moves a client's start date, or pauses and resumes, for their own items only
create policy "sends: a coach sets the dates of their own" on public.coach_item_sends
  for update to authenticated
  using (exists (select 1 from public.coach_items i where i.id = item_id and i.coach_id = (select auth.uid())))
  with check (exists (select 1 from public.coach_items i where i.id = item_id and i.coach_id = (select auth.uid())));
grant update (start_on, paused_on) on public.coach_item_sends to authenticated;

-- the coach: start a package for some of their own clients from a day. Starting it again for someone already
-- on it moves their start and takes any pause off.
create function public.coach_package_start(p_item uuid, p_links uuid[], p_start date) returns integer
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  n integer;
begin
  if not exists (select 1 from public.coach_items i where i.id = p_item and i.coach_id = me and i.kind = 'package') then
    raise exception 'not_found';
  end if;
  if p_start is null or p_start < current_date - 366 or p_start > current_date + 366 then
    raise exception 'bad_date';
  end if;
  -- starting a package sends library items, so it follows the same rule as coach_item_send
  -- (20261209100000_coach_plans.sql): refused once a coach's plan has lapsed past its days of grace
  if not public.coach_may_send(me) then raise exception 'plan_lapsed'; end if;
  insert into public.coach_item_sends (item_id, link_id, direct, start_on)
    select p_item, l.id, true, p_start from public.coach_links l
     where l.id = any (p_links) and l.coach_id = me and l.client_id is not null
    on conflict (item_id, link_id) do update set direct = true, start_on = excluded.start_on, paused_on = null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.coach_package_start(uuid, uuid[], date) from public, anon;
grant execute on function public.coach_package_start(uuid, uuid[], date) to authenticated;

-- the client: as before, with the start and pause of a package sent to them
create or replace function public.coach_library_for(p_link uuid) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'kind', i.kind, 'title', i.title, 'body', i.body, 'folder', i.folder, 'pinned', i.pinned,
           'opened', s.opened_at is not null, 'done', s.done_at is not null,
           'start', coalesce(s.start_on, (s.sent_at at time zone 'utc')::date), 'paused', s.paused_on
         ) order by i.pos, i.created_at), '[]'::jsonb)
    from public.coach_links l
    join public.coach_items i on i.coach_id = l.coach_id
    left join public.coach_item_sends s on s.item_id = i.id and s.link_id = l.id
   where l.id = p_link
     and l.client_id = (select auth.uid())
     and l.status in ('active', 'paused')
     and (i.to_all or coalesce(s.direct, false));
$$;

-- the bucket for videos: private, 200 MB a file, the formats a phone records and plays
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coach-videos', 'coach-videos', false, 209715200, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update
  set public = false,
      file_size_limit = 209715200,
      allowed_mime_types = array['video/mp4', 'video/quicktime', 'video/webm'];

create function public.coach_videos_count() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select count(*) from storage.objects o
   where o.bucket_id = 'coach-videos' and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
revoke all on function public.coach_videos_count() from public, anon;
grant execute on function public.coach_videos_count() to authenticated;

create policy "coach videos: a coach reads their own" on storage.objects for select to authenticated
  using (bucket_id = 'coach-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "coach videos: a coach adds their own, up to 100" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'coach-videos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.coach_videos_count() < 100
  );
create policy "coach videos: a coach removes their own" on storage.objects for delete to authenticated
  using (bucket_id = 'coach-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "coach videos: a client opens what was sent to them" on storage.objects for select to authenticated
  using (bucket_id = 'coach-videos' and public.coach_file_ok(name));

-- account deletion: videos go first too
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
  if exists (select 1 from storage.objects where bucket_id in ('coach-files', 'coach-videos') and (storage.foldername(name))[1] = auth.uid()::text) then
    raise exception 'files must be removed first';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- a form that is a step of a package is answered like any other form, as its own kind, so it never takes the
-- place of a weekly check-in: one answer for each day a package asks it ("week" is that day)
alter table public.coach_checkins drop constraint coach_checkins_kind_check;
alter table public.coach_checkins
  add constraint coach_checkins_kind_check check (kind in ('checkin', 'consult', 'self', 'screen', 'agree', 'pkg'));

create or replace function public.coach_checkin_send(p_week date, p_answers jsonb, p_figures jsonb, p_kind text default 'checkin', p_title text default '')
  returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  mine uuid;
  out_id uuid;
begin
  select l.id into mine from public.coach_links l where l.client_id = me and l.status = 'active';
  if mine is null then raise exception 'no_coach'; end if;
  if p_kind not in ('checkin', 'consult', 'self', 'screen', 'agree', 'pkg') then raise exception 'not_allowed'; end if;
  if octet_length(coalesce(p_answers, '[]'::jsonb)::text) + octet_length(coalesce(p_figures, '{}'::jsonb)::text) > 60000 then
    raise exception 'too_large';
  end if;
  if exists (select 1 from public.coach_checkins c where c.link_id = mine and c.kind = p_kind and c.week = p_week and c.feedback is not null) then
    raise exception 'already_answered';
  end if;
  insert into public.coach_checkins (link_id, week, kind, title, answers, figures)
    values (mine, p_week, p_kind, left(coalesce(p_title, ''), 80), coalesce(p_answers, '[]'::jsonb), coalesce(p_figures, '{}'::jsonb))
    on conflict (link_id, kind, week) do update
      set answers = excluded.answers, figures = excluded.figures, title = excluded.title, created_at = now()
    returning id into out_id;
  return out_id;
end;
$$;
