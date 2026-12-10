// Cycle tracking, a person's own, in a real browser: off until it is switched on, the set-up with its consent,
// the log, the words beside the date, the To do row, the calendar, the Cycle view, the weight chart, and
// deleting it all. A seeded month of food and weigh-ins (prototype/test/seed.js), the guided first run behind.
//   node web/test/browser/cycle.e2e.mjs  (after a build); SHOTS=<folder> also saves pictures of the screens
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
// a part of Progress: a door on the summary, the list beside the page on a computer, or the switcher in a
// section's header on a phone
const pview = async (p, v) => {
  if (!(await p.locator(`[data-act="pview"][data-v="${v}"]`).count())) await p.click('[data-act="prSwitch"]');
  await p.click(`[data-act="pview"][data-v="${v}"] >> nth=0`);
};

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const SHOTS = process.env.SHOTS || '';

const server = spawn('python3', ['-m', 'http.server', '8797'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8797/index.html#today';
const results = [];
let main = null;
const step = async (name, run) => {
  try {
    await run();
    results.push(['ok  ', name]);
  } catch (e) {
    // put away whatever the step left open, so one failure is not five
    if (main) for (let i = 0; i < 3; i++) await main.keyboard.press('Escape').catch(() => {});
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
const two = n => String(n).padStart(2, '0');
/** the local day n days from today, as the app counts days */
const D = n => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const open = async ({ width = 390, guided = true, sex = 'm', offer = false, scheme = 'light', scale = 1 } = {}) => {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    colorScheme: scheme,
    locale: 'en-IE',
    deviceScaleFactor: scale,
    acceptDownloads: true,
  });
  await ctx.addInitScript({ path: proto + 'seed.js' });
  await ctx.addInitScript(
    ([g, sx, off]) => {
      localStorage.setItem('ember:device-only', '1');
      if (g) localStorage.setItem('ember:guided', '1');
      if (off) localStorage.setItem('ember:cycle-offer', '1');
      if (sx !== 'm' && !localStorage.getItem('cy:sexed')) {
        const db = JSON.parse(localStorage.getItem('mockdb'));
        db['data/users/u_test123/profile'].sex = sx;
        localStorage.setItem('mockdb', JSON.stringify(db));
        localStorage.setItem('cy:sexed', '1');
      }
    },
    [guided, sex, offer],
  );
  await ctx.addInitScript({ path: proto + 'mock.js' }); // after the profile's sex is set: it reads the seed once
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  if (guided) await consent(pg);
  await pg.waitForSelector('.tabs [data-tab="today"]');
  return pg;
};
const consent = async pg => {
  await pg.waitForSelector('#hcCard');
  await pg.fill('#hcD', '12');
  await pg.fill('#hcM', '6');
  await pg.fill('#hcY', '1990');
  await pg.click('#hcCard .btn');
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const shot = async (pg, name) => {
  if (!SHOTS) return;
  await pg.waitForTimeout(350); // a sheet finishes sliding up
  await pg.evaluate(() => document.querySelectorAll('.toast').forEach(t => (t.style.visibility = 'hidden')));
  await pg.screenshot({ path: path.join(SHOTS, name + '.png') });
};
const noSideScroll = async pg =>
  assert.ok(
    (await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0,
    'no sideways scroll',
  );
const settings = async pg => {
  // a phone goes by the You page; a computer has Settings in the side bar
  if (await pg.locator('#chipYou:not(.hide), .tabs [data-tab="you"]').first().isVisible()) {
    await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await pg.click('[data-act="stOpen"]');
  } else await pg.click('.mw-side [data-tab="settings"], [data-act="tab"][data-tab="settings"]');
  await pg.click('[data-act="stGo"][data-sec="prof"]');
  await pg.waitForSelector('#stCycle');
};
const today = async pg => {
  await pg.click('.tabs [data-tab="today"]');
  await pg.waitForSelector('#fvHead');
};
const mockdb = pg => pg.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));

try {
  const pg = await open();
  main = pg;

  await step('nothing about a cycle shows until it is switched on', async () => {
    assert.equal(await pg.locator('#cyLine').count(), 0);
    await pg.click('.tabs [data-tab="today"]');
    await pg.click('#fvProgress [data-tab="progress"]');
    assert.equal(await pg.locator('[data-act="pview"][data-v="cyc"]').count(), 0);
    await settings(pg);
    assert.equal(await pg.getAttribute('#stCycle [role="switch"]', 'aria-checked'), 'false');
    assert.match(await text(pg, '#stCycle'), /Off until you switch it on/);
    assert.equal(await pg.locator('#stCycleData').count(), 0, 'nothing to delete before anything is kept');
    await shot(pg, '01-settings-off');
  });

  await step('switching it on is one screen with the consent, and nothing is kept on "Not now"', async () => {
    await pg.click('#stCycle [role="switch"]');
    await pg.waitForSelector('#cySetup');
    const s = await text(pg, '#cySetup');
    assert.match(s, /When did your last period start\?/);
    assert.match(s, /How long is your cycle, usually\?/);
    assert.match(s, /Regular \| Irregular \| On hormonal contraception \| No periods at the moment/);
    assert.match(s, /Your cycle is health information\. By switching this on you agree/);
    assert.match(s, /not sent to Ember AI, and a coach sees none of it unless you later choose to share it/);
    assert.equal(await pg.locator('#cyKind [aria-pressed="true"]').count(), 0, 'nothing is chosen for her');
    await shot(pg, '02-set-up');
    await pg.click('.sheet-f [data-act="close"]');
    assert.equal(await pg.getAttribute('#stCycle [role="switch"]', 'aria-checked'), 'false');
    assert.ok(!Object.keys(await mockdb(pg)).some(k => /cycle/.test(k)), 'no record was made');
  });

  await step('set up with a last period four weeks ago: a wrong length is refused, then it is on', async () => {
    await pg.click('#stCycle [role="switch"]');
    await pg.fill('#cyS', D(-28));
    await pg.fill('#cyL', '90');
    await pg.click('#cyGo');
    await pg.waitForSelector('.toast:has-text("between 21 and 45 days")');
    await pg.fill('#cyL', '');
    await pg.click('#cyGo');
    await pg.waitForSelector('.toast:has-text("Choose which fits you best")');
    await pg.click('#cyKind [data-val="reg"]');
    await pg.click('#cyGo');
    await pg.waitForSelector('#stCycle [role="switch"][aria-checked="true"]');
    assert.match(await text(pg, '#main'), /Your cycle \| What Ember works from \| Regular/);
    assert.match(await text(pg, '#main'), /It is not sent to a coach or to Ember AI/);
    await shot(pg, '03-settings-on');
  });

  await step('Today has a few words beside the date, marked Estimate, and no new card', async () => {
    const cards = async () => pg.locator('#main > section.card, #main > .card').count();
    await today(pg);
    assert.equal(await text(pg, '#cyLine'), 'Day 29 · Period expected | Estimate');
    assert.equal(await pg.locator('#main .card:has-text("Period")').count(), 1, 'only the To do card mentions it');
    assert.ok((await cards()) > 0);
    await noSideScroll(pg);
    await shot(pg, '04-today-expected');
  });

  await step('To do today asks once it is expected, and "Not yet" puts it away for the day', async () => {
    const row = pg.locator('#todo .todo-r:has-text("Has your period started?")');
    assert.equal(await row.count(), 1);
    assert.match(await row.innerText(), /Expected around now · Estimate/);
    await row.click();
    await pg.waitForSelector('#cyStartBtn');
    assert.match(await text(pg, '#cyNext'), /Next period expected around today, from what you said at set-up\./);
    await shot(pg, '05-log-expected');
    await pg.click('[data-act="cyNotYet"]');
    await pg.waitForSelector('#cyStartBtn', { state: 'detached' });
    assert.equal(await pg.locator('#todo .todo-r:has-text("Has your period started?")').count(), 0);
    assert.equal(await pg.locator('#cyLine').count(), 1, 'the words beside the date stay');
  });

  await step('one tap logs a period; flow, what she noticed and a note are optional', async () => {
    await pg.click('#cyLine');
    assert.equal(await pg.locator('#cyFlow').count(), 0, 'flow is only offered on a period day');
    await pg.click('#cyStartBtn');
    await pg.waitForSelector('#cyEndBtn');
    assert.match(await text(pg, '#cyNow'), /Period, day 1/);
    await pg.click('#cyFlow [data-v="3"]');
    await pg.click('#cySym [data-v="cr"]');
    await pg.click('#cySym [data-v="le"]');
    await pg.fill('#cyN', 'Slept badly');
    await pg.locator('#cyN').blur();
    assert.equal(await pg.getAttribute('#cyFlow [data-v="3"]', 'aria-pressed'), 'true');
    assert.equal(await pg.getAttribute('#cySym [data-v="cr"]', 'aria-pressed'), 'true');
    assert.match(await text(pg, '#cyNext'), /Next period expected around .*, from your last cycle\./);
    await shot(pg, '06-log-period');
    await pg.click('.sheet-h [data-act="close"]');
    assert.equal(await text(pg, '#cyLine'), 'Period, day 1');
  });

  await step('an earlier day can be opened in the log, and shows where it fell', async () => {
    await pg.click('#cyLine');
    await pg.fill('#cyD', D(-8));
    await pg.waitForSelector('#cyNow:has-text("Day 21")');
    assert.match(await text(pg, '#cyNow'), /Day 21 · Before your period \| Luteal phase/);
    assert.doesNotMatch(await text(pg, '#cyNow'), /Estimate/, 'a finished cycle is not an estimate');
    await pg.click('#cySym [data-v="bl"]');
    await pg.click('.sheet-h [data-act="close"]');
  });

  await step('it is a document of its own: nothing of it in the profile or in a day', async () => {
    await pg.waitForFunction(() => /"ps":\[/.test(localStorage.getItem('mockdb')));
    const db = await mockdb(pg),
      keys = Object.keys(db).filter(k => /"ps":\[|Slept badly|"cr"/.test(JSON.stringify(db[k])));
    assert.equal(keys.length, 1, 'kept in one document: ' + keys.join(', '));
    assert.match(keys[0], /cycle$/);
    const rec = db[keys[0]];
    assert.equal(rec.on, true);
    assert.ok(rec.at, 'when she agreed is kept');
    assert.deepEqual(rec.d[D(0)], { f: 3, s: ['cr', 'le'], n: 'Slept badly' });
  });

  await step('the calendar marks period days, and outlines the days one is expected', async () => {
    await pg.click('#fvHead [data-act="cal"]');
    // the week strip: today's date carries the mark
    await pg.waitForSelector('#calBody .cs-d.now.cyp');
    await shot(pg, '07a-calendar-week');
    await pg.click('#calBody .cs-t');
    await pg.waitForSelector('#calBody .cs.open');
    assert.equal(await pg.locator(`.cs-d.cyp[data-date="${D(0)}"]`).count(), 1);
    await pg.click('#calBody .cs-key summary');
    assert.match(await text(pg, '#calBody .cs-key'), /A period day \| A period expected\. Estimate/);
    assert.match(await text(pg, '#cyCalRow'), /Period, day 1 \| Your cycle/);
    await shot(pg, '07-calendar');
    if (!(await pg.locator(`.cs-d.cye[data-date="${D(28)}"]`).count()))
      await pg.click('[data-act="calNav"][data-n="1"]');
    await pg.waitForSelector(`.cs-d.cye[data-date="${D(28)}"]`);
    await pg.click(`.cs-d[data-date="${D(28)}"]`);
    assert.match(await text(pg, '#cyCalRow'), /Period expected \| Estimate/);
    await pg.click('#calHead [data-act="tab"]'); // the calendar is a page: back to where it was opened
  });

  await step('Progress has a Cycle view: today, her cycles, what she noticed, and what it is not for', async () => {
    await pg.click('.tabs [data-tab="today"]');
    await pg.click('#fvProgress [data-tab="progress"]');
    await pview(pg, 'cyc');
    await pg.waitForSelector('#cyTop');
    assert.match(await text(pg, '#cyTop'), /Today \| Period, day 1/);
    assert.match(await text(pg, '#cyTop'), /Next period expected around .*Estimate/);
    const list = await text(pg, '#cyList');
    assert.match(list, /Usually 28 days, from your last cycle\. Periods last about 5 days\./);
    assert.match(list, /Day 1/);
    assert.match(list, /28 days/);
    assert.match(await text(pg, '#cySyms'), /Cramps \| 1 day/);
    assert.match(await text(pg, '#cySyms'), /Bloating \| 1 day/);
    const note = await text(pg, '#cyNote');
    assert.match(note, /general guidance, not medical advice/);
    assert.match(note, /not for contraception or for planning a pregnancy/);
    assert.doesNotMatch(await text(pg, '#main'), /fertile|ovulation day/i);
    await noSideScroll(pg);
    await shot(pg, '08-cycle-view');
  });

  await step('her weight chart shades period days and the days before, and says what the shading is', async () => {
    await pview(pg, 'weight');
    await pg.waitForSelector('svg.chart .cy-band');
    assert.ok((await pg.locator('svg.chart .cy-band.period').count()) >= 2);
    assert.ok((await pg.locator('svg.chart .cy-band.pre').count()) >= 1);
    assert.match(
      await text(pg, '#cyBandNote'),
      /Period days.*The days before, when the scale often reads higher from water/,
    );
    await pg.locator('svg.chart').first().scrollIntoViewIfNeeded();
    await shot(pg, '09-weight-chart');
  });

  await step('period dates can be changed by hand: an end date, an older period, and one removed', async () => {
    await settings(pg);
    await pg.click('[data-act="cyEdit"]');
    await pg.waitForSelector('#cyEdit .cy-pr');
    assert.equal(await pg.locator('#cyEdit .cy-pr:not(.add)').count(), 2);
    assert.match(await text(pg, '#cyEdit'), /Assumed/, 'the end Ember assumed at set-up is marked');
    await pg.fill('#cyAddS', D(-57));
    await pg.click('[data-act="cyPerAdd"]');
    await pg.waitForFunction(() => document.querySelectorAll('#cyEdit .cy-pr:not(.add)').length === 3);
    // a last day before the first is refused and put back
    const first = pg.locator(`#cyEdit .cy-pr[data-s="${D(-28)}"] input`);
    await first.nth(1).fill(D(-30));
    await first.nth(1).dispatchEvent('change');
    await pg.waitForSelector('.toast:has-text("Check those dates")');
    await first.nth(1).fill(D(-25));
    await first.nth(1).dispatchEvent('change');
    await pg.waitForFunction(
      k => !/Assumed/.test(document.querySelector(`#cyEdit .cy-pr[data-s="${k}"]`).innerText),
      D(-28),
    );
    await shot(pg, '10-period-dates');
    await pg.click(`#cyEdit .cy-pr[data-s="${D(-57)}"] [data-act="cyPerDel"]`);
    await pg.waitForFunction(() => document.querySelectorAll('#cyEdit .cy-pr:not(.add)').length === 2);
    await pg.click('.sheet-h [data-act="close"]');
  });

  await step('it is still there after the app is opened again', async () => {
    await pg.reload();
    await pg.waitForSelector('.tabs [data-tab="today"]');
    await today(pg);
    await pg.waitForSelector('#cyLine');
    assert.equal(await text(pg, '#cyLine'), 'Period, day 1');
  });

  await step('without regular cycles Ember makes no predictions, and says why', async () => {
    await settings(pg);
    await pg.click('[data-act="cySetup"][data-edit="1"]');
    await pg.waitForSelector('#cySetup');
    assert.equal(await pg.locator('#cyConsent').count(), 0, 'the consent is not asked again to change an answer');
    await pg.click('#cyKind [data-val="hc"]');
    await pg.click('#cyGo');
    await pg.click('.tabs [data-tab="today"]');
    await pg.click('#fvProgress [data-tab="progress"]');
    await pview(pg, 'cyc');
    assert.match(await text(pg, '#cyWhy'), /on hormonal contraception, so Ember makes no predictions/);
    assert.equal(await pg.locator('#cyViewNext').count(), 0);
    await today(pg);
    assert.equal(await text(pg, '#cyLine'), 'Period, day 1');
    await pg.click('#fvHead [data-act="cal"]');
    await pg.click('#calBody .cs-t');
    await pg.click('[data-act="calNav"][data-n="1"]');
    await pg.waitForSelector('#calBody .cs.open');
    assert.equal(await pg.locator('.cs-d.cye').count(), 0);
    await pg.click('#calHead [data-act="tab"]');
  });

  await step('a copy can be saved, with a row a day', async () => {
    await settings(pg);
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act="cyExport"]')]);
    assert.equal(dl.suggestedFilename(), 'ember-cycle.csv');
    const fs = await import('node:fs');
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(csv, /^\uFEFF?Date,Period day,Flow,Symptoms,Note\r\n/);
    assert.match(csv, new RegExp(D(0) + ',1,Heavy,Cramps; Low energy,Slept badly'));
  });

  await step('switching it off hides it and keeps the record; one button deletes all of it', async () => {
    await pg.click('#stCycle [role="switch"]');
    await pg.waitForSelector('#stCycle [role="switch"][aria-checked="false"]');
    assert.equal(await pg.locator('#stCycleData').count(), 1, 'the record can still be saved or deleted');
    await today(pg);
    assert.equal(await pg.locator('#cyLine').count(), 0);
    await settings(pg);
    await pg.click('[data-act="cyDelete"]');
    assert.match(await text(pg, '.sheet'), /deletes every period, symptom and note/);
    await shot(pg, '11-delete');
    main = null;
    await pg.click('#cyDelGo');
    await pg.waitForSelector('.toast:has-text("Your cycle records are deleted")');
    await pg.waitForFunction(() => !/"ps":\[|Slept badly/.test(localStorage.getItem('mockdb')));
    assert.equal(await pg.locator('#stCycleData').count(), 0);
    await pg.reload();
    await pg.waitForSelector('.tabs [data-tab="today"]');
    await today(pg);
    assert.equal(await pg.locator('#cyLine').count(), 0);
    await pg.context().close();
  });

  await step('it is offered once, on a later visit, to a profile that says female', async () => {
    const p = await open({ sex: 'f', offer: true });
    await p.waitForSelector('#cyOffer', { timeout: 6000 });
    assert.match(await text(p, '#cyOffer'), /off unless you switch it on, and shown only to you/);
    await shot(p, '12-offer');
    await p.click('.sheet-f [data-act="close"]');
    await p.reload();
    await p.waitForSelector('#fvHead');
    await p.waitForTimeout(3500);
    assert.equal(await p.locator('#cyOffer').count(), 0, 'not asked a second time');
    await p.context().close();
    const m = await open({ sex: 'm', offer: true });
    await m.waitForTimeout(3500);
    assert.equal(await m.locator('#cyOffer').count(), 0, 'not offered to a profile that says male');
    await m.context().close();
  });

  await step('at 320 wide, in the dark, and on a computer, the screens hold', async () => {
    for (const [width, scheme] of [
      [320, 'dark'],
      [1280, 'light'],
    ]) {
      const p = await open({ width, scheme });
      await p.evaluate(() => window.scrollTo(0, 0));
      await settings(p);
      await p.click('#stCycle [role="switch"]');
      await p.fill('#cyS', D(-19));
      await p.click('#cyKind [data-val="reg"]');
      await shot(p, '13-set-up-' + width);
      await p.click('#cyGo');
      await p.waitForSelector('#stCycle [role="switch"][aria-checked="true"]');
      await noSideScroll(p);
      await shot(p, '14-settings-' + width);
      await p.click('[data-tab="today"]');
      await p.waitForSelector('#cyLine');
      assert.equal(await text(p, '#cyLine'), 'Day 20 · Before your period | Estimate');
      await noSideScroll(p);
      await shot(p, '15-today-' + width);
      await p.click('#cyLine');
      await p.waitForSelector('#cyStartBtn');
      await shot(p, '16-log-' + width);
      await p.click('[data-act="cyView"]');
      await p.waitForSelector('#cyTop');
      await noSideScroll(p);
      await shot(p, '17-cycle-view-' + width);
      await pview(p, 'weight');
      await p.waitForSelector('svg.chart .cy-band');
      await p.locator('#cyBandNote').scrollIntoViewIfNeeded();
      await noSideScroll(p);
      await shot(p, '18-weight-' + width);
      await p.context().close();
    }
  });

  await step('the device-only mode the older tests use has no cycle tracking anywhere', async () => {
    const p = await open({ guided: false, sex: 'f', offer: true });
    await p.waitForTimeout(3000);
    assert.equal(await p.locator('#cyOffer').count(), 0);
    assert.equal(await p.locator('#cyLine').count(), 0);
    await p.context().close();
  });

  await step('a long gap is said kindly in her Cycle view, and not to someone on contraception', async () => {
    const p = await open({});
    await settings(p);
    await p.click('#stCycle [role="switch"]');
    await p.fill('#cyS', D(-100));
    await p.click('#cyKind [data-val="reg"]');
    await p.click('#cyGo');
    await p.waitForSelector('#stCycle [role="switch"][aria-checked="true"]');
    await p.click('.tabs [data-tab="today"]');
    await p.click('#fvProgress [data-tab="progress"]');
    await pview(p, 'cyc');
    await p.waitForSelector('#cyGap');
    assert.match(
      await text(p, '#cyGap'),
      /more than 90 days.*worth mentioning to your GP.*general guidance, not a diagnosis/,
    );
    await shot(p, '19-long-gap');
    // she says she is on hormonal contraception: the line goes
    await settings(p);
    await p.click('[data-act="cySetup"][data-edit]');
    await p.click('[data-name="cyKind"][data-val="hc"]');
    await p.click('#cyGo');
    await p.click('.tabs [data-tab="today"]');
    await p.click('#fvProgress [data-tab="progress"]');
    await pview(p, 'cyc');
    await p.waitForSelector('#cyTop');
    assert.equal(await p.locator('#cyGap').count(), 0);
    await p.context().close();
  });

  await step(
    'periods are read from Apple Health only when she switches that on, and what she logged stands',
    async () => {
      const p = await open({});
      await settings(p);
      await p.click('#stCycle [role="switch"]');
      await p.fill('#cyS', D(-12));
      await p.click('#cyKind [data-val="reg"]');
      await p.click('#cyGo');
      await p.waitForSelector('#stCycle [role="switch"][aria-checked="true"]');
      assert.equal(await p.locator('#stCycleHk').count(), 0, 'not offered where there is no Apple Health');
      assert.match(await text(p, '#stCycleRem'), /can be switched on in the Ember phone app/);
      // the phone, stood in for: two periods in Apple Health, the later one the same as hers
      await p.evaluate(
        days => {
          window.__emberCycleHealth = {
            available: async () => ({ ok: true }),
            request: async () => ({ asked: true }),
            read: async () => ({ days }),
          };
        },
        [
          { date: D(-40), flow: 3, start: true },
          { date: D(-39), flow: 2, start: false },
          { date: D(-38), flow: 1, start: false },
          { date: D(-12), flow: 2, start: true },
          { date: D(-11), flow: 2, start: false },
        ],
      );
      await p.click('.tabs [data-tab="today"]');
      await settings(p);
      await p.waitForSelector('#stCycleHk');
      assert.match(
        await text(p, '#stCycleHk'),
        /What you log in Ember always stands\. Ember only reads them, and saves nothing back/,
      );
      await p.click('#stCycleHk [role="switch"]');
      await p.waitForSelector('#stCycleHk [role="switch"][aria-checked="true"]');
      await p.waitForFunction(() => /1 period added from Apple Health/.test(document.body.innerText));
      await shot(p, '26-apple-health-switch');
      await p.click('[data-act="cyEdit"]');
      await p.waitForSelector('#cyEdit .cy-pr[data-s]');
      assert.equal(await p.locator('#cyEdit .cy-pr[data-s]').count(), 2);
      assert.equal(
        await p.locator('#cyEdit .cy-pr[data-s]:has-text("Apple Health")').count(),
        1,
        'only the one that came from there is marked',
      );
      assert.equal(await p.inputValue('#cyEdit .cy-pr[data-s]:has-text("Apple Health") input >> nth=0'), D(-40));
      assert.equal(await p.inputValue('#cyEdit .cy-pr[data-s]:has-text("Apple Health") input >> nth=1'), D(-38));
      await shot(p, '27-apple-health-dates');
      // removed by hand, it does not come back at the next read
      await p.click('#cyEdit .cy-pr[data-s]:has-text("Apple Health") [data-act="cyPerDel"]');
      await p.waitForFunction(() => document.querySelectorAll('#cyEdit .cy-pr[data-s]').length === 1);
      await p.keyboard.press('Escape');
      await p.click('#stCycleHk [role="switch"]');
      await p.waitForSelector('#stCycleHk [role="switch"][aria-checked="false"]');
      await p.click('#stCycleHk [role="switch"]');
      await p.waitForSelector('#stCycleHk [role="switch"][aria-checked="true"]');
      await p.waitForFunction(() => /Nothing new in Apple Health yet/.test(document.body.innerText));
      await p.context().close();
    },
  );

  await step('her patterns: weight against the same day of her last cycle, and where her symptoms fall', async () => {
    const p = await open({});
    await settings(p);
    await p.click('#stCycle [role="switch"]');
    await p.fill('#cyS', D(-10));
    await p.click('#cyKind [data-val="reg"]');
    await p.click('#cyGo');
    await p.waitForSelector('#stCycle [role="switch"][aria-checked="true"]');
    await p.click('[data-act="cyEdit"]');
    await p.fill('#cyAddS', D(-38));
    await p.click('[data-act="cyPerAdd"]');
    await p.waitForFunction(() => document.querySelectorAll('#cyEdit .cy-pr[data-s]').length === 2);
    await p.keyboard.press('Escape');
    await p.click('.tabs [data-tab="today"]');
    await p.click('#fvProgress [data-tab="progress"]');
    await pview(p, 'cyc');
    await p.waitForSelector('#cyPat');
    const pat = await text(p, '#cyPat');
    assert.match(
      pat,
      /On day \d+ of this cycle you weigh [\d.]+ kg\. Around the same day of your last cycle \(.+\) it was [\d.]+ kg: (up|down) [\d.]+ kg|the same/,
    );
    assert.match(pat, /it does not explain it: general guidance, not a diagnosis/);
    await p.locator('#cyPat').scrollIntoViewIfNeeded();
    await noSideScroll(p);
    await shot(p, '28-patterns');
    await p.context().close();
  });

  /* ---------- the coach's side, on sample clients: Aoife shares all of it, Niamh her period days, Conor none ---------- */
  const coach = async (width, scheme = 'light') => {
    const p = await open({ width, scheme });
    await p.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
    await p.click('[data-act="modeGo"][data-m="coach"]');
    await p.waitForTimeout(600);
    if (await p.locator('[data-act="coachSetupLater"]').count()) await p.click('[data-act="coachSetupLater"]');
    return p;
  };
  const client = async (p, id) => {
    await p.click('.sheet-h [data-act="close"]').catch(() => {});
    if (await p.locator('.sb-i[data-tab="clients"]').count()) await p.click('.sb-i[data-tab="clients"]');
    await p.click(`[data-act="coClient"][data-id="${id}"] >> nth=0`);
    await p.waitForSelector('#chHd');
  };
  const sec = async (p, t) => {
    // a section inside one of the seven tabs is reached through its tab
    const inTab = { ck: 'over', well: 'prog', habits: 'prog' }[t];
    if (inTab) {
      await p.click(`[data-act="ccTab"][data-t="${inTab}"]`);
      await p.click(`[data-act="ccSub"][data-t="${t}"]`);
    } else await p.click(`[data-act="ccTab"][data-t="${t}"]`);
    await p.waitForTimeout(250);
  };
  const co = await coach(1280);
  await step(
    'a coach sees a shared cycle on the client\u2019s Overview and in Wellness, marked Sample and Estimate',
    async () => {
      await client(co, 's0');
      const about = await text(co, '#cyAbout');
      assert.match(about, /^(Period, day \d+|Day \d+ · (After a period|Mid-cycle|Before a period|Period expected))/);
      assert.match(about, /Sample/);
      await shot(co, '20-coach-overview');
      await sec(co, 'well');
      const card = await text(co, '#cvCycle');
      assert.match(card, /A sample cycle, invented on this device/);
      assert.match(card, /Next period expected .* Estimate/);
      assert.match(card, /What they noticed, last 90 days \| Cramps/);
      assert.match(card, /Their notes are never shared/);
      assert.match(card, /general guidance, not a diagnosis, it is not for contraception/);
      assert.match(card, /none of it is sent to Ember AI/);
      assert.doesNotMatch(card, /fertile|ovulation day/i);
      assert.equal((await co.locator('#cvCycle .cy-row').count()) >= 6, true);
      await co.locator('#cvCycle').scrollIntoViewIfNeeded();
      await shot(co, '21-coach-cycle-card');
    },
  );
  await step('at the first level the coach sees period days and no symptoms', async () => {
    await client(co, 's2');
    await sec(co, 'well');
    const card = await text(co, '#cvCycle');
    assert.match(card, /their period days, not their symptoms/);
    assert.equal(await co.locator('#cvCySym').count(), 0);
  });
  await step('where nothing is shared the coach sees nothing about a cycle at all, only a way to ask', async () => {
    await client(co, 's1');
    assert.equal(await co.locator('#cyAbout').count(), 0);
    assert.doesNotMatch(await text(co, '#chHd'), /cycle|period/i);
    await sec(co, 'well');
    assert.equal(await co.locator('#cvCycle').count(), 0);
    assert.doesNotMatch(await text(co, '#main'), /cycle|period/i);
    await sec(co, 'cal');
    assert.equal(await co.locator('.cal-ch.cyc, .cal-it.cyc').count(), 0);
    await sec(co, 'prog');
    assert.equal(await co.locator('#cyWtNote').count(), 0);
    assert.equal(await co.locator('#cvWeight .cy-band').count(), 0);
  });
  await step(
    'her calendar marks a period starting and the next one expected, and Progress shades the weigh-ins',
    async () => {
      await client(co, 's0');
      await sec(co, 'cal');
      await co.click('[data-name="calV"][data-val="a"]');
      await co.waitForSelector('.cal-it.cyc');
      assert.match(await text(co, '.cal-it.cyc >> nth=0'), /Period expected \| Estimate\. Sample/);
      await shot(co, '22-coach-calendar');
      await sec(co, 'prog');
      await co.waitForSelector('#cvWeight .cy-band');
      assert.match(
        await text(co, '#cyWtNote'),
        /period days.*days before one.*general guidance, not a reading of Aoife/,
      );
      await co.locator('#cvWeight').scrollIntoViewIfNeeded();
      await shot(co, '23-coach-weight');
    },
  );
  await step('a check-in in review says where in her cycle it was sent', async () => {
    await sec(co, 'ck'); // still on Aoife's page
    await co.click('[data-act="cgCkOpen"] >> nth=0');
    await co.waitForSelector('#cyCk');
    assert.match(await text(co, '#cyCk'), /^Sent on: (Period, day \d+|Day \d+ · )/);
    await shot(co, '24-coach-checkin');
  });
  await co.context().close();
  await step('the coach\u2019s cycle card holds on a phone, in the dark', async () => {
    const p = await coach(390, 'dark');
    await p.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    await p.waitForSelector('#cyAbout');
    await sec(p, 'well');
    await p.waitForSelector('#cvCycle');
    await p.locator('#cvCycle').scrollIntoViewIfNeeded();
    await noSideScroll(p);
    await shot(p, '25-coach-cycle-390-dark');
    await p.context().close();
    const w = await coach(1440);
    await client(w, 's4');
    await sec(w, 'well');
    await w.waitForSelector('#cvCycle');
    await noSideScroll(w);
    await w.context().close();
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
