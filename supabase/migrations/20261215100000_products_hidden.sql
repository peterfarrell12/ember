-- A shared product several people say is wrong is hidden (owner's request, 3 December 2026).
--
-- A product typed from its label by one person is shown to everyone who scans the same barcode. When three
-- different people have said its figures are wrong ("These figures are wrong", product_reports), it is hidden:
-- the next scan is treated as a product nobody knows, so Open Food Facts is asked again and, failing that,
-- the person scanning can type it from the label. Only a person's entry can be hidden this way; what Open
-- Food Facts gave is not, because three reports there are better answered by the owner reading them.
--
-- The count is of people, not reports: one person reporting three times hides nothing. Nobody is told who
-- reported, and the product row still names no person.

alter table public.products add column hidden boolean not null default false;

create or replace function public.product_report_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  code text := ltrim(regexp_replace(new.product, '\D', '', 'g'), '0');
begin
  -- the app's id for a shared product is "o" and its barcode; a bare barcode is taken too
  if new.product !~ '^o?[0-9]{6,14}$' or code = '' then
    return new;
  end if;
  if (
    select count(distinct r.user_id)
    from public.product_reports r
    where ltrim(regexp_replace(r.product, '\D', '', 'g'), '0') = code
      and r.product ~ '^o?[0-9]{6,14}$'
  ) >= 3 then
    -- checked_at moves so that each device's copy hears of it at its next visit
    -- (the alias matters: FOUND is also a variable of the language)
    update public.products p
    set hidden = true, checked_at = now()
    where p.source = 'user' and p.found and not p.hidden and ltrim(p.barcode, '0') = code;
  end if;
  return new;
end;
$$;
revoke all on function public.product_report_count() from public, anon, authenticated;

create trigger product_report_count
  after insert on public.product_reports
  for each row execute function public.product_report_count();
