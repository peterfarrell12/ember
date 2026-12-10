// To-dos linked to a figure Ember holds: which figure, when it is met, how it is said, and the Daily targets
// sheet's rows. The rules are in src/app/links.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LINKS,
  linkOf,
  cleanTarget,
  targetOf,
  linkDone,
  linkProgress,
  targetText,
  linkName,
  linkSays,
  fromName,
  dayFacts,
  whoopHeld,
  TARGET_ROWS,
  targetsNow,
  targetsMerge,
} from '../src/app/links.js';
import { cleanHabit, isDue } from '../src/app/habits.js';

const T = '2026-12-07',
  Y = '2026-12-06';
const h = (auto, v, more = {}) => ({ id: 'x', n: 'x', auto, ...(v ? { v } : {}), ...more });

test('eleven links, each with a name, and a target only where a number makes sense', () => {
  assert.equal(LINKS.length, 11);
  assert.equal(new Set(LINKS.map(l => l.k)).size, 11);
  for (const l of LINKS) {
    assert.ok(l.label && l.say && l.area, l.k);
    assert.ok(linkName(l.k, l.def), l.k + ' has a name');
    if (l.max) assert.ok(l.min > 0 || l.k === 'protein', l.k);
  }
  assert.equal(linkOf('nothing'), null);
  for (const k of TARGET_ROWS) assert.ok(linkOf(k), k);
});

test('a target is cut to its link: a range, half hours for sleep, nothing for a link with no number', () => {
  assert.equal(cleanTarget('steps', '10,000'), 10000);
  assert.equal(cleanTarget('steps', 9e9), 60000);
  assert.equal(cleanTarget('steps', 0), 8000);
  assert.equal(cleanTarget('water', 100), 250);
  assert.equal(cleanTarget('sleep', 7.4), 7.5);
  assert.equal(cleanTarget('sleep', 99), 12);
  assert.equal(cleanTarget('weigh', 5), 0);
  assert.equal(cleanTarget('protein', 0), 0);
  assert.equal(cleanTarget('protein', 132.4), 132);
});

test('a link is met when the figure reaches the target, and not a step before', () => {
  assert.equal(linkDone(h('steps', 8000), { st: 7999 }), false);
  assert.equal(linkDone(h('steps', 8000), { st: 8000 }), true);
  assert.equal(linkDone(h('steps'), { st: 8000 }), true, 'the usual target when none is set');
  assert.equal(linkDone(h('water', 2500), { w: 2000 }), false);
  assert.equal(linkDone(h('water', 2500), { w: 2500 }), true);
  assert.equal(linkDone(h('move', 30), { xm: 29 }), false);
  assert.equal(linkDone(h('move', 30), { xm: 45 }), true);
  assert.equal(linkDone(h('sleep', 7.5), { sl: 7.4 }), false);
  assert.equal(linkDone(h('sleep', 7.5), { sl: 7.5 }), true);
  assert.equal(linkDone(h('fibre', 30), { fi: 31 }), true);
  assert.equal(linkDone(h('train'), { xn: 0 }), false);
  assert.equal(linkDone(h('train'), { xn: 1 }), true);
  assert.equal(linkDone(h('log'), { m3: true }), true);
  assert.equal(linkDone(h('weigh'), { weighed: true }), true);
  assert.equal(linkDone(h('ready'), { ready: true }), true);
  assert.equal(linkDone(h('ready'), {}), false);
  assert.equal(linkDone(h('photo'), { weighed: true, st: 1e5 }), false, 'a photo is ticked when it is saved');
  assert.equal(linkDone({ id: 'x', n: 'x' }, { st: 1e5 }), false, 'a habit with no link is never met here');
});

test("protein works to the person's own target unless a number is set", () => {
  assert.equal(targetOf(h('protein'), { tp: 155 }), 155);
  assert.equal(targetOf(h('protein', 120), { tp: 155 }), 120);
  assert.equal(linkDone(h('protein'), { p: 154, tp: 155 }), false);
  assert.equal(linkDone(h('protein'), { p: 155, tp: 155 }), true);
  assert.equal(linkDone(h('protein', 120), { p: 121, tp: 155 }), true);
  assert.equal(linkDone(h('protein'), { p: 300, tp: 0 }), false, 'no target, nothing to reach');
  assert.equal(linkProgress(h('protein'), { p: 10, tp: 0 }), null);
});

test('progress is shown in the unit people read: litres, steps, minutes, hours, grams', () => {
  assert.deepEqual(linkProgress(h('water', 2000), { w: 750 }), { v: 0.8, of: 2, u: 'L' });
  assert.deepEqual(linkProgress(h('steps', 8000), { st: 5200 }), { v: 5200, of: 8000, u: 'steps' });
  assert.deepEqual(linkProgress(h('move', 30), { xm: 12 }), { v: 12, of: 30, u: 'min' });
  assert.deepEqual(linkProgress(h('sleep', 7.5), { sl: 6.25 }), { v: 6.3, of: 7.5, u: 'hours' });
  assert.deepEqual(linkProgress(h('protein'), { p: 80.6, tp: 155 }), { v: 81, of: 155, u: 'g protein' });
  assert.equal(linkProgress(h('weigh'), { weighed: true }), null);
  assert.equal(linkProgress(h('train'), { xn: 2 }), null);
});

test('targets and names are said plainly, and the first six names read back as their link', () => {
  assert.equal(targetText('steps', 10000), '10,000 steps');
  assert.equal(targetText('water', 2500), '2.5 litres');
  assert.equal(targetText('water', 1000), '1 litre');
  assert.equal(targetText('sleep', 7.5), '7.5 hours');
  assert.equal(targetText('protein', 0), 'your target');
  assert.equal(linkName('steps', 8000), '8,000 steps');
  assert.equal(linkName('water', 2000), 'Drink 2 litres of water');
  assert.equal(linkName('move', 30), 'Move for 30 minutes');
  assert.equal(linkName('protein', 0), 'Hit your protein target');
  assert.equal(linkName('protein', 120), 'Eat 120 g of protein');
  assert.equal(linkSays(h('steps')), 'linked to steps');
  assert.equal(linkSays({ id: 'x', n: 'x' }), '');
  for (const [k, v] of [
    ['steps', 8000],
    ['water', 2000],
    ['protein', 0],
    ['log', 0],
    ['weigh', 0],
    ['photo', 0],
    ['move', 30],
    ['fibre', 30],
  ]) {
    const got = fromName(linkName(k, v));
    assert.equal(got.auto, k, linkName(k, v));
    if (v) assert.equal(got.v, v);
  }
});

test('wording links a habit only where it always did, or says a number plainly', () => {
  assert.deepEqual(fromName('10k steps'), { auto: 'steps', v: 10000 });
  assert.deepEqual(fromName('12,000 steps a day'), { auto: 'steps', v: 12000 });
  assert.deepEqual(fromName('Drink 2.5 litres of water'), { auto: 'water', v: 2500 });
  assert.deepEqual(fromName('Weigh in'), { auto: 'weigh' });
  assert.deepEqual(fromName('Walk after dinner'), {});
  // a workout, sleep and the check-in are linked only when chosen: the wording alone never does it
  assert.deepEqual(fromName('Train three times'), {});
  assert.deepEqual(fromName('Do a workout'), {});
  assert.deepEqual(fromName('Sleep 7 hours'), {});
  assert.deepEqual(fromName('Do your recovery check-in'), {});
});

test('what a day holds is read from the diary, the day line and the person', () => {
  const d = {
      w: 1250,
      e: [
        { m: 'b', p: 30, fi: 6 },
        { m: 'l', p: 40, fi: 9 },
        { m: 'd', p: 50 },
      ],
      x: [
        { n: 'Run', min: 25 },
        { n: 'Stretch', min: 10, tr: 'mob' },
        { n: 'Upper', min: 50, tr: 'train' },
        { n: 'Stroll', min: 5 },
      ],
    },
    f = dayFacts(d, { st: 9100, sl: 7.2 }, { tp: 150, weighed: true, ready: true });
  assert.deepEqual(f, {
    w: 1250,
    st: 9100,
    sl: 7.2,
    p: 120,
    tp: 150,
    fi: 15,
    m3: true,
    weighed: true,
    xm: 90,
    xn: 2,
    ready: true,
  });
  assert.equal(dayFacts({ e: [{ m: 'b' }], x: [] }, {}).m3, false);
  assert.deepEqual(dayFacts(null, null).xn, 0);
});

test("WHOOP's own figures are left out when asked, and a figure typed by hand still counts", () => {
  const d = {
      e: [],
      x: [
        { n: 'Workout', min: 40, src: 'wh' },
        { n: 'Walk', min: 12 },
      ],
    },
    hist = { st: 11000, sl: 8, ws: 1 };
  const all = dayFacts(d, hist, {}),
    out = dayFacts(d, hist, { whoopOut: true });
  assert.equal(all.st, 11000);
  assert.equal(all.xm, 52);
  assert.equal(all.xn, 2);
  assert.equal(out.st, 0, 'steps of a day WHOOP filled');
  assert.equal(out.sl, 0, 'sleep of a day WHOOP filled');
  assert.equal(out.xm, 12, 'minutes less the workout WHOOP recorded');
  assert.equal(out.xn, 1);
  assert.equal(linkDone(h('steps', 8000), out), false);
  assert.equal(linkDone(h('steps', 8000), all), true);
  // typed in by hand, the figure is the person's own
  const typed = dayFacts(d, { ...hist, ty: ['st'] }, { whoopOut: true });
  assert.equal(typed.st, 11000);
  assert.equal(typed.sl, 0);
  // a day WHOOP had no part in is untouched
  assert.equal(dayFacts(d, { st: 9000 }, { whoopOut: true }).st, 9000);
  assert.equal(whoopHeld('steps', d, hist), true);
  assert.equal(whoopHeld('steps', d, { st: 5 }), false);
  assert.equal(whoopHeld('move', d, {}), true);
  assert.equal(whoopHeld('water', d, hist), false);
});

test('Daily targets: rows read from the habits there are, and laid back in without losing a run', () => {
  const none = targetsNow([], T);
  assert.equal(none.steps.on, false);
  assert.equal(none.steps.v, 8000);
  assert.equal(none.train.x, 3);
  // a first save: every day, a workout by the week, ids of their own
  const made = targetsMerge([], { steps: { on: true, v: 10000 }, train: { on: true, x: 4 } }, 'me', T, Y).map(
    cleanHabit,
  );
  assert.deepEqual(
    made.map(x => [x.id, x.n, x.auto, x.v || 0, x.k || '', x.x || 0, x.from]),
    [
      ['mt-steps', '10,000 steps', 'steps', 10000, '', 0, T],
      ['mt-train', 'Do a workout', 'train', 0, 'wk', 4, T],
    ],
  );
  assert.ok(isDue(made[0], T));
  // a coach's: other habits stay, a target already set keeps its id, days and first day, and its name follows
  const coach = [
    { id: 'h1', n: 'Walk after dinner', days: [], from: '2026-11-01', to: '' },
    { id: 'hs', n: '8,000 steps', days: [0, 1, 2, 3, 4], from: '2026-11-10', to: '', auto: 'steps', v: 8000 },
    { id: 'hw', n: 'Two litres, sipped', days: [], from: '2026-11-10', to: '', auto: 'water', v: 2000 },
    { id: 'hf', n: 'Eat 30 g of fibre', days: [], from: T, to: '', auto: 'fibre', v: 30 },
  ];
  const now = targetsNow(coach, T);
  assert.deepEqual([now.steps.on, now.steps.v, now.water.on, now.sleep.on], [true, 8000, true, false]);
  const next = targetsMerge(
    coach,
    { steps: { on: true, v: 9000 }, water: { on: true, v: 2500 }, fibre: { on: false }, sleep: { on: true, v: 7.5 } },
    'coach',
    T,
    Y,
  );
  const by = Object.fromEntries(next.map(x => [x.id, x]));
  assert.equal(by.h1.n, 'Walk after dinner');
  assert.deepEqual([by.hs.n, by.hs.v, by.hs.days, by.hs.from], ['9,000 steps', 9000, [0, 1, 2, 3, 4], '2026-11-10']);
  assert.deepEqual([by.hw.n, by.hw.v], ['Two litres, sipped', 2500], 'a name the coach wrote is kept');
  assert.equal(by.hf, undefined, 'one set today and switched off simply goes');
  assert.deepEqual([by['ht-sleep'].n, by['ht-sleep'].v, by['ht-sleep'].from], ['Sleep 7.5 hours', 7.5, T]);
  // switched off after it had started: it ends yesterday, so its days stay counted
  const off = targetsMerge(next, { steps: { on: false } }, 'coach', T, Y).find(x => x.id === 'hs');
  assert.equal(off.to, Y);
  // and switched on again later: a new habit with an id of its own, the ended one left as it was
  const again = targetsMerge([{ ...off, id: 'ht-steps' }], { steps: { on: true } }, 'coach', T, Y);
  assert.equal(again.length, 2);
  assert.equal(new Set(again.map(x => x.id)).size, 2);
  // protein left at the person's own target carries no number
  const pr = targetsMerge([], { protein: { on: true, v: 0 } }, 'me', T, Y)[0];
  assert.equal(pr.n, 'Hit your protein target');
  assert.equal('v' in pr, false);
  for (const x of next) assert.ok(cleanHabit(x), 'every habit made is one that may be kept');
});

test('a linked habit keeps its link through cleaning, with times a week', () => {
  const c = cleanHabit({ id: 'a', n: 'Do a workout', auto: 'train', k: 'wk', x: 3, days: [] });
  assert.deepEqual([c.auto, c.k, c.x], ['train', 'wk', 3]);
  const s = cleanHabit({ id: 'b', n: 'Sleep 7.5 hours', auto: 'sleep', v: 7.5, days: [], k: 'amt', amt: 3 });
  assert.deepEqual([s.auto, s.v, s.k], ['sleep', 7.5, undefined], 'a link is never also an amount');
});
