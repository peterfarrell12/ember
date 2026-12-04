-- A shared product is hidden once three different people say it is wrong, and not before.
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/products-hidden.sql
begin;
set local client_min_messages = warning;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000a0001', 'one@test.invalid'),
  ('00000000-0000-0000-0000-0000000a0002', 'two@test.invalid'),
  ('00000000-0000-0000-0000-0000000a0003', 'three@test.invalid');
insert into public.products (key, barcode, source, found, name, kcal, protein, carbs, fat, checked_at) values
  ('ean:5391234500017', '5391234500017', 'user', true, 'Typed by a person', 200, 10, 20, 9, now() - interval '2 days'),
  ('ean:05000159461122', '05000159461122', 'openfoodfacts', true, 'From Open Food Facts', 481, 9, 61, 22, now() - interval '2 days');

create function pg_temp.report(u uuid, p text) returns void language sql as $$
  insert into public.product_reports (user_id, product, shown) values (u, p, '{}'::jsonb);
$$;
create function pg_temp.hidden(k text) returns boolean language sql as $$
  select hidden from public.products where key = k;
$$;

do $$
begin
  -- one person, three times: nothing is hidden
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0001', 'o5391234500017');
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0001', 'o5391234500017');
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0001', '5391234500017');
  if pg_temp.hidden('ean:5391234500017') then raise exception 'one person hid a product'; end if;
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0002', 'o5391234500017');
  if pg_temp.hidden('ean:5391234500017') then raise exception 'two people hid a product'; end if;
  -- a third person: hidden, and its time moves so devices hear of it
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0003', 'o5391234500017');
  if not pg_temp.hidden('ean:5391234500017') then raise exception 'three people did not hide the product'; end if;
  if (select checked_at from public.products where key = 'ean:5391234500017') < now() - interval '1 minute' then
    raise exception 'a hidden product kept its old time';
  end if;
  -- what Open Food Facts gave is never hidden this way (its barcode has a leading zero the app drops)
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0001', 'o5000159461122');
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0002', 'o5000159461122');
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0003', 'o5000159461122');
  if pg_temp.hidden('ean:05000159461122') then raise exception 'an Open Food Facts product was hidden'; end if;
  -- a report about a food from the app's own lists touches nothing
  perform pg_temp.report('00000000-0000-0000-0000-0000000a0001', 'b123');
end $$;

select 'all checks passed' as products_hidden;
rollback;
