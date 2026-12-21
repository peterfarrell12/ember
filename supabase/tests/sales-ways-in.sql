-- Sales, rebuilt (round 3): a lead who pays through a coach's Stripe link (sales_stripe_paid).
-- Runs in one transaction and rolls everything back. Against the local Supabase:
--   psql "$(npx supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/sales-ways-in.sql
-- Each check raises an exception when it fails, so a clean run prints only "all checks passed".
begin;
set local client_min_messages = warning;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, true),
         set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.refused(q text, why text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like '%' || why || '%';
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000bc1', 'owner@waysin.invalid'),
  ('00000000-0000-0000-0000-000000000bc2', 'stranger@waysin.invalid');

do $$
declare
  w constant uuid := '00000000-0000-0000-0000-000000000bc1';
  r jsonb;
  r2 jsonb;
  had uuid;
  n int;
begin
  perform pg_temp.as_user(w::text);
  perform public.sales_settings_save(jsonb_build_object('offers', jsonb_build_array(
    jsonb_build_object('id', 'o12wk', 'n', '12-week transformation', 'value', 600, 'sp', 'price_once12'))));
  had := (public.sales_lead_save(w, null, '{"first":"Conor","email":"conor@example.ie"}') ->> 'id')::uuid;

  -- nobody signed in can call it: it is the server's
  set local role authenticated;
  assert pg_temp.refused($q$select public.sales_stripe_paid('00000000-0000-0000-0000-000000000bc1', '{}')$q$, 'permission denied'),
    'a signed-in person cannot write a payment from Stripe';
  reset role;
  set local role service_role;

  -- someone new pays through the link: made a lead, won, a sale named for the offer, a payment from Stripe
  r := public.sales_stripe_paid(w, '{"ref":"cs_test_1","email":"Aoife@Example.ie","name":"Aoife  Brennan","amount":60000,"currency":"eur","price":"price_once12"}');
  assert (r ->> 'new')::boolean and (r ->> 'won')::boolean, 'a new lead, won';
  assert (select first || ' ' || last || ' ' || src || ' ' || kind from public.coach_leads where id = (r ->> 'lead')::uuid)
         = 'Aoife Brennan stripe won', 'named as on Stripe''s page, from Stripe, in Won';
  assert (select offer || ' ' || value from public.coach_sales where id = (r ->> 'sale')::uuid) = '12-week transformation 600.00',
    'the sale names the offer and what it is worth';
  assert (select amount || ' ' || currency || ' ' || src || ' ' || ref from public.coach_sale_payments where sale_id = (r ->> 'sale')::uuid)
         = '600.00 EUR stripe stripe:cs_test_1', 'the payment is Stripe''s, with its session';
  assert not exists (select 1 from public.coach_lead_events where lead_id = (r ->> 'lead')::uuid and kind = 'paid' and body ? 'amount'),
    'the timeline names no amount';

  -- the same session again changes nothing
  r2 := public.sales_stripe_paid(w, '{"ref":"cs_test_1","email":"aoife@example.ie","amount":60000,"currency":"eur"}');
  assert (r2 ->> 'seen')::boolean, 'seen';
  assert (select count(*) from public.coach_sale_payments where ws = w) = 1, 'one payment';

  -- a lead already there is found by their email; a later payment of a won lead goes on the same sale
  r := public.sales_stripe_paid(w, '{"ref":"cs_test_2","email":"conor@example.ie","amount":15000,"currency":"eur","price":"price_unknown"}');
  assert (r ->> 'lead')::uuid = had and not (r ->> 'new')::boolean, 'Conor was found, not made again';
  assert (select value from public.coach_sales where id = (r ->> 'sale')::uuid) = 150, 'no offer: worth what was paid';
  r2 := public.sales_stripe_paid(w, '{"ref":"cs_test_3","email":"conor@example.ie","amount":15000,"currency":"eur"}');
  assert r2 ->> 'sale' = r ->> 'sale' and not (r2 ->> 'won')::boolean, 'the second payment is on the same sale';
  select count(*) into n from public.coach_sales where lead_id = had;
  assert n = 1, 'one sale';

  -- nothing paid, no email, or another workspace: refused
  assert pg_temp.refused($q$select public.sales_stripe_paid('00000000-0000-0000-0000-000000000bc1', '{"ref":"cs_x","email":"a@b.ie","amount":0,"currency":"eur"}')$q$, 'bad_payment'), 'nothing paid';
  assert pg_temp.refused($q$select public.sales_stripe_paid('00000000-0000-0000-0000-000000000bc1', '{"ref":"cs_y","email":"","amount":100,"currency":"eur"}')$q$, 'no_email'), 'no email';
  assert pg_temp.refused($q$select public.sales_stripe_paid('00000000-0000-0000-0000-0000000fffff', '{"ref":"cs_z","email":"a@b.ie","amount":100,"currency":"eur"}')$q$, 'not_found'), 'no such workspace';
  reset role;

  -- the coach reads the figures as ever: the Stripe payment counts as cash collected
  perform pg_temp.as_user(w::text);
  set local role authenticated;
  assert exists (select 1 from jsonb_array_elements(public.sales_lead((r ->> 'lead')::uuid, null) -> 'events') e where e ->> 'kind' = 'paid'),
    'the payment is on their timeline';
  reset role;
end;
$$;

select 'all checks passed' as result;
rollback;
