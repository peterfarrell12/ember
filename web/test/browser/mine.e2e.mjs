// A person's own insights, in a real browser: what a coach is shown about a client, turned on your own diary.
// A seeded month of food and weigh-ins (prototype/test/seed.js), with the guided first run already behind.
//   node web/test/browser/mine.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8794'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8794/index.html#today';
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
const open = async ({ width = 390, guided = true } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(g => {
    localStorage.setItem('ember:device-only', '1');
    if (g) localStorage.setItem('ember:guided', '1');
  }, guided);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="progress"]');
  return pg;
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
/* the first thing saved to a day can earn a badge, shown over the screen: put it away */
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1500 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
const insights = async pg => {
  await pg.click('.tabs [data-tab="progress"]');
  await pg.click('[data-act="pview"][data-v="ins"]');
  await pg.waitForSelector('#myMaint');
};

try {
  const pg = await open();

  await step('Progress has Insights: the week, an estimate of what you burn, and week against week', async () => {
    await insights(pg);
    const burn = await text(pg, '#myMaint');
    assert.match(burn, /Estimate/i, 'marked as an estimate');
    assert.match(burn, /kcal a day would hold your weight level/);
    assert.match(burn, /Over the last \d+ logged days you ate about [\d,]+ kcal a day/);
    assert.match(burn, /Nothing changes by itself/);
    assert.ok((await pg.locator('#cvWeeks tbody tr').count()) >= 4, 'a row for each week');
    assert.match(await text(pg, '#cvGrid'), /Each day against the target you have today/);
    assert.doesNotMatch(await text(pg, '#main'), /\b(they|their|client)\b/i, 'worded for the person, not a coach');
  });

  await step('a goal with a target weight shows how far along you are, and can be marked reached', async () => {
    await pg.click('[data-act="myGoal"]');
    await pg.fill('#mgT', 'Reach 82 kg');
    await pg.fill('#mgK', '82');
    await pg.click('[data-act="myGoalSave"]');
    assert.match(await text(pg, '#myGoals'), /Reach 82 kg/);
    assert.match(await text(pg, '#myGoals'), /% of the way, now [\d.]+ kg/);
    await pg.click('[data-act="myGoalDone"]');
    assert.match(await text(pg, '#myGoals'), /Reached today/i);
  });

  await step('habits of your own are on To do today: a plain one ticks, one Ember measures ticks itself', async () => {
    await pg.click('[data-act="myHabitsEdit"] >> nth=0');
    await pg.click('[data-act="hbNew"][data-n="Hit your protein target"]');
    await pg.click('[data-act="hbDone"]');
    await pg.click('.btn[data-act="hbNew"]');
    await pg.fill('#hfN', 'Walk after dinner');
    await pg.click('[data-act="hbDays"][data-v="wk"]');
    await pg.click('[data-act="hbDays"][data-v="all"]');
    await pg.click('#hfL [data-w="2"]');
    await pg.click('[data-act="hbDone"]');
    assert.match(await text(pg, '#hbBody'), /Walk after dinner \| Every day · until/);
    await pg.click('[data-act="hbSave"]');
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#todo');
    const card = await text(pg, '#todo');
    assert.match(card, /To do today/);
    assert.match(card, /Hit your protein target \| Ticks itself/);
    assert.match(card, /Walk after dinner/);
    assert.doesNotMatch(card, /coach/i, 'nothing about a coach when there is none');
    await pg.click('#todo .todo-r:has-text("Walk after dinner")');
    await award(pg);
    // done, it folds under the count of what is done
    await pg.waitForSelector('#todo .todo-done .todo-r[aria-pressed="true"]:has-text("Walk after dinner")', {
      state: 'attached',
    });
    assert.match(await text(pg, '#todo .todo-done summary'), /1 done/);
    await pg.click('#todo .todo-r:has-text("Hit your protein target")');
    assert.equal(
      await pg.locator('#todo .todo-r[aria-pressed="true"]:has-text("Hit your protein target")').count(),
      0,
      'the measured one is not ticked by hand',
    );
  });

  await step('how you feel: switched on by the person, three taps on Today, kept in the diary', async () => {
    assert.equal(await pg.locator('#pulseCard').count(), 0, 'not asked until it is switched on');
    await insights(pg);
    await pg.click('[data-act="myPulseFlip"]');
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#pulseCard');
    assert.doesNotMatch(await text(pg, '#pulseCard'), /coach/i, 'nothing about a coach when there is none');
    for (const k of ['m', 'e', 'h']) await pg.click(`[data-act="pulseSet"][data-k="${k}"][data-n="4"]`);
    await pg.waitForSelector('button#pulseCard');
    assert.match(await text(pg, '#pulseCard'), /How you feel today \| Mood 4 · Energy 4 · Hunger 4 out of 5/);
    await insights(pg);
    assert.match(await text(pg, '#myPulse'), /Mood \| 4\.0/);
  });

  await step('calories for training days: not under the lowest target Ember sets, then used', async () => {
    await pg.click('[data-act="myTrainKcal"]');
    await pg.fill('#mtK', '900');
    await pg.click('[data-act="myTrainKcalSave"]');
    assert.equal(await pg.locator('#mtK').count(), 1, 'a figure under the floor is not saved');
    await pg.fill('#mtK', '2300');
    await pg.click('[data-act="myTrainKcalSave"]');
    await pg.waitForFunction(() => /2,300 kcal on the days you train/.test(document.querySelector('#main').innerText));
  });

  await step('a report of your own over 4, 8 or 12 finished weeks', async () => {
    await pg.click('[data-act="myReport"]');
    await pg.waitForSelector('[data-act="myReportShare"]');
    const sheet = await text(pg, '.scrim >> nth=-1');
    assert.match(sheet, /Your 8 weeks/);
    assert.match(sheet, /Weight \| [\d.]+ kg to [\d.]+ kg/);
    assert.match(sheet, /Nothing is sent anywhere unless you share it/);
    await pg.click('.scrim >> nth=-1 >> .seg button >> nth=0');
    await pg.waitForFunction(() => /Your 4 weeks/.test(document.body.innerText));
    await pg.click('.scrim >> nth=-1 >> [data-act="close"]');
  });

  await step('Today leads with one thing worth knowing, which opens Insights', async () => {
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#insightStrip');
    assert.match(await text(pg, '#insightStrip'), /Worth knowing/);
    await pg.click('#insightStrip');
    await pg.waitForSelector('#myMaint');
  });

  await step('nothing is wider than the screen at 320 px', async () => {
    const p = await open({ width: 320 });
    await insights(p);
    assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    await p.context().close();
  });

  await step('on a computer: sections down the side, cards in columns, and a search that finds a food', async () => {
    const p = await open({ width: 1280 });
    await p.waitForSelector('body.mew .sb-i[data-tab="train"]');
    assert.equal(await p.locator('nav.tabs .fab').count(), 0, 'the tab bar is the side bar here');
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.mw')).columnCount), '2');
    await p.click('.sb-i[data-tab="train"]');
    await p.waitForSelector('.sb-i[data-tab="train"][aria-current="page"]');
    await p.click('.sb-i[data-act="myInsightsOpen"]');
    await p.waitForSelector('#myMaint');
    await p.keyboard.press('Control+k');
    await p.fill('#ckQ', 'chicken');
    await p.waitForSelector('#ckList .ck-i');
    assert.match(await text(p, '#ckList'), /chicken/i);
    await p.keyboard.press('Enter');
    await p.waitForSelector('#q');
    assert.match(await p.inputValue('#q'), /chicken/i, 'the food is searched for in the Add dialog');
    assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    // a narrow window is the phone layout again
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForSelector('nav.tabs .fab');
    assert.equal(await p.evaluate(() => document.body.classList.contains('mew')), false);
    await p.context().close();
  });

  await step('the device-only mode the older tests use keeps the four Progress views', async () => {
    const p = await open({ guided: false });
    await p.click('.tabs [data-tab="progress"]');
    await p.waitForSelector('[data-act="pview"][data-v="train"]');
    assert.equal(await p.locator('[data-act="pview"][data-v="ins"]').count(), 0);
    assert.equal(await p.locator('#insightStrip').count(), 0);
    await p.context().close();
  });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log(errs.join('\n'));
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
