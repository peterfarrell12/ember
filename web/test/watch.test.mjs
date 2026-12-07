// Unit tests for the app's side of Ember on Apple Watch: what the watch is told, and how what it sends
// back is laid into the session. Plain data in, plain data out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  WATCH_V,
  WATCH_MAX,
  WATCH_WATER,
  QUICK,
  watchDay,
  quickFresh,
  quickAction,
  watchItem,
  watchPayload,
  cleanEvents,
  applySet,
  applyRest,
  fromWatch,
  finishedAt,
  doneOnce,
  watchOn,
  watchPut,
  watchDrain,
} from '../src/app/watch.js';

const NOW = Date.UTC(2026, 11, 7, 12, 0);
const item = (extra = {}) => ({
  ex: 'squat',
  n: 'Back squat',
  reps: '5-8',
  rest: 120,
  ss: 0,
  tip: 'You hit 8 on every set last time, so go up to 82.5 kg.',
  hi: 8,
  u: 'reps',
  wt: true,
  sets: [
    { w: 82.5, r: '', done: 1 },
    { w: '82.5', r: '', done: 0 },
    { w: '', r: '', done: 0 },
  ],
  ...extra,
});

test('an exercise is given to the watch as plain numbers', () => {
  const it = watchItem(item());
  assert.equal(it.n, 'Back squat');
  assert.deepEqual(it.sets, [
    { w: 82.5, r: 0, done: true },
    { w: 82.5, r: 0, done: false },
    { w: 0, r: 0, done: false },
  ]);
  assert.equal(it.rest, 120);
  assert.equal(it.tip.startsWith('You hit 8'), true); // the suggestion keeps its reason
  assert.equal(watchItem({ ex: 'squat', sets: [] }), null);
  assert.equal(watchItem({ sets: [{}] }), null);
  assert.equal(watchItem(item({ sets: [{ w: 9999, r: -4 }] })).sets[0].w, 500);
});

test('signed out, the watch is told nothing', () => {
  const p = watchPayload(null, NOW);
  assert.deepEqual(p, { v: WATCH_V, at: NOW, on: false, plan: null, live: null, ended: null, day: null });
});

test('with no session under way the watch is given the one a tap on Start would begin', () => {
  const p = watchPayload({ on: true, plan: { name: 'Lower A', progId: 'p1', pd: 2, items: [item()] } }, NOW);
  assert.equal(p.on, true);
  assert.equal(p.live, null);
  assert.equal(p.plan.name, 'Lower A');
  assert.equal(p.plan.pd, 2);
  assert.equal(p.plan.items.length, 1);
  // a day with nothing in it is not a plan
  assert.equal(watchPayload({ on: true, plan: { name: 'Rest', progId: 'p1', pd: 0, items: [] } }, NOW).plan, null);
});

test('a session under way is sent in place of the plan, with its rest only while it is running', () => {
  const live = {
    start: NOW - 600000,
    name: 'Lower A',
    kind: 'train',
    progId: 'p1',
    pd: 2,
    items: [item()],
    timer: { end: NOW + 90000, total: 120, label: 'Rest' },
    ack: 7,
  };
  const p = watchPayload({ on: true, live, plan: { name: 'x', progId: 'p1', pd: 0, items: [item()] } }, NOW);
  assert.equal(p.plan, null);
  assert.equal(p.live.start, NOW - 600000);
  assert.equal(p.live.ack, 7);
  assert.deepEqual(p.live.timer, { end: NOW + 90000, total: 120, label: 'Rest' });
  assert.equal(
    watchPayload({ on: true, live: { ...live, timer: { end: NOW - 1, total: 120 } } }, NOW).live.timer,
    null,
  );
});

test('the watch is given no more than it can hold', () => {
  const many = Array.from({ length: 60 }, (_, i) =>
    item({ ex: 'e' + i, sets: Array.from({ length: 40 }, () => ({})) }),
  );
  const p = watchPayload({ on: true, plan: { name: 'Big', progId: 'p', pd: 0, items: many } }, NOW);
  assert.equal(p.plan.items.length, WATCH_MAX.items);
  assert.equal(p.plan.items[0].sets.length, WATCH_MAX.sets);
});

test('what the phone ended is said, so the watch can close its copy', () => {
  const p = watchPayload({ on: true, ended: { start: NOW - 5, kept: false } }, NOW);
  assert.deepEqual(p.ended, { start: NOW - 5, kept: false });
});

test('nothing but the session is in what the watch is told', () => {
  const p = watchPayload(
    /** @type {any} */ ({
      on: true,
      live: {
        start: NOW,
        name: 'A',
        kind: 'train',
        progId: '',
        pd: -1,
        items: [item({ strava: 1, whoop: 2 })],
        client: 'c1',
      },
      weight: 81,
      food: [],
      strava: [],
    }),
    NOW,
  );
  const json = JSON.stringify(p);
  for (const word of ['strava', 'whoop', 'weight', 'food', 'client', 'price']) assert.equal(json.includes(word), false);
});

test('events from the watch are checked and put in order', () => {
  const evs = cleanEvents([
    { k: 'set', n: 3, start: NOW, at: NOW + 3, i: 0, j: 1, w: 85, r: 7, done: true },
    { k: 'start', n: 1, start: NOW, at: NOW, progId: 'p1', pd: 2, name: 'Lower A' },
    { k: 'nonsense', n: 2, start: NOW },
    { k: 'set', n: 0, start: NOW },
    { k: 'set', n: 4, start: 0 },
    { k: 'set', n: 5, start: NOW, i: 99, j: 99, w: 5000, r: 5000, done: 1 },
    null,
  ]);
  assert.deepEqual(
    evs.map(e => e.n),
    [1, 3, 5],
  );
  assert.equal(evs[2].i, WATCH_MAX.items - 1);
  assert.equal(evs[2].w, 500);
  assert.equal(evs[2].r, 600);
  assert.deepEqual(cleanEvents('junk'), []);
});

test('a finished session with nothing in it, or that ends before it starts, is dropped', () => {
  const done = {
    k: 'done',
    n: 9,
    start: NOW,
    end: NOW + 3600000,
    name: 'Lower A',
    items: [{ ex: 'squat', sets: [[80, 8]] }],
  };
  assert.equal(cleanEvents([done]).length, 1);
  assert.equal(cleanEvents([{ ...done, items: [] }]).length, 0);
  assert.equal(cleanEvents([{ ...done, end: NOW - 1 }]).length, 0);
  // a heart rate that cannot be one is left out
  const hr = cleanEvents([{ ...done, hr: 12, hx: 400 }])[0];
  assert.equal(hr.hr, 0);
  assert.equal(cleanEvents([{ ...done, hr: 128, hx: 164 }])[0].hx, 164);
});

test('a set ticked on the watch is laid into the session the app holds', () => {
  const wk = {
    items: [
      {
        sets: [
          { w: 80, r: '', done: 0 },
          { w: 80, r: '', done: 0 },
        ],
      },
    ],
  };
  const [ev] = cleanEvents([{ k: 'set', n: 1, start: NOW, i: 0, j: 0, w: 82.5, r: 8, done: true }]);
  assert.equal(applySet(wk, ev), 'ticked');
  assert.deepEqual(wk.items[0].sets[0], { w: 82.5, r: 8, done: 1 });
  assert.equal(applySet(wk, { ...ev, done: false }), 'unticked');
  assert.equal(wk.items[0].sets[0].done, 0);
  // a set that is not there changes nothing
  assert.equal(applySet(wk, { ...ev, i: 4 }), '');
  assert.equal(applySet(null, ev), '');
  // nothing entered on the watch leaves what the phone had
  assert.equal(applySet(wk, { ...ev, j: 1, w: 0, r: 0, done: true }), 'ticked');
  assert.equal(wk.items[0].sets[1].w, 80);
});

test("a rest from the watch is the app's timer, and a skipped one is none", () => {
  assert.deepEqual(applyRest({ end: NOW + 60000, total: 90 }, NOW), { end: NOW + 60000, total: 90, label: 'Rest' });
  assert.equal(applyRest({ end: 0, total: 0 }, NOW), null);
  assert.equal(applyRest({ end: NOW - 1, total: 90 }, NOW), null);
});

test("a session finished on the watch becomes the app's own, every set done, unknown exercises left out", () => {
  const [ev] = cleanEvents([
    {
      k: 'done',
      n: 12,
      start: NOW,
      end: NOW + 52 * 60000,
      name: 'Lower A',
      kind: 'train',
      progId: 'p1',
      pd: 2,
      hurt: true,
      hr: 121,
      hx: 158,
      items: [
        {
          ex: 'squat',
          sets: [
            [82.5, 8],
            [82.5, 7],
          ],
        },
        { ex: 'made-up', sets: [[10, 10]] },
        { ex: 'plank', sets: [[0, 45]] },
      ],
    },
  ]);
  const wk = fromWatch(ev, id => id !== 'made-up');
  assert.equal(wk.start, NOW);
  assert.equal(wk.client, '');
  assert.equal(wk.hurt, 1);
  assert.deepEqual(
    wk.items.map(i => i.ex),
    ['squat', 'plank'],
  );
  assert.deepEqual(wk.items[0].sets[1], { w: 82.5, r: 7, done: 1 });
  assert.equal(wk.items[1].sets[0].w, ''); // no weight is no weight, not nought kilos
  assert.equal(
    fromWatch(ev, () => false),
    null,
  );
  const at = finishedAt(ev, ms => new Date(ms).toISOString().slice(0, 10));
  assert.deepEqual(at, { date: '2026-12-07', dur: 52, hr: 121, hx: 158 });
});

test('a session that ran past midnight is written on the day it ended, and never longer than four hours', () => {
  const start = Date.UTC(2026, 11, 7, 23, 40),
    ev = { start, end: start + 9 * 3600000, hr: 0, hx: 0 };
  assert.deepEqual(
    finishedAt(ev, ms => new Date(ms).toISOString().slice(0, 10)),
    { date: '2026-12-08', dur: 240 },
  );
});

test('one session is written once', () => {
  let r = doneOnce([], NOW);
  assert.equal(r.fresh, true);
  r = doneOnce(r.list, NOW);
  assert.equal(r.fresh, false);
  r = doneOnce(r.list, NOW + 1);
  assert.equal(r.fresh, true);
  assert.deepEqual(r.list, [NOW, NOW + 1]);
  let l = [];
  for (let i = 1; i <= 50; i++) l = doneOnce(l, i).list;
  assert.equal(l.length, 30);
  assert.equal(doneOnce(/** @type {any} */ (null), 5).fresh, true);
});

test('outside the iPhone app the bridge does nothing', async () => {
  assert.equal(watchOn(), false);
  assert.equal(await watchPut(watchPayload(null)), 'unavailable');
  assert.deepEqual(await watchDrain(), []);
});

const DAY = {
  d: '2026-12-07',
  eaten: 1260,
  target: 2400,
  streak: 12,
  kept: true,
  water: 500,
  waterT: 2000,
  habits: [
    { id: 'h1', t: 'Walk after lunch', k: 'tick', done: true },
    { id: 'h2', t: 'Veg', k: 'amt', done: false, v: 2, of: 5, step: 1, u: 'portions' },
    { id: 'h3', t: 'Weigh in', k: 'open', done: false },
  ],
  fast: { on: true, start: NOW - 36e5, goal: 16 },
  kg: 82.44,
  ack: 3,
  ackAt: NOW - 10,
};

test('the day the watch is told: water, the habits that can be ticked, the fast and the last weigh-in', () => {
  const p = watchPayload({ on: true, day: DAY }, NOW);
  assert.equal(p.day.water, 500);
  assert.equal(p.day.step, WATCH_WATER);
  assert.deepEqual(
    p.day.habits.map(h => h.id),
    ['h1', 'h2'],
    'a row that only opens Ember is not sent',
  );
  assert.deepEqual(p.day.habits[1], { id: 'h2', t: 'Veg', k: 'amt', done: false, v: 2, of: 5, step: 1, u: 'portions' });
  assert.deepEqual(p.day.fast, { on: true, start: NOW - 36e5, goal: 16 });
  assert.equal(p.day.kg, 82.44);
  // for the watch face: the two figures the phone's own widgets show
  assert.deepEqual([p.day.eaten, p.day.target, p.day.streak, p.day.kept], [1260, 2400, 12, true]);
  assert.equal(watchPayload({ on: true }, NOW).day, null);
  assert.equal(watchPayload(null, NOW).day, null, 'signed out, nothing of the day is sent');
  assert.equal(watchDay({ d: 'today' }), null);
  // nothing else of the day goes: no food by name, no figure of anyone else's
  assert.deepEqual(Object.keys(p.day).sort(), [
    'ack',
    'ackAt',
    'd',
    'eaten',
    'fast',
    'habits',
    'kept',
    'kg',
    'step',
    'streak',
    'target',
    'water',
    'waterT',
  ]);
});

test('what is logged on the wrist is checked, and becomes what a widget would have said', () => {
  const evs = cleanEvents([
    { k: 'water', n: 4, at: 40, d: '2026-12-07', ml: 250 },
    { k: 'water', n: 5, at: 50, d: '2026-12-07', ml: 0 },
    { k: 'water', n: 6, at: 60, d: 'x', ml: 250 },
    { k: 'tick', n: 2, at: 20, d: '2026-12-07', id: 'h1' },
    { k: 'tick', n: 7, at: 70, d: '2026-12-07' },
    { k: 'amt', n: 3, at: 30, d: '2026-12-07', id: 'h2', by: 1 },
    { k: 'weigh', n: 8, at: 80, d: '2026-12-07', kg: 82.46 },
    { k: 'weigh', n: 9, at: 90, d: '2026-12-07', kg: 8 },
    { k: 'fastStart', n: 10, at: 100 },
    { k: 'fastEnd', n: 11, at: 110 },
    { k: 'fastEnd', n: 12 },
  ]);
  assert.deepEqual(
    evs.map(e => e.k),
    ['tick', 'amt', 'water', 'weigh', 'fastStart', 'fastEnd'],
  );
  assert.equal(evs[3].kg, 82.5);
  assert.deepEqual(quickAction(evs[2]), { k: 'water', d: '2026-12-07', n: 250, at: 40 });
  assert.deepEqual(quickAction(evs[0]), { k: 'tick', d: '2026-12-07', id: 'h1', at: 20 });
  assert.deepEqual(quickAction(evs[1]), { k: 'amt', d: '2026-12-07', id: 'h2', by: 1, at: 30 });
  assert.deepEqual(quickAction(evs[4]), { k: 'fastStart', at: 100 });
  assert.equal(quickAction(evs[3]), null, 'a weigh-in is written by the app, not as a widget tap');
  for (const k of QUICK)
    assert.ok(
      evs.some(e => e.k === k),
      k,
    );
});

test('something logged on the wrist is taken once, even after the watch app is put on afresh', () => {
  assert.equal(quickFresh(null, { n: 1, at: 10 }), true);
  assert.equal(quickFresh({ n: 5, at: 50 }, { n: 5, at: 50 }), false);
  assert.equal(quickFresh({ n: 5, at: 50 }, { n: 4, at: 40 }), false);
  assert.equal(quickFresh({ n: 5, at: 50 }, { n: 6, at: 60 }), true);
  assert.equal(quickFresh({ n: 50, at: 50 }, { n: 1, at: 60 }), true, 'the numbering started again');
});

test('the Swift side knows the same version and the same shape', () => {
  const dir = new URL('../ios/App/EmberWatch/', import.meta.url);
  const models = fs.readFileSync(new URL('WatchModels.swift', dir), 'utf8');
  assert.match(models, new RegExp('static let version = ' + WATCH_V + '\\b'));
  // every field the watch is told is a field the Swift models decode
  const p = watchPayload(
    {
      on: true,
      live: {
        start: NOW,
        name: 'A',
        kind: 'train',
        progId: 'p',
        pd: 0,
        items: [item()],
        timer: { end: NOW + 5000, total: 60 },
        ack: 1,
      },
      ended: { start: 1, kept: true },
      day: DAY,
    },
    NOW,
  );
  const plan = watchPayload({ on: true, plan: { name: 'A', progId: 'p', pd: 0, items: [item()] } }, NOW);
  const keys = new Set();
  const walk = v => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        keys.add(k);
        walk(x);
      }
  };
  walk(p);
  walk(plan);
  for (const k of keys) assert.match(models, new RegExp('\\bvar ' + k + '\\b'), 'WatchModels.swift has no field ' + k);
  // and every kind of event the watch sends is one the app takes
  const link = fs.readFileSync(new URL('WatchStore.swift', dir), 'utf8');
  for (const k of link.matchAll(/"k": "(\w+)"/g))
    assert.equal(
      cleanEvents([
        {
          k: k[1],
          n: 1,
          start: 1,
          at: 5,
          end: 2,
          d: '2026-12-07',
          ml: 250,
          kg: 80,
          id: 'h',
          by: 1,
          items: [{ ex: 'a', sets: [[1, 1]] }],
        },
      ]).length,
      1,
      k[1],
    );
});

test('the watch app is not yet inside the iPhone app', () => {
  // The watch app joins the iPhone build only when the owner says (plan, decision 2). Until then the App
  // target neither depends on it nor embeds it, so the build pilot coaches install is unchanged.
  const pbx = fs.readFileSync(new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');
  assert.match(pbx, /EmberWatch/);
  assert.equal(/Embed Watch Content/.test(pbx), false);
  assert.equal(/EmberWatch\.app in /.test(pbx), false);
});

test('the complications ride inside the watch app only, and show no more than the glance holds', () => {
  const pbx = fs.readFileSync(new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');
  assert.match(pbx, /EmberWatchWidgets\.appex in Embed Foundation Extensions/);
  // the iPhone app's own list of extensions is the one with its widgets in it: the watch's are not there
  const phases = [...pbx.matchAll(/isa = PBXCopyFilesBuildPhase;[\s\S]*?files = \(([\s\S]*?)\);/g)].map(m => m[1]);
  const phone = phases.filter(f => /EmberWidgets\.appex/.test(f));
  assert.equal(phone.length, 1);
  assert.equal(/EmberWatch/.test(phone[0]), false);
  // the glance is the only thing the watch face reads: no food by name, no weight, no habit, no heart rate
  const dir = new URL('../ios/App/EmberWatch/', import.meta.url);
  const glance = fs.readFileSync(new URL('WatchGlance.swift', dir), 'utf8');
  const fields = [...glance.split('var left')[0].matchAll(/^ {4}var (\w+)/gm)].map(m => m[1]).sort();
  assert.deepEqual(fields, [
    'all',
    'd',
    'done',
    'eaten',
    'ex',
    'fastGoal',
    'fastOn',
    'fastStart',
    'kept',
    'live',
    'name',
    'on',
    'plan',
    'planCount',
    'restEnd',
    'set',
    'sets',
    'streak',
    'target',
    'water',
    'waterT',
  ]);
  // the Action button's intents are in the watch app itself, where Apple requires them
  const intents = fs.readFileSync(new URL('WatchIntents.swift', dir), 'utf8');
  assert.match(intents, /StartWorkoutIntent/);
  assert.equal(
    /WatchIntents\.swift in Sources/.test(pbx.split('EmberWatchWidgetsBundle.swift in Sources */,')[1].split(');')[0]),
    false,
  );
});
