// A client's calendar from the coach's side, on a sample client, in a real browser as someone with an account
// sees it: the sample month, adding each kind of item to a day, a repeat, dragging on a computer and copying a
// week; then the phone calendar, the coach's and a person's own: the week strip, the month one pull away, the day
// under it, a swipe, and moving something by tapping the day it goes to.
//   node web/test/browser/calendar.e2e.mjs  (after a build)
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
    // with SHOTS set, a picture of every open page as the step failed
    if (process.env.SHOTS)
      for (const [i, pg] of browser
        .contexts()
        .flatMap(c => c.pages())
        .entries())
        await pg.screenshot({ path: `${process.env.SHOTS}/FAIL-${results.length}-${i}.png` }).catch(() => {});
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
const coach = async (width, height = 900, stay = false) => {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 600 });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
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
  if (stay) return pg; // a person's own diary, not the coach view
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  return pg;
};
const shot = async (pg, name) => process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');

const openCal = async pg => {
  await pg.click('.sb-i[data-tab="clients"], .tabs [data-tab="clients"]').catch(() => {});
  await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
  await pg.click('[data-act="ccTab"][data-t="cal"]');
  await pg.waitForSelector('#cvCal .cal-g, #cvCal .cs');
};
/* on a phone: a finger drawn across or down something */
const swipe = (pg, sel, dx, dy) =>
  pg.evaluate(
    ([sel, dx, dy]) => {
      const el = document.querySelector(sel),
        r = el.getBoundingClientRect(),
        x = r.left + r.width / 2,
        y = r.top + r.height / 2,
        t = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(x, y)], changedTouches: [t(x, y)] }));
      el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(x + dx, y + dy)] }));
    },
    [sel, dx, dy],
  );
/* on a phone: bring a day into the strip, stepping a week at a time, and return its tile */
const tile = async (pg, k, nav) => {
  // step towards the day from the week shown, not from today: the strip may already be past it
  for (let i = 0; i < 6 && !(await pg.locator(`.cs-d[data-d="${k}"]`).count()); i++) {
    const first = await pg.locator('.cs-d').first().getAttribute('data-d');
    await pg.click(`[data-act="${nav}"][data-n="${k > (first || today()) ? 1 : -1}"]`);
  }
  return pg.locator(`.cs-d[data-d="${k}"]`);
};
const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const plus = (k, n) => {
  const d = new Date(k + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

try {
  const pg = await coach(1280);
  await openCal(pg);

  await step('a sample client has a sample month of things set, done and missed', async () => {
    assert.ok((await pg.locator('#cvCal .cal-ch.co').count()) >= 6, 'items on the days');
    assert.ok((await pg.locator('#cvCal .cal-ch.co.done').count()) >= 1, 'some done');
    // the count is of days gone by in the month shown, so early in a month it is read on the month before
    const early = !/Done of what you set/.test(await text(pg, '#calStats')) && new Date().getDate() < 8;
    if (early) await pg.click('[data-act="cvCalNav"][data-n="-1"]');
    assert.match(await text(pg, '#calStats'), /\d+ of \d+ \| Done of what you set/);
    if (early) await pg.click('[data-act="cvCalNav"][data-n="1"]');
    assert.match(await text(pg, '#cvCal'), /sample client[\s\S]*sent to nobody/);
    await shot(pg, 'cal-month');
  });

  const k1 = plus(today(), 1),
    k2 = plus(today(), 2);
  await step('adding cardio to a day, repeated every week', async () => {
    await pg.click(`.cal-c[data-d="${k1}"]`);
    await pg.click('#calDay [data-act="calAdd"]');
    await pg.waitForSelector('.cal-kinds');
    assert.equal(await pg.locator('.cal-kinds [data-act="calKind"]').count(), 6);
    await pg.click('[data-act="calKind"][data-k="cardio"]');
    await pg.click('[data-g="ty"][data-v="run"]');
    await pg.fill('#caMin', '25');
    await pg.fill('#caTg', 'Zone 2');
    await pg.click('[data-g="rep"][data-v="week"]');
    await pg.fill('#caN', '3');
    await pg.click('#caGo');
    await pg.waitForSelector('.toast >> text=/3 added/');
    assert.ok((await pg.locator(`.cal-c[data-d="${k1}"] .cal-ch.co >> text=Run, 25 min`).count()) === 1);
    // late in a month the week after is on next month's grid
    const later = !(await pg.locator(`.cal-c[data-d="${plus(k1, 7)}"]`).count());
    if (later) await pg.click('[data-act="cvCalNav"][data-n="1"]');
    await pg.waitForSelector(`.cal-c[data-d="${plus(k1, 7)}"]`);
    assert.ok((await pg.locator(`.cal-c[data-d="${plus(k1, 7)}"] .cal-ch.co >> text=Run, 25 min`).count()) === 1);
    if (later) await pg.click('[data-act="cvCalNav"][data-n="-1"]');
  });

  await step('each kind can be added: a workout written out, a body stat, photos and a form', async () => {
    const add = async (k, fill) => {
      await pg.click(`.cal-c[data-d="${k2}"]`);
      await pg.click('#calDay [data-act="calAdd"]');
      await pg.click(`[data-act="calKind"][data-k="${k}"]`);
      if (fill) await fill();
      await pg.click('#caGo');
      await pg.waitForSelector('.toast >> text=/Added to/');
      await pg.waitForTimeout(150);
    };
    await add('workout', async () => {
      await pg.selectOption('#caW', 'w');
      await pg.fill('#caEx', 'Goblet squat 3 x 10\nPress-up 3 x 12');
      await pg.fill('#caT', 'Full body A');
    });
    await add('stat', async () => pg.click('[data-g="st"][data-v="Waist"]'));
    await add('photo');
    await add('form');
    const day = await text(pg, '#calDay');
    assert.match(day, /Full body A[\s\S]*Goblet squat, Press-up/);
    assert.match(day, /Weigh-in and measurements/);
    assert.match(day, /Progress photos[\s\S]*Front, side and back/);
    assert.match(day, /(Weekly check-in|Consultation|Check-in)[\s\S]*questions/);
    // a second form on the same day is refused
    await pg.click('#calDay [data-act="calAdd"]');
    await pg.click('[data-act="calKind"][data-k="form"]');
    await pg.click('#caGo');
    await pg.waitForSelector('.toast >> text=/One form a day/');
    await pg.click('#sheets .scrim:last-child .sheet-h [data-act="close"]');
    await shot(pg, 'cal-day');
  });

  await step('dragging an item to another day moves it; with Ctrl it is copied', async () => {
    const k3 = plus(today(), 3),
      chip = pg.locator(`.cal-c[data-d="${k1}"] .cal-ch.co[draggable="true"]`, { hasText: 'Run, 25 min' });
    // the day it goes to can be a row further down, below the window or under the check-in bar at its foot on some
    // days of the week: a drag does not scroll the page, so bring that row to the middle first
    await pg.locator(`.cal-c[data-d="${k3}"]`).evaluate(el => el.scrollIntoView({ block: 'center' }));
    await chip.dragTo(pg.locator(`.cal-c[data-d="${k3}"]`));
    await pg.waitForSelector('.toast >> text=/Moved to/');
    assert.equal(await pg.locator(`.cal-c[data-d="${k1}"] .cal-ch.co >> text=Run, 25 min`).count(), 0);
    assert.equal(await pg.locator(`.cal-c[data-d="${k3}"] .cal-ch.co >> text=Run, 25 min`).count(), 1);
    // with Ctrl held it is copied back
    await pg.keyboard.down('Control');
    await pg
      .locator(`.cal-c[data-d="${k3}"] .cal-ch.co[draggable="true"]`, { hasText: 'Run, 25 min' })
      .dragTo(pg.locator(`.cal-c[data-d="${k1}"]`));
    await pg.keyboard.up('Control');
    await pg.waitForSelector('.toast >> text=/Copied to/');
    assert.equal(await pg.locator(`.cal-c[data-d="${k1}"] .cal-ch.co >> text=Run, 25 min`).count(), 1);
    assert.equal(await pg.locator(`.cal-c[data-d="${k3}"] .cal-ch.co >> text=Run, 25 min`).count(), 1);
    // a past day takes nothing: dropped there, the item stays where it was and the coach is told why
    const past = pg.locator(`.cal-c[data-d="${plus(today(), -1)}"]`);
    if (await past.count()) {
      const before = await past.locator('.cal-ch.co').count(); // a sample month has things on past days already
      await pg.locator(`.cal-c[data-d="${k3}"] .cal-ch.co[draggable="true"]`, { hasText: 'Run, 25 min' }).dragTo(past);
      await pg.waitForSelector('.toast >> text=/Move it to today or a day after/');
      assert.equal(await past.locator('.cal-ch.co').count(), before);
      assert.equal(await pg.locator(`.cal-c[data-d="${k3}"] .cal-ch.co >> text=Run, 25 min`).count(), 1);
    }
  });

  await step('the week view: a plus on each day ahead, dragging between columns, and copying a week', async () => {
    await pg.click('[data-seg="calV"] [data-val="w"]');
    await pg.waitForSelector('.cal-wk');
    assert.ok((await pg.locator('.cal-wd .cal-add').count()) >= 1);
    // the week that holds what was added two days from now (next week, late in a week); a week is copied by
    // what was set on its own days, so the test must not depend on which weekday it runs on
    const weekOf = k => plus(k, -((new Date(k + 'T12:00:00').getDay() + 6) % 7)),
      count = () => pg.locator('.cal-wd .cal-it.co').count();
    // Today only shows while another week is on screen
    if (await pg.locator('[data-act="calWk"][data-n="0"]').count()) await pg.click('[data-act="calWk"][data-n="0"]');
    if (weekOf(k2) !== weekOf(today())) await pg.click('[data-act="calWk"][data-n="1"]');
    assert.ok((await count()) >= 4, 'the week holds what was added');
    await pg.click('[data-act="calWk"][data-n="1"]');
    const before = await count();
    await pg.click('[data-act="calWk"][data-n="-1"]');
    await pg.click('[data-act="calCopyWk"]');
    await pg.fill('#caWk', '1');
    await pg.click('[data-act="calCopyGo"]');
    await pg.waitForSelector('.toast >> text=/Copied to the next week/');
    await pg.click('[data-act="calWk"][data-n="1"]');
    assert.ok((await count()) >= before + 4, 'the next week gained what was copied');
    await shot(pg, 'cal-week');
    await pg.click('[data-act="calWk"][data-n="0"]');
    await pg.click('[data-seg="calV"] [data-val="m"]');
  });

  await step(
    'an item opens in place: change it, tick it off for a sample, and remove the rest of a repeat',
    async () => {
      await pg.click(`.cal-c[data-d="${k2}"]`);
      await pg.click('#calDay .cal-it.co >> text=Full body A');
      // the detail unfolds under its row, in the day beside the month: no sheet over the page
      await pg.waitForSelector('#calDay #calIn >> text=Goblet squat');
      assert.equal(await pg.locator('#calDay .cal-it.co.open[aria-expanded="true"]').count(), 1);
      await pg.click('#calIn [data-act="calChange"]');
      await pg.fill('#caT', 'Full body B');
      await pg.click('#caGo');
      await pg.waitForSelector('.toast >> text=Changed');
      assert.match(await text(pg, '#calDay'), /Full body B/);
      if (!(await pg.locator('#calIn').count())) await pg.click('#calDay .cal-it.co >> text=Full body B');
      await pg.click('#calIn [data-act="calOwnTick"]');
      assert.ok(await pg.locator('#ccBody').count(), 'the client page is still open');
      assert.ok((await pg.locator('#calDay .cal-it.co.done >> text=Full body B').count()) === 1);
      const k8 = plus(today(), 8);
      await pg.click('[data-act="cvCalNav"][data-n="1"]').catch(() => {});
      if (!(await pg.locator(`.cal-c[data-d="${k8}"]`).count())) await pg.click('[data-act="cvCalNav"][data-n="-1"]');
      await pg.click(`.cal-c[data-d="${k8}"]`);
      await pg.click('#calDay .cal-it.co >> text=Run, 25 min');
      await pg.click('#calIn [data-act="calDel"][data-all="1"]');
      await pg.waitForSelector('.toast >> text=/removed/');
    },
  );

  await step('the calendar across every client: the month, a filter, a day, a row to that client', async () => {
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => document.querySelectorAll('.sheet-h [data-act="close"]').forEach(b => b.click()));
    await pg.click('.sb-i[data-tab="ccal"]');
    await pg.waitForSelector('#cclCal .cal-g');
    assert.equal(await pg.locator('.sb-i[data-tab="ccal"][aria-current="page"]').count(), 1);
    // the sample clients' days fill the month, a line for each kind on a day
    assert.ok((await pg.locator('#cclCal .cal-g .cal-ch').count()) > 5);
    assert.match(await text(pg, '#cclCal .cal-g'), /\d+ sessions/);
    assert.match(await text(pg, '#cclStats'), /Sessions/);
    await shot(pg, 'ccal-month-1280');
    // Check-ins keeps only check-ins
    await pg.click('[data-name="cclF"][data-val="ck"]');
    const lines = await pg.locator('#cclCal .cal-g .cal-ch').allInnerTexts();
    assert.ok(lines.length && lines.every(t => /check-in/.test(t)), lines.join(','));
    await pg.click('[data-name="cclF"][data-val="all"]');
    // a day with a planned session, in full beside the month, then a row to that client's calendar on that day
    const day = await pg.locator('#cclCal .cal-c:not(.out):has(.cal-ch.train)').last().getAttribute('data-d');
    await pg.click(`#cclCal .cal-c[data-d="${day}"]`);
    await pg.waitForSelector('#cclDay .ccl-it');
    assert.match(await text(pg, '#cclDay'), /Training/);
    await pg.click('#cclDay .ccl-it >> nth=0');
    await pg.waitForSelector('#cvCal .cal-g');
    assert.equal(await pg.locator(`#cvCal .cal-c.sel[data-d="${day}"]`).count(), 1);
    assert.match(await text(pg, '.cc-back'), /Calendar/);
    await pg.click('.cc-back');
    await pg.waitForSelector('#cclCal');
    // the week, a column a day
    await pg.click('[data-name="cclV"][data-val="w"]');
    await pg.waitForSelector('#cclCal .ccl-wk .cal-wd');
    assert.equal(await pg.locator('#cclCal .ccl-wk .cal-wd').count(), 7);
    await pg.emulateMedia({ colorScheme: 'dark' });
    await shot(pg, 'ccal-week-1280-dark');
    await pg.emulateMedia({ colorScheme: 'light' });
    await pg.click('[data-name="cclV"][data-val="m"]');
    // the command bar finds it
    await pg.click('[data-act="cmdk"]');
    await pg.fill('#ckQ', 'calendar');
    assert.match(await text(pg, '#ckList'), /Calendar/);
    await pg.keyboard.press('Escape');
  });
  for (const w of [390, 320])
    await step(
      `the calendar across every client on a phone at ${w}: from More, the strip, the day, the week`,
      async () => {
        const ph = await coach(w, 800);
        await ph.click('.tabs [data-tab="more"]');
        await ph.click('.dh-sc[data-tab="ccal"]');
        await ph.waitForSelector('#cclCal .cs');
        assert.equal(await ph.locator('.tabs [data-tab="more"][aria-current="page"]').count(), 1);
        assert.equal(await ph.locator('#cclCal .cs-g .cs-d').count(), 7);
        await shot(ph, `ccal-phone-${w}`);
        await swipe(ph, '#cclCal .cs', -90, 3);
        await ph.waitForSelector('#cclCal .cs-d.sel:not(.now)');
        assert.equal(await ph.locator('#cclCal .cs-d.now').count(), 0);
        await ph.click('[data-act="cclToday"]');
        await swipe(ph, '#cclCal .cs', 2, 70);
        await ph.waitForSelector('#cclCal .cs.open');
        assert.ok((await ph.locator('#cclCal .cs-g .cs-d').count()) >= 28);
        await ph.click('[data-act="cclTog"] >> nth=0');
        await ph.click('[data-name="cclV"][data-val="w"]');
        assert.equal(await ph.locator('#cclCal .cal-wr').count(), 7);
        assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await ph.emulateMedia({ colorScheme: 'dark' });
        await shot(ph, `ccal-phone-week-${w}-dark`);
        await ph.click('[data-name="cclV"][data-val="m"]');
        await ph.context().close();
      },
    );
  for (const w of [390, 320]) {
    await step(
      `on a phone at ${w}: the week strip, the day under it, adding, and moving by tapping a day`,
      async () => {
        const ph = await coach(w, 800);
        await openCal(ph);
        const wide = () => ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        assert.ok((await ph.locator('#cvCal').boundingBox()).width <= w, 'no sideways scroll');
        // one week, the day in full under it, and no squeezed month
        assert.equal(await ph.locator('#cvCal .cs-g .cs-d').count(), 7);
        assert.equal(await ph.locator('#cvCal .cal-c').count(), 0);
        assert.equal(await ph.locator(`#cvCal .cs-d.now.sel[data-d="${today()}"]`).count(), 1);
        assert.match(await text(ph, '#calDay'), /^Today/);
        assert.ok((await ph.locator('#cvCal .cs-d[class*="r-"]').count()) >= 1, 'a ring on a day with something set');
        assert.match(await text(ph, '#calAbout'), /sample client[\s\S]*sent to nobody/);
        assert.match(await text(ph, '#calStats summary'), /\d+ (of \d+ )?sessions?/);
        await shot(ph, `cal-day-${w}`);
        // the month is one tap, or one pull, away and folds back to the week of the day picked
        await ph.click('#cvCal .cs-t');
        await ph.waitForSelector('#cvCal .cs.open');
        assert.ok((await ph.locator('#cvCal .cs-g .cs-d').count()) >= 28);
        assert.ok(await wide());
        await shot(ph, `cal-month-${w}`);
        await ph.click('#cvCal .cs-grip');
        await ph.waitForSelector('#cvCal .cs:not(.open)');
        await swipe(ph, '#cvCal .cs', 0, 70);
        await ph.waitForSelector('#cvCal .cs.open');
        await ph.click(`#cvCal .cs-d[data-d="${today()}"]`);
        await ph.waitForSelector('#cvCal .cs:not(.open)');
        // a swipe across the strip is a week; across the day, a day
        await swipe(ph, '#cvCal .cs', -90, 4);
        await ph.waitForSelector(`#cvCal .cs-d.sel[data-d="${plus(today(), 7)}"]`);
        await ph.click('[data-act="calPhToday"]');
        await swipe(ph, '#calDay', -90, 4);
        await ph.waitForSelector(
          `#cvCal .cs-d.sel[data-d="${plus(today(), 1)}"], #cvCal .cs-d[data-d="${plus(today(), 7)}"]`,
        );
        await ph.click('[data-act="calPhToday"]');
        // adding to a day
        await (await tile(ph, k1, 'calPhNav')).click();
        await ph.click('#calDay [data-act="calAdd"]');
        await shot(ph, `cal-add-${w}`);
        await ph.click('[data-act="calKind"][data-k="cardio"]');
        await ph.click('#caGo');
        await ph.waitForSelector('.toast >> text=/Added to/');
        assert.match(await text(ph, '#calDay .cs-grp >> nth=0'), /What you set/);
        // Move, then tap the day
        const mine = '#calDay .cs-grp:has-text("What you set") .cal-it.co >> nth=-1';
        const name = (await ph.innerText(mine + ' >> b')).trim();
        await ph.click(mine);
        await ph.click('[data-act="calPhMove"]:not([data-copy])');
        await ph.waitForSelector('#cvCal .cs.moving');
        assert.match(await text(ph, '.cs-mv'), /Tap the day to move/);
        await shot(ph, `cal-moving-${w}`);
        await (await tile(ph, k2, 'calPhNav')).click();
        await ph.waitForSelector('.toast >> text=/Moved to/');
        assert.equal(await ph.locator('#cvCal .cs.moving').count(), 0);
        assert.equal(await ph.locator(`#cvCal .cs-d.sel[data-d="${k2}"]`).count(), 1, 'the day it went to is open');
        assert.ok((await text(ph, '#calDay')).includes(name));
        // Copy to another day leaves it where it was
        await ph.click(`#calDay .cal-it.co:has-text("${name}") >> nth=0`);
        await ph.click('[data-act="calPhMove"][data-copy]');
        await ph.waitForSelector('#cvCal .cs.moving');
        // a day gone by cannot take it
        if (await ph.locator(`#cvCal .cs-d[data-d="${plus(today(), -1)}"]`).count())
          assert.equal(await ph.locator(`#cvCal .cs-d.cant[data-d="${plus(today(), -1)}"]`).count(), 1);
        const k3 = plus(k2, 1);
        await (await tile(ph, k3, 'calPhNav')).click();
        await ph.waitForSelector('.toast >> text=/Copied to/');
        await (await tile(ph, k2, 'calPhNav')).click();
        assert.ok((await text(ph, '#calDay')).includes(name), 'still on the day it was copied from');
        // the week at a glance: a row a day, each opening its day
        await ph.click('[data-name="calV"][data-val="w"]');
        await ph.waitForSelector('.cal-wk2');
        assert.equal(await ph.locator('.cal-wk2 .cal-wr').count(), 7);
        assert.ok(await wide());
        await shot(ph, `cal-week-${w}`);
        await ph.click('.cal-wk2 .cal-wr >> nth=2 >> .cal-wt');
        await ph.waitForSelector('#calDay');
        assert.equal(await ph.locator('#cvCal .cs-g .cs-d.sel').count(), 1);
        await ph.click('[data-name="calV"][data-val="a"]');
        await ph.waitForSelector('#cvCal .cal-ag');
        await ph.click('[data-name="calV"][data-val="m"]');
        await ph.click('#cvCal .cs-key summary');
        assert.match(await text(ph, '#cvCal .cs-key'), /Something is planned[\s\S]*Food was logged/);
        for (const t of ['dark']) (await ph.emulateMedia({ colorScheme: t }), await shot(ph, `cal-day-${w}-${t}`));
        await ph.context().close();
      },
    );

    await step(`a person's own calendar at ${w}: the strip, the day, settings, moving a session, adding`, async () => {
      const ph = await coach(w, 800, true);
      // a programme, so there are sessions to plan
      await ph.click('.tabs [data-tab="train"]');
      await ph.click('[data-act="progs"]');
      await ph.click('[data-act="tplView"][data-id="t-full3"]');
      await ph.click('[data-act="progUse"]');
      // which days it is trained on is asked as it starts: left for the calendar's own settings, below
      await ph.waitForSelector('#fdBody');
      await ph.click('.sheet >> nth=-1 >> .sheet-f [data-act="close"]');
      await ph.waitForSelector('#fdBody', { state: 'detached' });
      await ph.waitForTimeout(300);
      await ph.click('.tabs [data-tab="today"]');
      await ph.click('#fvHead [data-act="cal"]');
      await ph.waitForSelector('#calBody .cs');
      assert.equal(await ph.locator('#calBody .cs-g .cs-d').count(), 7);
      assert.equal(await ph.locator('[data-seg="calMode"]').count(), 0, 'no Plan and Month switch');
      assert.match(await text(ph, '#calDayB'), /^Today/);
      assert.match(await text(ph, '#calAhead'), /Coming up[\s\S]*Week 1/);
      assert.equal(await ph.locator('#calBody #calPat').count(), 0, 'the settings are not in the calendar itself');
      // settings are behind the button in the header: train tomorrow and three days after
      const wd = k => (new Date(k + 'T12:00:00').getDay() + 6) % 7,
        t1 = plus(today(), 1);
      await ph.click('[data-act="calSet"]');
      await ph.waitForSelector('#calSetB #calPat');
      for (const k of [t1, plus(today(), 4)]) {
        const b = `#calSetB [data-act="calDay"][data-wd="${wd(k)}"]`;
        if ((await ph.getAttribute(b, 'aria-pressed')) !== 'true') await ph.click(b);
      }
      for (const k of [today(), plus(today(), 2)]) {
        const b = `#calSetB [data-act="calDay"][data-wd="${wd(k)}"]`;
        if ((await ph.getAttribute(b, 'aria-pressed')) === 'true') await ph.click(b);
      }
      await shot(ph, `me-settings-${w}`);
      await ph.click('.sheet:has(#calSetB) [data-act="close"]');
      // tomorrow has a ring, and Coming up names the session
      await (await tile(ph, t1, 'calNav')).click();
      assert.equal(await ph.locator(`#calBody .cs-d.sel.r-plan[data-d="${t1}"]`).count(), 1);
      assert.match(await text(ph, '#calDayB'), /Training[\s\S]*Move \| Skip/);
      await shot(ph, `me-day-${w}`);
      // Move, then tap the day; Undo puts it back
      await ph.click('#calDayB [data-act="calMove"]');
      await ph.waitForSelector('#calBody .cs.moving');
      assert.equal(await ph.locator(`#calBody .cs-d.cant[data-d="${t1}"]`).count(), 1, 'not onto itself');
      await shot(ph, `me-moving-${w}`);
      const t2 = plus(today(), 2);
      await (await tile(ph, t2, 'calNav')).click();
      await ph.waitForSelector('.toast >> text=/Moved to/');
      assert.equal(await ph.locator(`#calBody .cs-d.sel.r-plan[data-d="${t2}"]`).count(), 1);
      await ph.click('.toast [data-act="calMoveUndo"]');
      await ph.waitForSelector('.toast >> text=/Put back/');
      assert.equal(await ph.locator(`#calBody .cs-d.r-plan[data-d="${t2}"]`).count(), 0);
      // swipes: a week across the strip, a day across the day, a pull down for the month
      await ph.click('[data-act="calToday"]');
      await swipe(ph, '#calBody .cs', -90, 3);
      await ph.waitForSelector(`#calBody .cs-d.sel[data-d="${plus(today(), 7)}"]`);
      await swipe(ph, '#calDayB', 90, 3);
      await ph.waitForSelector(`#calBody .cs-d.sel[data-d="${plus(today(), 6)}"]`);
      await swipe(ph, '#calBody .cs', 2, 70);
      await ph.waitForSelector('#calBody .cs.open');
      assert.ok((await ph.locator('#calBody .cs-g .cs-d').count()) >= 28);
      await shot(ph, `me-month-${w}`);
      await ph.click('[data-act="calToday"]');
      await ph.waitForSelector(`#calBody .cs:not(.open) .cs-d.sel.now`);
      // Add: one button, four things for today
      await ph.click('#calDayB [data-act="calAddMenu"]');
      assert.equal(await ph.locator('.cs-opts .cs-opt').count(), 4);
      await shot(ph, `me-add-${w}`);
      await ph.click('.cs-opt[data-k="wt"]');
      assert.equal(await ph.inputValue('#wtD'), today());
      await ph.fill('#wtKg', '85.7');
      await ph.click('[data-act="saveWeight"]');
      await ph.waitForSelector('#calDayB .cs-fig >> text=85.7 kg');
      await ph.waitForTimeout(500); // a weigh-in can bring a celebration: wave it on
      for (let i = 0; i < 4 && (await ph.locator('button:visible >> text=Continue').count()); i++)
        (await ph.click('button:visible >> text=Continue'), await ph.waitForTimeout(400));
      // a day ahead takes only an event
      await (await tile(ph, t1, 'calNav')).click();
      await ph.click('#calDayB [data-act="calAddMenu"]');
      await ph.waitForSelector('#evT');
      await ph.fill('#evT', 'Padel doubles');
      await ph.click('[data-act="calEvSave"]');
      assert.match(await text(ph, '#calDayB'), /Your own[\s\S]*Padel doubles/);
      assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await ph.emulateMedia({ colorScheme: 'dark' });
      await shot(ph, `me-day-${w}-dark`);
      await ph.context().close();
    });
  }

  await step(
    "a person's own calendar on a computer is a page: the month open with what is on each day by name",
    async () => {
      const pc = await coach(1280, 900, true);
      await pc.click('.sb-i[data-act="cal"]');
      await pc.waitForSelector('#calHead');
      assert.equal(await pc.locator('.scrim').count(), 0, 'a page, not a sheet');
      assert.equal(await pc.getAttribute('.sb-i[data-act="cal"]', 'aria-current'), 'page');
      assert.equal(await pc.locator('#calBody .cs.open.named').count(), 1, 'the month is open');
      // an event of their own on a day ahead shows by name in its square
      const t3 = plus(today(), 3);
      if (!(await pc.locator(`#calBody .cs-d[data-d="${t3}"]`).count()))
        await pc.click('[data-act="calNav"][data-n="1"]');
      await pc.click(`#calBody .cs-d[data-d="${t3}"]`);
      assert.equal(await pc.locator('#calBody .cs.open').count(), 1, 'picking a day keeps the month open');
      await pc.click('#calDayB [data-act="calAddMenu"]');
      await pc.waitForSelector('#evT');
      await pc.fill('#evT', 'Club match');
      await pc.click('[data-act="calEvSave"]');
      await pc.waitForSelector(`#calBody .cs-d[data-d="${t3}"] .cs-nm >> text=Club match`);
      await shot(pc, 'me-page-1280');
      await pc.click('#calHead [data-act="tab"]');
      await pc.waitForSelector('#fvHead');
      await pc.context().close();
    },
  );
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:\n  ' + errs.join('\n  '));
process.exit(results.some(r => r[0] === 'FAIL') || errs.length ? 1 : 0);
