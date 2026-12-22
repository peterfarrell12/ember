// The first run in a real browser: the health information screen with a date of birth, the targets sheet
// with its floors, one thing logged straight away, "Day 1", the reminder time, Ember AI asked at first use,
// and the training set-up. Ember AI is scripted (prototype/test/mock.js).
//   node web/test/browser/onboarding.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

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

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/** A new person on a new device. `phone` makes the page believe it is inside the phone app. */
const open = async ({ width = 390, phone = false, ai = false, health = false } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    permissions: phone ? ['notifications'] : [],
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  if (ai) await ctx.addInitScript({ path: proto + 'mock.js' });
  if (health)
    await ctx.addInitScript(() => {
      // a stand-in for an iPhone's Apple Health: it notes what Ember asks leave for, and has today's steps
      const log = (window.__hk = { asks: [] });
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      window.EMBER_HEALTH_STUB = {
        isAvailable: async () => ({ available: true, platform: 'ios' }),
        requestAuthorization: async o => (log.asks.push(o), { writeAuthorized: o.write || [] }),
        queryAggregated: async o => ({
          samples: o.dataType === 'steps' ? [{ startDate: midnight.toISOString(), value: 4321 }] : [],
        }),
        readSamples: async () => ({ samples: [] }),
        queryWorkouts: async () => ({ workouts: [] }),
        saveSample: async () => {},
      };
    });
  if (phone)
    await ctx.addInitScript(() => {
      // the Capacitor runtime sets isNativePlatform itself when it loads, so the stub holds on to its answer;
      // the plugins then run their browser versions (notifications are allowed for this page)
      const cap = {};
      Object.defineProperty(cap, 'isNativePlatform', { get: () => () => true, set() {}, enumerable: true });
      window.Capacitor = cap;
    });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  return pg;
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const born = async (pg, d, m, y) => {
  await pg.fill('#hcD', d);
  await pg.fill('#hcM', m);
  await pg.fill('#hcY', y);
  await pg.click('#hcGo');
};
const details = async (pg, { sex = 'Female', cm = '168', kg = '74' } = {}) => {
  await pg.waitForSelector('#tgBody');
  await pg.click(`#tgBody button:has-text("${sex}")`);
  await pg.fill('[data-k="cm"]', cm);
  await pg.fill('[data-k="kg"]', kg);
};
const stored = (pg, key) => pg.evaluate(k => JSON.parse(localStorage.getItem('ember:' + k) || 'null'), key);
/** Tap through the Day 1 cards until the sheet that says `re` is up; false if it never comes. */
const sheetAfterDayOne = async (p, re) => {
  for (let i = 0; i < 12; i++) {
    if (re.test(await p.innerText('#sheets'))) return true;
    const next = await p.$('.cele [data-act="celeNext"]');
    if (next) await next.click();
    else await p.evaluate(() => document.querySelector('#sheets .scrim:last-child [data-act="close"]')?.click());
    await p.waitForTimeout(400);
  }
  return false;
};
const firstLogDone = async p => {
  await born(p, '03', '03', '1990');
  await details(p);
  await p.click('[data-act="saveTargets"]');
  await logFirstFood(p);
  await p.waitForSelector('.cele');
};
const logFirstFood = async pg => {
  await pg.waitForSelector('#addBody');
  await pg.fill('#q', 'porridge');
  await pg.waitForSelector('.qadd[data-act="quickPick"]');
  await pg.click('.qadd[data-act="quickPick"]');
};

try {
  const pg = await open();

  await step('health information has its own screen before any question, with nothing ticked for you', async () => {
    const t = await text(pg, '#hcCard');
    assert.match(t, /Your health information/);
    assert.match(t, /kept in the EU/);
    assert.match(t, /Date of birth/);
    assert.match(t, /aged 18 and over/);
    assert.equal(await pg.$('#hcCard input[type="checkbox"]'), null);
    assert.equal(await pg.$('#tgBody'), null, 'the targets sheet waits');
    assert.equal(await pg.isVisible('#tabbar'), false, 'no tab bar yet');
  });

  await step('a date that is not a date is asked for again', async () => {
    await born(pg, '31', '02', '1990');
    assert.match(await text(pg, '#hcMsg'), /date of birth as day, month and year/);
    assert.equal(await pg.$('#tgBody'), null);
  });

  await step('agreeing with a real date opens the targets sheet with the goal first and no age box', async () => {
    await born(pg, '03', '03', '1990');
    await pg.waitForSelector('#tgBody');
    const t = await text(pg, '#tgBody');
    assert.ok(t.indexOf('Goal') < t.indexOf('Sex'), 'goal comes before the details');
    assert.equal(await pg.$('[data-k="age"]'), null, 'age comes from the date of birth');
    assert.match(t, /from your date of birth/);
    const c = await stored(pg, 'meta:consent');
    assert.equal(c.health, true);
    assert.equal(c.ai, undefined, 'Ember AI has not been asked yet');
    assert.ok(!c.mkt, 'no marketing by default');
  });

  await step('the worked-out targets are labelled Estimate and promise no date', async () => {
    await details(pg);
    await pg.waitForFunction(() => /Estimate/.test(document.querySelector('#tgBody').innerText));
    const t = await text(pg, '#tgBody');
    assert.doesNotMatch(t, /Worked out for you/);
    assert.match(t, /Results vary from person to person/);
    assert.doesNotMatch(t, /\b(by|around) \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/);
  });

  await step('saving goes straight to logging one thing, not to a celebration', async () => {
    await pg.click('[data-act="saveTargets"]');
    await pg.waitForSelector('#addBody');
    assert.equal(await pg.$('.cele'), null);
    assert.match(await text(pg, '#sheets .scrim:last-child'), /What have you eaten today\?/);
    assert.match(await text(pg, '#obIntro'), /One thing is enough/);
    assert.match(await text(pg, '#obLinks'), /Bring your history.*Set up your programme.*Nothing yet today/);
    assert.equal((await stored(pg, 'meta:onboarding')).step, 'targets');
  });

  await step('the first food brings "Day 1"', async () => {
    await logFirstFood(pg);
    await pg.waitForSelector('.cele');
    const t = await text(pg, '.cele');
    assert.match(t, /Day 1/);
    assert.match(t, /first food is in/);
    const o = await stored(pg, 'meta:onboarding');
    assert.equal(o.first, 'food');
    assert.equal(o.step, 'reminder', 'in a browser there is no reminder to ask about');
  });

  await step('Today then points at the next meal, and no reminder sheet opens in a browser', async () => {
    while (await pg.$('.cele [data-act="celeNext"]')) {
      await pg.click('.cele [data-act="celeNext"]');
      await pg.waitForTimeout(350);
    }
    await pg.evaluate(() => document.querySelectorAll('#sheets .sheet [data-act="close"]')[0]?.click());
    await pg.waitForTimeout(500);
    assert.doesNotMatch(await text(pg, '#sheets'), /A nudge if you forget/);
    assert.match(await text(pg, '#main'), /Next: add your next meal/);
  });

  await step('Settings, Privacy and data has Ember AI and emails, both off until chosen', async () => {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="stOpen"]');
    await pg.click('[data-act="stGo"][data-sec="priv"]');
    await pg.waitForSelector('#st-priv');
    const t = await text(pg, '#st-priv');
    assert.match(t, /Ember AI/);
    assert.match(t, /Emails about Ember/);
    const sw = k => `#st-priv [data-act="stConsent"][data-k="${k}"]`;
    assert.equal(await pg.getAttribute(sw('aiToggle'), 'aria-checked'), 'false');
    assert.equal(await pg.getAttribute(sw('mktToggle'), 'aria-checked'), 'false');
    await pg.click(sw('mktToggle'));
    await pg.waitForFunction(s => document.querySelector(s)?.getAttribute('aria-checked') === 'true', sw('mktToggle'));
    assert.equal((await stored(pg, 'meta:consent')).mkt, true);
  });
  await pg.context().close();

  await step('someone under 18 is stopped kindly and their date of birth is not kept', async () => {
    const p = await open();
    const y = String(new Date().getFullYear() - 16);
    await born(p, '01', '01', y);
    await p.waitForFunction(() => /aged 18 and over/.test(document.querySelector('#main h2')?.textContent || ''));
    assert.match(await text(p, '#main'), /date of birth has not been kept/);
    assert.equal(await stored(p, 'meta:consent'), null);
    await p.reload();
    await p.waitForSelector('.gate-card');
    assert.equal(await p.$('#hcGo'), null, 'still stopped after a reload');
    assert.equal(await p.$('#tgBody'), null);
    await p.context().close();
  });

  await step('a typed calorie target under the floor is not accepted', async () => {
    const p = await open();
    await born(p, '03', '03', '1990');
    await details(p);
    await p.click('[data-act="tgOpen5"]');
    await p.waitForSelector('#tgK');
    await p.fill('#tgK', '900');
    await p.click('[data-act="saveTargets"]');
    await p.waitForTimeout(600);
    assert.equal(await p.$('#addBody'), null, 'not saved');
    assert.match(await text(p, 'body'), /1,?200/);
    await p.context().close();
  });

  await step('at a low body mass index, losing weight is not offered', async () => {
    const p = await open();
    await born(p, '03', '03', '1990');
    await details(p, { cm: '175', kg: '52' });
    await p.waitForTimeout(400);
    const t = await text(p, '#tgBody');
    assert.match(t, /does not set a weight-loss target/);
    assert.match(t, /holds your weight steady/);
    await p.click('[data-act="saveTargets"]');
    await p.waitForSelector('#addBody');
    assert.equal((await stored(p, 'profile')).goal, 'keep');
    await p.context().close();
  });

  await step('in the phone app, the reminder time is asked after Day 1 and saved', async () => {
    const p = await open({ phone: true });
    await born(p, '03', '03', '1990');
    await details(p);
    await p.click('[data-act="saveTargets"]');
    await logFirstFood(p);
    await p.waitForSelector('.cele');
    for (let i = 0; i < 12; i++) {
      if (/A nudge if you forget/.test(await p.innerText('#sheets'))) break;
      const next = await p.$('.cele [data-act="celeNext"]');
      if (next) await next.click();
      else await p.evaluate(() => document.querySelector('#sheets .scrim:last-child [data-act="close"]')?.click());
      await p.waitForTimeout(400);
    }
    assert.match(await text(p, '#sheets'), /A nudge if you forget/);
    await p.click('[data-seg="obRem"] button[data-val="21:00"]');
    await p.click('[data-act="obRemGo"]');
    await p.waitForFunction(() => !/A nudge if you forget/.test(document.querySelector('#sheets').innerText));
    assert.equal((await stored(p, 'meta:onboarding')).step, 'reminder');
    const prof = await stored(p, 'profile');
    if (prof && prof.rem) assert.equal(prof.rem.log.time, '21:00');
    await p.context().close();
  });

  await step(
    'on an iPhone, Apple Health is offered once the first thing is logged, with nothing ticked, and "Not now" is the end of it',
    async () => {
      const p = await open({ health: true });
      assert.doesNotMatch(await text(p, 'body'), /Apple Health/, 'not before the first log');
      await firstLogDone(p);
      assert.ok(await sheetAfterDayOne(p, /Connect your devices/), 'the offer follows Day 1');
      const t = await text(p, '#sheets');
      assert.match(t, /steps, sleep, workouts and heart rate come into Ember on their own\. What do you wear\?/);
      // what a watch needs in its own app is said before anything is connected
      await p.click('#obWear [data-id="garmin"]');
      assert.match(
        await text(p, '#obWearOut'),
        /In the Garmin Connect app, switch on Apple Health under Connected Apps\. \| Then connect Apple Health below\./,
      );
      assert.equal(
        await p.locator('#obWear [data-id="samsung"]').count(),
        0,
        'a Galaxy Watch is not offered on an iPhone',
      );
      assert.equal((await stored(p, 'profile')).wear, 'garmin');
      assert.match(t, /Your phone asks what Ember may read/);
      assert.match(t, /Other devices and apps/);
      assert.equal(await p.getAttribute('#obHkW', 'aria-pressed'), 'false', 'saving back is not ticked for them');
      if (process.env.SHOTS)
        for (const [width, colorScheme] of [
          [320, 'dark'],
          [390, 'light'],
        ]) {
          await p.setViewportSize({ width, height: 760 });
          await p.emulateMedia({ colorScheme });
          await p.waitForTimeout(300);
          await p.screenshot({ path: `${process.env.SHOTS}/ob-health-${width}-${colorScheme}.png` });
        }
      await p.click('[data-act="obHkNo"]');
      await p.waitForFunction(() => !document.querySelector('.sheet'));
      assert.deepEqual(await p.evaluate(() => window.__hk.asks), [], 'the phone was never asked');
      assert.equal((await stored(p, 'meta:onboarding')).hk, 'off');
      assert.equal((await stored(p, 'meta:onboarding')).step, 'reminder', 'the step reached is as before');
      assert.doesNotMatch(await text(p, '#main'), /Apple Health/, 'Today does not ask a second time');
      // nor after closing and opening the app again
      await p.reload();
      await p.waitForSelector('#fvTargets');
      await p.waitForTimeout(600);
      assert.doesNotMatch(await text(p, 'body'), /Fill in your day from Apple Health/);
      await p.context().close();
    },
  );

  await step('connecting there asks the phone only to read, and the day fills in', async () => {
    const p = await open({ health: true });
    await firstLogDone(p);
    assert.ok(await sheetAfterDayOne(p, /Connect your devices/));
    await p.click('#obWear [data-id="oura"]');
    assert.match(await text(p, '#obWearOut'), /In the Oura app.*Apple Health.*Then connect Apple Health below\./);
    assert.equal(await p.getAttribute('#obWear [data-id="oura"]', 'aria-pressed'), 'true');
    await p.click('[data-act="obHkGo"]');
    await p.waitForFunction(() => !document.querySelector('.sheet'));
    const asks = await p.evaluate(() => window.__hk.asks);
    assert.equal(asks.length, 1);
    assert.deepEqual(asks[0].write, [], 'nothing to save was asked for');
    assert.ok(asks[0].read.includes('steps') && asks[0].read.includes('workouts'));
    await p.waitForFunction(() => /4,321/.test(document.querySelector('#main').innerText));
    const prof = await stored(p, 'profile');
    assert.equal(prof.hk.on, true);
    assert.equal(prof.hk.write, false);
    assert.equal((await stored(p, 'meta:onboarding')).hk, 'on');
    assert.doesNotMatch(await text(p, '#main'), /Fill in your day from Apple Health/);
    await p.context().close();
  });

  await step('ticking the box asks to save as well; "Other devices and apps" opens the connections', async () => {
    const p = await open({ health: true });
    await firstLogDone(p);
    assert.ok(await sheetAfterDayOne(p, /Connect your devices/));
    await p.click('#obHkW');
    await p.click('[data-act="obHkGo"]');
    await p.waitForFunction(() => !document.querySelector('.sheet'));
    const asks = await p.evaluate(() => window.__hk.asks);
    assert.deepEqual(asks[0].write, ['dietaryEnergyConsumed', 'dietaryWater', 'weight']);
    assert.equal((await stored(p, 'profile')).hk.write, true);
    await p.context().close();

    const q = await open({ health: true });
    await firstLogDone(q);
    assert.ok(await sheetAfterDayOne(q, /Connect your devices/));
    await q.click('[data-act="obHkMore"]');
    await q.waitForSelector('[data-act="hkConnect"]');
    assert.equal((await stored(q, 'meta:onboarding')).hk, 'more');
    assert.deepEqual(await q.evaluate(() => window.__hk.asks), []);
    await q.context().close();
  });

  await step('in the phone app the reminder is asked first, then Apple Health, one at a time', async () => {
    const p = await open({ phone: true, health: true });
    await firstLogDone(p);
    assert.ok(await sheetAfterDayOne(p, /A nudge if you forget/));
    assert.doesNotMatch(await text(p, '#sheets'), /Apple Health/);
    await p.click('[data-act="obRemNo"]');
    await p.waitForFunction(() => /Connect your devices/.test(document.querySelector('#sheets').innerText));
    assert.equal(await p.locator('.sheet').count(), 1);
    await p.click('[data-act="obHkNo"]');
    await p.waitForFunction(() => !document.querySelector('.sheet'));
    const rec = await stored(p, 'meta:onboarding');
    assert.deepEqual([rec.step, rec.rem, rec.hk], ['reminder', 'off', 'off']);
    await p.context().close();
  });

  await step('with no Apple Health (the website, Android) the first run ends as it did', async () => {
    const p = await open();
    await firstLogDone(p);
    assert.equal(await sheetAfterDayOne(p, /Apple Health/), false);
    assert.equal((await stored(p, 'meta:onboarding')).hk, undefined);
    await p.context().close();
  });

  await step(
    'Today has fibre against the guideline for adults, and the Add sheet has alcohol by the pint',
    async () => {
      const p = await open();
      await firstLogDone(p);
      assert.equal(await sheetAfterDayOne(p, /never shown/), false);
      await p.waitForSelector('#fvTargets');
      // beside the macros in the calories card, and said to a screen reader with where the figure comes from
      assert.match(await text(p, '#fvNutrition'), /Fibre \| [\d.]+ \| \/ 30 g|Fibre \| [\d.]+ \/ 30 g/);
      assert.match(
        await p.getAttribute('#fvNutrition', 'aria-label'),
        /fibre [\d.]+ of 30 g, the guideline for adults/,
      );
      await p.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
      await p.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
      // Alcohol is a shortcut on the Add sheet: the food tables' own figures, a pint one tap away
      await p.waitForSelector('#addCuts [data-act="addCut"][data-k="alc"]');
      await p.click('#addCuts [data-k="alc"]');
      await p.waitForSelector('#cutList .frow');
      assert.match(await text(p, '#cutGrps'), /Beer and cider \| Wine \| Spirits \| Alcohol-free/);
      const found = await text(p, '#cutList');
      assert.match(found, /Stout[\s\S]*1 pint · 568 ml/, 'offered by the pint');
      assert.match(found, /Lager, standard[\s\S]*Cider, dry/);
      await p.context().close();
    },
  );

  await step('Ember AI asks the first time it is used, and "Not now" sends nothing', async () => {
    const p = await open({ ai: true });
    await born(p, '03', '03', '1990');
    await details(p);
    await p.click('[data-act="saveTargets"]');
    await p.waitForSelector('#addBody');
    const prompts = [];
    p.on('console', m => m.text().startsWith('EMBER_PROMPT') && prompts.push(m.text()));
    await p.fill('#q', '2 eggs and toast');
    await p.waitForSelector('[data-act="sayQ"]');
    await p.click('[data-act="sayQ"]');
    await p.waitForFunction(() => /Use Ember AI\?/.test(document.querySelector('#sheets').innerText));
    const t = await text(p, '#sheets .scrim:last-child');
    assert.match(t, /outside AI service in the United States/);
    assert.doesNotMatch(t, /Claude|Anthropic/);
    await p.click('#sheets .scrim:last-child button:has-text("Not now")');
    await p.waitForTimeout(600);
    assert.equal(prompts.length, 0, 'nothing was sent');
    await p.click('[data-act="sayGo"]');
    await p.waitForFunction(() => /Use Ember AI\?/.test(document.querySelector('#sheets').innerText));
    await p.click('[data-act="aiYes"]');
    await p.waitForFunction(() => !/Use Ember AI\?/.test(document.querySelector('#sheets').innerText));
    await p.waitForTimeout(800);
    assert.ok(prompts.length > 0, 'allowed, so the request went');
    await p.context().close();
  });

  await step('Train starts with three questions and shows the programme that fits first', async () => {
    const p = await open();
    await born(p, '03', '03', '1990');
    await details(p);
    await p.click('[data-act="saveTargets"]');
    await p.waitForSelector('#obLinks');
    await p.click('[data-act="obTrain"]');
    await p.waitForFunction(() => /Find your programme/.test(document.querySelector('#sheets').innerText));
    await p.click('[data-seg="tsGoal"] button[data-val="hyrox"]');
    await p.click('[data-seg="tsDays"] button[data-val="4"]');
    await p.click('[data-act="trainSetupGo"]');
    await p.waitForFunction(() => /Best fit/.test(document.querySelector('#sheets').innerText));
    // the best fit is laid out there, with Start on it, and nothing else listed needs kit they did not say they have
    assert.match(await text(p, '#tsRes h2'), /Hybrid race/i);
    assert.ok((await p.locator('#tsRes .card .entry').count()) > 4, 'its sessions are on the screen');
    assert.ok((await p.locator('#tsRes .list .res').count()) <= 2);
    assert.match(await text(p, '#sheets .scrim:last-child .sheet-f'), /Start this programme/);
    await p.context().close();
  });

  await step(
    'the link for coaches skips their own targets and opens the coach view; Today offers targets later',
    async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.addInitScript(() => {
        localStorage.setItem('ember:device-only', '1');
        localStorage.setItem('ember:guided', '1');
      });
      const p = await ctx.newPage();
      p.on('pageerror', e => errs.push(String(e)));
      await p.goto(APP.replace('#today', '#coach-start'));
      // a coach agrees to the coach terms, not the everyday health screen, then the coach's first run opens
      await p.waitForSelector('#csAcct');
      await p.fill('#hcD', '03');
      await p.fill('#hcM', '03');
      await p.fill('#hcY', '1990');
      await p.click('#csTerms');
      await p.click('#csAcctGo');
      await p.waitForSelector('#csRun');
      await p.click('[data-act="coachSetupLater"]');
      await p.waitForFunction(() => /Command/.test(document.querySelector('nav.tabs').innerText));
      assert.equal(await p.$('#tgBody'), null, 'no targets sheet for a coach');
      assert.match(await text(p, '#main'), /Sample/, 'the demo clients are marked');
      assert.equal((await stored(p, 'profile')).tgSkip, true);
      await p.click('[data-act="modeBack"]');
      // their own diary asks about their health information first
      await p.waitForSelector('#hcCard');
      await born(p, '03', '03', '1990');
      await p.waitForSelector('#fvTargets');
      assert.match(await text(p, '#main'), /Set your own targets/);
      await p.click('.next [data-act="openTargets"]');
      await details(p, { sex: 'Male', cm: '180', kg: '80' });
      await p.click('[data-act="saveTargets"]');
      await p.waitForFunction(() => !document.querySelector('#tgBody'));
      assert.equal((await stored(p, 'profile')).tgSkip, false);
      assert.doesNotMatch(await text(p, '#main'), /Set your own targets/);
      await ctx.close();
    },
  );

  await step('nothing is wider than the screen at 320 px', async () => {
    const p = await open({ width: 320 });
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok((await wide()) <= 0, 'health information');
    await born(p, '03', '03', '1990');
    await details(p);
    assert.ok((await wide()) <= 0, 'targets');
    await p.click('[data-act="saveTargets"]');
    await p.waitForSelector('#obLinks');
    assert.ok((await wide()) <= 0, 'first log');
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
