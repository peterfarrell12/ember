// Supabase Edge Function entry point for `pay`. The logic is in handler.js.
//
// Secrets of the Supabase project (Edge Functions, Secrets). None of them is ever in the app or in git:
//   STRIPE_SECRET_KEY              Ember's Stripe secret key (sk_...). Without it nothing here is switched on.
//   STRIPE_WEBHOOK_SECRET          the signing secret (whsec_...) of the endpoint for Ember's own account
//   STRIPE_CONNECT_WEBHOOK_SECRET  the signing secret of the endpoint for connected accounts
// Settings, not secret, set the same way:
//   Prices are found at Stripe by lookup key (PLAN_KEYS in handler.js: ember_coach_starter_month,
//   ember_coach_pro_month, ember_coach_unlimited_month, ember_plus_month), made once per Stripe account by
//   setup-prices.mjs. A plan with no price at Stripe is not on sale. To use other prices, set
//   STRIPE_COACH_STARTER_PRICE, STRIPE_COACH_PRO_PRICE, STRIPE_COACH_UNLIMITED_PRICE or STRIPE_PLUS_PRICE
//   to a price id or a lookup key.
//   STRIPE_TAX              "on" once the owner is registered for VAT: Stripe Tax works it out at checkout
//   STRIPE_FOUNDING_COUPON  the Stripe coupon a founding coach's plan gets (coach_founding); unset = none
//   EMBER_FEE_PERCENT    Ember's share of what a client pays a coach; unset = 0
//   EMBER_APP_URLS       web addresses a browser may be sent back to, separated by commas; the first is the default
//
// Both Stripe endpoints point at  https://<project>.supabase.co/functions/v1/pay/hook
//
// Requests:
//   POST /pay            the app, signed in to Ember
//   POST /pay/hook       Stripe's notices
//   GET  /pay?c=<code>   someone opening a payment link: &info=1 for what it is, without for Stripe's page
//   GET  /pay/back       a browser coming back from one of Stripe's pages
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createHandler } from "./handler.js";
import { payDb } from "./db.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const appUrls = (
  Deno.env.get("EMBER_APP_URLS") ||
  "https://ember.peterfarrell2712.workers.dev/,http://localhost:8765/,http://127.0.0.1:8765/index.html"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const handler = createHandler({
  fetch: (url: string, init?: RequestInit) => fetch(url, init),
  secretKey: Deno.env.get("STRIPE_SECRET_KEY") || "",
  hookSecrets: [Deno.env.get("STRIPE_WEBHOOK_SECRET") || "", Deno.env.get("STRIPE_CONNECT_WEBHOOK_SECRET") || ""],
  selfUrl: SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/pay",
  appUrls,
  prices: {
    coach_starter: Deno.env.get("STRIPE_COACH_STARTER_PRICE") || "",
    coach_pro: Deno.env.get("STRIPE_COACH_PRO_PRICE") || "",
    coach_unlimited: Deno.env.get("STRIPE_COACH_UNLIMITED_PRICE") || "",
    plus: Deno.env.get("STRIPE_PLUS_PRICE") || "",
  },
  tax: Deno.env.get("STRIPE_TAX") === "on",
  foundingCoupon: Deno.env.get("STRIPE_FOUNDING_COUPON") || "",
  feePercent: Number(Deno.env.get("EMBER_FEE_PERCENT") || 0),
  async whoIs(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  db: payDb(admin),
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
const go = (location: string) =>
  new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const q = url.searchParams;
  const path = url.pathname.replace(/\/+$/, "");
  if (/\/hook$/.test(path)) {
    if (req.method !== "POST") return json(405, {});
    // the body must be the bytes Stripe signed: read as text, never parsed and written out again
    const r = await handler.hook({ raw: await req.text(), signature: req.headers.get("Stripe-Signature") || "" });
    return json(r.status, r.body);
  }
  if (req.method === "GET") {
    if (/\/back$/.test(path)) return go(handler.back({ to: q.get("to") || "", r: q.get("r") || "" }).location);
    const r = await handler.page({ code: q.get("c") || "", info: q.get("info") === "1" });
    return r.status === 302 ? go(r.location!) : json(r.status, r.body);
  }
  if (req.method !== "POST") return json(405, { error: { code: "bad_request", message: "POST only." } });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => ({}));
  const r = await handler.handle({ token, body });
  return json(r.status, r.body);
});
