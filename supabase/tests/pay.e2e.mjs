// Payments in real browsers against the LOCAL Supabase, with the test playing Stripe.
//
// The real `pay` handler and its real database code run inside this test, so the tables, their rules and
// the screens are all exercised together. Only Stripe itself is stood in for: its API, its set-up form, its
// payment page and the signed notices it sends. No network beyond this machine, and no money.
//   cd supabase && npm run start && npm run test:pay
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { createHandler } from "../functions/pay/handler.js";
import { payDb } from "../functions/pay/db.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const web = fileURLToPath(new URL("../../web", import.meta.url));
const env = Object.fromEntries(
  execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8" })
    .split("\n")
    .map((l) => l.match(/^(\w+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
assert.match(env.API_URL || "", /^http:\/\/(127\.0\.0\.1|localhost):/, "this test only runs against a local Supabase");

execFileSync("npx", ["vite", "build", "--outDir", "dist-local", "--logLevel", "error"], {
  cwd: web,
  env: { ...process.env, VITE_SUPABASE_URL: env.API_URL, VITE_SUPABASE_KEY: env.ANON_KEY },
  stdio: "inherit",
});
const server = spawn("python3", ["-m", "http.server", "8765"], { cwd: web + "/dist-local", stdio: "ignore" });
const SITE = "http://127.0.0.1:8765/";
const APP = SITE + "index.html";
await new Promise((r) => setTimeout(r, 1000));

const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });

/* ---------- Stripe, played by the test ---------- */
const KEY = "sk_test_only_in_this_test";
const HOOK = "whsec_platform_e2e",
  HOOK_CONNECT = "whsec_connect_e2e";
const S = { accounts: {}, subs: {}, sessions: {}, n: 0, calls: [] };
const MONTH = () => Math.floor(Date.now() / 1000) + 30 * 86400;
const stripe = async (url, init = {}) => {
  const path = new URL(url).pathname.replace(/^\/v1/, ""),
    body = Object.fromEntries(new URLSearchParams(init.body || "")),
    account = (init.headers && init.headers["Stripe-Account"]) || "";
  const reply = (status, out) => ({ ok: status < 300, status, json: async () => out });
  S.calls.push({ method: init.method, path, body, account });
  if (!init.headers || init.headers.Authorization !== "Bearer " + KEY) return reply(401, { error: {} });
  if (path === "/accounts") {
    const id = "acct_e2e" + ++S.n;
    S.accounts[id] = { id, charges_enabled: false, details_submitted: false };
    return reply(200, S.accounts[id]);
  }
  if (path.startsWith("/accounts/")) return reply(200, S.accounts[path.slice(10)] || {});
  if (path === "/account_links")
    return reply(200, {
      url: "https://connect.stripe.example/setup/" + body.account + "?return=" + encodeURIComponent(body.return_url),
    });
  if (path === "/checkout/sessions") {
    const id = "cs_e2e" + ++S.n;
    S.sessions[id] = { id, account, body };
    return reply(200, { id, url: "https://checkout.stripe.example/c/" + id });
  }
  if (path === "/prices") {
    // the coach plans exist at this Stripe; Premium does not, as before VAT is settled
    const key = new URL(url).searchParams.get("lookup_keys[0]");
    const plans = { ember_coach_starter_month: ["price_starter", 2999], ember_coach_pro_month: ["price_pro", 9900], ember_coach_unlimited_month: ["price_unlimited", 29900] };
    const p = plans[key];
    return reply(200, { data: p ? [{ id: p[0], lookup_key: key, active: true, unit_amount: p[1], currency: "eur", recurring: { interval: "month" }, tax_behavior: "exclusive" }] : [] });
  }
  if (path.startsWith("/subscriptions/")) {
    const sub = S.subs[path.slice(15)];
    if (!sub) return reply(404, { error: {} });
    if (init.method === "DELETE") sub.status = "canceled";
    if (init.method === "POST") sub.cancel_at_period_end = body.cancel_at_period_end === "true";
    if (init.method === "POST" && body["items[0][price]"]) {
      sub.items.data[0].price = { id: body["items[0][price]"] };
      sub.metadata = { ...sub.metadata, tier: body["metadata[tier]"] };
    }
    return reply(200, sub);
  }
  if (path === "/billing_portal/sessions") return reply(200, { url: "https://billing.stripe.example/" + body.customer });
  return reply(404, { error: {} });
};
const handler = createHandler({
  fetch: stripe,
  secretKey: KEY,
  hookSecrets: [HOOK, HOOK_CONNECT],
  selfUrl: env.API_URL + "/functions/v1/pay",
  appUrls: [SITE, APP],
  prices: { coach_starter: "ember_coach_starter_month", coach_pro: "ember_coach_pro_month", coach_unlimited: "ember_coach_unlimited_month" },
  whoIs: async (token) => {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  db: payDb(admin),
  plansKeep: 0, // so a change of figures is seen at once here
});
let seq = 0;
/** a notice as Stripe would send it, signed for the right endpoint */
const notice = async (type, object, account) => {
  const raw = JSON.stringify({
      id: "evt_e2e_" + Date.now() + "_" + ++seq,
      type,
      created: Math.floor(Date.now() / 1000),
      ...(account ? { account } : {}),
      data: { object },
    }),
    ts = Math.floor(Date.now() / 1000),
    v1 = createHmac("sha256", account ? HOOK_CONNECT : HOOK).update(ts + "." + raw).digest("hex");
  const r = await handler.hook({ raw, signature: `t=${ts},v1=${v1}` });
  assert.equal(r.status, 200, "the notice was accepted");
};
/** somebody completes Stripe's payment page: Stripe tells Ember, then sends the browser back */
const paid = async (id) => {
  const s = S.sessions[id],
    b = s.body,
    acct = s.account || undefined;
  const meta = b["metadata[request]"]
    ? { request: b["metadata[request]"] }
    : { product: b["metadata[product]"], user: b["metadata[user]"] };
  if (b.mode === "subscription") {
    const sub = "sub_e2e" + ++S.n,
      trial = !!b["subscription_data[trial_period_days]"];
    S.subs[sub] = {
      id: sub,
      status: trial ? "trialing" : "active",
      cancel_at_period_end: false,
      items: { data: [{ id: "si_e2e" + S.n, price: { id: b["line_items[0][price]"] }, current_period_end: MONTH() }] },
      metadata: { ...meta, ...(b["metadata[tier]"] ? { tier: b["metadata[tier]"] } : {}) },
    };
    s.sub = sub;
    await notice("checkout.session.completed", { id, mode: "subscription", subscription: sub, customer: "cus_e2e" + S.n, client_reference_id: b.client_reference_id, metadata: meta }, acct);
    await notice("invoice.paid", { id: "in_e2e" + ++S.n, amount_paid: trial ? 0 : Number(b["line_items[0][price_data][unit_amount]"] || 2900), currency: b["line_items[0][price_data][currency]"] || "eur", parent: { subscription_details: { subscription: sub } } }, acct);
  } else
    await notice("checkout.session.completed", { id, mode: "payment", payment_status: "paid", payment_intent: "pi_e2e" + ++S.n, customer: "cus_e2e" + S.n, amount_total: Number(b["line_items[0][price_data][unit_amount]"]), currency: b["line_items[0][price_data][currency]"], client_reference_id: b.client_reference_id, metadata: meta }, acct);
  return b.success_url;
};

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const go = (route, location) =>
  route.fulfill({
    status: 200,
    contentType: "text/html",
    body: `<!doctype html><script>location.replace(${JSON.stringify(location)})</script>`,
  });
/** the `pay` function, Stripe's set-up form and Stripe's payment page, for one browser */
async function wire(ctx) {
  await ctx.route("**/functions/v1/pay**", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
    const json = (r) =>
      route.fulfill({ status: r.status, headers: cors, contentType: "application/json", body: JSON.stringify(r.body) });
    if (req.method() === "GET") {
      if (u.pathname.endsWith("/back"))
        return go(route, handler.back({ to: u.searchParams.get("to") || "", r: u.searchParams.get("r") || "" }).location);
      const r = await handler.page({ code: u.searchParams.get("c") || "", info: u.searchParams.get("info") === "1" });
      return r.status === 302 ? go(route, r.location) : json(r);
    }
    const token = (req.headers().authorization || "").replace(/^Bearer\s+/i, "");
    return json(await handler.handle({ token, body: JSON.parse(req.postData() || "{}") }));
  });
  // the coach fills in Stripe's form: the account can now take payments
  await ctx.route("https://connect.stripe.example/**", async (route) => {
    const u = new URL(route.request().url());
    Object.assign(S.accounts[u.pathname.split("/").pop()], { charges_enabled: true, details_submitted: true });
    return go(route, u.searchParams.get("return"));
  });
  await ctx.route("https://checkout.stripe.example/**", async (route) =>
    go(route, await paid(new URL(route.request().url()).pathname.split("/").pop())),
  );
}

const people = [];
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
// the question about sharing usage (usage.e2e.mjs checks it) is marked as asked, so it does not cover these screens
const quietContext = async (o) => {
  const ctx = await browser.newContext(o);
  await ctx.addInitScript(() => {
    // once per tab, so a device the app has wiped (signing out, deleting the account) stays wiped
    if (sessionStorage.getItem("quiet")) return;
    sessionStorage.setItem("quiet", "1");
    localStorage.setItem("ember:usage:asked", "1");
  });
  return ctx;
};
const errs = [];
const clear = async (pg) => {
  for (let i = 0; i < 6; i++) {
    await pg.waitForTimeout(300);
    if (await pg.locator('[data-act="celeNext"]').count()) await pg.click('[data-act="celeNext"]');
    else break;
  }
};
const closeSheets = async (pg) => {
  for (let i = 0; i < 6 && (await pg.locator(".sheet").count()); i++) {
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(300);
  }
};
/** A browser signed in as `email` through an emailed link. `native` makes the page believe it is the phone app. */
async function signIn(tag, email, { native = false } = {}) {
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: APP } });
  if (link.error) throw link.error;
  const ctx = await quietContext({ viewport: { width: 390, height: 844 }, permissions: native ? ["notifications"] : [] });
  if (native)
    await ctx.addInitScript(() => {
      const cap = {};
      Object.defineProperty(cap, "isNativePlatform", { get: () => () => true, set() {}, enumerable: true });
      window.Capacitor = cap;
    });
  await wire(ctx);
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errs.push(tag + ": " + String(e)));
  await pg.goto(link.data.properties.action_link);
  return pg;
}
/* the access token of whoever is signed in on a page, to ask the server as them */
const tokenOf = (pg) =>
  pg.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
    return JSON.parse(localStorage.getItem(k)).access_token;
  });
/** A new person, signed in and through setup. */
async function person(tag) {
  const email = `pay-${tag}-${Date.now()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  people.push(data.user.id);
  const pg = await signIn(tag, email);
  await pg.waitForSelector("#hcGo", { timeout: 20000 });
  await pg.fill("#hcD", "03");
  await pg.fill("#hcM", "03");
  await pg.fill("#hcY", "1992");
  await pg.click("#hcGo");
  await pg.waitForSelector("#tgBody", { timeout: 20000 });
  await pg.click('#tgBody button:has-text("Male")');
  for (const [k, v] of [
    ["cm", "183"],
    ["kg", "86"],
  ])
    await pg.fill(`#tgBody [data-k="${k}"]`, v);
  await pg.click('[data-act="saveTargets"]');
  await pg.waitForSelector("#obLinks");
  await pg.click('#obLinks [data-act="close"]');
  await pg.waitForTimeout(300);
  await clear(pg);
  return { pg, id: data.user.id, email };
}
const shot = async (pg, name, desk) => {
  if (!process.env.SHOTS) return;
  const was = pg.viewportSize();
  const sizes = { all: [[320, 700, "dark"], [390, 844, "light"], [1280, 800, "dark"], [1440, 900, "light"]], true: [[390, 844, "light"], [1280, 800, "dark"]], false: [[320, 700, "dark"], [390, 844, "light"]] };
  for (const [width, height, colorScheme] of sizes[desk === "all" ? "all" : !!desk]) {
    await pg.setViewportSize({ width, height });
    await pg.emulateMedia({ colorScheme });
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png` });
  }
  await pg.setViewportSize(was);
  await pg.emulateMedia({ colorScheme: "light" });
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, " | ");
const until = async (what, test, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("timed out waiting for: " + what);
};
const requests = async () => (await admin.from("pay_requests").select("*").order("created_at")).data;
const results = [];
const step = async (name, run) => {
  if (process.env.TRACE) console.error("…", name);
  try {
    await run();
    results.push(["ok  ", name]);
  } catch (e) {
    const at = String((e && e.stack) || "").split("\n").find((l) => /pay\.e2e\.mjs/.test(l)) || "";
    results.push(["FAIL", name + "\n      " + String(e && e.message).split("\n").slice(0, 5).join(" | ") + (at ? " |" + at : "")]);
  }
};
/* on a phone the coach's bar is Command, Clients, Add, Messages, More: Payments is a tile at the foot of More */
const toMore = async (pg) => {
  if (!(await pg.locator('nav.tabs [data-tab="more"]').count())) return pg.click('nav.tabs [data-tab="clients"]');
  await pg.click('nav.tabs [data-tab="more"]');
  await pg.waitForSelector("#dhShort");
};
const openPayments = async (pg) => {
  await closeSheets(pg);
  await toMore(pg);
  await pg.click('button.act[data-act="payHome"]');
  await pg.waitForFunction(() => document.querySelector("#payBody") && !document.querySelector("#payBody .busy"));
};
const openClient = async (pg) => {
  await closeSheets(pg);
  await pg.click('nav.tabs [data-tab="clients"]');
  await pg.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
  await pg.click('[data-act="coClient"][data-id^="u:"]');
  await pg.waitForSelector("#ccBody");
  // Billing is a section of the Notes tab
  await pg.click('[data-act="ccTab"][data-t="notes"]');
  await pg.click('[data-act="ccSub"][data-t="bill"]');
  await pg.waitForSelector("#payClient");
};
const openCoachSpace = async (pg) => {
  await closeSheets(pg);
  await pg.reload();
  await pg.waitForSelector("#brandTag:not(.hide)", { timeout: 20000 });
  await pg.click("#brandTag");
  await pg.waitForSelector("#csBody");
};

/* what a person sets is under Settings, reached from the You page */
const toSettings = async (pg, sec) => {
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="stOpen"]');
  await pg.click(`[data-act="stGo"][data-sec="${sec}"]`);
};
try {
  const coach = await person("coach"),
    client = await person("client"),
    a = coach.pg,
    b = client.pg;
  // the two are coach and client already: that part is coach.e2e.mjs's to prove
  const link = (
    await admin
      .from("coach_links")
      .insert({ coach_id: coach.id, client_id: client.id, code: "PAY" + String(Date.now()).slice(-5), status: "active", coach_name: "Cillian", client_name: "Aoife", share: { food: true }, accepted_at: new Date().toISOString() })
      .select()
      .single()
  ).data;
  // card payments from clients start on 'testers' (client_pay): the coach is one, as the owner adds them in SQL
  assert.equal((await admin.from("ember_pay_testers").insert({ user_id: coach.id, note: "e2e" })).error, null);
  let subUrl = "";

  await step("a coach sets up to be paid: Stripe's own form, an account of their own, and Ember taking no cut", async () => {
    await a.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await a.click('[data-act="modeGo"][data-m="coach"]');
    await a.waitForSelector('[data-act="coachSetupLater"]');
    await a.click('[data-act="coachSetupLater"]');
    await a.waitForFunction(() => !document.querySelector(".sheet"));
    await toMore(a);
    await a.waitForSelector('button.act[data-act="payHome"]', { timeout: 30000 }); // shown once the server says payments are on
    assert.match(await text(a, 'button.act[data-act="payHome"]'), /Payments \| Get paid by card/);
    await shot(a, "pay-library", true);
    await a.click('button.act[data-act="payHome"]');
    await a.waitForSelector('#payBody [data-act="payConnect"]');
    assert.match(
      await text(a, "#payBody"),
      /Get paid by card[\s\S]*Your clients pay you directly[\s\S]*Ember never holds it\. Ember takes no cut\.[\s\S]*Ember does not see your bank details/,
    );
    assert.equal(await a.locator("#payOffers").count(), 0, "nothing to sell until Stripe is ready");
    await shot(a, "pay-setup");
    await a.click('[data-act="payConnect"]'); // off to "Stripe", which sends the browser back when the form is done
    await a.waitForSelector("#payBody .pill.good", { timeout: 30000 });
    assert.match(await text(a, "#payBody"), /Stripe \| Ready[\s\S]*Payments go to your own Stripe account/);
    assert.ok(!/#pay=/.test(a.url()), "the result is taken out of the address");
    const made = S.calls.find((c) => c.path === "/accounts");
    assert.deepEqual(
      [made.body["controller[fees][payer]"], made.body["controller[losses][payments]"], made.body["controller[stripe_dashboard][type]"]],
      ["account", "stripe", "full"],
    );
    const row = (await admin.from("pay_accounts").select("*").eq("coach_id", coach.id)).data[0];
    assert.deepEqual([row.ready, row.submitted, /^acct_e2e/.test(row.stripe_account)], [true, true, true]);
  });

  await step("the coach keeps a price list, and a price that is not a price is not saved", async () => {
    await a.click('[data-act="payOfferNew"]');
    await a.fill("#poName", "Monthly coaching");
    await a.click('[data-act="payOfferSave"]');
    assert.match(await text(a, "#payOut"), /Enter the price as a number/);
    await a.fill("#poAmt", "120");
    assert.match(await text(a, '[data-seg="poEvery"]'), /Every month \| Every week \| One payment/);
    await a.click('[data-seg="poTrial"] button[data-val="7"]');
    await shot(a, "pay-price");
    await a.click('[data-act="payOfferSave"]');
    await a.waitForFunction(() => /Monthly coaching/.test((document.querySelector("#payOffers") || {}).innerText || ""));
    await a.click('[data-act="payOfferNew"]');
    await a.fill("#poName", "Six-week plan");
    await a.fill("#poAmt", "90");
    await a.click('[data-seg="poCur"] button[data-val="gbp"]');
    await a.click('[data-seg="poEvery"] button[data-val="once"]');
    assert.equal(await a.isVisible("#poTrialWrap"), false, "a single payment has no trial");
    await a.click('[data-act="payOfferSave"]');
    await a.waitForFunction(() => /Six-week plan/.test((document.querySelector("#payOffers") || {}).innerText || ""));
    assert.match(
      await text(a, "#payOffers"),
      /Monthly coaching \| €120 a month, first 7 days free[\s\S]*Six-week plan \| £90, one payment/,
    );
    const offers = (await admin.from("pay_offers").select("name, amount, currency, every, trial_days").order("created_at")).data;
    assert.deepEqual(offers, [
      { name: "Monthly coaching", amount: 12000, currency: "eur", every: "month", trial_days: 7 },
      { name: "Six-week plan", amount: 9000, currency: "gbp", every: "once", trial_days: 0 },
    ]);
    await shot(a, "pay-home", true);
  });

  await step("asking a client to pay makes a link to send them, and nothing is paid yet", async () => {
    await openClient(a);
    assert.match(await text(a, "#payClient"), /Payment \| Ask for payment \| Nothing asked for yet/);
    await a.click('#payClient [data-act="payAsk"]');
    await a.waitForSelector("#payPick");
    assert.match(await text(a, ".sheet >> nth=-1"), /Ask Aoife to pay/);
    await a.click('#payPick button:has-text("Monthly coaching")');
    await a.waitForSelector("#payUrl");
    subUrl = await a.inputValue("#payUrl");
    assert.match(subUrl, /^http:\/\/127\.0\.0\.1:8765\/pay\.html\?c=[a-z0-9]{24}$/);
    assert.match(await text(a, ".sheet >> nth=-1"), /Send this link to Aoife[\s\S]*Monthly coaching, €120 a month, first 7 days free/);
    await shot(a, "pay-link");
    const r = (await requests())[0];
    assert.deepEqual(
      [r.status, r.coach_id, r.client_id, r.link_id, r.coach_name, r.amount, r.currency, r.every, r.trial_days, r.stripe_subscription],
      ["open", coach.id, client.id, link.id, "Cillian", 12000, "eur", "month", 7, null],
    );
    await openClient(a);
    assert.match(await text(a, "#payClient"), /Monthly coaching \| Aoife · €120 a month, first 7 days free \| Waiting to be paid/);
  });

  await step("the client sees what it is for and who is paid, pays on Stripe's page, and only Stripe's word marks it paid", async () => {
    await openCoachSpace(b);
    assert.match(await text(b, "#payCs"), /Monthly coaching \| Cillian · €120 a month, first 7 days free \| Not paid yet \| Pay by card/);
    assert.equal(await b.getAttribute("#payCs a.btn", "href"), subUrl);
    await shot(b, "pay-coachspace-open");
    const pp = await b.context().newPage();
    pp.on("pageerror", (e) => errs.push("pay page: " + String(e)));
    await pp.goto(subUrl);
    await pp.waitForSelector("#payGo");
    assert.match(
      await text(pp, "main"),
      /Cillian has asked you to pay[\s\S]*Monthly coaching \| €120 a month, first 7 days free \| Continue to payment[\s\S]*Your payment goes to Cillian, who is the seller[\s\S]*never holds your money or your card details[\s\S]*every month until it is stopped\. You can stop it at any time/,
    );
    await shot(pp, "pay-page");
    // coming back from Stripe's page without Stripe's notice proves nothing
    const fake = await b.context().newPage();
    await fake.goto(subUrl + "&done=1");
    await fake.waitForFunction(() => /Stripe is confirming your payment/.test(document.body.innerText));
    assert.equal((await requests())[0].status, "open");
    await fake.close();
    await pp.click("#payGo"); // to "Stripe", which tells Ember and sends the browser back
    await pp.waitForFunction(() => /Paid\. Thank you\. Next payment/.test(document.body.innerText), null, { timeout: 30000 });
    await shot(pp, "pay-page-paid");
    const session = Object.values(S.sessions)[0];
    assert.equal(session.account, Object.keys(S.accounts)[0], "charged on the coach's own Stripe account");
    assert.equal(session.body["subscription_data[trial_period_days]"], "7");
    assert.ok(!Object.keys(session.body).some((k) => /application_fee/.test(k)), "Ember takes no cut");
    const r = (await requests())[0];
    assert.deepEqual([r.status, r.stripe_subscription, !!r.period_end], ["active", session.sub, true]);
    assert.equal((await admin.from("pay_receipts").select("id")).data.length, 0, "a free trial's nil invoice is not income");
    await pp.close();
  });

  await step("both sides see it being paid; the first real payment shows in the coach's income", async () => {
    await openCoachSpace(b);
    assert.match(await text(b, "#payCs"), /Monthly coaching[\s\S]*Paying\. Next payment \d+ \w+ \| Stop payments/);
    assert.equal(await b.locator("#payCs a.btn").count(), 0, "nothing left to pay");
    await closeSheets(b);
    await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    assert.match(await text(b, '[data-act="payMine"]'), /Payments \| 1 being paid/);
    // the trial ends and Stripe takes the first payment
    const sub = Object.keys(S.subs)[0];
    S.subs[sub].status = "active";
    await notice("invoice.paid", { id: "in_first", amount_paid: 12000, currency: "eur", subscription: sub }, Object.keys(S.accounts)[0]);
    await a.reload();
    await openClient(a);
    assert.match(await text(a, "#payClient"), /Monthly coaching \| Aoife · €120 a month, first 7 days free \| Paying\. Next payment \d+ \w+ \| Stop/);
    await shot(a, "pay-client-card", true);
    await openPayments(a);
    assert.match(await text(a, "#payBody"), /This month \| €120 \| Last month \| Nothing yet \| 1 client paying by subscription/);
    assert.match(await text(a, 'button.act[data-act="payHome"]'), /1 client paying/);
    await shot(a, "pay-home-income", true);
  });

  await step("on a computer the coach view is a workspace: a side bar, a dashboard, a table of clients, a client's own page", async () => {
    try {
      await workspace();
    } finally {
      // the steps after this one run in a phone-sized window, so a failure here must not leave it wide
      await a.setViewportSize({ width: 390, height: 844 });
    }
  });
  async function workspace() {
    await closeSheets(a);
    await a.setViewportSize({ width: 1280, height: 800 });
    await a.waitForSelector('nav.tabs .sb-i[data-tab="home"]');
    assert.equal(await a.evaluate(() => document.body.classList.contains("cow")), true);
    assert.equal(await a.locator("nav.tabs .tab").count(), 0, "no phone tab bar");
    assert.match(
      await text(a, "nav.tabs"),
      /Coach Command[\s\S]*Clients[\s\S]*Check-ins[\s\S]*Messages[\s\S]*Business[\s\S]*Sales[\s\S]*Marketing[\s\S]*Programmes[\s\S]*Forms[\s\S]*Broadcasts[\s\S]*Settings/i,
    );
    // Payments is a row in Settings, Plan and payments, and a Home shortcut on a phone: not in the side bar
    assert.equal(await a.locator('nav.tabs [data-act="payHome"]').count(), 0);
    // Activity is the bell in the header now, not a side bar item
    assert.equal(await a.locator('nav.tabs .sb-i[data-tab="feed"]').count(), 0);
    assert.equal(await a.locator("#chipBell:not(.hide)").count(), 1);
    await a.click('nav.tabs .sb-i[data-tab="home"]');
    assert.match(await text(a, "#main"), /Needs you[\s\S]*Recent activity[\s\S]*Today[\s\S]*Your business[\s\S]*Paying by subscription/i);
    await shot(a, "desk-home", true);
    await a.click('nav.tabs .sb-i[data-tab="clients"]');
    await a.waitForSelector("table.ctab");
    // the coach's own list holds their own clients; the Sample clients come when asked for, from Settings
    assert.equal(await a.locator('#cdBody tr[data-act]:not([data-id^="u:"])').count(), 0, "no sample until asked for");
    await a.click('nav.tabs .sb-i[data-tab="settings"]');
    await a.click('#main [data-act="stGo"][data-sec="cl"]');
    await a.click('[data-act="coDemoOn"]:visible');
    await a.click('nav.tabs .sb-i[data-tab="clients"]');
    await a.waitForSelector("table.ctab");
    await a.waitForSelector("#smpOn");
    assert.match(await text(a, "table.ctab"), /Client[\s\S]*Programme[\s\S]*Sessions, 7 days[\s\S]*Food logged[\s\S]*Weight[\s\S]*Status[\s\S]*Aoife/i);
    await a.fill("#cdQ", "zzz");
    await a.waitForFunction(() => /No client matches that/.test(document.querySelector("#cdBody").innerText));
    await a.fill("#cdQ", "conor"); // one of the labelled sample clients
    await a.waitForFunction(() => document.querySelectorAll("#cdBody tr[data-act]").length === 1);
    assert.equal(await a.evaluate(() => document.activeElement.id), "cdQ", "typing is not interrupted by the list redrawing");
    await a.fill("#cdQ", "");
    // a column heading sorts by it, and again turns it round
    const firstName = () => a.evaluate(() => document.querySelector("#cdBody tr[data-act] b").textContent);
    await a.click('#cdHead [data-k="name"]');
    const az = await firstName();
    assert.equal(await a.getAttribute("#cdHead th >> nth=1", "aria-sort"), "ascending");
    await a.click('#cdHead [data-k="name"]');
    assert.equal(await a.getAttribute("#cdHead th >> nth=1", "aria-sort"), "descending");
    assert.notEqual(await firstName(), az);
    await a.click('#cdHead [data-k="look"]');
    assert.match(await text(a, "#cdBody tr >> nth=0"), /Food logged on|Pain at|No activity|Behind on sessions|No session for|check-in|Check-in late|Low recovery/i, "the ones who need a look come first");
    await shot(a, "desk-clients", true);
    // ticking clients brings up what can be done to several at once
    await a.click('#cdBody input[data-act="cdPick"] >> nth=0');
    await a.click('#cdBody input[data-act="cdPick"] >> nth=1');
    assert.match(await text(a, "#cdBulk"), /2 selected \| Message \| Tag \| Programme \| Term \| Archive \| Clear/);
    await a.click('[data-act="bulkTag"]');
    await a.fill("#tgNew", "Monday group");
    await a.click('[data-act="tagAdd"]');
    await a.click('.sheet >> nth=-1 >> .sheet-f [data-act="close"]');
    await a.click('[data-act="bulkClear"]');
    assert.equal(await a.locator("#cdBulk").count(), 0);
    // the tag filters the list, and the filter can be kept as a view
    await a.click("#cdTagsB");
    await a.click('.menu [data-act="cdTagFlip"]:has-text("Monday group")');
    await a.click(".pg-h h1"); // a click away puts the menu away
    await a.waitForFunction(() => document.querySelectorAll("#cdBody tr[data-act]").length === 2);
    await a.click('[data-act="cdViewSave"]');
    await a.fill("#cvwN", "Mondays");
    await a.click('[data-act="cdViewSaveGo"]');
    await a.waitForSelector('#cdBar [data-act="cdView"][aria-pressed="true"]:has-text("Mondays")');
    await a.click('#cdBar [data-act="cdView"]:has-text("Mondays")'); // off again: everyone
    await a.waitForFunction(() => document.querySelectorAll("#cdBody tr[data-act]").length > 2);
    // the same clients as a board, each in the column their state puts them in
    await a.click('[data-seg="cdB"] [data-val="b"]');
    assert.match(await text(a, "#cdBoard"), /Invited and applied[\s\S]*First fortnight[\s\S]*Active[\s\S]*Need a look[\s\S]*Paused/i);
    await shot(a, "desk-board", true);
    // and as a week: a row a client, a square a day, with what is not shared said so
    await a.click('[data-seg="cdB"] [data-val="h"]');
    await a.waitForSelector("#cdHeat tbody tr[data-act]");
    assert.equal(await a.locator("#cdHeat tbody tr >> nth=0 >> td.hc").count(), 7);
    assert.match(await text(a, "#cdHeat"), /Client[\s\S]*Food\s+Sessions[\s\S]*0 of 7[\s\S]*A dot is a session/);
    await shot(a, "desk-fortnight", true);
    await a.click('[data-seg="cdB"] [data-val="t"]');
    await a.waitForSelector("table.ctab");
    // the command bar: a key opens it, typing finds a client, Escape closes it
    await a.keyboard.press("Control+k");
    await a.waitForSelector("#cmdk #ckQ");
    await a.fill("#ckQ", "message conor");
    assert.match(await text(a, "#ckList"), /Message Conor/);
    await shot(a, "desk-command-bar", true);
    await a.keyboard.press("Escape");
    assert.equal(await a.locator("#cmdk").count(), 0);
    // every conversation on one page: the threads, the conversation, and that client's week beside it
    await a.click('nav.tabs .sb-i[data-tab="msgs"]');
    await a.waitForSelector(".mx #chT");
    // the client's details start folded to a bar (plan 9 of the coach walkthrough) and open when asked for
    if (await a.locator(".mx .mx-bar-t").count()) await a.click(".mx .mx-bar-t");
    await a.waitForSelector(".mx .mx-s");
    assert.match(await text(a, ".mx"), /Aoife Brennan[\s\S]*Days of food logged/);
    await a.fill("#chT", "A note half written");
    await a.click('.mx-t >> nth=1');
    await a.click('.mx-t >> nth=0');
    await a.waitForSelector(".mx #chT");
    assert.equal(await a.inputValue("#chT"), "A note half written", "what was being typed is kept");
    await a.fill("#chT", "");
    await shot(a, "desk-messages", true);
    await a.click('nav.tabs .sb-i[data-tab="clients"]');
    await a.waitForSelector("table.ctab");
    // a client opens as a page of the workspace, with the side bar still there
    await a.click('#cdBody tr[data-act="coClient"][data-id^="u:"]'); // the real client, not the sample of the same first name
    await a.waitForSelector(".scrim.pg #ccBody");
    assert.equal(await a.getAttribute('nav.tabs .sb-i[data-tab="clients"]', "aria-current"), "page");
    const box = await a.locator(".scrim.pg .sheet").boundingBox();
    assert.ok(box.x >= 230 && box.width > 900, "beside the side bar, filling the rest");
    // something done from that page opens in the middle, over it
    // Billing is a section of the Notes tab
  await a.click('[data-act="ccTab"][data-t="notes"]');
  await a.click('[data-act="ccSub"][data-t="bill"]');
    await a.click('#payClient [data-act="payAsk"]');
    await a.waitForSelector("#payPick");
    const dlg = await a.locator(".scrim:not(.pg) .sheet").boundingBox();
    assert.ok(dlg.width <= 760 && dlg.x > 250 && dlg.y > 20, "a dialog, not a sheet from the bottom");
    await shot(a, "desk-client", true);
    await a.keyboard.press("Escape");
    await a.click('.scrim.pg [data-act="close"]');
    await a.waitForFunction(() => !document.querySelector(".scrim.pg"));
    await a.waitForSelector("table.ctab");
    // the same account in a narrow window, as on a phone: the phone layout, on the same section
    await a.setViewportSize({ width: 390, height: 844 });
    await a.waitForSelector('nav.tabs .tab[data-tab="clients"]');
    assert.equal(await a.evaluate(() => document.body.classList.contains("cow")), false);
    assert.equal(await a.locator("table.ctab").count(), 0);
    await a.waitForSelector('[data-act="coClient"][data-id^="u:"]');
  }

  await step("a client cannot mark anything as paid, read another's requests, or see Stripe's identifiers", async () => {
    const anon = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
    const session = await b.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
      return k ? JSON.parse(localStorage.getItem(k)) : null;
    });
    assert.ok(session && session.access_token, "the client's own session");
    await anon.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
    const mine = await anon.from("pay_requests").select("id, status, amount");
    assert.equal(mine.data.length, 1);
    assert.ok((await anon.from("pay_requests").select("stripe_subscription")).error, "Stripe's ids are not readable");
    const id = mine.data[0].id;
    await anon.from("pay_requests").update({ status: "ended", amount: 100 }).eq("id", id);
    await anon.from("pay_requests").delete().eq("id", id);
    assert.ok((await anon.from("pay_requests").insert({ code: "x".repeat(24), coach_id: coach.id, client_id: client.id, name: "Free", amount: 100, currency: "eur", every: "once", status: "paid" })).error);
    assert.deepEqual((await requests()).map((r) => [r.status, r.amount]), [["active", 12000]], "nothing changed");
    assert.equal((await anon.from("pay_receipts").select("id")).data.length, 0, "the coach's income is the coach's");
    assert.equal((await anon.from("pay_offers").select("id")).data.length, 0);
    assert.equal((await anon.from("pay_accounts").select("coach_id")).data.length, 0);
    assert.ok((await anon.from("entitlements").insert({ user_id: client.id, product: "plus", source: "stripe", status: "active" })).error);
  });

  await step("stopping is as easy as starting: no more payments, and it says what stopping does not do", async () => {
    await openCoachSpace(b);
    await b.click('#payCs [data-act="payStop"]');
    await b.waitForSelector("#payConfirm");
    assert.match(
      await text(b, ".sheet >> nth=-1"),
      /Stop these payments\?[\s\S]*Monthly coaching, €120 a month, first 7 days free\.[\s\S]*No more payments are taken\. What is already paid for runs until \d+ \w+\.[\s\S]*This stops the payments only\. Cillian can still see what you share/,
    );
    await shot(b, "pay-stop");
    await b.click('[data-act="payStopGo"]');
    await b.waitForFunction(() => /Stops on \d+ \w+\. No more payments are taken\./.test((document.querySelector("#payCs") || {}).innerText || ""));
    const sub = Object.keys(S.subs)[0];
    assert.equal(S.subs[sub].cancel_at_period_end, true);
    assert.equal((await requests())[0].status, "cancelling");
    // and thinking better of it
    await b.click('#payCs [data-act="payKeep"]');
    await b.waitForFunction(() => /Paying\. Next payment/.test((document.querySelector("#payCs") || {}).innerText || ""));
    assert.equal(S.subs[sub].cancel_at_period_end, false);
  });

  await step("in the phone app nothing is offered for sale: an unpaid request is not shown, what is being paid is", async () => {
    // the coach asks for a second, one-off payment
    await openClient(a);
    await a.click('#payClient [data-act="payAsk"]');
    await a.click('#payPick button:has-text("Six-week plan")');
    await a.waitForSelector("#payUrl");
    await closeSheets(a);
    await openCoachSpace(b);
    assert.match(await text(b, "#payCs"), /Six-week plan \| Cillian · £90, one payment \| Not paid yet \| Pay by card/, "on the website it is offered");
    await shot(b, "pay-coachspace");
    const phone = await signIn("phone", client.email, { native: true });
    await phone.waitForSelector("#brandTag:not(.hide)", { timeout: 30000 });
    await phone.click("#brandTag");
    await phone.waitForSelector("#payCs");
    const t = await text(phone, "#csBody");
    assert.match(t, /Monthly coaching[\s\S]*Paying\. Next payment[\s\S]*Stop payments/);
    assert.doesNotMatch(t, /Six-week plan|£90|Pay by card|Not paid yet/);
    assert.equal(await phone.locator('#csBody a[href*="pay.html"]').count(), 0, "no link to a payment page");
    await closeSheets(phone);
    await phone.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await phone.click('[data-act="payMine"]');
    await phone.waitForSelector("#payMineBody .pay-row");
    assert.doesNotMatch(await text(phone, "#payMineBody"), /Six-week plan|Pay by card/);
    await phone.context().close();
  });

  await step("when the coach ends the coaching, the payments for it stop and the unpaid request is withdrawn", async () => {
    // the client is not offered ending it: stopping sharing says it does not stop a payment, and where to
    await closeSheets(b);
    await b.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await b.click('[data-act="myCoach"]');
    assert.equal(await b.locator('[data-act="cgEnd"]').count(), 0);
    await b.click('[data-act="cgStop"]');
    assert.match(await text(b, ".sheet >> nth=-1"), /This does not end the coaching\. Only Cillian can end it[\s\S]*It does not stop a payment either: you can stop paying them through Ember from your Coach space\./);
    await closeSheets(b);
    // the coach ends it, from Set up on the client's page
    await openClient(a);
    await a.click('[data-act="chSetUp"] >> nth=0');
    await a.click('.menu [data-act="coEndAsk"]');
    assert.match(await text(a, ".sheet >> nth=-1"), /What they pay you through Ember stops too: no more payments are taken\./);
    await a.click('[data-act="coEndGo"]');
    await until("the payments stopped", async () => {
      const rs = await requests();
      return rs[0].status === "cancelling" && rs[1].status === "withdrawn";
    });
    assert.equal(S.subs[Object.keys(S.subs)[0]].cancel_at_period_end, true);
    // the link the coach sent no longer takes a payment
    const pp = await b.context().newPage();
    await pp.goto(SITE + "pay.html?c=" + (await requests())[1].code);
    await pp.waitForFunction(() => /This link is no longer open/.test(document.body.innerText));
    assert.equal(await pp.locator("#payGo").count(), 0);
    await pp.close();
    // the client can still see, under You, what runs to the end of the month
    await closeSheets(b);
    await b.reload();
    await b.waitForSelector('#chipYou:not(.hide), .tabs [data-tab="you"]');
    // whatever opens by itself after a reload (the line that the coaching ended, a question) is put away first,
    // and the way to More is the one that can be seen: the tab on a phone, the chip on a computer
    // (a sheet can open a moment after the page is up, so this is tried again with whatever came put away, and
    // what it was is printed, to be known the next time)
    for (let i = 0; ; i++) {
      await closeSheets(b);
      try {
        await b.locator('.tabs [data-tab="you"]:visible, #chipYou:visible').first().click({ timeout: 6000 });
        break;
      } catch (e) {
        const over = await b.evaluate(() => {
          const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
          const sh = document.querySelector(".scrim, .sheet, dialog[open]");
          return ((sh || el || {}).innerText || "").replace(/\s+/g, " ").slice(0, 200) + " | " + ((sh || el || {}).className || "");
        });
        console.log("      in the way of More after the reload: " + over);
        if (i >= 4) throw e;
        await b.keyboard.press("Escape");
        await b.waitForTimeout(800);
      }
    }
    await b.waitForSelector('[data-act="payMine"]', { timeout: 20000 });
    await b.click('[data-act="payMine"]');
    await b.waitForSelector("#payMineBody .pay-row");
    assert.match(await text(b, "#payMineBody"), /Monthly coaching \| Cillian · €120 a month, first 7 days free \| Stops on \d+ \w+\. No more payments are taken\./);
    await shot(b, "pay-mine");
  });

  await step("a made-up or mistyped link says so and offers nothing", async () => {
    const pp = await b.context().newPage();
    await pp.goto(SITE + "pay.html?c=" + "z".repeat(24));
    await pp.waitForFunction(() => /This payment link is not valid/.test(document.body.innerText));
    await pp.goto(SITE + "pay.html");
    await pp.waitForFunction(() => /This payment link is not valid/.test(document.body.innerText));
    assert.equal(await pp.locator("#payGo").count(), 0);
    await pp.close();
  });

  await step("plans are offered only to the people the owner lists, until they are switched on for everyone", async () => {
    // the database starts with plan_sales on 'testers', and this coach is not one: nothing is offered
    assert.deepEqual((await admin.from("ember_settings").select("value").eq("key", "plan_sales")).data[0], { value: "testers" });
    await a.reload();
    await a.waitForSelector('[data-act="coClient"]', { timeout: 20000 });
    await a.waitForTimeout(1500);
    await openPayments(a);
    assert.equal(await a.locator("#payCoachPlan").count(), 0, "no plan card for someone who is not a tester");
    const refused = await handler.handle({ token: await tokenOf(a), body: { action: "subscribe", product: "coach", tier: "starter" } });
    assert.equal(refused.body.error.code, "not_set_up", "and the server refuses whatever the app asks");
    // listed as a tester, the same coach is offered the plans
    await admin.from("ember_plan_testers").insert({ user_id: coach.id, note: "pay.e2e" });
    await closeSheets(a);
    await a.reload();
    await a.waitForSelector('[data-act="coClient"]', { timeout: 20000 });
    await a.waitForTimeout(1500);
  });

  await step("a coach chooses a plan: on sale only because the prices exist at Stripe, granted only by Stripe's notice, with the limit kept by the database", async () => {
    await openPayments(a);
    await a.waitForSelector("#payCoachPlan");
    assert.match(await text(a, "#payCoachPlan"), /Starter \| Up to 5 clients · €29\.99 a month plus VAT/);
    assert.match(await text(a, "#payCoachPlan"), /Unlimited \| No client limit · €299 a month plus VAT/);
    assert.match(await text(a, "#payCoachPlan"), /Free until \d+ \w+, then paid monthly by card\. Your card is taken now/);
    assert.equal((await admin.from("entitlements").select("user_id")).data.length, 0);
    await a.click('[data-act="paySub"][data-tier="starter"]'); // to "Stripe" and back
    await a.waitForFunction(() => /Free until \d+ \w+, then paid by card\./.test((document.querySelector("#payCoachPlan") || {}).innerText || ""), null, { timeout: 30000 });
    const session = Object.values(S.sessions).at(-1);
    assert.equal(session.account, "", "on Ember's own Stripe account");
    assert.equal(session.body["line_items[0][price]"], "price_starter");
    assert.equal(session.body["subscription_data[trial_period_days]"], "14");
    assert.equal(session.body.payment_method_collection, "always", "the card is taken at the start");
    const ent = (await admin.from("entitlements").select("*")).data[0];
    assert.deepEqual([ent.user_id, ent.product, ent.source, ent.status, ent.tier, ent.trial, ent.stripe_subscription], [coach.id, "coach", "stripe", "active", "starter", true, session.sub]);
    await shot(a, "pay-plan", true);
    // with limits on, Starter holds five: the database refuses a sixth invitation, whatever the app does
    await admin.from("ember_settings").update({ value: true }).eq("key", "coach_limits");
    const used = (await admin.from("coach_links").select("id").eq("coach_id", coach.id).in("status", ["invited", "active", "paused"])).data.length;
    for (let i = used; i < 5; i++) await admin.from("coach_links").insert({ coach_id: coach.id, code: "LIM" + i + Date.now().toString(36).toUpperCase(), coach_name: "Cillian", client_name: "Fill " + i });
    await closeSheets(a);
    await a.reload();
    await a.waitForSelector('#chipYou:not(.hide), .tabs [data-tab="you"]', { timeout: 20000 });
    await a.waitForSelector('[data-act="coClient"]', { timeout: 20000 }); // the app has opened where it opens, before going anywhere
    await a.waitForTimeout(1500);
    await openPayments(a);
    await a.waitForFunction(() => /5 of 5 clients/.test((document.querySelector("#payCoachPlan") || {}).innerText || ""), null, { timeout: 30000 });
    // moving up is at once, through Ember, so the limit follows
    await a.click('[data-act="payChange"][data-tier="pro"]');
    await a.waitForFunction(() => /5 of 50 clients/.test((document.querySelector("#payCoachPlan") || {}).innerText || ""), null, { timeout: 30000 });
    assert.equal((await admin.from("entitlements").select("tier")).data[0].tier, "pro");
    // a pricing decision is a change of figures: the row changes and the screen follows, with no release
    await admin.from("ember_plans").update({ clients: 30, name: "Studio" }).eq("tier", "pro");
    await closeSheets(a);
    await a.reload();
    await a.waitForSelector('[data-act="coClient"]', { timeout: 20000 });
    await a.waitForTimeout(1500);
    await openPayments(a);
    await a.waitForFunction(() => /5 of 30 clients/.test((document.querySelector("#payCoachPlan") || {}).innerText || ""), null, { timeout: 30000 });
    assert.match(await text(a, "#payCoachPlan"), /^Studio/);
    await admin.from("ember_plans").update({ clients: 50, name: "Pro" }).eq("tier", "pro");

    // the card fails: Stripe says so, and the coach is told on Coach Command and in the bell without going to look
    const subId = session.sub;
    S.subs[subId].status = "past_due";
    await notice("customer.subscription.updated", S.subs[subId]);
    assert.equal((await admin.from("entitlements").select("status")).data[0].status, "late");
    await closeSheets(a);
    await a.reload();
    await a.waitForSelector('[data-act="coClient"]', { timeout: 20000 });
    await a.click('nav.tabs [data-tab="home"]');
    await a.waitForSelector("#planNote", { timeout: 30000 });
    const said = await text(a, "#planNote");
    assert.match(said, /Your Ember plan: the last payment did not go through\. Nothing changes until \d+ \w+\./);
    assert.match(said, /Update card/);
    assert.doesNotMatch(said, /€|\d+\.\d\d/, "no figure");
    await shot(a, "pay-plan-late", "all");
    await a.click("#chipBell");
    await a.waitForSelector(".bell-r");
    const bell = await a.locator('.bell-r[data-key^="plan:late:"]').innerText();
    assert.match(bell.replace(/\s+/g, " "), /Your Ember plan The last payment did not go through/);
    assert.equal(await a.locator('.bell-r[data-key^="plan:late:"]').count(), 1, "one row");
    await a.keyboard.press("Escape");
    await closeSheets(a);
    // fourteen days on, still unpaid: reading and messages go on, inviting and sending new things wait
    await admin.from("entitlements").update({ late_since: new Date(Date.now() - 15 * 86400000).toISOString() }).eq("user_id", coach.id);
    await a.reload();
    await a.waitForSelector("#planNote.bad", { timeout: 30000 });
    assert.match(await text(a, "#planNote"), /inviting and sending new things wait until it is paid/);
    await shot(a, "pay-plan-lapsed", "all");
    const asCoach = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + (await tokenOf(a)) } } });
    const { error: lapsed } = await asCoach.rpc("coach_invite", { p_coach_name: "Cillian", p_client_name: "One More", p_email: null });
    assert.match((lapsed && lapsed.message) || "", /plan_limit/);
    // paid: both go by themselves
    S.subs[subId].status = "active";
    await notice("invoice.paid", { id: "in_e2e" + ++S.n, amount_paid: 9900, currency: "eur", parent: { subscription_details: { subscription: subId } } });
    assert.equal((await admin.from("entitlements").select("status, late_since")).data[0].late_since, null);
    await a.reload();
    await a.waitForSelector('[data-act="coClient"]', { timeout: 20000 });
    await a.waitForTimeout(2500);
    assert.equal(await a.locator("#planNote").count(), 0);

    await admin.from("ember_settings").update({ value: false }).eq("key", "coach_limits");
    await openPayments(a);
    await a.click('[data-act="payUnsub"][data-product="coach"]');
    await a.waitForFunction(() => /Stops on \d+ \w+\./.test((document.querySelector("#payCoachPlan") || {}).innerText || ""));
    assert.equal(S.subs[session.sub].cancel_at_period_end, true);
    assert.equal((await admin.from("entitlements").select("status")).data[0].status, "cancelling");
  });

  await step("deleting an account stops what it pays and what it is paid", async () => {
    S.subs[Object.values(S.sessions).at(-1).sub].cancel_at_period_end = false;
    await admin.from("entitlements").update({ status: "active" }).eq("user_id", coach.id);
    await closeSheets(a);
    await a.click('nav.tabs [data-act="modeToggle"]:visible, #chipMode:visible'); // out of the coach view, to their own
    await a.waitForSelector('nav.tabs [data-tab="today"]');
    await toSettings(a, "acct");
    await a.click('[data-act="deleteAccount"]');
    await a.fill("#daText", "DELETE");
    await a.click("#daGo");
    await a.waitForSelector(".gate-signin", { timeout: 30000 });
    assert.equal(S.subs[Object.values(S.sessions).at(-1).sub].status, "canceled", "Ember stops charging an account that is gone");
    assert.equal((await admin.from("pay_accounts").select("coach_id")).data.length, 0, "and its rows go with it");
    assert.equal((await admin.from("pay_offers").select("id")).data.length, 0);
    assert.equal((await requests()).length, 0);
  });

  await step("no page errors", async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
  for (const id of people) await admin.auth.admin.deleteUser(id).catch(() => {});
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(failed ? `${failed} of ${results.length} steps failed` : `all ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
