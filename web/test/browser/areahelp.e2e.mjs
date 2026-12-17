// How each coach area is learnt and set up (08vz-areahelp.js), on Sales (and since round 2 on Coach Command,
// Clients and Marketing), with the stand-in for the server that
// the Sales tests use: the welcome card on a first visit and Got it, How this works bringing it back, Set up with
// its ring, a row opening the editor that was there before and ticking once it is saved, the tour from the
// welcome card, a setter with no Set up, and the phone at 390 and 320 in light and dark.
//   node web/test/browser/areahelp.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8829),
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
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false });
const open = async pg => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
  await settle(pg, 250);
};
const wide = pg =>
  pg.evaluate(
    () =>
      [...document.querySelectorAll('#slPage *, .sheet *')].filter(
        e => !e.closest('.sl-board, .sl-cols, .sl-strip, .sl-bar') && e.getBoundingClientRect().right > innerWidth + 1,
      ).length,
  );

const desk = await coachPage(br, s.url, { width: 1440, init: seed({ leads: [] }) });
await step(
  'a first visit to Sales opens with the welcome card, its flow, and the two buttons in the header',
  async () => {
    await open(desk);
    await desk.waitForSelector('#ahWel');
    const t = await desk.innerText('#ahWel');
    assert.match(t, /Welcome to Sales/);
    for (const w of ['Someone asks', 'You talk', 'A call', 'A yes', 'A client']) assert.match(t, new RegExp(w));
    assert.equal(await desk.locator('#ahHow').count(), 1);
    assert.equal(await desk.locator('#ahSetBtn').count(), 1);
    assert.match(await desk.getAttribute('#ahSetBtn', 'aria-label'), /0 of 4 done/);
    assert.equal(await desk.locator('#slStagesBtn, #slCallsEdBtn, #slOffersBtn').count(), 0);
    assert.equal(await desk.locator('#slEmptySet').count(), 1);
    await shot(desk, 'ah-sales-welcome-1440');
  },
);
await step('Set up lists what gets Sales working, what makes it yours and what it is connected to', async () => {
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#ahSetup');
  const t = await desk.innerText('#ahSetup');
  for (const w of [
    'Get it working',
    'Make it yours',
    'Connected to',
    'Your stages',
    'What you sell',
    'How people reach you',
    'Marketing',
    'Clients',
  ])
    assert.match(t, new RegExp(w, 'i'));
  assert.match(t, /0 of 4 to get it working/);
  await settle(desk, 500);
  await shot(desk, 'ah-sales-setup-1440');
});
await step('a row opens the editor that was there, and once an offer is saved its row and the ring tick', async () => {
  await desk.click('#ahR-offers');
  await desk.waitForSelector('#slxOff');
  await desk.click('#slxOffAdd');
  await desk.fill('#slxOff .slx-off.open [data-k="n"]', 'Twelve weeks');
  await desk.click('#slxOffSave');
  await desk.waitForFunction(() => !document.querySelector('#slxOff'));
  await settle(desk, 300);
  assert.match(await desk.getAttribute('#ahSetBtn', 'aria-label'), /1 of 4 done/);
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#ahR-offers.done');
  await act(desk, 'close');
});
await step('Got it puts the card away, and How this works brings it back', async () => {
  await desk.click('#ahGot');
  await desk.waitForFunction(() => !document.querySelector('#ahWel'));
  await desk.click('#ahHow');
  await desk.waitForSelector('#ahHowB');
  assert.match(await desk.innerText('#ahHowB'), /Show me round/);
  await settle(desk, 500);
  await shot(desk, 'ah-sales-how-1440');
  await desk.click('#ahHowAgain');
  await desk.waitForSelector('#ahWel');
});
await step('Show me round starts the Sales chapter on the sample pipeline', async () => {
  await desk.click('#ahTour');
  await desk.waitForSelector('#tuT');
  assert.match(await desk.innerText('.tu-card'), /Your sales pipeline/);
  await act(desk, 'tuClose');
  await settle(desk, 300);
  assert.equal(await desk.locator('#ahWel').count(), 0, 'starting the tour puts the card away');
  assert.deepEqual(desk.qaErrors, []);
});

/* round 2: Coach Command, Clients and Marketing have the same two buttons, card and sheet */
const AREAS = [
  ['home', 'command', 'Coach Command', ['Ember on your phone', 'Arrange your Command']],
  ['clients', 'clients', 'Clients', ['A consultation form', 'A weekly check-in', 'Invite your first client']],
  ['mkt', 'marketing', 'Marketing', ['Your page', 'Publish it', 'Put your link where you post']],
];
for (const [tab, a, name, rows] of AREAS)
  await step(`${name} has How this works and Set up in its header, and a Set up sheet of its own`, async () => {
    await act(desk, 'tab', { tab });
    await settle(desk, 400);
    assert.equal(await desk.locator('#ahHow').count(), 1);
    assert.equal(await desk.locator('#ahSetBtn').count(), 1);
    // Command's first visit offers the tour instead of a second card saying the same
    if (a !== 'command') assert.match(await desk.innerText('#ahWel'), new RegExp('Welcome to ' + name));
    await desk.click('#ahSetBtn');
    await desk.waitForSelector('#ahSetup');
    const t = await desk.innerText('#ahSetup');
    for (const w of ['Get it working', 'Make it yours', 'Connected to', ...rows]) assert.match(t, new RegExp(w, 'i'));
    await settle(desk, 400);
    await shot(desk, `ah-${a}-setup-1440`);
    await act(desk, 'close');
  });
await step('a Command row opens the editor that was there: Arrange', async () => {
  await act(desk, 'tab', { tab: 'home' });
  await settle(desk, 300);
  await desk.click('#ahSetBtn');
  await desk.click('#ahR-arrange');
  await desk.waitForSelector('#dhArr');
  await act(desk, 'close');
  assert.deepEqual(desk.qaErrors, []);
});

const seat = await coachPage(br, s.url, { width: 1280, init: seed({ leads: 'people', role: 'setter' }) });
await step('a setter has How this works and no Set up, which is the owner’s', async () => {
  await open(seat);
  assert.equal(await seat.locator('#ahSetBtn').count(), 0);
  assert.equal(await seat.locator('#ahHow').count(), 1);
  assert.equal(await seat.locator('#ahWelSet').count(), 0);
  assert.deepEqual(seat.qaErrors, []);
});

for (const [width, theme] of [
  [390, 'light'],
  [390, 'dark'],
  [320, 'dark'],
  [320, 'light'],
]) {
  const ph = await coachPage(br, s.url, { width, height: 844, theme, init: seed({ leads: [] }) });
  await step(`on a phone at ${width} in ${theme}: the header, the card and the Set up sheet fit`, async () => {
    await open(ph);
    await ph.waitForSelector('#ahWel');
    assert.equal(await wide(ph), 0);
    const r = await ph.evaluate(() => {
      const b = document.querySelector('#ahSetBtn').getBoundingClientRect(),
        a = document.querySelector('#slAddBtn').getBoundingClientRect();
      return { b: b.right, a: a.right, top: Math.abs(a.top - b.top) };
    });
    assert.ok(r.a <= width && r.b <= width && r.top < 4, 'the three buttons sit on one line');
    await shot(ph, `ah-sales-welcome-${width}-${theme}`);
    await ph.click('#ahSetBtn');
    await ph.waitForSelector('#ahSetup');
    await settle(ph, 500);
    assert.equal(await wide(ph), 0);
    await shot(ph, `ah-sales-setup-${width}-${theme}`);
    await act(ph, 'close');
    for (const [tab, a] of AREAS) {
      await act(ph, 'tab', { tab });
      await settle(ph, 400);
      const over = await ph.evaluate(
        () =>
          [...document.querySelectorAll('#ahHow, #ahSetBtn, #ahWel, #ahWel *')].filter(
            e => e.getBoundingClientRect().right > innerWidth + 1,
          ).length,
      );
      assert.equal(over, 0, a + ': the buttons and card fit');
      await shot(ph, `ah-${a}-${width}-${theme}`);
      await ph.click('#ahSetBtn');
      await ph.waitForSelector('#ahSetup');
      await settle(ph, 400);
      assert.equal(await wide(ph), 0, a + ': the sheet fits');
      await act(ph, 'close');
    }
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
