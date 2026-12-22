// Ember AI drafts a form for a coach, and changes one, in the form builder. Ember AI is a stand-in here.
// Nothing reaches a client: the draft opens unsaved, marked, and saves like any other form.
//   node web/test/browser/forms.e2e.mjs  (after a build)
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

/* the stand-in for Ember AI: a draft for a new form, a changed one for "shorter", and nonsense for "garbage" */
const standIn = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (!/write a form their clients fill in/.test(input)) return json(input, o);
      window.__formPrompts = (window.__formPrompts || []).concat([input]);
      if (/garbage/.test(input)) return { title: 'x', qs: [{ t: 'Upload a file', k: 'file' }] };
      if (/shorter/.test(input))
        return {
          title: 'Weekly check-in',
          qs: [
            { t: 'How did the week go overall?', k: 'scale', r: 1 },
            { t: 'How was your digestion?', k: 'scale5' },
          ],
        };
      return {
        title: 'Fat-loss check-in',
        qs: [
          { t: 'How hungry were you most days?', k: 'scale5', r: 1 },
          { t: 'How was your stress?', k: 'scale' },
          { t: 'What got in the way?', k: 'long' },
          { t: 'Where did you train?', k: 'many', o: ['Gym', 'Home', 'Outdoors'] },
          { t: 'Send me your bloods', k: 'file' },
        ],
      };
    };
    return cap;
  };
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a person with a diary, past the first run, switched to the coach view with its sample clients */
const coach = async (width, height = 900) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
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
  return pg;
};
const shot = async (pg, name) =>
  process.env.SHOTS && (await pg.waitForTimeout(700), pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');

/* ask Ember AI; the first time, it asks to be allowed, as it does for anyone */
const go = async pg => {
  await pg.click('[data-act="feTalkSend"], [data-act="ptAsk"]');
  await pg.waitForTimeout(300);
  if (await pg.locator('[data-act="aiYes"]').count()) await pg.click('[data-act="aiYes"]');
};
const openForms = async pg => {
  await pg.evaluate(() =>
    document.body.insertAdjacentHTML('beforeend', '<button id="__forms" data-act="cfForms">Forms</button>'),
  );
  await pg.click('#__forms');
  await pg.waitForSelector('#fmStart .opts');
};
/* back to the list of forms (with an account the form saved as the coach worked, so Back is Done);
   an Ember AI draft still asks before it is left unsaved */
const back = async pg => {
  if (await pg.locator('[data-act="fmBack"]').count()) await pg.click('[data-act="fmBack"]');
  await pg.waitForTimeout(200);
  if (await pg.locator('[data-act="fmLeave"]').count()) await pg.click('[data-act="fmLeave"]');
  await pg.waitForSelector('#fmStart');
};

try {
  for (const [w, scheme] of [
    [1280, 'light'],
    [390, 'dark'],
    [320, 'light'],
  ]) {
    const pg = await coach(w);
    pg.setDefaultTimeout(8000);
    await pg.emulateMedia({ colorScheme: scheme });
    const tag = w + '-' + scheme;
    const desk = w >= 1000;

    await step(tag + ': Forms is a page of its own, with a way in from the side bar or the Library', async () => {
      await openForms(pg);
      assert.equal(await pg.locator('.sheet').count(), 0, 'no sheet: it is a page');
      assert.match(await pg.innerText('#fmPage'), /Forms[\s\S]*Start a new form/);
      await shot(pg, 'forms-page-empty-' + tag);
    });

    await step(tag + ': Ember AI drafts a new form, which opens unsaved on the page, marked and checked', async () => {
      assert.equal(await pg.locator('#fdNew').count(), 0, 'one way to ask, the box on the page');
      assert.match(await pg.innerText('#ptAsk'), /nothing reaches a client until you set it for them/);
      await shot(pg, 'forms-ask-' + tag);
      await pg.fill('#ptAskT', 'A quick weekly check-in for fat-loss clients. Ask about hunger and stress.');
      await go(pg);
      await pg.waitForSelector('#fdStrip');
      assert.equal(await pg.locator('.sheet').count(), 0, 'the draft opens on the page');
      const prompt = await pg.evaluate(() => window.__formPrompts.at(-1));
      assert.match(prompt, /about 5 questions/);
      assert.match(prompt, /do not ask for them: calories/);
      assert.equal(await pg.inputValue('#feTitle'), 'Fat-loss check-in');
      // the question of a kind Ember does not have was dropped
      assert.equal(await pg.locator('[id^="feQ"]').count(), 4);
      assert.equal(await pg.locator('[data-changed]').count(), 4);
      assert.equal(await pg.inputValue('#feO3'), 'Gym, Home, Outdoors');
      // a new form has nobody and no answers yet
      assert.ok(await pg.locator('[data-act="fmTab"][data-t="who"]').isDisabled());
      await shot(pg, 'forms-draft-' + tag);
      await pg.click('[data-act="cfSave"]');
      await pg.waitForSelector('.toast:has-text("Form saved")');
      assert.ok(!(await pg.locator('[data-act="fmTab"][data-t="who"]').isDisabled()), 'saved: the other parts open');
      await back(pg);
      assert.match(await pg.innerText('#fmL-checkin'), /Fat-loss check-in\s+4 questions/);
      assert.match(await pg.innerText('#fmL-checkin'), /Not set/);
    });

    await step(
      tag + ': what the client sees is beside the questions on a computer, and a tap away on a phone',
      async () => {
        await pg.click('#fmL-checkin [data-act="cfEdit"]');
        await pg.waitForSelector('#feTitle');
        if (desk) {
          assert.match(await pg.innerText('#fmPv'), /How hungry were you most days\?/);
          await pg.fill('#feQ0', 'How hungry were you, most evenings?');
          await pg.waitForFunction(() => /most evenings/.test(document.querySelector('#fmPv').textContent));
          await shot(pg, 'forms-edit-' + tag);
        } else {
          assert.equal(await pg.locator('#fmPv').count(), 0);
          await pg.click('[data-act="cfPreview"]');
          await pg.waitForSelector('.sheet .banner');
          await shot(pg, 'forms-preview-' + tag);
          await pg.keyboard.press('Escape');
          await pg.fill('#feQ0', 'How hungry were you, most evenings?');
        }
        // the change saves as the coach works: the way back is Done, and nothing asks
        await pg.waitForSelector('#asSt[data-st="saved"]');
        await pg.click('[data-act="fmBack"]');
        await pg.waitForSelector('.toast:has-text("Form saved")');
        assert.equal(await pg.locator('[data-act="fmSaveLeave"]').count(), 0);
        await pg.click('#fmL-checkin [data-act="cfEdit"]');
        await pg.waitForSelector('#feTitle');
        assert.equal(await pg.inputValue('#feQ0'), 'How hungry were you, most evenings?');
      },
    );

    await step(tag + ': Who gets it says who can have it; sample clients are sent nothing', async () => {
      await pg.click('[data-act="fmTab"][data-t="who"]');
      await pg.waitForSelector('#fmWho');
      assert.match(await pg.innerText('#fmWho'), /Nobody to set it for yet/);
      assert.match(await pg.innerText('#fmNew'), /For each new client/);
      await pg.click('[data-act="fmNewFor"]');
      assert.equal(await pg.getAttribute('[data-act="fmNewFor"]', 'aria-pressed'), 'true');
      await shot(pg, 'forms-who-' + tag);
    });

    await step(tag + ': Duplicate makes a saved copy; Archive puts a form out of the way', async () => {
      await pg.click('[data-act="fmTab"][data-t="q"]');
      await pg.click('[data-act="fmCopy"]');
      assert.equal(await pg.inputValue('#feTitle'), 'Fat-loss check-in (copy)');
      await pg.waitForSelector('.toast:has-text("A copy, saved")');
      await pg.click('[data-act="fmArchive"]');
      await back(pg);
      assert.doesNotMatch(await pg.innerText('#fmL-checkin'), /\(copy\)/);
      assert.match(await pg.innerText('#fmArch'), /Archived/);
    });

    await step(tag + ": Answers lays every client's answers to a form side by side", async () => {
      // Ember's starter is called what the sample clients' check-ins are called, so its answers are theirs
      await pg.click('#fmStart [data-act="cfNew"][data-kind="checkin"]');
      await pg.fill('#feTitle', 'Weekly check-in');
      await pg.waitForSelector('#asSt[data-st="saved"]');
      await pg.click('[data-act="fmTab"][data-t="ans"]');
      await pg.waitForSelector('#fmAnsT');
      const t = await pg.innerText('#fmPage');
      assert.match(t, /Answers marked Sample are invented/);
      if (desk) assert.match(await pg.innerText('#fmAnsT thead'), /Client\s+Week of\s+How did the week go/);
      await shot(pg, 'forms-answers-' + tag);
      // the answers as a file for a spreadsheet, a row an answer, the client and date first
      const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#fmAnsCsv')]);
      const csv = await new Promise((ok, no) => {
        let b = '';
        dl.createReadStream()
          .then(r => r.on('data', d => (b += d)).on('end', () => ok(b)))
          .catch(no);
      });
      assert.match(dl.suggestedFilename(), /^ember-weekly-check-in-answers\.csv$/);
      assert.match(csv.split('\r\n')[0], /^\uFEFF?Client,Date,"?How did the week go/);
      assert.match(csv, /\(Sample\)/);
      await pg.click('#fmAnsT [data-act="fmAnsOpen"] >> nth=0');
      // the check-in opens on that client's own page; closing it comes back to Clients
      await pg.waitForSelector('#ckrBody');
      await pg.click('.sheet-h [data-act="close"]');
      await pg.click('#__forms');
      await pg.waitForSelector('#fmStart');
    });

    await step(tag + ': a form in two sections, as the coach writes it and as a client fills it', async () => {
      await pg.click('#fmStart [data-act="cfNew"][data-kind="checkin"]');
      await pg.fill('#feTitle', 'Two parts');
      await pg.click('[data-act="feSec"][data-i="0"]');
      await pg.fill('#feS0', 'Your week');
      await pg.click('[data-act="feSec"][data-i="2"]');
      await pg.fill('#feS2', 'Your training');
      await pg.waitForSelector('#asSt[data-st="saved"]');
      // a question with no heading carries none
      assert.equal(await pg.locator('#feS1').count(), 0);
      if (desk) {
        assert.equal(await pg.locator('#fmPv .fq-sec').count(), 2);
        assert.match(await pg.innerText('#fmPv'), /Your week[\s\S]*Your training/);
      } else {
        // on a phone the form is filled one question a screen, and a heading leads its question's screen
        await pg.click('[data-act="cfPreview"]');
        await pg.waitForSelector('.fq-st[data-st="0"] .fq-sec');
        assert.match(await pg.innerText('.fq-st[data-st="0"]'), /Your week/);
        await pg.click('#ckGo');
        assert.equal(await pg.locator('.fq-st[data-st="1"] .fq-sec').count(), 0);
        await pg.click('#ckGo');
        assert.match(await pg.innerText('.fq-st[data-st="2"]'), /Your training/);
        await shot(pg, 'forms-sections-' + tag);
        await pg.click('.sheet-h [data-act="close"]');
      }
      // taken away, it is gone
      await pg.click('[data-act="feSec"][data-i="2"][data-off="1"]');
      assert.equal(await pg.locator('#feS2').count(), 0);
      await back(pg);
    });

    await step(tag + ': Ember AI changes a form, marking only what is new', async () => {
      await pg.click('#fmStart [data-act="cfNew"][data-kind="checkin"]');
      await pg.waitForSelector('#feTalkIn');
      await pg.fill('#feTalkIn', 'Make it shorter and ask about digestion');
      await go(pg);
      await pg.waitForSelector('#feTalkLast:has-text("Undo")');
      // what changed is worked out by comparing, and Undo puts the form back as it was
      assert.match(await pg.innerText('#feTalkLast'), /Added “|Took out “/);
      await shot(pg, 'forms-changed-' + tag);
      await pg.click('[data-act="feTalkUndo"]');
      await pg.waitForFunction(() => document.querySelectorAll('[id^="feQ"]').length === 6);
      assert.equal(await pg.locator('[data-changed]').count(), 0);
      await pg.fill('#feTalkIn', 'Make it shorter and ask about digestion');
      await go(pg);
      await pg.waitForFunction(() => document.querySelectorAll('[id^="feQ"]').length === 2);
      const prompt = await pg.evaluate(() => window.__formPrompts.at(-1));
      assert.match(prompt, /It has 6 questions now/);
      assert.match(prompt, /How did the week go overall\?/);
      assert.equal(await pg.locator('[id^="feQ"]').count(), 2);
      assert.equal(await pg.locator('[data-changed]').count(), 1);
      await pg.fill('#feTitle', 'Short check-in');
      await pg.click('[data-act="cfSave"]');
      await pg.waitForSelector('.toast:has-text("Form saved")');
      const saved = await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)));
      assert.doesNotMatch(saved, /"ai":1/, 'the markers are not saved');
      await back(pg);
    });

    await step(tag + ': nothing usable back says so and keeps the form as it was', async () => {
      await pg.click('#fmStart [data-act="cfNew"][data-kind="self"]');
      await pg.fill('#feTalkIn', 'garbage please');
      await go(pg);
      await pg.waitForSelector('[data-act="feTalkAgain"]');
      assert.equal(await pg.locator('[id^="feQ"]').count(), 4);
      await back(pg);
    });

    await step(tag + ': a health screening offers no Ember AI', async () => {
      await pg.click('#fmStart [data-act="cfNew"][data-kind="screen"]');
      await pg.waitForSelector('#feTitle');
      assert.equal(await pg.locator('#feTalkIn').count(), 0);
      await back(pg);
    });

    await step(tag + ': a consultation question fills a part of their profile, and the bank adds one', async () => {
      await pg.click('#fmStart [data-act="cfNew"][data-kind="consult"]');
      await pg.waitForSelector('#feL0');
      // Ember's starter links its goal and training days questions
      assert.equal(await pg.inputValue('#feL0'), 'goal');
      assert.equal(await pg.inputValue('#feL2'), 'days');
      // linking "Where will you train?" asks it with the profile's own choices, in the coach's words
      await pg.selectOption('#feL3', 'kit');
      await pg.waitForFunction(() => document.querySelector('#feK3') && document.querySelector('#feK3').disabled);
      assert.equal(await pg.inputValue('#feQ3'), 'Where will you train?');
      assert.match(await pg.innerText('#feBody'), /Choices: Full gym, Dumbbells and a bench/);
      // a part already linked cannot be linked twice
      assert.notEqual(await pg.getAttribute('#feL5 option[value="kit"]', 'disabled'), null);
      await shot(pg, 'forms-link-' + tag);
      const n = await pg.locator('[id^="feQ"]').count();
      await pg.click('#fbOpen');
      await pg.waitForSelector('#fbList .fb-row');
      assert.match(await pg.innerText('#fbList'), /Goals[\s\S]*Training[\s\S]*Food[\s\S]*Lifestyle/);
      await pg.fill('#fbQ', 'lifting');
      await pg.waitForFunction(() => document.querySelectorAll('#fbList .fb-row').length === 1);
      assert.match(await pg.innerText('#fbList'), /Fills their profile/);
      await shot(pg, 'forms-bank-' + tag);
      await pg.click('#fbList .fb-row');
      assert.equal(await pg.getAttribute('#fbList .fb-row', 'aria-pressed'), 'true', 'marked as in the form');
      await pg.click('[data-act="fbDone"]');
      assert.equal(await pg.locator('[id^="feQ"]').count(), n + 1);
      assert.equal(await pg.inputValue('#feQ' + n), 'How long have you been lifting weights?');
      assert.equal(await pg.inputValue('#feL' + n), 'lvl');
      if (!desk) {
        // on a phone the preview goes one question a screen, as the client fills it
        await pg.click('[data-act="cfPreview"]');
        await pg.waitForSelector('#fmStepN');
        assert.equal(await pg.innerText('#fmStepN'), 'Question 1 of ' + (n + 1));
        assert.equal(await pg.locator('.sheet .fq-st:not([hidden])').count(), 1);
        await pg.click('#ckGo');
        assert.equal(await pg.innerText('#fmStepN'), 'Question 2 of ' + (n + 1));
        await shot(pg, 'forms-step-' + tag);
        await pg.click('#fmBack');
        assert.equal(await pg.innerText('#fmStepN'), 'Question 1 of ' + (n + 1));
        await pg.keyboard.press('Escape');
      }
      await pg.click('[data-act="cfSave"]');
      await pg.waitForSelector('.toast:has-text("Form saved")');
      const saved = await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)));
      assert.match(saved, /\\"f\\":\\"kit\\"/, 'the link is kept with the form');
      await back(pg);
    });

    await step(tag + ": a client's consultation answers are offered into the coach's record", async () => {
      await pg.evaluate(() =>
        document.body.insertAdjacentHTML('beforeend', '<button id="__s0" data-act="coClient" data-id="s0">s0</button>'),
      );
      await pg.click('#__s0');
      await pg.click('[data-act="ccTab"][data-t="road"]'); // what is set for them, and what they said at the start
      await pg.waitForSelector('#fcCard');
      const t = await pg.innerText('#fcCard');
      assert.match(t, /From their consultation[\s\S]*Sample/);
      assert.match(t, /Days a week they can train[\s\S]*\d+ days? a week/);
      await pg.locator('#fcCard').scrollIntoViewIfNeeded();
      await shot(pg, 'forms-fromconsult-' + tag);
      await pg.click('#fcCard [data-act="fcOpen"]');
      await pg.waitForSelector('#fcList');
      await shot(pg, 'forms-fromconsult-copy-' + tag);
      assert.match(await pg.innerText('.sheet >> nth=-1'), /stays with you/);
      await pg.click('[data-act="fcCopy"]');
      await pg.waitForSelector('.toast:has-text("copied")');
      assert.equal(await pg.locator('#fcCard').count(), 0, 'nothing left to copy');
      // still there from Set up, now marked as in the record
      await pg.click('#chSetUp');
      await pg.click('.menu [data-act="fcOpen"]');
      await pg.waitForSelector('#fcList');
      assert.match(await pg.innerText('#fcList'), /Already in your record/);
      await pg.keyboard.press('Escape');
    });

    await step(tag + ': nothing runs off the side of the screen', async () => {
      const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(over <= 0, over + ' px too wide');
    });
    await pg.context().close();
  }
  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
