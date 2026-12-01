-- Payments, through Stripe.
--
-- Two kinds of payment, kept apart:
--   a client pays their coach   The money goes straight to the coach's own Stripe account (a "direct charge"
--                               on a connected account). Ember is not the seller and takes no cut unless the
--                               owner sets one. pay_accounts, pay_offers, pay_requests, pay_receipts.
--   an account pays Ember       A subscription on Ember's own Stripe account: the coach tools, or a paid tier
--                               for everyday users. entitlements.
--
-- No card number, bank detail or billing address is ever stored here: those stay with Stripe. What Ember
-- keeps is who asked whom for how much, whether it is being paid, and Stripe's own identifiers.
--
-- Every row is written by the `pay` server function (with the service role) on the word of Stripe's signed
-- notices, never by the app: nobody can mark themselves as paid. The one exception is a coach's own price
-- list (pay_offers), which the coach edits directly.

-- A coach's Stripe account, once they have connected one.
create table public.pay_accounts (
  coach_id       uuid primary key references auth.users on delete cascade,
  stripe_account text not null unique,
  ready          boolean not null default false,   -- Stripe will take payments for this account
  submitted      boolean not null default false,   -- the coach has finished Stripe's own form
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- What a coach sells: a price list of their own making. Amounts are in the currency's smallest unit (cents,
-- pence), as Stripe counts them.
create table public.pay_offers (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null references auth.users on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  amount     integer not null check (amount between 100 and 500000),
  currency   text not null check (currency in ('eur', 'gbp')),
  every      text not null check (every in ('once', 'week', 'month')),
  trial_days integer not null default 0 check (trial_days between 0 and 30),
  created_at timestamptz not null default now(),
  check (every <> 'once' or trial_days = 0)
);
create index pay_offers_coach on public.pay_offers (coach_id, created_at);

-- A coach asking one person to pay. `code` is in the link the coach sends them. The terms are copied from
-- the offer at the time, so changing the price list later does not change what somebody agreed to.
--   open        sent, not paid yet          withdrawn   taken back by the coach before it was paid
--   paid        a one-off, paid             ended       a subscription that has stopped
--   active      a subscription, being paid  late        a subscription whose last payment failed
--   cancelling  a subscription that stops at the end of the period already paid for
create table public.pay_requests (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique check (char_length(code) between 20 and 64),
  coach_id            uuid not null references auth.users on delete cascade,
  link_id             uuid references public.coach_links on delete set null,
  client_id           uuid references auth.users on delete set null,
  coach_name          text not null default '' check (char_length(coach_name) <= 40),
  name                text not null check (char_length(name) between 1 and 60),
  amount              integer not null check (amount between 100 and 500000),
  currency            text not null check (currency in ('eur', 'gbp')),
  every               text not null check (every in ('once', 'week', 'month')),
  trial_days          integer not null default 0,
  status              text not null default 'open'
                      check (status in ('open', 'withdrawn', 'paid', 'active', 'late', 'cancelling', 'ended')),
  period_end          timestamptz,
  stripe_customer     text,
  stripe_subscription text,
  stripe_payment      text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index pay_requests_coach on public.pay_requests (coach_id, created_at desc);
create index pay_requests_client on public.pay_requests (client_id) where client_id is not null;
create index pay_requests_sub on public.pay_requests (stripe_subscription) where stripe_subscription is not null;
create index pay_requests_payment on public.pay_requests (stripe_payment) where stripe_payment is not null;

-- Money a coach has received, one row for each payment Stripe reports (and a negative one for a refund), so
-- a coach can see their income without Ember asking Stripe each time. The id is Stripe's own, so the same
-- notice arriving twice counts once.
create table public.pay_receipts (
  id         text primary key,
  request_id uuid references public.pay_requests on delete set null,
  coach_id   uuid not null references auth.users on delete cascade,
  amount     integer not null,
  currency   text not null,
  at         timestamptz not null
);
create index pay_receipts_coach on public.pay_receipts (coach_id, at desc);

-- What an account has paid Ember for. `source` says where it was bought: a paid tier bought in the iPhone or
-- Android app must go through the store, so those two are named here ahead of being built.
create table public.entitlements (
  user_id             uuid not null references auth.users on delete cascade,
  product             text not null check (product in ('coach', 'plus')),
  source              text not null check (source in ('stripe', 'apple', 'google')),
  status              text not null check (status in ('active', 'late', 'cancelling', 'ended')),
  period_end          timestamptz,
  stripe_customer     text,
  stripe_subscription text,
  updated_at          timestamptz not null default now(),
  primary key (user_id, product)
);
create index entitlements_sub on public.entitlements (stripe_subscription) where stripe_subscription is not null;

-- Stripe's notices that have been dealt with. Stripe sends a notice again if it is unsure it arrived.
create table public.pay_events (
  id text primary key,
  at timestamptz not null default now()
);

alter table public.pay_accounts enable row level security;
alter table public.pay_offers enable row level security;
alter table public.pay_requests enable row level security;
alter table public.pay_receipts enable row level security;
alter table public.entitlements enable row level security;
alter table public.pay_events enable row level security;

revoke all on public.pay_accounts, public.pay_requests, public.pay_receipts, public.entitlements, public.pay_events
  from anon, authenticated;
revoke all on public.pay_offers from anon;

-- A coach sees whether their own Stripe account is ready.
grant select (coach_id, ready, submitted, updated_at) on public.pay_accounts to authenticated;
create policy pay_accounts_own on public.pay_accounts for select to authenticated
  using (coach_id = (select auth.uid()));

-- A coach keeps their own price list.
grant select, insert, delete on public.pay_offers to authenticated;
create policy pay_offers_read on public.pay_offers for select to authenticated
  using (coach_id = (select auth.uid()));
create policy pay_offers_add on public.pay_offers for insert to authenticated
  with check (coach_id = (select auth.uid()));
create policy pay_offers_remove on public.pay_offers for delete to authenticated
  using (coach_id = (select auth.uid()));

-- A request is seen by the coach who made it and the person it was made for, and by nobody else. Stripe's
-- identifiers are not among the columns either may read.
grant select (id, code, coach_id, link_id, client_id, coach_name, name, amount, currency, every, trial_days,
              status, period_end, created_at, updated_at)
  on public.pay_requests to authenticated;
create policy pay_requests_mine on public.pay_requests for select to authenticated
  using (coach_id = (select auth.uid()) or client_id = (select auth.uid()));

-- A coach sees their own income.
grant select on public.pay_receipts to authenticated;
create policy pay_receipts_own on public.pay_receipts for select to authenticated
  using (coach_id = (select auth.uid()));

-- An account sees what it has paid Ember for.
grant select (user_id, product, source, status, period_end, updated_at) on public.entitlements to authenticated;
create policy entitlements_own on public.entitlements for select to authenticated
  using (user_id = (select auth.uid()));
