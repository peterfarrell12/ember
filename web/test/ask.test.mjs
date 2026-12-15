// Ask Ember AI: where a coach's words go, the pipeline filter, what a lead task may be told, who may use
// which task, memory that never holds a person, and the source lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  askRoute,
  leadFindCheck,
  leadFacts,
  leadMatch,
  leadForAsk,
  leadAskCheck,
  scopeOf,
  mayUse,
  askSuggest,
  askFollow,
  ASK_FOLLOW,
  memoryLines,
  LEAD_FIELDS,
} from '../src/app/ask.js';
import { sourceLine, aiFailWords } from '../src/app/aitrust.js';
import { memCheck, memNames, memSummary, rememberOffer, forgetWords } from '../src/app/aimemory.js';

test('the words say where to go, with no request', () => {
  const cases = [
    ['How do I set a check-in for a client?', {}, 'help'],
    ['where is the food diary', {}, 'help'],
    ['Can I change the stages in my pipeline?', { sales: true }, 'help'],
    ['Build a 4-day upper and lower programme', {}, 'build'],
    ['A guide on eating out', {}, 'build'],
    ['Who has not logged food this week?', {}, 'clients'],
    ['Whose check-in is late?', { sales: true }, 'clients'],
    ['Which leads have had no reply in three days?', { sales: true }, 'leads'],
    ['Who is going quiet in the pipeline?', { sales: true }, 'leads'],
    ['Which leads have a follow-up due?', {}, 'clients'], // no Sales area: the client filter says what can be asked
    ['How has her week gone?', { client: 'Aoife Byrne' }, 'client'],
    ['Why is Aoife not losing weight?', { client: 'Aoife Byrne' }, 'client'],
    ['How do I get her protein up?', { client: 'Aoife Byrne' }, 'client'],
    ['How do I add a habit?', { client: 'Aoife Byrne' }, 'help'],
    ['What should I say to Orla next?', { lead: 'Orla', sales: true }, 'lead'],
    ['Draft a follow-up for her', { lead: 'Orla', sales: true }, 'lead'],
    ['Draft a reply', {}, 'open'],
    ['Why is my show rate down?', { sales: true }, 'figures'],
    ['How much did I make last month?', {}, 'figures'],
    ['aoife', {}, 'none'],
    ['settings', {}, 'none'],
  ];
  for (const [t, ctx, to] of cases) assert.equal(askRoute(t, ctx).to, to, t);
});

test('someone who only holds a seat is never routed to a client task or the figures', () => {
  const seat = { seat: true, sales: true };
  assert.equal(askRoute('Who has not logged food this week?', seat).to, 'leads');
  assert.equal(askRoute('Why is my close rate down?', seat).to, 'none');
  assert.equal(askRoute('Build a programme for beginners', seat).to, 'none');
  assert.equal(askRoute('How do I add a note to a lead?', seat).to, 'help');
  assert.equal(askRoute('What did she ask about?', { ...seat, lead: 'Orla' }).to, 'lead');
  assert.equal(askRoute('How has her week gone?', { ...seat, client: 'Aoife' }).to, 'none');
});

test('a task has a scope and a seat gets only leads and help', () => {
  assert.equal(scopeOf('client_ask', { feature: 'coach' }), 'client');
  assert.equal(scopeOf('coach_find', { feature: 'coach' }), 'client');
  assert.equal(scopeOf('coach_help', { feature: 'coach' }), 'own');
  assert.equal(scopeOf('lead_ask', { feature: 'coach' }), 'lead');
  assert.equal(scopeOf('parse_text', {}), 'own');
  assert.equal(scopeOf('kpi_read', { feature: 'coach', scope: 'business' }), 'business');
  for (const s of ['client', 'lead', 'business', 'own']) assert.equal(mayUse(s, ''), true);
  for (const seat of ['setter', 'closer', 'both']) {
    assert.equal(mayUse('lead', seat), true);
    assert.equal(mayUse('own', seat), true);
    assert.equal(mayUse('client', seat), false);
    assert.equal(mayUse('business', seat), false);
  }
});

test('a pipeline filter is one of the ten fields or it is no answer', () => {
  assert.equal(Object.keys(LEAD_FIELDS).length, 10);
  assert.deepEqual(
    leadFindCheck({ field: 'touch', op: 'gt', value: 3, words: 'Leads with nothing said for more than 3 days' }),
    {
      field: 'touch',
      op: 'gt',
      value: 3,
      words: 'Leads with nothing said for more than 3 days',
    },
  );
  assert.deepEqual(leadFindCheck({ field: 'kind', value: 'Booked', words: 'Leads with a call booked' }), {
    field: 'kind',
    op: 'eq',
    value: 'booked',
    words: 'Leads with a call booked',
  });
  assert.equal(leadFindCheck({ field: 'due', value: '1', words: 'Leads with a follow-up due' }).value, 1);
  assert.equal(
    leadFindCheck({ field: 'none', words: 'You can ask about stage, source or days since you last spoke.' }).field,
    'none',
  );
  for (const bad of [
    null,
    [],
    {},
    { field: 'email', op: 'eq', value: 'a@b.ie', words: 'Leads' },
    { field: 'kind', value: 'hot', words: 'Leads' },
    { field: 'touch', op: 'between', value: 3, words: 'Leads' },
    { field: 'touch', op: 'gt', value: 'soon', words: 'Leads' },
    { field: 'touch', op: 'gt', value: 3 },
    { field: 'none' },
    { field: 'value', op: 'gt', value: -1, words: 'Leads' },
  ])
    assert.equal(leadFindCheck(bad), null, JSON.stringify(bad));
});

test('the filter is applied to the leads the app holds', () => {
  const now = Date.parse('2026-12-15T12:00:00Z'),
    o = { now, me: 'u1', today: '2026-12-15' },
    leads = [
      {
        id: 'a',
        kind: 'working',
        src: 'Instagram',
        tags: ['Fat loss'],
        lastAt: '2026-12-10T09:00:00Z',
        stageAt: '2026-12-01T09:00:00Z',
        setter: 'u1',
        next: { due: '2026-12-14' },
        value: 900,
      },
      {
        id: 'b',
        kind: 'booked',
        src: 'referral',
        tags: [],
        lastAt: '2026-12-15T09:00:00Z',
        stageAt: '2026-12-14T09:00:00Z',
        closer: 'u2',
        next: { due: '2026-12-20' },
      },
      { id: 'c', kind: 'lost', src: 'page', tags: [], lastAt: '2026-11-01T09:00:00Z', stageAt: '2026-11-02T09:00:00Z' },
    ],
    who = f =>
      leads
        .filter(l => leadMatch(f, leadFacts(l, o)))
        .map(l => l.id)
        .join('');
  assert.equal(who({ field: 'touch', op: 'gt', value: 3 }), 'ac');
  assert.equal(who({ field: 'quiet', op: 'eq', value: 1 }), 'a'); // a lost lead is not "going quiet"
  assert.equal(who({ field: 'due', op: 'eq', value: 1 }), 'a');
  assert.equal(who({ field: 'booked', op: 'eq', value: 1 }), 'b');
  assert.equal(who({ field: 'mine', op: 'eq', value: 1 }), 'a');
  assert.equal(who({ field: 'src', op: 'eq', value: 'instagram' }), 'a');
  assert.equal(who({ field: 'tag', op: 'eq', value: 'fat loss' }), 'a');
  assert.equal(who({ field: 'kind', op: 'eq', value: 'lost' }), 'c');
  assert.equal(who({ field: 'value', op: 'gt', value: 500 }), 'a');
  assert.equal(who({ field: 'stage', op: 'lt', value: 2 }), 'b');
  assert.equal(who({ field: 'email', op: 'eq', value: 'x' }), '');
});

test('what is told about a lead never carries a surname, an email or a phone number', () => {
  const row = {
    first: 'Orla Kelly',
    last: 'Kelly',
    email: 'orla@example.ie',
    phone: '+353871234567',
    ig: '@orla',
    value: 1200,
    stage: 'Talking',
    src: 'Instagram',
    days: 4.2,
    wrote: 'I want to lose a stone before June.',
    notes: [{ at: '2026-12-12T10:00:00Z', t: 'Asked about price.' }, { at: 'x', t: '' }, { t: 'Rang, no answer' }],
    calls: [{ at: '2026-12-13T15:00:00Z', outcome: 'showed' }],
  };
  const v = leadForAsk(row);
  assert.deepEqual(Object.keys(v).sort(), ['calls', 'days', 'first', 'notes', 'src', 'stage', 'wrote']);
  assert.equal(v.first, 'Orla');
  assert.equal(v.days, '4');
  assert.equal(v.notes, '2026-12-12: Asked about price.\nundated: Rang, no answer');
  const all = JSON.stringify(v);
  for (const no of ['Kelly', 'orla@example.ie', '353871234567', '@orla', '1200']) assert.ok(!all.includes(no), no);
  assert.equal(leadForAsk({ last: 'Kelly' }), null);
  assert.equal(leadForAsk(null), null);
  assert.equal(leadForAsk({ first: 'Sam' }).wrote, 'nothing');
});

test('a suggested message to a lead that promises a result is left out, and the answer says so', () => {
  assert.deepEqual(leadAskCheck({ answer: 'She asked about price.', reply: 'Hi Orla, happy to talk it through.' }), {
    answer: 'She asked about price.',
    reply: 'Hi Orla, happy to talk it through.',
    cut: false,
  });
  const r = leadAskCheck({ answer: 'She wants a stone off.', reply: 'Hi Orla, I guarantee you will lose a stone.' });
  assert.equal(r.reply, '');
  assert.equal(r.cut, true);
  assert.equal(leadAskCheck({ reply: 'Hi' }), null);
  assert.equal(leadAskCheck('x'), null);
});

test('suggestions are made only from what is waiting', () => {
  assert.deepEqual(askSuggest({ notLogged: 2, late: 1, dueLeads: 3 }), [
    'Who has not logged food this week?',
    'Whose check-in is late?',
    'Which leads have a follow-up due?',
  ]);
  assert.deepEqual(askSuggest({}), ['How do I set a check-in for a client?']);
  assert.deepEqual(askSuggest({ seat: true, notLogged: 5, quietLeads: 1 }), ['Which leads are going quiet?']);
  assert.equal(askSuggest({ lead: 'Orla', client: 'Aoife', notLogged: 1, late: 1, unread: 1, dueLeads: 1 }).length, 4);
});

test('what can follow an answer never sends anything', () => {
  for (const k of ['help', 'client', 'lead', 'clients', 'leads', 'figures'])
    for (const key of askFollow(k, { reply: true, matches: 2 })) {
      assert.ok(ASK_FOLLOW[key], key);
      assert.ok(!/\bsend\b|\bassign\b/i.test(ASK_FOLLOW[key]), key);
    }
  assert.deepEqual(askFollow('clients', { matches: 0 }), []);
  assert.deepEqual(askFollow('lead', {}), ['leadNote', 'copy', 'remember']);
});

test('memory never holds a person, and never more than the form allows', () => {
  const names = ['Aoife Byrne', 'Max Power', 'Orla'];
  assert.equal(memNames('Aoife always trains at 6am', names), 'Aoife');
  assert.equal(memNames('I spoke to aoife byrne about it', names), 'Aoife Byrne');
  assert.equal(memNames('Max effort on the last set', names), '');
  assert.equal(memNames('Clients are busy parents aged 30 to 50', names), '');
  assert.equal(memNames("Orla's goal is a stone", names), 'Orla');
  const ok = memCheck({ kind: 'fact', head: 'who', t: '  Busy parents   aged 30 to 50 ' }, { names });
  assert.deepEqual(ok, { ok: true, line: { kind: 'fact', head: 'who', t: 'Busy parents aged 30 to 50' } });
  assert.equal(memCheck({ kind: 'fact', head: 'free', t: 'Aoife pays monthly' }, { names }).ok, false);
  assert.equal(memCheck({ kind: 'voice', t: 'x' }).ok, false);
  assert.equal(memCheck({ kind: 'fact', t: '   ' }).ok, false);
  assert.equal(memCheck({ kind: 'fact', head: 'nonsense', t: 'Twelve weeks' }).line.head, 'free');
  const full = Array.from({ length: 12 }, (_, i) => ({ kind: 'fact', head: 'free', t: 'Fact ' + i }));
  assert.equal(memCheck({ kind: 'fact', head: 'free', t: 'One more' }, { rows: full }).ok, false);
  assert.equal(memCheck({ kind: 'fact', head: 'free', t: 'fact 3' }, { rows: full.slice(0, 5) }).ok, false);
  // a fixed heading holds one line: saving it again replaces, even with the form full
  const withWho = [{ kind: 'fact', head: 'who', t: 'Runners' }, ...full.slice(0, 11)];
  assert.equal(memCheck({ kind: 'fact', head: 'who', t: 'Busy parents' }, { rows: withWho }).ok, true);
  assert.equal(memCheck({ kind: 'avoid', t: 'journey' }).line.t, 'journey');
});

test('memory is summed up, offered on a tap and named before it is forgotten', () => {
  const rows = [
    { kind: 'fact', head: 'who', t: 'a' },
    { kind: 'fact', head: 'free', t: 'b' },
    { kind: 'avoid', t: 'journey' },
  ];
  assert.equal(memSummary(rows, 'Short and direct'), 'How you write, 2 business facts, 1 word to avoid');
  assert.equal(memSummary([], ''), '');
  assert.deepEqual(rememberOffer("I never say 'journey'."), { kind: 'avoid', head: '', t: 'journey' });
  assert.deepEqual(rememberOffer('First calls are 20 minutes on Zoom'), {
    kind: 'fact',
    head: 'free',
    t: 'First calls are 20 minutes on Zoom',
  });
  assert.equal(rememberOffer('  '), null);
  assert.match(forgetWords(rows, 'x'), /how you write, 2 business facts, 1 word to avoid/);
  assert.equal(forgetWords([], ''), 'There is nothing saved to forget.');
  const m = memoryLines([
    ...rows,
    { kind: 'sample', t: 'a post' },
    { kind: 'fact', head: 'price', t: 'Never mention price' },
  ]);
  assert.equal(
    m.facts,
    'Who you help: a\nAnything else worth knowing: b\nThe price you are content to see in a draft: Never mention price',
  );
  assert.equal(m.avoid, 'journey');
  assert.deepEqual(memoryLines(null), { facts: 'none saved', avoid: 'none' });
});

test('the source line says what was sent and what was not', () => {
  assert.equal(
    sourceLine('client', { name: 'Aoife Byrne', weeks: 6, notes: 4, checkin: true }),
    'Worked from: 6 weeks of food, training and weigh-ins Aoife shares, your 4 notes and their last check-in. Not included: steps, sleep, recovery.',
  );
  assert.equal(
    sourceLine('client', { name: 'Conor', days: 14, shared: { food: true, train: false, weight: false } }),
    'Worked from: the last 14 days of food Conor shares. Not included: steps, sleep, recovery.',
  );
  assert.match(sourceLine('question', {}), /your question only/);
  assert.match(sourceLine('question', { leads: true }), /Not included: any lead's data\./);
  assert.equal(
    sourceLine('lead', { name: 'Orla', wrote: true, notes: 2, facts: 1 }),
    "Worked from: Orla's first name, stage and source, what they wrote, your 2 notes and your 1 business fact. Not included: their surname, email, phone number or anything paid.",
  );
  assert.match(sourceLine('brief', { clients: 1 }), /each of 1 client\./);
  assert.equal(aiFailWords('not_your_seat'), 'This is not available on your seat.');
  assert.match(aiFailWords('part_way', { made: 4, of: 10 }), /4 of 10/);
  assert.equal(aiFailWords('nope'), '');
});

test('an email or a phone number written into a note or an enquiry is taken out before it is sent', () => {
  const v = leadForAsk({
    first: 'Aoife',
    wrote: 'Ring me on 087 123 4567 or aoife.b@example.com, I am 34 and train 3 days.',
    notes: [{ at: '2026-12-10', t: 'Her work line is +353 (0)1 555-0199.' }],
  });
  assert.ok(!/087|4567|example\.com|555/.test(JSON.stringify(v)));
  assert.match(v.wrote, /\[number\] or \[email\], I am 34 and train 3 days/);
});
