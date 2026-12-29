// The close, the cash and the hand-over in a real browser (08vz-salesclose.js), with the stand-in for the
// server the Sales tests use (salesLocal with closeLocal): a call that is over opens the call screen (what is
// known, notes kept as they are typed, what is in the way with a question to ask), a yes with one of the
// coach's offers opens the sale, the payments laid out from the offer, a deposit typed in, the sums; the card
// on a won lead's page; what is overdue on Today; the offers a coach sells; the other results; a setter who is
// offered no yes and sees no amount; and the phone at 390 and 320 in the dark. The database's rules are tested
// in supabase/tests/sales-close.sql and the plain rules in salesclose.test.mjs.
//   node web/test/browser/salesclose.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ago = h => new Date(Date.now() - h * 36e5).toISOString();
const world = (more = {}) => ({
  settings: {
    cur: 'EUR',
    qual: [{ id: 'goal', q: 'What do you want from coaching?', k: 'long' }],
    offers: [{ id: 'twelve', n: '12 weeks of coaching', value: 1800, months: 3, inst: 3, dep: 300 }],
  },
  leads: [
    {
      id: 'lead-a',
      first: 'Aoife',
      last: 'Brennan',
      kind: 'booked',
      stage: 'booked',
      src: 'ig',
      qual: { goal: 'A first 10k in May' },
      lastLine: 'See you on the call',
      lastDir: 'them',
      lastAt: ago(30),
      _calls: [{ id: 'call-a', n: 'Intro call', at: ago(2) }],
    },
    {
      id: 'lead-b',
      first: 'Brian',
      last: 'Casey',
      kind: 'booked',
      stage: 'booked',
      _calls: [{ id: 'call-b', n: 'Intro call', at: ago(3) }],
    },
    {
      id: 'lead-c',
      first: 'Ciara',
      last: 'Daly',
      kind: 'booked',
      stage: 'booked',
      _calls: [{ id: 'call-c', n: 'Intro call', at: ago(4) }],
    },
    {
      id: 'lead-w',
      first: 'Niamh',
      last: 'Walsh',
      kind: 'won',
      stage: 'won',
      value: 1200,
      stageAt: ago(24 * 40),
      _sale: {
        offer: 'Six weeks',
        plan: {
          inst: [
            { id: 'i1', due: day(-35), amount: 400 },
            { id: 'i2', due: day(-5), amount: 400 },
            { id: 'i3', due: day(25), amount: 400 },
          ],
        },
        pays: [{ amount: 400, on: day(-35), ref: 'i1', how: 'bank' }],
      },
    },
  ],
  ...more,
});
const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8819),
  br = await browser(),
  results = [];
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    results.push([
      'FAIL',
      name +
        '\n      ' +
        String(e && e.message)
          .split('\n')
          .slice(0, 6)
          .join(' | '),
    ]);
  }
};
const shot = async (pg, name) => process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const overflow = (pg, sel) =>
  pg.evaluate(
    q => [...document.querySelectorAll(q)].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
    sel,
  );
const db = pg => pg.evaluate(() => JSON.parse(JSON.stringify(window.__salesStand._db)));
const open = async (pg, v = 'today') => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
  await act(pg, 'slView', { v });
  await settle(pg, 250);
};

const desk = await coachPage(br, s.url, { width: 1440, init: seed(world()) });
await step('a call that is over opens the call screen: what is known, notes kept, what is in the way', async () => {
  await open(desk, 'calls');
  await desk.waitForSelector('#slCalls [data-g="needs"]');
  await desk.click('#slCalls [data-call="call-a"] [data-act="slCallOpen"]');
  await desk.waitForSelector('#slxCall #slxNotes');
  const known = await desk.innerText('#slxKnown');
  assert.match(known, /What do you want from coaching\?/);
  assert.match(known, /A first 10k in May/);
  assert.match(known, /See you on the call/);
  await desk.fill('#slxNotes', 'Wants to start in January. Partner is on board.');
  await desk.click('#slxObj [data-k="price"]');
  assert.match(await desk.innerText('#slxAsk'), /You could ask/);
  await desk.waitForFunction(() => document.querySelector('#slxSaved').textContent === 'Saved');
  const c = (await db(desk)).calls.find(x => x.id === 'call-a');
  assert.equal(c.notes, 'Wants to start in January. Partner is on board.');
  assert.deepEqual(c.obj, ['price']);
  assert.equal(await desk.locator('#slxRes .slx-r').count(), 5);
  await shot(desk, 'call-screen-1440');
});
await step('a yes with one of your offers marks them won and opens the sale, filled in from the offer', async () => {
  await desk.click('#slxRes [data-r="won"]');
  await desk.selectOption('#slxOffer', 'twelve');
  assert.equal(await desk.inputValue('#slxVal'), '1800');
  await desk.click('#slxEndGo');
  await desk.waitForSelector('#slxSaleB #slxGen');
  const d = await db(desk),
    l = d.leads.find(x => x.id === 'lead-a'),
    sale = d.sales.find(x => x.lead === 'lead-a');
  assert.equal(l.kind, 'won');
  assert.deepEqual([sale.offer, sale.value, sale.call], ['12 weeks of coaching', 1800, 'call-a']);
  assert.equal(d.calls.find(x => x.id === 'call-a').result, 'won');
  assert.equal(await desk.inputValue('#slxSaleVal'), '1800');
  assert.equal(await desk.inputValue('#slxGen [data-k="dep"]'), '300');
  assert.equal(await desk.inputValue('#slxGen [data-k="n"]'), '3');
  assert.match(await desk.innerText('#slxSums'), /Typed in/);
});
await step('the payments are laid out, a deposit is typed in, and the sums follow', async () => {
  await desk.click('#slxLay');
  await desk.waitForSelector('#slxParts');
  assert.equal(await desk.locator('#slxParts .slx-part').count(), 4);
  assert.match(await desk.innerText('#slxParts'), /Deposit[\s\S]*Payment 1 of 3[\s\S]*Payment 3 of 3/);
  assert.equal(await desk.locator('#slxGap').count(), 0);
  await desk.click('#slxParts [data-ref="dep"] [data-act="slxPayNew"]');
  await desk.waitForSelector('#slxPayF');
  assert.equal(await desk.inputValue('#slxPayAmt'), '300');
  assert.equal(await desk.inputValue('#slxPayRef'), 'dep');
  await desk.selectOption('#slxPayHow', 'bank');
  await desk.click('#slxPayGo');
  await desk.waitForSelector('#slxPays .slx-pay');
  assert.match(await desk.innerText('#slxSums'), /Collected\s*€300[\s\S]*Still to come\s*€1,500/);
  assert.match(await desk.innerText('#slxParts [data-ref="dep"]'), /Paid/);
  const d = await db(desk);
  assert.equal(d.pays.filter(p => p.ref === 'dep').length, 1);
  assert.equal(d.sales.find(x => x.lead === 'lead-a').plan.inst.length, 3, 'the plan was saved before the payment');
  // a total that no longer matches the plan is said, never corrected
  await desk.fill('#slxSaleVal', '2000');
  await desk.locator('#slxSaleVal').blur();
  await desk.waitForSelector('#slxGap');
  assert.match(await desk.innerText('#slxGap'), /€200 less/);
  await desk.fill('#slxSaleVal', '1800');
  await desk.locator('#slxSaleVal').blur();
  await desk.fill('#slxSaleNote', 'Wants a first 10k in May. Promised a call in week one.');
  await shot(desk, 'sale-1440');
  // Close with something changed asks first, and Save from there keeps it
  await desk.click('#slxSaleShut');
  await desk.waitForSelector('#slxSaleAsk');
  await desk.click('#slxSaleSave');
  await settle(desk, 400);
  assert.equal(
    (await db(desk)).sales.find(x => x.lead === 'lead-a').note,
    'Wants a first 10k in May. Promised a call in week one.',
  );
});
await step("a won lead's page has the sale: what was agreed, what came in, the note for their coach", async () => {
  await act(desk, 'slLeadOpen', { id: 'lead-a' });
  await desk.waitForSelector('#slxSale .slx-sums');
  const t = await desk.innerText('#slxSale');
  assert.match(t, /12 weeks of coaching/);
  assert.match(t, /Agreed\s*€1,800/);
  assert.match(t, /Collected\s*€300/);
  assert.match(t, /Typed in/);
  assert.match(t, /Wants a first 10k in May/);
  const tl = await desk.innerText('#slOne');
  assert.match(tl, /The call: they said yes/);
  assert.match(tl, /typed in a payment/);
  assert.doesNotMatch(await desk.innerText('#slTimeline, .sl-tl').catch(() => ''), /€300/);
  await desk.click('#slcPast [data-act="slCallOpen"]');
  await desk.waitForSelector('#slxEnded');
  assert.match(await desk.innerText('#slxEnd'), /It ended: they said yes/);
  await act(desk, 'close');
});
await step('Today says whose payment is overdue, and opens their sale', async () => {
  await act(desk, 'slHome');
  await open(desk, 'today');
  await desk.waitForSelector('#slxOwed');
  const t = await desk.innerText('#slxOwed');
  assert.match(t, /Niamh Walsh/);
  assert.match(t, /€400/);
  assert.doesNotMatch(t, /Aoife/);
  await desk.click('#slxOwed .slx-owe');
  await desk.waitForSelector('#slxParts');
  assert.match(await desk.innerText('#slxParts [data-ref="i2"]'), /Overdue/);
  assert.match(await desk.innerText('#slxSums'), /Overdue\s*€400/);
  await desk.click('#slxParts [data-ref="i2"] [data-act="slxPayNew"]');
  await desk.click('#slxPayGo');
  await desk.waitForFunction(() => !document.querySelector('#slxPayF'));
  await act(desk, 'close');
  await act(desk, 'slHome');
  await act(desk, 'slRetry');
  await settle(desk, 500);
  assert.equal(await desk.locator('#slxOwed').count(), 0, 'paid, it is no longer overdue');
});
await step('the other results: a follow-up with its day, a no with its reason, a no show to book again', async () => {
  await act(desk, 'slCallOpen', { id: 'call-b' });
  await desk.waitForSelector('#slxRes');
  await desk.click('#slxRes [data-r="follow_up"]');
  await desk.fill('#slxNote', 'Ring after payday');
  await desk.click('#slxEndGo');
  await settle(desk, 400);
  let d = await db(desk);
  assert.ok(d.tasks.some(t => t.lead === 'lead-b' && t.what === 'Ring after payday'));
  assert.equal(d.leads.find(l => l.id === 'lead-b').kind, 'showed');
  await act(desk, 'slCallOpen', { id: 'call-c' });
  await desk.waitForSelector('#slxRes');
  await desk.click('#slxRes [data-r="lost"]');
  await desk.click('#slxEndGo');
  assert.equal((await db(desk)).leads.find(l => l.id === 'lead-c').kind, 'booked', 'a no needs its reason');
  await desk.click('#slxWhy [data-k="price"]');
  await desk.click('#slxEndGo');
  await settle(desk, 400);
  d = await db(desk);
  assert.deepEqual(
    [d.leads.find(l => l.id === 'lead-c').kind, d.leads.find(l => l.id === 'lead-c').lostWhy],
    ['lost', 'price'],
  );
});
await step('what you sell: an offer added, kept, and offered on the next sale', async () => {
  await act(desk, 'slHome');
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#slSetup');
  await desk.click('#slOffersBtn');
  await desk.waitForSelector('#slxOff');
  await desk.click('#slxOffAdd');
  await desk.fill('#slxOff .slx-off.open [data-k="n"]', 'Six months, paid monthly');
  await desk.fill('#slxOff .slx-off.open [data-k="value"]', '3000');
  await desk.selectOption('#slxOff .slx-off.open [data-k="inst"]', '6');
  await shot(desk, 'offers-1440');
  await desk.click('#slxOffSave');
  await settle(desk, 400);
  const offers = (await db(desk)).settings.offers;
  assert.equal(offers.length, 2);
  assert.deepEqual([offers[1].n, offers[1].value, offers[1].inst], ['Six months, paid monthly', 3000, 6]);
  assert.deepEqual(desk.qaErrors, []);
});
await desk.context().close();

const seat = await coachPage(br, s.url, { width: 1280, init: seed(world({ role: 'setter' })) });
await step('a setter is offered no yes on a call and sees no amount on a sale', async () => {
  await open(seat, 'calls');
  await act(seat, 'slCallOpen', { id: 'call-a' });
  await seat.waitForSelector('#slxRes');
  assert.equal(await seat.locator('#slxRes [data-r="won"]').count(), 0);
  assert.equal(await seat.locator('#slxRes .slx-r').count(), 4);
  await act(seat, 'close');
  await act(seat, 'slLeadOpen', { id: 'lead-w' });
  await seat.waitForSelector('#slxSale');
  const t = await seat.innerText('#slxSale');
  assert.match(t, /Six weeks/);
  assert.doesNotMatch(t, /€|Typed in|Agreed/);
  assert.equal(await seat.locator('#slxSaleBtn').count(), 0);
  await act(seat, 'slHome');
  await act(seat, 'slView', { v: 'today' });
  assert.equal(await seat.locator('#slxOwed').count(), 0);
  assert.deepEqual(seat.qaErrors, []);
});
await seat.context().close();

for (const [width, theme] of [
  [390, 'light'],
  [320, 'dark'],
]) {
  const ph = await coachPage(br, s.url, { width, height: 760, theme, init: seed(world()) });
  await step(`on a phone at ${width}: the call screen and the sale fit the screen`, async () => {
    await open(ph, 'calls');
    await act(ph, 'slCallOpen', { id: 'call-a' });
    await ph.waitForSelector('#slxRes');
    await ph.click('#slxObj [data-k="think"]');
    await ph.click('#slxRes [data-r="won"]');
    await ph.waitForSelector('#slxMore');
    assert.equal(await overflow(ph, '#slxCall *'), 0);
    await shot(ph, `call-screen-${width}`);
    await ph.selectOption('#slxOffer', 'twelve');
    await ph.click('#slxEndGo');
    await ph.waitForSelector('#slxSaleB #slxGen');
    await ph.click('#slxLay');
    await ph.waitForSelector('#slxParts');
    const dateW = await ph.$eval('#slxParts .slx-part input[type=date]', el => el.getBoundingClientRect().width);
    assert.ok(dateW >= 150, `a part's day has room to be read (${dateW})`);
    await ph.click('#slxParts [data-ref="dep"] [data-act="slxPayNew"]');
    await ph.waitForSelector('#slxPayF');
    assert.equal(await overflow(ph, '#slxSaleB *'), 0);
    await shot(ph, `sale-${width}`);
    await ph.click('#slxPayGo');
    await ph.waitForSelector('#slxPays .slx-pay');
    assert.equal(await overflow(ph, '#slxSaleB *'), 0);
    await act(ph, 'close');
    await act(ph, 'slView', { v: 'today' });
    await ph.waitForSelector('#slxOwed');
    assert.equal(await overflow(ph, '#slPage *'), 0);
    await shot(ph, `owed-${width}`);
    assert.deepEqual(ph.qaErrors, []);
  });
  await ph.context().close();
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
