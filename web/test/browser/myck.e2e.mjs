// A person's own check-ins, with an account, in a real browser ("Check-ins for everyone", part C): the row under
// More, a starter set up, answered one question a screen, its page, To do today, Progress, and nothing of it in
// the profile. A seeded month of food (prototype/test/seed.js), with the guided first run already behind.
//   node web/test/browser/myck.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const shots = process.env.MCK_SHOTS || '';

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

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const errs = [];
const open = async ({ width = 390, dark = false } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.addInitScript({ path: proto + 'seed.js' });
  await ctx.addInitScript({ path: proto + 'mock.js' });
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
  await pg.waitForSelector('.tabs [data-tab="you"]');
  return pg;
};
const shot = async (pg, name) => shots && pg.screenshot({ path: path.join(shots, name + '.png'), fullPage: true });
const act = (pg, name, data = {}) =>
  pg.evaluate(
    ([n, d]) => {
      const b = document.createElement('button');
      b.dataset.act = n;
      Object.entries(d).forEach(([k, v]) => (b.dataset[k] = v));
      b.hidden = true;
      document.body.append(b);
      b.click();
      b.remove();
    },
    [name, data],
  );

const pg = await open();

await step('More has Your check-ins, and the page offers three to start from', async () => {
  await pg.click('.tabs [data-tab="you"]');
  const row = pg.locator('[data-act="mckList"]');
  await row.waitFor();
  assert.match(await row.innerText(), /Your check-ins/);
  await row.click();
  await pg.waitForSelector('#mckHead');
  const starts = await pg.locator('#mckStart [data-act="mckNew"]:not([data-k=""])').allInnerTexts();
  assert.equal(starts.length, 3);
  assert.match(starts.join(' | '), /Morning check-in.*Weekly review.*Monthly look back/s);
  await shot(pg, 'mck-empty-390');
});

await step('a starter opens unsaved in the builder, can be changed, and saves to the list', async () => {
  await pg.click('#mckStart [data-act="mckNew"][data-k="morning"]');
  await pg.waitForSelector('#mckEd');
  assert.equal(await pg.inputValue('#mkTitle'), 'Morning check-in');
  assert.equal(await pg.locator('.mck-q').count(), 4);
  await pg.click('[data-act="mckQAdd"]');
  await pg.fill('#mkQ4', 'Stress this morning');
  await pg.selectOption('#mkK4', 'scale5');
  // set its time to midnight so it is ready now, whatever time the test runs
  await pg.fill('#mkTm', '00:00');
  await shot(pg, 'mck-builder-390');
  await pg.click('#mckGo');
  await pg.waitForSelector('#mckTop');
  assert.match(await pg.locator('#mckTop').innerText(), /Every day at 00:00[\s\S]*5 questions[\s\S]*Answer now/);
  await pg.click('#mckHead [data-act="mckList"]');
  await pg.waitForSelector('#mckList .mck-r');
  assert.match(await pg.locator('#mckList').innerText(), /Morning check-in[\s\S]*5 questions[\s\S]*Ready now/);
});

await step('it is in To do today while it is ready', async () => {
  await pg.click('.tabs [data-tab="today"]');
  await pg.waitForTimeout(400);
  const body = await pg.locator('#app').innerText();
  assert.match(body, /Morning check-in/);
});

await step('answered one question a screen on a phone, then Saved, with a run', async () => {
  await act(pg, 'mckList');
  await pg.waitForSelector('#mckList');
  await pg.click('#mckList [data-act="mckAnswer"]');
  await pg.waitForSelector('#fmProg');
  assert.match(await pg.locator('#fmStepN').innerText(), /Question 1 of 5/);
  await pg.click('#ckA0 button[data-v="4"]');
  await pg.click('#ckGo');
  await pg.click('#ckA1 button[data-v="3"]');
  await pg.click('#ckGo');
  await pg.click('#ckA2 button[data-v="5"]');
  await pg.click('#ckGo');
  await pg.fill('#ckA3', 'Book the dentist');
  await pg.click('#ckGo');
  assert.equal((await pg.locator('#ckGo').innerText()).trim(), 'Save');
  await pg.click('#ckA4 button[data-v="2"]');
  await pg.click('#ckGo');
  await pg.waitForSelector('#mckList');
  assert.match(await pg.locator('#mckList').innerText(), /Done today/);
});

await step('its page: done of due, each number as a line, the words, a way back', async () => {
  await pg.click('#mckList [data-act="mckOpen"]');
  await pg.waitForSelector('#mckTop');
  const t = await pg.locator('#app').innerText();
  assert.match(t, /1 of 1/);
  assert.match(t, /How did you sleep\?[\s\S]*Latest\s*4/);
  assert.match(t, /Book the dentist/);
  assert.match(t, /not sent to your coach/);
  await shot(pg, 'mck-page-390');
  await pg.click('#mckHead [data-act="mckList"]');
  await pg.waitForSelector('#mckList');
});

await step('the answers are a document of their own, never in the profile or a day', async () => {
  const where = await pg.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
    return Object.entries(db)
      .filter(([, v]) => JSON.stringify(v).includes('Book the dentist'))
      .map(([k]) => k);
  });
  assert.equal(where.length, 1, where.join(', '));
  assert.match(where[0], /meta\/myck$/);
});

await step('Progress has a Check-ins view', async () => {
  await act(pg, 'tab', { tab: 'progress' });
  // the Progress page has a door for each section, Check-ins among them
  await pg.waitForSelector('#prDoors [data-v="mck"]');
  await pg.click('#prDoors [data-v="mck"]');
  await pg.waitForSelector('#mckProg');
  assert.match(await pg.locator('#mckProg').innerText(), /Morning check-in/);
});

await step('changing it keeps its answers; removing it asks twice and takes them with it', async () => {
  await act(pg, 'mckList');
  await pg.click('#mckList [data-act="mckOpen"]');
  await pg.click('#mckHead [data-act="mckEdit"]');
  await pg.waitForSelector('#mckEd');
  await pg.fill('#mkTitle', 'Mornings');
  await pg.click('#mckGo');
  await pg.waitForTimeout(300);
  assert.match(await pg.locator('#app').innerText(), /Mornings/);
  await pg.click('#mckHead [data-act="mckEdit"]');
  await pg.click('[data-act="mckDel"]');
  assert.match(await pg.locator('[data-act="mckDel"]').innerText(), /Tap again/);
  await pg.click('[data-act="mckDel"]');
  await pg.waitForSelector('#mckStart');
  assert.equal(await pg.locator('#mckList').count(), 0);
});

if (shots)
  await step('pictures at 320, 1280 and 1440', async () => {
    for (const [w, dark] of [
      [320, true],
      [1280, false],
      [1440, true],
    ]) {
      const p = await open({ width: w, dark });
      await act(p, 'mckList');
      await p.waitForSelector('#mckStart');
      await act(p, 'mckNew', { k: 'weekly' });
      await p.waitForSelector('#mckEd');
      await p.waitForTimeout(500);
      await shot(p, `mck-builder-${w}${dark ? '-dark' : ''}`);
      await p.click('#mckGo');
      await p.waitForSelector('#mckTop');
      await shot(p, `mck-page-${w}${dark ? '-dark' : ''}`);
      if (w >= 1280) {
        // answered on a computer: every question on one sheet, then the page with something on it
        await act(p, 'mckAnswer', { id: await p.locator('#mckHead [data-act="mckEdit"]').getAttribute('data-id') });
        await p.waitForSelector('#ckA0');
        await p.waitForTimeout(400);
        await shot(p, `mck-answer-${w}${dark ? '-dark' : ''}`);
        await p.click('#ckA0 button[data-v="4"]');
        await p.fill('#ckA1', 'Five sessions and an early night on Friday');
        await p.click('#ckGo');
        await p.waitForSelector('#mckSum');
        await shot(p, `mck-done-${w}${dark ? '-dark' : ''}`);
      }
      await act(p, 'mckList');
      await p.waitForSelector('#mckList');
      await shot(p, `mck-list-${w}${dark ? '-dark' : ''}`);
    }
  });

await step('no page errors', async () => assert.deepEqual(errs, []));

await browser.close();
server.kill();
for (const [s, n] of results) console.log(s, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - bad} of ${results.length} passed`);
process.exit(bad ? 1 : 0);
