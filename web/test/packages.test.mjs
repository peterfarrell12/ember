// The schedule of a package: what falls on which day for one client, and how far along they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayAdd,
  dayDiff,
  pkgClean,
  pkgLength,
  pkgSpread,
  pkgSteps,
  pkgOn,
  pkgHabits,
  pkgHabitsOn,
  pkgProgress,
  pkgFromCourse,
  pkgCopy,
  pkgUpTo,
  pkgStepsOf,
  pkgModsClean,
  pkgCalItems,
  pkgCalId,
  pkgDoneWith,
  pkgChain,
  pkgCopyWeek,
  pkgExample,
  pkgSummary,
  pkgStageOf,
  pkgFunnel,
  pkgReflCopy,
} from '../src/app/packages.js';

const lessons = n => Array.from({ length: n }, (_, i) => ({ id: 'l' + i, d: 0, k: 'lesson', iid: 'item' + i }));
// Ignite phase: 14 lessons one every second day, a habit for the first fortnight, a form on day 27, a note
const ignite = {
  about: 'Four weeks to start well',
  every: 2,
  steps: [
    ...pkgSpread(lessons(14), 2),
    { id: 'h1', d: 0, k: 'habit', t: '30 g of protein at breakfast', len: 14, why: 'Keeps you full' },
    { id: 'f1', d: 27, k: 'form', fid: 'form-1', t: 'Ignite reflection' },
    { id: 'n1', d: 13, k: 'note', t: 'Halfway. Proud of you.' },
  ],
};
const run = (extra = {}) => ({ id: 'pkg-1', title: 'Ignite phase', body: ignite, start: '2026-12-07', ...extra });

test('days move in whole days, whatever the clocks do', () => {
  assert.equal(dayAdd('2026-03-28', 2), '2026-03-30'); // across the change to summer time
  assert.equal(dayAdd('2026-12-31', 1), '2027-01-01');
  assert.equal(dayAdd('2026-12-07', -7), '2026-11-30');
  assert.equal(dayDiff('2026-03-28', '2026-03-30'), 2);
  assert.equal(dayDiff('2026-12-07', '2026-12-07'), 0);
});

test('a body is kept only in its shape: unknown kinds, empty steps and repeated ids are dropped', () => {
  const b = pkgClean({
    every: 5,
    steps: [
      { id: 'a', d: 4, k: 'lesson', iid: 'x' },
      { id: 'a', d: 1, k: 'lesson', iid: 'y' },
      { id: 'b', d: -3, k: 'note', t: '  Hello  ' },
      { id: 'c', d: 2, k: 'video', iid: 'z' },
      { id: 'd', d: 2, k: 'lesson' },
      { id: 'e', d: 1, k: 'habit', t: 'Walk', len: 900 },
      { id: 'f', d: 1, k: 'form', t: 'No form id' },
    ],
  });
  assert.equal(b.every, 2, 'a pace that is not offered falls back to every second day');
  assert.deepEqual(
    b.steps.map(s => [s.id, s.d]),
    [
      ['b', 0],
      ['e', 1],
      ['a', 4],
    ],
  );
  assert.equal(b.steps[0].t, 'Hello');
  assert.equal(b.steps[1].len, 90, 'a habit runs ninety days at most');
});

test('spreading lays lessons out at the pace and leaves the rest where it was', () => {
  const s = pkgSpread([...lessons(3), { id: 'n', d: 5, k: 'note', t: 'Hi' }], 3);
  assert.deepEqual(
    s.map(x => x.d),
    [0, 3, 6, 5],
  );
  assert.equal(pkgLength(ignite), 28, 'lessons to day 26, the form on day 27');
});

test('a step opens on its day, not before, and one past and not done is late', () => {
  const st = pkgSteps(run({ done: { l0: '2026-12-07' } }), '2026-12-11');
  const by = id => st.find(x => x.step.id === id);
  assert.equal(by('l0').date, '2026-12-07');
  assert.equal(by('l0').done, true);
  assert.equal(by('l0').late, false);
  assert.equal(by('l1').late, true, 'day 2, the 9th, not done by the 11th');
  assert.equal(by('l2').open, true, 'day 4 is today');
  assert.equal(by('l2').late, false, "today's is not late");
  assert.equal(by('l3').open, false, 'day 6 is still to come');
  assert.equal(by('h1').late, false, 'a habit is never late: it lives in the habits list');
});

test('a package on pause releases nothing after the day it was paused', () => {
  const r = run({ paused: '2026-12-10' });
  assert.equal(pkgUpTo('2026-12-20', r.paused), '2026-12-10');
  const st = pkgSteps(r, '2026-12-20');
  assert.equal(st.find(x => x.step.id === 'l2').open, false, 'the 11th comes after the pause');
  assert.equal(st.find(x => x.step.id === 'l1').open, true);
  assert.equal(pkgProgress(r, '2026-12-20').day, 3);
  assert.equal(pkgProgress(r, '2026-12-20').paused, true);
});

test('a day holds what falls on it, with the lesson titles the caller knows', () => {
  const titles = { item0: 'Why motivation fades' };
  const on = pkgOn([run()], '2026-12-07', '2026-12-07', iid => titles[iid] || '');
  assert.deepEqual(
    on.map(x => [x.kind, x.title, x.open]),
    [
      ['lesson', 'Why motivation fades', true],
      ['habit', 'New habit: 30 g of protein at breakfast', true],
    ],
  );
  assert.equal(on[0].act, 'pkgStep');
  assert.equal(on[0].pkg, 'pkg-1');
  const later = [...pkgOn([run()], '2026-12-19', '2026-12-07'), ...pkgOn([run()], '2026-12-20', '2026-12-07')];
  assert.deepEqual(
    later.map(x => [x.kind, x.title, x.open]),
    [
      ['lesson', 'Lesson', false],
      ['note', 'Halfway. Proud of you.', false],
    ],
    'the future shows what is coming, not yet open',
  );
  assert.deepEqual(pkgOn([run()], '2026-12-06', '2026-12-07'), [], 'nothing before the start');
});

test('a habit runs for its days and stops with a pause', () => {
  assert.deepEqual(pkgHabits([run()], '2026-12-06'), [], 'not before it starts');
  const [h] = pkgHabits([run()], '2026-12-08');
  assert.equal(h.from, '2026-12-07');
  assert.equal(h.to, '2026-12-20', 'fourteen days, the first one counted');
  assert.equal(h.src, 'pkg:pkg-1');
  assert.equal(h.n, '30 g of protein at breakfast');
  assert.equal(pkgHabitsOn([run()], '2026-12-21', '2026-12-21').length, 0);
  assert.equal(pkgHabits([run({ paused: '2026-12-10' })], '2026-12-12')[0].to, '2026-12-10');
});

test('progress counts lessons, forms and notes, and says when a client is behind', () => {
  let p = pkgProgress(run(), '2026-12-06');
  assert.equal(p.started, false);
  assert.equal(p.of, 16, '14 lessons, a form and a note');
  assert.equal(p.open, 0);
  p = pkgProgress(run({ done: { l0: '2026-12-07' } }), '2026-12-12');
  assert.equal(p.day, 5);
  assert.equal(p.open, 3, 'days 0, 2 and 4');
  assert.equal(p.done, 1);
  assert.equal(p.late, 2);
  assert.equal(p.behind, true);
  assert.equal(p.next.date, '2026-12-13');
  p = pkgProgress(run(), '2027-02-01');
  assert.equal(p.ended, true);
});

test('a course becomes a package at its own pace', () => {
  let n = 0;
  const b = pkgFromCourse(['a', 'b', 'c'], 'week', () => 's' + n++);
  assert.equal(b.every, 7);
  assert.deepEqual(
    b.steps.map(s => [s.id, s.d, s.iid]),
    [
      ['s0', 0, 'a'],
      ['s1', 7, 'b'],
      ['s2', 14, 'c'],
    ],
  );
  assert.equal(pkgFromCourse(['a', 'b'], '').every, 2);
});

test('the shared copy carries the steps done for the packages a client is on, and nothing else', () => {
  assert.deepEqual(pkgCopy({ p1: { a: '2026-12-01', b: '2026-12-02' }, gone: { x: '2026-01-01' } }, ['p1', 'p2']), {
    p1: ['a', 'b'],
    p2: [],
  });
});

test('a client’s own copy leaves steps out or moves them, and keeps only steps the package has', () => {
  const b = pkgClean(ignite);
  const m = pkgModsClean({ skip: ['l0', 'gone'], at: { l1: 5, gone: 3, n1: 'x' } }, b);
  assert.deepEqual(m.skip, ['l0']);
  assert.deepEqual(Object.keys(m.at), ['l1']);
  const steps = pkgStepsOf(b, m);
  assert.ok(!steps.some(s => s.id === 'l0'));
  assert.equal(steps.find(s => s.id === 'l1').d, 5);
  assert.equal(pkgStepsOf(b, null).length, b.steps.length);
});

test('one after another: a lesson waits for the one before it, even on its day', () => {
  const body = {
    order: 'seq',
    steps: [
      { id: 'a', d: 0, k: 'lesson', iid: 'i1' },
      { id: 'b', d: 1, k: 'lesson', iid: 'i2' },
    ],
  };
  const run = { id: 'p', start: '2026-12-01', body, done: {} };
  const b = pkgSteps(run, '2026-12-05').find(x => x.step.id === 'b');
  assert.equal(b.open, false);
  assert.equal(b.wait, true);
  assert.equal(b.late, false);
  const after = pkgSteps({ ...run, done: { a: '2026-12-05' } }, '2026-12-05').find(x => x.step.id === 'b');
  assert.equal(after.open, true);
});

test('workouts, cardio, stats and photos become calendar items, none after a pause, and a tick there counts', () => {
  const body = {
    steps: [
      { id: 's1', d: 0, k: 'stat', w: 1 },
      { id: 'c1', d: 2, k: 'cardio', ty: 'walk', min: 30 },
      { id: 'p1', d: 9, k: 'photo', p: ['front'] },
      { id: 'n1', d: 1, k: 'note', t: 'Hello' },
    ],
  };
  const run = { id: 'abcd-1234-ef', start: '2026-12-01', body, done: {} };
  const items = pkgCalItems([run], '2026-12-02');
  assert.deepEqual(items.map(x => x.k).sort(), ['cardio', 'photo', 'stat']);
  assert.equal(items.find(x => x.k === 'stat').id, pkgCalId(run.id, 's1'));
  assert.equal(items.find(x => x.k === 'cardio').d, '2026-12-03');
  const paused = pkgCalItems([{ ...run, paused: '2026-12-02' }], '2026-12-02');
  assert.deepEqual(
    paused.map(x => x.k),
    ['stat'],
  );
  const done = pkgDoneWith(run, {}, { [pkgCalId(run.id, 's1')]: { done: 1 } });
  assert.ok(done.s1);
  assert.ok(!done.c1);
});

test('packages in a row start one after the other and never go round in a circle', () => {
  const bodies = {
    a: { next: 'b', steps: [{ id: 'x', d: 6, k: 'note', t: 'End' }] },
    b: { next: 'a', steps: [{ id: 'y', d: 13, k: 'note', t: 'End' }] },
  };
  const chain = pkgChain('a', '2026-12-07', id => bodies[id] || null);
  assert.deepEqual(chain, [
    { id: 'a', start: '2026-12-07' },
    { id: 'b', start: '2026-12-14' },
  ]);
  assert.deepEqual(
    pkgChain('none', '2026-12-07', () => null),
    [],
  );
});

test('copying a week puts its steps seven days on, with new ids', () => {
  let n = 0;
  const steps = [
    { id: 'a', d: 1, k: 'note', t: 'x' },
    { id: 'b', d: 9, k: 'note', t: 'y' },
  ];
  const out = pkgCopyWeek(steps, 0, () => 'n' + n++);
  assert.equal(out.length, 3);
  assert.deepEqual(out[2], { id: 'n0', d: 8, k: 'note', t: 'x' });
});

test('an example is built only from weigh-ins, photos and the coach’s own check-in, with stages for a phase', () => {
  let n = 0;
  const ck = { id: 'f', title: 'Weekly check-in', qs: [{ q: 'How was the week?' }] };
  const start = pkgExample('start', ck, () => 'e' + n++);
  assert.ok(start.steps.every(s => ['stat', 'photo', 'form'].includes(s.k)));
  assert.equal(start.steps.filter(s => s.k === 'form').length, 4);
  const phase = pkgExample('phase', null, () => 'e' + n++);
  assert.equal(phase.stages.length, 3);
  assert.ok(!phase.steps.some(s => s.k === 'form'));
  assert.equal(pkgStageOf(phase, 30), 'Weeks 5 to 8');
  assert.match(pkgSummary(phase), /^12 weeks/);
  assert.equal(pkgSummary({ steps: [] }), 'Nothing in it yet');
});

test('the funnel counts who reached each step and who did it', () => {
  const body = {
    steps: [
      { id: 'a', d: 0, k: 'note', t: 'x' },
      { id: 'b', d: 5, k: 'note', t: 'y' },
      { id: 'm', d: 0, k: 'message', t: 'Hi' },
    ],
  };
  const runs = [
    { id: 'p', start: '2026-12-01', body, done: { a: '1' } },
    { id: 'p', start: '2026-11-20', body, done: { a: '1', b: '1' } },
  ];
  const f = pkgFunnel(body, runs, '2026-12-02');
  assert.equal(f.length, 2);
  assert.deepEqual(
    f.map(x => [x.step.id, x.reached, x.done]),
    [
      ['a', 2, 2],
      ['b', 1, 1],
    ],
  );
});

test('only reflections the client chose to send travel, the newest 30', () => {
  const refl = {
    p: { a: { t: 'Kept', d: '2026-12-01' }, b: { t: 'Sent', d: '2026-12-02', sent: 1 } },
    q: { c: { t: 'Not on it', d: '2026-12-02', sent: 1 } },
  };
  assert.deepEqual(pkgReflCopy(refl, ['p']), { p: { b: { t: 'Sent', d: '2026-12-02' } } });
});
