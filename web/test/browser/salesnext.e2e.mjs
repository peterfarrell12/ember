// The researched Sales set in a real browser, with the stand-in for the server the Sales tests use: how long
// someone new has waited in working time, time to first reply on the report, targets read from Coach Command,
// and what follows in the same wave. The plain rules are in salesreport.test.mjs and salescalls.test.mjs and
// the database's own in supabase/tests/sales-next.sql.
//   node web/test/browser/salesnext.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const ago = h => new Date(Date.now() - h * 36e5).toISOString();
const lead = (id, first, src, kind, more = {}) => ({
  id,
  first,
  last: 'Test',
  src,
  kind,
  stage: { working: 'talk', nurture: 'later' }[kind] || kind,
  at: ago(30),
  firstTouch: ago(29.5),
  ...more,
});
// every hour of every day is working time here, so the test reads the same on a Sunday night
const ALWAYS = { mins: 60, days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', to: '23:59' };
const world = (more = {}) => ({
  settings: { cur: 'EUR', reply: ALWAYS },
  leads: [
    lead('a', 'Aoife', 'ig', 'working'),
    lead('b', 'Brian', 'ig', 'working'),
    lead('c', 'Ciara', 'ref', 'working'),
    lead('d', 'Dara', 'ref', 'working'),
    lead('e', 'Eoin', 'ref', 'working', { firstTouch: ago(28) }),
    lead('f', 'Fionn', 'ig', 'new', { at: ago(3.2), firstTouch: null }),
    lead('g', 'Grace', 'ig', 'new', { at: ago(0.2), firstTouch: null }),
  ],
  ...more,
});
const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8823),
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
const open = async (pg, v = 'today') => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
  await act(pg, 'slView', { v });
  await settle(pg, 250);
};

const desk = await coachPage(br, s.url, { width: 1440, init: seed(world()) });
await step('someone new says how long they have waited, oldest first, and turns amber past the hour', async () => {
  await open(desk, 'today');
  const rows = await desk.$$eval('#slToday [data-grp="fresh"] .sl-r', l =>
    l.map(r => [
      r.querySelector('b').textContent,
      r.querySelector('.sl-flag').textContent,
      r.querySelector('.sl-flag').className,
    ]),
  );
  assert.equal(rows.length, 2);
  assert.match(rows[0][0], /Fionn/);
  assert.match(rows[0][1], /New · waiting 3 h/);
  assert.match(rows[0][2], /late/);
  assert.match(rows[1][1], /New · waiting 1[12] min/);
  assert.doesNotMatch(rows[1][2], /late/);
  await shot(desk, 'today-waiting-1440');
});
await step('the report says the usual time to a first reply, in working time', async () => {
  await open(desk, 'report');
  await desk.waitForSelector('#slrP');
  await desk.selectOption('#slrP', '12w');
  await desk.waitForSelector('#slrReply');
  assert.equal((await desk.innerText('#slrReply b')).trim(), '30 min');
  assert.match(await desk.innerText('#slrReply'), /The middle of 5 first replies/);
  assert.match(await desk.innerText('#slrReply'), /You aim for 1 h/);
  const rows = await desk.$$eval('#slrParts tbody tr', l => l.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
  // by source there are fewer than five answered in each, so each is a count and never a time
  assert.match(rows.join('\n'), /Instagram .*2 answered/);
  assert.match(rows.join('\n'), /3 answered/);
});
await step('the owner sets what to aim for and the hours that count', async () => {
  await act(desk, 'slStages');
  await desk.waitForSelector('#slEdRm');
  await desk.selectOption('#slEdRm', '240');
  await desk.click('#slEdSave');
  await desk.waitForSelector('#slEd', { state: 'detached' });
  await open(desk, 'today');
  const cls = await desk.$eval('#slToday [data-grp="fresh"] .sl-r .sl-flag', el => el.className);
  assert.doesNotMatch(cls, /late/, 'three hours is inside four');
});
await step('a target set in Coach Command is read beside the figure, with its grade in words', async () => {
  await open(desk, 'report');
  await desk.waitForSelector('#slrTgLine');
  assert.match(await desk.innerText('#slrTgLine'), /Set a target in Coach Command/);
  assert.equal(await desk.locator('.slr-tg').count(), 0, 'no target, nothing drawn');
  await desk.click('#slrTgLine button');
  await desk.waitForSelector('#bkTgB [data-tg="leads"][data-per="m"]');
  await desk.fill('#bkTgB [data-tg="leads"][data-per="m"]', '4');
  await desk.click('[data-act="bkTargetsSave"]');
  await settle(desk, 400);
  await open(desk, 'report');
  await desk.selectOption('#slrP', 'tm');
  await desk.waitForSelector('#slrFunnel');
  const n = await desk.$eval('#slrFunnel .slr-step[data-k="leads"] b', el => Number(el.textContent));
  if (n) {
    await desk.waitForSelector('#slrFunnel .slr-tg[data-tg="leads"]');
    assert.match(await desk.innerText('#slrFunnel .slr-tg[data-tg="leads"]'), /Target 4/);
    assert.match(await desk.innerText('#slrFunnel .slr-tg[data-tg="leads"]'), /On target|Close|Behind/);
  }
  assert.match(await desk.innerText('#slrTgLine'), /Change targets/);
  await shot(desk, 'report-targets-1440');
  assert.deepEqual(desk.qaErrors, []);
});
await desk.context().close();

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
