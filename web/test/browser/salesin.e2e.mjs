// Sales round 3, ways in, in a real browser (08vz-salesin.js, the rules in salesin.js), with the in-memory
// stand-in for the server (salesLocal in sales.js), a stand-in for the phone's contact picker (__emberContacts)
// and one for the pay function's Stripe answers (__stripeStand): a profile shared into Ember becomes a lead, the
// same profile again finds them, a chat shared as text goes on a new lead's timeline as their words and yours,
// a contact picked fills Add a lead, and prices brought in from Stripe join What you sell with their links.
// The pay function's side is tested in supabase/tests/pay-handler.test.mjs, the database's in sales-ways-in.sql.
//   node web/test/browser/salesin.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

const seed = { content: `window.__salesStand = ${JSON.stringify({ leads: 'people' })};` };
const s = await serve(8824),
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
const share = async (pg, q) => {
  await pg.goto(s.url + '?' + new URLSearchParams(q).toString() + '#today');
  await pg.waitForSelector('#slIn', { timeout: 15000 });
};

const pg = await coachPage(br, s.url, { width: 1440, init: seed });
await pg.context().addInitScript(() => {
  window.__emberContacts = {
    pick: async () => ({
      name: 'Niamh Daly',
      given: 'Niamh',
      family: 'Daly',
      phones: ['087 123 4567'],
      emails: ['niamh@example.com'],
    }),
  };
  window.__stripeStand = async (what, p) => {
    if (what === 'stripe_prices')
      return {
        prices: [
          { id: 'price_12weeksAAA', name: '12 weeks of coaching', amount: 49900, currency: 'eur', recurring: null },
          {
            id: 'price_monthlyBBB',
            name: 'Monthly coaching',
            amount: 15000,
            currency: 'eur',
            recurring: { interval: 'month', count: 1 },
          },
          { id: 'price_chooseCCC', name: 'Pay what you like', amount: null, currency: 'eur', recurring: null },
        ],
      };
    if (what === 'stripe_import') return { price: p.price, url: 'https://buy.stripe.com/test_' + p.price.slice(6) };
    throw { code: 'bad' };
  };
});

await step('a profile shared from Instagram is read into a new lead, named from the share', async () => {
  await share(pg, {
    'share-url': 'https://www.instagram.com/saoirse.lifts/?igsh=abc',
    'share-title': 'Saoirse Quinlan (@saoirse.lifts) • Instagram photos and videos',
  });
  assert.equal(await pg.inputValue('#slInFirst'), 'Saoirse');
  assert.equal(await pg.inputValue('#slInLast'), 'Quinlan');
  await shot(pg, 'salesin-profile-1440');
  await pg.fill('#slInNote', 'Asked about the 12 weeks');
  await pg.click('#slInAdd');
  await pg.waitForSelector('#slOne');
  const l = (await db(pg)).leads.find(x => x.first === 'Saoirse');
  assert.ok(l, 'added');
  assert.equal(l.ig, 'saoirse.lifts');
  assert.equal(l.src, 'ig');
});

await step('someone already in the pipeline is found, never added twice', async () => {
  await share(pg, { 'share-url': 'https://instagram.com/aoife.brennan.sample' });
  const before = (await db(pg)).leads.length;
  assert.match(await pg.innerText('#slIn'), /already in your pipeline/);
  await pg.click('#slInOpen');
  await pg.waitForSelector('#slOne');
  assert.equal((await db(pg)).leads.length, before);
});

await step('a chat shared as text: choose who the lead is, and it goes on their timeline in order', async () => {
  await share(pg, {
    'share-text':
      'Ciara: Hi, is the 12 week plan still open?\nMe: It is! Want to hop on a quick call?\nCiara: Yes please, Thursday works',
  });
  await pg.click('#slInWho [data-n="Ciara"]');
  await pg.waitForSelector('#slInNew');
  assert.match(await pg.innerText('#slIn'), /2 from Ciara, 1 from you/);
  assert.equal(await pg.getAttribute('#slInWho [data-n="Ciara"]', 'aria-pressed'), 'true');
  await pg.click('#slInNew');
  assert.equal(await pg.getAttribute('#slInNew', 'aria-checked'), 'true');
  await pg.click('#slInGo');
  await pg.waitForSelector('#slOne');
  const d = await db(pg),
    l = d.leads.find(x => x.first === 'Ciara');
  assert.ok(l, 'added');
  const talk = d.events.filter(e => e.lead === l.id && e.kind === 'talk');
  assert.equal(talk.length, 3);
  assert.deepEqual(
    talk.map(e => e.body.dir),
    ['them', 'us', 'them'],
  );
});

await step('This is not a lead puts the sheet away and adds nobody', async () => {
  await share(pg, { 'share-url': 'https://www.tiktok.com/@runwithrory' });
  const before = (await db(pg)).leads.length;
  await pg.click('#slInNot');
  await pg.waitForFunction(() => !document.querySelector('#slIn'));
  assert.equal((await db(pg)).leads.length, before);
});

await step('From your contacts fills Add a lead with the one contact picked', async () => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
  await pg.click('#slAddBtn');
  await pg.waitForSelector('#slQaContact');
  await pg.click('#slQaContact');
  await pg.waitForFunction(() => /Niamh/.test(document.querySelector('#slQa').value));
  assert.match(await pg.inputValue('#slQa'), /Niamh Daly 087 123 4567 niamh@example\.com/);
  await pg.waitForFunction(() => !document.querySelector('#slQaGo').disabled);
  await shot(pg, 'salesin-contact-1440');
  await act(pg, 'close');
});

await step(
  'Bring in from Stripe: prices listed, one with no fixed amount left out, two brought in with links',
  async () => {
    await act(pg, 'slOffers');
    await pg.waitForSelector('#slStripeIn');
    await pg.click('#slStripeIn');
    await pg.waitForSelector('#slxStripeList');
    assert.match(await pg.innerText('#slxStripeList'), /no fixed amount/);
    await pg.check('#slxStripeList input[data-id="price_12weeksAAA"]');
    await pg.check('#slxStripeList input[data-id="price_monthlyBBB"]');
    assert.match(await pg.innerText('#slStripeGo'), /Bring in 2/);
    await shot(pg, 'salesin-stripe-1440');
    await pg.click('#slStripeGo');
    await pg.waitForFunction(() => !document.querySelector('#slxStripeList'));
    const txt = await pg.innerText('#slxOff');
    assert.match(txt, /12 weeks of coaching/);
    assert.match(txt, /Monthly coaching/);
    await pg.click('#slxOffSave');
    await pg.waitForFunction(() => !document.querySelector('#slxOff'));
    const offers = ((await db(pg)).settings.offers || []).filter(o => o.sp);
    assert.equal(offers.length, 2);
    assert.ok(offers.every(o => /^https:\/\/buy\.stripe\.com\//.test(o.pay)));
  },
);

await step('no page errors', async () => {
  assert.deepEqual(pg.qaErrors, []);
});

await br.close();
s.stop();
for (const [k, n] of results) console.log(k, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
