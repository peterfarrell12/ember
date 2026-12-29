// A client's term and fee in a real browser (08vx-terms.js): the card in Billing on a sample client, the line in
// the page's header, Log a payment and what is owed after it, changing a term, the clients table's "Renewal due"
// filter and its columns, and the card at 320 wide in the dark. Device-only mode, so only the Sample clients have
// terms (kept on the device); terms.test.mjs and supabase/tests/client-terms.sql cover the rules and the database.
//   node web/test/browser/money.e2e.mjs  (after a build)
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const s = await serve(8817),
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
// Finance is three tabs: This month (month), Renewals (renew) and Results (results)
const ftab = async (pg, v) => {
  await pg.click(`#mnTabs [data-v="${v}"]`);
  await settle(pg, 300);
};
const billing = async (pg, id) => {
  await act(pg, 'coClient', { id });
  await settle(pg, 500);
  await pg.click('[data-act="ccTab"][data-t="notes"]');
  await pg.click('[data-act="ccSub"][data-t="bill"]');
  await settle(pg, 300);
};

const desk = await coachPage(br, s.url, { width: 1440 });
await step('a sample client paid monthly: the card says Sample, the fee and what is owed', async () => {
  await billing(desk, 's0');
  const card = await desk.innerText('#trmCard');
  assert.match(card, /Term and fee[\s\S]*Sample/);
  assert.match(await desk.innerText('#trmFeeRow'), /€150 a month/);
  assert.match(await desk.innerText('#trmOwed'), /€150/);
  assert.equal(await desk.locator('#trmPays .trm-p').count(), 3);
});
await step('logging the month that was owed leaves nothing owed', async () => {
  await desk.click('#trmCard [data-act="trmPay"]');
  await settle(desk);
  assert.equal(await desk.inputValue('#trpAmt'), '150');
  await act(desk, 'trmPayGo');
  await settle(desk, 400);
  assert.match(await desk.innerText('#trmOwed'), /Nothing/);
  assert.equal(await desk.locator('#trmPays .trm-p').count(), 4);
});
await step('a block paid in full that ends this week: the card and the header say so', async () => {
  await billing(desk, 's1');
  assert.match(await desk.innerText('#trmEnds'), /This week/);
  assert.match(await desk.innerText('#trmFeeRow'), /€450 paid in full/);
  assert.match(await desk.innerText('#chHd .ch-line'), /Term ends/);
});
await step('changing a term on a sample client is kept on this device', async () => {
  await desk.click('#trmCard [data-act="trmEdit"]');
  await settle(desk);
  await desk.selectOption('#trmKind', 'months');
  await settle(desk, 200);
  await desk.fill('#trmLen', '6');
  await desk.fill('#trmFee', '480');
  await act(desk, 'trmSave');
  await settle(desk, 400);
  assert.match(await desk.innerText('#trmCard'), /6 months/);
  assert.match(await desk.innerText('#trmFeeRow'), /€480/, 'a changed fee is the fee kept');
  assert.doesNotMatch(await desk.innerText('#trmCard'), /This week/);
});
await step('B1: showing a sample client their term is a switch, off until pressed, the fee a second one', async () => {
  await billing(desk, 's0');
  assert.match(await desk.innerText('#trmShow'), /Off\. They see nothing/);
  await desk.click('#trmShow [data-act="trmShow"][data-k="on"]');
  await settle(desk, 300);
  assert.match(await desk.innerText('#trmShow'), /They see when they started/);
  await desk.click('#trmShow [data-act="trmShow"][data-k="fee"]');
  await settle(desk, 300);
  assert.match(await desk.innerText('#trmShow'), /and the fee/);
  assert.match(await desk.innerText('#trmShow'), /sent to nobody/);
  await desk.click('#trmShow [data-act="trmShow"][data-k="on"]');
  await settle(desk, 300);
  assert.match(await desk.innerText('#trmShow'), /Off/);
  await act(desk, 'close');
});
await step(
  'B3: a pack with a price and a last day counts down by dated uses and offers Renew when used up',
  async () => {
    await act(desk, 'coClient', { id: 's3' });
    await settle(desk, 500);
    await desk.click('[data-act="ccTab"][data-t="train"]');
    await settle(desk, 300);
    await desk.click('#cgPack [data-act="coPack"]');
    await settle(desk, 200);
    await desk.fill('#pkOf', '2');
    await desk.fill('#pkUsed', '0');
    const d = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
    await desk.fill('#pkExp', d);
    await desk.fill('#pkPrice', '120');
    await act(desk, 'coPackSave');
    await settle(desk, 300);
    const card = await desk.innerText('#cgPack');
    assert.match(card, /2\s*of 2 sessions left/);
    assert.match(card, /Runs out soon/);
    assert.match(await desk.innerText('#cgPackPrice'), /120[\s\S]*Typed in/);
    await desk.click('#cgPack [data-act="coPackUse"]');
    await settle(desk, 300);
    assert.match(await desk.innerText('#cgPackLog'), /Used/);
    await desk.click('#cgPack [data-act="coPackUse"]');
    await settle(desk, 300);
    assert.equal(await desk.locator('#cgPackRenew').count(), 1, 'used up offers Renew');
    await desk.click('#cgPackRenew');
    await settle(desk, 400);
    assert.match(await desk.innerText('#cgPack'), /2\s*of 2 sessions left/);
    await act(desk, 'close');
    await settle(desk, 200);
  },
);
await step('B7: a break moves the end or pauses the fee, and starting again opens the next term', async () => {
  await billing(desk, 's2');
  const ends = await desk.innerText('#trmEnds');
  await desk.click('#trmPauseB');
  await settle(desk, 300);
  await desk.check('#tpzB input[value="move"]');
  await settle(desk, 200);
  await desk.fill('#tpzN', '14');
  await act(desk, 'trmPauseGo');
  await settle(desk, 400);
  assert.notEqual(await desk.innerText('#trmEnds'), ends, 'the end moved by the days of the break');
  await desk.click('#trmPauseB');
  await settle(desk, 300);
  await act(desk, 'trmPauseGo');
  await settle(desk, 400);
  assert.match(await desk.innerText('#trmPaused'), /Fee paused since/);
  assert.match(await desk.innerText('#trmCard'), /not counted in your recurring income/);
  assert.equal(await desk.locator('#trmMove').count(), 0, 'paused today: no days to move the end by');
  await desk.click('#trmResumeB');
  await settle(desk, 400);
  assert.equal(await desk.locator('#trmPaused').count(), 0);
  assert.match(await desk.innerText('#trmCard'), /Earlier fees \(1\)/);
  assert.match(await desk.locator('#trmCard .trm-old').textContent(), /paused/);
  await act(desk, 'close');
});
await step('the clients table filters to renewals due and has Term, Renews and Fee columns', async () => {
  await desk.click('.sb-i[data-tab="clients"]');
  await settle(desk, 500);
  await desk.click('[data-act="cdStatus"]');
  await settle(desk, 200);
  const renew = desk.locator('[data-act="cdF"][data-f="renew"]');
  assert.equal(await renew.count(), 1);
  await renew.click();
  await settle(desk, 400);
  const names = await desk.locator('#cdMainAt [data-act="coClient"]').allInnerTexts();
  assert.ok(names.length >= 1, 'at least one client has a renewal due');
  await act(desk, 'cdColsPick');
  await settle(desk, 200);
  for (const k of ['term', 'renew', 'fee'])
    assert.equal(await desk.locator(`[data-act="cdColFlip"][data-k="${k}"]`).count(), 1, k);
  await desk.click('[data-act="cdColFlip"][data-k="fee"]');
  await act(desk, 'close');
  await settle(desk, 300);
  assert.match(await desk.innerText('#cdMainAt'), /Fee[\s\S]*€/);
});
await step('the Money page lists one ledger: a sale names its lead, the tiles count it once', async () => {
  await desk.evaluate(() => {
    const d = new Date().toISOString().slice(0, 10);
    window.__termStand = {
      client_terms_mine: () => [],
      money_ledger: () => [
        {
          id: 'p1',
          kind: 'sale',
          sale_id: 'x1',
          amount: 1100,
          currency: 'EUR',
          paid_on: d,
          client_ref: null,
          who: 'Orla Kane',
          src: 'typed',
        },
      ],
      money_owed: () => [],
    };
  });
  await desk.click('.sb-i[data-tab="money"]');
  await settle(desk, 800);
  assert.match(await desk.innerText('#mnIn'), /€1,100/);
  assert.match(await desk.innerText('#mnPaid'), /Orla Kane/, 'who paid this month');
  await ftab(desk, 'results');
  assert.match(await desk.innerText('#mnCash'), /€1,100/);
  const t = await desk.innerText('#mnPays');
  assert.match(t, /Orla Kane/, 'a sale with no client yet is named by its lead');
  assert.match(t, /€1,100/);
  assert.equal(await desk.locator('[data-tour="money.figs"]').count(), 1);
});
await step('no errors on the computer', async () => assert.deepEqual(desk.qaErrors, []));

const dk = await coachPage(br, s.url, { width: 1280 });
await step('an empty Money page offers the sample, and the sample is marked Sample everywhere', async () => {
  await dk.evaluate(() => {
    window.__termStand = { client_terms_mine: () => [], money_ledger: () => [], money_owed: () => [] };
  });
  await dk.click('.sb-i[data-tab="money"]');
  await settle(dk, 800);
  assert.equal(await dk.locator('#mnEmpty').count(), 1);
  assert.equal(await dk.locator('#mnEmpty .mn-start').count(), 3, 'three ways to start');
  assert.doesNotMatch(await dk.innerText('#mnPage'), /No sessions pack|None waiting/, 'no empty lines');
  assert.doesNotMatch(await dk.innerText('#mnBody'), /€0/, 'nothing behind a figure is not drawn as nought');
  await dk.click('#mnSampleOn');
  await settle(dk, 500);
  assert.equal(await dk.locator('#mnSampleBar').count(), 1);
  assert.equal(await dk.locator('#mnTabs [role="tab"]').count(), 3, 'three tabs');
  assert.match(await dk.innerText('#mnMonthCard'), /Sample/);
  assert.equal(await dk.locator('[data-act="mnTick"]').count(), 0, 'nothing to press on made-up figures');
  await ftab(dk, 'results');
  assert.match(await dk.innerText('#mnTiles'), /Sample/);
  const offer = await dk.innerText('#mnByOffer');
  assert.match(offer, /By package[\s\S]*Sample[\s\S]*12 weeks of coaching[\s\S]*Monthly coaching/);
  const n = await dk.$$eval('#mnByOffer .mn-tr [data-h="Clients now"]', els =>
    els.reduce((a, e) => a + Number(e.textContent), 0),
  );
  assert.ok(n >= 1, 'clients counted by package');
  await ftab(dk, 'renew');
  assert.ok((await dk.locator('#mnRenew').count()) === 1, 'renewals are drawn');
});
await step('a renewal outcome on a sample client: Renewed settles that term, kept on this device', async () => {
  const btn = dk.locator('#mnRenew [data-act="mnOutcome"]').first();
  assert.ok((await btn.count()) === 1, 'a term to settle');
  const id = await btn.getAttribute('data-id');
  await btn.click();
  await settle(dk, 300);
  assert.equal(await dk.locator('#mnOutB').count(), 1);
  await dk.click('#mnOutGo');
  await settle(dk, 200);
  assert.match(await dk.innerText('body'), /Kept on this device/);
  await settle(dk, 400);
  assert.equal(await dk.locator(`[data-act="mnOutcome"][data-id="${id}"]`).count(), 0, 'it is no longer to settle');
});
await step('Renew asks who, soonest first, and opens the same sheet', async () => {
  await dk.click('#mnRenewB');
  await settle(dk, 300);
  const who = dk.locator('#mnRenewS [data-act="mnRenewGo"]');
  assert.ok((await who.count()) >= 1, 'someone still to settle');
  await who.first().click();
  await settle(dk, 400);
  assert.equal(await dk.locator('#mnOutB').count(), 1);
  await act(dk, 'close');
  await settle(dk, 200);
});
await step('Export offers payments and terms as spreadsheets', async () => {
  await ftab(dk, 'results');
  await dk.click('#mnExportB');
  await settle(dk, 300);
  assert.equal(await dk.locator('[data-act="mnCsv"]').count(), 2);
  await act(dk, 'close');
  await settle(dk, 200);
});
await step('a payment filter and a search narrow the ledger', async () => {
  await dk.click('[data-act="mnF"][data-f="stripe"]');
  await settle(dk, 300);
  const rows = await dk.innerText('#mnPayRows');
  assert.ok(/From Stripe|No payment fits/.test(rows));
  await dk.click('[data-act="mnF"][data-f="all"]');
  await settle(dk, 300);
  await dk.fill('#mnQ', 'zzzz');
  await settle(dk, 200);
  assert.match(await dk.innerText('#mnPayRows'), /No payment fits/);
  await dk.fill('#mnQ', '');
  await dk.click('[data-act="mnSample"]');
  await settle(dk, 300);
});
await step(
  "B5: a bank file brings in a client's payment matched by their full name, and twice adds nothing",
  async () => {
    await act(dk, 'coAdd');
    await settle(dk, 300);
    await dk.fill('#caN', 'Aoife Byrne');
    await act(dk, 'coAddGo');
    await settle(dk, 400);
    await act(dk, 'close');
    await dk.evaluate(() => {
      const held = new Set();
      window.__termStand = {
        client_terms_mine: () => [],
        money_ledger: () =>
          [...held].map((k, i) => ({
            id: 'i' + i,
            kind: 'fee',
            amount: 100,
            currency: 'EUR',
            paid_on: '2026-11-03',
            ref: k,
            src: 'typed',
          })),
        money_owed: () => [],
        money_pays_import: ({ p_rows }) => {
          window.__impSent = p_rows;
          let added = 0,
            had = 0;
          p_rows.forEach(r => (held.has(r.key) ? had++ : (held.add(r.key), added++)));
          return { added, had, bad: 0 };
        },
      };
    });
    await dk.click('.sb-i[data-tab="clients"]');
    await settle(dk, 300);
    await dk.click('.sb-i[data-tab="money"]');
    await settle(dk, 800);
    const file =
      'Date,Description,Paid out,Paid in\n03/11/2026,AOIFE BYRNE,,100.00\n04/11/2026,TESCO STORES,42.10,\n05/11/2026,Someone Else,,60.00\n';
    const bring = async () => {
      await dk.click('#ahSetBtn');
      await settle(dk, 300);
      await dk.click('#mnImportB');
      await settle(dk, 200);
      const [fc] = await Promise.all([dk.waitForEvent('filechooser'), dk.click('#mniPick')]);
      await fc.setFiles({ name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
      await settle(dk, 400);
    };
    await bring();
    const b = await dk.innerText('#mniB');
    assert.match(b, /2 payments came in in bank\.csv; 1 matched/);
    assert.match(b, /1 row left out/);
    assert.match(await dk.innerText('#mniGo'), /Bring in 1/);
    await dk.click('#mniGo');
    await settle(dk, 500);
    const sent = await dk.evaluate(() => window.__impSent);
    assert.equal(sent.length, 1);
    assert.deepEqual(
      Object.keys(sent[0]).sort(),
      ['amount', 'client_ref', 'currency', 'key', 'paid_on'],
      'nothing of the file but the payment',
    );
    assert.match(sent[0].client_ref, /^h:/);
    await bring();
    assert.match(await dk.innerText('#mniB'), /Already in/);
    assert.match(await dk.innerText('#mniGo'), /Tick what to bring in/);
    await act(dk, 'close');
    await settle(dk, 200);
  },
);
await step('no errors on the second computer', async () => assert.deepEqual(dk.qaErrors, []));

const m2 = await coachPage(br, s.url, { width: 1440 });
await step('Set up says what is switched on, and card payments wait without a date', async () => {
  await m2.evaluate(() => {
    const d = new Date(),
      day = n => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10),
      logged = [];
    window.__mnLogged = logged;
    window.__mnDropped = [];
    const term = {
      id: 'tA',
      client_ref: 'h:zz',
      name: 'Aoife Byrne',
      kind: 'rolling',
      every: 'week',
      fee: 80,
      currency: 'EUR',
      starts_on: day(-5),
    };
    window.__termStand = {
      client_terms_mine: () => [term],
      money_ledger: () => logged.map(p => ({ ...p, src: 'typed', who: 'Aoife Byrne' })),
      money_owed: () => [],
      money_owed_ahead: () =>
        logged.length
          ? []
          : [
              {
                k: 'fee',
                id: 'tA',
                client_ref: 'h:zz',
                name: 'Aoife Byrne',
                due: day(-5),
                amount: 80,
                left: 80,
                late: 80,
                currency: 'EUR',
              },
            ],
      money_pay_put: ({ p }) => {
        logged.push({ id: 'np' + logged.length, ...p });
        return { id: 'np' + (logged.length - 1), sale_id: null };
      },
      money_pay_drop: ({ p_id }) => {
        window.__mnDropped.push(p_id);
        logged.splice(
          logged.findIndex(x => x.id === p_id),
          1,
        );
      },
    };
  });
  await m2.click('.sb-i[data-tab="money"]');
  await settle(m2, 900);
  assert.equal(await m2.locator('#mnPage #ahSetBtn').count(), 1, 'set-up is one button');
  await m2.click('#ahSetBtn');
  await settle(m2, 400);
  const live = await m2.innerText('#ahSetup');
  assert.match(live, /Your payment details[\s\S]*Add them/);
  assert.match(live, /Clients who see their term[\s\S]*Choose/);
  assert.match(live, /Card payments in Ember\s*Not switched on yet[\s\S]*Not open yet/);
  assert.match(live, /Bring in past payments[\s\S]*See it with sample figures/);
  await m2.click('#ahR-cards');
  await settle(m2, 300);
  assert.match(await m2.innerText('#mnCardsB'), /not switched on yet/);
  await act(m2, 'close');
  await settle(m2, 200);
  assert.equal(await m2.locator('#bzMoney').count(), 0, 'the old card with its empty lines is gone');
  assert.equal(await m2.locator('[data-tour="money.tabs"]').count(), 1);
  assert.match(await m2.innerText('#mnTabs [data-v="month"]'), /1/, 'the tab says one is late');
});
await step(
  'This month: a late fee ticked off with one press is logged as typed in, and Undo takes it back',
  async () => {
    assert.match(await m2.innerText('#mnMonthCard'), /1 to tick off, 1 late\b/);
    assert.match(await m2.innerText('#mnMonthS'), /Aoife Byrne[\s\S]*late, due[\s\S]*€80/);
    await m2.selectOption('#mnMonthHow', 'revolut');
    await m2.click('#mnMonthS [data-act="mnTick"]');
    await settle(m2, 600);
    const sent = await m2.evaluate(() => window.__mnLogged.map(p => ({ ...p })));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].amount, 80);
    assert.equal(sent[0].term_id, 'tA');
    assert.equal(sent[0].how, 'revolut');
    assert.equal(sent[0].kind, 'fee');
    assert.match(await m2.innerText('#mnMonthS'), /Logged Aoife Byrne[\s\S]*Nothing left to tick off/);
    await m2.click('#mnUndo [data-act="mnTickUndo"]');
    await settle(m2, 600);
    assert.deepEqual(await m2.evaluate(() => window.__mnDropped), ['np0']);
    assert.match(await m2.innerText('#mnMonthS'), /Aoife Byrne/, 'back to tick off');
  },
);
await step('Coming in: the next 30 days by week, marked Expected', async () => {
  const c = await m2.innerText('#mnComing');
  assert.match(c, /Coming in[\s\S]*Expected/);
  assert.match(c, /€80/);
  assert.equal(await m2.locator('#mnComing .mn-wk').count(), 5);
});
await step('your payment details: an http link is refused, an https one kept, and Set up says Done', async () => {
  await m2.click('#ahSetBtn');
  await settle(m2, 300);
  await m2.click('#ahR-how');
  await settle(m2, 300);
  await m2.fill('#mnHowT', 'Revolut @coachaoife');
  await m2.fill('#mnHowU', 'http://pay.example');
  await act(m2, 'mnHowSave');
  await settle(m2, 200);
  assert.match(await m2.innerText('#mnHowSay'), /https/);
  await m2.fill('#mnHowU', 'https://revolut.me/coachaoife');
  await act(m2, 'mnHowSave');
  await settle(m2, 400);
  await m2.click('#ahSetBtn');
  await settle(m2, 300);
  assert.match(await m2.innerText('#ahR-how'), /Your payment details[\s\S]*Done/);
  await act(m2, 'close');
});
await step('no errors on the third computer', async () => assert.deepEqual(m2.qaErrors, []));

// wave C: card payments through Ember, stood in for by window.__termStand.pay and .srv (device-only mode)
const m3 = await coachPage(br, s.url, { width: 1280 });
let bk = '';
await step('wave C: with card payments live, a client at risk is counted, and Stripe is read on a press', async () => {
  await act(m3, 'coAdd');
  await settle(m3, 300);
  await m3.fill('#caN', 'Brian Kelly');
  await act(m3, 'coAddGo');
  await settle(m3, 400);
  await act(m3, 'close');
  await m3.click('.sb-i[data-tab="clients"]');
  await settle(m3, 400);
  bk = await m3.evaluate(() => {
    const b = [...document.querySelectorAll('[data-act="coClient"][data-id]')].find(x =>
      /Brian Kelly/.test(x.textContent),
    );
    return b ? b.getAttribute('data-id') : '';
  });
  assert.ok(bk, 'the client added by hand has a row');
  await m3.evaluate(id => {
    const d = new Date(),
      day = n => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10),
      ref = 'h:' + id,
      calls = [];
    window.__payCalls = calls;
    const term = {
      id: 'tB',
      client_ref: ref,
      name: 'Brian Kelly',
      kind: 'months',
      every: 'month',
      fee: 99,
      currency: 'EUR',
      starts_on: day(-80),
      ends_on: day(10),
    };
    const owe = {
      k: 'fee',
      id: 'tB',
      client_ref: ref,
      name: 'Brian Kelly',
      due: day(-8),
      amount: 99,
      left: 99,
      late: 99,
      currency: 'EUR',
    };
    window.__termStand = {
      srv: { set_up: true, connect: true, connected: true, ready: true },
      pay: (action, body) => {
        calls.push([action, body]);
        if (action === 'request')
          return { request: { code: 'abcDEF123', name: 'Coaching', amount: 9900, currency: 'eur', every: 'month' } };
        if (action === 'refund') return { refund: { status: 'pending', amount: body.amount } };
        return {
          disputes: [
            { amount: 9900, currency: 'eur', status: 'needs_response', reason: 'fraudulent', on: day(-2), by: day(5) },
          ],
          payouts: [{ amount: 15000, currency: 'eur', status: 'paid', on: day(-1) }],
          balance: { available: [{ amount: 4000, currency: 'eur' }], pending: [] },
        };
      },
      client_terms_mine: () => [term],
      money_ledger: () => [
        {
          id: 'pi_1',
          src: 'stripe',
          kind: 'fee',
          amount: 99,
          currency: 'EUR',
          paid_on: day(-40),
          client_ref: ref,
          who: 'Brian Kelly',
          term_id: 'tB',
        },
        {
          id: 'tp1aa',
          src: 'typed',
          kind: 'fee',
          amount: 50,
          currency: 'EUR',
          paid_on: day(-70),
          client_ref: ref,
          who: 'Brian Kelly',
          how: 'bank',
          term_id: 'tB',
        },
      ],
      money_owed: () => [owe],
      money_owed_ahead: () => [owe],
    };
  }, bk);
  await m3.click('.sb-i[data-tab="money"]');
  await settle(m3, 900);
  await ftab(m3, 'renew');
  const risk = await m3.innerText('#mndRisk');
  assert.match(risk, /Brian Kelly[\s\S]*A payment looks missed/);
  assert.match(risk, /Nobody is told, and Ember AI is not asked/);
  await m3.click('#ahSetBtn');
  await settle(m3, 300);
  await m3.click('#mndStripe [data-act="mndMoney"]');
  await settle(m3, 400);
  const st = await m3.innerText('#mndStripe');
  assert.match(st, /Disputed €99[\s\S]*Needs an answer/);
  assert.match(st, /€150/);
  assert.match(st, /Available €40/);
  await act(m3, 'close');
  await settle(m3, 200);
});
await step('wave C: a late fee is asked for by card from This month, and the link is shown to copy', async () => {
  await ftab(m3, 'month');
  await m3.click('#mnMonthS [data-act="mndAskTerm"]');
  await settle(m3, 400);
  assert.match(await m3.inputValue('#mndUrl'), /abcDEF123/);
  assert.match(await m3.innerText('#mndAskOut'), /Ember takes no cut[\s\S]*nothing in Ember is switched off/);
  const calls = await m3.evaluate(() => window.__payCalls.filter(c => c[0] === 'request'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].term, 'tB');
  assert.equal(calls[0][1].amount, undefined, "the amount is the server's, never sent by the app");
  await act(m3, 'close');
  await settle(m3, 200);
});
await step("a client's name in a row opens their own term, and Back returns to Finance", async () => {
  await m3.click('#mnMonthL .mn-nm');
  await settle(m3, 500);
  assert.equal(await m3.locator('#trmCard').count(), 1);
  await act(m3, 'close');
  await settle(m3, 400);
  assert.equal(await m3.locator('#mnMonthL').count(), 1);
});
await step('wave C: a card payment is given back in part; a typed one has a receipt, never a Give back', async () => {
  await ftab(m3, 'results');
  assert.equal(await m3.locator('#mnPays [data-act="mndBack"]').count(), 1);
  assert.equal(await m3.locator('#mnPays [data-act="mndReceipt"]').count(), 1);
  await m3.click('#mnPays [data-act="mndBack"]');
  await settle(m3, 300);
  await m3.fill('#mndBackAmt', '120');
  await act(m3, 'mndBackGo', { id: 'pi_1' });
  await settle(m3, 200);
  assert.match(await m3.innerText('#mndBackSay'), /no more than was paid/);
  await m3.fill('#mndBackAmt', '40');
  await act(m3, 'mndBackGo', { id: 'pi_1' });
  await settle(m3, 300);
  const back = await m3.evaluate(() => window.__payCalls.filter(c => c[0] === 'refund'));
  assert.equal(back.length, 1);
  assert.equal(back[0][1].id, 'pi_1');
  assert.equal(back[0][1].amount, 4000);
  const [dl] = await Promise.all([m3.waitForEvent('download'), m3.click('#mnPays [data-act="mndReceipt"]')]);
  assert.match(dl.suggestedFilename(), /^receipt-R-TP1AA\.pdf$/);
});
await step("wave C: the client's term card offers Ask to pay by card", async () => {
  await billing(m3, bk);
  assert.equal(await m3.locator('#trmCard [data-act="mndAskTerm"]').count(), 1);
  await act(m3, 'close');
  await settle(m3, 300);
});
await step("wave C: without Stripe's yes nothing of it is drawn, and a term card says nothing of it", async () => {
  await m3.evaluate(() => (window.__termStand.srv = { set_up: true, connect: false, connected: true, ready: true }));
  await m3.click('.sb-i[data-tab="clients"]');
  await settle(m3, 300);
  await m3.click('.sb-i[data-tab="money"]');
  await settle(m3, 800);
  await m3.click('#ahSetBtn');
  await settle(m3, 300);
  assert.equal(await m3.locator('#mndStripe').count(), 0);
  await act(m3, 'close');
  await settle(m3, 200);
  assert.equal(await m3.locator('[data-act="mndBack"]').count(), 0);
  assert.equal(await m3.locator('[data-act="mndAskTerm"]').count(), 0);
  assert.equal(await m3.locator('#mnPays [data-act="mndReceipt"]').count(), 1, 'a receipt needs nothing switched on');
  await billing(m3, bk);
  assert.doesNotMatch(
    await m3.innerText('#trmCard'),
    /Card payments|Ask to pay/,
    'the strip on Money says it once; a term card says nothing until it is live',
  );
  await act(m3, 'close');
});
await step('no errors on the wave C computer', async () => assert.deepEqual(m3.qaErrors, []));

const ph = await coachPage(br, s.url, { width: 320, height: 700, theme: 'dark' });
await step('on a phone at 320 in the dark the card fits and nothing runs off the screen', async () => {
  await billing(ph, 's2');
  assert.equal(await ph.locator('#trmCard').count(), 1);
  const wide = await ph.evaluate(
    () =>
      [...document.querySelectorAll('#trmCard *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
  );
  assert.equal(wide, 0);
  assert.deepEqual(ph.qaErrors, []);
});
await step('the Money page at 320 in the dark: the sample fits and nothing runs off the screen', async () => {
  await ph.evaluate(() => {
    window.__termStand = { client_terms_mine: () => [], money_ledger: () => [], money_owed: () => [] };
  });
  await act(ph, 'close');
  await settle(ph, 300);
  await act(ph, 'mnOpen');
  await settle(ph, 800);
  const head = await ph.evaluate(
    () =>
      [...document.querySelectorAll('#mnPage .ah-bar *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
        .length,
  );
  assert.equal(head, 0, 'the header fits at 320');
  if (await ph.locator('#mnSampleOn').count()) await ph.click('#mnSampleOn');
  await settle(ph, 500);
  for (const v of ['month', 'renew', 'results']) {
    await ftab(ph, v);
    const wide = await ph.evaluate(
      () =>
        [...document.querySelectorAll('#mnBody *, #mnPage .ah-bar *')].filter(
          e => e.getBoundingClientRect().right > innerWidth + 1,
        ).length,
    );
    assert.equal(wide, 0, v);
  }
  assert.deepEqual(ph.qaErrors, []);
});

await step('by client on the sample: a row a client, late and left said, and the month adds up', async () => {
  const rows = await ph.locator('#mnClients .mn-tr').count();
  assert.ok(rows >= 4, 'a row for each sample client: ' + rows);
  assert.match(await ph.innerText('#mnClients'), /Late/);
});
await step('B3: a pack used up joins Needs a look, with no price beside it', async () => {
  await dk.click('.sb-i[data-tab="clients"]');
  await settle(dk, 400);
  await dk.getByText('Aoife Byrne', { exact: true }).first().click();
  await settle(dk, 500);
  await dk.click('[data-act="ccTab"][data-t="train"]');
  await settle(dk, 300);
  await dk.click('#cgPack [data-act="coPack"]');
  await settle(dk, 200);
  await dk.fill('#pkOf', '2');
  await dk.fill('#pkUsed', '2');
  await dk.fill('#pkPrice', '200');
  await act(dk, 'coPackSave');
  await settle(dk, 300);
  await act(dk, 'close');
  await settle(dk, 200);
  await dk.click('.sb-i[data-tab="money"]');
  await settle(dk, 600);
  await ftab(dk, 'month');
  const row = dk.locator('#mnNeeds [data-k="pk-renew"]');
  assert.equal(await row.count(), 1);
  assert.match(await row.innerText(), /Aoife Byrne[\s\S]*Pack used up/);
  assert.doesNotMatch(await row.innerText(), /€|200/);
});
await step('inside the phone apps Money is never drawn, and a term shows no amount', async () => {
  await ph.evaluate(() => {
    const cap = {};
    Object.defineProperty(cap, 'isNativePlatform', { get: () => () => true, set() {}, enumerable: true });
    window.Capacitor = cap;
  });
  await act(ph, 'mnOpen');
  await settle(ph, 600);
  assert.equal(await ph.locator('#mnBody').count(), 0, 'the Money page is not drawn');
  await billing(ph, 's0');
  assert.equal(await ph.locator('#trmCard').count(), 1);
  assert.equal(await ph.locator('#trmFeeRow').count(), 0, 'no fee row');
  assert.doesNotMatch(await ph.innerText('#trmCard'), /€/);
  assert.equal(await ph.locator('#trmCard [data-act="trmPay"]').count(), 0, 'no Log a payment');
});

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
if (results.some(r => r[0] === 'FAIL')) process.exit(1);
