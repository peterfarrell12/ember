// Training for a hybrid race, in a real browser. The person: a race set with its division, the countdown on Fitness
// and on the calendar, a simulation with the division's weights filled in and a time for every run and station, a
// tap taken back, the finish, and the splits read back beside the time before. The coach: a sample client's race and
// splits, the race changed, and in the builder a simulation, race weight and splits.
//   node web/test/browser/race.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
//   ONLY="coach 320" runs the screens whose name holds that  PORT=8848 beside another run
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const port = process.env.PORT || '8847';
const server = spawn('python3', ['-m', 'http.server', port], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = `http://127.0.0.1:${port}/index.html#today`;
const wanted = name => !process.env.ONLY || name.startsWith(process.env.ONLY);
const results = [];
let cur = null; // the page in front, for a picture of a step that fails
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    if (process.env.FAILSHOT && cur)
      await cur.screenshot({ path: `${process.env.FAILSHOT}/fail-${results.length}.png` }).catch(() => {});
    results.push([
      'FAIL',
      name +
        '\n      ' +
        String(e && e.message)
          .split('\n')
          .slice(0, process.env.LINES ? 30 : 4)
          .join(' | '),
    ]);
  }
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async (width, height, colorScheme, coach) => {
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
  const pg = await ctx.newPage();
  cur = pg;
  pg.setDefaultTimeout(6000);
  pg.on('pageerror', e => errs.push(String(e)));
  // a race is run in moments: the clock is moved on by hand. On the smallest phone midnight falls while it is run,
  // which must not put the new day's card (a streak kept by a freeze) over the clock
  if (!coach) await pg.clock.install(width === 320 ? { time: new Date().setHours(23, 45, 0, 0) } : {});
  await pg.goto(APP);
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
  await pg.waitForSelector('.tabs [data-tab="train"], .sb-i');
  if (coach) {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="modeGo"][data-m="coach"]');
    await pg.waitForTimeout(600);
    if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  }
  return pg;
};
/* press something that has no button on the screen in front */
const act = (pg, a, d = {}) =>
  pg.evaluate(
    ([a, d]) => {
      const b = document.createElement('button');
      b.dataset.act = a;
      Object.assign(b.dataset, d);
      document.body.appendChild(b);
      b.click();
      b.remove();
    },
    [a, d],
  );
const shot = async (pg, name, sel) => {
  if (!process.env.SHOTS) return;
  if (sel) await pg.locator(sel).first().scrollIntoViewIfNeeded();
  await pg.waitForTimeout(300);
  await pg.mouse.move(0, 0);
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
/* nothing wider than the screen, and nothing in a sheet wider than it */
const fits = pg =>
  pg.evaluate(
    () =>
      document.documentElement.scrollWidth <= innerWidth + 1 &&
      [...document.querySelectorAll('.sheet-b, #raceCard, #raceDesk')].every(b => b.scrollWidth <= b.clientWidth + 1),
  );
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ');
const ahead = (pg, n) =>
  pg.evaluate(n => {
    const d = new Date(Date.now() + n * 864e5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, n);
/* what a toast says, once it says it */
const says = (pg, re) =>
  pg.waitForFunction(
    src => [...document.querySelectorAll('#toast, .toast')].some(t => new RegExp(src).test(t.textContent)),
    re.source,
    { polling: 100 },
  );
const lap = async (pg, secs) => {
  await pg.clock.fastForward(secs * 1000);
  await pg.click('#rcTap');
};

try {
  for (const [w, h, scheme] of [
    [390, 844, 'light'],
    [320, 640, 'dark'],
    [1280, 860, 'light'],
    [1440, 900, 'dark'],
  ]) {
    const at = `${w} ${scheme}: `,
      tag = `${w}-${scheme}`;
    if (!wanted(at)) continue;
    const pg = await open(w, h, scheme);
    await pg.click('.tabs [data-tab="train"], .sb-i[data-tab="train"]');

    await step(at + 'with no race there is one quiet line, and it opens the sheet', async () => {
      assert.equal(await pg.locator('#raceCard').count(), 0);
      await pg.click('#nvLib [data-act="raceEd"]');
      await pg.waitForSelector('#raceEd .rx-f');
      // nothing is chosen for them, and it says what is missing
      assert.equal(await pg.locator('#raceEd [aria-pressed="true"]').count(), 0);
      await pg.click('#raceGo');
      await says(pg, /Pick the race first/);
    });

    await step(at + 'the division brings its weights, from the rulebook', async () => {
      await pg.click('#raceEd [data-act="raceF"][data-k="t500"]');
      assert.equal(await pg.locator('#raceEd [data-act="raceDiv"]').count(), 3, 'no Pro over 500 m');
      await pg.click('#raceEd [data-act="raceF"][data-k="t800"]');
      await pg.click('#raceEd [data-act="raceDiv"][data-k="m"]');
      const t = await text(pg, '#raceEd');
      assert.match(t, /Sled push 50 m 150 kg/i);
      assert.match(t, /200 m 2 × 24 kg/);
      assert.match(t, /rulebook, Series 2\.2.*not connected with any race/);
      await pg.fill('#raceD', await ahead(pg, 40));
      await pg.fill('#raceG', '1:75:00');
      await pg.click('#raceGo');
      await says(pg, /hours, minutes and seconds/);
      await pg.fill('#raceG', '1:20:00');
      await pg.fill('#raceN', 'Dublin');
      assert.ok(await fits(pg), 'sheet too wide');
      await shot(pg, `race-set-${tag}`);
      await pg.click('#raceGo');
      await pg.waitForSelector('#raceCard');
    });

    await step(at + 'Fitness counts down to it', async () => {
      const t = await text(pg, '#raceCard');
      assert.match(t, /Dublin/);
      assert.match(t, /5 weeks to go/);
      assert.match(t, /Goal|1:20:00/);
      assert.match(t, /Men/);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `race-card-${tag}`, '#raceCard');
    });

    await step(at + 'a run pace for the goal, and what it leaves for the stations', async () => {
      await pg.click('#raceCard [data-act="racePace"]');
      await pg.waitForSelector('#racePc');
      for (let i = 0; i < 6; i++) await pg.click('[data-act="racePaceBy"][data-n="-5"]');
      const t = await text(pg, '#racePc');
      // 5:00 a kilometre: eight runs of 4:00 are 32:00, and 1:20:00 leaves 48:00
      assert.match(t, /5:00.*800 m run 4:00.*eight runs 32:00.*48:00.*6:00/i);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `race-pace-${tag}`);
      await pg.click('[data-act="racePaceOk"]');
      await pg.waitForSelector('#raceCard:has-text("Leaves 6:00 a station")');
    });

    await step(at + 'race day is on the calendar and cannot be ticked', async () => {
      const day = await ahead(pg, 40);
      await act(pg, 'cal', { date: day });
      await pg.waitForSelector('#calBody');
      await act(pg, 'calSel', { date: day });
      await pg.waitForSelector('#calBody .ag:has-text("Race day")');
      assert.equal(await pg.locator('#calBody .ag:has-text("Race day") .tick').count(), 0);
      await shot(pg, `race-calendar-${tag}`);
      await act(pg, 'close');
    });

    await step(at + 'a simulation opens with the weights of the division', async () => {
      await pg.click('.tabs [data-tab="train"], .sb-i[data-tab="train"]');
      await pg.click('#raceCard [data-act="raceSim"]');
      await pg.waitForSelector('[data-act="raceGo"]');
      await shot(pg, `race-sim-${tag}`);
      await pg.click('[data-act="raceGo"][data-k="first"]');
      await pg.waitForSelector('.rx-clock');
      assert.equal(await pg.locator('.rx-r').count(), 8);
      const kg = await pg.$$eval('.rx-kg input', els => els.map(e => /** @type {HTMLInputElement} */ (e).value));
      assert.deepEqual(kg, ['24', '15', '150']);
      assert.match(await text(pg, '.rx-clock'), /race weight 2 × 24 kg/i);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `race-start-${tag}`);
    });

    await step(at + 'one tap at the end of each run and station times it', async () => {
      await pg.click('#wkBody [data-act="wkClockGo"]');
      await pg.waitForSelector('#rcTap[disabled]'); // get ready
      await pg.clock.fastForward(4000);
      assert.match(await text(pg, '.rx-now'), /Run 800 m Aim 4:00/);
      await lap(pg, 200);
      assert.match(await text(pg, '.rx-now'), /SkiErg|Ski/i);
      // the foot of the sheet is that one tap: nothing to finish the session by mistake
      assert.equal(await pg.locator('[data-act="wkFinish"]').isVisible(), false);
      await lap(pg, 240);
      await lap(pg, 205);
      await pg.clock.fastForward(12000);
      const t = await text(pg, '.rx-clock');
      assert.match(t, /4 of 8/);
      assert.match(await text(pg, '.rx-r >> nth=0'), /3:2\d/);
      assert.match(await text(pg, '.rx-now'), /Next:/);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `race-running-${tag}`);
      // two taps at once are one
      await pg.click('#rcTap');
      await pg.click('#rcTap');
      assert.match(await text(pg, '.rx-clock'), /5 of 8/);
    });

    await step(at + 'a tap by mistake is taken back, and the clock never stopped', async () => {
      await pg.click('#wkBody [data-act="wkLegBack"]');
      assert.match(await text(pg, '.rx-clock'), /4 of 8/);
      await lap(pg, 80);
      await lap(pg, 210);
      await lap(pg, 150);
      await lap(pg, 214);
      // it goes on after an app that was closed: the splits are part of the draft
      assert.match(await text(pg, '#rcTap'), /Finish/);
      await lap(pg, 130);
      const t = await text(pg, '.rx-clock');
      assert.match(t, /Finished in 2\d:\d\d/);
      assert.equal(await pg.locator('.rx-r.ok').count(), 8);
      // the last tap can be taken back too
      await pg.click('#wkBody [data-act="wkLegBack"]');
      await pg.waitForSelector('#rcTap:has-text("Finish")');
      await lap(pg, 6);
      await shot(pg, `race-done-${tag}`);
    });

    await step(at + 'starting again by mistake can be undone', async () => {
      const was = await text(pg, '.rx-r >> nth=0');
      await pg.click('#wkBody [data-act="wkClockGo"]');
      await act(pg, 'rcPutBack');
      assert.match(await text(pg, '.rx-clock'), /Finished in/);
      assert.equal(await text(pg, '.rx-r >> nth=0'), was);
    });

    await step(at + 'the finish says runs and stations apart, and the session keeps every split', async () => {
      await act(pg, 'wkFinish');
      await pg.waitForSelector('#rcFin, #rxFin, .rx-fin');
      assert.match(await text(pg, '.rx-fin'), /Running.*Stations/);
      await shot(pg, `race-finish-${tag}`);
      await pg.clock.runFor(500);
      await act(pg, 'celeClose');
      await pg.keyboard.press('Escape').catch(() => {});
      const id = await pg.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('mockdb'));
        return Object.values(db).find(x => x && Array.isArray(x.spl))?.id;
      });
      assert.ok(id, 'the session was saved with its splits');
      await act(pg, 'sessView', { id });
      await pg.waitForSelector('.rx-spl');
      const t = await text(pg, '.rx-spl');
      assert.match(t, /Run 1 800 m · 4:\d\d \/km/);
      assert.match(t, /2 × 24 kg/);
      assert.equal(await pg.locator('.rx-tr').count(), 8);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `race-splits-${tag}`);
    });
    await step(at + 'a programme that ends on race day, started from the race', async () => {
      await act(pg, 'close');
      await pg.click('.tabs [data-tab="train"], .sb-i[data-tab="train"]');
      await pg.click('#raceCard [data-act="raceProg"]');
      await pg.waitForSelector('#racePl');
      await pg.click('#racePl [data-act="raceProgN"][data-n="3"]');
      await pg.click('#racePl [data-act="raceProgOpen"][data-k="1"]');
      const t = await text(pg, '#racePl');
      assert.match(t, /Base.*2 weeks.*Build.*2 weeks.*Half the race.*Sharpen.*1 week.*Race week.*30 Jan|Race week/i);
      assert.equal(await pg.locator('#racePl .rx-pd').count(), 3);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `race-plan-${tag}`);
      await pg.click('[data-act="raceProgGo"]');
      await pg.waitForSelector('[data-act="fdSave"]');
      await pg.click('[data-act="fdSave"]');
      await pg.waitForSelector('#raceCard:has-text("Your programme ends in the week of the race")');
      const on = await pg.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('mockdb'));
        return Object.values(db).find(x => x && x.race && Array.isArray(x.blocks));
      });
      assert.deepEqual(on.blocks.map(b => b.n).join(), 'Base,Build,Sharpen,Race week');
      assert.equal(await pg.locator('#raceCard [data-act="raceProg"]').count(), 0);
      await shot(pg, `race-plan-on-${tag}`);
    });
    await pg.context().close();
  }

  for (const [w, h, scheme] of [
    [1440, 900, 'light'],
    [1280, 860, 'dark'],
    [390, 844, 'dark'],
    [320, 640, 'light'],
  ]) {
    const at = `coach ${w} ${scheme}: `,
      tag = `${w}-${scheme}`;
    if (!wanted(at)) continue;
    const pg = await open(w, h, scheme, true);

    await step(at + 'a sample client’s race, counted down and marked Sample', async () => {
      await act(pg, 'coClient', { id: 's0' });
      await pg.waitForSelector('#chHd');
      await act(pg, 'ccTab', { t: 'train' });
      await pg.waitForSelector('#raceDesk');
      const t = await text(pg, '#raceDesk');
      assert.match(t, /Sample/);
      assert.match(t, /weeks to go/);
      assert.match(t, /Women/);
      assert.equal(await pg.locator('#raceDesk [data-act="raceSpl"]').count(), 3);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `coach-race-${tag}`, '#raceDesk');
      await pg.click('#raceDesk [data-act="raceSpl"] >> nth=2');
      await pg.waitForSelector('.rx-spl');
      assert.equal(await pg.locator('.rx-tr').count(), 16);
      assert.match(await text(pg, '.rx-spl'), /faster than last time/);
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `coach-splits-${tag}`);
      await pg.keyboard.press('Escape');
    });

    await step(at + 'a session done in rounds has its splits too', async () => {
      const i = await pg.$$eval('[data-act="trSess"]', els => {
        const e = els.find(x => /Simulation/.test(x.textContent));
        return e ? /** @type {HTMLElement} */ (e).dataset.i : '';
      });
      assert.notEqual(i, '', 'a Simulation in the list');
      await act(pg, 'trSess', { i });
      await pg.waitForSelector('.rx-spl');
      assert.equal(await pg.locator('.rx-tr').count(), 16);
      assert.match(await text(pg, '.rx-spl'), /Sample/);
      await pg.keyboard.press('Escape');
    });

    await step(at + 'a programme to race day, assigned from the race', async () => {
      await pg.click('#raceDesk [data-act="raceProg"]');
      await pg.waitForSelector('#racePl');
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `coach-plan-${tag}`);
      await pg.click('[data-act="raceProgGo"]');
      await pg.waitForSelector('#raceDesk:not(:has([data-act="raceProg"]))');
      assert.match(await text(pg, '#ccBody'), /To race day/);
    });

    await step(at + 'the coach changes the race, and takes it away', async () => {
      await pg.click('#raceDesk [data-act="raceEd"]');
      await pg.waitForSelector('#raceEd');
      await pg.click('#raceEd [data-act="raceDiv"][data-k="x"]');
      assert.match(await text(pg, '#raceEd'), /Their stations.*152 kg/i);
      await pg.click('#raceGo');
      await pg.waitForFunction(() => /Mixed doubles/.test(document.querySelector('#raceDesk')?.textContent || ''));
      await pg.click('#raceDesk [data-act="raceEd"]');
      await pg.click('[data-act="raceDel"]');
      await pg.waitForFunction(() => /Set one/.test(document.querySelector('#raceDesk')?.textContent || ''));
      assert.ok(await fits(pg), 'too wide');
    });

    await step(at + 'the builder: a simulation, race weight and splits', async () => {
      if (await pg.locator('.scrim [data-act="close"]').count()) await act(pg, 'close');
      await act(pg, 'lbNewProg');
      await pg.waitForSelector('#lbBuild');
      await pg.click('[data-act="pbSim"] >> nth=0');
      await pg.click('[data-act="pbSimF"][data-k="w1000"]');
      await shot(pg, `builder-sim-${tag}`);
      await pg.click('[data-act="pbSimOk"][data-k="full"]');
      await pg.waitForSelector('#lbBuild .pb-g');
      assert.equal(await pg.locator('#lbBuild .pb-g .pb-row').count(), 16);
      assert.equal(await pg.locator('#lbBuild .rx-tag').count(), 5);
      assert.equal(await pg.locator('#lbBuild [data-on="pbSplits"]').isChecked(), true);
      assert.equal(await pg.inputValue('#lbBuild [data-on="pbGrpMin"]'), '150');
      assert.ok(await fits(pg), 'too wide');
      await shot(pg, `builder-${tag}`, '#lbBuild .pb-g');
      // off for one station, from its menu
      await act(pg, 'pbRace', { i: 0, j: 3 });
      assert.equal(await pg.locator('#lbBuild .rx-tag').count(), 4);
      await pg.click('#lbBuild [data-on="pbSplits"]');
      assert.equal(await pg.locator('#lbBuild [data-on="pbSplits"]').isChecked(), false);
    });
    await pg.context().close();
  }
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:', [...new Set(errs)].slice(0, 8));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`${results.length - bad} of ${results.length} passed`);
process.exit(bad || errs.length ? 1 : 0);
