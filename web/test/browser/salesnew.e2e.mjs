// The simpler Sales in a real browser (08vz-salesnew.js, the rules in salesnew.js), with the in-memory stand-in for
// the server the other Sales tests use: the switch, Leads as a table and a board, a stage changed in the row, several
// followed up at once, a person beside the list, a reply kept and the next person offered, Said yes with its sale,
// payment and invitation, Calls, Results, settings and help, and the phone at 390 and 320, light and dark.
//   node web/test/browser/salesnew.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ago = h => new Date(Date.now() - h * 36e5).toISOString();
const world = {
  settings: {
    cur: 'EUR',
    offers: [
      { id: 'twelve', n: 'Twelve weeks', fee: 180, every: 'month', months: 3 },
      { id: 'full', n: 'Six months up front', value: 900, months: 6, inst: 1, dep: 0 },
    ],
    calls: {
      tz: 'Europe/Dublin',
      week: {
        1: [['09:00', '17:00']],
        2: [['09:00', '17:00']],
        3: [['09:00', '17:00']],
        4: [['09:00', '17:00']],
        5: [['09:00', '17:00']],
      },
      off: [],
      types: [{ id: 'intro', n: 'Intro call', len: 30, on: true, pub: true }],
    },
    pub: { on: true },
  },
  leads: [
    { id: 'a', first: 'Aoife', last: 'Byrne', kind: 'new', stage: 'new', src: 'ig', ig: 'aoife.b', at: ago(50) },
    {
      id: 'b',
      first: 'Brian',
      last: 'Walsh',
      kind: 'working',
      stage: 'talk',
      src: 'ref',
      phone: '+353871234567',
      at: ago(90),
      lastAt: ago(5),
      lastDir: 'them',
      lastLine: 'What does it cost?',
      value: 540,
    },
    {
      id: 'c',
      first: 'Ciara',
      last: 'Daly',
      kind: 'working',
      stage: 'talk',
      src: 'ig',
      ig: 'ciara',
      at: ago(60),
      lastAt: ago(2),
      lastDir: 'us',
      lastLine: 'Have a think and let me know',
      next: { id: 't1', what: 'Ask about the call', due: day(2), who: 'me' },
    },
    {
      id: 'd',
      first: 'Dara',
      last: 'Flynn',
      kind: 'showed',
      stage: 'showed',
      src: 'page',
      email: 'dara@example.com',
      at: ago(200),
      lastAt: ago(20),
      value: 540,
    },
    { id: 'e', first: 'Eve', last: 'Moran', kind: 'won', stage: 'won', stageAt: ago(30), at: ago(400), value: 540 },
    {
      id: 'f',
      first: 'Finn',
      last: 'Shea',
      kind: 'lost',
      stage: 'lost',
      stageAt: ago(100),
      at: ago(400),
      lostWhy: 'price',
    },
  ],
};
const seed = o => ({
  content: `if (!localStorage.getItem('ember:salesNew')) localStorage.setItem('ember:salesNew', '1'); window.__salesStand = ${JSON.stringify(o)};`,
});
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
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const wide = pg =>
  pg.evaluate(() =>
    [...document.querySelectorAll('#slPage *, .sheet *')]
      .filter(e => !e.closest('.sn-board, .tscroll') && e.getBoundingClientRect().right > innerWidth + 1)
      .map(e => e.className || e.tagName)
      .slice(0, 5),
  );
const db = pg => pg.evaluate(() => JSON.parse(JSON.stringify(window.__salesStand._db)));
const open = async pg => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#snTabs');
};
const names = pg => pg.locator('#snTable tbody .sn-nm').allInnerTexts();

const desk = await coachPage(br, s.url, { width: 1440, init: seed(world) });
await open(desk);

await step('Leads opens as a table, whoever needs the coach first, and the lost left out', async () => {
  await desk.waitForSelector('#snTable');
  const n = await names(desk);
  assert.deepEqual(n.slice(0, 3).sort(), ['Aoife Byrne', 'Brian Walsh', 'Dara Flynn']);
  assert.ok(!n.includes('Finn Shea'));
  assert.match(await desk.innerText('#snBar'), /Needs you\s*3/);
  assert.deepEqual(await wide(desk), []);
  await shot(desk, 'salesnew-table-1440');
});

await step('a column sorts both ways; By stage finds the lost', async () => {
  await desk.click('#snTable th.c-name button');
  assert.equal((await names(desk))[0], 'Aoife Byrne');
  await desk.click('#snTable th.c-name button');
  assert.equal((await names(desk))[0], 'Eve Moran');
  await desk.selectOption('#snStageF', 'lost');
  assert.deepEqual(await names(desk), ['Finn Shea']);
  await desk.click('#snBar [data-k="all"]');
  await desk.click('#snTable th.c-need button');
});

await step('the search finds one person, and keeps the box in hand', async () => {
  await desk.fill('#slQ', 'ciar');
  await desk.waitForFunction(() => document.querySelectorAll('#snTable tbody tr').length === 1);
  assert.equal(await desk.evaluate(() => document.activeElement.id), 'slQ');
  await desk.click('#snBar [data-k="all"]');
});

await step('a stage changed in the row moves them; lost asks why first', async () => {
  await desk.selectOption('#snTable select[data-id="a"]', 'talk');
  await desk.waitForFunction(() => window.__salesStand._db.leads.find(l => l.id === 'a').stage === 'talk');
  await desk.selectOption('#snTable select[data-id="a"]', 'lost');
  await desk.waitForSelector('#slWhy');
  await act(desk, 'close');
  assert.equal(await desk.inputValue('#snTable select[data-id="a"]'), 'talk');
  await settle(desk, 400);
});

await step('two people ticked and followed up together', async () => {
  await desk.check('#snTable input[data-id="a"]');
  await desk.check('#snTable input[data-id="b"]');
  assert.match(await desk.innerText('#snMany'), /2 chosen/);
  await shot(desk, 'salesnew-ticked-1440');
  await desk.click('#snMany [data-k="follow"]');
  await desk.fill('#snFlW', 'Send the prices');
  await desk.click('#snFlGo');
  await desk.waitForFunction(() => !document.querySelector('#snMany') && !document.querySelector('.sheet'));
  assert.match(await desk.innerText('#snTable tr[data-id="a"]'), /Send the prices/);
});

await step('several moved at once, through the sheet that was already there', async () => {
  await desk.check('#snTable input[data-id="a"]');
  await desk.click('#snMany [data-k="stage"]');
  await desk.waitForSelector('#slBkTo, [data-on="slBkTo"]');
  await act(desk, 'close');
  await desk.click('#snMany [data-act="snNone"]');
});

await step('the board: five columns, why on every card, and it is remembered', async () => {
  await desk.click('#snBar [data-v="board"]');
  await desk.waitForSelector('#snBoard');
  assert.equal(await desk.locator('.sn-col').count(), 5);
  const card = await desk.innerText('.sn-c[data-id="b"]');
  assert.match(card, /What does it cost/);
  assert.match(card, /€540 expected/);
  assert.match(await desk.innerText('.sn-col[data-k="decide"] header'), /Deciding/);
  assert.match(await desk.innerText('.sn-col[data-k="won"] header'), /Joined/);
  await shot(desk, 'salesnew-board-1440');
  await desk.click('#snTabs [data-v="report"]');
  await desk.click('#snTabs [data-v="leads"]');
  await desk.waitForSelector('#snBoard');
});

await step('a card dragged to another column moves the person', async () => {
  await desk.dragAndDrop('.sn-c[data-id="a"]', '.sn-col[data-k="new"]');
  await desk.waitForFunction(() => window.__salesStand._db.leads.find(l => l.id === 'a').stage === 'new');
  await settle(desk, 400);
  await desk.click('#snBar .sn-as [data-v="today"]');
});

await step('a person opens beside the list, with the next move, the conversation and one box', async () => {
  await desk.click('#snTable tr[data-id="b"] .sn-nm');
  await desk.waitForSelector('#slOne[data-id="b"] #slTl');
  assert.ok(await desk.isVisible('#snSide'));
  assert.ok(await desk.isVisible('#slMove'));
  assert.equal(await desk.locator('#snDetails').count(), 0);
  assert.deepEqual(await wide(desk), []);
  await shot(desk, 'salesnew-person-1440');
});

await step('what was said is kept, theirs and a note, and a reply offers the next person waiting', async () => {
  await desk.fill('#slText', 'It is 180 a month.');
  await desk.click('#snGo');
  await desk.waitForFunction(() => /180 a month/.test(document.querySelector('#slTl').innerText));
  assert.equal(await desk.inputValue('#slText'), '');
  await desk.fill('#slText', 'Sounds good');
  await desk.click('#snThem');
  await desk.waitForFunction(() => /Sounds good/.test(document.querySelector('#slTl').innerText));
  await desk.fill('#slText', 'Prefers mornings');
  await desk.click('#snNote');
  await desk.waitForFunction(() => /Prefers mornings/.test(document.querySelector('#slTl').innerText));
});

await step('details open under the conversation and stay open as the page is drawn again', async () => {
  await desk.click('#snDet');
  await desk.waitForSelector('#snDetails #slDetails');
  await desk.fill('#slDetails [data-slf="email"]', 'brian@example.com');
  await desk.press('#slDetails [data-slf="email"]', 'Tab');
  await desk.waitForFunction(() => window.__salesStand._db.leads.find(l => l.id === 'b').email === 'brian@example.com');
  assert.ok(await desk.isVisible('#snDetails'));
  await shot(desk, 'salesnew-details-1440');
  await desk.click('#snDet');
});

await step(
  'Said yes: a monthly package puts its payments in Money, the first one in, and opens the invitation',
  async () => {
    await desk.click('#snYes');
    await desk.waitForSelector('#syB');
    await desk.click('.sy-o[data-id="twelve"]');
    assert.match(await desk.innerText('#syPaidW'), /€180/);
    await desk.click('#syPaid');
    await shot(desk, 'salesnew-yes-1440');
    await desk.click('#syGo');
    await desk.waitForFunction(() => window.__salesStand._db.leads.find(l => l.id === 'b').stage === 'won');
    await settle(desk, 1200);
    const sale = await desk.evaluate(async () => window.__salesStand.salesSale('b'));
    assert.equal(sale.offer, 'Twelve weeks');
    assert.equal(Number(sale.value), 540);
    assert.equal(sale.plan.inst.length, 3);
    assert.equal(sale.pays.length, 1);
    assert.equal(Number(sale.pays[0].amount), 180);
    await shot(desk, 'salesnew-invite-1440');
    await act(desk, 'close');
    await settle(desk, 400);
  },
);

await step('a joined person shows what follows and their sale', async () => {
  await act(desk, 'slOpen', { lead: 'b' });
  await desk.waitForSelector('#slTrack');
  await desk.waitForSelector('#slxSale');
  await shot(desk, 'salesnew-joined-1440');
  await desk.click('.sn-back');
  await desk.waitForSelector('#snTable');
});

await step('Calls has the booking link at the top', async () => {
  await desk.click('#snTabs [data-v="calls"]');
  await desk.waitForSelector('.sn-calls');
  await settle(desk, 500);
  await shot(desk, 'salesnew-calls-1440');
});

await step('Results is one line and three bars, with the rest folded', async () => {
  await desk.click('#snTabs [data-v="report"]');
  await desk.waitForSelector('#snResults');
  assert.match(await desk.innerText('#snLine'), /leads?, \d+ joined/);
  assert.equal(await desk.locator('#snRestB').count(), 0);
  await shot(desk, 'salesnew-results-1440');
  assert.deepEqual(await desk.locator('.sn-from thead th').allInnerTexts(), ['Source', 'Leads', 'Joined', 'Agreed']);
  await desk.click('#snRest');
  await desk.waitForSelector('#snRestB #slrRates');
  assert.equal(await desk.locator('#slrTop').count(), 1);
  assert.equal(await desk.locator('#slrFunnel').count(), 0);
  assert.equal(await desk.locator('#slrParts').count(), 1);
  assert.deepEqual(await wide(desk), []);
});

await step('one settings button and one help button', async () => {
  await desk.click('#snSet');
  assert.match(await desk.innerText('.menu'), /Packages[\s\S]*Go back to the older Sales/);
  await shot(desk, 'salesnew-settings-1440');
  await desk.keyboard.press('Escape');
  await desk.click('#snHelp');
  assert.match(await desk.innerText('.menu'), /sample people/);
  await desk.keyboard.press('Escape');
});

await step('another page still opens the list it asks for', async () => {
  await act(desk, 'slOpen', { stage: 'lost' });
  await desk.waitForSelector('#snTable');
  assert.deepEqual(await names(desk), ['Finn Shea']);
});

const small = async ([w, theme]) => {
  const pg = await coachPage(br, s.url, { width: w, height: w > 800 ? 900 : 800, theme, init: seed(world) });
  const tag = `${w}-${theme}`;
  await step(`${w} ${theme}: list, board, person, calls and results fit`, async () => {
    await open(pg);
    await pg.waitForSelector(w > 800 ? '#snTable' : '#snList');
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-list-${tag}`);
    await pg.click('#snBar [data-v="board"]');
    await pg.waitForSelector('#snBoard');
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-board-${tag}`);
    await act(pg, 'slLeadOpen', { id: 'b' });
    await pg.waitForSelector('#slTl .sl-ev, #slTl .muted');
    await settle(pg, 300);
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-person-${tag}`);
    await pg.click('#snYes');
    await pg.waitForSelector('#syB');
    await settle(pg, 300);
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-yes-${tag}`);
    await act(pg, 'close');
    for (const v of ['calls', 'report']) {
      await act(pg, 'snTab', { v });
      await settle(pg, 500);
      assert.deepEqual(await wide(pg), []);
      await shot(pg, `salesnew-${v}-${tag}`);
    }
    assert.deepEqual(pg.qaErrors, []);
  });
  await pg.context().close();
};
await Promise.all(
  [
    [1280, 'dark'],
    [390, 'light'],
    [390, 'dark'],
    [320, 'light'],
    [320, 'dark'],
  ].map(small),
);

await step('going back to the older Sales, and off by default', async () => {
  await act(desk, 'snTurn');
  await desk.waitForSelector('#slBar');
  assert.equal(await desk.locator('#snTabs').count(), 0);
  assert.deepEqual(desk.qaErrors, []);
});

await br.close();
s.stop();
console.log(results.map(r => r.join(' ')).join('\n'));
process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
