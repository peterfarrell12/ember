# Ember's own plans, and switching them on

Owner's decisions, 2 December 2026:

| Plan | Price | Clients | Notes |
|---|---|---|---|
| Starter | €29.99 a month, plus VAT | 5 | 14 days free, card taken at the start |
| Pro | €99 a month, plus VAT | 50 | |
| Unlimited | €299 a month, plus VAT | no limit | retention view to come (feature 18) |
| Premium (everyday users) | €14.99 a month, VAT included | | 7 days free; not on sale until VAT is settled |

Every coach plan includes Premium for the coach and for each client while they are linked, and for 14 days after coaching ends. Pilot coaches keep a founding price for a year. A failed payment changes nothing for 14 days; after that the coach can still read everything and message clients, but cannot invite anyone or send new plans or library items until it is paid. A coach who moves to a smaller plan keeps every client and cannot add more until under its limit.

## One place for the figures

Since 15 December 2026 the tiers, their prices and client limits, the free days and the days of grace are rows in the database, not code (`supabase/migrations/20270113100000_ember_plans.sql`): `ember_plans` holds a row a tier (name, amount in cents, currency, clients with empty meaning no limit, the order, on sale or not), and `ember_settings` holds `coach_trial_days`, `coach_grace_days` and `plan_sales`. The database's limit, the pay function and the app all read them (`plan_facts()`), so **a pricing decision is a change of figures and needs no release**. The figures written in `plans.js` and the pay function are only what stands until the database has answered; `web/test/plans.test.mjs` fails if they drift from the migration's first rows or from the prices on the landing page (`site/public/index.html`, which is still typed by hand).

```sql
-- a tier allows a different number of clients (no Stripe step: it applies at the next invitation)
update public.ember_plans set clients = 10, updated_at = now() where tier = 'starter';

-- a tier costs something else: change the row, then run the price script (step 2 below) so Stripe has the new
-- price under the same lookup key. People already paying stay on the price they started at.
update public.ember_plans set amount = 7900, updated_at = now() where tier = 'pro';

-- a new tier (then the price script), or one taken off sale (those on it keep it and its limit)
insert into public.ember_plans (tier, name, amount, clients, sort) values ('team', 'Team', 19900, 120, 3);
update public.ember_plans set on_sale = false, updated_at = now() where tier = 'starter';

-- the free days at the start (0 for none) and the days a failed payment changes nothing
update public.ember_settings set value = '7', updated_at = now() where key = 'coach_trial_days';
update public.ember_settings set value = '14', updated_at = now() where key = 'coach_grace_days';
```

The pay function keeps what it read for a minute. A tier cannot be deleted while anyone is on it.

## Who is offered a plan

`plan_sales` in `ember_settings` is `off`, `testers` or `on`. It starts on `testers`: plans are offered only to the accounts listed in `ember_plan_testers`, so the live project can run on Stripe's **test** keys without a real coach ever being shown a plan a test card would "pay" for. Everyone else sees no plan card and the server refuses them whatever the app asks. What someone already pays for is never hidden. Client limits follow the same line: with `coach_limits` on, they hold only a coach who can choose a plan or has one.

```sql
-- add a tester (their Ember account's email), or take one off
insert into public.ember_plan_testers (user_id, note)
select id, 'Stripe test, December 2026' from auth.users where email = '<their email>';
delete from public.ember_plan_testers where user_id = (select id from auth.users where email = '<their email>');

-- plans on sale to everyone (only with LIVE Stripe keys in the secrets), or to nobody
update public.ember_settings set value = '"on"', updated_at = now() where key = 'plan_sales';
update public.ember_settings set value = '"off"', updated_at = now() where key = 'plan_sales';
```

## When a plan's payment fails

Stripe's notice sets the plan to late. The coach is then told in three places: a line at the top of Coach Command ("Your Ember plan: the last payment did not go through. Nothing changes until 29 December." with Update card, which opens Stripe's billing page; never inside the phone apps, where it says the plan is managed on the website), one row in the bell, and one push notification of the kind `plan` ("A payment for your plan did not go through"), which they can turn off under Settings, Notifications. None of them says an amount. After the days of grace the line says what waits (inviting, and sending new things); paying clears all of it by itself. To try the lapse without waiting a fortnight, move the day back for one test account:

```sql
update public.entitlements set late_since = now() - interval '15 days'
where product = 'coach' and status = 'late' and user_id = (select id from auth.users where email = '<tester email>');
```

## Where it lives

- `supabase/migrations/20270113100000_ember_plans.sql`: `ember_plans`, the settings, `ember_plan_testers`, `plan_facts()`, `plan_sales_for()`, the limit and the lapse reading them, and the push for a failed payment.
- `web/src/app/plans.js`: the words for where a person stands, `setPlans` (takes the database's figures), `planAlert` (the failed-payment line and bell row).
- `supabase/migrations/20261209100000_coach_plans.sql`: the tier on `entitlements`, `my_plan()`, the limit in `coach_invite` and `coach_accept`, the lapse check in `coach_assign_put` and `coach_item_send`, `ember_settings` and `coach_founding`.
- `supabase/functions/pay/handler.js`: subscribe (with the trial), change, billing (Stripe's own page for the card, invoices and VAT number), and reading each subscription's tier from Stripe.
- `supabase/functions/pay/setup-prices.mjs`: makes the prices in a Stripe account by lookup key, from the database's rows when it is given the project's address.
- `web/src/app/08o-pay.js`: the plan card (Payments, Settings, and when an invitation would go over the limit), the line on Coach Command, and Premium on the client's side.
- Tests: `web/test/plans.test.mjs`, `supabase/tests/pay-handler.test.mjs`, `npm run test:plans` and `npm run test:pay` in `supabase/` (the whole run against a stand-in for Stripe, including a failed payment and the lapse).

## Switching it on (the owner, in order)

1. **Stripe account.** In your existing Stripe login, create a new organisation and a new account in it for Ember. Turn on Connect for it (so coaches can connect their own accounts). Use test mode first.
2. **Prices.** On your own computer, with the key in a file git ignores (`.env.stripe`, one line: `STRIPE_SECRET_KEY=sk_test_...`): `node --env-file=.env.stripe supabase/functions/pay/setup-prices.mjs`. It makes a price for each tier and nothing else; add `--premium` only once VAT is settled. Running it again changes nothing. With `SUPABASE_URL` and `SUPABASE_ANON_KEY` also set it reads the tiers from the live database, so after a change to `ember_plans` it makes the new price and moves the lookup key to it; without them it uses the migration's first rows.
3. **Billing page.** In Stripe, Settings, Billing, Customer portal: allow updating the payment method, viewing invoices and adding a tax ID. Leave plan switching off there (Ember does that, so the client limit is checked).
4. **Secrets.** In Supabase, Edge Functions, Secrets: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (the endpoint points at `https://<project>.supabase.co/functions/v1/pay/hook`). Never paste them in a chat or commit them. Taking payments from clients (Stripe Connect) is off (the owner's decision, 3 December 2026): it switches on only when `STRIPE_CONNECT_WEBHOOK_SECRET` is also set, for a second endpoint for connected accounts at the same address. Until then a coach's Payments screen says it is coming later and offers no Stripe button.
5. **Founding price (optional).** If founding coaches get money off, make a coupon in Stripe (for example a percentage off, repeating for 12 months) and set `STRIPE_FOUNDING_COUPON` to its id. Without it, a founding coach's price is simply never moved for a year.
6. **Limits on.** Once a test coach has subscribed end to end, in the Supabase SQL editor (while `plan_sales` is `testers` this holds testers and anyone with a plan, nobody else):

```sql
update public.ember_settings set value = 'true', updated_at = now() where key = 'coach_limits';
```

Until this is done every coach keeps working as before, with no limit. Gift the pilot coaches (below) before turning it on, or they will be asked to choose a plan.

7. **VAT.** Once registered, set `STRIPE_TAX` to `on` and turn on Stripe Tax (0.5% of each sale). Coach prices are business prices (VAT added; a coach with an EU VAT number pays none under reverse charge). Premium is a consumer price (VAT included). Selling Premium to UK consumers needs UK VAT registration from the first sale: ask the accountant.

## The owner's SQL

```sql
-- give a pilot coach a plan, free, until a date
insert into public.entitlements (user_id, product, source, status, tier, period_end)
values ('<coach user id>', 'coach', 'gift', 'active', 'pro', '2027-02-01')
on conflict (user_id, product) do update set source = 'gift', status = 'active', tier = excluded.tier, period_end = excluded.period_end;

-- mark a founding coach (their price is kept for a year from now)
insert into public.coach_founding (coach_id, note) values ('<coach user id>', 'January pilot');

-- who is on what
select u.email, e.tier, e.source, e.status, e.trial, e.period_end, public.coach_clients_used(e.user_id) as clients
from public.entitlements e join auth.users u on u.id = e.user_id where e.product = 'coach';
```

A gifted coach who later subscribes is moved onto the paid plan by Stripe's notice; the gift row is replaced.

## Moving to the company's Stripe account later

New keys in the Supabase secrets, run `setup-prices.mjs` once with the new key, and new webhook endpoints. Coaches reconnect their own Stripe account (their account stays theirs; only the link to Ember's platform is redone). Subscriptions to Ember are moved with Stripe's account data migration, or restarted. Check Stripe's current rules for moving from a sole trader to a company when it happens.
