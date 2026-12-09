// A coach's two views, in a real browser, as someone with an account sees them: one switch in the same place in
// both views, each view coming back to the screen it was left on, Ember opening in the coach view, and the
// Settings row that says otherwise.
//   node web/test/browser/switch.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

/* the Library with everything in it: from Programmes in the side bar on a computer, from More on a phone
   (the device-only frame still has a Library tab) */
const toLibrary = async pg => {
  if (await pg.locator('nav.tabs [data-tab="library"]').count()) return pg.click('nav.tabs [data-tab="library"]');
  if (await pg.locator('nav.tabs [data-tab="more"]').count()) {
    await pg.click('nav.tabs [data-tab="more"]');
    return pg.click('#dhShort [data-tab="library"]');
  }
  await pg.click('nav.tabs [data-tour="nav.ltrain"]');
  await pg.click('#lbRail [data-act="lbShelf"][data-s=""]');
};
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8797'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8797/index.html';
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
          .slice(0, 9)
          .join(' | '),
    ]);
  }
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const context = async (width, height = 800, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  return ctx;
};
const open = async ctx => {
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  return pg;
};
/* someone who arrived by the coach's own sign-up link, agreed to the coach terms and put the set-up aside */
const coach = async (width, height, colorScheme) => {
  const ctx = await context(width, height, colorScheme);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP + '#coach-start');
  await pg.waitForSelector('#csAcct');
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1988');
  await pg.click('#csTerms');
  await pg.click('#csAcctGo');
  await pg.waitForSelector('#csRun');
  await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForFunction(() => !document.querySelector('#csRun'));
  await pg.waitForSelector('#dhHead');
  await pg.waitForTimeout(2600); // the note that says which view this is has gone
  return pg;
};
/* to their own view. The first time, a coach is asked about their own health information on the way */
const toMe = async (pg, sel = SW) => {
  await pg.click(sel);
  await pg.waitForSelector('#hcCard, .tabs [data-tab="train"], .sb-log');
  if (await pg.locator('#hcCard').count()) {
    if (await pg.locator('#hcD').count()) {
      await pg.fill('#hcD', '03');
      await pg.fill('#hcM', '03');
      await pg.fill('#hcY', '1988');
    }
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="train"], .sb-log');
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false });
/* nothing in the header is wider than the page or runs under its neighbour: what does is named */
const headFits = async pg => {
  const bad = await pg.evaluate(() => {
    const kids = [...document.querySelector('header.top').children]
      .filter(e => e.getClientRects().length)
      .map(e => ({ n: e.id || e.className, b: e.getBoundingClientRect() }))
      .sort((x, y) => x.b.left - y.b.left);
    const out = kids
      .filter((k, i) => k.b.right > innerWidth + 1 || (i && k.b.left < kids[i - 1].b.right - 1))
      .map(k => k.n + ' ' + Math.round(k.b.left) + '-' + Math.round(k.b.right));
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page wider than the screen');
    return out;
  });
  assert.deepEqual(bad, []);
  return true;
};
const SW = '#chipMode.sw';
const view = pg => pg.getAttribute(SW, 'aria-checked').then(v => (v === 'true' ? 'coach' : 'me'));

try {
  const pg = await coach(390);

  await step('on a phone the switch is in the header in both views, and one tap goes to the other', async () => {
    assert.equal(await pg.locator(SW).count(), 1);
    assert.equal(await view(pg), 'coach');
    assert.equal(await pg.innerText(SW + ' .on'), 'Coach');
    assert.ok(await headFits(pg));
    await shot(pg, 'switch-390-coach');
    await toMe(pg);
    assert.equal(await view(pg), 'me');
    assert.equal(await pg.innerText(SW + ' .on'), 'Me');
    assert.ok(await headFits(pg));
    await pg.waitForTimeout(2600);
    await shot(pg, 'switch-390-me');
  });

  await step('each view comes back to the screen it was left on', async () => {
    await pg.click('.tabs [data-tab="train"]');
    await pg.click(SW);
    await pg.waitForSelector('#dhHead'); // the coach's home, as it was left
    await toLibrary(pg);
    await pg.click(SW);
    assert.equal(await pg.getAttribute('.tabs [data-tab="train"]', 'aria-current'), 'page');
    await pg.click(SW);
    assert.equal(await pg.getAttribute('.tabs [data-tab="more"]', 'aria-current'), 'page'); // the Library, under More
    await pg.waitForSelector('#lbShelves, #lbAll');
    await pg.click(SW);
    assert.equal(await view(pg), 'me');
  });

  await step('a page reloaded stays in the view it was in', async () => {
    await pg.reload();
    await pg.waitForSelector('.tabs [data-tab="train"]');
    assert.equal(await view(pg), 'me');
  });

  await step('opened afresh, Ember is in the coach view', async () => {
    const p2 = await open(pg.context());
    await p2.waitForSelector('#dhHead');
    assert.equal(await view(p2), 'coach');
    // their own view has "Open coach view" and the choice under Settings, Account
    await p2.click(SW);
    await p2.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await p2.click('#main [data-act="stOpen"]');
    await p2.click('[data-act="stGo"][data-sec="acct"]');
    await p2.waitForSelector('#setOpenIn');
    assert.equal(await p2.locator('.st-a[data-act="modeToggle"]').count(), 1);
    await shot(p2, 'switch-390-settings');
    await p2.selectOption('#setOpenIn', 'last');
    await p2.waitForSelector('#stOpenIn .st-ok');
    await p2.close();
  });

  await step('with "Where I left off" chosen, it opens in the view used last', async () => {
    const p3 = await open(pg.context());
    await p3.waitForSelector('.tabs [data-tab="train"]');
    assert.equal(await view(p3), 'me');
    await p3.close();
    await pg.context().close();
  });

  await step(
    'on a computer the switch leads the side bar in both views, and a coach opens on the dashboard',
    async () => {
      const d = await coach(1280, 800);
      assert.equal(await d.locator('nav.tabs .sb-mode').count(), 1);
      assert.equal(await d.locator(SW + ':visible').count(), 0);
      assert.equal(await d.getAttribute('.sb-mode', 'aria-checked'), 'true');
      await shot(d, 'switch-1280-coach');
      await d.click('.sb-i[data-tab="clients"]');
      await toMe(d, '.sb-mode');
      assert.equal(await d.getAttribute('.sb-mode', 'aria-checked'), 'false');
      assert.equal(await d.locator('nav.tabs .sb-mode').count(), 1);
      await d.waitForTimeout(2600);
      await shot(d, 'switch-1280-me');
      const d2 = await open(d.context());
      await d2.waitForSelector('#dhHead');
      assert.equal(await d2.getAttribute('.sb-mode', 'aria-checked'), 'true');
      await d.context().close();
    },
  );

  await step('at 320 wide, in the dark, the header holds the switch in both views', async () => {
    const sm = await coach(320, 640, 'dark');
    assert.ok(await headFits(sm));
    await shot(sm, 'switch-320-coach-dark');
    await toMe(sm);
    assert.ok(await headFits(sm));
    await sm.waitForTimeout(2600);
    await shot(sm, 'switch-320-me-dark');
    await sm.context().close();
  });

  await step('someone who has never coached keeps the header as it was', async () => {
    const ctx = await context(390);
    const p = await open(ctx);
    await p.waitForSelector('#hcCard');
    await p.fill('#hcD', '12');
    await p.fill('#hcM', '6');
    await p.fill('#hcY', '1990');
    await p.click('#hcCard .btn');
    await p.waitForSelector('.tabs [data-tab="today"]');
    assert.equal(await p.locator('.mseg').count(), 0);
    assert.equal(await p.locator('#chipMode:visible').count(), 0);
    await ctx.close();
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
