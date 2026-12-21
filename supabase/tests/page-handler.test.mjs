// Tests for the `page` server function: an enquiry from a coach's public page. A stand-in for the database.
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler, utmSrc, netKey, keyOk } from "../functions/page/handler.js";

const NOW = Date.parse("2026-12-16T10:00:00Z");
const KEY = "worker-key-0123456789";
function setup(fail, pageKey = KEY) {
  const asked = [];
  const raw = createHandler({
    secret: "test-secret",
    pageKey,
    now: () => NOW,
    enquire: async (slug, p, net) => {
      asked.push({ slug, p, net });
      if (fail) throw new Error(fail);
      return { ok: true, first: p.first };
    },
  });
  // the Worker's key on every call unless a test says otherwise
  const handle = (r) => raw({ key: KEY, ...r });
  return { handle, asked, raw };
}
const FORM = {
  slug: "aoife-fit",
  first: "Niamh",
  last: "Kelly",
  email: "niamh@example.ie",
  note: "Hi",
  heard: "friend",
  news: true,
  tz: "Europe/Dublin",
};

test("an enquiry goes to the database with a scrambled network, never the address itself", async () => {
  const { handle, asked } = setup();
  const out = await handle({ method: "POST", body: FORM, net: "203.0.113.9" });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { ok: true, first: "Niamh" });
  assert.equal(asked[0].slug, "aoife-fit");
  assert.equal(asked[0].p.news, true);
  assert.match(asked[0].net, /^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(asked).includes("203.0.113.9"));
});

test("the scramble is the same within a day and changes the next", async () => {
  const a = await netKey("203.0.113.9", "s", "2026-12-16");
  assert.equal(a, await netKey("203.0.113.9", "s", "2026-12-16"));
  assert.notEqual(a, await netKey("203.0.113.9", "s", "2026-12-17"));
  assert.equal(await netKey("", "s", "2026-12-16"), "");
});

test("utm is passed on only without a link code, with its source as a Sales key", async () => {
  const { handle, asked } = setup();
  await handle({
    method: "POST",
    body: { ...FORM, utm: { source: "Instagram", campaign: "Reel 2 Dec" } },
  });
  assert.deepEqual(asked[0].p.utm, {
    source: "Instagram",
    campaign: "Reel 2 Dec",
    src: "ig",
  });
  await handle({
    method: "POST",
    body: { ...FORM, s: "bio", utm: { source: "tiktok" } },
  });
  assert.equal(asked[1].p.utm, undefined);
  assert.equal(asked[1].p.s, "bio");
  assert.equal(utmSrc("facebook.com"), "fb");
  assert.equal(utmSrc("someblog"), "other");
  assert.equal(utmSrc(""), "");
});

test("long fields are cut and unknown ones dropped", async () => {
  const { handle, asked } = setup();
  await handle({
    method: "POST",
    body: { ...FORM, note: "x".repeat(2000), coach_id: "nope", news: "yes" },
  });
  assert.equal(asked[0].p.note.length, 800);
  assert.equal(asked[0].p.coach_id, undefined);
  assert.equal(asked[0].p.news, false);
});

test("a bad address or method is refused before the database", async () => {
  const { handle, asked } = setup();
  assert.equal(
    (await handle({ method: "POST", body: { ...FORM, slug: "../x" } })).status,
    400,
  );
  assert.equal((await handle({ method: "POST", body: null })).status, 400);
  assert.equal((await handle({ method: "GET" })).status, 405);
  assert.equal(asked.length, 0);
});

test("the database's refusals come back as a code the page can say", async () => {
  for (const [msg, status, code] of [
    ["no_email", 422, "no_email"],
    ["too_many", 422, "too_many"],
    ["not_found", 404, "not_found"],
    ["closed", 422, "closed"],
    ["sales_off", 422, "sales_off"],
    ["something else broke", 500, "failed"],
  ]) {
    const { handle } = setup(msg);
    const out = await handle({ method: "POST", body: FORM });
    assert.equal(out.status, status, msg);
    assert.equal(out.body.error, code);
  }
});

test("only the Worker's key gets in: without it, or with the function's key unset, nothing is taken", async () => {
  const { raw, asked } = setup();
  for (const key of [undefined, "", "worker-key-0123456788", KEY + "x"]) {
    const out = await raw({ method: "POST", body: FORM, net: "203.0.113.9", key });
    assert.equal(out.status, 403);
    assert.equal(out.body.error, "not_ready");
  }
  const unset = setup(null, "");
  assert.equal((await unset.handle({ method: "POST", body: FORM })).status, 403);
  assert.equal(asked.length + unset.asked.length, 0);
  assert.equal(keyOk(KEY, KEY), true);
  assert.equal(keyOk("", ""), false);
});

test("asked whether the key is in place, it answers yes or no twice and does nothing else", async () => {
  const { raw, asked } = setup();
  const ok = await raw({ method: "POST", body: { ask: "key" }, key: KEY });
  assert.deepEqual(ok, { status: 200, body: { has: true, match: true } });
  const wrong = await raw({ method: "POST", body: { ask: "key" }, key: "another" });
  assert.deepEqual(wrong.body, { has: true, match: false });
  assert.ok(!JSON.stringify([ok, wrong]).includes(KEY));
  const unset = setup(null, "");
  assert.deepEqual((await unset.handle({ method: "POST", body: { ask: "key" } })).body, { has: false, match: false });
  assert.equal(asked.length + unset.asked.length, 0);
});

// lead magnets, forms on their own and downloads (build thread 38)
function setup2() {
  const asked = [];
  const raw = createHandler({
    secret: "test-secret",
    pageKey: KEY,
    now: () => NOW,
    enquire: async () => {
      throw new Error("not this one");
    },
    take: async (slug, code, p, net) => {
      asked.push({ slug, code, p, net });
      return code === "guide"
        ? { ok: true, first: p.first, kind: "magnet", key: "a".repeat(36) }
        : { ok: true, first: p.first, kind: "form" };
    },
    download: async (k) => (k === "b".repeat(36) ? { url: "https://files.example/x", name: "Guide.pdf" } : null),
  });
  const handle = (r) => raw({ key: KEY, ...r });
  return { handle, asked };
}

test("a magnet's send goes to take, without a note, and gives its key back once", async () => {
  const { handle, asked } = setup2();
  const out = await handle({ method: "POST", body: { ...FORM, code: "guide" }, net: "198.51.100.1" });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { ok: true, first: "Niamh", kind: "magnet", key: "a".repeat(36) });
  assert.equal(asked[0].code, "guide");
  assert.equal(asked[0].p.note, undefined);
  assert.equal(asked[0].p.heard, undefined);
});

test("a form's answers are cut to five, each a string of 400 at most", async () => {
  const { handle, asked } = setup2();
  const answers = ["Weekends", 7, "x".repeat(900), "", "Yes", "sixth"];
  const out = await handle({ method: "POST", body: { ...FORM, code: "jan-group", answers }, net: "" });
  assert.equal(out.body.kind, "form");
  assert.equal(out.body.key, undefined);
  assert.deepEqual(asked[0].p.answers.length, 5);
  assert.equal(asked[0].p.answers[1], "");
  assert.equal(asked[0].p.answers[2].length, 400);
});

test("a bad code is refused before the database is asked", async () => {
  const { handle, asked } = setup2();
  const out = await handle({ method: "POST", body: { ...FORM, code: "../x" }, net: "" });
  assert.equal(out.status, 400);
  assert.equal(asked.length, 0);
});

test("a download gives a link for a key that holds, and gone for any other", async () => {
  const { handle } = setup2();
  const ok = await handle({ method: "POST", body: { download: "b".repeat(36) }, net: "" });
  assert.deepEqual(ok.body, { ok: true, url: "https://files.example/x", name: "Guide.pdf" });
  const no = await handle({ method: "POST", body: { download: "c".repeat(36) }, net: "" });
  assert.equal(no.status, 404);
  const bad = await handle({ method: "POST", body: { download: "not-a-key" }, net: "" });
  assert.equal(bad.body.error, "gone");
});

// the email a free download sends (build thread 38): fixed words, the link to the download, and nothing more
import { render as mailRender } from "../functions/_shared/mail-layouts.js";
test("the download email carries only the link, the title and the names", () => {
  const link = "https://embertrain.com/_d/" + "a".repeat(36);
  const m = mailRender("magnet", "account", { first: "Niamh Kelly", coach: "Aoife <b>B</b>", title: "Seven breakfasts", link, weight: "82 kg" }, { appUrl: "https://app.embertrain.test" });
  assert.equal(m.subject, "Seven breakfasts");
  assert.match(m.text, /^Hi Niamh,/);
  assert.ok(m.text.includes(link));
  assert.ok(m.html.includes(link));
  assert.doesNotMatch(m.text + m.html, /82 kg|<b>/);
  assert.equal(mailRender("magnet", "account", { link: "https://evil.example/x" }, { appUrl: "" }), null);
});

// round 3 of the Marketing rethink: a quiz's result after a form's send, and another app's send to an address
import { hookLead } from "../functions/page/handler.js";
function setup3({ hookFail, quizOut } = {}) {
  const asked = [];
  const raw = createHandler({
    secret: "test-secret",
    pageKey: KEY,
    now: () => NOW,
    enquire: async () => ({ ok: true }),
    take: async (slug, code, p) => ({ ok: true, first: p.first, kind: code === "guide" ? "magnet" : "form" }),
    quiz: async (slug, code, answers) => {
      asked.push({ quiz: [slug, code, answers] });
      return quizOut === undefined ? { t: "Start with your food", x: "Food first." } : quizOut;
    },
    hook: async (key, p, net) => {
      asked.push({ hook: [key, p, net] });
      if (hookFail) throw new Error(hookFail);
      return { ok: true };
    },
  });
  return { handle: (r) => raw({ key: KEY, ...r }), raw, asked };
}

test("a quiz's send comes back with the result the database counted", async () => {
  const { handle, asked } = setup3();
  const out = await handle({ method: "POST", body: { ...FORM, code: "focus", answers: ["Get stronger"] }, net: "" });
  assert.deepEqual(out.body.result, { t: "Start with your food", x: "Food first." });
  assert.deepEqual(asked[0].quiz, [FORM.slug, "focus", ["Get stronger"]]);
});

test("a form with no quiz, or a magnet, gives no result", async () => {
  const none = setup3({ quizOut: null });
  const a = await none.handle({ method: "POST", body: { ...FORM, code: "jan", answers: ["x"] }, net: "" });
  assert.equal(a.body.result, undefined);
  const mag = setup3();
  const b = await mag.handle({ method: "POST", body: { ...FORM, code: "guide" }, net: "" });
  assert.equal(b.body.result, undefined);
  assert.equal(mag.asked.length, 0);
});

test("another app's send goes to hook with the lead read from its fields and a scrambled network", async () => {
  const { handle, asked } = setup3();
  const key = "0123456789abcdef0123456789abcdef0123";
  const lead = {
    full_name: "Aoife Mary Byrne",
    email_address: "aoife@example.com",
    phone_number: "+353 87 123 4567",
    instagram: "@aoife.trains",
    answers: [{ question: "Goal?", answer: "Strength" }, { q: "", a: "dropped" }, "not an object"],
  };
  const out = await handle({ method: "POST", body: { hook: key.toUpperCase(), lead }, net: "198.51.100.7" });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { ok: true });
  const [k, p, net] = asked[0].hook;
  assert.equal(k, key);
  assert.deepEqual(p, {
    first: "Aoife",
    last: "Mary Byrne",
    email: "aoife@example.com",
    phone: "+353 87 123 4567",
    ig: "aoife.trains",
    answers: [{ q: "Goal?", a: "Strength" }],
  });
  assert.match(net, /^[0-9a-f]{32}$/);
  assert.notEqual(net, "198.51.100.7");
});

test("a send to an address: a bad key is gone, the database's refusals are said, and the Worker's key is needed", async () => {
  const { handle, raw, asked } = setup3();
  const bad = await handle({ method: "POST", body: { hook: "short", lead: {} }, net: "" });
  assert.equal(bad.status, 404);
  assert.equal(asked.length, 0);
  const key = "a".repeat(36);
  const noKey = await raw({ method: "POST", body: { hook: key, lead: { first: "A" } }, net: "", key: "wrong" });
  assert.equal(noKey.status, 403);
  for (const [why, status] of [["gone", 404], ["no_email", 422], ["too_many", 429], ["not_open", 503], ["boom", 500]]) {
    const s = setup3({ hookFail: why });
    const out = await s.handle({ method: "POST", body: { hook: key, lead: { first: "A" } }, net: "" });
    assert.equal(out.status, status, why);
    assert.equal(out.body.error, why === "boom" ? "failed" : why);
  }
});

test("hookLead takes first and last as given, and cuts every field", () => {
  const p = hookLead({ first_name: "x".repeat(90), last_name: "Ní Bhriain", email: "e@x.ie", answers: [] });
  assert.equal(p.first.length, 40);
  assert.equal(p.last, "Ní Bhriain");
  assert.equal(p.answers, undefined);
});
