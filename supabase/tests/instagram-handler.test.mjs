// The `instagram` server function against a stand-in for Instagram and the database: the webhook's check, a
// signed notice kept and a forged one dropped, the sign-in hand-off, and a reply sent only through the database's
// claim. No network, no database.
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler, noticeComments, noticeMessages, replyText, signBody, IG_SCOPES, POST_SCOPE } from "../functions/instagram/handler.js";

const SECRET = "app-secret";
const APP = "https://ember.example/";
function setup({ ig = {}, db = {}, ready = true } = {}) {
  const calls = [],
    rpcs = [],
    states = new Map();
  const h = createHandler({
    fetch: async (url, init = {}) => {
      calls.push({ url: String(url), init });
      const f = Object.entries(ig).find(([k]) => String(url).includes(k));
      const [status, body] = f ? f[1](url, init) : [404, {}];
      return { ok: status < 300, status, json: async () => body };
    },
    appId: ready ? "123" : "",
    appSecret: SECRET,
    verifyToken: "verify-me",
    redirectUri: "https://x.supabase.co/functions/v1/instagram",
    appUrls: [APP],
    whoIs: async t => (t === "good" ? { id: "coach-1" } : null),
    rpc: async (name, args) => {
      rpcs.push([name, args]);
      return db[name] ? db[name](args) : null;
    },
    states: {
      put: async (s, ws, back) => states.set(s, { ws, back, at: Date.now() }),
      take: async s => {
        const v = states.get(s);
        states.delete(s);
        return v || null;
      },
    },
    cronOk: async s => s === "cron",
    picUrl: p => "https://pics.example/" + p,
    wait: async () => {},
    random: () => "state-0123456789abcdef",
  });
  return { h, calls, rpcs, states };
}

const notice = (o = {}) => ({
  object: "instagram",
  entry: [
    {
      id: "17841400000000001",
      time: 1,
      messaging: [
        {
          sender: { id: "9001" },
          recipient: { id: "17841400000000001" },
          timestamp: Date.parse("2026-12-21T10:00:00Z"),
          message: { mid: "m-1", text: "Hi! How much is coaching?", ...o },
        },
      ],
    },
  ],
});

test("the webhook address is confirmed only with the verify token", () => {
  const { h } = setup();
  assert.deepEqual(h.verify({ mode: "subscribe", token: "verify-me", challenge: "42" }), { status: 200, text: "42" });
  assert.equal(h.verify({ mode: "subscribe", token: "nope", challenge: "42" }).status, 403);
  assert.equal(setup({ ready: false }).h.verify({ mode: "subscribe", token: "verify-me", challenge: "1" }).status, 403);
});

test("a notice is read into messages: theirs, the coach's echo, an attachment said in words, a deletion left out", () => {
  assert.deepEqual(noticeMessages(notice()), [
    { ig: "17841400000000001", other: "9001", mid: "m-1", dir: "them", t: "Hi! How much is coaching?", at: "2026-12-21T10:00:00.000Z" },
  ]);
  const echo = notice({ is_echo: true });
  echo.entry[0].messaging[0].sender = { id: "17841400000000001" };
  echo.entry[0].messaging[0].recipient = { id: "9001" };
  assert.equal(noticeMessages(echo)[0].dir, "us");
  assert.equal(noticeMessages(echo)[0].other, "9001");
  assert.match(noticeMessages(notice({ text: undefined, attachments: [{ type: "image" }] }))[0].t, /^\(Sent a photo/);
  assert.deepEqual(noticeMessages(notice({ is_deleted: true })), []);
  assert.deepEqual(noticeMessages({ object: "page", entry: [] }), []);
});

test("a signed notice is kept and its sender named; a forged one is dropped", async () => {
  const { h, rpcs } = setup({
    ig: { "/9001?fields=username": () => [200, { username: "orla.runs", name: "Orla Byrne" }] },
    db: {
      ig_message_in: () => ({ thread: "t1", ws: "coach-1", fresh: true, named: false }),
      ig_link_token: () => ({ token: "tok" }),
    },
  });
  const raw = JSON.stringify(notice());
  const bad = await h.notice(raw, "sha256=" + "0".repeat(64));
  assert.equal(bad.status, 401);
  assert.equal(rpcs.length, 0, "nothing kept from a forged notice");
  const r = await h.notice(raw, "sha256=" + (await signBody(SECRET, raw)));
  assert.deepEqual(r, { status: 200, body: { kept: 1 } });
  assert.deepEqual(rpcs.find(x => x[0] === "ig_message_in")[1], {
    p_ig_id: "17841400000000001",
    p_other: "9001",
    p_mid: "m-1",
    p_dir: "them",
    p_t: "Hi! How much is coaching?",
    p_at: "2026-12-21T10:00:00.000Z",
  });
  assert.deepEqual(rpcs.find(x => x[0] === "ig_thread_name")[1], { p_thread: "t1", p_username: "orla.runs", p_name: "Orla Byrne" });
});

test("starting asks for the three permissions only, for an offered coach; the way back keeps a long-lived token", async () => {
  const { h, rpcs, calls } = setup({
    ig: {
      "oauth/access_token": () => [200, { access_token: "short", user_id: "17841400000000001" }],
      "access_token?grant_type=ig_exchange_token": () => [200, { access_token: "long", expires_in: 5184000 }],
      "/me?fields=user_id,username": () => [200, { user_id: "17841400000000001", username: "coachann" }],
      subscribed_apps: () => [200, { success: true }],
    },
    db: { ig_state_for: () => ({ offered: true }) },
  });
  assert.equal((await h.handle({ token: "bad", body: { ask: "start" } })).status, 401);
  const s = await h.handle({ token: "good", body: { ask: "start", back: APP } });
  const u = new URL(s.body.url);
  assert.equal(u.searchParams.get("scope"), IG_SCOPES.join(","));
  assert.equal(u.searchParams.get("state"), "state-0123456789abcdef");
  const back = await h.callback({ code: "c", state: "state-0123456789abcdef" });
  assert.equal(back.location, APP + "#ig=connected");
  const put = rpcs.find(x => x[0] === "ig_link_put")[1];
  assert.equal(put.p_token, "long");
  assert.equal(put.p_ig_id, "17841400000000001");
  assert.ok(calls.some(c => c.url.includes("subscribed_apps?subscribed_fields=messages,comments")));
  assert.deepEqual(rpcs.find(x => x[0] === "ig_comments_allowed")[1], { p_ws: "coach-1", p_on: true });
  assert.equal((await h.callback({ code: "c", state: "state-0123456789abcdef" })).location, APP + "#ig=expired", "a state is used once");
  const off = setup({ db: { ig_state_for: () => ({ offered: false }) } });
  assert.equal((await off.h.handle({ token: "good", body: { ask: "start" } })).body.error.code, "not_offered");
  assert.equal((await setup({ ready: false }).h.handle({ token: "good", body: { ask: "start" } })).body.error.code, "ig_off");
});

test("a reply goes only through the database's claim, cut to Instagram's limit, and is kept as sent", async () => {
  const later = new Date(Date.now() + 40 * 864e5).toISOString();
  const { h, rpcs, calls } = setup({
    ig: { "/me/messages": () => [200, { recipient_id: "9001", message_id: "out-1" }] },
    db: {
      ig_state_for: () => ({ offered: true }),
      ig_send_claim: a => (a.p_thread === "t1" ? { other: "9001", token: "tok", expires_at: later } : { error: "window_shut" }),
    },
  });
  const r = await h.handle({ token: "good", body: { ask: "send", thread: "t1", text: "  Happy to help!  " } });
  assert.deepEqual(r.body, { ok: true, text: "Happy to help!" });
  const sent = calls.find(c => c.url.endsWith("/me/messages"));
  assert.deepEqual(JSON.parse(sent.init.body), { recipient: { id: "9001" }, message: { text: "Happy to help!" } });
  assert.equal(sent.init.headers.Authorization, "Bearer tok");
  assert.deepEqual(rpcs.find(x => x[0] === "ig_sent")[1], { p_ws: "coach-1", p_thread: "t1", p_mid: "out-1", p_t: "Happy to help!", p_by: "coach-1" });
  const shut = await h.handle({ token: "good", body: { ask: "send", thread: "t2", text: "Hi" } });
  assert.equal(shut.body.error.code, "window_shut");
  assert.equal(calls.filter(c => c.url.endsWith("/me/messages")).length, 1, "nothing sent outside the 24 hours");
  assert.equal((await h.handle({ token: "good", body: { ask: "send", thread: "t1", text: "  " } })).body.error.code, "empty");
  const long = replyText("word ".repeat(400));
  assert.ok(new TextEncoder().encode(long).length <= 1000 && long.endsWith("word"));
});

const said = (value = {}, wrap = false) => {
  const c = {
    field: "comments",
    value: {
      id: "17900000000000001",
      from: { id: "9003", username: "Roisin.Lifts" },
      text: "How do I start?",
      media: { id: "18000000000000001", media_product_type: "REELS" },
      ...value,
    },
  };
  const at = Date.parse("2026-12-21T10:00:00Z") / 1000;
  return { object: "instagram", entry: [{ id: "17841400000000001", time: at, ...(wrap ? { changes: [c] } : c) }] };
};

test("a comment is read from either shape of notice; another field or a message is not one", () => {
  const want = {
    ig: "17841400000000001",
    cid: "17900000000000001",
    other: "9003",
    username: "Roisin.Lifts",
    t: "How do I start?",
    media: "18000000000000001",
    at: "2026-12-21T10:00:00.000Z",
  };
  assert.deepEqual(noticeComments(said()), [want]);
  assert.deepEqual(noticeComments(said({}, true)), [want]);
  assert.deepEqual(noticeComments(said({ id: undefined, comment_id: "17900000000000001" }, true)), [want]);
  assert.deepEqual(noticeComments(notice()), []);
  assert.deepEqual(noticeMessages(said()), []);
  const other = said();
  other.entry[0].field = "live_comments";
  assert.deepEqual(noticeComments(other), []);
});

test("a signed notice of a comment is kept, and its post asked about once", async () => {
  let ask = true;
  const { h, rpcs, calls } = setup({
    ig: { "/18000000000000001?fields=caption": () => [200, { caption: "Three tips", permalink: "https://www.instagram.com/reel/abc/" }] },
    db: {
      ig_comment_in: () => ({ comment: "c1", ws: "coach-1", ask_post: ask }),
      ig_link_token: () => ({ token: "tok" }),
    },
  });
  const raw = JSON.stringify(said());
  const sig = "sha256=" + (await signBody(SECRET, raw));
  assert.deepEqual((await h.notice(raw, sig)).body, { kept: 1 });
  assert.deepEqual(rpcs.find(x => x[0] === "ig_comment_post")[1], {
    p_ws: "coach-1",
    p_media: "18000000000000001",
    p_post: "Three tips",
    p_link: "https://www.instagram.com/reel/abc/",
  });
  ask = false;
  await h.notice(raw, sig);
  assert.equal(calls.length, 1, "the post is not asked about again");
});

test("comments left out at Instagram's own screen, or refused, still connect messages", async () => {
  for (const [permissions, refuse] of [
    ["instagram_business_basic,instagram_business_manage_messages", false],
    [undefined, true],
  ]) {
    const { h, rpcs, calls, states } = setup({
      ig: {
        "oauth/access_token": () => [200, { data: [{ access_token: "short", user_id: "17841400000000001", permissions }] }],
        "access_token?grant_type=ig_exchange_token": () => [200, { access_token: "long", expires_in: 5184000 }],
        "/me?fields=user_id,username": () => [200, { user_id: "17841400000000001", username: "coachann" }],
        subscribed_apps: u => [refuse && u.includes("comments") ? 400 : 200, {}],
      },
    });
    states.set("s", { ws: "coach-1", back: APP, at: Date.now() });
    assert.equal((await h.callback({ code: "c", state: "s" })).location, APP + "#ig=connected");
    assert.equal(rpcs.find(x => x[0] === "ig_comments_allowed")[1].p_on, false);
    assert.ok(calls.at(-1).url.includes("subscribed_fields=messages&"), "messages alone");
  }
});

test("a comment is answered on the post or privately, only through its claim, given back when Instagram says no", async () => {
  const later = new Date(Date.now() + 40 * 864e5).toISOString();
  let no = false,
    dead = false;
  const { h, rpcs, calls } = setup({
    ig: {
      "/17900000000000001/replies": () => (no ? [400, { error: { code: 1 } }] : [200, { id: "17900000000000002" }]),
      "/me/messages": () => {
        if (dead) throw new Error("no answer");
        return [200, { recipient_id: "9003", message_id: "dm-1" }];
      },
    },
    db: {
      ig_state_for: () => ({ offered: true }),
      ig_comment_claim: a =>
        a.p_comment === "c1" ? { cid: "17900000000000001", token: "tok", expires_at: later } : { error: "too_late" },
    },
  });
  const say = o => h.handle({ token: "good", body: { action: "comment", comment: "c1", how: "pub", text: " Start here ", ...o } });
  assert.deepEqual((await say()).body, { ok: true, text: "Start here" });
  assert.deepEqual(JSON.parse(calls[0].init.body), { message: "Start here" });
  assert.equal(calls[0].init.headers.Authorization, "Bearer tok");
  assert.deepEqual((await say({ how: "priv" })).body, { ok: true, text: "Start here" });
  assert.deepEqual(JSON.parse(calls[1].init.body), { recipient: { comment_id: "17900000000000001" }, message: { text: "Start here" } });
  assert.deepEqual(rpcs.filter(x => x[0] === "ig_comment_sent").at(-1)[1], {
    p_ws: "coach-1",
    p_comment: "c1",
    p_how: "priv",
    p_t: "Start here",
    p_other: "9003",
    p_mid: "dm-1",
    p_by: "coach-1",
  });
  assert.equal((await say({ comment: "c2", how: "priv" })).body.error.code, "too_late");
  assert.equal((await say({ text: " " })).body.error.code, "empty");
  assert.equal((await say({ how: "both" })).body.error.code, "bad_request");
  assert.equal(calls.length, 2, "nothing went without a claim");
  no = true;
  assert.equal((await say()).body.error.code, "ig_failed");
  assert.equal(rpcs.filter(x => x[0] === "ig_comment_release").length, 1);
  dead = true;
  assert.equal((await say({ how: "priv" })).body.error.code, "unsure");
  assert.equal(rpcs.filter(x => x[0] === "ig_comment_release").length, 1, "one that may have gone is not offered again at once");
});

const due = (o = {}) => ({
  ws: "coach-1",
  piece: "p1",
  words: "Six places for January.",
  pic: "u/a.jpg",
  ig_id: "17841400000000001",
  username: "coachann",
  token: "tok",
  expires_at: new Date(Date.now() + 40 * 864e5).toISOString(),
  ...o,
});

test("a due post is claimed, given to Instagram with its picture and published once; only the clock may ask", async () => {
  let asked = 0;
  const { h, rpcs, calls } = setup({
    ig: {
      "/media_publish": () => [200, { id: "media-1" }],
      "/17841400000000001/media": () => [200, { id: "box-1" }],
      "/box-1?fields=status_code": () => [200, { status_code: asked++ ? "FINISHED" : "IN_PROGRESS" }],
    },
    db: { coach_post_claim: () => [due()] },
  });
  assert.equal((await h.posts("wrong")).status, 401);
  assert.equal(rpcs.length, 0);
  assert.deepEqual((await h.posts("cron")).body, { sent: 1, failed: 0 });
  assert.deepEqual(JSON.parse(calls.find(c => c.url.endsWith("/media")).init.body), {
    image_url: "https://pics.example/u/a.jpg",
    caption: "Six places for January.",
  });
  assert.equal(calls.filter(c => c.url.includes("media_publish")).length, 1);
  assert.deepEqual(rpcs.at(-1), ["coach_post_done", { p_ws: "coach-1", p_piece: "p1", p_ok: true, p_why: "" }]);
});

test("a post that does not go says why, and one that may have gone is not tried again", async () => {
  const run = async (ig, o) => {
    const { h, rpcs, calls } = setup({ ig, db: { coach_post_claim: () => [due(o)] } });
    await h.posts("cron");
    return { why: rpcs.find(x => x[0] === "coach_post_done")[1].p_why, calls };
  };
  assert.equal((await run({}, { expires_at: "2020-01-01T00:00:00Z" })).why, "reconnect");
  assert.equal((await run({ "/media": () => [400, { error: { code: 10 } }] })).why, "not_allowed");
  assert.equal((await run({ status_code: () => [200, { status_code: "ERROR" }], "/media": () => [200, { id: "box-1" }] })).why, "picture");
  const lost = await run({
    status_code: () => [200, { status_code: "FINISHED" }],
    media_publish: () => {
      throw new Error("lost");
    },
    "/media": () => [200, { id: "box-1" }],
  });
  assert.equal(lost.why, "unsure");
  assert.equal(lost.calls.filter(c => c.url.includes("media_publish")).length, 1);
  const says = async (status, out) =>
    (await run({ status_code: () => [200, { status_code: "FINISHED" }], media_publish: () => [status, out], "/media": () => [200, { id: "box-1" }] })).why;
  // only a plain refusal is a post that did not go: anything else may be up, and is never called a failure
  assert.equal(await says(500, { error: { code: 2 } }), "unsure");
  assert.equal(await says(400, { error: { code: 1 } }), "unsure");
  assert.equal(await says(502, null), "unsure");
  assert.equal(await says(200, {}), "unsure");
  assert.equal(await says(403, { error: { code: 10 } }), "not_allowed");
});

test("posting is asked for only where it is offered, and is on only where Instagram named it", async () => {
  const go = async (offered, permissions) => {
    const { h, rpcs } = setup({
      ig: {
        "oauth/access_token": () => [200, { access_token: "short", user_id: "17841400000000001", permissions }],
        "access_token?grant_type=ig_exchange_token": () => [200, { access_token: "long", expires_in: 5184000 }],
        "/me?fields=user_id,username": () => [200, { user_id: "17841400000000001", username: "coachann" }],
        subscribed_apps: () => [200, { success: true }],
      },
      db: { ig_state_for: () => ({ offered: true }), coach_post_offered: () => offered },
    });
    const u = new URL((await h.handle({ token: "good", body: { ask: "start", back: APP } })).body.url);
    await h.callback({ code: "c", state: "state-0123456789abcdef" });
    return [u.searchParams.get("scope").includes(POST_SCOPE), rpcs.find(x => x[0] === "ig_posts_allowed")[1].p_on];
  };
  assert.deepEqual(await go(true, [...IG_SCOPES, POST_SCOPE]), [true, true]);
  assert.deepEqual(await go(true, IG_SCOPES), [true, false]);
  assert.deepEqual(await go(false, undefined), [false, false]);
});
