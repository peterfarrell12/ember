// The `whoop` server function against a stand-in for WHOOP: the sign-in hand-off, keeping and refreshing
// tokens, and turning WHOOP's records into days and workouts. No network, no database.
import test from "node:test";
import assert from "node:assert/strict";
import {
  createHandler,
  whoopDays,
  whoopWorkouts,
  localDay,
  localTime,
  sportName,
  AUTH_URL,
  TOKEN_URL,
  API,
} from "../functions/whoop/handler.js";

const SECRET = "the-client-secret";
const APP = "https://ember.example/";
function setup({ whoop = {}, time = Date.parse("2026-12-01T10:00:00Z") } = {}) {
  const states = new Map(),
    links = new Map(),
    calls = [];
  let n = 0;
  const clock = { now: time };
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const h = createHandler({
    clientId: "the-client-id",
    clientSecret: SECRET,
    redirectUri: "https://project.example/functions/v1/whoop",
    appUrls: [APP, "http://localhost:8765/"],
    now: () => clock.now,
    random: () => "abcd" + String(1000 + n++),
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
    },
    fetch: async (url, init = {}) => {
      calls.push({ url, init });
      if (url === TOKEN_URL) {
        const p = new URLSearchParams(init.body);
        if (whoop.token) return whoop.token(p);
        return reply(200, {
          access_token: "access-" + calls.length,
          refresh_token: "refresh-" + calls.length,
          expires_in: 3600,
        });
      }
      if (whoop.api) return whoop.api(url, init, reply);
      return reply(200, { records: [], next_token: "" });
    },
  });
  return { h, states, links, calls, clock, reply };
}
const post = (h, token, body) => h.handle({ token, body });

test("nothing works without being signed in to Ember", async () => {
  const { h } = setup();
  for (const action of ["start", "sync", "status", "disconnect"])
    assert.equal((await post(h, "", { action })).status, 401);
  assert.equal((await post(h, "someone-else", { action: "sync" })).body.error.code, "session_expired");
});

test("start gives a link to WHOOP with an eight-character one-use state, and only ever returns to Ember", async () => {
  const { h, states } = setup();
  const r = await post(h, "ann-token", { action: "start", back: "https://evil.example/" });
  const u = new URL(r.body.url);
  assert.equal(u.origin + u.pathname, AUTH_URL);
  assert.equal(u.searchParams.get("response_type"), "code");
  assert.equal(u.searchParams.get("client_id"), "the-client-id");
  assert.equal(u.searchParams.get("redirect_uri"), "https://project.example/functions/v1/whoop");
  assert.match(u.searchParams.get("scope"), /offline/);
  assert.match(u.searchParams.get("scope"), /read:recovery.*read:cycles.*read:sleep.*read:workout/);
  const state = u.searchParams.get("state");
  assert.equal(state.length, 8, "WHOOP requires exactly eight characters");
  assert.deepEqual(states.get(state), { user_id: "ann", back: APP, at: Date.parse("2026-12-01T10:00:00Z") });
  assert.ok(!JSON.stringify(r.body).includes(SECRET), "the secret never leaves the server");
  // the phone app and a listed address are honoured
  await post(h, "ann-token", { action: "start", back: "app" });
  await post(h, "ann-token", { action: "start", back: "http://localhost:8765/" });
  assert.deepEqual([...states.values()].map((s) => s.back), [APP, "app", "http://localhost:8765/"]);
});

test("the redirect from WHOOP swaps the code for tokens for the person who started, once", async () => {
  const { h, states, links, calls } = setup();
  const state = new URL((await post(h, "ann-token", { action: "start" })).body.url).searchParams.get("state");
  const r = await h.callback({ code: "the-code", state });
  assert.deepEqual(r, { status: 302, location: APP + "#whoop=ok" });
  const sent = new URLSearchParams(calls[0].init.body);
  assert.equal(calls[0].url, TOKEN_URL);
  assert.deepEqual(
    [sent.get("grant_type"), sent.get("code"), sent.get("redirect_uri"), sent.get("client_id"), sent.get("client_secret")],
    ["authorization_code", "the-code", "https://project.example/functions/v1/whoop", "the-client-id", SECRET],
  );
  assert.equal(links.get("ann").access_token, "access-1");
  assert.equal(links.get("ann").refresh_token, "refresh-1");
  assert.equal(links.has("bee"), false);
  assert.equal(states.size, 0, "the state is used up");
  // the same redirect again does nothing
  assert.equal((await h.callback({ code: "the-code", state })).location, APP + "#whoop=failed");
  assert.equal(calls.length, 1);
});

test("a redirect with a made-up or stale state, or a refusal, connects nobody", async () => {
  const { h, links, calls, clock } = setup();
  assert.equal((await h.callback({ code: "x", state: "zzzzzzzz" })).location, APP + "#whoop=failed");
  const url = (await post(h, "ann-token", { action: "start", back: "app" })).body.url;
  const state = new URL(url).searchParams.get("state");
  assert.equal((await h.callback({ error: "access_denied", state })).location, "ie.ember.app://whoop?result=declined");
  const late = new URL((await post(h, "ann-token", { action: "start" })).body.url).searchParams.get("state");
  clock.now += 11 * 60 * 1000;
  assert.equal((await h.callback({ code: "x", state: late })).location, APP + "#whoop=failed");
  assert.equal(links.size, 0);
  assert.equal(calls.length, 0, "WHOOP was never asked for tokens");
});

test("days: a WHOOP day belongs to the morning the person woke, where they were", () => {
  assert.equal(localDay("2026-11-30T23:10:00.000Z", "+00:00", 8), "2026-12-01");
  assert.equal(localDay("2026-12-01T01:30:00.000Z", "+00:00", 8), "2026-12-01");
  assert.equal(localDay("2026-12-01T03:00:00.000Z", "-05:00"), "2026-11-30");
  const days = whoopDays({
    cycles: [
      { id: 11, start: "2026-11-30T23:10:00.000Z", timezone_offset: "+00:00", step_count: 9120, score_state: "SCORED", score: { strain: 12.34, kilojoule: 10460, average_heart_rate: 68.4, max_heart_rate: 171 } },
      { id: 10, start: "2026-11-29T22:50:00.000Z", timezone_offset: "+00:00", score_state: "PENDING_SCORE" },
    ],
    recoveries: [
      { cycle_id: 11, score_state: "SCORED", score: { recovery_score: 67, resting_heart_rate: 52, hrv_rmssd_milli: 71.6, spo2_percentage: 95.6875, skin_temp_celsius: 33.74 } },
      { cycle_id: 10, score_state: "SCORED", score: { user_calibrating: true, recovery_score: 20 } },
      { cycle_id: 99, score_state: "SCORED", score: { recovery_score: 80 } },
    ],
    sleeps: [
      { end: "2026-12-01T07:05:00.000Z", timezone_offset: "+00:00", nap: false, score_state: "SCORED", score: { stage_summary: { total_light_sleep_time_milli: 4 * 3600e3, total_slow_wave_sleep_time_milli: 1.5 * 3600e3, total_rem_sleep_time_milli: 1.75 * 3600e3, total_awake_time_milli: 3600e3 }, sleep_needed: { baseline_milli: 7.5 * 3600e3, need_from_sleep_debt_milli: 0.4 * 3600e3, need_from_recent_strain_milli: 0.2 * 3600e3, need_from_recent_nap_milli: -0.1 * 3600e3 }, respiratory_rate: 15.234, sleep_performance_percentage: 91, sleep_efficiency_percentage: 87.9 } },
      { end: "2026-12-01T15:00:00.000Z", timezone_offset: "+00:00", nap: true, score_state: "SCORED", score: { stage_summary: { total_light_sleep_time_milli: 3600e3 } } },
    ],
  });
  assert.deepEqual(days, [
    {
      date: "2026-12-01",
      steps: 9120,
      strain: 12.3,
      burnKcal: 2500,
      avgHr: 68,
      maxHr: 171,
      recovery: 67,
      restingHr: 52,
      hrvMs: 72,
      spo2: 96,
      skinTemp: 33.7,
      sleepHours: 7.3,
      stages: [240, 90, 105, 60],
      sleepNeed: 8,
      sleepPerf: 91,
      sleepEff: 88,
      respRate: 15.2,
    },
  ]);
  // an older strap, and a night WHOOP gave no extras for: only what is there is passed on
  assert.deepEqual(
    whoopDays({
      cycles: [{ id: 1, start: "2026-11-30T23:10:00.000Z", timezone_offset: "+00:00", score_state: "SCORED", score: { strain: 9 } }],
      recoveries: [{ cycle_id: 1, score_state: "SCORED", score: { recovery_score: 50 } }],
      sleeps: [{ end: "2026-12-01T07:00:00.000Z", timezone_offset: "+00:00", nap: false, score_state: "SCORED", score: { stage_summary: { total_light_sleep_time_milli: 6 * 3600e3 } } }],
    }),
    [{ date: "2026-12-01", strain: 9, recovery: 50, sleepHours: 6, stages: [360, 0, 0, 0] }],
  );
});

test("workouts: what it was, when, and WHOOP's own figures for it; an unscored one keeps its time", () => {
  assert.equal(sportName("functional-fitness"), "Functional fitness");
  assert.equal(sportName("weightlifting_msk"), "Weightlifting");
  assert.equal(sportName("Hiking/Rucking"), "Hiking");
  assert.equal(sportName("HIIT"), "HIIT");
  assert.equal(sportName("activity"), "Activity", "what WHOOP calls a session nobody has named yet");
  assert.equal(sportName(""), "Workout");
  assert.equal(localTime("2026-12-01T18:02:30.000Z", "+00:00"), "18:02");
  assert.equal(localTime("2026-12-01T03:05:00.000Z", "-05:00"), "22:05");
  assert.equal(localTime("nonsense", "+00:00"), "");
  assert.deepEqual(
    whoopWorkouts([
      {
        id: "1043f3d5-8d1b-4a2c-9c6e-000000000001",
        start: "2026-12-01T18:02:00.000Z",
        end: "2026-12-01T18:33:00.000Z",
        timezone_offset: "+00:00",
        sport_name: "running",
        score_state: "SCORED",
        score: {
          strain: 10.42,
          average_heart_rate: 148.2,
          max_heart_rate: 171,
          kilojoule: 1680,
          percent_recorded: 100,
          distance_meter: 5210,
          altitude_gain_meter: 46.6,
          altitude_change_meter: -0.8,
          zone_durations: { zone_zero_milli: 30000, zone_one_milli: 120000, zone_two_milli: 480000, zone_three_milli: 720000, zone_four_milli: 420000, zone_five_milli: 90000 },
        },
      },
      { id: "w2", start: "2026-12-01T07:00:00.000Z", end: "2026-12-01T07:45:00.000Z", timezone_offset: "+00:00", sport_name: "yoga", score_state: "PENDING_SCORE" },
      { id: "w3", start: "2026-12-01T12:00:00.000Z", end: "2026-12-01T12:50:00.000Z", timezone_offset: "+00:00", sport_name: "weightlifting", score_state: "SCORED", score: { strain: 6.1, average_heart_rate: 112, max_heart_rate: 150, kilojoule: 1213.4, distance_meter: 0, altitude_gain_meter: 0 } },
      { start: "2026-12-01T07:00:00.000Z", timezone_offset: "+00:00", sport_name: "broken" },
    ]),
    [
      { id: "1043f3d5-8d1b-4a2c-9c6e-000000000001", date: "2026-12-01", start: "18:02", name: "Running", minutes: 31, kcal: 402, km: 5.2, strain: 10.4, avgHr: 148, maxHr: 171, climbM: 47, zones: [1, 2, 8, 12, 7, 2] },
      { id: "w2", date: "2026-12-01", start: "07:00", name: "Yoga", minutes: 45, kcal: 0, km: 0 },
      { id: "w3", date: "2026-12-01", start: "12:00", name: "Weightlifting", minutes: 50, kcal: 290, km: 0, strain: 6.1, avgHr: 112, maxHr: 150 },
    ],
  );
});

test("sync reads four kinds of record with the person's own token, page by page, and returns days and workouts", async () => {
  const seen = [];
  const { h, links } = setup({
    whoop: {
      api: async (url, init, reply) => {
        seen.push([url.replace(API, "").split("?")[0], new URL(url).searchParams.get("nextToken"), init.headers.Authorization]);
        if (url.includes("/cycle?"))
          return new URL(url).searchParams.get("nextToken")
            ? reply(200, { records: [], next_token: "" })
            : reply(200, { records: [{ id: 1, start: "2026-11-30T23:00:00.000Z", timezone_offset: "+00:00", score_state: "SCORED", score: { strain: 9.9 } }], next_token: "page-2" });
        if (url.includes("/activity/workout"))
          return reply(200, { records: [{ start: "2026-12-01T08:00:00.000Z", end: "2026-12-01T08:30:00.000Z", timezone_offset: "+00:00", sport_name: "cycling", score_state: "SCORED", score: { kilojoule: 836.8 } }] });
        return reply(200, { records: [] });
      },
    },
  });
  links.set("ann", { access_token: "ann-access", refresh_token: "ann-refresh", expires_at: Date.parse("2026-12-01T11:00:00Z") });
  const r = await post(h, "ann-token", { action: "sync" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.days, [{ date: "2026-12-01", strain: 9.9 }]);
  assert.deepEqual(r.body.workouts, [{ id: "", date: "2026-12-01", start: "08:00", name: "Cycling", minutes: 30, kcal: 200, km: 0 }]);
  assert.deepEqual(seen.map((s) => s[0]), ["/cycle", "/cycle", "/recovery", "/activity/sleep", "/activity/workout"]);
  assert.equal(seen[1][1], "page-2");
  assert.ok(seen.every((s) => s[2] === "Bearer ann-access"));
  assert.ok(!JSON.stringify(r.body).includes("ann-access"), "a token is never sent to the app");
  // someone who has not connected
  assert.deepEqual((await post(h, "bee-token", { action: "sync" })).body.error.code, "not_connected");
});

test("a token that has run out is refreshed first, and WHOOP's new refresh token replaces the old one", async () => {
  const { h, links, calls } = setup();
  links.set("ann", { access_token: "old-access", refresh_token: "old-refresh", expires_at: Date.parse("2026-12-01T09:00:00Z") });
  assert.equal((await post(h, "ann-token", { action: "sync" })).status, 200);
  const sent = new URLSearchParams(calls[0].init.body);
  assert.deepEqual([calls[0].url, sent.get("grant_type"), sent.get("refresh_token"), sent.get("scope")], [TOKEN_URL, "refresh_token", "old-refresh", "offline"]);
  assert.equal(links.get("ann").refresh_token, "refresh-1");
  assert.equal(calls[1].init.headers.Authorization, "Bearer access-1");
});

test("when WHOOP no longer honours the connection it is forgotten and the app is told to connect again", async () => {
  const { h, links, reply } = setup({ whoop: { token: async () => ({ ok: false, status: 400, json: async () => ({}) }) } });
  links.set("ann", { access_token: "old", refresh_token: "revoked", expires_at: 0 });
  const r = await post(h, "ann-token", { action: "sync" });
  assert.deepEqual([r.status, r.body.error.code], [409, "reconnect"]);
  assert.equal(links.has("ann"), false);
  void reply;
});

test("WHOOP being busy or down is said plainly and nothing is lost", async () => {
  for (const [status, code, http] of [
    [429, "whoop_busy", 429],
    [500, "whoop_unreachable", 502],
  ]) {
    const { h, links } = setup({ whoop: { api: async (u, i, reply) => reply(status, {}) } });
    links.set("ann", { access_token: "a", refresh_token: "r", expires_at: Date.parse("2026-12-01T11:00:00Z") });
    const r = await post(h, "ann-token", { action: "sync" });
    assert.deepEqual([r.status, r.body.error.code], [http, code]);
    assert.equal(links.has("ann"), true);
  }
});

test("disconnect asks WHOOP to withdraw access and forgets the tokens; status says which it is", async () => {
  const hits = [];
  const { h, links } = setup({ whoop: { api: async (url, init, reply) => (hits.push([init.method || "GET", url.replace(API, "")]), reply(204, null)) } });
  links.set("ann", { access_token: "a", refresh_token: "r", expires_at: Date.parse("2026-12-01T11:00:00Z") });
  assert.deepEqual((await post(h, "ann-token", { action: "status" })).body, { connected: true });
  assert.deepEqual((await post(h, "ann-token", { action: "disconnect" })).body, { connected: false });
  assert.deepEqual(hits, [["DELETE", "/user/access"]]);
  assert.equal(links.has("ann"), false);
  assert.deepEqual((await post(h, "ann-token", { action: "status" })).body, { connected: false });
});

test("until the WHOOP app's keys are on the server, connecting says so instead of failing oddly", async () => {
  const h = createHandler({ clientId: "", clientSecret: "", redirectUri: "x", appUrls: [APP], whoIs: async () => ({ id: "ann" }), store: {}, fetch: async () => ({}) });
  const r = await h.handle({ token: "t", body: { action: "start" } });
  assert.deepEqual([r.status, r.body.error.code], [503, "not_set_up"]);
});
