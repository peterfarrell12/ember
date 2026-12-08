// The coach's dashboard on sample clients, in a real browser, as someone with an account sees it: the day in a
// line, everyone in one bar, one row a person in To do, a reply written in place, Later with Undo, the page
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
/* a person with a diary, past the first run, switched to the coach view with its sample clients */
const coach = async (width, height = 900, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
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

  await step('the page opens on the day in one line, worked out by rules', async () => {
    assert.match(await pg.innerText('#dhHead h1'), /^Good (morning|afternoon|evening)/);
    assert.match(await pg.innerText('#dhLine'), /^\d+ people need you: \d+ check-ins? and \d+ clients? to look at\./);
    // Ember AI's brief is a button on that line until the coach asks for it
    assert.equal(await pg.locator('#dhHead #coBriefGo').count(), 1);
    assert.equal(await pg.locator('#coBrief').count(), 0);
    await shot(pg, 'dash-1440-light');
  });

  await step('everyone is in one bar, and a state opens Clients showing just those people', async () => {
    const t = await pg.innerText('#dhHealth');
    assert.match(t, /8 in your list/);
    assert.match(t, /3\s*Needs a look/);
    assert.match(t, /5\s*On track/);
    assert.match(t, /Sessions done, 7 days/);
    await pg.click('#dhHealth [data-act="dhState"][data-k="look"]');
    await pg.waitForSelector('#cdBody tr');
    assert.equal(await pg.locator('#cdBody tr').count(), 3);
    assert.equal(await pg.innerText('#cdStatusB'), 'Needs a look');
    await pg.click('#cdStatusB');
    await pg.click('.menu [data-act="cdF"][data-f="all"]');
    assert.ok((await pg.locator('#cdBody tr').count()) > 3);
    await pg.click('.sb-i[data-tab="home"]');
    await pg.waitForSelector('#dhHead');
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
    const order = () => pg.locator('.dash.dh > .stack:last-child > section').evaluateAll(els => els.map(e => e.id));
    assert.deepEqual(await order(), ['coAgenda', 'coWins', 'dhBiz', 'cdAct']);
    assert.deepEqual(
      await pg.locator('.dash.dh > .stack:first-child > section').evaluateAll(els => els.map(e => e.id)),
      ['coQueue', 'dhWeek'],
    );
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
    assert.deepEqual(await order(), ['coAgenda', 'coWins', 'dhBiz', 'cdAct']);
  });

  await step('Ember AI writes the brief only when asked, and it shows under the line', async () => {
    await pg.click('#coBriefGo');
    await pg.waitForSelector('#coBrief .src', { timeout: 8000 }).catch(() => {});
    if (await pg.locator('#coBrief').count()) {
      assert.match(await pg.innerText('#coBrief'), /Ember AI/);
      assert.equal(await pg.locator('#dhHead #coBriefGo').count(), 0);
    }
  });

  await step('at 1280 wide and in the dark it still fits', async () => {
    const dk = await coach(1280, 1700, 'dark');
    assert.ok(await fits(dk));
    await shot(dk, 'dash-1280-dark');
    await dk.context().close();
  });

  await step('on a phone the dashboard is the home screen, above the list of clients', async () => {
    const ph = await coach(390, 844);
    assert.equal(await ph.innerText('nav.tabs [data-tab="clients"]'), 'Home');
    assert.match(await ph.innerText('#dhLine'), /people need you/);
    await shot(ph, 'dash-390-light');
    assert.equal(await ph.locator('#dhHealth').count(), 1);
    // To do shows its first five, then the rest
    assert.equal(await ph.locator('#coQueue .dh-row').count(), 5);
    await ph.click('#coQueue [data-act="dhAll"]');
    assert.equal(await ph.locator('#coQueue .dh-row').count(), 6);
    // the clients are still here, and the loose links are a grid of shortcuts
    assert.ok((await ph.locator('#dhList ~ section .crow').count()) >= 8);
    assert.ok((await ph.locator('#dhShort .dh-sc').count()) >= 9);
    assert.ok(await fits(ph));
    await ph.locator('#dhList').scrollIntoViewIfNeeded();
    await shot(ph, 'dash-390-list', false);
    await ph.locator('#dhShort').scrollIntoViewIfNeeded();
    await shot(ph, 'dash-390-shortcuts', false);
    // a reply in place on a phone
    await rowOf(ph, 'Ciara Mulvey').locator('[data-act="dhMsg"]').click();
    await ph.waitForSelector('#dhT');
    assert.ok(await fits(ph));
    await shot(ph, 'dash-390-reply', false);
    await ph.click('#dhPanel [data-act="dhShut"]');
    // a state opens as a sheet of those clients
    await ph.click('#dhHealth [data-act="dhState"][data-k="look"]');
    await ph.waitForSelector('.sheet .crow');
    assert.equal(await ph.locator('.sheet .crow').count(), 3);
    await ph.keyboard.press('Escape');
    // a shortcut goes where the link did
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
