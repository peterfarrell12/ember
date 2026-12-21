// What a client's app sends to their coach is cut to what the client shares. This is the privacy rule of the
// coach side, so every area is checked on and off.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sharedCopy,
  SHARE_AREAS,
  weekSummary,
  engagement,
  stall,
  maintenance,
  intakeFlags,
  findFilter,
  findMatch,
  photoOk,
  msgRef,
  coachingApi,
} from '../src/app/coaching.js';

const full = () => ({
  name: 'Aoife',
  goal: 'Reach 62 kg',
  st: {
    upd: '2026-11-25',
    streak: 9,
    tasksDone: 1,
    tasksTot: 3,
    kcalAvg: 2100,
    kcalT: 2200,
    protAvg: 120,
    protT: 130,
    logged7: 6,
    sess7: 3,
    plan7: 4,
    lastSess: '2026-11-24',
    progN: 'Hybrid race build',
    progWk: 2,
    progWeeks: 8,
    prs14: 1,
    rehabN: 'Knee',
    rehabPh: 2,
    pain: 3,
    painPrev: 4,
    kg: 64.2,
    kg30: -0.6,
    ready: 71,
    secret: 'never sent',
  },
  ev: [
    { d: '2026-11-24', k: 'dumbbell', s: 'Finished Legs, 50 min' },
    { d: '2026-11-24', k: 'scale', s: 'Weighed in at 64.2 kg' },
    { d: '2026-11-23', k: 'alert', s: 'Low recovery score: 35' },
    { d: '2026-11-22', k: 'pulse', s: 'Rehab: Knee, pain 3/10' },
  ],
  msgs: [{ id: 'm1', f: 'u', t: 'Morning' }],
  profile: {
    coachName: 'Aoife',
    xp: 900,
    gems: 40,
    kg: 64.2,
    goalKg: 62,
    sex: 'f',
    age: 31,
    cm: 168,
    act: 1.4,
    t: { k: 2200, p: 130 },
    goal: 'lose',
    rate: 0.5,
    wts: [{ d: '2026-11-24', kg: 64.2 }],
    prog: { id: 'p1', at: 3 },
    tasks: [{ id: 'mob', auto: 'mob' }],
    thread: [{ t: 'private chat copy' }],
    note: { text: 'private' },
    mp: { days: [] },
    imp: { days: 3 },
    hist: {
      '2026-11-24': {
        k: 2050,
        p: 118,
        c: 200,
        f: 70,
        n: 6,
        w: 2000,
        ex: 300,
        xm: 50,
        ts: 1,
        rd: 71,
        sl: 7.2,
        st: 8000,
      },
      '2026-11-23': { rd: 35, sl: 5.5 },
    },
  },
  days: {
    '2026-11-24': {
      date: '2026-11-24',
      e: [{ n: 'Porridge', k: 280 }],
      w: 2000,
      cf: [{ mg: 95 }],
      x: [{ n: 'Legs', k: 300 }],
      q: { private: 1 },
      xp: 40,
    },
  },
  train: {
    lifts: { squat: 80 },
    sess: [{ d: '2026-11-24', n: 'Legs' }],
    rehab: { id: 'knee' },
    rlog: { '2026-11-22': { pain: 3 } },
    ready: { '2026-11-25': { score: 71 } },
  },
  progs: { p1: { n: 'Hybrid race build' } },
});
const all = Object.fromEntries(SHARE_AREAS.map(a => [a, true]));

test('sharing nothing sends a name, a streak and messages, and no health figure of any kind', () => {
  const c = sharedCopy(full(), {});
  assert.deepEqual(c.st, { upd: '2026-11-25', streak: 9, tasksDone: 1, tasksTot: 3 });
  assert.equal(c.goal, '');
  assert.deepEqual(c.ev, []);
  assert.deepEqual(c.share, { food: false, training: false, weight: false, recovery: false });
  assert.deepEqual(c.view.profile.hist, {});
  assert.deepEqual(c.view.days['2026-11-24'], { date: '2026-11-24' });
  assert.deepEqual(c.view.train, {});
  assert.deepEqual(c.view.progs, {});
  const text = JSON.stringify({ ...c, v: 0 }); // the time it was made is a long number, which can hold any digits by chance
  for (const never of ['2100', '64.2', 'Porridge', 'Legs', '"ready"', 'Knee', 'goalKg', '"age"', 'Reach 62'])
    assert.equal(text.includes(never), false, never + ' was sent');
  assert.equal(c.msgs.length, 1, 'what the client wrote to the coach is always sent');
});

test('each area on its own sends that area and nothing from the others', () => {
  const only = area => JSON.stringify(sharedCopy(full(), { [area]: true }));
  const marks = {
    food: ['Porridge', '"kcalAvg":2100', '"k":2050'],
    training: ['Legs', '"sess7":3', 'Hybrid race build', '"pain":3'],
    weight: ['"kg":64.2', 'Reach 62', '"goalKg":62', '"age":31'],
    recovery: ['"ready":71', '"rd":71', 'Low recovery'],
  };
  for (const area of SHARE_AREAS) {
    const text = only(area);
    for (const m of marks[area]) assert.equal(text.includes(m), true, `${area}: ${m} should be sent`);
    for (const other of SHARE_AREAS.filter(a => a !== area))
      for (const m of marks[other]) assert.equal(text.includes(m), false, `${area} only: ${m} must not be sent`);
  }
});

test('some things are never sent, whatever is shared', () => {
  const text = JSON.stringify(sharedCopy(full(), all));
  for (const never of ['never sent', 'private chat copy', '"note"', '"mp"', '"imp"', '"q":', '"thread"'])
    assert.equal(text.includes(never), false, never);
});

test('sharing everything sends the summary, the events and a copy of the recent days', () => {
  const c = sharedCopy(full(), all);
  assert.equal(c.st.kcalAvg, 2100);
  assert.equal(c.st.kg, 64.2);
  assert.equal(c.ev.length, 4);
  assert.deepEqual(c.view.days['2026-11-24'].e, [{ n: 'Porridge', k: 280 }]);
  assert.deepEqual(c.view.days['2026-11-24'].x, [{ n: 'Legs', k: 300 }]);
  assert.equal(c.view.profile.hist['2026-11-24'].rd, 71);
  assert.equal(c.view.train.sess.length, 1);
});

test('the cycle is a choice apart: sent only at the level chosen, never with the four areas alone', () => {
  const cycle = {
      on: true,
      kind: 'reg',
      ps: [{ s: '2026-11-07', e: '2026-11-11' }],
      d: { '2026-11-07': { f: 2, s: ['cr'], n: 'private' } },
    },
    withCy = { ...full(), cycle, today: '2026-12-04' };
  // everything else shared, the cycle not: nothing of it leaves, and the share looks as it always did
  const none = sharedCopy(withCy, all);
  assert.equal('cy' in none, false);
  assert.equal(Object.keys(none.share).length, 4);
  assert.doesNotMatch(JSON.stringify(none), /2026-11-07.*2026-11-11|private|"cy"/);
  assert.equal('cy' in sharedCopy(withCy, { ...all, cycle: true }), false, 'true is not a level');
  // level 1 with nothing else shared: the period days and no symptoms
  const one = sharedCopy(withCy, { cycle: 1 });
  assert.deepEqual(one.cy, { lv: 1, est: 1, len: 0, ps: [{ s: '2026-11-07', e: '2026-11-11' }] });
  assert.equal(one.share.cycle, 1);
  assert.equal(one.share.food, false);
  // level 2: flow and symptoms, and never the note
  const two = sharedCopy(withCy, { cycle: 2 });
  assert.deepEqual(two.cy.d, { '2026-11-07': { f: 2, s: ['cr'] } });
  assert.doesNotMatch(JSON.stringify(two), /private/);
  // a level left on the link after tracking was switched off, or with no record: nothing is sent or said
  for (const f of [{ ...withCy, cycle: { ...cycle, on: false } }, { ...withCy, cycle: null }, full()]) {
    const c = sharedCopy(f, { ...all, cycle: 2 });
    assert.equal('cy' in c, false);
    assert.equal('cycle' in c.share, false);
  }
});

test('only true counts as shared, and unknown areas are ignored', () => {
  const c = sharedCopy(full(), { food: 'yes', photos: true, weight: 1 });
  assert.deepEqual(c.share, { food: true, training: false, weight: true, recovery: false });
  assert.equal(Object.keys(c.share).length, 4);
});

test('the copy is bounded: 60 days of history, 14 days of diary, 30 sessions, 12 events', () => {
  const big = full();
  for (let i = 0; i < 200; i++) {
    const d = new Date(2026, 0, 1 + i).toISOString().slice(0, 10);
    big.profile.hist[d] = { k: 2000, n: 3 };
    big.days[d] = { date: d, e: [] };
    big.train.sess.push({ d, n: 'S' });
    big.ev.push({ d, k: 'dumbbell', s: 'x' });
  }
  const c = sharedCopy(big, all);
  assert.equal(Object.keys(c.view.profile.hist).length, 60);
  assert.equal(Object.keys(c.view.days).length, 14);
  assert.equal(c.view.train.sess.length, 30);
  assert.equal(c.ev.length, 12);
});

const own = () => ({
  week: '2026-11-16',
  hist: {
    '2026-11-16': { k: 2000, p: 120, n: 5, fi: 20, st: 8000 },
    '2026-11-17': { k: 2200, p: 140, n: 6, fi: 30, st: 10000 },
    '2026-11-18': { k: 0, p: 0, n: 0 },
    '2026-11-19': { k: 1800, p: 100, n: 4, im: 1 },
    '2026-11-23': { k: 9999, p: 999, n: 9 },
  },
  wts: [
    { d: '2026-11-15', kg: 90 },
    { d: '2026-11-16', kg: 80.4 },
    { d: '2026-11-20', kg: 80.0 },
  ],
  sess: [
    { d: '2026-11-17', kind: 'train' },
    { d: '2026-11-19', kind: 'rehab' },
    { d: '2026-11-21', kind: 'train' },
    { d: '2026-11-24', kind: 'train' },
  ],
  planned: 3,
});

test('the summary of a week: averages over the days logged in that week only, cut to what is shared', () => {
  assert.deepEqual(weekSummary(own(), { food: true, training: true, weight: true, recovery: true }), {
    week: '2026-11-16',
    days: 2,
    kcal: 2100,
    prot: 130,
    fibre: 25,
    kg: 80.2,
    weighs: 2,
    sess: 2,
    plan: 3,
    steps: 9000,
  });
  assert.deepEqual(weekSummary(own(), {}), { week: '2026-11-16' });
  assert.deepEqual(weekSummary(own(), { weight: true }), { week: '2026-11-16', kg: 80.2, weighs: 2 });
  const quiet = weekSummary({ week: '2026-11-16', hist: {}, wts: [], sess: [] }, { food: true, weight: true });
  assert.deepEqual(quiet, { week: '2026-11-16', days: 0, kcal: null, prot: null, fibre: null, kg: null, weighs: 0 });
});

test('engagement: a share of what was asked for; what is not shared or not asked does not count against them', () => {
  const base = {
    thisWeek: '2026-11-23',
    share: { food: true, training: true, weight: true },
    st: { logged7: 7, sess7: 3, plan7: 3 },
    schedule: { every: 1 },
    checkins: ['2026-11-16', '2026-11-09', '2026-11-02', '2026-10-26'].map(week => ({ week, kind: 'checkin' })),
    weeks: ['2026-11-16', '2026-11-09', '2026-11-02', '2026-10-26'].map(week => ({ week, data: { weighs: 2 } })),
  };
  assert.deepEqual([engagement(base).score, engagement(base).state], [100, 'On track']);
  const slipping = engagement({ ...base, st: { logged7: 3, sess7: 1, plan7: 3 }, checkins: base.checkins.slice(0, 2) });
  assert.equal(slipping.state, 'Slipping');
  assert.equal(slipping.score, Math.round(((2 / 4 + 3 / 7 + 1 / 3 + 4 / 4) / 4) * 100));
  const behind = engagement({
    ...base,
    st: { logged7: 0, sess7: 0, plan7: 3 },
    checkins: [],
    weeks: base.weeks.map(w => ({ ...w, data: { weighs: 0 } })),
  });
  assert.deepEqual([behind.score, behind.state], [0, 'Behind']);
  // food not shared and no check-in asked for: only training and weight are judged
  const narrow = engagement({
    ...base,
    share: { training: true, weight: true },
    schedule: null,
    st: { logged7: 0, sess7: 3, plan7: 3 },
  });
  assert.deepEqual(
    narrow.parts.map(p => p.key),
    ['training', 'weight'],
  );
  assert.equal(narrow.score, 100);
  assert.deepEqual(engagement({ thisWeek: '2026-11-23', share: {}, st: {}, weeks: [], checkins: [] }), {
    score: null,
    state: 'Not enough yet',
    parts: [],
  });
  // a fortnightly check-in asks for two in four weeks, and a consultation form is not a check-in
  const two = engagement({
    ...base,
    schedule: { every: 2 },
    checkins: [
      { week: '2026-11-16', kind: 'checkin' },
      { week: '2026-11-09', kind: 'consult' },
    ],
  });
  assert.deepEqual(two.parts[0], { key: 'checkins', label: 'Check-ins, last 4 weeks', done: 1, of: 2 });
});

test('engagement: nothing from before they became a client counts against them', () => {
  const c = {
    thisWeek: '2026-11-23',
    today: '2026-11-26',
    since: '2026-11-25',
    share: { food: true, weight: true },
    st: { logged7: 2 },
    schedule: { every: 1 },
    checkins: [],
    weeks: [{ week: '2026-11-16', data: { weighs: 0 } }],
  };
  // joined yesterday: too soon to be judged at all
  assert.deepEqual([engagement(c).score, engagement(c).state], [null, 'Not enough yet']);
  // joined three days ago: judged on those days of food, and no check-in or weigh-in week is due yet
  const fresh = engagement({ ...c, since: '2026-11-24', st: { logged7: 3 } });
  assert.deepEqual(fresh.parts, [{ key: 'food', label: 'Food logged, last 3 days', done: 3, of: 3 }]);
  assert.equal(fresh.state, 'On track');
  // this week's check-in already in: it counts for them
  const early = engagement({ ...c, checkins: [{ week: '2026-11-23', kind: 'checkin' }] });
  assert.deepEqual(early.parts[0], { key: 'checkins', label: 'Check-ins, last 1 week', done: 1, of: 1 });
  // a client of three full weeks who has sent one check-in
  const three = engagement({ ...c, since: '2026-11-02', checkins: [{ week: '2026-11-09', kind: 'checkin' }] });
  assert.deepEqual(three.parts[0], { key: 'checkins', label: 'Check-ins, last 3 weeks', done: 1, of: 3 });
  assert.equal(three.parts.find(p => p.key === 'weight').of, 3);
});

test('stall: three logged, weighed weeks with weight held give an intake estimate; anything less gives nothing', () => {
  const wk = (week, kg, kcal, days = 6, weighs = 3) => ({ week, data: { kg, kcal, days, weighs } });
  const weeks = [wk('2026-11-02', 84.1, 2210), wk('2026-11-09', 84.0, 2180), wk('2026-11-16', 84.05, 2240)];
  const base = { weeks, thisWeek: '2026-11-23' };
  assert.deepEqual(stall(base), { from: 84.1, to: 84.05, kcal: 2210, suggest: null, weeks: 3 });
  assert.equal(stall({ ...base, rate: 0.5, direction: 'lose' }).suggest, 1660);
  assert.equal(stall({ ...base, rate: 0.25, direction: 'gain' }).suggest, 2490);
  // weight is moving: not a stall
  assert.equal(stall({ ...base, weeks: [weeks[0], weeks[1], wk('2026-11-16', 83.6, 2240)] }), null);
  // a week with thin logging, no weigh-in, or missing altogether: say nothing rather than guess
  assert.equal(stall({ ...base, weeks: [weeks[0], wk('2026-11-09', 84, 2180, 3), weeks[2]] }), null);
  assert.equal(stall({ ...base, weeks: [weeks[0], wk('2026-11-09', null, 2180, 6, 0), weeks[2]] }), null);
  assert.equal(stall({ ...base, weeks: weeks.slice(1) }), null);
  // weight not shared: the summaries carry no weigh-ins, so there is nothing to work from
  assert.equal(stall({ ...base, weeks: weeks.map(w => ({ week: w.week, data: { kcal: 2200, days: 7 } })) }), null);
});

test('weekSummary: sleep, resting heart rate and HRV as week averages, only with Recovery shared', () => {
  const hist = {
    '2026-11-23': { sl: 7, rh: 55, hv: 60 },
    '2026-11-24': { sl: 8, rh: 57, hv: 70 },
    '2026-11-25': { k: 2000, n: 3 },
  };
  const own = { week: '2026-11-23', hist, wts: [], sess: [] };
  assert.deepEqual(weekSummary(own, { recovery: true }), { week: '2026-11-23', sl: 7.5, rh: 56, hv: 65 });
  assert.equal(weekSummary(own, { training: true }).sl, undefined, 'not shared: not sent');
  assert.equal(weekSummary({ ...own, hist: {} }, { recovery: true }).sl, undefined, 'no nights: nothing sent');
});

test('weekSummary: habits travel as a count and nothing else', () => {
  const own = { week: '2026-11-23', hist: {}, wts: [], sess: [], habits: { done: 9, of: 12 } };
  assert.deepEqual(weekSummary(own, {}), { week: '2026-11-23', hab: { done: 9, of: 12 } });
  assert.equal(weekSummary({ ...own, habits: { done: 0, of: 0 } }, {}).hab, undefined, 'no habits set: nothing sent');
});

test('weekSummary: a habit the coach set carries the seven marks of its week, and only well-formed ones', () => {
  const own = { week: '2026-11-23', hist: {}, wts: [], sess: [] },
    per = ds =>
      weekSummary({ ...own, habits: { done: 2, of: 3, per: [{ id: 'a', d: 2, o: 3, r: 2, b: 4, m: 0, ds }] } }, {}).hab
        .per[0];
  assert.equal(per('1-z-0--').ds, '1-z-0--');
  for (const bad of ['1-1', '2026-11-23', '1-z-0--x', 1101000, undefined]) assert.equal('ds' in per(bad), false);
  assert.equal(per('1-z-0--').note, undefined, 'nothing but the listed fields travels');
  const hx = v =>
    weekSummary({ ...own, habits: { done: 2, of: 3, per: [{ id: 'a', d: 2, o: 3, r: 2, b: 4, m: 0, hx: v }] } }, {}).hab
      .per[0];
  assert.equal(hx('1-z-0--'.repeat(5)).hx, '1-z-0--'.repeat(5));
  for (const bad of ['1-z-0--', '1'.repeat(36), 'x'.repeat(35)]) assert.equal('hx' in hx(bad), false);
});

test('msgRef: a message can be about a habit', () => {
  assert.equal(msgRef({ k: 'hb', id: 'h1', d: '2026-11-25', n: 'Walk' }).k, 'hb');
  assert.equal(msgRef({ k: 'nope' }).k, 'day');
});

test('maintenance: intake less the energy in the weight lost, from three or more logged and weighed weeks', () => {
  const wk = (week, kg, kcal, days = 6, weighs = 3) => ({ week, data: { kg, kcal, days, weighs } });
  // four weeks at 2,000 kcal a day, down 1.5 kg over 21 days: 1.5 x 7,700 / 21 = 550 a day above intake
  const weeks = [
    wk('2026-10-26', 86, 2000),
    wk('2026-11-02', 85.5, 2000),
    wk('2026-11-09', 85, 2000),
    wk('2026-11-16', 84.5, 2000),
  ];
  assert.deepEqual(maintenance({ weeks, thisWeek: '2026-11-23' }), {
    kcal: 2550,
    intake: 2000,
    from: 86,
    to: 84.5,
    weeks: 4,
    days: 21,
  });
  // gaining on 3,000: maintenance is under intake
  const up = [wk('2026-11-02', 70, 3000), wk('2026-11-09', 70.3, 3000), wk('2026-11-16', 70.6, 3000)];
  assert.equal(maintenance({ weeks: up, thisWeek: '2026-11-23' }).kcal, 2670);
  // two weeks, a week of thin logging among three, or the current unfinished week: nothing rather than a guess
  assert.equal(maintenance({ weeks: weeks.slice(2), thisWeek: '2026-11-23' }), null);
  assert.equal(
    maintenance({ weeks: [weeks[1], wk('2026-11-09', 85, 2000, 2), weeks[3]], thisWeek: '2026-11-23' }),
    null,
  );
  assert.equal(
    maintenance({ weeks: weeks.slice(1).concat([wk('2026-11-23', 84, 2000)]), thisWeek: '2026-11-23' }).weeks,
    3,
  );
  assert.equal(maintenance({ weeks: [], thisWeek: '2026-11-23' }), null);
});

test('intake flags: a logged week under the floor, and weight falling faster than 1% a week', () => {
  const wk = (week, kg, kcal, days = 6, weighs = 3) => ({ week, data: { kg, kcal, days, weighs } });
  const c = weeks => intakeFlags({ weeks, thisWeek: '2026-11-23', floor: 1200 });
  assert.deepEqual(c([wk('2026-11-09', 80, 1900), wk('2026-11-16', 79.7, 1900)]), []);
  assert.deepEqual(c([wk('2026-11-16', 80, 1050)]), [
    'Logged about 1050 kcal a day last week, under the 1200 kcal Ember treats as the lowest daily target',
  ]);
  assert.deepEqual(c([wk('2026-11-16', 80, 1050, 2)]), [], 'a thinly logged week says nothing about intake');
  assert.deepEqual(c([wk('2026-11-09', 80, 1900), wk('2026-11-16', 78.9, 1900)]), [
    'Weight is falling about 1.1 kg a week, more than 1% of body weight',
  ]);
  assert.deepEqual(
    c([wk('2026-11-02', 80, 1900), wk('2026-11-16', 79, 1900)]),
    [],
    'a kilogram in a fortnight is within it',
  );
});

test('a filter from Ember AI is checked before use, and a client with no figure for it never matches', () => {
  assert.deepEqual(
    findFilter({ field: 'protPct', op: 'lt', value: '80', words: 'Clients under 80% of their protein' }),
    {
      field: 'protPct',
      op: 'lt',
      value: 80,
      words: 'Clients under 80% of their protein',
    },
  );
  for (const bad of [
    null,
    {},
    { field: 'email', op: 'lt', value: 1 },
    { field: 'idle', op: 'like', value: 1 },
    { field: 'idle', op: 'gt', value: 'x' },
    { field: 'none', words: 'Try asking about protein' },
  ])
    assert.equal(findFilter(bad), null);
  const rows = [
    { id: 'a', vals: { protPct: 60, idle: 0 } },
    { id: 'b', vals: { protPct: 95, idle: 5 } },
    { id: 'c', vals: { protPct: null, idle: 9 } }, // food not shared
    { id: 'd', vals: { idle: 5 } },
  ];
  assert.deepEqual(findMatch({ field: 'protPct', op: 'lt', value: 80 }, rows), ['a']);
  assert.deepEqual(findMatch({ field: 'idle', op: 'gt', value: 3 }, rows), ['b', 'c', 'd']);
  assert.deepEqual(findMatch({ field: 'idle', op: 'eq', value: 5 }, rows), ['b', 'd']);
});

test("a coach's photo is a small plain picture, never a link or SVG", () => {
  assert.equal(photoOk('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(photoOk('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(photoOk('data:image/webp;base64,UklGRg=='), true);
  assert.equal(photoOk('https://example.test/me.jpg'), false);
  assert.equal(photoOk('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false);
  assert.equal(photoOk('data:image/jpeg;base64,AAAA" onerror="x'), false);
  assert.equal(photoOk('data:image/jpeg;base64,' + 'A'.repeat(70000)), false, 'nothing large');
  assert.equal(photoOk(''), false);
  assert.equal(photoOk(null), false);
});

test('an invitation is emailed through the server, and the coach is told plainly whether it went', async () => {
  const { emailInvite, inviteEmailWords } = await import('../src/app/coaching.js');
  const asked = [];
  const access = (status, body) => ({
    url: 'https://x.test/functions/v1/invite',
    key: 'pk',
    token: async () => 'tok',
    fetch: async (url, init) => {
      asked.push([url, JSON.parse(init.body), init.headers.Authorization]);
      return new Response(JSON.stringify(body), { status });
    },
  });
  assert.deepEqual(await emailInvite(access(200, { sent: true }), 'L1'), { sent: true });
  assert.deepEqual(asked[0], ['https://x.test/functions/v1/invite', { link: 'L1' }, 'Bearer tok']);
  const off = await emailInvite(access(503, { error: { code: 'email_off' } }), 'L1');
  assert.deepEqual(off, { sent: false, why: 'email_off' });
  assert.deepEqual(await emailInvite({ ...access(200, {}), token: async () => undefined }, 'L1'), {
    sent: false,
    why: 'not_signed_in',
  });
  const down = await emailInvite({ ...access(200, {}), fetch: async () => Promise.reject(new Error('offline')) }, 'L1');
  assert.deepEqual(down, { sent: false, why: 'unreachable' });
  assert.match(inviteEmailWords({ sent: true }, 'a@b.ie'), /^Ember emailed the invitation to a@b\.ie/);
  assert.match(inviteEmailWords(off, 'a@b.ie'), /^Ember has not emailed them/);
  assert.match(inviteEmailWords(down, 'a@b.ie'), /could not be sent/);
});

test('a day of every habit the coach set goes whatever is shared, and an activity line keeps its id for a Like', () => {
  const f = full();
  f.ev = [
    { id: 'h:2026-11-24', d: '2026-11-24', k: 'check', s: 'Did every habit you set' },
    { id: 's1', d: '2026-11-24', k: 'dumbbell', s: 'Finished Legs, 50 min' },
  ];
  const none = sharedCopy(f, {});
  assert.deepEqual(
    none.ev.map(e => e.id),
    ['h:2026-11-24'],
  );
  const tr = sharedCopy(f, { training: true });
  assert.deepEqual(
    tr.ev.map(e => e.id),
    ['h:2026-11-24', 's1'],
  );
});

/* just enough of the database for the two reads below: it answers with rows and remembers what was asked */
function fakeTables(tables) {
  const asked = [];
  const from = table => {
    const q = { table, cols: '', ids: null, before: Infinity, max: Infinity, down: false };
    const b = {
      select: cols => ((q.cols = cols), b),
      in: (k, ids) => ((q.ids = ids), b),
      lt: (k, v) => ((q.before = v), b),
      order: (k, o) => ((q.down = !o.ascending), b),
      limit: n => ((q.max = n), b),
      then: (ok, bad) => {
        asked.push(q);
        let rows = tables[table].filter(r => (!q.ids || q.ids.includes(r.link_id)) && !(r.id >= q.before));
        if (q.down) rows = rows.slice().sort((x, y) => y.id - x.id);
        const keep = q.cols.split(', ');
        const data = rows
          .slice(0, q.max)
          .map(r => Object.fromEntries(Object.entries(r).filter(([k]) => keep.includes(k))));
        return Promise.resolve({ data, error: null }).then(ok, bad);
      },
    };
    return b;
  };
  return { from, asked };
}

test('a second look at what clients sent reads only the copies that are new', async () => {
  const rows = ['a', 'b', 'c'].map(link_id => ({ link_id, data: { n: 1 }, updated_at: '09:00' })),
    c = fakeTables({ coach_status: rows }),
    api = coachingApi(c, 'me');
  const first = await api.statuses({});
  assert.deepEqual(Object.keys(first), ['a', 'b', 'c']);
  assert.equal(c.asked.length, 1);
  // nothing sent since: only the dates are read, and the copies are the ones already held
  assert.deepEqual(await api.statuses(first), first);
  assert.equal(c.asked.length, 2);
  assert.ok(!c.asked[1].cols.includes('data'));
  // one client sent something, one is gone and one is new
  rows[1] = { link_id: 'b', data: { n: 2 }, updated_at: '09:05' };
  rows[2] = { link_id: 'd', data: { n: 1 }, updated_at: '09:06' };
  const next = await api.statuses(first);
  assert.deepEqual(Object.keys(next), ['a', 'b', 'd']);
  assert.equal(next.a, first.a);
  assert.deepEqual(next.b.data, { n: 2 });
  assert.deepEqual(c.asked.at(-1).ids, ['b', 'd']);
});

test('the first look at messages reads back from the newest to what this device holds', async () => {
  const coach_messages = Array.from({ length: 1200 }, (_, i) => ({
      id: i + 1,
      link_id: 'a',
      sender: i % 2 ? 'me' : 'x',
    })),
    c = fakeTables({ coach_messages }),
    api = coachingApi(c, 'me');
  const near = await api.messagesNew(1150);
  assert.equal(c.asked.length, 1);
  assert.deepEqual([near.length, near[0].id, near.at(-1).id], [500, 701, 1200], 'oldest first');
  assert.equal(near.at(-1).mine, true);
  c.asked.length = 0;
  assert.equal((await api.messagesNew(600)).length, 1000);
  assert.equal(c.asked.length, 2);
  const all = await api.messagesNew();
  assert.deepEqual([all.length, all[0].id], [1200, 1]);
  assert.equal(new Set(all.map(m => m.id)).size, 1200, 'none twice');
});
