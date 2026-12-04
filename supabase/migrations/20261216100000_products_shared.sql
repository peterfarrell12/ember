-- Every scanned barcode joins the database (owner's request, 3 December 2026).
--
-- `products` already keeps what a barcode lookup found on Open Food Facts, for the next person's scan. Two
-- things are added:
--
--   1. A product nobody knew can be typed from its label by the person who scanned it, and is then kept for
--      everyone (source 'user'). The row holds the product only: who added it is not recorded.
--   2. The app keeps a copy of the saved products and searches it on the device, so it asks for the rows
--      changed since its last visit. An index makes that cheap.
--
-- Still only the `product` server function reads and writes `products`.

create index if not exists products_changed on public.products (checked_at) where found and barcode is not null;

-- How many products each person added on a day, so one account cannot fill the database. It says how many,
-- never which: the products themselves carry no person. Rows older than a week are dropped as it is used.
create table public.product_adds (
  user_id uuid not null references auth.users on delete cascade,
  day     date not null default current_date,
  n       integer not null default 0,
  primary key (user_id, day)
);
alter table public.product_adds enable row level security;
-- no policies: nobody but the server reaches it
revoke all on public.product_adds from anon, authenticated;

create or replace function public.product_add_count(who uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  made integer;
begin
  delete from public.product_adds where day < current_date - 7;
  insert into public.product_adds as a (user_id, day, n)
  values (who, current_date, 1)
  on conflict (user_id, day) do update set n = a.n + 1
  returning n into made;
  return made;
end;
$$;
revoke all on function public.product_add_count(uuid) from public, anon, authenticated;
grant execute on function public.product_add_count(uuid) to service_role;
