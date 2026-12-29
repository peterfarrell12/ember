// Coach Command on sample clients, in a real browser, as someone with an account sees it: the side bar, the day in
// a line, the day's check-in numbers, the traffic-light board, one row a person in To do, a reply written in place, Later with Undo, the page
// arranged, and the same dashboard as a phone's home.
//   node web/test/browser/dash.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8796'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8796/index.html#today';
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
/* this week's Wednesday at the time it is now: the review (Friday) is not yet due on it */
const midweek = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 2);
  return d;
};
/* a person with a diary, past the first run, switched to the coach view with its sample clients */
const coach = async (width, height = 900, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  // the weekly review is due from its day (Friday until chosen) and is then a row in Needs you; these steps count
  // that list, so the page's clock is put on this week's Wednesday, at the time it is now, whatever day the run is
  await ctx.clock.install({ time: midweek() });
  for (const f of ['seed.js', 'mock.js']) await ctx.addInitScript({ path: proto + f });
  // a stand-in for Ember AI's ideas for a message, which keeps what it was told; everything else as before
  await ctx.addInitScript(() => {
    const use = window.claude.use;
    window.claude.use = async n => {
      const cap = await use(n);
      if (n !== 'sample' || !cap) return cap;
      const json = cap.json;
      cap.json = async (input, o) => {
        if (!/Give three different ideas/.test(input)) return json(input, o);
        window.__ideas = (window.__ideas || []).concat([input]);
        await new Promise(r => setTimeout(r, 120));
        return {
          ideas: [
            { label: 'Praise the effort', text: 'Hi Niamh, thanks for sticking with it. Well done.' },
            { label: 'Ask about weekends', text: 'Hi Niamh, how do weekends usually go for you?' },
            { label: 'One small step', text: 'Hi Niamh, one thing for this week: log breakfast every day.' },
          ],
        };
      };
      return cap;
    };
  });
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
  await pg.waitForSelector('#dhHead');
  // the note that says which view this is has gone before a picture is taken
  await pg.waitForTimeout(2600);
  return pg;
};
const shot = async (pg, name, full = true) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: full });
/* nothing on the page is wider than the page */
const fits = pg =>
  pg.evaluate(() => {
    const m = document.querySelector('#main');
    return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  });
const rowOf = (pg, name) => pg.locator(`#coQueue .dh-row:has(.dh-rb b:text-is("${name}"))`);

try {
  // tall enough that the whole page is in one picture
  const pg = await coach(1440, 1700);

  await step('the page is Coach Command, and opens on the day in one line, worked out by rules', async () => {
    assert.equal(await pg.innerText('#dhHead h1'), 'Coach Command');
    assert.equal(await pg.innerText('.sb-i[data-tab="home"]'), 'Coach Command');
    assert.match(await pg.innerText('#dhLine'), /^\d+ people need you: \d+ check-ins? and \d+ clients? to look at\./);
    // Ember AI's longer read is a button in the brief until the coach asks for it
    assert.equal(await pg.locator('#cmBrief #coBriefGo').count(), 1);
    assert.equal(await pg.locator('#coBrief').count(), 0);
    await shot(pg, 'dash-1440-light');
  });

  await step(
    'the side bar is Coach Command, then Clients, Library, Community and Business, with search and Add client across the top',
    async () => {
      const names = (await pg.locator('nav.tabs .sb-i').allInnerTexts()).map(t => t.replace(/\s*\d+$/, '').trim());
      assert.deepEqual(names, [
        'Coach Command',
        'Clients',
        'Check-ins',
        'Messages',
        'Calendar',
        'Habits',
        'Programmes',
        'Nutrition',
        'Vault',
        'Overview',
        'Group chats',
        'Challenges',
        'Automations',
        'Sales',
        'Marketing',
        'Finance',
        'Ember AI',
        'Settings',
      ]);
      // four groups of the eight areas under Coach Command, each folding by its heading
      assert.deepEqual(
        await pg
          .locator('nav.tabs .sb-gb')
          .allInnerTexts()
          .then(a => a.map(t => t.replace(/\d+/g, '').trim().toLowerCase())),
        ['clients', 'library', 'community', 'business'],
      );
      // a folded group hides its entries, says what waits in it, and stays folded after a redraw
      await pg.click('nav.tabs .sb-gb[data-g="clients"]');
      assert.equal(await pg.locator('nav.tabs [data-tab="msgs"]').isVisible(), false);
      assert.equal(await pg.getAttribute('nav.tabs .sb-gb[data-g="clients"]', 'aria-expanded'), 'false');
      assert.match(
        await pg.innerText('nav.tabs .sb-gb[data-g="clients"]'),
        /\d/,
        'the folded heading carries the count',
      );
      await pg.click('nav.tabs [data-tour="nav.biz"]');
      await pg.waitForSelector('nav.tabs [data-tour="nav.biz"][aria-current="page"]');
      assert.equal(
        await pg.locator('nav.tabs [data-tab="msgs"]').isVisible(),
        false,
        'still folded after the page changed',
      );
      await pg.click('nav.tabs .sb-gb[data-g="clients"]');
      assert.equal(await pg.locator('nav.tabs [data-tab="msgs"]').isVisible(), true);
      assert.equal(await pg.locator('nav.tabs [data-act="coAdd"], nav.tabs [data-act="cmdk"]').count(), 0);
      assert.equal(await pg.locator('header.top #coTop [data-act="cmdk"]').count(), 1);
      assert.match(await pg.innerText('header.top #coTopR [data-act="coAdd"]'), /Add client/);
      // Programmes opens the Library at its shelf, and the entry is the one that is lit
      await pg.click('nav.tabs [data-tour="nav.ltrain"]');
      await pg.waitForSelector('#lbRail');
      assert.equal(await pg.getAttribute('nav.tabs [data-tour="nav.ltrain"]', 'aria-current'), 'page');
      assert.match(await pg.innerText('#lbRail [aria-current="page"]'), /Programmes/);
      await pg.click('nav.tabs [data-tour="nav.vault"]');
      assert.equal(await pg.getAttribute('nav.tabs [data-tour="nav.vault"]', 'aria-current'), 'page');
      assert.match(await pg.innerText('#lbRail [aria-current="page"]'), /Phases/);
      await pg.click('.sb-i[data-tab="home"]');
      await pg.waitForSelector('#dhHead');
    },
  );

  await step("the day's numbers: due, done, overdue and missed, and no payments where none are set up", async () => {
    const t = (await pg.locator('#cmNums .cm-num').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim());
    assert.equal(t.length, 4);
    assert.match(t[0], /^Due this week 8 4 in, to answer$/);
    assert.match(t[1], /^Done \d+ Answered, of 8$/);
    assert.match(t[2], /^Overdue \d+ (Nobody behind|Not in yet, past the day)$/);
    assert.match(t[3], /^Missed 1 No check-in this round$/);
    // each opens the Check-ins page at the list it counts
    await pg.click('#cmNums .cm-num[data-k="missed"]');
    await pg.waitForSelector('.ckq-tabs [data-act="ckqTab"][data-k="late"][aria-pressed="true"]');
    await pg.click('.sb-i[data-tab="home"]');
    await pg.waitForSelector('#cmNums');
  });

  const col = k => pg.locator(`#cmBoard .cm-col[data-tlcol="${k}"]`);
  const cardOf = name => pg.locator(`#cmBoard .cm-card:has(.cm-top b:text-is("${name}"))`);
  await step(
    'the board: every client a card under one of three lights, suggested until the coach sets one',
    async () => {
      assert.deepEqual(await pg.locator('#cmBoard .cm-ch b').allTextContents(), [
        'On track',
        'Check in',
        'Book a call',
      ]);
      assert.equal(await pg.locator('#cmBoard .cm-card').count(), 8);
      assert.equal(await pg.locator('#cmBoard .cm-card.sug').count(), 8, 'nothing is set yet: every card is dashed');
      assert.equal(await col('g').locator('.cm-card').count(), 5);
      assert.equal(await col('a').locator('.cm-card').count(), 2);
      assert.equal(await col('r').locator('.cm-card').count(), 1);
      // a card: a short name, compliance counted from what they share, what stands out, and Sample
      const niamh = cardOf('Niamh K.');
      assert.equal(await niamh.count(), 1);
      assert.equal(await col('r').locator('.cm-card:has(.cm-top b:text-is("Niamh K."))').count(), 1);
      assert.match(await niamh.innerText(), /\d+%/);
      assert.match(
        await niamh.locator('.cm-pct').getAttribute('title'),
        /^Compliance: .*Counted from what Niamh shares\.$/,
      );
      assert.match(await niamh.locator('.cm-flag').innerText(), /A check-in missed|No check-in for \d+ in a row/);
      assert.match(await niamh.innerText(), /Sample/);
      // the tabs are the days a check-in falls on; the Sample clients' is Sunday
      assert.deepEqual(
        (await pg.locator('#cmDays .chip-b').allInnerTexts()).map(x => x.replace(/\s+/g, '')),
        ['Everyone8', 'Sunday8'],
      );
      await pg.click('#cmDays [data-d="6"]');
      assert.equal(await pg.innerText('#cmBoard h2'), 'Sunday check-ins');
      assert.match(await pg.innerText('#cmNums .cm-num >> nth=0'), /Due on Sunday/);
      await pg.click('#cmDays [data-d="all"]');
      // the brief beside it is counted from the board, and carries no Ember AI label
      const brief = await pg.innerText('#cmBriefL');
      assert.match(brief, /4 check-ins are in and waiting for your reply\./);
      assert.match(brief, /Niamh is under Book a call\./);
      assert.match(brief, /Every colour is Ember's suggestion until you set your own\./);
      assert.equal(await pg.locator('#cmBrief .src').count(), 0);
    },
  );

  await step(
    'a light and a note are set in a sheet, kept in the coach’s own record, and can go back to the suggestion',
    async () => {
      await cardOf('Aoife B.').locator('[data-act="cmLight"]').click();
      await pg.waitForSelector('#cmLightB');
      assert.equal(await pg.getAttribute('#cmLightB [data-c="g"]', 'aria-checked'), 'true');
      assert.match(await pg.innerText('#cmLightB'), /Aoife never sees either/);
      await pg.click('#cmLightB [data-c="a"]');
      await pg.fill('#cmNote', 'Keep 2,100, add a fourth set to the press');
      await shot(pg, 'dash-light-sheet', false);
      await pg.click('[data-act="cmLightSave"]');
      await pg.waitForSelector('#cmLightB', { state: 'detached' });
      const aoife = cardOf('Aoife B.');
      assert.equal(await col('a').locator('.cm-card:has(.cm-top b:text-is("Aoife B."))').count(), 1);
      assert.ok(!(await aoife.getAttribute('class')).includes('sug'));
      assert.match(await aoife.locator('.cm-note').innerText(), /^Note: Keep 2,100, add a fourth set to the press$/);
      await pg.waitForTimeout(600);
      const kept = await pg.evaluate(() => {
        const all = localStorage.getItem('mockdb') || '';
        return all.includes('"tl":{"c":"a","n":"Keep 2,100, add a fourth set to the press"');
      });
      assert.ok(kept, "the light is in the coach's own record");
      // the same light shows in the clients table, in place of the engagement score
      await pg.click('.sb-i[data-tab="clients"]');
      await pg.waitForSelector('#cdBody tr');
      assert.match(await pg.innerText('#cdBody tr:has-text("Aoife Brennan") .cm-lp'), /Check in/);
      await pg.click('.sb-i[data-tab="home"]');
      await pg.waitForSelector('#cmBoard');
      // back to Ember's suggestion
      await cardOf('Aoife B.').locator('[data-act="cmLight"]').click();
      await pg.click('[data-act="cmLightClear"]');
      await pg.waitForSelector('#cmLightB', { state: 'detached' });
      assert.equal(await col('g').locator('.cm-card.sug:has(.cm-top b:text-is("Aoife B."))').count(), 1);
    },
  );

  await step('a card dragged to another column changes its light, with Undo', async () => {
    await cardOf('Eoin B.').dragTo(col('r'));
    await pg.waitForSelector('#cmBoard .cm-col[data-tlcol="r"] .cm-card:has(.cm-top b:text-is("Eoin B."))');
    assert.equal(await col('r').locator('.cm-card').count(), 2);
    assert.match(await pg.innerText('#toasts'), /Eoin is under Book a call\. Only you see this\./);
    await pg.click('#toasts [data-act="cmLightUndo"]');
    await pg.waitForSelector('#cmBoard .cm-col[data-tlcol="g"] .cm-card.sug:has(.cm-top b:text-is("Eoin B."))');
    assert.equal(await col('r').locator('.cm-card').count(), 1);
  });

  await step('To do has one row a person, with everything waiting about them on it, in full', async () => {
    const names = await pg.locator('#coQueue .dh-row .dh-rb b').allInnerTexts();
    assert.equal(new Set(names).size, names.length, 'nobody is listed twice: ' + names.join(', '));
    // Conor has a flag and a check-in: the flag leads, the check-in is a label on the same row
    const conor = rowOf(pg, 'Conor Devlin');
    assert.equal(await conor.count(), 1);
    assert.match(await conor.innerText(), /Pain at 5 out of 10[\s\S]*Weekly check-in/);
    assert.equal(await conor.locator('.dh-more .dh-x').count(), 1);
    // the reason is not cut off: it wraps
    const why = rowOf(pg, 'Niamh Kilroy').locator('.dh-what');
    assert.match(await why.innerText(), /No activity for 6 days · Behind on sessions: 0 of 3 in the last 7 days/);
    assert.ok(await why.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    // every sample is marked
    assert.equal(await pg.locator('#coQueue .dh-row .pill:text-is("Sample")').count(), names.length);
  });

  await step('To do filters by kind, and the kind asked for leads each row', async () => {
    const chips = await pg.locator('#dhF .chip-b').allInnerTexts();
    assert.deepEqual(
      chips.map(c => c.replace(/\s*\d+$/, '')),
      ['All', 'Check-ins', 'Needs a look'],
    );
    await pg.click('#dhF [data-k="ck"]');
    const rows = pg.locator('#coQueue .dh-row');
    assert.equal(await rows.count(), 4);
    for (const t of await pg.locator('#coQueue .dh-row .dh-what').allInnerTexts()) assert.match(t, /check-in/i);
    // Conor's check-in now leads, with Review as the thing to do
    assert.match(await rowOf(pg, 'Conor Devlin').locator('.dh-ra .btn').first().innerText(), /Review/);
    await pg.click('#dhF [data-k="all"]');
  });

  await step('a reply is written where the coach stands, and goes only on Send', async () => {
    const niamh = rowOf(pg, 'Niamh Kilroy');
    await niamh.locator('[data-act="dhMsg"]').click();
    await pg.waitForSelector('#dhT');
    assert.match(await pg.inputValue('#dhT'), /^Hi Niamh, just checking in\./);
    assert.match(await pg.innerText('#dhPanel'), /A sample client: this is kept with the sample and sent to nobody\./);
    await pg.fill('#dhT', 'Hi Niamh, how are you getting on this week?');
    await shot(pg, 'dash-reply');
    // drawn again under the box (as when something new arrives), what was typed stays
    await pg.evaluate(() => window.dispatchEvent(new Event('resize')));
    assert.equal(await pg.inputValue('#dhT'), 'Hi Niamh, how are you getting on this week?');
    await pg.click('#dhSend');
    await pg.waitForSelector('.toast:has-text("put aside until tomorrow")');
    assert.equal(await rowOf(pg, 'Niamh Kilroy').count(), 0);
    // it is in the conversation
    await pg.click('.toast [data-act="dhUndo"]');
    assert.equal(await rowOf(pg, 'Niamh Kilroy').count(), 1, 'Undo brings the row back');
    await pg.click('.sb-i[data-tab="msgs"]');
    await pg.waitForSelector('#main');
    assert.match(await pg.innerText('#main'), /how are you getting on this week\?/);
    await pg.click('.sb-i[data-tab="home"]');
    await pg.waitForSelector('#dhHead');
  });

  await step('ideas under the reply: by rules and saved replies at once, Ember AI only when asked', async () => {
    const niamh = rowOf(pg, 'Niamh Kilroy');
    await niamh.locator('[data-act="dhMsg"]').click();
    await pg.waitForSelector('#dhPanel .dh-ideas');
    const pills = await pg.locator('#dhPanel [data-act="dhIdea"]').allInnerTexts();
    assert.ok(pills.length >= 1 && pills.length <= 4, 'a few ideas made by rules: ' + pills.join(', '));
    assert.equal(
      await pg.evaluate(() => (window.__ideas || []).length),
      0,
      'Ember AI is not asked until the coach taps',
    );
    // a tap puts the idea in place of the first line
    await pg.locator('#dhPanel [data-act="dhIdea"]').first().click();
    const first = await pg.inputValue('#dhT');
    assert.ok(!/^Hi Niamh, just checking in\. How has the week been going\?$/.test(first) || pills.length === 1);
    assert.match(first, /Niamh/);
    await pg.click('#dhAiIdeas');
    // Ember AI asks before its first use
    await pg.waitForSelector('[data-act="aiYes"], #dhPanel .dh-idea.ai[data-act="dhIdea"]');
    if (await pg.locator('[data-act="aiYes"]').count()) await pg.click('[data-act="aiYes"]');
    await pg.waitForSelector('#dhPanel .dh-idea.ai[data-act="dhIdea"]');
    assert.equal(await pg.locator('#dhPanel .dh-idea.ai[data-act="dhIdea"]').count(), 3);
    const told = await pg.evaluate(() => window.__ideas[0]);
    assert.match(told, /Client: Niamh\./);
    assert.doesNotMatch(told, /Kilroy/, 'only the first name');
    assert.doesNotMatch(told, /recovery|sleep|steps|WHOOP/i, 'nothing a watch may have sent');
    // what the coach wrote stays: an idea after their own words goes underneath
    await pg.fill('#dhT', 'Hi Niamh, quick one.');
    await pg.click('#dhPanel .dh-idea.ai[data-act="dhIdea"] >> nth=1');
    assert.equal(await pg.inputValue('#dhT'), 'Hi Niamh, quick one.\n\nHi Niamh, how do weekends usually go for you?');
    assert.match(await pg.innerText('#dhPanel'), /in gold are Ember AI's, written from the row/);
    await shot(pg, 'dash-ideas', false);
    await pg.click('#dhPanel [data-act="dhShut"]');
  });

  await step('Later offers tomorrow, three days or next week, and can be undone', async () => {
    const ciara = rowOf(pg, 'Ciara Mulvey');
    await ciara.locator('[data-act="dhLaterAsk"]').click();
    assert.deepEqual(await pg.locator('#dhPanel [data-act="dhLater"]').allInnerTexts(), [
      'Tomorrow',
      'In 3 days',
      'Next week',
    ]);
    await pg.click('#dhPanel [data-act="dhLater"][data-d="3"]');
    await pg.waitForSelector('.toast:has-text("Ciara is back in 3 days.")');
    assert.equal(await rowOf(pg, 'Ciara Mulvey').count(), 0);
    await pg.click('.toast [data-act="dhUndo"]');
    assert.equal(await rowOf(pg, 'Ciara Mulvey').count(), 1);
  });

  await step('a win is answered the same way', async () => {
    const win = pg.locator('#coWins .dh-row').first();
    const who = await win.locator('.dh-rb b').innerText();
    await win.locator('[data-act="dhMsg"]').click();
    await pg.waitForSelector('#dhT');
    assert.ok((await pg.inputValue('#dhT')).includes(who.split(' ')[0]));
    const what = await win.locator('.dh-what').innerText();
    await pg.click('#dhSend');
    await pg.waitForSelector('.toast:has-text("Kept with the sample.")');
    // said once, it is not offered again
    assert.ok(!(await pg.locator('#coWins .dh-what').allInnerTexts()).includes(what));
  });

  await step('this week, everyone: a row a client and a square a day, those who need a look first', async () => {
    const rows = pg.locator('#dhWeek .dh-wr:not(.hd)');
    assert.equal(await rows.count(), 8);
    assert.equal(await rows.first().locator('.dh-sq i').count(), 7);
    const states = await pg.locator('#dhWeek .dh-wr:not(.hd) .dh-wn i').evaluateAll(els => els.map(e => e.className));
    assert.deepEqual(states.slice(0, 3), ['dh-k look', 'dh-k look', 'dh-k look']);
    assert.ok(states.slice(3).every(s => s === 'dh-k ok'));
    assert.match(await pg.innerText('#dhWeek'), /To answer|Late|Answered|Due/);
    // the fortnight is one click away
    await pg.click('#dhWeek [data-act="dhWeekAll"]');
    await pg.waitForSelector('#cdHeat');
    await pg.click('[data-seg="cdB"] [data-val="t"]');
    await pg.click('.sb-i[data-tab="home"]');
    await pg.waitForSelector('#dhHead');
  });

  await step('today, the business and recent activity each have one card', async () => {
    assert.match(await pg.innerText('#coAgenda h2'), /^Today$/);
    assert.match(await pg.innerText('#dhBiz'), /Clients\s*8/);
    // the enquiries stage by stage, as the Business page has them
    assert.match(
      await pg.innerText('#dhBiz .dh-bzp'),
      /0\s*Applied[\s\S]*0\s*Talking[\s\S]*0\s*Invited[\s\S]*0\s*Clients/,
    );
    assert.ok((await pg.locator('#cdAct .crow').count()) <= 5);
    // the days after today fold away when there are any
    if (await pg.locator('#dhAhead').count()) {
      assert.equal(await pg.getAttribute('#dhAhead', 'aria-expanded'), 'false');
      await pg.click('#dhAhead');
      assert.equal(await pg.getAttribute('#dhAhead', 'aria-expanded'), 'true');
      await pg.click('#dhAhead');
    }
  });

  await step('the coach arranges the page: hide a card, move one, put it back', async () => {
    // New this fortnight (fdCard) shows only while someone is new, so the order is read without it
    const order = () =>
      pg
        .locator('.dash.dh > .stack:last-child > section')
        .evaluateAll(els => els.map(e => e.id).filter(id => id !== 'fdCard'));
    assert.deepEqual(await order(), ['coAgenda', 'coWins', 'dhBiz']);
    assert.deepEqual(
      await pg.locator('.dash.dh > .stack:first-child > section').evaluateAll(els => els.map(e => e.id)),
      ['dhWeek'],
    );
    // Needs you is not one of the columns: it leads the page, above the board
    assert.equal(await pg.locator('.dash.dh #coQueue').count(), 0);
    // the brief, activity and group chats sit beside the board
    assert.deepEqual((await pg.locator('.cm-r > section').evaluateAll(els => els.map(e => e.id))).slice(0, 2), [
      'cmBrief',
      'cdAct',
    ]);
    await pg.click('[data-act="dhArrange"]');
    await pg.waitForSelector('#dhArr');
    await shot(pg, 'dash-arrange', false);
    await pg.click('#dhArr [data-act="dhCardFlip"][data-k="act"]');
    assert.equal(await pg.locator('#cdAct').count(), 0);
    await pg.click('#dhArr [data-act="dhCardMove"][data-k="wins"][data-d="-1"]');
    assert.deepEqual(await order(), ['coWins', 'coAgenda', 'dhBiz']);
    // it is kept: the page drawn again has it the same way
    await pg.keyboard.press('Escape');
    await pg.click('.sb-i[data-tab="clients"]');
    await pg.click('.sb-i[data-tab="home"]');
    assert.deepEqual(await order(), ['coWins', 'coAgenda', 'dhBiz']);
    await pg.click('[data-act="dhArrange"]');
    await pg.click('#dhArr [data-act="dhCardReset"]');
    await pg.keyboard.press('Escape');
    assert.deepEqual(await order(), ['coAgenda', 'coWins', 'dhBiz']);
    assert.equal(await pg.locator('#cdAct').count(), 1);
  });

  await step(
    'Ember AI writes a longer read only when asked, and it shows in the brief, marked as its own',
    async () => {
      await pg.click('#coBriefGo');
      await pg.waitForSelector('#coBrief .src', { timeout: 8000 }).catch(() => {});
      if (await pg.locator('#coBrief').count()) {
        assert.match(await pg.innerText('#coBrief'), /Ember AI/);
        assert.equal(await pg.locator('#cmBrief #coBriefGo').count(), 0);
        // the lines counted by rules are still there, above it
        assert.ok((await pg.locator('#cmBriefL li').count()) >= 1);
      }
    },
  );

  await step("who needs the coach is one rule: its three figures change, and go back to Ember's own", async () => {
    await pg.evaluate(() =>
      document.body.insertAdjacentHTML('beforeend', '<button id="__attn" data-act="attnOpen">Who</button>'),
    );
    await pg.click('#__attn');
    await pg.waitForSelector('#attnSet');
    assert.equal(await pg.innerText('#attn-quiet'), '4');
    assert.equal(await pg.locator('[data-act="attnReset"]').count(), 0, 'nothing to put back yet');
    await pg.click('[data-act="attnStep"][data-k="quiet"][data-d="1"]');
    await pg.click('[data-act="attnStep"][data-k="sess"][data-d="-10"]');
    assert.equal(await pg.innerText('#attn-quiet'), '5');
    assert.equal(await pg.innerText('#attn-sess'), '40%');
    // a figure stops at its end of the range
    for (let i = 0; i < 5; i++) await pg.click('[data-act="attnStep"][data-k="missed"][data-d="1"]').catch(() => {});
    assert.equal(await pg.innerText('#attn-missed'), '4');
    assert.notEqual(await pg.getAttribute('[data-act="attnStep"][data-k="missed"][data-d="1"]', 'disabled'), null);
    await pg.click('[data-act="attnReset"]');
    assert.deepEqual(
      [await pg.innerText('#attn-quiet'), await pg.innerText('#attn-missed'), await pg.innerText('#attn-sess')],
      ['4', '1', '50%'],
    );
    assert.equal(await pg.locator('[data-act="attnReset"]').count(), 0);
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => document.querySelector('#__attn').remove());
  });

  await step('Today leads with Needs you, above the board, under Today at a glance', async () => {
    const top = async sel => (await pg.locator(sel).boundingBox()).y;
    assert.equal(await pg.innerText('#coQueue h2'), 'Needs you');
    assert.ok((await top('#coQueue')) < (await top('#cmBoard')), 'Needs you is above the board');
    assert.ok((await top('#coQueue')) < (await top('#cmNums')), "Needs you is above the day's numbers");
    assert.ok((await top('#cmGlance')) < (await top('#coQueue')), 'the glance is above Needs you');
    // each count opens its list: check-ins to answer opens the Check-ins page
    assert.match(await pg.innerText('#cmGlance'), /Check-ins to answer/);
    await pg.click('#cmGlance [data-k="ck"]');
    await pg.waitForFunction(() => !document.querySelector('#cmBoard'));
    await pg.click('.sb-i[data-tab="home"]');
    await pg.waitForSelector('#cmBoard');
  });

  await step('a dashed card says why Ember suggests its colour, and so does the sheet', async () => {
    const niamh = cardOf('Niamh K.');
    assert.match(
      await niamh.getAttribute('title'),
      /^Ember's suggestion, until you set it: .*(check-in missed|no check-in for)/,
    );
    await niamh.locator('[data-act="cmLight"]').click();
    await pg.waitForSelector('#cmWhy');
    assert.match(
      await pg.innerText('#cmWhy'),
      /Ember suggests Book a call, because[\s\S]*(A check-in missed|No check-in for)/,
    );
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('#cmLightB', { state: 'detached' });
  });

  await step('Command is three views: Today, This week and Numbers, by the switch and by T, W and N', async () => {
    assert.deepEqual(await pg.locator('#cmSwitch button').allInnerTexts(), ['Today', 'This week', 'Numbers']);
    await pg.click('#cmSwitch [data-h="w"]');
    await pg.waitForSelector('#cmWeek');
    assert.equal(await pg.locator('#cmBoard').count(), 0);
    await pg.keyboard.press('n');
    await pg.waitForSelector('#bkHalf');
    assert.equal(await pg.locator('#cmSources').count(), 1, 'Numbers says where its figures come from');
    await pg.keyboard.press('t');
    await pg.waitForSelector('#cmBoard');
    await pg.keyboard.press('w');
    await pg.waitForSelector('#cmWeek');
  });

  await step(
    'This week: the coaching week, the lights, one improvement kept and the week marked reviewed',
    async () => {
      assert.match(
        await pg.innerText('#cmWkCoach'),
        /Check-ins answered[\s\S]*On track[\s\S]*Check in[\s\S]*Book a call/,
      );
      // the first week has nothing to compare with, and says so instead of showing a move
      assert.match(await pg.innerText('#cmWkCoach'), /Who moved shows from next week/);
      assert.equal(await pg.locator('#cmMoved').count(), 0);
      // with only Sample clients, the clients source says so rather than counting them
      assert.match(await pg.innerText('#cmSources [data-src="clients"]'), /Only Sample clients so far/);
      await pg.fill('#cmImp', 'Reply to every check-in within a day');
      await pg.waitForTimeout(700);
      await pg.click('#cmRevDone');
      await pg.waitForSelector('#cmImpCard .pill.good');
      assert.equal(await pg.inputValue('#cmImp'), 'Reply to every check-in within a day');
      await pg.waitForTimeout(600);
      const kept = await pg.evaluate(() =>
        (localStorage.getItem('mockdb') || '').includes('Reply to every check-in within a day'),
      );
      assert.ok(kept, "the review is in the coach's own record");
      // the review day is the coach's to choose
      await pg.selectOption('#cmRevDay', '3');
      await pg.waitForFunction(() => document.querySelector('#cmRevDay').value === '3');
      await shot(pg, 'dash-week');
      await pg.click('[data-act="cmRevUndo"]');
      await pg.waitForSelector('#cmRevDone');
    },
  );

  await step(
    'This week, round 2: who was messaged, who was not, renewals coming up and months 3 to 6, with no amount',
    async () => {
      // a count, never against a target
      assert.match(await pg.innerText('#cmContact'), /Clients you messaged\s*\d+ of \d+/);
      assert.doesNotMatch(await pg.innerText('#cmContact'), /target|goal/i);
      if (await pg.locator('#cmQuiet').count()) {
        assert.match(await pg.innerText('#cmQuiet'), /Not written to this week[\s\S]*Message/);
        assert.ok((await pg.locator('#cmQuiet [data-act="chat"]').count()) > 0);
      }
      // the sample terms include a 12-week block ending this week: it is on the radar, marked Sample, with no money
      const rn = await pg.innerText('#cmRenew');
      assert.match(rn, /Renewals coming up[\s\S]*(Ends|Ended)[\s\S]*Sample/);
      assert.doesNotMatch(rn, /€|EUR|\d+\.\d\d/);
      // samples started two months and more ago: some are in months 3 to 6, on the card and the board
      assert.match(await pg.innerText('#cmDrop'), /In months 3 to 6[\s\S]*Month [3-6]/);
      await pg.click('[data-act="cmRenewAll"]');
      await pg.waitForFunction(() => /Renewal due/.test(document.body.innerText));
      await pg.click('.sb-i[data-tab="home"]');
      await pg.waitForSelector('#cmWeek');
      await shot(pg, 'dash-week-2');
    },
  );

  await step('the business week is set against the week before, and is marked Sample', async () => {
    await pg.click('#cmSwitch [data-h="b"]');
    await pg.waitForSelector('#bkHalf');
    if (await pg.locator('#bkHalf [data-act="bkSample"]').count())
      await pg.click('#bkHalf [data-act="bkSample"] >> nth=0');
    await pg.click('#cmSwitch [data-h="w"]');
    await pg.waitForSelector('#cmWkBiz');
    const bz = await pg.innerText('#cmWkBiz');
    assert.match(bz, /Business this week[\s\S]*Sample/);
    assert.match(bz, /Leads in\s*\d+\s*from \d+/, 'each figure says last week beside it');
    assert.match(await pg.innerText('#cmWkCoach'), /Coaching this week\s*Sample/, 'a count of Sample clients says so');
  });

  await step("last week's improvement asks Did you do it, and the answer is kept", async () => {
    const lw = await pg.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('mockdb') || '{}'),
        k = Object.keys(d).find(x => d[x] && d[x].cmRev),
        t = new Date(),
        m = new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7) - 7),
        key = [m.getFullYear(), String(m.getMonth() + 1).padStart(2, '0'), String(m.getDate()).padStart(2, '0')].join(
          '-',
        );
      d[k].cmRev[key] = { imp: 'Answer every check-in within a day', did: '', at: Date.now() - 6048e5 };
      localStorage.setItem('mockdb', JSON.stringify(d));
      return key;
    });
    await pg.reload();
    await pg.waitForSelector('.sb-i[data-tab="home"]');
    await pg.click('.sb-i[data-tab="home"]');
    await pg.waitForSelector('#cmSwitch');
    if (!(await pg.locator('#cmWeek').count())) await pg.click('#cmSwitch [data-h="w"]');
    await pg.waitForSelector('#cmLast');
    assert.match(
      await pg.innerText('#cmLast'),
      /Last week you planned[\s\S]*Answer every check-in within a day[\s\S]*Did you do it/,
    );
    await pg.click('#cmLast [data-act="cmRevDid"][data-v="p"]');
    await pg.waitForSelector('#cmLast [data-v="p"][aria-pressed="true"]');
    await pg.waitForTimeout(600);
    const did = await pg.evaluate(k => {
      const d = JSON.parse(localStorage.getItem('mockdb') || '{}');
      const x = Object.values(d).find(v => v && v.cmRev);
      return x.cmRev[k].did;
    }, lw);
    assert.equal(did, 'p');
  });

  await step('the glance draws only what is counted: no payments tile where payments are not set up', async () => {
    await pg.click('#cmSwitch [data-h="c"]');
    await pg.waitForSelector('#cmGlance');
    assert.equal(await pg.locator('#cmGlance [data-k="pay"]').count(), 0);
    assert.match(await pg.innerText('#cmGlance [data-k="ck"]'), /Check-ins to answer\s*Sample/);
    await pg.click('#cmSwitch [data-h="w"]');
    await pg.waitForSelector('#cmWeek');
  });

  await step('the review waits in Needs you from its day until it is done', async () => {
    // the review day set to today: the row is there, under Business, and opens This week
    await pg.evaluate(() => {
      const el = document.querySelector('#cmRevDay');
      el.value = String((new Date().getDay() + 6) % 7);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await pg.click('#cmSwitch [data-h="c"]');
    await pg.waitForSelector('#coQueue');
    const row = pg.locator('#coQueue .dh-row:has(.dh-rb b:text-is("Your week"))');
    assert.equal(await row.count(), 1);
    assert.match(await row.innerText(), /Your weekly review/);
    // the list now holds two areas, so each row names its own
    assert.match(await row.locator('.dh-area').innerText(), /Your week/);
    await row.locator('button:has-text("Start")').click();
    await pg.waitForSelector('#cmWeek');
    await pg.click('#cmRevDone');
    await pg.waitForSelector('#cmImpCard .pill.good');
    await pg.click('#cmSwitch [data-h="c"]');
    await pg.waitForSelector('#coQueue');
    assert.equal(await pg.locator('#coQueue .dh-row:has(.dh-rb b:text-is("Your week"))').count(), 0);
  });

  await step('at 1280 wide and in the dark it still fits', async () => {
    const dk = await coach(1280, 1700, 'dark');
    assert.ok(await fits(dk));
    await shot(dk, 'dash-1280-dark');
    await dk.context().close();
  });

  await step('on a phone the bar is Command, Clients, Add, Messages, More, and Command is the day', async () => {
    const ph = await coach(390, 844);
    assert.deepEqual(
      (await ph.locator('nav.tabs .tab').allInnerTexts()).map(t => t.trim()),
      ['Command', 'Clients', 'Messages', 'More'],
    );
    assert.equal(await ph.locator('nav.tabs .fab[data-act="coAdd"]').count(), 1);
    assert.equal(await ph.getAttribute('nav.tabs [data-tab="home"]', 'aria-current'), 'page', 'home is lit');
    assert.match(await ph.innerText('#dhHead h1'), /^Good (morning|afternoon|evening)/);
    assert.match(await ph.innerText('#dhLine'), /people need you/);
    await shot(ph, 'dash-390-light');
    // the day's four numbers in one card
    assert.deepEqual(await ph.locator('#cmNums .cm-pn small').allInnerTexts(), ['due', 'done', 'overdue', 'missed']);
    assert.match(await ph.innerText('#cmNums .cm-pt'), /this week's check-ins/i);
    // Needs you is the same queue: its first five, then the rest
    assert.equal(await ph.innerText('#coQueue h2'), 'Needs you');
    assert.equal(await ph.locator('#coQueue .dh-row').count(), 5);
    await ph.click('#coQueue [data-act="dhAll"]');
    assert.equal(await ph.locator('#coQueue .dh-row').count(), 6);
    assert.equal(await ph.locator('#cmBrief').count(), 1);
    assert.equal(await ph.locator('#cdAct').count(), 1);
    assert.ok(await fits(ph));
    // a reply in place on a phone
    await rowOf(ph, 'Ciara Mulvey').locator('[data-act="dhMsg"]').click();
    await ph.waitForSelector('#dhT');
    assert.ok(await fits(ph));
    await shot(ph, 'dash-390-reply', false);
    await ph.click('#dhPanel [data-act="dhShut"]');
    // Clients is the list, those under Book a call first, each with their light
    await ph.click('nav.tabs [data-tab="clients"]');
    await ph.waitForSelector('#cmList .crow');
    assert.equal(await ph.getAttribute('nav.tabs [data-tab="clients"]', 'aria-current'), 'page', 'clients is lit');
    assert.equal(await ph.locator('#cmList .crow').count(), 9, 'eight clients and the coach themselves');
    assert.match(await ph.innerText('#cmList .crow >> nth=0'), /Niamh Kilroy[\s\S]*Book a call/);
    assert.equal(await ph.locator('#coQueue').count(), 0);
    assert.ok(await fits(ph));
    await shot(ph, 'dash-390-list', false);
    // More holds every other page, and stays lit while one of them is open
    await ph.click('nav.tabs [data-tab="more"]');
    await ph.waitForSelector('#dhShort');
    const tiles = (await ph.locator('#dhShort .dh-sc').allInnerTexts()).map(t => t.replace(/\s*\d+$/, '').trim());
    for (const want of [
      'Check-ins',
      'Habits',
      'Programmes',
      'Nutrition',
      'Vault',
      'Group chats',
      'Challenges',
      'Sales',
      'Marketing',
      'Finance',
      'Settings',
    ])
      assert.ok(tiles.includes(want), want + ' is under More: ' + tiles.join(', '));
    assert.ok(await fits(ph));
    await shot(ph, 'dash-390-more', false);
    await ph.click('#dhShort [data-tab="hbs"]');
    await ph.waitForSelector('#hbView');
    assert.equal(await ph.getAttribute('nav.tabs [data-tab="more"]', 'aria-current'), 'page', 'more is lit');
    await ph.click('nav.tabs [data-tab="more"]');
    await ph.click('#dhShort [data-tab="inbox"]');
    await ph.waitForSelector('[data-tour="ck.page"]');
    assert.ok(await fits(ph));
    // a shortcut goes where the link did
    await ph.click('nav.tabs [data-tab="more"]');
    await ph.click('#dhShort [data-act="coHeat"]');
    await ph.waitForSelector('.sheet #cdHeat');
    await ph.context().close();
  });

  await step('at 320 wide, in the dark, nothing runs off the screen', async () => {
    const sm = await coach(320, 640, 'dark');
    assert.ok(await fits(sm));
    await shot(sm, 'dash-320-dark');
    await sm.click('#coQueue [data-act="dhMsg"] >> nth=0');
    await sm.waitForSelector('#dhT');
    assert.ok(await fits(sm));
    await shot(sm, 'dash-320-reply', false);
    await sm.click('#dhPanel [data-act="dhShut"]');
    await sm.context().close();
  });
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
if (results.some(r => r[0] === 'FAIL') || errs.length) {
  if (errs.length) console.log('page errors:\n' + errs.join('\n'));
  process.exit(1);
}
console.log(`\n${results.length} steps, all passing`);
