// A consultation's answers read back into a client's profile, and the question bank: worked out on the device, no AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FORM_LINKS,
  FORM_BANK,
  linkValue,
  linkWords,
  consultLinks,
  linkChanges,
  linkNote,
  linkQuestion,
  bankQuestion,
  stepForm,
  linkAge,
} from '../src/app/formlink.js';

test('every linked choice reads back as itself', () => {
  for (const [k, L] of Object.entries(FORM_LINKS)) {
    if (!L.o) continue;
    for (const o of L.o) assert.notEqual(linkValue(k, o), null, `${k}: ${o}`);
  }
  assert.equal(linkValue('days', '6 or more'), 6);
  assert.equal(linkValue('len', '75 minutes or more'), 75);
  assert.equal(linkValue('kit', 'Dumbbells and a bench'), 'db');
  assert.equal(linkValue('lvl', 'Several years'), 'adv');
  assert.deepEqual(linkValue('limits', 'Knee, Lower back'), ['knee', 'back']);
  assert.deepEqual(linkValue('limits', 'None of these'), []);
});

test('answers that say nothing usable are left alone, never guessed', () => {
  assert.equal(linkValue('days', 'it depends'), null);
  assert.equal(linkValue('lvl', 'a while'), null);
  assert.equal(linkValue('limits', 'my neck sometimes'), null);
  assert.equal(linkValue('dob', '1990-02-30'), null);
  assert.equal(linkValue('goal', '   '), null);
  // a form written before the link was made, in plain words
  assert.equal(linkValue('kit', 'A gym, At home with weights'), 'gym');
  assert.equal(linkValue('len', 'about 50'), 45);
});

test('words for each value', () => {
  assert.equal(linkWords('days', 1), '1 day a week');
  assert.equal(linkWords('limits', []), 'Nothing to work around');
  assert.equal(linkWords('dob', '1990-03-12', '2026-12-07'), '12 Mar 1990, 36');
  assert.equal(linkAge('1990-12-08', '2026-12-07'), 35);
});

test('the newest consultation with linked answers is the one read', () => {
  const cks = [
    { id: 'a', kind: 'consult', created_at: '2026-10-01', answers: [{ q: 'Days?', a: '3', f: 'days' }] },
    {
      id: 'b',
      kind: 'consult',
      created_at: '2026-11-01',
      answers: [
        { q: 'Days?', a: '4', f: 'days' },
        { q: 'Kit?', a: 'Full gym', f: 'kit' },
        { q: 'Kit again?', a: 'Bodyweight only', f: 'kit' },
        { q: 'Plain', a: 'hello' },
      ],
    },
    { id: 'c', kind: 'checkin', created_at: '2026-12-01', answers: [{ q: 'x', a: '5', f: 'days' }] },
  ];
  const r = consultLinks(cks);
  assert.equal(r.id, 'b');
  assert.deepEqual(
    r.links.map(x => [x.f, x.v]),
    [
      ['days', 4],
      ['kit', 'gym'],
    ],
  );
  assert.equal(consultLinks([{ kind: 'consult', answers: [{ q: 'x', a: 'y' }] }]), null);
});

test('what copying would change', () => {
  const links = [
    { f: 'days', v: 4 },
    { f: 'limits', v: ['back', 'knee'] },
    { f: 'goal', v: 'Run 10 km' },
    { f: 'foods', v: 'Mushrooms' },
  ];
  const rec = {
    tp: { days: 4, limits: ['knee'] },
    goals: [{ t: 'run 10 km' }],
    notes: [{ t: linkNote('foods', 'Mushrooms') }],
  };
  assert.deepEqual(
    linkChanges(links, rec).map(x => [x.f, x.has]),
    [
      ['days', true],
      ['limits', false],
      ['goal', true],
      ['foods', true],
    ],
  );
  assert.equal(linkChanges([{ f: 'limits', v: [] }], {})[0].has, true);
});

test('a linked question keeps the coach wording and takes the link choices', () => {
  const q = linkQuestion('kit', { t: 'Where do you train?', r: 1 });
  assert.equal(q.t, 'Where do you train?');
  assert.equal(q.k, 'one');
  assert.deepEqual(q.o, FORM_LINKS.kit.o);
  assert.equal(q.r, 1);
  assert.equal(linkQuestion('goal').t, FORM_LINKS.goal.t);
});

test('the question bank', () => {
  const all = FORM_BANK.flatMap(g => g.qs);
  assert.ok(all.length >= 40, 'about forty questions');
  const ts = all.map(q => q.t);
  assert.equal(new Set(ts).size, ts.length, 'no question twice');
  const kinds = ['long', 'text', 'num', 'scale', 'scale5', 'one', 'many', 'yn', 'date', 'meas', 'photo'];
  for (const q of all) {
    assert.ok(kinds.includes(q.k), q.t);
    assert.ok(q.t.length <= 160, q.t);
    if (q.k === 'one' || q.k === 'many') assert.ok(q.o && q.o.length >= 2, q.t);
    if (q.f) {
      assert.ok(FORM_LINKS[q.f], q.t);
      assert.equal(q.k, FORM_LINKS[q.f].k, q.t);
    }
  }
  // every part of the profile can be found in the bank
  for (const k of Object.keys(FORM_LINKS))
    assert.ok(
      all.some(q => q.f === k),
      k,
    );
  // linked only in a consultation, and only once
  const b = all.find(q => q.f === 'days');
  assert.equal(bankQuestion(b, 'consult', []).f, 'days');
  assert.equal(bankQuestion(b, 'consult', [{ f: 'days' }]).f, undefined);
  assert.equal(bankQuestion(b, 'checkin', []).f, undefined);
  assert.notEqual(bankQuestion(b, 'consult', []).o, b.o, 'a copy, not the bank list itself');
});

test('one question a screen on a phone, for four or more', () => {
  assert.equal(stepForm(4, true), true);
  assert.equal(stepForm(3, true), false);
  assert.equal(stepForm(10, false), false);
});
