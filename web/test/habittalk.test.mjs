// Setting habits by talking to Ember AI (Plan 10, 7 Dec 2026): the server's check on what comes back, the habit
// a draft becomes, what changed between two drafts, and who a description of a group means. The prompt is
// checked to carry nothing about a client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  habitTalkCheck,
  HT_MAX_HABITS,
  startOf,
  toHabit,
  weeksOf,
  talkDraftJson,
  habitsDiff,
  audienceOf,
  daysWords,
  htHistory,
} from '../src/app/habittalk.js';
import { cleanHabit, weekdayOf } from '../src/app/habits.js';
import { TASKS } from '../src/app/ai-tasks.js';

test('a reply is a question, or habits with who they are for; anything else is refused', () => {
  assert.equal(habitTalkCheck(null), null);
  assert.equal(habitTalkCheck([]), null);
  assert.equal(habitTalkCheck({ hello: 1 }), null);
  assert.deepEqual(habitTalkCheck({ q: 'Which days?' }), { q: 'Which days?' });
  const r = habitTalkCheck({
    say: 'One habit, Wednesday and Friday, for six weeks.',
    habits: [{ n: 'Walk for 10 minutes after dinner', k: 'tick', days: [2, 4], weeks: 6, start: 'today' }],
    who: { sex: 'f', words: 'Female clients' },
  });
  assert.equal(r.habits.length, 1);
  assert.deepEqual(r.habits[0].days, [2, 4]);
  assert.equal(r.habits[0].weeks, 6);
  assert.deepEqual(r.who, { sex: 'f', words: 'Female clients' });
});

test('the check cleans what it is given: kinds, days by name, limits, and an unknown who is everyone', () => {
  const r = habitTalkCheck({
    habits: [
      { n: 'Drink water', k: 'amt', amt: 2, u: 'litres', days: ['Mon', 'tuesday', 9, 'x'] },
      { n: 'Three runs', k: 'wk', x: 3, days: [] },
      { n: 'Every day as a week count', k: 'wk', x: 7, days: [] },
      { n: 'No amount', k: 'amt', amt: 0 },
      { n: '', k: 'tick' },
      { n: 'Odd kind', k: 'dance', tod: 'noon', weeks: 99, start: 'someday' },
    ],
    who: 'all my clients',
  });
  assert.deepEqual(r.habits[0], {
    n: 'Drink water',
    why: '',
    k: 'amt',
    days: [0, 1],
    amt: 2,
    u: 'litres',
    weeks: 0,
    start: 'today',
  });
  assert.equal(r.habits[1].k, 'wk');
  assert.equal(r.habits[1].x, 3);
  assert.equal(r.habits[2].k, 'tick', 'seven times a week on every day is simply every day');
  assert.equal(r.habits[3].k, 'tick', 'an amount of nothing is a tick');
  assert.equal(r.habits.length, 5, 'a habit with no name is dropped');
  assert.equal(r.habits[4].k, 'tick');
  assert.equal(r.habits[4].tod, undefined);
  assert.equal(r.habits[4].weeks, 52);
  assert.equal(r.habits[4].start, 'today');
  assert.deepEqual(r.who, { all: 1, words: 'Everyone' });
  const many = habitTalkCheck({ habits: Array.from({ length: 9 }, (_, i) => ({ n: 'H' + i })) });
  assert.equal(many.habits.length, HT_MAX_HABITS);
});

test('who: tags, a programme and names are kept, and nothing that names a figure', () => {
  const r = habitTalkCheck({
    habits: [{ n: 'Sleep 8 hours' }],
    who: { tags: ['Ignite', ''], prog: 'Strength', names: ['Aoife'], sex: 'x', kg: 80, words: 'Ignite on Strength' },
  });
  assert.deepEqual(r.who, { tags: ['Ignite'], prog: 'Strength', names: ['Aoife'], words: 'Ignite on Strength' });
});

test('a draft starts today, on the coming Monday or a date ahead, and runs its weeks', () => {
  const t = '2026-12-09'; // a Wednesday
  assert.equal(weekdayOf(t), 2);
  assert.equal(startOf('today', t), t);
  assert.equal(startOf('monday', t), '2026-12-14');
  assert.equal(startOf('monday', '2026-12-14'), '2026-12-14');
  assert.equal(startOf('2026-12-20', t), '2026-12-20');
  assert.equal(startOf('2026-12-01', t), t, 'never in the past');
  const h = cleanHabit(toHabit({ n: 'Walk', why: '', k: 'tick', days: [2, 4], weeks: 6, start: 'today' }, t, 'h1'));
  assert.equal(h.from, t);
  assert.equal(h.to, '2027-01-19');
  assert.equal(weeksOf(h), 6);
  const a = cleanHabit(toHabit({ n: 'Water', k: 'amt', amt: 8, u: 'glasses', days: [], weeks: 0 }, t, 'h2'));
  assert.equal(a.k, 'amt');
  assert.equal(a.amt, 8);
  assert.equal(a.to, '');
  assert.equal(weeksOf(a), 0);
});

test('what Ember AI is given to change: the habits and who, never an id', () => {
  assert.equal(talkDraftJson([], null), 'none');
  const t = '2026-12-09',
    h = cleanHabit(toHabit({ n: 'Walk', k: 'tick', days: [2, 4], weeks: 6, start: 'today' }, t, 'h-secret')),
    j = talkDraftJson([{ ...h, lib: 'L123' }], { sex: 'f', words: 'Female clients' });
  assert.doesNotMatch(j, /h-secret|L123/);
  assert.deepEqual(JSON.parse(j), {
    habits: [{ n: 'Walk', why: '', k: 'tick', days: [2, 4], weeks: 6, start: t }],
    who: { sex: 'f', words: 'Female clients' },
  });
});

test('what changed is worked out by comparing the two drafts', () => {
  const t = '2026-12-09',
    mk = d => cleanHabit(toHabit({ k: 'tick', days: [], weeks: 0, start: 'today', ...d }, t, 'x' + d.n));
  const a = [mk({ n: 'Walk', days: [2, 4], weeks: 6 }), mk({ n: 'Water' })],
    b = [mk({ n: 'Walk', days: [0, 2, 4], weeks: 8 }), mk({ n: 'Sleep' })];
  assert.deepEqual(habitsDiff(a, b), [
    '"Walk": days to Mon, Wed and Fri, length to 8 weeks',
    'Added "Sleep"',
    'Removed "Water"',
  ]);
  assert.deepEqual(habitsDiff(a, a), []);
  assert.equal(daysWords([0, 1, 2, 3, 4]), 'Weekdays');
  assert.equal(daysWords([]), 'Every day');
});

const people = [
  { id: 'a', name: 'Aoife Brennan', tags: ['Ignite'], sex: 'f', prog: 'Strength 4 day' },
  { id: 'b', name: 'Conor Devlin', tags: [], sex: 'm', prog: '' },
  { id: 'c', name: 'Niamh Kilroy', tags: ['ignite'], sex: null, prog: 'Strength 4 day' },
  { id: 'd', name: 'Sinead Fahy', tags: [], sex: 'f', prog: 'Run club' },
];

test('who a description means: everyone, a sex only where it is shared, tags, a programme, names', () => {
  assert.deepEqual(audienceOf(people, { all: 1 }).hit, ['a', 'b', 'c', 'd']);
  const f = audienceOf(people, { sex: 'f', words: 'Female clients' });
  assert.deepEqual(f.hit, ['a', 'd']);
  assert.deepEqual(f.unknown, [{ id: 'c', why: 'Does not share Weight' }], 'never guessed');
  assert.deepEqual(audienceOf(people, { tags: ['IGNITE'] }).hit, ['a', 'c'], 'a tag in any case');
  const fi = audienceOf(people, { tags: ['Ignite'], sex: 'f' });
  assert.deepEqual([fi.hit, fi.unknown.map(x => x.id)], [['a'], ['c']], 'all must hold');
  assert.deepEqual(audienceOf(people, { prog: 'strength' }).hit, ['a', 'c']);
  assert.deepEqual(audienceOf(people, { tags: ['Nope'] }).unmatched, ['Nope']);
  const n = audienceOf(people, { names: ['Aoife', 'conor devlin', 'Zed'] });
  assert.deepEqual([n.hit, n.unmatched], [['a', 'b'], ['Zed']]);
});

test('the prompt carries the coach words, the draft and tag names, and no client', () => {
  const t = TASKS.habit_talk;
  assert.ok(t, 'the task exists');
  assert.equal(t.check, habitTalkCheck);
  assert.deepEqual(t.vars, ['ask', 'talk', 'draft', 'tags', 'today']);
  const p = t.build({
    ask: 'Female clients: walk Wed and Fri for 6 weeks',
    talk: '',
    draft: 'none',
    tags: 'Ignite, Pilot',
    today: '2026-12-09',
  });
  assert.match(p, /What the coach asks now: Female clients: walk Wed and Fri for 6 weeks/);
  assert.match(p, /The coach's tags: Ignite, Pilot\./);
  assert.match(p, /Today is 2026-12-09/);
  assert.match(p, /never a list you make up/);
  assert.doesNotMatch(p, /The habits and who they are for now/);
  const c = t.build({
    ask: 'Make it 8 weeks',
    talk: 'Coach: x',
    draft: '{"habits":[]}',
    tags: '',
    today: '2026-12-09',
  });
  assert.match(c, /The habits and who they are for now, as JSON: \{"habits":\[\]\}/);
  assert.match(c, /The coach's tags: none\./);
  assert.equal(
    htHistory([
      { who: 'me', t: 'a' },
      { who: 'ai', t: 'b', err: 1 },
      { who: 'ai', t: 'c' },
    ]),
    'Coach: a\nEmber AI: c',
  );
});
