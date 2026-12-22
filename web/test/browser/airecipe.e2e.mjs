// Recipes from what you have (P5): what is in the fridge, the meal and the servings go to Ember AI, the recipe comes
// back as lines marked had or to buy, each matched to the food data on the recipe check screen, sized against
// what is left today, what to buy listed, then saved and a serving logged. Ember AI is a stand-in. No network.
//   npm run test:airecipe
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8798'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8798/index.html';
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

/* the stand-in for Ember AI: the recipe from what you have, then its lines turned into foods */
const standIn = () => {
  const it = (line, name, grams, k, p, c, f, amount) => ({
    line,
    name,
    brand: '',
    packaged: false,
    known: false,
    grams,
    amount,
    kcal100: k,
    p100: p,
    c100: c,
    f100: f,
  });
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      const text = typeof input === 'string' ? input : JSON.stringify(input);
      if (/cook .* from what they have in/.test(text)) {
        window.__fridge = (window.__fridge || []).concat([text]);
        if (/nothing useful/.test(text)) return { found: false, why: 'Salt alone cannot make a meal.' };
        const again = /Already suggested/.test(text);
        return {
          found: true,
          name: again ? 'Chickpea and feta traybake' : 'Spinach and chickpea eggs',
          why: 'High in protein and ready in 20 minutes.',
          servings: 1,
          minutes: 20,
          ingredients: [
            { line: '3 medium eggs', have: true },
            { line: '120 g chickpeas, tinned and drained', have: true },
            { line: '80 g spinach', have: true },
            { line: '30 g feta', have: false },
            { line: '1 tsp smoked paprika', have: false },
          ],
          steps: [
            'Warm the chickpeas in a pan.',
            'Wilt the spinach.',
            'Crack in the eggs and cover.',
            'Crumble over the feta.',
          ],
        };
      }
      if (/ingredient list of a recipe into foods with weights/.test(text))
        return {
          items: [
            it(1, 'egg, whole, raw', 150, 131, 12.6, 0, 9, '3 medium'),
            it(2, 'chickpeas, canned, drained', 120, 115, 7.2, 16, 2.9, '120 g'),
            it(3, 'spinach, raw', 80, 25, 2.8, 1.6, 0.8, '80 g'),
            it(4, 'feta cheese', 30, 250, 15.6, 1.5, 20.2, '30 g'),
          ],
          skipped: [{ line: 5, why: 'spice under a tablespoon' }],
        };
      return json(input, o);
    };
    return cap;
  };
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a person with a diary, past the first run; `at` is what comes after index.html in the address */
const person = async (width, { at = '#today', height = 900, dark = false, coach = false } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: dark ? 'dark' : 'light',
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP + at);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab], .sb-i');
  if (coach) {
    await pg.click('#chipYou');
    await pg.click('[data-act="modeGo"][data-m="coach"]');
    await pg.waitForTimeout(600);
    if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  }
  return pg;
};
const shot = async (pg, name) =>
  process.env.SHOTS && (await pg.waitForTimeout(500), pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
/* Ember AI asks to be allowed the first time, as it does for anyone */
const allow = async pg => {
  await pg.waitForSelector('[data-act="aiYes"], #rsItems, #rsBody .banner', { timeout: 8000 });
  if (await pg.locator('[data-act="aiYes"]').count()) await pg.click('[data-act="aiYes"]');
};
const act = async (pg, name, data = {}) =>
  pg.evaluate(
    ([n, d]) => {
      const b = document.createElement('button');
      b.dataset.act = n;
      Object.assign(b.dataset, d);
      document.body.appendChild(b);
      b.click();
      b.remove();
    },
    [name, data],
  );
/* a streak or level reached by the log is shown over the page: move past it */
const pastCele = async pg => {
  for (let i = 0; i < 6 && (await pg.locator('#cele [data-act="celeNext"]').count()); i++) {
    await pg.click('#cele [data-act="celeNext"]');
    await pg.waitForTimeout(150);
  }
};
await step('what you have becomes a recipe: had and to buy, matched to the food data, sized to today', async () => {
  const pg = await person(390);
  await act(pg, 'airOpen');
  await pg.waitForSelector('#airHave');
  assert.match(await text(pg, '.sheet-h'), /Cook from what you have/);
  assert.match(await text(pg, '#airBud'), /A serving: about \d[\d,]* kcal with \d+ g protein/);
  await pg.fill('#airHave', 'eggs, a tin of chickpeas, spinach');
  await pg.click('[data-seg="airMeal"] [data-val="d"]');
  await pg.click('[data-seg="airShop"] [data-val="no"]');
  await pg.fill('#airWant', 'something quick');
  await shot(pg, 'air-390-ask');
  await pg.click('#airGo');
  await allow(pg);
  await pg.waitForSelector('#rsItems .rev');
  // what went to Ember AI: their words, the meal, the size, the servings, and no diary
  const prompt = (await pg.evaluate(() => window.__fridge))[0];
  assert.match(prompt, /cook dinner from what they have in/);
  assert.match(prompt, /Use only what they have/);
  assert.match(prompt, /What they fancy: something quick/);
  assert.match(prompt, /eggs, a tin of chickpeas, spinach$/);
  assert.doesNotMatch(prompt, /sleep|recovery|WHOOP|heart rate|weigh-in/i);
  assert.match(await text(pg, '#rsByFridge'), /High in protein[\s\S]*Written by Ember AI from what you have/);
  assert.equal(await pg.inputValue('#rsName'), 'Spinach and chickpea eggs');
  assert.equal(await pg.locator('#rsItems .rev').count(), 4);
  // feta is to buy; the paprika was left out and is listed, not dropped
  assert.equal(await pg.locator('#rsItems [data-buy]').count(), 1);
  assert.match(await text(pg, '#rsItems .rev >> nth=3'), /To buy/);
  assert.match(await text(pg, '#airNeed'), /What you need[\s\S]*30 g[\s\S]*1 tsp smoked paprika/);
  assert.match(await text(pg, '#rsSkip'), /1 tsp smoked paprika/);
  // a serving from the food data, set against what it aimed at and what is left
  const k = +(await pg.innerText('#rsK')).replace(/\D/g, '');
  assert.ok(k > 300 && k < 600, 'a serving from the food data: ' + k);
  assert.match(await text(pg, '#airFit'), /Fits\. Leaves|over the|Over what you have left/);
  // the method is Ember AI's, kept for the person alone
  assert.match(await text(pg, '#rsHow'), /Warm the chickpeas[\s\S]*Written by Ember AI[\s\S]*for you alone/);
  assert.match(await text(pg, '#rsFrom'), /Drafted by Ember AI, not saved/);
  await shot(pg, 'air-390-check');
  // copy what is needed
  await pg.click('[data-act="airShopCopy"]');
  // something else from the same fridge tells Ember AI what was suggested
  await pg.click('[data-act="airAgain"]');
  await pg.waitForFunction(
    () => document.querySelector('#rsName') && document.querySelector('#rsName').value.includes('traybake'),
  );
  const second = (await pg.evaluate(() => window.__fridge))[1];
  assert.match(second, /Already suggested, so make something different: Spinach and chickpea eggs/);
  // save and log a serving to dinner
  await pg.click('[data-seg="rsMeal"] [data-val="d"]');
  await pg.click('#rsLog');
  await pg.waitForSelector('.sheet', { state: 'detached' });
  await pastCele(pg);
  await act(pg, 'openRecipes');
  assert.match(await text(pg, '.sheet'), /Chickpea and feta traybake/);
  await pg.click('.sheet [data-act="editRecipe"]');
  assert.match(await text(pg, '#reBody'), /written by Ember AI/i);
  assert.match(await pg.inputValue('#reHow'), /Warm the chickpeas/i, 'the method is in the box, to change');
  await pg.context().close();
});

await step('nothing to cook with is said plainly, with a way back', async () => {
  const pg = await person(390);
  await act(pg, 'airOpen');
  await pg.waitForSelector('#airHave');
  await pg.fill('#airHave', 'nothing useful, just salt');
  await pg.click('#airGo');
  await allow(pg);
  await pg.waitForSelector('#rsBody .banner');
  assert.match(await text(pg, '#rsBody'), /Salt alone cannot make a meal/);
  await pg.context().close();
});

if (process.env.SHOTS) {
  await step('screenshots at 320 and 390, light and dark', async () => {
    for (const [w, dark] of [
      [320, false],
      [320, true],
      [390, true],
      [1280, false],
    ]) {
      const pg = await person(w, { dark });
      await act(pg, 'airOpen');
      await pg.waitForSelector('#airHave');
      await pg.fill('#airHave', 'eggs, chickpeas, spinach');
      await shot(pg, `air-${w}${dark ? '-dark' : ''}-ask`);
      await pg.click('#airGo');
      await allow(pg);
      await pg.waitForSelector('#rsItems .rev');
      await shot(pg, `air-${w}${dark ? '-dark' : ''}-check`);
      await pg.locator('#airNeed').scrollIntoViewIfNeeded();
      await shot(pg, `air-${w}${dark ? '-dark' : ''}-need`);
      await pg.context().close();
    }
  });
}

await browser.close();
server.kill();
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:\n  ' + [...new Set(errs)].join('\n  '));
const failed = results.filter(r => r[0] === 'FAIL').length + (errs.length ? 1 : 0);
console.log(failed ? `\n${failed} failed` : `\nall ${results.length} passed`);
process.exit(failed ? 1 : 0);
