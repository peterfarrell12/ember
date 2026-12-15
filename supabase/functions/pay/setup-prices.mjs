// Make Ember's own plans in a Stripe account, once per account. Run it again and it changes nothing that
// is already there. It works the same on a test-mode key and a live one, and on whichever Stripe account the
// key belongs to, so moving Ember to another account (the company's, later) is: new keys, run this once.
//
//   STRIPE_SECRET_KEY=sk_test_... node supabase/functions/pay/setup-prices.mjs            coach plans only
//   STRIPE_SECRET_KEY=sk_test_... node supabase/functions/pay/setup-prices.mjs --premium  and Premium too
//
// The tiers and their prices are the ones in the database (ember_plans). With SUPABASE_URL and
// SUPABASE_ANON_KEY set (the project's address and its public key, the two the web app is built with), they
// are read from the project as it stands; without, the figures the plans migration starts with are used.
// A tier whose price has changed gets a new price at Stripe and its key moves to it.
//
// The key is read from the environment and never written anywhere. Premium is left off unless asked for,
// because selling to consumers waits on VAT registration (owner's decision, 2 December 2026).
//
// Coach plans are business prices, shown plus VAT; Premium is a consumer price, shown including VAT. To
// change a price later, change its row in ember_plans and run this again (docs/PLANS.md): people already
// paying keep the price they signed up at.
import { readFileSync } from "node:fs";
import { API, VERSION, PLAN_KEYS, coachKey, formFields } from "./handler.js";

/** Premium for everyday users: a consumer price, made only when asked for. */
export const PREMIUM = { key: PLAN_KEYS.plus, product: "Ember Premium", note: "Ember AI, photo logging, meal plans", amount: 1499, currency: "eur", tax: "inclusive", premium: true };

/** The figures the plans migration starts with, for an account set up before the project can be asked. */
export function seedPlans(sql = readFileSync(new URL("../../migrations/20270113110000_ember_plans.sql", import.meta.url), "utf8")) {
  const block = /insert into public\.ember_plans \(tier, name, amount, clients, sort\) values([\s\S]*?);/.exec(sql);
  const rows = block ? [...block[1].matchAll(/\('([a-z0-9]+)', '([^']+)', (\d+), (null|\d+), (\d+)\)/g)] : [];
  return rows.map((m) => ({ tier: m[1], name: m[2], amount: Number(m[3]), currency: "eur", clients: m[4] === "null" ? null : Number(m[4]), on_sale: true }));
}

/** What to make at Stripe for these tiers (ember_plans rows): one monthly price each, before VAT. */
export const catalogue = (plans) =>
  plans
    .filter((p) => p.on_sale !== false)
    .map((p) => ({
      key: coachKey(p.tier),
      product: "Ember for coaches: " + p.name,
      note: p.clients == null ? "No client limit" : "Up to " + p.clients + " clients",
      amount: p.amount,
      currency: p.currency || "eur",
      tax: "exclusive",
    }));
export const CATALOGUE = [...catalogue(seedPlans()), PREMIUM];

/** The tiers as the project holds them now (plan_facts, which anyone may read), or null when it cannot be asked. */
export async function projectPlans({ url, anonKey, fetch: f = fetch }) {
  if (!url || !anonKey) return null;
  const res = await f(url.replace(/\/$/, "") + "/rest/v1/rpc/plan_facts", {
    method: "POST",
    headers: { apikey: anonKey, Authorization: "Bearer " + anonKey, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!res.ok) throw new Error("Could not read the plans from the project (" + res.status + ").");
  const out = await res.json();
  return Array.isArray(out && out.tiers) && out.tiers.length ? out.tiers : null;
}

export async function setupPrices({ key, premium = false, plans = null, fetch: f = fetch, log = console.log }) {
  if (!/^sk_(test|live)_/.test(key || "")) throw new Error("Set STRIPE_SECRET_KEY to a Stripe secret key (sk_test_... or sk_live_...).");
  const call = async (method, path, params) => {
    let url = API + path,
      body;
    if (method === "GET") url += "?" + formFields(params).toString();
    else body = formFields(params).toString();
    const res = await f(url, {
      method,
      headers: { Authorization: "Bearer " + key, "Stripe-Version": VERSION, "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const out = await res.json();
    if (!res.ok) throw new Error("Stripe: " + ((out.error && out.error.message) || res.status));
    return out;
  };
  const made = [];
  for (const p of [...catalogue(plans || seedPlans()), ...(premium ? [PREMIUM] : [])]) {
    const had = ((await call("GET", "/prices", { lookup_keys: [p.key], limit: 1 })).data || [])[0];
    if (had && had.unit_amount === p.amount && String(had.currency) === p.currency) {
      log(`${p.key}: already there (${had.id})`);
      made.push({ key: p.key, id: had.id, created: false });
      continue;
    }
    // A changed figure: a new price on the same product takes the key over. People already paying stay on
    // the price they signed up at, which is Stripe's rule; new subscriptions and plan moves get the new one.
    const price = await call("POST", "/prices", {
      currency: p.currency,
      unit_amount: p.amount,
      recurring: { interval: "month" },
      lookup_key: p.key,
      tax_behavior: p.tax,
      ...(had
        ? { product: typeof had.product === "string" ? had.product : had.product.id, transfer_lookup_key: true }
        : { product_data: { name: p.product, metadata: { note: p.note } } }),
      metadata: { ember: p.key },
    });
    log(`${p.key}: ${had ? `changed from ${had.unit_amount} to ${p.amount} (${price.id}, was ${had.id})` : `made (${price.id})`}`);
    made.push({ key: p.key, id: price.id, created: true, ...(had ? { replaced: had.id } : {}) });
  }
  return made;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    const plans = await projectPlans({ url: process.env.SUPABASE_URL || "", anonKey: process.env.SUPABASE_ANON_KEY || "" });
    console.log(plans ? "Figures read from the project." : "Figures: the ones the plans migration starts with (set SUPABASE_URL and SUPABASE_ANON_KEY to read the project's).");
    await setupPrices({ key: process.env.STRIPE_SECRET_KEY || "", premium: process.argv.includes("--premium"), plans });
  })().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
