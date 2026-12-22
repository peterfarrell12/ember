import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clockKind,
  repsOf,
  repsWords,
  repsHead,
  clockGroups,
  clockWords,
  restTimer,
  clockTimer,
  timerNow,
  timerCues,
  emomAt,
  cleanFt,
  cleanRd,
  finisherResult,
  resultShort,
  sessionAt,
  daysFor,
  trainDaysWords,
  daysAsk,
  FOR_TIME,
  nextAt,
} from '../src/app/workout.js';

test('what a row asks for, with calories and distance as units', () => {
  assert.deepEqual(repsOf('8-12'), { lo: 8, hi: 12, u: 'reps' });
  assert.deepEqual(repsOf('15 cal'), { lo: 15, hi: 15, u: 'cal' });
  assert.deepEqual(repsOf('12-15 cal'), { lo: 12, hi: 15, u: 'cal' });
  assert.deepEqual(repsOf('20 calories'), { lo: 20, hi: 20, u: 'cal' });
  assert.deepEqual(repsOf('45s'), { lo: 45, hi: 45, u: 's' });
  assert.deepEqual(repsOf('30 sec'), { lo: 30, hi: 30, u: 's' });
  assert.deepEqual(repsOf('2 min'), { lo: 2, hi: 2, u: 'min' });
  assert.deepEqual(repsOf('250 m'), { lo: 250, hi: 250, u: 'm' });
  assert.deepEqual(repsOf('1.5 km'), { lo: 1.5, hi: 1.5, u: 'km' });
  assert.deepEqual(repsOf('10 each side'), { lo: 10, hi: 10, u: 'reps' });
  assert.deepEqual(repsOf(''), { lo: 0, hi: 0, u: 'reps' });
  assert.deepEqual(repsOf(null), { lo: 0, hi: 0, u: 'reps' });
  assert.equal(repsWords('8-12'), '8-12 reps');
  assert.equal(repsWords('15 cal'), '15 cal');
  assert.equal(repsWords('15cal'), '15 cal');
  assert.equal(repsWords('45s'), '45 s');
  assert.equal(repsWords('10 each side'), '10 each side');
  assert.equal(repsWords(''), '');
  assert.equal(repsHead('cal'), 'calories');
  assert.equal(repsHead('reps'), 'reps');
  assert.equal(repsHead('m'), 'metres');
});

test('the groups of a day done against a clock', () => {
  const items = [
    { ex: 'a', sets: 3 },
    { ex: 'b', sets: 3, ss: 1 },
    { ex: 'c', sets: 3 },
    { ex: 'd', st: 'amrap', min: 12, ss: 1 },
    { ex: 'e', ss: 1 },
    { ex: 'f' },
    { ex: 'g', st: 'fortime', min: 15, sets: 3, ss: 1 },
    { ex: 'h' },
    { ex: 'i', st: 'emom', min: 200 },
    { ex: 'j', st: 'drop' },
  ];
  assert.deepEqual(clockGroups(items), [
    { from: 3, to: 5, k: 'amrap', min: 12, rounds: 0 },
    { from: 6, to: 7, k: 'fortime', min: 15, rounds: 3 },
    { from: 8, to: 8, k: 'emom', min: 10, rounds: 0 },
  ]);
  assert.deepEqual(clockGroups(null), []);
  assert.equal(clockKind('fortime'), 'fortime');
  assert.equal(clockKind('drop'), '');
  assert.equal(clockWords('amrap', 12), 'AMRAP 12 min');
  assert.equal(clockWords('emom', 10), 'EMOM 10 min');
  assert.equal(clockWords('fortime', 15, 3), '3 rounds for time, 15 min cap');
  assert.equal(clockWords('fortime', 8, 1), 'For time, 8 min cap');
  assert.ok(FOR_TIME.how.length > 40 && FOR_TIME.pic.length);
});

test('a rest, and a clock that is started, paused and picked up', () => {
  const r = restTimer(90, 1000, 'set 2, squat');
  assert.deepEqual(r, { end: 91000, total: 90, label: 'Rest', next: 'set 2, squat' });
  assert.equal(restTimer(2, 0).total, 5, 'never shorter than five seconds');
  const c = clockTimer('amrap', 4, 600, 0, 0, 3);
  assert.equal(c.end, 603000);
  assert.equal(c.clock, 4);
  assert.equal(c.lead, 3);
  assert.equal(timerNow(c, 0).face, '3', 'get ready counts 3, 2, 1');
  assert.equal(timerNow(c, 2500).face, '1');
  assert.equal(timerNow(c, 3000).face, '10:00');
  assert.equal(timerNow(c, 3000).lead, 0);
  assert.equal(timerNow(c, 63000).face, '9:00');
  assert.equal(Math.round(timerNow(c, 303000).pct), 50);
  assert.equal(timerNow(c, 700000).over, true);
  // picked up part-way: no lead, the same total
  const again = clockTimer('amrap', 4, 600, 240, 0);
  assert.equal(again.end, 240000);
  assert.equal(again.total, 600);
  assert.equal(again.lead, undefined);
  // for time counts up to its cap
  const ft = clockTimer('fortime', 2, 900, 0, 0);
  assert.equal(ft.up, 1);
  assert.equal(timerNow(ft, 0).face, '0:00');
  assert.equal(timerNow(ft, 125000).face, '2:05');
  assert.equal(Math.floor(timerNow(ft, 125000).gone), 125);
  assert.equal(clockTimer('emom', 0, 600, 0, 0).every, 60);
  assert.equal(timerNow(null, 5).over, true);
});

test('the sounds a clock makes', () => {
  const c = clockTimer('emom', 0, 180, 0, 0, 3);
  assert.deepEqual(timerCues(c, 0, 400), [], 'the tone of Start is the 3');
  assert.deepEqual(timerCues(c, 400, 800), []);
  assert.deepEqual(timerCues(c, 800, 1200), ['tick'], '2');
  assert.deepEqual(timerCues(c, 1800, 2200), ['tick'], '1');
  assert.deepEqual(timerCues(c, 2800, 3200), ['go']);
  assert.deepEqual(timerCues(c, 62800, 63200), ['minute'], 'the top of the second minute');
  assert.deepEqual(timerCues(c, 179800, 180200), ['tick'], 'three seconds left');
  assert.deepEqual(timerCues(c, 182800, 183200), ['end']);
  assert.deepEqual(timerCues(c, 183200, 183600), [], 'once');
  // a long sleep of the phone: everything that was due, in order, and no minute tone after the end
  assert.deepEqual(timerCues(c, 179000, 190000), ['tick', 'tick', 'tick', 'end']);
  // a short rest has no ticks, only its end
  const r = restTimer(8, 0);
  assert.deepEqual(timerCues(r, 0, 9000), ['end']);
  assert.deepEqual(timerCues(restTimer(60, 0), 56000, 57500), ['tick']);
  assert.deepEqual(timerCues(r, 500, 400), [], 'a clock put back makes no sound');
});

test('an EMOM part-way', () => {
  assert.deepEqual(emomAt(600, 600, 3), { minute: 1, of: 10, at: 0 });
  assert.deepEqual(emomAt(600, 539, 3), { minute: 2, of: 10, at: 1 });
  assert.deepEqual(emomAt(600, 420, 3), { minute: 4, of: 10, at: 0 });
  assert.deepEqual(emomAt(600, 0, 3), { minute: 10, of: 10, at: 0 });
});

test('what a finisher came to', () => {
  assert.equal(cleanFt(522.4), 522);
  assert.equal(cleanFt(0), 0);
  assert.equal(cleanFt(99999), 0);
  assert.equal(cleanRd('5'), 5);
  assert.equal(cleanRd(-1), 0);
  assert.equal(finisherResult('amrap', { rd: 5 }), '5 rounds');
  assert.equal(finisherResult('amrap', { rd: 1 }), '1 round');
  assert.equal(finisherResult('amrap', {}), '');
  assert.equal(finisherResult('fortime', { ft: 522, rd: 3 }, 3), 'Finished in 8:42');
  assert.equal(finisherResult('fortime', { cap: 1, rd: 2 }, 3), 'Time cap reached, 2 of 3 rounds');
  assert.equal(finisherResult('fortime', { cap: 1 }, 3), 'Time cap reached');
  assert.equal(finisherResult('fortime', {}, 3), '');
  assert.equal(finisherResult('emom', { ran: 1 }), 'Every minute done');
  assert.equal(resultShort({ ft: 522, rd: 3 }), '8:42, 3 rounds');
  assert.equal(resultShort({ rd: 5 }), '5 rounds');
  assert.equal(resultShort({ cap: 1 }), 'Time cap');
  assert.equal(resultShort({}), '');
});

test('how far a session has got', () => {
  const at = sessionAt([
    { sets: [{ done: 1 }, { done: 1 }] },
    { sets: [{ done: 1 }, { done: 0 }, {}] },
    { sets: [{}] },
  ]);
  assert.deepEqual(at, { sets: 6, done: 3, exN: 3, exDone: 1, cur: 1, pct: 50 });
  assert.equal(sessionAt([{ sets: [{ done: 1 }] }]).cur, -1);
  assert.deepEqual(sessionAt([]), { sets: 0, done: 0, exN: 0, exDone: 0, cur: -1, pct: 0 });
});

test('the days a programme is trained on', () => {
  assert.deepEqual(daysFor(3), [0, 2, 4]);
  assert.deepEqual(daysFor(4), [0, 1, 3, 4]);
  assert.deepEqual(daysFor(3, [1, 3, 5]), [1, 3, 5], 'the days already picked stand when there are as many');
  assert.deepEqual(daysFor(3, [1, 3]), [0, 2, 4]);
  assert.deepEqual(daysFor(9), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(trainDaysWords([4, 0, 2]), 'Monday, Wednesday and Friday');
  assert.equal(trainDaysWords([5]), 'Saturday');
  assert.equal(trainDaysWords([]), '');
  assert.equal(daysAsk(3, []), true);
  assert.equal(daysAsk(3, [0, 2]), true);
  assert.equal(daysAsk(3, [0, 2, 4]), false);
});

test('which exercise is next follows the person, not the list', () => {
  const it = (done, of, ss) => ({ t: { ss: !!ss }, sets: Array.from({ length: of }, (_, i) => ({ done: i < done })) });
  assert.equal(nextAt([it(0, 3), it(0, 3)]), 0, 'the first one before anything is touched');
  assert.equal(nextAt([it(0, 3), it(1, 3), it(0, 3)], 1), 1, 'the one they are on, with an earlier one skipped');
  assert.equal(nextAt([it(0, 3), it(3, 3), it(0, 3)], 1), 2, 'then the one after it');
  assert.equal(nextAt([it(0, 3), it(3, 3), it(3, 3)], 2), 0, 'then whatever was skipped');
  assert.equal(nextAt([it(1, 3, true), it(0, 3), it(0, 3)], 0), 1, 'a superset goes round');
  assert.equal(nextAt([it(3, 3), it(3, 3)], 1), -1, 'nothing left');
  assert.equal(nextAt([]), -1);
  assert.equal(nextAt([it(0, 1)], 9), 0, 'a place that is not there');
});
