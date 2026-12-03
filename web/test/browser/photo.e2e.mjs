// A meal photo read ingredient by ingredient, in a real browser: every ingredient on its own row, how each
// amount was reached, the second guess where Ember AI was unsure, raw to cooked for rice, and adding what a
// photo cannot show. Ember AI is scripted (prototype/test/mock.js, with a photo reply added here).
//   node web/test/browser/photo.e2e.mjs  (after a build)        SHOTS=dir keeps screenshots
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const SHOTS = process.env.SHOTS || '';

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

/* What Ember AI is scripted to see: ingredients laid out before cooking, as in the owner's example. */
const reply = () => {
  window.claude.use('sample').then(sample => {
    const was = sample.json;
    sample.json = async (input, o) => {
      if (!/shelf ticket/.test(input) || !/laid out/.test(input)) return was(input, o);
      window.__photoPrompt = input;
      const it = (name, grams, amount, k, p, c, f, more) => ({
        name,
        brand: '',
        packaged: false,
        known: false,
        grams,
        amount,
        kcal100: k,
        p100: p,
        c100: c,
        f100: f,
        meal: '',
        ...more,
      });
      return [
        it('eggs, chicken, whole, raw', 116, '2 eggs', 131, 12.6, 0, 9, {
          state: 'raw',
          how: 'count',
          count: 2,
          alt: '',
          box: [0.05, 0.1, 0.3, 0.4],
        }),
        it('white basmati rice, raw', 200, '1 bowl', 351, 8, 84, 0.5, {
          state: 'raw',
          how: 'mound',
          count: null,
          alt: '',
          box: [0.4, 0.1, 0.7, 0.45],
        }),
        it('mushrooms, white, raw', 150, 'a handful', 8, 1, 0.3, 0.2, {
          state: 'raw',
          how: 'mix',
          count: null,
          alt: 'beef mince, raw',
          box: [0.1, 0.5, 0.45, 0.9],
        }),
        it('peppers, red, raw', 120, '1 pepper', 21, 0.8, 4.3, 0.2, {
          state: 'raw',
          how: 'mix',
          count: null,
          alt: '',
          box: [0.5, 0.55, 0.8, 0.9],
        }),
        it('mint, fresh', 3, 'a few leaves', 43, 3.8, 5.3, 0.7, {
          state: 'raw',
          how: 'trace',
          count: null,
          alt: '',
          box: 'nowhere',
        }),
      ];
    };
  });
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async (width = 390, height = 844, scheme = 'light') => {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
  await ctx.addInitScript(() => localStorage.setItem('ember:device-only', '1'));
  for (const f of ['seed.js', 'seed3.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(reply);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('.hero2');
  return pg;
};
const photo = async (pg, note) => {
  await pg.click('.fab');
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-act="photo"]')]);
  await fc.setFiles([proto + 'p1.jpg']);
  await pg.waitForSelector('#phThumbs img');
  await pg.fill('#phNote', note);
  await pg.click('#phGo');
  await pg.waitForSelector('#revBody .rev');
};
const rows = pg => pg.$$eval('#revBody .rev', els => els.map(e => e.innerText.replace(/\s*\n+\s*/g, ' | ')));
const shot = (pg, name) => (SHOTS ? pg.screenshot({ path: path.join(SHOTS, name + '.png') }) : null);

try {
  const pg = await open();
  await photo(pg, 'laid out before cooking');

  await step('the brief asks for every ingredient on its own, raw or cooked, with a second guess', async () => {
    const p = await pg.evaluate(() => window.__photoPrompt);
    assert.match(p, /every ingredient you can see as its own item/);
    assert.match(p, /"alt"/);
  });

  await step(
    'each ingredient is its own row, matched to the UK food tables, and says how its amount was reached',
    async () => {
      const r = await rows(pg);
      assert.equal(r.length, 5);
      assert.match(r[0], /Eggs.*\| .*2 counted/s);
      assert.match(r[1], /Rice, white, basmati, raw.*By eye/s);
      assert.match(r[2], /Part of a mix, by eye/);
      assert.match(r[4], /A little, by eye/);
      assert.equal(
        await pg.$$eval('#revBody .rev .src.e', els => els.length),
        0,
        'nothing is left as an estimate of the food itself',
      );
    },
  );

  await step(
    'the picture is shown with a marker on each ingredient Ember AI placed, numbered like the rows',
    async () => {
      assert.deepEqual(await pg.$$eval('.rev-ph .rev-pin', els => els.map(e => e.textContent)), ['1', '2', '3', '4']);
      assert.deepEqual(await pg.$$eval('#revBody .rev .rev-n', els => els.map(e => e.textContent)), [
        '1',
        '2',
        '3',
        '4',
      ]);
      const box = await pg.$eval('.rev-ph', el => el.getBoundingClientRect().height);
      assert.ok(box > 60 && box <= 172, 'the picture is small enough to leave the list in view: ' + box);
      await shot(pg, 'photo-390-light');
    },
  );

  await step('where Ember AI was unsure both foods are offered, and one tap switches', async () => {
    const before = await pg.innerText('#revGo');
    assert.deepEqual(
      await pg.$$eval('#revBody .rev >> nth=2 >> .rev-alt button', els => els.map(e => e.getAttribute('aria-pressed'))),
      ['true', 'false'],
    );
    await pg.click('#revBody .rev >> nth=2 >> .rev-alt button >> nth=1');
    assert.match((await rows(pg))[2], /^3\s*Beef, mince, raw \|/);
    assert.notEqual(await pg.innerText('#revGo'), before, 'the total follows the food');
    await pg.click('#revBody .rev >> nth=2 >> .rev-alt button >> nth=0');
    assert.match((await rows(pg))[2], /^3\s*Mushrooms/);
    assert.equal(await pg.innerText('#revGo'), before);
  });

  await step('raw rice shows what it comes to cooked, and switching keeps the calories', async () => {
    const r = (await rows(pg))[1];
    assert.match(r, /About 600 g cooked/);
    const kcal = () => pg.innerText('#revK1');
    const was = parseInt((await kcal()).replace(/\D/g, ''), 10);
    await pg.click('#revBody .rev >> nth=1 >> [data-act="revState"]');
    const now = (await rows(pg))[1];
    assert.match(now, /Rice, white, basmati, boiled in unsalted water/);
    assert.match(now, /About 200 g uncooked/);
    assert.ok(Math.abs(parseInt((await kcal()).replace(/\D/g, ''), 10) - was) <= 2, 'the same energy either way');
    await pg.click('#revBody .rev >> nth=1 >> [data-act="revState"]');
    assert.match((await rows(pg))[1], /Rice, white, basmati, raw/);
  });

  await step('typing a weight says the figure is the person’s own', async () => {
    await pg.fill('#revBody .rev >> nth=1 >> input', '185');
    assert.equal(await pg.innerText('#revHow1'), 'Your figure');
    await pg.fill('#revBody .rev >> nth=1 >> input', '200');
    assert.equal(await pg.innerText('#revHow1'), 'By eye');
  });

  await step('something a photo cannot show is added from the food list', async () => {
    await pg.click('[data-act="revMore"]');
    await pg.fill('#q', 'olive oil');
    await pg.waitForSelector('#addBody [data-act="pickFood"]');
    await pg.click('#addBody [data-act="pickFood"] >> nth=0');
    await pg.waitForSelector('#fdNut');
    await pg.click('.sheet >> nth=-1 >> .sheet-f .btn.ember');
    await pg.waitForFunction(() => document.querySelectorAll('#revBody .rev').length === 6);
    assert.match((await rows(pg))[5], /Added by you/);
    await shot(pg, 'photo-390-added');
  });

  await step('logging writes each ingredient to the diary with its amount', async () => {
    await pg.click('#revGo');
    await pg.waitForFunction(() => !document.querySelector('#revBody'));
    const names = await pg.$$eval('.entry', els => els.map(e => e.innerText.replace(/\s+/g, ' ')));
    assert.ok(
      names.some(n => /Eggs/.test(n) && /2 eggs/.test(n)),
      names.join(' / '),
    );
    assert.ok(names.some(n => /Rice, white, basmati, raw/.test(n)));
  });

  for (const [w, h, scheme] of [
    [320, 568, 'light'],
    [320, 568, 'dark'],
    [390, 844, 'dark'],
    [1280, 800, 'light'],
  ])
    await step(`fits ${w} wide, ${scheme}`, async () => {
      const p = await open(w, h, scheme);
      await photo(p, 'laid out before cooking');
      const wide = await p.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        over: [...document.querySelectorAll('#revBody *')].filter(e => {
          const r = e.getBoundingClientRect(),
            s = document.querySelector('#revBody').getBoundingClientRect();
          return r.width && (r.right > s.right + 1 || r.left < s.left - 1);
        }).length,
      }));
      assert.ok(wide.doc <= w, 'no sideways scroll: ' + wide.doc);
      assert.equal(wide.over, 0, 'nothing pokes out of the sheet');
      await shot(p, `photo-${w}-${scheme}`);
      await p.close();
    });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (results.some(r => r[0] === 'FAIL')) process.exit(1);
