// Tests for the `call` server function (Ember Call): what is switched on, the network addresses for someone in
// a call, and the words written down only for the coach while both yeses stand. Stand-ins for the database,
// Cloudflare and Deepgram. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler, DG_URL, STUN, SEG_MAX } from "../functions/call/handler.js";

const ROOM = "11111111-1111-4111-8111-111111111111";
const both = { side: "h", rec: { h: true, g: true } };
function setup(env = {}, room = both) {
  const sent = [];
  const handle = createHandler({
    env,
    async fetch(url, init) {
      sent.push({ url, init });
      if (/cloudflare/.test(url))
        return { ok: true, json: async () => ({ iceServers: [{ urls: ["stun:stun.cloudflare.com:3478"] }, { urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" }] }) };
      if (/deepgram/.test(url))
        return { ok: true, json: async () => ({ results: { utterances: [{ start: 1.2, end: 2, transcript: "Hello there", words: [1, 2] }] } }) };
      return { ok: false };
    },
    room: async (token, id, key) => (id === ROOM && (token === "coach" || key === "lead-key") ? (token === "coach" ? room : { side: "g", rec: room.rec }) : null),
  });
  return { handle, sent };
}
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};
const audio = () => new Blob([new Uint8Array(400)], { type: "audio/webm" });

test("state says which paid parts are on, from the keys alone", async () => {
  assert.deepEqual((await setup().handle({ body: { ask: "state" } })).body, { turn: false, words: false });
  const on = setup({ CF_TURN_KEY_ID: "id", CF_TURN_KEY_TOKEN: "k1", DEEPGRAM_API_KEY: "dg" });
  assert.deepEqual((await on.handle({ body: { ask: "state" } })).body, { turn: true, words: true });
});

test("the network addresses: only for someone in the call; STUN alone until the TURN key is in", async () => {
  const { handle, sent } = setup();
  assert.equal((await handle({ token: "", body: { ask: "ice", id: ROOM } })).status, 404);
  const r = await handle({ token: "", body: { ask: "ice", id: ROOM, key: "lead-key" } });
  assert.deepEqual(r.body, { ice: STUN, turn: false });
  assert.equal(sent.length, 0, "Cloudflare is not asked without the key");
  const on = setup({ CF_TURN_KEY_ID: "abc", CF_TURN_KEY_TOKEN: "k1secret" });
  const t = await on.handle({ token: "coach", body: { ask: "ice", id: ROOM } });
  assert.equal(t.body.turn, true);
  assert.equal(t.body.ice.length, 2);
  assert.match(on.sent[0].url, /\/turn\/keys\/abc\/credentials\/generate-ice-servers$/);
  assert.equal(on.sent[0].init.headers.Authorization, "Bearer k1secret");
});

test("the words: closed until the Deepgram key is in", async () => {
  const r = await setup().handle({ token: "coach", form: form({ id: ROOM, meta: "[]" }) });
  assert.equal(r.status, 503);
  assert.equal(r.body.error.code, "words_off");
});

test("the words: only the coach, only with both yeses", async () => {
  const env = { DEEPGRAM_API_KEY: "dg" };
  const meta = JSON.stringify([{ who: "a", at: 1000 }]);
  assert.equal((await setup(env).handle({ token: "", form: form({ id: ROOM, meta, s0: audio() }) })).status, 401);
  assert.equal((await setup(env).handle({ token: "lead", form: form({ id: ROOM, meta, s0: audio() }) })).status, 404);
  const one = setup(env, { side: "h", rec: { h: true, g: false } });
  const r = await one.handle({ token: "coach", form: form({ id: ROOM, meta, s0: audio() }) });
  assert.equal(r.body.error.code, "no_consent");
  assert.equal(one.sent.length, 0, "no sound leaves without both yeses");
});

test("the words: each piece goes to Deepgram's EU address, asked to keep nothing, and comes back cut", async () => {
  const { handle, sent } = setup({ DEEPGRAM_API_KEY: "dg" });
  const meta = JSON.stringify([{ who: "a", at: 1000 }, { who: "b", at: 1500 }]);
  const r = await handle({ token: "coach", form: form({ id: ROOM, meta, s0: audio(), s1: audio() }) });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].url, DG_URL);
  assert.match(DG_URL, /^https:\/\/api\.eu\.deepgram\.com\//);
  assert.match(DG_URL, /mip_opt_out=true/);
  assert.equal(sent[0].init.headers.Authorization, "Token dg");
  assert.deepEqual(r.body.segs[1], { who: "b", at: 1500, u: [{ start: 1.2, end: 2, transcript: "Hello there" }] });
});

test("the words: a missing piece or too many pieces are refused", async () => {
  const { handle } = setup({ DEEPGRAM_API_KEY: "dg" });
  const r = await handle({ token: "coach", form: form({ id: ROOM, meta: JSON.stringify([{ who: "a", at: 1 }]) }) });
  assert.equal(r.status, 400);
  const many = JSON.stringify(Array.from({ length: SEG_MAX + 1 }, () => ({ who: "a", at: 1 })));
  assert.equal((await handle({ token: "coach", form: form({ id: ROOM, meta: many }) })).status, 400);
});
