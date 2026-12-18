// Tests for the email adapter, the layouts and the `mail` server function, with stand-ins for the database
// and the email service. No network, and nothing is sent.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createHandler, messageFor, sharedLocal } from "../functions/mail/handler.js";
import { makeMailer, parseFrom, domainOk, fromName } from "../functions/_shared/mail.js";
import { render, bodyHtml, LAYOUTS } from "../functions/_shared/mail-layouts.js";

const ENV = {
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Ember Train <hello@mail.embertrain.test>",
  EMAIL_COACH_DOMAIN: "coach.embertrain.test",
  MAIL_WEBHOOK_SECRET: "whsec_" + Buffer.from("a secret of thirty-two bytes ....").toString("base64"),
};
const COACH = "0b7c1f0e-1111-4222-8333-444455556666";
const KEY = "ab".repeat(32);
const SENDER = { from_name: "Dara Coach", reply_to: "dara@studio.test", biz: "Dara Coaching", addr: "1 Main Street, Castlerea", domain: null };

/** a stand-in for the service: records each request and answers as told */
function service(answers = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const path = url.replace("https://api.resend.com", ""),
      key = init.method + " " + path;
    calls.push({ key, headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
    const a = typeof answers[key] === "function" ? answers[key](calls.length) : answers[key];
    const [status, body] = a || [200, { id: "re_" + calls.length }];
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { fetch, calls };
}
function setup(over = {}, env = ENV, answers = {}) {
  const svc = service(answers),
    log = [],
    state = { rows: [], due: [], sender: { domain: null, ref: null, state: "none", reply_ok: true }, room: true, taken: false };
  const db = {
    cronOk: async (s) => s === "cron",
    ready: async (...a) => void log.push(["ready", ...a]),
    claim: async () => state.rows.splice(0),
    sent: async (...a) => void log.push(["sent", ...a]),
    failed: async (...a) => void log.push(["failed", ...a]),
    event: async (...a) => (log.push(["event", ...a]), "did"),
    unsubPeek: async (t) => (t === KEY ? { biz: "Dara Coaching", done: false } : null),
    unsub: async (t) => (log.push(["unsub", t]), t === KEY ? { biz: "Dara Coaching", done: true } : null),
    replyConfirm: async (c) => c === KEY,
    domainOf: async () => state.sender,
    domainRoom: async () => state.room,
    domainTaken: async () => state.taken,
    domainPut: async (...a) => void log.push(["put", ...a]),
    domainSeen: async (...a) => void log.push(["seen", ...a]),
    domainsDue: async () => state.due,
  };
  const handler = createHandler({
    db,
    mailer: makeMailer(env, { fetch: svc.fetch }),
    appUrl: "https://app.embertrain.test/",
    fnUrl: "https://x.supabase.test/functions/v1",
    whoIs: async (t) => (t === "good" ? { id: COACH } : null),
    wait: async (ms) => void log.push(["wait", ms]),
    now: () => 1800000000000,
    ...over,
  });
  return { handler, svc, log, state };
}
const row = (o = {}) => ({ id: 7, ws: COACH, kind: "campaign", stream: "coach", to_email: "aoife@example.test", vars: { subject: "March news", body: "Hello" }, sender: SENDER, token: KEY, ...o });

test("the adapter: off without a key or a sender, and it names no service to anyone else", async () => {
  const none = makeMailer({}, { fetch: async () => assert.fail("nothing is fetched") });
  assert.equal(none.on, false);
  assert.equal(none.provider, "");
  await assert.rejects(none.send({}), /email_off/);
  assert.equal(makeMailer({ RESEND_API_KEY: "k" }, {}).on, false, "a key with no sender is off");
  assert.equal(makeMailer({ ...ENV, MAIL_PROVIDER: "nobody" }, {}).on, false, "a service nobody wrote a driver for is off");
  const m = makeMailer(ENV, {});
  assert.deepEqual([m.on, m.provider, m.shared, m.from.email], [true, "resend", "coach.embertrain.test", "hello@mail.embertrain.test"]);
  assert.deepEqual(parseFrom("a@b.ie"), { name: "", email: "a@b.ie" });
  assert.equal(parseFrom("not an address"), null);
  assert.equal(fromName('Dara "The <Coach>"\r\nBcc: x'), "Dara The Coach Bcc: x");
});

test("a coach's own domain: theirs, never Ember's or a free mailbox's", () => {
  assert.equal(domainOk(" Mail.Studio.IE. "), "mail.studio.ie");
  for (const bad of ["", "localhost", "embertrain.com", "x.embertrain.ie", "gmail.com", "outlook.ie", "a b.ie", "http://x.ie", "x..ie", "-x.ie"])
    assert.equal(domainOk(bad), null, bad);
});

test("the layouts: an account kind is fixed words; a coach kind always ends in the footer and the unsubscribe link", () => {
  const ctx = { appUrl: "https://app.embertrain.test", sender: SENDER, unsubUrl: "https://app.embertrain.test/email.html?u=" + KEY };
  const c = render("reply_confirm", "account", { name: "Dara <i>Coach</i>", code: KEY, weight: "82 kg" }, ctx);
  assert.equal(c.subject, "Confirm your reply address");
  assert.match(c.text, new RegExp("https://app\\.embertrain\\.test/email\\.html\\?c=" + KEY));
  assert.match(c.text, /^Hi Dara,/);
  assert.ok(!/82 kg/.test(c.text + c.html), "a layout takes only what it names");
  assert.ok(!/Unsubscribe/.test(c.text), "an account email has no unsubscribe link");

  const m = render("campaign", "coach", { subject: "March\r\nBcc: x@y.z", body: "Hello <b>all</b>\n\nRead https://studio.test/news. Thanks" }, ctx);
  assert.ok(!/[\r\n]/.test(m.subject));
  assert.ok(!/<b>all<\/b>/.test(m.html), "a coach's words are words, not markup");
  assert.match(m.html, /<a href="https:\/\/studio\.test\/news"/);
  for (const part of ["Dara Coaching", "1 Main Street, Castlerea", "You are getting this because you asked for email from Dara Coaching", "Unsubscribe", KEY])
    assert.ok(m.text.includes(part) && m.html.includes(part), part);
  assert.equal(render("campaign", "coach", {}, ctx).subject, "News from Dara Coach");
  const t = render("sender_test", "coach", {}, { ...ctx, unsubUrl: "" });
  assert.match(t.text, /test you sent to yourself/);
  assert.ok(!/Unsubscribe:/.test(t.text));
  assert.equal(render("nobody_wrote_this", "coach", {}, ctx), null);
  assert.equal(render("constructor", "coach", {}, ctx), null);
  assert.equal(bodyHtml("a\nb\n\n\nc"), bodyHtml("a\nb\n\nc"));
  assert.deepEqual(Object.keys(LAYOUTS).sort(), ["call_booked", "call_cancelled", "call_moved", "call_reminder", "campaign", "checkin_ready", "coach_news", "coach_replied", "enquiry", "magnet", "msg_waiting", "news_confirm", "reply_confirm", "sender_test", "sequence"]);
});

test("Sales emails: a lead's booking in fixed words, with the one link that moves or cancels it", () => {
  const ctx = { appUrl: "https://app.embertrain.test", sender: SENDER, unsubUrl: "" },
    key = "0123456789abcdef0123456789abcdef0123",
    v = { first: "Aoife Byrne", coach: "Dara Coaching", n: "Discovery call", when: "Tuesday 15 December at 14:30", tz: "Europe/Dublin", mins: 30, where: "Video call", join: "https://meet.example.test/abc", key, weight: "82 kg", worth: 1200 };
  const b = render("call_booked", "account", v, ctx);
  assert.equal(b.subject, "Your call with Dara Coaching is booked");
  assert.match(b.text, /^Hi Aoife,/);
  assert.match(b.text, /Discovery call with Dara Coaching is booked for Tuesday 15 December at 14:30 \(Europe\/Dublin time\)/);
  assert.ok(b.text.includes("https://app.embertrain.test/lead.html?c=" + key) && b.html.includes("lead.html?c=" + key));
  assert.ok(b.text.includes("https://meet.example.test/abc") && b.text.includes("about 30 minutes"));
  assert.ok(!/82 kg|1200|Unsubscribe/.test(b.text + b.html), "only what the layout names, and no unsubscribe on an account email");
  assert.equal(render("call_reminder", "account", { ...v, lead: "hour" }, ctx).subject, "Your call with Dara Coaching is in an hour");
  assert.equal(render("call_reminder", "account", { ...v, lead: "day" }, ctx).subject, "Your call with Dara Coaching is tomorrow");
  assert.match(render("call_moved", "account", v, ctx).text, /has moved\. It is now on Tuesday/);
  const off = render("call_cancelled", "account", v, ctx);
  assert.match(off.text, /has been cancelled/);
  assert.ok(!off.text.includes("lead.html"), "a cancelled call has nothing to move");
  // a link that is not https, markup in a name, and a key that is not one
  const odd = render("call_booked", "account", { ...v, join: "javascript:alert(1)", coach: "Dara <script>" }, ctx);
  assert.ok(!/javascript:|<script>/.test(odd.text + odd.html));
  assert.equal(render("call_booked", "account", { ...v, key: "../../x" }, ctx), null);
  assert.equal(render("call_booked", "account", { ...v, when: "" }, ctx), null);
  const e = render("enquiry", "account", { first: "Aoife", coach: "Dara Coaching", link: "https://embertrain.com/dara" }, ctx);
  assert.equal(e.subject, "Dara Coaching has your message");
  assert.ok(e.text.includes("https://embertrain.com/dara"));
  assert.ok(!render("enquiry", "account", { link: "https://evil.test/x" }, ctx).text.includes("evil.test"));
});

test("a client's emails say two names and a way in, never what is in a message or a check-in", () => {
  const ctx = { appUrl: "https://app.embertrain.test", sender: SENDER };
  for (const k of ["checkin_ready", "coach_replied", "msg_waiting"]) {
    const m = render(k, "account", { first: "Aoife Byrne", coach: "Niamh", body: "How was the weekend?", weight: "82 kg" }, ctx);
    assert.match(m.text, /^Hi Aoife,/);
    assert.match(m.subject, /Niamh/);
    assert.match(m.text, /https:\/\/app\.embertrain\.test\//);
    assert.match(m.text, /Settings, Your coach/, "it says how to stop them");
    assert.ok(!/weekend|82 kg|Unsubscribe/.test(m.text + m.html), "nothing but the names it takes");
  }
});

test("every kind a migration adds has a layout, and every layout a kind", () => {
  const dir = new URL("../migrations/", import.meta.url),
    kinds = new Set();
  for (const f of readdirSync(dir)) {
    const sql = readFileSync(new URL(f, dir), "utf8").replace(/--.*$/gm, "");
    for (const m of sql.matchAll(/insert\s+into\s+public\.email_kind_list\s*\([^)]*\)\s*values([\s\S]*?)(?:on\s+conflict|;)/gi))
      for (const v of m[1].matchAll(/\(\s*'([a-z][a-z0-9_]*)'\s*,\s*'(account|coach)'\s*\)/g)) kinds.add(v[1]);
  }
  assert.ok(kinds.size >= 5, "the kinds were read from the migrations");
  assert.deepEqual([...kinds].sort(), Object.keys(LAYOUTS).sort(), "a kind with no layout is queued and then fails; a layout with no kind is never used");
});

test("a message: who it is from on each stream, where replies go, and the one-click unsubscribe", () => {
  const mailer = makeMailer(ENV, {}),
    urls = { appUrl: "https://app.embertrain.test", fnUrl: "https://x.supabase.test/functions/v1" };
  const m = messageFor(row(), mailer, urls);
  assert.deepEqual(m.from, { name: "Dara Coach", email: "c0b7c1f0e11@coach.embertrain.test" });
  assert.equal(sharedLocal(COACH), "c0b7c1f0e11");
  assert.equal(m.replyTo, "dara@studio.test");
  assert.deepEqual(m.headers, { "List-Unsubscribe": `<https://x.supabase.test/functions/v1/mail?u=${KEY}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  assert.equal(m.key, "ember-mail-7");
  assert.equal(messageFor(row({ sender: { ...SENDER, domain: "mail.studio.test" } }), mailer, urls).from.email, "hello@mail.studio.test");
  assert.equal(messageFor(row({ sender: { ...SENDER, reply_to: null } }), mailer, urls), null, "no reply address, no email");
  assert.equal(messageFor(row(), makeMailer({ ...ENV, EMAIL_COACH_DOMAIN: "" }, {}), urls), null, "no shared address, no email");
  const a = messageFor(row({ kind: "reply_confirm", stream: "account", token: null, vars: { code: KEY } }), mailer, urls);
  assert.deepEqual(a.from, { name: "Ember Train", email: "hello@mail.embertrain.test" });
  assert.ok(!a.headers && !a.replyTo);
});

test("the due run: only the database may ask; with no key it says so and sends nothing", async () => {
  const { handler, svc, log, state } = setup({}, {});
  state.rows = [row()];
  assert.equal((await handler.handle({ cron: "wrong", body: { do: "due" } })).status, 401);
  const r = await handler.handle({ cron: "cron", body: { do: "due" } });
  assert.deepEqual(r.body, { on: false, sent: 0 });
  assert.deepEqual(log, [["ready", false, "", ""]]);
  assert.equal(svc.calls.length, 0);
  assert.equal(state.rows.length, 1, "nothing was claimed");
  // the key without the secret that signs delivery notices is not on either: bounces would never be heard
  const half = setup({}, { ...ENV, MAIL_WEBHOOK_SECRET: "" });
  half.state.rows = [row()];
  assert.deepEqual((await half.handler.handle({ cron: "cron", body: { do: "due" } })).body, { on: false, sent: 0 });
  assert.equal(half.svc.calls.length, 0);
});

test("the due run: each claimed row goes once, paced, with tracking off and its own key", async () => {
  const { handler, svc, log, state } = setup();
  state.rows = [row(), row({ id: 8, kind: "nobody_wrote_this" }), row({ id: 9, kind: "reply_confirm", stream: "account", token: null, vars: { code: KEY } })];
  const r = await handler.handle({ cron: "cron", body: { do: "due" } });
  assert.deepEqual(r.body, { on: true, sent: 2, failed: 1, looked: 0 });
  assert.deepEqual(log[0], ["ready", true, "resend", "coach.embertrain.test"]);
  assert.deepEqual(log.filter((l) => l[0] !== "ready" && l[0] !== "wait"), [["sent", 7, "re_1"], ["failed", 8, false], ["sent", 9, "re_2"]]);
  assert.ok(log.some((l) => l[0] === "wait" && l[1] >= 500), "it keeps under two a second");
  const first = svc.calls[0];
  assert.equal(first.key, "POST /emails");
  assert.equal(first.headers["Idempotency-Key"], "ember-mail-7");
  assert.equal(first.headers.Authorization, "Bearer re_test");
  assert.equal(first.body.from, '"Dara Coach" <c0b7c1f0e11@coach.embertrain.test>');
  assert.deepEqual(first.body.to, ["aoife@example.test"]);
  assert.equal(first.body.reply_to, "dara@studio.test");
  assert.ok(first.body.headers["List-Unsubscribe"]);
  assert.deepEqual(first.body.tags, [{ name: "stream", value: "coach" }]);
  assert.ok(!JSON.stringify(first.body).includes("track"), "no tracking is asked for");
});

test("the due run: a busy service is tried again later, a refusal is not, and one 429 is waited out", async () => {
  let n = 0;
  const { handler, log, state } = setup({}, ENV, {
    "POST /emails": () => [[500, {}], [422, {}], [429, {}], [200, { id: "re_ok" }]][n++],
  });
  state.rows = [row({ id: 1 }), row({ id: 2 }), row({ id: 3 })];
  const r = await handler.handle({ cron: "cron", body: { do: "due" } });
  assert.deepEqual(r.body, { on: true, sent: 1, failed: 2, looked: 0 });
  assert.deepEqual(log.filter((l) => l[0] === "sent" || l[0] === "failed"), [["failed", 1, true], ["failed", 2, false], ["sent", 3, "re_ok"]]);
  assert.ok(log.some((l) => l[0] === "wait" && l[1] === 2000));
});

test("the due run: coaches' domains that are due are looked at, and one the service lost stops counting", async () => {
  const { handler, log, state } = setup({}, ENV, {
    "GET /domains/dom_1": [200, { id: "dom_1", status: "verified", records: [{ record: "SPF", name: "send", type: "TXT", value: "v=spf1", status: "verified", priority: 10 }] }],
    "GET /domains/dom_2": [404, {}],
    "GET /domains/dom_3": [500, {}],
  });
  state.due = [1, 2, 3].map((i) => ({ coach_id: "c" + i, domain: `d${i}.test`, ref: "dom_" + i }));
  await handler.handle({ cron: "cron", body: { do: "due" } });
  assert.deepEqual(log.slice(1), [
    ["put", "c1", "d1.test", "dom_1", "ok", [{ what: "SPF", type: "TXT", name: "send", value: "v=spf1", priority: 10, ok: true }]],
    ["put", "c2", "d2.test", "dom_2", "failed", []],
    ["seen", "c3"],
  ]);
});

async function signed(body, secret = ENV.MAIL_WEBHOOK_SECRET, ts = 1800000000) {
  const raw = JSON.stringify(body),
    key = await crypto.subtle.importKey("raw", Buffer.from(secret.replace("whsec_", ""), "base64"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
    sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`msg_1.${ts}.${raw}`))).toString("base64");
  return { raw, headers: { "svix-id": "msg_1", "svix-timestamp": String(ts), "svix-signature": "v1,nonsense v1," + sig } };
}
test("a delivery notice counts only when the service signed it, and lately", async () => {
  const { handler, log } = setup();
  const bounce = { type: "email.bounced", data: { email_id: "re_9", to: ["gone@nowhere.test"], bounce: { type: "Permanent" } } };
  const ok = await handler.handle(await signed(bounce));
  assert.equal(ok.status, 200);
  assert.deepEqual(log, [["event", "re_9", "bounced", "gone@nowhere.test", true]]);
  await handler.handle(await signed({ type: "email.bounced", data: { email_id: "re_9", to: ["full@box.test"], bounce: { type: "Temporary" } } }));
  await handler.handle(await signed({ type: "email.complained", data: { email_id: "re_9", to: ["a@b.test"] } }));
  await handler.handle(await signed({ type: "email.delivered", data: { email_id: "re_9", to: ["a@b.test"] } }));
  assert.deepEqual(log.slice(1).map((l) => [l[2], l[4]]), [["bounced", false], ["complained", false], ["delivered", false]]);
  const n = log.length;
  assert.equal((await handler.handle(await signed({ type: "email.opened", data: { email_id: "re_9" } }))).status, 200);
  const forged = await signed(bounce, "whsec_" + Buffer.from("someone else's secret").toString("base64"));
  assert.equal((await handler.handle(forged)).status, 401);
  const old = await signed(bounce, ENV.MAIL_WEBHOOK_SECRET, 1800000000 - 3600);
  assert.equal((await handler.handle(old)).status, 401);
  const changed = await signed(bounce);
  assert.equal((await handler.handle({ ...changed, raw: changed.raw.replace("gone@", "someone@") })).status, 401);
  const { handler: nohook } = setup({}, { ...ENV, MAIL_WEBHOOK_SECRET: "" });
  assert.equal((await nohook.handle(await signed(bounce))).status, 401, "with no signing secret, no notice is believed");
  assert.equal(log.length, n, "none of those reached the database");
});

test("the unsubscribe link and the confirmation link work with no sign-in, and only with a real key", async () => {
  const { handler, log } = setup();
  assert.deepEqual((await handler.handle({ body: { do: "peek", u: KEY } })).body, { biz: "Dara Coaching", done: false });
  assert.deepEqual((await handler.handle({ body: { do: "unsub", u: KEY } })).body, { biz: "Dara Coaching", done: true });
  assert.equal((await handler.handle({ body: { do: "unsub", u: "cd".repeat(32) } })).status, 404);
  assert.equal((await handler.handle({ body: { do: "unsub", u: "'; drop table" } })).status, 404);
  // a mail app's own button: a POST to the address in the header, with a form body that is not JSON
  assert.deepEqual((await handler.handle({ body: null, raw: "List-Unsubscribe=One-Click", query: { u: KEY } })).body, { done: true });
  assert.equal((await handler.handle({ body: null, query: { u: "nope" } })).status, 404);
  assert.equal(log.filter((l) => l[0] === "unsub").length, 3);
  assert.equal((await handler.handle({ body: { do: "confirm", c: KEY } })).status, 200);
  assert.equal((await handler.handle({ body: { do: "confirm", c: "cd".repeat(32) } })).status, 404);
  assert.equal((await handler.handle({ body: { do: "anything" } })).status, 400);
});

test("a coach's own domain: added in the EU with tracking off, checked, removed; never without a sender or room", async () => {
  const dom = { id: "dom_9", status: "not_started", records: [{ record: "DKIM", name: "resend._domainkey.mail", type: "TXT", value: "p=abc", status: "not_started" }] };
  const { handler, svc, log, state } = setup({}, ENV, {
    "POST /domains": [200, dom],
    "POST /domains/dom_9/verify": [200, {}],
    "GET /domains/dom_9": [200, { ...dom, status: "verified" }],
    "DELETE /domains/dom_9": [200, {}],
  });
  assert.equal((await handler.handle({ token: "bad", body: { do: "domain_add", domain: "mail.studio.test" } })).status, 401);
  assert.equal((await handler.handle({ token: "good", body: { do: "domain_add", domain: "gmail.com" } })).body.error.code, "bad_domain");
  state.sender = { ...state.sender, reply_ok: false };
  assert.equal((await handler.handle({ token: "good", body: { do: "domain_add", domain: "mail.studio.test" } })).body.error.code, "no_sender");
  state.sender = { domain: null, ref: null, state: "none", reply_ok: true };
  state.room = false;
  assert.equal((await handler.handle({ token: "good", body: { do: "domain_add", domain: "mail.studio.test" } })).body.error.code, "no_room");
  state.room = true;
  state.taken = true;
  assert.equal((await handler.handle({ token: "good", body: { do: "domain_add", domain: "mail.studio.test" } })).body.error.code, "taken");
  state.taken = false;
  assert.equal(svc.calls.length, 0, "nothing was asked of the service so far");
  const r = await handler.handle({ token: "good", body: { do: "domain_add", domain: "Mail.Studio.test" } });
  assert.equal(r.body.state, "waiting");
  assert.deepEqual(svc.calls[0].body, { name: "mail.studio.test", region: "eu-west-1", open_tracking: false, click_tracking: false });
  assert.deepEqual(log[0].slice(0, 5), ["put", COACH, "mail.studio.test", "dom_9", "waiting"]);
  assert.equal(r.body.records[0].ok, false);
  state.sender = { domain: "mail.studio.test", ref: "dom_9", state: "waiting", reply_ok: true };
  const c = await handler.handle({ token: "good", body: { do: "domain_check" } });
  assert.equal(c.body.state, "ok");
  const d = await handler.handle({ token: "good", body: { do: "domain_remove" } });
  assert.deepEqual(d.body, { domain: null, state: "none", records: [] });
  assert.deepEqual(log.at(-1), ["put", COACH, null, null, "none", []]);
  state.sender = { domain: null, ref: null, state: "none", reply_ok: true };
  assert.equal((await handler.handle({ token: "good", body: { do: "domain_check" } })).body.error.code, "no_domain");
  const { handler: off } = setup({}, {});
  assert.equal((await off.handle({ token: "good", body: { do: "domain_add", domain: "mail.studio.test" } })).body.error.code, "email_off");
});

// ---------- campaigns (build thread 16) ----------
const CID = "9c1f0e0b-aaaa-4bbb-8ccc-ddddeeeeffff";
const BODY = {
  subject: "Spring places, {first_name}",
  preview: "Three left",
  fallback: "there",
  coach: "Dara Coach",
  slug: "dara",
  book: "https://cal.example.test/dara",
  blocks: [
    { t: "h", x: "Hi {first_name} <b>" },
    { t: "p", x: "Three places left.\n\nRead more at https://embertrain.test/x." },
    { t: "btn", x: "See my page", u: "{page_link}" },
    { t: "btn", x: "Nowhere", u: "javascript:alert(1)" },
    { t: "img", p: COACH + "/spring.jpg", alt: "The studio" },
    { t: "img", p: "../../etc/passwd", alt: "no" },
    { t: "script", x: "alert(1)" },
    { t: "hr" },
  ],
};

test("a campaign: laid out from its blocks for each person, every word escaped, the footer still the server's", async () => {
  const { render: r2 } = await import("../functions/_shared/mail-layouts.js");
  const ctx = { appUrl: "https://app.embertrain.test", sender: SENDER, unsubUrl: "https://app.embertrain.test/email.html?u=" + KEY, body: BODY, siteUrl: "https://embertrain.test", picBase: "https://x.supabase.test/storage/v1/object/public/mail-pictures" };
  const m = r2("campaign", "coach", { c: CID, first: "Aoife" }, ctx);
  assert.equal(m.subject, "Spring places, Aoife");
  assert.match(m.html, /Hi Aoife &lt;b&gt;/);
  assert.doesNotMatch(m.html, /<b>|javascript:|passwd|alert\(1\)/);
  assert.match(m.html, /href="https:\/\/embertrain\.test\/dara"/);
  assert.match(m.html, /src="https:\/\/x\.supabase\.test\/storage\/v1\/object\/public\/mail-pictures\/0b7c1f0e-1111-4222-8333-444455556666\/spring\.jpg" alt="The studio"/);
  assert.match(m.html, /Three left/, "the preview line is in the email");
  assert.match(m.html, /Unsubscribe/);
  assert.match(m.text, /See my page: https:\/\/embertrain\.test\/dara/);
  assert.match(m.text, /Unsubscribe: /);
  // nobody's first name known: the coach's fallback word
  assert.equal(r2("campaign", "coach", { c: CID, first: "" }, ctx).subject, "Spring places, there");
  // a name that tries to be markup or a field is only ever text
  const x = r2("campaign", "coach", { c: CID, first: "<i>{coach_name}" }, ctx);
  assert.doesNotMatch(x.html, /<i>/);
  // the words missing (the campaign was removed): nothing to send, never an empty email
  assert.equal(r2("campaign", "coach", { c: CID, first: "Aoife" }, { ...ctx, body: null }), null);
  // a test is the same email, marked, and with no unsubscribe link of its own
  const t = r2("sender_test", "coach", { c: CID, first: "" }, { ...ctx, unsubUrl: "" });
  assert.equal(t.subject, "Test: Spring places, there");
  assert.match(t.html, /This is a test you sent to yourself/);
  // the older shape (a coach's news with its words in the row) still goes
  assert.equal(r2("coach_news", "coach", { subject: "March news", body: "Hello" }, ctx).subject, "March news");
});

test("an email of a follow-up set is the campaign's layout: the same words, the server's footer and unsubscribe", async () => {
  const { render: r2 } = await import("../functions/_shared/mail-layouts.js");
  const ctx = { appUrl: "https://app.embertrain.test", sender: SENDER, unsubUrl: "https://app.embertrain.test/email.html?u=" + KEY, body: BODY, siteUrl: "https://embertrain.test", picBase: "https://x.supabase.test/storage/v1/object/public/mail-pictures" };
  const m = r2("sequence", "coach", { c: CID, first: "Aoife" }, ctx);
  assert.equal(m.subject, "Spring places, Aoife");
  assert.match(m.html, /Unsubscribe/);
  assert.match(m.text, /Unsubscribe: /);
  // its words gone (the email was taken out of the set): nothing is sent
  assert.equal(r2("sequence", "coach", { c: CID, first: "Aoife" }, { ...ctx, body: null }), null);
});

test("the due run: a campaign's words are read once for everyone it goes to, and a row whose words are gone fails", async () => {
  const { handler, svc, log, state } = setup();
  let reads = 0;
  // the stand-in database has no campaignBody of its own: give it one
  const h2 = createHandler({
    db: {
      cronOk: async (s) => s === "cron",
      ready: async () => {},
      claim: async () => state.rows.splice(0),
      sent: async (...a) => void log.push(["sent", ...a]),
      failed: async (...a) => void log.push(["failed", ...a]),
      domainsDue: async () => [],
      campaignBody: async (id) => (reads++, id === CID ? BODY : null),
    },
    mailer: makeMailer(ENV, { fetch: svc.fetch }),
    appUrl: "https://app.embertrain.test/",
    fnUrl: "https://x.supabase.test/functions/v1",
    picBase: "https://x.supabase.test/storage/v1/object/public/mail-pictures",
    wait: async () => {},
  });
  void handler;
  state.rows = [
    row({ id: 1, vars: { c: CID, first: "Aoife" } }),
    row({ id: 2, to_email: "cian@example.test", vars: { c: CID, first: "Cian" } }),
    row({ id: 3, vars: { c: "00000000-0000-4000-8000-000000000000", first: "Gone" } }),
  ];
  const r = await h2.handle({ cron: "cron", body: { do: "due" } });
  assert.deepEqual([r.body.sent, r.body.failed], [2, 1]);
  assert.equal(reads, 2, "one read a campaign, not one a person");
  const sends = svc.calls.filter((c) => c.key === "POST /emails");
  assert.deepEqual(sends.map((c) => c.body.subject), ["Spring places, Aoife", "Spring places, Cian"]);
  assert.match(sends[0].body.html, /embertrain\.com\/dara/, "the page link falls back to Ember's own site");
});

test("confirm by email: fixed words with one button; the link works with no sign-in and only with a real key", async () => {
  const m = render("news_confirm", "account", { n: KEY, first: "Tara", coach: "Dara Coaching", weight: "71 kg" }, { appUrl: "https://app.embertrain.test", sender: {} });
  assert.equal(m.subject, "Confirm you want email from Dara Coaching");
  assert.match(m.html, new RegExp("email\\.html\\?n=" + KEY));
  assert.doesNotMatch(m.html + m.text, /71 kg/);
  const { log } = setup();
  const h = createHandler({
    db: {
      newsPeek: async (t) => (t === KEY ? { biz: "Dara Coaching", done: false } : null),
      newsConfirm: async (t) => (log.push(["news", t]), t === KEY ? { biz: "Dara Coaching", done: true } : null),
    },
    mailer: makeMailer(ENV, {}),
    appUrl: "https://app.embertrain.test",
    fnUrl: "https://x.supabase.test/functions/v1",
  });
  assert.deepEqual((await h.handle({ body: { do: "news_peek", n: KEY } })).body, { biz: "Dara Coaching", done: false });
  assert.equal(log.length, 0, "looking confirms nothing");
  assert.deepEqual((await h.handle({ body: { do: "news", n: KEY } })).body, { biz: "Dara Coaching", done: true });
  assert.equal((await h.handle({ body: { do: "news", n: "cd".repeat(32) } })).status, 404);
  assert.equal((await h.handle({ body: { do: "news", n: "short" } })).status, 404);
});
