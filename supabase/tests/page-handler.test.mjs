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
