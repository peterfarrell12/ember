// A client's page for a coach, in a real browser, as someone with an account sees it: going from one client
// to another without leaving the page, the shorter header and its one menu, what changed since the coach
// last looked, the fortnight day by day, everything set for the client, wins and a note.
//   node web/test/browser/client.e2e.mjs  (after a build)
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
/* a section that sits inside one of a client's seven tabs: its tab first, then the section under it */
const SEC_IN = { ck: 'over', sum: 'prog', well: 'prog', habits: 'prog', files: 'notes', bill: 'notes' };
const sec = async (pg, t) => {
  await pg.click(`[data-act="ccTab"][data-t="${SEC_IN[t]}"]`);
  await pg.click(`[data-act="ccSub"][data-t="${t}"]`);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const fits = pg => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

try {
  const pg = await coach(1440);
  await pg.click('.sb-i[data-tab="clients"]');
  await pg.click('[data-act="coClient"][data-id="s0"] >> nth=0');
  await pg.waitForSelector('#chHd');

  await step('the header is one line of where they stand, Message and one menu', async () => {
    assert.match(await text(pg, '#chHd .ch-line'), /Active today · \d+ weeks with you · Hybrid race build/);
    // Record a video (the coach's video feedback), Message, Brief me and Set up
    assert.equal(await pg.locator('#chHd .ch-acts .btn').count(), 4);
    assert.equal(await pg.locator('#chHd .ch-acts [data-act="mdRec"]').count(), 1);
    await pg.click('#chSetUp');
    const menu = await text(pg, '.menu');
    assert.match(
      menu,
      /Food and training \| Calories and protein \| Calculator and meal plan \| Programme \| Race day \| Day to day \| Habits[\s\S]*Tags/i,
    );
    await shot(pg, 'client-setup-menu');
    await pg.click('.menu [data-act="coTargets"]');
    await pg.waitForSelector('.sheet >> nth=1');
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('#chHd');
  });

  await step('the name opens a list of clients: who needs you first, with why, and a search', async () => {
    await pg.click('#ccSw');
    await pg.waitForSelector('.sw-pop');
    const t = await text(pg, '#swList');
    assert.match(t, /^Need you \| AB \| Aoife Brennan Sample \| Check-in to answer[\s\S]*Everyone else/i);
    await shot(pg, 'client-switcher');
    await pg.fill('#swQ', 'niamh');
    assert.equal(await pg.locator('#swList .sw-r').count(), 1);
    await pg.fill('#swQ', 'nobody at all');
    assert.match(await pg.innerText('#swList'), /No client matches that/);
    // Escape closes the list, not the client's page
    await pg.keyboard.press('Escape');
    assert.equal(await pg.locator('.sw-pop').count(), 0);
    assert.equal(await pg.locator('#chHd').count(), 1);
  });

  await step('choosing another client keeps the section that is open, and the conversation follows', async () => {
    await pg.click('[data-act="ccTab"][data-t="food"]');
    await pg.click('#ccSw');
    await pg.fill('#swQ', 'conor');
    await pg.keyboard.press('Enter');
    await pg.waitForFunction(() => /Conor Devlin/.test(document.querySelector('#ccSw').textContent));
    assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="food"]', 'aria-selected'), 'true');
    assert.match(await pg.getAttribute('#ccPn #chT', 'placeholder'), /Conor/);
    assert.equal(await pg.locator('.scrim').count(), 1, 'one page, not one over another');
  });

  await step('the arrows and the J and K keys step through the list, in the order of the table', async () => {
    const at = await pg.innerText('.sw-at');
    assert.match(at, /^\d+ of \d+$/);
    await pg.click('[data-act="swStep"][data-n="1"]');
    const next = await pg.innerText('#ccSw');
    assert.notEqual(next.trim(), 'Conor Devlin');
    assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="food"]', 'aria-selected'), 'true');
    await pg.locator('#chHd').click({ position: { x: 5, y: 5 } });
    await pg.keyboard.press('k');
    await pg.waitForFunction(() => /Conor Devlin/.test(document.querySelector('#ccSw').textContent));
    assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="food"]', 'aria-selected'), 'true');
  });

  await step('number keys change section, and a section with something waiting has a dot', async () => {
    await pg.keyboard.press('1');
    assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="over"]', 'aria-selected'), 'true');
    await pg.keyboard.press('4');
    assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="train"]', 'aria-selected'), 'true');
    // Conor has a check-in to answer: the Check-in tab carries the dot while another tab is open
    assert.equal(await pg.locator('.ctabs [data-t="over"] .ct-dot').count(), 1);
    await pg.keyboard.press('1');
  });

  await step('the Overview says what changed, and counts from when the coach last looked', async () => {
    await pg.click('#ccSw');
    await pg.click('.sw-r:has-text("Aoife Brennan")');
    await pg.waitForSelector('#chSince');
    // a sample client not looked at before shows the last three days, marked Sample
    assert.match(await text(pg, '#chSince'), /^Since \w+ \d+ \w+ \| Sample \| \d+ \| sessions?/);
    await shot(pg, 'client-overview');
    // an hour on, the same client again: it now counts from the last look
    await pg.clock.install();
    await pg.clock.fastForward('01:05:00');
    await pg.click('[data-act="swStep"][data-n="1"]');
    await pg.click('[data-act="swStep"][data-n="-1"]');
    await pg.waitForSelector('#chSince');
    // an hour on can be tomorrow when this runs late in the evening
    const sameDay = await pg.evaluate(() => new Date(Date.now() - 65 * 60000).getDate() === new Date().getDate());
    assert.match(
      await text(pg, '#chSince'),
      sameDay ? /^Since you last looked \| Earlier today/ : /^Since you last looked \| Yesterday/,
    );
  });

  await step('the charts cover 7, 14 or 30 days, as the coach chooses, and the choice is kept', async () => {
    const pressed = () => pg.getAttribute('#ovPer [aria-pressed="true"]', 'data-val');
    // where they stand sits under Progress
    await sec(pg, 'sum');
    assert.equal(await pressed(), '7');
    assert.match(await text(pg, '#ov-food'), /\d of 7 days logged/);
    assert.match(await text(pg, '#chFort'), /The week, day by day \| Sample/);
    assert.equal(await pg.locator('#chFort .fn-r:not(.fn-hd) >> nth=0 >> .fn-c').count(), 7);
    await pg.click('#ovPer [data-val="30"]');
    await pg.waitForFunction(() => /of 30 days logged/.test(document.querySelector('#ov-food').textContent));
    assert.match(await text(pg, '#ov-train'), /\d+ of \d+ sessions in 30 days/);
    assert.match(await text(pg, '#ov-prog'), /kg in 30 days/);
    assert.match(await pg.getAttribute('#ov-well svg.chart', 'aria-label'), /last 30 days/);
    assert.match(await text(pg, '#chFort'), /The last 30 days, day by day \| Sample[\s\S]*\d+ of 30 days/);
    assert.equal(await pg.locator('#chFort .fn-r:not(.fn-hd) >> nth=0 >> .fn-c').count(), 30);
    await shot(pg, 'client-30-days');
    // going to another client and coming back keeps it
    await pg.click('[data-act="swStep"][data-n="1"]');
    await pg.click('[data-act="swStep"][data-n="-1"]');
    await pg.waitForFunction(() => /Aoife/.test(document.querySelector('#ccSw').textContent));
    await sec(pg, 'sum');
    await pg.waitForSelector('#ovPer');
    assert.equal(await pressed(), '30');
    await pg.click('#ovPer [data-val="14"]');
    await pg.waitForFunction(() => /of 14 days logged/.test(document.querySelector('#ov-food').textContent));
  });

  await step('the fortnight is one grid: a row an area, a column a day, and a day opens its diary', async () => {
    assert.match(await text(pg, '#chFort'), /The fortnight, day by day \| Sample/);
    assert.deepEqual(await pg.locator('#chFort .fn-r:not(.fn-hd) .fn-l').allInnerTexts(), [
      'Food',
      'Training',
      'Weight',
      'Sleep',
      'Steps',
    ]);
    assert.equal(await pg.locator('#chFort .fn-r:not(.fn-hd) >> nth=0 >> .fn-c').count(), 14);
    await pg.locator('#chFort').scrollIntoViewIfNeeded();
    await shot(pg, 'client-fortnight');
    await pg.click('#chFort button.fn-c >> nth=3');
    assert.equal(await pg.getAttribute('[data-act="ccTab"][data-t="food"]', 'aria-selected'), 'true');
    await pg.waitForSelector('#cvDiary, #nuSample');
  });

  await step('everything set for them is one card, and a row goes to the place to change it', async () => {
    await pg.keyboard.press('3'); // Roadmap
    const t = await text(pg, '#chPlan');
    assert.match(
      t,
      /Aoife's plan \| Sample \| Targets \| 2,200 kcal · 130 g protein \| Programme \| Hybrid race build[\s\S]*Race \| 1\d weeks/,
    );
    assert.match(t, /Check-in \| To answer[\s\S]*Habits \| 4 · /);
    await pg.click('#chPlan .pl-r:has-text("Check-in")');
    assert.equal(await pg.getAttribute('[data-act="ccSub"][data-t="ck"]', 'aria-selected'), 'true');
    await pg.keyboard.press('1');
  });

  await step('a note is saved from the Overview, with N to get there and Enter to save', async () => {
    await pg.keyboard.press('4');
    await pg.keyboard.press('n');
    await pg.waitForFunction(() => document.activeElement && document.activeElement.id === 'chNote');
    await pg.keyboard.type('Ask about the knee on Friday');
    await pg.keyboard.press('Enter');
    await pg.waitForFunction(() => /Ask about the knee on Friday/.test(document.querySelector('#chNotes').textContent));
    assert.equal(await pg.inputValue('#chNote'), '');
    await pg.click('[data-act="ccTab"][data-t="notes"]');
    assert.match(await pg.innerText('#ccBody'), /Ask about the knee on Friday/);
    await pg.click('[data-act="ccTab"][data-t="over"]');
  });

  await step('a win writes a line in the box for the coach to send, and is then put aside', async () => {
    const n = await pg.locator('#chWins [data-act="chCheer"]').count();
    assert.ok(n >= 1, 'a win to cheer');
    await pg.click('#chWins [data-act="chCheer"] >> nth=0');
    await pg.waitForFunction(() => /Aoife/.test(document.querySelector('#ccPn #chT').value));
    assert.doesNotMatch(await pg.innerText('#ccPn #chBody'), /That is real progress|Well done\./); // not sent
    assert.equal(await pg.locator('#chWins [data-act="chCheer"]').count(), n - 1);
    await pg.fill('#ccPn #chT', '');
  });

  await step('beside the conversation the area cards keep their shape', async () => {
    await sec(pg, 'sum');
    const boxes = await pg.locator('#ovAreas .ov-a').evaluateAll(els => els.map(e => e.getBoundingClientRect().width));
    assert.ok(Math.min(...boxes) >= 190, 'narrowest card ' + Math.min(...boxes));
    const title = await pg.locator('#ov-ck .between > b').evaluate(e => e.getBoundingClientRect().height);
    assert.ok(title < 30, 'the title is on one line');
  });

  await step('on a phone the header is short, the name still switches, and nothing runs off the side', async () => {
    for (const w of [390, 320]) {
      const ph = await coach(w, 800);
      await ph.click('.tabs [data-tab="clients"]');
      await ph.click('[data-act="coClient"][data-id="s0"] >> nth=0');
      await ph.waitForSelector('#chHd');
      // from under the name to the end of the section tabs: the prototype's header took about 260. The
      // package strip under the header is its own line, and is kept slim
      const [tall, strip] = await ph.evaluate(() => {
        const pk = document.querySelector('#chPkg'),
          sh = pk ? pk.getBoundingClientRect().height + 16 : 0;
        return [
          document.querySelector('.ctabs').getBoundingClientRect().bottom -
            document.querySelector('.sheet-h').getBoundingClientRect().bottom -
            sh,
          sh,
        ];
      });
      assert.ok(tall < (w === 390 ? 185 : 205), 'at ' + w + ' wide the header takes ' + tall);
      assert.ok(strip > 0 && strip < 110, 'the package strip takes ' + strip);
      assert.equal(await fits(ph), true);
      await ph.click('[data-act="ccTab"][data-t="train"]');
      await ph.click('#ccSw');
      await ph.waitForSelector('.sw-pop');
      const pop = await ph.locator('.sw-pop').evaluate(e => e.getBoundingClientRect());
      assert.ok(pop.left >= 0 && pop.right <= w, 'the list fits');
      if (w === 390) await shot(ph, 'client-phone-switcher');
      await ph.click('.sw-r:has-text("Niamh Kilroy")');
      await ph.waitForFunction(() => /Niamh/.test(document.querySelector('#ccSw').textContent));
      assert.equal(await ph.getAttribute('[data-act="ccTab"][data-t="train"]', 'aria-selected'), 'true');
      assert.equal(await ph.locator('.scrim').count(), 1, 'the same sheet, not another over it');
      await sec(ph, 'sum');
      await ph.locator('#chFort').scrollIntoViewIfNeeded();
      assert.equal(await fits(ph), true);
      if (w === 390) await shot(ph, 'client-phone-fortnight');
      await ph.context().close();
    }
  });

  await step('your own Insights have the same fortnight, in your words', async () => {
    const me = await browser.newContext({ viewport: { width: 390, height: 844 } });
    for (const f of ['seed.js', 'mock.js']) await me.addInitScript({ path: proto + f });
    await me.addInitScript(() => {
      localStorage.setItem('ember:device-only', '1');
      localStorage.setItem('ember:guided', '1');
    });
    const p = await me.newPage();
    p.on('pageerror', e => errs.push(String(e)));
    await p.goto(APP);
    await p.waitForSelector('#hcCard');
    await p.fill('#hcD', '12');
    await p.fill('#hcM', '6');
    await p.fill('#hcY', '1990');
    await p.click('#hcCard .btn');
    await p.waitForSelector('.tabs [data-tab="today"]');
    await p.click('.tabs [data-tab="today"]');
    await p.click('#fvProgress [data-tab="progress"]');
    await p.click('[data-seg] [data-v="ins"], [data-act="seg"][data-v="ins"]').catch(() => {});
    if (!(await p.locator('#chFort').count())) await p.locator('button:has-text("Insights")').first().click();
    await p.waitForSelector('#chFort');
    const t = await text(p, '#chFort');
    assert.match(t, /^Your week \| 7 days \| 14 days \| 30 days/);
    await p.click('#chFort [data-val="14"]');
    await p.waitForFunction(() => /^Your fortnight/.test(document.querySelector('#chFort').innerText));
    assert.match(t, /Worked out on your device from your own diary/);
    assert.equal(await p.locator('#chFort button.fn-c').count(), 0);
    await p.locator('#chFort').scrollIntoViewIfNeeded();
    await shot(p, 'my-fortnight');
    await me.close();
  });

  /* the walkthrough of 7 December (Plan 4): the header at the page's edge, a package as a strip, cards packed by
     height, Brief me with charts over 7, 14 or 30 days, and Movement on Training */
  const wk = await coach(1440);
  await wk.click('.sb-i[data-tab="clients"]');
  await wk.click('[data-act="coClient"][data-id="s0"] >> nth=0');
  await wk.waitForSelector('#chHd');

  await step(
    'the back arrow lines up with the page, Message steps aside beside the conversation, the package is a strip',
    async () => {
      const [arrow, page] = await wk.evaluate(() => [
        document.querySelector('.cc-back').getBoundingClientRect().left,
        document.querySelector('#chHd').getBoundingClientRect().left,
      ]);
      assert.ok(Math.abs(arrow - page) <= 2, 'the back button starts at the page edge: ' + arrow + ' and ' + page);
      // the Check-in tab keeps the whole width for the check-in; on any other tab the conversation is beside the page
      assert.equal(await wk.locator('.cc-row.cp-on').count(), 0, 'folded on the Check-in tab');
      await wk.click('[data-act="ccTab"][data-t="road"]');
      assert.ok(await wk.locator('.cc-row.cp-on').count(), 'the conversation is open beside the page');
      assert.equal(await wk.locator('#chHd .ch-msg').isVisible(), false);
      assert.match(
        await text(wk, '#chPkg'),
        /Ignite phase \| 2 past their day \| Sample \| Day 8 of 14 · 6 of 11 done · Next: /,
      );
      assert.equal(await wk.locator('#cvPkgs').count(), 0, 'no Packages card on the Overview');
      await shot(wk, 'client-header-1440');
    },
  );

  await step('half-width cards are packed by height, none left beside an empty column', async () => {
    assert.ok((await wk.locator('#ccBody > .cv-pack').count()) >= 1);
    await wk.click('[data-act="ccTab"][data-t="train"]');
    await wk.waitForSelector('#trsGrid');
    assert.equal(await wk.locator('#ccBody > section:not(.wide)').count(), 0, 'every half card is in a packed box');
    assert.match(
      await text(wk, '#trsMove'),
      /Movement \| Sample[\s\S]*steps a day, 14 days[\s\S]*Outdoor run[\s\S]*Strava is never shown/,
    );
    await shot(wk, 'client-training-1440');
  });

  await step('Brief me: four counted charts over 7 days, then 14, and Ember AI asked only on a press', async () => {
    await wk.click('[data-act="ccTab"][data-t="over"]');
    await wk.click('#chHd [data-act="coClientBrief"]');
    await wk.waitForSelector('#brBody .br-g');
    if (await wk.locator('[data-act="aiYes"]').count()) await wk.click('[data-act="aiYes"]');
    for (const id of ['brFood', 'brWeight', 'brTrain', 'brHabits']) assert.ok(await wk.locator('#' + id).count(), id);
    assert.match(await text(wk, '#brFood'), /Calories[\s\S]*kcal a day of 2,200[\s\S]*Logged \d of 7 days/);
    assert.match(await text(wk, '#brTrain'), /planned sessions? done/);
    assert.match(await text(wk, '#brBody .br-top'), /Sample/);
    assert.equal((await wk.locator('#brBody .br-g svg.chart').count()) >= 3, true);
    await shot(wk, 'client-brief-1440');
    await wk.click('#brBody [data-act="seg"][data-val="14"]');
    assert.match(await text(wk, '#brFood'), /of 14 days/);
    await wk.waitForSelector('#brAskGo >> text=last 14 days');
    await wk.keyboard.press('Escape');
  });
  await wk.close();

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} steps passed`);
process.exit(failed ? 1 : 0);
