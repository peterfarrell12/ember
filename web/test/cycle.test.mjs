// Cycle tracking: the rules, worked out on the device from the dates a person logs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
  for (const f of ['coaching.js', 'widgets.js', 'ai-tasks.js', 'ai-server.js'])
    assert.doesNotMatch(read(f), /cycle\.js|cleanCycle|cycleWords/, f + ' knows nothing of it');
});
