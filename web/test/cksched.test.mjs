// When a check-in falls due: daily on chosen days, every one, two or four weeks, and each calendar month.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  schedClean,
  schedOf,
  monthDue,
  dueOn,
  lastDue,
  nextDue,
  dueNow,
  dueDays,
  dueRun,
  schedWords,
  wday,
  monday,
  firstCkDue,
  firstCkAhead,
  ckCameWithStart,
} from '../src/app/cksched.js';
import { qDailyMoves, qFlags } from '../src/app/ckqueue.js';

// 10 December 2026 is a Thursday
const THU = '2026-12-10';

test('weekdays count from Monday, and a week starts on its Monday', () => {
  assert.equal(wday('2026-12-07'), 0);
  assert.equal(wday('2026-12-13'), 6);
  assert.equal(monday(THU), '2026-12-07');
});

test('odd schedules fall back to safe ones', () => {
  assert.deepEqual(schedClean(null), { k: 'week', every: 1, wd: 6, tm: '' });
  assert.deepEqual(schedClean({ k: 'day', days: [9, 'x'] }).days, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(schedClean({ k: 'month', md: 31 }).md, 28);
  assert.equal(schedClean({ k: 'week', every: 3 }).every, 1);
  assert.equal(schedClean({ k: 'week', tm: '25:00' }).tm, '');
});

test("a coach's settings read as a schedule, the older ones unchanged", () => {
  assert.equal(schedOf({ wd: 4, every: 2 }).k, 'week');
  assert.equal(schedOf({ wd: 0, every: 4, mo: 1, md: 0 }).k, 'month');
  assert.deepEqual(schedOf({ days: [0, 2, 4], tm: '07:30' }), { k: 'day', days: [0, 2, 4], tm: '07:30' });
});

test("a month's date, and its last day in February and a leap year", () => {
  assert.equal(monthDue('2026-12-10', 1), '2026-12-01');
  assert.equal(monthDue('2027-02-03', 0), '2027-02-28');
  assert.equal(monthDue('2028-02-03', 0), '2028-02-29');
  assert.equal(monthDue('2026-12-10', 0), '2026-12-31');
});

test('due on a date: chosen days, every other week, a date each month', () => {
  const wk = { k: 'week', every: 1, wd: 3 };
  assert.ok(dueOn(wk, THU));
  assert.ok(!dueOn(wk, '2026-12-09'));
  const two = { k: 'week', every: 2, wd: 3, from: '2026-12-07' };
  assert.ok(dueOn(two, THU));
  assert.ok(!dueOn(two, '2026-12-17'));
  assert.ok(dueOn(two, '2026-12-24'));
  assert.ok(dueOn(two, '2026-11-26')); // and back before the anchor
  const days = { k: 'day', days: [0, 2, 4] };
  assert.deepEqual(dueDays(days, '2026-12-07', '2026-12-13'), ['2026-12-07', '2026-12-09', '2026-12-11']);
  const mo = { k: 'month', md: 1 };
  assert.ok(dueOn(mo, '2027-01-01'));
  assert.ok(!dueOn(mo, '2027-01-02'));
  assert.equal(lastDue(mo, THU), '2026-12-01');
  assert.equal(nextDue(mo, THU), '2027-01-01');
  assert.equal(nextDue({ k: 'month', md: 0 }, '2027-02-01'), '2027-02-28');
});

test('waiting now: after its time on the day, until answered; a daily one only on its day', () => {
  const mo = { k: 'month', md: 10, tm: '09:00' };
  assert.equal(dueNow(mo, THU, '08:59', ''), '');
  assert.equal(dueNow(mo, THU, '09:00', ''), THU);
  assert.equal(dueNow(mo, '2026-12-14', '06:00', ''), THU); // still waiting days later
  assert.equal(dueNow(mo, '2026-12-14', '06:00', THU), ''); // answered
  const daily = { k: 'day', days: [0, 1, 2, 3, 4], tm: '07:00' };
  assert.equal(dueNow(daily, THU, '07:30', ''), THU);
  assert.equal(dueNow(daily, THU, '06:30', ''), '');
  assert.equal(dueNow(daily, '2026-12-12', '10:00', ''), ''); // Saturday: not asked, and Friday's is not carried
  assert.equal(dueNow(daily, THU, '20:00', THU), '');
});

test('a run counts only the days it was asked, and today not yet answered breaks nothing', () => {
  const s = { k: 'day', days: [0, 1, 2, 3, 4] };
  const got = new Set(['2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09']);
  assert.equal(dueRun(s, got, THU), 5); // Thu 3 to Wed 9, over the weekend
  got.add(THU);
  assert.equal(dueRun(s, got, THU), 6);
  got.delete('2026-12-08');
  assert.equal(dueRun(s, got, THU), 2);
});

test('how often, in words', () => {
  assert.equal(schedWords({ k: 'day', days: [0, 1, 2, 3, 4, 5, 6], tm: '07:30' }), 'Every day at 07:30');
  assert.equal(schedWords({ k: 'day', days: [0, 1, 2, 3, 4] }), 'Weekdays');
  assert.equal(schedWords({ k: 'day', days: [5, 6] }), 'Weekends');
  assert.equal(schedWords({ k: 'day', days: [0, 2, 4] }), 'Mon, Wed and Fri');
  assert.equal(schedWords({ k: 'day', days: [2] }), 'Every Wednesday');
  assert.equal(schedWords({ k: 'week', every: 2, wd: 4, tm: '09:00' }), 'Every two weeks on Friday at 09:00');
  assert.equal(schedWords({ k: 'month', md: 1 }), 'Every month on the 1st');
  assert.equal(schedWords({ k: 'month', md: 22 }), 'Every month on the 22nd');
  assert.equal(schedWords({ k: 'month', md: 0 }), 'Every month on the last day');
  assert.equal(schedWords(schedOf({ wd: 6, every: 1, tm: '18:00' })), 'Every week on Sunday at 18:00');
});

test("a day's answers against the day before: a drop of two is a worry, words are not compared", () => {
  const moves = qDailyMoves(
    [
      { q: 'How are you feeling today?', a: '1' },
      { q: 'How did you sleep?', a: '4' },
      { q: 'Anything I should know?', a: 'Tired' },
    ],
    [
      { q: 'How are you feeling today?', a: '4' },
      { q: 'How did you sleep?', a: '2' },
    ],
  );
  assert.deepEqual(
    moves.map(m => m.moved),
    [-3, 2, 0],
  );
  const flags = qFlags([], {}, {}, moves);
  assert.deepEqual(flags, [
    { t: 'Feeling today 1, was 4', k: 'w' },
    { t: 'Sleep 4, was 2', k: 'ok' },
  ]);
  assert.deepEqual(qDailyMoves([{ q: 'A', a: '3' }], null), [{ q: 'A', sc: 3, moved: 0 }]);
});

test("a new client's first check-in falls due after they join, never for a day gone by", () => {
  // joined Thursday 10 December: Monday's is the 14th, Sunday's the 13th, and Thursday's a week on
  assert.equal(firstCkDue('2026-12-10', 0), '2026-12-14');
  assert.equal(firstCkDue('2026-12-10', 6), '2026-12-13');
  assert.equal(firstCkDue('2026-12-10', 3), '2026-12-17');
  assert.equal(firstCkAhead({ wd: 0 }, '2026-12-10', '2026-12-11'), true, 'nothing is late in their first days');
  assert.equal(firstCkAhead({ wd: 0 }, '2026-12-10', '2026-12-15'), true, "a day's grace after it falls due");
  assert.equal(firstCkAhead({ wd: 0 }, '2026-12-10', '2026-12-16'), false);
  assert.equal(firstCkAhead({ wd: 0 }, '2026-12-10', '2026-12-11', '2026-12-07'), false, 'one is in already');
  assert.equal(firstCkAhead({ wd: 0 }, '', '2026-12-11'), false, 'the day they joined is not known');
  assert.equal(firstCkAhead(null, '2026-12-10', '2026-12-11'), false);
  // monthly on the 5th: December's has gone, so January's is the first
  assert.equal(firstCkAhead({ mo: 1, md: 5 }, '2026-12-10', '2027-01-06'), true);
  assert.equal(firstCkAhead({ mo: 1, md: 5 }, '2026-12-10', '2027-01-07'), false);
});

test('only a check-in that came with the start waits: one the coach set afterwards is asked as set', () => {
  assert.equal(ckCameWithStart({ v: 1000 }, 1000), true);
  assert.equal(ckCameWithStart({ v: 60000 }, 1000), false);
  assert.equal(ckCameWithStart({}, 1000), false);
  assert.equal(ckCameWithStart({ v: 1000 }, 0), false);
});
