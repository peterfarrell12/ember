// The rules of training for a hybrid race: division weights copied from the rulebooks, race day, splits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RACE_FORMATS,
  RACE_DIVS,
  raceDivs,
  cleanRace,
  raceKg,
  raceStation,
  raceTable,
  raceSource,
  raceIn,
  progToRace,
  raceTime,
  parseRaceTime,
  simRows,
  SIM_KINDS,
  legTimes,
  cleanSpl,
  splitTable,
  splitKey,
  splitHistory,
  splitSays,
  fasterBy,
  legName,
  isFullSim,
  sameRace,
  kgOf,
  simTrend,
  toGoal,
  cleanPace,
  pacePlan,
  aimFor,
  simPace,
} from '../src/app/race.js';
import { EXS } from '../src/app/traindata.js';
import { groupsOf, isClock, rowExtras, tidyRows } from '../src/app/progplan.js';
import { sharedCopy } from '../src/app/coaching.js';

const ids = new Set(Object.keys(EXS));

test('every station is an exercise in the library, in the order of the race', () => {
  for (const f of RACE_FORMATS) {
    assert.equal(f.st.length, 8, f.k);
    for (const s of f.st.concat(f.end ? [f.end] : [])) assert.ok(ids.has(s.ex), s.ex);
    assert.match(raceSource(f.k), /rulebook.*Check your own race's rules.*not connected with any race/);
  }
  assert.ok(ids.has('run'));
});

test('the weights are the rulebooks’, column by column', () => {
  const col = (f, ex) => ['w', 'm', 'wp', 'mp'].map(div => raceKg({ f, div }, ex).kg);
  assert.deepEqual(col('t800', 'farmer'), [16, 24, 24, 32]);
  assert.deepEqual(col('t800', 'thruster'), [8.5, 15, 15, 20]);
  assert.deepEqual(col('t800', 'sledpush'), [100, 150, 150, 200]);
  assert.deepEqual(col('t800', 'sledpull'), [75, 100, 100, 150]);
  assert.deepEqual(col('t800', 'sandlunge'), [10, 20, 20, 30]);
  assert.deepEqual(col('w1000', 'sledpush'), [102, 152, 152, 202]);
  assert.deepEqual(col('w1000', 'sledpull'), [78, 103, 103, 153]);
  assert.deepEqual(col('w1000', 'farmer'), [16, 24, 24, 32]);
  assert.deepEqual(col('w1000', 'wallball'), [4, 6, 6, 9]);
  // a mixed pair carries the men's
  assert.equal(raceKg({ f: 't500', div: 'x' }, 'sledpush').kg, 150);
  assert.equal(raceKg({ f: 't800', div: 'm' }, 'farmer').words, '2 × 24 kg');
  assert.equal(raceKg({ f: 't800', div: 'm' }, 'rowerg'), null);
  assert.equal(raceKg(null, 'farmer'), null);
  assert.equal(kgOf('farmer', 24), '2 × 24 kg');
  assert.equal(kgOf('sledpush', 102), '102 kg');
  assert.equal(kgOf('run', 0), '');
  assert.ok(raceStation('wallball') && raceStation('thruster') && !raceStation('squat') && !raceStation('skierg'));
  assert.equal(raceTable({ f: 't800', div: 'w' }).length, 9); // the sprint home too
  assert.equal(raceTable({ f: 'w1000', div: 'w' }).length, 8);
});

test('only the longer races have Pro divisions', () => {
  assert.deepEqual(
    raceDivs('t500').map(d => d.k),
    ['w', 'm', 'x'],
  );
  assert.equal(raceDivs('t800').length, RACE_DIVS.length);
  assert.equal(cleanRace({ f: 't500', div: 'wp', d: '2027-03-06' }), null);
});

test('a race is kept only when it makes sense', () => {
  const r = cleanRace({ f: 't800', div: 'm', d: '2027-03-06', n: '  Dublin   spring ', goal: 4800, at: 5, x: 1 });
  assert.deepEqual(r, { f: 't800', div: 'm', d: '2027-03-06', n: 'Dublin spring', goal: 4800, at: 5 });
  assert.equal(cleanRace({ ...r, goal: 60 }).goal, 0);
  assert.equal(cleanRace({ ...r, res: 4700 }).res, 4700);
  assert.equal('res' in cleanRace({ ...r, res: 3 }), false);
  for (const bad of [null, 'x', {}, { ...r, d: '2027-02-30' }, { ...r, f: 'no' }, { ...r, div: 'no' }])
    assert.equal(cleanRace(bad), null);
  assert.ok(sameRace(r, { ...r, n: 'x', goal: 0 }) && !sameRace(r, { ...r, div: 'w' }) && !sameRace(r, null));
});

test('the countdown', () => {
  assert.equal(raceIn('2027-03-06', '2026-12-21').words, '10 weeks and 5 days to go');
  assert.deepEqual(
    [raceIn('2027-01-03', '2026-12-21').n, raceIn('2027-01-03', '2026-12-21').unit],
    ['13', 'days to go'],
  );
  assert.equal(raceIn('2026-12-22', '2026-12-21').unit, 'day to go');
  assert.equal(raceIn('2026-12-28', '2026-12-21').state, 'week');
  assert.equal(raceIn('2026-12-21', '2026-12-21').state, 'today');
  assert.equal(raceIn('2026-12-20', '2026-12-21').words, 'Race day was 1 day ago');
  // across the clocks changing
  assert.equal(raceIn('2027-04-04', '2027-03-21').days, 14);
  assert.equal(progToRace('2027-02-14', '2027-03-06'), 'Your programme ends 2 weeks before race day.');
  assert.equal(progToRace('2027-03-02', '2027-03-06'), 'Your programme ends in the week of the race.');
  assert.match(progToRace('2027-03-08', '2027-03-06'), /last week/);
  assert.match(progToRace('2027-04-08', '2027-03-06'), /before the end/);
  assert.equal(progToRace('', '2027-03-06'), '');
});

test('times, shown and typed', () => {
  assert.equal(raceTime(272), '4:32');
  assert.equal(raceTime(4865), '1:21:05');
  assert.equal(raceTime(59.6), '1:00');
  for (const [v, s] of [
    ['1:20:00', 4800],
    ['1:20', 4800],
    ['1.20.30', 4830],
    ['85:30', 5130],
    ['80', 4800],
    ['', 0],
    ['1:75:00', 0],
    ['soon', 0],
    ['9', 0],
  ])
    assert.equal(parseRaceTime(v), s, v);
  assert.equal(toGoal(4700, 4800), '1:40 inside the goal');
  assert.equal(toGoal(4845, 4800), '0:45 over the goal');
  assert.equal(toGoal(4800, 4800), 'on the goal');
  assert.equal(toGoal(4800, 0), '');
  assert.equal(fasterBy(100, 112), '0:12 faster');
});

test('a simulation is one block for time with a split at every leg', () => {
  for (const f of RACE_FORMATS)
    for (const k of SIM_KINDS) {
      const rows = simRows(f.k, k.k),
        gs = groupsOf(rows);
      assert.equal(gs.length, 1, f.k + k.k);
      assert.ok(isClock(gs[0].k) && gs[0].to === rows.length - 1);
      assert.equal(rows[0].sp, 1);
      assert.ok(rows.every(r => ids.has(r.ex)));
      // what the builder keeps on saving, and tidying leaves it as it was
      assert.deepEqual(rowExtras(rows[0]), { st: 'fortime', min: rows[0].min, sp: 1 });
      assert.deepEqual(tidyRows(structuredClone(rows)), rows);
    }
  assert.equal(simRows('t800').length, 17);
  assert.equal(simRows('w1000').length, 16);
  assert.equal(simRows('t800', 'first').length, 8);
  assert.equal(simRows('t800', 'last').length, 9);
  assert.deepEqual(
    simRows('t800', 'half')
      .slice(0, 4)
      .map(r => r.reps),
    ['400 m', '500 m', '400 m', '100 m'],
  );
  assert.deepEqual(rowExtras({ ex: 'farmer', rw: 1 }), { rw: 1 });
  assert.deepEqual(simRows('nope'), []);
});

const legs = by => simRows('w1000').map((_, i) => Math.round((i % 2 ? 200 : 300 + i) * by));
const full = (by, more = {}) => {
  const rows = simRows('w1000'),
    s = legs(by);
  return {
    ex: rows.map(r => r.ex),
    q: rows.map(r => r.reps),
    w: [],
    s,
    of: 16,
    ft: s.reduce((a, b) => a + b),
    ...more,
  };
};
test('splits add up, with a pace for a run', () => {
  assert.deepEqual(legTimes([60, 150, 151]), [60, 90, 1]);
  const t = splitTable(full(1));
  assert.equal(t.total, t.runs + t.stations);
  assert.equal(t.rows[0].pace, 300);
  assert.equal(t.rows[1].pace, 0);
  assert.equal(legName(t, 2), 'run 2');
  assert.equal(legName(t, 3), 'sledpush');
  assert.ok(t.whole);
  // rounds go round the stations
  const r = splitTable({ ex: ['run', 'farmer'], q: ['400 m', '50 m'], s: [90, 30, 95], of: 6 });
  assert.deepEqual(
    r.rows.map(x => x.round),
    [1, 1, 2],
  );
  assert.equal(r.whole, false);
  // a time for something not finished is not a time
  assert.equal(cleanSpl({ ex: ['run'], s: [90], of: 3, ft: 90 }).ft, undefined);
  assert.equal(cleanSpl({ ex: [], s: [1] }), null);
  assert.equal(cleanSpl(null), null);
  assert.equal(cleanSpl({ ex: ['run'], s: ['x', -4, 9e9], of: 3 }).s.join(), '0,0,10800');
});

test('the same piece is found again, and what stands out is counted', () => {
  const sess = [
    { id: 'a', d: '2026-11-01', spl: [full(1.1)] },
    { id: 'b', d: '2026-12-01', spl: [full(1.05)] },
    { id: 'c', d: '2026-12-10', spl: [full(1, { of: 16, s: legs(1).slice(0, 4), ft: 0 })] }, // stopped early
    { id: 'd', d: '2026-12-12' },
  ];
  assert.deepEqual(
    splitHistory(sess, full(1), 'b').map(h => h.id),
    ['a'],
  );
  assert.equal(splitHistory(sess, full(1))[0].id, 'b');
  assert.notEqual(splitKey(full(1)), splitKey({ ...full(1), q: full(1).q.map(() => '10') }));
  const says = splitSays(full(1), full(1.05));
  assert.match(says[0], /faster than last time/);
  assert.ok(says.length <= 3);
  assert.ok(splitSays(full(1)).some(x => /Your last run was 0:14 slower than your first/.test(x)));
  assert.ok(isFullSim(full(1), { f: 'w1000' }) && !isFullSim(full(1), { f: 't800' }));
  assert.deepEqual(
    simTrend(sess, { f: 'w1000' }).map(x => x.id),
    ['a', 'b'],
  );
});

test('a coach gets the race and the splits only where Training is shared', () => {
  const race = { f: 't800', div: 'm', d: '2027-03-06', n: 'Dublin', goal: 4800, at: 5, junk: 'x' },
    own = { st: {}, profile: { race, hist: {} }, days: {}, train: { sess: [{ id: 'a', spl: [full(1)] }] } },
    on = sharedCopy(own, { training: true }),
    off = sharedCopy(own, { food: true, weight: true, recovery: true });
  assert.deepEqual(on.view.profile.race, cleanRace(race));
  assert.equal(on.view.train.sess[0].spl.length, 1);
  assert.equal(JSON.stringify(off).includes('2027-03-06'), false);
  assert.equal(JSON.stringify(off).includes('"spl"'), false);
  assert.equal(
    'race' in sharedCopy({ ...own, profile: { hist: {}, race: null } }, { training: true }).view.profile,
    false,
  );
});

test('a goal shared out at a run pace is only sums', () => {
  const r = cleanRace({ f: 't800', div: 'm', d: '2027-01-30', goal: 4800, pc: 300 });
  assert.equal(r.pc, 300);
  assert.deepEqual(pacePlan(r, r.pc), { run: 240, runs: 1920, left: 2880, each: 360, ok: true });
  assert.equal(pacePlan({ ...r, goal: 1800 }, 300).ok, false, 'the runs alone take longer');
  assert.equal(pacePlan({ ...r, goal: 0 }, 300), null);
  assert.equal(aimFor('800 m', 300), 240);
  assert.equal(aimFor('60', 300), 0);
  assert.equal(cleanPace(60), 0);
  assert.ok(!('pc' in cleanRace({ ...r, pc: 9999 })), 'a pace nobody runs is left out');
  assert.equal(simPace(r, { runs: 1920 }), 300);
});
