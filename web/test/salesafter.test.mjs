import test from 'node:test';
import assert from 'node:assert/strict';
import { wonTrack, stuckWords, wonSplit, startsWords, WON_STEPS } from '../src/app/salesafter.js';

const today = '2027-01-20';
const won = (o = {}) => ({ kind: 'won', stageAt: '2027-01-15T10:00:00Z', ...o });

test('a lead not won has no track', () => {
  assert.deepEqual(wonTrack({ kind: 'offer' }, null, { today }).steps, []);
});

test("the track: yes done, the invitation next (as the lead's next move says), the agreement only when used", () => {
  const t = wonTrack(won(), null, { today });
  assert.deepEqual(
    t.steps.map(s => s.k),
    WON_STEPS.filter(s => !s.opt).map(s => s.k),
  );
  assert.equal(t.steps[0].st, 'done');
  assert.equal(t.next, 'inv');
  // no sale is not paid
  assert.equal(t.steps.find(s => s.k === 'paid').st, 'todo');
  assert.equal(wonTrack(won(), {}, { today, paidState: 'agreed' }).steps.find(s => s.k === 'paid').st, 'todo');
  const a = wonTrack(won(), { offer: 'X', agr: { sent: '2027-01-16' } }, { today, paidState: 'paid' });
  assert.ok(a.steps.some(s => s.k === 'agr'));
  assert.equal(a.steps.find(s => s.k === 'agr').st, 'todo');
});

test('paying never holds up the invitation; part paid says so', () => {
  const t = wonTrack(won({ code: 'ABCD' }), { offer: '12 weeks' }, { today, paidState: 'part' });
  assert.equal(t.steps.find(s => s.k === 'paid').st, 'part');
  assert.equal(t.next, 'in');
});

test('stuck: said yes and no invitation after two days; invited and paid, not in after three', () => {
  assert.equal(wonTrack(won(), null, { today: '2027-01-16' }).stuck, '');
  assert.equal(wonTrack(won(), null, { today: '2027-01-17' }).stuck, 'inv');
  assert.equal(wonTrack(won({ code: 'A' }), { offer: 'x' }, { today: '2027-01-17', paidState: 'paid' }).stuck, '');
  assert.equal(wonTrack(won({ code: 'A' }), { offer: 'x' }, { today: '2027-01-18', paidState: 'paid' }).stuck, 'in');
  // unpaid, a week before it is said
  assert.equal(wonTrack(won({ code: 'A' }), null, { today: '2027-01-18' }).stuck, '');
  assert.equal(wonTrack(won({ code: 'A' }), null, { today: '2027-01-22' }).stuck, 'in');
  assert.equal(wonTrack(won({ code: 'A', link: 'k' }), null, { today: '2027-02-22' }).stuck, '');
});

test('in: accepted, handed over, and the first fortnight under way then done', () => {
  const on = wonTrack(
    won({ link: 'k' }),
    { offer: 'x' },
    { today, paidState: 'paid', accepted: '2027-01-18', firstDay: 3 },
  );
  assert.equal(on.next, 'first');
  assert.equal(on.steps.find(s => s.k === 'hand').st, 'done');
  const over = wonTrack(
    won({ link: 'k' }),
    { offer: 'x' },
    { today, paidState: 'paid', accepted: '2026-12-01', firstDay: 0 },
  );
  assert.equal(over.next, '');
});

test('stuck words name no amount', () => {
  assert.match(stuckWords('inv', 'Aoife', 3).why, /3 days ago/);
  assert.doesNotMatch(JSON.stringify(stuckWords('in', 'Aoife', 1)), /€|\d+\.\d/);
});

test('the Won column becomes Paying, Invited and Coaching; a drop still goes to Won', () => {
  const cols = wonSplit([
    { k: 'talk', kind: 'working', rows: [{}], more: 0 },
    { k: 'won', kind: 'won', rows: [{}, { code: 'A' }, { link: 'k', code: 'A' }, { link: 'j' }], more: 2 },
  ]);
  assert.deepEqual(
    cols.map(c => [c.k, c.n, c.rows.length, c.total]),
    [
      ['talk', undefined, 1, undefined],
      ['won:pay', 'Paying', 1, 1],
      ['won:inv', 'Invited', 1, 1],
      ['won:coach', 'Coaching', 2, 4],
    ],
  );
  assert.ok(cols.slice(1).every(c => c.drop === 'won'));
});

test('what a package starts, in words', () => {
  assert.equal(startsWords({}), '');
  assert.equal(
    startsWords(
      { pkg: 'p1', prog: 'g1', fee: 150, inv: true },
      { pkgName: () => 'Ignite', progName: () => 'Strength 3-day' },
    ),
    'Starts the phase Ignite, the programme Strength 3-day and their fee in Finance. Their invitation is ready for you to send once it is paid.',
  );
});

test('a package that says "Invite when paid" makes a paid lead with no invitation stuck at once, in words with no amount', () => {
  const l = { id: 'a', kind: 'won', first: 'Ann', won_at: '2026-12-21T09:00:00Z' };
  const t = wonTrack(l, { offer: 'Twelve weeks' }, { today: '2026-12-21', paidState: 'paid', invPaid: true });
  assert.equal(t.stuck, 'paid');
  const w = stuckWords('paid', 'Ann', 0);
  assert.match(w.head, /Invite Ann/);
  assert.doesNotMatch(w.why, /\d/);
  const t2 = wonTrack(l, { offer: 'Twelve weeks' }, { today: '2026-12-21', paidState: 'part', invPaid: true });
  assert.equal(t2.stuck, '');
});
