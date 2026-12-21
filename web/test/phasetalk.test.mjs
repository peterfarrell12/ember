// Building a phase by talking to Ember AI: the check on its reply, the reply laid into the phase, what changed,
// and what Ember AI is told. (08vu-phasetalk.js has the screens.)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  phaseTalkCheck,
  phaseLibrary,
  phaseOut,
  phaseKeep,
  phaseIn,
  phaseLeft,
  phaseDiff,
} from '../src/app/phasetalk.js';

const have = {
  lessons: [
    { id: 'l1', t: 'Why motivation fades' },
    { id: 'l2', t: 'Eating out' },
  ],
  forms: [{ id: 'f1', t: 'Weekly check-in', qs: [{ t: 'How was it?', k: 'long' }] }],
  menus: [{ id: 'm1', t: 'A week at 2,000' }],
  wos: [{ t: 'Base: Day A', name: 'Day A', its: [{ ex: 'squat', name: 'Squat', sets: 3, reps: '8' }] }],
};
let n = 0;
const o = { line: s => ({ ex: s, name: s, sets: 3, reps: '10' }), id: () => 'x' + ++n };
const blank = { title: '', about: '', every: 2, order: 'day', stages: [], steps: [], wk: {} };
const draft = phaseTalkCheck({
  say: 'Four weeks.',
  title: 'Fresh start',
  about: 'Four weeks to build the habits.',
  every: 2,
  stages: [{ week: 1, name: 'Settle in' }],
  steps: [
    { k: 'lesson', on: [1], item: 1 },
    {
      k: 'lesson',
      on: [3],
      t: 'Plan the week',
      words: 'Pick two meals.\n\nWrite them down.',
      key: 'Plan',
      q: 'Which two?',
    },
    { k: 'habit', on: [1], t: 'Drink 2 litres of water', why: 'It is easy to forget.', days: 14 },
    { k: 'stat', on: [1, 8, 15], w: 1 },
    { k: 'form', on: [7], item: 1 },
    { k: 'workout', on: [2, 9], item: 1 },
    { k: 'menu', on: [1], item: 9 },
  ],
});
const first = phaseIn(draft, blank, have, { ...o, ask: 'four weeks' });

test('a reply is checked: a question, a phase, or nothing', () => {
  assert.deepEqual(phaseTalkCheck({ q: 'How many weeks?' }), { q: 'How many weeks?' });
  assert.equal(phaseTalkCheck({ steps: [] }), null);
  assert.equal(phaseTalkCheck('x'), null);
  const r = phaseTalkCheck({
    steps: [
      { k: 'note', on: [1, 1, 500], t: 'Well done' },
      { k: 'lesson', on: [2], t: 'No words' },
      { k: 'shout', on: [2], t: 'x' },
      { k: 'note', t: 'no day' },
    ],
  });
  assert.equal(r.steps.length, 1);
  assert.deepEqual(r.steps[0].on, [1]);
});

test('a sentence that promises a result is dropped and the rest is kept', () => {
  const r = phaseTalkCheck({
    about: 'A calm start. You are guaranteed to lose 5 kg in a month.',
    steps: [{ k: 'message', on: [1], t: 'Welcome. This is a miracle.' }],
  });
  assert.equal(r.about, 'A calm start.');
  assert.equal(r.steps[0].t, 'Welcome.');
});

test('a first draft uses what the coach has by its number, and says what it could not find', () => {
  assert.equal(first.title, 'Fresh start');
  assert.deepEqual(first.stages, [{ d: 0, n: 'Settle in' }]);
  const by = k => first.steps.filter(s => s.k === k);
  assert.deepEqual(
    by('lesson').map(s => [s.iid || '', s.t || '', s.d]),
    [
      ['l1', '', 0],
      ['', 'Plan the week', 2],
    ],
  );
  assert.deepEqual(
    by('stat').map(s => s.d),
    [0, 7, 14],
  );
  assert.deepEqual(by('form')[0].qs, have.forms[0].qs);
  assert.equal(by('workout')[0].w, by('workout')[1].w, 'one workout kept once, on two days');
  assert.equal(first.wk[by('workout')[0].w].t, 'Day A');
  assert.equal(by('menu').length, 0);
  assert.match(phaseLeft(first.left), /One step named something that is not in your Library/);
});

test('a step kept by its number keeps everything the coach put in it; the difference is worked out', () => {
  const out = JSON.parse(phaseOut(phaseKeep(first), id => have.lessons.find(x => x.id === id)?.t || ''));
  assert.deepEqual(out.steps[0].on, [1]);
  const water = out.steps.find(s => s.k === 'habit').n,
    plan = out.steps.find(s => s.t === 'Plan the week').n;
  const r = phaseTalkCheck({
    title: 'Another name',
    steps: out.steps
      .filter(s => s.n !== water)
      .map(s => ({ n: s.n, on: s.n === plan ? [5] : s.on }))
      .concat([{ k: 'note', on: [28], t: 'That is four weeks.' }]),
  });
  const next = phaseIn(r, phaseKeep(first), have, { ...o, ask: 'drop the water, move the planning lesson' });
  assert.equal(next.title, 'Fresh start', 'the name is not changed unless it was asked for');
  const lesson = next.steps.find(s => s.t === 'Plan the week');
  assert.equal(lesson.nt, 'Pick two meals.\n\nWrite them down.');
  assert.equal(lesson.d, 4);
  assert.deepEqual(next.steps.find(s => s.k === 'form').qs, have.forms[0].qs);
  const d = phaseDiff(phaseKeep(first), next);
  assert.deepEqual(d.lines, [
    'Added Note: That is four weeks., day 28',
    'Took off Habit: Drink 2 litres of water, day 1',
    'Moved Lesson: Plan the week from day 3 to day 5',
  ]);
  assert.equal(d.marks.length, 2);
});

test('nothing changed is said by comparing, whatever Ember AI says', () => {
  const out = JSON.parse(phaseOut(phaseKeep(first)));
  const same = phaseIn(
    phaseTalkCheck({ say: 'I changed everything', steps: out.steps.map(s => ({ n: s.n, on: s.on })) }),
    phaseKeep(first),
    have,
    { ...o, ask: 'x' },
  );
  assert.deepEqual(phaseDiff(phaseKeep(first), same).lines, []);
});

test("titles go without a client's name in them", () => {
  const s = phaseLibrary({ ...have, wos: [{ t: 'Aoife Byrne strength: Day 1', its: [] }] }, ['Aoife Byrne']);
  assert.ok(!/Aoife|Byrne/.test(s));
  assert.match(s, /a client strength: Day 1/);
  assert.ok(!/How was it/.test(s), "a form's questions are not sent");
});
