// Plan 7 of the coach walkthrough (7 December 2026), in a real browser as someone with an account sees it: a
// programme in one sheet from a client's page, with a first day; weigh-ins and progress photos on a schedule as
// habits that tick themselves; and sleep and steps without a watch, typed in on Today or asked in a check-in.
//   node web/test/browser/schedule.e2e.mjs  (after a build); SHOTS=dir to keep screenshots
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
/* a person with a diary, past the first run, switched to the coach view with its sample clients */
const coach = async (width, height = 900, dark = false) => {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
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
  await pg.waitForSelector('.tabs [data-tab="progress"], .sb-i');
  await pg.click('#chipYou');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  return pg;
};
const shot = async (pg, name) =>
  process.env.SHOTS && (await pg.waitForTimeout(450), pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const fits = pg => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/* press an action the way a button on the page would */
const act = (pg, a, data = {}) =>
  pg.evaluate(
    ([a, data]) => {
      const b = document.createElement('button');
      b.dataset.act = a;
      Object.assign(b.dataset, data);
      b.style.display = 'none';
      document.body.appendChild(b);
      b.click();
      b.remove();
    },
    [a, data],
  );
const openClient = async (pg, id = 's0') => {
  if (await pg.locator('.sb-i[data-tab="clients"]').count()) await pg.click('.sb-i[data-tab="clients"]');
  else await pg.click('.tabs [data-tab="clients"], .tabs [data-tab="coclients"]').catch(() => {});
  await pg.click(`[data-act="coClient"][data-id="${id}"] >> nth=0`);
  await pg.waitForSelector('#chHd, #ccBody');
};

try {
  const pg = await coach(1440);
  await openClient(pg);

  await step('Set up holds a programme, weigh-ins and photos, beside the rest', async () => {
    await pg.click('#chSetUp');
    const menu = await text(pg, '.menu');
    assert.match(menu, /Programme \| Habits[\s\S]*Weigh-ins and photos[\s\S]*Tags/);
    await pg.click('.menu [data-act="pgmOpen"]');
    await pg.waitForSelector('#pgmBody');
  });

  await step('the programme sheet: three ways, a search, a preview and a first day', async () => {
    assert.match(await text(pg, '#pgmBody .pgm-ways'), /Quick build/);
    const all = await pg.locator('#pgmList .res').count();
    assert.ok(all > 3, 'the Library and the starters are listed');
    await pg.fill('#pgmQ', 'full body');
    const n = await pg.locator('#pgmList .res').count();
    assert.ok(n >= 1 && n < all, 'the search narrows the list');
    await pg.click('#pgmList .res >> nth=0');
    await pg.waitForSelector('#pgmPv .pgm-day');
    await pg.click('[data-name="pgmStart"]:has-text("Next Monday")');
    await pg.click('#pgmList .res >> nth=0');
    await pg.click('#pgmList .res >> nth=0');
    assert.match(await pg.innerText('#pgmPv .btn'), /^Assign, from \w+ \d+ \w+$/);
    await shot(pg, 'programme-sheet-1440');
    await pg.click('#pgmPv .btn');
    await pg.waitForSelector('.toast:has-text("assigned")');
    assert.match(await pg.innerText('.toast:has-text("assigned")'), /assigned to Aoife Brennan, from \w+ \d+ \w+/);
  });

  await step('a programme from a later day says so on the Training section', async () => {
    await pg.click('[data-act="ccTab"][data-t="train"]');
    await pg.waitForSelector('#trsOn');
    assert.match(await pg.innerText('#trsOn'), /starts \w+ \d+ \w+/);
    await pg.click('[data-act="ccTab"][data-t="road"]'); // their plan is on the Roadmap tab
  });

  await step('weigh-ins three times a week and photos every two weeks, as habits that tick themselves', async () => {
    await pg.click('#chSetUp');
    await pg.click('.menu [data-act="wpOpen"]');
    await pg.waitForSelector('#wpBody');
    await pg.click('[data-name="wpW"][data-val="wk"]');
    await pg.click('[data-name="wpX"][data-val="3"]');
    await pg.click('[data-name="wpP"][data-val="2"]');
    assert.match(
      await pg.innerText('#wpSays'),
      /Aoife is asked to weigh in 3 times a week and take progress photos every 2 weeks, starting today\./,
    );
    assert.match(await pg.innerText('#wpPhoto'), /stay private to them/);
    await shot(pg, 'weighins-photos-1440');
    await pg.click('[data-act="wpSave"]');
    await pg.waitForSelector('.toast:has-text("sample client")');
    await pg.waitForSelector('.pl-r:has-text("Weigh-ins and photos")');
    assert.match(
      await text(pg, '.pl-r:has-text("Weigh-ins and photos")'),
      /Weigh-ins 3 times a week, photos every 2 weeks/,
    );
  });

  await step('opening it again shows what is set, and Off takes it away', async () => {
    await pg.click('.pl-r:has-text("Weigh-ins and photos")');
    await pg.waitForSelector('#wpBody');
    assert.equal(await pg.getAttribute('[data-name="wpW"][data-val="wk"]', 'aria-pressed'), 'true');
    assert.equal(await pg.getAttribute('[data-name="wpP"][data-val="2"]', 'aria-pressed'), 'true');
    await pg.click('[data-name="wpP"][data-val="0"]');
    await pg.click('[data-act="wpSave"]');
    await pg.waitForFunction(() =>
      /Weigh-ins 3 times a week$/.test(
        [...document.querySelectorAll('.pl-r')]
          .find(r => /Weigh-ins and photos/.test(r.textContent))
          .querySelector('.pl-v').textContent,
      ),
    );
  });

  await step('a number question in a form can be shown in Wellness as sleep or steps', async () => {
    await act(pg, 'cfNew', { kind: 'checkin' });
    await pg.waitForSelector('#feBody');
    await pg.selectOption('#feK0', 'num');
    await pg.waitForSelector('#feW0');
    await pg.selectOption('#feW0', 'sl');
    assert.match(await pg.innerText('label:has(#feW0)'), /Also show in Wellness/);
    await pg.keyboard.press('Escape');
  });

  await step('the sheets fit a phone, light and dark', async () => {
    for (const [w, dark] of [
      [390, false],
      [320, true],
    ]) {
      const ph = await coach(w, 800, dark);
      await openClient(ph);
      await act(ph, 'pgmOpen');
      await ph.waitForSelector('#pgmBody');
      assert.ok(await fits(ph), 'the programme sheet fits ' + w);
      await shot(ph, `programme-sheet-${w}${dark ? '-dark' : ''}`);
      await ph.keyboard.press('Escape');
      await act(ph, 'wpOpen');
      await ph.waitForSelector('#wpBody');
      await ph.click('[data-name="wpW"][data-val="days"]');
      assert.ok(await fits(ph), 'the weigh-in sheet fits ' + w);
      await shot(ph, `weighins-photos-${w}${dark ? '-dark' : ''}`);
      await ph.context().close();
    }
  });

  await step('a person without a watch types in sleep and steps from the Recovery tile, marked as typed', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
    await ctx.addInitScript(() => {
      localStorage.setItem('ember:device-only', '1');
      localStorage.setItem('ember:guided', '1');
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(String(e)));
    await p.goto(APP);
    await p.waitForSelector('#hcCard');
    await p.fill('#hcD', '12');
    await p.fill('#hcM', '6');
    await p.fill('#hcY', '1990');
    await p.click('#hcCard .btn');
    await p.waitForSelector('#quick');
    await p.click('[data-act="tilesPick"]');
    await p.waitForSelector('#tilesPick [data-k="rec"]');
    await p.click('#tilesPick [data-k="caf"]').catch(() => {});
    if ((await p.getAttribute('#tilesPick [data-k="rec"]', 'aria-pressed')) !== 'true') {
      if ((await p.locator('#tilesPick [aria-pressed="true"]').count()) >= 4)
        await p.click('#tilesPick [aria-pressed="true"] >> nth=3');
      await p.click('#tilesPick [data-k="rec"]');
    }
    await p.click('#tilesPick .btn');
    await p.waitForSelector('#quick [data-act="bodyType"]');
    await p.waitForFunction(() => !document.querySelector('.scrim'));
    assert.match(await p.innerText('#quick'), /Sleep and steps/);
    await p.click('#quick .tkb[data-act="bodyType"]');
    await p.waitForSelector('#btBody');
    await p.fill('#btH', '7');
    await p.fill('#btM', '30');
    await p.fill('#btS', '9200');
    await shot(p, 'sleep-steps-typed-390');
    await p.click('[data-act="bodyTypeSave"]');
    await p.waitForFunction(() => /Typed by you/.test(document.querySelector('#quick').innerText));
    assert.match(await text(p, '#quick'), /7h 30/);
    // a quest or a habit met by the steps may celebrate first
    while (await p.locator('#cele [data-act="celeNext"]').count()) await p.click('#cele [data-act="celeNext"]');
    await p.click('#quick .tkb[data-act="bodyType"]');
    await p.waitForSelector('#btBody');
    assert.equal(await p.inputValue('#btH'), '7');
    assert.equal(await p.inputValue('#btM'), '30');
    assert.equal(await p.inputValue('#btS'), '9200');
    await p.keyboard.press('Escape');
    await shot(p, 'today-typed-390');
    await ctx.close();
  });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
if (errs.length) console.log(errs.slice(0, 5).join('\n'));
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
