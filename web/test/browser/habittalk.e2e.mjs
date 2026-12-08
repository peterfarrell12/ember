// The Habits page with the coach's own habits first, and habits set by talking to Ember AI (Plan 10, 7 Dec 2026),
// in a real browser on the Sample clients: the header's one row, the box, the draft in the habit sheet with who it
// matched (sex only where Weight is shared), a change asked for and undone, saving to Your habits, and assigning.
// Ember AI is a stand-in here.
//   node web/test/browser/habittalk.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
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

/* the stand-in for Ember AI: a walk for female clients, and changes read from the words */
const standIn = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (!/^You are Ember AI, helping a fitness and nutrition coach set habits/.test(input)) return json(input, o);
      window.__htPrompts = (window.__htPrompts || []).concat([input]);
      await new Promise(r => setTimeout(r, 150));
      const ask = (/What the coach asks now: (.*)/.exec(input) || [])[1] || '',
        now = /The habits and who they are for now, as JSON: (.*)$/s.exec(input);
      if (/garbage/.test(ask)) return { hello: 'there' };
      if (/not sure/.test(ask)) return { q: 'Which days should they do it?' };
      if (!now)
        return {
          say: 'One habit, Wednesday and Friday, for six weeks, starting today.',
          habits: [
            {
              n: 'Walk for 10 minutes after dinner',
              why: 'A short walk after eating helps you wind down and adds to your steps.',
              k: 'tick',
              days: [2, 4],
              weeks: 6,
              start: 'today',
            },
          ],
          who: { sex: 'f', words: 'Female clients' },
        };
      const d = JSON.parse(now[1]);
      if (/8 weeks/.test(ask)) d.habits.forEach(h => (h.weeks = 8));
      if (/sleep/.test(ask)) d.habits.push({ n: 'Lights out by 11', k: 'tick', days: [0, 1, 2, 3, 4], weeks: 8 });
      if (/everyone/.test(ask)) d.who = { all: 1, words: 'Everyone' };
      return { say: 'Done.', ...d };
    };
    return cap;
  };
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async (width, height = 900, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    window.__libStand = { items: [], sends: [] };
  });
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(10000);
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
  return pg;
};
const shot = async (pg, name, full = false) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(450);
  await pg.mouse.move(0, 0);
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
};
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return (
      (!m || m.scrollWidth <= m.clientWidth + 1) &&
      document.documentElement.scrollWidth <= innerWidth + 1 &&
      [...document.querySelectorAll('.sheet')].every(s => s.scrollWidth <= s.clientWidth + 1)
    );
  });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ');
const habitsTab = async pg => {
  if (await pg.locator('.sb-i[data-tab="hbs"]').count()) return pg.click('.sb-i[data-tab="hbs"]');
  await pg.click('.tabs [data-tab="clients"]');
  await pg.click('[data-act="tab"][data-tab="hbs"]');
};
const allow = async pg => {
  await pg.waitForSelector('[data-act="aiYes"]', { timeout: 5000 });
  await pg.click('[data-act="aiYes"]');
};
const ask = async (pg, words) => {
  await pg.fill('#htAskT', words);
  await pg.click('#htAsk [data-act="htAsk"]');
};
const sheetDone = pg => pg.waitForFunction(() => !document.querySelector('#htPanel .spinner'));

try {
  const pg = await open(1440, 1000);

  await step('the Habits page opens on Your habits, with the switch, New habit and Assign in one row', async () => {
    await habitsTab(pg);
    await pg.waitForSelector('#htAsk');
    assert.equal(await pg.getAttribute('#hbView [data-k="mine"]', 'aria-pressed'), 'true');
    const first = await pg.$$eval('#hbView button', b => b.map(x => x.dataset.k));
    assert.deepEqual(first, ['mine', 'clients'], 'Your habits first');
    assert.equal(await pg.locator('.hb-hd #hbNewB').count(), 1);
    assert.equal(await pg.locator('.hb-hd #hbAssignB').count(), 1);
    assert.match(await text(pg, '#htAsk'), /Set habits with Ember AI.*nothing reaches a client until you assign it/);
    assert.ok(await fits(pg));
    await shot(pg, 'habits-mine-1440');
    // the box is on the Clients view too, with the same header
    await pg.click('#hbView [data-k="clients"]');
    await pg.waitForSelector('#hbFigs');
    assert.equal(await pg.locator('#htAsk').count(), 1);
    await pg.click('#hbView [data-k="mine"]');
  });

  await step('a habit for female clients: drafted, and matched only to those who share Weight', async () => {
    await ask(pg, 'All my female clients: a 10 minute walk after dinner, Wednesday and Friday, for 6 weeks');
    await allow(pg);
    await pg.waitForSelector('#htPanel');
    const p = (await pg.evaluate(() => window.__htPrompts))[0];
    assert.match(p, /What the coach asks now: All my female clients/);
    assert.doesNotMatch(p, /Aoife|Niamh|Sinead|Ciara|Brennan/, 'no client is named to Ember AI');
    assert.match(await text(pg, '#htPanel'), /Drafted by Ember AI · not saved.*One habit, Wednesday and Friday/);
    assert.match(await text(pg, '#htWho'), /Female clients: 4 clients match\./);
    assert.match(await text(pg, '#hbBody .list'), /Walk for 10 minutes after dinner/);
    // the four sample women are ticked, the men are not
    const ticked = await pg.$$eval('#hmWho .chk[aria-pressed="true"] .grow', b => b.map(x => x.textContent.trim()));
    assert.equal(ticked.length, 4);
    assert.ok(ticked.every(n => /Aoife|Niamh|Sinead|Ciara/.test(n)));
    assert.equal(await pg.getAttribute('#htAssign', 'aria-label'), 'Assign to 4 clients');
    assert.ok(await fits(pg));
    await shot(pg, 'habits-draft-1440');
  });

  await step('a change by talking: marked, then undone', async () => {
    const six = await text(pg, '#hbBody > .list');
    await pg.fill('#htMoreT', 'make it 8 weeks');
    await pg.click('#htPanel [data-act="htMore"]');
    await sheetDone(pg);
    await pg.waitForSelector('#htSay li');
    assert.match(await text(pg, '#htSay'), /"Walk for 10 minutes after dinner": length to 8 weeks/);
    assert.notEqual(await text(pg, '#hbBody > .list'), six, 'it ends two weeks later');
    const p = (await pg.evaluate(() => window.__htPrompts))[1];
    assert.match(p, /The habits and who they are for now, as JSON: \{"habits":\[\{"n":"Walk for 10 minutes/);
    await pg.click('#htPanel [data-act="htUndo"]');
    assert.equal(await text(pg, '#hbBody > .list'), six, 'back to six weeks');
    // and who it is for, changed by talking, ticks everyone
    await pg.fill('#htMoreT', 'for everyone');
    await pg.click('#htPanel [data-act="htMore"]');
    await sheetDone(pg);
    await pg.waitForSelector('#htWho');
    assert.match(await text(pg, '#htWho'), /Everyone: 8 clients match\./);
    await pg.click('#htPanel [data-act="htUndo"]');
    assert.match(await text(pg, '#htWho'), /Female clients: 4 clients match/);
  });

  await step('saved to Your habits, then assigned to the four, on this device for samples', async () => {
    await pg.click('[data-act="htKeep"]');
    assert.match(await text(pg, '.sheet-f'), /In your habits/);
    await pg.click('#htAssign');
    await pg.waitForSelector('#htPanel', { state: 'detached' });
    await pg.waitForSelector('.hl-r');
    assert.match(await text(pg, '#main'), /Walk for 10 minutes after dinner.*4 clients/);
    await shot(pg, 'habits-mine-after-1440');
  });

  await step('a question back, and a reply that is no use, are said in the box', async () => {
    await ask(pg, 'not sure what yet, something for sleep');
    await pg.waitForSelector('#htErr');
    assert.match(await text(pg, '#htErr'), /Which days should they do it\?/);
    await ask(pg, 'garbage please');
    await pg.waitForFunction(() => !document.querySelector('#htBusy'));
    await pg.waitForSelector('#htErr');
    assert.equal(await pg.locator('#htPanel').count(), 0, 'nothing opened');
  });

  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
  ]) {
    await step(`on a phone at ${w} in ${scheme}: the page and the draft fit`, async () => {
      const ph = await open(w, 844, scheme);
      await habitsTab(ph);
      await ph.waitForSelector('#htAsk');
      assert.ok(await fits(ph), 'the page fits');
      await shot(ph, `habits-mine-${w}-${scheme}`, true);
      await ask(ph, 'All my female clients: a 10 minute walk after dinner, Wednesday and Friday, for 6 weeks');
      await allow(ph);
      await ph.waitForSelector('#htPanel');
      assert.ok(await fits(ph), 'the draft fits');
      await shot(ph, `habits-draft-${w}-${scheme}`);
      await ph.context().close();
    });
  }

  await step('nothing threw', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}

for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
