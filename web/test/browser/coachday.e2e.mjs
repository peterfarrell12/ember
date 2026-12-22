// An established coach's ordinary day (22 December 2026), in a real browser on the Sample clients: Needs you with
// each thing said once and the check-in that has waited longest first, a client opened from a list and the way back
// to the same place in it, reviewing in the order of the Check-ins page, Escape and an open menu, and on a phone
// one person found in the list and a check-in read before the reply is written.
//   node web/test/browser/coachday.e2e.mjs  (after a build)
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const s = await serve(8869),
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
const go = async (pg, tab) => {
  await act(pg, 'tab', { tab });
  await settle(pg, 500);
};

// short, so the lists are long enough to scroll
const desk = await coachPage(br, s.url, { width: 1440, height: 620 });
await step('Needs you: no row says the same thing twice, and a late check-in is one reason and not two', async () => {
  await go(desk, 'home');
  const rows = await desk.$$eval('#coQueue .dh-row', a => a.map(r => r.innerText));
  assert.ok(rows.length >= 3, rows.length + ' rows');
  for (const r of rows) {
    const lines = r
      .split('\n')
      .map(x => x.trim())
      .filter(x => x.length > 12);
    assert.equal(new Set(lines).size, lines.length, r);
    const last = (r.match(/last week/g) || []).length + (r.match(/nothing after it/g) || []).length;
    assert.ok(last <= 1, 'the end of a programme is said once: ' + r);
  }
});
await step('a client opened from far down a list: the way back names the page and keeps the place', async () => {
  await go(desk, 'home');
  const row = desk.locator('#coQueue [data-act="coClient"]').last();
  await row.scrollIntoViewIfNeeded();
  const y = await desk.$eval('#main', m => Math.round(m.scrollTop));
  assert.ok(y > 40, 'scrolled to ' + y);
  await row.click();
  await desk.waitForSelector('.cc-back');
  assert.match(await desk.innerText('.cc-back'), /Coach Command/);
  await desk.click('.cc-back');
  await desk.waitForSelector('.scrim.pg', { state: 'detached' });
  await settle(desk, 400);
  assert.ok(await desk.locator('#coQueue').count(), 'on Coach Command again');
  assert.ok(Math.abs((await desk.$eval('#main', m => m.scrollTop)) - y) < 4, 'at the same place');
});
await step('from the clients table the way back still says Clients', async () => {
  await go(desk, 'clients');
  await desk.click('#cdBody tr[data-act="coClient"] >> nth=1');
  await desk.waitForSelector('.cc-back');
  assert.match(await desk.innerText('.cc-back'), /Clients/);
});
await step('Escape with a menu open closes the menu and leaves the page', async () => {
  await desk.click('[data-act="chSetUp"]');
  await desk.waitForSelector('.menu');
  await desk.keyboard.press('Escape');
  await desk.waitForSelector('.menu', { state: 'detached' });
  assert.equal(await desk.locator('.scrim.pg').count(), 1, 'the client is still open');
  await desk.click('.cc-back');
});
await step('reviewing goes through the Check-ins page in the order it lists them', async () => {
  await go(desk, 'inbox');
  await desk.waitForSelector('.ckq-list .ckq-row');
  const names = await desk.$$eval('.ckq-list .ckq-row', a =>
    a.map(r => r.querySelector('.n').firstChild.textContent.trim()),
  );
  assert.ok(names.length >= 2);
  await desk.click('.ckq-pv [data-act="cgInboxOpen"]');
  await desk.waitForSelector('#ckrBody');
  assert.match(await desk.innerText('.cc-back'), /Check-ins/);
  assert.match(await desk.innerText('#ckrBody'), new RegExp('1 of ' + names.length + ' to answer'));
  assert.ok((await desk.innerText('#ccSw')).includes(names[0]));
  // on a computer, not asked for again underneath while it is open
  assert.equal(await desk.locator('#ovNeeds [data-act="cgCkOpen"]').count(), 0);
  await desk.click('.cc-back');
  await settle(desk, 400);
});
await step('Habits: the count in the side bar is on the Clients switch it is about', async () => {
  await go(desk, 'hbs');
  const n = await desk.$eval('.sb-i[data-tab="hbs"]', b => (b.querySelector('.sb-n') || {}).innerText || '');
  assert.equal((await desk.locator('#hbView .hb-slipn').allInnerTexts()).join(''), n);
});
await step('no errors on the computer', async () => assert.deepEqual(desk.qaErrors, []));

for (const [w, th] of [
  [390, 'light'],
  [320, 'dark'],
]) {
  const ph = await coachPage(br, s.url, { width: w, height: 760, theme: th });
  await step(`on a phone at ${w}: a name typed finds them, and a ready view shows who waits`, async () => {
    await go(ph, 'clients');
    const all = await ph.locator('#cmList .crow').count(),
      box = ph.locator('#cmFind input');
    await box.click();
    await box.pressSequentially('aoife');
    await settle(ph, 200);
    assert.equal(await ph.locator('#cmList .crow').count(), 1);
    assert.equal(await box.inputValue(), 'aoife', 'the box is not drawn again under the keyboard');
    await box.fill('nobody at all');
    assert.match(await ph.innerText('#cmList'), /No client matches that/);
    await box.fill('');
    const chip = ph.locator('#cmFind [data-act="cmReady"]').first(),
      n = +(await chip.locator('.tn').innerText());
    await chip.click();
    await settle(ph, 200);
    assert.equal(await ph.locator('#cmList .crow').count(), n);
    await ph.locator('#cmFind [data-act="cmReady"]').first().click();
    await settle(ph, 200);
    assert.equal(await ph.locator('#cmList .crow').count(), all);
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });
  await step(`on a phone at ${w}: the week and what stands out come before the reply`, async () => {
    await go(ph, 'inbox');
    await ph.locator('[data-act="cgInboxOpen"]').first().click();
    await ph.waitForSelector('#ckrBody');
    const at = await ph.evaluate(() => {
      const y = q => document.querySelector(q).getBoundingClientRect().top;
      return [y('[data-tour="ck.week"]'), y('[data-tour="ck.areas"]'), y('[data-tour="ck.targets"]')].map(
        v => v < y('[data-tour="ck.reply"]'),
      );
    });
    assert.deepEqual(at, [true, true, true]);
    assert.equal(
      await ph.evaluate(() => document.querySelector('#ccBody').scrollWidth <= innerWidth),
      true,
      'nothing runs off the side',
    );
    assert.deepEqual(ph.qaErrors, []);
  });
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
if (results.some(r => r[0] === 'FAIL')) process.exit(1);
