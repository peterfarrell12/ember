// Broadcasts in a real browser: the page on the server's list, templates, the email switch and its count, a
// weekly broadcast changed, skipped, paused and stopped, one for later taken back, and every width and theme.
// The server is stood in for by window.__libStand (castStand in 08vb-library.js), honoured only in the
// device-only mode the tests ask for. The database's own rules are tested by supabase/tests/broadcasts.sql.
//   node web/test/browser/casts.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const now = new Date().toISOString();
const STAND = {
  items: [
    {
      id: 'g1',
      kind: 'guide',
      title: 'Eating out without the stress',
      body: { text: 'Look first.' },
      folder: '',
      pos: 1,
      to_all: true,
      pinned: false,
      created_at: now,
      updated_at: now,
    },
  ],
  sends: [],
  live: {
    u1: { name: 'Aoife Byrne', _link: 'L1', _status: 'active', st: {}, ev: [] },
    u2: { name: 'Bee Walsh', _link: 'L2', _status: 'active', st: {}, ev: [] },
  },
  news: [
    { link_id: 'L1', news: true },
    { link_id: 'L2', news: false },
  ],
  mail: { on: true, marketing: true, reply_ok: true, from_name: 'Dara', biz: 'Dara Coaching', addr: '1 Main Street' },
};

const server = spawn('python3', ['-m', 'http.server', '8798'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8798/index.html#today';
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
const coach = async (width, colorScheme = 'light', stand = STAND) => {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  await ctx.addInitScript(s => {
    window.__libStand = JSON.parse(s);
  }, JSON.stringify(stand));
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
  await pg.waitForSelector('#dhHead, #main');
  await pg.waitForTimeout(2600);
  // the page, by its tab: the side bar names it only for a coach with an account
  await pg.evaluate(() => {
    const b = document.createElement('button');
    b.dataset.act = 'tab';
    b.dataset.tab = 'casts';
    document.body.appendChild(b);
    b.click();
    b.remove();
  });
  await pg.waitForSelector('#castNew');
  await pg.waitForTimeout(400);
  return pg;
};
const shot = async (pg, name) => {
  if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, name + '.png'), fullPage: true });
};
const noSideways = async (pg, what) => {
  const w = await pg.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(w[0] <= w[1] + 1, what + ' scrolls sideways: ' + w);
};
const txt = (pg, sel) => pg.locator(sel).innerText();

const pg = await coach(1280);
await step(
  'the form: two clients, a preview by first name, said to be to several, and how many agreed to email',
  async () => {
    await pg.fill('#caT', 'Morning {name}, no class Monday.');
    await pg.waitForTimeout(200);
    assert.match(await txt(pg, '#caGo'), /Send to 2/);
    const f = await txt(pg, '#castNew');
    assert.match(f, /As (Aoife|Bee) will see it/);
    assert.match(f, /Morning (Aoife|Bee), no class Monday\./);
    assert.match(f, /Sent to several clients/);
    assert.match(await txt(pg, '#castMail'), /1 of 2 have agreed to email from you/);
  },
);
await step('templates: Ember’s starters fill the box; a message saved is kept as the coach’s own', async () => {
  await pg.click('[data-act="castTpl"]');
  await pg.waitForSelector('#castTplB');
  assert.match(await txt(pg, '#castTplB'), /Check-in reminder/);
  await shot(pg, 'templates-1280');
  await pg.click('#castTplB [data-act="castTplUse"][data-id="s:ck"]');
  await pg.waitForTimeout(300);
  assert.match(await pg.inputValue('#caT'), /Your check-in is due today/);
  await pg.click('[data-act="castTplSave"]');
  await pg.waitForTimeout(300);
  await pg.click('[data-act="castTpl"]');
  assert.match(await txt(pg, '#castTplB'), /yours[\s\S]*Morning Your check-in is due/i);
  await pg.keyboard.press('Escape');
});
await step(
  'now, with an email copy: sent to both, and the log says who was emailed and who had not agreed',
  async () => {
    await pg.check('#caMail');
    await pg.click('#caGo');
    await pg.waitForSelector('#castLog');
    const log = await txt(pg, '#castLog');
    assert.match(log, /Your check-in is due today/);
    assert.match(log, /2 clients/);
    assert.match(log, /Emailed 1 · 1 not agreed to email/);
    assert.equal(await pg.inputValue('#caT'), '', 'the form is cleared');
  },
);
await step(
  'every week: started, then shown with its next day; skipped, paused, started again and stopped',
  async () => {
    await pg.fill('#caT', 'Happy Friday {name}');
    await pg.click('[data-seg="castWhen"] [data-val="week"]');
    await pg.waitForSelector('#caWd');
    assert.match(await txt(pg, '#castNew'), /whether or not you open Ember/);
    await pg.selectOption('#caWd', '4');
    await pg.fill('#caTm', '07:30');
    assert.match(await txt(pg, '#caGo'), /Start sending weekly to 2/);
    await pg.click('#caGo');
    await pg.waitForSelector('#castWeek');
    let w = await txt(pg, '#castWeek');
    assert.match(w, /Fridays at 07:30/);
    assert.match(w, /Next: /);
    await shot(pg, 'weekly-1280');
    await pg.click('#castWeek [data-act="castSkip"]');
    await pg.waitForTimeout(300);
    assert.match(await txt(pg, '#castWeek'), /skipped/);
    await pg.click('#castWeek [data-act="castSkip"]');
    await pg.waitForTimeout(300);
    assert.doesNotMatch(await txt(pg, '#castWeek'), /skipped/);
    await pg.click('#castWeek [data-act="castState"][data-s="paused"]');
    await pg.waitForTimeout(300);
    assert.match(await txt(pg, '#castWeek'), /Paused[\s\S]*Nothing goes until you start it again/);
    await pg.click('#castWeek [data-act="castState"][data-s="live"]');
    await pg.waitForTimeout(300);
    // changed: the form says so, and the button saves
    await pg.click('#castWeek [data-act="castEdit"]');
    await pg.waitForTimeout(300);
    assert.match(await txt(pg, '#castNew'), /Changing your weekly broadcast/);
    assert.match(await txt(pg, '#caGo'), /Save changes/);
    await pg.fill('#caT', 'Happy Friday {name}, rest well');
    await pg.click('#caGo');
    await pg.waitForTimeout(400);
    assert.match(await txt(pg, '#castWeek'), /rest well/);
    await pg.click('#castWeek [data-act="castState"][data-s="stopped"]');
    await pg.waitForTimeout(400);
    assert.equal(await pg.locator('#castWeek').count(), 0, 'a stopped one is gone from Every week');
    // stopped by mistake: the toast's Undo starts it again
    await pg.click('.toast [data-act="castState"][data-s="live"]');
    await pg.waitForSelector('#castWeek');
    await pg.click('#castWeek [data-act="castState"][data-s="stopped"]');
    await pg.waitForTimeout(400);
    assert.equal(await pg.locator('#castWeek').count(), 0, 'stopped again');
  },
);
await step('later: waiting in the log, and taken back', async () => {
  await pg.fill('#caT', 'Later {name}');
  await pg.click('[data-seg="castWhen"] [data-val="later"]');
  await pg.waitForSelector('#caAt');
  await pg.click('#caGo');
  await pg.waitForTimeout(400);
  assert.match(await txt(pg, '#castLog'), /Later \{name\}[\s\S]*Goes/);
  await pg.click('#castLog [data-act="castOpen"] >> nth=0');
  await pg.click('[data-act="castCancel"]');
  await pg.waitForTimeout(400);
  assert.doesNotMatch(await txt(pg, '#castLog'), /Later \{name\}/);
});
await step('with email not switched on, the switch is not offered and the page says why', async () => {
  const p2 = await coach(390, 'light', { ...STAND, mail: { on: false } });
  assert.equal(await p2.locator('#caMail').count(), 0);
  assert.match(await txt(p2, '#castMail'), /Email is not switched on yet/);
  await p2.context().close();
});
for (const w of [320, 390, 1280, 1440])
  for (const theme of ['light', 'dark'])
    await step(`looks finished at ${w} in ${theme}`, async () => {
      const p = await coach(w, theme);
      await p.fill('#caT', 'Morning {name}');
      await p.click('[data-seg="castWhen"] [data-val="week"]');
      await p.waitForSelector('#caWd');
      await p.click('#caGo');
      await p.waitForSelector('#castWeek');
      await p.fill('#caT', 'Morning {name}, no class Monday.');
      await p.check('#caMail');
      await p.waitForTimeout(300);
      await noSideways(p, `${w} ${theme}`);
      await shot(p, `casts-${w}-${theme}`);
      await p.context().close();
    });

await browser.close();
server.kill();
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:\n  ' + [...new Set(errs)].join('\n  '));
if (results.some(r => r[0] === 'FAIL') || errs.length) process.exit(1);
