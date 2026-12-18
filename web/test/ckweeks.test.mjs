// A client's check-ins over the weeks, and who holds one of the coach's forms: worked out on the device, no AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ckNum,
  ckShape,
  ckQuestions,
  secClean,
  ckAnswersCsv,
  ckChanges,
  ckLateDays,
  ckOnTime,
  ckReplyHours,
  ckHoursWords,
  formHolders,
} from '../src/app/ckweeks.js';

test('the number in an answer or a figure', () => {
  assert.equal(ckNum('2,140 kcal'), 2140);
  assert.equal(ckNum('6 of 7'), 6);
  assert.equal(ckNum('82.4 kg'), 82.4);
  assert.equal(ckNum('Fine'), null);
  assert.equal(ckNum(null), null);
});

test('how a question was answered: numbers, yes or no, or words', () => {
  assert.equal(ckShape(['4', '3', '', '5']), 'num');
  assert.equal(ckShape(['7.5 hours', '6 h']), 'num');
  assert.equal(ckShape(['Yes', 'no']), 'yn');
  assert.equal(ckShape(['4', 'a good week']), 'text');
  assert.equal(ckShape(['', null]), 'text');
});

test('the questions across check-ins, newest first, with each answer', () => {
  const qs = ckQuestions([
    {
      id: 'b',
      answers: [
        { q: 'Energy', a: '4' },
        { q: 'Pain?', a: 'No' },
      ],
    },
    {
      id: 'a',
      answers: [
        { q: 'Energy', a: '3' },
        { q: 'Old question', a: 'words' },
      ],
    },
  ]);
  assert.deepEqual(
    qs.map(x => [x.q, x.shape]),
    [
      ['Energy', 'num'],
      ['Pain?', 'yn'],
      ['Old question', 'text'],
    ],
  );
  assert.deepEqual(qs[0].by, { b: '4', a: '3' });
});

test('what changed since last time: numbers that moved, a flip, and the figures', () => {
  const now = {
      answers: [
        { q: 'Energy', a: '4' },
        { q: 'Sleep', a: '3' },
        { q: 'Pain?', a: 'Yes' },
        { q: 'What went well?', a: 'Everything' },
      ],
      figures: { 'Weight, weekly average': '81.6 kg', 'Calories a day': '2,100 kcal', Sessions: '3 of 3' },
    },
    was = {
      answers: [
        { q: 'Energy', a: '2' },
        { q: 'Sleep', a: '3' },
        { q: 'Pain?', a: 'No' },
        { q: 'What went well?', a: 'Not much' },
      ],
      figures: { 'Weight, weekly average': '82 kg', 'Calories a day': '2,100 kcal' },
    };
  assert.deepEqual(ckChanges(now, was), [
    { t: 'Energy', from: '2', to: '4', d: 2, fig: false },
    { t: 'Pain?', from: 'No', to: 'Yes', d: null, fig: false },
    { t: 'Weight, weekly average', from: '82 kg', to: '81.6 kg', d: -0.4, fig: true },
  ]);
  assert.deepEqual(ckChanges(now, null), []);
});

test('on time: its day or the day after; reply speed is the middle one', () => {
  const at = d => d + 'T09:00:00';
  // week of Monday 2 Nov 2026, ready on Friday (wd 4) the 6th
  assert.equal(ckLateDays({ week: '2026-11-02', created_at: at('2026-11-06') }, 4), 0);
  assert.equal(ckLateDays({ week: '2026-11-02', created_at: at('2026-11-05') }, 4), 0);
  assert.equal(ckLateDays({ week: '2026-11-02', created_at: at('2026-11-09') }, 4), 3);
  assert.deepEqual(
    ckOnTime(
      [
        { week: '2026-11-09', created_at: at('2026-11-14') },
        { week: '2026-11-02', created_at: at('2026-11-09') },
      ],
      4,
    ),
    { on: 1, of: 2 },
  );
  const rows = [
    { created_at: '2026-11-06T09:00:00Z', feedback_at: '2026-11-06T11:00:00Z' },
    { created_at: '2026-11-13T09:00:00Z', feedback_at: '2026-11-13T15:00:00Z' },
    { created_at: '2026-11-20T09:00:00Z', feedback_at: null },
  ];
  assert.equal(ckReplyHours(rows), 4);
  assert.equal(ckReplyHours([]), null);
  assert.equal(ckHoursWords(4), 'about 4 hours');
  assert.equal(ckHoursWords(0.5), 'within the hour');
  assert.equal(ckHoursWords(50), 'about 2 days');
});

test('who holds a form: by its id, or by kind and title for one set before forms were tracked', () => {
  const cs = [
    { id: 'u:1', kind: 'live', link: 'l1' },
    { id: 'u:2', kind: 'live', link: 'l2' },
    { id: 'u:3', kind: 'live', link: 'l3' },
    { id: 's0', kind: 'sample' },
  ];
  const recs = {
    'u:1': { ck: { fid: 'f1', title: 'Renamed', qs: [{ t: 'a' }] } },
    'u:2': { ck: { title: 'Weekly', qs: [{ t: 'a' }] } },
    'u:3': { ck: { fid: 'f2', title: 'Weekly', qs: [{ t: 'a' }] }, consult: { fid: 'f1', qs: [{ t: 'b' }] } },
    s0: { ck: { fid: 'f1', qs: [{ t: 'a' }] } },
  };
  const f = { id: 'f1', kind: 'checkin', title: 'Weekly' };
  assert.deepEqual(
    formHolders(cs, recs, f).map(c => c.id),
    ['u:1', 'u:2'],
  );
  assert.deepEqual(formHolders(cs, recs, { ...f, kind: 'blank' }), []);
});

test('a section heading is tidied, and a blank one is no heading', () => {
  assert.deepEqual(secClean({ t: 'Sleep?', sec: '  Your   week ' }), { t: 'Sleep?', sec: 'Your week' });
  assert.deepEqual(secClean({ t: 'Sleep?', sec: '  ' }), { t: 'Sleep?' });
  assert.deepEqual(secClean({ t: 'Sleep?' }), { t: 'Sleep?' });
  assert.equal(secClean({ t: 'a', sec: 'x'.repeat(90) }).sec.length, 60);
});

test("a form's answers as a CSV: a row an answer, a formula kept as text", () => {
  const list = [
    {
      id: 'a',
      answers: [
        { q: 'Energy, 1 to 5', a: '4' },
        { q: 'Notes', a: '=SUM(A1)' },
      ],
    },
    { id: 'b', answers: [{ q: 'Energy, 1 to 5', a: '2' }] },
  ];
  const csv = ckAnswersCsv(list, k => [k.id === 'a' ? 'Aoife' : 'Brian', '2026-12-14']);
  assert.deepEqual(csv.split('\r\n'), [
    'Client,Date,"Energy, 1 to 5",Notes',
    "Aoife,2026-12-14,4,'=SUM(A1)",
    'Brian,2026-12-14,2,',
  ]);
});
