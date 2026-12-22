// Changing a form by talking to Ember AI: what the words ask for, what stays with a question, and what changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formAsk, formOut, formIn, formDiff, formNames } from '../src/app/formtalk.js';

const KINDS = { long: 'A written answer', scale: '1 to 10', yn: 'Yes or no' };
const was = [
  { t: 'How was your energy this week?', k: 'scale', r: 1, sec: 'Your week' },
  { t: 'Did you train away from home?', k: 'yn' },
  { t: 'Where did you train?', k: 'text', if: { q: 'Did you train away from home?', v: 'Yes' } },
  { t: 'What is your main goal?', k: 'one', o: ['Fat loss', 'Muscle'], f: 'goal', sec: 'What you want' },
  { t: 'How many hours did you sleep?', k: 'num', u: 'hours', w: 'sl' },
];
const plain = qs => JSON.parse(formOut('', qs)).qs;

test('the words say which kind of form and how long', () => {
  assert.deepEqual(formAsk('A weekly check-in for fat-loss clients'), { kind: 'checkin', n: 8 });
  assert.deepEqual(formAsk('A short consultation form for a new client'), { kind: 'consult', n: 5 });
  assert.deepEqual(formAsk('a daily check-in, ten questions'), { kind: 'daily', n: 6 });
  assert.equal(formAsk('A self check-in on mindset').kind, 'self');
  assert.equal(formAsk('Seven simple questions about sleep').n, 7);
  for (const t of ['a PAR-Q', 'a health screening form', 'medical history questionnaire'])
    assert.equal(formAsk(t).kind, 'screen', t);
});

test('a question that stands keeps what the coach set on it, and is not marked', () => {
  assert.deepEqual(formIn(was, plain(was)), was);
});

test('a reworded question keeps its link, section and Wellness; what hangs on it follows', () => {
  const got = plain(was);
  got[1].t = 'Did you train away from home this week?';
  got[4].t = 'How many hours did you sleep a night?';
  const out = formIn(was, got);
  assert.equal(out[1].ai, 1);
  assert.deepEqual(out[2].if, { q: 'Did you train away from home this week?', v: 'Yes' });
  assert.equal(out[2].ai, undefined);
  assert.equal(out[4].w, 'sl');
  assert.deepEqual(formDiff({ title: 'A', qs: was }, { title: 'A', qs: out }, KINDS).lines, [
    'Reworded “Did you train away from home?” to “Did you train away from home this week?”',
    'Reworded “How many hours did you sleep?” to “How many hours did you sleep a night?”',
  ]);
});

test('a section stays when the question it stood on goes, and "only if" goes with what it hung on', () => {
  const got = plain(was).filter(q => !/energy|away from home/.test(q.t));
  got.push({ t: 'How is your digestion?', k: 'scale' });
  const out = formIn(was, got);
  assert.equal(out[0].t, 'Where did you train?');
  assert.equal(out[0].sec, 'Your week');
  assert.equal(out[0].if, undefined);
  assert.equal(out.at(-1).ai, 1);
  assert.deepEqual(formDiff({ title: 'A', qs: was }, { title: 'A', qs: out }, KINDS).lines, [
    'Added “How is your digestion?”',
    'Took out “How was your energy this week?”',
    'Took out “Did you train away from home?”',
  ]);
});

test('another kind of answer or other choices take the link to the profile off', () => {
  const got = plain(was);
  got[3].o = ['Fat loss', 'Muscle', 'Running a 10k'];
  const out = formIn(was, got);
  assert.equal(out[3].f, undefined);
  assert.equal(out[3].sec, 'What you want');
  assert.deepEqual(formDiff({ title: 'A', qs: was }, { title: 'B', qs: out }, KINDS).lines, [
    'Named “B”',
    'Changed the choices for “What is your main goal?”',
  ]);
});

test("the coach's own long choices are not cut to a draft's length", () => {
  const o = Array.from({ length: 10 }, (_, i) => 'A choice of the coach`s own that is rather long ' + i),
    q = [{ t: 'Pick one', k: 'one', o }],
    out = formIn(q, [{ t: 'Pick one', k: 'one', o: o.slice(0, 8).map(x => x.slice(0, 40)) }]);
  assert.deepEqual(out, q);
});

test('a form is renamed only when asked', () => {
  assert.ok(formNames('call it Monday check-in'));
  assert.ok(!formNames('make it shorter'));
});
