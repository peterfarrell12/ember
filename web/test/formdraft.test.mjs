// The check on a form Ember AI drafted: only Ember's own kinds of question, within the builder's limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formDraftCheck, FORM_DRAFT_MAX, FORM_DRAFT_KINDS } from '../src/app/formdraft.js';

test('a good draft passes, tidied', () => {
  const got = formDraftCheck({
    title: '  Weekly   check-in ',
    qs: [
      { t: 'How was the week?', k: 'scale', r: true },
      { t: 'Hours of sleep', k: 'num', u: 'hours' },
      { t: 'Where did you train?', k: 'many', o: ['Gym', 'Home', 'Gym', ''] },
    ],
  });
  assert.deepEqual(got, {
    title: 'Weekly check-in',
    qs: [
      { t: 'How was the week?', k: 'scale', r: 1 },
      { t: 'Hours of sleep', k: 'num', u: 'hours' },
      { t: 'Where did you train?', k: 'many', o: ['Gym', 'Home'] },
    ],
  });
});

test('unknown kinds, empty choices, repeats and empty text are dropped; nothing usable is null', () => {
  const got = formDraftCheck({
    qs: [
      { t: 'Upload a file', k: 'file' },
      { t: 'Pick one', k: 'one', o: ['Only'] },
      { t: 'ok', k: 'long' },
      { t: 'What went well?', k: 'long' },
      { t: 'what went well?', k: 'text' },
      null,
    ],
  });
  assert.deepEqual(got, { title: 'Check-in', qs: [{ t: 'What went well?', k: 'long' }] });
  assert.equal(formDraftCheck({ qs: [{ t: 'x', k: 'html' }] }), null);
  assert.equal(formDraftCheck('[]'), null);
  assert.equal(formDraftCheck(null), null);
});

test('long text is cut and a draft holds at most as many questions as a form can have', () => {
  const qs = Array.from({ length: 40 }, (_, i) => ({ t: 'Question number ' + i + ' ' + 'x'.repeat(300), k: 'long' }));
  const got = formDraftCheck({ title: 'T'.repeat(200), qs });
  assert.equal(got.qs.length, FORM_DRAFT_MAX);
  assert.ok(got.qs.every(q => q.t.length <= 160));
  assert.equal(got.title.length, 60);
});

test('Ember AI never drafts a health screening', () => {
  assert.ok(!FORM_DRAFT_KINDS.includes('screen'));
});

test('a draft that names its parts another way is read for what it plainly is (the live set-up lost both forms to this)', () => {
  const got = formDraftCheck({
    title: 'Weekly check-in',
    questions: [
      { question: 'How was your energy this week?', type: 'scale', required: true },
      { q: 'What got in the way?', kind: 'single', options: ['Time', 'Sleep'] },
      { text: 'Hours slept', type: 'number', unit: 'hours' },
      'Anything else I should know?',
      { question: 'Not a kind Ember has', type: 'matrix' },
    ],
  });
  assert.deepEqual(got, {
    title: 'Weekly check-in',
    qs: [
      { t: 'How was your energy this week?', k: 'scale', r: 1 },
      { t: 'What got in the way?', k: 'one', o: ['Time', 'Sleep'] },
      { t: 'Hours slept', k: 'num', u: 'hours' },
      { t: 'Anything else I should know?', k: 'long' },
    ],
  });
});
