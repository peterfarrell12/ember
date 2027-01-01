// Tests for the `mcp` server function (Ember as a connector): the protocol, old and new, and what each tool says.
// A stand-in for the database, with an invented diary. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../functions/mcp/handler.js";
import { addDays, runTool, spanOf, todayIn, toolList, toolNamed } from "../functions/mcp/tools.js";

const KEY = "a".repeat(64),
  NOW = Date.parse("2027-01-10T12:00:00Z"),
  NEW = "2026-07-28";
const DAYS = [
  { date: "2027-01-08", e: [{ n: "Egg", k: 2300, p: 150, c: 200, f: 80, fi: 20, m: "b", u: "2 eggs", src: "M" }], w: 2000, cf: [{ mg: 95 }], x: [], tk: {} },
  {
    date: "2027-01-10",
    e: [
      { n: "Porridge", b: "Flahavan's", k: 300.4, p: 10.26, c: 50, f: 6, fi: 5, m: "b", u: "1 bowl", src: "B" },
      { n: "Curry", k: 700, p: 40, c: 60, f: 30, m: "l", u: "1 plate", src: "AI" },
    ],
    w: 500,
    x: [
      { n: "SECRET run", k: 400, min: 40, src: "wh", hr: 150, sn: 12 },
      { n: "SECRET copy", k: 90, min: 30, src: "ah", via: "WHOOP" },
      { n: "Football", k: 500, min: 60, src: "m" },
      { n: "Upper body", k: 200, min: 50, src: "m", tr: "train" },
    ],
    tk: { t1: 1 },
  },
];
const PROFILE = {
  t: { k: 2400, p: 160, c: 270, f: 75, w: 3000 },
  goal: "lose",
  goalKg: 84,
  xp: 875,
  best: 4,
  wts: [{ d: "2026-12-01", kg: 90 }, { d: "2027-01-09", kg: 88.44 }],
  tasks: [{ id: "t1", t: "10 pages" }, { id: "protein", auto: "protein" }, { id: "steps", auto: "steps" }],
  habits: [{ id: "h1", n: "Stretch", days: [0, 2] }, { id: "h2", n: "SECRET sleep", auto: "sleep" }],
  hbd: { h1: ["2026-01-01", "2027-01-08"], h2: ["2027-01-08"] },
  hist: { "2027-01-07": { n: 0, z: 1 }, "2027-01-08": { n: 1 }, "2027-01-09": { n: 2 }, "2027-01-10": { n: 2 }, "2027-01-05": { n: 3, im: 1 } },
};
const SESS = [{ d: "2027-01-10", n: "Upper body", dur: 50, vol: 4200, sets: 16, prs: 1, kind: "train", rpe: 7 }];

function setup(profile = PROFILE) {
  const asked = [];
  const handle = createHandler({
    now: () => NOW,
    read: async (k, from, to) => {
      asked.push([from, to]);
      return k === KEY ? { profile, days: DAYS.filter((d) => d.date >= from && d.date <= to), sess: SESS } : null;
    },
  });
  const send = (m, headers = {}, key = KEY) =>
    handle({ key, body: typeof m === "string" ? m : JSON.stringify({ jsonrpc: "2.0", id: 1, ...m }), headers: new Headers(headers) });
  const call = async (name, args) => (await send({ method: "tools/call", params: { name, arguments: args } })).body.result;
  return { send, call, asked };
}
const modern = (method, params = {}) => [
  { method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": NEW, "io.modelcontextprotocol/clientCapabilities": {} } } },
  { "MCP-Protocol-Version": NEW, "Mcp-Method": method, ...(params.name ? { "Mcp-Name": params.name } : {}) },
];

test("a key nobody has is told nothing, whatever it asks", async () => {
  const { send, asked } = setup();
  for (const m of ["initialize", "tools/list", "nonsense", "tools/call"])
    for (const key of ["b".repeat(64), "", "abc"]) assert.deepEqual(await send({ method: m, params: { name: "get_day" } }, {}, key), { status: 404, body: null });
  const stray = await send({ method: "notifications/initialized", id: undefined }, {}, "b".repeat(64));
  assert.equal(stray.status, 404);
  assert.ok(asked.length > 0);
});

test("a client from before 2026-07-28 opens, lists and calls", async () => {
  const { send } = setup();
  const r = (await send({ method: "initialize", params: { protocolVersion: "2025-06-18" } })).body.result;
  assert.equal(r.protocolVersion, "2025-06-18");
  assert.equal(r.serverInfo.name, "ember");
  assert.equal((await send({ method: "initialize", params: { protocolVersion: "2031-01-01" } })).body.result.protocolVersion, "2025-11-25");
  assert.deepEqual(await send({ method: "notifications/initialized", id: undefined }), { status: 202, body: null });
  const list = (await send({ method: "tools/list" }, { "MCP-Protocol-Version": "2025-06-18" })).body.result;
  assert.equal(list.resultType, undefined);
  assert.equal(list.tools.length, 6);
  assert.deepEqual((await send({ method: "ping" })).body.result, {});
});

test("a 2026-07-28 client discovers, lists and calls with no handshake", async () => {
  const { send } = setup();
  const d = (await send(...modern("server/discover"))).body.result;
  assert.equal(d.supportedVersions[0], NEW);
  assert.equal(d.resultType, "complete");
  const l = (await send(...modern("tools/list"))).body.result;
  assert.equal(l.cacheScope, "private");
  assert.ok(l.ttlMs > 0);
  const c = (await send(...modern("tools/call", { name: "get_day", arguments: {} }))).body.result;
  assert.equal(c.structuredContent.kcal, 1000);
  assert.equal(c.resultType, "complete");
});

test("headers that do not match, and versions and methods Ember does not have, are refused as the protocol says", async () => {
  const { send } = setup();
  const [m, h] = modern("tools/call", { name: "get_day", arguments: {} });
  for (const bad of [{ ...h, "Mcp-Name": "get_weight" }, { ...h, "Mcp-Method": "tools/list" }, { ...h, "MCP-Protocol-Version": "2025-11-25" }]) {
    const r = await send(m, bad);
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, -32020);
  }
  assert.equal((await send(m, { ...h, "Mcp-Name": "=?base64?" + btoa("get_day") + "?=" })).status, 200);
  const v = await send({ method: "tools/list" }, { "MCP-Protocol-Version": "1999-01-01" });
  assert.deepEqual([v.status, v.body.error.code, v.body.error.data.requested], [400, -32022, "1999-01-01"]);
  const gone = await send(...modern("ping"));
  assert.deepEqual([gone.status, gone.body.error.code], [404, -32601]);
  assert.equal((await send("{")).body.error.code, -32700);
  assert.equal((await send("[]")).body.error.code, -32600);
});

test("every tool is marked read only", () => {
  for (const t of toolList()) assert.ok(t.annotations.readOnlyHint && !t.annotations.destructiveHint && t.inputSchema.additionalProperties === false, t.name);
});

test("the summary: today against target, the streak, the week and the latest weight", async () => {
  const { call } = setup();
  const s = (await call("get_summary", {})).structuredContent;
  assert.equal(s.today.kcal, 1000);
  assert.equal(s.today.kcal_left, 1400);
  assert.equal(s.today.protein_left_g, 110);
  assert.deepEqual(s.streak, { days: 4, longest: 4, logged_today: true, last_day_logged: "2027-01-10" }); // a freeze on the 7th holds it
  assert.deepEqual(s.level, { level: 4, xp: 875 });
  assert.deepEqual(s.last_7_days_average, { days_logged: 2, kcal: 1650, protein_g: 100, carbs_g: 155, fat_g: 58, days_on_calorie_target: 1 });
  assert.deepEqual(s.weight.latest, { date: "2027-01-09", kg: 88.4 });
  assert.deepEqual(s.to_dos, [{ task: "10 pages", done: true }, { task: "Hit your protein target", done: false }]);
});

test("a day lists its foods by meal and says which figures are estimates", async () => {
  const { call } = setup();
  const d = (await call("get_day", { date: "2027-01-10" })).structuredContent;
  assert.equal(d.meals.breakfast[0].brand, "Flahavan's");
  assert.equal(d.meals.breakfast[0].figures, undefined);
  assert.equal(d.meals.lunch[0].figures, "estimate");
  const none = (await call("get_day", { date: "2027-01-02" })).structuredContent;
  assert.equal(none.foods_logged, 0);
  assert.equal(none.on_calorie_target, null);
});

test("nothing WHOOP or a watch sent leaves Ember, by any tool", async () => {
  const { call } = setup();
  for (const t of toolList()) {
    const r = await call(t.name, {});
    assert.equal(r.isError, false, t.name);
    assert.doesNotMatch(r.content[0].text, /SECRET|"hr"|"sn"|steps|sleep/i, t.name);
  }
  const w = (await call("get_training", {})).structuredContent;
  assert.equal(w.whoop_sessions_left_out, 2);
  assert.deepEqual(w.other_exercise.map((x) => x.name), ["Football"]); // the session done in Ember is told once
  assert.equal(w.sessions[0].volume_kg, 4200);
});

test("habits list the days done inside the days asked for", async () => {
  const { call } = setup();
  const h = (await call("get_habits", {})).structuredContent.habits;
  assert.deepEqual(h, [{ habit: "Stretch", weekdays: ["Mon", "Wed"], days_done: ["2027-01-08"] }]);
});

test("a request that cannot be met says why in words", async () => {
  const { call, asked, send } = setup();
  for (const args of [{ from: "10/01/2027" }, { from: "2027-02-30" }, { from: "2027-01-09", to: "2027-01-01" }, { from: "2025-01-01" }, { user: "someone" }]) {
    asked.length = 0;
    const r = await call("get_nutrition", args);
    assert.equal(r.isError, true, JSON.stringify(args));
    assert.ok(asked.every(([a, b]) => a === b), "no diary is read for it beyond the key being checked");
  }
  assert.equal((await send({ method: "tools/call", params: { name: "delete_day" } })).body.error.code, -32602);
  const empty = setup(null);
  assert.equal((await empty.call("get_summary", {})).isError, true);
});

test("a fault is said without what it was", async () => {
  const handle = createHandler({ now: () => NOW, read: async () => { throw new Error("relation secret"); } });
  const log = console.error;
  console.error = () => {};
  const r = await handle({ key: KEY, body: '{"jsonrpc":"2.0","id":7,"method":"tools/list"}', headers: new Headers() });
  console.error = log;
  assert.equal(r.status, 500);
  assert.doesNotMatch(JSON.stringify(r.body), /secret/);
});

test("the day is the one in Ireland, and spans hold at 92 days", () => {
  assert.equal(todayIn(Date.parse("2027-06-30T23:30:00Z")), "2027-07-01");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.deepEqual(spanOf({}, "2027-01-10", 13), { from: "2026-12-28", to: "2027-01-10" });
  assert.ok(runTool && toolNamed("get_day"));
});
