// Sales round 4 in a real browser, with the stand-in for the server the Sales tests use: the report (the
// funnel, three rates said honestly, money marked Typed in and Expected, where people came from, a source
// opening the list, another period), what someone in a seat is shown, and the phone at 390 and 320 in the
// dark; and Ember AI on a press, with a stand-in for it. The plain rules are in salesreport.test.mjs and the database's own figures in supabase/tests/sales.sql.
//   node web/test/browser/salesround4.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, mePage, act, settle } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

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
  assert.equal(await pg.locator('#slrParts thead th').count(), 7); // the six counts and the time to a first reply; no money columns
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

// the test's own way in waits for the everyday bar, so the seat is switched on once the page is up
const seatPage = async o => {
  const pg = await mePage(br, s.url, o);
  await pg.evaluate(() => (window.__salesStand.seatOnly = true));
  await act(pg, 'tab', { tab: 'today' });
  return pg;
};
// a setter who does not coach: Sales is where they open, with a bar of their own and the pool to take from
const team = [{ id: 'me', seat: 's1', name: 'Sam Setter', setter: true, closer: false, status: 'active' }];
const seatWorld = () =>
  world({
    role: 'setter',
    people: team,
    leads: [
      lead('p1', 'Paula', 'ig', 'new', { firstTouch: null, setter: null }),
      lead('p2', 'Quinn', 'ref', 'working', { setter: null }),
      lead('m1', 'Mine', 'ig', 'working', { setter: 'me' }),
    ],
  });
{
  const ph = await seatPage({ width: 390, height: 780, init: seed(seatWorld()) });
  await step('a setter who does not coach opens in Sales, with Today, Leads, Add, Calls and More', async () => {
    await ph.waitForSelector('#slPage');
    const bar = await ph.$$eval('nav.tabs .tab', l => l.map(b => b.textContent.replace(/\d+/g, '').trim()));
    assert.deepEqual(bar, ['Today', 'Leads', 'Calls', 'More']);
    assert.equal(await ph.locator('nav.tabs #seatAdd').count(), 1);
    assert.equal(await ph.getAttribute('nav.tabs [data-tab="sl-today"]', 'aria-current'), 'page');
    assert.equal(await ph.getAttribute('#chipMode', 'role'), 'switch');
    assert.match(await ph.innerText('#chipMode'), /Sales\s*Me/);
    assert.doesNotMatch(await ph.innerText('#slPage'), /€|Invite as a client|Stages and settings/);
    await shot(ph, 'seat-today-390');
  });
  await step('the pool: people nobody has taken, and Take makes one theirs', async () => {
    await ph.waitForSelector('#slPool');
    assert.equal(await ph.locator('#slPool .seat-pool-r').count(), 2);
    await ph.click('#slPool .seat-pool-r[data-lead="p1"] [data-act="slTake"]');
    await ph.waitForFunction(() => document.querySelectorAll('#slPool .seat-pool-r').length === 1);
    const mine = await ph.evaluate(() =>
      window.__salesStand.salesLeads('me').then(l => l.find(x => x.id === 'p1').setter),
    );
    assert.equal(mine, 'me');
  });
  await step('the bar moves between the pipeline, calls and More, and More leads to their own Ember', async () => {
    await ph.click('nav.tabs [data-tab="sl-board"]');
    await ph.waitForSelector('#slBoard');
    assert.equal(await ph.getAttribute('nav.tabs [data-tab="sl-board"]', 'aria-current'), 'page');
    await ph.click('nav.tabs [data-tab="sl-calls"]');
    await settle(ph, 200);
    assert.equal(await ph.getAttribute('nav.tabs [data-tab="sl-calls"]', 'aria-current'), 'page');
    await ph.click('nav.tabs [data-tab="sl-more"]');
    await ph.waitForSelector('#seatMore');
    assert.match(await ph.innerText('#seatWho'), /as a setter.*never its clients/);
    assert.equal(await overflow(ph, '#seatMore *'), 0);
    await shot(ph, 'seat-more-390');
    await ph.click('#seatMore [data-act="slSeatToggle"]');
    await ph.waitForSelector('nav.tabs [data-tab="today"]');
    assert.equal(await ph.locator('#slPage, #seatMore').count(), 0);
    assert.equal(await ph.locator('nav.tabs [data-tab="hub"]').count(), 1);
    await ph.click('#chipMode');
    await ph.waitForSelector('#slPage');
    assert.deepEqual(ph.qaErrors, []);
  });
  await ph.context().close();
  const pc = await seatPage({ width: 1280, init: seed(seatWorld()) });
  await step('on a computer a seat has a short side bar of Sales and nothing of a coach’s', async () => {
    await pc.waitForSelector('#slPage');
    const items = await pc.$$eval('nav.tabs .sb-i', l => l.map(b => b.textContent.replace(/\d+/g, '').trim()));
    assert.deepEqual(items, ['Today', 'Pipeline', 'Leads', 'Calls', 'Report', 'More', 'Settings']);
    assert.equal(await pc.locator('#seatSwitch').count(), 1);
    await pc.click('nav.tabs .sb-i[data-v="board"]');
    await pc.waitForSelector('#slBoard');
    await pc.click('nav.tabs .sb-i[data-v="list"]');
    await pc.click('#slList tr[data-lead="p2"]');
    await pc.waitForSelector('#slTakeBtn');
    await shot(pc, 'seat-lead-1280');
    assert.equal(await pc.locator('#slEnd [data-act="slInvite"]').count(), 0);
    assert.equal(await pc.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    assert.deepEqual(pc.qaErrors, []);
  });
  await pc.context().close();
}

/* ---------- Ember AI on a press: a stand-in answers, and what it was sent is kept to look at ---------- */
{
  const aiStand = () => {
    const use = window.claude.use;
    window.claude.use = async n => {
      const cap = await use(n);
      if (n !== 'sample' || !cap) return cap;
      const json = cap.json;
      cap.json = async (input, o) => {
        if (typeof input !== 'string' || !/sells fitness coaching/.test(input)) return json(input, o);
        window.__slAiSent = (window.__slAiSent || []).concat([input]);
        await new Promise(r => setTimeout(r, 80));
        if (/sales call between/.test(input))
          return {
            notes: ['Wants to run a 10k by May', 'Ring 087 123 4567 on Friday'],
            objections: ['price', 'nonsense'],
          };
        if (/catch up on one person/.test(input))
          return { lines: ['Wants to get strong again.', 'Went quiet after the price.'], next: 'Ring her on Friday.' };
        return {
          replies: [
            { label: 'Ask what matters', text: 'Hi Maeve, what would you most like to change by spring?' },
            { label: 'A promise', text: 'Hi Maeve, I guarantee you will lose a stone.' },
            { label: 'Offer a call', text: 'Hi Maeve, would a short call on Thursday suit?' },
          ],
        };
      };
      return cap;
    };
  };
  const talk = (n, t) => ({ kind: 'talk', at: ago(30 - n), body: { t, ch: 'wa', dir: n % 2 ? 'them' : 'us' } });
  const aiWorld = (more = {}) => ({
    settings: { cur: 'EUR' },
    leads: [
      lead('m', 'Maeve', 'ig', 'working', {
        last: 'Quinn',
        email: 'maeve.quinn@example.com',
        phone: '+353871234567',
        value: 1500,
        _events: [
          { kind: 'created', at: ago(31), body: { how: 'hand', src: 'ig' } },
          talk(1, 'I want to get strong again'),
          talk(2, 'What has stopped you before?'),
          talk(3, 'Time, mostly. Mail me at maeve.quinn@example.com'),
          talk(4, 'Would three sessions a week work?'),
          talk(5, 'Yes. What does it cost?'),
          talk(6, 'It is 1500 for twelve weeks.'),
          { kind: 'note', at: ago(20), body: { t: 'Maeve Quinn went quiet after the price. Ring 087 123 4567.' } },
        ],
        _calls: [{ id: 'c-m', at: ago(2), bookedAt: ago(9), outcome: 'showed' }],
      }),
      lead('n', 'Niall', 'ref', 'new', { firstTouch: null }),
    ],
    ...more,
  });
  const aiPage = async (o, feats) => {
    const pg = await coachPage(br, s.url, {
      ...o,
      init: {
        content:
          `(${aiStand})();window.__salesStand = ${JSON.stringify(aiWorld())};` +
          (feats ? `localStorage.setItem('ember:features', ${JSON.stringify(JSON.stringify(feats))});` : ''),
      },
    });
    return pg;
  };
  const yes = async pg => {
    // asked once before Ember AI is first used, and once more before the first task that reads business data
    for (const sel of ['[data-act="aiYes"]', '#aiBizYes']) {
      await settle(pg, 250);
      const b = pg.locator(sel);
      if (await b.count()) await b.click();
    }
  };
  const sent = pg => pg.evaluate(() => window.__slAiSent || []);

  const pg = await aiPage({ width: 390, height: 844 }, { salesTranscript: false });
  await step(
    'reply drafts: three asked for on a press, a promise left out, and nothing that reaches her sent',
    async () => {
      await open(pg, 'list');
      await act(pg, 'slLeadOpen', { id: 'm' });
      await pg.waitForSelector('#slAiBtn');
      assert.equal((await sent(pg)).length, 0, 'nothing is asked before the press');
      await pg.click('#slAiBtn');
      await pg.fill('#slAiAsk', 'get her back, her mail is maeve.quinn@example.com');
      await pg.click('#slAiGo');
      await yes(pg);
      await pg.waitForSelector('#slAiList .sl-ai');
      assert.equal(await pg.locator('#slAiList .sl-ai').count(), 2);
      assert.doesNotMatch(await pg.locator('#slAiList').innerText(), /guarantee/);
      assert.match(await pg.locator('#slAi').innerText(), /A draft that promised a result was left out/);
      assert.match(await pg.locator('#slAi').innerText(), /Nothing is sent/);
      const p = (await sent(pg))[0];
      assert.match(p, /Their first name: Maeve\./);
      assert.match(p, /I want to get strong again/);
      assert.doesNotMatch(p, /Quinn|example\.com|353871234567|087 123|€|1500 EUR/);
      assert.equal(await overflow(pg, '#slAi *'), 0);
      await shot(pg, 'ai-replies-390');
      await pg.click('#slAiList [data-act="slAiCopy"]');
      assert.deepEqual(pg.qaErrors, []);
    },
  );
  await step('a long timeline is summed up on a press, shown once and put away', async () => {
    await act(pg, 'close');
    await settle(pg, 150);
    await pg.click('#slAiSumBtn');
    await yes(pg);
    await pg.waitForSelector('#slAiSum');
    assert.match(await pg.locator('#slAiSum').innerText(), /Went quiet after the price/);
    assert.match(await pg.locator('#slAiSum').innerText(), /Next: Ring her on Friday/);
    assert.match(await pg.locator('#slAiSum').innerText(), /It is not kept/);
    await shot(pg, 'ai-summary-390');
    await pg.click('#slAiSum [data-act="slAiSumX"]');
    assert.equal(await pg.locator('#slAiSum').count(), 0);
    // a short timeline is not offered one, and the sample pipeline never is
    await act(pg, 'slLeadOpen', { id: 'n' });
    await settle(pg, 200);
    assert.equal(await pg.locator('#slAiSumBtn').count(), 0);
    assert.equal(await pg.locator('#slAiBtn').count(), 1);
    assert.deepEqual(pg.qaErrors, []);
  });
  await step('notes from a transcript are not offered while the switch is off', async () => {
    await act(pg, 'slCallOpen', { id: 'c-m' });
    await pg.waitForSelector('#slxNotes');
    assert.equal(await pg.locator('#slAiTrBtn').count(), 0);
  });
  await pg.context().close();

  const on = await aiPage({ width: 1280 }, { salesTranscript: true });
  await step(
    'with the switch on: a tick first, the notes drafted, a number taken out, and only what is added is kept',
    async () => {
      await open(on, 'calls');
      await act(on, 'slCallOpen', { id: 'c-m' });
      await on.waitForSelector('#slAiTrBtn');
      await on.click('#slAiTrBtn');
      await on.fill('#slAiTrT', 'Coach: thanks for making time. Maeve: no bother. '.repeat(12));
      assert.equal(await on.isChecked('#slAiTrOk'), false, 'nothing is ticked for them');
      await on.click('#slAiTrGo');
      await settle(on, 200);
      assert.equal((await sent(on)).length, 0, 'nothing is read before the tick');
      await on.check('#slAiTrOk');
      await on.click('#slAiTrGo');
      await yes(on);
      await on.waitForSelector('#slAiTrOut');
      assert.equal(await on.inputValue('#slAiTrOut'), 'Wants to run a 10k by May\nRing [number] on Friday');
      assert.match(await on.locator('#slAiTr').innerText(), /In the way: The price/);
      assert.match(await on.locator('#slAiTr').innerText(), /The transcript was not kept/);
      await shot(on, 'ai-transcript-1280');
      await on.click('#slAiTrKeep');
      await settle(on, 200);
      assert.match(await on.inputValue('#slxNotes'), /Wants to run a 10k by May/);
      assert.equal(await on.getAttribute('#slxObj [data-k="price"]', 'aria-pressed'), 'true');
      assert.deepEqual(on.qaErrors, []);
    },
  );
  await on.context().close();
}

/* ---------- keeping it tidy: saved views, a list brought in, the same person twice, several at once ---------- */
{
  const tidyWorld = (more = {}) => ({
    settings: { cur: 'EUR' },
    leads: [
      lead('a', 'Aoife', 'ig', 'working', { last: 'Byrne', email: 'aoife@example.com', stage: 'working' }),
      lead('b', 'Aoife', 'ref', 'new', {
        last: 'B',
        email: 'AOIFE@example.com',
        phone: '087 123 4567',
        stage: 'new',
        at: ago(50),
      }),
      lead('c', 'Brian', 'ig', 'new', { stage: 'new' }),
      lead('d', 'Ciara', 'ref', 'working', { stage: 'working' }),
    ],
    ...more,
  });
  const count = pg => pg.locator('#slList [data-lead]').count();
  for (const width of [1280, 390]) {
    const pg = await coachPage(br, s.url, { width, height: 900, init: seed(tidyWorld()) });
    await step(`at ${width}: a view is saved, used again and removed`, async () => {
      await open(pg, 'list');
      await pg.waitForSelector('#slTools');
      assert.equal(await pg.locator('#slViewSave').count(), 0, 'nothing to save with no filter on');
      await act(pg, 'slFilterSet', { k: 'src', v: 'ig' });
      await settle(pg, 200);
      assert.equal(await count(pg), 2);
      await pg.click('#slViewSave');
      await pg.fill('#slViewN', 'From Instagram');
      await pg.click('#slViewSaveGo');
      await pg.waitForSelector('#slViews .sl-vw.on');
      await act(pg, 'slClear');
      await settle(pg, 200);
      assert.equal(await count(pg), 4);
      await pg.click('#slViews .sl-vw');
      await settle(pg, 200);
      assert.equal(await count(pg), 2);
      await shot(pg, `tidy-list-${width}`);
      assert.equal(await overflow(pg, '#slTools *'), 0);
      await pg.click('#slViewDrop');
      await settle(pg, 200);
      assert.equal(await pg.locator('#slViews .sl-vw').count(), 0);
      await act(pg, 'slClear');
    });
    await step(
      `at ${width}: a pasted list is checked a row at a time, and only new people are brought in`,
      async () => {
        await pg.click('#slImportBtn');
        await pg.fill(
          '#slImpT',
          'Name,Email,Phone,Created\nFiona Daly,fiona@example.com,086 555 0101,02/11/2026\n,noname@example.com,,\nAoife Again,aoife@example.com,,\nGary,,,\n',
        );
        await pg.click('#slImpPaste');
        await pg.waitForSelector('#slImpList');
        assert.match(await pg.locator('#slImpSum').innerText(), /2 to bring in, 2 left out/);
        const text = await pg.locator('#slImpList').innerText();
        assert.match(text, /No name/);
        assert.match(text, /Already in your pipeline as Aoife/);
        assert.equal(await pg.locator('#slImpList input:disabled').count(), 2);
        await pg.selectOption('#slImpSrc', 'event');
        await pg.fill('#slImpTag', 'January expo');
        await shot(pg, `tidy-import-${width}`);
        assert.equal(await overflow(pg, '#slImp *'), 0);
        assert.equal((await pg.locator('#slImpGo').innerText()).trim(), 'Bring in 2');
        await pg.click('#slImpGo');
        await pg.waitForSelector('#slImpDone');
        assert.match(await pg.locator('#slImpDone').innerText(), /2 people brought in/);
        assert.match(await pg.locator('#slImpDone').innerText(), /Nobody was emailed or told/);
        await pg.click('#slImpShow');
        await settle(pg, 250);
        assert.equal(await count(pg), 2);
        assert.match(await pg.locator('#slList').innerText(), /Fiona Daly/);
        await act(pg, 'slClear');
        assert.deepEqual(pg.qaErrors, []);
      },
    );
    await step(`at ${width}: the same person twice is pointed out, and joining keeps one`, async () => {
      await settle(pg, 200);
      assert.match(await pg.locator('#slDupNote').innerText(), /One person looks to be here twice/);
      await pg.click('#slDupNote [data-act="slDups"]');
      await pg.waitForSelector('#slDup .sl-dup');
      assert.match(await pg.locator('#slDup .sl-dup').innerText(), /the same email/);
      assert.equal(
        await pg.locator('#slDup input[type=radio]:checked').getAttribute('value'),
        'b',
        'the older one is kept unless told',
      );
      await shot(pg, `tidy-dups-${width}`);
      await pg.click('#slDup [data-act="slDupJoin"]');
      await pg.waitForSelector('#slDupNone');
      await act(pg, 'close');
      await settle(pg, 250);
      assert.equal(await pg.locator('#slDupNote').count(), 0);
      assert.equal(await count(pg), 5);
      await act(pg, 'slLeadOpen', { id: 'b' });
      await pg.waitForSelector('#slTl');
      assert.match(await pg.locator('#slTl').innerText(), /joined another entry to this one/);
      await act(pg, 'slHome');
      assert.deepEqual(pg.qaErrors, []);
    });
    await step(`at ${width}: several are tagged at once, and deleting several says what goes first`, async () => {
      await open(pg, 'list');
      await pg.click('#slBulkBtn');
      await pg.waitForSelector('#slBkList');
      assert.equal(await pg.locator('#slBkActs button:disabled').count(), await pg.locator('#slBkActs button').count());
      assert.equal(
        await pg.locator('#slBkActs [data-k="assign"]').count(),
        0,
        'no team words for a coach working alone',
      );
      await pg.click('#slBkAll');
      await pg.click('#slBkActs [data-k="tag"]');
      await pg.fill('#slBkTag', 'january');
      await pg.click('#slBkGo');
      await settle(pg, 300);
      await pg.fill('#slQ', 'january');
      await settle(pg, 500);
      assert.equal(await count(pg), 5);
      await pg.click('#slBulkBtn');
      await pg.check('#slBkList input[data-id="c"]');
      await pg.check('#slBkList input[data-id="d"]');
      await pg.click('#slBkActs [data-k="delete"]');
      assert.match(await pg.locator('#slBkWarn').innerText(), /deletes 2 people and everything kept about them/);
      await shot(pg, `tidy-bulk-${width}`);
      assert.equal(await overflow(pg, '#slBk *'), 0);
      await pg.click('#slBkGo');
      await settle(pg, 300);
      await act(pg, 'slClear');
      await settle(pg, 200);
      assert.equal(await count(pg), 3);
      assert.deepEqual(pg.qaErrors, []);
    });
    await pg.context().close();
  }
  const seat = await coachPage(br, s.url, {
    width: 1280,
    init: seed(tidyWorld({ role: 'setter', people: [{ id: 'me', name: 'Sam', setter: true, closer: false }] })),
  });
  await step('a setter can save a view, and is offered none of the owner’s tools', async () => {
    await open(seat, 'list');
    await act(seat, 'slFilterSet', { k: 'src', v: 'ig' });
    await settle(seat, 200);
    assert.equal(await seat.locator('#slViewSave').count(), 1);
    for (const id of ['#slBulkBtn', '#slImportBtn', '#slExportBtn', '#slDupNote'])
      assert.equal(await seat.locator(id).count(), 0, id);
  });
  await seat.context().close();
}

// the first setter: the owner is offered the two stages a team works with
{
  const own = await coachPage(br, s.url, {
    width: 1280,
    init: seed({
      settings: { cur: 'EUR' },
      leads: [
        lead('n1', 'Niamh', 'ig', 'new', { firstTouch: null }),
        lead('n2', 'Oisin', 'ref', 'working', { stage: 'talk' }),
      ],
      people: [{ id: 'u2', name: 'Sam Setter', setter: true, closer: false, status: 'active' }],
    }),
  });
  await step('an owner with a first setter is offered two more stages, and adding them moves nobody', async () => {
    await open(own, 'board');
    const cols = () => own.locator('#slBoard .sl-col').count();
    const before = await cols(),
      cards = await own.locator('#slBoard .sl-card').count();
    assert.match(await own.innerText('#slNine'), /Qualified and Offer made[\s\S]*Nobody moves/);
    await own.click('#slNineAdd');
    await own.waitForSelector('#slNine', { state: 'detached' });
    await settle(own, 250);
    assert.equal(await cols(), before + 2);
    assert.equal(await own.locator('#slBoard .sl-card').count(), cards);
    assert.match(await own.innerText('#slBoard'), /Qualified[\s\S]*Offer made/);
    await shot(own, 'nine-stages-1280');
  });
  await own.context().close();
  const solo = await coachPage(br, s.url, { width: 1280, init: seed(world()) });
  await step('a coach working alone is never offered them', async () => {
    await open(solo, 'board');
    assert.equal(await solo.locator('#slNine').count(), 0);
  });
  await solo.context().close();
}

// the tour's Sales chapter never stands over a coach's own people, wherever it is started
{
  const pg = await coachPage(br, s.url, { width: 1280, init: seed(world()) });
  await step(
    'the Sales chapter started from the coach’s own list shows the sample pipeline, and puts it away',
    async () => {
      await open(pg, 'list');
      assert.match(await pg.innerText('#slList'), /Aoife/);
      await pg.evaluate(() => window.__tourStart('co-sales'));
      await pg.waitForSelector('#tour .tu-card');
      await settle(pg, 300);
      assert.equal(await pg.locator('#slSample').count(), 1, 'the sample banner is up under the first card');
      assert.match(await pg.innerText('#tour .tu-card'), /sample pipeline/);
      await pg.evaluate(() => window.__tourAct('tuClose'));
      await pg.waitForSelector('#slSample', { state: 'detached' });
      await act(pg, 'slView', { v: 'list' });
      await settle(pg, 250);
      assert.match(await pg.innerText('#slList'), /Aoife/);
    },
  );
  await pg.context().close();
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
