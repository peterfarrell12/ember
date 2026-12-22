// A person's workout from Start to finish, in a real browser: starting a programme asks which days it is trained
// on; the workout says how far it has got, shows Ember's diagram on a large tile and opens the steps in place;
// calories are a unit with no weight beside them; a rest counts down in the footer with what is next; a finished
// exercise folds to a line; an AMRAP and a piece done for time are each one tile with a large clock; the Timers
// sheet starts a rest and holds the switches; and on a computer the steps and the session's list sit beside.
//   node web/test/browser/workout.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8813'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8813/index.html#today';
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
const asked = []; // every request to a video site
const open = async (width, height = 900, { guided = true, colorScheme = 'light' } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  await ctx.addInitScript({ path: proto + 'seed.js' });
  // a programme of the person's own, not yet started: a lift with a tempo, a superset, a hold, an AMRAP with
  // calories and metres, and two stations done for time over three rounds
  await ctx.addInitScript(g => {
    localStorage.setItem('ember:device-only', '1');
    if (g) localStorage.setItem('ember:guided', '1');
    if (localStorage.getItem('wkSeeded')) return;
    localStorage.setItem('wkSeeded', '1');
    const db = JSON.parse(localStorage.getItem('mockdb')),
      base = 'data/users/u_test123/profile';
    db[base + '/programs/p1'] = {
      id: 'p1',
      n: 'Hybrid upper lower',
      weeks: 6,
      ed: 1,
      show: { tempo: false },
      days: [
        {
          n: 'Upper and engine',
          focus: 'Press, pull, then a finisher',
          items: [
            { ex: 'incline', sets: 3, reps: '8-12', rest: 120, tempo: '2-0-1-0', note: 'Elbows at 45 degrees.' },
            { ex: 'cablerow', sets: 2, reps: '10-12', rest: 0, ss: 1 },
            { ex: 'latraise', sets: 2, reps: '12-15', rest: 75 },
            { ex: 'plank', sets: 1, reps: '45s', rest: 45 },
            { ex: 'skierg', sets: 1, reps: '15 cal', rest: 0, ss: 1, st: 'amrap', min: 12 },
            { ex: 'wallball', sets: 1, reps: '15', rest: 60 },
            { ex: 'rowerg', sets: 3, reps: '250 m', rest: 0, ss: 1, st: 'fortime', min: 15 },
            { ex: 'burpee', sets: 3, reps: '12', rest: 0 },
          ],
        },
        { n: 'Lower', focus: '', items: [{ ex: 'squat', sets: 4, reps: '5', rest: 180 }] },
      ],
    };
    localStorage.setItem('mockdb', JSON.stringify(db));
  }, guided);
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.route(/youtube|ytimg|vimeo/, route => {
    asked.push(route.request().url());
    route.fulfill({ contentType: 'text/html', body: '<p>video</p>' });
  });
  const pg = await ctx.newPage();
  cur = pg;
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
  await pg.waitForSelector('.tabs [data-tab="train"], .sb-i');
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
const shot = async (pg, name) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(450);
  await pg.mouse.move(0, 0);
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
/* nothing wider than the screen, and nothing in the workout wider than its sheet */
const fits = pg =>
  pg.evaluate(() => {
    const b = document.querySelector('#wkBody');
    return document.documentElement.scrollWidth <= innerWidth + 1 && (!b || b.scrollWidth <= b.clientWidth + 1);
  });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ');
const stored = (pg, re) => pg.evaluate(src => new RegExp(src).test(localStorage.getItem('mockdb') || ''), re.source);
const tick = (pg, i, j = 0) => pg.click(`#wkBody [data-act="wkTick"][data-i="${i}"][data-j="${j}"]`);

try {
  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
    [1280, 'light'],
    [1440, 'dark'],
  ].filter(x => !process.env.ONLY || process.env.ONLY == x[0])) {
    const pg = await open(w, w > 700 ? 900 : 844, { colorScheme: scheme }),
      wide = w >= 1000,
      tag = `${w} ${scheme}: `;

    await step(tag + 'starting a programme asks which days it is trained on', async () => {
      await act(pg, 'tab', { tab: 'train' });
      await act(pg, 'progs');
      await pg.click('.res[data-act="progView"]:has-text("Hybrid upper lower")');
      await pg.click('[data-act="progUse"]');
      await pg.waitForSelector('#fdBody');
      const t = await text(pg, '.sheet >> nth=-1');
      assert.match(t, /When will you train\?/);
      assert.match(t, /Hybrid upper lower has 2 sessions a week/);
      assert.match(await text(pg, '#fdSay'), /^Monday and Thursday\.$/, 'a spread is picked to start from');
      /* the page shows a session only on a training day, so today is always one of the two that are kept */
      const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        today = (new Date().getDay() + 6) % 7,
        add = today === 0 || today === 3 ? 2 : today,
        drop = today === 0 ? 3 : 0,
        three = [0, 3, add].sort((a, b) => a - b),
        two = three.filter(d => d !== drop);
      await pg.click(`#fdBody [data-wd="${add}"]`);
      assert.equal(
        await text(pg, '#fdSay'),
        `${NAMES[three[0]]}, ${NAMES[three[1]]} and ${NAMES[three[2]]}. That is 1 more than the programme has.`,
      );
      await pg.click(`#fdBody [data-wd="${drop}"]`);
      assert.equal(await text(pg, '#fdSay'), `${NAMES[two[0]]} and ${NAMES[two[1]]}.`);
      assert.ok(await fits(pg));
      await shot(pg, `${w}-${scheme}-days`);
      await pg.click('[data-act="fdSave"]');
      await pg.waitForSelector('#fdBody', { state: 'detached' });
      assert.ok(
        await stored(pg, new RegExp(`"plan":\\{"days":\\[${two[0]},${two[1]}\\]`)),
        'kept where the calendar keeps its training days',
      );
      await pg.waitForTimeout(300);
    });

    await step(tag + 'the page shows a finisher as one line', async () => {
      const t = await text(pg, '.ft-list');
      assert.match(t, /A Incline dumbbell press 3 × 8-12/);
      assert.match(t, /D AMRAP 12 min 2 stations/);
      await shot(pg, `${w}-${scheme}-page`);
    });

    await step(tag + 'the workout says how far it has got, and only what was set', async () => {
      await act(pg, 'trainStart');
      await pg.waitForSelector('#wkBody .setrow');
      assert.match(await text(pg, '#wkProg'), /^0 of 12 sets$/);
      const one = await text(pg, '.ft-ex >> nth=0');
      assert.match(one, /A Incline dumbbell press 0\/3 How to 3 sets 8-12 reps Rest 2 min Cue: Elbows at 45 degrees\./);
      assert.doesNotMatch(one, /Tempo/, 'the programme does not show tempo');
      assert.doesNotMatch(one, /RIR/, 'and nobody asked for reps in reserve');
      assert.equal(await pg.locator('.ft-ex.cur').count(), 1, 'the exercise in hand is marked');
      assert.equal(await pg.locator('.ft-ex >> nth=0 >> .setrow.now').count(), 1, 'and its next set');
      assert.match(await text(pg, '.ft-grp'), /Superset One after the other, rest after the last\./);
      assert.equal(await pg.locator('.ft-grp .ft-ex').count(), 2);
      assert.match(await text(pg, '.ft-ex >> nth=3'), /SET SECONDS/i, 'a hold is in seconds');
      assert.ok(await fits(pg));
      await shot(pg, `${w}-${scheme}-workout`);
    });

    await step(tag + "the tile is Ember's diagram, and the steps open in place", async () => {
      assert.equal(await pg.locator('.ft-ex .ft-tile.how.map svg.mm').count(), 4, 'a diagram on every card');
      if (wide) {
        // on a computer the steps of the exercise in hand are beside the cards without a tap
        await pg.waitForSelector('#ftHow .xp-steps');
        assert.match(await text(pg, '#wkVid'), /Incline dumbbell press/);
        assert.equal(await pg.locator('#wkJump .ft-j').count(), 8, 'and the session as a list');
        assert.equal(await pg.locator('#wkJump .ft-j.cur').count(), 1);
        await pg.click('[data-act="wkVidX"]');
        assert.equal(await pg.locator('#ftHow').count(), 0);
      }
      await pg.click('.ft-ex >> nth=0 >> .ft-tile');
      await pg.waitForSelector('#ftHow .xp-steps');
      const t = await text(pg, '#wkVid');
      assert.match(t, /Incline dumbbell press/);
      assert.match(t, /Chest, with/);
      assert.match(t, /How to do it/);
      assert.equal(await pg.locator('#ftHow svg.mm').count(), 1);
      assert.equal(await pg.locator('#wkBody .ft-ex').count(), 4, 'the workout is still there under it');
      await shot(pg, `${w}-${scheme}-how`);
      await act(pg, 'wkHow', { i: 0 });
      assert.equal(await pg.locator('#ftHow').count(), 0, 'a second tap puts it away');
      assert.deepEqual(asked, [], 'nothing was asked of a video site');
    });

    await step(tag + 'a rest counts down in the footer with what is next', async () => {
      await pg.fill('#wkBody input[data-i="0"][data-j="0"][data-f="w"]', '24');
      await tick(pg, 0, 0);
      assert.match(await text(pg, '#wkRest'), /Rest [12]:\d\d Next: set 2, incline dumbbell press/);
      assert.match(await text(pg, '#wkProg'), /^1 of 12 sets$/);
      await pg.click('#wkRest [data-act="wkRestAdj"][data-n="15"]');
      assert.match(await text(pg, '#wkRestT'), /Rest 2:1\d/);
      assert.ok(await fits(pg));
      await shot(pg, `${w}-${scheme}-rest`);
      await pg.click('#wkRest [data-act="wkSkip"]');
      await pg.waitForSelector('#wkRest', { state: 'hidden' });
    });

    await step(tag + 'the Timers sheet starts a rest and holds the switches', async () => {
      await pg.click('[data-act="wkTimers"]');
      await pg.waitForSelector('#wkTm');
      assert.match(await text(pg, '#wkTm'), /Rest now 30 s 1 min 90 s 2 min 3 min Interval timer/i);
      await shot(pg, `${w}-${scheme}-timers`);
      await pg.uncheck('#wkTm [data-on="wkMute"]');
      assert.equal(await pg.evaluate(() => localStorage.getItem('ember:wkMute')), 'true', 'sounds off, on this device');
      await pg.check('#wkTm [data-on="wkMute"]');
      await pg.check('#wkTm [data-on="wkRirSw"]');
      await pg.click('#wkTm [data-act="wkRestGo"][data-s="60"]');
      await pg.waitForSelector('#wkTm', { state: 'detached' });
      assert.match(await text(pg, '#wkRestT'), /Rest (1:00|0:5\d)/);
      await pg.click('#wkRest [data-act="wkSkip"]');
      // reps in reserve are now a column on lifts, and not on a hold
      assert.match(await text(pg, '.ft-ex >> nth=0'), /SET KG REPS RIR/i);
      assert.doesNotMatch(await text(pg, '.ft-ex >> nth=3'), /RIR/);
      await pg.fill('#wkBody input[data-i="0"][data-j="1"][data-f="rir"]', '2');
    });

    await step(tag + 'a finished exercise folds to a line once the next is begun', async () => {
      await tick(pg, 0, 1);
      await tick(pg, 0, 2);
      assert.equal(await pg.locator('.ft-ex.fold').count(), 0, 'the one in hand stays open');
      assert.match(await text(pg, '.ft-ex >> nth=0'), /3\/3/);
      await pg.click('#wkRest [data-act="wkSkip"]');
      await tick(pg, 1, 0);
      assert.equal(await pg.locator('.ft-ex.fold').count(), 1);
      assert.match(await text(pg, '.ft-ex.fold'), /A Incline dumbbell press 3\/3 24 kg × 12, 12, 12 Show/);
      await pg.click('.ft-ex.fold [data-act="wkOpen"] >> nth=-1');
      assert.equal(await pg.locator('.ft-ex.fold').count(), 0, 'a tap opens it again');
      assert.equal(await pg.inputValue('#wkBody input[data-i="0"][data-j="1"][data-f="rir"]'), '2');
    });

    await step(tag + 'an AMRAP is one tile with a large clock, and calories have no weight beside them', async () => {
      const c = '#ftClock4';
      await pg.locator(c).scrollIntoViewIfNeeded();
      assert.match(await text(pg, c), /AMRAP 12 min i 2 stations 12:00 Work through the stations in order/);
      assert.equal(await pg.locator(`${c} .ft-st`).count(), 2);
      assert.equal(await pg.locator(`${c} input[data-i="4"][data-f="w"]`).count(), 0, 'no kg for calories');
      assert.equal(await pg.getAttribute(`${c} input[data-i="4"][data-f="r"]`, 'placeholder'), '15 cal');
      const size = await pg.$eval(`${c} .ft-time`, el => parseFloat(getComputedStyle(el).fontSize));
      assert.ok(size >= 64, 'the clock is large: ' + size);
      await pg.click(`${c} [data-act="wkClockGo"]`);
      assert.match(await text(pg, `${c} .ft-now`), /Get ready/);
      assert.match(await text(pg, '#wkRestT'), /Get ready [123]/);
      await pg.waitForFunction(() => /^11:5\d$/.test(document.querySelector('#ftClock4 .ft-time').textContent));
      // the footer shows the same clock; it is drawn just before the tile, so it can be a tick behind as a second turns
      await pg.waitForFunction(() => /AMRAP\s*11:5\d/.test(document.querySelector('#wkRestT').textContent), null, {
        timeout: 2000,
      });
      await pg.click(`${c} [data-act="wkRound"][data-by="1"]`);
      await pg.click(`${c} [data-act="wkRound"][data-by="1"]`);
      assert.equal(await pg.inputValue(`${c} [data-on="wkRd"]`), '2');
      // a station ticked starts no rest: the clock goes on
      await tick(pg, 5, 0);
      assert.match(await text(pg, '#wkRestT'), /AMRAP 11:[45]\d/);
      assert.ok(await fits(pg));
      await shot(pg, `${w}-${scheme}-amrap`);
      await pg.click('#wkRest [data-act="wkDockPause"]');
      assert.match(await text(pg, c), /Paused\. As many rounds as you can[\s\S]*Resume[\s\S]*Reset/);
      await pg.waitForSelector('#wkRest', { state: 'hidden' });
    });

    await step(tag + 'a piece done for time counts up, and its last round stops the clock', async () => {
      const c = '#ftClock6';
      await pg.locator(c).scrollIntoViewIfNeeded();
      assert.match(await text(pg, c), /3 rounds for time, 15 min cap i 2 stations 0:00 3 rounds of the stations/);
      await pg.click(`${c} .ft-chip.type`);
      assert.match(await text(pg, '#stHelp'), /stop the clock on the last rep/);
      await act(pg, 'close');
      await pg.waitForSelector('#stHelp', { state: 'detached' });
      await pg.click(`${c} [data-act="wkClockGo"]`);
      await pg.waitForSelector(`${c} [data-act="wkClockDone"]`);
      await pg.waitForFunction(() => /^0:0[1-9]$/.test(document.querySelector('#ftClock6 .ft-time').textContent));
      assert.match(await text(pg, `${c} .ft-now`), /Round 1 of 3/);
      await pg.click(`${c} [data-act="wkRound"][data-by="1"]`);
      assert.match(await text(pg, `${c} .ft-now`), /Round 2 of 3/);
      await shot(pg, `${w}-${scheme}-fortime`);
      await pg.click(`${c} [data-act="wkRound"][data-by="1"]`);
      await pg.click(`${c} [data-act="wkRound"][data-by="1"]`);
      assert.match(await text(pg, `${c} .ft-now`), /Finished in 0:\d\d/);
      assert.match(await text(pg, c), /Start again/);
      assert.equal(await pg.locator(`${c} .ft-st.on`).count(), 2, 'its stations are ticked');
      await pg.waitForSelector('#wkRest', { state: 'hidden' });
      assert.ok(await fits(pg));
    });

    await step(tag + 'finished: the card and the record say what each finisher came to', async () => {
      await pg.click('[data-act="wkFinish"]');
      // sets still to tick: Ember asks first
      if (await pg.locator('#wkSure').count()) await pg.click('[data-act="wkFinishGo"]');
      await pg.waitForSelector('#wkBody', { state: 'detached' });
      await pg.waitForSelector('.cele');
      const t = await text(pg, '.cele');
      assert.match(t, /AMRAP 12 min 2 rounds/);
      assert.match(t, /3 rounds for time, 15 min cap Finished in 0:\d\d/);
      await shot(pg, `${w}-${scheme}-finish`);
      assert.ok(await stored(pg, /"ex":"skierg","n":"SkiErg","sets":\[\[0,15\]\],"rd":2/));
      assert.ok(await stored(pg, /"ex":"rowerg","n":"Rowing machine","sets":\[\[0,250\]\],"rd":3,"ft":\d+/));
      assert.ok(await stored(pg, /"sets":\[\[24,12\],\[24,12,2\],\[24,12\]\]/), 'reps in reserve ride on the set');
    });
    await pg.context().close();
  }

  const old = await open(390, 844, { guided: false });
  await step('the device-only mode starts a programme as it always did', async () => {
    await old.click('nav.tabs [data-tab="train"]');
    await act(old, 'progs');
    await old.click('.res[data-act="progView"]:has-text("Hybrid upper lower")');
    await old.click('[data-act="progUse"]');
    await old.waitForTimeout(400);
    assert.equal(await old.locator('#fdBody').count(), 0);
    await act(old, 'trainStart');
    await old.waitForSelector('#wkBody');
    assert.equal(await old.locator('#wkProg, #wkList, .wk-dock, [data-act="wkTimers"]').count(), 0);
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
