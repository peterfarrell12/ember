// A client's roadmap, the weight over the last seven days and the photo overlay, in a real browser, as someone
// with an account sees them (Cillian's feedback, C12, P13 and P14, December 2026): a sample client's Roadmap
// section in the coach view (where they are, targets against their averages, weight against the plan, events,
// week by week), changing it and adding an event, at 1280, 390 and 320 in light and dark; and the 7-day weight
// figures on the person's own Body view.
//   node web/test/browser/roadmap.e2e.mjs  (after a build)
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
const openSection = async (pg, id, t) => {
  if (await pg.locator('.sb-i[data-tab="clients"]').count()) await pg.click('.sb-i[data-tab="clients"]');
  await pg.click(`[data-act="coClient"][data-id="${id}"] >> nth=0`);
  await pg.waitForSelector('#ccBody .ctabs');
  await pg.click(`[data-act="ccTab"][data-t="${t}"]`);
};
const noSideScroll = async pg =>
  assert.equal(
    await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    true,
    'the page scrolls sideways',
  );

try {
  await step("a sample client's Roadmap: marked Sample, where they are, targets, weight, events", async () => {
    const pg = await open({ width: 1280, coach: true });
    await openSection(pg, 's0', 'road');
    await pg.waitForSelector('.rm-head');
    assert.match(await text(pg, '#rmSample'), /Sample\. Aoife is a sample client[\s\S]*invented/);
    assert.match(await text(pg, '.rm-head'), /Goal \|[\s\S]*Phase 2 of 3: Transform · week 3 of 10 \| 6 of 22 weeks/i);
    assert.equal(await pg.locator('.rm-ph').count(), 3);
    assert.match(
      await text(pg, '#rmVs'),
      /Transform: targets and their averages[\s\S]*Calories[\s\S]*Sessions a week[\s\S]*Weight, kg, expected/,
    );
    assert.match(await text(pg, '#rmEvents'), /Holiday[\s\S]*A week away/);
    assert.ok((await pg.locator('#rmWeight svg.chart, #rmWeight p').count()) > 0);
    await noSideScroll(pg);
    await shot(pg, 'roadmap-coach-1280');
    await pg.context().close();
  });

  await step('changing the roadmap: a goal and a goal weight, then an event', async () => {
    const pg = await open({ width: 1280, coach: true });
    await openSection(pg, 's0', 'road');
    await pg.click('.rm-head [data-act="rmEdit"]');
    await pg.fill('#rmGoal', 'Run a 10k by the summer');
    await pg.fill('#rmGkg', '64');
    await pg.click('[data-act="rmSave"]');
    await pg.waitForFunction(() => /Run a 10k by the summer/.test(document.querySelector('.rm-head').innerText));
    assert.match(await text(pg, '.rm-head'), /Goal weight 64 kg/);
    await pg.click('#rmEvents [data-act="rmEv"]:not([data-id])');
    await pg.fill('#rmeT', 'Wedding');
    await pg.fill('#rmeD', '2027-02-13');
    await pg.fill('#rmeN', 'Plan for the weekend is in your notes');
    await pg.click('[data-act="rmEvSave"]');
    await pg.waitForFunction(() => /Wedding/.test(document.querySelector('#rmEvents').innerText));
    // the sample stays marked as one after a change
    assert.equal(await pg.locator('#rmSample').count(), 1);
    // and Progress has a short card that opens the section
    await pg.click('[data-act="ccTab"][data-t="prog"]');
    await pg.waitForSelector('#pgStrip');
    assert.match(await text(pg, '#ccBody'), /Roadmap \| Open \| Transform, week 3 of 10/);
    await pg.context().close();
  });

  for (const [w, scheme] of [
    [390, 'light'],
    [390, 'dark'],
    [320, 'light'],
    [320, 'dark'],
  ])
    await step(`the Roadmap section at ${w} in ${scheme}`, async () => {
      const pg = await open({ width: w, scheme, coach: true });
      await openSection(pg, 's0', 'road');
      await pg.waitForSelector('.rm-head');
      await noSideScroll(pg);
      await shot(pg, `roadmap-coach-${w}-${scheme}`);
      await pg.context().close();
    });

  await step('the 7-day weight on the person’s own Body view', async () => {
    const pg = await open({ width: 390 });
    await pg.click('#fvProgress [data-tab="progress"]');
    await pview(pg, 'weight');
    await pg.waitForSelector('#pgMeas');
    // a weigh-in today, so the last seven days have one
    await pg.click('#pgMeas [data-act="pgBody"]');
    await pg.fill('#pgKg', '68.4');
    await pg.click('[data-act="pgBodySave"]');
    await pg.waitForSelector('#myWt7');
    assert.match(await text(pg, '#myWt7'), /Latest \| 68\.4 kg \| Today \| 7-day average \| [\d.]+ kg/);
    await noSideScroll(pg);
    await shot(pg, 'weight7-mine-390');
    await pg.context().close();
  });

  await step('photos compared three ways: side by side, slide and overlay', async () => {
    const pg = await open({ width: 390 });
    await pg.click('#fvProgress [data-tab="progress"]');
    await pview(pg, 'weight');
    await pg.waitForSelector('#pgPhotos');
    // two photos, a month apart, drawn on a canvas in the page
    const png = async colour =>
      Buffer.from(
        await pg.evaluate(c => {
          const cv = Object.assign(document.createElement('canvas'), { width: 60, height: 80 });
          const x = cv.getContext('2d');
          x.fillStyle = c;
          x.fillRect(0, 0, 60, 80);
          return cv.toDataURL('image/png').split(',')[1];
        }, colour),
        'base64',
      );
    for (const [colour, back] of [
      ['#d66', 30],
      ['#6a6', 0],
    ]) {
      await pg.click('#pgPhotos [data-act="phAdd"]');
      await pg.setInputFiles('#fileProg', { name: 'p.png', mimeType: 'image/png', buffer: await png(colour) });
      await pg.waitForSelector('#phD');
      await pg.evaluate(n => {
        const d = new Date();
        d.setDate(d.getDate() - n);
        document.querySelector('#phD').value = d.toISOString().slice(0, 10);
      }, back);
      await pg.click('#phGoBtn');
      await pg.waitForTimeout(400);
    }
    await pg.waitForSelector('#pgOverlay');
    await pg.click('#pgOverlay');
    await pg.waitForSelector('#cmpOver');
    assert.equal(await pg.getAttribute('[data-seg="cmpWay"] [data-val="over"]', 'aria-pressed'), 'true');
    await pg.locator('input[data-on="cmpOver"]').fill('30');
    assert.equal(await pg.evaluate(() => document.querySelector('#cmpTop').style.opacity), '0.3');
    assert.equal(await pg.innerText('#cmpOl'), 'Before 30%');
    await shot(pg, 'photo-overlay-390');
    await pg.click('[data-seg="cmpWay"] [data-val="side"]');
    await pg.waitForSelector('#cmpSide');
    assert.equal(await pg.locator('#cmpSide img').count(), 2);
    await pg.click('[data-seg="cmpWay"] [data-val="slide"]');
    await pg.waitForSelector('#cmpBar');
    await noSideScroll(pg);
    await pg.context().close();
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
