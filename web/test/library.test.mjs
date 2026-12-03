// Unit tests for the Library's rules: a programme as a table row, search and sort, weeks, moving an exercise,
// and a client's training worked out from what they share (adherence, lifts, sets done, planned against done).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  progCounts,
  progRow,
  libRows,
  libTags,
  weekKinds,
  moveItem,
  adherenceGrid,
  liftTable,
  setsDone,
  plannedVsDone,
  balance,
  setZone,
} from '../src/app/library.js';

const prog = {
  id: 'p1',
  n: 'Upper lower',
  about: 'Four days',
  weeks: 8,
  tags: ['Strength'],
  ed: 5,
  days: [
    {
      n: 'Upper',
      items: [
        { ex: 'bench', sets: 3 },
        { ex: 'row', sets: 4 },
      ],
    },
    { n: 'Lower', items: [{ ex: 'squat', sets: 5 }] },
  ],
};

test('a programme counts its days, exercises and sets', () => {
  assert.deepEqual(progCounts(prog), { days: 2, ex: 3, sets: 12 });
  assert.deepEqual(progCounts(null), { days: 0, ex: 0, sets: 0 });
  const r = progRow(prog, 2);
  assert.equal(r.sets, 12);
  assert.equal(r.on, 2);
  assert.deepEqual(progRow({ id: 1, tag: 'Rehab', days: [] }).tags, ['Rehab']);
  assert.equal(progRow({ id: 1 }).n, 'Untitled');
});

test('rows are searched, filtered and sorted', () => {
  const rows = [
    progRow(prog, 2),
    progRow({ id: 'p2', n: 'Athletic base', tags: ['Sport'], ed: 9, days: [{ n: 'A', items: [] }] }, 0),
  ];
  assert.deepEqual(
    libRows(rows).map(r => r.id),
    ['p2', 'p1'],
  );
  assert.deepEqual(
    libRows(rows, {}, { k: 'n' }).map(r => r.id),
    ['p2', 'p1'],
  );
  assert.deepEqual(
    libRows(rows, {}, { k: 'n', up: true }).map(r => r.id),
    ['p1', 'p2'],
  );
  assert.deepEqual(
    libRows(rows, { q: 'strength' }).map(r => r.id),
    ['p1'],
  );
  assert.deepEqual(
    libRows(rows, { use: 'off' }).map(r => r.id),
    ['p2'],
  );
  assert.deepEqual(
    libRows(rows, { days: 1 }).map(r => r.id),
    ['p2'],
  );
  assert.deepEqual(libTags([...rows, progRow({ id: 3, tags: ['Sport'] })]), ['Sport', 'Strength']);
});

test('weeks: a lighter one by the rule, an open-ended programme shows four', () => {
  assert.deepEqual(weekKinds(0), ['normal', 'normal', 'normal', 'normal']);
  assert.deepEqual(weekKinds(8, { deload: 4 }), [
    'normal',
    'normal',
    'normal',
    'light',
    'normal',
    'normal',
    'normal',
    'light',
  ]);
  assert.equal(weekKinds(40).length, 16);
});

test('an exercise moves between days without changing the original', () => {
  const out = moveItem(prog.days, 0, 1, 1, 0);
  assert.deepEqual(
    out[1].items.map(i => i.ex),
    ['row', 'squat'],
  );
  assert.equal(prog.days[0].items.length, 2);
  assert.equal(moveItem(prog.days, 0, 9, 1, 0)[0].items.length, 2);
});

test('adherence: done, missed, late, extra and ahead', () => {
  // 2026-12-02 is a Wednesday; Monday and Wednesday and Friday are planned
  const planned = k => [1, 3, 5].includes(new Date(k + 'T00:00:00Z').getUTCDay());
  const g = adherenceGrid('2026-12-02', 2, planned, [
    { d: '2026-11-23' }, // Monday done
    { d: '2026-11-26' }, // Wednesday missed, trained Thursday: late
    { d: '2026-11-29' }, // Sunday, not planned: extra
    { d: '2026-12-01', kind: 'rehab' }, // rehab does not count
  ]);
  const st = Object.fromEntries(g.rows.flatMap(r => r.cells).map(c => [c.k, c.st]));
  assert.equal(st['2026-11-23'], 'done');
  assert.equal(st['2026-11-25'], 'late');
  assert.equal(st['2026-11-26'], 'none');
  assert.equal(st['2026-11-27'], 'missed');
  assert.equal(st['2026-11-29'], 'extra');
  assert.equal(st['2026-11-30'], 'missed');
  assert.equal(st['2026-12-02'], 'today');
  assert.equal(st['2026-12-04'], 'ahead');
  assert.equal(g.plan, 4);
  assert.equal(g.hit, 2);
  assert.equal(g.extra, 1);
  assert.equal(g.pct, 50);
});

test('lifts: the best estimate now and its change over four weeks', () => {
  const lifts = {
    squat: {
      h: [
        ['2026-10-01', 100, 5],
        ['2026-11-20', 110, 5],
      ],
    },
    curl: { h: [['2026-11-20', 20, 10]] },
  };
  const t = liftTable(lifts, '2026-12-02', id => id === 'squat');
  assert.equal(t.length, 1);
  assert.equal(t[0].now, Math.round(110 * (1 + 5 / 30)));
  assert.equal(t[0].d4, Math.round(110 * (1 + 5 / 30) - 100 * (1 + 5 / 30)));
  assert.equal(t[0].d8, t[0].d4);
  assert.deepEqual(t[0].last, { w: 110, r: 5, d: '2026-11-20' });
});

test('sets done against sets asked for, and planned against done', () => {
  const sess = [
    {
      n: 'Upper',
      items: [
        { ex: 'bench', sets: [{}, {}, {}] },
        { ex: 'curl', sets: [{}] },
      ],
    },
    { n: 'Lower', items: [{ ex: 'squat', sets: [{}, {}, {}, {}, {}, {}] }] },
  ];
  const r = Object.fromEntries(setsDone(prog, sess).map(x => [x.ex, x]));
  assert.equal(r.bench.pct, 100);
  assert.equal(r.row.pct, 0);
  assert.equal(r.squat.got, 5);
  const pv = plannedVsDone(prog.days[0], sess[0]);
  assert.deepEqual(
    pv.map(x => [x.ex, x.sets.length, !!x.plan]),
    [
      ['bench', 3, true],
      ['row', 0, true],
      ['curl', 1, false],
    ],
  );
});

test('balance and set zones', () => {
  assert.deepEqual(balance({ chest: 10, shoulders: 4, back: 12, arms: 6, legs: 14, glutes: 4 }), {
    push: 14,
    pull: 12,
    upper: 32,
    lower: 18,
  });
  assert.equal(setZone(8), 'under');
  assert.equal(setZone(15), 'in');
  assert.equal(setZone(25), 'over');
});

test('the sets that go to the coach are the last twelve, kept small', async () => {
  const { sessSets, sharedCopy } = await import('../src/app/coaching.js');
  const sx = Array.from({ length: 15 }, (_, i) => ({
    id: 's' + i,
    d: '2026-11-01',
    pd: 1,
    cn: 'x'.repeat(400),
    hurt: true,
    secret: 'no',
    items: [{ ex: 'squat', n: 'Squat', sets: [[100, 5, 'extra']] }],
  }));
  const out = sessSets(sx);
  assert.equal(out.length, 12);
  assert.deepEqual(Object.keys(out[0]).sort(), ['cn', 'hurt', 'id', 'items', 'pd']);
  assert.equal(out[0].cn.length, 280);
  assert.deepEqual(out[0].items[0], { ex: 'squat', sets: [[100, 5]] });
  const full = { profile: { hist: {} }, days: {}, train: { sess: [], sx } };
  assert.equal(sharedCopy(full, { training: true }).view.train.sx.length, 12);
  assert.equal(sharedCopy(full, { food: true }).view.train.sx, undefined);
});
