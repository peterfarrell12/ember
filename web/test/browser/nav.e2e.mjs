// The everyday app's sections with an account, in a real browser: the tab bar (Today, Train, Nutrition,
// Progress), Quests from the flame in the header, the Train page and the Nutrition page with the full diary.
// A seeded month of food and weigh-ins (prototype/test/seed.js), with the guided first run already behind.
//   node web/test/browser/nav.e2e.mjs  (after a build)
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
const open = async ({ width = 390, guided = true, seeds = ['seed.js'], sel = '.tabs [data-tab="today"]' } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  for (const f of [...seeds, 'mock.js']) await ctx.addInitScript({ path: proto + f });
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
  await pg.waitForSelector(sel);
  return pg;
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
/* the first thing saved to a day can earn a badge, shown over the screen: put it away */
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1500 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
try {
  const pg = await open();

  await step('the tab bar is Nutrition, Fitness, Overview in the centre, Hub, More', async () => {
    const tabs = await pg.$$eval('nav.tabs [data-tab]', els => els.map(e => e.dataset.tab));
    assert.deepEqual(tabs, ['nutrition', 'train', 'today', 'hub', 'you']);
    assert.equal(await text(pg, 'nav.tabs'), 'Nutrition | Fitness | Overview | Hub | More');
    assert.equal(await pg.locator('nav.tabs .fab.home[data-tab="today"]').count(), 1, 'Overview is the centre button');
    assert.equal(await pg.getAttribute('nav.tabs .fab.home', 'aria-current'), 'page', 'and the app opens on it');
    assert.equal(await pg.locator('#chipGems').isVisible(), false);
    // the microphone stays; the chat button is gone
    assert.equal(await pg.locator('#asFab').count(), 1);
    assert.equal(await pg.locator('#msgFab').count(), 0);
    // the green plus is in the header on every tab
    for (const t of ['nutrition', 'train', 'hub', 'you', 'today']) {
      await pg.click(`.tabs [data-tab="${t}"]`);
      assert.ok(await pg.isVisible('#chipAdd'), 'quick add on ' + t);
    }
  });

  await step('Overview is four tiles: targets, nutrition, the workout, progress, each going somewhere', async () => {
    await pg.waitForSelector('#fvHead');
    for (const id of ['#fvTargets', '#fvNutrition', '#fvProgress']) assert.equal(await pg.locator(id).count(), 1, id);
    assert.match(await text(pg, '#fvTargets'), /kcal/);
    assert.match(await text(pg, '#fvNutrition'), /Protein[\s\S]*Carbs[\s\S]*Fat[\s\S]*Fibre/);
    // nothing in Progress that has no figure behind it draws an empty chart
    assert.equal(await pg.locator('#fvProgress svg.fv-ch:empty').count(), 0);
    await pg.click('#fvNutrition');
    await pg.waitForSelector('nav.tabs [data-tab="nutrition"][aria-current="page"]');
    await pg.click('.tabs [data-tab="today"]');
    await pg.click('#fvProgress [data-tab="progress"]');
    await pg.waitForSelector('#nvProgress');
    assert.equal(await pg.getAttribute('nav.tabs .fab.home', 'aria-current'), 'page', 'Progress belongs to Overview');
    await pg.click('#nvProgress [data-act="tab"]');
    await pg.waitForSelector('#fvHead');
    // the date opens the calendar
    // the calendar is a page with a way back, and the tab it came from stays lit
    await pg.click('#fvHead [data-act="cal"]');
    await pg.waitForSelector('#calHead');
    assert.equal(await pg.locator('.scrim').count(), 0, 'a page, not a sheet');
    assert.equal(await pg.getAttribute('nav.tabs .fab.home', 'aria-current'), 'page', 'opened from Overview');
    await pg.click('#calHead [data-act="tab"]');
    await pg.waitForSelector('#fvHead');
  });

  await step('Join a journey: one strip at the foot of Overview, unranked, put away with Not now', async () => {
    assert.match(await text(pg, '#fvJourney'), /Join a journey.*nobody ranked/);
    await pg.click('#fvJourney [data-act="myJrNew"]');
    await pg.waitForSelector('.sheet');
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('.sheet', { state: 'detached' });
    await pg.click('#fvJourney [data-act="fvJrNo"]');
    await pg.waitForSelector('#fvJourney', { state: 'detached' });
  });

  await step('the green plus: eight things to log from any screen, each opening its own sheet', async () => {
    await pg.click('.tabs [data-tab="hub"]');
    await pg.click('#chipAdd');
    await pg.waitForSelector('#quickAdd');
    assert.equal(await pg.locator('#quickAdd .qa-t').count(), 8);
    assert.match(await text(pg, '#quickAdd'), /Activity[\s\S]*Meal[\s\S]*Water[\s\S]*Caffeine[\s\S]*Photos/);
    await pg.click('#quickAdd .qa-t[data-to="add"]');
    await pg.waitForSelector('#addBody');
    assert.equal(await pg.locator('#quickAdd').count(), 0, 'the menu is put away first');
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(() => !document.querySelector('#addBody'));
  });

  await step('Hub without a coach: a way to join one, and no empty tiles', async () => {
    await pg.click('.tabs [data-tab="hub"]');
    await pg.waitForSelector('nav.tabs [data-tab="hub"][aria-current="page"]');
    assert.equal(await pg.locator('#hubJoin').count(), 1);
    assert.equal(await pg.locator('#hubMsgs').count(), 0);
    assert.equal(await pg.locator('#hubCheckin').count(), 0);
    assert.equal(await pg.locator('#hubN:not(.hide)').count(), 0, 'no count with nothing waiting');
  });

  await step('More: you, quests, the calendar, the exercise library, apps and devices, settings', async () => {
    await pg.click('.tabs [data-tab="you"]');
    await pg.waitForSelector('#moMe');
    assert.match(
      await text(pg, '#moMain'),
      /Calendar[\s\S]*Exercise library[\s\S]*Apps and devices[\s\S]*Account and settings/,
    );
    await pg.click('#moQuests');
    await pg.waitForSelector('#nvQuests');
    await pg.click('#nvQuests [data-act="tab"]');
    await pg.waitForSelector('#moMe');
  });

  await step('the flame opens Streak and quests, with gems on it and a way back to where you were', async () => {
    await pg.click('.tabs [data-tab="train"]');
    await pg.click('#chipStreak');
    await pg.waitForSelector('#nvQuests');
    assert.match(await text(pg, '#nvQuests'), /Streak and quests.*gems/);
    assert.match(await pg.innerText('#main'), /Daily quests/);
    assert.match(await pg.innerText('#main'), /Achievements/);
    assert.equal(await pg.locator('nav.tabs .tab[aria-current="page"]').count(), 0);
    await pg.click('#nvQuests [data-act="tab"]');
    await pg.waitForSelector('nav.tabs [data-tab="train"][aria-current="page"]');
  });

  await step(
    'Train is one page: the week, the session card, three starts, history, recovery, the library',
    async () => {
      const main = await pg.innerText('#main');
      assert.doesNotMatch(main, /Today's tasks/);
      assert.equal(await pg.locator('.thero').count(), 1);
      assert.deepEqual(await pg.$$eval('.nv-3 .nv-t', els => els.map(e => e.dataset.act)), [
        'quickStart',
        'addExercise',
        'timer',
      ]);
      for (const id of ['#nvHist', '#nvRecover', '#nvLib']) assert.equal(await pg.locator(id).count(), 1, id);
      assert.match(await pg.innerText('#nvRecover'), /Start a rehab plan/);
      // three routines at first, the rest on request
      assert.equal(await pg.locator('#nvRecover [data-act="routine"]').count(), 3);
      await pg.click('[data-act="nvRoutines"]');
      assert.ok((await pg.locator('#nvRecover [data-act="routine"]').count()) > 3);
      // the library row opens the exercise browser
      await pg.click('#nvLib [data-act="exLib"]');
      await pg.waitForSelector('.sheet');
      await pg.keyboard.press('Escape');
      await pg.waitForSelector('.sheet', { state: 'detached' });
    },
  );

  await step(
    'with a programme: its days as rows with the next one marked, and no card of noughts before a first session',
    async () => {
      await pg.click('.thero [data-act="progs"]');
      await pg.click('.sheet [data-act="tplView"][data-id="t-ul4"]');
      await pg.click('.sheet [data-act="progUse"]');
      // starting a programme asks which days it is trained on, with a spread already picked
      await pg.waitForSelector('#fdBody');
      assert.match(await text(pg, '#fdSay'), /Monday, Tuesday, Thursday and Friday/);
      // Not now here, so Overview's Coming up still has the days to ask for (saving them is in workout.e2e.mjs)
      await pg.click('.sheet:has(#fdBody) .sheet-f [data-act="close"]');
      await pg.waitForSelector('#fdBody', { state: 'detached' });
      await pg.waitForSelector('#nvProg');
      const prog = await text(pg, '#nvProg');
      assert.match(prog, /Your programme/);
      assert.match(prog, /Next/);
      assert.equal(await pg.locator('#nvProg .nv-r').count(), 4);
      assert.match(prog, /Whole programme.*Training days.*Change/);
      // how the week stands is said once, in the line under the days; This week comes with the first session
      assert.match(await text(pg, '.tweek-w'), /0 of 4 strength sessions this week/);
      assert.equal(await pg.locator('#nvWeek').count(), 0);
    },
  );

  await step('Coming up on Overview: training days first, then the week ahead, each opening its day', async () => {
    await award(pg);
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#fvComing');
    assert.match(await text(pg, '#fvComing'), /Coming up.*Pick your training days/);
    await pg.click('#fvComing [data-act="fvDays"]');
    await pg.waitForSelector('#calSetB');
    for (const wd of [0, 1, 2, 3, 4, 5, 6]) await pg.click(`#calSetB .wds [data-wd="${wd}"]`);
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('.sheet', { state: 'detached' });
    await pg.waitForSelector('#fvComing .fv-cr[data-date]');
    assert.match(await text(pg, '#fvComing'), /Coming up.*Calendar.*Tomorrow/);
    assert.ok((await pg.locator('#fvComing .fv-cr').count()) <= 4, 'four at most');
    await pg.click('#fvComing .fv-cr[data-date]');
    await pg.waitForSelector('#calBody');
    await pg.click('#calHead [data-act="tab"]');
    await pg.waitForSelector('#fvComing');
    await pg.click('.tabs [data-tab="train"]');
  });

  await step('history opens as a page with a filter by kind and a search by name', async () => {
    assert.match(await pg.innerText('#nvHist'), /Padel/);
    // one activity in the seed: no "All" link until there are more than three, so open it by its action
    await pg.evaluate(() => {
      const b = document.createElement('button');
      b.dataset.act = 'trHistory';
      b.id = 'thOpen';
      document.querySelector('#nvHist').appendChild(b);
    });
    await pg.evaluate(() => document.querySelector('#thOpen').click());
    await pg.waitForSelector('#thBody .entry');
    assert.match(await pg.innerText('#thBody'), /Padel/);
    await pg.click('#thK [data-k="train"]');
    assert.match(await pg.innerText('#thBody'), /Nothing here/);
    await pg.click('#thK [data-k=""]');
    await pg.fill('#thQ', 'pad');
    assert.match(await pg.innerText('#thBody'), /Padel/);
    await pg.fill('#thQ', 'zzz');
    assert.match(await pg.innerText('#thBody'), /Nothing here/);
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('.sheet', { state: 'detached' });
  });

  await step('Nutrition has the day in full and the same diary as Today, in more depth', async () => {
    // the usual breakfast, logged from the plus
    await pg.click('#chipAdd');
    await pg.click('#quickAdd .qa-t[data-to="add"]');
    await pg.waitForSelector('#addBody');
    await pg.fill('#q', 'porridge');
    await pg.waitForSelector('#addList .qadd');
    await pg.click('#addList .qadd >> nth=0');
    await award(pg);
    await pg.click('#addFoot [data-act="close"]');
    await pg.waitForFunction(() => !document.querySelector('#addBody'));
    await pg.click('.tabs [data-tab="today"]');
    assert.match(await text(pg, '#fvNutrition'), /[1-9]\d* of [\d,]+ kcal/, 'Overview counts it');
    await pg.click('.tabs [data-tab="nutrition"]');
    await pg.waitForSelector('#nvDiary .nv-e');
    assert.match(await text(pg, '#nvDay'), /kcal left.*eaten.*Protein.*Carbs.*Fat.*More figures/);
    const diary = await text(pg, '#nvDiary');
    assert.match(diary, /Breakfast.*Porridge.*kcal.*Logged \d\d:\d\d.*P \d+ · C \d+ · F \d+.*Porridge/);
    // the food's figures keep their source marker
    assert.equal(await pg.locator('#nvDiary .nv-e .src').count(), 1);
    for (const id of ['#nvKitchen', '#nvFoodWeek', '#nvTools']) assert.equal(await pg.locator(id).count(), 1, id);
    assert.match(await text(pg, '#nvFoodWeek'), /This week.*Avg kcal.*Avg protein.*In zone.*Days logged/);
    assert.match(await text(pg, '#nvTools'), /kcal a day.*Fasting timer.*Bring your history from another app/);
    assert.doesNotMatch(await text(pg, '#nvTools'), /Caffeine/, 'water and caffeine moved to Fluids');
  });

  await step('Fluids on Nutrition: water and caffeine side by side, one tap each', async () => {
    assert.match(await text(pg, '#nvFluids'), /Fluids.*Water.*of [\d,]+ ml.*Caffeine.*mg/);
    const before = await text(pg, '#nvFluids .flu');
    await pg.click('#nvWater');
    await pg.waitForFunction(b => document.querySelector('#nvFluids .flu').innerText !== b, before);
    assert.match(await text(pg, '#nvFluids .flu'), /^Water \| 250 of/);
    await award(pg);
    // each heading opens its own sheet for another amount or drink
    await pg.click('#nvFluids [data-act="caf"]');
    await pg.waitForSelector('.sheet');
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('.sheet', { state: 'detached' });
  });

  await step('a food changed on Nutrition is changed on Overview: it is one diary', async () => {
    await pg.click('#nvDiary .nv-e');
    await pg.waitForSelector('.sheet [data-act="delEntry"]');
    await pg.click('.sheet [data-act="delEntry"]');
    await pg.waitForFunction(() => !document.querySelector('#nvDiary .nv-e'));
    assert.match(await pg.innerText('#nvDiary'), /Breakfast\s+Nothing logged yet/);
    await pg.click('.tabs [data-tab="today"]');
    assert.match(await text(pg, '#fvNutrition'), /\b0 of [\d,]+ kcal/);
  });

  await step('moving between days on Nutrition stays on Nutrition, and the full label opens', async () => {
    await pg.click('.tabs [data-tab="nutrition"]');
    await pg.click('.datenav [data-act="shiftDate"][data-n="-1"]');
    await pg.waitForFunction(() => /Yesterday/.test(document.querySelector('.datenav .d')?.textContent || ''));
    await pg.waitForSelector('nav.tabs [data-tab="nutrition"][aria-current="page"]');
    assert.match(await text(pg, '#nvDay'), /kcal left/);
    assert.equal(await pg.locator('#nvDiary .nv-ml').count(), 4);
    await pg.click('#nvDay [data-act="nvMore"]');
    await pg.click('#nvDay [data-act="dayNut"]');
    await pg.waitForSelector('.sheet .nut');
    await pg.keyboard.press('Escape');
    await pg.click('.datenav [data-act="shiftDate"][data-n="1"]');
    await pg.waitForFunction(() => /Today/.test(document.querySelector('.datenav .d')?.textContent || ''));
  });

  await step('More does not list what lives on Nutrition', async () => {
    await pg.click('.tabs [data-tab="you"]');
    await pg.waitForSelector('#moMe');
    assert.doesNotMatch(await pg.innerText('#main'), /Recipes and saved meals|Fasting timer|My foods/);
  });

  await step('nothing runs off the side at 320 wide, on any of the five tabs', async () => {
    const p = await open({ width: 320 });
    for (const t of ['today', 'train', 'nutrition', 'hub', 'you']) {
      await p.click(`.tabs [data-tab="${t}"]`);
      const [sw, cw] = await p.$eval('#main', m => [m.scrollWidth, m.clientWidth]);
      assert.ok(sw <= cw, `${t}: ${sw} wider than ${cw}`);
    }
    await p.context().close();
  });

  await step('on a computer the side bar has Nutrition, and the page draws', async () => {
    const p = await open({ width: 1280, sel: 'body.mew .sb-i[data-tab="nutrition"]' });
    await p.click('.sb-i[data-tab="nutrition"]');
    await p.waitForSelector('.sb-i[data-tab="nutrition"][aria-current="page"]');
    await p.waitForSelector('#nvDiary');
    await p.click('.sb-i[data-tab="train"]');
    await p.waitForSelector('#nvLib');
    // the same five places, and Add where the plus is on a phone
    await p.click('.sb-i[data-tab="hub"]');
    await p.waitForSelector('#hubJoin');
    assert.equal(await p.isVisible('#chipAdd'), false, 'the header plus gives way to the side bar');
    await p.click('.sb-log[data-act="quickAdd"]');
    await p.waitForSelector('#quickAdd');
    await p.context().close();
  });

  await step('the device-only mode the older tests use keeps the four tabs and the older Train', async () => {
    const p = await open({ guided: false });
    await p.waitForSelector('#main .boot', { state: 'detached' });
    const tabs = await p.$$eval('nav.tabs .tab', els => els.map(e => e.dataset.tab));
    assert.deepEqual(tabs, ['today', 'train', 'progress', 'quests']);
    assert.equal(await p.locator('#chipGems').isVisible(), true);
    await p.click('.tabs [data-tab="train"]');
    assert.match(await p.innerText('#main'), /Today's tasks/);
    assert.equal(await p.locator('#nvLib').count(), 0);
    await p.click('.tabs [data-tab="quests"]');
    assert.equal(await p.locator('#nvQuests').count(), 0);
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
