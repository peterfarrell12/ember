// The automations: when each occasion comes, what a run does, and the rules that must hold.
//   cd supabase && npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  occasion,
  plan,
  isQuiet,
  localNow,
  fill,
  plusDays,
  wdOf,
  weekOf,
  KINDS,
  ACTS,
  SETS,
  START_TEXT,
} from "../functions/_shared/automations.js";
import { createHandler } from "../functions/automations/handler.js";

const TODAY = "2026-12-09"; // a Wednesday
const ctx = (over = {}) => ({
  link: {
    id: "L1",
    status: "active",
    accepted_at: "2026-11-01T10:00:00Z",
    share: { food: true, training: true, weight: true },
    ...(over.link || {}),
  },
  st: { upd: TODAY, streak: 2, logged7: 6, ...(over.st || {}) },
  wts: over.wts || [{ d: "2026-12-08" }],
  assign: over.assign || {},
  cks: over.cks || [],
  lastPhoto: over.lastPhoto || "",
  today: over.today || TODAY,
});
const ck = {
  checkin: {
    form: { title: "Weekly", qs: [{ q: "How was it?" }] },
    wd: 4,
    every: 1,
  },
}; // ready on Fridays

test("the days of the week count from Monday, as the app counts them", () => {
  assert.equal(wdOf("2026-12-07"), 0);
  assert.equal(wdOf(TODAY), 2);
  assert.equal(weekOf(TODAY), "2026-12-07");
  assert.equal(plusDays("2026-12-31", 1), "2027-01-01");
});

test("a new client: on the day of the rule, once, with a few days to catch it", () => {
  const c = ctx({ link: { accepted_at: "2026-12-09T08:00:00Z" } });
  assert.equal(occasion({ kind: "joined", n: 0 }, c), "j0");
  assert.equal(occasion({ kind: "joined", n: 3 }, c), "");
  assert.equal(
    occasion({ kind: "joined", n: 3 }, { ...c, today: "2026-12-12" }),
    "j3",
  );
  assert.equal(
    occasion({ kind: "joined", n: 0 }, { ...c, today: "2026-12-20" }),
    "",
  );
  assert.equal(
    occasion({ kind: "joined", n: 0 }, ctx({ link: { accepted_at: null } })),
    "",
  );
});

test("gone quiet: the occasion is the day they were last seen, so it comes once for each silence", () => {
  assert.equal(
    occasion({ kind: "quiet", n: 3 }, ctx({ st: { upd: "2026-12-05" } })),
    "q2026-12-05",
  );
  assert.equal(
    occasion({ kind: "quiet", n: 3 }, ctx({ st: { upd: "2026-12-08" } })),
    "",
  );
  // not for someone who only just joined
  assert.equal(
    occasion(
      { kind: "quiet", n: 3 },
      ctx({
        st: { upd: "2026-12-05" },
        link: { accepted_at: "2026-12-08T00:00:00Z" },
      }),
    ),
    "",
  );
});

test("check-in tomorrow: the day before it is ready, and only when one is due", () => {
  const thu = "2026-12-10";
  assert.equal(
    occasion({ kind: "due" }, ctx({ today: thu, assign: ck })),
    "d2026-12-07",
  );
  assert.equal(
    occasion({ kind: "due" }, ctx({ today: TODAY, assign: ck })),
    "",
  );
  // already sent this week's
  assert.equal(
    occasion(
      { kind: "due" },
      ctx({
        today: thu,
        assign: ck,
        cks: [
          {
            id: "k",
            kind: "checkin",
            week: "2026-12-07",
            created_at: "2026-12-08T09:00:00Z",
          },
        ],
      }),
    ),
    "",
  );
  // no check-in set: nothing
  assert.equal(occasion({ kind: "due" }, ctx({ today: thu })), "");
  // a fortnightly check-in sent last week is not due this week
  const fort = { checkin: { ...ck.checkin, every: 2 } };
  assert.equal(
    occasion(
      { kind: "due" },
      ctx({
        today: thu,
        assign: fort,
        cks: [
          {
            id: "k",
            kind: "checkin",
            week: "2026-11-30",
            created_at: "2026-12-04T09:00:00Z",
          },
        ],
      }),
    ),
    "",
  );
  // a Monday check-in: the day before is the Sunday of the week before
  const mon = { checkin: { ...ck.checkin, wd: 0 } };
  assert.equal(
    occasion({ kind: "due" }, ctx({ today: "2026-12-13", assign: mon })),
    "d2026-12-14",
  );
});

test("check-in late stands down for a check-in that sends itself and reminds by itself", () => {
  const mon = { ...ck.checkin, wd: 0 };
  const both = {
    checkin: { ...mon, auto: { on: true }, late: { on: true, n: 2 } },
  };
  assert.equal(occasion({ kind: "late" }, ctx({ assign: both })), "");
  // sent by the server but with no reminder of its own: the rule still applies
  const noLate = {
    checkin: { ...mon, auto: { on: true }, late: { on: false } },
  };
  assert.equal(
    occasion({ kind: "late" }, ctx({ assign: noLate })),
    "w2026-12-07",
  );
});

test("the hour where a client is: Dublin until their app has saved a time zone", () => {
  const noon = Date.UTC(2026, 6, 1, 12);
  assert.deepEqual(localNow(noon, null), localNow(noon, "Europe/Dublin"));
  assert.deepEqual(localNow(noon, undefined), localNow(noon, "Europe/Dublin"));
  assert.notEqual(localNow(noon, "Asia/Tokyo").hour, localNow(noon, null).hour);
});

test("check-in late: two days after it was ready, never in their first week", () => {
  const mon = { checkin: { ...ck.checkin, wd: 0 } };
  assert.equal(occasion({ kind: "late" }, ctx({ assign: mon })), "w2026-12-07"); // Wednesday, two days after Monday
  assert.equal(
    occasion({ kind: "late" }, ctx({ assign: mon, today: "2026-12-08" })),
    "",
  );
  assert.equal(
    occasion(
      { kind: "late" },
      ctx({ assign: mon, link: { accepted_at: "2026-12-06T00:00:00Z" } }),
    ),
    "",
  );
  assert.equal(
    occasion(
      { kind: "late" },
      ctx({
        assign: mon,
        cks: [
          {
            id: "k",
            kind: "checkin",
            week: "2026-12-07",
            created_at: "2026-12-07T09:00:00Z",
          },
        ],
      }),
    ),
    "",
  );
});

test("check-in answered: the newest one the coach has not replied to, within three days", () => {
  const cks = [
    {
      id: "old",
      kind: "checkin",
      week: "2026-11-30",
      created_at: "2026-12-01T09:00:00Z",
      feedback_at: null,
    },
    {
      id: "new",
      kind: "checkin",
      week: "2026-12-07",
      created_at: "2026-12-08T09:00:00Z",
      feedback_at: null,
    },
  ];
  assert.equal(occasion({ kind: "answered" }, ctx({ cks })), "anew");
  assert.equal(
    occasion(
      { kind: "answered" },
      ctx({ cks: [{ ...cks[1], feedback_at: "2026-12-08T12:00:00Z" }] }),
    ),
    "",
  );
  // a consultation is not a check-in
  assert.equal(
    occasion(
      { kind: "answered" },
      ctx({ cks: [{ ...cks[1], kind: "consult" }] }),
    ),
    "",
  );
});

test("a streak: at each mark, and again if it is built up again later", () => {
  const a = occasion({ kind: "streak" }, ctx({ st: { streak: 7 } }));
  assert.match(a, /^s7:/);
  assert.equal(occasion({ kind: "streak" }, ctx({ st: { streak: 8 } })), "");
  assert.notEqual(
    occasion(
      { kind: "streak" },
      ctx({ st: { streak: 7 }, today: "2027-01-20" }),
    ),
    a,
  );
});

test("programme and phase ending", () => {
  assert.equal(
    occasion(
      { kind: "progend" },
      ctx({ st: { progN: "Strength", progWk: 8, progWeeks: 8 } }),
    ),
    "pStrength",
  );
  assert.equal(
    occasion(
      { kind: "progend" },
      ctx({ st: { progN: "Strength", progWk: 6, progWeeks: 8 } }),
    ),
    "",
  );
  // training not shared: never seen
  assert.equal(
    occasion(
      { kind: "progend" },
      ctx({ st: { progN: "S", progWk: 8, progWeeks: 8 }, link: { share: {} } }),
    ),
    "",
  );
  const phases = {
    start: "2026-11-23",
    list: [
      { n: "Build", w: 3 },
      { n: "Cut", w: 4 },
    ],
  }; // Build ends 13 Dec
  assert.equal(
    occasion({ kind: "phaseend" }, ctx({ assign: { phases } })),
    "e2026-12-13",
  );
  assert.equal(
    occasion(
      { kind: "phaseend" },
      ctx({ assign: { phases }, today: "2026-11-25" }),
    ),
    "",
  );
});

test("no progress photos: after the weeks set, then again every so many weeks, never more often", () => {
  const r = { kind: "nophoto", n: 4 };
  assert.equal(occasion(r, ctx({ lastPhoto: "2026-11-20" })), "");
  assert.equal(occasion(r, ctx({ lastPhoto: "2026-11-01" })), "f2026-11-01:0");
  assert.equal(
    occasion(r, ctx({ lastPhoto: "2026-11-01", today: "2026-12-20" })),
    "f2026-11-01:0",
  );
  assert.equal(
    occasion(r, ctx({ lastPhoto: "2026-11-01", today: "2027-01-05" })),
    "f2026-11-01:1",
  );
  // none ever: counted from the day they joined
  assert.equal(occasion(r, ctx()), "f2026-11-01:0");
});

test("no weigh-in, only where weight is shared", () => {
  const r = { kind: "noweigh", n: 7 };
  assert.equal(
    occasion(r, ctx({ wts: [{ d: "2026-11-30" }] })),
    "k2026-11-30:0",
  );
  assert.equal(occasion(r, ctx({ wts: [{ d: "2026-12-05" }] })), "");
  assert.equal(
    occasion(
      r,
      ctx({ wts: [{ d: "2026-11-30" }], link: { share: { food: true } } }),
    ),
    "",
  );
});

test("logging dropped, only where food is shared", () => {
  const r = { kind: "logdrop", n: 4 };
  assert.equal(occasion(r, ctx({ st: { logged7: 2 } })), "l2026-12-07");
  assert.equal(occasion(r, ctx({ st: { logged7: 5 } })), "");
  assert.equal(
    occasion(r, ctx({ st: { logged7: 2 }, link: { share: {} } })),
    "",
  );
});

test("every kind and act has words, and every starter set uses only real kinds and acts", () => {
  for (const k of Object.keys(KINDS)) assert.ok(START_TEXT[k], k);
  for (const s of Object.values(SETS))
    for (const r of s.rules) {
      assert.ok(KINDS[r.kind], r.kind);
      assert.ok(ACTS[r.act], r.act);
    }
  assert.equal(
    fill("Hi {name}, well done {NAME}", "Aoife Byrne"),
    "Hi Aoife, well done Aoife",
  );
  assert.equal(fill("Hi {name}", ""), "Hi there");
});

test("plan: the coach's own words may go by themselves; Ember AI's always wait", () => {
  const rules = [
    {
      id: "r1",
      kind: "quiet",
      n: 3,
      act: "msg",
      body: "Hi {name}",
      enabled: true,
      ask: false,
    },
    {
      id: "r2",
      kind: "quiet",
      n: 3,
      act: "msg",
      body: "Hi {name}",
      enabled: true,
      ask: true,
    },
    {
      id: "r3",
      kind: "quiet",
      n: 3,
      act: "draft",
      body: "",
      enabled: true,
      ask: false,
    },
    {
      id: "r4",
      kind: "quiet",
      n: 3,
      act: "msg",
      body: "Off",
      enabled: false,
      ask: false,
    },
  ];
  const clients = [
    { ...ctx({ st: { upd: "2026-12-01" } }), name: "Aoife Byrne" },
  ];
  const rows = plan({ rules, clients, done: new Set() });
  assert.deepEqual(
    rows.map((r) => [r.rule_id, r.state, r.body]),
    [
      ["r1", "queued", "Hi Aoife"],
      ["r2", "pending", "Hi Aoife"],
      ["r3", "drafting", ""],
    ],
  );
  // what was already done is not done again
  assert.equal(
    plan({ rules, clients, done: new Set(["r1:L1:q2026-12-01"]) }).length,
    2,
  );
  // paused, turned off for a client, or the link not active: nothing
  assert.equal(
    plan({ rules, clients, done: new Set(), paused: true }).length,
    0,
  );
  assert.equal(
    plan({ rules, clients, done: new Set(), off: ["L1"] }).length,
    0,
  );
  assert.equal(
    plan({
      rules,
      clients: [
        { ...clients[0], link: { ...clients[0].link, status: "paused" } },
      ],
      done: new Set(),
    }).length,
    0,
  );
});

test("quiet hours run over midnight, and the hour is the client’s own", () => {
  assert.equal(isQuiet(22), true);
  assert.equal(isQuiet(7), true);
  assert.equal(isQuiet(8), false);
  assert.equal(isQuiet(20), false);
  assert.equal(isQuiet(13, 12, 14), true);
  assert.equal(isQuiet(13, 9, 9), false);
  const t = Date.UTC(2026, 11, 9, 23, 30); // 23:30 in Dublin, 10:30 next day in Sydney
  assert.deepEqual(localNow(t, "Europe/Dublin"), {
    day: "2026-12-09",
    hour: 23,
  });
  assert.deepEqual(localNow(t, "Australia/Sydney"), {
    day: "2026-12-10",
    hour: 10,
  });
  assert.deepEqual(localNow(t, "Not/AZone"), { day: "2026-12-09", hour: 23 });
});

/* ---------- the server function, with stand-ins for the database ---------- */
function fakeDb(over = {}) {
  const calls = { added: [], auto: [], failed: [] };
  const db = {
    calls,
    cronOk: async (s) => s === "right-secret",
    whoIs: async (t) => (t === "coach-token" ? { id: "C1" } : null),
    touch: async () => true,
    load: async () => ({
      coaches: [
        {
          id: "C1",
          paused: false,
          off: [],
          rules: [
            {
              id: "r1",
              kind: "quiet",
              n: 3,
              act: "msg",
              body: "Hi {name}",
              enabled: true,
              ask: false,
            },
            {
              id: "r2",
              kind: "streak",
              act: "msg",
              body: "Well done {name}",
              enabled: true,
              ask: true,
            },
          ],
        },
      ],
      clients: {
        C1: [
          {
            ...ctx({
              st: { upd: "2026-12-01", streak: 7 },
              link: { tz: "Europe/Dublin", quiet_from: 21, quiet_to: 8 },
            }),
            name: "Aoife Byrne",
          },
        ],
      },
      done: new Set(),
      open: [],
    }),
    addRuns: async (rows) => {
      calls.added.push(...rows);
      return rows.map((r, i) => ({
        id: i + 1,
        link_id: r.link_id,
        coach_id: r.coach_id,
        state: r.state,
      }));
    },
    auto: async (id) => {
      calls.auto.push(id);
      return "sent";
    },
    fail: async (id) => calls.failed.push(id),
    ...over,
  };
  return db;
}
const at =
  (hourUtc, day = 9) =>
  () =>
    Date.UTC(2026, 11, day, hourUtc, 0);

test("the schedule needs its secret; a coach needs to be signed in", async () => {
  const db = fakeDb();
  const h = createHandler({ db, now: at(12) });
  assert.equal((await h.handle({ cron: "wrong" })).status, 401);
  assert.equal((await h.handle({ token: "nobody" })).status, 401);
  assert.equal((await h.handle({ cron: "right-secret" })).status, 200);
});

test("a run writes each new occasion and sends only what does not ask first", async () => {
  const db = fakeDb();
  const r = await createHandler({ db, now: at(12) }).handle({
    token: "coach-token",
  });
  assert.equal(r.status, 200);
  assert.deepEqual(
    db.calls.added.map((x) => [x.rule_id, x.state, x.coach_id, x.body]),
    [
      ["r1", "queued", "C1", "Hi Aoife"],
      ["r2", "pending", "C1", "Well done Aoife"],
    ],
  );
  assert.deepEqual(db.calls.auto, [1]);
  assert.deepEqual(r.body, { made: 2, sent: 1, muted: 0, held: 0, failed: 0 });
});

test("in the client's quiet hours nothing automatic goes; it waits for their morning", async () => {
  const db = fakeDb();
  const r = await createHandler({ db, now: at(22) }).run(null);
  assert.equal(db.calls.auto.length, 0);
  assert.equal(r.held, 1);
});

test("a coach asking twice in a minute gets no second run", async () => {
  const db = fakeDb({ touch: async () => false });
  const r = await createHandler({ db, now: at(12) }).handle({
    token: "coach-token",
  });
  assert.deepEqual(r.body, { recent: true });
  assert.equal(db.calls.added.length, 0);
});

test("one that fails is marked failed and the rest still go", async () => {
  const db = fakeDb({
    auto: async (id) => {
      if (id === 1) throw new Error("boom");
      return "sent";
    },
    load: async () => ({
      ...(await fakeDb().load()),
      open: [{ id: 9, link_id: "L1", coach_id: "C1" }],
    }),
  });
  const r = await createHandler({ db, now: at(12) }).run(null);
  assert.deepEqual(db.calls.failed, [1]);
  assert.equal(r.failed, 1);
  assert.equal(r.sent, 1);
});

test("a birthday: from the consultation's date of birth, on the day, once a year; 29 February on the 28th", () => {
  assert.equal(occasion({ kind: "birthday" }, ctx()), "");
  assert.equal(
    occasion({ kind: "birthday" }, { ...ctx(), dob: "1990-12-09" }),
    "b2026",
  );
  assert.equal(
    occasion({ kind: "birthday" }, { ...ctx(), dob: "1990-12-10" }),
    "",
  );
  assert.equal(
    occasion(
      { kind: "birthday" },
      { ...ctx({ today: "2027-02-28" }), dob: "1992-02-29" },
    ),
    "b2027",
  );
  assert.equal(
    occasion(
      { kind: "birthday" },
      { ...ctx({ today: "2028-02-28" }), dob: "1992-02-29" },
    ),
    "",
  );
  assert.equal(
    occasion(
      { kind: "birthday" },
      { ...ctx({ today: "2028-02-29" }), dob: "1992-02-29" },
    ),
    "b2028",
  );
  assert.equal(
    occasion({ kind: "birthday" }, { ...ctx(), dob: "not a date" }),
    "",
  );
});

test("first meal logged: once, in their first fortnight, only where they share food", () => {
  const fresh = { link: { accepted_at: "2026-12-07T10:00:00Z" } };
  assert.equal(
    occasion({ kind: "firstmeal" }, ctx({ ...fresh, st: { logged7: 1 } })),
    "m1",
  );
  assert.equal(
    occasion({ kind: "firstmeal" }, ctx({ ...fresh, st: { logged7: 0 } })),
    "",
  );
  assert.equal(
    occasion({ kind: "firstmeal" }, ctx({ st: { logged7: 5 } })),
    "",
  ); // a client of five weeks
  assert.equal(
    occasion(
      { kind: "firstmeal" },
      ctx({
        link: { ...fresh.link, share: { training: true } },
        st: { logged7: 1 },
      }),
    ),
    "",
  );
});

test("a personal best: within two days of the session, once for each day, only where they share training", () => {
  assert.equal(
    occasion({ kind: "pb" }, ctx({ st: { prD: "2026-12-08", prN: 2 } })),
    "r2026-12-08",
  );
  assert.equal(
    occasion({ kind: "pb" }, ctx({ st: { prD: "2026-12-01", prN: 1 } })),
    "",
  );
  assert.equal(occasion({ kind: "pb" }, ctx({ st: {} })), "");
  assert.equal(
    occasion(
      { kind: "pb" },
      ctx({
        link: { share: { food: true } },
        st: { prD: "2026-12-08", prN: 1 },
      }),
    ),
    "",
  );
});

test("Remind me: the coach's own note, always waiting for them, and never Ember AI's", () => {
  assert.equal(ACTS.coach.alwaysAsk, true);
  const rows = plan({
    rules: [
      {
        id: "R",
        kind: "joined",
        n: 0,
        act: "coach",
        body: "Call {name}.",
        enabled: true,
        ask: false,
      },
    ],
    clients: [
      {
        ...ctx({ link: { accepted_at: TODAY + "T09:00:00Z" } }),
        name: "Aoife Byrne",
      },
    ],
    done: new Set(),
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, "pending");
  assert.equal(rows[0].body, "Call Aoife.");
  for (const r of SETS.moments.rules)
    assert.ok(KINDS[r.kind] && ACTS[r.act], r.kind + " " + r.act);
  for (const k of ["birthday", "firstmeal", "pb"]) assert.ok(START_TEXT[k]);
});

test("a client on a break the coach set: no rule acts on them, the coach's own reminder still comes", () => {
  const brk = { from: "2026-12-07", to: "2026-12-20" };
  const quiet = ctx({ st: { upd: "2026-12-01" }, assign: { brk } });
  assert.equal(occasion({ kind: "quiet", n: 3, act: "msg" }, quiet), "");
  const after = ctx({
    st: { upd: "2026-12-01" },
    assign: { brk: { from: "2026-12-01", to: "2026-12-05" } },
  });
  assert.notEqual(occasion({ kind: "quiet", n: 3, act: "msg" }, after), "");
  // a break taken back is sent as empty dates
  const gone = ctx({
    st: { upd: "2026-12-01" },
    assign: { brk: { from: "", to: "" } },
  });
  assert.notEqual(occasion({ kind: "quiet", n: 3, act: "msg" }, gone), "");
  const birthday = ctx({ assign: { brk } });
  assert.equal(
    occasion(
      { kind: "joined", n: 0, act: "coach" },
      {
        ...birthday,
        link: { ...birthday.link, accepted_at: "2026-12-09T08:00:00Z" },
      },
    ),
    "j0",
  );
});
