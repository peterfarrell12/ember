// A person's own insights, in a real browser: what a coach is shown about a client, turned on your own diary.
// A seeded month of food and weigh-ins (prototype/test/seed.js), with the guided first run already behind.
//   node web/test/browser/mine.e2e.mjs  (after a build)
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

const server = spawn('python3', ['-m', 'http.server', '8794'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8794/index.html#today';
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
const open = async ({ width = 390, guided = true, seeds = ['seed.js'] } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  for (const f of [...seeds, 'mock.js']) await ctx.addInitScript({ path: proto + f });
  await ctx.addInitScript(g => {
    localStorage.setItem('ember:device-only', '1');
    if (g) localStorage.setItem('ember:guided', '1');
  }, guided);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP);
  if (guided) {
    await pg.waitForSelector('#hcCard');
    await pg.fill('#hcD', '12');
    await pg.fill('#hcM', '6');
    await pg.fill('#hcY', '1990');
    await pg.click('#hcCard .btn');
  }
  await pg.waitForSelector('.tabs [data-tab="today"]');
  return pg;
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
/* the first thing saved to a day can earn a badge, shown over the screen: put it away */
const award = async pg => {
  const b = pg.locator('[data-act="celeNext"]');
  await b.waitFor({ timeout: 1500 }).catch(() => {});
  while (await b.count()) await b.first().click();
};
const insights = async pg => {
  await pg.click('.tabs [data-tab="today"]');
  await pg.click('#fvProgress [data-tab="progress"]');
  await pview(pg, 'ins');
  await pg.waitForSelector('#myMaint');
};

try {
  const pg = await open();

  await step('Progress has Insights: the week, an estimate of what you burn, and week against week', async () => {
    await insights(pg);
    const burn = await text(pg, '#myMaint');
    assert.match(burn, /Estimate/i, 'marked as an estimate');
    assert.match(burn, /kcal a day would hold your weight level/);
    assert.match(burn, /Over the last \d+ logged days you ate about [\d,]+ kcal a day/);
    assert.match(burn, /Nothing changes by itself/);
    assert.ok((await pg.locator('#cvWeeks tbody tr').count()) >= 4, 'a row for each week');
    assert.match(await text(pg, '#cvGrid'), /Each day against the target you have today/);
    assert.doesNotMatch(await text(pg, '#main'), /\b(they|their|client)\b/i, 'worded for the person, not a coach');
  });

  await step('a goal with a target weight shows how far along you are, and can be marked reached', async () => {
    await pg.click('[data-act="myGoal"]');
    await pg.fill('#mgT', 'Reach 82 kg');
    await pg.fill('#mgK', '82');
    await pg.click('[data-act="myGoalSave"]');
    assert.match(await text(pg, '#myGoals'), /Reach 82 kg/);
    assert.match(await text(pg, '#myGoals'), /% of the way, now [\d.]+ kg/);
    await pg.click('[data-act="myGoalDone"]');
    assert.match(await text(pg, '#myGoals'), /Reached today/i);
  });

  await step('habits of your own are on To do today: a plain one ticks, one Ember measures ticks itself', async () => {
    await pg.click('[data-act="myHabitsEdit"] >> nth=0');
    await pg.click('[data-act="hbNew"][data-n="Hit your protein target"]');
    await pg.click('[data-act="hbDone"]');
    await pg.click('.btn[data-act="hbNew"]');
    await pg.fill('#hfN', 'Walk after dinner');
    await pg.click('[data-act="hbDays"][data-v="wk"]');
    await pg.click('[data-act="hbDays"][data-v="all"]');
    await pg.click('#hfL [data-w="2"]');
    await pg.click('[data-act="hbDone"]');
    assert.match(await text(pg, '#hbBody'), /Walk after dinner \| Every day · until/);
    await pg.click('[data-act="hbSave"]');
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#todo');
    assert.match(
      await text(pg, '#todo'),
      /Habits \| Add or change \| Walk after dinner/,
      'habits under their own heading',
    );
    // what Ember ticks by itself from a daily task is folded under one line, and stays open once it is opened;
    // a to-do linked to a figure shows that figure under Targets
    assert.match(await text(pg, '#todoSelf'), /^Ember ticks these for you \| \d$/);
    await pg.click('#todoSelf summary');
    await pg.waitForSelector('#todoSelf[open]');
    const card = await text(pg, '#todo');
    assert.match(card, /To do today/);
    assert.match(await text(pg, '#todoTg'), /Targets \| Set targets \| Hit your protein target \| 0 of 155 g protein/);
    assert.match(card, /Walk after dinner/);
    assert.doesNotMatch(card, /coach/i, 'nothing about a coach when there is none');
    await pg.click('#todo .todo-r:has-text("Walk after dinner")');
    await award(pg);
    // done, it folds under the count of what is done
    await pg.waitForSelector('#todo .todo-done .todo-r[aria-pressed="true"]:has-text("Walk after dinner")', {
      state: 'attached',
    });
    assert.match(await text(pg, '#todo .todo-done summary'), /1 done/);
    // a tap on the measured one goes to where it is done: the Add sheet
    await pg.click('#todo .todo-r:has-text("Hit your protein target")');
    await pg.waitForSelector('.sheet');
    await pg.evaluate(() => {
      const b = document.createElement('button');
      b.dataset.act = 'close';
      document.body.appendChild(b);
      b.click();
      b.remove();
    });
    await pg.waitForTimeout(350);
    assert.equal(
      await pg.locator('#todo .todo-r[aria-pressed="true"]:has-text("Hit your protein target")').count(),
      0,
      'the measured one is not ticked by hand',
    );
  });

  await step(
    'an amount fills a ring, a weekly habit counts the week, and each habit has a page of its own',
    async () => {
      await pg.click('[data-act="myHabitsEdit"] >> nth=0');
      await pg.click('.btn[data-act="hbNew"]');
      await pg.fill('#hfN', 'Drink water');
      await pg.click('#hfC [data-k="amt"]');
      await pg.fill('#hfAm', '3');
      await pg.fill('#hfU', 'glasses');
      await pg.click('[data-act="hbDone"]');
      await pg.click('.btn[data-act="hbNew"]');
      await pg.fill('#hfN', 'Go to the gym');
      await pg.click('#hfX [data-x="2"]');
      await pg.click('#hfT [data-k="eve"]');
      await pg.click('[data-act="hbDone"]');
      const list = await text(pg, '#hbBody');
      assert.match(list, /Drink water \| Every day · 3 glasses a day/);
      assert.match(list, /Go to the gym \| 2 times a week · evening/);
      await pg.click('[data-act="hbSave"]');
      await pg.waitForSelector('#todo .todo-g');
      assert.match(await text(pg, '#todo'), /Evening \| Go to the gym \| 0 of 2 this week/i, 'laid out by time of day');
      // the amount: a ring, one tap at a time
      const water = '#todo .todo-r:has-text("Drink water")';
      assert.equal(await pg.locator(water + ' .hb-ring').count(), 1);
      await pg.click(water);
      assert.match(await text(pg, water), /1 of 3 glasses/);
      assert.equal(
        await pg.locator(water + '[aria-pressed="true"]').count(),
        0,
        'not done until the amount is reached',
      );
      await pg.click(water);
      await pg.click(water);
      await award(pg);
      await pg.waitForSelector('#todo .todo-done .todo-r[aria-pressed="true"]:has-text("Drink water")', {
        state: 'attached',
      });
      // the weekly one: once is one of two, and the week is not met yet
      await pg.click('#todo .todo-r:has-text("Go to the gym")');
      await award(pg);
      if (!(await pg.locator('#todo .todo-done[open]').count())) await pg.click('#todo .todo-done summary');
      assert.match(await text(pg, '#todo .todo-done'), /Go to the gym \| 1 of 2 this week/);
      // its page: the runs, the month, and a note nobody else sees
      await pg.click('#todo .todo-w:has-text("Drink water") .todo-i');
      await pg.waitForSelector('#hbPage .hb-grid');
      const page = await text(pg, '#hbPage');
      assert.match(page, /Drink water/);
      assert.match(page, /1 \| day in a row/);
      assert.match(page, /3 of 3 glasses today/);
      assert.match(page, /Only you see your notes\. They are not sent to your coach or to Ember AI\./);
      assert.equal(await pg.locator('#hbPage .hg-c.on.now').count(), 1, 'today is marked done in the month');
      await pg.fill('#hbNote', 'Easy with a bottle on the desk');
      await pg.locator('#hbNote').blur();
      await pg.click('.sheet [data-act="close"]');
      await pg.click('#todo .todo-w:has-text("Drink water") .todo-i');
      await pg.waitForSelector('#hbNote');
      assert.equal(await pg.inputValue('#hbNote'), 'Easy with a bottle on the desk');
      // one less, from the page, and it is no longer done
      await pg.click('#hbPage [data-act="hbTick"][data-by="-1"]');
      assert.match(await text(pg, '#hbPage'), /2 of 3 glasses today/);
      await pg.click('.sheet [data-act="close"]');
      assert.equal(await pg.locator(water + '[aria-pressed="true"]').count(), 0);
    },
  );

  await step('streak freezes are explained, and Habits under Progress shows how each is going', async () => {
    await pg.click('#hbFr');
    const fr = await text(pg, '.sheet');
    assert.match(fr, /Streak freezes/);
    assert.match(fr, /covers a practise day you miss/);
    assert.match(fr, /every seven days in a row/);
    await pg.click('.sheet [data-act="close"]');
    await pg.click('[data-act="hbView"]');
    await pg.waitForSelector('#hbCards .hb-card');
    assert.match(await pg.innerText('#nvProgress'), /Habits/);
    assert.equal(await pg.locator('#hbCards .hb-card').count(), 4);
    assert.match(await text(pg, '#hbCards'), /Go to the gym \| Your own · 2 times a week/);
    assert.equal(await pg.locator('#hbCards .hb-card >> nth=0').locator('.hb-wk i').count(), 8, 'eight weeks');
    // this week, every habit on one grid of seven days
    assert.match(await text(pg, '#hbMyWeek'), /This week \| \d+ of \d+ done/);
    assert.equal(await pg.locator('#hbMyWeek .hbg-r').count(), 4);
    assert.equal(await pg.locator('#hbMyWeek .hbg-r >> nth=0').locator('.hbw-c').count(), 7);
    assert.equal(
      await pg.locator('#hbMyWeek button.hbw-c').count(),
      0,
      'nothing to message here: the days are not buttons',
    );
    assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/mine-habits-week.png', fullPage: true });
    await pg.click('#hbCards .hb-card:has-text("Walk after dinner")');
    await pg.waitForSelector('#hbPage .hb-grid');
    await pg.click('.sheet [data-act="close"]');
    await pg.click('.tabs [data-tab="today"]');
  });

  await step(
    'the daily check-in: the week on Today, Log my day a card at a time, a number and a rating of your own',
    async () => {
      await pg.click('.tabs [data-tab="today"]');
      await pg.click('[data-act="myHabitsEdit"] >> nth=0');
      await pg.click('.btn[data-act="hbNew"]');
      await pg.fill('#hfN', 'Rate your sleep');
      await pg.click('#hfC [data-k="rate"]');
      assert.equal(await pg.locator('#hfPv').count(), 0, 'no picture of the card for your own');
      await pg.click('#hfT [data-k="am"]');
      await pg.click('[data-act="hbDone"]');
      await pg.click('.btn[data-act="hbNew"]');
      await pg.fill('#hfN', 'Hours slept');
      await pg.click('#hfC [data-k="num"]');
      await pg.fill('#hfNu', 'hours');
      await pg.click('[data-act="hbDone"]');
      assert.match(await text(pg, '#hbBody'), /Rate your sleep \| Every day · a rating out of 5 · morning/);
      assert.match(await text(pg, '#hbBody'), /Hours slept \| Every day · a number each day, in hours/);
      await pg.click('[data-act="hbSave"]');
      // the week as seven rings, today marked, and what Ember ticks by itself under its own heading
      await pg.waitForSelector('#todo #ydWeek');
      assert.equal(await pg.locator('#ydWeek .yd-d').count(), 7);
      assert.equal(await pg.locator('#ydWeek .yd-d.now').count(), 1);
      assert.match(await text(pg, '#todo'), /Morning \| Rate your sleep \| A rating out of 5/i);
      assert.match(await text(pg, '#todo'), /Hours slept \| A number in hours/);
      assert.match(await text(pg, '#todoSelf'), /Ember ticks these for you/i);
      const before = +(await pg.locator('#ydWeek .yd-d.now b').innerText());
      // Log my day: the morning's questions first
      await pg.click('#ldGo');
      await pg.waitForSelector('#ld .ld-card');
      assert.match(
        await text(pg, '#ld .ld-card'),
        /Your own · Every day \| Rate your sleep[\s\S]*Kept in your diary\. Only you see it\./,
      );
      assert.doesNotMatch(await text(pg, '#ld'), /coach/i);
      const steps = await pg.locator('#ld .ld-dots i').count();
      assert.match(await text(pg, '#ldAt'), new RegExp('^\\d of ' + steps + '$'));
      await pg.click('#ld [data-act="ldVal"][data-v="4"]');
      await award(pg);
      // the evening's and the any-time ones follow; step on to the number
      for (let i = 0; i < steps && !(await pg.locator('#ldN').count()); i++) await pg.click('#ldSkip');
      assert.match(await text(pg, '#ld .ld-card'), /Hours slept/);
      await pg.click('#ld [data-act="ldNum"]');
      await pg.waitForTimeout(300);
      assert.equal(await pg.locator('#ldN').count(), 1, 'nothing typed: it stays on the card');
      await pg.fill('#ldN', '7,5');
      await pg.click('#ld [data-act="ldNum"]');
      await award(pg);
      // the rest are skipped to the end, which says where the day stands
      for (let i = 0; i < steps && !(await pg.locator('#ldEnd').count()); i++) await pg.click('#ldSkip');
      await pg.waitForSelector('#ldEnd');
      const end = await text(pg, '#ldEnd');
      assert.match(end, /Today is logged \| \d+ of \d+ done/);
      assert.match(end, /in a row on .+\. \| \d+ more days? to \d+ in a row\./);
      assert.match(end, /streak freezes? ready|A streak freeze covered/);
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/mine-log-my-day-end.png' });
      await pg.click('#ldDone');
      assert.equal(+(await pg.locator('#ydWeek .yd-d.now b').innerText()), before + 2, 'two more done today');
      if (!(await pg.locator('#todo .todo-done[open]').count())) await pg.click('#todo .todo-done summary');
      assert.match(await text(pg, '#todo .todo-done'), /Rate your sleep \| 4 out of 5/);
      assert.match(await text(pg, '#todo .todo-done'), /Hours slept \| 7\.5 hours/);
      // its page: today's answer, and the answers as a line with start, average and latest
      await pg.click('#todo .todo-w:has-text("Hours slept") .todo-i');
      await pg.waitForSelector('#hbVal');
      assert.equal(await pg.inputValue('#hbAnsN'), '7.5');
      assert.match(
        await text(pg, '#hbVal'),
        /Your numbers \| 7 days \| 30 days \| 90 days \| 7\.5 \| start \| 7\.5 \| average \| 7\.5 \| latest/,
      );
      await pg.fill('#hbAnsN', '8');
      await pg.click('[data-act="hbAnsNum"]');
      await pg.waitForFunction(() =>
        /8 \| latest|8\s+latest/.test(document.querySelector('#hbVal').innerText.replace(/\n+/g, ' | ')),
      );
      await award(pg);
      await pg.click('.sheet [data-act="close"] >> nth=-1');
      await pg.waitForSelector('#hbVal', { state: 'detached' });
    },
  );

  await step(
    'habits are on the calendar: under the day, which opens them, and as a ring on the week and the month',
    async () => {
      await pg.click('#fvHead [data-act="cal"]');
      await pg.waitForSelector('#calBody .cs');
      const row = '#calDayB .cs-grp:has-text("Habits") .ag';
      assert.equal(await pg.locator(row).count(), 1, "today's habits under the day");
      assert.match(await text(pg, row), /Habits \| \d of \d done · Go to the gym 1 of 2 this week/);
      await pg.click(row + ' [data-act="hbDayOpen"]');
      await pg.waitForSelector('#hbDay');
      assert.match(await text(pg, '#hbDay'), /Walk after dinner \| Done[\s\S]*Go to the gym \| 1 of 2 this week/);
      await pg.click('.sheet:has(#hbDay) [data-act="close"]');
      assert.equal(await pg.locator('#calBody .cs-d.now[class*="r-"]').count(), 1, 'a ring on a day with habits');
      await pg.click('#calBody .cs-t');
      await pg.waitForSelector('#calBody .cs.open');
      assert.ok((await pg.locator('#calBody .cs-d[class*="r-"]').count()) >= 2, 'rings across the month');
      await pg.click('#calHead [data-act="tab"]'); // the calendar is a page: back to Overview
    },
  );

  /* a week's run with yesterday missed, opened at an hour of the test's choosing */
  const openMissed = async hour => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript({ path: proto + 'seed.js' });
    await ctx.addInitScript(() => {
      if (localStorage.getItem('hbSeeded')) return;
      const db = JSON.parse(localStorage.getItem('mockdb') || '{}'),
        p = db['data/users/u_test123/profile'],
        D = n => {
          const d = new Date();
          d.setDate(d.getDate() - n);
          return (
            d.getFullYear() +
            '-' +
            String(d.getMonth() + 1).padStart(2, '0') +
            '-' +
            String(d.getDate()).padStart(2, '0')
          );
        };
      p.habits = [{ id: 'm1', n: 'Walk after dinner', why: '', days: [], from: D(10), to: '' }];
      p.hbd = { m1: [8, 7, 6, 5, 4, 3, 2].map(D) };
      p.hbs = D(2);
      p.fr = 1;
      localStorage.setItem('mockdb', JSON.stringify(db));
      localStorage.setItem('hbSeeded', '1');
      localStorage.setItem('ember:device-only', '1');
      localStorage.setItem('ember:guided', '1');
    });
    await ctx.addInitScript({ path: proto + 'mock.js' });
    const p2 = await ctx.newPage();
    p2.on('pageerror', e => errs.push(String(e)));
    const at = new Date();
    at.setHours(hour, 5, 0, 0);
    await p2.clock.install({ time: at });
    await p2.goto(APP);
    await p2.waitForSelector('#hcCard');
    await p2.fill('#hcD', '12');
    await p2.fill('#hcM', '6');
    await p2.fill('#hcY', '1990');
    await p2.click('#hcCard .btn');
    return p2;
  };
  await step('a missed practise day: open until midday the next day, then covered by a streak freeze', async () => {
    // in the morning yesterday can still be ticked, the run stands, and no freeze is spent
    const am = await openMissed(10);
    await am.waitForSelector('#todoY');
    assert.match(await text(am, '#todoY'), /^Yesterday, open until midday \| 1$/, 'folded to one line');
    await am.click('#todoY summary');
    assert.match(
      await text(am, '#todoY'),
      /Yesterday, open until midday \| 1 \| Walk after dinner \| Keeps your run of 7/,
    );
    assert.match(await text(am, '#hbFr'), /1/);
    await am.click('#todoY [data-act="hbTick"]');
    await am.waitForSelector('#todoY', { state: 'detached' });
    await award(am);
    await am.click('#todo .todo-w:has-text("Walk after dinner") .todo-i');
    await am.waitForSelector('#hbPage .hb-grid');
    assert.match(await text(am, '#hbPage'), /8 \| days in a row/);
    assert.equal(await am.locator('#hbPage .hg-c.ice').count(), 0);
    await am.context().close();
    // after midday the day has closed: the freeze covers it, says so, and the run carries on
    const pm = await openMissed(13);
    await pm.waitForSelector('#cele .cele');
    const said = await text(pm, '#cele');
    assert.match(said, /Streak freeze used/);
    assert.match(
      said,
      /It covered \w+day\. Your run of 7 on Walk after dinner is safe\. None left: seven days in a row earns another\./,
    );
    await pm.click('[data-act="celeNext"]');
    await pm.waitForSelector('#todo');
    assert.equal(await pm.locator('#todoY').count(), 0, 'yesterday is closed');
    assert.match(await text(pm, '#hbFr'), /0/);
    await pm.click('#todo .todo-w:has-text("Walk after dinner") .todo-i');
    await pm.waitForSelector('#hbPage .hb-grid');
    assert.match(await text(pm, '#hbPage'), /7 \| days in a row/);
    assert.equal(await pm.locator('#hbPage .hg-c.ice').count(), 1, 'the covered day shows in the month');
    await pm.click('.sheet [data-act="close"]');
    // ticking today makes eight: the covered day did not break it
    await pm.click('#todo .todo-r:has-text("Walk after dinner")');
    await award(pm);
    await pm.click('#todo .todo-done summary');
    await pm.click('#todo .todo-w:has-text("Walk after dinner") .todo-i');
    await pm.waitForSelector('#hbPage .hb-grid');
    assert.match(await text(pm, '#hbPage'), /8 \| days in a row/);
    await pm.context().close();
  });

  await step('how you feel: switched on by the person, three taps on Today, kept in the diary', async () => {
    assert.equal(await pg.locator('#pulseCard').count(), 0, 'not asked until it is switched on');
    await insights(pg);
    await pg.click('[data-act="myPulseFlip"]');
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#pulseCard');
    assert.doesNotMatch(await text(pg, '#pulseCard'), /coach/i, 'nothing about a coach when there is none');
    for (const k of ['m', 'e', 'h']) await pg.click(`[data-act="pulseSet"][data-k="${k}"][data-n="4"]`);
    await pg.waitForSelector('button#pulseCard');
    assert.match(await text(pg, '#pulseCard'), /How you feel today \| Mood 4 · Energy 4 · Hunger 4 out of 5/);
    await insights(pg);
    assert.match(await text(pg, '#myPulse'), /Mood \| 4\.0/);
  });

  await step('calories for training days: not under the lowest target Ember sets, then used', async () => {
    await pg.click('[data-act="myTrainKcal"]');
    await pg.fill('#mtK', '900');
    await pg.click('[data-act="myTrainKcalSave"]');
    assert.equal(await pg.locator('#mtK').count(), 1, 'a figure under the floor is not saved');
    await pg.fill('#mtK', '2300');
    await pg.click('[data-act="myTrainKcalSave"]');
    await pg.waitForFunction(() => /2,300 kcal on the days you train/.test(document.querySelector('#main').innerText));
  });

  await step('a report of your own over 4, 8 or 12 finished weeks', async () => {
    await pg.click('[data-act="myReport"]');
    await pg.waitForSelector('[data-act="myReportShare"]');
    const sheet = await text(pg, '.scrim >> nth=-1');
    assert.match(sheet, /Your 8 weeks/);
    assert.match(sheet, /Weight \| [\d.]+ kg to [\d.]+ kg/);
    assert.match(sheet, /Nothing is sent anywhere unless you share it/);
    await pg.click('.scrim >> nth=-1 >> .seg button >> nth=0');
    await pg.waitForFunction(() => /Your 4 weeks/.test(document.body.innerText));
    await pg.click('.scrim >> nth=-1 >> [data-act="close"]');
  });

  await step('Today leads with one thing worth knowing, which opens Insights', async () => {
    await pg.click('.tabs [data-tab="today"]');
    await pg.waitForSelector('#insightStrip');
    assert.match(await text(pg, '#insightStrip'), /Worth knowing/);
    await pg.click('#insightStrip');
    await pg.waitForSelector('#myMaint');
  });

  await step(
    'Overview: targets, the nutrition tile with fibre, To do today, progress, in that order, and no doors a tab has',
    async () => {
      for (const w of [390, 320]) {
        const p = await open({ width: w });
        const main = await text(p, '#main');
        assert.match(
          await text(p, '#fvNutrition'),
          /Protein[\s\S]*Carbs[\s\S]*Fat[\s\S]*Fibre \| \d+ \| ?\/ 30 g|Protein[\s\S]*Carbs[\s\S]*Fat[\s\S]*Fibre \| \d+ \/ 30 g/,
          'fibre is the fourth bar',
        );
        assert.match(await p.getAttribute('#fvNutrition', 'aria-label'), /fibre \d+ of 30 g, the guideline for adults/);
        assert.equal(await p.locator('#quick').count(), 0, 'the quick trackers gave way to the plus');
        assert.doesNotMatch(
          main,
          /Daily quests|Training, rehab and recovery|Review and questions/,
          'no doors a tab already has',
        );
        const tops = await p.evaluate(() =>
          ['#fvTargets', '#fvNutrition', '#todo', '#fvProgress'].map(q => {
            const e = document.querySelector(q);
            return e ? e.getBoundingClientRect().top : -1;
          }),
        );
        assert.ok(
          tops.every(t => t >= 0),
          'every part is there: ' + tops,
        );
        assert.deepEqual(
          [...tops].sort((a, b) => a - b),
          tops,
          'in order: ' + tops,
        );
        assert.ok(
          (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0,
          'fits at ' + w,
        );
        if (w === 390) {
          // water is two taps from any screen: the plus, then Water
          await p.click('#chipAdd');
          await p.click('#quickAdd .qa-t[data-to="waterSheet"]');
          await p.waitForFunction(() => /Glass[\s\S]*Bottle/.test(document.querySelector('.sheet')?.innerText || ''));
        }
        await p.context().close();
      }
    },
  );

  await step('To do today folds to one line, stays as it was left, and opens again', async () => {
    const p = await open();
    await p.waitForSelector('#todo #todoFold[aria-expanded="true"]');
    assert.ok(await p.locator('#todo .todo-r').count(), 'open to begin with');
    await p.click('#todoFold');
    await p.waitForSelector('#todo.min');
    assert.equal(await p.locator('#todo .todo-r').count(), 0);
    assert.match(await text(p, '#todo'), /^To do today \| (?:\d \| )?0 of \d+ done \| \d+ that tick themselves to do$/);
    // another screen and back: still folded
    await p.click('.tabs [data-tab="today"]');
    await p.click('#fvProgress [data-tab="progress"]');
    await p.click('.tabs [data-tab="today"]');
    await p.waitForSelector('#todo.min');
    await p.click('#todo .todo-min');
    await p.waitForSelector('#todo #todoFold[aria-expanded="true"]');
    assert.ok(await p.locator('#todo .todo-r').count());
    await p.context().close();
  });

  await step('nothing is wider than the screen at 320 px', async () => {
    const p = await open({ width: 320 });
    await insights(p);
    assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    await p.context().close();
  });

  await step('on a computer: sections down the side, cards in columns, and a search that finds a food', async () => {
    const p = await open({ width: 1280 });
    await p.waitForSelector('body.mew .sb-i[data-tab="train"]');
    assert.equal(await p.locator('nav.tabs .fab').count(), 0, 'the tab bar is the side bar here');
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.mw')).columnCount), '2');
    await p.click('.sb-i[data-tab="train"]');
    await p.waitForSelector('.sb-i[data-tab="train"][aria-current="page"]');
    await p.click('.sb-i[data-act="myInsightsOpen"]');
    await p.waitForSelector('#myMaint');
    await p.keyboard.press('Control+k');
    await p.fill('#ckQ', 'chicken');
    await p.waitForSelector('#ckList .ck-i');
    assert.match(await text(p, '#ckList'), /chicken/i);
    await p.keyboard.press('Enter');
    await p.waitForSelector('#q');
    assert.match(await p.inputValue('#q'), /chicken/i, 'the food is searched for in the Add dialog');
    assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    // a narrow window is the phone layout again
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForSelector('nav.tabs .fab');
    assert.equal(await p.evaluate(() => document.body.classList.contains('mew')), false);
    await p.context().close();
  });

  await step('search leads with what was had before, and an amount typed in front sets how much', async () => {
    // seed3 is a diary with foods logged many times
    const p = await open({ seeds: ['seed.js', 'seed3.js'] });
    await p.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
    await p.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
    await p.waitForSelector('#q');
    const rows = () =>
      p.evaluate(() =>
        [...document.querySelectorAll('#addList .grp, #addList .frow')].map(x =>
          x.classList.contains('grp')
            ? '# ' + x.textContent
            : x.querySelector('.n').textContent + ' | ' + x.querySelector('.ell').textContent,
        ),
      );
    // the opening lists are one list, each row saying why it is there, and protein left sits beside calories left
    await p.waitForSelector('#addOne');
    assert.deepEqual(
      (await rows()).filter(x => x[0] === '#' && !/^# Common at /.test(x)), // shown last, while they have few of their own
      [],
      'no headings over the opening list',
    );
    assert.match(await p.innerText('#addOne'), /Usual (breakfast|lunch|dinner|snacks)/);
    assert.match(await p.innerText('#addLeft'), /kcal · [\d,]+ g protein left/);
    await p.fill('#q', 'chick');
    await p.waitForSelector('#addHad');
    let r = await rows();
    assert.equal(r[0], '# Had before');
    assert.match(r[1], /^Chicken breast, grilled \| .*\d+ times$/, r[1]);
    assert.equal(r.filter(x => x.startsWith('Chicken breast, grilled |')).length, 1, 'not listed a second time below');
    // grams typed in front replace the usual amount, on the food had before too
    await p.fill('#q', '200g chicken breast');
    await p.waitForFunction(() => /200 g/.test(document.querySelector('#addList .frow .ell')?.textContent || ''));
    r = await rows();
    assert.match(r[1], /^Chicken breast, grilled \| 200 g/, r[1]);
    // a count is that many of the everyday portion
    await p.fill('#q', '2 eggs');
    await p.waitForFunction(() => /^Egg/.test(document.querySelector('#addList .frow .n')?.textContent || ''));
    r = (await rows()).filter(x => x[0] !== '#');
    assert.match(r[0], /^Egg, boiled \| 2 medium eggs · 100 g$/, r[0]);
    // one food with its amount is not offered to Ember AI as a meal; a list of foods still is
    assert.equal(await p.locator('[data-act="sayQ"]').count(), 0);
    await p.fill('#q', '2 eggs and toast');
    await p.waitForSelector('[data-act="sayQ"]');
    // a product whose name starts with a number is searched as typed
    await p.fill('#q', '7 up');
    await p.waitForFunction(() => /7 ?up/i.test(document.querySelector('#addList .frow .n')?.textContent || ''));
    assert.ok(!(await rows()).some(x => /7 × /.test(x)));
    // the plus logs the amount typed
    await p.fill('#q', '3 eggs');
    await p.waitForFunction(() =>
      /3 medium eggs/.test(document.querySelector('#addList .frow .ell')?.textContent || ''),
    );
    await p.click('#addList .frow .qadd');
    // protein sits under the calories on every row (the Add sheet stays open after the plus)
    await p.fill('#q', 'chick');
    await p.waitForSelector('#addHad');
    assert.match(await p.innerText('#addList .frow .k'), /kcal\s*\d+ g protein/);
    // the high protein filter keeps the foods with at least a fifth of their calories from protein
    await p.fill('#q', 'yogurt');
    await p.waitForSelector('#addHp');
    const all = await p.locator('#addList .frow').count();
    await p.click('[data-act="addHp"]');
    await p.waitForFunction(n => document.querySelectorAll('#addList .frow').length < n, all);
    assert.ok((await p.locator('#addList .frow').count()) > 0);
    await p.click('[data-act="addHp"]');
    // snacks and drinks can be browsed, and a pint is a pint
    await p.fill('#q', '');
    await p.click('[data-seg="addTab"] [data-val="browse"]');
    await p.click('[data-act="addGrp"][data-k="snack"]');
    const snacks = await p.innerText('#addBrowse');
    assert.match(snacks.replace(/\s+/g, ' '), /Stout .*1 pint · 568 ml/);
    assert.match(snacks.replace(/\s+/g, ' '), /Spirits .*1 measure · 35.5 ml/);
    assert.match(snacks.replace(/\s+/g, ' '), /Hot chocolate, with semi-skimmed milk .*1 mug · 260 ml/);
    // and so can what is bought ready to eat
    await p.click('[data-act="addGrp"][data-k="out"]');
    assert.match((await p.innerText('#addBrowse')).replace(/\s+/g, ' '), /Chipper chips .*1 regular bag · 300 g/);
    await p.click('.sheet [data-act="close"]');
    await p.waitForFunction(() => !document.querySelector('#addBody'));
    // a celebration waits until the Add sheet has closed
    await award(p);
    // the three eggs are in the diary, on Nutrition, at their weight
    await p.click('.tabs [data-tab="nutrition"]');
    await p.waitForSelector('#nvDiary .nv-e');
    assert.match((await p.innerText('#nvDiary')).replace(/\s+/g, ' '), /Egg, boiled.{0,40}150 g/);
    // a food in the diary is swapped for another at the same weight, and Undo puts the first one back
    await p.click('#nvDiary .nv-e:has-text("Egg, boiled")');
    await p.click('#fdSwap');
    await p.fill('#q', 'turkey breast');
    await p.waitForFunction(() =>
      /^Turkey breast/.test(document.querySelector('#addList .frow .n')?.textContent || ''),
    );
    await p.click('#addList .frow .res');
    await p.waitForFunction(() => /Turkey breast, grilled/.test(document.querySelector('#nvDiary').innerText));
    assert.match((await p.innerText('#nvDiary')).replace(/\s+/g, ' '), /Turkey breast, grilled.{0,40}150 g/);
    assert.doesNotMatch(await p.innerText('#nvDiary'), /Egg, boiled/);
    await p.click('#toasts [data-act="undoRemove"]');
    await p.waitForFunction(() => /Egg, boiled/.test(document.querySelector('#nvDiary').innerText));
    // a meal saved from the diary is found by what is in it
    // the egg went to whichever meal the hour suggests, so open that meal's menu, not the first
    const eggMeal = await p.evaluate(() => {
      let el = [...document.querySelectorAll('#nvDiary .nv-e')].find(e => /Egg, boiled/.test(e.textContent));
      while (el && !el.querySelector('[data-act="mealMenu"]')) el = el.parentElement;
      return el.querySelector('[data-act="mealMenu"]').dataset.meal;
    });
    await p.click(`[data-act="mealMenu"][data-meal="${eggMeal}"]`);
    await p.click('.menu [data-act="saveMeal"]');
    await p.fill('#reName', 'Usual start');
    await p.click('[data-act="saveRecipe"]');
    await p.waitForFunction(() => !document.querySelector('#reName'));
    await award(p);
    for (let i = 0; i < 4 && (await p.locator('.sheet [data-act="close"]').count()); i++) {
      await p.click('.sheet [data-act="close"] >> nth=-1');
      await p.waitForTimeout(350);
    }
    await p.click('.fab[data-act="add"], #chipAdd:not(.hide), .sb-log');
    await p.click('#quickAdd .qa-t[data-to="add"]', { timeout: 1500 }).catch(() => {});
    await p.fill('#q', 'egg');
    await p.waitForSelector('#addInside');
    assert.match(
      (await p.innerText('#addInside + .list')).replace(/\s+/g, ' '),
      /Usual start .*1 serving · \d+ g · with Egg, boiled/,
    );
    await p.click('.sheet [data-act="close"]');
    // the day is copied to tomorrow from the meal's menu, and the toast opens that day
    await p.click('[data-act="mealMenu"]');
    await p.click('.menu [data-act="copyTo"]:not([data-meal])');
    await p.waitForSelector('#cpGo');
    assert.match(await p.innerText('#cpGo'), /Copy to Tomorrow/);
    // a second day ticked repeats it across the week
    await p.click('#cpDays .chipb[aria-pressed="false"] >> nth=-1');
    assert.match(await p.innerText('#cpGo'), /Copy to 2 days/);
    await p.click('#cpGo');
    assert.match(await p.innerText('#toasts'), /copied to 2 days/);
    await p.click('#toasts [data-act="goDate"]');
    await p.waitForFunction(() => /Tomorrow/.test(document.querySelector('.datenav .d')?.textContent || ''));
    assert.match(await p.innerText('#nvDiary'), /Egg, boiled/);
    await p.context().close();
  });

  await step('the device-only mode the older tests use keeps the four Progress views', async () => {
    const p = await open({ guided: false });
    await p.click('.tabs [data-tab="today"]');
    await p.click('.tabs [data-tab="progress"]');
    await p.waitForSelector('[data-act="pview"][data-v="train"]');
    assert.equal(await p.locator('[data-act="pview"][data-v="ins"]').count(), 0);
    assert.equal(await p.locator('#insightStrip').count(), 0);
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
