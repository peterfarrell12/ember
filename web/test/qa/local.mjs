// What the client pass (client.mjs) needs from a LOCAL Supabase: the app built against it and served, the service
// key for making and deleting throwaway accounts, and a way to sign someone in at a size and theme. It refuses
// any Supabase that is not local. accounts.mjs keeps its own copy of the same steps.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { browser, act, settle, WEB } from './boot.mjs';

const SUPA = fileURLToPath(new URL('../../../supabase', import.meta.url));

export const until = async (what, test, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await test()) return;
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('timed out waiting for: ' + what);
};
export const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
export const closeSheets = async pg => {
  for (let i = 0; i < 8 && (await pg.locator('.sheet, .scrim').count()); i++) {
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(300);
  }
};
export const celebrations = async pg => {
  for (let i = 0; i < 6; i++) {
    await pg.waitForTimeout(300);
    if (await pg.locator('[data-act="celeNext"]').count()) await pg.click('[data-act="celeNext"]');
    else break;
  }
};
/* a box on a page that is drawn again when something arrives in the background */
export const fillSure = async (pg, sel, value) => {
  for (let i = 0; i < 4; i++) {
    await pg.fill(sel, value);
    await pg.waitForTimeout(250);
    if ((await pg.inputValue(sel).catch(() => '')) === value) return;
  }
  throw new Error('could not fill ' + sel);
};

/** Builds the app against the local Supabase, serves it, and hands back what the pass works with. */
export async function local({ port = 8799, build = true } = {}) {
  const env = Object.fromEntries(
    execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: SUPA, encoding: 'utf8' })
      .split('\n')
      .map(l => l.match(/^(\w+)="?(.*?)"?$/))
      .filter(Boolean)
      .map(m => [m[1], m[2]]),
  );
  assert.match(
    env.API_URL || '',
    /^http:\/\/(127\.0\.0\.1|localhost):/,
    'this pass only runs against a local Supabase',
  );
  if (build || !fs.existsSync(path.join(WEB, 'dist-qa', 'index.html')))
    execFileSync('npx', ['vite', 'build', '--outDir', 'dist-qa', '--logLevel', 'error'], {
      cwd: WEB,
      env: { ...process.env, VITE_SUPABASE_URL: env.API_URL, VITE_SUPABASE_KEY: env.ANON_KEY },
      stdio: 'inherit',
    });
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: path.join(WEB, 'dist-qa'),
    stdio: 'ignore',
  });
  const APP = `http://127.0.0.1:${port}/index.html`;
  await new Promise(r => setTimeout(r, 1000));
  const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const br = await browser();

  // the server functions are not served by the local stack: the app is told they are off, as when one is down
  const offFunctions = ctx =>
    ctx.route('**/functions/v1/**', route =>
      route.fulfill({
        status: route.request().method() === 'OPTIONS' ? 200 : 503,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*',
          'Content-Type': 'application/json',
        },
        body:
          route.request().method() === 'OPTIONS'
            ? 'ok'
            : JSON.stringify({ error: { code: 'off', message: 'not served in QA' } }),
      }),
    );

  async function saved(pg) {
    await until('what was saved reaching the server', () =>
      pg.evaluate(() =>
        Object.keys(localStorage)
          .filter(k => k.startsWith('ember:outbox:'))
          .every(k => !Object.keys(JSON.parse(localStorage.getItem(k) || '{}') || {}).length),
      ),
    ).catch(e => console.log('      ' + e.message));
  }
  async function targets(pg, sex = 'Female') {
    await pg.click(`#tgBody button:has-text("${sex}")`);
    await pg.fill('#tgBody [data-k="cm"]', '168');
    await pg.fill('#tgBody [data-k="kg"]', '64');
    await pg.click('[data-act="saveTargets"]');
    await pg.waitForSelector('#obLinks', { timeout: 20000 });
    await pg.click('#obLinks [data-act="close"]');
    await settle(pg, 500);
  }
  async function firstRun(pg) {
    if (await pg.locator('#hcGo').count()) {
      await pg.fill('#hcD', '03');
      await pg.fill('#hcM', '03');
      await pg.fill('#hcY', '1990');
      await pg.click('#hcGo');
      await pg.waitForSelector('#tgBody, #cjBody', { timeout: 10000 }).catch(() => {});
      if (!(await pg.locator('#tgBody').count())) return;
      await targets(pg);
    }
    await saved(pg);
  }
  /** A fresh browser for one person at one size, signed in by a link the local server issues. */
  async function signIn(p, { width = 390, height = 844, theme = 'light', first = true } = {}) {
    const ctx = await br.newContext({ viewport: { width, height }, colorScheme: theme, serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('quiet')) return;
      sessionStorage.setItem('quiet', '1');
      localStorage.setItem('ember:usage:asked', '1');
    });
    // a pass written for the older Sales (?try=off) says so before it signs anyone in
    if (process.env.EMBER_OLDER_MARKETING)
      await ctx.addInitScript(() => localStorage.setItem('ember:marketingNew', '0'));
    if (process.env.EMBER_OLDER_SALES) await ctx.addInitScript(() => localStorage.setItem('ember:salesNew', '0'));
    await offFunctions(ctx);
    const pg = await ctx.newPage();
    pg.qaErrors = [];
    pg.qaWho = p.tag;
    pg.on('pageerror', e => pg.qaErrors.push('page error: ' + String(e.stack || e.message || e).slice(0, 700)));
    pg.on('console', m => {
      if (m.type() === 'warning' && /save failed|sign-in check/.test(m.text()))
        Promise.all(m.args().map(a => a.jsonValue().catch(() => '?'))).then(v =>
          console.log('      [' + p.tag + ']', JSON.stringify(v).slice(0, 400)),
        );
      if (m.type() === 'error' && !/favicon|functions\/v1|503|Failed to load resource/.test(m.text()))
        pg.qaErrors.push('console: ' + m.text().slice(0, 300));
    });
    pg.on('dialog', d => d.dismiss().catch(() => {}));
    const link = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: p.email,
      options: { redirectTo: APP },
    });
    if (link.error) throw link.error;
    await pg.goto(link.data.properties.action_link);
    await pg.waitForSelector('#hcGo, nav.tabs .tab, .sb-i', { timeout: 30000 });
    if (!p.seen) await pg.waitForSelector('#hcGo', { timeout: 10000 }).catch(() => {});
    p.seen = true;
    if (first) {
      await firstRun(pg);
      await celebrations(pg);
      await closeSheets(pg);
    }
    return pg;
  }
  async function coachView(pg) {
    if (await pg.locator('[data-act="tab"][data-tab="clients"]').count()) return;
    await act(pg, 'modeGo', { m: 'coach' });
    await settle(pg, 800);
    if (await pg.locator('#csRun, [data-act="coachSetupLater"]').count()) {
      await pg.click('[data-act="coachSetupLater"]');
      await settle(pg, 500);
    }
    await closeSheets(pg);
  }
  async function fresh(pg, coach) {
    await pg.reload();
    await pg.waitForSelector('nav.tabs .tab, .sb-i', { timeout: 30000 });
    await celebrations(pg);
    await closeSheets(pg);
    if (coach) await coachView(pg);
  }
  const docs = async (uid, kind) =>
    (await admin.from('user_docs').select('id, data').eq('user_id', uid).eq('kind', kind)).data || [];
  return {
    env,
    APP,
    admin,
    br,
    signIn,
    firstRun,
    targets,
    saved,
    coachView,
    fresh,
    docs,
    stop: async () => {
      await br.close().catch(() => {});
      server.kill();
    },
  };
}
