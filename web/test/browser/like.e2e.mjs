// A coach's Like on a client's activity, and the finish of a person's own workout, in a real browser as
// someone with an account sees them (08vw-like.js): Like on the dashboard's Recent activity and on a session in
// a client's Training section, kept on the device for a sample client, Comment straight after; and a session
// that ends with a high five, how it felt in plain words and Share, with no 1 to 10 slider in the player.
//   node web/test/browser/like.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8797'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8797/index.html#today';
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
          .slice(0, 4)
          .join(' | '),
    ]);
  }
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a person with a diary, past the first run */
const person = async (width, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab="progress"], .tabs [data-tab="hub"], .sb-i');
  return pg;
};
const coach = async (width, colorScheme = 'light') => {
  const pg = await person(width, colorScheme);
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"] >> nth=0'); // on a phone More is a tab and the chip is hidden
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#dhHead');
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: path.join(process.env.SHOTS, name + '.png') });

for (const [w, scheme] of [
  [1280, 'light'],
  [390, 'dark'],
  [320, 'light'],
]) {
  const pg = await coach(w, scheme);
  await step(`${w}: Recent activity has a Like on each thing a client did, none on an alert`, async () => {
    if (w < 1000) await pg.locator('#cdAct').scrollIntoViewIfNeeded();
    const rows = pg.locator('#cdAct .lk-row');
    assert.ok((await rows.count()) > 0, 'rows');
    assert.ok((await pg.locator('#cdAct .lk-btn').count()) > 0, 'a Like');
    const alerts = await pg.locator('#cdAct .lk-row:has(use[href="#i-alert"]) .lk-btn').count();
    assert.equal(alerts, 0);
    await shot(pg, `like-dash-${w}-${scheme}`);
  });
  await step(`${w}: a Like on a sample client is kept here and says so`, async () => {
    const b = pg.locator('#cdAct .lk-btn').first();
    await b.click();
    await pg.waitForTimeout(200);
    assert.equal(await b.getAttribute('aria-pressed'), 'true');
    assert.match(await b.innerText(), /Liked/);
    const t = await pg.locator('#toasts .toast').last().innerText();
    assert.match(t, /sample/i);
    // no row overflows the card at this width
    const over = await pg.evaluate(() =>
      [...document.querySelectorAll('#cdAct .lk-row')].some(r => r.scrollWidth > r.clientWidth + 1),
    );
    assert.equal(over, false, 'a row is wider than its card');
    await shot(pg, `like-dash-on-${w}-${scheme}`);
  });
  await step(`${w}: the Like stays after a reload, and a second tap takes it back`, async () => {
    await pg.reload();
    await pg.waitForTimeout(1500);
    // a reload on a computer comes back to the screen it was on; Coach Command is a click away
    if (!(await pg.locator('#cdAct').count()))
      await pg.locator('.sb-i[data-tab="home"], nav.tabs [data-tab="home"]').first().click();
    await pg.waitForSelector('#cdAct');
    await pg.waitForTimeout(800);
    const b = pg.locator('#cdAct .lk-btn.on').first();
    assert.equal(await b.count(), 1);
    const n = await pg.locator('#cdAct .lk-btn.on').count();
    await b.click();
    await pg.waitForTimeout(200);
    assert.equal(await pg.locator('#cdAct .lk-btn.on').count(), n - 1);
  });
  await pg.context().close();
}

await step('a session in a client Training section has Like beside Comment', async () => {
  const pg = await coach(1280);
  const row = pg
    .locator('#cdAct .lk-row:has(use[href="#i-dumbbell"]), #cdAct .lk-row:has(use[href="#i-trophy"])')
    .first();
  await row.locator('.crow').click();
  await pg.waitForTimeout(800);
  await pg.click('[data-act="cvTab"][data-t="train"], [data-act="chTab"][data-t="train"], [data-t="train"]');
  await pg.waitForTimeout(600);
  await pg.locator('[data-act="trSess"]').first().click();
  await pg.waitForTimeout(400);
  const b = pg.locator('.sheet .sheet-f .lk-btn');
  assert.equal(await b.count(), 1);
  await b.click();
  await pg.waitForTimeout(200);
  assert.equal(await b.getAttribute('aria-pressed'), 'true');
  await shot(pg, 'like-session-1280');
  await pg.context().close();
});

for (const [w, scheme] of [
  [390, 'light'],
  [320, 'dark'],
]) {
  await step(`${w}: a session ends with a high five, how it felt and Share; the slider is gone`, async () => {
    const pg = await person(w, scheme);
    await pg.goto(APP.replace('#today', '#train'));
    await pg.waitForTimeout(600);
    await pg.locator('[data-act="quickStart"]').first().click();
    await pg.waitForSelector('#wkBody');
    assert.equal(await pg.locator('#wkRpe').count(), 0, 'no 1 to 10 slider');
    await pg.click('[data-act="wkAdd"]');
    await pg.waitForTimeout(400);
    await pg
      .locator(
        '.sheet:last-child [data-act="xbPick"], .sheet:last-child [data-act="pickEx"], .sheet:last-child .xb-row',
      )
      .first()
      .click();
    await pg.waitForTimeout(400);
    if (await pg.locator('[data-act="xbAdd"], [data-act="pickDone"]').count())
      await pg.locator('[data-act="xbAdd"], [data-act="pickDone"]').first().click();
    await pg.waitForSelector('#wkBody .setrow');
    await pg.fill('#wkBody [data-i="0"][data-j="0"][data-f="r"]', '8');
    const wi = pg.locator('#wkBody [data-i="0"][data-j="0"][data-f="w"]');
    if (await wi.count()) await wi.fill('40');
    await pg.click('#wkBody [data-act="wkTick"][data-i="0"][data-j="0"]');
    await pg.waitForTimeout(300);
    await pg.click('[data-act="wkFinish"]');
    // sets still to tick: Ember asks first
    if (await pg.locator('#wkSure').count()) await pg.click('[data-act="wkFinishGo"]');
    await pg.waitForSelector('.cele');
    assert.equal(await pg.locator('.cele .em.high5 use[href="#i-hand"]').count(), 1, 'the hand');
    assert.equal(await pg.locator('.cele .fin-chips .chip').count(), 5);
    assert.equal(await pg.locator('.cele .fin-chips .chip[aria-pressed="true"]').count(), 0, 'nothing picked first');
    assert.equal(await pg.locator('.cele [data-act="finShare"]').count(), 1);
    const over = await pg.evaluate(() => {
      const b = document.querySelector('.cele .box');
      return b.scrollWidth > b.clientWidth + 1;
    });
    assert.equal(over, false);
    await pg.waitForTimeout(900);
    await shot(pg, `finish-${w}-${scheme}`);
    await pg.click('.cele .fin-chips .chip:has-text("Hard")');
    await pg.waitForTimeout(200);
    assert.equal(await pg.locator('.cele .fin-chips .chip[aria-pressed="true"]').innerText(), 'Hard');
    await shot(pg, `finish-felt-${w}-${scheme}`);
    await pg.click('[data-act="celeNext"]');
    await pg.waitForTimeout(500);
    await pg.context().close();
  });
}

for (const [ok, name] of results) console.log(ok, name);
if (errs.length) console.log('page errors:\n  ' + [...new Set(errs)].join('\n  '));
await browser.close();
server.kill();
process.exit(results.some(r => r[0] === 'FAIL') || errs.length ? 1 : 0);
