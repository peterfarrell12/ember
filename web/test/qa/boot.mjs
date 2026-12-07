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

/* serve web/dist on a free port; the caller builds first (npm run qa does) */
export async function serve(port = 8797) {
  if (!fs.existsSync(path.join(WEB, 'dist', 'index.html')))
    throw new Error('No build in web/dist: run `npx vite build` first');
  const server = spawn('python3', ['-m', 'http.server', String(port)], {
    cwd: path.join(WEB, 'dist'),
    stdio: 'ignore',
  });
  await new Promise(r => setTimeout(r, 800));
  return { url: `http://127.0.0.1:${port}/index.html`, stop: () => server.kill() };
}

/* Google Chrome where the tests have it, else the Chromium Playwright brought */
export async function browser() {
  try {
    return await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  } catch (e) {
    return await chromium.launch({ args: ['--no-sandbox'] });
  }
}

/* one page as a coach, at a width and theme. Collects page errors and console errors on pg.qaErrors */
export async function coachPage(br, base, { width = 1440, height = 900, theme = 'light', scale = 1, init } = {}) {
  const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme, deviceScaleFactor: scale });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: PROTO + f });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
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
  await pg.waitForSelector('.tabs [data-tab="progress"], .sb-i');
  await pg.click('#chipYou');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await settle(pg, 2600); // the note that says which view this is fades
  // what the device holds now, put back before every screen so a button pressed on one cannot change the next
  pg.qaSnap = await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  pg.on('dialog', d => {
    pg.qaDialogs = (pg.qaDialogs || []).concat(d.type() + ': ' + d.message().slice(0, 120));
    d.dismiss().catch(() => {});
  });
  pg.context().on('page', p => p.close().catch(() => {}));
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
