# Ember's own plans, and switching them on

Owner's decisions, 2 December 2026:

| Plan | Price | Clients | Notes |
|---|---|---|---|
| Starter | €29.99 a month, plus VAT | 5 | 14 days free, card taken at the start |
| Pro | €99 a month, plus VAT | 50 | |
| Unlimited | €299 a month, plus VAT | no limit | retention view to come (feature 18) |
| Premium (everyday users) | €14.99 a month, VAT included | | 7 days free; not on sale until VAT is settled |

Every coach plan includes Premium for the coach and for each client while they are linked, and for 14 days after coaching ends. Pilot coaches keep a founding price for a year. A failed payment changes nothing for 14 days; after that the coach can still read everything and message clients, but cannot invite anyone or send new plans or library items until it is paid. A coach who moves to a smaller plan keeps every client and cannot add more until under its limit.

## Where it lives

- `web/src/app/plans.js`: names, limits and the words for where a person stands. The client limits must match the migration (`web/test/plans.test.mjs` checks).
- `supabase/migrations/20261209100000_coach_plans.sql`: the tier on `entitlements`, `my_plan()`, the limit in `coach_invite` and `coach_accept`, the lapse check in `coach_assign_put` and `coach_item_send`, `ember_settings` and `coach_founding`.
- `supabase/functions/pay/handler.js`: subscribe (with the trial), change, billing (Stripe's own page for the card, invoices and VAT number), and reading each subscription's tier from Stripe.
- `supabase/functions/pay/setup-prices.mjs`: makes the prices in a Stripe account by lookup key.
- `web/src/app/08o-pay.js`: the plan card (Payments, Settings, and when an invitation would go over the limit) and Premium on the client's side.

## Switching it on (the owner, in order)

1. **Stripe account.** In your existing Stripe login, create a new organisation and a new account in it for Ember. Turn on Connect for it (so coaches can connect their own accounts). Use test mode first.
2. **Prices.** On your own computer: `STRIPE_SECRET_KEY=sk_test_... node supabase/functions/pay/setup-prices.mjs`. It makes the three coach plans and nothing else; add `--premium` only once VAT is settled. Running it again changes nothing.
3. **Billing page.** In Stripe, Settings, Billing, Customer portal: allow updating the payment method, viewing invoices and adding a tax ID. Leave plan switching off there (Ember does that, so the client limit is checked).
4. **Secrets.** In Supabase, Edge Functions, Secrets: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (the endpoint points at `https://<project>.supabase.co/functions/v1/pay/hook`). Never paste them in a chat or commit them. Taking payments from clients (Stripe Connect) is off (the owner's decision, 3 December 2026): it switches on only when `STRIPE_CONNECT_WEBHOOK_SECRET` is also set, for a second endpoint for connected accounts at the same address. Until then a coach's Payments screen says it is coming later and offers no Stripe button.
5. **Founding price (optional).** If founding coaches get money off, make a coupon in Stripe (for example a percentage off, repeating for 12 months) and set `STRIPE_FOUNDING_COUPON` to its id. Without it, a founding coach's price is simply never moved for a year.
6. **Limits on.** Once a test coach has subscribed end to end, in the Supabase SQL editor:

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
