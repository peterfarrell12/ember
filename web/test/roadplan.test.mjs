// Unit tests for a client's roadmap (roadplan.js): phases laid end to end, where a day falls, the start weight,
// the expected weight (towards the goal and never past it), targets against averages, events, and the weight
// over the last seven days.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rmClean,
  rmDated,
  rmWhere,
  rmStartKg,
  rmExpected,
  rmVs,
  rmEvents,
  rmWeightWeeks,
  sevenDay,
  sevenDayChange,
} from '../src/app/roadplan.js';

const PH = {
  start: '2026-11-02', // a Monday
  list: [
    { id: 'a', n: 'Foundation', w: 4, rate: 0, k: 2100 },
    { id: 'b', n: 'Build', w: 6, rate: 0.5, k: 2000, p: 140, steps: 9000, sess: 3 },
    { id: 'c', n: 'Maintain', w: 4, rate: 0 },
  ],
};

test('phases run end to end from the start week', () => {
  const d = rmDated(PH);
  assert.deepEqual(
    d.map(p => [p.from, p.to]),
    [
      ['2026-11-02', '2026-11-29'],
      ['2026-11-30', '2027-01-10'],
      ['2027-01-11', '2027-02-07'],
    ],
  );
  assert.deepEqual(rmDated({ list: PH.list }), []);
});

test('where a day falls: before, in a phase with its week, after', () => {
  const d = rmDated(PH);
  assert.equal(rmWhere(d, '2026-10-30').state, 'before');
  const w = rmWhere(d, '2026-12-16');
  assert.equal(w.state, 'now');
  assert.equal(w.p.n, 'Build');
  assert.equal(w.wk, 3);
  assert.equal(w.of, 6);
  assert.equal(rmWhere(d, '2027-03-01').state, 'after');
  assert.equal(rmWhere([], '2027-03-01').state, 'none');
});

test('the start weight: typed, else the start week, else the nearest within a fortnight', () => {
  assert.equal(rmStartKg({ ...PH, kg0: 80 }, []), 80);
  assert.equal(
    rmStartKg(PH, [
      { d: '2026-11-03', kg: 80 },
      { d: '2026-11-05', kg: 81 },
    ]),
    80.5,
  );
  assert.equal(rmStartKg(PH, [{ d: '2026-10-25', kg: 79 }]), 79);
  assert.equal(rmStartKg(PH, [{ d: '2026-09-01', kg: 79 }]), 0);
});

test('the expected weight moves by each phase’s rate, towards the goal and never past it', () => {
  const d = rmDated(PH);
  assert.equal(rmExpected(d, 80, 75, '2026-11-20'), 80); // a phase at 0 kg a week holds
  assert.equal(rmExpected(d, 80, 75, '2026-10-20'), null); // nothing before the roadmap starts
  assert.equal(rmExpected(d, 80, 75, '2026-12-13'), 79); // two weeks of Build at 0.5
  assert.equal(rmExpected(d, 80, 75, '2027-02-01'), 77); // six weeks of Build, then Maintain holds
  assert.equal(rmExpected(d, 80, 78, '2027-02-01'), 78); // stops at the goal
  assert.equal(rmExpected(d, 70, 75, '2026-12-13'), 71); // towards a higher goal
  assert.equal(rmExpected(d, 80, 0, '2026-12-13'), null); // no goal, no direction
  assert.equal(rmExpected(d, 0, 75, '2026-12-13'), null);
  assert.equal(rmExpected(d, 80, 80, '2026-12-13'), null);
});

test('targets against averages: the complete weeks of the phase, up to four, and the last week', () => {
  const p = rmDated(PH)[1];
  const wk = {
    '2026-11-30': { kcal: 2100, prot: 120, steps: 8000, sess: 3, kg: 79.6 },
    '2026-12-07': { kcal: 1900, prot: 140, sess: 2, kg: 79.2 },
  };
  const vs = rmVs(p, w => wk[w], '2026-12-14', 79);
  assert.equal(vs.weeks, 2);
  const by = Object.fromEntries(vs.rows.map(r => [r.k, r]));
  assert.deepEqual(Object.keys(by), ['kcal', 'prot', 'steps', 'sess', 'kg']);
  assert.equal(by.kcal.avg, 2000);
  assert.equal(by.kcal.last, 1900);
  assert.equal(by.kcal.on, true);
  assert.equal(by.steps.avg, 8000); // a week with nothing shared is left out of the average
  assert.equal(by.steps.last, null);
  assert.equal(by.sess.avg, 2.5);
  assert.equal(by.sess.on, true);
  assert.equal(by.kg.target, 79);
  assert.equal(by.kg.avg, 79.4);
  // in a phase's first week, this week so far
  const first = rmVs(p, w => wk[w], '2026-11-30', null);
  assert.equal(first.thisOnly, true);
  assert.equal(first.rows.find(r => r.k === 'kcal').avg, 2100);
  assert.equal(
    first.rows.find(r => r.k === 'kg'),
    undefined,
  );
  // a phase with no targets has no rows
  assert.equal(rmVs(rmDated(PH)[2], () => ({}), '2027-01-25', null).rows.length, 0);
});

test('events: to come soonest first, gone by newest first', () => {
  const ev = rmEvents(
    {
      ev: [
        { id: '1', d: '2027-02-13', t: 'Wedding' },
        { id: '2', d: '2026-12-25', t: 'Christmas' },
        { id: '3', d: '2027-01-02', t: 'Race' },
        { id: '4', d: 'soon', t: 'Bad' },
      ],
    },
    '2027-01-01',
  );
  assert.deepEqual(
    ev.next.map(e => e.t),
    ['Race', 'Wedding'],
  );
  assert.deepEqual(
    ev.past.map(e => e.t),
    ['Christmas'],
  );
});

test('a roadmap is cleaned before it is kept or drawn', () => {
  const c = rmClean({
    ...PH,
    goal: ' Be stronger ',
    gkg: '74.44',
    kg0: 9,
    ev: [
      { d: '2027-01-01', t: '' },
      { d: '2027-01-02', t: 'Race', note: 'x'.repeat(300) },
    ],
  });
  assert.equal(c.goal, 'Be stronger');
  assert.equal(c.gkg, 74.4);
  assert.equal(c.kg0, undefined);
  assert.equal(c.ev.length, 1);
  assert.equal(c.ev[0].note.length, 200);
  assert.equal(c.list.length, 3);
  assert.equal(rmClean(null), null);
  assert.equal(rmClean({ ...PH }).ev, undefined);
});

test('weight week by week against the plan, to the end of the phase they are in', () => {
  const d = rmDated(PH),
    wk = { '2026-11-30': { kg: 79.6 }, '2026-12-07': { kg: 79.3 } },
    pts = rmWeightWeeks(d, w => wk[w], 80, 75, '2026-12-09');
  assert.equal(pts.length, 10); // Foundation and Build
  assert.equal(pts[4].kg, 79.6);
  assert.equal(pts[4].exp, 79.5);
  assert.equal(pts[9].kg, null);
  assert.equal(pts[9].exp, 77);
});

test('the last seven days of weight: latest, average, low and high', () => {
  const wts = [
    { d: '2026-12-01', kg: 70 },
    { d: '2026-12-03', kg: 68.2 },
    { d: '2026-12-05', kg: 69.1 },
    { d: '2026-12-08', kg: 68.4 },
  ];
  const s = sevenDay(wts, '2026-12-08');
  assert.deepEqual(s.last, { d: '2026-12-08', kg: 68.4 });
  assert.equal(s.avg, 68.6);
  assert.equal(s.lo, 68.2);
  assert.equal(s.hi, 69.1);
  assert.equal(s.n, 3);
  assert.equal(sevenDay(wts, '2026-11-20'), null);
  assert.equal(sevenDayChange(wts, '2026-12-08'), -1.4);
  assert.equal(sevenDayChange(wts, '2026-12-03'), null);
});
