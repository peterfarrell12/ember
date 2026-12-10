// Progress beyond weight, in a real browser, as someone with an account sees it: a sample client's Progress in
// the coach view (period, what changed, measurements, photos, strength, sleep), the same view on a phone, and
// the person's own Body view under Progress with one sheet for every body stat.
//   node web/test/browser/progress.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
// a part of Progress: a door on the summary, the list beside the page on a computer, or the switcher in a
// section's header on a phone
const pview = async (p, v) => {
  if (!(await p.locator(`[data-act="pview"][data-v="${v}"]`).count())) await p.click('[data-act="prSwitch"]');
  await p.click(`[data-act="pview"][data-v="${v}"] >> nth=0`);
};

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8794'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8794/index.html#today';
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
/* a person with a diary, past the first run; switched to the coach view if asked */
const open = async ({ width = 390, scheme = 'light', coach = false } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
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
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  if (coach) {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="modeGo"][data-m="coach"]');
    await pg.waitForTimeout(600);
    if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  }
  return pg;
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const openProgress = async (pg, id) => {
  if (await pg.locator('.sb-i[data-tab="clients"]').count()) await pg.click('.sb-i[data-tab="clients"]');
  await pg.click(`[data-act="coClient"][data-id="${id}"] >> nth=0`);
  await pg.waitForSelector('#ccBody .ctabs');
  await pg.click('[data-act="ccTab"][data-t="prog"]');
  await pg.waitForSelector('#pgStrip');
};
const noSideScroll = async pg =>
  assert.equal(
    await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    true,
    'the page scrolls sideways',
  );

try {
  await step(
    "a sample client's Progress: marked Sample, with what changed across body, strength and sleep",
    async () => {
      const pg = await open({ width: 1280, coach: true });
      await openProgress(pg, 's0');
      assert.match(await text(pg, '#pgSample'), /Sample figures\. Aoife is a sample client[\s\S]*invented/);
      const strip = await text(pg, '#pgStrip');
      assert.match(strip, /Weight, trend \| [\d.]+ kg \| [+−]?[\d.]+ kg over 12 weeks/);
      assert.match(strip, /Waist \| [\d.]+ cm/);
      assert.match(strip, /All measurements \| [+−]?[\d.]+ cm \| Across 5 sites/);
      assert.match(strip, /best \| \d+ kg \| [+−]?\d+ kg, Estimate/);
      assert.match(strip, /Sleep a night \| \dh \d+/);
      assert.match(await text(pg, '#pgMeas'), /Waist[\s\S]*Hips[\s\S]*Body fat \| [\d.]+% to [\d.]+%/);
      assert.equal(await pg.locator('#pgMeas svg.chart').count(), 6);
      assert.match(await text(pg, '#pgStr'), /Strength \| Estimate[\s\S]*Weight lifted each week[\s\S]*not tested/i);
      assert.match(await text(pg, '#pgSleep'), /Sleep a night[\s\S]*Resting heart rate[\s\S]*not a diagnosis/);
      assert.match(await text(pg, '#pgPhotos'), /No photos here yet\.[\s\S]*Sample clients have no photos/);
      await shot(pg, 'progress-coach-1280');
      // four weeks: the same parts over a shorter span
      await pg.click('[data-act="pgPer"][data-p="4"]');
      await pg.waitForFunction(() => /over 4 weeks/.test(document.querySelector('#pgStrip').innerText));
      // since they started: offered because a sample client has a start date
      await pg.click('[data-act="pgPer"][data-p="since"]');
      await pg.waitForFunction(() => /since /.test(document.querySelector('#pgStrip').innerText));
      await pg.setViewportSize({ width: 1440, height: 900 });
      await noSideScroll(pg);
      await shot(pg, 'progress-coach-1440');
      await pg.context().close();
    },
  );

  for (const [width, scheme] of [
    [390, 'light'],
    [320, 'dark'],
    [390, 'dark'],
    [320, 'light'],
  ])
    await step(`on a phone, ${width} wide in ${scheme}: the same section, nothing off the side`, async () => {
      const pg = await open({ width, scheme, coach: true });
      await openProgress(pg, 's1');
      await pg.waitForSelector('#pgMeas svg.chart');
      await noSideScroll(pg);
      await shot(pg, `progress-coach-${width}-${scheme}`);
      await pg.context().close();
    });

  await step("the person's own Body view: one sheet logs weight, measurements and body fat", async () => {
    const pg = await open({ width: 390 });
    await pg.click('.tabs [data-tab="today"]');
    await pg.click('#fvProgress [data-tab="progress"]');
    await pview(pg, 'weight');
    await pg.waitForSelector('#pgMeas');
    assert.match(await pg.innerText('#nvProgress'), /Body/);
    assert.match(await text(pg, '#pgMeas'), /Measurements \| Log body stats/);
    await pg.click('#pgMeas [data-act="pgBody"]');
    await pg.fill('#pgFat', '22.5');
    await pg.fill('#pgMWaist', '88');
    await pg.fill('#pgMArm', '35');
    await pg.click('[data-act="pgBodySave"]');
    await pg.waitForSelector('.toast:has-text("Saved")');
    await pg.waitForFunction(() => /Waist[\s\S]*88 cm/.test(document.querySelector('#pgMeas').innerText));
    assert.match(await text(pg, '#pgMeas'), /Body fat \| 22\.5%/);
    await pg.waitForSelector('#pgStrip');
    assert.match(await text(pg, '#pgStrip'), /Waist \| 88 cm \| Measured once in the period/);
    await noSideScroll(pg);
    await shot(pg, 'progress-mine-390');
    await pg.setViewportSize({ width: 1280, height: 900 });
    await noSideScroll(pg);
    await shot(pg, 'progress-mine-1280');
    await pg.context().close();
  });

  await step("the device-only mode the older tests use keeps Weight and the prototype's Progress", async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
    await ctx.addInitScript(() => localStorage.setItem('ember:device-only', '1'));
    const p = await ctx.newPage();
    await p.goto(APP);
    await p.waitForSelector('.tabs [data-tab="today"]');
    await p.click('.tabs [data-tab="today"]');
    await p.click('.tabs [data-tab="progress"]');
    assert.equal(await p.innerText('[data-act="pview"][data-v="weight"]'), 'Weight');
    await ctx.close();
  });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
