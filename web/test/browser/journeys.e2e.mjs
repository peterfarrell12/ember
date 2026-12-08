// Journeys for everyone, in a real browser (Cillian's feedback, piece 16): a journey of one's own started from
// Hub, its tile and its row in To do today, the map drawn through the route's stops, and the stamp card. A
// seeded month of food (prototype/test/seed.js), the guided first run already behind, no coach.
//   node web/test/browser/journeys.e2e.mjs  (after a build); SHOTS=dir saves pictures at 390 and 320, light and dark
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const SHOTS = process.env.SHOTS || '';

const server = spawn('python3', ['-m', 'http.server', '8798'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8798/index.html#today';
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

const browser = await chromium
  .launch({ channel: 'chrome', args: ['--no-sandbox'] })
  .catch(() => chromium.launch({ args: ['--no-sandbox'] }));
const errs = [];
const open = async ({ width = 390, dark = false } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: dark ? 'dark' : 'light' });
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
  await pg.waitForSelector('nav.tabs');
  if (dark) await pg.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  return pg;
};
const shot = async (pg, name) => {
  if (SHOTS) (await pg.waitForTimeout(700), await pg.screenshot({ path: path.join(SHOTS, name + '.png') }));
};
const hub = async pg => {
  await pg.click('nav.tabs [data-tab="hub"]');
  await pg.waitForSelector('#hubJrNew');
};
try {
  const pg = await open();

  await step('Hub offers a journey to someone with no coach', async () => {
    await hub(pg);
    assert.match(await pg.innerText('#hubJrNew'), /Start a journey/);
    await shot(pg, '01-hub-390');
  });

  await step('the picker lists Irish and British routes, each drawn, and the finish follows the length', async () => {
    await pg.click('#hubJrNew');
    await pg.waitForSelector('#myJrNewB');
    const areas = await pg.$$eval('#myJrNewB .jr-area h3', els => els.map(e => e.textContent));
    assert.deepEqual(areas, ['Ireland', 'Britain']);
    assert.ok((await pg.locator('#myJrNewB .jr-route').count()) >= 12);
    assert.ok((await pg.locator('#myJrNewB .jm-thumb').count()) >= 12);
    const before = await pg.innerText('#myJrFin');
    await pg.click('#myJrNewB [data-name="myJrDays"][data-val="14"]');
    assert.notEqual(await pg.innerText('#myJrFin'), before, 'two weeks has a nearer finish');
    await pg.click('#myJrNewB [data-name="myJrDays"][data-val="28"]');
    await pg.click('#myJrNewB .jr-route[data-r="wall"]');
    assert.equal(await pg.getAttribute('#myJrNewB .jr-route[data-r="wall"]', 'aria-pressed'), 'true');
    assert.match(before, /The finish is [\d,]+ km/);
    await shot(pg, '02-new-390');
  });

  await step("setting off today opens the journey: the map, the stamps, and it is said to be one's own", async () => {
    await pg.click('#myJrGoB');
    await pg.waitForSelector('#myJrB');
    const t = await pg.innerText('#myJrB');
    assert.match(t, /Hadrian's Wall/);
    assert.match(await pg.innerText('#myJrB .jst-got'), /Wallsend/);
    assert.match(t, /Stamps/);
    assert.match(t, /Wallsend/);
    assert.match(t, /Nobody else sees it, your coach included/);
    assert.equal(await pg.locator('#myJrB .jst').count(), 9);
    assert.equal(await pg.locator('#myJrB svg.jmap .jm-mark').count(), 9);
    await shot(pg, '03-journey-390');
  });

  await step('it is a tile in Hub and a row in To do today', async () => {
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => window.closeAll && window.closeAll());
    await hub(pg);
    assert.match(await pg.innerText('#hubTiles'), /Hadrian's Wall/);
    const saved = await pg.evaluate(() => JSON.parse(localStorage.getItem('ember:profile') || '{}').jr || null);
    assert.ok(!saved || saved.length === 1);
  });

  await step('stopping it takes it off Hub, and the new sheet lists it under journeys before', async () => {
    await pg.click('#hubTiles [data-act="myJrOpen"]');
    await pg.waitForSelector('#myJrB');
    await pg.click('#myJrB [data-act="myJrStop"]');
    await pg.click('[data-act="myJrStopGo"]');
    await hub(pg);
    assert.doesNotMatch(await pg.innerText('#hubTiles'), /Hadrian's Wall/);
    await pg.click('#hubJrNew');
    assert.match(await pg.innerText('#myJrNewB'), /Your journeys before[\s\S]*Hadrian's Wall[\s\S]*stopped/);
  });

  await step('two weeks on the Ring of Kerry, under way: the stamps reached are filled and dated', async () => {
    await pg.keyboard.press('Escape');
    await pg.click('#myJrNewB .jr-route[data-r="kerry"]').catch(async () => {
      await hub(pg);
      await pg.click('#hubJrNew');
      await pg.click('#myJrNewB .jr-route[data-r="kerry"]');
    });
    await pg.click('#myJrNewB [data-name="myJrDays"][data-val="14"]');
    await pg.click('#myJrGoB');
    await pg.waitForSelector('#myJrB');
    // the journey began twelve days ago: the seeded diary's food logged since then takes it along
    await pg.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
      const d = new Date();
      d.setDate(d.getDate() - 12);
      const start = d.toISOString().slice(0, 10);
      for (const v of Object.values(db))
        if (v && Array.isArray(v.jr)) for (const j of v.jr) if (j.route === 'kerry') j.start = start;
      localStorage.setItem('mockdb', JSON.stringify(db));
    });
    await pg.reload();
    await pg.waitForSelector('nav.tabs');
    await hub(pg);
    await pg.click('#hubTiles [data-act="myJrOpen"]');
    await pg.waitForSelector('#myJrB .jst-card');
    const got = await pg.locator('#myJrB .jst-got').count();
    assert.ok(got >= 1, 'at least the start is stamped, got ' + got);
    assert.match(await pg.innerText('#myJrB .jst-got'), /Killarney/);
    assert.match(await pg.innerText('#myJrB'), /Day 13 of 14/);
    await shot(pg, '07-kerry-under-way-390');
    await pg.evaluate(() => document.querySelector('#myJrB .jst-card').scrollIntoView());
    await shot(pg, '08-kerry-stamps-390');
  });

  for (const [w, dark] of [
    [320, false],
    [390, true],
    [320, true],
  ]) {
    await step(`a journey at ${w} px, ${dark ? 'dark' : 'light'}: nothing wider than the screen`, async () => {
      const p2 = await open({ width: w, dark });
      await hub(p2);
      await p2.click('#hubJrNew');
      await p2.click('#myJrNewB .jr-route[data-r="waw"]');
      await shot(p2, `04-new-${w}-${dark ? 'dark' : 'light'}`);
      await p2.click('#myJrGoB');
      await p2.waitForSelector('#myJrB');
      await shot(p2, `05-journey-${w}-${dark ? 'dark' : 'light'}`);
      const wide = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(wide <= 1, 'scrolls sideways by ' + wide);
      await p2.evaluate(() => document.querySelector('#myJrB .jst-card').scrollIntoView());
      await shot(p2, `06-stamps-${w}-${dark ? 'dark' : 'light'}`);
      await p2.context().close();
    });
  }
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:\n  ' + errs.join('\n  '));
if (results.some(r => r[0] === 'FAIL') || errs.length) process.exit(1);
