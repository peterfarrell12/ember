// Unit tests for the rules of a client's calendar from their coach: cleaning what travels, repeats, the
// window kept, moving and copying, ticking itself off from what was logged, and where an item stands.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calClean,
  calMake,
  calTrim,
  calOn,
  calMove,
  calCopyWeek,
  calAuto,
  calState,
  calRespTrim,
  calTally,
  repeatDates,
  rotationName,
  calTitle,
  calSub,
  CAL_MAX,
} from '../src/app/calplan.js';

let n = 0;
const mkId = () => 'id' + ++n;

test('only real items are kept, and each kind keeps only what it needs', () => {
  assert.equal(calClean(null), null);
  assert.equal(calClean({ id: 'a', d: '2026-12-40x', k: 'cardio' }), null);
  assert.equal(calClean({ id: 'a', d: '2026-12-04', k: 'nap' }), null);
  assert.equal(calClean({ id: 'a', d: '2026-12-04', k: 'lesson' }), null, 'a lesson names a library item');
  assert.equal(calClean({ id: 'a', d: '2026-12-04', k: 'form', f: { qs: [] } }), null, 'a form has questions');
  const c = calClean({ id: 'a', d: '2026-12-04', k: 'cardio', ty: 'skate', min: '45', evil: '<script>' });
  assert.deepEqual(c, { id: 'a', d: '2026-12-04', k: 'cardio', t: 'Cardio, 45 min', ty: 'other', min: 45 });
  assert.deepEqual(
    calClean({ id: 'a', d: '2026-12-04', k: 'stat' }).w,
    1,
    'a body stat with nothing chosen is a weigh-in',
  );
  assert.deepEqual(calClean({ id: 'a', d: '2026-12-04', k: 'stat', m: ['Waist', 'Ear'] }).m, ['Waist']);
  assert.deepEqual(calClean({ id: 'a', d: '2026-12-04', k: 'photo', p: ['side', 'top'] }).p, ['side']);
  assert.equal(calClean({ id: 'a', d: '2026-12-04', k: 'workout', t: 'x'.repeat(200) }).t.length, 80);
});

test('titles and the line under them', () => {
  assert.equal(calTitle({ k: 'stat', w: 1, m: ['Waist'] }), 'Weigh-in and measurements');
  assert.equal(calSub({ k: 'stat', w: 1, m: ['Waist', 'Hips'] }), 'Weight, waist, hips');
  assert.equal(calSub({ k: 'photo', p: ['front', 'side', 'back'] }), 'Front, side and back');
  assert.equal(calSub({ k: 'cardio', min: 30, tg: 'easy' }), '30 minutes, easy');
});

test('repeats: once, every week, every second day, and never more than the cap', () => {
  assert.deepEqual(repeatDates('2026-12-04', 'once', 9), ['2026-12-04']);
  assert.deepEqual(repeatDates('2026-12-04', 'week', 3), ['2026-12-04', '2026-12-11', '2026-12-18']);
  assert.deepEqual(repeatDates('2026-12-30', '2d', 3), ['2026-12-30', '2027-01-01', '2027-01-03']);
  assert.equal(repeatDates('2026-12-04', 'day', 500).length, 30);
  const made = calMake({ k: 'cardio', ty: 'walk', min: 20 }, repeatDates('2026-12-04', 'week', 2), mkId);
  assert.equal(made.length, 2);
  assert.ok(made[0].g && made[0].g === made[1].g, 'a repeat shares a group');
  assert.notEqual(made[0].id, made[1].id);
  assert.equal(calMake({ k: 'cardio' }, ['2026-12-04'], mkId)[0].g, undefined, 'a single item has no group');
});

test('the list kept: inside the window, in order, no doubles, at most the cap', () => {
  const tk = '2026-12-02';
  const list = [
    { id: 'old', d: '2026-10-01', k: 'cardio' },
    { id: 'b', d: '2026-12-03', k: 'lesson', iid: 'x' },
    { id: 'a', d: '2026-12-03', k: 'workout' },
    { id: 'a', d: '2026-12-05', k: 'workout' },
    { id: 'far', d: '2027-12-01', k: 'cardio' },
  ];
  assert.deepEqual(
    calTrim(list, tk).map(x => x.id),
    ['a', 'b'],
  );
  const many = Array.from({ length: 400 }, (_, i) => ({ id: 'm' + i, d: '2026-12-10', k: 'cardio' }));
  assert.equal(calTrim(many, tk).length, CAL_MAX);
  assert.deepEqual(
    calOn(calTrim(list, tk), '2026-12-03').map(x => x.k),
    ['workout', 'lesson'],
  );
});

test('moving leaves the repeat; copying makes a new item; a week copies forward', () => {
  const list = calMake({ k: 'cardio', ty: 'run' }, ['2026-12-07', '2026-12-09'], mkId);
  const moved = calMove(list, list[0].id, '2026-12-08');
  assert.equal(moved[0].d, '2026-12-08');
  assert.equal(moved[0].g, undefined);
  assert.equal(moved[1].g, list[1].g);
  assert.equal(calMove(list, 'nope', '2026-12-08'), list);
  const copied = calMove(list, list[0].id, '2026-12-10', { copy: true, mkId });
  assert.equal(copied.length, 3);
  assert.equal(copied[2].d, '2026-12-10');
  const wk = calCopyWeek(list, '2026-12-07', 2, mkId);
  assert.deepEqual(
    wk.slice(2).map(x => x.d),
    ['2026-12-14', '2026-12-16', '2026-12-21', '2026-12-23'],
  );
});

test('ticking itself off from what was logged', () => {
  assert.ok(calAuto({ k: 'workout' }, { sess: ['Push'] }));
  assert.ok(!calAuto({ k: 'workout' }, { sess: [] }));
  const own = { k: 'workout', t: 'Hotel room circuit', its: [{ ex: 'pushup', sets: 3, reps: '10' }] };
  assert.ok(!calAuto(own, { sess: ['Full body A'] }), 'another session does not tick a workout written out');
  assert.ok(calAuto(own, { sess: ['Full body A', 'Hotel room circuit'] }));
  assert.ok(calAuto({ k: 'cardio', ty: 'run' }, { acts: [{ n: 'Morning Run' }] }));
  assert.ok(!calAuto({ k: 'cardio', ty: 'run' }, { acts: [{ n: 'Padel' }] }));
  assert.ok(calAuto({ k: 'cardio', ty: 'other' }, { acts: [{ n: 'Padel' }] }));
  assert.ok(
    !calAuto({ k: 'cardio', ty: 'other' }, { acts: [{ n: 'Push day', tr: 'train' }] }),
    'a weights session is not cardio',
  );
  assert.ok(calAuto({ k: 'stat', w: 1 }, { kg: true }));
  assert.ok(!calAuto({ k: 'stat', w: 1, m: ['Waist'] }, { kg: true }));
  assert.ok(calAuto({ k: 'stat', m: ['Waist', 'Hips'] }, { meas: ['Hips'] }));
  assert.ok(calAuto({ k: 'photo', p: ['front'] }, { photo: true }));
  assert.ok(calAuto({ k: 'lesson' }, { lesson: true }));
});

test('where an item stands, the answers kept, and done of those set', () => {
  const tk = '2026-12-02';
  assert.equal(calState({ d: '2026-12-01' }, undefined, tk), 'missed');
  assert.equal(calState({ d: '2026-12-01' }, { done: 5 }, tk), 'done');
  assert.equal(calState({ d: '2026-12-02' }, { no: 'Sick' }, tk), 'no');
  assert.equal(calState({ d: '2026-12-02' }, {}, tk), 'today');
  assert.equal(calState({ d: '2026-12-03' }, {}, tk), 'later');
  const list = [
    { id: 'a', d: '2026-11-30' },
    { id: 'b', d: '2026-12-01' },
    { id: 'c', d: '2026-12-02' },
    { id: 'd', d: '2026-12-05' },
  ];
  assert.deepEqual(calRespTrim({ a: { done: 3, x: 1 }, gone: { done: 1 }, b: {} }, list), { a: { done: 3 } });
  assert.deepEqual(calTally(list, { a: { done: 1 } }, '2026-11-30', '2026-12-31', tk), { set: 2, done: 1 });
  assert.deepEqual(calTally(list, { c: { done: 1 } }, '2026-11-30', '2026-12-31', tk), { set: 3, done: 1 });
});

test('the programme rotation names the next sessions in turn', () => {
  const p = { planDays: [0, 2, 4], progDays: ['Push', 'Pull', 'Legs'], at: 1, tk: '2026-12-02' };
  assert.equal(rotationName(p, '2026-12-04'), 'Pull', 'Friday is the next training day');
  assert.equal(rotationName(p, '2026-12-07'), 'Legs');
  assert.equal(rotationName(p, '2026-12-09'), 'Push');
  assert.equal(rotationName({ ...p, progDays: [] }, '2026-12-09'), '');
});
