-- Where an application to a coach's page came from (Plan 16, one Business page, 7 Dec 2026).
-- The application form asks "How did you hear about me?", optional, and a link from the coach's QR code is
-- marked; either lands in `src`. It is a word from a fixed list and never free text, so it says nothing about
-- the person beyond how they found the coach. The coach reads it with the application, as before.

alter table public.coach_applications
  add column src text not null default ''
  check (src in ('', 'social', 'friend', 'gym', 'search', 'other', 'qr', 'story', 'post', 'bio'));

-- The same as coach_apply(text, text, text), which older apps still call, with where they heard of the coach.
-- A word outside the list is kept as ''. Applying again while the application is new replaces the source too.
create function public.coach_apply(p_slug text, p_name text, p_note text, p_src text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  page public.coach_pages;
  s text := case when p_src in ('social', 'friend', 'gym', 'search', 'other', 'qr', 'story', 'post', 'bio')
                 then p_src else '' end;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into page from public.coach_pages p where p.slug = lower(btrim(p_slug));
  if page.coach_id is null then raise exception 'not_found'; end if;
  if page.coach_id = me then raise exception 'own_page'; end if;
  if not page.open then raise exception 'closed'; end if;
  if (select count(*) from public.coach_applications a where a.user_id = me and a.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many';
  end if;
  insert into public.coach_applications (coach_id, user_id, name, note, src)
    values (page.coach_id, me, left(btrim(p_name), 40), left(btrim(coalesce(p_note, '')), 800), s)
    on conflict (coach_id, user_id) do update set name = excluded.name, note = excluded.note, src = excluded.src
    where public.coach_applications.status = 'new';
end;
$$;
revoke all on function public.coach_apply(text, text, text, text) from public, anon;
grant execute on function public.coach_apply(text, text, text, text) to authenticated;
