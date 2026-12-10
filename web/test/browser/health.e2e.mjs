// Apple Health in a real browser, against a stand-in for the phone's Health data (EMBER_HEALTH_STUB):
// the offer on Today, connecting, what a sync brings into the diary, that a second sync adds nothing twice,
// and the rule for saving back: a finished day once, never the same day again, never a weigh-in that came
// from Apple Health in the first place. Then the same on an Android phone, through Health Connect: its own name
// everywhere, a workout's distance asked for, its HRV marked as RMSSD, and a phone that must install it first.
//   node web/test/browser/health.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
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
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const key = n => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/** A new person on a new device, set up, on Today. `health` gives the page a phone with Apple Health, or with
 * Health Connect when `android` is set; `hc` is what Health Connect says when it cannot be used. */
const open = async ({ health = true, android = false, hc = '' } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => localStorage.setItem('ember:device-only', '1'));
  if (health)
    await ctx.addInitScript(
      opt => {
        const at = (n, h, m = 0) => {
          const d = new Date();
          d.setDate(d.getDate() - n);
          d.setHours(h, m, 0, 0);
          return d.toISOString();
        };
        const log = (window.__hk = { asks: [], saved: [] });
        const daily = {
          steps: [
            { startDate: at(1, 0), value: 8432 },
            { startDate: at(0, 0), value: 2100 },
          ],
          calories: [{ startDate: at(1, 0), value: 512 }],
          restingHeartRate: [{ startDate: at(1, 0), value: 54 }],
          // asked for only across a workout's own minutes
          heartRate: [{ startDate: at(1, 18), value: 150, values: { average: 150.4, max: 176 } }],
        };
        const samples = {
          heartRateVariability: [{ startDate: at(1, 4), value: 66 }],
          sleep: [{ startDate: at(2, 23), endDate: at(1, 6, 30), sleepState: 'asleep', sourceId: 'watch' }],
          weight: [{ startDate: at(1, 7), value: 84.1, sourceId: 'com.withings.wiScaleNG' }],
        };
        window.EMBER_HEALTH_STUB = {
          android: opt.android,
          isAvailable: async () =>
            opt.android
              ? opt.hc
                ? { available: false, platform: 'android', reason: opt.hc }
                : { available: true, platform: 'android' }
              : { available: true, platform: 'ios' },
          openHealthConnectSettings: async () => void (log.settings = (log.settings || 0) + 1),
          requestAuthorization: async o => (log.asks.push(o), { writeAuthorized: o.write || [] }),
          queryAggregated: async o => ({ samples: daily[o.dataType] || [] }),
          readSamples: async o => ({ samples: samples[o.dataType] || [] }),
          queryWorkouts: async () => ({
            workouts: [
              {
                workoutType: 'running',
                duration: 1830,
                totalEnergyBurned: 402,
                totalDistance: 5210,
                startDate: at(1, 18),
                endDate: at(1, 18, 31),
                sourceName: opt.android ? 'com.garmin.android.apps.connectmobile' : 'Connect',
                sourceId: opt.android ? 'com.garmin.android.apps.connectmobile' : 'com.garmin.connect.mobile',
                platformId: 'HK-RUN-1',
              },
            ],
          }),
          saveSample: async o => void log.saved.push(o),
        };
      },
      { android, hc },
    );
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  await pg.waitForSelector('#tgBody');
  await pg.click('#tgBody button:has-text("Male")');
  for (const [k, v] of [
    ['age', '34'],
    ['cm', '183'],
    ['kg', '86'],
  ])
    await pg.fill(`#tgBody [data-k="${k}"]`, v);
  await pg.click('[data-act="saveTargets"]');
  await clear(pg);
  return pg;
};
const clear = async pg => {
  for (let i = 0; i < 6; i++) {
    await pg.waitForTimeout(300);
    if (await pg.locator('[data-act="celeNext"]').count()) await pg.click('[data-act="celeNext"]');
    else break;
  }
};
const closeSheets = async pg => {
  for (let i = 0; i < 5 && (await pg.locator('.sheet').count()); i++) {
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(300);
  }
};
const profile = pg =>
  pg.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /^ember:profile/.test(k)))));
const patchProfile = (pg, fn, arg) =>
  pg.evaluate(
    ([src, a]) => {
      const k = Object.keys(localStorage).find(x => /^ember:profile/.test(x)),
        p = JSON.parse(localStorage.getItem(k));
      new Function('p', 'a', src)(p, a);
      localStorage.setItem(k, JSON.stringify(p));
    },
    [fn, arg],
  );
const saved = pg => pg.evaluate(() => window.__hk.saved);

try {
  await step('without a phone health store (a browser) nothing about it is shown', async () => {
    const pg = await open({ health: false });
    assert.doesNotMatch(await text(pg, '#main'), /Apple Health/);
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="openConnections"]');
    assert.doesNotMatch(await text(pg, '.sheet >> nth=-1'), /Connect Apple Health/);
    await pg.context().close();
  });

  const pg = await open();
  await step(
    'on an iPhone, Today offers Apple Health once, and connecting asks only to read unless saving is ticked',
    async () => {
      assert.match(await text(pg, '#main'), /Fill in your day from Apple Health/);
      await pg.click('[data-act="openConnections"]');
      await pg.waitForSelector('[data-act="hkConnect"]');
      assert.equal(await pg.getAttribute('#hkW', 'aria-pressed'), 'false', 'saving is not ticked for them');
      await pg.click('[data-act="hkConnect"]');
      await pg.waitForSelector('[data-act="hkSyncNow"]');
      const asks = await pg.evaluate(() => window.__hk.asks);
      assert.deepEqual(asks[0].write, []);
      assert.ok(asks[0].read.includes('steps') && asks[0].read.includes('sleep') && asks[0].read.includes('workouts'));
    },
  );

  await step(
    'a sync fills in steps, energy, sleep, heart rate, a workout and a weigh-in, each on its own day',
    async () => {
      await pg.waitForFunction(() =>
        /Last time: 1 workout, 1 weigh-in/.test(document.querySelector('#hkCard').innerText),
      );
      const p = await profile(pg),
        y = p.hist[key(1)];
      assert.deepEqual([y.st, y.ab, y.rh, y.hv, y.sl], [8432, 512, 54, 66, 7.5]);
      assert.equal(p.hist[key(0)].st, 2100);
      assert.ok(p.wts.some(w => w.d === key(1) && w.kg === 84.1));
      const day = await pg.evaluate(
        k => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(x => x.includes('days') && x.includes(k)))),
        key(1),
      );
      assert.deepEqual(
        day.x.map(x => [x.n, x.min, x.k, x.km, x.src, x.at, x.via, x.hr, x.hx, x.sid]),
        [['Run', 31, 402, 5.2, 'ah', '18:00', 'Garmin', 150, 176, 'HK-RUN-1']],
      );
      await closeSheets(pg);
      await pg.click('nav.tabs [data-tab="today"]');
      // the day it happened: what it was, who recorded it, when, and the heart rate across it
      await pg.click('[data-act="shiftDate"][data-n="-1"]');
      await pg.waitForSelector('#exCard');
      assert.match(
        await text(pg, '#exCard'),
        /Exercise \| 402 kcal \| Run \| 402 \| Garmin \| 18:00 · 31 min · 5\.2 km · 150 bpm/i,
      );
      await pg.click('#exCard [data-act="xOpen"]');
      await pg.waitForSelector('#xBody');
      assert.match(
        await text(pg, '.sheet >> nth=-1'),
        /Run[\s\S]*18:00 to 18:31 · Recorded by Garmin, read from Apple Health \| 31 min \| Duration \| 402 kcal \| Active energy \| 5\.2 km \| Distance \| 150 bpm \| Average heart rate \| 176 bpm \| Highest heart rate/,
      );
      await closeSheets(pg);
      await pg.click('[data-act="shiftDate"][data-n="1"]');
      assert.match(await text(pg, '#main'), /2,100 steps/);
      assert.doesNotMatch(
        await text(pg, '#main'),
        /Fill in your day from Apple Health/,
        'the offer is gone once connected',
      );
    },
  );

  await step('a second sync adds nothing twice', async () => {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="openConnections"]');
    const before = (await profile(pg)).hk.at;
    await pg.click('[data-act="hkSyncNow"]');
    await pg.waitForFunction(
      was =>
        JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /^ember:profile/.test(k)))).hk.at !== was,
      before,
    );
    const p = await profile(pg);
    assert.equal(p.wts.filter(w => w.d === key(1)).length, 1);
    const day = await pg.evaluate(
      k => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(x => x.includes('days') && x.includes(k)))),
      key(1),
    );
    assert.equal(day.x.length, 1);
    assert.deepEqual(await saved(pg), [], 'nothing is saved to Apple Health while saving is off');
  });

  await step('switching saving on asks the phone, and saves nothing for today or for earlier days', async () => {
    await pg.click('[data-act="hkWrite"]');
    await pg.waitForFunction(() => document.querySelector('#hkW').getAttribute('aria-pressed') === 'true');
    const asks = await pg.evaluate(() => window.__hk.asks);
    assert.deepEqual(asks.at(-1).write, ['dietaryEnergyConsumed', 'dietaryWater', 'weight']);
    await pg.click('[data-act="hkSyncNow"]');
    await pg.waitForTimeout(800);
    assert.deepEqual(await saved(pg), []);
    assert.match(
      await text(pg, '#hkCard'),
      /saved once, the morning after[\s\S]*Protein, carbohydrate and fat are not saved/,
    );
  });

  await step(
    'a finished day is saved once: its calories, its water and its own weigh-in, and never a weigh-in that came from Apple Health',
    async () => {
      await pg.waitForTimeout(700); // let the profile be written
      // as if saving had been on for three days: yesterday and the day before were logged in Ember
      await patchProfile(
        pg,
        `p.hk.since = a[2];
       p.hist[a[1]] = { ...(p.hist[a[1]] || {}), k: 1850, p: 120, c: 200, f: 60, n: 4, w: 1500 };
       p.hist[a[2]] = { ...(p.hist[a[2]] || {}), k: 2010, p: 130, c: 210, f: 70, n: 5, w: 0 };
       p.wts = p.wts.concat([{ d: a[2], kg: 85.2 }]).sort((x, y) => (x.d < y.d ? -1 : 1));`,
        [key(0), key(1), key(2)],
      );
      await pg.reload();
      await pg.waitForSelector('nav.tabs .tab');
      await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
      await pg.click('[data-act="openConnections"]');
      await pg.click('[data-act="hkSyncNow"]');
      await pg.waitForFunction(() => window.__hk.saved.length >= 4, null, { timeout: 10000 });
      await pg.waitForTimeout(500);
      const noon = k => {
        const [y, m, d] = k.split('-').map(Number);
        return new Date(y, m - 1, d, 12).toISOString();
      };
      const got = (await saved(pg)).map(s => [s.dataType, s.value, s.unit, s.startDate]);
      assert.deepEqual(got.slice(0, 2), [
        ['dietaryEnergyConsumed', 2010, 'kilocalorie', noon(key(2))],
        ['weight', 85.2, 'kilogram', got[1][3]],
      ]);
      assert.deepEqual(got.slice(2), [
        ['dietaryEnergyConsumed', 1850, 'kilocalorie', noon(key(1))],
        ['dietaryWater', 1.5, 'liter', noon(key(1))],
      ]);
      assert.equal(
        got.filter(s => s[0] === 'weight').length,
        1,
        'the weigh-in that came from Apple Health is not saved back',
      );
      // again, straight away: nothing more
      await pg.click('[data-act="hkSyncNow"]');
      await pg.waitForTimeout(900);
      assert.equal((await saved(pg)).length, 4, 'a day is saved once');
    },
  );

  await step('stopping keeps what came in, stops reading, and does not offer again', async () => {
    await pg.click('[data-act="hkOff"]');
    await pg.waitForSelector('[data-act="hkConnect"]');
    const p = await profile(pg);
    assert.equal(p.hk.on, false);
    assert.equal(p.hist[key(1)].st, 8432, 'the diary keeps what was brought in');
    await closeSheets(pg);
    await pg.click('nav.tabs [data-tab="today"]');
    assert.doesNotMatch(await text(pg, '#main'), /Fill in your day from Apple Health/);
  });

  await step(
    'the Add sheet and Today lead with what was had around this time on an earlier day, and say when',
    async () => {
      const p2 = await open({ health: false });
      await p2.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
      await p2.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
      await p2.click('[data-act="addGo"][data-k="food"], #addTiles [data-k="food"], #q').catch(() => {});
      await p2.waitForSelector('#q');
      await p2.fill('#q', 'porridge');
      await p2.waitForSelector('.qadd[data-act="quickPick"]');
      await p2.click('.qadd[data-act="quickPick"]');
      await p2.waitForTimeout(400);
      await closeSheets(p2);
      await clear(p2);
      // as if the porridge had been logged yesterday ten minutes from now, and another food yesterday five hours off
      const names = await p2.evaluate(() => {
        const two = n => String(n).padStart(2, '0'),
          d = new Date(),
          tk = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
        const pk = Object.keys(localStorage).find(k => /^ember:profile/.test(k)),
          p = JSON.parse(localStorage.getItem(pk));
        const near = p.rec.find(r => /porridge/i.test(r.n)),
          far = { ...near, n: 'Banana, test copy', ms: { ...near.ms } };
        p.rec.push(far);
        near.ts = [Date.now() - 86400000 + 10 * 60000];
        far.ts = [Date.now() - 86400000 + 5 * 3600000];
        localStorage.setItem(pk, JSON.stringify(p));
        // today's diary is empty again, so nothing is held back as already logged
        for (const k of Object.keys(localStorage)) if (k.includes('days') && k.includes(tk)) localStorage.removeItem(k);
        return [near.n, far.n, near.ts[0]];
      });
      await p2.reload();
      await p2.waitForSelector('.hero2');
      // the time is the one that was stored, so a minute turning over between there and here changes nothing
      const when = new Date(names[2]),
        hhmm = String(when.getHours()).padStart(2, '0') + ':' + String(when.getMinutes()).padStart(2, '0');
      // unless that lands on the far side of midnight, where "yesterday" is no longer the day before
      if (when.getDate() !== new Date().getDate()) {
        const rail = await text(p2, '.rail-w');
        assert.match(rail, /Around this time/);
        assert.ok(
          rail.indexOf(names[0]) > 0 && rail.indexOf(names[0]) < rail.indexOf(names[1]),
          'it comes first on Today',
        );
        await p2.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
        await p2.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
        await p2.waitForSelector('#q');
        await p2.waitForSelector('#addNear');
        const list = await text(p2, '#addBody');
        const at = list.search(/around this time/i),
          rec = list.search(/\| Recent \|/);
        assert.ok(at >= 0 && rec > at, 'before the Recent list');
        assert.ok(list.slice(at, rec).includes(names[0]), 'the food had around now');
        assert.ok(list.slice(at, rec).includes('Yesterday at ' + hhmm), 'and when it was had');
        assert.equal(
          (list.match(/Yesterday at/g) || []).length,
          1,
          'something had five hours from now is not offered as around this time',
        );
      }
      await p2.context().close();
    },
  );

  const an = await open({ android: true });
  await step(
    "on an Android phone, Today offers Health Connect, and connecting also asks for a workout's distance",
    async () => {
      const main = await text(an, '#main');
      assert.match(main, /Fill in your day from Health Connect/);
      assert.doesNotMatch(main, /Apple Health/);
      await an.click('[data-act="openConnections"]');
      await an.waitForSelector('[data-act="hkConnect"]');
      const card = await text(an, '#hkCard');
      assert.match(card, /Health Connect[\s\S]*Samsung, Pixel Watch[\s\S]*Connect Health Connect/);
      assert.doesNotMatch(card, /Apple/);
      await an.click('[data-act="hkConnect"]');
      await an.waitForSelector('[data-act="hkSyncNow"]');
      const asks = await an.evaluate(() => window.__hk.asks);
      assert.ok(asks[0].read.includes('distance') && asks[0].read.includes('workouts'));
      assert.match(await text(an, '#hkCard'), /Health Connect, App permissions, Ember/);
      await an.click('#hkCard [data-act="hkSettings"]');
      assert.equal(await an.evaluate(() => window.__hk.settings), 1, "Health Connect's own settings open");
    },
  );
  await step(
    'a sync from Health Connect names who recorded the workout, and marks heart rate variability as RMSSD',
    async () => {
      await an.waitForFunction(() =>
        /Last time: 1 workout, 1 weigh-in/.test(document.querySelector('#hkCard').innerText),
      );
      const p = await profile(an),
        y = p.hist[key(1)];
      assert.deepEqual([y.st, y.hv, y.hm, y.sl], [8432, 66, 'r', 7.5]);
      const day = await an.evaluate(
        k => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(x => x.includes('days') && x.includes(k)))),
        key(1),
      );
      assert.deepEqual(
        day.x.map(x => [x.n, x.src, x.via, x.sid]),
        [['Run', 'hc', 'Garmin', 'HK-RUN-1']],
      );
      await closeSheets(an);
      await an.click('nav.tabs [data-tab="today"]');
      await an.click('[data-act="shiftDate"][data-n="-1"]');
      await an.waitForSelector('#exCard');
      await an.click('#exCard [data-act="xOpen"]');
      await an.waitForSelector('#xBody');
      assert.match(await text(an, '.sheet >> nth=-1'), /Recorded by Garmin, read from Health Connect/);
      await closeSheets(an);
    },
  );
  await an.context().close();

  await step('an Android phone whose Health Connect needs installing is told so, with the way to get it', async () => {
    const p3 = await open({ android: true, hc: 'Health Connect needs an update.' });
    await p3.click('[data-act="openConnections"]');
    await p3.waitForSelector('[data-act="hkConnect"]');
    await p3.click('[data-act="hkConnect"]');
    await p3.waitForSelector('#hkOut .banner');
    assert.match(await text(p3, '#hkOut'), /needs installing or updating first[\s\S]*Get Health Connect/);
    await p3.click('#hkOut [data-act="hkSettings"]');
    assert.equal(await p3.evaluate(() => window.__hk.settings), 1);
    assert.equal((await profile(p3)).hk, undefined, 'nothing is switched on');
    await p3.context().close();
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
