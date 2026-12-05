// The exercise library: every line of the data is whole, nothing saved before stops working, the one search finds
// what people type (test/exercise-searches.json is the scorecard: add a line when a search is found wanting),
// swaps do the same job, and the muscle diagram draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EXS, GROUPS, EQUIP, TEMPLATES, REHAB, ROUTINES } from '../src/app/traindata.js';
import { EX_TAGS_RAW, EX_MORE_RAW } from '../src/app/exdata.js';
import { EX_STEPS } from '../src/app/exsteps.js';
import {
  MUSCLES,
  MOVES,
  LEVELS,
  LOGS,
  REGIONS,
  MUSCLE_GROUP,
  KIT_EQ,
  exAll,
  exOf,
  exSearch,
  exSwaps,
  exNamed,
  exPass,
  exLine,
  kitFits,
  muscleMap,
  ownExercise,
  loadSteps,
} from '../src/app/exercises.js';

const all = Object.values(EXS);
const here = f => new URL(f, import.meta.url);

test('the first 230 exercises keep their ids, names and order', () => {
  // ids are in programmes, sessions and records already saved: none may go or change place
  const first = fs
    .readFileSync(here('../src/app/traindata.js'), 'utf8')
    .split('const EX_RAW = `')[1]
    .split('`;')[0]
    .split('\n')
    .map(l => l.split('|')[0]);
  assert.equal(first.length, 230);
  assert.deepEqual(Object.keys(EXS).slice(0, 230), first);
  assert.equal(EXS.squat.n, 'Back squat');
  assert.equal(EXS.foamback.n, 'Foam roll upper back');
  const tagged = new Set(EX_TAGS_RAW.split('\n').map(l => l.split('|')[0]));
  for (const id of first) assert.ok(tagged.has(id), id + ' has its muscles and movement');
});

test('there are about 650 exercises and every one is complete', () => {
  assert.ok(all.length >= 600, all.length + ' exercises');
  const names = new Map();
  for (const l of EX_MORE_RAW.split('\n')) assert.equal(l.split('|').length, 14, 'fourteen fields: ' + l.slice(0, 30));
  for (const e of all) {
    assert.ok(MUSCLES[e.m], e.id + ' main muscle ' + e.m);
    assert.ok(e.m2.length <= 3, e.id + ' has at most three other muscles');
    for (const m of e.m2) assert.ok(MUSCLES[m] && m !== e.m, e.id + ' other muscle ' + m);
    assert.ok(MOVES[e.mv], e.id + ' movement ' + e.mv);
    assert.ok(LEVELS[e.lv], e.id + ' level');
    assert.ok(LOGS[e.log], e.id + ' logged as ' + e.log);
    assert.ok(GROUPS[e.g], e.id + ' body part ' + e.g);
    assert.ok(EQUIP[e.eq], e.id + ' kit ' + e.eq);
    assert.ok(e.cue && e.cue.length <= 110, e.id + ' has a short cue');
    for (const k of ['easier', 'harder']) assert.ok(!e[k] || (EXS[e[k]] && e[k] !== e.id), e.id + ' ' + k + ' is real');
    const k = e.n.toLowerCase();
    assert.ok(!names.has(k), 'one name, one exercise: ' + e.n);
    names.set(k, e.id);
    assert.ok(MUSCLE_GROUP[e.m], e.m + ' belongs to a body part');
  }
  assert.equal(Object.keys(EQUIP).length, 16);
  for (const [, ms] of REGIONS) for (const m of ms) assert.ok(MUSCLES[m]);
  assert.equal(REGIONS.flatMap(r => r[1]).length, Object.keys(MUSCLES).length, 'every muscle is under a heading');
});

test('every exercise says how to do it, and what goes wrong', () => {
  for (const e of all) {
    const s = EX_STEPS[e.id];
    assert.ok(s, e.id + ' has steps');
    assert.ok(s.steps.length >= 3 && s.steps.length <= 5, e.id + ' has three to five steps');
    assert.equal(s.miss.length, 2, e.id + ' has two common mistakes');
    for (const t of s.steps) assert.ok(t.trim().length >= 4 && !/[|;]/.test(t));
  }
  for (const id of Object.keys(EX_STEPS)) assert.ok(EXS[id], 'steps for a real exercise: ' + id);
});

test('the steps load on their own', async () => {
  const s = await loadSteps();
  assert.equal(s.squat.steps.length, 3);
});

test('nothing in the templates, rehab plans or routines names an exercise that is gone', () => {
  const ids = [];
  const walk = o => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.ex === 'string') ids.push(o.ex);
    for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v);
  };
  walk(TEMPLATES);
  walk(REHAB);
  walk(ROUTINES);
  assert.ok(ids.length > 50);
  for (const id of ids) assert.ok(EXS[id], id);
});

test('the search scorecard', () => {
  const cases = JSON.parse(fs.readFileSync(here('./exercise-searches.json'), 'utf8'));
  const list = exAll({});
  let first = 0;
  const missed = [];
  for (const [q, want] of cases) {
    const got = exSearch(list, q).list.map(e => e.id);
    if (got[0] === want) first++;
    else missed.push(q + ' -> ' + got.slice(0, 3).join(', ') + ' (wanted ' + want + ')');
    assert.ok(got.slice(0, 3).includes(want), 'in the top three: ' + q + ' -> ' + got.slice(0, 3).join(', '));
  }
  assert.ok(cases.length >= 150, cases.length + ' searches');
  assert.ok(first / cases.length >= 0.95, 'first for ' + first + ' of ' + cases.length + ':\n' + missed.join('\n'));
});

test('search: muscles, kit, other names, one corrected spelling', () => {
  const list = exAll({});
  const ids = q => exSearch(list, q).list.map(e => e.id);
  assert.ok(
    ids('hamstrings')
      .slice(0, 12)
      .every(id => EXS[id].m === 'hams'),
    'a muscle asks for that muscle',
  );
  assert.notEqual(ids('back')[0], 'squat', 'back is rows and pulls before it is Back squat');
  assert.ok(
    ids('kettlebell').length >= 30 &&
      ids('kettlebell').every(id => EXS[id].eq === 'kb' || /kettlebell/i.test(EXS[id].n)),
  );
  assert.equal(ids('press up')[0], 'pushup');
  assert.equal(ids('rdl').includes('hurdle'), false, 'three letters do not match inside a word');
  const fix = exSearch(list, 'benhc press');
  assert.equal(fix.fixed, 'bench press');
  assert.equal(exSearch(list, 'zzzz').list.length, 0);
  assert.equal(exSearch(list, 'zzzz').fixed, '');
  // a stretch does not lead a strength search, and leads its own
  assert.notEqual(EXS[ids('calf')[0]].g, 'mobility');
  assert.equal(ids('calf stretch')[0], 'calfstr');
  assert.equal(exSearch(list, '').list.length, list.length, 'nothing typed is everything, in order');
});

test('filters: body part, muscle, kit, level, own, favourites, hidden', () => {
  const cx = { xa: { n: 'Landmine twist press', g: 'shoulders', eq: 'landmine', m: 'fdelt' } };
  const list = exAll(cx);
  assert.equal(list[0].id, 'xa', 'a person’s own come first');
  assert.ok(exSearch(list, '', { m: 'quads' }).list.every(e => e.m === 'quads'));
  assert.ok(exSearch(list, '', { kit: 'bw' }).list.every(e => e.eq === 'bw'));
  assert.ok(exSearch(list, '', { kit: 'db' }).list.every(e => KIT_EQ.db.includes(e.eq)));
  assert.ok(exSearch(list, '', { lv: 3 }).list.every(e => e.lv === 3));
  assert.deepEqual(
    exSearch(list, '', { only: 'mine' }).list.map(e => e.id),
    ['xa'],
  );
  assert.deepEqual(
    exSearch(list, '', { only: 'fav', fav: new Set(['bench']) }).list.map(e => e.id),
    ['bench'],
  );
  const hide = new Set(['bench']);
  assert.equal(
    exSearch(list, 'bench press', { hide }).list.some(e => e.id === 'bench'),
    false,
  );
  assert.deepEqual(
    exSearch(list, '', { hide, only: 'hidden' }).list.map(e => e.id),
    ['bench'],
  );
  assert.equal(exPass(EXS.squat, { g: 'legs', eq: 'bb', mv: 'squat' }), true);
  assert.equal(kitFits(EXS.squat, 'db'), false);
  assert.equal(exLine(EXS.squat), 'Quads · Barbell · Intermediate');
  assert.equal(exOf('xa', cx).mine, true);
  assert.equal(exOf('nope', cx), null);
  assert.equal(ownExercise('x', { n: 'A', m: 'nonsense' }).m, '');
});

test('swaps do the same job, on kit the person has', () => {
  const list = exAll({});
  const s = exSwaps(EXS.legpress, list);
  assert.ok(s.length >= 3 && s.length <= 6);
  for (const e of s) assert.ok(e.id !== 'legpress' && e.mv === 'squat' && e.m === 'quads');
  assert.ok(
    s.some(e => e.eq !== 'machine'),
    'something on another kind of kit, in case the machine is taken',
  );
  assert.equal(exSwaps(EXS.bench, list)[0].n, 'Incline bench press', 'the nearest thing leads');
  const home = exSwaps(EXS.bench, list, 'db');
  assert.ok(
    home.slice(0, 3).every(e => KIT_EQ.db.includes(e.eq)),
    'what fits the kit leads',
  );
  assert.ok(
    exSwaps(EXS.hamstr, list).every(e => e.g === 'mobility' || e.g === 'rehab'),
    'a stretch swaps for a stretch',
  );
  assert.ok(exSwaps(EXS.squat, list).every(e => e.g !== 'rehab' && e.g !== 'mobility'));
  let thin = 0;
  for (const e of list) if (!['rehab', 'mobility', 'cond'].includes(e.g) && exSwaps(e, list).length < 2) thin++;
  assert.ok(thin <= 12, thin + ' strength exercises with fewer than two swaps');
  assert.deepEqual(exSwaps(ownExercise('x', { n: 'A' }), list), [], 'no muscle set, nothing to offer');
});

test('the muscle diagram', () => {
  const svg = muscleMap('quads', ['glutes', 'adductors']);
  assert.match(svg, /^<svg class="mm"/);
  assert.match(svg, /Muscles worked: Quads, Glutes, Adductors/);
  assert.equal((svg.match(/class="mm-a"/g) || []).length, 1, 'one main muscle filled');
  assert.equal((svg.match(/class="mm-b"/g) || []).length, 2);
  const tap = muscleMap('', [], { tap: true });
  for (const m of Object.keys(MUSCLES))
    if (m !== 'full') assert.ok(tap.includes('data-m="' + m + '"'), m + ' can be tapped');
  assert.ok(!/NaN|undefined/.test(svg + tap));
});

test('main muscles agree with a public-domain dataset, or the difference has been looked at', () => {
  const x = JSON.parse(fs.readFileSync(here('../data/exercise-crosscheck.json'), 'utf8'));
  const SAME = {
    abdominals: ['abs', 'obliques'],
    hamstrings: ['hams'],
    quadriceps: ['quads'],
    glutes: ['glutes'],
    calves: ['calves'],
    chest: ['chest'],
    lats: ['lats'],
    'middle back': ['upback'],
    'lower back': ['lowback'],
    traps: ['traps'],
    shoulders: ['fdelt', 'sdelt', 'rdelt', 'cuff'],
    biceps: ['biceps'],
    triceps: ['triceps'],
    forearms: ['forearms'],
    adductors: ['adductors'],
    abductors: ['glutes'],
    neck: ['neck'],
  };
  const ids = Object.keys(x.pairs);
  assert.ok(ids.length >= 120, ids.length + ' exercises checked');
  for (const id of ids) {
    assert.ok(EXS[id], id);
    const [name, theirs] = x.pairs[id];
    if ((SAME[theirs] || []).includes(EXS[id].m)) {
      assert.ok(!x.reviewed[id], id + ' now agrees: take it off the reviewed list');
      continue;
    }
    assert.ok(
      x.reviewed[id],
      `${EXS[id].n}: Ember says ${EXS[id].m}, "${name}" there says ${theirs}. Change it or add the reason under reviewed.`,
    );
  }
});

test('a written name finds its exercise by its other names, and nothing looser', () => {
  assert.equal(exNamed('Pull Up').id, 'pullup');
  assert.equal(exNamed('pullups').id, 'pullup');
  assert.equal(exNamed('Barbell Bench Press').id, 'bench');
  assert.equal(exNamed('back squat').id, 'squat');
  assert.equal(exNamed('Landmine rainbow twist of my own'), null);
  assert.equal(exNamed('press'), null, 'part of a name is not a match');
  assert.equal(exNamed(''), null);
});
