// Sales round 4 in a real browser, with the stand-in for the server the Sales tests use: the report (the
// funnel, three rates said honestly, money marked Typed in and Expected, where people came from, a source
// opening the list, another period), what someone in a seat is shown, and the phone at 390 and 320 in the
// dark. The plain rules are in salesreport.test.mjs and the database's own figures in supabase/tests/sales.sql.
//   node web/test/browser/salesround4.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const ago = h => new Date(Date.now() - h * 36e5).toISOString();
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const lead = (id, first, src, kind, more = {}) => ({
  id,
  first,
  last: 'Test',
  src,
  kind,
  stage: kind,
  at: ago(30),
  firstTouch: ago(28),
  ...more,
});
const world = (more = {}) => ({
  settings: { cur: 'EUR' },
  leads: [
    lead('a', 'Aoife', 'ig', 'won', {
      value: 1800,
      stageAt: ago(3),
      _calls: [{ id: 'c-a', at: ago(5), bookedAt: ago(20), outcome: 'showed' }],
      _sale: { offer: '12 weeks', pays: [{ amount: 300, on: day(0), ref: '' }] },
    }),
    lead('b', 'Brian', 'ig', 'offer', {
      value: 900,
      _calls: [{ id: 'c-b', at: ago(6), bookedAt: ago(21), outcome: 'showed' }],
    }),
    lead('c', 'Ciara', 'ref', 'working', {
      _calls: [{ id: 'c-c', at: ago(4), bookedAt: ago(22), outcome: 'no_show' }],
    }),
    lead('d', 'Dara', 'ref', 'new', { firstTouch: null }),
    lead('e', 'Eoin', '', 'working'),
  ],
  ...more,
});
const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8821),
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
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const overflow = (pg, sel) =>
  pg.evaluate(
    q => [...document.querySelectorAll(q)].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
    sel,
  );
const open = async (pg, v = 'today') => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
  await act(pg, 'slView', { v });
  await settle(pg, 250);
};
const stepN = (pg, k) => pg.$eval(`#slrFunnel .slr-step[data-k="${k}"] b`, el => Number(el.textContent));

// the two days the seed spans can fall either side of a week's or a month's start, so the report is read
// over the last twelve weeks, which always holds them
const desk = await coachPage(br, s.url, { width: 1440, init: seed(world()) });
await step('the report counts the pipeline: who came in, was answered, booked, showed and said yes', async () => {
  await open(desk, 'report');
  await desk.waitForSelector('#slrP');
  await desk.selectOption('#slrP', '12w');
  await desk.waitForSelector('#slrFunnel');
  assert.deepEqual(
    [
      await stepN(desk, 'leads'),
      await stepN(desk, 'contacted'),
      await stepN(desk, 'booked'),
      await stepN(desk, 'showed'),
      await stepN(desk, 'won'),
    ],
    [5, 4, 3, 2, 1],
  );
  assert.match(await desk.innerText('#slrLine'), /5 people came in, 3 calls booked, 1 said yes/);
});
await step('a rate with fewer than five behind it is a count, never a percentage', async () => {
  assert.equal((await desk.innerText('#slrRates [data-k="contact"] b')).trim(), '80%');
  assert.equal((await desk.innerText('#slrRates [data-k="show"] b')).trim(), '2 of 3');
  assert.equal((await desk.innerText('#slrRates [data-k="close"] b')).trim(), '1 of 2');
  assert.doesNotMatch(await desk.innerText('#slrRates [data-k="close"]'), /%/);
});
await step('money is the coach’s own typing, and what is expected says so', async () => {
  const t = await desk.innerText('#slrMoney');
  assert.match(t, /Typed in/);
  assert.match(t, /Agreed\s*€1,800/);
  assert.match(t, /Collected\s*€300/);
  assert.match(t, /Expected\s*€900/);
  await shot(desk, 'report-1440');
});
await step('where they came from is a table, and a source opens the list showing those people', async () => {
  const rows = await desk.$$eval('#slrParts tbody tr', l => l.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
  assert.equal(rows.length, 3);
  assert.match(rows[0], /^Instagram 2 2 2 1/);
  assert.match(rows[2], /^Not said 1/);
  await desk.click('#slrParts tr[data-k="ig"] button');
  await desk.waitForSelector('#slOn');
  assert.match(await desk.innerText('#slOn'), /Instagram/);
  assert.equal(await desk.locator('#slPage .sl-tbl tbody tr').count(), 2);
});
await step('a period with nothing in it says so and draws no rate', async () => {
  await open(desk, 'report');
  await desk.selectOption('#slrP', 'lm');
  await desk.waitForFunction(() =>
    /Nothing in the pipeline moved/.test(document.querySelector('#slrLine')?.textContent || ''),
  );
  assert.match(await desk.innerText('#slrRates [data-k="close"]'), /Nothing to count yet/);
  assert.doesNotMatch(await desk.innerText('#slrRates'), /NaN|undefined|%/);
  assert.deepEqual(desk.qaErrors, []);
});
await desk.context().close();

await step('someone in a seat reads their own figures and no money', async () => {
  const pg = await coachPage(br, s.url, { width: 1280, init: seed(world({ role: 'setter' })) });
  await open(pg, 'report');
  await pg.selectOption('#slrP', '12w');
  await pg.waitForSelector('#slrFunnel');
  assert.equal(await pg.locator('#slrMoney').count(), 0);
  assert.doesNotMatch(await pg.innerText('#slPage'), /€/);
  assert.equal(await pg.locator('#slrParts thead th').count(), 6);
  assert.deepEqual(pg.qaErrors, []);
  await pg.context().close();
});

for (const width of [390, 320]) {
  const ph = await coachPage(br, s.url, { width, height: 760, theme: 'dark', init: seed(world()) });
  await step(`on a phone at ${width}: the report fits the screen`, async () => {
    await open(ph, 'report');
    await ph.selectOption('#slrP', '12w');
    await ph.waitForSelector('#slrFunnel');
    assert.equal(await overflow(ph, '#slPage > *, #slrFunnel *, #slrRates *, #slrMoney *, #slrTop *'), 0);
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await shot(ph, `report-${width}`);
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
