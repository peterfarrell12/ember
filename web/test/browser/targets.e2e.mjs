// To-dos linked to a figure Ember holds (steps, water, movement, sleep, food), in a real browser as someone with
// an account sees them: Daily targets for a person and for a coach's client, the Targets group on To do today
// with its live figures, a glass of water from the row, steps typed in, the link in the habit form, and the
// habit's page. Phone at 390 and 320, light and dark; the coach at 1440 and 390.
//   node web/test/browser/targets.e2e.mjs  (after a build); SHOTS=dir to keep screenshots
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8811'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8811/index.html#today';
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
const open = async ({ width = 390, height = 844, dark = false, seeds = ['seed.js'] } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  for (const f of [...seeds, 'mock.js']) await ctx.addInitScript({ path: proto + f });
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
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  return pg;
};
const coach = async (width, height = 900) => {
  const pg = await open({ width, height });
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  return pg;
};
const shot = async (pg, name) =>
  process.env.SHOTS && (await pg.waitForTimeout(450), pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const fits = pg => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
/* the first thing saved to a day can earn a badge, shown over the screen: put it away */
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1200 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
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
  const pg = await open();

  await step('To do today offers Daily targets, and the sheet is switches and numbers', async () => {
    await pg.waitForSelector('#todo');
    await pg.click('#todo [data-act="tgOpen"]');
    await pg.waitForSelector('#tgRows');
    const rows = await text(pg, '#tgRows');
    assert.match(rows, /Steps \| From a watch or phone, or typed in/);
    assert.match(rows, /Water[\s\S]*Active minutes[\s\S]*Sleep[\s\S]*Protein[\s\S]*Fibre[\s\S]*Workouts/);
    assert.equal(await pg.locator('#tgRows .stp').count(), 0, 'nothing is switched on to begin with');
    assert.match(await text(pg, '#tgNote'), /starting point, not advice for a condition/);
    assert.ok(await fits(pg));
    await shot(pg, '01-targets-sheet-empty');
  });

  await step('switch on steps, water, active minutes and workouts, with numbers of your own', async () => {
    await pg.click('[data-act="tgFlip"][data-k="steps"]');
    await pg.fill('#tgV-steps', '6000');
    await pg.click('[data-act="tgFlip"][data-k="water"]');
    await pg.fill('#tgV-water', '0.5');
    await pg.click('[data-act="tgFlip"][data-k="move"]');
    await pg.click('[data-act="tgStep"][data-k="move"][data-d="1"]');
    await pg.click('[data-act="tgFlip"][data-k="train"]');
    await pg.click('[data-act="tgStep"][data-k="train"][data-d="-1"]');
    const rows = await text(pg, '#tgRows');
    assert.match(rows, /Steps \| 6,000 steps a day/);
    assert.match(rows, /Water \| 0\.5 litres a day/);
    assert.match(rows, /Active minutes \| 35 minutes a day/);
    assert.match(rows, /Workouts \| 2 times a week, on whichever days suit/);
    await shot(pg, '02-targets-sheet-set');
    await pg.click('#tgSave');
    await award(pg);
  });

  await step('each target is a row under Targets with its live figure, not folded away', async () => {
    await pg.waitForSelector('#todoTg');
    const tg = await text(pg, '#todoTg');
    assert.match(tg, /^Targets \| Set targets/);
    assert.match(tg, /6,000 steps \| 0 of 6,000 steps · Tap to type them in/);
    assert.match(tg, /Drink 0\.5 litres of water \| 0 of 0\.5 L/);
    assert.match(tg, /Move for 35 minutes \| \d+ of 35 min/);
    assert.match(tg, /Do a workout \| 0 of 2 this week/);
    assert.equal(await pg.locator('#todoTg .hb-ring').count(), 3, 'a ring for each one with a number');
    assert.ok(await fits(pg));
    await shot(pg, '03-today-targets');
  });

  await step('a glass of water from the row: two of them reach the target and it ticks itself', async () => {
    const q = '#todoTg .todo-q';
    assert.match(await text(pg, q), /\+250 ml/);
    await pg.click(q);
    await award(pg);
    await pg.waitForFunction(() => /0\.3 of 0\.5 L/.test(document.querySelector('#todoTg').innerText));
    await pg.click(q);
    await award(pg);
    await pg.waitForSelector('#todo .todo-done .todo-r[aria-pressed="true"]:has-text("Drink 0.5 litres of water")', {
      state: 'attached',
    });
    assert.doesNotMatch(await text(pg, '#todoTg'), /water/, 'done, it leaves Targets');
  });

  await step('a tap on steps opens the sheet to type them in, and reaching the number ticks it', async () => {
    await pg.click('#todoTg .todo-r:has-text("6,000 steps")');
    await pg.waitForSelector('#btS');
    await pg.fill('#btS', '4200');
    await pg.click('[data-act="bodyTypeSave"]');
    await award(pg);
    await pg.waitForFunction(() => /4,200 of 6,000 steps · Typed in/.test(document.querySelector('#todoTg').innerText));
    await shot(pg, '04-today-steps-part');
    await pg.click('#todoTg .todo-r:has-text("6,000 steps")');
    await pg.fill('#btS', '6400');
    await pg.click('[data-act="bodyTypeSave"]');
    await award(pg);
    await pg.waitForSelector('#todo .todo-done .todo-r[aria-pressed="true"]:has-text("6,000 steps")', {
      state: 'attached',
    });
  });

  await step('a tap on active minutes opens Add exercise', async () => {
    await pg.click('#todoTg .todo-r:has-text("Move for 35 minutes")');
    await pg.waitForSelector('.sheet');
    assert.match(await text(pg, '.sheet >> nth=-1'), /exercise/i);
    await act(pg, 'close');
    await pg.waitForTimeout(350);
  });

  await step('the habit form links a to-do too: sleep with a target, named by Ember until you name it', async () => {
    await pg.click('#todo [data-act="hbView"]');
    await pg.waitForSelector('[data-act="myHabitsEdit"]');
    await pg.click('[data-act="myHabitsEdit"] >> nth=0');
    await pg.waitForSelector('#hbBody');
    assert.match(await text(pg, '#hbBody'), /6,000 steps \| Every day · ongoing · linked to steps/);
    await pg.click('.btn[data-act="hbNew"]');
    await pg.click('#hfC [data-k="link"]');
    await pg.waitForSelector('#hfLk');
    assert.equal(await pg.locator('#hfLk .chip-b').count(), 11, 'eleven links to choose from');
    await pg.click('#hfLk [data-k="sleep"]');
    assert.equal(await pg.inputValue('#hfN'), 'Sleep 7 hours');
    await pg.fill('#hfLv', '7.5');
    assert.equal(await pg.inputValue('#hfN'), 'Sleep 7.5 hours', 'the name follows the number');
    assert.match(await text(pg, '#hfLs'), /Ticks itself from your watch, or sleep typed in/);
    await shot(pg, '05-form-linked');
    await pg.click('[data-act="hbDone"]');
    assert.match(await text(pg, '#hbBody'), /Sleep 7\.5 hours \| Every day · ongoing · linked to sleep/);
    await pg.click('[data-act="hbSave"]');
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#todoTg');
    assert.match(await text(pg, '#todoTg'), /Sleep 7\.5 hours \| 0 of 7\.5 hours · Tap to type it in/);
  });

  await step("a linked to-do's page says what it is linked to and how to get there", async () => {
    await pg.click('#todoTg .todo-w:has-text("Sleep 7.5 hours") .todo-i');
    await pg.waitForSelector('#hbPage');
    const page = await text(pg, '#hbPage');
    assert.match(page, /Sleep 7\.5 hours \| Your own · Every day · ongoing · linked to sleep/);
    assert.match(await text(pg, '#hbLk'), /0 of 7\.5 hours today\. This one ticks itself\.[\s\S]*Type your sleep in/);
    await shot(pg, '06-habit-page');
    await act(pg, 'close');
    await pg.waitForTimeout(350);
  });

  await step('Settings has Daily targets, saying how many are on; a target switched off goes', async () => {
    await act(pg, 'tgOpen');
    await pg.waitForSelector('#tgRows');
    assert.equal(await pg.locator('#tgRows .tg-r.on').count(), 5, 'the four set here and the sleep one from the form');
    assert.equal(await pg.inputValue('#tgV-sleep'), '7.5');
    await pg.click('[data-act="tgFlip"][data-k="move"]');
    await pg.click('#tgSave');
    await pg.waitForSelector('#todo');
    assert.doesNotMatch(await text(pg, '#todo'), /Move for 35 minutes/);
  });

  for (const [w, dark] of [
    [320, false],
    [390, true],
  ]) {
    await step(`at ${w} wide${dark ? ', dark' : ''}: the sheet and the list fit`, async () => {
      const p2 = await open({ width: w, dark });
      await p2.click('#todo [data-act="tgOpen"]');
      await p2.waitForSelector('#tgRows');
      for (const k of ['steps', 'water', 'sleep', 'protein', 'train'])
        await p2.click(`[data-act="tgFlip"][data-k="${k}"]`);
      assert.ok(await fits(p2), 'the sheet fits');
      const over = await p2.evaluate(() =>
        [...document.querySelectorAll('#tgRows .tg-r')].some(r => r.scrollWidth > r.clientWidth + 1),
      );
      assert.ok(!over, 'no row runs past its edge');
      await shot(p2, `07-sheet-${w}${dark ? '-dark' : ''}`);
      await p2.click('#tgSave');
      await award(p2);
      await p2.waitForSelector('#todoTg');
      assert.match(await text(p2, '#todoTg'), /Hit your protein target \| \d+ of \d+ g protein/);
      assert.ok(await fits(p2), 'Today fits');
      await shot(p2, `08-today-${w}${dark ? '-dark' : ''}`);
      await p2.context().close();
    });
  }

  /* ---------- the coach ---------- */
  const co = await coach(1440);
  await openClient(co);

  await step("a coach sets a client's daily targets from Set up", async () => {
    await co.click('#chSetUp');
    assert.match(await text(co, '.menu'), /Habits[\s\S]*Daily targets[\s\S]*Weigh-ins and photos/);
    await co.click('.menu [data-act="tgOpen"]');
    await co.waitForSelector('#tgRows');
    assert.match(await text(co, '.sheet >> nth=-1'), /^Daily targets for /);
    assert.match(await text(co, '#tgNote'), /You are not sent the figure/);
    assert.match(await text(co, '#tgNote'), /sample client, so this is kept here and sent to nobody/);
    await co.click('[data-act="tgFlip"][data-k="steps"]');
    await co.fill('#tgV-steps', '10000');
    await co.click('[data-act="tgFlip"][data-k="sleep"]');
    await co.click('[data-act="tgFlip"][data-k="train"]');
    await shot(co, '09-coach-sheet');
    await co.click('#tgSave');
    await co.waitForTimeout(500);
  });

  await step("the client's plan and their habits say what is set, and that each is linked", async () => {
    await co.click('[data-act="ccTab"][data-t="road"]'); // their plan is on the Roadmap tab
    const plan = await text(co, '#chPlan');
    assert.match(plan, /Daily targets \| 10,000 steps, 7 hours of sleep, 3 workouts a week/);
    await act(co, 'coHabits');
    await co.waitForSelector('#hbBody');
    const list = await text(co, '#hbBody');
    assert.match(list, /10,000 steps \| Every day · ongoing · linked to steps/);
    assert.match(list, /Do a workout \| 3 times a week · ongoing · linked to workouts/);
    await shot(co, '10-coach-habits');
  });

  await step('the coach form links a habit, shows the row the client will see, and keeps it saved', async () => {
    await co.click('.btn[data-act="hbNew"]');
    await co.click('#hfC [data-k="link"]');
    await co.click('#hfLk [data-k="water"]');
    await co.fill('#hfLv', '3');
    assert.equal(await co.inputValue('#hfN'), 'Drink 3 litres of water');
    assert.match(await text(co, '#hfLs'), /You are told the days it was reached, not the figure/);
    assert.match(await text(co, '#hfPv'), /What they see on To do today \| Drink 3 litres of water \| 0 of 3 L/);
    await shot(co, '11-coach-form');
    await co.click('#hfK');
    await co.click('[data-act="hbDone"]');
    assert.match(await text(co, '#hbBody'), /Drink 3 litres of water \| Every day · ongoing · linked to water/);
    await co.click('[data-act="hbSave"]');
    await co.waitForTimeout(400);
    // from the coach's saved habits it opens linked again
    await act(co, 'coHabits');
    await co.waitForSelector('#hbLib');
    await co.click('#hbLib [data-act="hbNew"][data-n="Drink 3 litres of water"]');
    await co.waitForSelector('#hfLk');
    assert.equal(await co.getAttribute('#hfLk [data-k="water"]', 'aria-pressed'), 'true');
    assert.equal(await co.inputValue('#hfLv'), '3');
    await act(co, 'close');
  });

  await step("Ember's starters have linked ones, each saying what it is linked to", async () => {
    await act(co, 'coHabits');
    await co.waitForSelector('#hbLib');
    await co.click('#hbLib [data-act="hbArea"][data-k="movement"]');
    assert.match(await text(co, '#hbLib'), /Do a workout \| Ticks itself · Showing up is the habit/);
    await co.click('#hbLib [data-act="hbNew"][data-n="Do a workout"]');
    await co.waitForSelector('#hfLk');
    assert.equal(await co.getAttribute('#hfLk [data-k="train"]', 'aria-pressed'), 'true');
    assert.equal(await co.getAttribute('#hfX [data-x="3"]', 'aria-pressed'), 'true', 'three times a week');
    await act(co, 'close');
  });

  await step('on a phone the coach has the same sheet, and it fits', async () => {
    const ph = await coach(390, 844);
    await openClient(ph);
    await act(ph, 'tgOpen', { who: 'c' });
    await ph.waitForSelector('#tgRows');
    for (const k of ['steps', 'water', 'move']) await ph.click(`[data-act="tgFlip"][data-k="${k}"]`);
    assert.ok(await fits(ph));
    await shot(ph, '12-coach-phone');
    await ph.context().close();
  });
} finally {
  await browser.close();
  server.kill();
}

for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:\n  ' + [...new Set(errs)].join('\n  '));
const bad = results.filter(r => r[0] === 'FAIL').length + (errs.length ? 1 : 0);
console.log(bad ? `\n${bad} failed` : `\nall ${results.length} passed`);
process.exit(bad ? 1 : 0);
