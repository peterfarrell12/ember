// Coach Command's Business half, in a real browser: the Coaching / Business switch (by tap and by key, kept after a
// reload), the sample business before there is anything real, a figure's page, Targets and the grade they give, the
// period, Arrange, Export, the strip on the Business card, and the half on a phone at 390 and 320, light and dark.
//   node web/test/browser/bizcmd.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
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
const coach = async (width, height = 900, colorScheme = 'light', sales = null) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  // a stand-in for Ember AI's ideas for a message, which keeps what it was told; everything else as before
  await ctx.addInitScript(() => {
    const use = window.claude.use;
    window.claude.use = async n => {
      const cap = await use(n);
      if (n !== 'sample' || !cap) return cap;
      const json = cap.json;
      cap.json = async (input, o) => {
        if (!/Give three different ideas/.test(input)) return json(input, o);
        window.__ideas = (window.__ideas || []).concat([input]);
        await new Promise(r => setTimeout(r, 120));
        return {
          ideas: [
            { label: 'Praise the effort', text: 'Hi Niamh, thanks for sticking with it. Well done.' },
            { label: 'Ask about weekends', text: 'Hi Niamh, how do weekends usually go for you?' },
            { label: 'One small step', text: 'Hi Niamh, one thing for this week: log breakfast every day.' },
          ],
        };
      };
      return cap;
    };
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  // the Sales area's stand-in, for the cards that read it
  if (sales) await ctx.addInitScript(o => (window.__salesStand = o), sales);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#dhHead');
  // the note that says which view this is has gone before a picture is taken
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name, full = true) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
/* nothing on the page is wider than the page */
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });
const rowOf = (pg, name) => pg.locator(`#coQueue .dh-row:has(.dh-rb b:text-is("${name}"))`);

const half = async (pg, sample = true) => {
  await pg.click('#cmSwitch [data-h="b"]');
  await pg.waitForSelector('#bkHalf');
  if (sample && !(await pg.locator('#bkSample').count())) {
    await pg.click('#bkHalf [data-act="bkSample"] >> nth=0');
    await pg.waitForSelector('#bkSample');
  }
};

try {
  const pg = await coach(1440, 1700);

  await step('Coach Command opens on the Coaching half, with the switch in its header', async () => {
    assert.equal(await pg.getAttribute('#cmSwitch [data-h="c"]', 'aria-selected'), 'true');
    assert.equal(await pg.locator('#bkHalf').count(), 0);
    assert.equal(await pg.locator('#coQueue').count(), 1);
  });

  await step('with nothing real yet, Business says so and offers the sample; samples never count', async () => {
    await half(pg, false);
    assert.match(await pg.innerText('#bkLine'), /Nothing to count yet/);
    assert.equal(await pg.locator('#bkTiles').count(), 0);
    assert.equal(await pg.locator('#bkStart').count(), 1);
    await shot(pg, 'biz-1440-empty');
  });

  await step(
    'Business shows the sample business, marked Sample, with a tile a figure and a line made by rules',
    async () => {
      await half(pg);
      assert.equal(await pg.getAttribute('#cmSwitch [data-h="b"]', 'aria-selected'), 'true');
      assert.equal(await pg.locator('#coQueue').count(), 0, 'the coaching cards are not drawn');
      assert.match(await pg.innerText('#bkSample'), /Sample/);
      assert.ok((await pg.locator('#bkTiles .bk-t').count()) >= 5);
      assert.match(await pg.innerText('#bkLine'), /^This week so far: [^:]*\d+ leads in, /);
      assert.ok(await fits(pg));
      await shot(pg, 'biz-1440-light');
    },
  );

  await step('a figure opens on its own page: how it is counted and the weeks before', async () => {
    await pg.click('#bkTiles .bk-t >> nth=0');
    await pg.waitForSelector('#bkFigB');
    assert.match(await pg.innerText('#bkFigB .bk-how'), /How it is counted/);
    assert.equal((await pg.locator('#bkFigB svg').count()) > 0, true, 'a chart of the weeks');
    await pg.waitForTimeout(600);
    await shot(pg, 'biz-figure', false);
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('#bkFigB', { state: 'detached' });
  });

  await step('a target set for leads grades the tile with a word', async () => {
    await pg.click('[data-act="bkTargets"]');
    await pg.waitForSelector('#bkTgB');
    await pg.waitForTimeout(600);
    await shot(pg, 'biz-targets', false);
    await pg.fill('#bkTgB [data-tg="leads"][data-per="w"]', '500');
    await pg.click('[data-act="bkTargetsSave"]');
    await pg.waitForSelector('#bkTgB', { state: 'detached' });
    // the target counts from this week, so it is graded on This week
    await pg.selectOption('#bkP', 'tw');
    await pg.waitForFunction(() => /This week/.test(document.querySelector('#bkLine')?.textContent || ''));
    const tile = pg.locator('#bkTiles .bk-t[data-k="leads"]');
    assert.match(await tile.innerText(), /Target 500/);
    assert.match(await tile.innerText(), /Behind|Close|On target/);
    assert.match(await pg.innerText('#bkLine'), /Behind target on leads in/i);
  });

  await step('a mistyped first target is put right this week; Close stays under On target', async () => {
    await pg.click('[data-act="bkTargets"]');
    await pg.waitForSelector('#bkTgB');
    assert.equal(await pg.inputValue('#bkTgB [data-tg="leads"][data-per="w"]'), '500');
    await pg.fill('#bkTgB [data-tg="leads"][data-per="w"]', '20');
    await pg.fill('#bkOn', '50');
    await pg.fill('#bkClose', '90');
    await pg.fill('#bkTz', 'Mars/Phobos');
    await pg.click('[data-act="bkTargetsSave"]');
    assert.match(await pg.innerText('.toast >> nth=-1'), /does not know that time zone/);
    await pg.fill('#bkTz', 'Europe/Dublin');
    await pg.click('[data-act="bkTargetsSave"]');
    await pg.waitForSelector('#bkTgB', { state: 'detached' });
    assert.match(await pg.locator('#bkTiles .bk-t[data-k="leads"]').innerText(), /Target 20\b/);
    await pg.click('[data-act="bkTargets"]');
    await pg.waitForSelector('#bkTgB');
    assert.equal(await pg.inputValue('#bkTgB [data-tg="leads"][data-per="w"]'), '20');
    assert.deepEqual([await pg.inputValue('#bkOn'), await pg.inputValue('#bkClose')], ['50', '49']);
    await pg.fill('#bkOn', '100');
    await pg.fill('#bkClose', '80');
    await pg.click('[data-act="bkTargetsSave"]');
    await pg.waitForSelector('#bkTgB', { state: 'detached' });
  });

  await step('Arrange hides a card and puts it back', async () => {
    const before = await pg.locator('#bkHalf .bk-c').count();
    await pg.click('[data-act="bkArrange"]');
    await pg.waitForSelector('#bkArr');
    await pg.click('#bkArr [data-act="bkFlip"][data-k="trend"]');
    await pg.waitForFunction(n => document.querySelectorAll('#bkHalf .bk-c').length === n - 1, before);
    await pg.click('#bkArr [data-act="bkLayReset"]');
    await pg.waitForFunction(n => document.querySelectorAll('#bkHalf .bk-c').length === n, before);
    await pg.keyboard.press('Escape');
  });

  await step('two dates the coach chooses: counted between them and compared with as many days before', async () => {
    const t = new Date(),
      iso = d => d.toISOString().slice(0, 10),
      to = iso(t),
      from = iso(new Date(t.getTime() - 13 * 864e5));
    await pg.selectOption('#bkP', 'x');
    await pg.waitForSelector('#bkDa');
    await pg.fill('#bkDa', from);
    await pg.fill('#bkDb', to);
    await pg.click('[data-act="bkDatesSave"]');
    await pg.waitForFunction(() => /^x:/.test(document.querySelector('#bkP').value));
    assert.equal(await pg.inputValue('#bkP'), 'x:' + from + ':' + to);
    assert.match(await pg.innerText('#bkBar [data-act="bkCmp"]'), /Against the 14 days before/);
    // the second date cannot be after today
    await pg.selectOption('#bkP', 'x');
    await pg.waitForSelector('#bkDa');
    await pg.evaluate(() => (document.querySelector('#bkDb').value = '2999-01-01'));
    await pg.click('[data-act="bkDatesSave"]');
    await pg.waitForSelector('.toast >> text=cannot be after today');
    await pg.keyboard.press('Escape');
    await pg.selectOption('#bkP', 'tw');
    await pg.waitForFunction(() => document.querySelector('#bkP').value === 'tw');
  });

  await step('Arrange chooses the four figures on the Coaching half, and puts the usual four back', async () => {
    await pg.click('[data-act="bkArrange"]');
    await pg.waitForSelector('#bkStripPick');
    const on = () => pg.locator('#bkStripPick [aria-pressed="true"]').count();
    assert.equal(await on(), 4);
    assert.ok((await pg.locator('#bkStripPick button[disabled]').count()) > 0, 'a fifth cannot be added');
    await pg.click('#bkStripPick [aria-pressed="true"] >> nth=0');
    await pg.waitForFunction(() => document.querySelectorAll('#bkStripPick [aria-pressed="true"]').length === 3);
    assert.equal(await pg.locator('#bkStripPick button[disabled]').count(), 0);
    await pg.click('#bkArr [data-act="bkStripReset"]');
    await pg.waitForFunction(() => document.querySelectorAll('#bkStripPick [aria-pressed="true"]').length === 4);
    await pg.keyboard.press('Escape');
  });

  await step('Export gives a spreadsheet that says it is sample figures and names nobody', async () => {
    await pg.click('[data-act="bkExport"]');
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act="bkCsv"][data-u="w"]')]);
    const text = await new Promise(async (res, rej) => {
      const s = await dl.createReadStream();
      let b = '';
      s.on('data', c => (b += c));
      s.on('end', () => res(b));
      s.on('error', rej);
    });
    assert.match(text, /Sample figures/);
    assert.match(text, /From,To,/);
    await pg.keyboard.press('Escape');
  });

  await step('the half is kept after a reload, and C and B switch by key', async () => {
    await pg.reload();
    await pg.waitForSelector('.sb-i[data-tab="home"]');
    await pg.waitForTimeout(1500);
    await pg.click('.sb-i[data-tab="home"]');
    await pg.waitForSelector('#bkHalf');
    await pg.keyboard.press('c');
    await pg.waitForSelector('#coQueue');
    assert.equal(await pg.locator('#bkHalf').count(), 0);
    await pg.keyboard.press('b');
    await pg.waitForSelector('#bkHalf');
    await pg.click('#cmSwitch [data-h="c"]');
    await pg.waitForSelector('#coQueue');
    // the sample stays on the Business half: never on the Coaching half beside real counts
    assert.equal(await pg.locator('#bkStrip').count(), 0);
  });

  await step('1280 wide in the dark, nothing runs off the page', async () => {
    const d = await coach(1280, 1500, 'dark');
    await half(d);
    assert.ok(await fits(d));
    await shot(d, 'biz-1280-dark');
    await d.context().close();
  });

  const stay = {
    leads: 'people',
    stay: [
      { by: 'src', k: 'ig', joined: 9, due: 6, stayed: 5 },
      { by: 'src', k: 'referral', joined: 7, due: 5, stayed: 2 },
      { by: 'src', k: 'page', joined: 2, due: 0, stayed: 0 },
      { by: 'setter', k: 'x', joined: 9, due: 9, stayed: 9 },
    ],
  };
  await step('Clients who stay: twelve months by source, never on the sample, and into Sales’ report', async () => {
    const d = await coach(1440, 1500, 'light', stay);
    await half(d, false);
    await d.waitForSelector('#bkStay');
    const t = await d.innerText('#bkStay');
    assert.match(t, /Last 12 months/);
    assert.match(t, /83% still coaching \(5 of 6\)/);
    assert.match(t, /None at three months yet/);
    assert.equal(await d.locator('#bkStay .slb-sr').count(), 3, 'by source only');
    assert.match(await d.innerText('#bkStayLine'), /Clients from Instagram stay best: 5 of 6/);
    assert.ok(await fits(d));
    await shot(d, 'biz-stay-1440');
    await d.click('[data-act="bkSample"] >> nth=0');
    await d.waitForSelector('#bkSample');
    assert.equal(await d.locator('#bkStay').count(), 0, 'never beside the sample');
    await d.click('#bkSample [data-act="bkSample"]');
    await d.click('#bkStay [data-act="slOpen"]');
    await d.waitForSelector('#slStay');
    await d.context().close();
    for (const [w, c] of [
      [390, 'light'],
      [320, 'dark'],
    ]) {
      const ph = await coach(w, 1500, c, stay);
      await half(ph, false);
      await ph.waitForSelector('#bkStay');
      assert.ok(await fits(ph));
      await shot(ph, 'biz-stay-' + w);
      await ph.context().close();
    }
  });

  await step('on a phone at 390, the switch under the header and the tiles two across', async () => {
    const ph = await coach(390, 1600);
    await half(ph);
    const [a, b] = await ph
      .locator('#bkTiles .bk-t')
      .evaluateAll(t => t.slice(0, 2).map(x => x.getBoundingClientRect().top));
    assert.equal(Math.round(a), Math.round(b), 'two across');
    assert.equal(await ph.locator('.bk-foot [data-act="bkArrange"]').count(), 1, 'Arrange under the cards');
    assert.ok(await fits(ph));
    await shot(ph, 'biz-390-light');
    await ph.click('#bkTiles .bk-t >> nth=1');
    await ph.waitForSelector('#bkFigB');
    assert.ok(await fits(ph));
    await ph.waitForTimeout(600);
    await shot(ph, 'biz-390-figure', false);
    await ph.context().close();
  });

  await step('at 320 wide, in the dark, nothing runs off the screen, Targets included', async () => {
    const sm = await coach(320, 1400, 'dark');
    await half(sm);
    assert.ok(await fits(sm));
    await shot(sm, 'biz-320-dark');
    await sm.click('[data-act="bkTargets"]');
    await sm.waitForSelector('#bkTgB');
    assert.ok(await sm.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await sm.waitForTimeout(600);
    await shot(sm, 'biz-320-targets', false);
    await sm.context().close();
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
