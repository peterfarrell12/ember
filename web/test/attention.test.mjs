// The one rule for who needs the coach (attention.js): each reason, its words, the order, the coach's own
// thresholds, and what a paused client, a coach as their own client and someone who shares nothing get.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATTN_DEF,
  attnSet,
  statusReasons,
  attentionOf,
  attnLine,
  attnState,
  attnLight,
  lineupGaps,
  progLined,
  LINEUP_DAYS,
} from '../src/app/attention.js';

test("thresholds: a missing or broken figure is Ember's own, and each is held inside its range", () => {
  assert.deepEqual(attnSet(null), ATTN_DEF);
  assert.deepEqual(attnSet({ quiet: 'x', missed: '', sess: null }), ATTN_DEF);
  const s = attnSet({ quiet: 999, missed: -4, sess: 7.6 });
  assert.ok(s.quiet > ATTN_DEF.quiet && s.quiet < 999);
  assert.ok(s.missed >= 1);
  assert.ok(Number.isInteger(s.sess));
});

test('at the default thresholds the words are what Ember said before', () => {
  const r = statusReasons({ plan7: 3, sess7: 0, logged7: 1, pain: 6 }, { idle: 6 });
  assert.deepEqual(
    r.map(x => x.words),
    [
      'No activity for 6 days',
      'Behind on sessions: 0 of 3 in the last 7 days',
      'Pain at 6 out of 10',
      'Food logged on 1 of the last 7 days',
    ],
  );
  assert.deepEqual(statusReasons({ sess7: 3, plan7: 3 }, { lastSess: 2 }), []);
  assert.equal(statusReasons({}, { lastSess: 8 })[0].words, 'No session for 8 days');
  assert.equal(statusReasons({ pain: 4, painPrev: 2 })[0].k, 'pain_up');
});

test("the coach's own thresholds move the rule", () => {
  assert.equal(statusReasons({}, { idle: 4 }).length, 1);
  assert.equal(statusReasons({}, { idle: 4, set: { quiet: 7 } }).length, 0);
  // half the sessions is enough for a coach who said 50%, not for one who said 80%
  assert.equal(statusReasons({ plan7: 4, sess7: 2 }).length, 0);
  assert.equal(statusReasons({ plan7: 4, sess7: 2 }, { set: { sess: 80 } })[0].k, 'sessions');
});

test('going quiet turns from watch to act after three more days', () => {
  assert.equal(statusReasons({}, { idle: 4 })[0].level, 'watch');
  assert.equal(statusReasons({}, { idle: 7 })[0].level, 'act');
});

test("check-ins: late is a watch, missed in a row is an act at the coach's count", () => {
  assert.deepEqual(
    attentionOf({ ck: { stand: 'over' } }).why.map(r => r.k),
    ['ck_late'],
  );
  const m = attentionOf({ ck: { stand: 'missed', missed: 1 } });
  assert.equal(m.level, 'act');
  assert.equal(m.why[0].words, 'A check-in missed');
  assert.equal(attentionOf({ ck: { stand: 'missed', missed: 1 } }, { missed: 2 }).why[0].k, 'ck_late');
  assert.equal(attentionOf({ ck: { stand: 'missed', missed: 3 } }).why[0].words, 'No check-in for 3 in a row');
});

test('reasons come in one order, the sharpest first', () => {
  const a = attentionOf({
    st: { logged7: 0 },
    idle: 5,
    ck: { stand: 'missed', missed: 2 },
    more: [
      { k: 'stalled', words: 'Day 5 and nothing logged yet' },
      { k: 'term_ends', words: 'Term ends in 9 days' },
    ],
  });
  assert.deepEqual(
    a.why.map(r => r.k),
    ['ck_missed', 'quiet', 'stalled', 'food', 'term_ends'],
  );
  assert.equal(attnLine(a), 'No check-in for 2 in a row · 4 more');
});

test('slipping over four weeks is said only when nothing sharper says it', () => {
  const kept = { label: 'Sessions', done: 5, of: 12 };
  assert.equal(attentionOf({ kept }).why[0].words, 'Sessions: 5 of 12');
  assert.equal(attentionOf({ kept, st: { plan7: 3, sess7: 0 } }).why.filter(r => r.k === 'kept').length, 0);
});

test('a cycle is never a reason; another rule adds reasons by the same shape', () => {
  const a = attentionOf({
    more: [
      { k: 'cycle', words: 'Period due' },
      { k: 'pay_missed', words: 'A payment missed', level: 'act' },
    ],
  });
  assert.deepEqual(
    a.why.map(r => r.k),
    ['pay_missed'],
  );
  assert.equal(a.level, 'act');
});

test('paused, a coach as their own client, and too little to tell', () => {
  assert.deepEqual(attentionOf({ paused: true, idle: 30 }), { level: 'ok', why: [] });
  assert.deepEqual(attentionOf({ self: true, idle: 30 }), { level: 'ok', why: [] });
  const u = attentionOf({ tells: false });
  assert.equal(u.level, 'unknown');
  assert.equal(attnLine(u), 'Shares too little to tell');
  assert.equal(attnLight(u), 'a');
});

test("the desk's word and the light come from the same rule", () => {
  const t = '2027-02-20';
  assert.equal(attnState({ level: 'ok', why: [] }, { paused: true, today: t }), 'paused');
  assert.equal(attnState(attentionOf({ st: {}, idle: 5 }), { today: t }), 'quiet');
  assert.equal(attnState(attentionOf({ idle: 5, st: { logged7: 0 } }), { today: t }), 'look');
  assert.equal(attnState(attentionOf({}), { today: t, since: '2027-02-12' }), 'new');
  assert.equal(attnState(attentionOf({}), { today: t, since: '2027-01-02' }), 'ok');
  assert.equal(attnLight(attentionOf({ ck: { stand: 'missed', missed: 1 } })), 'r');
  assert.equal(attnLight(attentionOf({ st: {}, idle: 4 })), 'a');
  assert.equal(attnLight(attentionOf({})), 'g');
  assert.equal(attnLight(attentionOf({}), { paused: true }), '');
});

test('nothing lined up: a programme in its last week, a plan or a package ending within a week with nothing after', () => {
  const t = '2027-01-13';
  assert.deepEqual(lineupGaps({ prog: { n: 'Strength', wk: 8, weeks: 8 } }, t), [
    { k: 'prog', name: 'Strength', ends: '' },
  ]);
  assert.deepEqual(lineupGaps({ prog: { n: 'Strength', wk: 7, weeks: 8 } }, t), []);
  assert.deepEqual(lineupGaps({ prog: { n: 'Rolling', wk: 9, weeks: 0 } }, t), [], 'no end, no gap');
  const plan = { title: 'Lean month', from: '2026-12-21', to: '2027-01-17', state: 'now' };
  assert.deepEqual(lineupGaps({ plans: [plan] }, t), [{ k: 'plan', name: 'Lean month', ends: '2027-01-17' }]);
  assert.deepEqual(
    lineupGaps({ plans: [plan, { title: 'Next', from: '2027-01-18', to: '', state: 'next' }] }, t),
    [],
    'lining up the next clears it',
  );
  assert.deepEqual(lineupGaps({ plans: [{ ...plan, to: '2027-01-31' }] }, t), [], 'more than a week away');
  const pkg = { title: 'Ignite', start: '2026-12-20', len: 28, next: false };
  assert.deepEqual(lineupGaps({ pkgs: [pkg] }, t), [{ k: 'pkg', name: 'Ignite', ends: '2027-01-16' }]);
  assert.deepEqual(lineupGaps({ pkgs: [{ ...pkg, next: true }] }, t), [], 'a package set to follow');
  assert.deepEqual(lineupGaps({ pkgs: [pkg, { title: 'Build', start: '2027-01-17', len: 28 }] }, t), []);
  assert.deepEqual(lineupGaps({ pkgs: [{ ...pkg, paused: true }] }, t), [], 'a paused package says nothing');
  assert.equal(LINEUP_DAYS, 7);
});

test('a programme already on its way: nobody is told to plan the next one', () => {
  const t = '2027-01-13';
  assert.equal(progLined({ now: 'Base', next: 'Base' }, t), false, 'only the one they are on');
  assert.equal(progLined({ now: 'Base', next: 'Base', on: '2027-01-18' }, t), true, 'starts on a later day');
  assert.equal(progLined({ now: 'Base', next: 'Build', sent: '2027-01-12' }, t), true, 'sent, not yet accepted');
  assert.equal(progLined({ now: 'Build', next: 'Build', sent: '2027-01-12' }, t), false, 'they are on it now');
  assert.equal(progLined({ now: 'Base', next: 'Build', sent: '2026-12-01' }, t), false, 'too long ago to count');
  assert.equal(
    progLined({ now: 'Base', next: 'Build', sent: '2027-01-11', no: '2027-01-12' }, t),
    false,
    'they turned it down',
  );
});

test('someone who joined this week is not behind on a week they were not here for', () => {
  const st = { plan7: 3, sess7: 0, logged7: 0 };
  assert.deepEqual(
    statusReasons(st, { days: 2 }).map(r => r.k),
    [],
  );
  assert.deepEqual(
    statusReasons(st, { days: 7 }).map(r => r.k),
    ['sessions', 'food'],
  );
  assert.equal(statusReasons(st, {}).length, 2, 'not known when they joined: as before');
  assert.equal(attentionOf({ st, days: 1 }).level, 'ok');
});
