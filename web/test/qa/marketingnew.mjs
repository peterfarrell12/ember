// The simpler Marketing on one throwaway coach account on a LOCAL Supabase only (never the live app), with its
// switch on: a page started from nothing, written on the page itself and read back after a reload, a block hidden,
// moved up and added, published, changed and put away, then changed and published again; a promotion that brings a
// lead who shows on Promote and opens in Sales; then My page at 320, 390, 1280 and 1440. The account is deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/marketingnew.mjs [--no-build] [--port 8798] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { local, until, closeSheets } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8798), build: !process.argv.includes('--no-build') });
const { admin } = L;
const stamp = Date.now(),
  slug = 'qa-mn-' + String(stamp).slice(-6);
const me = { tag: 'coach', email: `qa-mktnew-${stamp}@example.test`, name: 'Aoife Brennan' };
let fails = 0,
  pg = null,
  was = null;
const errors = [];
const shot = (name, full = true) =>
  pg.screenshot({ path: path.join(out, `shots/mktnew.${name}.png`), fullPage: full }).catch(() => {});
const ONLY = arg('only', '');
const step = async (name, run) => {
  if (ONLY === 'fast' && /1280|1440 px/.test(name)) return;
  try {
    await run();
    console.log('ok  ', name);
  } catch (e) {
    fails++;
    console.log(
      'FAIL',
      name,
      '\n     ',
      String((e && e.message) || e)
        .split('\n')
        .slice(0, 6)
        .join(' | '),
    );
    if (pg) await shot('fail-' + fails);
    if (pg) await closeSheets(pg).catch(() => {});
  }
};
const row = async () => (await admin.from('coach_pages').select('*').eq('coach_id', me.id).maybeSingle()).data || {};
const mine = async () => {
  await act(pg, 'tab', { tab: 'mkt' });
  await pg.waitForSelector('#mqTabs', { timeout: 20000 });
  await pg.click('#mqTabs [data-v="page"]');
  await pg.waitForSelector('#mqNoPage, #mkpState', { timeout: 20000 });
  await settle(pg, 500);
};
const again = async () => {
  await L.fresh(pg, true);
  await L.coachView(pg);
  await mine();
};
const open = async c => {
  if ((await pg.getAttribute(`#wpEd .wp-card[data-c="${c}"]`, 'data-open')) !== '1')
    await pg.click(`#wpEd .wp-card[data-c="${c}"] .wp-card-t`);
  await settle(pg, 150);
};
const order = () => pg.$$eval('#wpSecs .wp-card', els => els.map(e => e.getAttribute('data-c')));

try {
  was = (await admin.from('ember_settings').select('value').eq('key', 'pages_public').maybeSingle()).data;
  await admin.from('ember_settings').upsert({ key: 'pages_public', value: true });
  const { data, error } = await admin.auth.admin.createUser({ email: me.email, email_confirm: true });
  if (error) throw error;
  me.id = data.user.id;
  pg = await L.signIn(me, { width: 1440, height: 900 });
  pg.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
  await pg.evaluate(() => localStorage.setItem('ember:marketingNew', '1'));
  await pg.evaluate(() => localStorage.setItem('ember:salesNew', '1'));
  await L.fresh(pg, true);
  await L.coachView(pg);

  await step('a page is started from nothing, with an address made from the name', async () => {
    await mine();
    await shot('none');
    await pg.click('#mqNoPage [data-act="mqBlank"]');
    await pg.fill('#mqName', 'Aoife Brennan');
    await pg.fill('#mqSlug', slug);
    await pg.click('#mqAddrGo');
    await pg.waitForSelector('#mkpState');
    assert.equal((await row()).slug, slug);
    assert.match(await pg.innerText('#mkpState'), /Draft/);
    assert.match(await pg.innerText('#mkpReady'), /one line about you/);
    assert.equal(await pg.locator('#mqShare').count(), 0, 'nothing to share while it is a draft');
    await shot('blank');
  });
  await step('a line typed on the page is kept as it is typed, drawn beside it, and there after a reload', async () => {
    await open('head');
    await pg.fill('#wpH', 'Strength coaching for busy parents');
    await until('the line', async () => (await row()).headline === 'Strength coaching for busy parents');
    await pg.frameLocator('#wpPv').locator('.hl', { hasText: 'busy parents' }).waitFor({ timeout: 6000 });
    await again();
    assert.equal(await pg.inputValue('#wpH'), 'Strength coaching for busy parents');
    assert.equal((await row()).state, 'draft');
  });
  await step('blocks are added from one button, moved up and hidden', async () => {
    for (const [k, w] of [
      ['about', 'I coach parents who have three hours a week.'],
      ['offers', 'Twelve weeks online, a call every fortnight.'],
    ]) {
      await pg.click('#mqAddTo');
      await pg.click(`.menu [data-act="mqAddSec"][data-k="${k}"]`);
      await pg.fill(`#wpS-${k}`, w);
      await until(k, async () => (await row())[k] === w);
    }
    await shot('blocks');
    const a = await order();
    assert.deepEqual([...a].sort(), ['about', 'offers']);
    await open(a[1]);
    await pg.click(`#wpEd .wp-card[data-c="${a[1]}"] [data-act="mqUp"]`);
    assert.deepEqual(await order(), [a[1], a[0]]);
    await open('about');
    await pg.click('#wpEd .wp-card[data-c="about"] [data-act="mqHide"]');
    await until('hidden', async () => ((await row()).hid || []).includes('about'));
    assert.match(await pg.innerText('#wpEd .wp-card[data-c="about"]'), /Hidden/);
    await open('about');
    await pg.click('#wpEd .wp-card[data-c="about"] [data-act="mqHide"]');
    await until('shown', async () => !((await row()).hid || []).includes('about'));
    await again();
    assert.deepEqual(await order(), [a[1], a[0]]);
  });
  await step('it is published in two presses, and Share takes the button’s place', async () => {
    await pg.click('#mqPub');
    await pg.click('#mkpPubGo');
    await until('published', async () => (await row()).state === 'published');
    await pg.waitForSelector('#mqShare');
    assert.match(await pg.innerText('#mkpStW'), /Live/);
    await pg.click('#mqShare');
    await pg.waitForSelector('.sheet [data-act="wpLinkCopy"]');
    await settle(pg, 300);
    await shot('share', false);
    await closeSheets(pg);
  });
  await step('a change to a live page waits for Publish changes, and can be put away', async () => {
    await open('about');
    await pg.fill('#wpS-about', 'Changed, and not wanted.');
    await pg.waitForSelector('#wpGo:not([hidden])', { timeout: 8000 });
    assert.equal((await row()).about, 'I coach parents who have three hours a week.');
    await again();
    assert.ok(await pg.locator('#wpGo:not([hidden])').count(), 'the change waits after a reload');
    await pg.click('#asUpd');
    await settle(pg, 700);
    await open('about');
    assert.equal(await pg.inputValue('#wpS-about'), 'I coach parents who have three hours a week.');
    await pg.fill('#wpS-about', 'I coach parents with two hours a week.');
    await pg.waitForSelector('#wpGo:not([hidden])', { timeout: 8000 });
    await pg.click('#wpGo');
    await until('the change', async () => (await row()).about === 'I coach parents with two hours a week.');
    await settle(pg, 500);
    assert.equal(await pg.locator('#wpGo:not([hidden])').count(), 0);
  });
  await step('what another device changed meanwhile is kept, and only what was typed here is sent', async () => {
    await open('about');
    await admin.from('coach_pages').update({ offers: 'Changed on the phone.', open: false }).eq('coach_id', me.id);
    await pg.fill('#wpS-about', 'I coach parents with one hour a week.');
    await pg.waitForSelector('#wpGo:not([hidden])', { timeout: 8000 });
    await pg.click('#wpGo');
    await until('the change', async () => (await row()).about === 'I coach parents with one hour a week.');
    assert.equal((await row()).offers, 'Changed on the phone.');
    assert.equal((await row()).open, false);
    // a draft waiting here is laid over a newer page, not in place of it
    await pg.fill('#wpS-about', 'I coach busy parents.');
    await pg.waitForSelector('#wpGo:not([hidden])', { timeout: 8000 });
    await settle(pg, 1500);
    await admin.from('coach_pages').update({ offers: 'Changed again.', open: true }).eq('coach_id', me.id);
    await again();
    await open('about');
    assert.equal(await pg.inputValue('#wpS-about'), 'I coach busy parents.');
    await open('offers');
    assert.equal(await pg.inputValue('#wpS-offers'), 'Changed again.');
    await pg.click('#wpGo');
    await until('both', async () => (await row()).about === 'I coach busy parents.');
    assert.equal((await row()).offers, 'Changed again.');
  });
  await step('coming back to My page shows what another device changed', async () => {
    await pg.click('#mqTabs [data-v="promote"]');
    await admin.from('coach_pages').update({ headline: 'A new line from the phone' }).eq('coach_id', me.id);
    await pg.click('#mqTabs [data-v="page"]');
    await until('the new line', async () => (await pg.inputValue('#wpH')) === 'A new line from the phone');
    assert.equal(await pg.locator('#wpGo:not([hidden])').count(), 0, 'and nothing here says it is waiting');
  });
  await step('a booking link typed without https:// is mended, and what is no address is said', async () => {
    await open('booking');
    if (!(await pg.locator('#mqBook').count())) return console.log('      (Ember’s own booking is on)');
    await pg.fill('#mqBook', 'calendly.com/aoife');
    await pg.press('#mqBook', 'Tab');
    assert.equal(await pg.inputValue('#mqBook'), 'https://calendly.com/aoife');
    await pg.fill('#mqBook', 'ask me');
    await pg.press('#mqBook', 'Tab');
    assert.match(await pg.innerText('body'), /not a web address/);
    await pg.fill('#mqBook', '');
    await pg.press('#mqBook', 'Tab');
    await settle(pg, 1500);
  });
  await step('leaving and coming back keeps what is typed, and the old address leads to the new', async () => {
    await pg.click('#mqTabs [data-v="promote"]');
    await pg.waitForSelector('#mqStart');
    await pg.click('#mqTabs [data-v="page"]');
    await pg.waitForSelector('#mkpState');
    await act(pg, 'mqAddr');
    await pg.fill('#mqSlug', slug + '-b');
    await pg.click('#mqAddrGo');
    await until('the address', async () => (await row()).slug === slug + '-b');
    assert.match(await pg.innerText('#mkpState'), new RegExp(slug + '-b'));
  });
  await step('a promotion’s link brings a lead who counts on Promote and opens in Sales', async () => {
    await pg.click('#mqTabs [data-v="promote"]');
    await pg.click('#mqStart [data-k="places"]');
    await pg.click('#mqGo');
    // Ember AI is not here on a local database: it says so and lays the days out to write by hand
    await pg.click('[data-act="aiYes"]', { timeout: 5000 }).catch(() => {});
    await pg.waitForSelector('#mqOne', { timeout: 40000 });
    const link = await (async () => {
      let l = null;
      await until('its link', async () => {
        l = ((await admin.from('coach_page_links').select('code, label').eq('coach_id', me.id)).data || []).find(x =>
          /places/.test(x.code),
        );
        return !!l;
      });
      return l.code;
    })();
    const { error } = await admin.from('coach_leads').insert({
      ws: me.id,
      first: 'Orla',
      last: 'Dunne',
      stage: 'new',
      src: 'post',
      src_tag: link,
      consent: { v: 'lead-1' },
    });
    if (error) throw error;
    await L.fresh(pg, true);
    await L.coachView(pg);
    await act(pg, 'tab', { tab: 'mkt' });
    await pg.waitForSelector('#mqWhat .mq-pm');
    await until('one lead', async () => /1 lead/.test(await pg.innerText('#mqWhat')));
    await shot('promote-1440');
    await pg.click('#mqWhat .mq-pm');
    await pg.click('#mqSee');
    await pg.waitForSelector('#snTable tbody tr');
    assert.match(await pg.innerText('#snTable'), /Orla/);
    await shot('sales-1440');
  });
  await step('a post waiting to go gets its link once the page has one to give', async () => {
    await act(pg, 'tab', { tab: 'mkt' });
    if (!(await pg.locator('#mqOne').count())) await pg.click('#mqWhat .mq-pm');
    const piece = await pg.$eval('.mq-row .mq-what[data-act="mqOpen"]', e => e.dataset.id);
    await pg.click('.mq-row .mq-what[data-act="mqOpen"]');
    await pg.waitForSelector('#mqEd');
    const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    await pg.fill('#mqW', 'Places are open.');
    await pg.fill('#mqD', day);
    await pg.click('#mqKeep');
    await settle(pg, 900);
    const { error } = await admin.from('coach_posts').insert({
      coach_id: me.id,
      piece,
      k: 'post',
      at: new Date(Date.now() + 3 * 864e5).toISOString(),
      words: 'Places are open.',
    });
    if (error) throw error;
    await L.fresh(pg, true);
    await L.coachView(pg);
    await act(pg, 'tab', { tab: 'mkt' });
    await until('its link', async () =>
      /^Places are open\.\n\nhttps?:/.test(
        (await admin.from('coach_posts').select('words').eq('coach_id', me.id).single()).data.words,
      ),
    );
  });
  for (const [w, theme] of [
    [320, 'light'],
    [390, 'dark'],
    [1280, 'dark'],
    [1440, 'light'],
  ])
    await step(`My page fits at ${w} px, ${theme}`, async () => {
      await pg.setViewportSize({ width: w, height: w < 500 ? 780 : 900 });
      await pg.emulateMedia({ colorScheme: theme });
      await again();
      for (const [n, go] of [
        ['closed', null],
        ['head', () => open('head')],
        ['booking', () => open('booking')],
        ['offers', () => open('offers')],
        ['enquiry', () => open('enquiry')],
      ]) {
        if (go) await go();
        const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(over <= 0, `${n} is ${over} px wider than the screen`);
      }
      await shot(`page-${w}`);
      if (w < 500) {
        await pg.click('#mqSee');
        await settle(pg, 700);
        assert.ok(await pg.isVisible('#wpPv'));
        await shot(`see-${w}`);
        const wide = await pg.evaluate(() =>
          [...document.querySelectorAll('#mkPage *')]
            .filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.wp-pvf iframe'))
            .slice(0, 4)
            .map(e => `${e.tagName}.${e.className}#${e.id} ${Math.round(e.getBoundingClientRect().right)}`),
        );
        assert.deepEqual(wide, []);
        assert.equal(await pg.evaluate(() => scrollX), 0);
      }
    });
  await step('no page error on the way', async () => assert.deepEqual(errors, []));
} catch (e) {
  fails++;
  console.log('FAIL', String((e && e.stack) || e).slice(0, 600));
} finally {
  if (me.id) await admin.auth.admin.deleteUser(me.id).catch(() => {});
  if (was) await admin.from('ember_settings').update({ value: was.value }).eq('key', 'pages_public');
  await L.stop();
}
process.exit(fails ? 1 : 0);
