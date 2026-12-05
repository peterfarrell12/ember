// A client's calendar from the coach's side, on a sample client, in a real browser as someone with an account
// sees it: the sample month, adding each kind of item to a day, a repeat, dragging on a computer, moving and
// removing from an item's sheet on a phone, and copying a week.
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
  await pg.waitForSelector('.tabs [data-tab="progress"], .sb-i');
  await pg.click('#chipYou');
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
  await pg.waitForSelector('#cvCal .cal-g');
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
    assert.match(await text(pg, '#calStats'), /\d+ of \d+ \| Done of what you set/);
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
    assert.ok((await pg.locator(`.cal-c[data-d="${plus(k1, 7)}"] .cal-ch.co >> text=Run, 25 min`).count()) === 1);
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
    await pg.click('[data-act="calWk"][data-n="1"]');
    const before = await pg.locator('.cal-wd .cal-it.co').count();
    assert.ok(before >= 1);
    /* what the week after already holds: the sample month does not reach every week, so the copy is judged by
       what it adds there, not against the week it came from */
    await pg.click('[data-act="calWk"][data-n="1"]');
    const there = await pg.locator('.cal-wd .cal-it.co').count();
    await pg.click('[data-act="calWk"][data-n="-1"]');
    await pg.click('[data-act="calCopyWk"]');
    await pg.fill('#caWk', '1');
    await pg.click('[data-act="calCopyGo"]');
    await pg.waitForSelector('.toast >> text=/Copied to the next week/');
    await pg.click('[data-act="calWk"][data-n="1"]');
    const after = await pg.locator('.cal-wd .cal-it.co').count();
    assert.ok(after > there, 'the copy added to the week after');
    await shot(pg, 'cal-week');
    await pg.click('[data-act="calWk"][data-n="0"]');
    await pg.click('[data-seg="calV"] [data-val="m"]');
  });

  await step('an item’s sheet: change it, tick it off for a sample, and remove the rest of a repeat', async () => {
    await pg.click(`.cal-c[data-d="${k2}"]`);
    await pg.click('#calDay .cal-it.co >> text=Full body A');
    await pg.waitForSelector('.sheet >> text=Goblet squat');
    await pg.click('[data-act="calChange"]');
    await pg.fill('#caT', 'Full body B');
    await pg.click('#caGo');
    await pg.waitForSelector('.toast >> text=Changed');
    assert.match(await text(pg, '#calDay'), /Full body B/);
    await pg.click('#calDay .cal-it.co >> text=Full body B');
    await pg.click('[data-act="calOwnTick"]');
    assert.ok((await pg.locator('#calDay .cal-it.co.done >> text=Full body B').count()) === 1);
    const k8 = plus(today(), 8);
    await pg.click('[data-act="cvCalNav"][data-n="1"]').catch(() => {});
    if (!(await pg.locator(`.cal-c[data-d="${k8}"]`).count())) await pg.click('[data-act="cvCalNav"][data-n="-1"]');
    await pg.click(`.cal-c[data-d="${k8}"]`);
    await pg.click('#calDay .cal-it.co >> text=Run, 25 min');
    await pg.click('[data-act="calDel"][data-all="1"]');
    await pg.waitForSelector('.toast >> text=/removed/');
  });

  for (const w of [390, 320]) {
    await step(`on a phone at ${w}: the tiles, the add sheet and moving from the sheet`, async () => {
      const ph = await coach(w, 800);
      await openCal(ph);
      const box = await ph.locator('#cvCal').boundingBox();
      assert.ok(box.width <= w, 'no sideways scroll');
      assert.equal(await ph.locator('.cal-plus:visible').count(), 0, 'no plus inside a small tile');
      await ph.click(`.cal-c[data-d="${k1}"]`);
      await ph.click('#calDay [data-act="calAdd"]');
      await shot(ph, `cal-add-${w}`);
      await ph.click('[data-act="calKind"][data-k="cardio"]');
      await ph.click('#caGo');
      await ph.waitForSelector('.toast >> text=/Added to/');
      await ph.click('#calDay .cal-it.co >> nth=0');
      await ph.fill('#caMv', k2);
      await ph.click('[data-act="calMv"]:not([data-copy])');
      await ph.waitForSelector('.toast >> text=/Moved to/');
      await shot(ph, `cal-month-${w}`);
      for (const t of ['dark']) (await ph.emulateMedia({ colorScheme: t }), await shot(ph, `cal-month-${w}-${t}`));
      await ph.context().close();
    });
  }
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (errs.length) console.log('page errors:\n  ' + errs.join('\n  '));
process.exit(results.some(r => r[0] === 'FAIL') || errs.length ? 1 : 0);
