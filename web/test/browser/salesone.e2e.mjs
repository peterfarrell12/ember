// Sales, rebuilt (round 1) in a real browser (08vz-salesone.js, the lead page in 08vz-saleslead.js, the frame in
// 08vz-sales.js), with the in-memory stand-in for the server (salesLocal in sales.js): someone added in one line,
// a lead's page with where they are, the next move, one conversation and At a glance; J and K; Work my list from
// Today to its end; the three views with the pipeline's own switch; one Setup page whose rows open the editors;
// call prep; and the phone at 390 and 320, light and dark, with the bar at the foot of a lead's page.
// The rules are tested in salesone.test.mjs and supabase/tests/sales-quick.sql.
//   node web/test/browser/salesone.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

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
const wide = pg =>
  pg.evaluate(
    () =>
      [...document.querySelectorAll('#slPage *, #slOne *, .sheet *')].filter(
        e => !e.closest('.sl-board, .sl-cols, .sl-strip') && e.getBoundingClientRect().right > innerWidth + 1,
      ).length,
  );
const db = pg => pg.evaluate(() => JSON.parse(JSON.stringify(window.__salesStand._db)));
const lead = async (pg, first) => (await db(pg)).leads.find(l => l.first === first);
const open = async pg => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
};

const desk = await coachPage(br, s.url, { width: 1440, init: seed({ leads: 'people' }) });
await open(desk);

await step('three views: Today, the pipeline with Board, List and Calls under it, and Numbers', async () => {
  const views = await desk.locator('#slBar [data-act="slView"]').allInnerTexts();
  assert.deepEqual(
    views.map(v => v.trim()),
    ['Today', 'Pipeline', 'Numbers'],
  );
  await act(desk, 'slView', { v: 'board' });
  await desk.waitForSelector('#slSub');
  await desk.click('#slSub [data-v="list"]');
  await desk.waitForSelector('#slList');
  await act(desk, 'slView', { v: 'today' });
  await desk.waitForSelector('#slToday');
  // the pipeline remembers which of its three it was on
  await desk.click('#slBar [data-act="slView"]:has-text("Pipeline")');
  await desk.waitForSelector('#slList');
  await act(desk, 'slView', { v: 'today' });
  await shot(desk, 'salesone-today-1440');
});

await step('someone added in one line: read into fields, checked, added and opened', async () => {
  await desk.click('#slAddBtn');
  await desk.waitForSelector('#slQa');
  await desk.fill('#slQa', 'Saoirse Quinlan @saoirse.lifts 087 765 4321 wants a plan for the marathon, saw my reel');
  await desk.waitForFunction(() => !document.querySelector('#slQaGo').disabled);
  const chips = await desk.innerText('#slQaChips');
  for (const w of ['Saoirse', 'Quinlan', 'saoirse.lifts', '087 765 4321']) assert.ok(chips.includes(w), w);
  assert.match(await desk.innerText('#slQaGo'), /Add Saoirse/);
  assert.equal(await wide(desk), 0);
  await shot(desk, 'salesone-quick-1440');
  await desk.click('#slQaGo');
  await desk.waitForSelector('#slOne');
  const l = await lead(desk, 'Saoirse');
  assert.equal(l.ig, 'saoirse.lifts');
  assert.equal(l.src, 'post');
  assert.match(await desk.innerText('#slTl'), /marathon/);
});

await step('a lead’s page: where they are, the next move, one conversation and At a glance', async () => {
  await act(desk, 'slLeadOpen', { id: (await lead(desk, 'Saoirse')).id });
  await desk.waitForSelector('#slJourney');
  assert.equal(await desk.locator('#slJourney [aria-current="step"]').count(), 1);
  assert.match(await desk.innerText('#slMoveHead'), /Reply to Saoirse/);
  assert.match(await desk.innerText('#slReach'), /At a glance/);
  assert.ok((await desk.locator('#slTl .sl-ev').count()) >= 1);
  // the conversation reads down: its last line is the newest
  await act(desk, 'slLeadOpen', { id: (await lead(desk, 'Tom')).id });
  await desk.waitForSelector('#slTl .sl-say');
  const order = await desk.evaluate(() =>
    [...document.querySelectorAll('#slTl .sl-ev')].map(e => e.getBoundingClientRect().top),
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  assert.equal(await desk.locator('#slActBar').count(), 0, 'the phone’s bar is not on a computer');
  assert.equal(await wide(desk), 0);
  await shot(desk, 'salesone-lead-1440');
  assert.deepEqual(desk.qaErrors, []);
});

await step('a stage ahead on the journey moves them, asking what it needs', async () => {
  const id = (await lead(desk, 'Saoirse')).id;
  await act(desk, 'slLeadOpen', { id });
  await desk.waitForSelector('#slJourney');
  await desk.click('#slJourney button.sl-jr-s.k-working');
  await settle(desk, 400);
  assert.equal((await lead(desk, 'Saoirse')).kind, 'working');
  await desk.waitForSelector('#slJourney .sl-jr-s.now.k-working');
});

await step('J and K go to the next and last person; typing in a box does not', async () => {
  await act(desk, 'slView', { v: 'list' });
  await act(desk, 'slLeadOpen', { id: (await lead(desk, 'Saoirse')).id });
  await desk.waitForSelector('#slStep');
  const first = await desk.innerText('#slOneName');
  await desk.keyboard.press('j');
  await desk.waitForFunction(f => document.querySelector('#slOneName').innerText !== f, first);
  await desk.keyboard.press('k');
  await desk.waitForFunction(f => document.querySelector('#slOneName').innerText === f, first);
  await desk.focus('#slText');
  await desk.keyboard.type('j');
  await settle(desk, 200);
  assert.equal(await desk.innerText('#slOneName'), first);
  await desk.fill('#slText', '');
});

await step('Work my list: from Today, one person after another, to its end', async () => {
  await act(desk, 'close');
  await act(desk, 'slHome');
  await act(desk, 'slView', { v: 'today' });
  await desk.waitForSelector('#slWorkGo');
  await desk.click('#slWorkGo');
  await desk.waitForSelector('#slWorkBar');
  const n = Number((await desk.innerText('#slWorkBar')).match(/of (\d+)/)[1]);
  assert.ok(n >= 2);
  await shot(desk, 'salesone-work-1440');
  for (let i = 1; i < n; i++) {
    await desk.click('#slWorkNext');
    await desk.waitForFunction(
      k => (document.querySelector('#slWorkBar') || {}).innerText?.includes(k + ' of'),
      String(i + 1),
    );
  }
  await desk.click('#slWorkNext');
  await desk.waitForSelector('#slToday');
  assert.equal(await desk.locator('#slWorkBar').count(), 0);
});

await step('one Setup page: rows ticked from what is saved, each opening its editor', async () => {
  await act(desk, 'slHome');
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#slSetup');
  assert.match(await desk.innerText('#slSetup'), /Get it working/);
  assert.match(await desk.innerText('#slSetup'), /Make it yours/);
  assert.equal(await wide(desk), 0);
  await shot(desk, 'salesone-setup-1440');
  await desk.click('#slOffersBtn');
  await desk.waitForSelector('#slxOff');
  await act(desk, 'close');
  await desk.click('#slStagesBtn');
  await desk.waitForSelector('#slEd');
  await act(desk, 'close');
  await act(desk, 'slHome');
  await desk.waitForSelector('#slToday');
});

await step('booking in one step, then call prep: what they told you and what to ask back, nothing sent', async () => {
  const l = await lead(desk, 'Tom');
  const c = await desk.evaluate(async id => {
    const api = window.__salesStand;
    const all = ['1', '2', '3', '4', '5', '6', '0'];
    const r = await api.salesCallTypeQuick(
      20,
      Object.fromEntries(all.map(d => [d, [['00:00', '23:59']]])),
      'First chat',
      null,
      'Europe/Dublin',
    );
    const when = new Date(Math.ceil((Date.now() + 3 * 36e5) / 9e5) * 9e5).toISOString();
    const call = await api.salesCallBook(id, { type: r.type_id, at: when });
    return { r, id: call.id };
  }, l.id);
  assert.equal(c.r.type_id, 'quick');
  assert.equal(c.r.type.mins, 20);
  // read the workspace again, as the page does when it next loads
  await act(desk, 'slSampleOff');
  await settle(desk, 400);
  await act(desk, 'slLeadOpen', { id: l.id });
  await desk.waitForSelector('#slMove');
  assert.match(await desk.innerText('#slMoveHead'), /Get ready for the First chat/);
  await desk.click('#slMove [data-act="slPrep"]');
  await desk.waitForSelector('#slPrep');
  assert.match(await desk.innerText('#slPrep'), /If something gets in the way/i);
  assert.match(await desk.innerText('#slPrep'), /Nothing here is sent/);
  assert.equal(await wide(desk), 0);
  await shot(desk, 'salesone-prep-1440');
  await act(desk, 'close');
});

for (const [w, theme] of [
  [390, 'dark'],
  [320, 'light'],
]) {
  const ph = await coachPage(br, s.url, { width: w, height: 844, theme, init: seed({ leads: 'people' }) });
  await step(
    `a phone at ${w} (${theme}): quick add, a lead’s page with its bar, Work my list and Setup fit`,
    async () => {
      await open(ph);
      await ph.waitForSelector('#slToday');
      assert.equal(await wide(ph), 0);
      await shot(ph, `salesone-today-${w}-${theme}`);
      await ph.click('#slAddBtn');
      await ph.waitForSelector('#slQa');
      await ph.fill('#slQa', 'Niall @niall.runs from my story');
      await ph.waitForFunction(() => !document.querySelector('#slQaGo').disabled);
      assert.equal(await wide(ph), 0);
      await shot(ph, `salesone-quick-${w}-${theme}`);
      await act(ph, 'close');
      await act(ph, 'slLeadOpen', { id: (await lead(ph, 'Tom')).id });
      await ph.waitForSelector('#slActBar');
      assert.deepEqual(
        (await ph.locator('#slActBar > *').allInnerTexts()).map(t => t.trim()),
        ['Reply', 'Call', 'Log', 'Move'],
      );
      assert.equal(await wide(ph), 0);
      await shot(ph, `salesone-lead-${w}-${theme}`);
      await ph.click('#slActBar [data-act="slFocusLog"]');
      await settle(ph, 300);
      assert.equal(await ph.evaluate(() => document.activeElement && document.activeElement.id), 'slText');
      await act(ph, 'slHome');
      await ph.waitForSelector('#slWorkGo');
      await ph.click('#slWorkGo');
      await ph.waitForSelector('#slWorkBar');
      assert.equal(await wide(ph), 0);
      await ph.click('#slWorkBar [data-act="slWorkStop"]');
      await ph.waitForSelector('#slToday');
      await act(ph, 'slSetup');
      await ph.waitForSelector('#slSetup');
      assert.equal(await wide(ph), 0);
      await shot(ph, `salesone-setup-${w}-${theme}`);
      assert.deepEqual(ph.qaErrors, []);
    },
  );
  await ph.context().close();
}

await step('a computer at 1280 in the dark: a lead’s page in two columns, nothing off the side', async () => {
  const pc = await coachPage(br, s.url, { width: 1280, theme: 'dark', init: seed({ leads: 'people' }) });
  await open(pc);
  await act(pc, 'slLeadOpen', { id: (await lead(pc, 'Tom')).id });
  await pc.waitForSelector('#slMove');
  assert.equal(await wide(pc), 0);
  await shot(pc, 'salesone-lead-1280-dark');
  assert.deepEqual(pc.qaErrors, []);
  await pc.context().close();
});

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
