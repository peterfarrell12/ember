// The coach's Library in a real browser: one page of shelves, Everything, one search, one New menu, one row,
// one page header with "What is in it" and "Who has it", one Assign, and the phone's list of shelves.
// The server's part (guides, recipes, packages) is stood in for by window.__libStand, which the app honours
// only in the device-only mode the tests ask for.
//   node web/test/browser/library.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

/* the Library with everything in it: from Programmes in the side bar on a computer, from More on a phone
   (the device-only frame still has a Library tab) */
const toLibrary = async pg => {
  if (await pg.locator('nav.tabs [data-tab="library"]').count()) return pg.click('nav.tabs [data-tab="library"]');
  if (await pg.locator('nav.tabs [data-tab="more"]').count()) {
    await pg.click('nav.tabs [data-tab="more"]');
    return pg.click('#dhShort [data-tab="library"]');
  }
  await pg.click('nav.tabs [data-tour="nav.ltrain"]');
  await pg.click('#lbRail [data-act="lbShelf"][data-s=""]');
};
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const now = new Date().toISOString();
let n = 0;
const it = (kind, title, body = {}, x = {}) => ({
  id: 'f' + ++n,
  kind,
  title,
  body,
  folder: '',
  pos: n,
  to_all: false,
  pinned: false,
  created_at: now,
  updated_at: now,
  ...x,
});
const rec = (t, k, p, c, f, mins, tags) => it('recipe', t, { hand: true, per: { k, p, c, f }, sv: 2, mins, tags });
const ITEMS = [
  rec('Protein overnight oats', 420, 32, 48, 10, 5, ['Breakfast', 'High protein']),
  rec('Chicken and chickpea curry', 560, 45, 70, 11, 45, ['Dinner', 'Batch cook']),
  it('book', 'High-protein breakfasts', { ids: ['f1'] }),
  it('menu', '1,800 kcal cut, week 1', { wk: 1, days: [] }),
  it('package', 'Ignite phase', {
    about: 'The first four weeks.',
    cover: 'forest',
    steps: [{ id: 's1', d: 0, k: 'note', t: 'Welcome' }],
  }),
  it(
    'link',
    'How to weigh yourself',
    { url: 'https://example.com/weigh', note: 'Same time each morning' },
    { folder: 'Getting started', to_all: true },
  ),
  it('guide', 'Eating out without the stress', { text: 'Look at the menu first.' }, { folder: 'Nutrition basics' }),
  it('list', 'Gym bag checklist', { lines: ['Water', 'Towel'] }, { folder: 'Getting started' }),
];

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
/* a person with a diary, past the first run, switched to the coach view with its sample clients */
const coach = async (width, height = 900, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  await ctx.addInitScript(f => {
    window.__libStand = { items: f, sends: [] };
  }, ITEMS);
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
  // the note that says which view this is has gone before a picture is taken
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name, full = true) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
/* nothing on the page is wider than the page */
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });

const libTab = pg => toLibrary(pg);
const shelf = (pg, s) => pg.click(`[data-act="lbShelf"][data-s="${s}"]`);

try {
  const pg = await coach(1440, 1000);

  await step('the side bar has one Library entry, and the page lists every shelf under three headings', async () => {
    // the side bar names three shelves (Programmes, Nutrition, Vault); each opens the one Library at that shelf
    assert.equal(await pg.locator('.sb-i[data-tab="library"]').count(), 0);
    assert.equal(await pg.locator('nav.tabs .sb-i[data-act="lbShelf"]').count(), 3);
    for (const t of ['ltrain', 'recipes', 'vault', 'pkgs', 'learn'])
      assert.equal(await pg.locator(`nav.tabs [data-tab="${t}"]`).count(), 0, t + ' is not a side bar entry');
    await libTab(pg);
    await pg.waitForSelector('#lbRail');
    const rail = (await pg.innerText('#lbRail')).replace(/\s+/g, ' ');
    assert.match(
      rail,
      /Everything.*Training.*Programmes.*Workouts.*Exercises.*Rehab plans.*Nutrition.*Recipes.*Meal plans.*Recipe books.*Learning.*Phases.*Guides and files.*Also yours.*Habits/i,
    );
    assert.doesNotMatch(rail, /Vault/);
    await shot(pg, '1440-everything');
  });

  await step('Everything lists what the coach made, each with its kind and who has it', async () => {
    const all = (await pg.innerText('#lbAll')).replace(/\s+/g, ' ');
    assert.match(all, /Chicken and chickpea curry/);
    assert.match(all, /Ignite phase/);
    assert.match(all, /How to weigh yourself.*Everyone/);
    assert.match(all, /Nobody yet/);
    assert.ok(await fits(pg));
  });

  await step('the shelf counts are the number of things on each shelf', async () => {
    const count = async s => (await pg.innerText(`[data-act="lbShelf"][data-s="${s}"] .lbx-n`)).trim();
    assert.equal(await count('recipe'), '2');
    assert.equal(await count('menu'), '1');
    assert.equal(await count('book'), '1');
    assert.equal(await count('pkgs'), '1');
    assert.equal(await count('vault'), '3');
  });

  await step("one search finds a recipe, a guide and one of Ember's starters", async () => {
    await pg.fill('#lbQ', 'chicken');
    await pg.waitForSelector('#lbFound');
    assert.match(await pg.innerText('#lbFound'), /Chicken and chickpea curry/);
    await pg.fill('#lbQ', 'eating out');
    assert.match(await pg.innerText('#lbFound'), /Eating out without the stress/);
    await pg.fill('#lbQ', 'full body');
    assert.match((await pg.innerText('#lbFound')).replace(/\s+/g, ' '), /Full body.*From Ember/i);
    await pg.fill('#lbQ', '');
  });

  await step('one New menu holds everything that can be made, by area', async () => {
    await pg.click('#lbNewB');
    const t = (await pg.innerText('.sheet >> nth=-1')).replace(/\s+/g, ' ');
    assert.match(
      t,
      /New.*Training.*A programme.*A workout.*Nutrition.*A recipe.*A meal plan.*Learning.*A phase.*A guide/i,
    );
    await pg.click('.sheet >> nth=-1 >> [data-act="close"]');
  });

  await step('a starter is copied, opened as a page with two views, and assigned from one panel', async () => {
    await shelf(pg, 'progs');
    await pg.click('[data-act="lbKind"][data-k="starters"]');
    await pg.click('[data-act="lbGo"] >> nth=0');
    await pg.click('[data-act="lbCopy"]');
    await pg.waitForSelector('#lbAssign');
    assert.match(await pg.innerText('#main'), /Library\s*\/\s*Programmes/);
    assert.equal((await pg.innerText('#lbAssign')).trim(), 'Assign');
    await pg.click('[data-act="lbPv"][data-v="who"]');
    assert.match(await pg.innerText('#lbWho'), /Nobody on it yet/);
    await shot(pg, '1440-programme-who');
    await pg.click('#lbAssign');
    await pg.waitForSelector('#lbGiveB');
    assert.match(await pg.innerText('.sheet >> nth=-1'), /^\s*Assign/);
    await pg.click('[data-act="lbGiveOne"] >> nth=0');
    assert.match(await pg.innerText('#lbGiveGo'), /Assign to 1 client/);
    await shot(pg, '1440-assign', false);
    await pg.click('#lbGiveGo');
    await pg.waitForSelector('#lbWho');
    assert.match(await pg.innerText('#lbWho'), /1 client on it/);
  });

  await step('each shelf opens under its own name, with the same pill for who has it', async () => {
    await libTab(pg);
    for (const [s, title, has] of [
      ['progs', 'Programmes', /1 client/],
      ['recipe', 'Recipes', /Protein overnight oats/],
      ['menu', 'Meal plans', /1,800 kcal cut[\s\S]*Nobody yet/],
      ['book', 'Recipe books', /High-protein breakfasts[\s\S]*Nobody yet/],
      ['pkgs', 'Phases', /Ignite phase/],
      ['vault', 'Guides and files', /How to weigh yourself[\s\S]*Everyone/],
      ['ex', 'Exercises', /Back squat/],
    ]) {
      await shelf(pg, s);
      await pg.waitForTimeout(150);
      assert.match(await pg.innerText('#main h1'), new RegExp('^' + title));
      assert.match(await pg.innerText('#main'), has, title);
      assert.equal(
        await pg.getAttribute(`[data-act="lbShelf"][data-s="${s}"]`, 'aria-current'),
        'page',
        title + ' is marked in the list of shelves',
      );
      assert.ok(await fits(pg), title + ' fits');
      await shot(pg, '1440-' + s);
    }
  });

  await step('a guide has the same Assign, which asks for a client with an account first', async () => {
    await libTab(pg);
    await pg.click('#lbAll tr:has-text("Gym bag checklist") [data-act="lbAssign"]');
    await pg.waitForSelector('.toast:has-text("Invite a client first")');
  });

  await step('several are ticked across shelves and given together, with one first day', async () => {
    await libTab(pg);
    await pg.click('[data-act="lbmStart"]');
    await pg.waitForSelector('#lbmBar');
    assert.ok(await pg.locator('#lbmGo').isDisabled());
    // while choosing, a press on a row ticks it and opens nothing
    await pg.click('#lbAll tr:has-text("Gym bag checklist")');
    assert.equal(await pg.getAttribute('.lbm-t[aria-label="Choose Gym bag checklist"]', 'aria-pressed'), 'true');
    await shelf(pg, 'progs');
    const first = (await pg.locator('#lbxRows tbody tr b').first().innerText()).trim();
    await pg.click('#lbxRows tbody tr >> nth=0');
    assert.match(await pg.innerText('#lbmBar'), /2 chosen/);
    // a client follows one programme at a time
    await pg.click('[data-act="lbKind"][data-k="starters"]');
    await pg.click('#lbxRows tbody tr:has-text("Upper") >> nth=0');
    await pg.waitForSelector('.toast:has-text("one programme at a time")');
    assert.match(await pg.innerText('#lbmBar'), /2 chosen/);
    await shot(pg, 'several-chosen');
    await pg.click('#lbmGo');
    await pg.waitForSelector('#lbmWhat');
    const sheet = await pg.innerText('.sheet');
    assert.match(sheet, /Assign 2 things/);
    assert.ok(sheet.includes(first) && /Gym bag checklist/.test(sheet));
    assert.match(sheet, /Gets 1 of the 2: the rest needs their own Ember account/);
    assert.equal(await pg.locator('#lbmD').count(), 1, 'the programme starts on a day');
    await pg.click('#lbmWho [data-act="lbmOne"] >> nth=0');
    await pg.click('#lbmWho [data-act="lbmOne"] >> nth=1');
    assert.equal((await pg.innerText('#lbmSend')).trim(), 'Assign to 2 clients');
    await shot(pg, 'several-who', false);
    await pg.click('#lbmSend');
    await pg.waitForSelector('.toast:has-text("Assigned to 2 clients")');
    assert.equal(await pg.locator('#lbmBar').count(), 0, 'choosing is over');
    await shelf(pg, 'progs');
    assert.match(await pg.innerText(`#lbxRows tr:has-text("${first}")`), /clients?/);
  });

  await step('Cancel puts the ticks away and a row opens again', async () => {
    await shelf(pg, 'recipe');
    await pg.click('[data-act="lbmStart"]');
    await pg.click('#ktTable tbody tr >> nth=0');
    await pg.click('[data-act="lbmStop"]');
    assert.equal(await pg.locator('.lbm-t').count(), 0);
    await pg.click('#ktTable tbody tr >> nth=0');
    await pg.waitForSelector('#ktPg');
    await pg.click('#ktBack');
    await pg.waitForSelector('#ktTable');
  });

  await step('Habits is a shelf that leads to its own page', async () => {
    await shelf(pg, 'habits');
    await pg.waitForSelector('.sb-i[data-tab="hbs"][aria-current="page"]');
  });
  await pg.context().close();

  for (const [w, scheme] of [
    [1280, 'dark'],
    [390, 'light'],
    [320, 'dark'],
  ]) {
    const ph = await coach(w, w < 700 ? 844 : 900, scheme);
    await step(`at ${w} wide, ${scheme}: the Library and every shelf fit the page`, async () => {
      await libTab(ph);
      await ph.waitForSelector(w < 700 ? '#lbShelves' : '#lbRail');
      assert.ok(await fits(ph), 'the Library');
      await shot(ph, `${w}-${scheme}-library`);
      for (const s of ['progs', 'ex', 'recipe', 'menu', 'book', 'pkgs', 'vault']) {
        if (w < 700) await libTab(ph);
        await shelf(ph, s);
        await ph.waitForTimeout(150);
        assert.ok(await fits(ph), s);
        await shot(ph, `${w}-${scheme}-${s}`);
      }
    });
    await step(`at ${w} wide, ${scheme}: choosing several fits, on every shelf and in the sheet`, async () => {
      if (w < 700) await libTab(ph);
      await shelf(ph, 'recipe');
      await ph.click('[data-act="lbmStart"]');
      await ph.locator('#main .lbm-t').first().click();
      for (const s of ['pkgs', 'vault', 'menu']) {
        if (w < 700) {
          await libTab(ph);
          assert.match(await ph.innerText('#lbmBar'), /chosen/, 'still chosen on the way between shelves');
        }
        await shelf(ph, s);
        await ph.locator('#main .lbm-t').first().click();
        assert.ok(await fits(ph), s);
        await shot(ph, `${w}-${scheme}-several-${s}`, false);
      }
      assert.match(await ph.innerText('#lbmBar'), /4 chosen/);
      await ph.click('#lbmGo');
      await ph.waitForSelector('#lbmWho');
      assert.ok(await fits(ph), 'the sheet');
      await ph.waitForTimeout(350);
      await shot(ph, `${w}-${scheme}-several-who`, false);
      assert.ok(await ph.locator('#lbmWho [data-act="lbmOne"]').first().isDisabled(), 'a sample has no account');
      await ph.keyboard.press('Escape');
      await ph.waitForTimeout(300);
      await ph.click('[data-act="lbmStop"]');
    });
    if (w < 700)
      await step(`at ${w} wide: a shelf has a way back, the Library tab stays lit, and search is one box`, async () => {
        assert.equal(await ph.getAttribute('nav.tabs [data-tab="more"]', 'aria-current'), 'page');
        await ph.click('#main [data-act="tab"][data-tab="library"]');
        await ph.waitForSelector('#lbShelves');
        assert.match(
          (await ph.innerText('#lbShelves')).replace(/\s+/g, ' '),
          /Training.*Programmes.*Nutrition.*Recipes.*Learning.*Phases.*Guides and files/i,
        );
        await ph.fill('#lbQ', 'ignite');
        assert.match(await ph.innerText('#lbFound'), /Ignite phase/);
        assert.ok(await fits(ph));
      });
    await ph.context().close();
  }
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (results.some(r => r[0] === 'FAIL') || errs.length) {
  if (errs.length) console.log('page errors:\n' + errs.join('\n'));
  process.exit(1);
}
console.log(`\n${results.length} steps, all passing`);
