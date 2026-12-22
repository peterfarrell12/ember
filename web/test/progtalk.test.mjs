// Building a programme by talking to Ember AI: the check on a reply, what changed between two versions, what a
// coach put on an exercise staying with it, and the part of the exercise list a change is sent with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  programmeTalkCheck,
  talkKind,
  talkDraft,
  talkHistory,
  talkMerge,
  talkDiff,
  talkCatalog,
  TALK_LINES,
} from '../src/app/progtalk.js';
import { TALK_ST } from '../../supabase/functions/_shared/programme-talk.js';
import { ST_PICK } from '../src/app/progplan.js';
import { TASKS } from '../src/app/ai-tasks.js';

const LIB = [
  { id: 'gob', n: 'Goblet squat', g: 'legs', eq: 'db' },
  { id: 'box', n: 'Box squat', g: 'legs', eq: 'db' },
  { id: 'bsq', n: 'Back squat', g: 'legs', eq: 'bb' },
  { id: 'rdl', n: 'Romanian deadlift', g: 'legs', eq: 'db' },
  { id: 'gb', n: 'Glute bridge', g: 'glutes', eq: 'bw' },
  { id: 'dbp', n: 'Dumbbell bench press', g: 'chest', eq: 'db' },
  { id: 'bbp', n: 'Bench press', g: 'chest', eq: 'bb' },
  { id: 'row', n: 'One-arm dumbbell row', g: 'back', eq: 'db' },
  { id: 'pl', n: 'Plank', g: 'core', eq: 'bw' },
  { id: 'lp', n: 'Leg press', g: 'legs', eq: 'machine' },
];
const name = it => (LIB.find(e => e.id === it.ex) || { n: it.ex }).n;
const find = (ex, n) =>
  (LIB.find(e => e.id === ex) || LIB.find(e => e.n.toLowerCase() === n.toLowerCase()) || {}).id || '';
const it = (ex, sets = 3, reps = '8-10', rest = 90, x = {}) => ({ ex, sets, reps, rest, ...x });
const prog = () => ({
  id: 'p1',
  n: 'Upper and lower',
  about: 'Two days',
  weeks: 8,
  tags: ['Beginner'],
  days: [
    { n: 'Upper', focus: 'Push and pull', items: [it('dbp', 4, '6-8', 120, { tempo: '3-1-1' }), it('row')] },
    {
      n: 'Lower',
      focus: 'Legs',
      items: [it('gob', 3, '8-10', 90, { note: 'Heels down', swaps: ['box'] }), it('rdl'), it('pl', 3, '30s', 45)],
    },
  ],
});
const reply = p => ({
  say: 'Done.',
  name: p.n,
  about: p.about,
  weeks: p.weeks,
  days: p.days.map(d => ({
    name: d.n,
    focus: d.focus,
    items: d.items.map(({ ex, sets, reps, rest, note, ss }) => ({
      ex,
      sets,
      reps,
      rest,
      ...(note ? { note } : {}),
      ...(ss ? { ss } : {}),
    })),
  })),
});

test('a reply is a question or a whole programme, and anything else is refused', () => {
  assert.equal(programmeTalkCheck(null), null);
  assert.equal(programmeTalkCheck({ say: 'Here you go' }), null);
  assert.equal(programmeTalkCheck([]), null);
  assert.deepEqual(programmeTalkCheck({ q: ' How many days a week? ' }), { q: 'How many days a week?' });
  const r = programmeTalkCheck({
    say: 'A first draft.',
    name: 'X'.repeat(80),
    weeks: 99,
    days: [
      { name: 'A', items: [{ ex: 'gob', sets: 40, reps: 8, rest: -5, ss: 1 }, { nothing: 1 }, 'x'] },
      { name: 'Empty', items: [] },
    ],
    extra: 'dropped',
  });
  assert.equal(r.name.length, 50);
  assert.equal(r.weeks, 26);
  assert.equal(r.days.length, 1, 'a day with nothing in it is left out');
  assert.deepEqual(
    r.days[0].items,
    [{ ex: 'gob', sets: 10, reps: '8', rest: 0 }],
    'limits hold, and the last exercise runs into nothing',
  );
  assert.equal('extra' in r, false);
  assert.equal(programmeTalkCheck({ days: new Array(12).fill({ name: 'D', items: [{ ex: 'a' }] }) }).days.length, 7);
});

test('the task sends a first draft and a change differently, and never streams unchecked', () => {
  const t = TASKS.programme_talk;
  assert.equal(t.check, programmeTalkCheck);
  assert.deepEqual(t.vars, ['kind', 'who', 'ask', 'talk', 'draft', 'catalog']);
  const first = t.build({
    kind: 'programme',
    who: 'coach',
    ask: 'Four days',
    talk: '',
    draft: 'none',
    catalog: 'gob: Goblet squat',
  });
  assert.match(first, /Write the programme they ask for/);
  assert.match(first, /not a diagnosis/);
  assert.doesNotMatch(first, /The programme now, as JSON/);
  const change = t.build({
    kind: 'workout',
    who: 'me',
    ask: 'Shorter',
    talk: 'You: a session',
    draft: '{"days":[]}',
    catalog: 'x',
  });
  assert.match(change, /Keep every day and every exercise they did not ask to change exactly as it is/);
  assert.match(change, /exactly one day/);
  assert.match(change, /a person build their own training workout/);
  assert.match(change, /The conversation so far:\nYou: a session/);
});

test('which kind the words ask for', () => {
  assert.equal(talkKind('A 30 minute hotel room workout'), 'wo');
  assert.equal(talkKind('a quick circuit for the garden'), 'wo');
  assert.equal(talkKind('A 4-day upper and lower programme'), 'prog');
  assert.equal(talkKind('workouts for 3 days a week'), 'prog');
  assert.equal(talkKind('something for a beginner'), 'prog');
});

test('the draft that is sent holds what a day asks for, set types and tempo included, and nothing else', () => {
  assert.equal(talkDraft({ days: [{ n: 'Day 1', items: [] }] }), 'none');
  const d = JSON.parse(talkDraft(prog()));
  assert.deepEqual(d.days[1].items[0], { ex: 'gob', sets: 3, reps: '8-10', rest: 90, note: 'Heels down' });
  assert.equal(d.days[0].items[0].tempo, '3-1-1', 'Ember AI can now read and set a tempo');
  assert.equal(JSON.stringify(d).includes('swaps'), false);
  assert.equal('id' in d, false);
  assert.equal('tags' in d, false);
});

test('the conversation that is sent is the last few turns, without the ones that failed', () => {
  const turns = [
    { who: 'me', t: 'one' },
    { who: 'ai', t: 'x', err: 1 },
    { who: 'ai', t: 'two\nlines' },
  ];
  assert.equal(talkHistory(turns), 'Coach: one\nEmber AI: two lines');
  assert.equal(talkHistory(new Array(20).fill({ who: 'me', t: 'a' }), 'You').split('\n').length, 6);
});

test('nothing changed: no lines and no marks', () => {
  const a = prog(),
    { p, left } = talkMerge(a, programmeTalkCheck(reply(a)), find);
  assert.deepEqual(left, []);
  assert.deepEqual(talkDiff(a, p, name), { lines: [], more: 0, marks: [] });
  assert.deepEqual(p, a, 'the programme is as it was, with everything the coach put on it');
});

test('a swap, an addition and a changed line are said as what they are, and marked', () => {
  const a = prog(),
    r = reply(a);
  r.days[1].items[0] = { ex: 'box', sets: 3, reps: '8-10', rest: 90 };
  r.days[1].items.splice(1, 0, { ex: 'gb', sets: 3, reps: '10-12', rest: 60 });
  r.days[0].items[1].sets = 4;
  const { p } = talkMerge(a, programmeTalkCheck(r), find),
    d = talkDiff(a, p, name);
  assert.deepEqual(d.lines, [
    'One-arm dumbbell row on Upper: 3 × 8-10 · 90s is now 4 × 8-10 · 90s',
    'Goblet squat is now Box squat on Lower',
    'Glute bridge added to Lower',
  ]);
  assert.deepEqual(d.marks, [
    [0, 1],
    [1, 0],
    [1, 1],
  ]);
  assert.equal(p.days[0].items[0].tempo, '3-1-1', 'what the coach set on an untouched exercise stays');
  assert.equal(p.id, 'p1');
  assert.deepEqual(p.tags, ['Beginner']);
});

test('a day added, a day removed, a rename, weeks and supersets', () => {
  const a = prog(),
    r = reply(a);
  r.days.shift();
  r.days.push({ name: 'Core', focus: '', items: [{ ex: 'pl', sets: 3, reps: '30s', rest: 30 }] });
  r.days[0].items[0].ss = 1;
  r.weeks = 6;
  r.name = 'Lower and core';
  const { p } = talkMerge(a, programmeTalkCheck(r), find),
    d = talkDiff(a, p, name);
  assert.deepEqual(d.lines, [
    'Renamed to Lower and core',
    'Now 6 weeks',
    'Upper removed',
    '1 exercise on Lower now runs into the next',
    'Core added, 1 exercise',
  ]);
  assert.equal(p.days[0].items[0].note, 'Heels down');
  assert.deepEqual(p.days[0].items[0].swaps, ['box']);
});

test('an exercise that is not in the library is left out and named, and one given by name is found', () => {
  const a = prog(),
    r = reply(a);
  r.days[0].items.push({ ex: 'zzz', name: 'Unicorn press', sets: 3, reps: '10', rest: 60 });
  r.days[0].items.push({ ex: '', name: 'glute bridge', sets: 3, reps: '10', rest: 60 });
  const { p, left } = talkMerge(a, programmeTalkCheck(r), find);
  assert.deepEqual(left, ['Unicorn press']);
  assert.deepEqual(
    p.days[0].items.map(x => x.ex),
    ['dbp', 'row', 'gb'],
  );
});

test('a first draft has nothing to compare with', () => {
  const empty = { id: '', n: '', days: [{ n: 'Day 1', items: [] }] },
    { p } = talkMerge(empty, programmeTalkCheck(reply(prog())), find);
  assert.equal(p.n, 'Upper and lower');
  assert.deepEqual(talkDiff(empty, p, name), { lines: [], more: 0, marks: [] });
});

test('a long list of changes is cut, and the rest counted', () => {
  const a = { n: 'A', days: [{ n: 'D', items: LIB.map(e => it(e.id)) }] },
    b = { n: 'A', days: [{ n: 'D', items: LIB.map(e => it(e.id, 5)) }] },
    d = talkDiff(a, b, name);
  assert.equal(d.lines.length, TALK_LINES);
  assert.equal(d.more, LIB.length - TALK_LINES);
  assert.equal(d.marks.length, LIB.length);
});

test('a change is sent with the exercises that could fit it, a first draft with all of them', () => {
  const empty = { days: [{ n: 'Day 1', items: [] }] };
  assert.equal(talkCatalog(LIB, empty, 'anything').length, LIB.length);
  const a = prog(); // dumbbells and bodyweight only
  const swap = talkCatalog(LIB, a, 'swap the goblet squat for something easier').map(e => e.id);
  assert.ok(swap.includes('box'), 'the same body part in the same kit');
  assert.ok(!swap.includes('bsq') && !swap.includes('lp'), 'not kit the programme does not use');
  assert.ok(!swap.includes('gb'), 'not another body part');
  assert.ok(
    ['dbp', 'row', 'gob', 'rdl', 'pl'].every(id => swap.includes(id)),
    'everything already in it',
  );
  const broad = talkCatalog(LIB, a, 'make it three days').map(e => e.id);
  assert.ok(broad.includes('gb') && !broad.includes('bsq'));
  assert.ok(
    talkCatalog(LIB, a, 'add a barbell squat to the leg day').some(e => e.id === 'bsq'),
    'kit named in the words',
  );
  assert.equal(talkCatalog(LIB, a, 'she has a full gym now, add more for legs').filter(e => e.g === 'legs').length, 5);
});

test('Ember AI can set a set type, a clock, reps in reserve and a tempo; what it does not name stays', () => {
  const r = programmeTalkCheck({
    say: 'Done.',
    days: [
      {
        name: 'Upper',
        items: [
          { ex: 'dbp', sets: 4, reps: '6-8', rest: 120, st: 'drop', rir: '1 - 2', tempo: '4-1-1' },
          { ex: 'row', sets: 3, reps: '8-10', rest: 90, st: 'nonsense', rir: '99', tempo: '<b>' },
          { ex: 'gob', sets: 3, reps: '15 cal', rest: 30, st: 'fortime', min: 12, ss: 1 },
          { ex: 'pl', sets: 1, reps: '30s', rest: 0 },
        ],
      },
    ],
  });
  const [a, b, c, d] = r.days[0].items;
  assert.deepEqual([a.st, a.rir, a.tempo], ['drop', '1-2', '4-1-1']);
  assert.deepEqual([b.st, b.rir, b.tempo], ['', '', ''], 'what cannot be read is taken as "take it off"');
  assert.deepEqual([c.st, c.min, c.sets], ['fortime', 12, 3], 'rounds ride on the first exercise');
  assert.equal('st' in d, false, 'a key the reply did not send is not made up');
  for (const k of TALK_ST)
    assert.ok(
      ST_PICK.some(t => t.k === k),
      k,
    );
  assert.equal(TALK_ST.length, ST_PICK.filter(t => t.k).length, 'the server knows every set type a coach can pick');

  const before = prog();
  before.days[0].items[1].rir = '2';
  const { p } = talkMerge(before, { ...r, name: '', about: '', weeks: 8 }, find);
  const [x, y, z, w] = p.days[0].items;
  assert.deepEqual([x.st, x.rir, x.tempo], ['drop', '1-2', '4-1-1']);
  assert.equal(y.rir, undefined, 'sent empty, so taken off');
  assert.deepEqual([z.st, z.min, z.sets, z.rest, z.ss], ['fortime', 12, 3, 0, 1]);
  assert.equal(w.ss, undefined);
  assert.deepEqual(p.show, { tempo: true, rir: true }, 'a column Ember AI filled in is switched on');

  // nothing named: the tempo a coach set is carried over
  const same = talkMerge(prog(), reply(prog()), find).p;
  assert.equal(same.days[0].items[0].tempo, '3-1-1');
  assert.equal(same.show, undefined);
  const diff = talkDiff(prog(), p, name);
  assert.ok(
    diff.lines.some(l => /Drop set/.test(l) && /RIR 1-2/.test(l)),
    diff.lines.join(' | '),
  );
});

test('a lighter week and how the weight goes up can be set by talking, and only as the Progression card can show', () => {
  const day = [{ name: 'Upper', items: [{ ex: 'dbp', sets: 4, reps: '6-8', rest: 120 }] }];
  const rule = r => (programmeTalkCheck({ days: day, rule: r }) || {}).rule;
  assert.deepEqual(rule({ deload: 4 }), { deload: 4 });
  assert.deepEqual(rule({ deload: '5', up: 'load', kg: 2.6, every: 2 }), { deload: 5, up: 'load', kg: 2.5, every: 2 });
  assert.deepEqual(rule({ deload: 0 }), { deload: 0 }, 'taken off');
  assert.equal(rule({ deload: 2, up: 'double' }), undefined, 'what the card cannot show is left as it was');
  assert.equal(rule({ deload: null, kg: '' }), undefined, 'an empty value is not a nought');
  for (const r of [undefined, null, 'x', [], {}]) assert.equal(rule(r), undefined);

  const before = { ...prog(), rule: { up: 'load', kg: 5, every: 2 } };
  assert.deepEqual(JSON.parse(talkDraft(before)).rule, before.rule, 'Ember AI is told the rule there is');
  assert.equal('rule' in JSON.parse(talkDraft(prog())), false);
  const { p } = talkMerge(before, { ...reply(before), rule: { deload: 4 } }, find);
  assert.deepEqual(p.rule, { up: 'load', kg: 5, every: 2, deload: 4 }, 'how the weight goes up is kept');
  assert.deepEqual(talkDiff(before, p, name).lines, ['A lighter week every 4 weeks, at about 60%']);
  assert.deepEqual(talkDiff(p, { ...p, rule: { ...p.rule, deload: 0 } }, name).lines, ['No lighter week now']);
  assert.deepEqual(talkDiff(before, { ...before, rule: { up: 'none' } }, name).lines, [
    'Week to week: the weight stays where they left it',
  ]);
  assert.deepEqual(talkMerge(before, reply(before), find).p.rule, before.rule, 'not named, so not touched');
  assert.deepEqual(talkDiff(prog(), { ...prog(), rule: { up: 'reps', deload: 0 } }, name).lines, []);

  const build = kind =>
    TASKS.programme_talk.build({ kind, who: 'coach', ask: 'x', talk: '', draft: 'none', catalog: 'x' });
  assert.match(build('programme'), /A lighter week is always this rule/);
  assert.doesNotMatch(build('workout'), /"rule"|lighter week/);
});
