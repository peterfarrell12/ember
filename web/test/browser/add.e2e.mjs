// The Add sheet with an account, in a real browser: four ways to log, six shortcuts, and the one that follows
// the time of year. The clock is set, so the season is the same whenever this runs.
//   node web/test/browser/add.e2e.mjs  (after a build)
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
const open = async ({
  width = 390,
  height = 844,
  guided = true,
  on = '2026-12-12T13:00:00',
  dark = false,
  lists,
} = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.clock.install({ time: new Date(on) });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(g => {
    localStorage.setItem('ember:device-only', '1');
    if (g) localStorage.setItem('ember:guided', '1');
  }, guided);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  // `lists` holds the food lists back until it is done, as a slow connection does
  if (lists) await pg.route(/\/foods-[^/]*\.json$/, async r => (await lists, r.continue()));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="today"], .fab');
  return pg;
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const add = async pg => {
  await pg.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
  await pg.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
  await pg.waitForSelector('#addBody');
  await pg.waitForSelector('#addList');
};
/* the first thing saved to a day can earn a badge, shown over the screen: put it away */
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1500 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
const fits = pg => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const clipped = pg =>
  pg.evaluate(() =>
    [...document.querySelectorAll('#addTiles button, #cutHead h3, #cutGrps .chipb')]
      .filter(e => e.scrollWidth > e.clientWidth + 1)
      .map(e => e.textContent),
  );
const shot = async (pg, name) =>
  process.env.SHOTS && (await pg.waitForTimeout(300), pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));

try {
  await step('the Add sheet has four ways to log and six shortcuts, each with an icon', async () => {
    const pg = await open();
    await add(pg);
    assert.equal(await text(pg, '#addTiles .ways'), 'Say it | Photo | Barcode | Quick add');
    assert.equal(await text(pg, '#addCuts'), 'Christmas | Alcohol | Hot drinks | Takeaway | Snacks | Water');
    assert.equal(await pg.locator('#addTiles button svg').count(), 10, 'an icon on every button');
    const icons = await pg.$$eval('#addTiles button use', us => us.map(u => u.getAttribute('href')));
    assert.equal(new Set(icons).size, 10, 'no two buttons share an icon');
    assert.match(await text(pg, '#addElse'), /Also: .*Exercise · Weight/);
    assert.equal(await pg.locator('#addTiles .say, #addTiles .also').count(), 0);
    // the sheet slides up as it opens: measure where it comes to rest, not on the way
    const top = await pg.evaluate(async () => {
      const list = document.querySelector('#addList');
      const sheet = list.closest('.sheet');
      await Promise.all(sheet.getAnimations().map(a => a.finished));
      return list.getBoundingClientRect().top;
    });
    assert.ok(top < 440, 'the list starts above 440 points, was 514: ' + top);
    assert.ok(await fits(pg));
    assert.deepEqual(await clipped(pg), []);
    await shot(pg, 'add-390');
    await pg.context().close();
  });

  await step('Alcohol opens in place, by the pint, and one tap logs it', async () => {
    const pg = await open();
    await add(pg);
    await pg.click('#addCuts [data-k="alc"]');
    await pg.waitForSelector('#cutList .frow');
    assert.ok(await pg.isHidden('#addTiles'), 'the buttons step aside');
    assert.match(await text(pg, '#cutHead'), /Alcohol/);
    assert.equal(await text(pg, '#cutGrps'), 'Beer and cider | Wine | Spirits | Alcohol-free');
    assert.match(
      await text(pg, '#cutList .frow >> nth=0'),
      /Stout \| 210 kcal \| 2 g protein \| UK \| 1 pint · 568 ml/,
    );
    assert.match(await text(pg, '#addList'), /Averages from the UK food tables, not any one brand\. A pint is 568 ml/);
    await shot(pg, 'add-390-alcohol');
    await pg.click('#cutList .qadd >> nth=0');
    await pg.waitForSelector('#addFoot:not(.hide)');
    assert.match(await text(pg, '#addFoot'), /1 added, 210 kcal \| Last: Stout/);
    assert.equal(await pg.locator('.cele').count(), 0, 'nothing stops them adding the next one');
    // another group; the meal picker and the footer are still there
    await pg.click('#cutGrps [data-i="1"]');
    assert.match(await text(pg, '#cutList'), /Red wine[\s\S]*1 medium glass · 175 ml[\s\S]*Sparkling wine/);
    await pg.click('#cutGrps [data-i="3"]');
    assert.match(await text(pg, '#cutList'), /Lager, alcohol-free[\s\S]*Cider, low alcohol/);
    // back to the buttons; a drink had before now leads its group
    await pg.click('#cutHead [data-act="addCut"]');
    assert.ok(await pg.isVisible('#addCuts'));
    assert.match(await text(pg, '#addOne'), /Stout/, 'and it is among the recent foods');
    await pg.click('#addCuts [data-k="alc"]');
    assert.match(await text(pg, '#cutList .frow >> nth=0'), /Stout[\s\S]*Had before/);
    await pg.click('#addFoot [data-act="close"]');
    await pg.waitForFunction(() => !document.querySelector('#addBody'));
    await award(pg); // the card for a first food comes once they are done
    await pg.click('.tabs [data-tab="nutrition"]');
    assert.match(await text(pg, '#main'), /Stout/);
    await pg.context().close();
  });

  await step('opened before the food lists are in: the shortcuts are there, and one fills by itself', async () => {
    let come;
    const slow = await open({ lists: new Promise(r => (come = r)) });
    await add(slow);
    // the very first log shows the four ways only: put it away and open the sheet again
    if (!(await slow.locator('#addCuts').count())) {
      await slow.click('#addBody >> xpath=ancestor::*[contains(@class,"sheet")] >> [data-act="close"]');
      await add(slow);
    }
    await slow.click('#addCuts [data-k="alc"]');
    assert.match(await text(slow, '#cutList'), /Loading the food database/);
    come();
    await slow.waitForSelector('#cutList .qadd');
    assert.doesNotMatch(await text(slow, '#cutList'), /Loading/);
    await slow.context().close();
  });
  await step('the seasonal shortcut is Christmas in December, with the dinner, sweet things and drinks', async () => {
    const pg = await open();
    await add(pg);
    assert.ok(await pg.locator('#addCuts button.now').count(), 'tinted so it stands out');
    await pg.click('#addCuts [data-k="season"]');
    await pg.waitForSelector('#cutList .frow');
    assert.match(await text(pg, '#cutHead'), /Christmas \| Until 6 January/);
    assert.equal(await text(pg, '#cutGrps'), 'The dinner | Sweet things | Drinks | In season');
    const dinner = await text(pg, '#cutList');
    assert.match(dinner, /Roast turkey, light meat[\s\S]*3 slices · 120 g/);
    assert.match(dinner, /Gammon, boiled[\s\S]*Stuffing[\s\S]*Potatoes, roasted[\s\S]*Brussels sprouts[\s\S]*Gravy/);
    assert.equal(
      await pg.locator('#cutList .frow').count(),
      await pg.locator('#cutList .badge, #cutList .src').count(),
    );
    await shot(pg, 'add-390-christmas');
    await pg.click('#cutGrps [data-i="1"]');
    assert.match(await text(pg, '#cutList'), /Mince pie[\s\S]*Christmas pudding[\s\S]*Christmas cake[\s\S]*Trifle/);
    await pg.click('#cutGrps [data-i="2"]');
    assert.match(await text(pg, '#cutList'), /Mulled wine[\s\S]*Cream liqueur[\s\S]*Port/);
    await pg.click('#cutGrps [data-i="3"]');
    assert.match(await text(pg, '#cutList'), /Brussels sprouts[\s\S]*Parsnip[\s\S]*Apple/);
    assert.match(await text(pg, '#addList'), /Stop Food Waste's seasonal food calendar/);
    await pg.context().close();
  });

  await step(
    'it follows the calendar: Summer in July, In season in November, Pancake Tuesday in its week',
    async () => {
      for (const [on, name, group, food] of [
        ['2027-07-10T13:00:00', 'Summer', 'Barbecue', /Beef burger, grilled[\s\S]*Coleslaw/],
        ['2027-11-10T13:00:00', 'In season', 'In season', /Apple[\s\S]*Carrot[\s\S]*Leek/],
        ['2027-02-08T13:00:00', 'Pancake Tuesday', 'Pancakes', /Pancake, sweet[\s\S]*1 pancake · 60 g/],
        ['2027-03-27T13:00:00', 'Easter', 'The dinner', /Roast lamb[\s\S]*Mint sauce/],
      ]) {
        const pg = await open({ on });
        await add(pg);
        assert.match(await text(pg, '#addCuts'), new RegExp('^' + name + ' \\| Alcohol'), on);
        await pg.click('#addCuts [data-k="season"]');
        await pg.waitForSelector('#cutList .frow');
        assert.match(await text(pg, '#cutGrps'), new RegExp('^' + group + ' \\|'), on);
        assert.match(await text(pg, '#cutList'), food, on);
        assert.deepEqual(await clipped(pg), [], on);
        await pg.context().close();
      }
    },
  );

  await step('Hot drinks, Takeaway and Snacks; a search typed over a shortcut is the ordinary search', async () => {
    const pg = await open();
    await add(pg);
    await pg.click('#addCuts [data-k="hot"]');
    assert.match(
      await text(pg, '#cutList'),
      /Tea, with semi-skimmed milk[\s\S]*1 mug · 260 ml[\s\S]*Latte or cappuccino/,
    );
    assert.match(await text(pg, '#addList'), /Count caffeine instead/);
    await pg.click('#cutHead [data-act="addCut"]');
    await pg.click('#addCuts [data-k="out"]');
    assert.equal(await text(pg, '#cutGrps'), 'Chipper | Burgers and kebabs | Pizza | Curry | Chinese | Deli');
    assert.match(await text(pg, '#cutList'), /Chipper chips[\s\S]*Battered cod/);
    await pg.click('#cutHead [data-act="addCut"]');
    await pg.click('#addCuts [data-k="snack"]');
    assert.match(await text(pg, '#cutList'), /Banana[\s\S]*Apple/);
    await pg.fill('#q', 'chicken breast');
    await pg.waitForFunction(() => !document.querySelector('#cutHead') && document.querySelector('#addList .res'));
    assert.match(await text(pg, '#addList'), /Chicken breast/);
    await pg.click('#qx');
    await pg.waitForSelector('#cutHead');
    await pg.context().close();
  });

  await step('Water still adds 250 ml at once', async () => {
    const pg = await open();
    await add(pg);
    await pg.click('#addCuts [data-k="water"]');
    await pg.waitForSelector('#toasts');
    assert.match(await text(pg, '#toasts'), /250 ml of water added/);
    await pg.context().close();
  });

  await step('it fits a 320 point phone and a computer, light and dark', async () => {
    for (const [width, height, dark] of [
      [320, 700, false],
      [320, 700, true],
      [390, 844, true],
      [1280, 900, false],
      [1440, 900, true],
    ]) {
      const pg = await open({ width, height, dark });
      const tag = width + (dark ? '-dark' : '');
      await add(pg);
      assert.ok(await fits(pg), tag);
      assert.deepEqual(await clipped(pg), [], tag);
      await shot(pg, 'add-' + tag);
      for (const k of ['season', 'alc', 'out']) {
        await pg.click(`#addCuts [data-k="${k}"]`);
        await pg.waitForSelector('#cutList .frow');
        assert.ok(await fits(pg), tag + ' ' + k);
        assert.deepEqual(await clipped(pg), [], tag + ' ' + k);
        if (k === 'season') await shot(pg, 'add-' + tag + '-christmas');
        await pg.click('#cutHead [data-act="addCut"]');
      }
      await pg.context().close();
    }
  });

  await step('the device-only mode the older tests use keeps the prototype Add sheet', async () => {
    const pg = await open({ guided: false });
    await add(pg);
    assert.equal(await pg.locator('#addTiles .say').count(), 1);
    assert.equal(await pg.locator('#addTiles .also button').count(), 4);
    assert.equal(await pg.locator('#addCuts, #addElse, .tiles.ways').count(), 0);
    await pg.context().close();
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
