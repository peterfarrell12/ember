// The Library's Ember AI box for meal plans, recipes, guides and files (Plan 12, 7 December 2026), in a real
// browser: a meal plan drafted from the coach's own recipes and changed by talking (marked, Undo), a recipe
// written and matched to the food data, a guide drafted and assigned to nobody, a habit sent to the Habits page,
// a file read by the reader that says what is in it, too few recipes, a phone, and the device-only mode.
// Ember AI is a stand-in here.
//   node web/test/browser/libask.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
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
const it = (kind, title, body, n) => ({
  id: 'f' + n,
  kind,
  title,
  body,
  folder: '',
  pos: n,
  to_all: false,
  pinned: false,
  created_at: now,
  updated_at: now,
});
const rec = (n, t, k, p, tags) => it('recipe', t, { hand: true, per: { k, p, c: 50, f: 12 }, sv: 2, tags }, n);
const RECIPES = [
  rec(1, 'Protein overnight oats', 420, 32, ['Breakfast']),
  rec(2, 'Chicken and rice bowl', 610, 48, ['Lunch']),
  rec(3, 'Chicken and chickpea curry', 560, 45, ['Dinner']),
  rec(4, 'Salmon traybake', 540, 40, ['Dinner']),
];

const server = spawn('python3', ['-m', 'http.server', '8796'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8796/index.html#today';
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

/* the stand-in for Ember AI: each task answered from its prompt */
const standIn = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      const p = String(input);
      const keep = () => (window.__laPrompts = (window.__laPrompts || []).concat([p]));
      if (/^You help a fitness and nutrition coach lay out one week/.test(p)) {
        keep();
        await new Promise(r => setTimeout(r, 120));
        const now = /The week now, Monday first, as JSON: (.*)/.exec(p);
        if (!now)
          return {
            say: 'A first week from your recipes.',
            days: Array.from({ length: 7 }, () => ({ b: [1], l: [2], d: [3] })),
          };
        const w = JSON.parse(now[1]);
        if (/fish/i.test(p.split('Everything after this line')[1])) w[1].d = [4];
        return { say: 'Fish on Tuesday.', days: w };
      }
      if (/^You help a fitness and nutrition coach in Ireland write a recipe/.test(p)) {
        keep();
        return {
          found: true,
          name: 'Chicken curry for four',
          servings: 4,
          minutes: 40,
          ingredients: ['600 g chicken breast, raw', '1 medium onion', '400 g chopped tomatoes, tinned'],
          steps: ['Fry the onion.', 'Add the chicken and brown it.', 'Add the tomatoes and simmer for 20 minutes.'],
        };
      }
      if (/^You turn the ingredient list of a recipe/.test(p)) {
        keep();
        const f = (line, name, grams, amount, k, pr, c, fa) => ({
          line,
          name,
          brand: '',
          packaged: false,
          known: false,
          grams,
          amount,
          kcal100: k,
          p100: pr,
          c100: c,
          f100: fa,
        });
        return {
          items: [
            f(1, 'chicken breast, raw', 600, '600 g', 106, 24, 0, 1.1),
            f(2, 'onion, raw', 150, '1 medium', 36, 1.2, 8, 0.2),
            f(3, 'tomatoes, canned, chopped', 400, '400 g', 20, 1, 3, 0.1),
          ],
          skipped: [],
        };
      }
      if (/^You are Ember AI, helping a fitness and nutrition coach build a phase/.test(p)) {
        keep();
        await new Promise(r => setTimeout(r, 120));
        if (/confuse me/.test(p)) return { q: 'How many weeks should it run?' };
        const now = /^\{"title":.*"steps":\[.*\]\}$/m.exec(p.replace(/^[^{\n]*(?=\{"title":)/gm, ''));
        if (now && /asks now: A weigh-in/.test(p)) {
          const was = JSON.parse(now[0]);
          return {
            say: 'A weigh-in every Monday, and the habit is gone.',
            title: was.title,
            steps: was.steps
              .filter(s => s.k !== 'habit')
              .map(s => ({ n: s.n, on: s.on }))
              .concat([{ k: 'stat', w: 1, on: [1, 8] }]),
          };
        }
        return {
          say: 'Two weeks to settle in.',
          title: 'Settle in',
          about: 'Two calm weeks. You are guaranteed to lose 5 kg.',
          stages: [{ week: 1, name: 'Start' }],
          steps: [
            { k: 'lesson', on: [1], t: 'Plan your week', words: 'Pick two dinners.', key: 'Plan', q: 'Which two?' },
            { k: 'habit', on: [1], t: 'Drink 2 litres of water', why: 'It is easy to forget.', days: 14 },
            { k: 'message', on: [7], t: 'How did the first week feel?' },
          ],
        };
      }
      if (/write a form their clients fill in/.test(p)) {
        keep();
        return { title: 'Mood check', qs: [{ t: 'How is your mood?', k: 'scale5' }] };
      }
      if (/^You help a fitness and nutrition coach write a short guide/.test(p)) {
        keep();
        return {
          title: 'Eating out without losing the week',
          text: '# The short version\nPick the protein first, then build round it.\n\n- One starter or one dessert, not both\n- Water between drinks',
        };
      }
      if (/material that a fitness and nutrition coach already uses/.test(p)) {
        keep();
        return {
          pieces: [
            {
              kind: 'guide',
              title: 'Travel tips',
              text: 'Pack protein bars for the flight.\n\nWalk the airport while you wait to board.',
            },
          ],
          missed: [],
        };
      }
      return json(input, o);
    };
    return cap;
  };
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async (width, { items = RECIPES, guided = true, colorScheme = 'light', height = 900 } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(
    ([g, f]) => {
      localStorage.setItem('ember:device-only', '1');
      if (g) localStorage.setItem('ember:guided', '1');
      window.__libStand = { items: f, sends: [] };
    },
    [guided, items],
  );
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(10000);
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#dhHead, #main');
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name, full = false) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(450);
  await pg.mouse.move(0, 0);
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ');
const prompts = pg => pg.evaluate(() => window.__laPrompts || []);
const libTab = pg => toLibrary(pg);
const shelf = async (pg, s) => {
  await libTab(pg);
  await pg.click(`[data-act="lbShelf"][data-s="${s}"] >> visible=true`);
  await pg.waitForTimeout(200);
};
/* Ember AI asks before its first use */
const allowIf = async pg => {
  await pg.waitForTimeout(150);
  if (await pg.locator('[data-act="aiYes"]').count()) await pg.click('[data-act="aiYes"]');
};
const ask = async (pg, words) => {
  await pg.fill('#ptAskT', words);
  await pg.click('#ptAsk .pt-go');
  await allowIf(pg);
};
const closeAllSheets = async pg => {
  for (let i = 0; i < 4 && (await pg.locator('.sheet').count()); i++) {
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(250);
  }
};
const fits = pg =>
  pg.evaluate(() => {
    const els = [document.querySelector('#main'), ...document.querySelectorAll('.sheet, .sheet-b')].filter(Boolean);
    return els.every(m => m.scrollWidth <= m.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth + 1;
  });

try {
  const pg = await open(1440, { height: 1000 });

  await step('the Library box names meal plans, recipes and guides, and takes a file', async () => {
    await libTab(pg);
    await pg.waitForSelector('#ptAsk');
    assert.match(await text(pg, '#ptAsk'), /A programme, a workout, a meal plan, a recipe, a guide, a phase or a form/);
    assert.equal(await pg.locator('#laUpB').count(), 1);
    await shot(pg, 'box-everything');
  });

  await step('a meal plan opens the planner with a week drafted from the coach’s own recipes', async () => {
    await ask(pg, "A week's meal plan at 2,000 kcal, high protein, no fish");
    await pg.waitForSelector('#mpTalkLast');
    assert.match(await text(pg, '#mpTalkLast'), /A first week from your recipes/);
    assert.equal(await pg.locator('#mpGrid .mp-slot').count(), 21);
    assert.equal(await pg.inputValue('#mpTk'), '2000');
    assert.equal(await pg.locator('#mpDrafted').count(), 1, 'marked as drafted');
    assert.equal(await pg.locator('#mpDraftB').count(), 0, 'the talk replaces the older Draft button');
    const p = (await prompts(pg)).at(-1);
    assert.match(p, /The day's target: 2000 kcal/);
    assert.match(p, /\[4,"Salmon traybake",540,40,"Dinner"\]/);
    assert.doesNotMatch(p, /The week now/, 'a first draft sends no week');
    assert.match(p, /no fish$/);
    await shot(pg, 'plan-drafted');
  });

  await step('a change by talking is made in the week, said from what changed, and marked', async () => {
    await pg.fill('#mpTalkIn', 'Fish on Tuesday instead');
    await pg.press('#mpTalkIn', 'Enter');
    await pg.waitForFunction(() => /Fish on Tuesday\./.test((document.querySelector('#mpTalkLast') || {}).textContent));
    assert.match(
      await text(pg, '#mpTalkLast'),
      /Tuesday dinner: Salmon traybake in place of Chicken and chickpea curry/,
    );
    assert.equal(await pg.locator('#mpGrid .mp-slot.pt-chg').count(), 1);
    const p = (await prompts(pg)).at(-1);
    assert.match(p, /The week now, Monday first, as JSON: \[\{"b":\[1\],"l":\[2\],"d":\[3\]\}/);
    assert.match(p, /The conversation so far:\nCoach: A week's meal plan/);
    await shot(pg, 'plan-changed');
  });

  await step('Undo puts the week back', async () => {
    await pg.click('[data-act="mpTalkUndo"]');
    assert.equal(await pg.locator('#mpGrid .mp-slot.pt-chg').count(), 0);
    assert.match(await text(pg, '#mpTalkLast'), /Undone/);
    assert.doesNotMatch(await text(pg, '#mpGrid'), /Salmon traybake/);
    await closeAllSheets(pg);
  });

  await step('a recipe is written by Ember AI, matched to the food data, and opens in the editor', async () => {
    await shelf(pg, 'recipe');
    await pg.waitForSelector('#ptAsk[data-kind="recipe"]');
    assert.match(await text(pg, '#ptAsk'), /Describe a recipe/);
    await ask(pg, 'A chicken curry for four');
    await pg.waitForSelector('#rsByDraft');
    assert.equal(await pg.inputValue('#rsName'), 'Chicken curry for four');
    assert.equal(await pg.inputValue('#rsSv'), '4');
    assert.equal(await pg.locator('#rsItems .rev').count(), 3);
    assert.match(await text(pg, '#rsFrom'), /Drafted by Ember AI, not saved/);
    const ps = await prompts(pg);
    assert.match(ps.at(-2), /A chicken curry for four$/);
    assert.match(ps.at(-1), /1\. 600 g chicken breast, raw/);
    await shot(pg, 'recipe-check');
    await pg.click('#rsLib');
    await pg.waitForTimeout(400);
    assert.match(
      await pg.innerText('.sheet'),
      /Add the tomatoes and simmer/,
      'the method Ember AI wrote comes with it',
    );
    await shot(pg, 'recipe-editor');
    await closeAllSheets(pg);
  });

  await step('a guide opens drafted, titled by Ember AI, and goes to nobody until assigned', async () => {
    await shelf(pg, 'vault');
    await pg.waitForSelector('#ptAsk[data-kind="guide"]');
    await ask(pg, 'A guide on eating out');
    await pg.waitForFunction(() => /Drafted by Ember AI/.test((document.querySelector('#laPill') || {}).textContent));
    assert.equal(await pg.inputValue('#liT'), 'Eating out without losing the week');
    assert.match(await pg.inputValue('#liB'), /Pick the protein first/);
    assert.equal((await pg.innerText('#liGo')).trim(), 'Save');
    assert.doesNotMatch(await pg.innerText('#liAud'), /Everyone/);
    await shot(pg, 'guide-drafted');
    await closeAllSheets(pg);
  });

  await step('a phase opens the editor laid out by day, unsaved, with what it was worked from said', async () => {
    await shelf(pg, 'pkgs');
    await pg.waitForSelector('#ptAsk[data-kind="pkg"]');
    await ask(pg, 'Two weeks for someone new');
    await pg.waitForSelector('#pkTalkLast');
    assert.equal(await pg.inputValue('#pkT'), 'Settle in');
    assert.match(await text(pg, '#pkTalkLast'), /Two weeks to settle in/);
    assert.equal(await pg.locator('#pkB .pk-chip').count(), 3);
    assert.match(await text(pg, '#pkFoot'), /Drafted by Ember AI · not saved[\s\S]*Save the phase/);
    assert.doesNotMatch(await pg.evaluate(() => document.querySelector('#pkB').innerHTML), /guaranteed/);
    const p = (await prompts(pg)).at(-1);
    assert.match(p, /Two weeks for someone new$/);
    await shot(pg, 'phase-drafted');
  });

  await step('a change by talking is made on the board, listed from what changed, marked, and undone', async () => {
    await pg.fill('#pkTalkIn', 'A weigh-in every Monday and drop the water habit');
    await pg.press('#pkTalkIn', 'Enter');
    await pg.waitForFunction(() => /habit is gone/.test((document.querySelector('#pkTalkLast') || {}).textContent));
    const last = await text(pg, '#pkTalkLast');
    assert.match(last, /Added Body stat: Weigh-in[\s\S]*Took off Habit: Drink 2 litres of water/i);
    assert.equal(await pg.locator('#pkB .pk-chip').count(), 4);
    assert.equal(await pg.locator('#pkB .pk-chip.pt-chg').count(), 2);
    await shot(pg, 'phase-changed');
    await pg.click('[data-act="pkTalkUndo"]');
    assert.equal(await pg.locator('#pkB .pk-chip').count(), 3);
    assert.equal(await pg.locator('#pkB .pt-chg').count(), 0);
    assert.match(await text(pg, '#pkTalkLast'), /Undone/);
  });

  await step('Ember AI can ask one thing back, and nothing changes', async () => {
    await pg.fill('#pkTalkIn', 'confuse me');
    await pg.press('#pkTalkIn', 'Enter');
    await pg.waitForFunction(() => /How many weeks/.test((document.querySelector('#pkTalkLast') || {}).textContent));
    assert.equal(await pg.locator('#pkB .pk-chip').count(), 3);
    await closeAllSheets(pg);
  });

  await step('a form asked for in the Library opens drafted on the Forms page', async () => {
    await libTab(pg);
    await ask(pg, 'A daily check-in on mood');
    await pg.waitForSelector('#fdStrip');
    assert.equal(await pg.inputValue('#feTitle'), 'Mood check');
    assert.match((await prompts(pg)).at(-1), /daily check-in/);
    await shot(pg, 'form-drafted');
    await pg.click('[data-act="fmBack"]');
    await pg.click('[data-act="fmLeave"]');
  });

  await step('a health screening is never drafted: it opens Ember’s own to read', async () => {
    const n = (await prompts(pg)).length;
    await libTab(pg);
    await ask(pg, 'A health screening form');
    await pg.waitForSelector('.toast');
    assert.equal((await prompts(pg)).length, n);
  });

  await step('a habit asked for in the box goes to the Habits page', async () => {
    await libTab(pg);
    await ask(pg, 'A habit of drinking two litres of water a day');
    await pg.waitForTimeout(500);
    assert.match(await pg.innerText('#main'), /Habits/);
    await closeAllSheets(pg);
  });

  await step('a file goes to the reader that says what is in it, said as for the Library', async () => {
    await libTab(pg);
    const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#laUpB')]);
    await chooser.setFiles({
      name: 'travel.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Travel tips for clients.\n\nPack protein bars. Walk the airport. Drink water on the plane.'),
    });
    await pg.waitForSelector('#cxSrcs');
    assert.match(await pg.innerText('.sheet'), /Bring it into your Library/);
    await pg.click('#cxGo');
    await allowIf(pg);
    await pg.waitForFunction(() => /Travel tips/.test(document.querySelector('.sheet').innerText));
    await shot(pg, 'upload-found');
    await closeAllSheets(pg);
  });

  await step('nothing was sent about a client', async () => {
    for (const p of await prompts(pg)) assert.doesNotMatch(p, /Sample|Aoife|Ciarán|client'?s diary/i);
  });
  await pg.context().close();

  const few = await open(1280, { items: RECIPES.slice(0, 1) });
  await step('with fewer than three recipes, it offers to make recipes first', async () => {
    await libTab(few);
    await ask(few, 'A week of meals at 1,800 kcal');
    await few.waitForSelector('#laFew');
    assert.match(await text(few, '#laFew'), /1 recipe with figures.*Draft a recipe with Ember AI/);
    await shot(few, 'plan-few');
    await few.click('[data-act="laRecipeAsk"]');
    await few.waitForSelector('#laRecT');
  });
  await few.context().close();

  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
  ]) {
    const ph = await open(w, { colorScheme: scheme });
    await step(`a phone, ${w} wide, ${scheme}: the recipe shelf's box, and the planner's talk`, async () => {
      await shelf(ph, 'menu');
      await ph.waitForSelector('#ptAsk[data-kind="menu"]');
      assert.equal(await fits(ph), true, 'the shelf fits');
      await shot(ph, `${w}-${scheme}-menu-box`);
      await ask(ph, 'A week at 2,000 kcal, high protein');
      await ph.waitForSelector('#mpTalkLast');
      assert.equal(await fits(ph), true, 'the planner fits');
      await shot(ph, `${w}-${scheme}-plan`);
    });
    await step(`a phone, ${w} wide, ${scheme}: a phase and a form, changed by talking`, async () => {
      await closeAllSheets(ph);
      await shelf(ph, 'pkgs');
      await ask(ph, 'Two weeks for someone new');
      await ph.waitForSelector('#pkTalkLast');
      await ph.fill('#pkTalkIn', 'A weigh-in every Monday and drop the water habit');
      await ph.press('#pkTalkIn', 'Enter');
      await ph.waitForFunction(() => /habit is gone/.test((document.querySelector('#pkTalkLast') || {}).textContent));
      assert.equal(await fits(ph), true, 'the phase fits');
      await shot(ph, `${w}-${scheme}-phase`, false);
      await closeAllSheets(ph);
      await libTab(ph);
      await ask(ph, 'A daily check-in on mood');
      await ph.waitForSelector('#feTitle');
      assert.equal(await fits(ph), true, 'the form fits');
      await shot(ph, `${w}-${scheme}-form`, false);
    });
    await ph.context().close();
  }

  const old = await open(1280, { guided: false });
  await step('the device-only mode keeps the recipe shelf as it was', async () => {
    await shelf(old, 'recipe');
    assert.equal(await old.locator('#ptAsk').count(), 0);
  });
  await old.context().close();

  await step('nothing threw', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}

for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
