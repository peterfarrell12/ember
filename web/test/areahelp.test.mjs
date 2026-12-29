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
  marketingSetup,
  marketingLinks,
  clientsSetup,
  clientsLinks,
  commandSetup,
  commandLinks,
  moneySetup,
  moneyLinks,
  aiSetup,
  aiLinks,
  teamSetup,
  teamLinks,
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
  for (const r of [
    ...salesSetup({ team: true }),
    ...marketingSetup({ mail: true }),
    ...clientsSetup({}),
    ...clientsSetup({ moving: true }),
    ...commandSetup({ canPush: true, biz: true, canFeed: true, tour: { all: false, done: 0, n: 11 } }),
    ...moneySetup({ connect: true }),
    ...aiSetup({}),
    ...teamSetup({}),
    ...teamSetup({ team: true }),
  ])
    assert.match(src, new RegExp('A\\.' + r.act + ' = '), r.act);
  for (const l of [
    ...marketingLinks(),
    ...clientsLinks(),
    ...commandLinks({ money: true }),
    ...moneyLinks(),
    ...aiLinks(),
    ...teamLinks(),
  ])
    assert.ok(Object.values(AREA_HELP).some(h => h.tab === l.tab) || ['forms', 'library'].includes(l.tab), l.tab);
});

test('round 2: Marketing, Clients and Command have Set up, and start with nothing done', () => {
  for (const a of ['marketing', 'clients', 'command']) assert.equal(AREA_HELP[a].ready, true, a);
  for (const rows of [
    marketingSetup({ mail: true }),
    clientsSetup({}),
    commandSetup({ canPush: true, biz: true, canFeed: true, tour: { all: false, done: 0, n: 11 } }),
  ]) {
    assert.ok(rows.every(r => !r.done && r.t && r.s && r.go));
    assert.ok(setupCount(rows).n >= 1 && setupCount(rows).n <= 4, 'four things or fewer get an area working');
    assert.ok(!rows.some(r => /Claude|Anthropic/.test(r.t + r.s)));
  }
});

test('Marketing ticks from the page, a link that brought someone, the sender and what follows', () => {
  const by = f => Object.fromEntries(marketingSetup(f).map(r => [r.k, r.done]));
  // a draft page with words and a photo is written, not published
  const draft = { slug: 'ann', about: 'Hi', photo: 'p', state: 'draft' };
  assert.deepEqual(by({ page: draft }), { page: true, publish: false, links: false, offers: false, content: false });
  const pub = { ...draft, state: 'published', plans: [{ n: 'Twelve weeks' }] };
  assert.deepEqual(by({ page: pub, links: 1, mail: true, email: 'waiting', content: 2, sets: 1 }), {
    page: true,
    publish: true,
    links: true,
    email: true,
    offers: true,
    content: true,
    sets: true,
  });
  // an email sender not set up is not done, and without email there is no row for it
  assert.equal(by({ mail: true, email: 'none' }).email, false);
  assert.ok(!('email' in by({})));
});

test('Clients ticks from what each new client gets and the first person invited', () => {
  const by = f => Object.fromEntries(clientsSetup(f).map(r => [r.k, r.done]));
  const all = by({
    starter: { consult: true, ck: true, msg: 'Welcome', pkg: 'p1' },
    people: 1,
    forms: 1,
    snips: 2,
    progs: 1,
    habits: 3,
    attn: true,
  });
  assert.ok(Object.values(all).every(Boolean));
  assert.equal(clientsSetup({ moving: true }).find(r => r.k === 'first').act, 'csBring');
  assert.equal(clientsSetup({}).find(r => r.k === 'first').act, 'cgInvite');
  assert.deepEqual(setupCount(clientsSetup({ starter: { consult: true, ck: true } })), {
    done: 2,
    n: 4,
    all: false,
  });
});

test('Command asks for notifications and targets only where they exist', () => {
  const ks = f => commandSetup(f).map(r => r.k);
  assert.deepEqual(ks({}), ['app', 'lights', 'arrange']);
  assert.deepEqual(ks({ canPush: true, biz: true, canFeed: true, tour: { all: true, done: 11, n: 11 } }), [
    'app',
    'push',
    'targets',
    'lights',
    'revday',
    'arrange',
    'feed',
    'tour',
  ]);
  const rows = commandSetup({ app: true, canPush: true, push: true, biz: true, targets: 2 });
  assert.ok(setupCount(rows).all);
  assert.ok(!commandLinks({}).some(l => l.k === 'money'));
  // the light and the review day are the coach's own: optional, so they never hold the ring back
  const own = commandSetup({ biz: true, lights: 2, revDay: true });
  assert.ok(own.find(r => r.k === 'lights').done && own.find(r => r.k === 'revday').done);
  assert.equal(own.find(r => r.k === 'revday').part, 'yours');
  assert.deepEqual(own.find(r => r.k === 'revday').data, { h: 'w' });
});

test('round 3: Money, Ember AI and Team have Set up, and so does Community from its own work', () => {
  for (const a of ['money', 'ai', 'team', 'community']) assert.equal(AREA_HELP[a].ready, true, a);
  for (const rows of [moneySetup({ connect: true }), aiSetup({}), teamSetup({})]) {
    assert.ok(rows.every(r => !r.done && r.t && r.s && r.go));
    assert.ok(setupCount(rows).n >= 1 && setupCount(rows).n <= 4);
    assert.ok(!rows.some(r => /Claude|Anthropic/.test(r.t + r.s)));
  }
});

test('Money ticks from terms and payments typed in; card payments say so while they are not open', () => {
  assert.deepEqual(
    moneySetup({}).map(r => r.k),
    ['terms', 'pays', 'how', 'shown', 'cards'],
  );
  const by = f => Object.fromEntries(moneySetup(f).map(r => [r.k, r.done]));
  assert.deepEqual(by({ terms: 2, pays: 1, connect: true, cards: true, offers: 1, how: true }), {
    terms: true,
    pays: true,
    how: true,
    shown: false,
    cards: true,
    offers: true,
  });
  assert.ok(setupCount(moneySetup({ terms: 1, pays: 1, connect: true })).all, 'card payments are to make it yours');
  assert.equal(moneySetup({}).find(r => r.k === 'cards').go, 'Not open yet');
  // no amount is ever in a row's words
  assert.ok(!moneySetup({ connect: true }).some(r => /€|\d/.test(r.t + r.s)));
});

test('Ember AI ticks from how you write and what it knows; a word to leave out is to make it yours', () => {
  const by = f => Object.fromEntries(aiSetup(f).map(r => [r.k, r.done]));
  assert.deepEqual(by({ tone: 'Short and warm', facts: 2 }), {
    tone: true,
    facts: true,
    avoid: false,
    targets: false,
    plan: false,
  });
  assert.deepEqual(by({ targets: 3, plan: true }).targets && by({ plan: true }).plan, true, 'targets and a month plan');
  assert.ok(
    aiSetup({})
      .filter(r => r.k === 'targets' || r.k === 'plan')
      .every(r => r.part === 'yours'),
    'targets and a plan make it yours; they are not needed for it to work',
  );
  assert.ok(setupCount(aiSetup({ tone: 'x', facts: 1 })).all);
  assert.ok(!aiSetup({}).some(r => /client|lead/i.test(r.t)), 'nothing about a person is asked for');
});

test('Team: start one, then invite; before there is a team every row goes to the Team page', () => {
  assert.ok(teamSetup({}).every(r => r.act === 'tab' && r.data && r.data.tab === 'team'));
  const on = teamSetup({ team: true, coaches: 1 });
  assert.equal(on.find(r => r.k === 'coach').act, 'tmInvite');
  assert.ok(!('data' in on.find(r => r.k === 'coach')));
  assert.ok(setupCount(on).all);
  assert.equal(Object.fromEntries(on.map(r => [r.k, r.done])).sales, false);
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
