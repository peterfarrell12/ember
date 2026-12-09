// A coach's own rehab plan in a real browser (plan 13 of the 7 December walkthrough): New rehab plan on the shelf,
// written by hand, read from a physio's sheet by a stand-in for Ember AI, or copied from one of Ember's; edited,
// assigned to a sample client and deleted; and the line that it is general guidance on every view of it.
//   node web/test/browser/rehab.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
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

/* the stand-in for Ember AI: a physio's sheet laid out as written, one exercise not in the catalogue */
const standIn = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (!/rehab or exercise plan given to a patient/.test(input)) return json(input, o);
      window.__rhPrompts = (window.__rhPrompts || []).concat([input]);
      await new Promise(r => setTimeout(r, 100));
      return {
        name: 'Left knee, from Dr Byrne',
        phases: [
          {
            name: 'Stage 1',
            goal: 'Settle it down',
            items: [
              { ex: 'glutebr', name: 'Glute bridge', sets: 3, reps: '12' },
              { ex: '', name: 'Towel heel slides', sets: 2, reps: '15', note: 'Slow' },
            ],
          },
          { name: 'Stage 2', goal: '', items: [{ ex: 'clam', name: 'Clamshell', sets: 3, reps: '15' }] },
        ],
      };
    };
    return cap;
  };
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const coach = async (width, height = 900, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    window.__libStand = { items: [], sends: [] };
  });
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(10000);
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
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name, full = true) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });
const rehabShelf = async pg => {
  await toLibrary(pg);
  await pg.click('[data-act="lbShelf"][data-s="rehab"]');
  await pg.waitForSelector('#lbNewRehab');
};
const top = pg => pg.innerText('.sheet >> nth=-1');

try {
  const pg = await coach(1440, 1000);

  await step('the Rehab plans shelf has New rehab plan, with three ways in and the guidance line', async () => {
    await rehabShelf(pg);
    await shot(pg, '1440-rehab-shelf');
    await pg.click('#lbNewRehab');
    const t = (await top(pg)).replace(/\s+/g, ' ');
    assert.match(t, /Write it by hand.*From a physio's sheet.*Copy one of Ember's/);
    assert.match(t, /not a diagnosis/);
    assert.doesNotMatch(t, /describe|from a description/i, 'Ember AI does not write one from a description');
    await shot(pg, '1440-rehab-new', false);
  });

  await step('written by hand: phases in the builder, no weeks, tags, progression or Ember AI beside it', async () => {
    await pg.click('#lbRhHand');
    await pg.waitForSelector('#lbBuild');
    const t = await pg.innerText('#lbBuild');
    assert.match(t, /Saves as you work/); // with an account it saves as the coach works, and Save is Done
    assert.match(t, /Add a phase/);
    assert.match(t, /not a diagnosis/);
    assert.equal(await pg.locator('#lbBuild [data-on="lbEdWeeks"]').count(), 0);
    assert.equal(await pg.locator('#lbBuild .pt-side, #lbBuild #ptAsk').count(), 0);
    await pg.fill('.lb-name', 'Shoulder, phase plan');
    await pg.fill('.lb-df >> nth=0', 'Calm it down');
    await pg.fill('.lb-panel #lbXq', 'external rotation');
    await pg.click('#lbXl [data-act="lbAddX"] >> nth=0');
    await pg.click('[data-act="lbAddDay"]');
    await pg.click('#lbXl [data-act="lbAddX"] >> nth=0');
    await shot(pg, '1440-rehab-builder');
    await pg.click('#lbEdSave');
    await pg.waitForSelector('#lbAssign');
    const page = (await pg.innerText('#main')).replace(/\s+/g, ' ');
    assert.match(page, /Library \/ Rehab plans/);
    assert.match(page, /Shoulder, phase plan.*2 phases/);
    assert.match(page, /Calm it down/);
    assert.match(page, /not a diagnosis/);
    assert.equal(await pg.locator('[data-act="lbREdit"]').count(), 1);
  });

  await step('it is on the shelf and in Everything, and the one search finds it', async () => {
    await rehabShelf(pg);
    assert.match(await pg.innerText('#lbBody'), /Shoulder, phase plan/);
    await pg.click('[data-act="lbShelf"][data-s=""]');
    assert.match((await pg.innerText('#lbAll')).replace(/\s+/g, ' '), /Shoulder, phase plan.*Rehab plan/);
    await pg.fill('#lbQ', 'shoulder phase');
    assert.match(await pg.innerText('#lbFound'), /Shoulder, phase plan/);
    await pg.fill('#lbQ', '');
  });

  await step('edited, then assigned to a sample client, who shows on its page', async () => {
    await rehabShelf(pg);
    await pg.click('#lbBody [data-act="lbGo"] >> text=Shoulder, phase plan');
    await pg.click('[data-act="lbREdit"]');
    await pg.waitForSelector('#lbBuild');
    await pg.fill('.lb-name', 'Shoulder, my plan');
    await pg.click('#lbEdSave');
    await pg.waitForSelector('#lbAssign');
    assert.match(await pg.innerText('#main'), /Shoulder, my plan/);
    await pg.click('#lbAssign');
    await pg.waitForSelector('#lbGiveB');
    assert.match(await pg.innerText('#lbGiveB'), /replaces the rehab plan/);
    await pg.click('[data-act="lbGiveOne"] >> nth=0');
    await pg.click('#lbGiveGo');
    await pg.waitForSelector('#lbAssign');
    await pg.click('[data-act="lbPv"][data-v="who"]');
    assert.match(await pg.innerText('#lbWho'), /1 client on it/);
  });

  await step("copied from one of Ember's: opens with its phases, saved at once as the coach's own", async () => {
    await rehabShelf(pg);
    await pg.click('#lbNewRehab');
    await pg.click('#lbRhCopy');
    await pg.waitForSelector('#lbRhList');
    await pg.click('#lbRhList [data-act="lbRDup"] >> nth=0');
    await pg.waitForSelector('#lbBuild');
    assert.ok((await pg.locator('#lbBuild .lb-bday').count()) >= 2, 'the phases came across');
    await pg.click('#lbEdSave');
    await pg.waitForSelector('#lbAssign');
    assert.equal(await pg.locator('[data-act="lbREdit"]').count(), 1, 'the copy is the coach’s own');
  });

  await step("one of Ember's says Copy to mine and cannot be edited or deleted", async () => {
    await rehabShelf(pg);
    await pg.click('#lbBody [data-act="lbGo"] >> text=Calf and Achilles');
    await pg.waitForSelector('#lbAssign');
    assert.match(await pg.innerText('[data-act="lbRDup"]'), /Copy to mine/);
    assert.equal(await pg.locator('[data-act="lbREdit"], #lbRDel').count(), 0);
  });

  await step(
    "from a physio's sheet: laid out as written, marked to check, the unknown exercise kept by name",
    async () => {
      await rehabShelf(pg);
      await pg.click('#lbNewRehab');
      await pg.click('#lbRhSheet');
      await pg.waitForSelector('#rcText');
      assert.match(await top(pg), /exactly as written/);
      await pg.fill('#rcText', 'Stage 1: glute bridge 3x12, towel heel slides 2x15 slow. Stage 2: clamshell 3x15.');
      await pg.click('[data-act="rcGo"]');
      // the first use of Ember AI asks first, as everywhere
      await pg.click('[data-act="aiYes"]');
      await pg.waitForSelector('#lbBuild');
      const t = await pg.innerText('#lbBuild');
      assert.match(t, /Read from the sheet/);
      assert.match(t, /check every exercise/i);
      assert.match(t, /Towel heel slides/);
      const sent = await pg.evaluate(() => (window.__rhPrompts || []).join('\n'));
      assert.match(sent, /towel heel slides/);
      await shot(pg, '1440-rehab-read');
      await pg.click('#lbEdSave');
      await pg.waitForSelector('#lbAssign');
      assert.match(await pg.innerText('#main'), /Left knee, from Dr Byrne/);
    },
  );

  await step('a rehab plan of the coach’s own is deleted with a second tap', async () => {
    await pg.click('[data-act="lbPv"][data-v="who"]');
    await pg.click('#lbRDel');
    assert.match(await pg.innerText('#lbRDel'), /Tap again/);
    await pg.click('#lbRDel');
    await pg.waitForSelector('#lbNewRehab');
    assert.doesNotMatch(await pg.innerText('#lbBody'), /Left knee, from Dr Byrne/);
  });

  await step('the New menu offers a rehab plan', async () => {
    await toLibrary(pg);
    await pg.click('[data-act="lbShelf"][data-s=""]');
    await pg.click('#lbNewB, [data-act="lbNew"] >> nth=0');
    assert.match(await top(pg), /A rehab plan/);
    await pg.click('.sheet >> nth=-1 >> [data-act="close"]');
  });
  await pg.context().close();

  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
    [1280, 'dark'],
  ]) {
    const ph = await coach(w, w < 700 ? 844 : 900, scheme);
    await step(`at ${w} wide, ${scheme}: the shelf, the New sheet and the builder fit`, async () => {
      await rehabShelf(ph);
      assert.ok(await fits(ph), 'shelf');
      await shot(ph, `${w}-${scheme}-rehab-shelf`);
      await ph.click('#lbNewRehab');
      await shot(ph, `${w}-${scheme}-rehab-new`, false);
      await ph.click('#lbRhHand');
      await ph.waitForSelector('#lbBuild');
      assert.ok(await fits(ph), 'builder');
      await shot(ph, `${w}-${scheme}-rehab-builder`);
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
