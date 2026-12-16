// Autosave in the coach's builders, in a real browser (Cillian's feedback, piece C14): a programme, a workout and a
// form save as the coach works and say so, Done in place of Save, Undo puts it back, the device-only mode keeps
// Save. Meal plans and packages are server items and are covered by the rules' unit tests (autosave.test.mjs).
//   node web/test/browser/autosave.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8799'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8799/index.html#today';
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
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(10000);
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="today"], .tabs [data-tab="progress"], .sb-i');
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#main');
  await pg.waitForTimeout(2000);
  return pg;
};
const shot = async (pg, name) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(400);
  await pg.mouse.move(0, 0);
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });
const stored = (pg, re) =>
  pg.evaluate(r => (localStorage.getItem('mockdb') || '').match(new RegExp(r, 'g'))?.length || 0, re);
/* press a control the app knows, as its own buttons do: the side bar on a computer, the More tiles on a phone */
const press = (pg, data) =>
  pg.evaluate(d => {
    const b = document.createElement('button');
    Object.assign(b.dataset, d);
    document.body.append(b);
    b.click();
    b.remove();
  }, data);
const progs = pg => press(pg, { act: 'lbShelf', s: 'progs' });
const settle = pg =>
  pg.waitForFunction(() => /^Saved/.test((document.querySelector('#asSt') || {}).textContent || ''), null, {
    timeout: 5000,
  });

try {
  for (const [w, scheme] of [
    [1440, 'light'],
    [390, 'dark'],
    [320, 'light'],
  ]) {
    const pg = await open(w, w < 500 ? 800 : 900, { colorScheme: scheme });
    const name = 'Autosave ' + w;
    await step(`${w}-${scheme}: a new programme has Done and no Save, and says it saves as you work`, async () => {
      await progs(pg);
      await pg.waitForSelector('[data-act="lbNewProg"]');
      await pg.click('[data-act="lbNewProg"]');
      await pg.waitForSelector('#lbBuild');
      assert.equal(await pg.innerText('#lbEdSave'), 'Done');
      assert.match(await pg.innerText('#asSt'), /Saves as you work/);
      assert.ok(await fits(pg), 'fits the width');
    });
    await step(`${w}-${scheme}: typing a name and adding an exercise saves it, with no button pressed`, async () => {
      await pg.fill('.lb-name', name);
      await settle(pg);
      assert.ok((await stored(pg, '"n":"' + name + '"')) >= 1, 'the programme is in the store');
      if (await pg.locator('[data-act="lbAddX"]').count()) {
        await pg.click('[data-act="lbAddX"] >> nth=0');
        await pg.waitForTimeout(1200);
        await settle(pg);
      }
      await shot(pg, `${w}-${scheme}-builder-saved`);
    });
    await step(`${w}-${scheme}: Done leaves the builder and offers Undo, which takes a new one away`, async () => {
      await pg.fill('.lb-name', name + ' b');
      await pg.click('#lbEdSave');
      await pg.waitForSelector('#lbBuild', { state: 'detached' });
      assert.ok((await stored(pg, '"n":"' + name + ' b"')) >= 1, 'what was typed just before Done is kept');
      await pg.waitForSelector('[data-act="asUndo"]');
      await pg.click('[data-act="asUndo"]');
      await pg.waitForTimeout(300);
      assert.equal(await stored(pg, '"n":"' + name), 0, 'Undo removed the programme made in this sitting');
    });
    await step(`${w}-${scheme}: an existing programme changed and Undone is put back as it was`, async () => {
      await pg.click('[data-act="lbNewProg"]');
      await pg.fill('.lb-name', name + ' keep');
      await settle(pg);
      await pg.click('#lbEdSave');
      await pg.waitForSelector('#lbBuild', { state: 'detached' });
      await pg.waitForTimeout(300);
      // open it again from the store and rename it
      const opened = await pg.locator(`text=${name} keep`).first();
      await opened.click();
      if (await pg.locator('[data-act="lbEdit"]').count()) await pg.click('[data-act="lbEdit"] >> nth=0');
      await pg.waitForSelector('#lbBuild');
      assert.match(await pg.innerText('#asSt'), /^Saved/);
      await pg.fill('.lb-name', name + ' changed');
      await pg.waitForTimeout(1500);
      await settle(pg);
      assert.ok((await stored(pg, '"n":"' + name + ' changed"')) >= 1);
      await pg.click('#lbEdSave');
      await pg.waitForSelector('[data-act="asUndo"]');
      await pg.click('[data-act="asUndo"]');
      await pg.waitForTimeout(300);
      assert.equal(await stored(pg, '"n":"' + name + ' changed"'), 0);
      assert.ok((await stored(pg, '"n":"' + name + ' keep"')) >= 1, 'back as it was');
    });
    await step(`${w}-${scheme}: a form saves as the coach writes it, and Done goes back to the list`, async () => {
      await press(pg, { act: 'tab', tab: 'forms' });
      await pg.waitForSelector('[data-act="cfNew"][data-kind="blank"], [data-act="cfNew"]');
      await pg.click('[data-act="cfNew"][data-kind="blank"]');
      await pg.waitForSelector('#feTitle');
      assert.equal(await pg.innerText('#fmSave, .sheet-f [data-act="cfSave"]'), 'Done');
      await pg.fill('#feTitle', name + ' form');
      await pg.fill('#feQ0', 'How did the week go?');
      await settle(pg);
      assert.ok((await stored(pg, '"title":"' + name + ' form"')) >= 1, 'the form is in the store');
      assert.ok(await fits(pg));
      await shot(pg, `${w}-${scheme}-form-saved`);
      await pg.click('#fmSave, .sheet-f [data-act="cfSave"]');
      await pg.waitForSelector('#feTitle', { state: 'detached' });
    });
    await pg.context().close();
  }

  const old = await open(1280, 800, { guided: false });
  await step('the device-only mode keeps Save and says nothing about autosave', async () => {
    await progs(old);
    await old.waitForSelector('[data-act="lbNewProg"], #lbNewB');
    if (await old.locator('[data-act="lbNewProg"]').count()) {
      await old.click('[data-act="lbNewProg"]');
      await old.waitForSelector('#lbBuild');
      assert.match(await old.innerText('#lbEdSave'), /^Save/);
      assert.equal(await old.locator('#asSt').count(), 0);
    }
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
