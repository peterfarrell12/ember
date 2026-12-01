-- A coach's page says a little more: how working with them goes, and a link to book a first call.
-- The link is the coach's own (a booking page of theirs); Ember does not take bookings.
alter table public.coach_pages
  add column how  text not null default '' check (char_length(how) <= 800),
  add column book text not null default '' check (book = '' or (char_length(book) <= 300 and book ~ '^https://[^[:space:]<>"'']+$'));

create or replace function public.coach_page(p_slug text) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select case when (select auth.uid()) is null then null else (
    select jsonb_build_object('slug', p.slug, 'name', p.name, 'about', p.about, 'offers', p.offers, 'open', p.open,
      'how', p.how, 'book', p.book,
      'own', p.coach_id = (select auth.uid()),
      'applied', (select a.status from public.coach_applications a where a.coach_id = p.coach_id and a.user_id = (select auth.uid())))
    from public.coach_pages p where p.slug = lower(btrim(p_slug))
  ) end;
$$;
