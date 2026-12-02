-- Recipes, recipe books, menus and files in a coach's library.
--
-- The library (coach_items) already holds links, guides and checklists, with one way to say who gets each and
-- what came back. Four more kinds join it and are sent the same way:
--
--   recipe  ingredients, a method, what a serving comes to, tags and the coach's own notes
--   book    a named set of the coach's recipes
--   menu    days of meals, each a recipe or a line the coach typed
--   file    something the coach uploaded: a recipe book as a PDF, a guide, a picture
--
-- Files live in a private bucket, coach-files, one folder for each coach. A coach reads, adds and removes
-- their own. A client may open a file only while a library item that names it has been sent to them, or to
-- everyone, on a link that is active or paused: the same test as coach_library_for(). Nobody else can open
-- anything, and there is no public address for any file.

alter table public.coach_items drop constraint coach_items_kind_check;
alter table public.coach_items
  add constraint coach_items_kind_check check (kind in ('link', 'guide', 'list', 'recipe', 'book', 'menu', 'file'));

-- a library with recipes in it is larger than one of links and guides
drop policy "items: a coach adds their own, up to 300" on public.coach_items;
create policy "items: a coach adds their own, up to 1000" on public.coach_items
  for insert to authenticated with check (coach_id = (select auth.uid()) and public.coach_items_count() < 1000);

-- the bucket: private, 25 MB a file, PDFs and plain pictures only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coach-files', 'coach-files', false, 26214400, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 26214400,
      allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

-- how many files the caller keeps: asked from the insert rule, which cannot count its own table
create function public.coach_files_count() returns bigint
  language sql stable security definer set search_path = ''
as $$
  select count(*) from storage.objects o
   where o.bucket_id = 'coach-files' and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
revoke all on function public.coach_files_count() from public, anon;
grant execute on function public.coach_files_count() to authenticated;

-- may the caller, as a client, open this file: it is named by an item of that coach's which was sent to them
-- or to everyone (the file itself, or the picture of a recipe, a book or a menu)
create function public.coach_file_ok(p_name text) returns boolean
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
  );
$$;
revoke all on function public.coach_file_ok(text) from public, anon;
grant execute on function public.coach_file_ok(text) to authenticated;

create policy "coach files: a coach reads their own" on storage.objects for select to authenticated
  using (bucket_id = 'coach-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "coach files: a coach adds their own, up to 300" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'coach-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.coach_files_count() < 300
  );
create policy "coach files: a coach removes their own" on storage.objects for delete to authenticated
  using (bucket_id = 'coach-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "coach files: a client opens what was sent to them" on storage.objects for select to authenticated
  using (bucket_id = 'coach-files' and public.coach_file_ok(name));

-- Account deletion: a coach's files go first, as a person's photos do. The app removes them through the
-- storage service and this refuses to go on if any are left, so no file outlives its owner.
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
  if exists (select 1 from storage.objects where bucket_id = 'coach-files' and (storage.foldername(name))[1] = auth.uid()::text) then
    raise exception 'files must be removed first';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
