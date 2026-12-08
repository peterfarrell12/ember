// Unit tests for what the iPhone's widgets are told: plain data in, the summary out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  widgetSnapshot,
  streakAhead,
  shortName,
  cleanActions,
  widgetLink,
  workoutState,
  widgetsOn,
  widgetsPut,
  countsConfig,
  widgetsKey,
  widgetsDrain,
  WIDGET_V,
  USUAL_PER_MEAL,
  usualId,
  saidWords,
  SAY_MAX,
} from '../src/app/widgets.js';

const NOW = Date.UTC(2026, 11, 3, 12, 0);
const day = (d, extra = {}) => ({
  d,
  eaten: 1560,
  target: 2200,
  p: 108,
  pT: 150,
  c: 132,
  cT: 220,
  f: 36,
  fT: 65,
  water: 1250,
  waterT: 2500,
  logged: true,
  streak: 23,
  streakDone: true,
  freezes: 1,
  todo: [
    { id: 'h1', t: 'Protein at breakfast', done: true, k: 'tick' },
    { id: 'h2', t: 'Walk after lunch', done: false, k: 'amt', v: 5, of: 10, step: 5, u: 'minutes' },
    { id: '', t: 'Weekly check-in', done: false, k: 'open' },
  ],
  todoAll: 3,
  todoDone: 1,
  session: { name: 'Lower body A', time: '18:00', min: 55, n: 6, done: false },
  week: [2, 0, 2, 1, 0, 0, 0],
  ...extra,
});
const client = (extra = {}) => ({
  who: 'client',
  name: 'Peter',
  days: [day('2026-12-03'), day('2026-12-04'), day('2026-12-05'), day('2026-12-06')],
  ...extra,
});

test('signed out, the summary holds nothing of anyone', () => {
  const s = widgetSnapshot(null, NOW);
  assert.deepEqual(s, { v: WIDGET_V, at: NOW, who: 'none', name: '' });
  assert.equal(widgetSnapshot({ who: 'someone', name: 'Peter', days: [day('2026-12-03')] }, NOW).who, 'none');
});

test('today carries what is eaten; the days after it start empty with the same targets', () => {
  const s = widgetSnapshot(client(), NOW);
  assert.equal(s.days.length, 4);
  assert.equal(s.days[0].eaten, 1560);
  assert.equal(s.days[0].target, 2200);
  assert.equal(s.days[0].todoDone, 1);
  assert.equal(s.days[0].weekDone, 2);
  assert.equal(s.days[0].weekPlan, 3);
  const tomorrow = s.days[1];
  assert.equal(tomorrow.d, '2026-12-04');
  assert.equal(tomorrow.eaten, 0);
  assert.equal(tomorrow.water, 0);
  assert.equal(tomorrow.target, 2200);
  assert.equal(tomorrow.logged, false);
  assert.equal(tomorrow.todoDone, 0);
  assert.ok(tomorrow.todo.every(t => !t.done));
  assert.equal(tomorrow.todo[1].v, 0);
});

test('a day the app did not describe is drawn from the last one it did, with the right date', () => {
  const s = widgetSnapshot(client({ days: [day('2026-12-03')] }), NOW);
  assert.deepEqual(
    s.days.map(d => d.d),
    ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'],
  );
  assert.equal(s.days[3].target, 2200);
  assert.equal(s.days[3].todo.length, 0);
});

test('the streak ahead: logged today it holds tomorrow; unlogged days use freezes, then it ends', () => {
  assert.deepEqual(
    streakAhead({ count: 23, done: true, freezes: 1 }, 4).map(x => [x.n, x.done, x.freezes]),
    [
      [23, true, 1],
      [23, false, 1],
      [23, false, 0],
      [0, false, 0],
    ],
  );
  assert.deepEqual(
    streakAhead({ count: 5, done: false, freezes: 0 }, 2).map(x => x.n),
    [5, 0],
  );
  // on a break nothing is lost
  assert.deepEqual(
    streakAhead({ count: 5, done: false, freezes: 0, onBreak: true }, 3).map(x => x.n),
    [5, 5, 5],
  );
});

test('a coach widget names a client by first name and initial, never in full', () => {
  assert.equal(shortName('Aoife Murphy'), 'Aoife M.');
  assert.equal(shortName('Darragh'), 'Darragh');
  assert.equal(shortName('Niamh Ní Bhriain'), 'Niamh B.');
  assert.equal(shortName(''), '');
  const s = widgetSnapshot(
    {
      who: 'coach',
      name: 'Cillian',
      days: [],
      desk: {
        todo: 7,
        ck: 3,
        msg: 2,
        late: 1,
        rows: [
          { n: 'Niamh Byrne', what: 'Weekly check-in', sample: false },
          { n: 'Emma Taylor', what: 'Weekly check-in', sample: true },
        ],
        calls: [
          { at: NOW + 2 * 36e5, n: 'Darragh Kelly', label: 'Call' },
          { at: NOW + 36e5, n: 'Aoife Murphy', label: 'Check-in call' },
        ],
        week: { in: 9, of: 14, review: 3, late: 1, due: 4 },
        unread: 2,
        from: ['Conor Ryan'],
        hab: { set: 20, run: 9, slip: 2, built: 1 },
        clients: [{ id: 'c1', n: 'Aoife Murphy', sample: false, ck: 'Answered', tone: 'good', logged: 6, sess: null }],
      },
    },
    NOW,
  );
  assert.equal(s.desk.other, 1);
  assert.deepEqual(
    s.desk.rows.map(r => r.n),
    ['Niamh B.', 'Emma T.'],
  );
  assert.equal(s.desk.rows[1].sample, true);
  assert.deepEqual(
    s.desk.calls.map(c => c.n),
    ['Aoife M.', 'Darragh K.'],
  ); // soonest first
  assert.deepEqual(s.desk.from, ['Conor R.']);
  // an area the client does not share is -1, so the widget can say so instead of showing a nought
  assert.equal(s.desk.clients[0].sess, -1);
  assert.equal(s.desk.clients[0].logged, 6);
  assert.ok(!JSON.stringify(s).includes('Murphy'));
});

test('recovery keeps what the device gave and marks what it did not; it says where it came from', () => {
  const s = widgetSnapshot(
    client({
      rec: { d: '2026-12-03', score: 74, sleep: 7.33, hrv: 62, rhr: 51, src: 'whoop', scores: [60, null, 74] },
    }),
    NOW,
  );
  assert.equal(s.rec.score, 74);
  assert.equal(s.rec.sleep, 7.3);
  assert.equal(s.rec.strain, -1);
  assert.equal(s.rec.src, 'whoop');
  assert.deepEqual(s.rec.scores, [60, -1, 74]);
  assert.equal(widgetSnapshot(client({ rec: { d: '2026-12-03' } }), NOW).rec, undefined);
});

test("the journey is the person's own: nothing of anyone else can be passed through", () => {
  const s = widgetSnapshot(
    client({
      journey: {
        name: 'January journey',
        km: 184,
        finish: 420,
        next: 'Croagh Patrick',
        nextKm: 26,
        way: 'By bicycle',
        streak: 5,
        day: 12,
        len: 28,
        state: 'on',
        map: [{ name: 'Someone else', km: 300 }],
      },
    }),
    NOW,
  );
  assert.equal(s.journey.km, 184);
  assert.equal(s.journey.map, undefined);
  assert.ok(!JSON.stringify(s).includes('Someone else'));
});

test('fasting, weight, the coach and the next meal are carried only when there is something to show', () => {
  const bare = widgetSnapshot(client(), NOW);
  for (const k of ['fast', 'weight', 'coach', 'meal', 'rec', 'journey', 'desk']) assert.equal(bare[k], undefined);
  const s = widgetSnapshot(
    client({
      fast: { on: true, start: NOW - 5 * 36e5, goal: 16 },
      weight: { kg: 82.44, d: '2026-12-02', pace: -0.312, pts: [83, 82.8, 82.5] },
      coach: {
        name: 'Cillian',
        unread: 2,
        ckDue: '2026-12-06',
        call: NOW + 864e5,
        pkg: { title: 'Ignite', day: 9, len: 28, step: 'Lesson 3' },
      },
      meal: { plan: 'Lean week', name: 'Chicken and rice', slot: 'Lunch', kcal: 612.4, p: 48, left: 2, est: true },
    }),
    NOW,
  );
  assert.equal(s.fast.goal, 16);
  assert.equal(s.weight.kg, 82.4);
  assert.equal(s.weight.pace, -0.31);
  assert.equal(s.coach.pkg.step, 'Lesson 3');
  assert.equal(s.meal.kcal, 612);
  assert.equal(s.meal.est, true);
});

test('what comes back from a widget is checked: known kinds, sane values, oldest first', () => {
  const acts = cleanActions(
    [
      { k: 'water', n: 250, d: '2026-12-03', at: NOW - 1000 },
      { k: 'tick', id: 'h1', d: '2026-12-03', at: NOW - 5000 },
      { k: 'amt', id: 'h2', by: 5, d: '2026-12-03', at: NOW - 4000 },
      { k: 'fastStart', at: NOW - 3000 },
      { k: 'water', n: -5, d: '2026-12-03', at: NOW },
      { k: 'water', n: 250, d: 'yesterday', at: NOW },
      { k: 'delete', at: NOW },
      { k: 'tick', id: 'h1', d: '2026-11-01', at: NOW - 30 * 864e5 },
      { k: 'tick', id: 'h1', d: '2026-12-03', at: NOW + 864e5 },
      null,
    ],
    NOW,
  );
  assert.deepEqual(
    acts.map(a => a.k),
    ['tick', 'amt', 'fastStart', 'water'],
  );
  assert.deepEqual(cleanActions('nonsense', NOW), []);
});

test('a link from a widget goes only to a place a widget can name', () => {
  assert.deepEqual(widgetLink('ie.ember.app://w/scan'), { to: 'scan', id: '' });
  assert.deepEqual(widgetLink('ie.ember.app://w/client?id=abc-123'), { to: 'client', id: 'abc-123' });
  assert.deepEqual(widgetLink('ie.ember.app://w/client?id=<script>'), { to: 'client', id: '' });
  assert.equal(widgetLink('ie.ember.app://w/pay'), null);
  assert.equal(widgetLink('ie.ember.app://signin#access_token=a&refresh_token=b'), null);
  assert.equal(widgetLink('https://example.com/w/scan'), null);
});

test('the live session: the exercise in hand, the set, and the rest while one is running', () => {
  const wk = {
    name: 'Lower body A',
    start: NOW - 600000,
    timer: { end: NOW + 72000, total: 120, label: 'Rest' },
    items: [
      {
        name: 'Back squat',
        load: '80 kg × 6',
        sets: [{ done: true }, { done: true }, { done: false }, { done: false }],
      },
      { name: 'Romanian deadlift', load: '', sets: [{ done: false }, { done: false }] },
    ],
  };
  const s = workoutState(wk, NOW);
  assert.equal(s.ex, 'Back squat');
  assert.equal(s.set, 3);
  assert.equal(s.sets, 4);
  assert.equal(s.next, 'Romanian deadlift');
  assert.equal(s.exI, 1);
  assert.equal(s.exN, 2);
  assert.equal(s.restEnd, NOW + 72000);
  // a rest that has run out is not shown
  assert.equal(workoutState({ ...wk, timer: { end: NOW - 1, total: 120, label: 'Rest' } }, NOW).restEnd, 0);
  // everything ticked
  const all = workoutState(
    { ...wk, timer: null, items: wk.items.map(it => ({ ...it, sets: it.sets.map(() => ({ done: true })) })) },
    NOW,
  );
  assert.equal(all.done, true);
  assert.equal(workoutState(null, NOW), null);
});

test('in a browser the bridge does nothing', async () => {
  assert.equal(widgetsOn(), false);
  assert.equal(await widgetsPut(widgetSnapshot(client(), NOW)), 'unavailable');
  assert.deepEqual(await widgetsDrain(), { acts: [], link: null });
});

test('the counts key: only a well-formed key and an https address make a configuration', async () => {
  const key = 'a'.repeat(64);
  assert.deepEqual(countsConfig(key, 'https://x.supabase.co', 'pub'), {
    url: 'https://x.supabase.co/rest/v1/rpc/widget_counts',
    apikey: 'pub',
    key,
  });
  assert.equal(countsConfig('short', 'https://x.supabase.co', 'pub'), null);
  assert.equal(countsConfig(key, 'http://x.supabase.co', 'pub'), null);
  assert.equal(countsConfig(key, 'https://x.supabase.co/evil?', 'pub'), null);
  assert.equal(countsConfig(key, 'https://x.supabase.co', ''), null);
  // outside the iPhone app there is nowhere to put it
  assert.equal(await widgetsKey(countsConfig(key, 'https://x.supabase.co', 'pub')), false);
});

/* ---------- the upgrade of 7 December 2026: usual foods, words said to Siri, a weigh-in ---------- */

const usual = (n, m, extra = {}) => ({
  id: usualId(n, ''),
  m,
  n,
  s: '1 bowl',
  kcal: 310,
  p: 12,
  c: 48,
  f: 7,
  ...extra,
});

test("usual foods: the person's own, a few a meal, with whole figures and Estimate kept", () => {
  const many = Array.from({ length: 10 }, (_, i) => usual('Food ' + i, 'b'));
  const s = widgetSnapshot(
    client({
      usual: [
        ...many,
        usual('Americano', 'l', { kcal: 4.6, p: 0.3, est: true }),
        usual('Americano', 'l'), // the same food twice in a meal is one row
        usual('Nameless', 'x'), // not a meal
        { ...usual('Bad id', 'd'), id: 'drop table' },
        { ...usual('', 'd') },
      ],
    }),
    NOW,
  );
  assert.equal(s.usual.filter(u => u.m === 'b').length, USUAL_PER_MEAL);
  const am = s.usual.filter(u => u.m === 'l');
  assert.equal(am.length, 1);
  assert.deepEqual(am[0], {
    id: usualId('Americano', ''),
    m: 'l',
    n: 'Americano',
    s: '1 bowl',
    kcal: 5,
    p: 0,
    c: 48,
    f: 7,
    est: true,
  });
  assert.equal(
    s.usual.some(u => u.m === 'd' || u.m === 'x'),
    false,
  );
  // nothing to offer leaves the key out, and a signed-out summary never carries foods
  assert.equal('usual' in widgetSnapshot(client(), NOW), false);
  assert.equal('usual' in widgetSnapshot({ who: 'none', usual: [usual('Egg', 'b')] }, NOW), false);
});

test('a usual food goes by the same short name each time, and brand tells two foods apart', () => {
  assert.equal(usualId('Porridge', ''), usualId('porridge', undefined));
  assert.notEqual(usualId('Yoghurt', 'Glenisk'), usualId('Yoghurt', 'Fage'));
  assert.match(usualId('Beef mince 5% fat', 'Tesco'), /^u[0-9a-z]{1,13}$/);
});

test('what comes back from a widget: a food by its short name only, a weigh-in in range, words kept short', () => {
  const at = NOW - 60000;
  const acts = cleanActions(
    [
      { k: 'food', id: usualId('Porridge', ''), m: 'b', d: '2026-12-03', n: 1, kcal: 99999, at },
      { k: 'food', id: 'porridge', m: 'b', d: '2026-12-03', at }, // not a name the app gave
      { k: 'food', id: usualId('Porridge', ''), m: 'z', d: '2026-12-03', at },
      { k: 'weight', kg: 82.44, d: '2026-12-03', at },
      { k: 'weight', kg: 8, d: '2026-12-03', at },
      { k: 'weight', kg: 900, d: '2026-12-03', at },
      { k: 'say', t: '  two eggs   on toast and a coffee ', d: '2026-12-03', at },
      { k: 'say', t: 'x'.repeat(900), d: '2026-12-03', at },
      { k: 'say', t: 'a curry', d: '2026-12-01', at: NOW - 40 * 3600e3 }, // too old to log now
      { k: 'say', t: '', d: '2026-12-03', at },
    ],
    NOW,
  );
  assert.deepEqual(
    acts.filter(a => a.k === 'food'),
    [{ k: 'food', id: usualId('Porridge', ''), m: 'b', d: '2026-12-03', at }],
  );
  assert.deepEqual(
    acts.filter(a => a.k === 'weight'),
    [{ k: 'weight', kg: 82.4, d: '2026-12-03', at }],
  );
  const said = acts.filter(a => a.k === 'say');
  assert.equal(said.length, 2);
  assert.equal(said[0].t, 'two eggs on toast and a coffee');
  assert.equal(said[1].t.length, SAY_MAX);
});

test('words said to Siri become one thing to tell Ember AI: today as said, yesterday marked, older left out', () => {
  const acts = [
    { k: 'say', t: 'porridge and a banana.', d: '2026-12-03', at: 2 },
    { k: 'say', t: 'a chicken curry', d: '2026-12-02', at: 1 },
    { k: 'say', t: 'a pizza', d: '2026-11-30', at: 0 },
    { k: 'water', n: 250, d: '2026-12-03', at: 3 },
  ];
  assert.equal(saidWords(acts, '2026-12-03'), 'porridge and a banana. Yesterday I had a chicken curry');
  assert.equal(saidWords([], '2026-12-03'), '');
  assert.equal(saidWords(acts, 'today'), '');
});

/* The Swift side cannot be compiled here, so what can be checked from its text is. */
const ios = f => readFileSync(new URL('../ios/App/' + f, import.meta.url), 'utf8');

test('the Swift models read the same version the app writes', () => {
  const m = /static let version = (\d+)/.exec(ios('Shared/EmberSnapshot.swift'));
  assert.equal(Number(m && m[1]), WIDGET_V);
});

test('the actions Siri and the controls use are built into the app as well as the widgets', () => {
  const proj = ios('App.xcodeproj/project.pbxproj');
  // twice in Sources (the app and the widget extension), once as a file, once in its group, twice as build files
  assert.equal((proj.match(/EmberIntents\.swift in Sources \*\/,/g) || []).length, 2);
  assert.equal((proj.match(/EmberShortcuts\.swift in Sources \*\/,/g) || []).length, 1);
  assert.equal((proj.match(/LogWidgets\.swift in Sources \*\/,/g) || []).length, 1);
  const shared = ios('Shared/EmberIntents.swift');
  // the app still installs on iOS 15, where App Intents do not exist
  const types = shared.match(/^struct \w+/gm) || [];
  assert.ok(types.length >= 7);
  assert.equal((shared.match(/^@available\(iOS 16\.0, \*\)\nstruct /gm) || []).length, types.length);
  // every phrase Siri listens for has to name the app
  const phrases = (ios('App/EmberShortcuts.swift').match(/phrases: \[[^\]]+\]/g) || []).flatMap(
    b => b.match(/"[^"]+"/g) || [],
  );
  assert.ok(phrases.length >= 10);
  for (const p of phrases) assert.match(p, /\\\(\.applicationName\)/);
});

test('a link a control or a widget can ask for is one the app knows, and nothing here adds a bundle or a capability', () => {
  const links = new Set();
  for (const f of ['Shared/EmberIntents.swift', 'EmberWidgets/LogWidgets.swift', 'EmberWidgets/Controls.swift'])
    for (const m of ios(f).matchAll(/(?:setLink|Brand\.link)\("([a-z]+)"/g)) links.add(m[1]);
  assert.ok(links.has('talk') && links.has('photo'));
  for (const l of links) assert.notEqual(widgetLink('ie.ember.app://w/' + l), null, l);
  const proj = ios('App.xcodeproj/project.pbxproj');
  assert.deepEqual([...new Set(proj.match(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+/g))].sort(), [
    'PRODUCT_BUNDLE_IDENTIFIER = ie.ember.app',
    'PRODUCT_BUNDLE_IDENTIFIER = ie.ember.app.share',
    'PRODUCT_BUNDLE_IDENTIFIER = ie.ember.app.widgets',
  ]);
  assert.equal(/siri|com\.apple\.developer\.(?!healthkit)/i.test(ios('App/App.entitlements')), false);
  assert.equal(ios('EmberWidgets/EmberWidgets.entitlements').match(/<key>/g).length, 1);
});
