// The QA agent's way into the app: a built copy served locally, a browser, and a coach with the sample clients.
// Shared by walk.mjs (screens) and flows/*.mjs (workflows). Device-only mode with the guided screens, as the
// browser tests use, so no account and no server are needed; what needs two real accounts is the live pass.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
export const WEB = fileURLToPath(new URL('../..', import.meta.url));
const PROTO = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

/* the older Sales or Marketing, for the tests written for them: each stays a press away (?try=off) until it is taken out */
const olderSales = ctx =>
  ctx.addInitScript(
    ([sales, mkt]) => {
      if (sales) localStorage.setItem('ember:salesNew', '0');
      if (mkt) localStorage.setItem('ember:marketingNew', '0');
    },
    [!!process.env.EMBER_OLDER_SALES, !!process.env.EMBER_OLDER_MARKETING],
  );

/* serve web/dist on a free port; the caller builds first (npm run qa does). QA_DIST names another build
   folder, so a fix can be tried (`npx vite build --outDir dist-try`) while a long run still reads web/dist */
export async function serve(port = 8797) {
  const dist = path.resolve(WEB, process.env.QA_DIST || 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html')))
    throw new Error('No build in ' + dist + ': run `npx vite build` first');
  const server = spawn('python3', ['-m', 'http.server', String(port)], {
    cwd: dist,
    stdio: 'ignore',
  });
  await new Promise(r => setTimeout(r, 800));
  return { url: `http://127.0.0.1:${port}/index.html`, stop: () => server.kill() };
}

/* Google Chrome where the tests have it, else the Chromium Playwright brought.
   A made-up camera and microphone, allowed without asking, so recording a video or a voice note can be tried. */
const ARGS = ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
export async function browser() {
  try {
    return await chromium.launch({ channel: 'chrome', args: ARGS });
  } catch (e) {
    return await chromium.launch({ args: ARGS });
  }
}

/* one page as a coach, at a width and theme. Collects page errors and console errors on pg.qaErrors */
export async function coachPage(
  br,
  base,
  { width = 1440, height = 900, theme = 'light', scale = +process.env.QA_SCALE || 1, init, me = false } = {},
) {
  const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme, deviceScaleFactor: scale });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: PROTO + f });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  await olderSales(ctx);
  if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  pg.qaErrors = [];
  pg.on('pageerror', e => pg.qaErrors.push('page error: ' + String(e).slice(0, 300)));
  pg.on('console', m => {
    if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()))
      pg.qaErrors.push('console: ' + m.text().slice(0, 300));
  });
  await pg.goto(base + '#today');
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  if (me) await settle(pg, 900);
  else {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="modeGo"][data-m="coach"]');
    await pg.waitForTimeout(600);
    if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
    await settle(pg, 2600); // the note that says which view this is fades
  }
  // what the device holds now, put back before every screen so a button pressed on one cannot change the next
  pg.qaSnap = await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  pg.on('dialog', d => {
    pg.qaDialogs = (pg.qaDialogs || []).concat(d.type() + ': ' + d.message().slice(0, 120));
    d.dismiss().catch(() => {});
  });
  pg.context().on('page', p => p.close().catch(() => {}));
  return pg;
}

/* the same person in their own view: an everyday user with a month of diary and no coach */
export const mePage = (br, base, o = {}) => coachPage(br, base, { ...o, me: true });

/* a new person on a new device, stopped at a step of the first run: 'signin' (no device-only mode, so the
   sign-in screen), 'hc' health information, 'tg' targets, 'first' the first log, 'today' Today on day one */
export async function freshPage(br, base, { width = 390, height = 844, theme = 'light', at = 'hc' } = {}) {
  const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme });
  if (at !== 'signin') {
    await ctx.addInitScript(() => {
      localStorage.setItem('ember:device-only', '1');
      localStorage.setItem('ember:guided', '1');
    });
    await olderSales(ctx);
    await ctx.addInitScript({ path: PROTO + 'mock.js' });
  }
  const pg = await ctx.newPage();
  pg.qaErrors = [];
  pg.on('pageerror', e => pg.qaErrors.push('page error: ' + String(e).slice(0, 300)));
  pg.on('console', m => {
    if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()))
      pg.qaErrors.push('console: ' + m.text().slice(0, 300));
  });
  await pg.goto(base + '#today');
  if (at === 'signin') {
    await settle(pg, 1500);
    return pg;
  }
  await pg.waitForSelector('#hcCard');
  if (at === 'hc') return pg;
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcGo');
  await pg.waitForSelector('#tgBody');
  await pg.click('#tgBody button:has-text("Female")');
  await pg.fill('[data-k="cm"]', '168');
  await pg.fill('[data-k="kg"]', '74');
  await pg.waitForFunction(() => /Estimate/.test(document.querySelector('#tgBody').innerText));
  if (at === 'tg') return pg;
  await pg.click('[data-act="saveTargets"]');
  await pg.waitForSelector('#addBody');
  if (at === 'first') return pg;
  await pg.fill('#q', 'porridge');
  await pg.waitForSelector('.qadd[data-act="quickPick"]');
  await pg.click('.qadd[data-act="quickPick"]');
  await pg.waitForSelector('.cele');
  for (let i = 0; i < 12; i++) {
    const next = await pg.$('.cele [data-act="celeNext"]');
    if (next) await next.click();
    else if (await pg.$('#sheets .scrim'))
      await pg.evaluate(() => document.querySelector('#sheets .scrim:last-child [data-act="close"]')?.click());
    else break;
    await settle(pg, 400);
  }
  return pg;
}

/* press an app action as if a button carrying it were tapped: the app's actions are only reachable by clicks */
export async function act(pg, name, data = {}) {
  await pg.evaluate(
    ([name, data]) => {
      const b = document.createElement('button');
      b.dataset.act = name;
      Object.assign(b.dataset, data);
      b.style.cssText = 'position:fixed;left:-99px;top:0';
      document.body.append(b);
      b.click();
      b.remove();
    },
    [name, data],
  );
  await settle(pg);
}

export const settle = (pg, ms = 450) => pg.waitForTimeout(ms);

/* start the next screen clean: reload (the app keeps the coach view and its data), so no sheet, menu or
   panel from the last screen is left over */
export async function clear(pg) {
  if (pg.qaSnap)
    await pg.evaluate(snap => {
      localStorage.clear();
      for (const [k, v] of JSON.parse(snap)) localStorage.setItem(k, v);
    }, pg.qaSnap);
  await pg.reload();
  await pg.waitForSelector('.sb-i, .tabs');
  await settle(pg, 300);
  await calm(pg);
}

/* a celebration card (a streak saved, a league moved) covers whatever is under it: it comes up when the day
   turns during a long walk, so it is put away before a screen is looked at */
export async function calm(pg) {
  for (let i = 0; i < 4; i++) {
    const b = pg.locator('#cele [data-act="celeNext"]');
    if (!(await b.count())) return;
    await b
      .first()
      .click({ force: true })
      .catch(() => {});
    await pg.waitForTimeout(250);
  }
}

/* tap something on the screen the way a finger would reach it, without waiting on animations */
export async function tap(pg, selector) {
  const ok = await pg.evaluate(s => {
    const el = document.querySelector(s);
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  }, selector);
  if (!ok) throw new Error('Not on the screen: ' + selector);
  await settle(pg, 500);
}

/** Log one of the person's usual breakfasts: the plus on the first row of the Add sheet. (The rail of usual
 * foods on Today went with the five tabs, so this is the shortest way to put a food in the diary.) */
export async function logUsual(pg) {
  await act(pg, 'add', { meal: 'b' });
  await pg.waitForSelector('#addBody .qadd');
  await pg.evaluate(() => document.querySelector('#addBody .qadd').click());
  await settle(pg, 500);
  await pg.evaluate(() => document.querySelectorAll('.scrim [data-act="close"]').forEach(b => b.click()));
  await settle(pg, 450);
}
