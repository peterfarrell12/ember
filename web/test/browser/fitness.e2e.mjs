// Programmes in folders and blocks, the builder as a table, and the client's Fitness page with its workout, in
// a real browser: a coach builds a programme with set types, an EMOM, reps in reserve and a video, files it in a
// folder; then, as the person following it, the page says the block and the week, the workout shows a video on
// every exercise, a set type is explained on a tap, and reps left in reserve are kept with the set.
//   node web/test/browser/fitness.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8811'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8811/index.html#today';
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
const asked = []; // every request to a video site, to show none is made before the tap
const open = async (width, height = 900, { guided = true, colorScheme = 'light' } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(g => {
    localStorage.setItem('ember:device-only', '1');
    if (g) localStorage.setItem('ember:guided', '1');
    window.__libStand = { items: [], sends: [] };
  }, guided);
  // the video site is stood in for, and what is asked of it is written down
  await ctx.route(/youtube|ytimg|vimeo/, route => {
    asked.push(route.request().url());
    route.fulfill({ contentType: 'text/html', body: '<p>video</p>' });
  });
  const pg = await ctx.newPage();
  cur = pg;
  pg.setDefaultTimeout(10000);
  pg.on('pageerror', e => errs.push(String(e)));
  if (process.env.LINES) pg.on('console', m => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="progress"], .sb-i');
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
const coach = async pg => {
  await act(pg, 'modeGo', { m: 'coach' });
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#dhHead, #main');
  await pg.waitForTimeout(2600);
};
const shot = async (pg, name, full = false) => {
  if (!process.env.SHOTS) return;
  await pg.waitForTimeout(450);
  await pg.mouse.move(0, 0);
  await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
};
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ');
const row = n => `.pb-row:not(.lb-rh) >> nth=${n}`;
const letters = pg => pg.$$eval('.pb-row:not(.lb-rh) .pb-l', els => els.map(e => e.textContent));
/* drag builder row `from` onto row `to`: its lower half when `after`, else its upper half */
const drag = (pg, from, to, after) =>
  pg.evaluate(
    ([from, to, after]) => {
      const rows = document.querySelectorAll('.pb-row:not(.lb-rh)'),
        a = rows[from],
        b = rows[to],
        r = b.getBoundingClientRect(),
        dt = new DataTransfer(),
        at = {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: r.left + 80,
          clientY: after ? r.bottom - 4 : r.top + 4,
        };
      a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      b.dispatchEvent(new DragEvent('dragover', at));
      b.dispatchEvent(new DragEvent('drop', at));
      a.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    },
    [from, to, after],
  );
const stored = (pg, re) => pg.evaluate(src => new RegExp(src).test(localStorage.getItem('mockdb') || ''), re.source);

try {
  for (const [w, scheme] of [
    [1440, 'light'],
    [1280, 'dark'],
  ].filter(x => !process.env.ONLY || process.env.ONLY == x[0])) {
    const pg = await open(w, 900, { colorScheme: scheme });
    await coach(pg);
    await pg.click('nav.tabs [data-tour="nav.ltrain"]'); // Programmes in the side bar opens the Library
    await act(pg, 'lbShelf', { s: 'progs' });

    await step(`${w} ${scheme}: the builder is a table, with a letter on every row`, async () => {
      await act(pg, 'lbNewProg');
      await pg.waitForSelector('#lbBuild.pb');
      await pg.fill('.lb-name', 'Upper body A');
      for (const id of ['incline', 'cablerow', 'latraise', 'latpull', 'bike', 'kbswing'])
        await act(pg, 'lbAddX', { id });
      await pg.waitForFunction(() => document.querySelectorAll('.pb-row:not(.lb-rh)').length === 6);
      // tempo and reps in reserve are columns a programme switches on
      assert.match(await text(pg, '.pb-row.lb-rh'), /Exercise Set type Sets Reps Rest, s/);
      assert.equal(await pg.locator(`${row(0)} >> [data-f="tempo"]`).count(), 0);
      await pg.click('#pbShows [data-f="tempo"]');
      await pg.click('#pbShows [data-f="rir"]');
      assert.match(await text(pg, '.pb-row.lb-rh'), /Exercise Set type Sets Reps Tempo RIR Rest, s/);
      assert.match(await text(pg, '#pbShows'), /Your client sees both in their workout/);
      assert.deepEqual(await pg.$$eval('.pb-row:not(.lb-rh) .pb-l', els => els.map(e => e.textContent)), [
        'A',
        'B',
        'C',
        'D',
        'E',
        'F',
      ]);
      assert.equal(await pg.locator(`${row(0)} >> [data-f="tempo"]`).isVisible(), true);
      assert.equal(await pg.locator('.pb-vid').count(), 6, 'a video slot on every row');
    });

    await step(`${w} ${scheme}: a set type, reps in reserve, a cue, swaps, a superset and an EMOM`, async () => {
      await pg.selectOption(`${row(0)} >> select.pb-st`, 'drop');
      await pg.fill(`${row(0)} >> [data-f="rir"]`, '1–2');
      await pg.fill(`${row(0)} >> [data-f="tempo"]`, '2-0-1-0');
      await pg.fill(`${row(0)} >> [data-f="rest"]`, '120');
      // the cue and the swaps are a second line, asked for from the row's menu
      assert.equal(await pg.locator(`${row(0)} >> .pb-sub`).count(), 0);
      await pg.click(`${row(0)} >> .pb-more`);
      await pg.click('.menu [data-act="pbRowSub"]');
      await pg.fill(`${row(0)} >> [data-f="note"]`, 'Elbows at 45 degrees, pause at the bottom.');
      await pg.fill(`${row(0)} >> [data-f="alt"]`, 'Dumbbell bench press, Push-up');
      await pg.click(`${row(1)} >> .lb-pair`);
      await pg.selectOption(`${row(4)} >> select.pb-st`, 'emom');
      // against a clock a row is a block of one, and the next row joins it
      assert.match(await text(pg, '.pb-g.pb-gt .pb-gh'), /EMOM D 1 exercise, 10 min on one clock/);
      await pg.click(`${row(4)} >> .lb-pair`);
      await pg.fill('.pb-g.pb-gt [data-on="pbGrpMin"]', '12');
      assert.match(await text(pg, '.pb-g.pb-gt .pb-gh'), /EMOM D 2 exercises, 12 min on one clock/);
      assert.deepEqual(await pg.$$eval('.pb-row:not(.lb-rh) .pb-l', els => els.map(e => e.textContent)), [
        'A',
        'B1',
        'B2',
        'C',
        'D1',
        'D2',
      ]);
      const types = await pg.$$eval('.pb-row:not(.lb-rh) select.pb-st', els =>
        els.map(e => e.options[e.selectedIndex].textContent),
      );
      assert.deepEqual(
        types,
        ['Drop set', 'Superset', 'Superset', 'Straight'],
        'a block on a clock says its type once',
      );
      assert.equal(await pg.locator(`${row(5)} >> [data-f="sets"]`).count(), 0, 'nothing to count against the clock');
      assert.equal(await pg.locator(`${row(5)} >> [data-f="rest"]`).count(), 0);
      await shot(pg, `${w}-${scheme}-builder`);
    });

    await step(`${w} ${scheme}: a video on a row, kept on the exercise`, async () => {
      await pg.click(`${row(0)} >> .pb-vid`);
      await pg.waitForSelector('#pbVu');
      await shot(pg, `${w}-${scheme}-video-sheet`);
      await pg.fill('#pbVu', 'not a link');
      await pg.click('[data-act="pbVidOk"]');
      await pg.waitForSelector('#pbVu'); // refused, the sheet stays
      await pg.fill('#pbVu', 'https://youtu.be/dQw4w9WgXcQ');
      await pg.click('[data-act="pbVidOk"]');
      await pg.waitForSelector('#pbVu', { state: 'detached' });
      assert.equal(await pg.locator(`${row(0)} >> .pb-vid.has`).count(), 1);
      assert.equal(await pg.locator('.pb-vid.has').count(), 1);
      assert.deepEqual(asked, [], 'nothing is asked of the video site while building');
    });

    await step(`${w} ${scheme}: a second block starts as a copy, and has weeks of its own`, async () => {
      await pg.fill('[data-on="lbEdWeeks"]', '6');
      await pg.click('#pbAddBlock');
      await pg.waitForSelector('#pbBlocks .pb-bt >> nth=1');
      assert.match(await text(pg, '#pbBlocks'), /Block 1 6 wk Block 2 6 wk/);
      assert.equal(await pg.locator('.pb-row:not(.lb-rh)').count(), 6, 'the copy');
      await pg.fill('[data-on="lbEdWeeks"]', '4');
      await pg.fill(`${row(3)} >> [data-f="reps"]`, '6-8');
      await pg.click('#pbBlocks [data-act="pbBlock"][data-i="0"]');
      assert.equal(await pg.inputValue('[data-on="lbEdWeeks"]'), '6');
      assert.equal(await pg.inputValue(`${row(3)} >> [data-f="reps"]`), '8-12', 'block 1 was not touched');
      await pg.click('#pbBlocks [data-act="pbBlock"][data-i="1"]');
      assert.equal(await pg.inputValue(`${row(3)} >> [data-f="reps"]`), '6-8');
      assert.ok(await fits(pg));
      await shot(pg, `${w}-${scheme}-blocks`, true);
    });

    await step(`${w} ${scheme}: saved, its page shows the blocks and what each row asks`, async () => {
      await pg.click('#lbEdSave');
      await pg.waitForSelector('#lbBuild', { state: 'detached' });
      assert.match(await text(pg, '#main'), /2 blocks, 10 weeks in all/);
      assert.match(await text(pg, '#pbPageBlocks'), /Block 1 6 wk Block 2 4 wk/);
      const t = await text(pg, '.lb-days');
      assert.match(t, /A ?Incline dumbbell press 3 × 8-12 rest 2 min · tempo 2-0-1-0 · Drop set · RIR 1-2/);
      assert.match(t, /D1 ?Bike interval .*EMOM 12 min/);
      assert.match(t, /Lat pulldown 3 × 8-12/);
      await pg.click('[data-act="pbPageBlock"][data-i="1"]');
      assert.match(await text(pg, '.lb-days'), /Lat pulldown 3 × 6-8/);
      assert.ok(await stored(pg, /"st":"emom","min":12/));
      assert.ok(await stored(pg, /"rir":"1-2"/));
      await shot(pg, `${w}-${scheme}-page`);
    });

    await step(`${w} ${scheme}: folders beside the programmes`, async () => {
      await pg.click('#pfMove');
      await pg.click('.menu [data-act="pfNewFor"]');
      await pg.fill('#pfN', '3-day full body');
      await pg.click('[data-act="pfSave"]');
      await pg.waitForSelector('#pfN', { state: 'detached' });
      assert.match(await text(pg, '#pfMove'), /3-day full body/);
      await pg.click('[data-act="lbBack"]');
      await pg.waitForSelector('#pfRail');
      await pg.click('#pfNew');
      await pg.fill('#pfN', '3-DAY FULL BODY');
      await pg.click('[data-act="pfSave"]');
      await pg.waitForSelector('#pfN'); // the name is taken
      await pg.fill('#pfN', 'Runners and hybrid');
      await pg.click('[data-act="pfSave"]');
      await pg.waitForSelector('#pfN', { state: 'detached' });
      assert.match(await text(pg, '#pfRail'), /All programmes 1 3-day full body 1 Runners and hybrid 0/);
      assert.match(await text(pg, '.pf-main'), /Nothing in this folder yet/);
      await pg.click('[data-act="pfGo"][data-n="3-day full body"]');
      assert.match(await text(pg, '.pf-main'), /Upper body A/);
      assert.match(await text(pg, '.pf-main'), /2 blocks, 10 weeks/);
      await shot(pg, `${w}-${scheme}-folders`);
      // a folder removed keeps its programme
      await pg.click('[data-act="pfMenu"]');
      await pg.click('.menu [data-act="pfDel"]');
      assert.match(await text(pg, '.pf-main'), /Upper body A/);
      assert.doesNotMatch(await text(pg, '#pfRail'), /3-day full body/);
      assert.ok(await fits(pg));
    });

    await step(`${w} ${scheme}: the builder opens again on block 1, and Duplicate keeps the blocks`, async () => {
      await pg.click('[data-act="lbGo"] >> nth=0');
      await pg.click('[data-act="lbEdit"]');
      await pg.waitForSelector('#pbBlocks');
      assert.equal(await pg.inputValue('[data-on="lbEdWeeks"]'), '6');
      // with an account the builder saves as the coach works, so the way back is Done
      await pg.click('[data-act="lbEdDone"], [data-act="lbEdCancel"] >> nth=0');
      await pg.click('[data-act="lbDup"]');
      await pg.waitForSelector('#pbPageBlocks');
      assert.match(await text(pg, '#main'), /Upper body A \(copy\)/);
    });

    await step(`${w} ${scheme}: a row dragged onto a group joins it, and dragged out leaves it whole`, async () => {
      await act(pg, 'lbNewProg');
      await pg.waitForSelector('#lbBuild.pb');
      await pg.fill('.lb-name', 'Groups');
      for (const id of ['incline', 'cablerow', 'latraise', 'latpull', 'bike']) await act(pg, 'lbAddX', { id });
      await pg.waitForFunction(() => document.querySelectorAll('.pb-row:not(.lb-rh)').length === 5);
      assert.equal(await pg.locator('.pb-gh').count(), 0, 'no group, no bar');
      await pg.click(`${row(1)} >> [data-act="lbPair"]`);
      assert.match(await text(pg, '.pb-gh'), /Superset B 2 exercises, no rest between them/);
      // the bike, dropped on the lower half of the group's last row, becomes its third
      await drag(pg, 4, 2, true);
      assert.deepEqual(await letters(pg), ['A', 'B1', 'B2', 'B3', 'C']);
      assert.match(await text(pg, '.pb-gh'), /Circuit B 3 exercises/);
      // the first of the group, dropped above the first row, stands alone and the other two stay together
      await drag(pg, 1, 0, false);
      assert.deepEqual(await letters(pg), ['A', 'B', 'C1', 'C2', 'D']);
      assert.match(await text(pg, row(0)), /Seated cable row/);
      assert.match(await text(pg, '.pb-gh'), /Superset C 2 exercises/);
      // dropped on the column headings, nothing moves and nothing breaks
      await pg.evaluate(() => {
        const from = document.querySelectorAll('.pb-row:not(.lb-rh)')[4],
          head = document.querySelector('.pb-row.lb-rh'),
          dt = new DataTransfer();
        from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        head.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        from.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
      });
      assert.equal(await pg.locator('.pb-row:not(.lb-rh)').count(), 5);
    });

    await step(
      `${w} ${scheme}: a group goes against a clock from its bar, and a finisher is added in one go`,
      async () => {
        await pg.selectOption('.pb-gh select', 'amrap');
        assert.match(await text(pg, '.pb-gh'), /AMRAP C 2 exercises, 10 min on one clock/);
        await pg.fill('.pb-gh [data-on="pbGrpMin"]', '15');
        assert.match(await text(pg, '.pb-gh'), /15 min on one clock/);
        assert.equal(await pg.locator(`${row(2)} >> [data-f="sets"]`).count(), 0, 'reps only, against a clock');
        // for time: rounds to get through, and a cap
        await pg.selectOption('.pb-gh select', 'fortime');
        await pg.fill('.pb-gh [data-on="pbGrpRounds"]', '3');
        assert.match(await text(pg, '.pb-gh'), /For time C 2 exercises, 3 rounds for time, 15 min cap/);
        await pg.fill(`${row(2)} >> [data-f="reps"]`, '15 cal');
        await pg.click('.pb-gh [data-act="pbUngroup"]');
        assert.equal(await pg.locator('.pb-gh').count(), 0, 'ungrouped, each row has sets of its own again');
        assert.equal(await pg.inputValue(`${row(2)} >> [data-f="sets"]`), '3');
        await pg.click('.toast [data-act="pbUndo"]');
        assert.match(await text(pg, '.pb-gh'), /For time C 2 exercises, 3 rounds for time, 15 min cap/);
        await pg.click('.pb-gh [data-act="pbUngroup"]');
        assert.equal(await pg.locator('.pb-gh').count(), 0);
        await pg.click('[data-act="pbFin"]');
        await pg.waitForSelector('#pbFin');
        assert.equal(await pg.isDisabled('[data-act="pbFinOk"]'), true, 'two stations at least');
        for (const id of ['skierg', 'wallball', 'sledpush']) await pg.click(`.pb-fx[data-id="${id}"]`);
        assert.deepEqual(
          await pg.$$eval('.pb-fx[aria-pressed="true"] i', els => els.map(e => e.textContent)),
          ['1', '3', '2'],
          'numbered in the order they were ticked',
        );
        await pg.fill('#pbFinN', '20');
        assert.match(await text(pg, '.pb-fx[data-id="skierg"]'), /250 m/);
        await pg.click('[data-act="pbFinUnit"][data-u="cal"]');
        assert.match(await text(pg, '.pb-fx[data-id="skierg"]'), /15 cal/, 'a machine counted in calories');
        await pg.click('[data-act="pbFinKind"][data-k="fortime"]');
        assert.equal(await pg.locator('#pbFinR').count(), 1, 'for time has rounds as well as a cap');
        await pg.click('[data-act="pbFinKind"][data-k="amrap"]');
        await shot(pg, `${w}-${scheme}-finisher`);
        await pg.click('[data-act="pbFinOk"]');
        await pg.waitForSelector('#pbFin', { state: 'detached' });
        assert.equal(await pg.locator('.pb-row:not(.lb-rh)').count(), 8);
        assert.match(await text(pg, '.pb-gh'), /AMRAP [A-Z] 3 exercises, 20 min on one clock/);
        assert.equal(await pg.inputValue(`${row(5)} >> [data-f="reps"]`), '15 cal');
        // the block's own menu: a copy of it, and the copy removed
        await pg.click('.pb-gh [data-act="pbGrpMenu"]');
        assert.match(await text(pg, '.menu'), /Move the block up Duplicate the block Ungroup Remove the block/);
        await pg.click('.menu [data-act="pbGrpCopy"]');
        assert.equal(await pg.locator('.pb-g').count(), 2);
        assert.equal(await pg.locator('.pb-row:not(.lb-rh)').count(), 11);
        await pg.click('.pb-g >> nth=1 >> [data-act="pbGrpMenu"]');
        await pg.click('.menu [data-act="pbGrpDel"]');
        assert.equal(await pg.locator('.pb-row:not(.lb-rh)').count(), 8);
        // one more exercise, straight into the block
        await pg.click('.pb-g [data-act="pbGrpAdd"]');
        await pg.waitForSelector('#xbBody');
        await pg.click('#xbBody .xb-r >> nth=0');
        await pg.waitForSelector('#xbBody', { state: 'detached' });
        assert.match(await text(pg, '.pb-gh'), /AMRAP [A-Z] 4 exercises/);
        await pg.click(`${row(8)} >> .pb-more`);
        await pg.click('.menu [data-act="lbRm"]');
        assert.match(await text(pg, '.pb-gh'), /AMRAP [A-Z] 3 exercises/);
        assert.deepEqual(
          (await letters(pg)).slice(-3).map(x => x.slice(-1)),
          ['1', '2', '3'],
        );
        await pg.locator('.pb-gh').scrollIntoViewIfNeeded();
        await shot(pg, `${w}-${scheme}-groups`);
      },
    );

    await step(`${w} ${scheme}: a row's handle moves and copies it without dragging`, async () => {
      await pg.click(`${row(0)} >> [data-act="pbRowMenu"]`);
      const m = await text(pg, '.menu');
      assert.match(m, /Move down/);
      assert.doesNotMatch(m, /Move up/, 'the first row cannot go higher');
      await pg.click('.menu [data-act="pbRowMove"]');
      assert.match(await text(pg, row(1)), /Seated cable row/);
      await pg.click(`${row(1)} >> [data-act="pbRowMenu"]`);
      await pg.click('.menu [data-act="pbRowCopy"]');
      assert.equal(await pg.locator('.pb-row:not(.lb-rh)').count(), 9);
      assert.match(await text(pg, row(2)), /Seated cable row/);
      assert.ok(await fits(pg));
      await pg.click('[data-act="lbEdDone"], [data-act="lbEdCancel"] >> nth=0');
    });
    await pg.context().close();
  }

  /* the person following it, on a phone */
  for (const [w, scheme] of [
    [390, 'light'],
    [320, 'dark'],
  ].filter(x => !process.env.ONLY || process.env.ONLY == x[0])) {
    asked.length = 0;
    const pg = await open(1440, 900, { colorScheme: scheme });
    await coach(pg);
    await pg.click('nav.tabs [data-tour="nav.ltrain"]'); // Programmes in the side bar opens the Library
    await act(pg, 'lbNewProg');
    await pg.waitForSelector('#lbBuild.pb');
    await pg.fill('.lb-name', 'Upper body A');
    for (const id of ['incline', 'cablerow', 'latraise', 'bike', 'kbswing']) await act(pg, 'lbAddX', { id });
    await pg.waitForFunction(() => document.querySelectorAll('.pb-row:not(.lb-rh)').length === 5);
    await pg.selectOption(`${row(0)} >> select.pb-st`, 'drop');
    await pg.click('#pbShows [data-f="rir"]');
    await pg.fill(`${row(0)} >> [data-f="rir"]`, '1-2');
    await pg.fill(`${row(0)} >> [data-f="rest"]`, '120');
    await act(pg, 'pbRowSub', { i: 0, j: 0 });
    await pg.fill(`${row(0)} >> [data-f="note"]`, 'Elbows at 45 degrees.');
    await pg.fill(`${row(0)} >> [data-f="alt"]`, 'Dumbbell bench press, Unicorn press');
    await pg.click(`${row(1)} >> .lb-pair`);
    await pg.selectOption(`${row(3)} >> select.pb-st`, 'amrap');
    await pg.click(`${row(3)} >> .lb-pair`);
    await pg.click(`${row(0)} >> .pb-vid`);
    await pg.fill('#pbVu', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await pg.click('[data-act="pbVidOk"]');
    await pg.fill('[data-on="lbEdWeeks"]', '6');
    await pg.click('#pbAddBlock');
    await pg.click('#lbEdSave');
    await pg.waitForSelector('#lbBuild', { state: 'detached' });
    await pg.setViewportSize({ width: w, height: 844 });
    await act(pg, 'modeGo', { m: 'me' });
    await pg.waitForSelector('nav.tabs [data-tab="train"]');
    await pg.click('nav.tabs [data-tab="train"]');

    await step(`${w} ${scheme}: the programme's sheet says its blocks`, async () => {
      await act(pg, 'progs');
      await pg.click('.res[data-act="progView"]:has-text("Upper body A")');
      await pg.waitForSelector('#ftBlocks');
      assert.match(await text(pg, '#ftBlocks'), /Block 1 6 weeks Block 2 6 weeks/);
      const t = await text(pg, '.sheet >> nth=-1');
      assert.match(t, /A ?Incline dumbbell press 3 × 8-12 Drop set · RIR 1-2 · Elbows at 45 degrees\./);
      assert.match(t, /C1 ?Bike interval 10 AMRAP 10 min/);
      await pg.click('[data-act="progUse"]');
      await pg.waitForTimeout(500);
      await act(pg, 'close');
      await pg.waitForTimeout(300);
    });

    await step(`${w} ${scheme}: Fitness opens on the day's movement, the block and what follows`, async () => {
      await pg.click('nav.tabs [data-tab="train"]');
      await pg.waitForSelector('.thero');
      // no target and nothing counted yet today: no tile of zeros (nothing drawn with nothing in it)
      assert.equal(await pg.locator('#ftTargets').count(), 0);
      const hero = await text(pg, '.thero');
      assert.match(hero, /Upper body A, Block 1, week 1 of 6/);
      assert.match(hero, /A ?Incline dumbbell press 3 × 8-12/);
      assert.match(hero, /B1 ?Seated cable row/);
      assert.match(hero, /Start workout/);
      assert.match(await text(pg, '#ftFoot'), /This week: 0 of 1 session Block 2 starts \w{3} \d+ \w{3}/);
      assert.ok(await fits(pg));
      await shot(pg, `${w}-${scheme}-fitness`);
    });

    await step(`${w} ${scheme}: targets set from the page show against the day`, async () => {
      await act(pg, 'tgOpen');
      await pg.waitForSelector('.sheet');
      assert.match(await text(pg, '.sheet >> nth=-1'), /Daily targets/);
      await act(pg, 'close');
    });

    await step(`${w} ${scheme}: the workout: a video on every exercise, chips for what was set`, async () => {
      await pg.click('[data-act="trainStart"]');
      await pg.waitForSelector('#wkBody .setrow');
      assert.equal(await pg.locator('.ft-ex, .ft-st').count(), 5, 'three cards, and two stations in the AMRAP tile');
      assert.equal(await pg.locator('#wkList .ft-tile').count(), 5, 'a tile on every exercise');
      assert.equal(await pg.locator('.ft-tile.has').count(), 1);
      assert.equal(await pg.locator('.ft-tile.how').count(), 4, "where there is no video, Ember's own steps");
      const one = await text(pg, '.ft-ex >> nth=0');
      assert.match(one, /A Incline dumbbell press 0\/3 Video 3 sets 8-12 reps Rest 2 min RIR 1-2 ?i? Drop set/);
      assert.match(one, /Cue: Elbows at 45 degrees\./);
      assert.match(one, /My notes: add one for next time/);
      assert.match(one, /SET KG REPS RIR/i);
      const two = await text(pg, '.ft-ex >> nth=1');
      assert.doesNotMatch(two, /RIR 1-2|Drop set|Cue:/, 'only what the coach set shows');
      assert.match(two, /SET KG REPS RIR/i, 'the programme uses reps in reserve, so every lift has the column');
      assert.deepEqual(await pg.$$eval('#wkList .pb-l', els => els.map(e => e.textContent)), [
        'A',
        'B1',
        'B2',
        'C1',
        'C2',
      ]);
      assert.deepEqual(asked, [], 'no video is asked for until it is tapped');
      await shot(pg, `${w}-${scheme}-workout`);
    });

    await step(`${w} ${scheme}: a set type and reps in reserve are explained on a tap`, async () => {
      await pg.click('.ft-ex >> nth=0 >> .ft-chip.type');
      await pg.waitForSelector('#stHelp');
      const t = await text(pg, '.sheet >> nth=-1');
      assert.match(t, /Drop set/);
      assert.match(t, /drop the weight by about 20% straight away/);
      assert.match(t, /Why: it gets more good work out of the muscle in less time\./);
      assert.equal(await pg.locator('#stHelp .st-pic span').count(), 3);
      await shot(pg, `${w}-${scheme}-explain`);
      await pg.click('.sheet >> nth=-1 >> [data-act="close"] >> nth=-1');
      await pg.waitForSelector('#stHelp', { state: 'detached' });
      await pg.click('[data-act="stHelp"][data-k="rir"]');
      assert.match(await text(pg, '#stHelp'), /RIR 2 means you put the weight down with two reps left/);
      await act(pg, 'close');
      await pg.waitForSelector('#stHelp', { state: 'detached' });
    });

    await step(`${w} ${scheme}: the video plays in place, and stays while sets are ticked`, async () => {
      await pg.click('[data-act="wkVid"]');
      await pg.waitForSelector('#wkVid iframe');
      assert.match(
        await pg.getAttribute('#wkVid iframe', 'src'),
        /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/,
      );
      await pg.fill('#wkBody input[data-i="0"][data-j="0"][data-f="w"]', '26');
      await pg.fill('#wkBody input[data-i="0"][data-j="0"][data-f="r"]', '10');
      await pg.fill('#wkBody input[data-i="0"][data-j="0"][data-f="rir"]', '2');
      await pg.click('#wkBody [data-act="wkTick"][data-i="0"][data-j="0"]');
      assert.equal(await pg.locator('#wkVid iframe').count(), 1, 'still playing');
      assert.match(await text(pg, '#wkRest'), /Rest [12]:\d\d Next: set 2, incline dumbbell press/);
      await shot(pg, `${w}-${scheme}-video-rest`);
      await pg.click('[data-act="wkVidX"]');
      assert.equal(await pg.locator('#wkVid iframe').count(), 0);
      assert.ok(asked.length >= 1 && asked.every(u => /youtube-nocookie\.com\/embed\//.test(u)), asked.join(' '));
      await pg.click('[data-act="wkSkip"]');
    });

    await step(`${w} ${scheme}: reps in reserve stay within 0 to 10`, async () => {
      await pg.fill('#wkBody input[data-i="0"][data-j="1"][data-f="rir"]', '14');
      assert.equal(await pg.inputValue('#wkBody input[data-i="0"][data-j="1"][data-f="rir"]'), '10');
      await pg.fill('#wkBody input[data-i="0"][data-j="1"][data-f="rir"]', '');
    });

    await step(`${w} ${scheme}: the coach's swaps lead the menu, and a swap keeps what was set`, async () => {
      await pg.click('#wkBody [data-act="wkMenu"][data-i="1"]');
      assert.doesNotMatch(await text(pg, '.menu'), /Swap for [A-Z]/, 'no swaps were allowed for this one');
      await pg.evaluate(() => document.body.click()); // any click puts a menu away
      await pg.click('#wkBody [data-act="wkMenu"][data-i="0"]');
      const m = await text(pg, '.menu');
      assert.match(m, /^Swap for Dumbbell bench press/);
      assert.doesNotMatch(m, /Unicorn/, 'a name that is no exercise is not offered');
      await shot(pg, `${w}-${scheme}-menu`);
      await pg.evaluate(() => document.body.click()); // any click puts a menu away
    });

    await step(`${w} ${scheme}: an AMRAP has its own clock and a count of rounds`, async () => {
      await pg.waitForSelector('.ft-clock');
      assert.match(
        await text(pg, '.ft-clock'),
        /AMRAP 10 min[\s\S]*10:00[\s\S]*as many rounds as you can in 10 minutes[\s\S]*Start[\s\S]*Round/,
      );
      assert.ok(await pg.locator('.ft-clock .ft-st').count(), 'the stations are rows of the one tile');
      await pg.locator('.ft-clock').scrollIntoViewIfNeeded();
      await pg.click('.ft-clock .ft-chip.type');
      assert.match(await text(pg, '#stHelp'), /As many rounds as possible/);
      await act(pg, 'close');
      await pg.waitForSelector('#stHelp', { state: 'detached' });
      await pg.click('[data-act="wkClockGo"]');
      await pg.waitForFunction(() => /AMRAP (10:00|9:5\d)/.test(document.querySelector('#wkRest').textContent));
      assert.match(await text(pg, '.ft-clock'), /Pause/);
      // the tile shows the same clock, counting down
      await pg.waitForFunction(() => /^9:5\d$/.test(document.querySelector('.ft-clock .ft-time').textContent));
      await shot(pg, `${w}-${scheme}-amrap`);
      await pg.fill('[data-on="wkRd"]', '5');
      await pg.click('.ft-clock [data-act="wkRound"][data-by="1"]');
      assert.equal(await pg.inputValue('[data-on="wkRd"]'), '6', 'one tap a round');
      await pg.click('.ft-clock [data-act="wkClockPause"]');
      assert.match(await text(pg, '.ft-clock'), /Resume[\s\S]*Reset/, 'paused part-way, it can go on or start again');
      assert.match(await pg.innerText('.ft-clock .ft-time'), /^9:[45]\d$/, 'and keeps its place');
      await pg.click('#wkBody [data-act="wkTick"][data-i="3"][data-j="0"]');
      assert.equal(
        await pg.locator('#wkBody [data-act="wkTick"][data-i="3"]').count(),
        1,
        'one line against the clock',
      );
      assert.ok(await fits(pg));
    });

    await step(`${w} ${scheme}: finished, the set keeps its reps in reserve and the rounds are kept`, async () => {
      await pg.click('[data-act="wkFinish"]');
      // sets still to tick: Ember asks first
      if (await pg.locator('#wkSure').count()) await pg.click('[data-act="wkFinishGo"]');
      await pg.waitForSelector('#wkBody', { state: 'detached' });
      assert.ok(await stored(pg, /"sets":\[\[26,10,2\]\]/), 'kg, reps, and reps in reserve');
      assert.ok(await stored(pg, /"sets":\[\[0,10\]\],"rd":6/), 'rounds, and no reps in reserve where none were asked');
    });

    await step(`${w} ${scheme}: next time the sets open with last time under them`, async () => {
      await act(pg, 'close');
      await pg.waitForTimeout(400);
      // the finish card (a high five, how it felt, Share) and any celebration after it: Next or Done puts each away
      for (let i = 0; i < 4 && (await pg.locator('.cele').count()); i++) {
        const next = pg.locator('[data-act="celeNext"], [data-act="celeDone"]');
        if (await next.count())
          await next
            .first()
            .click()
            .catch(() => {});
        else await pg.click('.cele [data-act]').catch(() => {});
        await pg.waitForTimeout(300);
      }
      await act(pg, 'trainDay', { i: 0 });
      await pg.waitForSelector('#wkBody .setrow');
      assert.match(await text(pg, '.ft-ex >> nth=0'), /Last time: 26 kg × 10/);
      assert.equal(await pg.getAttribute('#wkBody input[data-i="0"][data-j="0"][data-f="r"]', 'placeholder'), '10');
      // a tick with the box empty logs what the box shows
      await pg.click('#wkBody [data-act="wkTick"][data-i="0"][data-j="0"]');
      assert.equal(await pg.inputValue('#wkBody input[data-i="0"][data-j="0"][data-f="r"]'), '10');
    });
    await pg.context().close();
  }

  const old = await open(390, 844, { guided: false });
  await step("the device-only mode keeps the prototype's player and Train page", async () => {
    await old.click('nav.tabs [data-tab="train"]');
    assert.equal(await old.locator('#ftTargets').count(), 0);
    await act(old, 'quickStart');
    await old.waitForSelector('#wkBody');
    assert.equal(await old.locator('#wkList, .ft-ex').count(), 0);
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
