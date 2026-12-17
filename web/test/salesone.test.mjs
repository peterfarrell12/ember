// Sales, rebuilt (round 1): quick add read by rules, the journey, the next move, Work my list, the
// conversation's order, the Setup page's rows (src/app/salesone.js) and booking in one step (quickType in
// src/app/salescalls.js, which mirrors sales_call_type_quick and is held to the same cases as
// supabase/tests/sales-quick.sql).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  quickParse,
  stageJourney,
  stageDays,
  nextMove,
  workList,
  convoOrder,
  setupRows,
  SETUP_GROUPS,
} from '../src/app/salesone.js';
import { quickType, callTypeClean } from '../src/app/salescalls.js';
import { SL_STAGES } from '../src/app/sales.js';

test('quick add: a name, a handle, a phone, a source and the rest as a note', () => {
  const r = quickParse('Sarah Byrne @sarah.fit 087 123 4567 wants to lose 10kg, saw my story');
  assert.equal(r.first, 'Sarah');
  assert.equal(r.last, 'Byrne');
  assert.equal(r.ig, 'sarah.fit');
  assert.equal(r.phone, '087 123 4567');
  assert.equal(r.src, 'story');
  assert.match(r.note, /lose 10kg/);
});

test('quick add: a link to a profile, a value, tags, and "referred by" kept in the note', () => {
  const r = quickParse('Mark Daly instagram.com/markd worth €1200 #runner referred by Jo');
  assert.equal(r.first, 'Mark');
  assert.equal(r.ig, 'markd');
  assert.equal(String(r.value), '1200');
  assert.deepEqual(r.tags, ['runner']);
  assert.equal(r.src, 'ref');
  assert.match(r.note, /referred by Jo/);
});

test('quick add: an email alone, and nothing guessed from nothing', () => {
  const r = quickParse('aoife@example.com');
  assert.equal(r.email, 'aoife@example.com');
  assert.ok(!r.phone && !r.ig);
  const e = quickParse('');
  assert.ok(!e.first && !e.email && !e.src);
});

test('quick add: a short number is not a phone', () => {
  const r = quickParse('Tom 12345');
  assert.equal(r.first, 'Tom');
  assert.ok(!r.phone);
});

const stages = SL_STAGES.map(s => ({ ...s }));
const at = '2026-12-01T09:00:00Z';
const now = new Date('2026-12-10T09:00:00Z').getTime();

test('the journey: stages done, here, ahead; Lost and Not now only when that is where they are', () => {
  const booked = stages.find(s => s.kind === 'booked');
  const working = stages.find(s => s.kind === 'working');
  const l = { stage: booked.k, kind: 'booked', at, stageAt: '2026-12-07T09:00:00Z' };
  const ev = [
    { kind: 'stage', at: '2026-12-07T09:00:00Z', body: { to: booked.k } },
    { kind: 'stage', at: '2026-12-03T09:00:00Z', body: { to: working.k } },
  ];
  const j = stageJourney(stages, l, ev, now);
  assert.ok(!j.some(s => s.kind === 'lost' || s.kind === 'nurture'));
  const here = j.find(s => s.state === 'now');
  assert.equal(here.kind, 'booked');
  assert.equal(here.days, 3);
  assert.equal(j.find(s => s.kind === 'working').days, 4);
  assert.equal(j.find(s => s.kind === 'won').state, 'ahead');
  const lost = stages.find(s => s.kind === 'lost');
  const jl = stageJourney(stages, { stage: lost.k, kind: 'lost', at }, [], now);
  assert.equal(jl.find(s => s.state === 'now').kind, 'lost');
  assert.equal(stageDays(0), 'today');
  assert.equal(stageDays(1), '1 day');
});

test('the next move: first rule that applies', () => {
  const base = { id: 'a', first: 'Ann', kind: 'new', stage: 'new', at };
  assert.equal(nextMove(base, { now }).k, 'reply');
  assert.equal(nextMove({ ...base, firstTouch: at, lastDir: 'them' }, { now }).k, 'answer');
  const over = { id: 'c', lead: 'a', at: '2026-12-10T07:00:00Z', mins: 30 };
  assert.equal(nextMove({ ...base, kind: 'booked' }, { now, calls: [over] }).k, 'outcome');
  const soon = { id: 'c', lead: 'a', at: '2026-12-10T15:00:00Z', mins: 30 };
  assert.equal(nextMove({ ...base, kind: 'booked', firstTouch: at }, { now, calls: [soon] }).k, 'prep');
  assert.equal(nextMove({ ...base, kind: 'booked', firstTouch: at }, { now, calls: [] }).k, 'book');
  assert.equal(nextMove({ ...base, kind: 'showed', firstTouch: at }, { now }).k, 'close');
  assert.equal(
    nextMove({ ...base, kind: 'showed', firstTouch: at, lastAt: '2026-12-09T09:00:00Z' }, { now, sold: true }).k,
    'plan',
  );
  const due = { id: 't', what: 'Send the price', due: '2026-12-10' };
  assert.equal(nextMove({ ...base, firstTouch: at, kind: 'working' }, { now, tasks: [due] }).k, 'task');
  assert.equal(nextMove({ ...base, kind: 'won' }, { now }).k, 'invite');
  assert.equal(nextMove({ ...base, kind: 'won', code: 'X' }, { now }).k, 'invited');
  assert.equal(nextMove({ ...base, kind: 'won', code: 'X', link: 'l' }, { now }).k, 'client');
  assert.equal(nextMove({ ...base, kind: 'nurture', backOn: '2026-12-10' }, { now }).k, 'back');
  assert.equal(nextMove({ ...base, kind: 'nurture', backOn: '2027-01-10' }, { now }).k, 'later');
  assert.equal(nextMove({ ...base, kind: 'lost' }, { now }).k, 'lost');
});

test('Work my list: new first, each person once', () => {
  const g = { fresh: [{ id: 1 }], due: [{ id: 2 }, { id: 1 }], waiting: [{ id: 3 }], back: [], quiet: [{ id: 4 }] };
  assert.deepEqual(workList(g), [1, 2, 3, 4]);
  assert.deepEqual(workList({}), []);
});

test('the conversation reads oldest first', () => {
  const ev = [
    { id: 2, kind: 'talk', at: '2026-12-02T00:00:00Z' },
    { id: 1, kind: 'applied', at: '2026-12-01T00:00:00Z' },
  ];
  assert.deepEqual(
    convoOrder(ev).map(e => e.id),
    [1, 2],
  );
});

test('Setup: each row ticks from what is saved, in two groups', () => {
  const rows = setupRows({}, {});
  assert.ok(rows.every(r => SETUP_GROUPS.some(g => g[0] === r.grp)));
  assert.equal(rows.find(r => r.k === 'calls').did, false);
  assert.equal(setupRows({}, { types: 2 }).find(r => r.k === 'calls').did, true);
  assert.match(setupRows({}, { offers: 1 }).find(r => r.k === 'offers').say, /1 on your list/);
});

test('booking in one step: the same cases as the database', () => {
  let r = quickType(
    {},
    { len: 20, week: { 1: [['09:00', '12:00']] }, name: 'Free chat', desc: ' A short call. ', tz: 'Europe/Dublin' },
  );
  assert.equal(r.type.id, 'quick');
  assert.equal(r.type.mins, 20);
  assert.equal(r.type.about, 'A short call.');
  assert.equal(r.hours, true);
  assert.equal(r.body.calls.tz, 'Europe/Dublin');
  assert.equal(r.body.pub.on, true);
  r = quickType(r.body, { len: 45, week: { 5: [['10:00', '11:00']] }, tz: 'America/New_York' });
  assert.equal(r.hours, false, 'hours already set are left alone');
  assert.ok(r.body.calls.week[1] && !r.body.calls.week[5]);
  assert.equal(r.body.calls.tz, 'Europe/Dublin');
  assert.equal(r.type.n, 'Free chat');
  assert.equal(r.body.calls.types.length, 1);
  r = quickType(r.body, { len: 999, week: { 5: [['10:00', '11:00']] }, replace: true });
  assert.deepEqual(r.body.calls.week, { 5: [['10:00', '11:00']] });
  assert.equal(r.type.mins, 240);
  const kept = quickType({ offers: [{ id: 'o1' }] }, { len: 30 });
  assert.deepEqual(kept.body.offers, [{ id: 'o1' }]);
  assert.throws(() => quickType({}, { len: 30, week: { 7: [['09:00', '10:00']] } }), /bad_week/);
  assert.throws(() => quickType({}, { len: 30, week: { 1: [['10:00', '09:00']] } }), /bad_week/);
  assert.throws(() => quickType({}, { len: 30, week: { 1: [['9am', '10:00']] } }), /bad_week/);
  const eight = { calls: { types: Array.from({ length: 8 }, (_, i) => ({ id: 'c' + i })) } };
  assert.throws(() => quickType(eight, { len: 30 }), /too_many/);
  assert.equal(callTypeClean(r.type).id, 'quick', 'the editor keeps it');
});
