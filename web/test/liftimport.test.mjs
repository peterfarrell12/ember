// Lifting history from Hevy, Strong, Fitbod and FitNotes, set by set. The headings are each app's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, readBody, xlsxSheets } from '../src/app/importer.js';
import { EXS } from '../src/app/traindata.js';
import {
  exerciseFor,
  groupFor,
  isLifts,
  liftPlan,
  liftsOfReport,
  liftUndo,
  minutesOf,
  readLifts,
  SAME_IDS,
} from '../src/app/liftimport.js';
import { zip } from './zip.mjs';

const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Push","30 Jun 2025, 19:56","30 Jun 2025, 21:01","","Bench Press (Barbell)","","","0","warmup","40","10","","",""
"Push","30 Jun 2025, 19:56","30 Jun 2025, 21:01","","Bench Press (Barbell)","","","1","normal","80","8","","","8"
"Push","30 Jun 2025, 19:56","30 Jun 2025, 21:01","","Bench Press (Barbell)","","","2","failure","82.5","6","","",""
"Push","30 Jun 2025, 19:56","30 Jun 2025, 21:01","","Plank","","","0","normal","","","","60",""
"Push","30 Jun 2025, 19:56","30 Jun 2025, 21:01","","My Odd Machine Press","","","0","normal","30","12","","",""
"Pull","2 Jul 2025, 18:00","2 Jul 2025, 18:45","","Pull Up","","","0","normal","","9","","",""`;
const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2025-05-01 18:00:00,"Legs","1h 5m","Squat (Barbell)",1,220.5,5,0,0,"","",
2025-05-01 18:00:00,"Legs","1h 5m","Squat (Barbell)",Rest Timer,0,0,0,120,"","",
2025-05-01 18:00:00,"Legs","1h 5m","Squat (Barbell)",W,100,5,0,0,"","",`;
const FITBOD = `Date,Exercise,Reps,Weight(kg),Duration(s),Distance(m),Incline,Resistance,isWarmup,Note,multiplier
2021-12-27 10:02:51 +0000,Dumbbell Bench Press,10,22.5,0.0,0.0,0.0,0.0,false,,2.0
2021-12-27 10:22:51 +0000,Running,0,0.0,1200.0,3000.0,0.0,0.0,false,,1.0
2021-12-27 10:01:51 +0000,Dumbbell Bench Press,10,10,0.0,0.0,0.0,0.0,true,,2.0`;
const FITNOTES = `Date,Exercise,Category,Weight (lbs),Reps,Distance,Distance Unit,Time,Comment
2024-03-04,Deadlift,Back,315,5,,,,
2024-03-04,Odd Wall Thing,Shoulders,,6,,,,`;

const at = (o = {}) => {
  let n = 0;
  return { today: '2026-01-10', unit: 'kg', sess: [], lifts: {}, cx: {}, newId: () => 'x' + ++n, ...o };
};

test('every exercise named for another app’s is one Ember has', () => {
  assert.deepEqual(
    SAME_IDS.filter(i => !EXS[i]),
    [],
  );
});

test('an exercise is matched only where its name says which it is', () => {
  assert.equal(exerciseFor('Bench Press (Barbell)'), 'bench');
  assert.equal(exerciseFor('Bench Press (Dumbbell)'), 'dbbench');
  assert.equal(exerciseFor('Lat Pulldown (Cable)'), 'latpull');
  assert.equal(exerciseFor('My Odd Machine Press'), '');
  assert.equal(exerciseFor('Bicep Curl (Suspension)'), '');
  assert.equal(groupFor('My Odd Machine Press'), 'chest');
  assert.equal(groupFor('Odd Hammer Curl'), 'arms');
  assert.equal(groupFor('Whatever', 'Shoulders'), 'shoulders');
});

test('lengths of time, however they are written', () => {
  assert.equal(minutesOf('1h 5m'), 65);
  assert.equal(minutesOf('45m'), 45);
  assert.equal(minutesOf('1:05:00'), 65);
  assert.equal(minutesOf('3600'), 60);
  assert.equal(minutesOf(''), 0);
});

test('Hevy: sessions with their length, warm-ups left out and counted', () => {
  const r = readLifts(parseCsv(HEVY));
  assert.equal(r.app, 'Hevy');
  assert.equal(r.ask, false);
  assert.equal(r.warm, 1);
  assert.equal(r.sets, 5);
  assert.deepEqual(
    r.sessions.map(s => [s.d, s.n, s.min]),
    [
      ['2025-06-30', 'Push', 65],
      ['2025-07-02', 'Pull', 45],
    ],
  );
});

test('Strong does not say kilograms or pounds: Ember asks, and turns pounds into kilograms', () => {
  const r = readLifts(parseCsv(STRONG));
  assert.equal(r.app, 'Strong');
  assert.equal(r.ask, true);
  assert.equal(r.sets, 1);
  assert.equal(r.skipped, 0);
  assert.equal(liftPlan(r, at({ unit: 'lb' })).save[0].items[0].sets[0][0], 100);
  assert.equal(liftPlan(r, at({ unit: 'kg' })).save[0].items[0].sets[0][0], 220.5);
});

test('Fitbod and FitNotes: a day is a session', () => {
  const f = readLifts(parseCsv(FITBOD)),
    p = liftPlan(f, at());
  assert.equal(f.app, 'Fitbod');
  assert.equal(f.sessions.length, 1);
  assert.equal(p.save[0].dur, 0);
  assert.equal(f.warm, 1);
  const n = readLifts(parseCsv(FITNOTES)),
    q = liftPlan(n, at());
  assert.equal(n.app, 'FitNotes');
  assert.equal(q.save[0].items[0].ex, 'deadlift');
  assert.equal(q.save[0].items[0].sets[0][0], 142.9);
  assert.deepEqual(q.mine, ['Odd Wall Thing']);
  assert.equal(Object.values(q.cx)[0].g, 'shoulders');
});

test('MyFitnessPal’s own exercise file and a food diary are not lifting files', () => {
  assert.equal(
    isLifts([['Date', 'Exercise', 'Type', 'Exercise Calories', 'Exercise Minutes', 'Sets', 'Reps Per Set', 'Pounds']]),
    false,
  );
  assert.equal(isLifts([['Date', 'Meal', 'Calories']]), false);
});

test('a plan: bests, the last sets, an exercise of their own, no records and no guess', () => {
  const p = liftPlan(readLifts(parseCsv(HEVY)), at());
  assert.equal(p.all, 2);
  assert.equal(p.save.length, 2);
  const push = p.save.find(s => s.n === 'Push');
  assert.equal(push.prs, 0);
  assert.equal(push.im, 'Hevy');
  assert.equal(push.sets, 4);
  assert.equal(push.vol, 80 * 8 + 82.5 * 6 + 30 * 12);
  const b = p.lifts.bench;
  assert.deepEqual(b.last, [
    [80, 8],
    [82.5, 6],
  ]);
  assert.deepEqual(b.h, [['2025-06-30', 80, 8, 1]]);
  assert.equal(b.pr, 101.3);
  assert.deepEqual(push.items.find(i => i.ex === 'plank').sets, [[0, 60]]);
  assert.deepEqual(p.mine, ['My Odd Machine Press']);
  assert.equal(
    p.sess.every(s => !s.items),
    true,
  );
});

test('the same file twice changes nothing, and a day trained in Ember is left alone', () => {
  const r = readLifts(parseCsv(HEVY)),
    a = liftPlan(r, at()),
    b = liftPlan(r, at({ sess: a.sess, lifts: a.lifts, cx: a.cx }));
  assert.deepEqual(b.sess, a.sess);
  assert.deepEqual(b.lifts, a.lifts);
  assert.deepEqual(b.cx, {});
  const own = { id: 'mine', d: '2025-06-30', n: 'Push', kind: 'train', dur: 50, sets: 9 },
    c = liftPlan(r, at({ sess: [own] }));
  assert.equal(c.left, 1);
  assert.equal(c.all, 1);
  assert.ok(c.sess.includes(own) || c.sess.some(s => s.id === 'mine'));
});

test('what Ember already had comes first: its own day on a lift, its own last sets, its own sessions', () => {
  const lifts = { bench: { h: [['2025-08-01', 90, 5]], pr: 105, last: [[90, 5]] } },
    p = liftPlan(readLifts(parseCsv(HEVY)), at({ lifts }));
  assert.deepEqual(p.lifts.bench.last, [[90, 5]]);
  assert.equal(p.lifts.bench.pr, 105);
  assert.equal(p.lifts.bench.h.length, 2);
  const many = Array.from({ length: 80 }, (_, i) => ({ id: 'o' + i, d: '2025-09-01', kind: 'train' })),
    q = liftPlan(readLifts(parseCsv(HEVY)), at({ sess: many }));
  assert.equal(q.save.length, 0);
  assert.equal(q.older, 2);
  assert.equal(q.sess.length, 80);
  assert.ok(q.lifts.bench.pr > 0);
});

test('taking it out again leaves exactly what was there before', () => {
  const lifts = {
      bench: { h: [['2025-08-01', 90, 5]], pr: 105, last: [[90, 5]] },
      squat: { h: [], pr: 0, last: [[60, 5]] },
    },
    own = { id: 'mine', d: '2025-08-01', kind: 'train' },
    p = liftPlan(readLifts(parseCsv(HEVY)), at({ lifts, sess: [own] })),
    u = liftUndo({ sess: p.sess, lifts: { ...lifts, ...p.lifts }, cx: p.cx });
  assert.deepEqual(u.lifts, lifts);
  assert.deepEqual(
    u.sess.map(s => s.id),
    ['mine'],
  );
  assert.equal(u.gone.length, 2);
});

test('strength rows of a MyFitnessPal report become sets', () => {
  const r = liftsOfReport([{ d: '2025-11-02', n: 'Bench Press, Barbell', sets: 3, reps: 8, w: 60 }]);
  assert.equal(r.ask, true);
  assert.equal(liftPlan(r, at()).save[0].items[0].sets.length, 3);
  assert.equal(liftsOfReport([]), null);
});

test('weigh-ins and measurements: only a figure whose unit is known', () => {
  const hevy = readBody(
    parseCsv('date,weight_kg,fat_percent,neck_cm,chest_cm,waist_cm,hips_cm\n"1 Jun 2025, 08:00",80.5,18,38,100,84,98'),
  );
  assert.deepEqual(hevy.wts, [{ d: '2025-06-01', kg: 80.5 }]);
  assert.deepEqual(hevy.meas, [{ d: '2025-06-01', v: { 'Body fat': 18, Chest: 100, Waist: 84, Hips: 98 } }]);
  const mfp = parseCsv('Date,Weight\n2025-06-01,180');
  assert.deepEqual(readBody(mfp), { wts: [], meas: [], ask: true });
  assert.ok(Math.abs(readBody(mfp, 'lb').wts[0].kg - 81.65) < 0.01);
  const cron = readBody(
    parseCsv('Day,Time,Group,Metric,Unit,Amount\n2025-06-01,08:00,,Weight,kg,70\n2025-06-01,08:00,,Heart Rate,bpm,60'),
  );
  assert.deepEqual(cron, { wts: [{ d: '2025-06-01', kg: 70 }], meas: [], ask: false });
});

test('an Excel workbook: cells by their address, shared words, dates as Excel counts them', async () => {
  const sheet =
    '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>45658</v></c><c r="B2"/><c r="C2" t="inlineStr"><is><t>a &amp; b</t></is></c></row></sheetData></worksheet>';
  const buf = zip([
    ['xl/sharedStrings.xml', '<sst><si><t>Date</t></si><si><r><t>Food </t></r><r><t>Name</t></r></si></sst>', true],
    ['xl/worksheets/sheet1.xml', sheet, false],
  ]);
  const [rows] = await xlsxSheets(buf);
  assert.deepEqual(rows, [
    ['Date', '', 'Food Name'],
    ['45658', '', 'a & b'],
  ]);
});
