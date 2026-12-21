// The `pay` server function: everything Ember does with Stripe.
//
// Two kinds of payment, kept apart (see the payments migration):
//
//   A client pays their coach. The coach connects a Stripe account of their own; a payment is a "direct
//   charge" on that account, so the coach is the seller, the money goes to the coach's bank, and Stripe's
//   card fees are the coach's. Ember takes nothing unless the owner sets a percentage. The coach makes a
//   request for one person; that person opens a link, sees what it is for, and pays on Stripe's own page.
//
//   An account pays Ember. A subscription on Ember's own Stripe account: a coach plan (Starter, Pro or
//   Unlimited, each with a client limit the database enforces) or Premium for everyday users. Each price is
//   found at Stripe by its lookup key (PLAN_KEYS), which setup-prices.mjs creates in whichever Stripe
//   account the keys belong to; with no price found, that plan is not on sale. A coach's first plan starts
//   with a 14-day free trial, the card taken at the start (owner's decision, 2 December 2026).
//
// What decides that somebody has paid is never the app and never the page the browser comes back to: it is
// Stripe's notice, signed with a secret only Stripe and this function hold. A notice is treated as a nudge
// to go and ask Stripe for the current state, so one arriving twice, late or out of order does no harm.
//
// Ember's Stripe secret key exists only here. No card number or bank detail passes through this function
// at all: people type those on Stripe's pages.
//
// Requests:
//   from the app, signed in     account, connect, request, withdraw, stop, keep, link_ended, leaving,
//                               refund, stripe_money (a coach's disputes, payouts and balance, read on request),
//                               plans, subscribe, change, billing, unsubscribe, resubscribe
//
// Money wave C (December 2026): card payments from clients are for the owner's testers first (ember_settings
// `client_pay`, read through db.payFor); a request can be for a client's term or one part of a sale's payment
// plan, with the amount read from the database (db.askFacts), never from the app; and a coach can give money
// back from Ember (`refund`), which Stripe then reports as it always did (charge.refunded).
//   from anyone with a link     what a request is for, and the hand-over to Stripe's payment page
//   from Stripe                 its notices

export const API = "https://api.stripe.com/v1";
export const VERSION = "2026-11-18.endive";
export const APP_SCHEME = "ie.ember.app://pay";
export const PRODUCTS = ["coach", "plus"];
export const TIERS = ["starter", "pro", "unlimited"];
/** What each plan's price is called at Stripe, unless the server is told a price id or another key. */
export const PLAN_KEYS = {
  coach_starter: "ember_coach_starter_month",
  coach_pro: "ember_coach_pro_month",
  coach_unlimited: "ember_coach_unlimited_month",
  plus: "ember_plus_month",
};
export const COACH_TRIAL_DAYS = 14;
/** The lookup key of a coach tier's price at Stripe: the same shape for a tier added later. */
export const coachKey = (tier) =>
  PLAN_KEYS["coach_" + tier] || "ember_coach_" + tier + "_month";
/**
 * Which plan a subscription is on: the tier of its price's lookup key, or the one Ember wrote on it.
 * `tiers` is every tier the database knows (ember_plans), on sale or not.
 */
export function tierOf(sub, prices = {}, tiers = TIERS) {
  const item =
    sub && sub.items && Array.isArray(sub.items.data)
      ? sub.items.data[0]
      : null;
  const price = (item && item.price) || {};
  for (const t of tiers) {
    const want = prices["coach_" + t] || coachKey(t);
    if (
      price.id === want ||
      price.lookup_key === want ||
      price.lookup_key === coachKey(t)
    )
      return t;
  }
  const m = sub && sub.metadata && sub.metadata.tier;
  return tiers.includes(m) ? m : null;
}
const TOLERANCE = 5 * 60 * 1000;
const PRICE_LIFE = 10 * 60 * 1000;

const fail = (status, code, message) => ({
  status,
  body: { error: { code, message } },
});
const hex = (buf) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
const sameText = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

/**
 * Is this notice really from Stripe? Stripe signs the time and the exact body with the endpoint's secret
 * (HMAC SHA-256, in hex) and sends both in the Stripe-Signature header as t=... and v1=....
 * @param {string} raw the request body, untouched
 * @param {string} header the Stripe-Signature header
 * @param {string[]} secrets the signing secrets of Ember's endpoints
 * @param {number} now
 */
export async function signedByStripe(raw, header, secrets, now) {
  const parts = String(header || "")
    .split(",")
    .map((p) => p.trim().split("="));
  const t = (parts.find((p) => p[0] === "t") || [])[1] || "";
  const sent = parts.filter((p) => p[0] === "v1" && p[1]).map((p) => p[1]);
  if (
    !/^\d+$/.test(t) ||
    !sent.length ||
    Math.abs(now - Number(t) * 1000) > TOLERANCE
  )
    return false;
  for (const secret of secrets.filter(Boolean)) {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const want = hex(
      await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(t + "." + raw),
      ),
    );
    if (sent.some((s) => sameText(s, want))) return true;
  }
  return false;
}

/** { a: { b: [1, { c: 2 }] } } as Stripe's form fields: a[b][0]=1, a[b][1][c]=2. Empty values are left out. */
export function formFields(params, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === "") continue;
    const key = prefix ? prefix + "[" + k + "]" : k;
    if (typeof v === "object") formFields(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

/**
 * What a Stripe subscription amounts to for Ember. Older versions of Stripe's interface give the end of
 * the period on the subscription, newer ones on its first item; both are read.
 * @returns {{ status: 'active' | 'late' | 'cancelling' | 'ended', period_end: number | null }}
 */
export function subState(sub) {
  const s = String((sub && sub.status) || "");
  const live = s === "active" || s === "trialing";
  const status = live
    ? sub.cancel_at_period_end || sub.cancel_at
      ? "cancelling"
      : "active"
    : s === "canceled" || s === "incomplete_expired"
      ? "ended"
      : "late";
  const item =
    sub && sub.items && Array.isArray(sub.items.data)
      ? sub.items.data[0]
      : null;
  const end =
    (sub && sub.current_period_end) ||
    (item && item.current_period_end) ||
    (sub && sub.trial_end) ||
    0;
  return { status, period_end: end > 0 ? end * 1000 : null };
}
/** The subscription an invoice belongs to, wherever this version of Stripe's interface puts it. */
export const invoiceSub = (inv) => {
  const p = inv && inv.parent && inv.parent.subscription_details;
  const id = (inv && inv.subscription) || (p && p.subscription) || "";
  return typeof id === "string" ? id : (id && id.id) || "";
};

/**
 * How often a term's fee comes round, as Stripe counts it: [interval, count]. A fee paid in full is one payment.
 * The keys are TERM_EVERY's in the app's terms.js.
 */
export const TERM_STRIPE = {
  week: ["week", 1],
  "4wk": ["week", 4],
  month: ["month", 1],
  "3mo": ["month", 3],
  "6mo": ["month", 6],
  "12mo": ["year", 1],
  full: ["once", 1],
};
/** A sum of money in cents, if it is one a request can carry (1 to 5,000), else null. */
export const toCents = (v) => {
  const n = Math.round(Number(v) * 100);
  return Number.isFinite(n) && n >= 100 && n <= 500000 ? n : null;
};

/** What either side may be told about a request: never Stripe's identifiers. */
const shown = (r) => ({
  id: r.id,
  code: r.code,
  coach_id: r.coach_id,
  link_id: r.link_id || null,
  client_id: r.client_id || null,
  coach_name: r.coach_name || "",
  name: r.name,
  amount: r.amount,
  currency: r.currency,
  every: r.every,
  every_n: r.every_n || 1,
  trial_days: r.trial_days || 0,
  status: r.status,
  period_end: r.period_end || null,
  term_id: r.term_id || null,
  sale_id: r.sale_id || null,
  part_ref: r.part_ref || null,
});

/**
 * @param {{
 *   fetch: (url: string, init?: any) => Promise<{ ok: boolean, status: number, json: () => Promise<any> }>,
 *   secretKey: string,                 // Ember's Stripe secret key
 *   hookSecrets: string[],             // the signing secrets of the endpoints Stripe sends notices to
 *   selfUrl: string,                   // this function's own address
 *   appUrls: string[],                 // the web addresses a browser may be sent back to; the first is the default
 *   prices?: Record<string, string>,   // per plan (PLAN_KEYS), a Stripe price id or lookup key; defaults to PLAN_KEYS
 *   tax?: boolean,                     // Stripe Tax works out VAT at checkout (once the owner is registered)
 *   foundingCoupon?: string,           // the Stripe coupon a founding coach's plan gets, if any
 *   feePercent?: number,               // Ember's share of what a client pays a coach; 0 unless the owner sets it
 *   whoIs: (token: string) => Promise<{ id: string } | null>,
 *   db: Record<string, (...args: any[]) => Promise<any>>,   // see index.ts for each
 *   plansKeep?: number,                // how long the plans read from the database are kept, in ms (a minute)
 *   now?: () => number, random?: () => string,
 * }} deps
 */
/**
 * A price on a coach's own Stripe account, as Sales lists it to bring in: its name and amount as Stripe holds
 * them, and how it repeats. Nothing is worked out; a price with no fixed amount has amount null.
 */
export function saleablePrice(p) {
  const prod = p && typeof p.product === "object" && p.product ? p.product : {};
  return {
    id: String((p && p.id) || ""),
    name: String(prod.name || (p && p.nickname) || "").slice(0, 60),
    amount: p && p.unit_amount > 0 && (!p.billing_scheme || p.billing_scheme === "per_unit") ? Number(p.unit_amount) : null,
    currency: String((p && p.currency) || "eur"),
    recurring: p && p.recurring ? { interval: String(p.recurring.interval), count: Number(p.recurring.interval_count) || 1 } : null,
  };
}

export function createHandler(deps) {
  const now = deps.now || (() => Date.now());
  const db = deps.db;
  const prices = {
    ...PLAN_KEYS,
    ...Object.fromEntries(
      Object.entries(deps.prices || {}).filter(([, v]) => v),
    ),
  };
  const fee = Math.min(30, Math.max(0, Number(deps.feePercent) || 0));
  const ready = () => !!deps.secretKey;
  // Taking payments from clients (Stripe Connect) is on only once its own notices have a signing secret
  // (STRIPE_CONNECT_WEBHOOK_SECRET). The owner left it off in December 2026: Ember bills coaches for their
  // plans, and coaches bill their clients themselves.
  const connectOn = () =>
    ready() && !!(deps.hookSecrets && deps.hookSecrets[1]);
  // and then only for whom the owner opened it (ember_settings client_pay: off, testers, on)
  const connectFor = async (userId) =>
    connectOn() && (!db.payFor || !!(await db.payFor(userId)));
  const newCode =
    deps.random ||
    (() => {
      const a = new Uint8Array(24);
      crypto.getRandomValues(a);
      return Array.from(
        a,
        (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31],
      ).join("");
    });
  const web = (back) => (deps.appUrls.includes(back) ? back : deps.appUrls[0]);
  /** the address of the function's own "send the browser back to the app" stop */
  const backVia = (back, result) =>
    deps.selfUrl +
    "/back?" +
    new URLSearchParams({
      to: back === "app" ? "app" : web(back),
      r: result,
    }).toString();
  const payPage = (code) =>
    deps.appUrls[0] + "pay.html?c=" + encodeURIComponent(code);

  /** one call to Stripe; `account` makes it on a coach's connected account */
  const stripe = async (method, path, params, account, once) => {
    const headers = {
      Authorization: "Bearer " + deps.secretKey,
      "Stripe-Version": VERSION,
    };
    if (account) headers["Stripe-Account"] = account;
    if (once) headers["Idempotency-Key"] = once;
    let url = API + path,
      body;
    if (params && method === "GET") url += "?" + formFields(params).toString();
    else if (params) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = formFields(params).toString();
    }
    let res, out;
    try {
      res = await deps.fetch(url, { method, headers, body });
      out = await res.json().catch(() => null);
    } catch (e) {
      throw { code: "stripe_unreachable" };
    }
    if (!res.ok || !out)
      throw {
        code:
          res.status === 429
            ? "stripe_busy"
            : res.status === 404
              ? "stripe_gone"
              : "stripe_refused",
      };
    return out;
  };

  /* ---------- a client pays their coach ---------- */
  const accountState = (a) => ({
    ready: !!a.charges_enabled,
    submitted: !!a.details_submitted,
  });
  /** bring a request into line with its subscription at Stripe */
  const syncRequest = async (r, subId, account) => {
    let state;
    try {
      state = subState(
        await stripe(
          "GET",
          "/subscriptions/" + encodeURIComponent(subId),
          null,
          account,
        ),
      );
    } catch (e) {
      if (e.code !== "stripe_gone") throw e;
      state = { status: "ended", period_end: null };
    }
    await db.setRequest(r.id, {
      status: state.status,
      period_end: state.period_end,
      stripe_subscription: subId,
    });
    return state;
  };
  /** stop a request taking any more money: at the end of what is paid for, or at once if a payment is owed */
  const stopRequest = async (r) => {
    if (r.status === "open")
      return void (await db.setRequest(r.id, { status: "withdrawn" }));
    if (
      !["active", "late", "cancelling"].includes(r.status) ||
      !r.stripe_subscription
    )
      return;
    const acct = await db.getAccount(r.coach_id);
    if (!acct) return;
    const path = "/subscriptions/" + encodeURIComponent(r.stripe_subscription);
    try {
      if (r.status === "late")
        await stripe("DELETE", path, null, acct.stripe_account);
      else if (r.status === "active")
        await stripe(
          "POST",
          path,
          { cancel_at_period_end: true },
          acct.stripe_account,
        );
    } catch (e) {
      if (e.code !== "stripe_gone") throw e;
    }
    await syncRequest(r, r.stripe_subscription, acct.stripe_account);
  };
  /* wave C: a card request follows its term. Every request whose term has closed (paused, its fee changed, renewed,
     the coaching ended) is stopped at the end of what is paid for; asked by the coach's app and before any new ask. */
  const sweepTerms = async (coachId) => {
    const list = db.staleTermAsks ? await db.staleTermAsks(coachId) : [];
    for (const r of list) {
      try {
        // a fixed term's subscription already stops at the term's end: bring that to the end of what is paid
        if (
          r.status === "cancelling" &&
          r.stripe_subscription &&
          r.period_end > now()
        ) {
          const acct = await db.getAccount(r.coach_id);
          if (acct) {
            const path =
              "/subscriptions/" + encodeURIComponent(r.stripe_subscription);
            await stripe(
              "POST",
              path,
              { cancel_at: Math.floor(r.period_end / 1000) },
              acct.stripe_account,
            );
            // it now ends with what is paid, not with the term: not looked at again
            await db.setRequest(r.id, { stop_on: null });
            await syncRequest(
              { ...r, stop_on: null },
              r.stripe_subscription,
              acct.stripe_account,
            );
          }
          continue;
        }
        await stopRequest(r);
      } catch (e) {
        /* tried again at the next sweep */
      }
    }
    return list;
  };
  /* a fixed term's card subscription stops at the term's end: set once Stripe has made the subscription */
  const stopAtEnd = async (r, subId, account) => {
    if (!r.stop_on || r.every === "once") return;
    const at = Math.floor(
      Date.parse(String(r.stop_on).slice(0, 10) + "T23:00:00Z") / 1000,
    );
    if (!(at * 1000 > now())) return;
    try {
      await stripe(
        "POST",
        "/subscriptions/" + encodeURIComponent(subId),
        { cancel_at: at },
        account,
        "ember-stop-" + r.id,
      );
    } catch (e) {
      if (e.code !== "stripe_gone") throw e;
    }
  };
  const checkoutFor = async (r, acct) => {
    const sub = r.every !== "once";
    const meta = { request: r.id };
    const page = payPage(r.code);
    const s = await stripe(
      "POST",
      "/checkout/sessions",
      {
        mode: sub ? "subscription" : "payment",
        success_url: page + "&done=1",
        cancel_url: page,
        client_reference_id: r.id,
        metadata: meta,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: r.currency,
              unit_amount: r.amount,
              product_data: { name: r.name },
              ...(sub
                ? {
                    recurring: {
                      interval: r.every,
                      interval_count: r.every_n || 1,
                    },
                  }
                : {}),
            },
          },
        ],
        ...(sub
          ? {
              subscription_data: {
                metadata: meta,
                ...(r.trial_days > 0
                  ? { trial_period_days: r.trial_days }
                  : {}),
                // replacing a stopped request: nothing is taken until what they already paid for runs out
                ...(r.from_at && Date.parse(r.from_at) > now() + 48 * 3600e3
                  ? { trial_end: Math.floor(Date.parse(r.from_at) / 1000) }
                  : {}),
                ...(fee > 0 ? { application_fee_percent: fee } : {}),
              },
            }
          : {
              payment_intent_data: {
                metadata: meta,
                ...(fee > 0
                  ? {
                      application_fee_amount: Math.round(
                        (r.amount * fee) / 100,
                      ),
                    }
                  : {}),
              },
            }),
      },
      acct.stripe_account,
    );
    return s.url;
  };

  /* ---------- an account pays Ember ---------- */
  const priceSeen = {};
  // The tiers, the free days and who is offered a plan are the database's (ember_plans, ember_settings): read
  // there, kept for a minute. Without that part of the database (an older test), the figures above stand.
  let planSeen = null;
  const planSet = async () => {
    if (planSeen && now() - planSeen.at < (deps.plansKeep ?? 60000))
      return planSeen.set;
    let set = {
      all: TIERS,
      tiers: TIERS,
      facts: null,
      trial_days: COACH_TRIAL_DAYS,
    };
    if (db.plans) {
      const f = (await db.plans()) || {};
      const rows = (Array.isArray(f.tiers) ? f.tiers : []).filter(
        (t) => t && /^[a-z][a-z0-9]{1,23}$/.test(t.tier || ""),
      );
      if (rows.length)
        set = {
          all: rows.map((t) => t.tier),
          tiers: rows.filter((t) => t.on_sale !== false).map((t) => t.tier),
          facts: rows.map((t) => ({
            tier: t.tier,
            name: String(t.name || t.tier),
            clients: t.clients == null ? null : Number(t.clients),
          })),
          trial_days: Number.isFinite(Number(f.trial_days))
            ? Math.max(0, Math.min(365, Math.round(Number(f.trial_days))))
            : COACH_TRIAL_DAYS,
        };
    }
    planSeen = { at: now(), set };
    return set;
  };
  /** is this person offered a plan to buy (ember_settings plan_sales)? What they already pay for is never hidden. */
  const maySell = async (userId) =>
    !db.salesFor || !!(await db.salesFor(userId));
  /** what a product costs, read from Stripe so the app never shows a price Stripe would not charge */
  const priceOf = async (plan) => {
    const id =
      prices[plan] || (/^coach_/.test(plan) ? coachKey(plan.slice(6)) : "");
    if (!ready() || !id) return null;
    const had = priceSeen[plan];
    if (had && now() - had.at < PRICE_LIFE) return had.price;
    try {
      const p = /^price_/.test(id)
        ? await stripe("GET", "/prices/" + encodeURIComponent(id))
        : ((
            await stripe("GET", "/prices", {
              lookup_keys: [id],
              active: true,
              limit: 1,
            })
          ).data || [])[0] || {};
      const price =
        p.active !== false && p.unit_amount > 0 && p.recurring
          ? {
              id: String(p.id),
              amount: p.unit_amount,
              currency: String(p.currency),
              every: String(p.recurring.interval),
              vat:
                p.tax_behavior === "inclusive"
                  ? "included"
                  : p.tax_behavior === "exclusive"
                    ? "added"
                    : "",
            }
          : null;
      priceSeen[plan] = { at: now(), price };
      return price;
    } catch (e) {
      return null;
    }
  };
  const syncEntitlement = async (ent, subId) => {
    let state;
    try {
      const sub = await stripe(
        "GET",
        "/subscriptions/" + encodeURIComponent(subId),
      );
      state = {
        ...subState(sub),
        trial: sub.status === "trialing",
        tier:
          ent.product === "coach"
            ? tierOf(sub, prices, (await planSet()).all) || ent.tier || null
            : null,
      };
    } catch (e) {
      if (e.code !== "stripe_gone") throw e;
      state = {
        status: "ended",
        period_end: null,
        trial: false,
        tier: ent.tier || null,
      };
    }
    await db.putEntitlement({
      ...ent,
      source: "stripe",
      stripe_subscription: subId,
      ...state,
    });
    return state;
  };

  /* ---------- Stripe's notices ---------- */
  // A lead paid through a payment link Ember made for a coach's package (Sales round 3). The notice is only a
  // nudge: the session is read again from Stripe, and only one Stripe says is paid is written down.
  const onSalePaid = async (s, account, at) => {
    const acct = await db.accountByStripe(account);
    if (!acct || acct.coach_id !== String((s.metadata || {}).ws || "") || !db.salesStripePaid) return;
    const got = await stripe(
      "GET",
      "/checkout/sessions/" + encodeURIComponent(String(s.id)),
      { expand: ["line_items"] },
      account,
    );
    if (got.payment_status !== "paid" || !(got.amount_total > 0)) return;
    const who = got.customer_details || {};
    const line = ((got.line_items && got.line_items.data) || [])[0] || {};
    await db.salesStripePaid(acct.coach_id, {
      ref: String(got.id),
      email: String(who.email || ""),
      name: String(who.name || ""),
      amount: Number(got.amount_total),
      currency: String(got.currency || "eur"),
      price: String((line.price && line.price.id) || ""),
      at: got.created > 0 ? got.created * 1000 : at,
    });
  };
  const onSession = async (s, account, at) => {
    const meta = s.metadata || {};
    if (account && meta.ember === "sale") return onSalePaid(s, account, at);
    if (account) {
      const r = await db.getRequest(
        String(meta.request || s.client_reference_id || ""),
      );
      const acct = r ? await db.getAccount(r.coach_id) : null;
      if (!r || !acct || acct.stripe_account !== account) return; // not one of Ember's, or not this coach's
      if (s.mode === "subscription" && s.subscription) {
        await db.setRequest(r.id, { stripe_customer: s.customer || null });
        await stopAtEnd(r, String(s.subscription), account);
        await syncRequest(r, String(s.subscription), account);
      } else if (s.mode === "payment" && s.payment_status === "paid") {
        await db.setRequest(r.id, {
          status: "paid",
          stripe_customer: s.customer || null,
          stripe_payment: s.payment_intent || null,
        });
        await db.putReceipt({
          id: String(s.payment_intent || s.id),
          request_id: r.id,
          coach_id: r.coach_id,
          amount: Number(s.amount_total) || r.amount,
          currency: String(s.currency || r.currency),
          at,
        });
      }
      return;
    }
    const user = String(meta.user || s.client_reference_id || "");
    if (!PRODUCTS.includes(meta.product) || !user || !s.subscription) return;
    await syncEntitlement(
      {
        user_id: user,
        product: meta.product,
        stripe_customer: s.customer || null,
      },
      String(s.subscription),
    );
  };
  const onSub = async (subId, meta, account) => {
    if (account) {
      const r =
        (await db.requestBySub(subId)) ||
        (meta && meta.request
          ? await db.getRequest(String(meta.request))
          : null);
      const acct = r ? await db.getAccount(r.coach_id) : null;
      if (r && acct && acct.stripe_account === account)
        await syncRequest(r, subId, account);
      return r;
    }
    const ent =
      (await db.entitlementBySub(subId)) ||
      (meta && PRODUCTS.includes(meta.product) && meta.user
        ? { user_id: String(meta.user), product: meta.product }
        : null);
    if (ent) await syncEntitlement(ent, subId);
    return null;
  };
  const onInvoice = async (inv, account, paid, at) => {
    const subId = invoiceSub(inv);
    if (!subId) return;
    let meta = null;
    // the invoice can arrive before the notice that the payment page was completed: ask Stripe whose it is
    if (
      account
        ? !(await db.requestBySub(subId))
        : !(await db.entitlementBySub(subId))
    ) {
      try {
        meta = (
          await stripe(
            "GET",
            "/subscriptions/" + encodeURIComponent(subId),
            null,
            account || undefined,
          )
        ).metadata;
      } catch (e) {
        if (e.code !== "stripe_gone") throw e;
      }
    }
    const r = await onSub(subId, meta, account);
    if (r && paid && inv.amount_paid > 0) {
      const when = inv.status_transitions && inv.status_transitions.paid_at;
      await db.putReceipt({
        id: String(inv.id),
        request_id: r.id,
        coach_id: r.coach_id,
        amount: Number(inv.amount_paid),
        currency: String(inv.currency || r.currency),
        at: when > 0 ? when * 1000 : at,
      });
    }
  };
  const onRefund = async (charge, account, at) => {
    const acct = account ? await db.accountByStripe(account) : null;
    if (!acct || !(charge.amount_refunded > 0)) return;
    let r = charge.payment_intent
      ? await db.requestByPayment(String(charge.payment_intent))
      : null;
    if (!r) {
      // a subscription's payment: its receipt is the invoice, which names the request
      let inv =
        typeof charge.invoice === "string"
          ? charge.invoice
          : (charge.invoice && charge.invoice.id) || "";
      if (!inv && charge.payment_intent) {
        try {
          const pays = await stripe(
            "GET",
            "/invoice_payments",
            {
              "payment[type]": "payment_intent",
              "payment[payment_intent]": String(charge.payment_intent),
              limit: 1,
            },
            account,
          );
          const p = pays && Array.isArray(pays.data) && pays.data[0];
          inv = p
            ? typeof p.invoice === "string"
              ? p.invoice
              : (p.invoice && p.invoice.id) || ""
            : "";
        } catch (e) {
          /* filed to nobody, as before */
        }
      }
      const rc = inv && db.getReceipt ? await db.getReceipt(inv) : null;
      if (rc && rc.request_id) r = { id: rc.request_id };
    }
    // one line for a charge's refunds, holding the total given back so far
    await db.putReceipt({
      id: "refund:" + charge.id,
      request_id: r ? r.id : null,
      coach_id: acct.coach_id,
      amount: -Number(charge.amount_refunded),
      currency: String(charge.currency || "eur"),
      at,
    });
  };

  return {
    /**
     * A request from the app.
     * @param {{ token: string, body: any }} req
     */
    async handle(req) {
      const user = req.token ? await deps.whoIs(req.token) : null;
      if (!user) return fail(401, "session_expired", "Sign in again.");
      const body = req.body || {};
      const action = String(body.action || "");
      const ok = (out) => ({ status: 200, body: out });
      try {
        /* --- the coach's own Stripe account --- */
        if (action === "account") {
          let a = await db.getAccount(user.id);
          if (a && !a.ready && ready()) {
            // back from Stripe's form: ask Stripe rather than wait for its notice
            try {
              const state = accountState(
                await stripe(
                  "GET",
                  "/accounts/" + encodeURIComponent(a.stripe_account),
                ),
              );
              if (state.ready !== a.ready || state.submitted !== a.submitted) {
                await db.setAccountState(a.stripe_account, state);
                a = { ...a, ...state };
              }
            } catch (e) {
              /* shown as it was last known */
            }
          }
          const may = await connectFor(user.id);
          if (may && ready() && a) await sweepTerms(user.id).catch(() => {});
          return ok({
            set_up: ready(),
            connect: may,
            connected: !!a,
            ready: !!(a && a.ready),
            submitted: !!(a && a.submitted),
            fee,
          });
        }
        if (action === "connect") {
          if (!ready())
            return fail(
              503,
              "not_set_up",
              "Payments are not set up on this server yet.",
            );
          if (!(await connectFor(user.id)))
            return fail(
              503,
              "connect_off",
              "Taking payments from clients is not switched on yet.",
            );
          let a = await db.getAccount(user.id);
          if (!a) {
            // the coach's own account: they pay Stripe's fees, Stripe carries the risk, and they get Stripe's
            // full dashboard. Ember can make charges on it and nothing more.
            const made = await stripe(
              "POST",
              "/accounts",
              {
                controller: {
                  fees: { payer: "account" },
                  losses: { payments: "stripe" },
                  stripe_dashboard: { type: "full" },
                  requirement_collection: "stripe",
                },
                metadata: { ember_user: user.id },
              },
              undefined,
              "ember-account-" + user.id,
            );
            a = { stripe_account: String(made.id), ...accountState(made) };
            await db.putAccount(user.id, a);
          }
          const link = await stripe("POST", "/account_links", {
            account: a.stripe_account,
            type: "account_onboarding",
            refresh_url: backVia(body.back, "again"),
            return_url: backVia(body.back, "connected"),
          });
          return ok({ url: link.url });
        }

        /* --- asking someone to pay --- */
        if (action === "request" && (body.term || body.sale)) {
          // Ask to pay (wave C): a client's term, or one part of a sale's plan. What is asked is the database's.
          if (!ready())
            return fail(
              503,
              "not_set_up",
              "Payments are not set up on this server yet.",
            );
          if (!(await connectFor(user.id)))
            return fail(
              503,
              "connect_off",
              "Taking payments from clients is not switched on yet.",
            );
          const acct = await db.getAccount(user.id);
          if (!acct || !acct.ready)
            return fail(409, "not_ready", "Finish setting up Stripe first.");
          const term = body.term ? String(body.term) : null,
            sale = term ? null : String(body.sale || ""),
            ref = term ? null : String(body.part || "");
          const f = db.askFacts
            ? await db.askFacts(user.id, term, sale, ref)
            : null;
          if (!f)
            return fail(
              404,
              "not_found",
              "There is nothing to ask for there now.",
            );
          const [every, n] =
            f.k === "term" ? TERM_STRIPE[f.every] || ["month", 1] : ["once", 1];
          const amount = toCents(f.k === "term" ? f.fee : f.left);
          if (!amount)
            return fail(
              400,
              "bad_amount",
              "Card payments through Ember are from 1 to 5,000.",
            );
          const currency = String(f.currency || "").toLowerCase();
          if (!["eur", "gbp"].includes(currency))
            return fail(
              400,
              "bad_currency",
              "Card payments are in euro or sterling.",
            );
          // a request for a term that has closed is stopped first: a changed fee never charges twice
          const gone = term ? await sweepTerms(user.id) : [];
          const stopOn =
            f.k === "term" && every !== "once" && f.ends_on
              ? String(f.ends_on).slice(0, 10)
              : null;
          if (stopOn && stopOn <= new Date(now()).toISOString().slice(0, 10))
            return fail(
              409,
              "term_ending",
              "This term ends today. Record what happened with it first.",
            );
          // asking twice for the same thing gives the same link
          const had = db.openAsk
            ? await db.openAsk(user.id, term, sale, ref)
            : null;
          if (had) return ok({ request: shown(had), url: payPage(had.code) });
          let link = null;
          if (f.link_id) {
            link = await db.getLink(String(f.link_id));
            if (
              link &&
              (link.coach_id !== user.id || link.client_id === link.coach_id)
            )
              link = null;
          }
          const label = String(body.name || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 60);
          const r = await db.addRequest({
            code: newCode(),
            coach_id: user.id,
            link_id: link ? link.id : null,
            client_id:
              link && ["active", "paused"].includes(link.status)
                ? link.client_id
                : null,
            coach_name: String(
              (link && link.coach_name) || body.coach_name || "",
            ).slice(0, 40),
            name:
              label ||
              (f.k === "term"
                ? "Coaching"
                : f.ref === "dep"
                  ? "Deposit"
                  : "Payment"),
            amount,
            currency,
            every,
            every_n: n,
            trial_days: 0,
            status: "open",
            term_id: term,
            sale_id: sale || null,
            part_ref: ref || null,
            stop_on: stopOn,
            // the same client's stopped card payment runs to the end of what was paid: this one starts after it
            from_at:
              every === "once"
                ? null
                : (() => {
                    const ends = gone
                      .filter(
                        (g) =>
                          f.link_id &&
                          g.link_id === f.link_id &&
                          g.period_end > now(),
                      )
                      .map((g) => g.period_end);
                    return ends.length
                      ? new Date(Math.max(...ends)).toISOString()
                      : null;
                  })(),
          });
          return ok({ request: shown(r), url: payPage(r.code) });
        }
        if (action === "refund") {
          // money given back from Ember: the coach's own account, a payment Stripe took for them, up to what it was
          if (!ready() || !(await connectFor(user.id)))
            return fail(
              503,
              "connect_off",
              "Taking payments from clients is not switched on yet.",
            );
          const rc = db.getReceipt
            ? await db.getReceipt(String(body.id || ""))
            : null;
          if (
            !rc ||
            rc.coach_id !== user.id ||
            !(rc.amount > 0) ||
            /^refund:/.test(rc.id)
          )
            return fail(404, "not_found", "That payment was not found.");
          const acct = await db.getAccount(user.id);
          if (!acct)
            return fail(
              409,
              "not_ready",
              "Your Stripe account is no longer connected.",
            );
          let want =
            body.amount == null ? rc.amount : Math.round(Number(body.amount));
          if (!(want >= 1 && want <= rc.amount))
            return fail(400, "bad_amount", "That is more than was paid.");
          let pi = /^pi_/.test(rc.id) ? rc.id : "";
          if (!pi && /^in_/.test(rc.id)) {
            const pays = await stripe(
              "GET",
              "/invoice_payments",
              { invoice: rc.id, limit: 1 },
              acct.stripe_account,
            );
            const p =
              pays &&
              Array.isArray(pays.data) &&
              pays.data[0] &&
              pays.data[0].payment;
            pi =
              p && typeof p.payment_intent === "string"
                ? p.payment_intent
                : (p && p.payment_intent && p.payment_intent.id) || "";
          }
          if (!pi)
            return fail(
              409,
              "not_allowed",
              "Give this one back from your Stripe dashboard.",
            );
          // what was already given back of it, by Ember or in Stripe: only the rest can be
          let back = 0;
          try {
            const pit = await stripe(
              "GET",
              "/payment_intents/" + encodeURIComponent(pi),
              { "expand[]": "latest_charge" },
              acct.stripe_account,
            );
            const ch =
              pit && pit.latest_charge && typeof pit.latest_charge === "object"
                ? pit.latest_charge
                : null;
            back = ch ? Number(ch.amount_refunded) || 0 : 0;
          } catch (e) {
            if (e.code === "stripe_gone")
              return fail(404, "not_found", "That payment was not found.");
            throw e;
          }
          if (back >= rc.amount)
            return fail(
              409,
              "given_back",
              "All of this payment has been given back already.",
            );
          if (body.amount == null) want = rc.amount - back;
          if (want > rc.amount - back)
            return fail(
              400,
              "bad_amount",
              "Only " +
                ((rc.amount - back) / 100).toFixed(2) +
                " of it is left to give back.",
            );
          const once = String(body.once || "")
            .replace(/[^a-z0-9]/gi, "")
            .slice(0, 40);
          const made = await stripe(
            "POST",
            "/refunds",
            {
              payment_intent: pi,
              amount: want,
              metadata: { ember_receipt: rc.id },
            },
            acct.stripe_account,
            "ember-refund-" + rc.id + "-" + want + (once ? "-" + once : ""),
          );
          // Stripe's own notice (charge.refunded) writes it into the ledger, as for a refund made in Stripe
          return ok({
            refund: {
              status: String(made.status || "pending"),
              amount: Number(made.amount) || want,
            },
          });
        }
        if (action === "term_sweep") {
          // the coach's app after a term paused, changed or ended: stop the card payments that followed it
          if (!ready() || !(await connectFor(user.id)))
            return ok({ stopped: 0 });
          return ok({ stopped: (await sweepTerms(user.id)).length });
        }
        if (action === "stripe_money") {
          // read on request, never kept: the coach's disputes, payouts and balance on their own account
          if (!ready() || !(await connectFor(user.id)))
            return fail(
              503,
              "connect_off",
              "Taking payments from clients is not switched on yet.",
            );
          const acct = await db.getAccount(user.id);
          if (!acct || !acct.ready)
            return fail(409, "not_ready", "Finish setting up Stripe first.");
          const [dis, pay, bal] = await Promise.all([
            stripe("GET", "/disputes", { limit: 10 }, acct.stripe_account),
            stripe("GET", "/payouts", { limit: 10 }, acct.stripe_account),
            stripe("GET", "/balance", null, acct.stripe_account),
          ]);
          const day = (s) =>
            s > 0 ? new Date(s * 1000).toISOString().slice(0, 10) : null;
          const list = (x) => (x && Array.isArray(x.data) ? x.data : []);
          const sum = (a) =>
            (Array.isArray(a) ? a : []).map((b) => ({
              amount: Number(b.amount) || 0,
              currency: String(b.currency || ""),
            }));
          return ok({
            disputes: list(dis).map((d) => ({
              amount: Number(d.amount) || 0,
              currency: String(d.currency || ""),
              status: String(d.status || ""),
              reason: String(d.reason || ""),
              on: day(d.created),
              by: day(d.evidence_details && d.evidence_details.due_by),
            })),
            payouts: list(pay).map((p) => ({
              amount: Number(p.amount) || 0,
              currency: String(p.currency || ""),
              status: String(p.status || ""),
              on: day(p.arrival_date),
            })),
            balance: {
              available: sum(bal && bal.available),
              pending: sum(bal && bal.pending),
            },
          });
        }
        if (action === "request") {
          if (!ready())
            return fail(
              503,
              "not_set_up",
              "Payments are not set up on this server yet.",
            );
          if (!(await connectFor(user.id)))
            return fail(
              503,
              "connect_off",
              "Taking payments from clients is not switched on yet.",
            );
          const acct = await db.getAccount(user.id);
          if (!acct || !acct.ready)
            return fail(409, "not_ready", "Finish setting up Stripe first.");
          const offer = await db.getOffer(String(body.offer || ""));
          if (!offer || offer.coach_id !== user.id)
            return fail(
              404,
              "not_found",
              "That price is no longer on your list.",
            );
          let link = null;
          if (body.link) {
            link = await db.getLink(String(body.link));
            if (
              !link ||
              link.coach_id !== user.id ||
              !link.client_id ||
              !["active", "paused"].includes(link.status)
            )
              return fail(
                404,
                "not_found",
                "That client is no longer linked with you.",
              );
            // a coach trying the client's side as their own client: nobody pays themselves
            if (link.client_id === link.coach_id)
              return fail(
                400,
                "own_client",
                "That is you. Nobody pays themselves.",
              );
          }
          const r = await db.addRequest({
            code: newCode(),
            coach_id: user.id,
            link_id: link ? link.id : null,
            client_id: link ? link.client_id : null,
            coach_name: String(
              (link && link.coach_name) || body.coach_name || "",
            ).slice(0, 40),
            name: offer.name,
            amount: offer.amount,
            currency: offer.currency,
            every: offer.every,
            trial_days: offer.every === "once" ? 0 : offer.trial_days || 0,
            status: "open",
          });
          return ok({ request: shown(r), url: payPage(r.code) });
        }
        if (action === "withdraw" || action === "stop" || action === "keep") {
          const r = await db.getRequest(String(body.id || ""));
          const mine = r && (r.coach_id === user.id || r.client_id === user.id);
          if (!mine)
            return fail(404, "not_found", "That payment was not found.");
          if (action === "withdraw") {
            if (r.coach_id !== user.id || r.status !== "open")
              return fail(
                409,
                "not_allowed",
                "That can no longer be withdrawn.",
              );
            await db.setRequest(r.id, { status: "withdrawn" });
          } else if (action === "stop") {
            if (!["active", "late"].includes(r.status))
              return fail(409, "not_allowed", "There is nothing to stop.");
            await stopRequest(r);
          } else {
            // only the person paying can set their own payments going again
            if (
              r.client_id !== user.id ||
              r.status !== "cancelling" ||
              !r.stripe_subscription
            )
              return fail(
                409,
                "not_allowed",
                "That cannot be restarted. Ask your coach for a new link.",
              );
            const acct = await db.getAccount(r.coach_id);
            if (!acct)
              return fail(
                409,
                "not_allowed",
                "Your coach no longer takes payments through Ember.",
              );
            await stripe(
              "POST",
              "/subscriptions/" + encodeURIComponent(r.stripe_subscription),
              { cancel_at_period_end: false },
              acct.stripe_account,
            );
            await syncRequest(r, r.stripe_subscription, acct.stripe_account);
          }
          return ok({ request: shown(await db.getRequest(r.id)) });
        }
        if (action === "link_ended") {
          // coach and client have parted: nothing more is taken for that coaching
          const link = await db.getLink(String(body.link || ""));
          if (
            !link ||
            (link.coach_id !== user.id && link.client_id !== user.id)
          )
            return fail(404, "not_found", "Not found.");
          if (link.status !== "ended")
            return fail(409, "not_allowed", "That coaching has not ended.");
          let stopped = 0;
          for (const r of await db.requestsOfLink(link.id))
            if (["open", "active", "late"].includes(r.status)) {
              await stopRequest(r);
              stopped++;
            }
          return ok({ stopped });
        }
        if (action === "leaving") {
          // the account is about to be deleted: nobody is charged for it afterwards, and it charges nobody
          let stopped = 0;
          for (const r of await db.requestsOf(user.id))
            if (["open", "active", "late"].includes(r.status)) {
              try {
                await stopRequest(r);
                stopped++;
              } catch (e) {
                /* the rest are still tried */
              }
            }
          for (const ent of await db.entitlementsOf(user.id))
            if (
              ent.source === "stripe" &&
              ent.stripe_subscription &&
              ent.status !== "ended"
            ) {
              try {
                await stripe(
                  "DELETE",
                  "/subscriptions/" +
                    encodeURIComponent(ent.stripe_subscription),
                );
                stopped++;
              } catch (e) {
                /* gone already */
              }
            }
          return ok({ stopped });
        }

        /* --- paying Ember --- */
        if (action === "plans") {
          const mine = (await db.entitlementsOf(user.id)).map((e) => ({
            product: e.product,
            source: e.source,
            status: e.status,
            period_end: e.period_end || null,
            tier: e.tier || null,
            trial: !!e.trial,
          }));
          const set = await planSet(),
            sell = await maySell(user.id);
          const coach = {};
          if (sell)
            for (const t of set.tiers) coach[t] = await priceOf("coach_" + t);
          const told = (p) =>
            p
              ? {
                  amount: p.amount,
                  currency: p.currency,
                  every: p.every,
                  vat: p.vat,
                }
              : null;
          return ok({
            coach: Object.values(coach).some(Boolean)
              ? Object.fromEntries(set.tiers.map((t) => [t, told(coach[t])]))
              : null,
            plus: sell ? told(await priceOf("plus")) : null,
            trial_days: set.trial_days,
            // every tier's name and client limit, in order, so the app writes none of them down itself
            ...(set.facts ? { tiers: set.facts } : {}),
            mine,
          });
        }
        if (action === "change") {
          // a coach moves between plans: at once, with Stripe working out the difference
          const tier = String(body.tier || "");
          if (!(await planSet()).tiers.includes(tier))
            return fail(400, "bad_request", "Unknown plan.");
          const ent = await db.getEntitlement(user.id, "coach");
          if (
            !ent ||
            ent.source !== "stripe" ||
            !ent.stripe_subscription ||
            !["active", "cancelling"].includes(ent.status)
          )
            return fail(409, "not_allowed", "There is nothing to change.");
          const price = await priceOf("coach_" + tier);
          if (!price)
            return fail(503, "not_set_up", "That is not on sale yet.");
          const sub = await stripe(
            "GET",
            "/subscriptions/" + encodeURIComponent(ent.stripe_subscription),
          );
          const item =
            sub.items && Array.isArray(sub.items.data)
              ? sub.items.data[0]
              : null;
          if (!item)
            return fail(409, "not_allowed", "There is nothing to change.");
          await stripe(
            "POST",
            "/subscriptions/" + encodeURIComponent(ent.stripe_subscription),
            {
              items: [{ id: item.id, price: price.id }],
              proration_behavior: "create_prorations",
              cancel_at_period_end: false,
              metadata: { ...(sub.metadata || {}), tier },
            },
          );
          return ok(await syncEntitlement(ent, ent.stripe_subscription));
        }
        if (action === "billing") {
          // Stripe's own page for the card, invoices and VAT number
          const ents = (await db.entitlementsOf(user.id)).filter(
            (e) => e.source === "stripe" && e.stripe_customer,
          );
          const pick =
            ents.find((e) => e.product === String(body.product || "coach")) ||
            ents[0];
          if (!ready() || !pick)
            return fail(409, "not_allowed", "There is nothing to manage yet.");
          const s = await stripe("POST", "/billing_portal/sessions", {
            customer: pick.stripe_customer,
            return_url: web(body.back),
          });
          return ok({ url: s.url });
        }
        if (
          action === "subscribe" ||
          action === "unsubscribe" ||
          action === "resubscribe"
        ) {
          const product = String(body.product || "");
          if (!PRODUCTS.includes(product))
            return fail(400, "bad_request", "Unknown product.");
          const ent = await db.getEntitlement(user.id, product);
          if (action === "subscribe") {
            const set = await planSet();
            const tier =
              product === "coach"
                ? String(body.tier || set.tiers[0] || "")
                : "";
            if (product === "coach" && !set.tiers.includes(tier))
              return fail(400, "bad_request", "Unknown plan.");
            const price =
              ready() && (await maySell(user.id))
                ? await priceOf(product === "coach" ? "coach_" + tier : product)
                : null;
            if (!price)
              return fail(503, "not_set_up", "That is not on sale yet.");
            if (ent && ent.status !== "ended" && ent.source !== "gift")
              return fail(409, "not_allowed", "You already have this.");
            const meta = { product, user: user.id, ...(tier ? { tier } : {}) };
            // the first coach plan starts with a free fortnight; the card is taken at the start
            const trial =
              product === "coach" &&
              set.trial_days > 0 &&
              !(ent && ent.source === "stripe");
            const founding =
              product === "coach" && deps.foundingCoupon && db.foundingOf
                ? await db.foundingOf(user.id)
                : null;
            const s = await stripe("POST", "/checkout/sessions", {
              mode: "subscription",
              success_url: backVia(body.back, "subscribed"),
              cancel_url: backVia(body.back, "unchanged"),
              client_reference_id: user.id,
              metadata: meta,
              line_items: [{ quantity: 1, price: price.id }],
              subscription_data: {
                metadata: meta,
                ...(trial
                  ? {
                      trial_period_days: set.trial_days,
                      trial_settings: {
                        end_behavior: { missing_payment_method: "cancel" },
                      },
                    }
                  : {}),
              },
              ...(trial ? { payment_method_collection: "always" } : {}),
              ...(founding
                ? { discounts: [{ coupon: deps.foundingCoupon }] }
                : {}),
              ...(product === "coach"
                ? { tax_id_collection: { enabled: true } }
                : {}),
              ...(deps.tax
                ? {
                    automatic_tax: { enabled: true },
                    billing_address_collection: "required",
                  }
                : {}),
              ...(ent && ent.stripe_customer
                ? {
                    customer: ent.stripe_customer,
                    customer_update: { name: "auto", address: "auto" },
                  }
                : {}),
            });
            return ok({ url: s.url });
          }
          const stopping = action === "unsubscribe";
          if (
            !ent ||
            ent.source !== "stripe" ||
            !ent.stripe_subscription ||
            ent.status !== (stopping ? "active" : "cancelling")
          ) {
            // a payment owed and the person wants out: end it now
            if (
              stopping &&
              ent &&
              ent.source === "stripe" &&
              ent.stripe_subscription &&
              ent.status === "late"
            ) {
              await stripe(
                "DELETE",
                "/subscriptions/" + encodeURIComponent(ent.stripe_subscription),
              );
              return ok(await syncEntitlement(ent, ent.stripe_subscription));
            }
            return fail(409, "not_allowed", "There is nothing to change.");
          }
          await stripe(
            "POST",
            "/subscriptions/" + encodeURIComponent(ent.stripe_subscription),
            {
              cancel_at_period_end: stopping,
            },
          );
          return ok(await syncEntitlement(ent, ent.stripe_subscription));
        }
        /* --- Sales: a coach's own Stripe prices as what they sell (Sales round 3) --- */
        if (action === "stripe_prices" || action === "stripe_import") {
          if (!ready()) return fail(503, "not_set_up", "Payments are not set up on this server yet.");
          if (!connectOn()) return fail(503, "connect_off", "Taking payments from clients is not switched on yet.");
          const acct = await db.getAccount(user.id);
          if (!acct || !acct.ready) return fail(409, "not_connected", "Connect your Stripe account first.");
          if (action === "stripe_prices") {
            const got = await stripe(
              "GET",
              "/prices",
              { active: true, limit: 100, expand: ["data.product"] },
              acct.stripe_account,
            );
            const prices = (got.data || [])
              .filter((p) => p && p.product && typeof p.product === "object" && p.product.active !== false)
              .map(saleablePrice);
            return ok({ prices });
          }
          // one payment link a price, made on the coach's own account, named for Ember so its notice finds the sale
          const id = String(body.price || "");
          if (!/^price_[A-Za-z0-9]{6,60}$/.test(id)) return fail(400, "bad_request", "Which price?");
          const p = await stripe("GET", "/prices/" + encodeURIComponent(id), { expand: ["product"] }, acct.stripe_account);
          const row = saleablePrice(p);
          if (!p.active || !(row.amount > 0)) return fail(409, "not_saleable", "That price cannot be sold through a link.");
          const sub = !!p.recurring;
          const link = await stripe(
            "POST",
            "/payment_links",
            {
              line_items: [{ price: id, quantity: 1 }],
              metadata: { ember: "sale", ws: user.id },
              ...(sub
                ? { subscription_data: { metadata: { ember: "sale", ws: user.id } }, ...(fee > 0 ? { application_fee_percent: fee } : {}) }
                : fee > 0
                  ? { application_fee_amount: Math.round((row.amount * fee) / 100) }
                  : {}),
            },
            acct.stripe_account,
            "ember-sale-link-" + user.id + "-" + id,
          );
          return ok({ price: row, url: String(link.url || "") });
        }
        return fail(400, "bad_request", "Unknown action.");
      } catch (e) {
        const code = (e && e.code) || "stripe_unreachable";
        return fail(
          code === "stripe_busy" ? 429 : 502,
          code,
          "Stripe could not be reached.",
        );
      }
    },

    /**
     * The link a coach sends. With `info`, what the request is for, as data for Ember's payment page;
     * without, the hand-over to Stripe's own page. Nobody is signed in here: the code is what was sent.
     * @param {{ code?: string, info?: boolean }} q
     */
    async page(q) {
      const code = String(q.code || "");
      const r = /^[a-z0-9]{20,64}$/.test(code)
        ? await db.requestByCode(code)
        : null;
      if (q.info) {
        if (!r) return { status: 404, body: { error: { code: "not_found" } } };
        const acct = await db.getAccount(r.coach_id);
        return {
          status: 200,
          body: {
            coach_name: r.coach_name || "",
            name: r.name,
            amount: r.amount,
            currency: r.currency,
            every: r.every,
            every_n: r.every_n || 1,
            trial_days: r.trial_days || 0,
            status: r.status,
            period_end: r.period_end || null,
            can_pay: r.status === "open" && ready() && !!(acct && acct.ready),
          },
        };
      }
      const to = (extra) => ({
        status: 302,
        location:
          (r ? payPage(r.code) : deps.appUrls[0] + "pay.html?c=") + extra,
      });
      if (!r) return to("&e=gone");
      if (r.status !== "open") return to("");
      const acct = await db.getAccount(r.coach_id);
      if (!ready() || !acct || !acct.ready) return to("&e=later");
      try {
        return { status: 302, location: await checkoutFor(r, acct) };
      } catch (e) {
        return to("&e=later");
      }
    },

    /**
     * Stripe sends the browser here after its own pages (setting up an account, subscribing to Ember); this
     * sends it on into the app. It carries no secret and changes nothing.
     * @param {{ to?: string, r?: string }} q
     */
    back(q) {
      const result = ["connected", "again", "subscribed", "unchanged"].includes(
        String(q.r),
      )
        ? String(q.r)
        : "unchanged";
      return {
        status: 302,
        location:
          q.to === "app"
            ? APP_SCHEME + "?result=" + result
            : web(String(q.to || "")) + "#pay=" + result,
      };
    },

    /**
     * A notice from Stripe.
     * @param {{ raw: string, signature: string }} req
     */
    async hook(req) {
      if (
        !ready() ||
        !(await signedByStripe(
          req.raw,
          req.signature,
          deps.hookSecrets || [],
          now(),
        ))
      )
        return { status: 400, body: { error: "signature" } };
      let event;
      try {
        event = JSON.parse(req.raw);
      } catch (e) {
        return { status: 400, body: { error: "body" } };
      }
      const o = (event && event.data && event.data.object) || {};
      const account = event.account ? String(event.account) : "";
      const at = event.created > 0 ? event.created * 1000 : now();
      try {
        if (event.id && (await db.seenEvent(String(event.id))))
          return { status: 200, body: { seen: true } };
        const type = String(event.type || "");
        if (type === "account.updated")
          await db.setAccountState(String(o.id), accountState(o));
        else if (type === "account.application.deauthorized" && account)
          await db.setAccountState(account, { ready: false, submitted: false }); // the coach has cut Ember off
        else if (
          type === "checkout.session.completed" ||
          type === "checkout.session.async_payment_succeeded"
        )
          await onSession(o, account, at);
        else if (type === "invoice.paid" || type === "invoice.payment_failed")
          await onInvoice(o, account, type === "invoice.paid", at);
        else if (
          /^customer\.subscription\.(created|updated|deleted|paused|resumed)$/.test(
            type,
          )
        )
          await onSub(String(o.id), o.metadata, account);
        else if (type === "charge.refunded") await onRefund(o, account, at);
        if (event.id) await db.markEvent(String(event.id));
      } catch (e) {
        return { status: 500, body: { error: "later" } }; // Stripe sends the notice again
      }
      return { status: 200, body: { received: true } };
    },
  };
}
