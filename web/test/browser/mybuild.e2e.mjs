// A person's own programme in the coach's builder, in a real browser (Peter, 10 December 2026): "Make my own"
// opens the builder as a page under Fitness, with tempo, reps in reserve, set types, groups and clocks and none of
// the coach's parts; Done saves it to the person's own programmes and starts it; Edit opens it again.
//   node web/test/browser/mybuild.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8823'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8823/index.html#today';
const results = [];
let cur = null; // the page in front, for a picture of a step that fails
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    if (process.env.FAILSHOT && cur)
      await cur.screenshot({ path: `${process.env.FAILSHOT}/fail-${results.length}.png` }).catch(() => {});
    results.push([
      'FAIL',
      name +
        '\n      ' +
        String(e && e.message)
          .split('\n')
          .slice(0, process.env.LINES ? 30 : 4)
          .join(' | '),
    ]);
  }
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const asked = []; // every request to a video site, to show none is made before the tap
const open = async (width, height = 900, { guided = true, colorScheme = 'light' } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(g => {
    localStorage.setItem('ember:device-only', '1');
    if (g) localStorage.setItem('ember:guided', '1');
    window.__libStand = { items: [], sends: [] };
  }, guided);
  // the video site is stood in for, and what is asked of it is written down
  await ctx.route(/youtube|ytimg|vimeo/, route => {
    asked.push(route.request().url());
    route.fulfill({ contentType: 'text/html', body: '<p>video</p>' });
  });
  const pg = await ctx.newPage();
  cur = pg;
  pg.setDefaultTimeout(10000);
  pg.on('pageerror', e => errs.push(String(e)));
  if (process.env.LINES) pg.on('console', m => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="train"], .sb-i');
  return pg;
};
/* press something that has no button on the screen in front */
const act = (pg, a, d = {}) =>
  pg.evaluate(
    ([a, d]) => {
      const b = document.createElement('button');
      b.dataset.act = a;
      Object.assign(b.dataset, d);
      document.body.appendChild(b);
      b.click();
      b.remove();
    },
    [a, d],
  );
const coach = async pg => {
  await act(pg, 'modeGo', { m: 'coach' });
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#dhHead, #main');
  await pg.waitForTimeout(2600);
};
const shot = async (pg, name, full = false) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(450);
  await pg.mouse.move(0, 0);
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
};
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ');
const row = n => `.pb-row:not(.lb-rh) >> nth=${n}`;
const letters = pg => pg.$$eval('.pb-row:not(.lb-rh) .pb-l', els => els.map(e => e.textContent));
/* drag builder row `from` onto row `to`: its lower half when `after`, else its upper half */
const drag = (pg, from, to, after) =>
  pg.evaluate(
    ([from, to, after]) => {
      const rows = document.querySelectorAll('.pb-row:not(.lb-rh)'),
        a = rows[from],
        b = rows[to],
        r = b.getBoundingClientRect(),
        dt = new DataTransfer(),
        at = {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: r.left + 80,
          clientY: after ? r.bottom - 4 : r.top + 4,
        };
      a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      b.dispatchEvent(new DragEvent('dragover', at));
      b.dispatchEvent(new DragEvent('drop', at));
      a.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    },
    [from, to, after],
  );
const stored = (pg, re) => pg.evaluate(src => new RegExp(src).test(localStorage.getItem('mockdb') || ''), re.source);

try {
  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
    [1280, 'light'],
    [1440, 'dark'],
  ].filter(x => !process.env.ONLY || process.env.ONLY == x[0])) {
    const pg = await open(w, 900, { colorScheme: scheme });
    const fitness = async () => {
      if (w >= 1000) await pg.click('.sb-i[data-tab="train"]');
      else await pg.click('nav.tabs [data-tab="train"]');
    };

    await step(`${w} ${scheme}: Make my own opens the coach's builder as a page under Fitness`, async () => {
      await fitness();
      await act(pg, 'progs');
      await pg.click('[data-act="progNew"]');
      await pg.waitForSelector('.pb-me #lbBuild.pb');
      assert.equal(await pg.locator('.sheet #peBody').count(), 0, 'not the older sheet');
      assert.match(await text(pg, '.lb-bh'), /Fitness/);
      assert.equal(await pg.locator('.lb-tags, .lb-foldin').count(), 0, 'no tags or folders');
      const lit = w >= 1000 ? '.sb-i[data-tab="train"][aria-current]' : 'nav.tabs [data-tab="train"][aria-current]';
      assert.equal(await pg.locator(lit).count(), 1, 'Fitness stays lit');
      await shot(pg, `${w}-${scheme}-top`);
    });

    await step(`${w} ${scheme}: tempo, reps in reserve, set types, a superset and an EMOM, for yourself`, async () => {
      await pg.fill('.lb-name', 'My upper day');
      for (const id of ['incline', 'cablerow', 'latraise', 'latpull', 'bike', 'kbswing'])
        await act(pg, 'lbAddX', { id });
      await pg.waitForFunction(() => document.querySelectorAll('.pb-row:not(.lb-rh)').length === 6);
      assert.equal(await pg.locator('.pb-vid').count(), 0, 'no demo video slot for a person');
      if (await pg.locator('[data-act="pbDet"][aria-expanded="false"]').count()) await pg.click('[data-act="pbDet"]');
      await pg.click('#pbShows [data-f="tempo"]');
      await pg.click('#pbShows [data-f="rir"]');
      assert.match(await text(pg, '#pbShows'), /Your workout shows both/);
      assert.doesNotMatch(await text(pg, '#lbBuild'), /client/i);
      await pg.selectOption(`${row(0)} >> select.pb-st`, 'drop');
      await pg.fill(`${row(0)} >> [data-f="rir"]`, '1-2');
      await pg.fill(`${row(0)} >> [data-f="tempo"]`, '3-1-1');
      await pg.click(`${row(1)} >> .lb-pair`);
      await pg.selectOption(`${row(4)} >> select.pb-st`, 'emom');
      await pg.click(`${row(4)} >> .lb-pair`);
      assert.deepEqual(await letters(pg), ['A', 'B1', 'B2', 'C', 'D1', 'D2']);
      assert.ok(await fits(pg), 'nothing runs off the side');
      await pg.evaluate(() => (document.querySelector('#main').scrollTop = 0));
      await shot(pg, `${w}-${scheme}-filled`);
      await shot(pg, `${w}-${scheme}-mybuild`, true);
    });

    await step(`${w} ${scheme}: a finisher, and the exercise sheet with the same fields`, async () => {
      await act(pg, 'pbFin', { i: '0' });
      await pg.waitForSelector('[data-act="pbFinGo"], .sheet');
      await shot(pg, `${w}-${scheme}-finisher`);
      await pg.keyboard.press('Escape');
      await pg.waitForTimeout(300);
      await act(pg, 'peItem', { i: '0', j: '0' });
      await pg.waitForSelector('#piRir');
      assert.equal(await pg.locator('#piU').count(), 0, 'no demo link');
      assert.equal(await pg.inputValue('#piRir'), '1-2');
      assert.equal(await pg.inputValue('#piTp'), '3-1-1');
      assert.match(await text(pg, '.sheet'), /You can swap it for/);
      await pg.click('[data-act="piOk"]');
      await pg.waitForSelector('#piRir', { state: 'detached' });
      assert.equal(await pg.inputValue(`${row(0)} >> [data-f="rir"]`), '1-2', 'Done keeps what was set');
    });

    await step(`${w} ${scheme}: Done saves it to Fitness and starts it`, async () => {
      await pg.waitForTimeout(1500); // autosave
      assert.match(await text(pg, '#lbBuild'), /Saved/);
      await pg.click('#lbEdSave');
      // starting a programme asks for its training days
      await pg.waitForSelector('#fdBody');
      await pg.click('.sheet-f [data-act="close"]');
      await pg.waitForSelector('#fdBody', { state: 'detached' });
      assert.equal(await pg.locator('#lbBuild').count(), 0);
      assert.ok(await stored(pg, /"n":"My upper day"/));
      assert.ok(await stored(pg, /"st":"emom"/));
      assert.ok(await stored(pg, /"rir":"1-2"/));
      assert.ok(await stored(pg, /"show":\{"tempo":true,"rir":true\}/));
      assert.ok(
        await pg.evaluate(() => /"prog":\{"id":"[^"]+"/.test(localStorage.getItem('mockdb') || '')),
        'it is the programme under way',
      );
    });

    await step(`${w} ${scheme}: Edit opens it in the builder again, as saved`, async () => {
      await act(pg, 'progs');
      await pg.waitForSelector('.sheet');
      const id = await pg.evaluate(() => {
        const m = (localStorage.getItem('mockdb') || '').match(/"prog":\{"id":"([^"]+)"/);
        return m && m[1];
      });
      await act(pg, 'progEdit', { id });
      await pg.waitForSelector('.pb-me #lbBuild.pb');
      assert.equal(await pg.inputValue('.lb-name'), 'My upper day');
      assert.deepEqual(await letters(pg), ['A', 'B1', 'B2', 'C', 'D1', 'D2']);
      // leaving by a tab lets the builder go; Fitness is drawn
      await fitness();
      await pg.waitForSelector('#lbBuild', { state: 'detached' });
    });
    await pg.context().close();
  }

  const old = await open(390, 844, { guided: false });
  await step('the device-only mode keeps the older sheet', async () => {
    await old.click('nav.tabs [data-tab="train"]');
    await act(old, 'progNew');
    await old.waitForSelector('#peBody');
    assert.equal(await old.locator('#lbBuild').count(), 0);
  });
  await old.context().close();

  await step('nothing threw', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}

for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
