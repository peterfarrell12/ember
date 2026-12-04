// Cycle tracking: the rules, worked out on the device from the dates a person logs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  symptomParts,
  weightMatch,
  cycleReminder,
  periodsFromHealth,
  mergeHealth,
  cycleForCoach,
  cycleFromCoach,
  longGap,
  CY_GAP,
  sampleCycle,
  cyLevel,
  CY_LEVELS,
  cyDiff,
  emptyCycle,
  cleanCycle,
  periods,
  periodLen,
  cycleLens,
  cycleStats,
  nextPeriod,
  expectedDays,
  dayInfo,
  cycleWords,
  dueAsk,
  startPeriod,
  endPeriod,
  setPeriod,
  setDay,
  shadeBands,
  cycleList,
  symptomCounts,
  cycleRows,
  cyAdd,
} from '../src/app/cycle.js';

const TODAY = '2026-12-04';
const on = (ps, more = {}) => cleanCycle({ on: true, kind: 'reg', ps, ...more });
/** three cycles of 28, 30 and 27 days, the last period closed */
const THREE = [
  { s: '2026-09-10', e: '2026-09-14' },
  { s: '2026-10-08', e: '2026-10-12' },
  { s: '2026-11-07', e: '2026-11-11' },
  { s: '2026-12-04', e: '' },
];

test('a record is cleaned: unknown fields dropped, periods in order, overlaps joined', () => {
  const c = cleanCycle({
    on: 1,
    kind: 'nope',
    len: 99,
    extra: 'x',
    ps: [
      { s: '2026-11-07', e: '2026-11-11' },
      { s: '2026-10-08', e: '2026-10-12' },
      { s: '2026-11-10', e: '2026-11-13' },
      { s: 'bad' },
    ],
    d: { '2026-11-07': { f: 2, s: ['cr', 'zz', 'cr'], n: '  sore ' }, '2026-11-08': { f: 9 }, nope: { f: 1 } },
  });
  assert.equal(c.kind, 'reg');
  assert.equal(c.len, 0);
  assert.equal(/** @type {any} */ (c).extra, undefined);
  assert.deepEqual(c.ps, [
    { s: '2026-10-08', e: '2026-10-12' },
    { s: '2026-11-07', e: '2026-11-13' },
  ]);
  assert.deepEqual(c.d, { '2026-11-07': { f: 2, s: ['cr'], n: 'sore' } });
  assert.deepEqual(cleanCycle(null), emptyCycle());
});

test('only the newest period can be still going; a period is never longer than a fortnight', () => {
  const c = cleanCycle({
    ps: [
      { s: '2026-10-08', e: '' },
      { s: '2026-11-07', e: '2026-12-20' },
    ],
  });
  assert.deepEqual(c.ps[0], { s: '2026-10-08', e: '2026-10-12', x: 1 });
  assert.equal(c.ps[1].e, '2026-11-20');
});

test('the usual cycle is the middle of the last six, with the shortest and longest', () => {
  const c = on(THREE);
  assert.deepEqual(cycleLens(c), [28, 30, 27]);
  assert.deepEqual(cycleStats(c), { n: 3, typ: 28, lo: 27, hi: 30, plen: 5 });
  // with nothing to go on, what she said at set-up, else 28
  assert.equal(cycleStats(on([{ s: '2026-11-20', e: '' }], { len: 31 })).typ, 31);
  assert.equal(cycleStats(on([])).typ, 28);
});

test('a gap too long to be one cycle is left out of the sums', () => {
  const c = on([
    { s: '2026-06-01', e: '2026-06-05' },
    { s: '2026-09-10', e: '2026-09-14' },
    { s: '2026-10-08', e: '2026-10-12' },
  ]);
  assert.deepEqual(cycleLens(c), [28]);
});

test('a period still going runs to today, and after ten days is taken to have lasted the usual length', () => {
  const c = on([
    { s: '2026-10-01', e: '2026-10-04' },
    { s: '2026-12-01', e: '' },
  ]);
  assert.equal(periodLen(c), 4);
  assert.deepEqual(periods(c, TODAY)[1], { s: '2026-12-01', e: TODAY, open: true, x: false });
  assert.deepEqual(periods(c, '2026-12-20')[1], { s: '2026-12-01', e: '2026-12-04', open: false, x: true });
});

test('the next period: a span when her cycles vary, one day until two cycles are logged', () => {
  const c = on(THREE.slice(0, 3));
  // last began 7 November; cycles of 28 and 30 days
  assert.deepEqual(nextPeriod(c, '2026-11-20'), {
    on: '2026-12-06',
    from: '2026-12-05',
    to: '2026-12-07',
    n: 2,
    late: 0,
  });
  assert.equal(nextPeriod(c, '2026-12-10').late, 3);
  const one = on([{ s: '2026-11-07', e: '2026-11-11' }]);
  assert.deepEqual(nextPeriod(one, '2026-11-20'), {
    on: '2026-12-05',
    from: '2026-12-05',
    to: '2026-12-05',
    n: 0,
    late: 0,
  });
});

test('no predictions and no named parts unless her cycles are regular', () => {
  for (const kind of ['irr', 'hc', 'none']) {
    const c = on(THREE.slice(0, 3), { kind });
    assert.equal(nextPeriod(c, '2026-11-20'), null);
    assert.equal(expectedDays(c, '2026-11-20').size, 0);
    assert.equal(dayInfo(c, '2026-11-20', '2026-11-20').part, '');
    assert.equal(dueAsk(c, '2026-12-06'), '');
  }
  assert.equal(cycleWords(on(THREE.slice(0, 3), { kind: 'irr' }), '2026-11-20', '2026-11-20'), 'Cycle day 14');
  assert.equal(cycleWords(on(THREE.slice(0, 3), { kind: 'hc' }), '2026-11-20', '2026-11-20'), '');
  assert.equal(cycleWords(on(THREE.slice(0, 3), { kind: 'hc' }), '2026-11-08', '2026-11-20'), 'Period, day 2');
});

test('nothing is predicted when the last period is too long ago', () => {
  assert.equal(nextPeriod(on([{ s: '2026-08-01', e: '2026-08-05' }]), TODAY), null);
  assert.equal(cycleWords(on([{ s: '2026-08-01', e: '2026-08-05' }]), TODAY, TODAY), '');
});

test('the parts of a 28-day cycle, in plain words', () => {
  const c = on([{ s: '2026-11-07', e: '2026-11-11' }]);
  const part = day => dayInfo(c, cyAdd('2026-11-07', day - 1), '2026-12-31').part;
  assert.equal(part(1), 'period');
  assert.equal(part(5), 'period');
  assert.equal(part(6), 'after');
  assert.equal(part(11), 'after');
  assert.equal(part(12), 'mid');
  assert.equal(part(16), 'mid');
  assert.equal(part(17), 'before');
  assert.equal(part(28), 'before');
  assert.equal(part(29), 'due');
  assert.equal(cycleWords(c, '2026-11-28', '2026-11-28'), 'Day 22 · Before your period');
  assert.equal(cycleWords(c, '2026-11-08', '2026-11-28'), 'Period, day 2');
  assert.equal(cycleWords(c, '2026-12-06', '2026-12-06'), 'Day 30 · Period expected');
});

test('a finished cycle uses its real length, one under way the usual length', () => {
  // a 35-day cycle: day 20 is still "after", where a 28-day guess would say "before"
  const c = on([
    { s: '2026-10-01', e: '2026-10-05' },
    { s: '2026-11-05', e: '2026-11-09' },
  ]);
  const d = dayInfo(c, '2026-10-18', TODAY);
  assert.deepEqual([d.cd, d.part, d.est], [18, 'after', false]);
  assert.equal(dayInfo(c, '2026-11-20', '2026-11-20').est, true);
});

test('the days ahead a period is expected on, and none once it is late', () => {
  const c = on([{ s: '2026-11-07', e: '2026-11-11' }]);
  const days = expectedDays(c, '2026-11-20');
  assert.ok(days.has('2026-12-05') && days.has('2026-12-09') && !days.has('2026-12-10'));
  assert.ok(days.has('2027-01-02'));
  assert.equal(cycleWords(c, '2026-12-05', '2026-11-20'), 'Period expected');
  assert.equal(expectedDays(c, '2026-12-08').size, 0);
});

test('what is asked today: has it started on the days it is expected, has it ended past the usual length', () => {
  const c = on([{ s: '2026-11-07', e: '2026-11-11' }]);
  assert.equal(dueAsk(c, '2026-12-04'), '');
  assert.equal(dueAsk(c, '2026-12-05'), 'start');
  assert.equal(dueAsk(c, '2026-12-12'), 'start');
  assert.equal(dueAsk(c, '2026-12-13'), ''); // a week late: it stops asking
  assert.equal(dueAsk({ ...c, ask: '2026-12-05' }, '2026-12-05'), ''); // "Not yet" today
  assert.equal(dueAsk({ ...c, on: false }, '2026-12-05'), '');
  const going = on([{ s: '2026-12-01', e: '' }]);
  assert.equal(dueAsk(going, '2026-12-05'), '');
  assert.equal(dueAsk(going, '2026-12-06'), 'end');
});

test('starting and ending a period', () => {
  let c = startPeriod(on([]), TODAY, TODAY);
  assert.deepEqual(c.ps, [{ s: TODAY, e: '' }]);
  assert.equal(startPeriod(c, TODAY, TODAY), c); // already in one
  c = endPeriod(c, '2026-12-08', '2026-12-08');
  assert.deepEqual(c.ps, [{ s: TODAY, e: '2026-12-08' }]);
  // it began earlier than was logged
  c = startPeriod(c, '2026-12-02', '2026-12-08');
  assert.deepEqual(c.ps, [{ s: '2026-12-02', e: '2026-12-08' }]);
  // one from long ago is given the usual length, marked as assumed
  c = startPeriod(c, '2026-11-03', '2026-12-08');
  assert.deepEqual(c.ps[0], { s: '2026-11-03', e: '2026-11-09', x: 1 });
  // a new one while another was left open settles the old one
  c = startPeriod(on([{ s: '2026-11-07', e: '' }]), TODAY, TODAY);
  assert.deepEqual(c.ps, [
    { s: '2026-11-07', e: '2026-11-11', x: 1 },
    { s: TODAY, e: '' },
  ]);
  assert.equal(startPeriod(c, '2027-01-01', TODAY), c); // not in the future
  assert.equal(endPeriod(c, '2026-12-01', TODAY), c); // not before it began
});

test('changing and removing a period by hand', () => {
  let c = on(THREE.slice(0, 3));
  c = setPeriod(c, '2026-10-08', '2026-10-09', '2026-10-14');
  assert.deepEqual(c.ps[1], { s: '2026-10-09', e: '2026-10-14' });
  c = setPeriod(c, '2026-10-09');
  assert.equal(c.ps.length, 2);
});

test('a day keeps flow, symptoms and a note, and is dropped when emptied', () => {
  let c = setDay(on([]), TODAY, { f: 3, s: ['cr', 'bl'] });
  c = setDay(c, TODAY, { n: 'rough day' });
  assert.deepEqual(c.d[TODAY], { f: 3, s: ['cr', 'bl'], n: 'rough day' });
  c = setDay(c, TODAY, { f: 0, s: [], n: '' });
  assert.deepEqual(c.d, {});
});

test('what is shaded on the weight chart: period days and the five days before each', () => {
  const c = on(THREE.slice(0, 3));
  const bands = shadeBands(c, '2026-10-01', '2026-11-20', '2026-11-20');
  assert.deepEqual(bands, [
    { a: '2026-10-03', b: '2026-10-07', k: 'pre' },
    { a: '2026-10-08', b: '2026-10-12', k: 'period' },
    { a: '2026-11-02', b: '2026-11-06', k: 'pre' },
    { a: '2026-11-07', b: '2026-11-11', k: 'period' },
  ]);
  // the days before one that has not come yet, up to today, as an estimate
  const soon = shadeBands(c, '2026-11-20', '2026-12-03', '2026-12-03');
  assert.deepEqual(soon, [{ a: '2026-12-01', b: '2026-12-03', k: 'pre', est: true }]);
});

test('the list of cycles, newest first', () => {
  const list = cycleList(on(THREE), TODAY);
  assert.deepEqual(list[0], { s: TODAY, e: TODAY, open: true, x: false, plen: 1, len: 0, now: true });
  assert.deepEqual([list[1].s, list[1].plen, list[1].len], ['2026-11-07', 5, 27]);
});

test('symptoms counted, and the export has a row a day', () => {
  let c = on(THREE.slice(0, 3));
  c = setDay(c, '2026-11-07', { f: 2, s: ['cr'] });
  c = setDay(c, '2026-11-08', { s: ['cr', 'hd'], n: 'note, with a comma' });
  c = setDay(c, '2026-11-20', { s: ['le'] });
  assert.deepEqual(symptomCounts(c, '2026-11-01'), [
    ['cr', 'Cramps', 2],
    ['hd', 'Headache', 1],
    ['le', 'Low energy', 1],
  ]);
  const rows = cycleRows(c, '2026-11-20');
  assert.deepEqual(rows[0], ['Date', 'Period day', 'Flow', 'Symptoms', 'Note']);
  assert.equal(rows.length, 1 + 15 + 1);
  assert.deepEqual(
    rows.find(r => r[0] === '2026-11-08'),
    ['2026-11-08', '2', '', 'Cramps; Headache', 'note, with a comma'],
  );
  assert.deepEqual(rows[rows.length - 1], ['2026-11-20', '', '', 'Low energy', '']);
});

// The record must stay out of everything that leaves the person's own screens. These read the source, because
// the mistake they guard against is one line added somewhere else.
test('the cycle record stays apart: not on a widget, not counted, not read outside its own file', async () => {
  const fs = await import('node:fs'),
    dir = new URL('../src/app/', import.meta.url),
    read = f => fs.readFileSync(new URL(f, dir), 'utf8');
  assert.match(read('05j-widgets.js'), /r\.kind !== 'cycle'/, 'the To do row about a period is kept off the widgets');
  assert.doesNotMatch(read('usage.js'), /\bcy[A-Z]\w*|cycle/, 'no cycle action is counted');
  const others = fs
    .readdirSync(dir)
    .filter(f => /^0.*\.js$/.test(f) && !['08wl-cycle.js', '08y-account.js'].includes(f))
    .filter(f => /(?<![\w$.])CY(?![\w$])/.test(read(f)));
  assert.deepEqual(others, [], 'only the cycle screens and the person’s own export read the record');
  for (const f of ['widgets.js', 'ai-tasks.js', 'ai-server.js'])
    assert.doesNotMatch(read(f), /cycle\.js|cleanCycle|cycleWords/, f + ' knows nothing of it');
  // what a coach is sent is cut in one place, by the cycle's own rule, and only from the record handed to it
  assert.match(read('coaching.js'), /cycleForCoach\(full\.cycle, on\.cycle/, 'the shared copy cuts the cycle by level');
  // a coach's screens read a client's cycle through cyOf alone, and never the coach's own record
  const coach = fs.readdirSync(dir).filter(f => /^0.*\.js$/.test(f) && /\bc\.cy\b/.test(read(f)));
  assert.deepEqual(coach, ['08wm-cyclecoach.js'], 'only cyOf reads what a client shared');
  // nothing of it goes to Ember AI, the bell or a rule
  for (const f of ['08u-assist.js', '08vm-bell.js', 'bell.js', 'automations.js', '05j-widgets.js'])
    assert.doesNotMatch(read(f), /cyOf\(|cyMine\(|\.cy\b/, f + ' does not read a cycle');
});

test('what a coach is sent: nothing unless shared, period days at level 1, flow and symptoms at level 2, never a note', () => {
  const t = '2026-12-04',
    c = cleanCycle({
      on: true,
      kind: 'reg',
      len: 29,
      ps: [
        { s: '2025-01-01', e: '2025-01-05' },
        { s: '2026-10-09', e: '2026-10-13' },
        { s: '2026-11-07', e: '2026-11-11' },
      ],
      d: {
        '2026-11-07': { f: 3, s: ['cr'], n: 'a private note' },
        '2026-11-20': { n: 'only a note' },
        '2026-06-01': { f: 1 },
      },
    });
  assert.equal(cycleForCoach(c, 0, t), null);
  assert.equal(cycleForCoach(c, true, t), null, 'true is not a level');
  assert.equal(cycleForCoach(c, 3, t), null);
  assert.equal(cycleForCoach({ ...c, on: false }, 2, t), null, 'tracking off: nothing, whatever the level');
  assert.equal(cycleForCoach(null, 2, t), null);
  const one = cycleForCoach(c, 1, t);
  assert.deepEqual(one, {
    lv: 1,
    est: 1,
    len: 29,
    ps: [
      { s: '2026-10-09', e: '2026-10-13' },
      { s: '2026-11-07', e: '2026-11-11' },
    ],
  });
  assert.equal('d' in one, false, 'no symptoms at level 1');
  const two = cycleForCoach(c, 2, t);
  assert.deepEqual(
    two.d,
    { '2026-11-07': { f: 3, s: ['cr'] } },
    'ninety days, flow and symptoms, a day with only a note left out',
  );
  assert.doesNotMatch(JSON.stringify(two), /note/, 'a note is never sent');
  // why there is no estimate is not said
  for (const kind of ['irr', 'hc', 'none']) {
    const got = cycleForCoach({ ...c, kind }, 2, t);
    assert.equal(got.est, 0);
    assert.equal(got.len, 0);
    assert.doesNotMatch(JSON.stringify(got), /hc|none|irr|kind/);
  }
});

test('the coach\u2019s side reads what arrived with the same rules, and nothing from a level it was not given', () => {
  const t = '2026-12-04',
    c = {
      on: true,
      kind: 'reg',
      len: 0,
      ps: [
        { s: '2026-10-09', e: '2026-10-13' },
        { s: '2026-11-07', e: '2026-11-11' },
      ],
      d: { '2026-11-07': { f: 2, s: ['cr'], n: 'x' } },
    },
    got = cycleFromCoach(cycleForCoach(c, 2, t));
  assert.equal(got.lv, 2);
  assert.equal(
    cycleWords(got.rec, t, t),
    cycleWords(cleanCycle(c), t, t),
    'the coach reads the same day the person does',
  );
  assert.deepEqual(nextPeriod(got.rec, t), nextPeriod(cleanCycle(c), t));
  assert.deepEqual(got.rec.d, { '2026-11-07': { f: 2, s: ['cr'] } });
  // a copy that claims level 1 but carries days: the days are dropped; a note that slipped in is dropped too
  assert.deepEqual(cycleFromCoach({ lv: 1, est: 1, ps: c.ps, d: c.d }).rec.d, {});
  assert.equal(JSON.stringify(cycleFromCoach({ lv: 2, est: 1, ps: c.ps, d: c.d })).includes('"n"'), false);
  assert.equal(cycleFromCoach(null), null);
  assert.equal(cycleFromCoach({ ps: c.ps }), null, 'no level: nothing was shared');
  assert.equal(cycleFromCoach({ lv: 1, est: 0, ps: c.ps }).rec.kind, 'irr');
  assert.equal(
    nextPeriod(cycleFromCoach({ lv: 1, est: 0, ps: c.ps }).rec, t),
    null,
    'no estimate where the person has none',
  );
});

test('a long gap: said after ninety days, only to someone who expects periods', () => {
  const c = k => ({ on: true, kind: k, ps: [{ s: '2026-08-01', e: '2026-08-05' }], d: {} });
  assert.equal(CY_GAP, 90);
  assert.equal(longGap(c('reg'), '2026-10-30'), 0, 'ninety days exactly: not yet');
  assert.equal(longGap(c('reg'), '2026-10-31'), 91);
  assert.equal(longGap(c('irr'), '2026-12-04'), 125);
  assert.equal(longGap(c('hc'), '2026-12-04'), 0);
  assert.equal(longGap(c('none'), '2026-12-04'), 0);
  assert.equal(longGap({ ...c('reg'), on: false }, '2026-12-04'), 0);
  assert.equal(
    longGap({ on: true, kind: 'reg', ps: [], d: {} }, '2026-12-04'),
    0,
    'nothing logged yet: nothing to measure from',
  );
});

test('a sample cycle: six periods about four weeks apart, the same each time, symptoms only at level 2', () => {
  const t = '2026-12-04',
    a = sampleCycle(1234, t, 2),
    b = sampleCycle(1234, t, 2),
    one = sampleCycle(1234, t, 1);
  assert.deepEqual(a, b);
  assert.equal(a.ps.length, 6);
  assert.equal(a.est, 1);
  assert.ok(a.ps[5].s <= t && cyDiff(a.ps[5].s, t) < 35);
  for (let i = 1; i < 6; i++)
    assert.ok(cyDiff(a.ps[i - 1].s, a.ps[i].s) >= 26 && cyDiff(a.ps[i - 1].s, a.ps[i].s) <= 33);
  assert.ok(Object.keys(a.d).length > 3);
  assert.equal('d' in one, false);
  assert.ok(nextPeriod(cycleFromCoach(a).rec, t), 'a sample has a next period to show');
});

test('sharing levels: 1 and 2 only', () => {
  assert.deepEqual([0, 1, 2, 3, '1', true, null, undefined, 1.5].map(cyLevel), [0, 1, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(
    CY_LEVELS.map(l => l[0]),
    [0, 1, 2],
  );
  assert.equal(cleanCycle({ on: true, sat: '2026-12-04T10:00:00.000Z', sv: 1 }).sv, 1);
});

test('her patterns: which part of the cycle a symptom falls in, once two cycles are logged', () => {
  const t = '2026-12-04',
    c = cleanCycle({
      on: true,
      kind: 'reg',
      ps: [
        { s: '2026-09-11', e: '2026-09-15' },
        { s: '2026-10-09', e: '2026-10-13' },
        { s: '2026-11-06', e: '2026-11-10' },
      ],
      d: {
        '2026-09-11': { s: ['cr'] },
        '2026-10-09': { s: ['cr'] },
        '2026-10-10': { s: ['cr', 'hd'] },
        '2026-11-06': { s: ['cr'] },
        '2026-11-03': { s: ['hd'] },
        '2026-10-22': { s: ['hd'] },
        '2026-10-01': { s: ['bl'] },
      },
    });
  const got = symptomParts(c, t);
  assert.deepEqual(
    got.map(r => [r.k, r.n, r.top]),
    [
      ['cr', 4, 'period'],
      ['hd', 3, ''],
    ],
  );
  assert.deepEqual(symptomParts({ ...c, kind: 'irr' }, t), [], 'no parts where Ember names none');
  assert.deepEqual(symptomParts(cleanCycle({ on: true, kind: 'reg', ps: c.ps.slice(-1), d: c.d }), t), []);
});

test('weight at the same point of the last cycle', () => {
  const t = '2026-12-04',
    c = cleanCycle({
      on: true,
      kind: 'reg',
      ps: [
        { s: '2026-10-28', e: '2026-11-01' },
        { s: '2026-11-25', e: '2026-11-29' },
      ],
    }),
    wts = [
      { d: '2026-11-01', kg: 66 },
      { d: '2026-11-05', kg: 64.8 },
      { d: '2026-11-20', kg: 65.9 },
      { d: '2026-12-03', kg: 64.2 },
    ];
  // 3 Dec is day 9 of this cycle; day 9 of the last was 5 Nov
  assert.deepEqual(weightMatch(c, wts, t), {
    cd: 9,
    now: { d: '2026-12-03', kg: 64.2 },
    was: { d: '2026-11-05', kg: 64.8 },
    diff: -0.6,
  });
  assert.equal(weightMatch(c, wts.slice(0, 3), t), null, 'no recent weigh-in');
  assert.equal(weightMatch(c, [wts[0], wts[3]], t), null, 'nothing near the same day last cycle');
  assert.equal(weightMatch({ ...c, kind: 'hc' }, wts, t), null);
  assert.equal(weightMatch(cleanCycle({ on: true, kind: 'reg', ps: c.ps.slice(1) }), wts, t), null, 'one cycle only');
});

test('the reminder: the day before the first day a period is expected, only if she asked', () => {
  const c = cleanCycle({ on: true, kind: 'reg', len: 28, rem: '09:00', ps: [{ s: '2026-11-10', e: '2026-11-14' }] });
  assert.deepEqual(cycleReminder(c, '2026-12-01'), { date: '2026-12-07', time: '09:00' });
  assert.deepEqual(cycleReminder(c, '2026-12-07'), { date: '2026-12-07', time: '09:00' });
  assert.equal(cycleReminder(c, '2026-12-08'), null, 'the day has gone');
  assert.equal(cycleReminder(c, '2026-12-12'), null, 'late: nothing to place');
  assert.equal(cycleReminder({ ...c, rem: '' }, '2026-12-01'), null);
  assert.equal(cycleReminder({ ...c, kind: 'irr' }, '2026-12-01'), null);
  assert.equal(cycleReminder({ ...c, on: false }, '2026-12-01'), null);
  assert.equal(cleanCycle({ rem: '25:00' }).rem, '');
});

test('periods from Apple Health: days that follow one another are one period, and what she logged always wins', () => {
  const days = [
    { date: '2026-10-09', flow: 3, start: true },
    { date: '2026-10-10', flow: 2 },
    { date: '2026-10-12', flow: 1 }, // one day between: the same period
    { date: '2026-11-06', flow: 0, start: true },
    { date: '2026-11-07', flow: 2 },
    { date: '2026-11-07', flow: 2 }, // twice, from two apps
    { date: 'nonsense' },
  ];
  assert.deepEqual(periodsFromHealth(days), [
    { s: '2026-10-09', e: '2026-10-12', f: { '2026-10-09': 3, '2026-10-10': 2, '2026-10-12': 1 } },
    { s: '2026-11-06', e: '2026-11-07', f: { '2026-11-07': 2 } },
  ]);
  const t = '2026-12-04',
    c = cleanCycle({ on: true, hk: true, ps: [{ s: '2026-11-05', e: '2026-11-09' }], d: { '2026-11-07': { f: 1 } } });
  assert.equal(mergeHealth(c, days, t), 1, 'October is added; November touches hers and is left');
  assert.deepEqual(c.ps, [
    { s: '2026-10-09', e: '2026-10-12', h: 1 },
    { s: '2026-11-05', e: '2026-11-09' },
  ]);
  assert.equal(c.d['2026-10-09'].f, 3);
  assert.equal(c.d['2026-11-07'].f, 1, 'her own flow stands');
  assert.equal(mergeHealth(c, days, t), 0, 'the same read again changes nothing');
  // a period from Apple Health grows as more days are logged there
  assert.equal(mergeHealth(c, [...days, { date: '2026-10-13', flow: 1 }], t), 1);
  assert.equal(c.ps[0].e, '2026-10-13');
  // one she removed stays removed
  const gone = cleanCycle({ on: true, hk: true, hx: ['2026-10-09'], ps: [] });
  mergeHealth(gone, days, t);
  assert.deepEqual(
    gone.ps.map(p => p.s),
    ['2026-11-06'],
  );
  // where it came from is not sent to a coach
  assert.doesNotMatch(JSON.stringify(cycleForCoach(c, 2, t)), /"h"/);
  assert.equal(mergeHealth({ ...c, on: false }, days, t), 0);
});

test('the phone side of reading periods from Apple Health is wired: registered, read-only, flow and nothing else', async () => {
  const fs = await import('node:fs'),
    read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'),
    swift = read('../ios/App/App/EmberCyclePlugin.swift');
  assert.match(read('../ios/App/App/MainViewController.swift'), /registerPluginInstance\(EmberCyclePlugin\(\)\)/);
  assert.match(swift, /jsName = "EmberCycle"/);
  assert.match(swift, /requestAuthorization\(toShare: nil, read: \[type\]\)/, 'it asks to read, never to write');
  assert.deepEqual([...new Set(swift.match(/forIdentifier: \.\w+/g))], ['forIdentifier: .menstrualFlow']);
  assert.doesNotMatch(swift, /\.save\(|URLSession|ovulation|cervical|sexualActivity|pregnan/i);
  assert.equal((read('../ios/App/App.xcodeproj/project.pbxproj').match(/EmberCyclePlugin\.swift/g) || []).length, 6);
  assert.match(read('../src/app/cyclehealth.js'), /registerPlugin\('EmberCycle'\)/);
});
