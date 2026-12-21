// The rules of the close (salesclose.js): objections kept to the list, an amount read as typed, an offer made
// safe, a total laid out as a deposit and instalments that add up, a part paid only by the payments that name
// it, what is late, what a payment most likely pays, the hand-over with no amount in it, and the workspace kept
// in memory answering as the database does (a call's result, the sale, the money wall, payments, handing on).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SL_OBJ,
  SL_RESULTS,
  slObjClean,
  slMoneyNum,
  slAddMonths,
  slOfferClean,
  slOffersOf,
  SL_OFFER_MAX,
  slPlanMake,
  slPlanClean,
  slPlanParts,
  slSaleSums,
  slPayFor,
  slOwedGroups,
  slPayCheck,
  slHandRows,
} from '../src/app/salesclose.js';
import { salesLocal, eventWords } from '../src/app/sales.js';

const refused = async (p, code) => {
  try {
    await p;
  } catch (e) {
    return e.code === code;
  }
  return false;
};

test('objections and results are short keys the database keeps', () => {
  for (const [k] of SL_OBJ) assert.match(k, /^[a-z_]{2,16}$/);
  assert.deepEqual(
    SL_RESULTS.map(r => r[0]),
    ['won', 'offer', 'follow_up', 'lost', 'not_fit'],
  );
  assert.deepEqual(slObjClean(['price', 'partner', 'price', 'NOT OK', 'x', 7]), ['price', 'partner']);
  assert.equal(slObjClean(Array.from({ length: 20 }, (_, i) => 'ab' + 'cdefghijklmnopqrstu'[i])).length, 8);
});

test('an amount is read as typed, and nothing else is a number', () => {
  assert.equal(slMoneyNum('1200'), 1200);
  assert.equal(slMoneyNum('1,200.50'), 1200.5);
  assert.equal(slMoneyNum('1200,5'), 1200.5);
  assert.equal(slMoneyNum(' 99.99 '), 99.99);
  assert.equal(slMoneyNum('-50'), -50);
  assert.equal(slMoneyNum('12.345'), null);
  assert.equal(slMoneyNum('abc'), null);
  assert.equal(slMoneyNum(''), null);
  assert.equal(slMoneyNum('12345678'), null);
});

test('a month on keeps the day, and the 31st becomes the last day', () => {
  assert.equal(slAddMonths('2027-01-15', 1), '2027-02-15');
  assert.equal(slAddMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(slAddMonths('2026-11-30', 3), '2027-02-28');
  assert.equal(slAddMonths('2026-12-05', 1), '2027-01-05');
});

test('an offer is made safe, and a workspace keeps twelve at most', () => {
  const o = slOfferClean({
    id: 'twelve',
    n: ' 12 weeks ',
    value: '1,800',
    months: 3,
    inst: 3,
    dep: 300,
    pkg: 'p1',
    prog: 'g1',
  });
  assert.deepEqual(o, {
    id: 'twelve',
    n: '12 weeks',
    value: 1800,
    months: 3,
    inst: 3,
    dep: 300,
    pkg: 'p1',
    prog: 'g1',
    pay: '',
    fee: null,
    every: 'month',
  });
  // the fee the client then pays, for Money (A1): a number above nought, and how often from the fixed list
  assert.deepEqual((({ fee, every }) => ({ fee, every }))(slOfferClean({ n: 'Monthly', fee: '150', every: '4wk' })), {
    fee: 150,
    every: '4wk',
  });
  assert.equal(slOfferClean({ n: 'Odd', fee: 'x', every: 'daily' }).every, 'month');
  assert.equal(slOfferClean({ n: 'Odd', fee: 'x' }).fee, null);
  assert.equal(slOfferClean({ n: '' }), null);
  const loose = slOfferClean({ n: 'Loose', value: 'lots', months: 99, inst: 0, dep: 5000 });
  assert.equal(loose.value, null);
  assert.equal(loose.months, null);
  assert.equal(loose.inst, 1);
  assert.equal(loose.dep, 5000, 'with no total a deposit stands');
  assert.equal(slOfferClean({ n: 'Big deposit', value: 100, dep: 500 }).dep, null);
  assert.match(loose.id, /^[a-z0-9]{2,12}$/);
  assert.equal(
    slOffersOf({ offers: Array.from({ length: 20 }, (_, i) => ({ n: 'Offer ' + i })) }).length,
    SL_OFFER_MAX,
  );
  assert.deepEqual(slOffersOf({}), []);
});

test('a total is laid out as a deposit and instalments that add up to it', () => {
  const p = slPlanMake({ value: 1000, dep: 100, n: 3, first: '2027-01-31', every: 'month' });
  assert.deepEqual(p.dep, { amount: 100, due: '2027-01-31' });
  assert.deepEqual(
    p.inst.map(x => x.due),
    ['2027-01-31', '2027-02-28', '2027-03-31'],
  );
  assert.deepEqual(
    p.inst.map(x => x.amount),
    [300, 300, 300],
  );
  const odd = slPlanMake({ value: 100, n: 3, first: '2027-01-04', every: 'week' });
  assert.deepEqual(
    odd.inst.map(x => x.amount),
    [33.33, 33.33, 33.34],
  );
  assert.deepEqual(
    odd.inst.map(x => x.due),
    ['2027-01-04', '2027-01-11', '2027-01-18'],
  );
  assert.equal(odd.dep, undefined);
  assert.equal(Math.round(odd.inst.reduce((a, x) => a + x.amount * 100, 0)), 10000);
  assert.deepEqual(slPlanMake({ value: 0, n: 3, first: '2027-01-04' }), { inst: [] });
  assert.deepEqual(slPlanMake({ value: 100, n: 3, first: 'soon' }), { inst: [] });
  assert.equal(
    slPlanMake({ value: 500, dep: 500, n: 2, first: '2027-01-04' }).inst.length,
    0,
    'all of it as a deposit',
  );
  // the database keeps the same plan
  assert.deepEqual(slPlanClean(p), p);
});

test('a plan is cleaned as the database cleans it', () => {
  const c = slPlanClean({
    dep: { amount: '300', due: '2027-01-04' },
    inst: [
      { id: 'i1', due: '2027-02-04', amount: '500' },
      { id: 'i1', due: '2027-03-04', amount: '500' },
      { id: 'dep', due: '2027-03-04', amount: '500' },
      { id: 'BAD ID', due: '2027-03-04', amount: '500' },
      { id: 'i2', due: 'soon', amount: '500' },
      { id: 'i3', due: '2027-04-04', amount: '0' },
      { id: 'i4', due: '2027-04-04', amount: 500 },
    ],
  });
  assert.deepEqual(c, {
    dep: { amount: 300, due: '2027-01-04' },
    inst: [
      { id: 'i1', due: '2027-02-04', amount: 500 },
      { id: 'i4', due: '2027-04-04', amount: 500 },
    ],
  });
  assert.deepEqual(slPlanClean(null), {});
  assert.deepEqual(slPlanClean({ dep: { amount: -5, due: '2027-01-04' } }), { inst: [] });
});

const SALE = {
  value: 1800,
  plan: {
    dep: { amount: 300, due: '2027-01-04' },
    inst: [
      { id: 'i1', due: '2027-01-10', amount: 500 },
      { id: 'i2', due: '2027-02-10', amount: 500 },
      { id: 'i3', due: '2027-03-10', amount: 500 },
    ],
  },
  pays: [
    { amount: 300, on: '2027-01-04', ref: 'dep' },
    { amount: 200, on: '2027-01-11', ref: 'i1' },
    { amount: 50, on: '2027-01-12', ref: '' },
  ],
};
test('a part is paid only by the payments that name it', () => {
  const parts = slPlanParts(SALE, '2027-01-20');
  assert.deepEqual(
    parts.map(p => [p.ref, p.state, p.paid, p.left]),
    [
      ['dep', 'paid', 300, 0],
      ['i1', 'late', 200, 300],
      ['i2', 'later', 0, 500],
      ['i3', 'later', 0, 500],
    ],
  );
  assert.equal(parts[1].label, 'Payment 1 of 3');
  assert.equal(slPlanParts(SALE, '2027-02-05')[2].state, 'due', 'within a week');
  assert.equal(
    slPlanParts({ ...SALE, pays: [{ amount: 100, on: '2027-01-05', ref: 'i2' }] }, '2027-01-06')[2].state,
    'part',
  );
  assert.deepEqual(slPlanParts({}, '2027-01-01'), []);
  assert.equal(
    slPlanParts({ plan: { inst: [{ id: 'i1', due: '2027-01-10', amount: 500 }] } }, '2027-01-01')[0].label,
    'Payment',
  );
});

test("a sale's sums: collected, left, late, and a plan that disagrees with the total", () => {
  const s = slSaleSums(SALE, '2027-01-20');
  assert.equal(s.collected, 550);
  assert.equal(s.left, 1250);
  assert.equal(s.late, 300);
  assert.equal(s.lateN, 1);
  assert.equal(s.next.ref, 'i1');
  assert.equal(s.gap, 0);
  assert.equal(slSaleSums({ ...SALE, value: 2000 }, '2027-01-20').gap, 200);
  // a refund comes off what was collected
  assert.equal(
    slSaleSums({ ...SALE, pays: [...SALE.pays, { amount: -50, on: '2027-01-13', ref: '' }] }, '2027-01-20').collected,
    500,
  );
  assert.equal(slSaleSums({ pays: [] }, '2027-01-20').left, null, 'no total typed: nothing is said to be left');
  assert.deepEqual(slPayFor(SALE, '2027-01-20'), { ref: 'i1', amount: 300 });
  assert.deepEqual(slPayFor({ pays: [] }, '2027-01-20'), { ref: '', amount: null });
});

test('what is owed is a row a person, late first counted', () => {
  const g = slOwedGroups(
    [
      { sale: 's1', lead: 'a', name: 'Aoife B', ref: 'i1', due: '2027-01-10', amount: 500, paid: 200 },
      { sale: 's1', lead: 'a', name: 'Aoife B', ref: 'i2', due: '2027-02-10', amount: 500, paid: 0 },
      { sale: 's2', lead: 'b', name: 'Brian C', ref: 'dep', due: '2027-01-25', amount: 100, paid: 0 },
      { sale: 's3', lead: 'c', name: 'Paid Up', ref: 'dep', due: '2027-01-02', amount: 100, paid: 100 },
    ],
    '2027-01-20',
  );
  assert.equal(g.length, 2);
  assert.deepEqual(
    [g[0].lead, g[0].late, g[0].lateN, g[0].first, g[0].next.due],
    ['a', 300, 1, '2027-01-10', '2027-02-10'],
  );
  assert.deepEqual([g[1].lead, g[1].late, g[1].next.left], ['b', 0, 100]);
});

test('a payment needs an amount and a day that can be', () => {
  assert.equal(slPayCheck({ amount: '0', on: '2027-01-20' }, '2027-01-20'), 'bad_amount');
  assert.equal(slPayCheck({ amount: 'x', on: '2027-01-20' }, '2027-01-20'), 'bad_amount');
  assert.equal(slPayCheck({ amount: '50', on: '2027-02-20' }, '2027-01-20'), 'bad_day');
  assert.equal(slPayCheck({ amount: '50', on: '2010-01-01' }, '2027-01-20'), 'bad_day');
  assert.equal(slPayCheck({ amount: '-50', on: '2027-01-19' }, '2027-01-20'), '');
});

test('the hand-over is answers and a note, never an amount', () => {
  const rows = slHandRows({
    first: 'Aoife',
    offer: '12 weeks',
    note: 'Wants a first 10k.',
    qs: [
      { id: 'q1', q: 'What do you want from coaching?' },
      { id: 'q2', q: 'Trained before?' },
    ],
    qual: { q1: 'Run a 10k', q2: '' },
    forms: [
      {
        form: { title: 'Before we talk', secs: [{ qs: [{ id: 'f1', q: 'Days a week' }] }] },
        answers: { f1: ['Mon', 'Wed'] },
      },
    ],
  });
  assert.deepEqual(rows, [
    { k: 'qual', q: 'What do you want from coaching?', a: 'Run a 10k' },
    { k: 'form', q: 'Days a week', a: 'Mon, Wed', from: 'Before we talk' },
  ]);
  assert.deepEqual(slHandRows(null), []);
});

/* ---------- the workspace kept in memory ---------- */
const NOW = Date.parse('2027-01-20T12:00:00Z');
const seed = (more = {}) =>
  salesLocal({
    me: 'me',
    now: () => NOW,
    settings: { cur: 'EUR' },
    leads: [
      {
        id: 'a',
        first: 'Aoife',
        last: 'Brennan',
        kind: 'booked',
        stage: 'booked',
        closer: 'me',
        qual: { q1: 'Run a 10k' },
        _calls: [{ id: 'c1', at: new Date(NOW - 2 * 36e5).toISOString() }],
      },
      {
        id: 'b',
        first: 'Brian',
        kind: 'booked',
        stage: 'booked',
        _calls: [{ id: 'c2', at: new Date(NOW - 36e5).toISOString() }],
      },
      {
        id: 'c',
        first: 'Ciara',
        kind: 'booked',
        stage: 'booked',
        _calls: [{ id: 'c3', at: new Date(NOW - 36e5).toISOString() }],
      },
      {
        id: 'd',
        first: 'Dara',
        kind: 'booked',
        stage: 'booked',
        _calls: [{ id: 'c4', at: new Date(NOW - 36e5).toISOString() }],
      },
      { id: 'w', first: 'Won', last: 'Already', kind: 'won', stage: 'won', value: 900 },
    ],
    ...more,
  });

test('notes and objections are kept with the call', async () => {
  const api = seed();
  await api.salesCallNote('c1', { notes: 'Wants to start in January.', obj: ['price', 'partner', 'price', 'NOPE'] });
  const c = await api.salesCallGet('c1');
  assert.equal(c.notes, 'Wants to start in January.');
  assert.deepEqual(c.obj, ['price', 'partner']);
  assert.equal(c.name, 'Aoife Brennan');
  assert.ok(await refused(api.salesCallGet('nope'), 'not_found'));
});

test('a call that ends in yes writes the sale and names the call', async () => {
  const api = seed();
  await api.salesCallNote('c1', { notes: '', obj: ['price'] });
  const r = await api.salesCallClose('c1', { result: 'won', value: '1800', offer: '12 weeks of coaching' });
  assert.ok(r.sale);
  const l = (await api.salesLeads('me')).find(x => x.id === 'a');
  assert.equal(l.kind, 'won');
  assert.equal(l.value, 1800);
  const s = await api.salesSale('a');
  assert.deepEqual([s.id, s.value, s.offer, s.call, s.money], [r.sale, 1800, '12 weeks of coaching', 'c1', true]);
  const c = await api.salesCallGet('c1');
  assert.deepEqual([c.outcome, c.result, c.sale], ['showed', 'won', r.sale]);
  const one = await api.salesLead('a');
  const words = one.events.map(e => eventWords(e, { me: 'me', stages: [] }));
  assert.ok(words.some(w => w.head === 'The call: they said yes' && /the price/.test(w.text)));
  // moved back out of Won, the sale counts nowhere
  await api.salesMove('a', 'talk');
  assert.equal(await api.salesSale('a'), null);
});

test('the other results do what they say', async () => {
  const api = seed();
  assert.ok(await refused(api.salesCallClose('c2', { result: 'maybe' }), 'bad_result'));
  assert.ok(await refused(api.salesCallClose('c2', { result: 'lost' }), 'no_reason'));
  await api.salesCallClose('c2', { result: 'follow_up', note: 'Ring after payday', due: '2027-01-28' });
  let one = await api.salesLead('b');
  assert.equal(one.lead.kind, 'showed');
  assert.ok(one.tasks.some(t => t.what === 'Ring after payday' && t.due === '2027-01-28'));
  await api.salesCallClose('c3', { result: 'lost', why: 'price', note: 'Too dear for now' });
  one = await api.salesLead('c');
  assert.deepEqual([one.lead.kind, one.lead.lostWhy, one.lead.lostNote], ['lost', 'price', 'Too dear for now']);
  await api.salesCallClose('c4', { result: 'not_fit' });
  one = await api.salesLead('d');
  assert.deepEqual([one.lead.kind, one.lead.lostWhy], ['lost', 'fit']);
  // a follow-up with no day is two days on
  const api2 = seed();
  await api2.salesCallClose('c2', { result: 'follow_up' });
  assert.ok(
    (await api2.salesLead('b')).tasks.some(t => t.what === 'Follow up after the call' && t.due === '2027-01-22'),
  );
  // a no show has no result
  await api2.salesCallOutcome('c3', 'no_show');
  assert.ok(await refused(api2.salesCallClose('c3', { result: 'offer' }), 'no_show'));
  // an offer with no offer stage keeps them where they are, with what it is worth
  await api2.salesCallClose('c4', { result: 'offer', value: '900' });
  const d = (await api2.salesLead('d')).lead;
  assert.deepEqual([d.kind, d.value], ['showed', 900]);
});

test('the sale: a plan, payments typed in, what is owed', async () => {
  const api = seed();
  let s = await api.salesSale('w');
  assert.equal(s.value, 900, 'someone already won has their sale');
  assert.ok(await refused(api.salesSaleSave('a', { note: 'x' }), 'no_sale'));
  s = await api.salesSaleSave('w', {
    offer: 'Twelve weeks',
    value: '1800',
    note: 'Wants a first 10k in May.',
    plan: slPlanMake({ value: 1800, dep: 300, n: 3, first: '2027-01-10', depDue: '2027-01-04' }),
  });
  assert.deepEqual(
    [s.value, s.offer, s.note, s.plan.inst.length, s.plan.dep.amount],
    [1800, 'Twelve weeks', 'Wants a first 10k in May.', 3, 300],
  );
  assert.equal((await api.salesLeads('me')).find(x => x.id === 'w').value, 1800);
  assert.ok(await refused(api.salesPayPut(s.id, { amount: '0', on: '2027-01-20' }), 'bad_amount'));
  assert.ok(await refused(api.salesPayPut(s.id, { amount: '50', on: '2030-01-01' }), 'bad_day'));
  s = await api.salesPayPut(s.id, { amount: '300', on: '2027-01-04', how: 'bank', ref: 'dep' });
  s = await api.salesPayPut(s.id, { amount: '200', on: '2027-01-11', how: 'card', ref: 'i1' });
  s = await api.salesPayPut(s.id, { amount: '50', on: '2027-01-12', ref: 'nothing' });
  assert.deepEqual(
    s.pays.map(p => [p.amount, p.ref]),
    [
      [300, 'dep'],
      [200, 'i1'],
      [50, ''],
    ],
  );
  let owed = await api.salesOwed('me');
  assert.deepEqual(
    owed.map(o => [o.ref, o.amount, o.paid]),
    [
      ['i1', 500, 200],
      ['i2', 500, 0],
      ['i3', 500, 0],
    ],
  );
  assert.equal(slOwedGroups(owed, '2027-01-20')[0].late, 300);
  // changed, then taken off
  const pay = s.pays[1];
  s = await api.salesPayPut(s.id, { id: pay.id, amount: '500', on: '2027-01-11', ref: 'i1' });
  owed = await api.salesOwed('me');
  assert.equal(owed[0].ref, 'i2');
  s = await api.salesPayDrop(pay.id);
  assert.equal(s.pays.length, 2);
  // no amount is in the timeline, where someone who may not see money reads
  const one = await api.salesLead('w');
  for (const e of one.events.filter(x => ['paid', 'unpaid', 'sale_set'].includes(x.kind)))
    assert.ok(!/\d{3}/.test(JSON.stringify({ ...e.body, on: '' })), JSON.stringify(e.body));
  assert.ok(one.events.some(e => eventWords(e, { me: 'me' }).head === 'You typed in a payment'));
});

test('someone in a seat sees no amount unless the owner says, and a setter writes no sale', async () => {
  const closer = seed({ role: 'closer' });
  let s = await closer.salesSale('w');
  assert.equal(s.money, false);
  assert.ok(!('value' in s) && !('plan' in s) && !('pays' in s));
  s = await closer.salesSaleSave('w', {
    note: 'For their coach',
    value: '5000',
    plan: { inst: [{ id: 'i1', due: '2027-02-01', amount: 5 }] },
  });
  assert.equal(s.note, 'For their coach');
  assert.equal(closer._db.sales[0].value, 900, 'the amount was not theirs to change');
  assert.deepEqual(closer._db.sales[0].plan, {});
  assert.ok(
    await refused(closer.salesPayPut(closer._db.sales[0].id, { amount: '5', on: '2027-01-20' }), 'not_allowed'),
  );
  assert.deepEqual(await closer.salesOwed('me'), []);
  const setter = seed({ role: 'setter', settings: { seatMoney: true } });
  assert.ok(await refused(setter.salesSaleSave('w', { note: 'x' }), 'not_allowed'));
  assert.ok(await refused(setter.salesCallClose('c1', { result: 'won' }), 'not_allowed'));
  assert.ok(
    await refused(setter.salesPayPut(setter._db.sales[0].id, { amount: '5', on: '2027-01-20' }), 'not_allowed'),
  );
  assert.equal((await setter.salesSale('w')).value, 900, 'with the switch on a seat reads it');
  assert.ok(await refused(setter.salesHandOn('me', 'x', null), 'not_allowed'));
});

test('the hand-over follows the lead onto the client, and leads are handed on', async () => {
  const api = seed({ settings: { qual: [{ id: 'q1', q: 'What do you want from coaching?' }] } });
  assert.equal(await api.salesHandover('link-1'), null);
  await api.salesCallClose('c1', { result: 'won', value: '1800', offer: 'Twelve weeks' });
  await api.salesSaleSave('a', { note: 'Wants a first 10k in May.' });
  api._db.leads.find(l => l.id === 'a').link = 'link-1';
  const h = await api.salesHandover('link-1');
  assert.deepEqual([h.first, h.offer, h.note], ['Aoife', 'Twelve weeks', 'Wants a first 10k in May.']);
  assert.ok(!/1800/.test(JSON.stringify(h)), 'no amount in a hand-over');
  assert.deepEqual(slHandRows(h), [{ k: 'qual', q: 'What do you want from coaching?', a: 'Run a 10k' }]);
  // handing on: open leads only
  for (const l of api._db.leads) if (l.id !== 'a') l.setter = 'sam';
  assert.ok(await refused(api.salesHandOn('me', 'sam', 'sam'), 'bad_people'));
  assert.equal(await api.salesHandOn('me', 'sam', 'kim'), 3);
  assert.equal(api._db.leads.find(l => l.id === 'b').setter, 'kim');
  assert.equal(api._db.leads.find(l => l.id === 'w').setter, 'sam', 'someone won stays as they were');
  assert.equal(eventWords((await api.salesLead('b')).events[0], { me: 'me' }).head, 'You handed their leads on');
});

test('a payment link is the coach\u2019s own http or https address, and the words to paste say no amount', async () => {
  const { slPayUrl, slPayWords, slOfferClean, slSaleState, slAgrOf } = await import('../src/app/salesclose.js');
  assert.equal(slPayUrl(' https://buy.stripe.com/abc123 '), 'https://buy.stripe.com/abc123');
  assert.equal(slPayUrl('http://paypal.me/coach'), 'http://paypal.me/coach');
  for (const bad of [
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://user:pw@evil.example/x',
    'buy.stripe.com/abc',
    'https://localhost',
    'https://a.b/"onx',
  ])
    assert.equal(slPayUrl(bad), '', bad);
  assert.equal(slOfferClean({ n: 'Twelve weeks', pay: 'ftp://x.example/a' }).pay, '');
  assert.equal(
    slOfferClean({ n: 'Twelve weeks', pay: 'https://buy.stripe.com/abc123' }).pay,
    'https://buy.stripe.com/abc123',
  );
  const w = slPayWords('Orla', 'Twelve weeks', 'https://buy.stripe.com/abc123');
  assert.match(w, /^Hi Orla, .*Twelve weeks.*https:\/\/buy\.stripe\.com\/abc123$/);
  assert.doesNotMatch(w, /€|\d{3,}(?!$)/);
  assert.equal(slSaleState({ value: null, pays: [] }), 'agreed');
  assert.equal(slSaleState({ value: 1200, pays: [] }), 'await');
  assert.equal(slSaleState({ value: 1200, pays: [{ amount: 400 }] }), 'part');
  assert.equal(slSaleState({ value: 1200, pays: [{ amount: 400 }, { amount: 800 }] }), 'paid');
  assert.equal(slSaleState({ value: 1200, pays: [{ amount: 1200 }, { amount: -200 }] }), 'part', 'a refund counts');
  assert.deepEqual(slAgrOf({ agr: { sent: '2026-12-15', signed: 'yes' } }), { sent: '2026-12-15', signed: '' });
});

test('a recording is a link kept as typed when it is https, and nothing else', async () => {
  const { slRecUrl } = await import('../src/app/salesclose.js');
  assert.equal(slRecUrl(' https://www.loom.com/share/abc '), 'https://www.loom.com/share/abc');
  for (const bad of ['http://zoom.us/rec/1', 'javascript:alert(1)', 'loom.com/share/abc', ''])
    assert.equal(slRecUrl(bad), '', bad);
});
