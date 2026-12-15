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
await step('the Money page lists what was typed in, a sale from Sales among it', async () => {
  await desk.evaluate(() => {
    const d = new Date().toISOString().slice(0, 10);
    window.__termStand = {
      client_terms_mine: () => [],
      money_pays: () => [
        { id: 'p1', kind: 'sale', sale_id: 'x1', amount: 1100, currency: 'EUR', paid_on: d, client_ref: null },
      ],
    };
  });
  await desk.click('.sb-i[data-tab="money"]');
  await settle(desk, 800);
  const t = await desk.innerText('#mnTyped');
  assert.match(t, /€1,100/);
  assert.match(t, /From Sales/);
  assert.match(t, /Collected this month/);
  assert.doesNotMatch(t, /Last month/, 'a month with nothing logged is not drawn');
});
await step('no errors on the computer', async () => assert.deepEqual(desk.qaErrors, []));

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

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
if (results.some(r => r[0] === 'FAIL')) process.exit(1);
