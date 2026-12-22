// The rules of the simpler Sales (src/app/salesnew.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sn from '../src/app/salesnew.js';
import { SL_STAGES, SL_STAGES_TEAM } from '../src/app/sales.js';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const ago = h => new Date(NOW - h * 36e5).toISOString();
const lead = o => ({ id: 'x', first: 'Ann', kind: 'working', stage: 'talk', at: ago(48), ...o });

test('plain names stand only where the owner never chose one', () => {
  const out = sn.plainStages([
    { k: 'a', n: 'Showed', kind: 'showed' },
    { k: 'b', n: 'Signed up', kind: 'won' },
    { k: 'c', n: 'New', kind: 'new' },
  ]);
  assert.deepEqual(
    out.map(s => s.n),
    ['Deciding', 'Signed up', 'New'],
  );
  assert.deepEqual(
    out.map(s => s.k),
    ['a', 'b', 'c'],
  );
});

test('five columns over any set of stages, with nobody lost from the board', () => {
  for (const stages of [SL_STAGES, SL_STAGES_TEAM]) {
    const leads = stages.map((s, i) => lead({ id: String(i), kind: s.kind, stage: s.k, value: 10 })),
      cols = sn.fiveCols(sn.plainStages(stages), leads);
    assert.deepEqual(
      cols.map(c => c.k),
      ['new', 'talk', 'booked', 'decide', 'won'],
    );
    const shown = cols.flatMap(c => c.rows).length;
    assert.equal(shown, leads.filter(l => !['lost', 'nurture'].includes(l.kind)).length);
  }
  assert.equal(sn.snGroupOf('lost'), '');
});

test('where someone stands: who needs the coach, and in what words', () => {
  const at = o => sn.leadStands(lead(o), { now: NOW, wait: () => '12 h' });
  assert.deepEqual(
    [at({ kind: 'new', stage: 'new' }).why, at({ kind: 'new', stage: 'new' }).need],
    ['Waiting for a first reply, 12 h', true],
  );
  const them = at({ lastAt: ago(5), lastDir: 'them' });
  assert.equal(them.why, 'They wrote 5 h ago');
  assert.equal(them.act, 'draft');
  assert.equal(at({ lastAt: ago(5), lastDir: 'us' }).need, false);
  assert.equal(at({ kind: 'won', stage: 'won' }).why, 'Said yes. Not invited yet');
  assert.equal(at({ kind: 'lost', stage: 'lost', lostWhy: 'price' }).need, false);
});

test('the order: who needs the coach first, longest waiting at the top', () => {
  const ls = [
      lead({ id: '1', lastAt: ago(1) }),
      lead({ id: '2', lastAt: ago(3) }),
      lead({ id: '3', lastAt: ago(30) }),
      lead({ id: '4', lastAt: ago(20), value: 5 }),
    ],
    ctx = { stages: SL_STAGES, at: l => ({ need: l.id === '2' || l.id === '3' }) },
    ids = s => sn.sortLeads(ls, s, ctx).map(l => l.id);
  assert.deepEqual(ids({ by: 'need' }), ['3', '2', '1', '4']);
  assert.deepEqual(ids({ by: 'ago' }), ['1', '2', '4', '3']);
  assert.equal(ids({ by: 'worth' })[0], '4');
  assert.equal(ls[0].id, '1');
});

test('someone who joined leaves the list after a month', () => {
  assert.equal(sn.joinedLately(lead({ kind: 'won', stageAt: ago(24 * 29) }), NOW), true);
  assert.equal(sn.joinedLately(lead({ kind: 'won', stageAt: ago(24 * 31) }), NOW), false);
  assert.equal(sn.joinedLately(lead({ stageAt: ago(24 * 90) }), NOW), true);
});

test('Said yes: what goes in Money', () => {
  assert.deepEqual(sn.yesMoney({ fee: 180, every: 'month', months: 3 }, ''), {
    first: 180,
    value: 540,
    gen: { value: 540, n: 3 },
  });
  assert.deepEqual(sn.yesMoney({ fee: 180, every: 'month' }, '150'), {
    first: 150,
    value: 150,
    gen: { value: 150, n: 1 },
  });
  assert.deepEqual(sn.yesMoney({ value: 900, dep: 100, inst: 4 }, ''), {
    first: 100,
    value: 900,
    gen: { value: 900, dep: 100, n: 4 },
  });
  assert.deepEqual(sn.yesMoney({}, ''), { first: null, value: null, gen: null });
  assert.equal(sn.yesMoney({}, '-5').gen, null);
});

test('Results in one line', () => {
  assert.equal(sn.resultsLine({ leads: 1, won: 0 }), '1 lead, 0 joined');
  assert.equal(sn.resultsLine({ leads: 6, won: 2 }, '€1,080 agreed'), '6 leads, 2 joined, €1,080 agreed');
});
