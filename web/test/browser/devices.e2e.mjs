// Apps and devices in a real browser: the page under More in a browser, on an iPhone and on an Android phone
// (stand-ins for the phone's health store, EMBER_HEALTH_STUB, and for Ember's own food plugin,
// __emberFoodHealth); food another app saved coming into the diary, a second sync adding nothing twice, a
// change following, a removed row staying removed; and the layout at 390 and 320.
//   node web/test/browser/devices.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const server = spawn('python3', ['-m', 'http.server', '8823'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8823/index.html#today';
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
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/** Someone with a month in their diary, past the first run. `phone` is '', 'ios' or 'android'. */
const open = async ({ width = 390, phone = '', dark = false } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    colorScheme: dark ? 'dark' : 'light',
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  if (phone)
    await ctx.addInitScript(kind => {
      const at = (n, h, m = 0) => {
        const d = new Date();
        d.setDate(d.getDate() - n);
        d.setHours(h, m, 0, 0);
        return d.toISOString();
      };
      const log = (window.__hf = { asks: 0, reads: 0, lunch: 650 });
      window.EMBER_HEALTH_STUB = {
        android: kind === 'android',
        isAvailable: async () => ({ available: true, platform: kind }),
        requestAuthorization: async o => {
          if ((o.read || []).includes('dietaryEnergyConsumed')) log.asks++;
          return { readAuthorized: o.read, writeAuthorized: [] };
        },
        queryAggregated: async () => ({ samples: [] }),
        queryWorkouts: async () => ({ workouts: [] }),
        // Health Connect, through the health plugin: calories and protein, by the app's package name
        readSamples: async o => {
          const from = 'com.cronometer.android';
          if (o.dataType === 'dietaryEnergyConsumed') {
            log.reads++;
            return { samples: [{ startDate: at(0, 8), value: 380, sourceId: from, sourceName: from }] };
          }
          if (o.dataType === 'dietaryProtein')
            return { samples: [{ startDate: at(0, 8), value: 28, sourceId: from, sourceName: from }] };
          return { samples: [] };
        },
      };
      // Apple Health, through Ember's own plugin: all four figures, the app's own name, a food's name
      if (kind === 'ios')
        window.__emberFoodHealth = {
          available: async () => ({ ok: true }),
          request: async () => {
            log.asks++;
            return { asked: true };
          },
          read: async () => {
            log.reads++;
            const mfp = { src: 'MyFitnessPal', bid: 'com.myfitnesspal.mfp' },
              cro = { src: 'Cronometer', bid: 'com.cronometer.cronometer' };
            return {
              samples: [
                { ...mfp, start: at(0, 8), kind: 'k', v: 412 },
                { ...mfp, start: at(0, 8), kind: 'p', v: 31 },
                { ...mfp, start: at(0, 8), kind: 'c', v: 40 },
                { ...mfp, start: at(0, 8), kind: 'f', v: 12 },
                { ...mfp, start: at(0, 13), kind: 'k', v: log.lunch },
                { ...cro, start: at(1, 19), kind: 'k', v: 300, name: 'Salmon fillet' },
                { ...cro, start: at(1, 19), kind: 'p', v: 30, name: 'Salmon fillet' },
                // what Ember itself saved is never read back
                { src: 'Ember', bid: 'ie.ember.app', start: at(1, 12), kind: 'k', v: 2100 },
              ],
            };
          },
        };
    }, phone);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab="you"]');
  return pg;
};
/* the first thing saved to a day can earn a badge, shown over the screen: put it away */
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1500 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
const toPage = async pg => {
  // a toast with Undo can lie over the tab bar for a moment
  await pg.locator('.tabs [data-tab="you"]').dispatchEvent('click');
  await pg.click('#moMain [data-act="openConnections"]');
  await pg.waitForSelector('#nvDevices');
};
const noSideScroll = async (pg, what) =>
  assert.ok(
    await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    what + ' does not scroll sideways',
  );
try {
  /* ---------- in a browser ---------- */
  const web1 = await open();
  await step('More has Apps and devices, and it opens a page with a way back', async () => {
    await toPage(web1);
    const main = await text(web1, '#main');
    assert.match(
      main,
      /Apps and devices \| Connect once\. Steps, sleep, workouts, heart rate and food come in on their own\./,
    );
    assert.match(main, /Watches and health apps/);
    assert.match(main, /Food trackers/);
    assert.match(main, /Files/);
    assert.equal(await web1.locator('nav.tabs [data-tab="you"][aria-current="page"]').count(), 1);
    for (const id of [
      'hk',
      'garmin',
      'fitbit',
      'oura',
      'samsung',
      'huawei',
      'mfp',
      'cronometer',
      'macrofactor',
      'nutracheck',
    ])
      assert.equal(await web1.locator('#dv-' + id).count(), 1, id);
    await noSideScroll(web1, 'the page at 390');
  });
  await step(
    'in a browser a watch says what it needs on each phone, and nothing offers a connection that cannot be made',
    async () => {
      assert.match(await text(web1, '#dv-hk'), /Apple Health and Health Connect.*In the phone app/);
      await web1.click('#dv-garmin .dv-row');
      const g = await text(web1, '#dv-garmin');
      assert.match(g, /On an iPhone\. In the Garmin Connect app, switch on Apple Health under Connected Apps\./);
      assert.match(
        g,
        /On an Android phone\. In the Garmin Connect app, switch on Health Connect under Connected Apps\./,
      );
      assert.match(g, /Then connect it in the Ember app on that phone/);
      assert.match(g, /From a file\./);
      await web1.click('#dv-fitbit .dv-row');
      assert.equal(await web1.locator('#dv-garmin .dv-in').count(), 0, 'one row open at a time');
      assert.match(await text(web1, '#dv-fitbit'), /Google Health app.*Heart rate variability does not come across/);
      assert.match(await text(web1, '#hfCard'), /Ember app on your phone/);
      assert.equal(await web1.locator('#hfGo').count(), 0);
      await web1.click('#dv-nutracheck .dv-row');
      assert.match(
        await text(web1, '#dv-nutracheck'),
        /tap More, then Apple Health.*does not save food to Health Connect/,
      );
      await web1.click('#nvDevices [data-act="tab"]');
      await web1.waitForSelector('#moMe');
    },
  );
  await step('Settings names the section Apps and devices and its rows open the page', async () => {
    await web1.click('#moMain [data-act="stOpen"]');
    await web1.waitForSelector('[data-act="openConnections"], [data-sec="conn"], #main');
    assert.match(await text(web1, '#main'), /Apps and devices/);
  });

  /* ---------- on an iPhone ---------- */
  const ios = await open({ phone: 'ios' });
  await step('on an iPhone the page offers Apple Health and each watch names Apple Health only', async () => {
    await toPage(ios);
    assert.match(await text(ios, '#dv-hk'), /Apple Health.*Connect/);
    assert.equal(await ios.locator('#dv-hk #hkGo').count(), 1, 'it opens on the health store, not yet connected');
    await ios.click('#dv-oura .dv-row');
    const o = await text(ios, '#dv-oura');
    assert.match(o, /under Data sharing tap Apple Health/);
    assert.doesNotMatch(o, /Health Connect|Android/);
    assert.match(o, /Then connect Apple Health in Ember/);
    assert.match(await text(ios, '#dv-samsung'), /Android phones/);
  });
  await step(
    'Food from another app: the phone is asked, and each thing the app saved is a row with its figures',
    async () => {
      assert.match(await text(ios, '#hfCard'), /Read food from Apple Health/);
      assert.doesNotMatch(await text(ios, '#hfCard'), /calories and protein, not/);
      await ios.click('#hfGo');
      await ios.waitForSelector('#hfCard .pill.good');
      assert.equal(await ios.evaluate(() => window.__hf.asks), 1);
      assert.match(
        await text(ios, '#hfCard'),
        /Your diary holds 3 rows from (MyFitnessPal, Cronometer|Cronometer, MyFitnessPal) for the last 7 days/,
      );
      assert.match(await text(ios, '#dv-mfp'), /Coming in/);
      await ios.locator('.tabs [data-tab="nutrition"]').dispatchEvent('click');
      const main = await text(ios, '#main');
      assert.match(main, /MyFitnessPal, breakfast/);
      assert.match(main, /MyFitnessPal, lunch/);
      assert.match(main, /Other app/i);
      assert.doesNotMatch(main, /2,?100 kcal.*Ember/);
    },
  );
  await step('a row opens to the other app’s figures, which are not changed in Ember', async () => {
    await ios.locator('[data-act="editEntry"]', { hasText: 'MyFitnessPal, breakfast' }).first().click();
    await ios.waitForSelector('#eeHf');
    const sh = await text(ios, '.sheet');
    assert.match(sh, /These are MyFitnessPal’s figures, shown as it saved them/);
    assert.match(sh, /412/);
    assert.match(sh, /Protein \| 31 g/);
    assert.equal(await ios.locator('#eeK').count(), 0);
    await ios.keyboard.press('Escape');
    await ios.waitForSelector('.sheet', { state: 'detached' });
  });
  await step('a second sync adds nothing twice, and a change made in the other app follows', async () => {
    const count = async () => await ios.locator('[data-act="editEntry"]', { hasText: 'MyFitnessPal,' }).count();
    const before = await count();
    await ios.evaluate(() => (window.__hf.lunch = 700));
    await toPage(ios);
    await ios.click('#hfGo');
    await ios.waitForFunction(() => window.__hf.reads >= 2);
    await ios.waitForSelector('#hfGo:not([disabled])');
    await ios.locator('.tabs [data-tab="nutrition"]').dispatchEvent('click');
    assert.equal(await count(), before);
    assert.match(await text(ios, '#main'), /MyFitnessPal, lunch \| [^|]* \| MyFitnessPal · Calories only \| 700/);
  });
  await step('a row the person removes stays out after the next sync', async () => {
    await ios.locator('[data-act="editEntry"]', { hasText: 'MyFitnessPal, lunch' }).first().click();
    await ios.waitForSelector('#eeHf');
    await ios.click('.sheet [data-act="delEntry"]');
    await ios.waitForSelector('.sheet', { state: 'detached' });
    await award(ios);
    await toPage(ios);
    await ios.click('#hfGo');
    await ios.waitForFunction(() => window.__hf.reads >= 3);
    await ios.waitForSelector('#hfGo:not([disabled])');
    await ios.locator('.tabs [data-tab="nutrition"]').dispatchEvent('click');
    const main = await text(ios, '#main');
    assert.doesNotMatch(main, /MyFitnessPal, lunch/);
    assert.match(main, /MyFitnessPal, breakfast/);
  });
  await step('stopping leaves what came in, and says so', async () => {
    await toPage(ios);
    await ios.click('[data-act="hfOff"]');
    assert.match(await text(ios, '#hfCard'), /Read food from Apple Health/);
    await ios.locator('.tabs [data-tab="nutrition"]').dispatchEvent('click');
    assert.match(await text(ios, '#main'), /MyFitnessPal, breakfast/);
  });

  /* ---------- on an Android phone ---------- */
  const an = await open({ phone: 'android' });
  await step(
    'on an Android phone it is Health Connect everywhere, and food comes with calories and protein only',
    async () => {
      await toPage(an);
      assert.match(await text(an, '#dv-hk'), /Health Connect/);
      assert.doesNotMatch((await text(an, '#dvWatches')) + (await text(an, '#dvFood')), /Apple Health/);
      await an.click('#dv-samsung .dv-row');
      assert.match(await text(an, '#dv-samsung'), /In Samsung Health, open Settings, then Health Connect/);
      assert.match(
        await text(an, '#hfCard'),
        /Health Connect gives Ember calories and protein, not carbohydrate or fat/,
      );
      await an.click('#hfGo');
      await an.waitForSelector('#hfCard .pill.good');
      assert.match(await text(an, '#hfCard'), /1 row from Cronometer/);
      await an.locator('.tabs [data-tab="nutrition"]').dispatchEvent('click');
      const main = await text(an, '#main');
      assert.match(main, /Cronometer, breakfast/);
      assert.match(main, /Calories and protein only/);
    },
  );

  /* ---------- narrow, and dark ---------- */
  const narrow = await open({ width: 320, phone: 'ios', dark: true });
  await step('at 320 in dark nothing runs off the side, with a row open', async () => {
    await toPage(narrow);
    await narrow.click('#dv-fitbit .dv-row');
    await noSideScroll(narrow, 'the page at 320');
    for (const sel of ['#dv-fitbit .dv-row', '#hfGo', '#dvFiles .btn']) {
      const b = await narrow.locator(sel).first().boundingBox();
      assert.ok(b && b.x >= 0 && b.x + b.width <= 321, sel + ' is inside the screen');
    }
  });
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:', [...new Set(errs)].slice(0, 5));
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`${results.length - failed} of ${results.length} passed`);
process.exit(failed || errs.length ? 1 : 0);
