// The first week of someone who uses Ember on their own, on a phone (Peter, 22 December 2026): the targets said
// plainly, foods to tap before there is any history, a typed meal split with no request to Ember AI, a programme
// that fits the kit they have, no kg box beside a bodyweight move, and one tap to start again after days away.
//   node web/test/browser/firstweek.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8851'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8851/index.html#today';
const results = [],
  errs = [];
let cur = null;
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    if (process.env.FAILSHOT && cur) await cur.screenshot({ path: `${process.env.FAILSHOT}/fw-${results.length}.png` });
    results.push([
      'FAIL',
      name +
        '\n      ' +
        String(e && e.message)
          .split('\n')
          .slice(0, 6)
          .join(' | '),
    ]);
  }
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const text = (pg, sel) => pg.locator(sel).first().innerText();
const shot = async (pg, n) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(400);
  await pg.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
};
const noSideScroll = async (pg, what) =>
  assert.ok(
    await pg.evaluate(() => {
      const b = [...document.querySelectorAll('#sheets .scrim:last-child .sheet-b')].pop();
      return document.documentElement.scrollWidth <= innerWidth + 1 && (!b || b.scrollWidth <= b.clientWidth + 1);
    }),
    what + ' scrolls sideways',
  );
/* put away every card that celebrates something */
const cheer = async pg => {
  for (let i = 0; i < 9; i++) {
    const b = pg.locator('.cele [data-act="celeNext"]').first();
    if (!(await b.count())) return;
    await b.click();
    await pg.waitForTimeout(500);
  }
};
const shut = pg =>
  pg.evaluate(() => document.querySelectorAll('#sheets .scrim [data-act="close"]').forEach(b => b.click()));
const toAdd = async (pg, meal) => {
  await shut(pg);
  await pg.waitForTimeout(350);
  await cheer(pg);
  await pg.click('#chipAdd');
  await pg.click('#quickAdd .qa-t[data-to="add"]');
  await pg.click(`[data-seg="addMeal"] [data-val="${meal}"]`);
};
const at = async (pg, when) => {
  await pg.clock.setSystemTime(new Date(when));
  await pg.reload();
  await pg.waitForSelector('.tabs [data-tab="train"]');
  await pg.waitForTimeout(500);
  await cheer(pg);
};

try {
  for (const [w, theme] of [
    [390, 'light'],
    [320, 'dark'],
  ]) {
    const on = n => `${w}: ${n}`,
      ctx = await browser.newContext({
        viewport: { width: w, height: w === 320 ? 640 : 844 },
        colorScheme: theme,
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
      });
    await ctx.clock.install({ time: new Date('2027-01-04T08:00:00') });
    await ctx.addInitScript(() => {
      localStorage.setItem('ember:device-only', '1');
      localStorage.setItem('ember:guided', '1');
    });
    const pg = (cur = await ctx.newPage());
    pg.setDefaultTimeout(8000);
    pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(APP);

    await step(on('the first targets are said beside the button, with the boxes put away'), async () => {
      await pg.fill('#hcD', '3');
      await pg.fill('#hcM', '3');
      await pg.fill('#hcY', '1990');
      await pg.click('#hcCard .btn');
      await pg.click('#tgBody button:has-text("Female")');
      await pg.fill('[data-k="cm"]', '168');
      assert.equal(await pg.locator('#tgSum').isVisible(), false, 'nothing is said before there is enough to go on');
      await pg.fill('[data-k="kg"]', '72');
      await pg.waitForSelector('#tgSum:not(.hide)');
      const sum = await text(pg, '#tgSum'),
        k = sum.match(/([\d,]+)\s*kcal/)[1];
      assert.match(sum, /g protein[\s\S]*Estimate/);
      assert.equal(await pg.locator('#tgK').count(), 0, 'the five boxes are put away');
      assert.ok((await text(pg, '.tg-figs')).includes(k), 'the card says the same figure');
      await noSideScroll(pg, 'the targets');
      await shot(pg, `${w}-targets`);
      await pg.click('[data-act="tgOpen5"]');
      assert.equal(await pg.inputValue('#tgK'), k.replace(',', ''));
      await pg.click('[data-act="saveTargets"]');
    });

    await step(on('the first list has common foods in it, and one tap logs one'), async () => {
      await pg.click('[data-seg="addMeal"] [data-val="b"]');
      await pg.waitForSelector('#addCommon');
      assert.match(await text(pg, '#addCommon'), /common at breakfast/i);
      const list = await text(pg, '#addCommon + .list');
      assert.match(list, /Porridge/);
      assert.match(list, /1 small pot/, 'a yoghurt is a pot, not a spoon');
      await noSideScroll(pg, 'the first list');
      await shot(pg, `${w}-common`);
      await pg.click('#addCommon + .list .qadd');
      await pg.waitForTimeout(600);
      await shut(pg);
      await pg.waitForTimeout(700);
      await cheer(pg);
      await shut(pg);
    });

    await step(on('a typed meal is split into its foods with no request to Ember AI'), async () => {
      await toAdd(pg, 'l');
      await pg.fill('#q', '2 eggs and toast');
      await pg.waitForSelector('#addTyped');
      const t = await text(pg, '#addTyped');
      assert.match(t, /Egg, boiled/);
      assert.match(t, /2 medium eggs/);
      assert.match(t, /toasted/);
      assert.match(t, /Add all 2 to lunch, \d+ kcal/);
      await noSideScroll(pg, 'the typed meal');
      await shot(pg, `${w}-typed`);
      // one dish, and a list with something the food lists do not have, are left as they were
      for (const q of ['ham and cheese sandwich', 'zzqx and toast']) {
        await pg.fill('#q', q);
        await pg.waitForTimeout(400);
        assert.equal(await pg.locator('#addTyped').count(), 0, q);
      }
      await pg.fill('#q', '2 eggs and toast');
      await pg.waitForSelector('#addTyped');
      await pg.click('[data-act="addTyped"]');
      await pg.waitForTimeout(600);
      await cheer(pg);
      await pg.click('.tabs [data-tab="nutrition"]');
      const day = await pg.evaluate(() => document.querySelector('#nvDiary').innerText);
      assert.match(day, /Egg, boiled/);
      assert.match(day, /bread, toasted/i);
    });

    await step(on('someone new with a gym is shown the gym programme, laid out, with Start on it'), async () => {
      await pg.click('.tabs [data-tab="train"]');
      await pg.click('[data-act="trainSetup"]');
      await pg.click('[data-seg="tsGoal"] [data-val="start"]');
      await pg.click('[data-seg="tsKit"] [data-val="gym"]');
      await pg.click('[data-act="trainSetupGo"]');
      await pg.waitForSelector('#tsRes');
      assert.doesNotMatch(await text(pg, '#tsRes h2'), /Bodyweight/);
      await noSideScroll(pg, 'the programme');
      await shot(pg, `${w}-programme`);
      await pg.click('.scrim:last-child [data-act="close"]');
      await pg.waitForTimeout(400);
      await pg.click('[data-seg="tsKit"] [data-val="none"]');
      await pg.click('[data-act="trainSetupGo"]');
      await pg.waitForSelector('#tsRes');
      assert.match(await text(pg, '#tsRes h2'), /Bodyweight/);
      await pg.click('#sheets .scrim:last-child [data-act="progUse"]');
      await pg.waitForSelector('#fdBody');
      await pg.click('[data-act="fdSave"]');
      await pg.waitForTimeout(500);
    });

    await step(on('a bodyweight move has no kg box until one is asked for'), async () => {
      await shut(pg);
      await pg.click('.tabs [data-tab="train"]');
      await pg.locator('[data-act="trainStart"], [data-act="trainDay"]').first().click();
      await pg.waitForSelector('#wkList .ft-ex');
      const first = '#wkList .ft-ex[data-ex="0"]';
      assert.equal(await pg.locator(`${first} [data-f="w"]`).count(), 0);
      await shot(pg, `${w}-workout`);
      await pg.click(`${first} [data-act="wkMenu"]`);
      await pg.click('[data-act="wkKg"]');
      await pg.waitForSelector(`${first} [data-f="w"]`);
      await pg.click(`${first} [data-act="wkMenu"]`);
      assert.equal(await pg.locator('[data-act="wkKg"]').count(), 0, 'it is not offered twice');
      await pg.keyboard.press('Escape');
    });

    await step(on('after days away one tap logs the last lunch, by the day it was'), async () => {
      await at(pg, '2027-01-08T12:40:00');
      // the session left open on Monday is put away first: it would lead the page
      await pg.click('.tabs [data-tab="train"]');
      await pg.locator('[data-act="wkDiscard"]').first().click();
      await pg.waitForTimeout(400);
      const sure = pg.locator('#sheets [data-act="wkDiscard"], #sheets [data-act="wkDiscardGo"]');
      if (await sure.count()) await sure.first().click();
      await pg.click('.tabs [data-tab="today"]');
      const next = pg.locator('[data-tour="today.next"]').first();
      await pg.waitForFunction(() => /Same again/.test(document.querySelector('[data-tour="today.next"]')?.innerText));
      const t = await next.innerText();
      assert.match(t, /Good to see you back/);
      assert.match(t, /Monday's lunch: Egg, boiled/);
      await noSideScroll(pg, 'Overview');
      await shot(pg, `${w}-back`);
      await pg.click('[data-act="copyLast"]');
      await pg.waitForTimeout(600);
      await cheer(pg);
      await pg.click('.tabs [data-tab="nutrition"]');
      assert.match(await pg.evaluate(() => document.querySelector('#nvDiary').innerText), /Egg, boiled/);
    });

    await step(on('exercise opens on a walk, not on the first sport in a list'), async () => {
      await pg.click('#chipAdd');
      await pg.click('#quickAdd .qa-t[data-to="activity"]');
      const ex = pg.locator('[data-act="addExercise"], [data-to="addExercise"]').first();
      if (await ex.count()) await ex.click();
      await pg.waitForSelector('#exAct');
      assert.equal(await pg.inputValue('#exAct'), 'Walking');
      assert.equal(await pg.inputValue('#exMin'), '30');
      await shut(pg);
    });

    await step(on('To do today says what ticks each row'), async () => {
      await pg.click('.tabs [data-tab="today"]');
      const t = await pg.evaluate(() => document.querySelector('#view, main').innerText);
      assert.match(t, /Ticks at 30 minutes of activity/);
      assert.doesNotMatch(t, /Ticks itself/);
    });
    await ctx.close();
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
