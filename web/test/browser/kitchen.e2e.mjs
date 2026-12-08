// The Nutrition tab, the cookbook and the shopping list with an account, in a real browser (pieces P3, P4 and P7
// of "Cillian's first feedback: the plan for coach and client"). A seeded month of food (prototype/test/seed.js)
// and five recipes of the person's own, with the guided first run already behind.
//   node web/test/browser/kitchen.e2e.mjs  (after a build)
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

/* five recipes of the person's own, put where the device-only store keeps them */
function seedRecipes() {
  const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
  const base = 'data/users/u_test123/profile/recipes/';
  if (db[base + 'oats']) return;
  const it = (n, g, k, p, c, f) => ({ n, b: '', g, k, p, c, f, fi: 1, su: 2, sf: 1, na: 50, src: 'U' });
  const put = r => (db[base + r.id] = r);
  put({
    id: 'oats',
    n: 'Protein overnight oats',
    sv: 1,
    ml: ['b'],
    mins: 5,
    how: 'Mix the oats, whey and milk in a jar.\nLeave in the fridge overnight.',
    items: [
      it('Porridge oats', 50, 187, 6.5, 30, 4),
      it('Whey protein, vanilla', 25, 100, 20, 2, 1.5),
      it('Greek yoghurt 0%', 100, 57, 10, 4, 0),
    ],
  });
  put({
    id: 'chilli',
    n: 'Beef chilli',
    sv: 4,
    mins: 45,
    ml: ['d'],
    tags: ['Mexican'],
    items: [
      it('Beef mince, 5% fat, raw', 500, 625, 105, 0, 25),
      it('Kidney beans, canned', 400, 400, 28, 60, 2),
      it('Onion', 150, 55, 1.5, 12, 0.2),
    ],
  });
  put({
    id: 'omel',
    n: 'Turkey rasher omelette',
    sv: 1,
    mins: 10,
    ml: ['b', 'l'],
    tags: ['Low carb'],
    items: [it('Egg', 150, 200, 19, 0, 14), it('Turkey rashers', 60, 60, 11, 1, 1.5), it('Onion', 50, 18, 0.5, 4, 0)],
  });
  put({
    id: 'salad',
    n: 'Lentil and feta salad',
    sv: 2,
    mins: 15,
    tags: ['Vegetarian', 'Mediterranean'],
    items: [it('Lentils, green, boiled', 300, 315, 26, 50, 2), it('Feta cheese', 80, 200, 12, 1, 16)],
  });
  put({
    id: 'cake',
    n: 'Banana bread',
    sv: 8,
    items: [
      it('Banana', 300, 280, 3, 70, 1),
      it('Plain flour', 250, 850, 25, 180, 3),
      it('Butter', 100, 740, 1, 0, 82),
    ],
  });
  localStorage.setItem('mockdb', JSON.stringify(db));
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async ({ width = 390, guided = true, sel = '[data-tab="nutrition"]' } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  await ctx.addInitScript({ path: proto + 'seed.js' });
  await ctx.addInitScript(seedRecipes);
  await ctx.addInitScript({ path: proto + 'mock.js' });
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
/* a celebration over the screen after something is logged: put it away */
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1500 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
const nutrition = async pg => {
  await pg.click('nav.tabs [data-tab="nutrition"]');
  await pg.waitForSelector('#nvDiary');
};
try {
  const pg = await open();

  await step(
    'Nutrition opens on the week and the streak, then calories and macros, then the diary by meal',
    async () => {
      await nutrition(pg);
      const order = await pg.$$eval('#main > *', els => els.map(e => e.id).filter(Boolean));
      assert.deepEqual(
        order.filter(id => ['nvStreak', 'nvDay', 'nvDiary', 'nvKitchen'].includes(id)),
        ['nvStreak', 'nvDay', 'nvDiary', 'nvKitchen'],
      );
      assert.equal(await pg.locator('#nvStreak .nv-wd').count(), 7);
      assert.match(await text(pg, '#nvStreak .nv-fl'), /\d+ \| days?/);
      assert.match(await text(pg, '#nvDay'), /kcal left.*eaten.*Protein.*\/ 155 g.*Carbs.*Fat.*More figures/);
      // the rest of the label folds under More figures, and stays as it was left
      assert.doesNotMatch(await text(pg, '#nvDay'), /Saturates/);
      await pg.click('#nvDay [data-act="nvMore"]');
      assert.match(
        await text(pg, '#nvDay'),
        /Fibre.*Sugars.*Saturates.*Salt.*Water.*Vitamins, minerals and the full label/,
      );
      await pg.click('#nvDay [data-act="nvMore"]');
      assert.equal(await pg.locator('#nvMoreBox').count(), 0);
      assert.equal(await pg.locator('#nvDiary .nv-ml').count(), 4);
      assert.equal(await pg.locator('#nvDiary .nv-log').count(), 4); // nothing logged today: each meal says Log
    },
  );

  await step('the five tiles show only what has something behind it', async () => {
    const tiles = await pg.$$eval('#nvKitchen .nv-k b', els => els.map(e => e.textContent));
    assert.deepEqual(tiles.slice(0, 1), ['Recipes']);
    assert.ok(tiles.includes('Shopping list'));
    assert.ok(!tiles.includes('Supplements')); // no coach, no supplements
    assert.match(await text(pg, '#nvRecipes'), /5 recipes/);
    // what left the old kitchen tiles is still a row under Targets and tools
    assert.match(await text(pg, '#nvTools'), /My foods/);
  });

  await step('a meal opens the Add sheet named for it', async () => {
    await pg.click('#nvDiary [data-meal="l"] .nv-log');
    await pg.waitForSelector('#addBody');
    assert.equal(await pg.innerText('.sheet-h h3 >> nth=-1'), 'Add to lunch');
    await pg.click('[data-seg="addMeal"] [data-val="d"]');
    assert.equal(await pg.innerText('.sheet-h h3 >> nth=-1'), 'Add to dinner');
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('.sheet', { state: 'detached' });
  });

  await step(
    'the cookbook: meal tabs, a search across ingredients, and filters worked out from the figures',
    async () => {
      await pg.click('#nvRecipes');
      await pg.waitForSelector('#cbHead');
      assert.equal(await pg.locator('#cbList .cb-card').count(), 5);
      await pg.click('[data-seg="cbMeal"] [data-val="b"]');
      assert.deepEqual(await pg.$$eval('#cbList .cb-card b', els => els.map(e => e.textContent)), [
        'Protein overnight oats',
        'Turkey rasher omelette',
      ]);
      await pg.click('[data-seg="cbMeal"] [data-val=""]');
      await pg.fill('#cbQ', 'kidney bean');
      assert.deepEqual(await pg.$$eval('#cbList .cb-card b', els => els.map(e => e.textContent)), ['Beef chilli']);
      await pg.fill('#cbQ', '');
      await pg.click('[data-act="cbFilters"]');
      const offered = await text(pg, '#cbFs');
      assert.match(offered, /High protein.*Under 500 kcal.*Vegetarian.*Low carb.*Mediterranean.*Mexican.*With eggs/);
      assert.doesNotMatch(offered, /Vegan|Keto|Indian/); // nothing is tagged so: not offered
      await pg.click('#cbFs [data-id="hp"]');
      await pg.click('#cbFs [data-id="u5"]');
      await pg.click('#cbFDone');
      await pg.waitForSelector('#cbOn');
      const names = await pg.$$eval('#cbList .cb-card b', els => els.map(e => e.textContent));
      assert.ok(names.includes('Protein overnight oats') && !names.includes('Banana bread'), names.join(', '));
      await pg.click('#cbOn [data-id="hp"]');
      await pg.click('#cbOn [data-id="u5"]');
      assert.equal(await pg.locator('#cbOn').count(), 0);
    },
  );

  await step('a recipe page scales with servings and logs to the meal chosen', async () => {
    await pg.click('[data-key="r:oats"]');
    await pg.waitForSelector('#cbBody');
    assert.match(await text(pg, '#cbBody'), /344 kcal.*Porridge oats \| 50 g.*Method.*Leave in the fridge/i);
    await pg.click('#cbBody [data-act="cbSv"][data-n="1"]');
    assert.match(await text(pg, '#cbBody'), /688 kcal.*2 servings.*Porridge oats \| 100 g/);
    // the meal it is for, unless it is that meal's hour already
    await pg.click('#cbFoot [data-seg="cbMeal2"] [data-val="b"]');
    assert.equal(await pg.innerText('#cbLog'), 'Log to breakfast');
    await pg.click('#cbLog');
    await award(pg);
    await nutrition(pg);
    assert.match(await text(pg, '#nvDiary [data-meal="b"]'), /Breakfast.*Protein overnight oats.*6[89]\d/);
    assert.match(await text(pg, '#nvDiary [data-meal="b"] .nv-e'), /2 servings/);
    // the meal folds to its line, and stays folded
    await pg.click('#nvDiary [data-meal="b"] .nv-mlb');
    assert.equal(await pg.locator('#nvDiary [data-meal="b"] .nv-e').count(), 0);
    await pg.click('#nvDiary [data-meal="b"] .nv-mlb');
    assert.equal(await pg.locator('#nvDiary [data-meal="b"] .nv-e').count(), 1);
  });

  await step('Add to list puts a recipe on the shopping list, by aisle, added up with what is there', async () => {
    await pg.click('#nvRecipes');
    await pg.click('[data-key="r:chilli"]');
    await pg.click('#cbShop');
    await pg.keyboard.press('Escape');
    await pg.click('[data-key="r:omel"]');
    await pg.click('#cbShop');
    await pg.keyboard.press('Escape');
    await pg.click('#cbHead [data-tab="nutrition"]');
    assert.match(await text(pg, '#nvShop'), /Shopping list.*\d+ things to get/);
    await pg.click('#nvShop');
    await pg.waitForSelector('#shopHead');
    const list = await text(pg, '#shopList');
    assert.match(list, /FRUIT AND VEG.*Onion.*Beef chilli, Turkey rasher omelette.*90 g/i); // a quarter of 150 g, and 50 g
    assert.match(list, /MEAT AND FISH.*Beef mince, 5% fat.*125 g/i);
    assert.match(list, /DAIRY AND EGGS.*Egg.*150 g/i);
  });

  await step('the list: typed by hand, ticked, cleared with Undo, an amount changed', async () => {
    await pg.fill('#shopIn', '6 eggs');
    await pg.keyboard.press('Enter');
    await pg.fill('#shopIn', 'Washing-up liquid');
    await pg.click('[data-act="shopType"]');
    let list = await text(pg, '#shopList');
    assert.match(list, /Egg.*150 g \+ 6/i); // grams and a count kept side by side, never guessed into one
    assert.match(list, /EVERYTHING ELSE.*Washing-up liquid/i);
    await pg.click('#shopList .shop-r:has-text("Onion") .chk');
    assert.match(await text(pg, '#shopList'), /In the basket · 1.*Onion/i);
    await pg.click('[data-act="shopClearGot"]');
    assert.doesNotMatch(await text(pg, '#shopList'), /Onion/);
    await pg.click('.toast [data-act="shopUndo"]');
    assert.match(await text(pg, '#shopList'), /Onion/);
    await pg.click('#shopList .shop-r:has-text("Beef mince") .shop-q');
    await pg.fill('#shopQ', '1 kg');
    await pg.click('[data-act="shopEditSave"]');
    assert.match(await text(pg, '#shopList'), /Beef mince, 5% fat.*1 kg/);
  });

  await step('a recipe of your own gains a meal, a time and tags, and the cookbook follows', async () => {
    await pg.click('#shopHead [data-tab="nutrition"]');
    await pg.click('#nvRecipes');
    await pg.click('[data-key="r:cake"]');
    await pg.click('[data-act="cbEdit"]');
    await pg.waitForSelector('#reCook');
    await pg.click('#reCook [data-act="reMl"][data-v="s"]');
    await pg.fill('#reMins', '70');
    await pg.click('#reCook [data-act="reTag"][data-v="Vegetarian"]');
    await pg.fill('#reHow', 'Mash the bananas.\nFold in the flour.');
    await pg.click('[data-act="saveRecipe"]');
    await pg.waitForSelector('.sheet', { state: 'detached' });
    await pg.click('[data-seg="cbMeal"] [data-val="s"]');
    assert.deepEqual(await pg.$$eval('#cbList .cb-card b', els => els.map(e => e.textContent)), ['Banana bread']);
    assert.match(await text(pg, '#cbList'), /70 min/);
    await pg.click('[data-key="r:cake"]');
    assert.match(await text(pg, '#cbBody'), /Vegetarian.*Method.*Fold in the flour/i);
    await pg.keyboard.press('Escape');
  });

  await step('nothing runs off the side at 320 wide: Nutrition, the cookbook and the list', async () => {
    const p = await open({ width: 320 });
    await nutrition(p);
    for (const [go, sel] of [
      [null, '#nvDiary'],
      ['#nvRecipes', '#cbHead'],
      ['#nvShop', '#shopHead'],
    ]) {
      if (go) {
        await nutrition(p);
        await p.click(go);
      }
      await p.waitForSelector(sel);
      const [sw, cw] = await p.$eval('#main', m => [m.scrollWidth, m.clientWidth]);
      assert.ok(sw <= cw, `${sel}: ${sw} wider than ${cw}`);
    }
    await p.context().close();
  });

  await step('on a computer the side bar keeps Nutrition lit on the cookbook and the list', async () => {
    const p = await open({ width: 1280, sel: 'body.mew .sb-i[data-tab="nutrition"]' });
    await p.click('.sb-i[data-tab="nutrition"]');
    await p.click('#nvRecipes');
    await p.waitForSelector('.sb-i[data-tab="nutrition"][aria-current="page"]');
    await p.waitForSelector('#cbList .cb-card');
    await p.context().close();
  });

  assert.deepEqual(errs, [], errs.join('\n'));
} catch (e) {
  results.push(['FAIL', 'the run: ' + (e && e.message)]);
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:\n' + errs.join('\n'));
process.exit(results.some(r => r[0] === 'FAIL') || errs.length ? 1 : 0);
