// How each coach area is learnt and set up (08vz-areahelp.js), on Sales (and since round 2 on Coach Command,
// Clients and Marketing), with the stand-in for the server that
// the Sales tests use: the welcome card on a first visit and Got it, How this works bringing it back, Set up with
// its ring, a row opening the editor that was there before and ticking once it is saved, the tour from the
// welcome card, a setter with no Set up, and the phone at 390 and 320 in light and dark.
//   node web/test/browser/areahelp.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

// its Sales steps walk the older Sales, for as long as ?try=off goes back to it (the simpler one has a help button
// and a settings button, which salesnew.e2e.mjs presses)
process.env.EMBER_OLDER_SALES = '1';
process.env.EMBER_OLDER_MARKETING = '1';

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
    assert.match(await desk.getAttribute('#ahSetBtn', 'aria-label'), /1 of 3 done/);
    assert.equal(await desk.locator('#slStagesBtn, #slCallsEdBtn, #slOffersBtn').count(), 0);
    assert.equal(await desk.locator('#slEmptySet').count(), 1);
    await shot(desk, 'ah-sales-welcome-1440');
  },
);
await step('Set up lists what gets Sales working, what makes it yours and what it is connected to', async () => {
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#slSetup'); // Sales' own Setup page
  const t = await desk.innerText('#slSetup');
  for (const w of ['Get it working', 'Make it yours', 'Connected to', 'Your booking', 'Your packages', 'Stages'])
    assert.match(t, new RegExp(w, 'i'));
  await settle(desk, 500);
  await shot(desk, 'ah-sales-setup-1440');
});
await step('a row opens the editor that was there, and once an offer is saved its row and the ring tick', async () => {
  await desk.click('#slOffersBtn');
  await desk.waitForSelector('#slxOff');
  await desk.click('#slxOffAdd');
  await desk.fill('#slxOff .slx-off.open [data-k="n"]', 'Twelve weeks');
  await desk.click('#slxOffSave');
  await desk.waitForFunction(() => !document.querySelector('#slxOff'));
  await desk.waitForSelector('#slOffersBtn.did');
  await act(desk, 'slHome');
  await settle(desk, 300);
  assert.match(await desk.getAttribute('#ahSetBtn', 'aria-label'), /2 of 3 done/);
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#slOffersBtn.did');
  await act(desk, 'slHome');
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

/* round 3: Money, Ember AI and Team, with the stand-ins their own tests use */
const stands = {
  content: [
    fs.readFileSync(new URL('./askai-stand.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('./team-stand.js', import.meta.url), 'utf8'),
    'window.__termStand = { client_terms_mine: () => [], money_pays: () => [] };',
  ].join('\n;\n'),
};
const AREAS3 = [
  ['money', 'money', 'Finance', ['A fee and a term for each client', 'Log a payment']],
  ['ai', 'ai', 'Ember AI', ['How you write', 'Your business, in a few lines', 'Words you never use']],
  ['team', 'team', 'Team', ['Start your team', 'Invite a coach', 'A setter or closer']],
];
const d3 = await coachPage(br, s.url, { width: 1440, init: stands });
for (const [tab, a, name, rows] of AREAS3)
  await step(`${name} has How this works and Set up in its header, its welcome card and a Set up sheet`, async () => {
    await act(d3, 'tab', { tab });
    await settle(d3, 700);
    assert.equal(await d3.locator('#ahHow').count(), 1);
    assert.equal(await d3.locator('#ahSetBtn').count(), 1);
    assert.match(await d3.innerText('#ahWel'), new RegExp('Welcome to ' + name));
    await shot(d3, `ah-${a}-welcome-1440`);
    await d3.click('#ahSetBtn');
    await d3.waitForSelector('#ahSetup');
    await settle(d3, 400);
    const t = await d3.innerText('#ahSetup');
    // a part with nothing in it has no heading (Money's card payments only where they can be switched on)
    for (const w of ['Get it working', ...(a === 'money' ? [] : ['Make it yours']), 'Connected to', ...rows])
      assert.match(t, new RegExp(w, 'i'));
    if (a === 'money') assert.doesNotMatch(t, /Make it yours/);
    assert.doesNotMatch(t, /Claude|Anthropic/);
    await shot(d3, `ah-${a}-setup-1440`);
    await act(d3, 'close');
  });
for (const [tab, name] of [
  ['money', 'Finance'],
  ['ai', 'Ember AI'],
  ['team', 'Team'],
  ['mkt', 'Marketing'],
])
  await step(`${name}'s welcome card has Show me round, which starts its own chapter`, async () => {
    await act(d3, 'tab', { tab });
    await settle(d3, 500);
    await d3.click('#ahTour');
    await d3.waitForSelector('#tour .tu-card');
    await settle(d3, 500);
    assert.match(await d3.innerText('#tour .tu-ch'), new RegExp(name + ', [0-9]+ of'));
    await shot(d3, `ah-${tab}-tour-1440`);
    await d3.keyboard.press('Escape');
    await d3.waitForFunction(() => !document.querySelector('#tour'));
  });
await step('Money: a fee and a term asks whose, then opens the term sheet that was there', async () => {
  await act(d3, 'tab', { tab: 'money' });
  await settle(d3, 400);
  await d3.click('#ahSetBtn');
  await d3.click('#ahR-terms');
  await d3.waitForSelector('[data-act="trmEditWho"]');
  await d3.click('[data-act="trmEditWho"] >> nth=0');
  await d3.waitForSelector('#trmFee, [data-act="trmSave"], .sheet');
  await settle(d3, 300);
  await act(d3, 'close');
});
await step('Ember AI: how you write ticks once it is saved', async () => {
  await act(d3, 'tab', { tab: 'ai' });
  await settle(d3, 400);
  await d3.click('#ahSetBtn');
  await d3.click('#ahR-tone');
  await d3.fill('#toneT', 'Short, warm, no jargon');
  await d3.click('[data-act="coToneSave"]');
  await settle(d3, 300);
  await d3.click('#ahSetBtn');
  await d3.waitForSelector('#ahR-tone.done');
  await act(d3, 'close');
});
await step('Team: starting a team ticks its row, and Invite a coach then opens the invitation', async () => {
  await act(d3, 'tab', { tab: 'team' });
  await d3.waitForSelector('#tmMake');
  await d3.fill('#tmName', 'Test Coaching');
  await d3.fill('#tmMe', 'Ann');
  await d3.click('[data-act="tmMake"]');
  await settle(d3, 700);
  await d3.click('#ahSetBtn');
  await d3.waitForSelector('#ahR-make.done');
  await d3.click('#ahR-coach');
  await d3.waitForSelector('#tmInvN');
  await act(d3, 'close');
  assert.deepEqual(d3.qaErrors, []);
});
await d3.context().close();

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
  const ph = await coachPage(br, s.url, {
    width,
    height: 844,
    theme,
    init: { content: seed({ leads: [] }).content + '\n;\n' + stands.content },
  });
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
    await ph.waitForSelector('#slSetup');
    await settle(ph, 500);
    assert.equal(await wide(ph), 0);
    await shot(ph, `ah-sales-setup-${width}-${theme}`);
    await act(ph, 'close');
    for (const [tab, a] of [...AREAS, ...AREAS3]) {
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
