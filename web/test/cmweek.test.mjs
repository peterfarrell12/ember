// Coach Command's week: the review, the lights kept by week and who moved, where the figures come from, and why
// Ember suggests a colour.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REV_WEEKS,
  SNAP_WEEKS,
  REV_MAX,
  REV_DAY,
  cmWeekKey,
  cmWeekBefore,
  revDayClean,
  revClean,
  snapClean,
  snapPut,
  movedThisWeek,
  lightCounts,
  weekCompare,
  revDue,
  cmSources,
  contactWeek,
  monthOf,
  inDropWindow,
  renewRadar,
  revReminders,
  notCountedLine,
} from '../src/app/cmweek.js';
import { lightWhy, lightSuggest } from '../src/app/command.js';
import { queueKind, rowArea } from '../src/app/dash.js';

test('a week is named by its Monday', () => {
  assert.equal(cmWeekKey('2026-12-17'), '2026-12-14'); // a Thursday
  assert.equal(cmWeekKey('2026-12-14'), '2026-12-14');
  assert.equal(cmWeekKey('2026-12-20'), '2026-12-14'); // Sunday is the week's last day
  assert.equal(cmWeekKey('2027-01-01'), '2026-12-28'); // across the year
  assert.equal(cmWeekBefore('2026-12-14'), '2026-12-07');
});

test('the review day is Friday until the coach chooses, and only a weekday number stands', () => {
  assert.equal(REV_DAY, 4);
  assert.equal(revDayClean(undefined), 4);
  assert.equal(revDayClean(0), 0);
  assert.equal(revDayClean(6), 6);
  assert.equal(revDayClean(7), 4);
  assert.equal(revDayClean('2'), 4);
  assert.equal(revDayClean(1.5), 4);
});

test('reviews are kept by Monday, twelve weeks, and anything else is dropped', () => {
  assert.deepEqual(revClean(null), {});
  assert.deepEqual(revClean('x'), {});
  const many = {};
  for (let i = 0; i < 20; i++)
    many[cmWeekBefore('2026-12-14').replace(/\d\d$/, String(10 + i).padStart(2, '0'))] = { imp: 'w' + i };
  const kept = revClean(many);
  assert.equal(Object.keys(kept).length, REV_WEEKS);
  assert.deepEqual(Object.keys(kept), Object.keys(many).sort().slice(-REV_WEEKS));
  const r = revClean({
    '2026-12-14': { imp: '  Reply within a day  ', did: 'y', at: 5, extra: 'gone' },
    '2026-12-07': { imp: 'x'.repeat(REV_MAX + 50), did: 'maybe', at: -1 },
    '2026-11-30': { imp: '', did: '', at: 0 }, // nothing in it
    'last week': { imp: 'bad key' },
    '2026-11-23': 'not an object',
  });
  assert.deepEqual(r['2026-12-14'], { imp: 'Reply within a day', did: 'y', at: 5 });
  assert.equal(r['2026-12-07'].imp.length, REV_MAX);
  assert.equal(r['2026-12-07'].did, '');
  assert.equal(r['2026-12-07'].at, 0);
  assert.deepEqual(Object.keys(r).sort(), ['2026-12-07', '2026-12-14']);
});

test('lights are kept by week as one letter a client, eight weeks', () => {
  const s = {};
  for (let i = 0; i < 12; i++) s['2026-10-' + String(5 + i).padStart(2, '0')] = { a1: 'g' };
  assert.equal(Object.keys(snapClean(s)).length, SNAP_WEEKS);
  assert.deepEqual(snapClean({ '2026-12-14': { a: 'g', b: 'x', c: '', d: 'r', ['e'.repeat(90)]: 'a' } }), {
    '2026-12-14': { a: 'g', d: 'r' },
  });
});

test("this week's lights are written only when one changed, and last week keeps how it ended", () => {
  const wk = '2026-12-14';
  let got = snapPut({}, wk, { a: 'g', b: 'a', c: '' });
  assert.equal(got.changed, true);
  assert.deepEqual(got.snap[wk], { a: 'g', b: 'a' });
  got = snapPut(got.snap, wk, { a: 'g', b: 'a' });
  assert.equal(got.changed, false);
  got = snapPut(got.snap, wk, { a: 'r', b: 'a' });
  assert.equal(got.changed, true);
  assert.deepEqual(got.snap[wk], { a: 'r', b: 'a' });
  // an empty board this week is still a week
  assert.equal(snapPut({}, wk, {}).changed, true);
  assert.equal(snapPut({ [wk]: {} }, wk, {}).changed, false);
  // the week before is left as it ended
  const two = snapPut({ '2026-12-07': { a: 'g' } }, wk, { a: 'r' }).snap;
  assert.deepEqual(two['2026-12-07'], { a: 'g' });
});

test('who moved: against how last week ended, worse first, someone new never moved', () => {
  const snap = {
    '2026-12-07': { a: 'g', b: 'a', c: 'r', d: 'g' },
    '2026-12-14': { a: 'a', b: 'g', c: 'r', d: 'r', e: 'r' },
  };
  assert.deepEqual(movedThisWeek(snap, '2026-12-14'), [
    { id: 'd', from: 'g', to: 'r', worse: true },
    { id: 'a', from: 'g', to: 'a', worse: true },
    { id: 'b', from: 'a', to: 'g', worse: false },
  ]);
  assert.deepEqual(movedThisWeek({ '2026-12-14': { a: 'r' } }, '2026-12-14'), []); // no week before
  assert.deepEqual(movedThisWeek(null, '2026-12-14'), []);
});

test('counts under each light, and a count against the week before in words', () => {
  assert.deepEqual(lightCounts({ a: 'g', b: 'g', c: 'r', d: 'x' }), { g: 2, a: 0, r: 1 });
  assert.equal(weekCompare(5, 3), 'up 2');
  assert.equal(weekCompare(2, 3), 'down 1');
  assert.equal(weekCompare(3, 3), 'same as last week');
  assert.equal(weekCompare(3, null), '');
  assert.equal(weekCompare(3, undefined), '');
});

test('the review waits from its day until the week is marked reviewed', () => {
  // the week of Monday 14 December 2026; Friday is the 18th
  assert.equal(revDue({}, '2026-12-17', undefined), false); // Thursday, before Friday
  assert.equal(revDue({}, '2026-12-18', undefined), true);
  assert.equal(revDue({}, '2026-12-20', undefined), true); // Sunday, still not done
  assert.equal(revDue({ '2026-12-14': { at: 1 } }, '2026-12-18', undefined), false);
  assert.equal(revDue({ '2026-12-14': { imp: 'typed, not marked' } }, '2026-12-18', undefined), true);
  assert.equal(revDue({}, '2026-12-17', 3), true); // a coach who reviews on Thursdays
  assert.equal(revDue({}, '2026-12-14', 0), true);
  // last week's review does not count for this week
  assert.equal(revDue({ '2026-12-07': { at: 1 } }, '2026-12-18', undefined), true);
});

test('where the figures come from: every state says what it is and the one step', () => {
  const none = cmSources({ clients: 0, ckSet: 0, sales: '', money: '', mkt: '' });
  assert.deepEqual(
    none.map(r => [r.k, r.on, r.go]),
    [['clients', false, 'Add a client']],
  );
  const off = cmSources({ clients: 4, ckSet: 2, sales: 'off', money: 'off', mkt: 'draft' });
  assert.deepEqual(
    off.map(r => [r.k, r.on, r.go]),
    [
      ['clients', true, 'Set check-ins'],
      ['sales', false, 'Set up Sales'],
      ['money', false, 'Open Finance'],
      ['mkt', false, 'Open Marketing'],
    ],
  );
  assert.match(off[0].line, /4 clients, 2 of them with a check-in set/);
  assert.match(off[1].line, /^Not counted yet/);
  const on = cmSources({ clients: 1, ckSet: 1, sales: 'on', money: 'on', mkt: 'live' });
  assert.deepEqual(
    on.map(r => [r.k, r.on, r.go]),
    [
      ['clients', true, ''],
      ['sales', true, ''],
      ['money', true, ''],
      ['mkt', true, ''],
    ],
  );
  assert.match(on[0].line, /1 client, every one/);
  // being read: neither counted nor offered a step
  const wait = cmSources({ clients: 1, ckSet: 1, sales: 'wait', money: 'wait', mkt: '' });
  assert.deepEqual(
    wait.map(r => [r.k, r.on, r.go]),
    [
      ['clients', true, ''],
      ['sales', false, ''],
      ['money', false, ''],
    ],
  );
  // no money inside the phone apps
  assert.equal(
    cmSources({ clients: 1, ckSet: 1, sales: 'off', money: 'off', mkt: '', native: true }).some(r => r.k === 'money'),
    false,
  );
});

test('the line under Today at a glance names only what is not counted', () => {
  assert.equal(notCountedLine(cmSources({ clients: 1, ckSet: 1, sales: 'on', money: 'on', mkt: 'live' })), '');
  assert.equal(
    notCountedLine(cmSources({ clients: 1, ckSet: 1, sales: 'off', money: 'on', mkt: '' })),
    'Not counted yet: Sales',
  );
  assert.equal(
    notCountedLine(cmSources({ clients: 0, ckSet: 0, sales: 'off', money: 'off', mkt: 'draft' })),
    'Not counted yet: Sales, Finance and Marketing',
  );
  assert.equal(notCountedLine(cmSources({ clients: 1, ckSet: 1, sales: 'wait', money: 'wait', mkt: '' })), '');
});

test('why Ember suggests a colour follows the same rules as the suggestion', () => {
  const cases = [
    [{ state: 'paused' }, []],
    [{ missed: true, idle: 9 }, ['Missed a whole check-in', 'Nothing from them for 9 days']],
    [{ idle: 7 }, ['Nothing from them for 7 days']],
    [{ late: true, state: 'look' }, ['Check-in overdue', 'Something they share needs a look']],
    [{ state: 'quiet' }, ['Gone quiet']],
    [{ state: 'track', idle: 2 }, ['Check-ins in and nothing flagged']],
  ];
  for (const [c, why] of cases) assert.deepEqual(lightWhy(c), why, JSON.stringify(c));
  // red reasons for red, amber for amber, the green line for green
  for (const [c] of cases) {
    const s = lightSuggest(c),
      w = lightWhy(c).join(' ');
    if (s === 'r') assert.match(w, /Missed|Nothing from them/);
    if (s === 'a') assert.match(w, /overdue|look|quiet/);
    if (s === 'g') assert.equal(w, 'Check-ins in and nothing flagged');
  }
});

test('the weekly review files under Business in Needs you and is named as your week', () => {
  assert.equal(queueKind('rev:2026-12-14'), 'biz');
  assert.equal(rowArea('rev:2026-12-14'), 'Your week');
  assert.equal(rowArea('ck:1'), 'Clients');
  assert.equal(rowArea('flag:a'), 'Clients');
  assert.equal(rowArea('pay:1'), 'Finance');
  assert.equal(rowArea('sl:new:1'), 'Sales');
  assert.equal(rowArea('lead:1:2026-12-01'), 'Sales');
});

test('contact this week: written to since Monday, the rest longest-quiet first', () => {
  const mon = Date.parse('2026-12-14T00:00:00Z');
  const r = contactWeek(
    [
      { id: 'a', th: [{ f: 'c', ts: mon + 3600e3 }] },
      {
        id: 'b',
        th: [
          { f: 'u', ts: mon + 3600e3 },
          { f: 'c', ts: mon - 864e5 },
        ],
      },
      { id: 'c', th: [] },
      { id: 'd', th: [{ f: 'c', ts: mon - 5 * 864e5 }] },
    ],
    mon,
  );
  assert.deepEqual(r.reached, ['a']);
  assert.deepEqual(
    r.quiet.map(q => q.id),
    ['c', 'd', 'b'],
  );
  assert.equal(r.of, 4);
  assert.equal(r.quiet[0].last, 0);
});

test('months of coaching and months 3 to 6', () => {
  assert.equal(monthOf('2026-12-01', '2026-12-17'), 1);
  assert.equal(monthOf('2026-10-01', '2026-12-17'), 3);
  assert.equal(monthOf('2026-06-01', '2026-12-17'), 7);
  assert.equal(monthOf('', '2026-12-17'), 0);
  assert.equal(monthOf('2027-01-01', '2026-12-17'), 0);
  assert.equal(inDropWindow(2), false);
  assert.equal(inDropWindow(3), true);
  assert.equal(inDropWindow(6), true);
  assert.equal(inDropWindow(7), false);
});

test('the renewal radar: fixed terms ending within 30 days or past, soonest first; rolling left out', () => {
  const d = '2026-12-17',
    t = (ends_on, extra = {}) => ({
      kind: 'weeks',
      len: 12,
      starts_on: '2026-09-01',
      ends_on,
      every: 'full',
      fee: 300,
      ...extra,
    });
  const rows = renewRadar(
    [
      { id: 'late', t: t('2026-12-10') },
      { id: 'soon', t: t('2026-12-20') },
      { id: 'month', t: t('2027-01-10') },
      { id: 'far', t: t('2027-03-01') },
      { id: 'roll', t: { kind: 'rolling', starts_on: '2026-09-01', every: 'month', fee: 100 } },
      { id: 'kept', t: t('2026-12-20', { outcome: 'renewed' }) },
      { id: 'none', t: null },
    ],
    d,
  );
  assert.deepEqual(
    rows.map(r => [r.id, r.band]),
    [
      ['late', 'over'],
      ['soon', '7'],
      ['month', '30'],
    ],
  );
  assert.ok(rows.every(r => !('fee' in r) && !('amount' in r)));
});

test('the review reminder: on the review day in the next fortnight, not once that week is reviewed, no figure', () => {
  // 17 Dec 2026 is a Thursday; Friday is day 4
  const r = revReminders({}, '2026-12-17', 4);
  assert.deepEqual(
    r.map(x => x.date),
    ['2026-12-18', '2026-12-25'],
  );
  assert.equal(r[0].title, 'Your weekly review is ready');
  assert.ok(!/\d/.test(r[0].title + r[0].body));
  assert.deepEqual(
    revReminders({ '2026-12-14': { at: 1 } }, '2026-12-17', 4).map(x => x.date),
    ['2026-12-25'],
  );
});
