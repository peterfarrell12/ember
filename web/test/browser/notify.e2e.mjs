// Push notifications in a real browser, with a stand-in for the server (window.__pushStand): a coach's
// Notifications section in Settings (this device, each kind, quiet hours, previews), reached from the bell and
// from Messages and calls; a kind set to Off leaving the bell; and the layout at 390 and 320 wide, light and
// dark, and on a computer. Sending is tested on the server (supabase/tests/push.sql, push-handler.test.mjs).
//   node web/test/browser/notify.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8798'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8798/index.html';
const results = [];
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
          .slice(0, 9)
          .join(' | '),
    ]);
  }
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a coach who agreed to the coach terms and put the set-up aside */
const coach = async (width, height = 800, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    window.__pushStand = true;
  });
  await ctx.grantPermissions(['notifications'], { origin: 'http://127.0.0.1:8798' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP + '#coach-start');
  await pg.waitForSelector('#csAcct');
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1988');
  await pg.click('#csTerms');
  await pg.click('#csAcctGo');
  await pg.waitForSelector('#csRun');
  await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForFunction(() => !document.querySelector('#csRun'));
  await pg.waitForSelector('#dhHead');
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
/* nothing in the section is wider than its own box */
const fits = async pg => {
  const bad = await pg.evaluate(() => {
    const box = document.querySelector('#st-notif');
    const r = box.getBoundingClientRect();
    const out = [...box.querySelectorAll('.st-r, .st-c, .seg, button, select')]
      .filter(e => e.getClientRects().length)
      .filter(e => e.getBoundingClientRect().right > r.right + 1)
      .map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().right));
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page wider than the screen');
    return out;
  });
  assert.deepEqual(bad, []);
  return true;
};
try {
  const pg = await coach(1280);

  await step('on a computer: Settings has Notifications, with this device off until it is turned on', async () => {
    await pg.click('#chipBell');
    await pg.waitForSelector('.bellp [data-act="bellSet"]');
    await pg.click('.bellp [data-act="bellSet"]');
    await pg.waitForSelector('#st-notif');
    assert.match(await pg.innerText('#st-notif'), /Notifications on this computer/);
    assert.equal(await pg.getAttribute('[data-act="pushHere"]', 'aria-checked'), 'false');
    await pg.click('[data-act="pushHere"]');
    await pg.waitForFunction(
      () => document.querySelector('[data-act="pushHere"]').getAttribute('aria-checked') === 'true',
    );
    assert.ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('ember:push') || 'null')));
    assert.ok(await fits(pg));
    await shot(pg, 'notify-1280');
  });

  await step(
    'each kind has its choice: Push, Bell only or Off where the bell has it, a switch where it does not',
    async () => {
      const seg = await pg.locator('[data-act="pushLvl"][data-k="checkin"]').count();
      assert.equal(seg, 3);
      assert.equal(await pg.locator('[data-act="pushFlip"][data-k="msg"]').count(), 1);
      assert.equal(
        await pg.locator('[data-act="pushLvl"][data-k="alert"]').count(),
        2,
        'a client alert is Bell or Off',
      );
      await pg.click('[data-act="pushLvl"][data-k="checkin"][data-v="off"]');
      await pg.waitForFunction(
        () =>
          document
            .querySelector('[data-act="pushLvl"][data-k="checkin"][data-v="off"]')
            .getAttribute('aria-pressed') === 'true',
      );
      await pg.click('[data-act="pushFlip"][data-k="msg"]');
      await pg.waitForFunction(
        () => document.querySelector('[data-act="pushFlip"][data-k="msg"]').getAttribute('aria-checked') === 'false',
      );
    },
  );

  await step('quiet hours and previews', async () => {
    assert.equal(await pg.getAttribute('[data-act="pushQuiet"]', 'aria-checked'), 'true');
    assert.equal(await pg.inputValue('select[data-k="from"]'), '22');
    assert.equal(await pg.inputValue('select[data-k="to"]'), '7');
    await pg.selectOption('select[data-k="to"]', '8');
    await pg.waitForTimeout(200);
    assert.equal(await pg.inputValue('select[data-k="to"]'), '8');
    assert.equal(await pg.getAttribute('[data-act="pushPrev"]', 'aria-checked'), 'false');
    assert.match(await pg.innerText('#st-notif'), /never what they wrote/);
  });

  await step('the search finds it, and Messages and calls points to it', async () => {
    await pg.fill('#stQ', 'quiet');
    await pg.waitForSelector('.st-hits [data-sec="notif"]');
    await pg.fill('#stQ', '');
    await pg.click('.st-nav [data-sec="msg"]');
    await pg.waitForSelector('#st-msg [data-sec="notif"]');
    assert.match(await pg.innerText('#st-msg [data-sec="notif"]'), /On on this device/);
  });

  await step('turning this device off', async () => {
    await pg.click('#st-msg [data-sec="notif"]');
    await pg.click('[data-act="pushHere"]');
    await pg.waitForFunction(() => !localStorage.getItem('ember:push'));
  });
  await pg.context().close();

  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
  ])
    await step(`on a phone, ${w} wide, ${scheme}: the section is a page of its own and fits`, async () => {
      const p = await coach(w, process.env.SHOTS ? 2400 : 800, scheme); // tall for a picture of the whole section
      await p.click('#chipBell');
      await p.waitForSelector('[data-act="bellSet"]');
      await p.click('[data-act="bellSet"]');
      await p.waitForSelector('#st-notif');
      assert.ok(await p.locator('.st-back').count(), 'a way back to Settings');
      await p.click('[data-act="pushHere"]');
      await p.waitForFunction(
        () => document.querySelector('[data-act="pushHere"]').getAttribute('aria-checked') === 'true',
      );
      assert.ok(await fits(p));
      await shot(p, `notify-${w}-${scheme}`);
      if (process.env.SHOTS)
        await p.locator('#st-notif').screenshot({ path: `${process.env.SHOTS}/notify-${w}-${scheme}-all.png` });
      await p.context().close();
    });
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (results.some(r => r[0] === 'FAIL') || errs.length) {
  if (errs.length) console.log('page errors:\n' + errs.join('\n'));
  process.exit(1);
}
console.log(`\n${results.length} steps, all passing`);
