-- A coach's photo of themselves: shown on their page, and to their clients at the top of the conversation
-- and on the chat button. It is a small picture the coach's own app has already cut down (about 160 pixels
-- across, a few kilobytes), kept as text with the page so it needs no file store. Only a plain picture is
-- accepted: JPEG, PNG or WebP, never SVG, and never a link.
alter table public.coach_pages
  add column photo text check (
    photo is null
    or (char_length(photo) <= 60000 and photo ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$')
  );

create or replace function public.coach_page(p_slug text) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select case when (select auth.uid()) is null then null else (
    select jsonb_build_object('slug', p.slug, 'name', p.name, 'about', p.about, 'offers', p.offers, 'open', p.open,
      'how', p.how, 'book', p.book, 'photo', p.photo,
      'own', p.coach_id = (select auth.uid()),
      'applied', (select a.status from public.coach_applications a where a.coach_id = p.coach_id and a.user_id = (select auth.uid())))
    from public.coach_pages p where p.slug = lower(btrim(p_slug))
  ) end;
$$;
