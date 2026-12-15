// The push function with stand-ins for the database and for Apple's, Google's and the browsers' services.
// The sealing of a web push message is checked by opening it again here with Node's own crypto, written
// separately from send.js, so a mistake in one is not repeated in the other.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createHandler, makeSend } from "../functions/push/handler.js";
import { apnsKey, b64u, jwt, seal, sendApns, sendFcm, sendWeb, unb64u, vapidKey } from "../functions/push/send.js";

const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, len));

/** what a browser does with a message: RFC 8291, written out plainly */
function open(body, ua, auth) {
  const salt = body.subarray(0, 16),
    idlen = body[20],
    as = body.subarray(21, 21 + idlen),
    ct = body.subarray(21 + idlen),
    shared = ua.computeSecret(as),
    ikm = hkdf(auth, shared, Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), as]), 32),
    cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16),
    nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12),
    d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, "the last record ends with its delimiter");
  return plain.subarray(0, plain.length - 1).toString();
}
const browser = () => {
  const ua = crypto.createECDH("prime256v1");
  ua.generateKeys();
  const auth = crypto.randomBytes(16);
  return { ua, auth, p256dh: b64u(ua.getPublicKey()), a: b64u(auth) };
};
const verifyEs256 = (token, pubKey) => {
  const [h, c, s] = token.split(".");
  return crypto.verify("sha256", Buffer.from(h + "." + c), { key: pubKey, dsaEncoding: "ieee-p1363" }, unb64u(s));
};
const claims = (token) => JSON.parse(Buffer.from(unb64u(token.split(".")[1])).toString());
const header = (token) => JSON.parse(Buffer.from(unb64u(token.split(".")[0])).toString());
const vapidPair = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    pub: publicKey.export({ format: "der", type: "spki" }).subarray(-65).toString("base64url"),
    d: privateKey.export({ format: "jwk" }).d,
    publicKey,
  };
};
const reply = (status, body = null) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test("a sealed message opens with the browser's own keys, and only with them", async () => {
  const b = browser();
  const body = await seal(new TextEncoder().encode('{"t":"Aoife","b":"Sent a check-in"}'), b.p256dh, b.a);
  assert.equal(open(Buffer.from(body), b.ua, b.auth), '{"t":"Aoife","b":"Sent a check-in"}');
  assert.equal(new DataView(body.buffer).getUint32(16), 4096, "record size");
  const other = browser();
  assert.throws(() => open(Buffer.from(body), other.ua, other.auth));
  // fresh salt and key every time: the same words never look the same twice
  const again = await seal(new TextEncoder().encode('{"t":"Aoife","b":"Sent a check-in"}'), b.p256dh, b.a);
  assert.notDeepEqual(Buffer.from(again), Buffer.from(body));
});

test("web push: Ember's signed token for the service, the sealed body, and a gone subscription", async () => {
  const v = vapidPair(),
    b = browser(),
    calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return reply(calls.length === 1 ? 201 : 410);
  };
  const o = { vapid: v, key: await vapidKey(v), contact: "mailto:hello@embertrain.com", fetch, now: Date.UTC(2026, 11, 7) };
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: b.p256dh, auth: b.a };
  const r = await sendWeb(sub, { t: "Aoife", b: "Sent you a message" }, o);
  assert.deepEqual(r, { ok: true, gone: false, status: 201 });
  const auth = calls[0].init.headers.Authorization,
    token = auth.match(/t=([^,]+)/)[1];
  assert.match(auth, new RegExp("k=" + v.pub + "$"));
  assert.ok(verifyEs256(token, v.publicKey), "the token is signed with Ember's key");
  assert.equal(claims(token).aud, "https://fcm.googleapis.com");
  assert.equal(claims(token).sub, "mailto:hello@embertrain.com");
  assert.equal(calls[0].init.headers["Content-Encoding"], "aes128gcm");
  assert.equal(JSON.parse(open(Buffer.from(calls[0].init.body), b.ua, b.auth)).b, "Sent you a message");
  assert.equal((await sendWeb(sub, { t: "x" }, o)).gone, true);
});

test("Apple: a token from the .p8 key, reused, and the test service tried for a development build", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    calls = [];
  let t = Date.UTC(2026, 11, 7, 9);
  const fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes("sandbox")) return reply(200);
    return calls.length === 1 ? reply(200) : reply(400, { reason: "BadDeviceToken" });
  };
  const send = makeSend({ APNS_KEY: pem, APNS_KEY_ID: "ABC123DEFG", APNS_TEAM_ID: "TEAM123456" }, { fetch, now: () => t });
  const msg = { title: "Aoife", body: "Sent a check-in", url: "ck:1", tag: "ck:l" };
  assert.equal((await send({ kind: "apns", token: "devtoken" }, msg)).ok, true);
  const first = calls[0];
  assert.equal(first.url, "https://api.push.apple.com/3/device/devtoken");
  assert.equal(first.init.headers["apns-topic"], "ie.ember.app");
  assert.equal(first.init.headers["apns-push-type"], "alert");
  const tok = first.init.headers.authorization.replace("bearer ", "");
  assert.ok(verifyEs256(tok, publicKey));
  assert.equal(header(tok).kid, "ABC123DEFG");
  assert.equal(claims(tok).iss, "TEAM123456");
  assert.deepEqual(JSON.parse(first.init.body).aps.alert, { title: "Aoife", body: "Sent a check-in" });
  // the same thing again takes the last one's place on the phone
  assert.equal(first.init.headers["apns-collapse-id"], "ck:l");
  // the next one, ten minutes on: the same token; refused as a development token, then sent to the test service
  t += 10 * 60 * 1000;
  assert.equal((await send({ kind: "apns", token: "devtoken" }, msg)).ok, true);
  assert.equal(calls[1].init.headers.authorization, first.init.headers.authorization);
  assert.equal(calls[2].url, "https://api.sandbox.push.apple.com/3/device/devtoken");
  // a token Apple says is unregistered is gone
  const gone = await sendApns({ token: "x" }, msg, {
    team: "T", keyId: "K", key: await apnsKey(pem), topic: "ie.ember.app", now: t, cache: {},
    fetch: async () => reply(410, { reason: "Unregistered" }),
  });
  assert.equal(gone.gone, true);
});

test("Google: an access token from the service account, then the message; an unregistered phone is gone", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const sa = {
    project_id: "ember-train",
    client_email: "push@ember-train.iam.gserviceaccount.com",
    private_key: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
  };
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes("oauth2")) return reply(200, { access_token: "ya29.token" });
    return calls.length < 4
      ? reply(200, { name: "projects/ember-train/messages/1" })
      : reply(404, { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } });
  };
  const cache = {},
    now = Date.UTC(2026, 11, 7, 9),
    msg = { title: "Dara Coach", body: "Your check-in is ready", url: "ckdue", tag: "ckdue:l" };
  assert.equal((await sendFcm({ token: "phone" }, msg, { sa, fetch, now, cache })).ok, true);
  const assertion = new URLSearchParams(calls[0].init.body).get("assertion"),
    [h, c, s] = assertion.split(".");
  assert.ok(crypto.verify("sha256", Buffer.from(h + "." + c), publicKey, unb64u(s)), "signed with the service account");
  assert.equal(claims(assertion).scope, "https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(calls[1].url, "https://fcm.googleapis.com/v1/projects/ember-train/messages:send");
  assert.equal(calls[1].init.headers.authorization, "Bearer ya29.token");
  const m = JSON.parse(calls[1].init.body).message;
  assert.deepEqual(m.notification, { title: "Dara Coach", body: "Your check-in is ready" });
  assert.equal(m.data.url, "ckdue");
  // the app's channel and the white mark for the status bar
  assert.deepEqual(m.android.notification, { tag: "ckdue:l", channel_id: "ember", icon: "ic_stat_ember", color: "#0F3D2E" });
  // the access token is kept: the second message asks Google once more only for the send
  await sendFcm({ token: "phone" }, msg, { sa, fetch, now: now + 60000, cache });
  assert.equal(calls.filter((x) => x.url.includes("oauth2")).length, 1);
  assert.equal((await sendFcm({ token: "old" }, msg, { sa, fetch, now, cache })).gone, true);
});

test("a token is signed the way a JWT wants (r and s, 64 bytes)", async () => {
  const k = await crypto.webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const t = await jwt({ alg: "ES256" }, { iss: "x" }, k.privateKey);
  assert.equal(unb64u(t.split(".")[2]).length, 64);
});

test("the handler: only the schedule, each row once, gone devices removed, passing failures tried again", async () => {
  const rows = [
    { id: 1, title: "Aoife", body: "Sent a check-in", url: "ck:1", tag: "", subs: [{ id: "a", kind: "web", token: "w1" }, { id: "b", kind: "apns", token: "i1" }] },
    { id: 2, title: "Cian", body: "Sent you a message", url: "", tag: "", subs: [{ id: "c", kind: "web", token: "w2" }] },
    { id: 3, title: "Sam", body: "Booked a call", url: "", tag: "", subs: [{ id: "d", kind: "fcm", token: "f1" }] },
    { id: 4, title: "Niamh", body: "Sent you a message", url: "", tag: "", subs: [{ id: "e", kind: "web", token: "w3" }] },
  ];
  const seen = { gone: [], retry: [], claims: 0, key: null };
  const db = {
    cronOk: async (s) => s === "secret",
    vapid: async (pub, d) => {
      if (pub && d && !seen.key) seen.key = { pub, d };
      return seen.key;
    },
    claim: async () => (seen.claims++ ? [] : rows),
    gone: async (ids) => seen.gone.push(...ids),
    retry: async (ids) => seen.retry.push(...ids),
  };
  const sent = [];
  const send = async (sub, msg) => {
    sent.push(sub.token + ":" + msg.title);
    if (sub.token === "w1") return { ok: false, gone: true };
    if (sub.token === "i1") return { ok: true };
    if (sub.token === "w2") return { ok: false, status: 503 };
    if (sub.token === "f1") return { ok: false, skip: true }; // Android's keys not set yet
    if (sub.token === "w3") throw new Error("network");
    return { ok: false };
  };
  const h = createHandler({ db, send });
  assert.equal((await h.handle({ cron: "" })).status, 401);
  assert.equal((await h.handle({ cron: "wrong" })).status, 401);
  assert.equal(sent.length, 0);
  const r = await h.handle({ cron: "secret" });
  assert.deepEqual(r.body, { sent: 1, gone: 1, again: 2, none: 1 });
  assert.deepEqual(seen.gone, ["a"]);
  assert.deepEqual(seen.retry.sort(), [2, 4]);
  assert.equal(sent.length, 5);
  // Ember's web push key was made on the first run, and it signs
  assert.equal(unb64u(seen.key.pub).length, 65);
  const v = await vapidKey(seen.key);
  assert.ok(await jwt({ alg: "ES256" }, {}, v));
  const kept = seen.key;
  await h.handle({ cron: "secret" });
  assert.equal(seen.key, kept, "the key is made once");
});

test("web push uses the key kept in the database", async () => {
  const k = vapidPair(),
    b = browser(),
    calls = [];
  const send = makeSend({}, { fetch: async (u, i) => (calls.push(i), reply(201)), now: () => Date.now(), vapid: async () => k });
  assert.equal((await send({ kind: "web", token: "https://web.push.apple.com/x", p256dh: b.p256dh, auth: b.a }, { title: "A", body: "B" })).ok, true);
  assert.match(calls[0].headers.Authorization, new RegExp("k=" + k.pub));
});

test("a service without its keys is left out, not tried", async () => {
  const send = makeSend({}, { fetch: async () => assert.fail("nothing should be fetched"), now: () => 0 });
  for (const kind of ["web", "apns", "fcm", "other"]) assert.deepEqual(await send({ kind, token: "t" }, {}), { ok: false, skip: true });
  const bad = makeSend({ FCM_SERVICE_ACCOUNT: "{not json" }, { fetch: async () => assert.fail(), now: () => 0 });
  assert.equal((await bad({ kind: "fcm", token: "t" }, {})).skip, true);
});

test("anyone may ask only whether the phone services have their keys", async () => {
  const db = { cronOk: async () => assert.fail("not asked"), claim: async () => assert.fail("nothing is sent") };
  const none = createHandler({ db, send: makeSend({}, { fetch: async () => assert.fail(), now: () => 0 }) });
  assert.deepEqual(await none.handle({ cron: "", ask: "phones" }), { status: 200, body: { apns: false, fcm: false } });
  const both = makeSend(
    { APNS_KEY: "pem", APNS_KEY_ID: "K", APNS_TEAM_ID: "T", FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p", client_email: "e", private_key: "k" }) },
    { fetch: async () => assert.fail(), now: () => 0 },
  );
  assert.deepEqual((await createHandler({ db, send: both }).handle({ cron: "", ask: "phones" })).body, { apns: true, fcm: true });
  // anything else still needs the schedule's secret
  assert.equal((await createHandler({ db: { cronOk: async () => false }, send: both }).handle({ cron: "", ask: "other" })).status, 401);
});
