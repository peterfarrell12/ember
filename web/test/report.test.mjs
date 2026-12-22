// Reporting a problem: what may go with a report, and how reports and faults read for whoever fixes them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  safeAct,
  trailOf,
  reportFacts,
  deviceName,
  cleanReport,
  cleanFault,
  sortFaults,
  stateFor,
  reportText,
  faultText,
} from '../src/app/report.js';

test('a button is named only by a plain name from the code, and never one of cycle tracking', () => {
  assert.equal(safeAct('saveEntry'), 'saveEntry');
  for (const bad of ['cyOpen', 'cyShare', 'two eggs', '86kg', '', null, 'a'.repeat(41), '<b>'])
    assert.equal(safeAct(bad), '');
  assert.equal(safeAct('cycleless'), 'cycleless');
});

test('the trail keeps the last buttons and screens, and knows what was just pressed', () => {
  let now = 1000;
  const t = trailOf(() => now);
  assert.equal(t.pressed(), false);
  t.tap('goDate', 'today');
  t.tap('cyOpen', 'today');
  assert.equal(t.pressed(), true, 'something was pressed');
  assert.equal(t.lately(), '', 'and what it was is not said');
  t.tap('close', 'hub');
  t.tap('saveEntry', 'nutrition');
  assert.deepEqual(t.acts(), ['goDate', 'saveEntry']);
  assert.equal(t.lately(), 'saveEntry');
  now += 6000;
  assert.equal(t.lately(), '');
  assert.deepEqual(
    t.screens().map(s => s.name),
    ['Nutrition', 'Hub', 'Overview'],
  );
  for (let i = 0; i < 30; i++) t.tap('a' + i, 'secretTab');
  assert.equal(t.acts().length, 12);
  assert.ok(!t.screens(9).some(s => s.t === 'secretTab'), 'a screen with no name people know is not offered');
});

test('only the facts on the sheet go with a report, cut to size', () => {
  const f = reportFacts({
    acts: ['tab', 'cyOpen', 'saveEntry'],
    errs: Array.from({ length: 5 }, (_, i) => ({ n: 'E' + i, m: 'm'.repeat(900), s: 'x\n'.repeat(40) })),
    w: 390.4,
    h: -3,
    agent: 'z'.repeat(900),
    ...{ weight: 81.4 },
  });
  assert.deepEqual(Object.keys(f).sort(), ['acts', 'agent', 'dark', 'errs', 'h', 'online', 'w']);
  assert.deepEqual(f.acts, ['tab', 'saveEntry']);
  assert.deepEqual([f.w, f.h, f.agent.length, f.errs.length, f.errs[0].n], [390, 0, 300, 3, 'E2']);
  assert.ok(f.errs[0].m.length === 300 && f.errs[0].s.split('\n').length <= 5);
});

test('a browser in a few words', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ';
  assert.equal(deviceName(ios + 'Version/18.1 Mobile/15E148 Safari/604.1'), 'iPhone, Safari');
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0'), 'Windows, Edge');
  assert.equal(deviceName(''), 'Unknown device');
});

test('a row from the database is cleaned, whatever is in it', () => {
  const r = cleanReport({ kind: 'toString', state: 'x', role: 'boss', platform: 'tv', reply_new: true });
  assert.deepEqual(
    [r.kind, r.kindName, r.state, r.role, r.platform, r.replyNew],
    ['other', 'Other', 'new', 'self', 'web', false],
  );
  assert.equal(cleanReport(null).body, '');
  assert.equal(cleanFault({ act: 'cyOpen', state: 'x' }).act, '');
  assert.equal(stateFor('seen'), 'Looking into it');
  assert.equal(stateFor('seen', true), 'Being looked into');
});

test('what needs looking at comes first: open or back, then by people, then the newest', () => {
  const f = (key, state, people, last) => cleanFault({ key, state, people, last });
  const list = [f('a', 'fixed', 9, '3'), f('b', 'open', 1, '1'), f('c', 'back', 2, '1'), f('d', 'open', 1, '2')];
  assert.deepEqual(
    sortFaults(list).map(x => x.key),
    ['c', 'd', 'b', 'a'],
  );
});

test('copied for a fix, a report and a fault say where to look', () => {
  const t = reportText(
    cleanReport({
      kind: 'problem',
      body: 'Nothing happened',
      created_at: '2027-01-05T09:12:00Z',
      screen: 'hub',
      role: 'client',
      platform: 'ios',
      version: 'abc1234',
      detail: {
        acts: ['tab', 'saveEntry'],
        w: 390,
        h: 844,
        agent: 'iPhone Safari',
        errs: [{ n: 'TypeError', m: 'x', s: 'f a.js:1:2' }],
      },
    }),
  );
  assert.match(
    t,
    /Problem reported in Ember, 2027-01-05 09:12 UTC\n"Nothing happened"\nWhere: Hub \(client, ios, build abc1234\)/,
  );
  assert.match(t, /Buttons pressed before it: tab, saveEntry\nError: TypeError: x\nf a\.js:1:2/);
  const e = faultText(
    cleanFault({
      name: 'TypeError',
      message: 'x',
      n: 3,
      people: 1,
      version: 'abc1234',
      stack: 'f a.js:1:2\ng a.js:3:4',
    }),
  );
  assert.match(e, /Seen 3 times by 1 person/);
  assert.match(e, /npm run where -- abc1234 'f a\.js:1:2'/);
});
