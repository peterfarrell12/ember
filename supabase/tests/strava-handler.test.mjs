// The `strava` server function against a stand-in for Strava: the sign-in hand-off, keeping and refreshing
// tokens, turning Strava's activities into workouts, and Strava's own notices. No network, no database.
import test from "node:test";
import assert from "node:assert/strict";
import {
  createHandler,
  stravaWorkouts,
  sportName,
  AUTH_URL,
  TOKEN_URL,
  REVOKE_URL,
  DEAUTH_URL,
  API,
} from "../functions/strava/handler.js";

const SECRET = "the-client-secret";
const APP = "https://ember.example/";
const HERE = "https://project.example/functions/v1/strava";
const NOW = Date.parse("2026-12-01T10:00:00Z");
function setup({ strava = {}, time = NOW, later } = {}) {
  const states = new Map(),
    links = new Map(),
    calls = [];
  let n = 0;
  const clock = { now: time };
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const h = createHandler({
    clientId: "4711",
    clientSecret: SECRET,
    redirectUri: HERE,
    appUrls: [APP, "http://localhost:8765/"],
    now: () => clock.now,
    random: () => "state-state-state-" + String(1000 + n++),
    later,
    whoIs: async (token) => (token === "ann-token" ? { id: "ann" } : token === "bee-token" ? { id: "bee" } : null),
    store: {
      putState: async (s, row) => void states.set(s, row),
      takeState: async (s) => {
        const row = states.get(s) || null;
        states.delete(s);
        return row;
      },
      getLink: async (id) => (links.has(id) ? { ...links.get(id) } : null),
      putLink: async (id, link) => void links.set(id, { ...link }),
      delLink: async (id) => void links.delete(id),
      delAthlete: async (athlete) => {
        for (const [id, l] of links) if (l.athlete_id === athlete) links.delete(id);
      },
    },
    fetch: async (url, init = {}) => {
      calls.push({ url, init });
      if (url === TOKEN_URL) {
        const p = new URLSearchParams(init.body);
        if (strava.token) return strava.token(p, reply);
        return reply(200, {
          access_token: "access-" + calls.length,
          refresh_token: "refresh-" + calls.length,
          expires_at: Math.floor(clock.now / 1000) + 21600,
          expires_in: 21600,
          athlete: { id: 9001 },
        });
      }
      if (url.startsWith(API + "/push_subscriptions")) {
        if (strava.subs) return strava.subs(url, init, reply);
        return init.method === "POST" ? reply(201, { id: 1 }) : reply(200, []);
      }
      if (url === REVOKE_URL || url === DEAUTH_URL) return strava.revoke ? strava.revoke(url, init, reply) : reply(200, {});
      if (strava.api) return strava.api(url, init, reply);
      return reply(200, []);
    },
  });
  return { h, states, links, calls, clock, reply };
}
const post = (h, token, body) => h.handle({ token, body });
const link = (extra = {}) => ({
  athlete_id: 9001,
  access_token: "ann-access",
  refresh_token: "ann-refresh",
  expires_at: NOW + 3600e3,
  ...extra,
});
const tokenCalls = (calls) => calls.filter((c) => c.url === TOKEN_URL);

test("nothing works without being signed in to Ember", async () => {
  const { h } = setup();
  for (const action of ["start", "sync", "status", "disconnect"])
    assert.equal((await post(h, "", { action })).status, 401);
  assert.equal((await post(h, "someone-else", { action: "sync" })).body.error.code, "session_expired");
});

test("with no client id or secret on the server, connecting says it is not set up", async () => {
  const h = createHandler({
    clientId: "",
    clientSecret: "",
    redirectUri: HERE,
    appUrls: [APP],
    whoIs: async () => ({ id: "ann" }),
    store: { getLink: async () => null },
    fetch: async () => assert.fail("Strava is not called"),
  });
  const r = await post(h, "ann-token", { action: "start" });
  assert.deepEqual([r.status, r.body.error.code], [503, "not_set_up"]);
  assert.equal((await h.hookEvent({ key: "x", body: {} })).status, 403);
});

test("start gives a link to Strava's page with a one-use state, and only ever returns to Ember", async () => {
  const { h, states } = setup();
  const r = await post(h, "ann-token", { action: "start", back: "https://evil.example/" });
  const u = new URL(r.body.url);
  assert.equal(u.origin + u.pathname, AUTH_URL);
  assert.equal(u.searchParams.get("response_type"), "code");
  assert.equal(u.searchParams.get("client_id"), "4711");
  assert.equal(u.searchParams.get("redirect_uri"), HERE);
  assert.equal(u.searchParams.get("scope"), "activity:read_all", "activities to read, and nothing to write");
  const state = u.searchParams.get("state");
  assert.deepEqual(states.get(state), { user_id: "ann", back: APP, at: NOW });
  assert.ok(!JSON.stringify(r.body).includes(SECRET), "the secret never leaves the server");
  await post(h, "ann-token", { action: "start", back: "app" });
  await post(h, "ann-token", { action: "start", back: "http://localhost:8765/" });
  assert.deepEqual([...states.values()].map((s) => s.back), [APP, "app", "http://localhost:8765/"]);
});

test("the redirect from Strava swaps the code for tokens for the person who started, once", async () => {
  const { h, states, links, calls } = setup();
  const state = new URL((await post(h, "ann-token", { action: "start" })).body.url).searchParams.get("state");
  const r = await h.callback({ code: "the-code", state, scope: "read,activity:read_all" });
  assert.deepEqual(r, { status: 302, location: APP + "#strava=ok" });
  const sent = new URLSearchParams(calls[0].init.body);
  assert.equal(calls[0].url, TOKEN_URL);
  assert.deepEqual(
    [sent.get("grant_type"), sent.get("code"), sent.get("client_id"), sent.get("client_secret")],
    ["authorization_code", "the-code", "4711", SECRET],
  );
  assert.deepEqual(links.get("ann"), {
    athlete_id: 9001,
    access_token: "access-1",
    refresh_token: "refresh-1",
    expires_at: NOW + 21600e3,
  });
  assert.equal(links.has("bee"), false);
  assert.equal(states.size, 0, "the state is used up");
  // the same redirect again does nothing
  assert.equal((await h.callback({ code: "the-code", state })).location, APP + "#strava=failed");
  assert.equal(tokenCalls(calls).length, 1);
});

test("a redirect with a made-up or stale state, or a refusal, connects nobody", async () => {
  const { h, links, calls, clock } = setup();
  assert.equal((await h.callback({ code: "x", state: "made-up-made-up-made" })).location, APP + "#strava=failed");
  const url = (await post(h, "ann-token", { action: "start", back: "app" })).body.url;
  const state = new URL(url).searchParams.get("state");
  assert.equal((await h.callback({ error: "access_denied", state })).location, "ie.ember.app://strava?result=declined");
  const late = new URL((await post(h, "ann-token", { action: "start" })).body.url).searchParams.get("state");
  clock.now += 11 * 60 * 1000;
  assert.equal((await h.callback({ code: "x", state: late })).location, APP + "#strava=failed");
  assert.equal(links.size, 0);
  assert.equal(calls.length, 0, "Strava was never asked for tokens");
});

test("someone who unticks their activities on Strava's page is not connected, and the access is handed back", async () => {
  const { h, links, calls } = setup();
  const state = new URL((await post(h, "ann-token", { action: "start" })).body.url).searchParams.get("state");
  const r = await h.callback({ code: "the-code", state, scope: "read" });
  assert.equal(r.location, APP + "#strava=declined");
  assert.equal(links.size, 0);
  const revoke = calls.find((c) => c.url === REVOKE_URL);
  assert.equal(new URLSearchParams(revoke.init.body).get("token"), "access-1");
  assert.equal(revoke.init.headers.Authorization, "Basic " + btoa("4711:" + SECRET));
});

test("activities: named in words, on the day the person set off by their own clock, with minutes and kilometres", () => {
  assert.equal(sportName("TrailRun"), "Trail run");
  assert.equal(sportName("Ride"), "Cycle");
  assert.equal(sportName("WeightTraining"), "Weights");
  assert.equal(sportName("RockClimbing"), "Rock climbing");
  assert.equal(sportName(""), "Workout");
  assert.deepEqual(
    stravaWorkouts([
      // set off at ten to midnight in New York: the day there, not the day in Greenwich
      { id: 154504250376823, name: "Late one", sport_type: "Run", start_date: "2026-12-01T04:50:00Z", start_date_local: "2026-11-30T23:50:00Z", moving_time: 1859, elapsed_time: 2100, distance: 5210.4 },
      { id: 2, name: "Club spin", sport_type: "Ride", type: "Ride", start_date_local: "2026-12-01T18:00:00Z", moving_time: 3600, distance: 30250, kilojoules: 612.4 },
      { id: 3, name: "Gym", type: "WeightTraining", start_date_local: "2026-12-01T07:00:00Z", elapsed_time: 2700, distance: 0 },
      { id: 4, name: "Stopped watch by mistake", sport_type: "Run", start_date_local: "2026-12-01T07:00:00Z", moving_time: 12 },
      { name: "no id", sport_type: "Run", start_date_local: "2026-12-01T07:00:00Z", moving_time: 600 },
      null,
    ]),
    [
      { id: "154504250376823", date: "2026-11-30", name: "Run", title: "Late one", minutes: 31, km: 5.2, kj: 0 },
      { id: "2", date: "2026-12-01", name: "Cycle", title: "Club spin", minutes: 60, km: 30.3, kj: 612 },
      { id: "3", date: "2026-12-01", name: "Weights", title: "Gym", minutes: 45, km: 0, kj: 0 },
    ],
  );
});

test("sync reads the last thirty days with the person's own token, page by page", async () => {
  const seen = [];
  const run = (id) => ({ id, name: "Run " + id, sport_type: "Run", start_date_local: "2026-11-20T07:00:00Z", moving_time: 1800, distance: 5000 });
  const { h, links } = setup({
    strava: {
      api: async (url, init, reply) => {
        const u = new URL(url);
        seen.push([u.pathname, u.searchParams.get("after"), u.searchParams.get("page"), init.headers.Authorization]);
        return reply(200, u.searchParams.get("page") === "1" ? Array.from({ length: 100 }, (_, i) => run(i + 1)) : [run(101)]);
      },
    },
  });
  links.set("ann", link());
  const r = await post(h, "ann-token", { action: "sync" });
  assert.equal(r.status, 200);
  assert.equal(r.body.workouts.length, 101);
  assert.equal(r.body.days, 30);
  assert.deepEqual(r.body.workouts[100], { id: "101", date: "2026-11-20", name: "Run", title: "Run 101", minutes: 30, km: 5, kj: 0 });
  assert.deepEqual(
    seen.map((s) => s.slice(0, 3)),
    [
      ["/api/v3/athlete/activities", String(Math.floor((NOW - 30 * 86400e3) / 1000)), "1"],
      ["/api/v3/athlete/activities", String(Math.floor((NOW - 30 * 86400e3) / 1000)), "2"],
    ],
  );
  assert.ok(seen.every((s) => s[3] === "Bearer ann-access"));
  assert.ok(!JSON.stringify(r.body).includes("ann-access"), "a token is never sent to the app");
  // someone who has not connected
  assert.deepEqual((await post(h, "bee-token", { action: "sync" })).body.error.code, "not_connected");
});

test("a token that has run out is refreshed first, and the newest refresh token is the one kept", async () => {
  const { h, links, calls } = setup();
  links.set("ann", link({ expires_at: NOW - 1000 }));
  assert.equal((await post(h, "ann-token", { action: "sync" })).status, 200);
  const sent = new URLSearchParams(tokenCalls(calls)[0].init.body);
  assert.deepEqual([sent.get("grant_type"), sent.get("refresh_token")], ["refresh_token", "ann-refresh"]);
  assert.deepEqual(links.get("ann"), {
    athlete_id: 9001,
    access_token: "access-1",
    refresh_token: "refresh-1",
    expires_at: NOW + 21600e3,
  });
  assert.equal(calls[1].init.headers.Authorization, "Bearer access-1");
});

test("Strava refusing the refresh means connect again, and the dead tokens are forgotten", async () => {
  const { h, links } = setup({ strava: { token: (p, reply) => reply(400, { message: "Bad Request" }) } });
  links.set("ann", link({ expires_at: NOW - 1000 }));
  const r = await post(h, "ann-token", { action: "sync" });
  assert.deepEqual([r.status, r.body.error.code], [409, "reconnect"]);
  assert.equal(links.has("ann"), false);
});

test("access withdrawn on Strava's side shows up as connect again; a busy Strava as try later", async () => {
  let status = 401;
  const { h, links } = setup({ strava: { api: (url, init, reply) => reply(status, { message: "x" }) } });
  links.set("ann", link());
  let r = await post(h, "ann-token", { action: "sync" });
  assert.deepEqual([r.status, r.body.error.code], [409, "reconnect"]);
  assert.equal(links.has("ann"), false);
  links.set("ann", link());
  status = 429;
  r = await post(h, "ann-token", { action: "sync" });
  assert.deepEqual([r.status, r.body.error.code], [429, "strava_busy"]);
  status = 500;
  r = await post(h, "ann-token", { action: "sync" });
  assert.deepEqual([r.status, r.body.error.code], [502, "strava_unreachable"]);
  assert.equal(links.has("ann"), true, "a bad day at Strava does not disconnect anyone");
});

test("disconnect withdraws the access at Strava and forgets the tokens, even if Strava does not answer", async () => {
  const { h, links, calls } = setup();
  links.set("ann", link());
  links.set("bee", link({ athlete_id: 9002, access_token: "bee-access" }));
  assert.deepEqual((await post(h, "ann-token", { action: "disconnect" })).body, { connected: false });
  assert.equal(new URLSearchParams(calls[0].init.body).get("token"), "ann-access");
  assert.equal(links.has("ann"), false);
  assert.equal(links.has("bee"), true);
  assert.deepEqual((await post(h, "ann-token", { action: "status" })).body, { connected: false });
  assert.deepEqual((await post(h, "bee-token", { action: "status" })).body, { connected: true });
  // Strava down: the older way of withdrawing is tried, and the tokens go all the same
  const down = setup({ strava: { revoke: (url, init, reply) => reply(500, {}) } });
  down.links.set("ann", link());
  assert.equal((await post(down.h, "ann-token", { action: "disconnect" })).status, 200);
  assert.deepEqual(down.calls.map((c) => c.url), [REVOKE_URL, DEAUTH_URL]);
  assert.equal(down.links.size, 0);
});

test("connecting sets up Strava's notices once, at an address only Strava is told", async () => {
  const made = [];
  let existing = [];
  const { h, calls } = setup({
    strava: {
      subs: async (url, init, reply) => {
        if (init.method === "POST") {
          const p = new URLSearchParams(init.body);
          made.push(Object.fromEntries(p));
          existing = [{ id: 7, callback_url: p.get("callback_url") }];
          return reply(201, { id: 7 });
        }
        if (init.method === "DELETE") {
          existing = [];
          return reply(204, null);
        }
        return reply(200, existing);
      },
    },
  });
  const connect = async () => {
    const state = new URL((await post(h, "ann-token", { action: "start" })).body.url).searchParams.get("state");
    return h.callback({ code: "c", state, scope: "activity:read_all" });
  };
  assert.equal((await connect()).location, APP + "#strava=ok");
  assert.equal(made.length, 1);
  assert.match(made[0].callback_url, new RegExp("^" + HERE + "/hook/[0-9a-f]{32}$"));
  assert.match(made[0].verify_token, /^[0-9a-f]{32}$/);
  assert.ok(!made[0].callback_url.includes(SECRET) && made[0].verify_token !== made[0].callback_url.slice(-32));
  // a second person connecting finds it already there
  await connect();
  assert.equal(made.length, 1);
  // one left pointing at an old address is replaced
  existing = [{ id: 3, callback_url: "https://old.example/hook" }];
  assert.equal(await h.ensureHook(), "made");
  assert.ok(calls.some((c) => c.init.method === "DELETE" && c.url.startsWith(API + "/push_subscriptions/3?")));
  assert.equal(made.length, 2);

  const key = made[0].callback_url.slice(-32);
  // Strava checking the address
  assert.deepEqual(await h.hookCheck({ key, challenge: "15f7d1a91c1f40f8a748fd134752feb3", verify: made[0].verify_token }), {
    status: 200,
    body: { "hub.challenge": "15f7d1a91c1f40f8a748fd134752feb3" },
  });
  assert.equal((await h.hookCheck({ key, challenge: "x", verify: "STRAVA" })).status, 403);
  assert.equal((await h.hookCheck({ key: "0".repeat(32), challenge: "x", verify: made[0].verify_token })).status, 403);
});

test("a notice that an athlete has withdrawn access forgets that athlete's tokens, and nobody else's", async () => {
  let key = "";
  const { h, links } = setup({
    strava: {
      subs: async (url, init, reply) => {
        if (init.method === "POST") key = new URLSearchParams(init.body).get("callback_url").slice(-32);
        return reply(200, []);
      },
    },
  });
  await h.ensureHook();
  links.set("ann", link());
  links.set("bee", link({ athlete_id: 9002 }));
  // a new activity: nothing is kept on the server, so nothing changes
  const activity = { aspect_type: "create", event_time: 1516126040, object_id: 1360128428, object_type: "activity", owner_id: 9001, subscription_id: 120475, updates: {} };
  assert.equal((await h.hookEvent({ key, body: activity })).status, 200);
  assert.equal(links.size, 2);
  // a notice sent to a guessed address does nothing
  const gone = { aspect_type: "update", event_time: 1516126040, object_id: 9001, object_type: "athlete", owner_id: 9001, subscription_id: 120475, updates: { authorized: "false" } };
  assert.equal((await h.hookEvent({ key: "f".repeat(32), body: gone })).status, 403);
  assert.equal(links.size, 2);
  assert.equal((await h.hookEvent({ key, body: gone })).status, 200);
  assert.deepEqual([...links.keys()], ["bee"]);
  const sync = await post(h, "ann-token", { action: "sync" });
  assert.equal(sync.body.error.code, "not_connected");
});
