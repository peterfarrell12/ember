// Adding a client in one screen: what the sheet says will happen next, read only from what the coach set.
//   cd web && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextSteps, firstTimeline, fullName, START_WHY, START_WHAT } from '../src/app/addclient.js';
import { ACTS } from '../../supabase/functions/_shared/automations.js';

test('a name from the two boxes, kept to forty characters', () => {
  assert.equal(fullName(' Aoife ', 'Byrne'), 'Aoife Byrne');
  assert.equal(fullName('Aoife', ''), 'Aoife');
  assert.equal(fullName('A'.repeat(30), 'B'.repeat(30)).length, 40);
});

test('with nothing set, only the invitation is promised', () => {
  const s = nextSteps({ name: 'Aoife' });
  assert.deepEqual(
    s.map(x => x.k),
    ['invite'],
  );
  assert.match(s[0].t, /link and a code/);
});

test('everything set, in the order it happens, with the rules by day', () => {
  const s = nextSteps({
    name: 'Aoife Byrne',
    email: true,
    consult: 'Consultation',
    msg: 'Welcome aboard, {name}.',
    photos: true,
    ck: { title: 'Weekly', day: 'Monday' },
    prog: '3-day full body',
    pkg: { name: 'The Optimised Lifestyle', mon: false },
    rules: [
      { kind: 'joined', n: 56, act: 'msg', body: 'Eight weeks in, {name}.' },
      { kind: 'joined', n: 28, act: 'coach', body: "Book {name}'s review call." },
      { kind: 'birthday', act: 'msg', body: 'Happy birthday.' },
      { kind: 'quiet', n: 3, act: 'msg', body: 'Hi', enabled: false },
    ],
    acts: ACTS,
  });
  assert.deepEqual(
    s.map(x => x.k),
    ['invite', 'consult', 'msg', 'photos', 'ck', 'prog', 'pkg', 'rule', 'rule', 'more'],
  );
  assert.match(s[0].t, /Aoife/);
  assert.match(s[2].t, /Welcome aboard, Aoife\./);
  assert.match(s[3].t, /private until they choose/);
  assert.match(s[4].t, /each Monday/);
  assert.match(s[5].t, /offered to them to accept/);
  assert.equal(s[7].when, 'Day 28');
  assert.match(s[7].t, /^A reminder for you: Book Aoife's review call\./);
  assert.equal(s[8].when, 'Day 56');
  assert.match(s[9].t, /^1 more rule/); // the one switched off is not counted
});

test('a package that waits for Monday says so', () => {
  const s = nextSteps({ pkg: { name: 'Ignite', mon: true } });
  assert.equal(s[1].when, 'The Monday after');
});

test('the start request asks for photos and measurements only, with a line that fits the card', () => {
  assert.deepEqual(START_WHAT, ['photo', 'meas']);
  assert.ok(START_WHY.length <= 120);
});

test('one timeline through the first fortnight: the package and the first check-in on their days', () => {
  const steps = nextSteps({
    name: 'Aoife',
    msg: 'Welcome {name}',
    pkg: { name: 'Ignite', mon: true },
    rules: [
      { kind: 'joined', n: 3, act: 'msg', body: 'How is it going?' },
      { kind: 'joined', n: 28, act: 'coach', body: 'Review' },
    ],
  });
  const days = firstTimeline(steps, {
    pkgStart: 2,
    pkgSteps: [
      { d: 0, k: 'lesson', t: 'Start here' },
      { d: 5, k: 'habit', t: 'Water' },
      { d: 20, k: 'note', t: 'Too late' },
    ],
    ckFirst: 4,
    names: { lesson: 'Lesson', habit: 'Habit' },
  });
  assert.deepEqual(
    days.map(g => [g.d, g.when, g.items.map(i => i.k)]),
    [
      [-1, 'Now', ['invite']],
      [0, 'When they accept', ['msg']],
      [2, 'Day 2', ['pkg', 'pkg:lesson']],
      [3, 'Day 3', ['rule']],
      [4, 'Day 4', ['ckdue']],
      [7, 'Day 7', ['pkg:habit']],
    ],
  );
  assert.equal(days[2].items[1].t, 'Lesson: Start here');
  // with nothing after the fortnight, and no check-in set, nothing is invented
  assert.deepEqual(
    firstTimeline(nextSteps({ name: 'B' })).map(g => g.d),
    [-1],
  );
});
