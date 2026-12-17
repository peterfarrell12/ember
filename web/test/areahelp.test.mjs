// How each coach area is learnt and set up (src/app/areahelp.js): the words for every area in the side bar, and
// Sales' Setup rows ticking from what is saved and never from a press.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AREA_HELP,
  areaOfTab,
  salesSetup,
  salesLinks,
  communitySetup,
  communityLinks,
  setupCount,
  setupLine,
} from '../src/app/areahelp.js';
import { TOURS } from '../src/app/tours.js';

test('every area has its words, a flow, and a chapter that exists where it names one', () => {
  for (const a of ['command', 'clients', 'sales', 'marketing', 'money', 'ai', 'community', 'team']) {
    const h = AREA_HELP[a];
    assert.ok(h, a);
    assert.ok(h.n && h.s && h.tab, a);
    assert.ok(h.flow.length >= 3 && h.flow.length <= 5, a + ': a short flow');
    assert.ok(!/Claude|Anthropic/.test(h.s + h.flow.join(' ')), a + ': Ember AI, never the provider');
    if (h.ch)
      assert.ok(
        TOURS.coach.some(c => c.id === h.ch),
        a + ': chapter ' + h.ch,
      );
    assert.equal(areaOfTab(h.tab), a);
  }
});

test('a new workspace has nothing done, and nothing is done by a press', () => {
  const rows = salesSetup({});
  assert.ok(rows.every(r => !r.done));
  const c = setupCount(rows);
  assert.deepEqual(c, { done: 0, n: 4, all: false });
  assert.match(setupLine(c), /0 of 4/);
  assert.ok(rows.every(r => r.act && r.go && r.t && r.s));
});

test('rows tick from what is saved', () => {
  const settings = {
    stages: [{ k: 'new', n: 'New', kind: 'new' }],
    calls: { types: [{ id: 'a', on: true }], week: { 1: [['09:00', '17:00']] } },
    pub: { on: true },
    scripts: [],
    follow: { days: [2] },
    qual: [{ q: 'Goal?' }],
    forms: [{ id: 'f' }],
  };
  const rows = salesSetup({ settings, offers: 1, leads: 3 }),
    by = Object.fromEntries(rows.map(r => [r.k, r.done]));
  assert.deepEqual(by, {
    stages: true,
    calls: true,
    offers: true,
    reach: true,
    leads: true,
    scripts: true,
    follow: true,
    qual: true,
    forms: true,
  });
  assert.ok(setupCount(rows).all);
  assert.match(setupLine(setupCount(rows)), /Everything/);
});

test('a call type with no hours, or hours with no type, is not done; a switched-off type does not count', () => {
  const k = s => salesSetup({ settings: s }).find(r => r.k === 'calls');
  assert.equal(k({ calls: { types: [{ id: 'a' }] } }).done, false);
  assert.equal(k({ calls: { week: { 2: [['09:00', '12:00']] } } }).done, false);
  assert.equal(k({ calls: { types: [{ id: 'a', on: false }], week: { 2: [['09:00', '12:00']] } } }).done, false);
  assert.equal(k({ calls: { types: [{ id: 'a' }] } }).data.tab, 'hours');
});

test('setters and closers are a row only in a team; Money is a door only where it is drawn', () => {
  assert.ok(!salesSetup({}).some(r => r.k === 'seats'));
  assert.ok(salesSetup({ team: true }).some(r => r.k === 'seats'));
  assert.ok(!salesLinks({}).some(l => l.k === 'money'));
  assert.ok(salesLinks({ money: true }).some(l => l.k === 'money'));
});

test('every action a Sales row opens is one the app has', () => {
  const src = fs
    .readdirSync(new URL('../src/app', import.meta.url))
    .filter(f => f.endsWith('.js'))
    .map(f => fs.readFileSync(new URL('../src/app/' + f, import.meta.url), 'utf8'))
    .join('\n');
  for (const r of salesSetup({ team: true })) assert.match(src, new RegExp('A\\.' + r.act + ' = '), r.act);
});

test('Community: three rows get it working, each ticks from what is saved, and every action exists', () => {
  const none = communitySetup({});
  assert.ok(none.every(r => !r.done));
  assert.deepEqual(setupCount(none), { done: 0, n: 3, all: false });
  const all = communitySetup({ chats: 1, joined: 1, pinned: 1, journeys: 1, everyone: 1, rhythm: 1 });
  assert.ok(all.every(r => r.done));
  // asking clients in is not done by a chat with nobody in it
  assert.equal(communitySetup({ chats: 2 }).find(r => r.k === 'people').done, false);
  assert.ok(AREA_HELP.community.ready);
  const src = fs
    .readdirSync(new URL('../src/app', import.meta.url))
    .filter(f => f.endsWith('.js'))
    .map(f => fs.readFileSync(new URL('../src/app/' + f, import.meta.url), 'utf8'))
    .join('\n');
  for (const r of none) assert.match(src, new RegExp('A\\.' + r.act + ' = '), r.act);
  assert.ok(!communityLinks({}).some(l => l.k === 'casts'));
  assert.ok(communityLinks({ casts: true }).some(l => l.k === 'casts'));
});
