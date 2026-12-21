// The `pay` server function against a stand-in for Stripe: a coach's own Stripe account, asking someone to
// pay, the hand-over to Stripe's page, Stripe's signed notices, stopping, and Ember's own subscriptions.
// No network, no database, no money.
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  createHandler,
  signedByStripe,
  formFields,
  subState,
  invoiceSub,
  tierOf,
  PLAN_KEYS,
  API,
  VERSION,
} from "../functions/pay/handler.js";

const KEY = "sk_test_the_secret_key";
const HOOK = "whsec_platform";
const HOOK_CONNECT = "whsec_connect";
const APP = "https://ember.example/";
const SELF = "https://project.example/functions/v1/pay";
const NOW = Date.parse("2026-12-02T10:00:00Z");
const END = Math.floor(Date.parse("2027-01-02T10:00:00Z") / 1000);
const U = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const COACH = U(1),
  CLIENT = U(2),
  OTHER = U(3),
  OFFER = U(4),
  LINK = U(5),
  ONCE = U(6);

const PRICE = (id, lookup_key, unit_amount, tax_behavior) => ({
  id,
  lookup_key,
  active: true,
  unit_amount,
  currency: "eur",
  recurring: { interval: "month" },
  tax_behavior,
});
const ON_SALE = [
  PRICE("price_starter", "ember_coach_starter_month", 2999, "exclusive"),
  PRICE("price_pro", "ember_coach_pro_month", 9900, "exclusive"),
  PRICE("price_unlimited", "ember_coach_unlimited_month", 29900, "exclusive"),
];
function setup({
  set = true,
  connect = true,
  prices = {},
  feePercent = 0,
  foundingCoupon = "",
  founding = [],
  tax = false,
  plans = null,
  sellTo = null,
  payTo = null,
} = {}) {
  const t = {
    accounts: new Map(), // coach id -> row
    offers: new Map([
      [
        OFFER,
        {
          id: OFFER,
          coach_id: COACH,
          name: "Monthly coaching",
          amount: 12000,
          currency: "eur",
          every: "month",
          trial_days: 7,
        },
      ],
      [
        ONCE,
        {
          id: ONCE,
          coach_id: COACH,
          name: "Six-week plan",
          amount: 9000,
          currency: "gbp",
          every: "once",
          trial_days: 0,
        },
      ],
    ]),
    links: new Map([
      [
        LINK,
        {
          id: LINK,
          coach_id: COACH,
          client_id: CLIENT,
          status: "active",
          coach_name: "Cillian",
        },
      ],
    ]),
    requests: new Map(),
    receipts: new Map(),
    ents: new Map(),
    events: new Set(),
    facts: new Map(), // "term:<id>" or "part:<sale>:<ref>" -> what pay_ask_facts would answer
    closed: new Set(), // terms that have closed (pay_term_stale)
    calls: [],
    // Stripe's side
    stripe: {
      accounts: {},
      subs: {},
      n: 0,
      prices: [...ON_SALE],
      refunded: {},
      invoiceOf: {},
    },
    clock: { now: NOW },
  };
  let n = 0;
  const reply = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  const find = (map, test) => [...map.values()].find(test) || null;
  const copy = (x) => (x ? { ...x } : null);
  const h = createHandler({
    secretKey: set ? KEY : "",
    hookSecrets: [HOOK, connect ? HOOK_CONNECT : ""],
    selfUrl: SELF,
    appUrls: [APP, "http://localhost:8765/"],
    prices,
    feePercent,
    foundingCoupon,
    tax,
    now: () => t.clock.now,
    random: () => "codecodecodecodecode" + String(1000 + n++),
    whoIs: async (token) =>
      ({
        "coach-token": { id: COACH },
        "client-token": { id: CLIENT },
        "other-token": { id: OTHER },
      })[token] || null,
    db: {
      getAccount: async (id) => copy(t.accounts.get(id)),
      accountByStripe: async (acct) =>
        copy(find(t.accounts, (a) => a.stripe_account === acct)),
      putAccount: async (id, a) =>
        void t.accounts.set(id, { coach_id: id, ...a }),
      setAccountState: async (acct, s) => {
        const a = find(t.accounts, (x) => x.stripe_account === acct);
        if (a) Object.assign(a, s);
      },
      getOffer: async (id) => copy(t.offers.get(id)),
      getLink: async (id) => copy(t.links.get(id)),
      addRequest: async (row) => {
        const r = { id: U(String.fromCharCode(97 + t.requests.size)), ...row };
        t.requests.set(r.id, r);
        return copy(r);
      },
      getRequest: async (id) => copy(t.requests.get(id)),
      requestByCode: async (code) =>
        copy(find(t.requests, (r) => r.code === code)),
      requestBySub: async (sub) =>
        copy(find(t.requests, (r) => r.stripe_subscription === sub)),
      requestByPayment: async (pi) =>
        copy(find(t.requests, (r) => r.stripe_payment === pi)),
      requestsOfLink: async (link) =>
        [...t.requests.values()].filter((r) => r.link_id === link).map(copy),
      requestsOf: async (u) =>
        [...t.requests.values()]
          .filter((r) => r.coach_id === u || r.client_id === u)
          .map(copy),
      setRequest: async (id, patch) =>
        void Object.assign(t.requests.get(id), patch),
      putReceipt: async (r) => void t.receipts.set(r.id, { ...r }),
      getEntitlement: async (u, p) => copy(t.ents.get(u + ":" + p)),
      entitlementBySub: async (sub) =>
        copy(find(t.ents, (e) => e.stripe_subscription === sub)),
      entitlementsOf: async (u) =>
        [...t.ents.values()].filter((e) => e.user_id === u).map(copy),
      putEntitlement: async (e) =>
        void t.ents.set(e.user_id + ":" + e.product, { ...e }),
      foundingOf: async (u) => (founding.includes(u) ? { coach_id: u } : null),
      // the one place the figures live (ember_plans, ember_settings), when the test gives it
      ...(plans ? { plans: async () => plans } : {}),
      ...(sellTo ? { salesFor: async (u) => sellTo.includes(u) } : {}),
      salesStripePaid: async (ws, p) => void (t.salesPaid = [...(t.salesPaid || []), { ws, ...p }]),
      ...(payTo ? { payFor: async (u) => payTo.includes(u) } : {}),
      askFacts: async (coach, term, sale, ref) =>
        coach === COACH
          ? copy(
              t.facts.get(term ? "term:" + term : "part:" + sale + ":" + ref),
            )
          : null,
      openAsk: async (coach, term, sale, ref) =>
        copy(
          find(
            t.requests,
            (r) =>
              r.coach_id === coach &&
              (["open", "active", "late"].includes(r.status) ||
                (r.status === "cancelling" && r.stop_on)) &&
              (term
                ? r.term_id === term
                : r.sale_id === sale && r.part_ref === ref),
          ),
        ),
      getReceipt: async (id) => copy(t.receipts.get(id)),
      staleTermAsks: async (coach) =>
        [...t.requests.values()]
          .filter(
            (r) =>
              r.coach_id === coach &&
              t.closed.has(r.term_id) &&
              (["open", "active", "late"].includes(r.status) ||
                (r.status === "cancelling" && r.stop_on)),
          )
          .map(copy),
      seenEvent: async (id) => t.events.has(id),
      markEvent: async (id) => void t.events.add(id),
    },
    fetch: async (url, init = {}) => {
      const body = Object.fromEntries(new URLSearchParams(init.body || ""));
      const path = url.replace(API, "").split("?")[0];
      t.calls.push({
        method: init.method,
        path,
        body,
        headers: init.headers,
        url,
      });
      const S = t.stripe;
      if (S.down) throw new Error("network");
      if (path === "/accounts") {
        const id = "acct_" + ++S.n;
        S.accounts[id] = {
          id,
          charges_enabled: false,
          details_submitted: false,
        };
        return reply(200, S.accounts[id]);
      }
      if (path.startsWith("/accounts/")) return reply(200, S.accounts[path.slice(10)] || {});
      if (path === "/account_links") return reply(200, { url: "https://connect.stripe.example/setup/" + body.account });
      if (path === "/checkout/sessions") return reply(200, { id: "cs_" + ++S.n, url: "https://checkout.stripe.example/c/cs_" + S.n });
      // a coach's own account (Sales: their prices, a payment link each, and a lead's paid session)
      const acct = init.headers && init.headers["Stripe-Account"];
      if (acct && path === "/prices") return reply(200, { data: S.coachPrices || [] });
      if (acct && path.startsWith("/prices/")) {
        const p = (S.coachPrices || []).find((x) => x.id === path.slice(8));
        return p ? reply(200, p) : reply(404, { error: { message: "No such price" } });
      }
      if (acct && path === "/payment_links") return reply(200, { id: "plink_" + ++S.n, url: "https://buy.stripe.example/" + body["line_items[0][price]"] });
      if (acct && path.startsWith("/checkout/sessions/")) {
        const cs = (S.sessions || {})[path.slice(19)];
        return cs ? reply(200, cs) : reply(404, { error: { message: "No such session" } });
      }
      if (path === "/prices") {
        const key = new URL(url).searchParams.get("lookup_keys[0]");
        return reply(200, {
          data: S.prices.filter((p) => p.lookup_key === key),
        });
      }
      if (path.startsWith("/prices/")) {
        const p = S.prices.find((x) => x.id === path.slice(8));
        return p
          ? reply(200, p)
          : reply(404, { error: { message: "No such price" } });
      }
      if (path === "/refunds")
        return reply(200, {
          id: "re_" + ++S.n,
          status: "succeeded",
          amount: Number(body.amount),
        });
      if (path === "/invoice_payments") {
        const q = new URL(url).searchParams;
        if (q.get("invoice"))
          return reply(200, {
            data: [
              {
                payment: {
                  type: "payment_intent",
                  payment_intent: "pi_of_" + q.get("invoice"),
                },
              },
            ],
          });
        const inv = S.invoiceOf[q.get("payment[payment_intent]")];
        return reply(200, { data: inv ? [{ invoice: inv }] : [] });
      }
      if (path.startsWith("/payment_intents/"))
        return reply(200, {
          id: path.slice(17),
          latest_charge: { amount_refunded: S.refunded[path.slice(17)] || 0 },
        });
      if (path === "/disputes")
        return reply(200, {
          data: [
            {
              id: "dp_1",
              amount: 12000,
              currency: "eur",
              status: "needs_response",
              reason: "fraudulent",
              created: Math.floor(NOW / 1000),
              evidence_details: { due_by: END },
            },
          ],
        });
      if (path === "/payouts")
        return reply(200, {
          data: [
            {
              id: "po_1",
              amount: 30000,
              currency: "eur",
              status: "paid",
              arrival_date: Math.floor(NOW / 1000),
            },
          ],
        });
      if (path === "/balance")
        return reply(200, {
          available: [{ amount: 5000, currency: "eur" }],
          pending: [{ amount: 1200, currency: "eur" }],
        });
      if (path === "/billing_portal/sessions")
        return reply(200, {
          url: "https://billing.stripe.example/" + body.customer,
        });
      if (path.startsWith("/subscriptions/")) {
        const id = path.slice(15),
          sub = S.subs[id];
        if (!sub)
          return reply(404, { error: { message: "No such subscription" } });
        if (init.method === "DELETE")
          Object.assign(sub, { status: "canceled" });
        if (init.method === "POST") {
          if (body.cancel_at) sub.cancel_at = Number(body.cancel_at);
          else sub.cancel_at_period_end = body.cancel_at_period_end === "true";
          if (body["items[0][price]"]) {
            const p = S.prices.find((x) => x.id === body["items[0][price]"]);
            sub.items = {
              data: [
                { id: body["items[0][id]"], price: p, current_period_end: END },
              ],
            };
            sub.metadata = { ...sub.metadata, tier: body["metadata[tier]"] };
            sub.proration = body.proration_behavior;
          }
        }
        return reply(200, sub);
      }
      return reply(404, { error: { message: "unknown" } });
    },
  });
  /** a notice as Stripe would send it, signed for one of Ember's endpoints */
  const notice = (
    event,
    { secret = HOOK_CONNECT, at = t.clock.now, tamper = false } = {},
  ) => {
    const raw = JSON.stringify(event),
      ts = Math.floor(at / 1000);
    const v1 = createHmac("sha256", secret)
      .update(ts + "." + raw)
      .digest("hex");
    return h.hook({
      raw: tamper ? raw.replace("12000", "1") : raw,
      signature: `t=${ts},v1=${v1},v0=ignored`,
    });
  };
  /** the coach has a Stripe account that takes payments */
  const withAccount = (ready = true) => {
    t.stripe.accounts.acct_9 = {
      id: "acct_9",
      charges_enabled: ready,
      details_submitted: ready,
    };
    t.accounts.set(COACH, {
      coach_id: COACH,
      stripe_account: "acct_9",
      ready,
      submitted: ready,
    });
  };
  return { h, t, notice, withAccount };
}
const post = (h, token, body) => h.handle({ token, body });
const last = (t, path) => t.calls.filter((c) => c.path === path).at(-1);
let seq = 0;
const ev = (type, object, account) => ({
  id: "evt_" + ++seq,
  type,
  created: Math.floor(NOW / 1000),
  ...(account ? { account } : {}),
  data: { object },
});

test("a notice counts only if Stripe signed that exact body, recently, for one of Ember's endpoints", async () => {
  const raw = '{"id":"evt_1","amount":12000}',
    ts = Math.floor(NOW / 1000),
    sign = (secret, t = ts, body = raw) =>
      createHmac("sha256", secret)
        .update(t + "." + body)
        .digest("hex");
  assert.equal(
    await signedByStripe(
      raw,
      `t=${ts},v1=${sign(HOOK)}`,
      [HOOK, HOOK_CONNECT],
      NOW,
    ),
    true,
  );
  assert.equal(
    await signedByStripe(
      raw,
      `t=${ts},v1=${sign(HOOK_CONNECT)},v0=old`,
      [HOOK, HOOK_CONNECT],
      NOW,
    ),
    true,
  );
  assert.equal(
    await signedByStripe(
      raw,
      `t=${ts},v1=${sign("whsec_someone_else")}`,
      [HOOK, HOOK_CONNECT],
      NOW,
    ),
    false,
  );
  assert.equal(
    await signedByStripe(
      raw.replace("12000", "1"),
      `t=${ts},v1=${sign(HOOK)}`,
      [HOOK],
      NOW,
    ),
    false,
    "a changed body",
  );
  assert.equal(
    await signedByStripe(
      raw,
      `t=${ts},v1=${sign(HOOK)}`,
      [HOOK],
      NOW + 6 * 60 * 1000,
    ),
    false,
    "an old notice replayed",
  );
  assert.equal(
    await signedByStripe(raw, `t=${ts},v0=${sign(HOOK)}`, [HOOK], NOW),
    false,
    "only v1 counts",
  );
  assert.equal(await signedByStripe(raw, "", [HOOK], NOW), false);
  assert.equal(
    await signedByStripe(raw, `t=${ts},v1=${sign("")}`, ["", ""], NOW),
    false,
    "no secret set means nothing is trusted",
  );
});

test("Stripe's form fields, and reading a subscription from an older or a newer version of its interface", () => {
  assert.equal(
    decodeURIComponent(
      formFields({
        mode: "payment",
        line_items: [{ quantity: 1, price_data: { currency: "eur" } }],
        skip: "",
        none: null,
      }).toString(),
    ),
    "mode=payment&line_items[0][quantity]=1&line_items[0][price_data][currency]=eur",
  );
  assert.deepEqual(subState({ status: "active", current_period_end: END }), {
    status: "active",
    period_end: END * 1000,
  });
  assert.deepEqual(
    subState({
      status: "trialing",
      items: { data: [{ current_period_end: END }] },
    }),
    { status: "active", period_end: END * 1000 },
  );
  assert.equal(
    subState({ status: "active", cancel_at_period_end: true }).status,
    "cancelling",
  );
  assert.equal(subState({ status: "past_due" }).status, "late");
  assert.equal(subState({ status: "unpaid" }).status, "late");
  assert.equal(subState({ status: "canceled" }).status, "ended");
  assert.equal(invoiceSub({ subscription: "sub_1" }), "sub_1");
  assert.equal(
    invoiceSub({ parent: { subscription_details: { subscription: "sub_2" } } }),
    "sub_2",
  );
  assert.equal(invoiceSub({}), "");
});

test("with Connect left off, coaches cannot start taking payments from clients, and the app is told so", async () => {
  const { h, t } = setup({ connect: false });
  const acc = (await post(h, "coach-token", { action: "account" })).body;
  assert.equal(acc.set_up, true);
  assert.equal(acc.connect, false);
  const r = await post(h, "coach-token", { action: "connect", back: APP });
  assert.equal(r.status, 503);
  assert.equal(r.body.error.code, "connect_off");
  assert.equal(t.calls.length, 0, "Stripe is never asked to make an account");
});

test("nothing works without being signed in to Ember, and nothing is on sale until Stripe is set up", async () => {
  const { h } = setup();
  for (const action of [
    "account",
    "connect",
    "request",
    "stop",
    "leaving",
    "plans",
    "subscribe",
  ])
    assert.equal((await post(h, "", { action })).status, 401);
  const off = setup({ set: false });
  assert.deepEqual(
    (await post(off.h, "coach-token", { action: "account" })).body,
    {
      set_up: false,
      connect: false,
      connected: false,
      ready: false,
      submitted: false,
      fee: 0,
    },
  );
  assert.equal(
    (await post(off.h, "coach-token", { action: "connect" })).body.error.code,
    "not_set_up",
  );
  assert.equal(
    (
      await post(off.h, "coach-token", {
        action: "subscribe",
        product: "coach",
      })
    ).body.error.code,
    "not_set_up",
  );
  assert.equal(
    (await off.notice(ev("account.updated", { id: "acct_1" }))).status,
    400,
  );
  assert.equal(off.t.calls.length, 0, "Stripe is never called");
});

test("a coach connects a Stripe account of their own: they pay Stripe's fees, Stripe carries the risk, and it is made once", async () => {
  const { h, t } = setup();
  const r = await post(h, "coach-token", {
    action: "connect",
    back: "https://evil.example/",
  });
  assert.equal(r.body.url, "https://connect.stripe.example/setup/acct_1");
  const made = t.calls[0];
  assert.deepEqual([made.method, made.path], ["POST", "/accounts"]);
  assert.equal(made.body["controller[fees][payer]"], "account");
  assert.equal(made.body["controller[losses][payments]"], "stripe");
  assert.equal(made.body["controller[stripe_dashboard][type]"], "full");
  assert.equal(made.body["metadata[ember_user]"], COACH);
  assert.equal(made.headers.Authorization, "Bearer " + KEY);
  assert.equal(made.headers["Stripe-Version"], VERSION);
  assert.equal(made.headers["Idempotency-Key"], "ember-account-" + COACH);
  const link = last(t, "/account_links").body;
  assert.equal(link.type, "account_onboarding");
  assert.equal(
    link.return_url,
    SELF + "/back?" + new URLSearchParams({ to: APP, r: "connected" }),
    "only ever back to Ember",
  );
  assert.equal(
    link.refresh_url,
    SELF + "/back?" + new URLSearchParams({ to: APP, r: "again" }),
  );
  assert.ok(
    !JSON.stringify(r.body).includes(KEY),
    "the secret key never leaves the server",
  );
  assert.deepEqual(t.accounts.get(COACH), {
    coach_id: COACH,
    stripe_account: "acct_1",
    ready: false,
    submitted: false,
  });
  // going back to finish the form does not make a second account
  await post(h, "coach-token", { action: "connect", back: "app" });
  assert.equal(t.calls.filter((c) => c.path === "/accounts").length, 1);
  assert.match(
    last(t, "/account_links").body.return_url,
    /to=app&r=connected$/,
  );
  // back from Stripe's form: the app asks, and Ember asks Stripe
  assert.equal(
    (await post(h, "coach-token", { action: "account" })).body.ready,
    false,
  );
  Object.assign(t.stripe.accounts.acct_1, {
    charges_enabled: true,
    details_submitted: true,
  });
  assert.deepEqual((await post(h, "coach-token", { action: "account" })).body, {
    set_up: true,
    connect: true,
    connected: true,
    ready: true,
    submitted: true,
    fee: 0,
  });
  assert.equal(t.accounts.get(COACH).ready, true);
  // someone else has none
  assert.equal(
    (await post(h, "other-token", { action: "account" })).body.connected,
    false,
  );
});

test("asking a client to pay copies the terms from the coach's own price list, and only for the coach's own client", async () => {
  const { h, t, withAccount } = setup();
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "request",
        offer: OFFER,
        link: LINK,
      })
    ).body.error.code,
    "not_ready",
  );
  withAccount(false);
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "request",
        offer: OFFER,
        link: LINK,
      })
    ).body.error.code,
    "not_ready",
  );
  withAccount();
  const r = await post(h, "coach-token", {
    action: "request",
    offer: OFFER,
    link: LINK,
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.request, {
    id: r.body.request.id,
    code: "codecodecodecodecode1000",
    coach_id: COACH,
    link_id: LINK,
    client_id: CLIENT,
    coach_name: "Cillian",
    name: "Monthly coaching",
    amount: 12000,
    currency: "eur",
    every: "month",
    every_n: 1,
    trial_days: 7,
    status: "open",
    period_end: null,
    term_id: null,
    sale_id: null,
    part_ref: null,
  });
  assert.equal(r.body.url, APP + "pay.html?c=codecodecodecodecode1000");
  // for someone who is not a client yet: no link, and the coach's name as given
  const p = await post(h, "coach-token", {
    action: "request",
    offer: ONCE,
    coach_name: "Cillian",
  });
  assert.deepEqual(
    [
      p.body.request.client_id,
      p.body.request.link_id,
      p.body.request.every,
      p.body.request.trial_days,
    ],
    [null, null, "once", 0],
  );
  // not with somebody else's price, client or account
  assert.equal(
    (await post(h, "other-token", { action: "request", offer: OFFER })).body
      .error.code,
    "not_ready",
  );
  t.accounts.set(OTHER, {
    coach_id: OTHER,
    stripe_account: "acct_7",
    ready: true,
    submitted: true,
  });
  assert.equal(
    (await post(h, "other-token", { action: "request", offer: OFFER })).body
      .error.code,
    "not_found",
  );
  t.offers.set(U(7), {
    id: U(7),
    coach_id: OTHER,
    name: "Theirs",
    amount: 5000,
    currency: "eur",
    every: "once",
    trial_days: 0,
  });
  assert.equal(
    (
      await post(h, "other-token", {
        action: "request",
        offer: U(7),
        link: LINK,
      })
    ).body.error.code,
    "not_found",
  );
  t.links.get(LINK).status = "ended";
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "request",
        offer: OFFER,
        link: LINK,
      })
    ).body.error.code,
    "not_found",
  );
  assert.equal(t.requests.size, 2);
});

test("the link: anyone holding it sees what it is for, and is handed to Stripe's page on the coach's own account", async () => {
  const { h, t, withAccount } = setup();
  withAccount();
  const code = (
    await post(h, "coach-token", {
      action: "request",
      offer: OFFER,
      link: LINK,
    })
  ).body.request.code;
  const info = await h.page({ code, info: true });
  assert.deepEqual(info.body, {
    coach_name: "Cillian",
    name: "Monthly coaching",
    amount: 12000,
    currency: "eur",
    every: "month",
    every_n: 1,
    trial_days: 7,
    status: "open",
    period_end: null,
    can_pay: true,
  });
  const go = await h.page({ code });
  assert.equal(go.status, 302);
  assert.match(go.location, /^https:\/\/checkout\.stripe\.example\/c\/cs_/);
  const s = last(t, "/checkout/sessions");
  assert.equal(
    s.headers["Stripe-Account"],
    "acct_9",
    "a direct charge: the coach is the seller",
  );
  const id = [...t.requests.keys()][0];
  assert.deepEqual(s.body, {
    mode: "subscription",
    success_url: APP + "pay.html?c=" + code + "&done=1",
    cancel_url: APP + "pay.html?c=" + code,
    client_reference_id: id,
    "metadata[request]": id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": "12000",
    "line_items[0][price_data][product_data][name]": "Monthly coaching",
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][recurring][interval_count]": "1",
    "subscription_data[metadata][request]": id,
    "subscription_data[trial_period_days]": "7",
  });
  assert.ok(
    !Object.keys(s.body).some((k) => /application_fee/.test(k)),
    "Ember takes no cut",
  );
  // a one-off
  const once = (
    await post(h, "coach-token", { action: "request", offer: ONCE })
  ).body.request;
  await h.page({ code: once.code });
  const o = last(t, "/checkout/sessions").body;
  assert.deepEqual(
    [
      o.mode,
      o["line_items[0][price_data][unit_amount]"],
      o["line_items[0][price_data][currency]"],
      o["payment_intent_data[metadata][request]"],
    ],
    ["payment", "9000", "gbp", once.id],
  );
  assert.equal(o["line_items[0][price_data][recurring][interval]"], undefined);
  // a made-up code, a withdrawn request, and a coach whose Stripe account has stopped taking payments
  assert.equal((await h.page({ code: "nope", info: true })).status, 404);
  assert.equal(
    (await h.page({ code: "x".repeat(24) })).location,
    APP + "pay.html?c=&e=gone",
  );
  await post(h, "coach-token", { action: "withdraw", id: once.id });
  assert.equal(
    (await h.page({ code: once.code, info: true })).body.can_pay,
    false,
  );
  assert.equal(
    (await h.page({ code: once.code })).location,
    APP + "pay.html?c=" + once.code,
  );
  t.accounts.get(COACH).ready = false;
  assert.equal(
    (await h.page({ code })).location,
    APP + "pay.html?c=" + code + "&e=later",
  );
  assert.equal(
    t.calls.filter((c) => c.path === "/checkout/sessions").length,
    2,
  );
});

test("a share for Ember is taken only if the owner sets one", async () => {
  const { h, t, withAccount } = setup({ feePercent: 5 });
  withAccount();
  assert.equal(
    (await post(h, "coach-token", { action: "account" })).body.fee,
    5,
  );
  const sub = (
    await post(h, "coach-token", { action: "request", offer: OFFER })
  ).body.request;
  await h.page({ code: sub.code });
  assert.equal(
    last(t, "/checkout/sessions").body[
      "subscription_data[application_fee_percent]"
    ],
    "5",
  );
  const once = (
    await post(h, "coach-token", { action: "request", offer: ONCE })
  ).body.request;
  await h.page({ code: once.code });
  assert.equal(
    last(t, "/checkout/sessions").body[
      "payment_intent_data[application_fee_amount]"
    ],
    "450",
  );
});

test("only Stripe's signed notice marks a one-off as paid, once, and for the right coach", async () => {
  const { h, t, notice, withAccount } = setup();
  withAccount();
  const r = (
    await post(h, "coach-token", { action: "request", offer: ONCE, link: LINK })
  ).body.request;
  const done = ev(
    "checkout.session.completed",
    {
      id: "cs_1",
      mode: "payment",
      payment_status: "paid",
      payment_intent: "pi_1",
      customer: "cus_1",
      amount_total: 9000,
      currency: "gbp",
      client_reference_id: r.id,
      metadata: { request: r.id },
    },
    "acct_9",
  );
  // unsigned, signed by someone else, or changed on the way: nothing happens
  assert.equal(
    (await h.hook({ raw: JSON.stringify(done), signature: "" })).status,
    400,
  );
  assert.equal((await notice(done, { secret: "whsec_guess" })).status, 400);
  assert.equal(t.requests.get(r.id).status, "open");
  // a session that names this request but comes from a different Stripe account
  await notice({ ...done, id: "evt_other", account: "acct_someone_else" });
  assert.equal(t.requests.get(r.id).status, "open");
  assert.equal((await notice(done)).status, 200);
  assert.equal(t.requests.get(r.id).status, "paid");
  assert.equal(t.requests.get(r.id).stripe_payment, "pi_1");
  assert.deepEqual(
    [...t.receipts.values()],
    [
      {
        id: "pi_1",
        request_id: r.id,
        coach_id: COACH,
        amount: 9000,
        currency: "gbp",
        at: NOW,
      },
    ],
  );
  // Stripe sends the same notice again
  assert.deepEqual((await notice(done)).body, { seen: true });
  assert.equal(t.receipts.size, 1);
  // not paid yet (a bank transfer still on its way) is not paid
  const slow = (
    await post(h, "coach-token", { action: "request", offer: ONCE })
  ).body.request;
  await notice(
    ev(
      "checkout.session.completed",
      {
        id: "cs_2",
        mode: "payment",
        payment_status: "unpaid",
        metadata: { request: slow.id },
      },
      "acct_9",
    ),
  );
  assert.equal(t.requests.get(slow.id).status, "open");
  // a refund shows as money back, counted once however many times Stripe says so
  const refund = {
    id: "ch_1",
    payment_intent: "pi_1",
    amount_refunded: 4000,
    currency: "gbp",
  };
  await notice(ev("charge.refunded", refund, "acct_9"));
  await notice(
    ev("charge.refunded", { ...refund, amount_refunded: 9000 }, "acct_9"),
  );
  assert.deepEqual(t.receipts.get("refund:ch_1"), {
    id: "refund:ch_1",
    request_id: r.id,
    coach_id: COACH,
    amount: -9000,
    currency: "gbp",
    at: NOW,
  });
  assert.equal(t.receipts.size, 2);
  // the paid request is still what it was in what the app is told: no Stripe identifier
  const told = (await post(h, "coach-token", { action: "withdraw", id: r.id }))
    .body;
  assert.equal(
    told.error.code,
    "not_allowed",
    "a paid request cannot be withdrawn",
  );
});

test("a subscription follows Stripe: active, each payment counted, a failed payment, and the end", async () => {
  const { h, t, notice, withAccount } = setup();
  withAccount();
  const r = (
    await post(h, "coach-token", {
      action: "request",
      offer: OFFER,
      link: LINK,
    })
  ).body.request;
  t.stripe.subs.sub_1 = {
    id: "sub_1",
    status: "trialing",
    items: { data: [{ current_period_end: END }] },
    metadata: { request: r.id },
  };
  // the first invoice can arrive before the notice that the page was completed: Stripe is asked whose it is
  await notice(
    ev(
      "invoice.paid",
      {
        id: "in_0",
        amount_paid: 0,
        currency: "eur",
        parent: { subscription_details: { subscription: "sub_1" } },
      },
      "acct_9",
    ),
  );
  assert.deepEqual(
    [
      t.requests.get(r.id).status,
      t.requests.get(r.id).period_end,
      t.requests.get(r.id).stripe_subscription,
    ],
    ["active", END * 1000, "sub_1"],
  );
  assert.equal(t.receipts.size, 0, "a free trial's nil invoice is not income");
  await notice(
    ev(
      "checkout.session.completed",
      {
        id: "cs_1",
        mode: "subscription",
        subscription: "sub_1",
        customer: "cus_1",
        metadata: { request: r.id },
      },
      "acct_9",
    ),
  );
  assert.equal(t.requests.get(r.id).stripe_customer, "cus_1");
  assert.equal(
    last(t, "/subscriptions/sub_1").headers["Stripe-Account"],
    "acct_9",
  );
  // the first real payment, then the next month's
  t.stripe.subs.sub_1.status = "active";
  await notice(
    ev(
      "invoice.paid",
      {
        id: "in_1",
        amount_paid: 12000,
        currency: "eur",
        subscription: "sub_1",
        status_transitions: { paid_at: END - 100 },
      },
      "acct_9",
    ),
  );
  await notice(
    ev(
      "invoice.paid",
      {
        id: "in_2",
        amount_paid: 12000,
        currency: "eur",
        subscription: "sub_1",
      },
      "acct_9",
    ),
  );
  assert.deepEqual(
    [...t.receipts.values()].map((x) => [
      x.id,
      x.request_id,
      x.coach_id,
      x.amount,
      x.at,
    ]),
    [
      ["in_1", r.id, COACH, 12000, (END - 100) * 1000],
      ["in_2", r.id, COACH, 12000, NOW],
    ],
  );
  // a payment fails
  t.stripe.subs.sub_1.status = "past_due";
  await notice(
    ev(
      "invoice.payment_failed",
      { id: "in_3", amount_paid: 0, subscription: "sub_1" },
      "acct_9",
    ),
  );
  assert.equal(t.requests.get(r.id).status, "late");
  assert.equal(t.receipts.size, 2);
  // and Stripe gives up
  t.stripe.subs.sub_1.status = "canceled";
  await notice(
    ev(
      "customer.subscription.deleted",
      { id: "sub_1", metadata: { request: r.id } },
      "acct_9",
    ),
  );
  assert.equal(t.requests.get(r.id).status, "ended");
  // a notice about a subscription Ember knows nothing of is let pass
  assert.equal(
    (
      await notice(
        ev(
          "customer.subscription.updated",
          { id: "sub_unknown", metadata: {} },
          "acct_9",
        ),
      )
    ).status,
    200,
  );
  // Stripe cannot be reached while a notice is being handled: Stripe is asked to send it again, and does
  t.stripe.subs.sub_1.status = "active";
  const again = ev(
    "customer.subscription.updated",
    { id: "sub_1", metadata: { request: r.id } },
    "acct_9",
  );
  t.stripe.down = true;
  assert.equal((await notice(again)).status, 500);
  assert.equal(t.requests.get(r.id).status, "ended", "nothing is guessed");
  t.stripe.down = false;
  assert.deepEqual((await notice(again)).body, { received: true });
  assert.equal(t.requests.get(r.id).status, "active");
});

test("the person paying can stop and restart; the coach can stop but never restart; a stranger can do neither", async () => {
  const { h, t, notice, withAccount } = setup();
  withAccount();
  const r = (
    await post(h, "coach-token", {
      action: "request",
      offer: OFFER,
      link: LINK,
    })
  ).body.request;
  t.stripe.subs.sub_1 = {
    id: "sub_1",
    status: "active",
    current_period_end: END,
    metadata: { request: r.id },
  };
  await notice(
    ev(
      "checkout.session.completed",
      {
        id: "cs_1",
        mode: "subscription",
        subscription: "sub_1",
        customer: "cus_1",
        metadata: { request: r.id },
      },
      "acct_9",
    ),
  );
  assert.equal(
    (await post(h, "other-token", { action: "stop", id: r.id })).body.error
      .code,
    "not_found",
  );
  assert.equal(
    (await post(h, "client-token", { action: "keep", id: r.id })).body.error
      .code,
    "not_allowed",
    "nothing to restart yet",
  );
  const stopped = await post(h, "client-token", { action: "stop", id: r.id });
  assert.deepEqual(
    [stopped.body.request.status, stopped.body.request.period_end],
    ["cancelling", END * 1000],
  );
  assert.equal(
    t.stripe.subs.sub_1.cancel_at_period_end,
    true,
    "no more payments, and what is paid for runs its course",
  );
  assert.equal(
    JSON.stringify(stopped.body).includes("sub_1") ||
      JSON.stringify(stopped.body).includes("cus_1"),
    false,
  );
  assert.equal(
    (await post(h, "coach-token", { action: "keep", id: r.id })).body.error
      .code,
    "not_allowed",
  );
  assert.equal(t.stripe.subs.sub_1.cancel_at_period_end, true);
  assert.equal(
    (await post(h, "client-token", { action: "keep", id: r.id })).body.request
      .status,
    "active",
  );
  assert.equal(t.stripe.subs.sub_1.cancel_at_period_end, false);
  // the coach stops it
  assert.equal(
    (await post(h, "coach-token", { action: "stop", id: r.id })).body.request
      .status,
    "cancelling",
  );
  // a payment owed and somebody wants out: it ends at once
  Object.assign(t.stripe.subs.sub_1, {
    status: "past_due",
    cancel_at_period_end: false,
  });
  t.requests.get(r.id).status = "late";
  assert.equal(
    (await post(h, "client-token", { action: "stop", id: r.id })).body.request
      .status,
    "ended",
  );
  assert.equal(last(t, "/subscriptions/sub_1").method, "GET");
  assert.ok(
    t.calls.some(
      (c) => c.method === "DELETE" && c.path === "/subscriptions/sub_1",
    ),
  );
});

test("when coach and client part, or an account is deleted, nothing more is taken", async () => {
  const { h, t, notice, withAccount } = setup();
  withAccount();
  const sub = (
    await post(h, "coach-token", {
      action: "request",
      offer: OFFER,
      link: LINK,
    })
  ).body.request;
  const open = (
    await post(h, "coach-token", { action: "request", offer: ONCE, link: LINK })
  ).body.request;
  t.stripe.subs.sub_1 = {
    id: "sub_1",
    status: "active",
    current_period_end: END,
    metadata: { request: sub.id },
  };
  await notice(
    ev(
      "checkout.session.completed",
      {
        id: "cs_1",
        mode: "subscription",
        subscription: "sub_1",
        metadata: { request: sub.id },
      },
      "acct_9",
    ),
  );
  // not while the coaching is still going, and not by a stranger
  assert.equal(
    (await post(h, "client-token", { action: "link_ended", link: LINK })).body
      .error.code,
    "not_allowed",
  );
  t.links.get(LINK).status = "ended";
  assert.equal(
    (await post(h, "other-token", { action: "link_ended", link: LINK })).body
      .error.code,
    "not_found",
  );
  assert.deepEqual(
    (await post(h, "client-token", { action: "link_ended", link: LINK })).body,
    { stopped: 2 },
  );
  assert.deepEqual(
    [t.requests.get(sub.id).status, t.requests.get(open.id).status],
    ["cancelling", "withdrawn"],
  );

  // deleting an account: what the person pays a coach stops, and so does what they pay Ember
  const d = setup();
  d.withAccount();
  const mine = (
    await post(d.h, "coach-token", {
      action: "request",
      offer: OFFER,
      link: LINK,
    })
  ).body.request;
  d.t.stripe.subs.sub_2 = {
    id: "sub_2",
    status: "active",
    current_period_end: END,
    metadata: { request: mine.id },
  };
  d.t.stripe.subs.sub_e = {
    id: "sub_e",
    status: "active",
    current_period_end: END,
  };
  await d.notice(
    ev(
      "checkout.session.completed",
      {
        id: "cs_2",
        mode: "subscription",
        subscription: "sub_2",
        metadata: { request: mine.id },
      },
      "acct_9",
    ),
  );
  d.t.ents.set(CLIENT + ":plus", {
    user_id: CLIENT,
    product: "plus",
    source: "stripe",
    status: "active",
    stripe_subscription: "sub_e",
  });
  assert.deepEqual(
    (await post(d.h, "client-token", { action: "leaving" })).body,
    { stopped: 2 },
  );
  assert.equal(d.t.stripe.subs.sub_2.cancel_at_period_end, true);
  assert.equal(d.t.stripe.subs.sub_e.status, "canceled");
  assert.deepEqual(
    (await post(d.h, "other-token", { action: "leaving" })).body,
    { stopped: 0 },
  );
});

test("paying Ember: a plan is on sale only with a price at Stripe, and only Stripe's notice grants it", async () => {
  const { h, t, notice } = setup();
  const plans = (await post(h, "coach-token", { action: "plans" })).body;
  assert.deepEqual(plans, {
    coach: {
      starter: { amount: 2999, currency: "eur", every: "month", vat: "added" },
      pro: { amount: 9900, currency: "eur", every: "month", vat: "added" },
      unlimited: {
        amount: 29900,
        currency: "eur",
        every: "month",
        vat: "added",
      },
    },
    plus: null,
    trial_days: 14,
    mine: [],
  });
  assert.equal(
    (await post(h, "coach-token", { action: "subscribe", product: "plus" }))
      .body.error.code,
    "not_set_up",
    "Premium waits on VAT",
  );
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "subscribe",
        product: "everything",
      })
    ).body.error.code,
    "bad_request",
  );
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "subscribe",
        product: "coach",
        tier: "gold",
      })
    ).body.error.code,
    "bad_request",
  );
  const r = await post(h, "coach-token", {
    action: "subscribe",
    product: "coach",
    tier: "pro",
    back: "http://localhost:8765/",
  });
  assert.match(r.body.url, /^https:\/\/checkout\.stripe\.example/);
  const s = last(t, "/checkout/sessions");
  assert.equal(
    s.headers["Stripe-Account"],
    undefined,
    "on Ember's own account",
  );
  assert.deepEqual(s.body, {
    mode: "subscription",
    success_url:
      SELF +
      "/back?" +
      new URLSearchParams({ to: "http://localhost:8765/", r: "subscribed" }),
    cancel_url:
      SELF +
      "/back?" +
      new URLSearchParams({ to: "http://localhost:8765/", r: "unchanged" }),
    client_reference_id: COACH,
    "metadata[product]": "coach",
    "metadata[user]": COACH,
    "metadata[tier]": "pro",
    "line_items[0][quantity]": "1",
    "line_items[0][price]": "price_pro",
    "subscription_data[metadata][product]": "coach",
    "subscription_data[metadata][user]": COACH,
    "subscription_data[metadata][tier]": "pro",
    "subscription_data[trial_period_days]": "14",
    "subscription_data[trial_settings][end_behavior][missing_payment_method]":
      "cancel",
    payment_method_collection: "always",
    "tax_id_collection[enabled]": "true",
  });
  assert.equal(t.ents.size, 0, "coming back from the page grants nothing");
  t.stripe.subs.sub_c = {
    id: "sub_c",
    status: "trialing",
    items: {
      data: [{ id: "si_1", price: ON_SALE[1], current_period_end: END }],
    },
    metadata: { product: "coach", user: COACH, tier: "pro" },
  };
  await notice(
    ev("checkout.session.completed", {
      id: "cs_9",
      mode: "subscription",
      subscription: "sub_c",
      customer: "cus_c",
      client_reference_id: COACH,
      metadata: { product: "coach", user: COACH },
    }),
    { secret: HOOK },
  );
  assert.deepEqual(t.ents.get(COACH + ":coach"), {
    user_id: COACH,
    product: "coach",
    source: "stripe",
    stripe_customer: "cus_c",
    stripe_subscription: "sub_c",
    status: "active",
    period_end: END * 1000,
    trial: true,
    tier: "pro",
  });
  assert.deepEqual(
    (await post(h, "coach-token", { action: "plans" })).body.mine,
    [
      {
        product: "coach",
        source: "stripe",
        status: "active",
        period_end: END * 1000,
        tier: "pro",
        trial: true,
      },
    ],
  );
  assert.equal(
    (await post(h, "coach-token", { action: "subscribe", product: "coach" }))
      .body.error.code,
    "not_allowed",
    "not twice",
  );
  // stopping and thinking better of it
  assert.equal(
    (await post(h, "coach-token", { action: "unsubscribe", product: "coach" }))
      .body.status,
    "cancelling",
  );
  assert.equal(t.stripe.subs.sub_c.cancel_at_period_end, true);
  assert.equal(
    (await post(h, "coach-token", { action: "resubscribe", product: "coach" }))
      .body.status,
    "active",
  );
  assert.equal(
    (await post(h, "other-token", { action: "unsubscribe", product: "coach" }))
      .body.error.code,
    "not_allowed",
  );
  // a failed renewal, then the end
  t.stripe.subs.sub_c.status = "past_due";
  await notice(
    ev("invoice.payment_failed", { id: "in_9", subscription: "sub_c" }),
    { secret: HOOK },
  );
  assert.equal(t.ents.get(COACH + ":coach").status, "late");
  t.stripe.subs.sub_c.status = "canceled";
  await notice(
    ev("customer.subscription.deleted", {
      id: "sub_c",
      metadata: { product: "coach", user: COACH },
    }),
    { secret: HOOK },
  );
  assert.equal(t.ents.get(COACH + ":coach").status, "ended");
  // and it can be bought again, by the same Stripe customer, with no second free trial
  await post(h, "coach-token", { action: "subscribe", product: "coach" });
  const again = last(t, "/checkout/sessions").body;
  assert.equal(again.customer, "cus_c");
  assert.equal(
    again["line_items[0][price]"],
    "price_starter",
    "Starter unless another plan is asked for",
  );
  assert.equal(again["subscription_data[trial_period_days]"], undefined);
  assert.equal(again["customer_update[name]"], "auto");
});

test("a coach moves between plans at once, Stripe works out the difference, and the plan follows Stripe", async () => {
  const { h, t, notice } = setup();
  assert.equal(
    (await post(h, "coach-token", { action: "change", tier: "pro" })).body.error
      .code,
    "not_allowed",
    "nothing to change yet",
  );
  t.stripe.subs.sub_c = {
    id: "sub_c",
    status: "active",
    items: {
      data: [{ id: "si_1", price: ON_SALE[0], current_period_end: END }],
    },
    metadata: { product: "coach", user: COACH, tier: "starter" },
  };
  await notice(
    ev("customer.subscription.created", {
      id: "sub_c",
      metadata: { product: "coach", user: COACH },
    }),
    { secret: HOOK },
  );
  assert.equal(t.ents.get(COACH + ":coach").tier, "starter");
  assert.equal(
    (await post(h, "coach-token", { action: "change", tier: "huge" })).body
      .error.code,
    "bad_request",
  );
  const up = await post(h, "coach-token", {
    action: "change",
    tier: "unlimited",
  });
  assert.equal(up.body.tier, "unlimited");
  const call = t.calls
    .filter((c) => c.path === "/subscriptions/sub_c" && c.method === "POST")
    .at(-1);
  assert.equal(call.body["items[0][id]"], "si_1");
  assert.equal(call.body["items[0][price]"], "price_unlimited");
  assert.equal(call.body.proration_behavior, "create_prorations");
  assert.equal(t.ents.get(COACH + ":coach").tier, "unlimited");
  // moving down is allowed: the database keeps every client and only stops new ones over the limit
  assert.equal(
    (await post(h, "coach-token", { action: "change", tier: "starter" })).body
      .tier,
    "starter",
  );
  // the card, invoices and VAT number are on Stripe's own page
  t.ents.get(COACH + ":coach").stripe_customer = "cus_c";
  const b = await post(h, "coach-token", {
    action: "billing",
    back: "http://localhost:8765/",
  });
  assert.equal(b.body.url, "https://billing.stripe.example/cus_c");
  assert.equal(
    last(t, "/billing_portal/sessions").body.return_url,
    "http://localhost:8765/",
  );
  assert.equal(
    (await post(h, "other-token", { action: "billing" })).body.error.code,
    "not_allowed",
  );
});

test("the tier is read from the price at Stripe, so a change made in Stripe's dashboard is followed too", () => {
  assert.equal(
    tierOf({
      items: {
        data: [{ price: { id: "price_x", lookup_key: PLAN_KEYS.coach_pro } }],
      },
    }),
    "pro",
  );
  assert.equal(
    tierOf(
      { items: { data: [{ price: { id: "price_mine" } }] } },
      { coach_unlimited: "price_mine" },
    ),
    "unlimited",
  );
  assert.equal(
    tierOf({
      items: { data: [{ price: { id: "price_other" } }] },
      metadata: { tier: "starter" },
    }),
    "starter",
  );
  assert.equal(tierOf({ metadata: { tier: "everything" } }), null);
});

test("a founding coach's plan gets the founding coupon; a gifted pilot coach can start paying; VAT is added only once switched on", async () => {
  const { h, t } = setup({
    foundingCoupon: "FOUNDING",
    founding: [COACH],
    tax: true,
  });
  t.ents.set(COACH + ":coach", {
    user_id: COACH,
    product: "coach",
    source: "gift",
    status: "active",
    tier: "pro",
  });
  await post(h, "coach-token", {
    action: "subscribe",
    product: "coach",
    tier: "pro",
  });
  const s = last(t, "/checkout/sessions").body;
  assert.equal(s["discounts[0][coupon]"], "FOUNDING");
  assert.equal(s["automatic_tax[enabled]"], "true");
  assert.equal(s.billing_address_collection, "required");
  await post(h, "other-token", { action: "subscribe", product: "coach" });
  assert.equal(
    last(t, "/checkout/sessions").body["discounts[0][coupon]"],
    undefined,
    "only founding coaches",
  );
  const plain = setup();
  await post(plain.h, "coach-token", { action: "subscribe", product: "coach" });
  assert.equal(
    last(plain.t, "/checkout/sessions").body["automatic_tax[enabled]"],
    undefined,
  );
});

test("Premium goes on sale when its price exists at Stripe, as a consumer price including VAT, with no coach trial", async () => {
  const { h, t } = setup();
  t.stripe.prices.push(
    PRICE("price_plus", "ember_plus_month", 1499, "inclusive"),
  );
  assert.deepEqual(
    (await post(h, "client-token", { action: "plans" })).body.plus,
    { amount: 1499, currency: "eur", every: "month", vat: "included" },
  );
  await post(h, "client-token", { action: "subscribe", product: "plus" });
  const s = last(t, "/checkout/sessions").body;
  assert.equal(s["line_items[0][price]"], "price_plus");
  assert.equal(s["subscription_data[trial_period_days]"], undefined);
  assert.equal(s["tax_id_collection[enabled]"], undefined);
});

test("a price id set on the server is used as it is", async () => {
  const { h, t } = setup({ prices: { coach_starter: "price_starter" } });
  await post(h, "coach-token", { action: "subscribe", product: "coach" });
  assert.ok(t.calls.some((c) => c.path === "/prices/price_starter"));
});

test("coming back from one of Stripe's pages only ever lands in Ember, and changes nothing", () => {
  const { h, t } = setup();
  assert.equal(
    h.back({ to: APP, r: "connected" }).location,
    APP + "#pay=connected",
  );
  assert.equal(
    h.back({ to: "app", r: "subscribed" }).location,
    "ie.ember.app://pay?result=subscribed",
  );
  assert.equal(
    h.back({ to: "https://evil.example/", r: "connected" }).location,
    APP + "#pay=connected",
  );
  assert.equal(
    h.back({ to: APP, r: "<script>" }).location,
    APP + "#pay=unchanged",
  );
  assert.equal(t.calls.length, 0);
});

test("the price setup makes the coach plans once, in whichever account the key belongs to, and Premium only when asked", async () => {
  const { setupPrices } = await import("../functions/pay/setup-prices.mjs");
  const have = [];
  const calls = [];
  const fetch = async (url, init) => {
    const path = url.replace(API, "").split("?")[0];
    calls.push({ method: init.method, path });
    if (init.method === "GET") {
      const key = new URL(url).searchParams.get("lookup_keys[0]");
      return {
        ok: true,
        json: async () => ({ data: have.filter((p) => p.lookup_key === key) }),
      };
    }
    const body = Object.fromEntries(new URLSearchParams(init.body));
    const p = {
      id: "price_" + have.length,
      product: body.product || "prod_" + have.length,
      lookup_key: body.lookup_key,
      unit_amount: Number(body.unit_amount),
      currency: body.currency,
      tax_behavior: body.tax_behavior,
    };
    // a key moved to a new price leaves the old one without it, as at Stripe
    if (body.transfer_lookup_key === "true")
      for (const old of have)
        if (old.lookup_key === p.lookup_key) old.lookup_key = null;
    have.push(p);
    return { ok: true, json: async () => p };
  };
  await assert.rejects(
    setupPrices({ key: "", fetch, log: () => {} }),
    /STRIPE_SECRET_KEY/,
  );
  const first = await setupPrices({ key: "sk_test_x", fetch, log: () => {} });
  assert.deepEqual(
    first.map((p) => p.key),
    [PLAN_KEYS.coach_starter, PLAN_KEYS.coach_pro, PLAN_KEYS.coach_unlimited],
  );
  assert.deepEqual(
    have.map((p) => [p.unit_amount, p.tax_behavior]),
    [
      [2999, "exclusive"],
      [9900, "exclusive"],
      [29900, "exclusive"],
    ],
  );
  const again = await setupPrices({
    key: "sk_test_x",
    fetch,
    log: () => {},
    premium: true,
  });
  assert.deepEqual(
    again.map((p) => p.created),
    [false, false, false, true],
  );
  assert.deepEqual(
    [have[3].unit_amount, have[3].tax_behavior],
    [1499, "inclusive"],
  );

  // a pricing decision: the rows change (ember_plans), the script is run once more. A changed price is a new
  // price on the same product that takes the key over; a new tier is made; one off sale is left alone
  const decided = [
    {
      tier: "starter",
      name: "Starter",
      amount: 2999,
      currency: "eur",
      clients: 5,
    },
    { tier: "pro", name: "Pro", amount: 7900, currency: "eur", clients: 30 },
    {
      tier: "studio",
      name: "Studio",
      amount: 14900,
      currency: "eur",
      clients: null,
    },
    {
      tier: "unlimited",
      name: "Unlimited",
      amount: 29900,
      currency: "eur",
      clients: null,
      on_sale: false,
    },
  ];
  const moved = await setupPrices({
    key: "sk_test_x",
    fetch,
    log: () => {},
    plans: decided,
  });
  assert.deepEqual(
    moved.map((p) => [p.key, p.created]),
    [
      [PLAN_KEYS.coach_starter, false],
      [PLAN_KEYS.coach_pro, true],
      ["ember_coach_studio_month", true],
    ],
  );
  assert.equal(moved[1].replaced, "price_1");
  const pro = have.find((p) => p.lookup_key === PLAN_KEYS.coach_pro);
  assert.deepEqual(
    [pro.unit_amount, pro.product],
    [7900, "prod_1"],
    "the same product, so invoices keep its name",
  );
  assert.equal(
    have[1].lookup_key,
    null,
    "the old price is kept for whoever pays it, without the key",
  );
  assert.deepEqual(
    (
      await setupPrices({
        key: "sk_test_x",
        fetch,
        log: () => {},
        plans: decided,
      })
    ).map((p) => p.created),
    [false, false, false],
  );
});

test("the price script reads the project's figures, and starts from the migration's without them", async () => {
  const { projectPlans, seedPlans, catalogue } =
    await import("../functions/pay/setup-prices.mjs");
  assert.deepEqual(
    seedPlans().map((p) => [p.tier, p.amount, p.clients]),
    [
      ["starter", 2999, 5],
      ["pro", 9900, 50],
      ["unlimited", 29900, null],
    ],
  );
  assert.equal(await projectPlans({ url: "", anonKey: "" }), null);
  let asked;
  const got = await projectPlans({
    url: "https://project.example/",
    anonKey: "public-key",
    fetch: async (url, init) => {
      asked = { url, key: init.headers.apikey };
      return {
        ok: true,
        json: async () => ({
          trial_days: 14,
          tiers: [
            {
              tier: "solo",
              name: "Solo",
              amount: 7900,
              currency: "eur",
              clients: 25,
            },
          ],
        }),
      };
    },
  });
  assert.deepEqual(asked, {
    url: "https://project.example/rest/v1/rpc/plan_facts",
    key: "public-key",
  });
  assert.deepEqual(catalogue(got), [
    {
      key: "ember_coach_solo_month",
      product: "Ember for coaches: Solo",
      note: "Up to 25 clients",
      amount: 7900,
      currency: "eur",
      tax: "exclusive",
    },
  ]);
  await assert.rejects(
    projectPlans({
      url: "https://project.example",
      anonKey: "k",
      fetch: async () => ({ ok: false, status: 401 }),
    }),
    /401/,
  );
});

test("the tiers, the free days and who is offered a plan are the database's", async () => {
  const PLANS = {
    trial_days: 30,
    tiers: [
      { tier: "starter", name: "Starter", amount: 2999, clients: 5 },
      { tier: "studio", name: "Studio", amount: 14900, clients: null },
      { tier: "pro", name: "Pro", amount: 9900, clients: 50, on_sale: false },
    ],
  };
  // a tester is offered the tiers on sale, in the table's order, with each one's name and limit
  const { h, t, notice } = setup({ plans: PLANS, sellTo: [COACH] });
  t.stripe.prices.push(
    PRICE("price_studio", "ember_coach_studio_month", 14900, "exclusive"),
  );
  const plans = (await post(h, "coach-token", { action: "plans" })).body;
  assert.deepEqual(Object.keys(plans.coach), ["starter", "studio"]);
  assert.equal(plans.coach.studio.amount, 14900);
  assert.equal(plans.trial_days, 30);
  assert.deepEqual(plans.tiers, [
    { tier: "starter", name: "Starter", clients: 5 },
    { tier: "studio", name: "Studio", clients: null },
    { tier: "pro", name: "Pro", clients: 50 },
  ]);
  // a tier off sale cannot be bought, though the database still knows it
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "subscribe",
        product: "coach",
        tier: "pro",
      })
    ).body.error.code,
    "bad_request",
  );
  const r = await post(h, "coach-token", {
    action: "subscribe",
    product: "coach",
    tier: "studio",
    back: APP,
  });
  assert.equal(r.status, 200);
  const s = last(t, "/checkout/sessions").body;
  assert.equal(s["line_items[0][price]"], "price_studio");
  assert.equal(s["subscription_data[trial_period_days]"], "30");
  // Stripe's notice puts them on the new tier, read from the price's key
  t.stripe.subs.sub_s = {
    id: "sub_s",
    status: "trialing",
    trial_end: END,
    items: {
      data: [
        {
          price: { id: "price_studio", lookup_key: "ember_coach_studio_month" },
        },
      ],
    },
    metadata: { product: "coach", user: COACH, tier: "studio" },
  };
  await notice(
    ev("checkout.session.completed", {
      id: "cs_s",
      mode: "subscription",
      subscription: "sub_s",
      customer: "cus_s",
      client_reference_id: COACH,
      metadata: { product: "coach", user: COACH, tier: "studio" },
    }),
  );
  assert.deepEqual(
    [t.ents.get(COACH + ":coach").tier, t.ents.get(COACH + ":coach").trial],
    ["studio", true],
  );
  // someone on a tier since taken off sale stays on it when Stripe's notice comes
  t.stripe.subs.sub_p = {
    id: "sub_p",
    status: "active",
    current_period_end: END,
    items: {
      data: [
        { price: { id: "price_pro", lookup_key: "ember_coach_pro_month" } },
      ],
    },
  };
  t.ents.set(OTHER + ":coach", {
    user_id: OTHER,
    product: "coach",
    source: "stripe",
    status: "active",
    tier: "pro",
    stripe_subscription: "sub_p",
    stripe_customer: "cus_p",
  });
  await notice(ev("customer.subscription.updated", t.stripe.subs.sub_p));
  assert.equal(t.ents.get(OTHER + ":coach").tier, "pro");

  // anyone else is offered nothing and cannot start a checkout, but what they already pay for is still theirs
  const other = (await post(h, "other-token", { action: "plans" })).body;
  assert.deepEqual(
    [other.coach, other.plus, other.mine.length],
    [null, null, 1],
  );
  assert.equal(
    (
      await post(h, "other-token", {
        action: "subscribe",
        product: "coach",
        tier: "studio",
      })
    ).body.error.code,
    "not_set_up",
  );
  assert.equal(
    (
      await post(h, "client-token", {
        action: "subscribe",
        product: "coach",
        tier: "studio",
      })
    ).body.error.code,
    "not_set_up",
  );
  assert.equal(
    (await post(h, "other-token", { action: "billing" })).status,
    200,
    "the billing page is never hidden",
  );

  // no free days set: no trial is asked of Stripe
  const z = setup({ plans: { ...PLANS, trial_days: 0 }, sellTo: [COACH] });
  await post(z.h, "coach-token", {
    action: "subscribe",
    product: "coach",
    tier: "starter",
    back: APP,
  });
  const zs = last(z.t, "/checkout/sessions").body;
  assert.equal(zs["subscription_data[trial_period_days]"], undefined);
  assert.equal(zs.payment_method_collection, undefined);
});

test("Sales: a coach's own Stripe prices are listed, and each brought in gets a payment link on their own account", async () => {
  const off = setup({ connect: false });
  off.withAccount();
  assert.equal((await post(off.h, "coach-token", { action: "stripe_prices" })).body.error.code, "connect_off");
  const { h, t, withAccount } = setup({ feePercent: 0 });
  assert.equal((await post(h, "coach-token", { action: "stripe_prices" })).body.error.code, "not_connected");
  withAccount();
  t.stripe.coachPrices = [
    { id: "price_once12", active: true, unit_amount: 60000, currency: "eur", product: { name: "12-week transformation", active: true } },
    { id: "price_month1", active: true, unit_amount: 15000, currency: "eur", recurring: { interval: "month", interval_count: 1 }, product: { name: "Monthly coaching", active: true } },
    { id: "price_tipjar", active: true, unit_amount: null, currency: "eur", product: { name: "Tip", active: true } },
    { id: "price_gone12", active: true, unit_amount: 100, currency: "eur", product: { name: "Old", active: false } },
  ];
  const listed = (await post(h, "coach-token", { action: "stripe_prices" })).body.prices;
  assert.deepEqual(listed.map((p) => [p.id, p.name, p.amount]), [
    ["price_once12", "12-week transformation", 60000],
    ["price_month1", "Monthly coaching", 15000],
    ["price_tipjar", "Tip", null],
  ]);
  assert.equal(last(t, "/prices").headers["Stripe-Account"], "acct_9", "read on the coach's own account");
  const made = (await post(h, "coach-token", { action: "stripe_import", price: "price_month1" })).body;
  assert.equal(made.url, "https://buy.stripe.example/price_month1");
  const call = last(t, "/payment_links");
  assert.equal(call.headers["Stripe-Account"], "acct_9");
  assert.equal(call.body["metadata[ember]"], "sale");
  assert.equal(call.body["metadata[ws]"], COACH);
  assert.equal(call.body["subscription_data[metadata][ws]"], COACH);
  assert.ok(call.headers["Idempotency-Key"].includes("price_month1"), "made once a price");
  assert.equal((await post(h, "coach-token", { action: "stripe_import", price: "price_tipjar" })).body.error.code, "not_saleable");
  assert.equal((await post(h, "coach-token", { action: "stripe_import", price: "nope" })).body.error.code, "bad_request");
});

test("Sales: a lead who pays through that link is written down only once Stripe says it is paid, for that coach", async () => {
  const { h, t, notice, withAccount } = setup();
  withAccount();
  t.stripe.sessions = {
    cs_lead: { id: "cs_lead", payment_status: "paid", amount_total: 60000, currency: "eur", created: Math.floor(NOW / 1000), customer_details: { email: "aoife@example.ie", name: "Aoife Brennan" }, line_items: { data: [{ price: { id: "price_once12" } }] } },
    cs_wait: { id: "cs_wait", payment_status: "unpaid", amount_total: 60000, currency: "eur", customer_details: { email: "x@example.ie" }, line_items: { data: [] } },
  };
  const paid = (id, meta, account = "acct_9") => ev("checkout.session.completed", { id, metadata: meta, payment_status: "paid" }, account);
  // another coach's name on it, or another account: nothing
  await notice(paid("cs_lead", { ember: "sale", ws: OTHER }));
  await notice(paid("cs_lead", { ember: "sale", ws: COACH }, "acct_someone_else"));
  assert.equal(t.salesPaid, undefined);
  // the notice says paid, but Stripe, asked again, does not
  await notice(paid("cs_wait", { ember: "sale", ws: COACH }));
  assert.equal(t.salesPaid, undefined);
  await notice(paid("cs_lead", { ember: "sale", ws: COACH }));
  assert.deepEqual(t.salesPaid, [{ ws: COACH, ref: "cs_lead", email: "aoife@example.ie", name: "Aoife Brennan", amount: 60000, currency: "eur", price: "price_once12", at: NOW }]);
  assert.equal(last(t, "/checkout/sessions/cs_lead").headers["Stripe-Account"], "acct_9");
});

/* ---------- Money wave C ---------- */
test("card payments from clients are for the owner's testers: nobody else is told they are open or can start", async () => {
  const { h, withAccount } = setup({ payTo: [OTHER] });
  withAccount();
  assert.equal(
    (await post(h, "coach-token", { action: "account" })).body.connect,
    false,
  );
  assert.equal(
    (await post(h, "coach-token", { action: "connect" })).body.error.code,
    "connect_off",
  );
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "request",
        offer: OFFER,
        link: LINK,
      })
    ).body.error.code,
    "connect_off",
  );
  assert.equal(
    (await post(h, "coach-token", { action: "stripe_money" })).body.error.code,
    "connect_off",
  );
  const on = setup({ payTo: [COACH] });
  on.withAccount();
  assert.equal(
    (await post(on.h, "coach-token", { action: "account" })).body.connect,
    true,
  );
  // and never without the Connect notices' secret, whoever is on the list
  const off = setup({ payTo: [COACH], connect: false });
  off.withAccount();
  assert.equal(
    (await post(off.h, "coach-token", { action: "account" })).body.connect,
    false,
  );
});

test("Ask to pay a term: the fee and how often are the database's, every 4 weeks is four weeks at Stripe, and asking again gives the same link", async () => {
  const { h, t, withAccount } = setup({ payTo: [COACH] });
  withAccount();
  const TERM = U(8);
  assert.equal(
    (await post(h, "coach-token", { action: "request", term: TERM })).body.error
      .code,
    "not_found",
  );
  t.facts.set("term:" + TERM, {
    k: "term",
    name: "Aoife",
    link_id: LINK,
    fee: 120,
    currency: "EUR",
    every: "4wk",
  });
  const r = await post(h, "coach-token", {
    action: "request",
    term: TERM,
    amount: 1,
    name: "Coaching, every 4 weeks",
  });
  assert.equal(r.status, 200);
  const q = r.body.request;
  assert.deepEqual(
    [q.amount, q.currency, q.every, q.every_n, q.term_id, q.client_id, q.name],
    [12000, "eur", "week", 4, TERM, CLIENT, "Coaching, every 4 weeks"],
  );
  const again = await post(h, "coach-token", { action: "request", term: TERM });
  assert.equal(again.body.request.id, q.id);
  assert.equal(t.requests.size, 1);
  await h.page({ code: q.code });
  const s = last(t, "/checkout/sessions");
  assert.deepEqual(
    [
      s.body["line_items[0][price_data][recurring][interval]"],
      s.body["line_items[0][price_data][recurring][interval_count]"],
    ],
    ["week", "4"],
  );
  // somebody else asks nothing of this term
  t.accounts.set(OTHER, {
    coach_id: OTHER,
    stripe_account: "acct_7",
    ready: true,
    submitted: true,
  });
  const other = setup({ payTo: [COACH, OTHER] });
  assert.equal(
    (await post(other.h, "other-token", { action: "request", term: TERM })).body
      .error.code,
    "not_ready",
  );
  // a year paid in one go, and a fee over what a card request carries
  t.facts.set("term:" + U(9), {
    k: "term",
    name: "B",
    link_id: null,
    fee: 900,
    currency: "GBP",
    every: "full",
  });
  const full = (await post(h, "coach-token", { action: "request", term: U(9) }))
    .body.request;
  assert.deepEqual(
    [full.every, full.every_n, full.currency, full.link_id],
    ["once", 1, "gbp", null],
  );
  t.facts.set("term:" + U(0), {
    k: "term",
    name: "C",
    link_id: null,
    fee: 9000,
    currency: "EUR",
    every: "month",
  });
  assert.equal(
    (await post(h, "coach-token", { action: "request", term: U(0) })).body.error
      .code,
    "bad_amount",
  );
});

test("Ask to pay one part of a sale's plan: what is left of it, once", async () => {
  const { h, t, withAccount } = setup({ payTo: [COACH] });
  withAccount();
  const SALE = U(8);
  t.facts.set("part:" + SALE + ":dep", {
    k: "part",
    name: "Aoife Byrne",
    link_id: null,
    left: 150,
    currency: "EUR",
    due: "2026-12-01",
    ref: "dep",
  });
  const r = (
    await post(h, "coach-token", { action: "request", sale: SALE, part: "dep" })
  ).body.request;
  assert.deepEqual(
    [r.amount, r.every, r.sale_id, r.part_ref, r.name, r.term_id],
    [15000, "once", SALE, "dep", "Deposit", null],
  );
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "request",
        sale: SALE,
        part: "i9",
      })
    ).body.error.code,
    "not_found",
  );
});

test("a refund from Ember: the coach's own payment, up to what was paid, on their own account; an invoice is found by its payment", async () => {
  const { h, t, withAccount } = setup({ payTo: [COACH] });
  withAccount();
  t.receipts.set("pi_5", {
    id: "pi_5",
    request_id: null,
    coach_id: COACH,
    amount: 9000,
    currency: "eur",
    at: NOW,
  });
  t.receipts.set("in_6", {
    id: "in_6",
    request_id: null,
    coach_id: COACH,
    amount: 12000,
    currency: "eur",
    at: NOW,
  });
  t.receipts.set("refund:ch_1", {
    id: "refund:ch_1",
    request_id: null,
    coach_id: COACH,
    amount: -100,
    currency: "eur",
    at: NOW,
  });
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "refund",
        id: "pi_5",
        amount: 9001,
      })
    ).body.error.code,
    "bad_amount",
  );
  assert.equal(
    (await post(h, "coach-token", { action: "refund", id: "refund:ch_1" })).body
      .error.code,
    "not_found",
  );
  assert.equal(
    (await post(h, "other-token", { action: "refund", id: "pi_5" })).status,
    503,
  ); // not a tester
  const part = await post(h, "coach-token", {
    action: "refund",
    id: "pi_5",
    amount: 4000,
    once: "abc",
  });
  assert.deepEqual(part.body, {
    refund: { status: "succeeded", amount: 4000 },
  });
  const re = last(t, "/refunds");
  assert.deepEqual(
    [
      re.body.payment_intent,
      re.body.amount,
      re.headers["Stripe-Account"],
      re.headers["Idempotency-Key"],
    ],
    ["pi_5", "4000", "acct_9", "ember-refund-pi_5-4000-abc"],
  );
  await post(h, "coach-token", { action: "refund", id: "in_6" });
  assert.deepEqual(
    [last(t, "/refunds").body.payment_intent, last(t, "/refunds").body.amount],
    ["pi_of_in_6", "12000"],
  );
  // nothing is written here: Stripe's charge.refunded notice puts it in the ledger
  assert.equal([...t.receipts.values()].filter((x) => x.amount < 0).length, 1);
  // what was given back already is taken off: the rest by default, never more, and nothing once it is all back
  t.stripe.refunded.pi_5 = 4000;
  assert.equal(
    (
      await post(h, "coach-token", {
        action: "refund",
        id: "pi_5",
        amount: 6000,
      })
    ).body.error.code,
    "bad_amount",
  );
  await post(h, "coach-token", { action: "refund", id: "pi_5" });
  assert.equal(last(t, "/refunds").body.amount, "5000");
  t.stripe.refunded.pi_5 = 9000;
  assert.equal(
    (await post(h, "coach-token", { action: "refund", id: "pi_5" })).body.error
      .code,
    "given_back",
  );
});

test("money given back on a card subscription is filed to its request through the invoice", async () => {
  const { h, t, notice, withAccount } = setup();
  withAccount();
  const r = (
    await post(h, "coach-token", {
      action: "request",
      offer: OFFER,
      link: LINK,
    })
  ).body.request;
  t.receipts.set("in_1", {
    id: "in_1",
    request_id: r.id,
    coach_id: COACH,
    amount: 12000,
    currency: "eur",
    at: NOW,
  });
  // the charge names its invoice
  await notice(
    ev(
      "charge.refunded",
      {
        id: "ch_7",
        payment_intent: "pi_7",
        invoice: "in_1",
        amount_refunded: 12000,
        currency: "eur",
      },
      "acct_9",
    ),
  );
  assert.equal(t.receipts.get("refund:ch_7").request_id, r.id);
  // or Stripe is asked which invoice the payment paid
  t.stripe.invoiceOf.pi_8 = "in_1";
  await notice(
    ev(
      "charge.refunded",
      {
        id: "ch_8",
        payment_intent: "pi_8",
        amount_refunded: 5000,
        currency: "eur",
      },
      "acct_9",
    ),
  );
  assert.equal(t.receipts.get("refund:ch_8").request_id, r.id);
  // and one Ember knows nothing of is still kept, filed to nobody
  await notice(
    ev(
      "charge.refunded",
      {
        id: "ch_9",
        payment_intent: "pi_9",
        amount_refunded: 100,
        currency: "eur",
      },
      "acct_9",
    ),
  );
  assert.equal(t.receipts.get("refund:ch_9").request_id, null);
});

test("a card subscription follows its term: it stops at a fixed term's end, and a closed term's is stopped before a new one starts after it", async () => {
  const { h, t, notice, withAccount } = setup({ payTo: [COACH] });
  withAccount();
  const T1 = U(7),
    T2 = U(8);
  t.facts.set("term:" + T1, {
    k: "term",
    name: "Aoife",
    link_id: LINK,
    fee: 100,
    currency: "EUR",
    every: "month",
    ends_on: "2027-03-01",
  });
  const a = (await post(h, "coach-token", { action: "request", term: T1 })).body
    .request;
  assert.equal(t.requests.get(a.id).stop_on, "2027-03-01");
  t.stripe.subs.sub_t = {
    id: "sub_t",
    status: "active",
    items: { data: [{ current_period_end: END }] },
    metadata: { request: a.id },
  };
  await notice(
    ev(
      "checkout.session.completed",
      {
        id: "cs_t",
        mode: "subscription",
        subscription: "sub_t",
        customer: "cus_t",
        metadata: { request: a.id },
      },
      "acct_9",
    ),
  );
  assert.equal(
    t.stripe.subs.sub_t.cancel_at,
    Math.floor(Date.parse("2027-03-01T23:00:00Z") / 1000),
  );
  assert.equal(
    t.calls.find(
      (c) => c.path === "/subscriptions/sub_t" && c.method === "POST",
    ).headers["Idempotency-Key"],
    "ember-stop-" + a.id,
  );
  assert.equal(
    t.requests.get(a.id).status,
    "cancelling",
    "it says when it stops",
  );
  // the fee changes: the old term closes and a new one opens. Asking for the new one stops the old at the end of
  // what is paid, and the new one takes nothing until then
  t.closed.add(T1);
  t.facts.set("term:" + T2, {
    k: "term",
    name: "Aoife",
    link_id: LINK,
    fee: 120,
    currency: "EUR",
    every: "month",
    ends_on: null,
  });
  const b = (await post(h, "coach-token", { action: "request", term: T2 })).body
    .request;
  assert.notEqual(b.id, a.id);
  assert.equal(
    t.stripe.subs.sub_t.cancel_at,
    END,
    "the old one stops at the end of what is paid, not the term's end",
  );
  assert.equal(
    t.requests.get(b.id).from_at,
    new Date(END * 1000).toISOString(),
  );
  assert.equal(t.requests.get(b.id).stop_on, null);
  await h.page({ code: b.code });
  assert.equal(
    last(t, "/checkout/sessions").body["subscription_data[trial_end]"],
    String(END),
  );
  // a term paused: the app asks for a sweep, and its request stops
  t.closed.add(T2);
  t.requests.get(b.id).status = "active";
  t.requests.get(b.id).stripe_subscription = "sub_u";
  t.stripe.subs.sub_u = {
    id: "sub_u",
    status: "active",
    items: { data: [{ current_period_end: END }] },
    metadata: { request: b.id },
  };
  assert.deepEqual(
    (await post(h, "coach-token", { action: "term_sweep" })).body,
    { stopped: 1 },
  );
  assert.equal(t.stripe.subs.sub_u.cancel_at_period_end, true);
  // a fixed term that ends today is not asked for
  t.facts.set("term:" + U(9), {
    k: "term",
    name: "B",
    link_id: null,
    fee: 100,
    currency: "EUR",
    every: "month",
    ends_on: "2026-12-02",
  });
  assert.equal(
    (await post(h, "coach-token", { action: "request", term: U(9) })).body.error
      .code,
    "term_ending",
  );
});

test("disputes, payouts and the balance are read on request from the coach's own account and nothing is kept", async () => {
  const { h, t, withAccount } = setup({ payTo: [COACH] });
  withAccount(false);
  assert.equal(
    (await post(h, "coach-token", { action: "stripe_money" })).body.error.code,
    "not_ready",
  );
  withAccount();
  const n = t.calls.length;
  const m = (await post(h, "coach-token", { action: "stripe_money" })).body;
  assert.deepEqual(m.disputes, [
    {
      amount: 12000,
      currency: "eur",
      status: "needs_response",
      reason: "fraudulent",
      on: "2026-12-02",
      by: "2027-01-02",
    },
  ]);
  assert.deepEqual(m.payouts, [
    { amount: 30000, currency: "eur", status: "paid", on: "2026-12-02" },
  ]);
  assert.deepEqual(m.balance, {
    available: [{ amount: 5000, currency: "eur" }],
    pending: [{ amount: 1200, currency: "eur" }],
  });
  assert.ok(
    t.calls
      .slice(n)
      .every(
        (c) => c.headers["Stripe-Account"] === "acct_9" && c.method === "GET",
      ),
  );
});
