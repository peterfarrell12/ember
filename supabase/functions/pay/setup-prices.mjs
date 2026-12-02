// Make Ember's own plans in a Stripe account, once per account. Run it again and it changes nothing that
// is already there. It works the same on a test-mode key and a live one, and on whichever Stripe account the
// key belongs to, so moving Ember to another account (the company's, later) is: new keys, run this once.
//
//   STRIPE_SECRET_KEY=sk_test_... node supabase/functions/pay/setup-prices.mjs            coach plans only
//   STRIPE_SECRET_KEY=sk_test_... node supabase/functions/pay/setup-prices.mjs --premium  and Premium too
//
// The key is read from the environment and never written anywhere. Premium is left off unless asked for,
// because selling to consumers waits on VAT registration (owner's decision, 2 December 2026).
//
// Coach plans are business prices, shown plus VAT; Premium is a consumer price, shown including VAT. To
// change a price later, make a new price in Stripe and move this lookup key to it ("transfer lookup key"):
// people already paying keep the price they signed up at.
import { API, VERSION, PLAN_KEYS, formFields } from "./handler.js";

export const CATALOGUE = [
  { key: PLAN_KEYS.coach_starter, product: "Ember for coaches: Starter", note: "Up to 5 clients", amount: 2999, tax: "exclusive" },
  { key: PLAN_KEYS.coach_pro, product: "Ember for coaches: Pro", note: "Up to 50 clients", amount: 9900, tax: "exclusive" },
  { key: PLAN_KEYS.coach_unlimited, product: "Ember for coaches: Unlimited", note: "No client limit", amount: 29900, tax: "exclusive" },
  { key: PLAN_KEYS.plus, product: "Ember Premium", note: "Ember AI, photo logging, meal plans", amount: 1499, tax: "inclusive", premium: true },
];

export async function setupPrices({ key, premium = false, fetch: f = fetch, log = console.log }) {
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
  for (const p of CATALOGUE.filter((c) => premium || !c.premium)) {
    const had = (await call("GET", "/prices", { lookup_keys: [p.key], limit: 1 })).data || [];
    if (had.length) {
      log(`${p.key}: already there (${had[0].id})`);
      made.push({ key: p.key, id: had[0].id, created: false });
      continue;
    }
    const price = await call("POST", "/prices", {
      currency: "eur",
      unit_amount: p.amount,
      recurring: { interval: "month" },
      lookup_key: p.key,
      tax_behavior: p.tax,
      product_data: { name: p.product, metadata: { note: p.note } },
      metadata: { ember: p.key },
    });
    log(`${p.key}: made (${price.id})`);
    made.push({ key: p.key, id: price.id, created: true });
  }
  return made;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  setupPrices({ key: process.env.STRIPE_SECRET_KEY || "", premium: process.argv.includes("--premium") }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
