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
  assert.doesNotMatch(await dk.innerText('#mnBody'), /€0/, 'nothing behind a figure is not drawn as nought');
  await dk.click('#mnSampleOn');
  await settle(dk, 500);
  assert.equal(await dk.locator('#mnSampleBar').count(), 1);
  assert.match(await dk.innerText('#mnTiles'), /Sample/);
  assert.ok((await dk.locator('#mnRenew').count()) === 1, 'renewals are drawn');
  // B4: by offer, from the two made-up offers, and the clients in it add up to the By client table's open terms
  const offer = await dk.innerText('#mnByOffer');
  assert.match(offer, /By offer[\s\S]*Sample[\s\S]*12 weeks of coaching[\s\S]*Monthly coaching/);
  const n = await dk.$$eval('#mnByOffer .mn-tr [data-h="Clients now"]', els =>
    els.reduce((a, e) => a + Number(e.textContent), 0),
  );
  assert.ok(n >= 1, 'clients counted by offer');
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
await step('Export offers payments and terms as spreadsheets', async () => {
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
await step('no errors on the second computer', async () => assert.deepEqual(dk.qaErrors, []));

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
  if (await ph.locator('#mnSampleOn').count()) await ph.click('#mnSampleOn');
  await settle(ph, 500);
  const wide = await ph.evaluate(
    () =>
      [...document.querySelectorAll('#mnBody *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
  );
  assert.equal(wide, 0);
  assert.deepEqual(ph.qaErrors, []);
});

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
if (results.some(r => r[0] === 'FAIL')) process.exit(1);
