// Moving to Ember: a coach brings their client list over from another app, in a real browser (device-only, so
// each client is one they track themselves). The reading itself is tested in test/migrate.test.mjs.
//   node web/test/browser/migrate.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8793'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8793/index.html#today';
const results = [];
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    if (process.env.SHOTS && step.pg)
      await step.pg.screenshot({ path: `${process.env.SHOTS}/FAIL-${results.length}.png` }).catch(() => {});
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
const coach = async (width, height = 900) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  // Ember AI's reading of a programme, as it would come back: one exercise with no set count, one not in the list
  await ctx.addInitScript(() => {
    const use = window.claude.use;
    window.claude.use = async n => {
      const cap = await use(n);
      if (n !== 'sample' || !cap) return cap;
      const json = cap.json;
      const prog = name => ({
        name,
        weeks: 6,
        days: [
          { name: 'Upper', items: [{ ex: 'squat', name: 'Back squat', sets: 3, reps: '8', rest: 90, doubt: '' }] },
        ],
        missed: [],
      });
      cap.json = async (input, o) => {
        // a meal plan: one meal with the file's own figures, one whose foods have weights, one with neither
        if (/a meal plan that a fitness and nutrition coach wrote/.test(input)) {
          window.__mealRead = { text: /Meal plan:/.test(input), people: /Ciara|Darragh/.test(input) };
          return {
            name: 'Lean week',
            days: [
              {
                name: 'Monday',
                kcal: 1500,
                meals: [
                  { meal: 'breakfast', name: 'Oats and whey', foods: [], kcal: 450, protein: 35, carbs: 50, fat: 10 },
                  { meal: 'lunch', name: 'Rice bowl', foods: [{ name: 'Basmati rice', amount: '75 g' }] },
                  { meal: 'dinner', name: 'Stir fry', foods: [{ name: 'Mixed veg', amount: '2 handfuls' }] },
                ],
              },
              {
                name: 'Tuesday',
                kcal: 2000,
                meals: [{ meal: 'lunch', name: 'Chicken wrap', foods: [], kcal: 600, protein: 40 }],
              },
            ],
            target: null,
            missed: ['Drink 3 litres of water a day'],
          };
        }
        if (!/a coach wrote in another coaching app/.test(input)) return json(input, o);
        const file = o && o.docs && o.docs[0] ? o.docs[0].name : '';
        // the queue's files: each reads as a programme of its own, and one cannot be read the first time
        if (/^(push|pull|legs|broken)\.pdf$/.test(file)) {
          await new Promise(r => setTimeout(r, 150));
          window.__reads = (window.__reads || 0) + 1;
          if (file === 'broken.pdf' && !window.__brokenOnce) {
            window.__brokenOnce = true;
            return { name: '', days: [] };
          }
          return prog(file.replace('.pdf', '') + ' day');
        }
        window.__progRead = { docs: o && o.docs ? o.docs.length : 0, text: /Programme:/.test(input) };
        return {
          name: 'Strength block A',
          weeks: 4,
          days: [
            {
              name: 'Lower',
              items: [
                { ex: 'squat', name: 'Back squat', sets: 4, reps: '6-8', rest: 150, note: '3-1-1 tempo', doubt: '' },
                {
                  ex: '',
                  name: 'Sandbag bear hug squat',
                  group: 'legs',
                  sets: null,
                  reps: '10-12',
                  rest: null,
                  doubt: '',
                },
              ],
            },
          ],
          missed: ['Warm-up: 5 minutes on the bike'],
        };
      };
      return cap;
    };
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    // the Library's stand-in (so a meal plan can be kept) and the move tracker's: counts and stages, nothing else
    window.__libStand = { items: [], sends: [] };
    const moves = {},
      blank = from => ({
        from,
        started: '2026-12-15T10:00:00Z',
        updated: '',
        clients: 0,
        progs: 0,
        plans: 0,
        targets: 0,
        kit: false,
        exports: false,
        done: false,
        invited: 0,
        accepted: 0,
      });
    let mine = null;
    window.__moveTold = [];
    window.__moveStand = {
      admin: true,
      moveMine: async () => mine,
      moveStart: async from => (mine = { ...(mine || blank(from)), from }),
      moveTell: async (kind, n) => {
        window.__moveTold.push([kind, n]);
        if (mine) mine = { ...mine, [kind]: mine[kind] + n };
        return mine;
      },
      moveMark: async (kit, done) =>
        (mine = mine && { ...mine, kit: kit == null ? mine.kit : kit, done: done == null ? mine.done : done }),
      moves: async () => Object.values(moves),
      moveAdd: async (email, from) => {
        if (!/@example\.com$/.test(email)) throw { code: 'no_account' };
        return (moves[email] = {
          ...blank(from),
          coach: email,
          email,
          note: '',
          clients: 14,
          progs: 3,
          invited: 10,
          accepted: 4,
        });
      },
      moveSet: async (coach, p) => (moves[coach] = { ...moves[coach], ...p }),
      moveDrop: async coach => void delete moves[coach],
    };
  });
  const pg = await ctx.newPage();
  // The test's own start-up scripts (seed.js, mock.js) also run inside the frame that shows a PDF, where there is
  // no localStorage; what they throw there is the harness's, not the app's.
  if (process.env.DBG) pg.on('console', m => /DBG/.test(m.text()) && console.log(m.text()));
  pg.on('pageerror', e => {
    if (!/Cannot read properties of null \(reading '(getItem|setItem)'\)/.test(String(e))) errs.push(String(e));
  });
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
  return pg;
};
const shot = async (pg, name) => process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');

const CSV =
  'First Name,Last Name,Email,Phone,Status,Notes,Tags\n' +
  'Ciara,Doyle,ciara@example.com,087 111 2222,Active,Trains before work,online\n' +
  'Darragh,Keane,,,Active,,\n' +
  'Old,Client,old@example.com,,Deactivated,,\n' +
  'Ciara,Doyle,ciara@example.com,,Active,,\n';
const pdf = name => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
const shutAll = async pg => {
  while (await pg.locator('.scrim').count()) await pg.locator('.scrim .sheet-h [data-act="close"]').last().click();
};
const act = (pg, name) =>
  pg.evaluate(n => {
    const b = document.createElement('button');
    b.dataset.act = n;
    document.body.appendChild(b);
    b.click();
    b.remove();
  }, name);

try {
  for (const [w, dark] of [
    [1280, false],
    [390, false],
    [320, true],
  ]) {
    if (process.env.ONLY && String(w) !== process.env.ONLY) continue;
    const pg = await coach(w);
    step.pg = pg;
    if (dark) await pg.emulateMedia({ colorScheme: 'dark' });
    await step(`${w} wide: choose Trainerize and see how to export`, async () => {
      if (w >= 1000) await pg.click('.sb-i[data-tab="clients"]');
      else await pg.click('.tabs [data-tab="clients"]');
      // on a computer it is under the arrow beside Add a client
      if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
      await pg.click('[data-act="mvOpen"]');
      await pg.waitForSelector('[data-act="mvFrom"][data-id="trainerize"]');
      assert.match(await pg.innerText('.sheet'), /never asks for your password/);
      await shot(pg, `migrate-${w}-from`);
      await pg.click('[data-act="mvFrom"][data-id="trainerize"]');
      // saying which app starts the coach's own row of the tracker: nine stages, none done yet
      await pg.waitForSelector('#mtCard');
      assert.equal(await pg.locator('#mtCard .mt-st li').count(), 9);
      assert.equal(await pg.locator('#mtCard .mt-st li.on').count(), 0);
      assert.equal(await pg.innerText('#mtNext'), 'Next: bring your clients');
      await shot(pg, `migrate-${w}-tracker`);
      await pg.click('[data-act="mvClients"]');
      assert.match(await text(pg, '.sheet'), /open Clients[\s\S]*export button[\s\S]*cannot be exported/);
      await shot(pg, `migrate-${w}-steps`);
    });
    await step(`${w} wide: the file is read and each client checked before anything is added`, async () => {
      const chooser = pg.waitForEvent('filechooser');
      await pg.click('[data-act="mvPick"]');
      await (await chooser).setFiles({ name: 'clients.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
      await pg.waitForSelector('.mv-r');
      const t = await text(pg, '.sheet');
      assert.match(t, /3 clients found in clients\.csv/);
      assert.match(t, /1 row was left out/);
      assert.match(t, /Darragh Keane[\s\S]*No email/);
      assert.match(t, /Old Client[\s\S]*Marked deactivated/);
      // what else the file held: the phone and the note are shown, and a column Ember does not bring in is named
      assert.match(t, /Ciara Doyle[\s\S]*087 111 2222[\s\S]*Trains before work/);
      assert.match(await text(pg, '#mvLeft'), /Not brought in[\s\S]*Tags/);
      // the deactivated one is not ticked
      assert.equal(await pg.locator('.mv-r input:checked').count(), 2);
      assert.equal(await pg.innerText('#mvGo'), 'Bring 2 in');
      const box = await pg.locator('.sheet').boundingBox();
      assert.ok(box && box.width <= w, 'the sheet fits the screen');
      assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await shot(pg, `migrate-${w}-review`);
    });
    await step(`${w} wide: bringing them in adds them, and a second go sees them already there`, async () => {
      await pg.click('#mvGo');
      await pg.waitForSelector('.sheet:has-text("2 added")');
      await shot(pg, `migrate-${w}-done`);
      await pg.click('.sheet .sheet-f [data-act="close"]');
      // the phone and the note are in the coach's own record of that client
      const kept = await pg.evaluate(() => Object.values(localStorage).join(' '));
      assert.match(kept, /087 111 2222/);
      assert.match(kept, /Brought over from Trainerize: Trains before work/);
      // and the tracker was told a count, never a name
      assert.deepEqual(await pg.evaluate(() => window.__moveTold), [['clients', 2]]);
      const all = await pg.evaluate(() => document.body.innerText);
      assert.match(all, /Ciara Doyle/);
      if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
      await pg.click('[data-act="mvOpen"]');
      await pg.click('[data-act="mvFrom"][data-id="sheet"]');
      await pg.click('[data-act="mvClients"]');
      // the same email is the same client; the same name alone is only said
      await pg.fill('#mvT', 'Ciara Doyle, ciara@example.com\nDarragh Keane, darragh@example.com\nNew Person');
      await pg.click('[data-act="mvPaste"]');
      await pg.waitForSelector('.mv-r');
      const t = await text(pg, '.sheet');
      assert.match(t, /Ciara Doyle[\s\S]*Already your client/);
      assert.match(t, /Darragh Keane[\s\S]*already have a client with this name/);
      assert.equal(await pg.innerText('#mvGo'), 'Bring 1 in');
    });
    await step(
      `${w} wide: a programme PDF is read, checked beside the original, the gap filled, then saved`,
      async () => {
        while (await pg.locator('.scrim').count())
          await pg.locator('.scrim .sheet-h [data-act="close"]').last().click();
        if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
        await pg.click('[data-act="mvOpen"]');
        await pg.click('[data-act="mvFrom"][data-id="trainerize"]');
        await pg.click('[data-act="mvProgs"]');
        assert.match(await text(pg, '.sheet'), /Choose Print, then Save as PDF/);
        const chooser = pg.waitForEvent('filechooser');
        await pg.click('[data-act="mvProgPick"]');
        await (
          await chooser
        ).setFiles({ name: 'strength-a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
        // the first use of Ember AI asks first; the screen underneath is left as it was
        await pg.waitForSelector('[data-act="aiYes"]');
        await pg.click('[data-act="aiYes"]');
        await pg.waitForSelector('.mv-cmp');
        assert.deepEqual(await pg.evaluate(() => window.__progRead), { docs: 1, text: false });
        const t = await text(pg, '.sheet');
        assert.match(t, /The original[\s\S]*Ember’s reading/);
        assert.match(t, /Back squat[\s\S]*4 × 6-8 · rest 150 s[\s\S]*3-1-1 tempo/);
        assert.match(t, /Sandbag bear hug squat[\s\S]*Not in Ember’s exercise list/);
        assert.match(t, /Not brought in[\s\S]*Warm-up/);
        // nothing is filled in for it: the set count is asked for before saving
        assert.equal(await pg.isDisabled('#mvSave'), true);
        await shot(pg, `migrate-${w}-check`);
        await pg.fill('.mv-it.need input[data-on="mvSets"]', '3');
        assert.equal(await pg.isDisabled('#mvSave'), false);
        await pg.click('#mvSave');
        await pg.waitForSelector('.toast:has-text("Saved: Strength block A")');
        const saved = await pg.evaluate(() =>
          Object.keys(localStorage)
            .filter(k => /programs/.test(k))
            .map(k => localStorage.getItem(k))
            .join(' '),
        );
        assert.match(
          saved + JSON.stringify(await pg.evaluate(() => localStorage.getItem('mockdb'))),
          /Strength block A/,
        );
      },
    );
    await step(
      `${w} wide: targets are copied exactly; ones that do not add up wait for the coach to choose`,
      async () => {
        while (await pg.locator('.scrim').count())
          await pg.locator('.scrim .sheet-h [data-act="close"]').last().click();
        if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
        await pg.click('[data-act="mvOpen"]');
        await pg.click('[data-act="mvFrom"][data-id="trainerize"]');
        await pg.click('[data-act="mvTargets"]');
        const row = pg.locator('.mv-tg', { hasText: 'Ciara Doyle' });
        await row.locator('[data-k="k"]').fill('2400');
        await row.locator('[data-k="p"]').fill('180');
        await row.locator('[data-k="c"]').fill('200');
        await row.locator('[data-k="f"]').fill('70');
        assert.match(await row.innerText(), /make 2,150 kcal, not 2,400/);
        assert.equal(await pg.isDisabled('#mvTgGo'), true);
        // a figure in kilojoules is caught too
        const other = pg.locator('.mv-tg', { hasText: 'Darragh Keane' });
        await other.locator('[data-k="k"]').fill('9000');
        assert.match(await other.innerText(), /looks like kilojoules: that is about 2,150 kcal/);
        await shot(pg, `migrate-${w}-targets`);
        await row.locator('[data-p="made"]').click();
        assert.equal(await pg.innerText('#mvTgGo'), 'Save 1');
        await pg.click('#mvTgGo');
        await pg.waitForSelector('.toast:has-text("1 saved")');
        const all = await pg.evaluate(() => Object.values(localStorage).join(' '));
        assert.match(all, /"k":2150,"p":180,"c":200,"f":70/);
      },
    );
    await step(`${w} wide: four programmes in one queue, one could not be read and is tried again`, async () => {
      await shutAll(pg);
      if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
      await pg.click('[data-act="mvOpen"]');
      await pg.click('[data-act="mvFrom"][data-id="trainerize"]');
      await pg.click('[data-act="mvProgs"]');
      // the programme saved a moment ago is still on the list for this visit
      assert.equal(await pg.locator('.mv-qr[data-st="saved"]').count(), 1);
      await pg.click('[data-act="mvQClear"]');
      const chooser = pg.waitForEvent('filechooser');
      await pg.click('[data-act="mvProgPick"]');
      await (await chooser).setFiles(['push.pdf', 'pull.pdf', 'broken.pdf', 'legs.pdf'].map(pdf));
      await pg.waitForSelector('#mvQ');
      assert.equal(await pg.locator('.mv-qr').count(), 4);
      // text being pasted while the reader works is not wiped as the rows change
      await pg.fill('#mvPT', 'Day 1: squat 3 x 5');
      // read one at a time, behind the list
      await pg.waitForFunction(() => !document.querySelector('.mv-qr[data-st="wait"], .mv-qr[data-st="read"]'));
      assert.equal(await pg.locator('.mv-qr[data-st="check"]').count(), 3);
      assert.equal(await pg.inputValue('#mvPT'), 'Day 1: squat 3 x 5');
      await pg.fill('#mvPT', '');
      assert.match(
        await text(pg, '.mv-qr[data-st="fail"]'),
        /broken\.pdf[\s\S]*No days or exercises could be read[\s\S]*Try again/,
      );
      assert.match(await pg.innerText('#mvQLine'), /3 to check · 1 could not be read/);
      assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await shot(pg, `migrate-${w}-queue`);
      await pg.click('.mv-qr[data-st="fail"] [data-act="mvQRetry"]');
      await pg.waitForFunction(() => document.querySelectorAll('.mv-qr[data-st="check"]').length === 4);
      assert.equal(await pg.evaluate(() => window.__reads), 5);
      // each is checked beside its original, saved or put aside, and the list says where each stands
      await pg.click('.mv-qr[data-st="check"] [data-act="mvQOpen"]');
      await pg.waitForSelector('.mv-cmp');
      assert.match(await text(pg, '.sheet'), /The original[\s\S]*Back squat[\s\S]*3 × 8/);
      // Save is on the screen, not off its side
      const sv = await pg.locator('#mvSave').boundingBox();
      assert.ok(sv && sv.x + sv.width <= w, 'Save fits the screen');
      assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await pg.click('#mvSave');
      await pg.waitForSelector('.toast:has-text("Saved: push day")');
      // the next one to check opens by itself; the list is one press away
      await pg.waitForSelector('.mv-cmp');
      await pg.click('#mvToQ');
      await pg.waitForSelector('#mvQ');
      assert.equal(await pg.locator('.mv-qr[data-st="saved"]').count(), 1);
      await pg.click('.mv-qr[data-st="check"] [data-act="mvQOpen"]');
      await pg.waitForSelector('.mv-cmp');
      await pg.click('[data-act="mvSkip"]');
      await pg.waitForSelector('.mv-cmp');
      await pg.click('#mvToQ');
      await pg.waitForSelector('#mvQ');
      assert.match(await pg.innerText('#mvQLine'), /2 to check · 1 saved · 1 skipped/);
      // closing the screen keeps the queue for this visit, and it opens where it was left
      await shutAll(pg);
      if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
      await pg.click('[data-act="mvOpen"]');
      await pg.waitForSelector('#mvQ');
      assert.equal(await pg.locator('.mv-qr').count(), 4);
      await pg.click('[data-act="mvQClear"]');
      assert.equal(await pg.locator('.mv-qr').count(), 2);
    });
    await step(
      `${w} wide: a meal plan is read into the planner, and cannot be saved with a meal that has no figure`,
      async () => {
        await shutAll(pg);
        if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
        await pg.click('[data-act="mvOpen"]');
        await pg.click('[data-act="mvBack"]');
        await pg.waitForSelector('#mvMeal');
        await pg.click('#mvMeal [data-act="mrOpen"]');
        await pg.fill(
          '#mrT',
          'Monday. Breakfast: oats and whey, 450 kcal, 35 g protein. Lunch: rice bowl, 75 g basmati rice. Dinner: stir fry, 2 handfuls mixed veg. Tuesday. Lunch: chicken wrap 600 kcal.',
        );
        await pg.click('[data-act="mrText"]');
        await pg.waitForSelector('#mrCard');
        assert.deepEqual(await pg.evaluate(() => window.__mealRead), { text: true, people: false });
        const t = await text(pg, '#mrCard');
        assert.match(t, /Read from your file · not saved/);
        assert.match(
          t,
          /4 meals read: 2 with your file’s own figures, 1 added up from Ember’s food data[\s\S]*1 with no figure in the file/,
        );
        assert.match(await text(pg, '#mrOpen'), /1 meal has no calories yet/);
        assert.match(
          await text(pg, '#mrNotes'),
          /Tuesday: the file says 2000 kcal for the day and its meals come to 600/,
        );
        assert.match(await text(pg, '#mrMissed'), /Drink 3 litres of water/);
        const grid = await text(pg, '.sheet');
        assert.match(grid, /Oats and whey[\s\S]*450 kcal · 35 g/);
        assert.match(grid, /Rice bowl[\s\S]*kcal[\s\S]*Estimate/);
        assert.match(grid, /Stir fry[\s\S]*No figure yet/);
        assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await shot(pg, `migrate-${w}-mealplan`);
        // it keeps its Save button and refuses while a meal has no figure
        await pg.click('#mpGo');
        await pg.waitForSelector('.toast:has-text("1 meal has no calories yet")');
        await pg.click('.mp-slot:has-text("Stir fry")');
        await pg.waitForSelector('#mrFig');
        assert.match(
          await text(pg, '#mrFig'),
          /In your file: 2 handfuls Mixed veg[\s\S]*No weight in grams written for Mixed veg/,
        );
        await shot(pg, `migrate-${w}-mealfig`);
        await pg.fill('#mrK', '380');
        await pg.fill('#mrP', '22');
        await pg.click('[data-act="mrFigSave"]');
        await pg.waitForFunction(() => !document.querySelector('#mrOpen'));
        assert.match(await text(pg, '.sheet'), /Stir fry[\s\S]*380 kcal · 22 g/);
        // (keeping it needs an account: the two-account tests save meal plans; here the planner holds what was read)
        assert.equal(await pg.locator('#mrPill').count(), 1);
        await shutAll(pg);
      },
    );
    await step(`${w} wide: the coach's own row says how far the move has got, in counts only`, async () => {
      await shutAll(pg);
      if (w >= 1000 && (await pg.locator('[data-act="cdAddMenu"]').count())) await pg.click('[data-act="cdAddMenu"]');
      if (!(await pg.locator('[data-act="mvOpen"]').count())) {
        if (w >= 1000) await pg.click('.sb-i[data-tab="clients"]');
        else await pg.click('.tabs [data-tab="clients"]');
        if (w >= 1000) await pg.click('[data-act="cdAddMenu"]');
      }
      await pg.click('[data-act="mvOpen"]');
      if (await pg.locator('#mvQ').count()) await pg.click('[data-act="mvBack"]');
      await pg.waitForSelector('#mtCard');
      const t = await text(pg, '#mtCard');
      assert.match(t, /Clients in[\s\S]*2 clients/);
      assert.match(t, /Programmes in[\s\S]*2 programmes/);
      assert.match(t, /Meal plans in[\s\S]*Not yet/);
      assert.match(t, /Targets in[\s\S]*1 client/);
      assert.match(t, /stages and counts only/);
      assert.doesNotMatch(t, /Ciara|Darragh/);
      await shot(pg, `migrate-${w}-tracker-mid`);
      await pg.click('#mtDone');
      await pg.waitForSelector('#mtCard .pill.good');
      assert.equal(await pg.locator('#mtCard .mt-st li[data-st="done"].on').count(), 1);
    });
    await step(
      `${w} wide: an Ember admin sees each coach's move, adds one by email, and marks the exports in`,
      async () => {
        await shutAll(pg);
        await act(pg, 'mtAdmin');
        await pg.waitForSelector('#mtAdd');
        await pg.fill('#mtAddE', 'nobody@elsewhere.test');
        await pg.click('[data-act="mtAdmAdd"]');
        await pg.waitForSelector('.sheet:has-text("No Ember account has that email")');
        await pg.fill('#mtAddE', 'coach@example.com');
        await pg.selectOption('#mtAddF', 'kahunas');
        await pg.click('[data-act="mtAdmAdd"]');
        await pg.waitForSelector('.mt-adm');
        const t = await text(pg, '.mt-adm');
        assert.match(
          t,
          /coach@example\.com[\s\S]*From Kahunas[\s\S]*4 of 9 stages · 14 clients · 3 programmes · 4 of 10 accepted/,
        );
        await pg.click('.mt-adm [data-act="mtAdmSet"][data-k="exports"]');
        await pg.waitForSelector('.mt-adm [data-k="exports"][aria-checked="true"]');
        assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await shot(pg, `migrate-${w}-admin`);
        await pg.click('[data-act="mtAdmDrop"]');
        await pg.waitForSelector('.sheet:has-text("No coach is being moved yet")');
      },
    );
    await step(
      `${w} wide: a client is shown how to get their history out, and it goes into the diary import`,
      async () => {
        while (await pg.locator('.scrim').count())
          await pg.locator('.scrim .sheet-h [data-act="close"]').last().click();
        // the button lives in a client's Coach space, which needs a coach's account; the action is the same
        await pg.evaluate(() => {
          const b = document.createElement('button');
          b.dataset.act = 'histOpen';
          b.id = 'histT';
          document.body.appendChild(b);
          b.click();
          b.remove();
        });
        const t = await text(pg, '.sheet');
        assert.match(t, /Bring your history[\s\S]*Kahunas[\s\S]*GDPR/);
        await pg.waitForTimeout(500);
        await shot(pg, `migrate-${w}-history`);
        await pg.click('.sheet [data-act="importDiary"]');
        await pg.waitForSelector('.sheet:has-text("Bring your diary with you")');
      },
    );
    await pg.context().close();
  }
  await step('no errors on the page', async () => assert.deepEqual(errs, [], errs.join(' | ')));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
