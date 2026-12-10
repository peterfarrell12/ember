// A recipe shared into Ember: read from the page, matched to the food data, checked against the site's own
// figure, saved and logged; words instead of a link; a page with no recipe data; and a coach putting one in
// their Library. The server function that reads a page and Ember AI are stand-ins here. No network.
//   node web/test/browser/share.e2e.mjs  (after a build)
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
const APP = 'http://127.0.0.1:8797/index.html';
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

/* the stand-ins: the `recipe` server function, and Ember AI turning lines into foods and reading a page's words */
const standIn = () => {
  const curry = {
    found: true,
    name: 'Chicken and chickpea curry',
    servings: 4,
    mins: 45,
    site: 'bbcgoodfood.com',
    ingredients: [
      '2 tbsp olive oil',
      '1 onion, finely chopped',
      '2 garlic cloves, crushed',
      '500g chicken breast, diced',
      '400g tin chopped tomatoes',
      '400g can chickpeas, drained',
      '300g basmati rice',
      'salt and pepper, to taste',
      'handful of coriander, to serve',
      'basmati rice, to serve',
    ],
    nutrition: { k: 560, p: 45, c: 70, f: 11 },
  };
  const steps = [
    'Fry the onion and garlic in the oil.',
    'Step 2: Brown the chicken, then add the tomatoes.',
    'Serve with the rice.',
  ];
  window.__reads = [];
  window.__recipeRead = async (link, want) => {
    window.__reads.push({ link, want });
    if (/refused/.test(link)) throw { code: 'page_refused' };
    if (/blog/.test(link))
      return {
        found: false,
        site: 'a-blog.example',
        title: 'Lentil soup',
        text: 'Lentil soup. Serves 2. 200g red lentils. 1 onion. 1 tbsp olive oil. Simmer everything for 20 minutes.',
      };
    if (/nothing/.test(link)) return { found: false };
    return {
      ...curry,
      ...(/far/.test(link) ? { nutrition: { k: 300, p: 20 } } : {}),
      ...(want && want.steps ? { steps } : {}),
    };
  };
  const it = (line, name, grams, k, p, c, f, amount, optional = false) => ({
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
    optional,
  });
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      const text = typeof input === 'string' ? input : JSON.stringify(input);
      if (/ingredient list of a recipe into foods with weights/.test(text)) {
        window.__itemPrompts = (window.__itemPrompts || []).concat([text]);
        if (/red lentils/.test(text))
          return {
            items: [
              it(1, 'red lentils, dried', 200, 318, 24, 49, 1.3, '200g'),
              it(2, 'onion, raw', 150, 36, 1.2, 8, 0.2, '1'),
              it(3, 'olive oil', 14, 899, 0, 0, 99.9, '1 tbsp'),
            ],
            skipped: [],
          };
        return {
          items: [
            it(1, 'olive oil', 28, 899, 0, 0, 99.9, '2 tbsp'),
            it(2, 'onion, raw', 150, 36, 1.2, 8, 0.2, '1'),
            it(3, 'garlic, raw', 8, 98, 7.9, 16, 0.6, '2 cloves'),
            it(4, 'chicken breast, raw', 500, 106, 24, 0, 1.1, '500g'),
            it(5, 'tomatoes, canned', 400, 20, 1.1, 3.8, 0.1, '400g tin'),
            it(6, 'chickpeas, canned, drained', 240, 115, 7.2, 16, 2.9, '400g can, drained'),
            it(7, 'basmati rice, raw', 300, 353, 8, 78, 0.5, '300g'),
            it(10, 'basmati rice, boiled', null, 117, 2.8, 26.5, 0.7, '', true),
          ],
          skipped: [
            { line: 8, why: 'seasoning, nothing to count' },
            { line: 9, why: 'to serve, no amount' },
          ],
        };
      }
      if (/someone shared because it holds a recipe/.test(text)) {
        window.__pagePrompts = (window.__pagePrompts || []).concat([text]);
        if (/shopping list/.test(text)) return { found: false };
        return {
          found: true,
          name: 'Lentil soup',
          servings: 2,
          minutes: 20,
          ingredients: ['200g red lentils', '1 onion', '1 tbsp olive oil'],
          steps: ['Simmer everything for 20 minutes.'],
        };
      }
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
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  if (coach) {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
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
const LINK = 'https://www.bbcgoodfood.com/recipes/chicken-chickpea-curry';

await step('a link shared to the web app opens on the recipe, matched and added up', async () => {
  const pg = await person(390, { at: '?recipe=' + encodeURIComponent(LINK) + '#today' });
  await allow(pg);
  await pg.waitForSelector('#rsItems .rev');
  assert.equal(new URL(pg.url()).search, '', 'the link is taken out of the address');
  assert.match(await text(pg, '.sheet-h'), /Recipe from bbcgoodfood\.com/);
  assert.equal(await pg.inputValue('#rsName'), 'Chicken and chickpea curry');
  assert.equal(await pg.inputValue('#rsSv'), '4');
  assert.equal(await pg.locator('#rsItems .rev').count(), 8);
  // a "to serve" line with no amount is kept under Optional, at the food's own portion for one serving
  const opt = await text(pg, '#rsItems .rev.opt');
  assert.match(await text(pg, '#rsItems'), /Optional, for one serving[\s\S]*basmati rice, to serve/i);
  assert.match(opt, /Put in the recipe/);
  assert.equal(await pg.inputValue('#rsItems .rev.opt input'), '180');
  assert.match(await text(pg, '#rsPer'), /kcal, \d[\d,]* kcal with basmati rice/i);
  assert.match(await text(pg, '#rsOptNote'), /weighed for one serving, at a standard portion/);
  // each match sits over the line it came from
  assert.match(await text(pg, '#rsItems .rev >> nth=3'), /500g chicken breast, diced/);
  // the lines with nothing to count are listed, not dropped
  assert.match(
    await text(pg, '#rsSkip'),
    /Left out[\s\S]*salt and pepper, to taste[\s\S]*seasoning[\s\S]*handful of coriander/,
  );
  // the site's own figure beside Ember's, and never in its place
  const k = +(await pg.innerText('#rsK')).replace(/\D/g, '');
  assert.ok(k > 400 && k < 700, 'a serving is worked out from the food data: ' + k);
  assert.match(
    await text(pg, '#rsGap'),
    /bbcgoodfood\.com says 560 kcal, 45 g protein, 70 g carbs, 11 g fat a serving/,
  );
  // the method is kept for a person's own book, under the site's name
  assert.match(
    await text(pg, '#rsHow'),
    /Method[\s\S]*Fry the onion[\s\S]*Brown the chicken[\s\S]*Written by bbcgoodfood\.com[\s\S]*for you alone/,
  );
  assert.doesNotMatch(await text(pg, '#rsHow'), /Step 2:/);
  const reads = await pg.evaluate(() => window.__reads);
  assert.deepEqual(reads[0].want, { steps: true, text: true });
  // the method is not sent to Ember AI: only the numbered ingredient lines are
  const prompt = (await pg.evaluate(() => window.__itemPrompts))[0];
  assert.match(prompt, /1\. 2 tbsp olive oil\n2\. 1 onion, finely chopped/);
  assert.doesNotMatch(prompt, /Fry the onion/);
  await shot(pg, 'share-390-check');
  await pg.evaluate(() => (document.querySelector('.sheet-b').scrollTop = 99999));
  await shot(pg, 'share-390-method');

  // a changed amount moves the serving at once
  await pg.fill('#rsItems .rev >> nth=0 >> input', '56');
  const k2 = +(await pg.innerText('#rsK')).replace(/\D/g, '');
  assert.ok(k2 > k + 40, 'more oil, more calories');
  await pg.fill('#rsItems .rev >> nth=0 >> input', '28');

  // save and log a serving to dinner, with the rice ticked in: it goes in as its own line
  await pg.click('#rsFoot [data-name="rsMeal"][data-val="d"]');
  await pg.click('#rsWithPick [data-act="rsWith"]');
  await pg.click('#rsLog');
  await pg.waitForSelector('.sheet', { state: 'detached' });
  await pg.waitForTimeout(600);
  await pastCele(pg);
  await pg.click('.tabs [data-tab="nutrition"]');
  assert.match(await text(pg, '#main'), /Chicken and chickpea curry/);
  assert.match(await text(pg, '#main'), /Basmati rice/i);
  await shot(pg, 'share-390-logged');
  await pastCele(pg);
  await act(pg, 'openRecipes');
  assert.match(await text(pg, '.sheet'), /Chicken and chickpea curry[\s\S]*makes 4 · 8 ingredients/);
  await pg.click('.sheet [data-act="editRecipe"]');
  const ed = await text(pg, '#reBody');
  assert.match(
    ed,
    /Ingredients read from bbcgoodfood\.com[\s\S]*The method below was written by bbcgoodfood\.com and is kept here for you alone/,
  );
  assert.match(ed, /Method[\s\S]*1\. Fry the onion and garlic in the oil\. \| 2\. Brown the chicken/);
  assert.equal(await pg.getAttribute('#reBody a.link', 'href'), LINK);
  assert.match(ed, /Optional, for one serving[\s\S]*180 g a serving/i);
  await shot(pg, 'share-390-saved-recipe');
  // an ingredient opens: its amount changes, and the serving with it
  const k0 = +(await pg.innerText('#rePerK')).replace(/\D/g, '');
  await pg.click('#reBody [data-act="reIng"] >> nth=0');
  await pg.waitForSelector('#ingG');
  assert.match(await text(pg, '#ingBody'), /For the whole recipe[\s\S]*Swap for another food[\s\S]*Optional/);
  await shot(pg, 'share-390-ingredient');
  await pg.fill('#ingG', '56');
  await pg.click('#ingDone');
  await pg.waitForSelector('#ingBody', { state: 'detached' });
  const k1 = +(await pg.innerText('#rePerK')).replace(/\D/g, '');
  assert.ok(k1 > k0 + 40, 'more oil, more calories: ' + k0 + ' to ' + k1);
  // and moving it to Optional takes it out of the serving's own figure, weighed for one serving
  await pg.click('#reBody [data-act="reIng"] >> nth=0');
  await pg.click('#ingOpt');
  assert.equal(await pg.inputValue('#ingG'), '14');
  assert.match(await text(pg, '#ingBody'), /For one serving/);
  await pg.click('#ingDone');
  const k3 = +(await pg.innerText('#rePerK')).replace(/\D/g, '');
  assert.ok(k3 < k1 - 100, 'the oil is out of the serving: ' + k3);
  assert.match(await text(pg, '#reBody'), /kcal with olive oil and basmati rice/i);
  await pg.context().close();
});

await step("figures far from the site's own are pointed out, with where to look", async () => {
  const pg = await person(390, { at: '?share-text=' + encodeURIComponent('Curry ' + LINK + '/far') + '#today' });
  await allow(pg);
  await pg.waitForSelector('#rsItems .rev');
  const gap = await text(pg, '#rsGap');
  assert.match(
    gap,
    /bbcgoodfood\.com says a serving is 300 kcal, 20 g protein\. Ember's figure is \d+ kcal higher\. Check how many it serves and the amount of /,
  );
  assert.ok(await pg.locator('#rsGap.banner').count());
  await shot(pg, 'share-390-far');
  // the method can be left on the site
  await pg.click('[data-act="rsHow"]');
  assert.match(await text(pg, '#rsHow'), /The method will stay on the site/);
  await pg.click('#rsSave');
  await pg.waitForSelector('.sheet', { state: 'detached' });
  await pastCele(pg);
  await act(pg, 'openRecipes');
  await pg.click('.sheet [data-act="editRecipe"]');
  assert.match(await text(pg, '#reBody'), /The method is on the site\./);
  assert.doesNotMatch(await text(pg, '#reBody'), /Fry the onion/);
  await pg.context().close();
});

await step(
  'a page with no recipe data is read by Ember AI and says so; a refused page and an empty one say why',
  async () => {
    const pg = await person(390, {
      at: '?recipe=' + encodeURIComponent('https://a-blog.example/blog/lentil-soup') + '#today',
    });
    await allow(pg);
    await pg.waitForSelector('#rsItems .rev');
    assert.match(await text(pg, '#rsByAi'), /Ember AI read it from the page's words\. Check it against the page/);
    assert.equal(await pg.inputValue('#rsName'), 'Lentil soup');
    assert.equal(await pg.locator('#rsItems .rev').count(), 3);
    assert.match(await text(pg, '#rsHow'), /Simmer everything for 20 minutes/);
    await shot(pg, 'share-390-by-ai');
    await pg.click('.sheet [data-act="close"]');

    // pasted, from Recipes
    await act(pg, 'newRecipeLink');
    await pg.fill('#rsUrl', 'refused.example/recipe');
    await pg.click('[data-act="rsLinkGo"]');
    await pg.waitForSelector('#rsBody .banner');
    assert.match(
      await text(pg, '#rsBody'),
      /does not let its pages be read this way[\s\S]*Describe the ingredients instead/,
    );
    assert.equal(await pg.locator('[data-act="rsAgain"]').count(), 0);
    await pg.click('.sheet [data-act="close"]');
    await act(pg, 'newRecipeLink');
    await shot(pg, 'share-390-paste');
    await pg.fill('#rsUrl', 'https://example.org/nothing');
    await pg.click('[data-act="rsLinkGo"]');
    await pg.waitForSelector('#rsBody .banner');
    assert.match(await text(pg, '#rsBody'), /No recipe was found on that page/);
    await pg.click('.sheet [data-act="close"]');

    // and from Add, beside search, photo and barcode: a serving goes to the meal being added to
    await act(pg, 'add', { meal: 'd' });
    await pg.waitForSelector('#addLink');
    assert.match(await text(pg, '#addElse'), /Also: Recipe from a link · Exercise · Weight/);
    await shot(pg, 'share-390-add');
    await pg.click('#addLink');
    await pg.fill('#rsUrl', 'https://a-blog.example/blog/lentil-soup');
    await pg.click('[data-act="rsLinkGo"]');
    await pg.waitForSelector('#rsFoot [data-seg="rsMeal"]');
    assert.equal(await pg.getAttribute('#rsFoot [data-seg="rsMeal"] [aria-pressed="true"]', 'data-val'), 'd');
    await pg.context().close();
  },
);

await step('words shared instead of a link are laid out as a recipe; a few words are ignored', async () => {
  const words = 'Lentil soup. Serves 2. 200g red lentils. 1 onion. 1 tbsp olive oil. Simmer everything for 20 minutes.';
  const pg = await person(390, { at: '?share-text=' + encodeURIComponent(words) + '#today' });
  await allow(pg);
  await pg.waitForSelector('#rsItems .rev');
  assert.match(await text(pg, '.sheet-h'), /Recipe you shared/);
  assert.match(await text(pg, '#rsFrom'), /Ingredients read from what you shared/);
  assert.deepEqual(await pg.evaluate(() => window.__reads), [], 'nothing is fetched for shared words');
  await pg.context().close();
  const none = await person(390, { at: '?share-text=hello#today' });
  await none.waitForTimeout(1500);
  assert.equal(await none.locator('.sheet').count(), 0);
  await none.context().close();
});

await step('a coach chooses where it goes; the Library gets the figures and never the method', async () => {
  const pg = await person(1280, { coach: true });
  await pg.goto(APP + '?recipe=' + encodeURIComponent(LINK) + '#today');
  await pg.waitForSelector('#rsDest');
  assert.match(await text(pg, '#rsDest'), /My own recipes[\s\S]*My Library, for clients/);
  await shot(pg, 'share-1280-coach-where');
  await pg.click('[data-act="rsDest"][data-d="lib"]');
  await allow(pg);
  await pg.waitForSelector('#rsItems .rev');
  assert.equal(await pg.locator('#rsHow').count(), 0, 'no method for a recipe that will be sent on');
  assert.match(await text(pg, '#rsFrom'), /The method stays on the site because it is theirs/);
  const reads = await pg.evaluate(() => window.__reads);
  assert.deepEqual(reads[reads.length - 1].want, { steps: false, text: true });
  await shot(pg, 'share-1280-coach-check');
  await pg.click('#rsLib');
  await pg.waitForSelector('#ktT');
  assert.equal(await pg.inputValue('#ktT'), 'Chicken and chickpea curry');
  assert.equal(await pg.inputValue('#ktSv'), '4');
  assert.equal(await pg.inputValue('#ktMin'), '45');
  assert.equal(await pg.inputValue('#ktSteps'), '');
  assert.equal(await pg.inputValue('#ktUrl'), LINK);
  assert.equal(await pg.locator('#ktIng .kt-ingr').count(), 8);
  assert.doesNotMatch(await text(pg, '#ktIng'), /No figures/);
  assert.match(await text(pg, '#ktPerBox'), /kcal[\s\S]*A serving comes to [\d,]+ kcal with basmati rice/i);
  // what the client sees: the optional part apart, and the serving with it
  assert.match(await text(pg, '#ktPrev'), /Optional, for one serving[\s\S]*180 g/i);
  await shot(pg, 'share-1280-coach-editor');
  // every ingredient can be changed, not only removed
  await pg.click('#ktIng [data-act="ktIngOpen"] >> nth=3');
  await pg.waitForSelector('#ingG');
  assert.equal(await pg.inputValue('#ingG'), '500');
  await pg.fill('#ingG', '600');
  await shot(pg, 'share-1280-coach-ingredient');
  await pg.click('#ingDone');
  assert.match(await text(pg, '#ktIng'), /600 g · \d+ kcal/);
  await pg.context().close();
});

if (process.env.SHOTS) {
  await step('pictures: narrow, dark and a computer', async () => {
    for (const [w, dark, name] of [
      [320, false, 'share-320-check'],
      [320, true, 'share-320-dark'],
      [390, true, 'share-390-dark'],
      [1280, false, 'share-1280-check'],
    ]) {
      const pg = await person(w, { at: '?recipe=' + encodeURIComponent(LINK) + '#today', dark });
      await allow(pg);
      await pg.waitForSelector('#rsItems .rev');
      await shot(pg, name);
      await pg.locator('#rsItems .rev.opt').scrollIntoViewIfNeeded();
      await shot(pg, name + '-optional');
      await pg.context().close();
    }
    for (const dark of [false, true]) {
      const pg = await person(320, { dark });
      await act(pg, 'add', { meal: 'd' });
      await pg.waitForSelector('#addLink');
      await shot(pg, 'share-320-add' + (dark ? '-dark' : ''));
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
