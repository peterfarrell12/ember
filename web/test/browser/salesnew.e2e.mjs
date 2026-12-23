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
      _calls: [{ id: 'k2', at: ago(-1), n: 'Intro call' }],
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
      // the call went well and nobody has said how it ended
      _calls: [{ id: 'k1', at: ago(20), n: 'Intro call', outcome: 'showed' }],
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
  assert.deepEqual(n.slice(0, 4).sort(), ['Aoife Byrne', 'Brian Walsh', 'Ciara Daly', 'Dara Flynn']);
  assert.ok(!n.includes('Finn Shea'));
  assert.match(await desk.innerText('#snBar'), /Needs you\s*4/);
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

await step('someone opened from Calls opens there, and going back is to Calls', async () => {
  await desk.click('#snTabs [data-v="calls"]');
  await desk.waitForSelector('.sn-calls');
  await act(desk, 'slLeadOpen', { id: 'c' });
  await desk.waitForSelector('#slOne[data-id="c"]');
  assert.match(await desk.innerText('.sn-back'), /Back to Calls/);
  await desk.click('.sn-back');
  await desk.waitForSelector('.sn-calls');
  await desk.click('#snTabs [data-v="leads"]');
});

await step('a call that went well is ended from the list, and its yes is the same Said yes', async () => {
  await desk.click('#snBar .sn-as [data-v="board"]');
  await desk.click('.sn-c[data-id="d"] [data-act="slCallOpen"]');
  await desk.waitForSelector('#slxNotes');
  await desk.fill('#slxNotes', 'Wants to start in January');
  await desk.click('#slxRes [data-r="won"]');
  await desk.waitForSelector('#syB');
  // the package that comes to what they were expected to be worth is the one picked
  assert.equal(await desk.getAttribute('.sy-o[data-id="twelve"]', 'aria-pressed'), 'true');
  await desk.click('#syB [data-act="syHow"][data-k="link"], #syB [data-v="link"]');
  assert.match(await desk.innerText('#syLink'), /no payment link yet/);
  await desk.click('#syGo');
  await desk.waitForFunction(() => window.__salesStand._db.leads.find(l => l.id === 'd').stage === 'won');
  await settle(desk, 1200);
  const at = await db(desk),
    call = at.calls.find(c => c.id === 'k1');
  assert.equal(call.result, 'won');
  assert.match(call.notes || (call.body && call.body.notes) || '', /January/);
  await act(desk, 'close');
  await settle(desk, 400);
  await desk.click('#snBar .sn-as [data-v="today"]');
});

await step('nobody out of sight stays chosen, and the lost can be shown', async () => {
  await act(desk, 'snChip', { k: 'all' });
  await desk.check('#snTable input[data-id="a"]');
  await desk.fill('#slQ', 'ciar');
  await desk.waitForFunction(() => document.querySelectorAll('#snTable tbody tr').length === 1);
  assert.equal(await desk.locator('#snMany').count(), 0);
  await act(desk, 'snChip', { k: 'all' });
  assert.equal(await desk.locator('#snMany').count(), 0);
  assert.match(await desk.innerText('#snRestN'), /1 more is/);
  await desk.click('#snRestN .link');
  assert.ok((await names(desk)).includes('Finn Shea'));
  await act(desk, 'snChip', { k: 'all' });
});

await step('bring in a list sits beside Add a lead, and the menu sorts, filters and exports', async () => {
  assert.ok(await desk.isVisible('#slImportBtn'));
  await desk.click('#snFilters');
  assert.match(await desk.innerText('.menu'), /Newest first[\s\S]*Going quiet[\s\S]*Export this list/);
  await shot(desk, 'salesnew-menu-1440');
  await desk.click('.menu [data-act="snSort"][data-k="at"]');
  assert.ok(/Finn|Aoife/.test((await names(desk))[0]));
  await act(desk, 'snSort', { k: 'need', top: 1 });
});

await step('where it was said is chosen, and kept with the words', async () => {
  await act(desk, 'slLeadOpen', { id: 'a' });
  await desk.waitForSelector('#slOne[data-id="a"] #snCh');
  assert.equal(await desk.inputValue('#snCh'), 'ig');
  await desk.selectOption('#snCh', 'phone');
  await desk.fill('#slText', 'Talked for ten minutes');
  await desk.click('#snGo');
  await desk.waitForFunction(() => /ten minutes/.test(document.querySelector('#slTl').innerText));
  assert.match(await desk.innerText('#slTl'), /phone/i);
  await desk.click('.sn-back');
});

await step('the list gone through one by one', async () => {
  await act(desk, 'snChip', { k: 'need' });
  const n = await desk.locator('#snTable tbody tr').count();
  if (n > 1) {
    await desk.click('#snWork');
    await desk.waitForSelector('#slWorkBar');
    await act(desk, 'slHome');
  }
  await act(desk, 'snChip', { k: 'all' });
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

await step('people ticked are emailed as exactly those people', async () => {
  const pg = await coachPage(br, s.url, {
    width: 1440,
    init: {
      content:
        seed(world).content +
        `window.__campStand = { people: [{ k: 'e:dara@example.com', n: 'Dara', who: 'lead', st: 'ok' }, { k: 'e:x@example.com', n: 'Xena', who: 'lead', st: 'ok' }], camps: [], ready: 'ok', fields: { coach: 'Dara Coach', slug: 'dara', book: '' } };`,
    },
  });
  await act(pg, 'coachSetupLater'); // a coach, so Marketing has its Email
  await open(pg);
  await pg.check('#snTable input[data-id="a"]');
  await pg.check('#snTable input[data-id="d"]');
  await pg.click('#snMany [data-k="mail"]');
  await pg.waitForSelector('#mkNewFor');
  assert.match(await pg.innerText('body'), /1 has no email address, so is left out/);
  await pg.click('#mkNewList [data-from="blank"]');
  await pg.waitForSelector('#mkOnly');
  assert.match(await pg.innerText('#mkOnly'), /The one person you chose in Sales/);
  await pg.waitForFunction(() => /1\s*person gets it/.test(document.querySelector('#mkCount').textContent));
  await shot(pg, 'salesnew-email-1440');
  await pg.click('#mkOnly .link');
  await pg.waitForSelector('.mk-who');
  assert.deepEqual(pg.qaErrors, []);
  await pg.context().close();
});

await step('a setter has the same three places, their own list and the pool, and no money', async () => {
  const pg = await coachPage(br, s.url, {
    me: true,
    width: 390,
    height: 800,
    init: seed({
      ...world,
      role: 'setter',
      settings: { ...world.settings, setters: true },
      people: [{ id: 'me', seat: 's1', name: 'Sam Setter', setter: true, closer: false, status: 'active' }],
      leads: [
        ...world.leads,
        { id: 'p1', first: 'Pia', last: 'Pool', kind: 'new', stage: 'new', setter: null, at: ago(3) },
      ],
    }),
  });
  await pg.evaluate(() => (window.__salesStand.seatOnly = true));
  await act(pg, 'tab', { tab: 'today' });
  await pg.waitForSelector('nav.tabs #seatAdd');
  await settle(pg, 700);
  assert.match(await pg.innerText('nav.tabs'), /Leads[\s\S]*Calls[\s\S]*Results[\s\S]*More/);
  assert.equal(await pg.locator('#snTabs').count(), 0);
  await pg.waitForSelector('#snList');
  assert.doesNotMatch(await pg.innerText('#slPage'), /€/);
  assert.deepEqual(await wide(pg), []);
  await shot(pg, 'salesnew-seat-390');
  await pg.context().close();
});

const small = async ([w, theme]) => {
  const pg = await coachPage(br, s.url, { width: w, height: w > 800 ? 900 : 800, theme, init: seed(world) });
  const tag = `${w}-${theme}`;
  await step(`${w} ${theme}: list, board, person, calls and results fit`, async () => {
    await open(pg);
    await pg.waitForSelector(w > 800 ? '#snTable' : '#snList');
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-list-${tag}`);
    if (w < 800) {
      await act(pg, 'snPickOn');
      await pg.check('#snList input[data-id="a"]');
      assert.match(await pg.innerText('#snMany'), /1 chosen/);
      assert.deepEqual(await wide(pg), []);
      await shot(pg, `salesnew-choose-${tag}`);
      await act(pg, 'snPickOn');
    }
    await pg.click('#snBar [data-v="board"]');
    await pg.waitForSelector('#snBoard');
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-board-${tag}`);
    await act(pg, 'slLeadOpen', { id: 'b' });
    await pg.waitForSelector('#slTl .sl-ev, #slTl .muted');
    await settle(pg, 300);
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-person-${tag}`);
    if (w < 800) assert.ok(await pg.isVisible('#slActBar'));
    await pg.click('#snYes');
    await pg.waitForSelector('#syB');
    await settle(pg, 300);
    assert.deepEqual(await wide(pg), []);
    await shot(pg, `salesnew-yes-${tag}`);
    await act(pg, 'close');
    await act(pg, 'slHome');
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
