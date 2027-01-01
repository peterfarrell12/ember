// The coach's workspace on sample clients, in a real browser, as someone with an account sees it (the guided
// first run already behind): check-ins in action, and where each client stands with theirs.
//   node web/test/browser/desk.e2e.mjs  (after a build)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

/* the Library with everything in it: from Programmes in the side bar on a computer, from More on a phone
   (the device-only frame still has a Library tab) */
const toLibrary = async pg => {
  if (await pg.locator('nav.tabs [data-tab="library"]').count()) return pg.click('nav.tabs [data-tab="library"]');
  if (await pg.locator('nav.tabs [data-tab="more"]').count()) {
    await pg.click('nav.tabs [data-tab="more"]');
    return pg.click('#dhShort [data-tab="library"]');
  }
  await pg.click('nav.tabs [data-tour="nav.ltrain"]');
  await pg.click('#lbRail [data-act="lbShelf"][data-s=""]');
};
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8792'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8792/index.html#today';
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
  await pg.waitForSelector('.tabs [data-tab="today"], .sb-i');
  await pg.click('#chipYou:not(.hide), .tabs [data-tab="you"]');
  await pg.click('[data-act="modeGo"][data-m="coach"]');
  await pg.waitForTimeout(600);
  if (await pg.locator('[data-act="coachSetupLater"]').count()) await pg.click('[data-act="coachSetupLater"]');
  return pg;
};
const shot = async (pg, name) => process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
/* a section that sits inside one of a client's seven tabs: its tab first, then the section under it */
const SEC_IN = { ck: 'over', sum: 'prog', well: 'prog', habits: 'prog', files: 'notes', bill: 'notes' };
const sec = async (pg, t) => {
  await pg.click(`[data-act="ccTab"][data-t="${SEC_IN[t]}"]`);
  await pg.click(`[data-act="ccSub"][data-t="${t}"]`);
};

try {
  const pg = await coach(1280);

  await step('the clients table says where each client stands with their check-in', async () => {
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.waitForSelector('#cdBody tr');
    assert.match(await pg.innerText('#cdHead'), /Check-in/);
    const t = await pg.innerText('#cdBody');
    assert.match(t, /Aoife Brennan[\s\S]*To answer\s+Sent /);
    assert.match(t, /Niamh Kilroy[\s\S]*Late\s+Last /);
    // sorted by it, the ones to answer come first
    await pg.click('[data-act="cdSort"][data-k="ck"]');
    const first = await pg.innerText('#cdBody tr >> nth=0');
    assert.match(first, /To answer/);
    await shot(pg, 'desk-clients');
  });

  await step('the side bar counts what is waiting, and the Check-ins page is a queue, marked Sample', async () => {
    const n = +(await pg.innerText('.sb-i[data-tab="inbox"] .sb-n'));
    assert.ok(n >= 2, n + ' waiting');
    await pg.click('.sb-i[data-tab="inbox"]');
    await pg.waitForSelector('.ckq-list .ckq-row');
    await shot(pg, 'desk-inbox');
    assert.equal(await pg.locator('.ckq-list .ckq-row').count(), n);
    const t = await text(pg, '#main');
    assert.match(
      t,
      new RegExp(`Check-ins \\| Week of [^|]*· ${n} to answer[\\s\\S]*Schedules \\| Review the oldest first`),
    );
    assert.match(t, /To answer \d+ \| Late \d+ \| Still to come \d+ \| Replied \d+/);
    // each row says what came with it and what stands out, counted from what the client shares
    assert.match(
      await text(pg, '.ckq-list'),
      /Aoife Brennan \| Sample[\s\S]*Weekly check-in, week of [^|]*\| Weight [^|]*\|[\s\S]*Calories \d+% on target/,
    );
    assert.ok(await pg.locator('.ckq-list .ckq-fl').count(), 'flags on the rows');
    // on a computer the first is open beside the list, and J moves to the next
    await pg.waitForSelector('.ckq-pv [data-act="cgInboxOpen"]');
    const first = await text(pg, '.ckq-pv h2');
    await pg.keyboard.press('j');
    await pg.waitForFunction(f => document.querySelector('.ckq-pv h2').innerText !== f, first);
    await pg.keyboard.press('k');
    await pg.waitForFunction(f => document.querySelector('.ckq-pv h2').innerText === f, first);
    // the week, a day at a time
    assert.equal(await pg.locator('.ckq-days .ckq-day').count(), 7);
    // the late ones are a tab of their own, with Remind in the coach's own words
    await pg.click('.ckq-tabs [data-act="ckqTab"][data-k="late"]');
    assert.match(await text(pg, '.ckq-list'), /Niamh Kilroy \| Sample[\s\S]*Late/);
    await pg.click('.ckq-list [data-act="ckqRemind"]');
    await pg.waitForSelector('#ckqRemT');
    assert.match(await pg.inputValue('#ckqRemT'), /^Hi Niamh, /);
    await pg.click('[data-act="ckqRemindGo"]');
    await pg.waitForSelector('#ckqRemT', { state: 'detached' });
    // a late check-in can be excused for the week, with a reason only the coach sees, and taken back (B2)
    await pg.click('.ckq-list .ckq-row:has-text("Niamh Kilroy") [data-act="ckExcuse"]');
    await pg.fill('#excWhy', 'Away at a wedding');
    await pg.click('[data-act="ckExcuseGo"]');
    await pg.waitForSelector('#excWhy', { state: 'detached' });
    await pg.waitForFunction(() => !/Niamh Kilroy/.test(document.querySelector('.ckq-list')?.innerText || ''));
    await pg.click('#toasts [data-act="ckExcuseUndo"]');
    await pg.waitForFunction(() => /Niamh Kilroy/.test(document.querySelector('.ckq-list')?.innerText || ''));
    // Schedules lists every client's check-in
    await pg.click('[data-act="ckqSched"]');
    assert.match(
      await text(pg, '.ckq-sch'),
      /Aoife Brennan Sample \| Weekly check-in · Every week on Sunday \| Daily check-in · Every day at 07:00/,
    );
    await pg.keyboard.press('Escape');
    await pg.click('.ckq-tabs [data-act="ckqTab"][data-k="wait"]');
  });

  await step(
    'a check-in opens on one screen: the answers, the week at a glance, what stands out, quick changes',
    async () => {
      // reviewing goes down the page's own order, so ask for the longest waiting: who leads "with something wrong"
      // depends on the sample's figures that day
      await pg.selectOption('[data-on="ckqBy"]', 'old');
      await pg.click('.ckq-list [data-act="ckqSel"]:has-text("Aoife Brennan")');
      await pg.click('.ckq-pv [data-act="cgInboxOpen"]');
      await pg.waitForSelector('#ckrBody');
      // it is the client's own page, on its first tab, with the conversation folded out of the way
      assert.match(
        await text(pg, '#ccBody .ctabs'),
        /^Check-in \| Calendar \| Roadmap \| Training \| Nutrition \| Progress \| Notes$/,
      );
      assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="over"]', 'aria-selected'), 'true');
      assert.match(await text(pg, '#ckrBody'), /Check-in, \d+ \w+[\s\S]*To answer\s+Sample[\s\S]*1 of \d to answer/);
      assert.match(await text(pg, '#ckrBody'), /Mood \| Note \| How did the week go, 1 to 5\? \| 5 \| was 4/i);
      assert.match(
        await text(pg, '#ckrBody'),
        /What went well\? \| Two records\. Food felt easy this week\. \| Last time: Protein up most days/i,
      );
      // the week it looks back on, a square a day, from what they share
      assert.match(
        await text(pg, '#rvwWeek'),
        /Week at a glance \| [\s\S]*Sample[\s\S]*Session \|[\s\S]*Calories \| [\d,]+[\s\S]*Protein \| \d+[\s\S]*Steps \| [\d,]+[\s\S]*Sleep \| \dh\d\d[\s\S]*Shaded where a day was off/,
      );
      // with a daily check-in, its answers follow as a row a question for the same seven days (B1)
      const dq = await pg.locator('#rvwWeek .rvg-q').count();
      assert.equal(await pg.locator('#rvwWeek .rvg-c').count(), 35 + 7 * dq, 'five rows of seven days, and the daily');
      if (dq) assert.match(await text(pg, '#rvwWeek'), /Daily check-in/);
      assert.match(
        await text(pg, '#rvwSum'),
        /What stands out \| Sample \| On target \d of \d days logged\.[\s\S]*planned sessions done\.[\s\S]*Counted by Ember from what Aoife shares\. \| Ask Ember AI to read it/,
      );
      assert.match(await text(pg, '#rvwWeight'), /Weight, 8 weeks \| 7-day average [\d.]+ kg[\s\S]*Sample figures/);
      await shot(pg, 'desk-review');
      // a note for one area, kept while the panel is minimised and opened again
      await pg.click('[data-act="ckrNote"][data-id="words"]');
      await pg.fill('#ckrPart-words', 'Add 5 kg to the sleds on Monday.');
      await pg.click('.ckr-min');
      await pg.waitForSelector('#ckrDock .ckr-bar');
      assert.equal(await pg.locator('#ckrBody').count(), 0);
      assert.match(await text(pg, '#ckrDock'), /Check-in, \d+ \w+( \d{4})? \| Reply started \| Open/);
      await shot(pg, 'desk-review-min');
      await pg.click('#ckrDock .ckr-bar');
      await pg.waitForSelector('#ckrBody');
      assert.equal(await pg.inputValue('#ckrPart-words'), 'Add 5 kg to the sleds on Monday.');
      // a quick change is saved as it is made, and goes with the reply in plain words
      await pg.fill('[data-qc="k"]', '2100');
      await pg.press('[data-qc="k"]', 'Tab');
      await pg.waitForSelector('#ckrChg p');
      await pg.fill('[data-qc="st"]', '9000');
      await pg.press('[data-qc="st"]', 'Tab');
      await pg.waitForSelector('#ckrChg p >> nth=1');
      assert.match(
        await text(pg, '#ckrChg'),
        /Going with this reply, as changes for this week \| Calories down to 2,100\. Protein stays at 130 g\. \| Aim for 9,000 steps a day\./,
      );
      assert.match(
        await text(pg, '#rvwQuick'),
        /Saved automatically[\s\S]*Aoife is a sample client, so nothing is sent/,
      );
      assert.equal(await pg.inputValue('[data-qc="k"]'), '2100');
    },
  );

  await step(
    "the reply goes with a traffic light of the coach's own, a sample one stays on the device, and the next opens",
    async () => {
      await pg.fill('#ckReply', 'Great week Aoife.');
      await pg.click('.ckr-tl .tl-b.a');
      await pg.fill('#tlNote', 'Watch the weekends');
      assert.match(await text(pg, '.ckr-tl'), /How is Aoife doing\?[\s\S]*Aoife never sees them/);
      assert.match(await text(pg, '#ckSend'), /Send, and open the next/);
      await shot(pg, 'desk-review-reply');
      await pg.click('#ckSend');
      await pg.waitForSelector('.toast:has-text("This is a sample client, so nothing was sent")');
      // the next in the queue is open now, for someone else
      await pg.waitForFunction(() => !/^Aoife/.test((document.querySelector('#ccSw') || {}).textContent || 'Aoife'));
      await pg.waitForSelector('#ckrBody');
      // J and K move between the ones waiting
      const who = await pg.innerText('#ccSw');
      await pg.locator('#rvwWeek h2').click();
      await pg.keyboard.press('j');
      await pg.waitForFunction(w => document.querySelector('#ccSw').textContent !== w, who);
      // one press is one check-in: the next in the queue, not the one after it, and K comes back
      const place = async () => ((await pg.innerText('#ckrBody')).match(/(\d+) of \d+ to answer/) || [])[1];
      await pg.waitForTimeout(400);
      const at = Number(await place());
      await pg.keyboard.press('j');
      await pg.waitForTimeout(400);
      assert.equal(Number(await place()), at + 1, 'J moves one check-in on');
      await pg.keyboard.press('k');
      await pg.waitForTimeout(400);
      assert.equal(Number(await place()), at, 'K moves one back');
      await pg.keyboard.press('Escape');
      await pg.click('.sb-i[data-tab="clients"]');
      assert.match(await pg.innerText('#cdBody'), /Aoife Brennan[\s\S]*Answered\s+You replied today, next Sun/);
    },
  );

  await step(
    "on the client's own page: where they stand, every check-in and form so far, and the reply that was written",
    async () => {
      await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
      // the colour chosen with the reply is in the page's header
      assert.equal(await pg.getAttribute('#chHd .tl-b.a', 'aria-pressed'), 'true');
      await sec(pg, 'ck');
      await pg.waitForSelector('#ckStat');
      assert.match(
        await text(pg, '#ckStat'),
        /Check-in \| Answered \| Nothing is waiting\.[\s\S]*Next one due[\s\S]*3 of 3 \| In on time, of the last 3[\s\S]*Your usual reply time[\s\S]*3 \| check-ins so far, 3 answered by you[\s\S]*These check-ins are invented, like the client/i,
      );
      // what moved since last time, worked out from the answers; every answer week by week; any two side by side
      assert.match(
        await text(pg, '#ckChg'),
        /What changed since last time[\s\S]*How did the week go, 1 to 5\? \| 4 \| to \| 5 \| up 1[\s\S]*not by Ember AI/,
      );
      assert.match(await text(pg, '#ckWeeks'), /Over the weeks[\s\S]*Energy, 1 to 5[\s\S]*What went well\?/);
      assert.ok((await pg.locator('#ckWeeks svg.chart').count()) >= 3, 'a line for each number they answer');
      assert.match(await text(pg, '#ckCmp'), /Two check-ins side by side/);
      const other = await pg.locator('#ckCmp select >> nth=1').inputValue();
      await pg.selectOption('#ckCmp select >> nth=1', { index: 1 });
      assert.notEqual(await pg.locator('#ckCmp select >> nth=1').inputValue(), other);
      await shot(pg, 'client-checkins');
      assert.match(
        await text(pg, '#ckForms'),
        /Check-ins and forms \| Sample[\s\S]*Weekly check-in, week of[\s\S]*Consultation/i,
      );
      // the reply that was sent opens again in its parts, with the changes it went with, ready to change
      await pg.click('#ckForms [data-act="cgCkOpen"] >> nth=0');
      await pg.waitForSelector('#ckrBody');
      assert.equal(await pg.inputValue('#ckReply'), 'Great week Aoife.');
      assert.equal(await pg.inputValue('#ckrPart-words'), 'Add 5 kg to the sleds on Monday.');
      assert.match(
        await text(pg, '#ckrChg'),
        /Calories down to 2,100\. Protein stays at 130 g\. \| Aim for 9,000 steps a day\./,
      );
      assert.match(await text(pg, '#ckSend'), /Send the changed reply/);
      // one who went quiet: late, with a way to reach them
      await pg.click('.sb-i[data-tab="clients"]');
      await pg.click('[data-act="coClient"][data-id="s2"] >> nth=0');
      await sec(pg, 'ck');
      assert.match(
        await text(pg, '#ckStat'),
        /Check-in \| Late \| Nothing has come in for this period\.[\s\S]*Message them/i,
      );
    },
  );

  await step('Check-in tab and Roadmap: what needs the coach, then everything set for them in one card', async () => {
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s1"] >> nth=0');
    await pg.waitForSelector('#rvw');
    assert.match(await text(pg, '#ovNeeds'), /Needs you \| \d things?[\s\S]*Pain at 5 out of 10\. \| Message/);
    // the one waiting is open in the panel, with the week beside it
    assert.match(await text(pg, '#ckrBody'), /To answer\s+Sample/);
    assert.match(await text(pg, '#rvwWeek'), /Week at a glance/);
    await shot(pg, 'desk-overview');
    await pg.click('[data-act="ccTab"][data-t="road"]');
    assert.match(
      await text(pg, '#chPlan'), // everything set for them, in one card (08vq-clienthub.js)
      /Conor's plan \| Sample \| Targets \|[\s\S]*Programme[\s\S]*Rehab \| Hamstring[\s\S]*Working towards back playing after a hamstring strain, with you \d+ weeks/,
    );
    // while a reply is not sent, the check-in follows to other tabs as a bar
    await shot(pg, 'desk-roadmap');
    await pg.click('[data-act="ccTab"][data-t="food"]');
    await pg.waitForSelector('#nuSum');
  });

  await step('Wellness: sleep, steps, recovery and how they feel over four weeks, with what stands out', async () => {
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    assert.match(
      await text(pg, '#ccBody .ctabs'),
      /Check-in \| Calendar \| Roadmap \| Training \| Nutrition \| Progress \| Notes/,
    );
    await sec(pg, 'well');
    await pg.waitForSelector('#wlTiles');
    assert.match(
      await text(pg, '#wlSample'),
      /Sample figures\. Aoife is a sample client, so the sleep, steps, recovery and mood here are invented/,
    );
    assert.match(
      await text(pg, '#wlTiles'),
      /\dh \d\d \| Sleep a night[\s\S]*Steps a day[\s\S]*Recovery score, of 100[\s\S]*Resting heart rate[\s\S]*Heart rate variability[\s\S]*Mood, of 5[\s\S]*Energy, of 5/,
    );
    assert.equal(await pg.locator('#wlSleep svg.chart rect').count(), 28);
    assert.equal(await pg.locator('#wlSteps svg.chart rect').count(), 28);
    assert.equal(await pg.locator('#wlRec svg.chart').count(), 3);
    assert.match(await text(pg, '#wlPulse'), /How they feel[\s\S]*Mood \| [\d.]+ \| Energy \| [\d.]+ \| Hunger/);
    await shot(pg, 'desk-wellness');
    // one finding it hard: what stands out is said as an observation, not a diagnosis
    await pg.click('.sheet-h [data-act="close"]');
    await pg.click('[data-act="coClient"][data-id="s2"] >> nth=0');
    await sec(pg, 'well');
    await pg.waitForSelector('#wlNotes');
    assert.match(
      await text(pg, '#wlNotes'),
      /What stands out[\s\S]*(Under six hours of sleep|Mood has averaged|Recovery has been under)[\s\S]*General guidance, not a diagnosis/,
    );
  });

  await step('Calendar: a month with what is on each day, a week in full, and what is coming up', async () => {
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    await pg.click('[data-act="ccTab"][data-t="cal"]');
    await pg.waitForSelector('#cvCal .cal-g');
    assert.match(
      await text(pg, '#calStats'),
      /\d+ of \d+ \| Sessions, of those planned in \w+ \| \d+ of \d+ \| Days of food logged \| \d+ \| Weigh-ins \| \d+ \| Check-ins and forms/,
    );
    assert.ok((await pg.locator('#cvCal .cal-c').count()) >= 28);
    // planned sessions carry the name of the programme's day, and the day a check-in is due is marked
    assert.ok((await pg.locator('#cvCal .cal-c .cal-ch.train:not(.done)').count()) >= 1, 'a planned session ahead');
    assert.ok((await pg.locator('#cvCal .cal-c .cal-ch.ck').count()) >= 1, 'a check-in day');
    assert.match(await text(pg, '#calDay'), /Today[\s\S]*Session \| Weigh-in/);
    await shot(pg, 'desk-calendar');
    // the week, day by day
    await pg.click('[data-seg="calV"] [data-val="w"]');
    await pg.waitForSelector('.cal-wk');
    assert.equal(await pg.locator('.cal-wd').count(), 7);
    assert.match(await text(pg, '#cvCal'), /Week of \d+ \w+[\s\S]*Mon[\s\S]*Sun/);
    assert.ok(
      (await pg.locator('.cal-wd .cal-f').count()) >= 3,
      'food, sleep and steps beside the days that have them',
    );
    await pg.click('[data-act="calWk"][data-n="1"]');
    await pg.waitForSelector('[data-act="calWk"][data-n="0"]');
    await pg.click('[data-act="calWk"][data-n="0"]');
    // and what is ahead
    await pg.click('[data-seg="calV"] [data-val="a"]');
    await pg.waitForSelector('.cal-ag');
    assert.match(
      await text(pg, '.cal-ag'),
      /(Tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)[\s\S]*Planned[\s\S]*Check-in due/,
    );
    await pg.click('[data-seg="calV"] [data-val="m"]');
  });

  await step("Training: a client's training profile, and a programme laid out from body parts around it", async () => {
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    await pg.click('[data-act="ccTab"][data-t="train"]');
    await pg.waitForSelector('#trBuild');
    assert.match(
      await text(pg, '#tpCard'),
      /Training profile \| Fill in[\s\S]*Your own note\. It stays with you and is never sent to Aoife/,
    );
    // the profile: the coach's own note of how this client can train
    await pg.click('#tpCard [data-act="tpEdit"]');
    await pg.click('[data-seg="tpDays"] [data-val="4"]');
    await pg.click('[data-seg="tpLen"] [data-val="45"]');
    await pg.click('[data-seg="tpKit"] [data-val="db"]');
    await pg.click('[data-seg="tpLvl"] [data-val="new"]');
    await pg.click('#tpLim [data-k="knee"]');
    await pg.fill('#tpNote', 'Left knee, cleared by her physio.');
    await pg.click('[data-act="tpSave"]');
    await pg.waitForFunction(() => /4 days a week/.test(document.querySelector('#tpCard').innerText));
    assert.match(
      await text(pg, '#tpCard'),
      /4 days a week · 45 minutes · Dumbbells and a bench · New to lifting · work around: knee \| Left knee, cleared by her physio\./,
    );
    // the builder starts from it
    await pg.click('#trBuild [data-act="pbClient"]');
    await pg.waitForSelector('#pbBody .pb-day');
    assert.match(await text(pg, '#pbBody'), /Starting from Aoife's training profile: 4 days a week/);
    assert.equal(await pg.getAttribute('[data-seg="pbDays"] [data-val="4"]', 'aria-pressed'), 'true');
    assert.equal(await pg.getAttribute('[data-seg="pbKit"] [data-val="db"]', 'aria-pressed'), 'true');
    assert.equal(await pg.getAttribute('#pbBody [data-act="pbLimit"][data-k="knee"]', 'aria-pressed'), 'true');
    assert.equal(await pg.locator('#pbBody .pb-day').count(), 4);
    assert.match(await text(pg, '#pbDaysBox'), /Upper A[\s\S]*Lower A[\s\S]*Upper B[\s\S]*Lower B/);
    await pg.click('#pbGo');
    await pg.waitForSelector('#pbPrev .pb-pv');
    assert.equal(await pg.locator('#pbPrev .pb-pv').count(), 4);
    assert.equal(await pg.locator('#pbPrev .pb-pv >> nth=0 >> .pb-it').count(), 5, 'five exercises fit 45 minutes');
    const names = await pg.locator('#pbPrev .pb-it b').allInnerTexts(),
      kits = await pg.locator('#pbPrev .pb-it small').allInnerTexts();
    assert.ok(names.length >= 16);
    assert.ok(
      !names.some(n => /squat|lunge|step-up|leg extension|jump/i.test(n)),
      'nothing that loads the knee: ' + names.join(', '),
    );
    assert.ok(
      kits.every(k => /Dumbbells|Bodyweight|Band|Other kit/.test(k)),
      'only the kit they have',
    );
    assert.ok(
      kits.slice(0, 2).every(k => /^3 × /.test(k)),
      'three sets for someone new',
    );
    assert.match(
      await text(pg, '#pbPrev'),
      /Working around the knee: [\s\S]*left out\. General guidance for laying out a programme, not a diagnosis/,
    );
    // an exercise is swapped for the next that fits
    const before = await pg.innerText('#pbPrev .pb-it >> nth=0 >> b');
    await pg.click('#pbPrev [data-act="pbSwap"] >> nth=0');
    await pg.waitForFunction(was => document.querySelector('#pbPrev .pb-it b').innerText !== was, before);
    await shot(pg, 'desk-builder');
    // and it goes to the client
    await pg.click('#pbGive');
    await pg.waitForFunction(() => !document.querySelector('#pbPrev'));
    await pg.waitForFunction(() => /Aoife: Upper and lower, 4 days/.test(document.querySelector('#ccBody').innerText));
  });

  await step("the exercise library: by body part and kit, with exercises of the coach's own", async () => {
    await pg.click('#trBuild [data-act="exLibrary"]');
    await pg.waitForSelector('#xlList .res');
    const all = +(await pg.innerText('#xlN')).match(/\d+/)[0];
    assert.ok(all >= 100, all + ' exercises');
    assert.ok(all >= 600, 'the rebuilt library');
    // by muscle, on the body or by name, and by kit
    await pg.click('.xb [data-act="xbOpenF"][data-k="m"]');
    await pg.click('#xbPan .mm [data-m="chest"] rect >> nth=0');
    await pg.click('.xb [data-act="xbOpenF"][data-k="eq"]');
    await pg.click('#xbPan [data-act="xbEq"][data-eq="db"]');
    const chest = +(await pg.innerText('#xlN')).match(/\d+/)[0];
    assert.ok(chest > 0 && chest < 30, chest + ' chest exercises with dumbbells');
    assert.match(await text(pg, '#xlList'), /Dumbbell bench press \| Chest · Dumbbells · Beginner/);
    await pg.click('.xb [data-act="xbClear"]');
    // a misspelling is corrected and said; another name finds the exercise
    await pg.fill('#xlQ', 'hip thrst');
    await pg.waitForSelector('#xbFixed');
    assert.match(await text(pg, '#xlList'), /^Hip thrust/);
    await pg.fill('#xlQ', 'rdl');
    await pg.waitForFunction(() => /^Romanian deadlift/.test(document.querySelector('#xlList').innerText));
    // an exercise's page: the muscles, the steps, what to swap it for, and the coach's own cue on it
    await pg.click('#xlList .xb-r >> nth=0');
    await pg.waitForSelector('.xp .xp-steps li');
    const page = await text(pg, '.xp');
    assert.match(page, /Main muscle \| Hamstrings/);
    assert.match(page, /How to do it/);
    assert.match(page, /Common mistakes/);
    assert.match(page, /Swap it for/);
    assert.ok((await pg.locator('.xp .mm .mm-a').count()) === 1, 'the main muscle is filled on the diagram');
    await pg.click('.xp [data-act="covEdit"]');
    await pg.fill('#covCue', 'Push your hips to the wall behind you.');
    await pg.fill('#covNote', 'Good for desk workers');
    await pg.click('[data-act="covSave"]');
    await pg.waitForFunction(() => /Your cue, which your clients see/.test(document.querySelector('.xp').innerText));
    assert.match(await text(pg, '.xp'), /Push your hips to the wall behind you\./);
    await pg.click('.xp [data-act="xpFav"]');
    await pg.waitForSelector('.xp [data-act="xpFav"][aria-pressed="true"]');
    await pg.click('.sheet-h [data-act="close"] >> nth=-1');
    await pg.fill('#xlQ', '');
    await pg.click('.xb [data-act="xbTab"][data-tab="fav"]');
    await pg.waitForFunction(() => /^Romanian deadlift/.test(document.querySelector('#xlList').innerText));
    assert.match(await text(pg, '#xlList'), /Your cue/i);
    await pg.click('.xb [data-act="xbTab"][data-tab="all"]');
    await pg.click('.xb [data-act="cxNew"]');
    await pg.fill('#cxN', 'Landmine arc press');
    await pg.selectOption('#cxG', 'chest');
    await pg.selectOption('#cxM', 'chest');
    await pg.fill('#cxCue', 'Press up and across, ribs down.');
    await pg.fill('#cxUrl', 'example.com/landmine');
    await pg.click('[data-act="cxSave"]');
    await pg.waitForSelector('.toast:has-text("should start with https://")');
    await pg.fill('#cxUrl', 'https://example.com/landmine');
    await pg.click('[data-act="cxSave"]');
    await pg.waitForFunction(() => /Landmine arc press/.test(document.querySelector('#xlList').innerText));
    assert.match(await text(pg, '#xlList'), /Landmine arc press Yours \| Chest · Other kit/i);
    await pg.keyboard.press('Escape');
  });

  await step('supersets and circuits, and how a programme moves on from week to week', async () => {
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
    await toLibrary(pg);
    await pg.click('#lbNewB');
    await pg.click('.sheet [data-a="pbOpen"]');
    await pg.waitForSelector('#pbBody .pb-day');
    await pg.click('[data-seg="pbMode"] [data-val="ss"]');
    await pg.click('#pbGo');
    await pg.waitForSelector('#pbPrev .pb-pv');
    // the lighter exercises after the two main lifts go in pairs, named the way a coach writes them
    const tags = await pg.locator('#pbPrev .pb-pv >> nth=0 >> .ss-t').allInnerTexts();
    assert.deepEqual(tags.slice(0, 2), ['A1', 'A2']);
    assert.match(
      await text(pg, '#pbPrev .pb-pv >> nth=0'),
      /Superset A[\s\S]*one exercise straight after the other, and the rest comes after the last/,
    );
    // a pair is made or undone by hand
    await pg.click('#pbPrev .pb-pv >> nth=0 >> [data-act="pbPair"] >> nth=0');
    assert.deepEqual((await pg.locator('#pbPrev .pb-pv >> nth=0 >> .ss-t').allInnerTexts()).slice(0, 2), ['A1', 'A2']);
    assert.match(await pg.innerText('#pbPrev .pb-pv >> nth=0 >> .pb-it >> nth=0'), /A1/);
    // progression: add load each week, with a lighter week every fourth
    await pg.click('#ruleCard [data-seg="ruleUp"] [data-val="load"]');
    await pg.fill('#ruleKg', '5');
    await pg.click('#ruleCard [data-seg="ruleDl"] [data-val="4"]');
    await pg.fill('#pbN', 'Paired week');
    await pg.click('[data-act="pbSave"]');
    await pg.waitForSelector('.toast:has-text("Saved as")');
    // its page in the Library
    await toLibrary(pg);
    await pg.click('#main [data-act="lbGo"]:has-text("Paired week")');
    await pg.waitForSelector('#ruleLine');
    assert.match(
      await text(pg, '#main'),
      /Progression: Add 5 kg each week once every set was done; every 4th week is a lighter one, at about 60%\.[\s\S]*A1[\s\S]*A2[\s\S]*Superset A/,
    );
    await toLibrary(pg);
    // a circuit: the whole session as rounds
    await pg.click('#lbNewB');
    await pg.click('.sheet [data-a="pbOpen"]');
    await pg.click('[data-seg="pbMode"] [data-val="circuit"]');
    await pg.click('#pbGo');
    await pg.waitForSelector('#pbPrev .pb-pv');
    const day = pg.locator('#pbPrev .pb-pv >> nth=0');
    assert.equal(await day.locator('.ss-t').count(), await day.locator('.pb-it').count());
    assert.match(await text(pg, '#pbPrev .pb-pv >> nth=0'), /Circuit A/);
    await pg.keyboard.press('Escape');
    await pg.keyboard.press('Escape');
  });

  await step('a planned session is moved to another day, by Move and by dragging it', async () => {
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s3"] >> nth=0');
    await pg.click('[data-act="ccTab"][data-t="cal"]');
    await pg.waitForSelector('#cvCal .cal-g');
    await pg.click('[data-seg="calV"] [data-val="a"]');
    await pg.waitForSelector('.cal-ag [data-act="calPlanAsk"]');
    await pg.click('.cal-ag [data-act="calPlanAsk"] >> nth=0');
    await pg.waitForSelector('#calMoveB .chip-b');
    const to = await pg.innerText('#calMoveB .chip-b >> nth=0');
    await pg.click('#calMoveB .chip-b >> nth=0');
    await pg.waitForSelector('.toast:has-text("Moved.")');
    assert.match(await pg.innerText('.toast >> nth=-1'), new RegExp('now trains on[\\s\\S]*' + to));
    // and by dragging, in the month
    await pg.click('[data-seg="calV"] [data-val="m"]');
    await pg.waitForSelector('#cvCal .cal-g');
    // in a month's last week there may be no session left in it to drag, so the next month is used
    const now = new Date();
    if (now.getDate() > new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - 7)
      await pg.click('[data-act="cvCalNav"][data-n="1"]');
    await pg.waitForSelector('#cvCal .cal-c [data-drag]');
    // the last session inside this month: one in the grey days of next month has no free day after it here
    const from = await pg.getAttribute('#cvCal .cal-c:not(.out) [data-drag] >> nth=-1', 'data-drag');
    const free = await pg.evaluate(f => {
      const cells = [...document.querySelectorAll('#cvCal .cal-c[data-drop]')];
      const c = cells
        .reverse()
        .find(
          x =>
            x.dataset.drop > f.slice(0, 8) + '00' &&
            !x.querySelector('[data-drag]') &&
            !x.classList.contains('out') &&
            new Date(x.dataset.drop) > new Date(),
        );
      return c ? c.dataset.drop : '';
    }, from);
    assert.ok(free, 'a free day ahead to drop on');
    await pg.dragAndDrop(`#cvCal .cal-c:not(.out) [data-drag="${from}"]`, `#cvCal .cal-c[data-drop="${free}"]`);
    await pg.waitForSelector('.toast:has-text("Moved."), .toast:has-text("already trains")');
    await shot(pg, 'desk-calendar-move');
  });

  await step('Settings: sections down the side, each setting changed where it stands, and a search', async () => {
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
    await pg.click('.sb-i[data-tab="settings"]');
    await pg.waitForSelector('#st-me');
    const nav = await text(pg, '.st-nav');
    assert.match(
      nav,
      /Profile and page \| Messages and calls \| Ember AI and automations \| Clients and data \| Account/,
    );
    assert.match(await text(pg, '#st-me'), /Profile and page[\s\S]*Your name \| As clients see it/);
    // the name saves itself when the field is left
    await pg.fill('#setName', 'Coach Peter');
    await pg.press('#setName', 'Tab');
    await pg.waitForSelector('#stName .st-ok');
    assert.equal(await pg.inputValue('#setName'), 'Coach Peter');
    // sample clients are a switch
    await pg.click('.st-i[data-sec="cl"]');
    const sw = '#stSamples .st-t';
    assert.equal(await pg.getAttribute(sw, 'aria-checked'), 'true');
    await pg.click(sw);
    await pg.waitForFunction(s => document.querySelector(s).getAttribute('aria-checked') === 'false', sw);
    await pg.click(sw);
    await pg.waitForFunction(s => document.querySelector(s).getAttribute('aria-checked') === 'true', sw);
    assert.match(await text(pg, '#st-cl'), /Export your work[\s\S]*Privacy notice/);
    await pg.click('.st-i[data-sec="acct"]');
    assert.match(await text(pg, '#st-acct'), /Open my own view/);
    // a search finds a setting by name and opens its section
    await pg.fill('#stQ', 'saved rep');
    await pg.click('.st-hits [data-sec="msg"]');
    await pg.waitForSelector('#st-msg');
    assert.match(await text(pg, '#st-msg'), /Saved replies/);
    await shot(pg, 'desk-settings');
  });

  await step(
    'Activity is a bell in the header: its count, a panel of what is new, and it clears once opened',
    async () => {
      await pg.click('.sb-i[data-tab="home"]');
      assert.equal(await pg.locator('.sb-i[data-tab="feed"]').count(), 0, 'no Activity in the side bar');
      const n = Number(await pg.innerText('#chipBell .tab-n'));
      assert.ok(n > 0, 'the sample clients bring something to look at');
      assert.match(await pg.getAttribute('#chipBell', 'aria-label'), new RegExp('Notifications, ' + n + ' new'));
      await pg.click('#chipBell');
      await pg.waitForSelector('.bellp');
      const t = await text(pg, '.bellp');
      assert.match(t, /^Notifications \| Mark all as read \| New \|/);
      assert.match(t, /Sent their check-in/);
      assert.match(t, /Sample/);
      assert.match(t, /Messages have their own count/);
      assert.equal(await pg.locator('.bellp .bell-r.new').count(), n);
      // opened, the count is gone; what was new stays under New until the panel closes
      assert.equal(
        await pg.locator('#chipBell .tab-n').count(),
        0,
        'the count clears: ' + (await pg.innerHTML('#chipBell')),
      );
      await shot(pg, 'desk-bell');
      await pg.setViewportSize({ width: 1440, height: 900 });
      await shot(pg, 'desk-bell-1440');
      await pg.setViewportSize({ width: 1280, height: 900 });
      await pg.emulateMedia({ colorScheme: 'dark' });
      await shot(pg, 'desk-bell-dark');
      await pg.emulateMedia({ colorScheme: 'light' });
      await pg.click('[data-act="bellRead"]');
      assert.equal(await pg.locator('.bellp .bell-r.new').count(), 0, 'marked as read');
      await pg.keyboard.press('Escape');
      assert.equal(await pg.locator('.bellp').count(), 0, 'closed by Escape');
      // a check-in in the bell opens it in review
      await pg.click('#chipBell');
      await pg.click('.bellp .bell-r:has-text("Sent their check-in") >> nth=0');
      await pg.waitForSelector('.sheet [data-act="rvGo"], .sheet .rv-nav, .sheet:has-text("check-in")');
      await pg.keyboard.press('Escape');
      // the dashboard's All activity and the command bar open it too
      await pg.click('.sb-i[data-tab="home"]');
      await pg.click('#cdAct [data-act="bell"]');
      await pg.waitForSelector('.bellp');
      await pg.mouse.click(640, 600);
      assert.equal(await pg.locator('.bellp').count(), 0, 'closed by a click outside');
    },
  );

  await step('on a phone the bell opens as a sheet', async () => {
    const ph = await coach(390, 844);
    assert.ok(Number(await ph.innerText('#chipBell .tab-n')) > 0);
    assert.equal(await ph.locator('[data-act="tab"][data-tab="feed"]').count(), 0);
    await ph.click('#chipBell');
    await ph.waitForSelector('.sheet #bellBody .bell-r');
    await ph.waitForTimeout(400); // the sheet has risen
    assert.match(await text(ph, '.sheet'), /Notifications[\s\S]*\d+ new \| Mark all as read \| New/);
    await shot(ph, 'phone-bell');
    await ph.emulateMedia({ colorScheme: 'dark' });
    await shot(ph, 'phone-bell-dark');
    await ph.setViewportSize({ width: 320, height: 700 });
    await shot(ph, 'phone-bell-320');
    await ph.click('.sheet [data-act="close"]');
    await shot(ph, 'phone-head-320');
    assert.equal(await ph.locator('#chipBell .tab-n').count(), 0);
    await ph.context().close();
  });

  await step("Habits: each habit's week day by day, with its count, run and eight weeks, marked Sample", async () => {
    await pg.click('.sheet-h [data-act="close"]').catch(() => {});
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    await sec(pg, 'habits');
    await pg.waitForSelector('#cvHab');
    const t = await text(pg, '#cvHab');
    assert.match(t, /Habits \| Sample/);
    assert.match(
      await text(pg, '#cvHabFigs'),
      /\d+% \| Done this week \| \d+% the week before \| \d+ \| Best run \| \d+ \| Missed days \| \d \| Habits/,
    );
    assert.match(t, /Hit your protein target \| Every day · ongoing · linked to protein/);
    assert.match(t, /Walk for 20 minutes after dinner \| Mon, Wed, Fri · evening · ongoing/);
    assert.match(t, /Train three times \| 3 times a week · ongoing/);
    assert.match(
      t,
      /You see the days of habits you set, and the answers to a number or a rating you ask for; their own habits, notes and amounts stay with them/,
    );
    // a rating the coach asks for each day: the cell holds the answer, and the week its average
    const rate = pg.locator('#cvHabGrid .cv-hab:has-text("Rate your sleep")');
    assert.match(await rate.innerText(), /Every day · a rating out of 5 · morning/);
    const vals = async () => {
      assert.ok((await rate.locator('.hbw-c.val').count()) >= 1, 'answers in the cells');
      assert.match(await rate.locator('.hbw-c.val >> nth=0').innerText(), /^[1-5]$/);
      assert.match(await rate.locator('[data-l="Average"]').innerText(), /^avg \d(\.\d)?$/);
    };
    // on a Monday this week holds only today, still open, so the answers are read in the week before (below)
    const monday = new Date().getDay() === 1;
    if (!monday) await vals();
    const row = pg.locator('#cvHabGrid .cv-hab >> nth=0');
    assert.equal(await row.locator('.hbw-c').count(), 7, 'seven days');
    assert.equal(await row.locator('.hb-wk i').count(), 8, 'eight weeks of bars');
    // the marks agree with the count beside them
    const done = +(await row.locator('[data-l="Done"]').innerText()).split(' of ')[0];
    assert.equal(await row.locator('.hbw-c.on').count(), done);
    assert.equal(await pg.locator('#cvHab [data-act="coHabits"]').count(), 0, 'a sample cannot be changed');
    await shot(pg, 'desk-habits');
    // the week before, and back
    await pg.click('#cvHab [data-act="hbWeek"][data-d="1"]');
    assert.match(await text(pg, '#cvHab #hbWkOf'), /Week of/);
    if (monday) await vals();
    assert.equal(
      await pg.locator('#cvHabGrid .cv-hab >> nth=0').locator('.hbw-c.on, .hbw-c.miss, .hbw-c.ice').count(),
      7,
    );
    await pg.click('#cvHab [data-act="hbWeek"][data-d="-1"]');
    assert.match(await text(pg, '#cvHab #hbWkOf'), /This week/);
  });

  await step('Habits: a day opens a message about that day, sent with the habit attached', async () => {
    await pg.click('#cvHabGrid button.hbw-c.on >> nth=0');
    await pg.waitForSelector('#hbAbout');
    assert.match(await text(pg, '#hbAbout .hba'), /Hit your protein target \| .+ · Done/);
    await pg.click('#hbAbout [data-act="hbAboutQuick"] >> nth=0');
    assert.equal(await pg.inputValue('#cmtT'), 'Great work on this one.');
    assert.match(await text(pg, '#hbAbout'), /A sample client: it is kept on this device and sent to nobody/);
    await shot(pg, 'desk-habit-reply');
    await pg.click('#hbaGo');
    await pg.waitForSelector('#hbAbout', { state: 'detached' });
    await pg.waitForSelector('#cvHab');
  });

  await step('Habits: a habit opens its last six weeks day by day, with what stands out', async () => {
    await pg.click('#cvHabGrid .cv-hab >> nth=1 >> [data-act="hbOne"]');
    await pg.waitForSelector('#hbOne');
    const t = await text(pg, '#hbOne');
    assert.match(t, /Sample · Mon, Wed, Fri/);
    assert.match(t, /Days in a row \| \d+ \| Best run \| \d of \d \| This week \| \d+% \| Six weeks/);
    assert.equal(await pg.locator('#hb6 .hb6-r:not(.hb6-h)').count(), 6, 'six weeks');
    assert.equal(await pg.locator('#hb6 .hbw-c').count(), 42);
    // Monday, Wednesday and Friday are asked, the other days are not
    assert.equal(await pg.locator('#hb6 .hb6-r >> nth=1').locator('.hbw-c.off').count(), 4);
    assert.match(
      t,
      /What stands out \| .+ \| Counted from the days above\. An observation to talk about, nothing more\./,
    );
    await pg.waitForTimeout(500);
    await shot(pg, 'desk-habit-six-weeks');
    // a day in it opens the message, in place of the six weeks
    await pg.click('#hb6 button.hbw-c >> nth=0');
    await pg.waitForSelector('#hbAbout');
    assert.equal(await pg.locator('#hbOne').count(), 0);
    await pg.click('.sheet [data-act="close"] >> nth=-1');
    await pg.waitForSelector('#hbAbout', { state: 'detached' });
  });

  await step(
    'Habits: a rating the coach asks for opens as answers over six weeks, and a day opens a message',
    async () => {
      await pg.click('#cvHabGrid .cv-hab:has-text("Rate your sleep") [data-act="hbOne"]');
      await pg.waitForSelector('#hbOneVals');
      assert.match(
        await text(pg, '#hbOneVals'),
        /\d(\.\d)? \| Average out of 5 \| \d \| Latest \| \d to \d \| Lowest to highest \| \d+% \| Days answered/,
      );
      assert.equal(await pg.locator('#hbOne svg.chart').count(), 1, 'a line of the answers');
      assert.ok((await pg.locator('#hb6 .hbw-c.val').count()) >= 20);
      assert.match(await text(pg, '#hbOne .hb-key'), /Answered \| Not answered/);
      await pg.waitForTimeout(400);
      await shot(pg, 'desk-habit-rating');
      await pg.click('#hb6 button.hbw-c.val >> nth=0');
      await pg.waitForSelector('#hbAbout');
      assert.match(await text(pg, '#hbAbout .hba'), /Rate your sleep \| .+ · Answered \d out of 5/);
      await pg.click('.sheet [data-act="close"] >> nth=-1');
      await pg.waitForSelector('#hbAbout', { state: 'detached' });
    },
  );

  await step('a habit as a number or a rating: written with the card the client will have beside it', async () => {
    await pg.click('.sb-i[data-tab="hbs"]');
    await pg.click('#hbView [data-k="mine"]');
    await pg.click('[data-act="hlNew"] >> nth=0');
    await pg.waitForSelector('#hfPh .ld-card');
    await pg.fill('#hfN', 'Hours slept');
    await pg.click('#hfC [data-k="num"]');
    await pg.fill('#hfNu', 'hours');
    assert.equal(await pg.locator('#hfX').count(), 0, 'a question is asked on its days, not so many times a week');
    assert.match(
      await text(pg, '#hfPh'),
      /From you · Every day \| Hours slept \| hours \| Save \| Your answer goes to your coach\./,
    );
    assert.match(await text(pg, '#hbBody'), /You see each day's answer, and they are told so\./);
    await pg.click('#hfC [data-k="rate"]');
    assert.equal(await pg.locator('#hfPh .ld-rate button').count(), 5);
    assert.equal(await pg.locator('#hfPh [data-act]').count(), 0, 'the picture of the card does nothing');
    await shot(pg, 'desk-habit-form-preview');
    await pg.click('.sheet-h [data-act="close"]');
    await pg.click('#hbView [data-k="clients"]');
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    await sec(pg, 'habits');
    await pg.waitForSelector('#cvHab');
  });

  await step('the Habits page: who needs a word and who earned a cheer, each one tap from a message', async () => {
    await pg.click('.sb-i[data-tab="hbs"]');
    await pg.click('#hbView [data-k="clients"]');
    await pg.waitForSelector('#hbNudge');
    assert.match(
      await text(pg, '#hbAsk'),
      // a missed day is named while it is the only one, and counted once there are several in a row (on a Monday)
      /Needs a word \| \d+ \| .+ Sample \| Walk for 20 minutes after dinner · (Missed Mon|\d+ practise days missed in a row)/,
    );
    assert.match(await text(pg, '#hbCheer'), /Worth a cheer/);
    // the list shows four at most, so count by the figure beside the heading
    const asks = async () => Number(await pg.innerText('#hbAsk h2 + .tn'));
    const n = await asks();
    await pg.click('#hbAsk .hbn-i >> nth=0');
    await pg.waitForSelector('#hbAbout');
    assert.match(await pg.inputValue('#cmtT'), /^Hi \w+, how is "walk for 20 minutes after dinner" going\?/);
    await pg.click('#hbaGo');
    await pg.waitForSelector('#hbAbout', { state: 'detached' });
    // written about: it is not asked for again
    assert.equal(await asks(), n - 1);
    await pg.waitForTimeout(3000);
    await shot(pg, 'desk-habits-nudges');
  });

  await step('the Habits page by habit: one row for each habit, whoever has it', async () => {
    await pg.click('#hbBy [data-k="habit"]');
    assert.match(await text(pg, '#hbTable .hbc-hd'), /Habit \| .+ \| Done \| Kept \| How it is going/);
    const first = pg.locator('#hbTable .hbc-c >> nth=0');
    assert.match(await first.locator('.hbc-m').innerText(), /\d+ clients/);
    assert.match(await first.locator('[data-l="Kept"]').innerText(), /^\d+%$/);
    assert.equal(await pg.locator('#hbFilters').count(), 0);
    await first.locator('.hbc-m').click();
    assert.ok((await pg.locator('#hbTable .hbc-x .hbc-h').count()) >= 4, 'a row for each client who has it');
    assert.match(await text(pg, '#hbTable .hbc-x .hbc-h >> nth=0'), /· Sample/);
    await shot(pg, 'desk-habits-by-habit');
    await first.locator('.hbc-m').click();
    await pg.click('#hbBy [data-k="client"]');
  });

  await step('the Habits page: a row for each client with their week, opened to each habit', async () => {
    await pg.click('.sb-i[data-tab="hbs"]');
    await pg.click('#hbView [data-k="clients"]');
    await pg.waitForSelector('#hbTable');
    assert.match(await text(pg, '.pg-hb'), /Habits \| Who kept their habits, day by day\./);
    assert.match(await text(pg, '#hbSample'), /Habits of clients marked Sample are invented/);
    assert.match(
      await text(pg, '#hbFigs'),
      /\d+ \| Clients on habits \| \d+ of \d+ \| Logged today \| so far, of those with something to do \| \d+% \| Done this week \| \d+% the week before \| \d+ \| Need a word/,
    );
    // who has logged today: said under each name, and those who have not can be picked out
    assert.match(await text(pg, '#hbTable .hbc-c >> nth=0'), /\d habits · (\d of \d today|not yet today)/);
    if (await pg.locator('#hbFilters [data-k="today"]').count()) {
      await pg.click('#hbFilters [data-k="today"]');
      const n = await pg.locator('#hbTable .hbc-c').count();
      assert.equal(await pg.locator('#hbTable .hbc-c:has-text("not yet today")').count(), n);
      await pg.click('#hbFilters [data-k="all"]');
    }
    const all = await pg.locator('#hbTable .hbc-c').count();
    assert.ok(all >= 4, 'a row for each sample client');
    assert.equal(await pg.locator('#hbTable .hbc-c .hbc-m .pill:has-text("Sample")').count(), all);
    assert.equal(await pg.locator('#hbTable .hbc-c >> nth=0').locator('.hbc-r .hbw-c').count(), 7);
    const word = await pg.locator('#hbFilters [data-k="word"]').count();
    if (word) {
      await pg.click('#hbFilters [data-k="word"]');
      const rows = await pg.locator('#hbTable .hbc-c').count();
      assert.ok(rows > 0 && rows < all);
      assert.equal(await pg.locator('#hbTable .hbc-s .pill.gold').count(), rows);
      await pg.click('#hbFilters [data-k="all"]');
    }
    assert.match(
      await text(pg, '#hbNote'),
      /for a number or a rating you ask for, the cell holds the answer[\s\S]*You see the days of habits you set; a client's own habits, notes and amounts stay with them/,
    );
    // a row opens to that client's habits, each with its own week
    await pg.click('#hbTable .hbc-m >> nth=0');
    await pg.waitForSelector('#hbTable .hbc-x');
    assert.ok((await pg.locator('#hbTable .hbc-x .hbc-h').count()) >= 3);
    assert.equal(await pg.locator('#hbTable .hbc-x .hbc-h >> nth=0').locator('.hbw-c').count(), 7);
    await shot(pg, 'desk-habits-page');
    await pg.click('#hbTable .hbc-x [data-act="coClientAt"]');
    await pg.waitForSelector('#cvHab');
    // and on a phone the same page is a list
    const ph = await coach(390, 844);
    await ph.click('.tabs [data-tab="more"]');
    await ph.click('[data-act="tab"][data-tab="hbs"]');
    await ph.click('#hbView [data-k="clients"]');
    await ph.waitForSelector('#hbTable');
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await ph.locator('#hbTable .hbc-c .hbc-r >> nth=0').locator('[data-l="Done"]').count(), 1);
    await shot(ph, 'phone-habits-page');
    await ph.click('#hbTable .hbc-m >> nth=0');
    await ph.waitForSelector('#hbTable .hbc-x');
    await shot(ph, 'phone-habits-open');
    await ph.setViewportSize({ width: 320, height: 700 });
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await shot(ph, 'phone-habits-320');
    await ph.context().close();
  });

  await step("Your habits: the coach's own, kept to set for any client, with how often and on which days", async () => {
    await pg.click('.sb-i[data-tab="hbs"]');
    await pg.click('#hbView [data-k="mine"]');
    await pg.waitForSelector('#hlStart');
    assert.match(await text(pg, '#hlEmpty'), /No habits of your own yet/);
    // one of Ember's starters, added to mine and worded my own way
    await pg.click('#hlStart [data-act="hlNew"] >> nth=0');
    await pg.waitForSelector('#hfN');
    await pg.fill('#hfN', 'Stretch for ten minutes');
    await pg.click('#hfC [data-k=""]');
    await pg.click('[data-act="hbDays"][data-v="wk"]');
    assert.match(await text(pg, '#hfOft'), /Weekdays, each week\./);
    await pg.click('#hfX [data-x="3"]');
    assert.match(
      await text(pg, '#hfOft'),
      /3 times a week, on weekdays, whichever of those suit\. The run counts weeks\./,
    );
    assert.equal(await pg.locator('#hfX [data-x="6"][disabled]').count(), 1, 'never more times than days');
    // taking a day away keeps three times within the four days left
    await pg.click('#hfD [data-i="4"]');
    assert.match(await text(pg, '#hfOft'), /3 times a week, on Mon, Tue, Wed or Thu/);
    await pg.click('#hfAr [data-k="movement"]');
    await pg.click('#hfL [data-w="4"]');
    await pg.click('[data-act="hbDone"]');
    await pg.waitForSelector('.hl-g[data-area="movement"]');
    assert.match(
      await text(pg, '.hl-g[data-area="movement"]'),
      /Stretch for ten minutes \| 3 times a week, on Mon, Tue, Wed or Thu · 4 weeks \| No clients \| Assign/,
    );
    // its page: what it is and who has it; duplicate, then change the copy to set days
    await pg.click('.hl-g [data-act="hlOpen"] >> nth=0');
    await pg.waitForSelector('#hlPage');
    assert.match(await text(pg, '#hlPage'), /Who has it \| Nobody has it going yet/);
    await pg.click('#hlPage [data-act="hlDup"]');
    assert.equal(await pg.locator('.hl-g .hl-r').count(), 2);
    await pg.click('.hl-g [data-act="hlOpen"]:has-text("(copy)")');
    await pg.click('#hlPage [data-act="hlEdit"]');
    await pg.waitForSelector('#hfN');
    await pg.click('#hfX [data-x="4"]');
    assert.match(await text(pg, '#hfOft'), /Mon, Tue, Wed, Thu, each week\./);
    await pg.click('[data-act="hbDone"]');
    assert.match(await text(pg, '.hl-g[data-area="movement"]'), /\(copy\) \| Mon, Tue, Wed, Thu · 4 weeks/);
    await shot(pg, 'desk-your-habits');
    // and gone again
    await pg.click('.hl-g [data-act="hlOpen"]:has-text("(copy)")');
    await pg.click('#hlPage [data-act="hlDel"]');
    assert.equal(await pg.locator('.hl-g .hl-r').count(), 1);
    // on a phone: no wider than the screen
    const ph = await coach(390, 844);
    await ph.click('.tabs [data-tab="more"]');
    await ph.click('[data-act="tab"][data-tab="hbs"]');
    await ph.click('#hbView [data-k="mine"]');
    await ph.waitForSelector('#hlStart');
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await shot(ph, 'phone-your-habits');
    await ph.context().close();
  });

  await step("a client's calendar shows the habits set for them on their practise days", async () => {
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
    await pg.click('[data-act="ccTab"][data-t="cal"]');
    await pg.waitForSelector('#cvCal .cal-g');
    assert.ok((await pg.locator('#cvCal .cal-c .cal-ch.hab').count()) >= 1, 'habits on the days ahead');
    assert.match(await text(pg, '#calDay'), /Today[\s\S]*(Habit: |\d habits)/);
  });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
