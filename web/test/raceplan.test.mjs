// A programme that ends on race day: the weeks shared out, counted back from the race, and every row a real one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planWeeks, planFits, planSplit, racePlanMake, progStart, planDates } from '../src/app/raceplan.js';
import { RACE_FORMATS, raceKg } from '../src/app/race.js';
import { EXS } from '../src/app/traindata.js';
import { blockAt, blocksOut, groupsOf, tidyRows } from '../src/app/progplan.js';

const T = '2026-12-21';
const plus = n => new Date(Date.parse(T + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

test('the weeks add up, whatever the time there is', () => {
  for (let w = 3; w <= 20; w++) {
    const s = planSplit(w);
    assert.equal(
      s.reduce((a, b) => a + b.weeks, 0),
      w,
    );
    assert.equal(s[s.length - 1].k, 'race');
    assert.ok(
      s.some(b => b.k === 'build'),
      w + ' weeks has a build',
    );
  }
  assert.equal(planWeeks(plus(6), T), 1);
  assert.equal(planWeeks(plus(7), T), 2);
  assert.equal(planFits(plus(10), T), false);
  assert.equal(planFits(plus(20), T), true);
  assert.equal(planFits(plus(200), T), false);
  assert.equal(planFits(plus(-3), T), false);
});

test('the last week ends on race day, started on the day or accepted late', () => {
  for (let n = 14; n < 139; n++) {
    const p = racePlanMake({ f: 't800', div: 'm', d: plus(n), n: '' }, T);
    assert.ok(p, n + ' days');
    for (const late of [0, 3]) {
      const from = progStart(p, plus(late)),
        on = blockAt(p, from, plus(n));
      assert.equal(on.n, 'Race week');
      assert.equal(on.done, false);
      assert.equal(blockAt(p, from, plus(n + 1)).done, true, 'and is over the day after');
      assert.equal(blockAt(p, from, plus(n - 6)).n, 'Race week');
      assert.notEqual(blockAt(p, from, plus(n - 7)).n, 'Race week');
    }
  }
  // a race gone by, or a programme for no race, starts today
  assert.equal(progStart({ race: plus(-4), blocks: [{ weeks: 8 }] }, T), T);
  assert.equal(progStart({ blocks: [{ weeks: 8 }] }, T), T);
  // one kept and started again with more time than it has weeks does not start in the past
  assert.equal(progStart({ race: plus(100), blocks: [{ weeks: 3 }] }, T), T);
});

test('every row is an exercise, and race weight is only on what the format weighs', () => {
  for (const f of RACE_FORMATS)
    for (const days of [3, 4]) {
      const p = racePlanMake({ f: f.k, div: 'w', d: plus(80), n: 'Cork' }, T, days);
      assert.equal(p.n, 'To race day: Cork');
      assert.deepEqual(
        p.blocks.map(b => b.n),
        ['Base', 'Build', 'Sharpen', 'Race week'],
      );
      p.blocks.forEach((b, i) => {
        assert.equal(b.days.length, i === 3 ? 2 : days);
        for (const d of b.days) {
          for (const it of d.items) {
            assert.ok(EXS[it.ex], it.ex);
            if (it.rw) assert.ok(raceKg({ f: f.k, div: 'w' }, it.ex), f.k + ' weighs ' + it.ex);
          }
          // nothing for the builder to put right: groups are sound as they are
          assert.deepEqual(tidyRows(structuredClone(d.items)), d.items, b.n + ', ' + d.n);
          assert.ok(groupsOf(d.items));
        }
      });
      assert.ok(blocksOut(p));
      const w = planDates(p, T);
      assert.equal(w[0].from, T);
      assert.equal(w[3].to, plus(80));
    }
});
