// Two devices on one account: what each saved is kept (src/app/merge.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, mergeDocs, sameData } from '../src/app/merge.js';

const day = o => ({ date: '2026-12-22', e: [], w: 0, x: [], q: {}, xp: 0, ...o });

test('food logged on two devices is all kept, and water is added up', () => {
  const base = day({ e: [{ id: 'a', n: 'Porridge', k: 200 }], w: 500, xp: 10 });
  const phone = day({ e: [...base.e, { id: 'b', n: 'Egg', k: 80 }], w: 750, xp: 15 });
  const laptop = day({ e: [...base.e, { id: 'c', n: 'Tea', k: 20 }], w: 1000, xp: 20 });
  const m = mergeDocs('days', base, phone, laptop);
  assert.deepEqual(m.e.map(x => x.id).sort(), ['a', 'b', 'c']);
  assert.equal(m.w, 1250);
  assert.equal(m.xp, 25);
});

test('a food removed on one device stays removed, unless the other changed it', () => {
  const base = day({
    e: [
      { id: 'a', g: 40 },
      { id: 'b', g: 10 },
    ],
  });
  const mine = day({ e: [{ id: 'b', g: 10 }] });
  assert.deepEqual(mergeDocs('days', base, mine, day({ e: [...base.e, { id: 'c' }] })).e, [
    { id: 'b', g: 10 },
    { id: 'c' },
  ]);
  assert.deepEqual(
    mergeDocs(
      'days',
      base,
      mine,
      day({
        e: [
          { id: 'a', g: 60 },
          { id: 'b', g: 10 },
        ],
      }),
    ).e,
    [
      { id: 'a', g: 60 },
      { id: 'b', g: 10 },
    ],
  );
  assert.deepEqual(
    mergeDocs('days', base, day({ e: [...base.e, { id: 'd' }] }), mine).e.map(x => x.id),
    ['b', 'd'],
  );
});

test('two parts of the same thing changed apart are both kept, and the same part is this device`s', () => {
  const base = { n: 'Push', days: [{ id: 'd1', items: [{ id: 'x', sets: 3, reps: '8' }] }] };
  const mine = { n: 'Push A', days: [{ id: 'd1', items: [{ id: 'x', sets: 4, reps: '8' }] }] };
  const theirs = { n: 'Push B', days: [{ id: 'd1', items: [{ id: 'x', sets: 3, reps: '10' }] }] };
  assert.deepEqual(mergeDocs('programs', base, mine, theirs), {
    n: 'Push A',
    days: [{ id: 'd1', items: [{ id: 'x', sets: 4, reps: '10' }] }],
  });
});

test('what one side left alone is the other side`s, a removed setting included', () => {
  assert.deepEqual(mergeDocs('profile', { a: 1, b: 2, c: 3 }, { a: 1, b: 5, c: 3 }, { b: 2, c: 4 }), { b: 5, c: 4 });
});

test('running totals take both additions, only where they are totals', () => {
  const m = mergeDocs(
    'profile',
    { xp: 100, kg: 80, st: { logs: 4, water: 1 } },
    { xp: 110, kg: 79, st: { logs: 5, water: 1 } },
    { xp: 105, kg: 81, st: { logs: 6, water: 1 } },
  );
  assert.deepEqual(m, { xp: 115, kg: 79, st: { logs: 7, water: 1 } });
});

test('with nothing in common, nothing is taken for removed', () => {
  assert.deepEqual(mergeDocs('days', undefined, day({ e: [{ id: 'a' }], w: 250 }), day({ e: [{ id: 'b' }], w: 500 })), {
    ...day({ w: 500 }),
    e: [{ id: 'b' }, { id: 'a' }],
  });
});

test('lists of names, and lists with nothing to tell their things apart', () => {
  assert.deepEqual(mergeDocs('meta', { l: ['a', 'b'] }, { l: ['a', 'c'] }, { l: ['a', 'b', 'd'] }).l, ['a', 'c', 'd']);
  const b = { l: [[60, 8]] };
  assert.deepEqual(
    mergeDocs(
      'meta',
      b,
      {
        l: [
          [60, 8],
          [60, 7],
        ],
      },
      {
        l: [
          [60, 8],
          [62, 5],
        ],
      },
    ).l,
    [
      [60, 8],
      [60, 7],
      [62, 5],
    ],
  );
  assert.deepEqual(
    mergeDocs(
      'meta',
      b,
      { l: [[50, 8]] },
      {
        l: [
          [60, 8],
          [62, 5],
        ],
      },
    ).l,
    [[50, 8]],
  );
});

test('merging again changes nothing, and neither side is altered', () => {
  const base = day({ e: [{ id: 'a' }] }),
    mine = day({ e: [{ id: 'a' }, { id: 'b' }], w: 250 }),
    theirs = day({ e: [{ id: 'a' }, { id: 'c' }], w: 250 });
  const before = JSON.stringify([base, mine, theirs]);
  const m = mergeDocs('days', base, mine, theirs);
  assert.equal(m.w, 500, 'a glass on each device is two glasses');
  assert.deepEqual(mergeDocs('days', mine, mine, m), m);
  assert.deepEqual(mergeDocs('days', theirs, m, theirs), m);
  assert.equal(JSON.stringify([base, mine, theirs]), before);
});

test('sameness does not depend on the order of keys, and a key is one that every thing has once', () => {
  assert.ok(sameData({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1 }));
  assert.ok(sameData({ a: 1, b: undefined }, { a: 1 }));
  assert.ok(!sameData({ a: 1 }, { a: 1, b: 0 }));
  assert.ok(!sameData([1, 2], [2, 1]));
  assert.equal(keyOf([{ id: 1 }], [{ id: 2 }]), 'id');
  assert.equal(keyOf([{ d: 'x' }, { d: 'x' }]), '');
  assert.equal(keyOf([{ d: 'x', kg: 1 }]), 'd');
});

test('two notes written on the same day on two devices are two notes, and two weigh-ins that day are one', () => {
  const was = { notes: [{ d: '2026-12-20', t: 'Old' }] },
    got = mergeDocs(
      'cl',
      was,
      { notes: [{ d: '2026-12-22', t: 'Laptop' }, ...was.notes] },
      { notes: [{ d: '2026-12-22', t: 'Phone' }, ...was.notes] },
    );
  assert.deepEqual(got.notes.map(n => n.t).sort(), ['Laptop', 'Old', 'Phone']);
  const kg = mergeDocs(
    'profile',
    { w: [] },
    { w: [{ d: '2026-12-22', kg: 80 }] },
    { w: [{ d: '2026-12-22', kg: 81 }] },
  );
  assert.deepEqual(kg.w, [{ d: '2026-12-22', kg: 80 }]);
});
