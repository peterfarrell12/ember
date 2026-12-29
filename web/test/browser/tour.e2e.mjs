// The guided tour in a real browser, on the coach view's sample clients, as someone with an account sees it:
// every chapter walked on a computer and on a phone, each step lighting something that is really on the screen,
// the "press this" steps moving on when pressed, the place kept when it is left, and nothing sent anywhere.
//   node web/test/browser/tour.e2e.mjs  (after a build)      SHOTS=dir keeps a picture of every step
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { TOURS, tourSteps } from '../../src/app/tours.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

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

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a person with a diary, past the first run, on their own Today; `fresh` makes them a week old */
const person = async (width, height = 900, colorScheme = 'light', fresh = false) => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  await ctx.addInitScript({ path: proto + 'seed.js' });
  /* before the stand-in database reads what the seed left */
  if (fresh)
    await ctx.addInitScript(() => {
      const db = JSON.parse(localStorage.getItem('mockdb') || '{}'),
        k = Object.keys(db).find(k => /\/profile$/.test(k)),
        d = new Date(Date.now() - 7 * 864e5);
      if (!k || db[k].tourTest) return;
      db[k].created =
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      db[k].tourTest = 1;
      localStorage.setItem('mockdb', JSON.stringify(db));
    });
  await ctx.addInitScript({ path: proto + 'mock.js' });
  // Ember challenges live on the server: the stand-in gives Hub one to join, so the tour's step on it is walked
  await ctx.addInitScript({ path: fileURLToPath(new URL('./challenges-stand.js', import.meta.url)) });
  // a team lives on the server too: the stand-in switches the Team page on, with no team yet, for its chapter
  await ctx.addInitScript({ path: fileURLToPath(new URL('./team-stand.js', import.meta.url)) });
  await ctx.addInitScript(() => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    // Sales lives on the server: an empty stand-in switches the area on, and the tour brings its own sample pipeline
    window.__salesStand = { leads: [] };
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
  await pg.waitForTimeout(600);
  return pg;
};
/* the same person switched to the coach view with its sample clients */
const coach = async (width, height = 900, colorScheme = 'light') => {
  const pg = await person(width, height, colorScheme);
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForSelector('#dhHead');
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name) => process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
/* the step showing, once the card has settled on it */
const card = async (pg, was) => {
  await pg.waitForFunction(
    was => {
      const c = document.querySelector('#tour .tu-card');
      return (
        !document.querySelector('#tour') ||
        (c && c.dataset.i && c.dataset.step + '#' + c.dataset.i !== was && !window.__tour.busy)
      );
    },
    was,
    { timeout: 8000 },
  );
  await pg.waitForTimeout(320); // the ring and the card slide to their place
  return pg.evaluate(() => {
    const c = document.querySelector('#tour .tu-card');
    if (!c) return null;
    const b = c.getBoundingClientRect(),
      ring = document.querySelector('#tour .tu-ring'),
      r = ring.getBoundingClientRect(),
      lit = ring.style.display !== 'none';
    return {
      key: c.dataset.step + '#' + c.dataset.i,
      at: c.dataset.step,
      title: c.querySelector('h3').innerText,
      try: !!c.querySelector('[data-act="tuShow"]'),
      lit,
      // the card is all on the screen, and so is at least the top of what is lit
      cardIn: b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1,
      ringIn:
        !lit ||
        (r.width > 20 &&
          r.height > 20 &&
          r.top >= 0 &&
          r.top < innerHeight - 40 &&
          r.left >= 0 &&
          r.right <= innerWidth + 1),
      // what is lit is never under the card (on a computer, something filling the screen is the exception)
      clear:
        !lit ||
        (innerWidth >= 640 && r.height > innerHeight * 0.5) ||
        b.right <= r.left ||
        b.left >= r.right ||
        b.bottom <= r.top ||
        b.top >= r.bottom,
      mid: lit ? [r.left + r.width / 2, r.top + r.height / 2] : null,
    };
  });
};
/* walk a chapter to its end; a "press this" step is pressed for real on even steps and shown on odd ones */
const walk = async (pg, id, tag) => {
  await pg.evaluate(id => window.__tourStart(id), id);
  const seen = [];
  let was = '';
  for (let n = 0; n < 40; n++) {
    const c = await card(pg, was);
    if (!c) break;
    was = c.key;
    seen.push(c);
    await shot(pg, `${tag}-${id}-${String(n + 1).padStart(2, '0')}-${c.at.replace(/\./g, '-')}`);
    if (c.try && n % 2 === 0) await pg.mouse.click(c.mid[0], c.mid[1]);
    else await pg.click(c.try ? '#tour [data-act="tuShow"]' : '#tour [data-act="tuNext"]');
  }
  return seen;
};
/* every client's record, less what opening a page writes by itself */
const clientsNow = pg =>
  pg.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
    return JSON.stringify(
      Object.keys(db)
        .filter(k => /\/cl\//.test(k))
        .sort()
        .map(k => {
          // when the coach last looked, and a Sample client's sample month, laid out the first time their calendar
          // is opened (calSampleEnsure): neither is something the tour did to a client
          const { look, cal, calS, ...rest } = db[k];
          return rest;
        }),
    );
  });
/* what this mode can show: without a real account there are no Forms or Broadcasts to point at, and the side
   bar on a computer has no "Reach your clients" (a phone's Library still has the sample group and Automations) */
// (Your page, the one-screen Add a client and Get set up need coaching on; the switch needs the coach terms)
// Marketing's own views, Money's strip and figures, the payments logged, today's allowance and a team's own page need an account and a team
const NO_ACCOUNT = [
  'nav.forms',
  'nav.casts',
  'add.form',
  'add.next',
  'add.pick',
  'setup.card',
  'mkt.live',
  'mkt.sources',
  'mkt.tabs',
  'mkt.next',
  'mkt.what',
  'biz.web',
  'money.tabs',
  'money.month',
  'money.renew',
  'money.figs',
  'ai.meter',
  'team.tabs',
  'team.coaches',
];
const expected = (id, desk) =>
  tourSteps(
    [...TOURS.coach, ...TOURS.me].find(c => c.id === id),
    desk,
    true, // the simpler Sales is on for everyone
  )
    .map(s => s.at || 'intro')
    .filter(a => !NO_ACCOUNT.includes(a));

try {
  for (const [w, h, tag] of [
    [1440, 900, 'desk'],
    [390, 844, 'phone'],
  ]) {
    const pg = await coach(w, h);
    const desk = w > 1000;
    const before = await clientsNow(pg);

    if (desk)
      await step('the desk offers the tour once, and Not now puts it away for good', async () => {
        assert.match(
          await pg.innerText('#tuOffer'),
          new RegExp(`New here\\? Take the tour[\\s\\S]*${TOURS.coach.length} short chapters on your Sample clients`),
        );
        await pg.click('[data-act="tuLater"]');
        assert.equal(await pg.locator('#tuOffer').count(), 0);
        assert.equal(
          await pg.evaluate(() => {
            const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
            return db[Object.keys(db).find(k => /meta\/coach$/.test(k))].tour.off;
          }),
          1,
          'kept with the coach’s own record',
        );
        // it is still in Settings, and in the command bar
        await pg.click('.sb-i[data-tab="settings"]');
        await pg.fill('#stQ', 'tour');
        await pg.waitForSelector('#stHits, .st-r');
        assert.match(await pg.innerText('#main'), /Take the tour/);
        await pg.click('.sb-i[data-tab="home"]');
        await pg.waitForSelector('#dhHead');
      });

    for (const ch of TOURS.coach) {
      await step(`${tag}: "${ch.t}" lights each step in turn and ends on what comes next`, async () => {
        const seen = await walk(pg, ch.id, tag);
        const shown = seen.map(c => c.at),
          want = expected(ch.id, desk);
        assert.deepEqual(shown, want, `the steps shown: ${shown.join(', ')}; expected ${want.join(', ')}`);
        for (const c of seen) {
          assert.ok(c.cardIn, `${c.at}: the card is on the screen`);
          assert.ok(c.ringIn, `${c.at}: what is lit is on the screen`);
          assert.ok(c.clear, `${c.at}: the card does not cover what is lit`);
          if (c.at !== 'intro') assert.ok(c.lit, `${c.at}: something is lit`);
        }
        await pg.waitForSelector('#tuFin');
        assert.match(await pg.innerText('#tuFin'), new RegExp(ch.t.replace(/’/g, '.')));
        // the tour leaves them on the desk with nothing open behind the note
        assert.equal(await pg.locator('#sheets .scrim').count(), 1);
        await shot(pg, `${tag}-${ch.id}-done`);
        await pg.keyboard.press('Escape');
        assert.equal(await pg.locator('#tour').count(), 0);
      });
    }

    await step(`${tag}: every chapter done is kept, and each can be gone through again`, async () => {
      const kept = await pg.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
        const k = Object.keys(db).find(k => /meta\/coach$/.test(k));
        return k && db[k].tour;
      });
      assert.deepEqual(Object.keys((kept || {}).done || {}).sort(), TOURS.coach.map(c => c.id).sort());
      await pg.evaluate(() => window.__tourAct('tuOpen'));
      await pg.waitForSelector('#tuList');
      assert.equal(await pg.locator('#tuList .tu-chr.done').count(), TOURS.coach.length);
      assert.match(await pg.innerText('#tuList'), /You have done every chapter/);
      await pg.waitForTimeout(400);
      await shot(pg, `${tag}-chapters`);
      await pg.keyboard.press('Escape');
    });

    await step(`${tag}: nothing in the tour sent a message or changed a client`, async () => {
      // every client's record is as it was, but for when the coach last looked at them
      const now = await clientsNow(pg);
      if (now !== before) {
        const a = JSON.parse(before),
          b = JSON.parse(now),
          diff = b.flatMap((x, i) =>
            Object.keys({ ...x, ...a[i] })
              .filter(k => JSON.stringify(x[k]) !== JSON.stringify((a[i] || {})[k]))
              .map(
                k =>
                  `${x.name}.${k}: ${String(JSON.stringify((a[i] || {})[k])).slice(0, 120)} -> ${String(JSON.stringify(x[k])).slice(0, 120)}`,
              ),
          );
        assert.fail('a client changed: ' + diff.join('; '));
      }
    });
    await pg.context().close();
  }

  {
    const pg = await coach(1280, 800, 'dark');
    await step(
      'a step that only explains takes no press, and one that asks for a press takes only that one',
      async () => {
        await pg.evaluate(() => window.__tourStart('co-desk'));
        const c = await card(pg, ''); // the day in one line
        // pressing Clients in the side bar, behind the dim, goes nowhere
        await pg.mouse.click(100, 217);
        await pg.waitForTimeout(200);
        assert.equal(await pg.locator('#dhHead').count(), 1);
        assert.equal(c.at, 'dash.line');
        // nor does pressing Brief me inside what is lit: this step only explains
        await pg.mouse.click(c.mid[0], c.mid[1]);
        assert.equal(await pg.locator('#coBrief').count(), 0);
        await shot(pg, 'dark-1280-line');
      },
    );
    await step('leaving part-way keeps the place, and Carry on opens the same step', async () => {
      let c = await card(pg, '');
      for (let i = 0; i < 2; i++) c = (await pg.click('#tour [data-act="tuNext"]'), await card(pg, c.key));
      assert.equal(c.at, 'dash.board');
      await pg.keyboard.press('Escape');
      assert.equal(await pg.locator('#tour').count(), 0);
      assert.equal(await pg.locator('#dhHead').count(), 1, 'the desk is still there and nothing was closed with it');
      await pg.evaluate(() => window.__tourAct('tuOpen'));
      await pg.waitForSelector('#tuList');
      assert.match(await pg.innerText('#tuList .tu-chr[data-id="co-desk"]'), /Carry on/);
      await pg.waitForTimeout(400); // the sheet has slid in
      await shot(pg, 'dark-1280-chapters');
      await pg.click('#tuList + .sheet-f [data-act="tuStart"], .sheet-f [data-act="tuStart"]');
      c = await card(pg, '');
      assert.equal(c.at, 'dash.board');
      assert.equal(await pg.innerText('#tour .tu-n'), '3 of 7');
      assert.match(await pg.innerText('#tour .tu-chn'), /^Chapter \d+ of \d+, about 1 min left$/);
      assert.match(await pg.innerText('#tour .tu-ch'), /^Chapter 2 of \d+/);
    });
    await step('the keyboard: arrows move, Back goes back, and the app’s own shortcuts stay quiet', async () => {
      let c = await card(pg, '');
      await pg.keyboard.press('ArrowLeft');
      c = await card(pg, c.key);
      assert.equal(c.at, 'dash.nums');
      await pg.keyboard.press('ArrowRight');
      c = await card(pg, c.key);
      assert.equal(c.at, 'dash.board');
      await pg.keyboard.press('Control+k');
      assert.equal(await pg.locator('#cmdk').count(), 0);
      // focus is on the card, and Tab stays on its buttons
      await pg.keyboard.press('Tab');
      assert.ok(await pg.evaluate(() => !!document.activeElement.closest('#tour .tu-card')));
      await pg.keyboard.press('Tab');
      await pg.keyboard.press('Tab');
      await pg.keyboard.press('Tab');
      assert.ok(await pg.evaluate(() => !!document.activeElement.closest('#tour .tu-card')));
      await pg.keyboard.press('Escape');
    });
    await step('a coach who removed the Sample clients is asked before they are put back', async () => {
      await pg.evaluate(() => window.__tourAct('coDropSamples'));
      await pg.waitForTimeout(300);
      if (await pg.locator('#sheets [data-act="coDropSamplesGo"], #sheets .btn.bad').count())
        await pg.click('#sheets [data-act="coDropSamplesGo"], #sheets .btn.bad');
      await pg.waitForTimeout(400);
      await pg.evaluate(() => window.__tourStart('co-client'));
      await pg.waitForSelector('[data-act="tuSamples"]');
      assert.equal(await pg.locator('#tour').count(), 0);
      await pg.click('[data-act="tuSamples"]');
      const c = await card(pg, '');
      assert.equal(c.at, 'client.head');
      await pg.keyboard.press('Escape');
    });
    await pg.context().close();
  }

  {
    const pg = await coach(320, 640, 'dark');
    await step(
      'at 320 wide, in the dark, every card of the first chapter fits and covers nothing it lights',
      async () => {
        const seen = await walk(pg, 'co-around', 'phone320');
        assert.ok(seen.length >= 6);
        for (const c of seen) assert.ok(c.cardIn && c.ringIn && c.clear, c.at);
        assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      },
    );
    await pg.context().close();
  }

  /* ---------- a person's own tour ---------- */
  /* everything kept, less the profile (where the tour's own progress and its XP go) */
  const diaryNow = pg =>
    pg.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
      return JSON.stringify(
        Object.keys(db)
          .filter(k => !/\/profile$/.test(k))
          .sort()
          .map(k => [k, db[k]]),
      );
    });
  for (const [w, h, tag] of [
    [390, 844, 'me-phone'],
    [1280, 860, 'me-desk'],
  ]) {
    const pg = await person(w, h, 'light', true);
    const before = await diaryNow(pg);
    await step(`${tag}: Today offers the tour as one strip to someone new, and it starts from there`, async () => {
      assert.match(await pg.innerText('#tuStrip'), /New here\? Take the tour[\s\S]*about 1 minute/);
      await shot(pg, `${tag}-strip`);
      assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await pg.click('#tuStrip [data-act="tuStart"]');
      const c = await card(pg, '');
      assert.equal(c.title, 'Overview');
      assert.equal(await pg.locator('#tuStrip').count(), 0, 'the strip goes once the tour is under way');
      await pg.keyboard.press('Escape');
    });
    await step(`${tag}: "Today" lights each part of the screen, and only explains`, async () => {
      const seen = await walk(pg, 'me-today', tag);
      assert.deepEqual(
        seen.map(c => c.at),
        expected('me-today', w > 1000),
      );
      for (const c of seen) {
        assert.ok(c.cardIn && c.ringIn && c.clear, c.at);
        assert.equal(c.try, false, 'no step of a person’s own tour asks for a press');
      }
      await pg.waitForSelector('#tuFin');
      // someone with no coach has one chapter, so this is the whole tour: said so, and paid once
      assert.match(await pg.innerText('.sheet:has(#tuFin)'), /That is the tour/);
      await pg.waitForTimeout(400);
      await shot(pg, `${tag}-done`);
      await pg.keyboard.press('Escape');
      assert.equal(await diaryNow(pg), before, 'nothing was logged or changed');
      const prof = await pg.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('mockdb') || '{}');
        return db[Object.keys(db).find(k => /\/profile$/.test(k))].tour;
      });
      assert.deepEqual(prof.done, { 'me-today': TOURS.me[0].v });
      assert.equal(prof.xp, 1);
    });
    await step(`${tag}: the chapter about a coach is not offered to someone without one`, async () => {
      await pg.evaluate(() => window.__tourAct('tuOpen'));
      await pg.waitForSelector('#tuList');
      assert.equal(await pg.locator('#tuList .tu-chr').count(), 1);
      assert.doesNotMatch(await pg.innerText('#tuList'), /coach/i);
      await pg.keyboard.press('Escape');
      assert.equal(await pg.locator('#tuStrip').count(), 0);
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
console.log(`\n${results.length} steps, ${failed ? failed + ' failing' : 'all passing'}`);
process.exit(failed ? 1 : 0);
