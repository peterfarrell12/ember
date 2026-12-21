// Sales round 4, beyond the other tools, in a real browser (08vz-salesbeyond.js, the rules in salesbeyond.js), with
// the in-memory stand-in for the server (salesLocal in sales.js): how a lead reads in At a glance, clients who stay
// on Numbers, win-back on Today with words to copy, and a setter's own morning with no money in it.
// The database's half is tested in supabase/tests/sales-beyond.sql.
//   node web/test/browser/salesbeyond.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act } from '../qa/boot.mjs';

const ago = d => new Date(Date.now() - d * 864e5).toISOString();
const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8825),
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
const db = pg => pg.evaluate(() => JSON.parse(JSON.stringify(window.__salesStand._db)));
const errors = [];
const watch = pg => pg.on('pageerror', e => errors.push(String(e)));
const open = async pg => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
};

const world = {
  leads: 'people',
  stay: [
    { by: 'src', k: 'ig', joined: 9, due: 6, stayed: 5 },
    { by: 'src', k: 'referral', joined: 7, due: 5, stayed: 2 },
    { by: 'src', k: 'page', joined: 2, due: 0, stayed: 0 },
  ],
  former: [
    { id: 'f1', link_id: 'k1', name: 'Eve Walsh', started_at: ago(400), ended_at: ago(95), why: 'coach' },
    { id: 'f2', link_id: 'k2', name: 'Fionn Ryan', started_at: ago(100), ended_at: ago(10), why: 'client' },
  ],
};
const desk = await coachPage(br, s.url, { width: 1440, init: seed(world) });
watch(desk);
await desk.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await open(desk);

await step(
  'a lead reads in words: what they did of their own accord, how fast they answer, never a score',
  async () => {
    const d = await db(desk);
    // the lead with the most conversation on their timeline
    const talk = {};
    for (const e of d.events) if (e.kind === 'talk') talk[e.lead] = (talk[e.lead] || 0) + 1;
    const id = Object.entries(talk).sort((a, b) => b[1] - a[1])[0][0];
    await act(desk, 'slLeadOpen', { id });
    await desk.waitForSelector('#slReach');
    await desk.waitForSelector('#slRead');
    const t = await desk.innerText('#slRead');
    assert.match(t, /How they read/);
    assert.match(t, /Never a score, and never Ember AI/);
    assert.doesNotMatch(t, /\d+ ?%|\/ ?100/);
    assert.ok(['warm', 'mixed', 'cool'].includes(await desk.getAttribute('#slRead', 'data-k')));
    await shot(desk, 'salesbeyond-read-1440');
  },
);

await step('Numbers: clients who stay, by source, a rate only from five at three months', async () => {
  await act(desk, 'slHome');
  await act(desk, 'slView', { v: 'report' });
  await desk.waitForSelector('#slStay');
  const t = await desk.innerText('#slStay');
  assert.match(t, /Clients who stay/);
  assert.match(t, /83% still coaching \(5 of 6\)/);
  assert.match(t, /40% still coaching \(2 of 5\)/);
  assert.match(t, /None at three months yet/);
  assert.match(await desk.innerText('#slStayLine'), /stay best: 5 of 6/);
  // a coach working alone is not offered setter or closer
  assert.equal(await desk.locator('#slStay [data-act="slbStayBy"]').count(), 0);
  await shot(desk, 'salesbeyond-stay-1440');
});

await step('win-back: a former client a while after they left, words to copy, put away with Undo', async () => {
  await act(desk, 'slView', { v: 'today' });
  await desk.waitForSelector('#slWin');
  const t = await desk.innerText('#slWin');
  assert.match(t, /Eve Walsh/);
  assert.doesNotMatch(t, /Fionn/, 'ten days after leaving is too soon');
  await desk.click('#slWin [data-key="f:f1"] [data-act="slbWinCopy"]');
  const words = await desk.evaluate(() => navigator.clipboard.readText());
  assert.match(words, /^Hi Eve, it's been a while!/);
  const before = (await db(desk)).leads.length;
  await desk.click('#slWin [data-key="f:f1"] [data-act="slbWinPut"]');
  await desk.waitForFunction(() => !document.querySelector('#slWin [data-key="f:f1"]'));
  await desk.click('#toasts [data-act="slbWinBack"]');
  await desk.waitForSelector('#slWin [data-key="f:f1"]');
  assert.equal((await db(desk)).leads.length, before, 'nothing was added or sent');
  await shot(desk, 'salesbeyond-win-1440');
});

await step("a setter's morning: their own list and reply time, no money, no former clients", async () => {
  const ph = await coachPage(br, s.url, { width: 390, init: seed({ ...world, role: 'setter' }) });
  watch(ph);
  await open(ph);
  await ph.waitForSelector('#slMorning');
  const t = await ph.innerText('#slMorning');
  assert.match(t, /Good (morning|afternoon|evening)/);
  assert.match(t, /(need|needs) you this morning|Nobody of yours is waiting on you/);
  assert.doesNotMatch(t, /€|£|\$/);
  assert.equal(await ph.locator('#slWin [data-key^="f:"]').count(), 0, 'former clients are the owner’s');
  const wide = await ph.evaluate(
    () =>
      [...document.querySelectorAll('#slPage *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
  );
  assert.equal(wide, 0);
  await shot(ph, 'salesbeyond-morning-390');
  await ph.close();
});

await step('no page errors', async () => {
  assert.deepEqual(errors, []);
});

await br.close();
s.stop();
for (const [k, n] of results) console.log(k, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - bad} of ${results.length} steps pass`);
process.exit(bad ? 1 : 0);
