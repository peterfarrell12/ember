// The Marketing rethink's round 3 (capture.js): a quiz's starter, its results and pointers, the result counted
// as the database counts it, and the words for an address another app sends to.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUIZ_STARTER,
  quizResultsClean,
  quizQs,
  quizWhy,
  quizResultOf,
  hookUrl,
  hookLine,
  HOOK_WORDS,
  HOOK_EXAMPLE,
  HOOK_MAX,
} from '../src/app/capture.js';
import { cleanQs, HEALTH_RE } from '../src/app/webpage.js';
import { mktWays } from '../src/app/marketing.js';

test('the starter is a whole quiz, saves as it stands, and asks nothing about health', () => {
  const quiz = quizResultsClean(QUIZ_STARTER.quiz);
  const qs = quizQs(QUIZ_STARTER.qs, cleanQs(QUIZ_STARTER.qs), quiz.results.length);
  assert.equal(quiz.results.length, 3);
  assert.equal(quizWhy(qs, quiz), '');
  assert.ok(qs.every(q => Array.isArray(q.r) && q.r.length === q.opts.length));
  const words = JSON.stringify(QUIZ_STARTER);
  assert.ok(!HEALTH_RE.test(words));
  assert.ok(!/guarantee|lose \d|kg in/i.test(words), 'no promise of a result');
  assert.ok(
    QUIZ_STARTER.qs.length <= 5 && QUIZ_STARTER.qs.every(q => q.opts.length <= 6 && q.opts.every(o => o.length <= 40)),
  );
  assert.ok(QUIZ_STARTER.quiz.results.every(r => r.t.length <= 60 && r.x.length <= 400));
});

test('results: two to four with a title, cut to size', () => {
  assert.equal(quizResultsClean({ results: [{ t: 'Only' }] }), null);
  assert.equal(quizResultsClean({ results: [{ t: 'A' }, { t: '  ' }] }), null);
  const r = quizResultsClean({
    results: [1, 2, 3, 4, 5].map(i => ({ t: 'R' + i + 'x'.repeat(80), x: 'y'.repeat(500) })),
  });
  assert.equal(r.results.length, 4);
  assert.equal(r.results[0].t.length, 60);
  assert.equal(r.results[0].x.length, 400);
});

test('pointers follow the choices by their words, and a question with a choice unpointed keeps none', () => {
  const typed = [
    { q: 'Goal?', k: 'one', opts: ['Strength', '', 'Energy', 'Strength'], r: [1, 0, 0, 0] },
    { q: 'Other?', k: 'one', opts: ['A', 'B'], r: [0, -1] },
    { q: 'Note', k: 'text' },
  ];
  const qs = quizQs(typed, cleanQs(typed), 2);
  assert.deepEqual(qs[0], { q: 'Goal?', k: 'one', opts: ['Strength', 'Energy'], r: [1, 0] });
  assert.deepEqual(qs[1].r, [0, -1], 'a choice left unpointed is kept as a gap');
  assert.equal(qs[2].r, undefined);
  assert.equal(quizWhy(qs, { results: [{ t: 'A' }, { t: 'B' }] }), 'Question 2: choose a result for every choice.');
  assert.equal(
    quizWhy(qs, { results: [{ t: 'A' }, { t: 'B' }] }, [{ t: '' }, { t: 'A' }, { t: 'B' }]),
    'Give every result a title, or remove it.',
  );
  const far = cleanQs([{ q: 'G', k: 'one', opts: ['a', 'b'] }]);
  assert.deepEqual(quizQs([{ q: 'G', k: 'one', opts: ['a', 'b'], r: [0, 3] }], far, 2)[0].r, [0, -1]);
  assert.equal(quizQs([{ q: 'G', k: 'one', opts: ['a', 'b'], r: [-1, -1] }], far, 2)[0].r, undefined);
  assert.match(quizWhy([{ q: 'x', k: 'text' }], { results: [{ t: 'A' }, { t: 'B' }] }), /Point every choice/);
  assert.match(quizWhy(qs, null), /two results/);
});

test('the result is the one most chosen, the first of those tied, as the database counts it', () => {
  const quiz = QUIZ_STARTER.quiz;
  const qs = QUIZ_STARTER.qs;
  assert.equal(
    quizResultOf(qs, quiz, ['Get stronger', 'I eat fairly well, but I hardly train', 'Time and tiredness']).t,
    'Start with your training',
  );
  assert.equal(
    quizResultOf(qs, quiz, ['Lose some body fat', 'I eat fairly well, but I hardly train', 'Time and tiredness']).t,
    'Start with your food',
  );
  assert.equal(quizResultOf(qs, quiz, ['nothing', '', '']), null);
});

test('an address for other apps: its link, its line, its words and the example', () => {
  assert.equal(hookUrl('https://embertrain.com', 'a'.repeat(36)), 'https://embertrain.com/_in/' + 'a'.repeat(36));
  assert.equal(hookLine({ n: 0 }), 'Nothing sent yet');
  assert.equal(
    hookLine({ n: 3, last_at: '2026-12-21T10:00:00Z' }, () => '21 Dec'),
    '3 sent, last 21 Dec',
  );
  assert.equal(HOOK_MAX, 5);
  assert.match(HOOK_WORDS.once, /cannot be shown again/);
  assert.match(HOOK_WORDS.health, /leaves out/);
  assert.match(HOOK_WORDS.mail, /enquiry/);
  const ex = JSON.parse(HOOK_EXAMPLE);
  assert.ok(ex.email.endsWith('@example.com') && ex.first_name);
  assert.ok(!/!/.test(Object.values(HOOK_WORDS).join(' ')));
});

test('Capture lists a quiz and other apps among the ways in', () => {
  const w = mktWays({ quizzes: 1, hooks: 2 });
  const q = w.find(x => x.k === 'quiz'),
    a = w.find(x => x.k === 'apps');
  assert.equal(q.st.w, '1 on your page');
  assert.equal(a.st.w, '2 addresses');
  assert.equal(mktWays({}).find(x => x.k === 'apps').st.on, false);
  const wait = mktWays({ hooks: 1, hooksWait: true }).find(x => x.k === 'apps').st;
  assert.equal(wait.w, '1 address, not open yet');
  assert.equal(wait.tone, 'wait');
  assert.equal(w[w.length - 1].k, 'hand');
});
