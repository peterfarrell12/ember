// Unit tests for what the iPhone's widgets are told: plain data in, the summary out.
import test from 'node:test';
import assert from 'node:assert/strict';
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
