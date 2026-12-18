// A coach's first run: the coach account (age and coach terms, not the everyday health screen), a few words
// about their coaching, the set-up Ember AI drafts from them (a stand-in here) beside what a client sees, how the
// week runs, the first clients, and "Get set up" on the desk. Also "Stuck? Ask", and the everyday diary asking
// about health information only when the coach opens it.
//   node web/test/browser/coachstart.e2e.mjs  (after a build); SHOTS=dir also saves pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { TOURS, tourSteps } from '../../src/app/tours.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const SHOTS = process.env.SHOTS || '';

const server = spawn('python3', ['-m', 'http.server', '8794'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8794/index.html';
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
          .slice(0, 14)
          .join(' | '),
    ]);
  }
};

/* the stand-in for Ember AI: a set-up drafted from the coach's words, with one thing the check must drop */
const standIn = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (/answer a coach's question about how the app/.test(input)) {
        window.__help = input;
        return { answer: 'Clients, Invite a client. Ember makes a link and a code for you to send.', found: true };
      }
      if (!/help a fitness and nutrition coach set up their coaching/.test(input)) return json(input, o);
      window.__setup = input;
      return {
        page: {
          about: 'I coach busy parents online to get stronger and leaner without living in the gym.',
          offers: 'Online coaching\nA programme built around your week',
          how: 'We start with a consultation, then check in every Sunday.',
        },
        welcome: 'Welcome aboard. Fill in the consultation form when you have ten minutes and we will get going.',
        hours: 'I reply within a day, Monday to Friday.',
        ck: { wd: 6, tm: '19:00' },
        consult: {
          title: 'Getting started',
          qs: [
            { t: 'What would make the next three months a success?', k: 'long', r: 1 },
            { t: 'How many days a week can you train?', k: 'num', u: 'days' },
            { t: 'Upload your bloods', k: 'file' },
          ],
        },
        checkin: {
          title: 'Sunday check-in',
          qs: [
            { t: 'How did the week go?', k: 'scale', r: 1 },
            { t: 'What got in the way?', k: 'long' },
          ],
        },
        pkg: {
          title: 'First four weeks',
          about: 'The basics, one week at a time.',
          lessons: [
            {
              t: 'Why protein first',
              nt: 'Protein keeps you full and protects muscle while you lose fat. Start each meal with it.',
              key: 'Protein first',
            },
            {
              t: 'Guaranteed results',
              nt: 'Lose 10 kg in a month with this miracle plan that is guaranteed to work for everyone.',
              key: 'x',
            },
          ],
          habits: ['Hit your protein target', 'A habit Ember does not have'],
        },
        captions: ['I now coach on Ember Train. Spaces are open for January.'],
        size: 'some',
        from: 'trainerize',
      };
    };
    return cap;
  };
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
const stored = (pg, key) => pg.evaluate(k => JSON.parse(localStorage.getItem('ember:' + k) || 'null'), key);
const shot = async (pg, name) => {
  if (!SHOTS) return;
  await pg.waitForTimeout(700); // steps slide in, and toasts and sheets go
  await pg.screenshot({ path: path.join(SHOTS, name + '.png') });
};
/* someone arriving by the coach's own sign-up link, on a device alone */
const arrive = async (width, height = 844, dark = false) => {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('set')) return;
    sessionStorage.setItem('set', '1');
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP + '#coach-start');
  await pg.waitForSelector('#csAcct');
  return pg;
};
const account = async pg => {
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1988');
  await pg.click('#csTerms');
  await pg.click('#csAcctGo');
  await pg.waitForSelector('#csRun #csDesc');
};

try {
  await step('a coach is asked for their age and the coach terms, not about their own health information', async () => {
    const pg = await arrive(390);
    const t = await text(pg, '#csAcct');
    assert.match(t, /Your coach account/);
    assert.match(t, /terms for coaches/);
    assert.doesNotMatch(t, /what you eat, your weight/);
    await shot(pg, '01-account-390');
    // the terms must be ticked
    await pg.fill('#hcD', '03');
    await pg.fill('#hcM', '03');
    await pg.fill('#hcY', '1988');
    await pg.click('#csAcctGo');
    assert.match(await text(pg, '#hcMsg'), /Tick to agree/);
    // and someone under 18 cannot coach
    await pg.fill('#hcY', String(new Date().getFullYear() - 16));
    await pg.click('#csTerms');
    await pg.click('#csAcctGo');
    assert.match(await text(pg, '#hcMsg'), /18 or over/);
    await pg.fill('#hcY', '1988');
    await pg.click('#csAcctGo');
    await pg.waitForSelector('#csRun #csDesc');
    const c = await stored(pg, 'meta:consent').catch(() => null);
    if (c) assert.equal(c.health, false, 'their own health information is not agreed to yet');
    await pg.context().close();
  });

  await step(
    'their own words are read as they type, then Ember AI drafts the set-up beside a client’s view',
    async () => {
      const pg = await arrive(1280, 900);
      await account(pg);
      await shot(pg, '02-about-1280');
      await pg.fill('#csName', 'Ann Coach');
      await pg.fill(
        '#csDesc',
        'I coach busy parents online, fat loss and strength. About 12 clients on Trainerize, check-ins on Sunday evenings.',
      );
      const read = await text(pg, '#csRead');
      assert.match(read, /Coming from Trainerize/);
      assert.match(read, /6 to 50 clients/);
      assert.match(read, /Sundays at 18:00/);
      await pg.click('#csDraftGo');
      // Ember AI asks before its first use
      await pg.waitForSelector('[data-act="aiYes"]');
      await pg.click('[data-act="aiYes"]');
      await pg.waitForSelector('#csP-pkg');
      const prompt = await pg.evaluate(() => window.__setup);
      assert.match(prompt, /busy parents/);
      assert.match(prompt, /Hit your protein target/, 'the habit library is offered by name');
      const t = await text(pg, '#csBody');
      assert.match(t, /Drafted by Ember AI/);
      assert.match(t, /Getting started/);
      assert.doesNotMatch(t, /Upload your bloods/, 'a file question is dropped');
      assert.doesNotMatch(t, /Guaranteed results/, 'a lesson that promises results is dropped');
      assert.doesNotMatch(t, /A habit Ember does not have/, 'a habit not in the library is dropped');
      assert.match(await text(pg, '.cs-phone'), /Welcome aboard/);
      // what the client sees follows the words
      await pg.click('#csP-welcome [data-act="csRow"]');
      await pg.fill('#csHello', 'Hello and welcome.');
      assert.match(await text(pg, '.cs-phone'), /Hello and welcome/);
      await shot(pg, '03-setup-1280');
      // leaving the package out takes it out of the client's view
      await pg.click('[data-act="csKeep"][data-k="pkg"]');
      assert.doesNotMatch(await text(pg, '.cs-phone'), /First four weeks/);
      await pg.click('[data-act="csKeep"][data-k="pkg"]');
      // one line each, with what it says now; one opens at a time
      assert.match(
        await text(pg, '#csP-checkin'),
        /Weekly check-in \| Sunday check-in · 2 questions · Sundays at 18:00, sent for you/,
      );
      assert.match(await text(pg, '#csP-hours'), /When you reply \| I reply within a day, Monday to Friday\./);
      await pg.click('#csP-checkin [data-act="csRow"]');
      assert.ok(!(await pg.isVisible('#csHello')), 'the welcome closes when another line opens');
      assert.ok(await pg.isVisible('#csTm'));
      // the check-in day the coach named, not Ember's Friday
      assert.equal(await pg.getAttribute('[data-act="csDay"][data-k="wd"][aria-pressed="true"]', 'data-v'), '6');
      assert.equal(await pg.inputValue('#csHours'), 'I reply within a day, Monday to Friday.');
      const fort = await text(pg, '#csFort');
      assert.match(fort, /The day they join \| Your welcome message/);
      assert.match(fort, /Weekly check-in/);
      assert.match(await text(pg, '#csP-call'), /Off for now/);
      await pg.click('#csP-call [data-act="csRow"]');
      await pg.click('#call');
      assert.match(await text(pg, '#csCallN'), /times over the next four weeks/);
      assert.match(await text(pg, '#csS-call'), /Tue, Thu, 18:00 to 20:00/);
      assert.match(await text(pg, '#csFort'), /Asked to book a first call/);
      await shot(pg, '04-week-1280');
      await pg.click('[data-act="csSetupNext"]');
      await pg.waitForSelector('.cs-choice');
      assert.match(await text(pg, '#csBody'), /Bring your clients over from Trainerize/);
      await shot(pg, '05-bring-1280');
      // "Take the tour first" ends the set-up and opens the tour on its first step
      await pg.click('[data-act="csFinish"][data-then="look"]');
      await pg.waitForFunction(() => !document.querySelector('#csRun'));
      await pg.waitForSelector('#tour .tu-card h3');
      assert.equal(await text(pg, '#tour .tu-card h3'), tourSteps(TOURS.coach[0], true)[0].t);
      // what each new client gets, kept on the coach's account
      const co = await pg.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('mockdb') || '{}'),
          all = Object.entries(db);
        const coach = all.find(([k]) => /meta\/coach$/.test(k));
        const forms = all.filter(([k]) => /\/forms\//.test(k)).map(([, v]) => v);
        return { coach: coach && coach[1], forms, keys: Object.keys(db) };
      });
      const CO = co.coach || {};
      assert.equal(CO.starter && CO.starter.msg, 'Hello and welcome.');
      assert.equal(CO.ckSend && CO.ckSend.wd, 6);
      assert.equal(CO.hours, 'I reply within a day, Monday to Friday.');
      assert.equal(CO.about && CO.about.from, 'trainerize');
      assert.ok(
        co.forms.some(f => f.title === 'Sunday check-in' && f.ai === 1),
        'the drafted check-in is the coach’s own',
      );
      await pg.context().close();
    },
  );

  await step('the desk carries Get set up, and Stuck? Ask answers from Ember’s notes', async () => {
    const pg = await arrive(390);
    await account(pg);
    await pg.fill('#csName', 'Ann Coach');
    await shot(pg, '02-about-390');
    await pg.click('[data-act="csStarters"]');
    await pg.waitForSelector('#csP-welcome');
    assert.match(await text(pg, '#csBody'), /Ember's starters/);
    await shot(pg, '03-setup-390');
    await pg.click('#csP-checkin [data-act="csRow"]');
    await shot(pg, '04-week-390');
    await pg.click('[data-act="csSetupNext"]');
    await pg.waitForSelector('.cs-choice');
    assert.match(await text(pg, '#csBody'), /Invite your first client/);
    await pg.click('[data-act="csFinish"][data-then="desk"]');
    await pg.waitForSelector('#csSetup');
    const t = await text(pg, '#csSetup');
    assert.match(t, /Get set up/);
    assert.match(t, /Take the tour/);
    assert.match(t, /Invite your first client/);
    await shot(pg, '06-desk-390');
    // the first line is the tour: it opens the list of chapters (the tour itself is walked in tour.e2e.mjs)
    await pg.click('#csSetup [data-act="tuOpen"]');
    await pg.waitForSelector('#tuList');
    // every chapter but Team's, which is offered only to a coach whose Team page is drawn (no team stand-in here)
    assert.equal(await pg.locator('#tuList .tu-chr').count(), TOURS.coach.filter(c => c.area !== 'team').length);
    await pg.keyboard.press('Escape');
    await pg.click('[data-act="csAsk"]');
    await pg.fill('#csQ', 'How do I invite someone?');
    await pg.click('#csAskGo');
    await pg.waitForSelector('[data-act="aiYes"]');
    await pg.click('[data-act="aiYes"]');
    await pg.waitForSelector('.cs-answer');
    assert.match(await text(pg, '.cs-answer'), /Invite a client/);
    assert.match(await pg.evaluate(() => window.__help), /How do I invite someone\?/);
    await pg.keyboard.press('Escape');
    // hidden, Get set up can always be brought back: by Undo, and from Arrange
    await pg.click('#csSetup [data-act="csHide"]');
    await pg.waitForSelector('.toast:has-text("Bring it back from Arrange")');
    assert.equal(await pg.locator('#csSetup').count(), 0);
    await pg.click('.toast [data-act="csShow"]');
    await pg.waitForSelector('#csSetup');
    await pg.click('#csSetup [data-act="csHide"]');
    await pg.waitForSelector('.toast');
    await pg.click('nav.tabs [data-tab="more"]'); // Arrange is under More on a phone
    await pg.click('#dhShort [data-act="dhArrange"]');
    await pg.waitForSelector('#dhArSetup [data-act="csFlip"][aria-checked="false"]');
    await shot(pg, '06b-arrange-setup-390');
    await pg.click('#dhArSetup [data-act="csFlip"]');
    await pg.waitForSelector('#dhArSetup [data-act="csFlip"][aria-checked="true"]');
    await pg.keyboard.press('Escape');
    await pg.click('nav.tabs [data-tab="home"]');
    await pg.waitForSelector('#csSetup');
    // their own diary asks about their health information first
    await pg.click('#chipMode'); // the Coach and Me switch in the header
    await pg.waitForSelector('#hcCard');
    await pg.context().close();
  });

  await step('do this later leaves the desk as it is, and nothing is wider than the screen at 320 px', async () => {
    const pg = await arrive(320);
    const wide = () => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok((await wide()) <= 0, 'account');
    await account(pg);
    assert.ok((await wide()) <= 0, 'about');
    await pg.click('[data-act="csStarters"]').catch(() => {});
    await pg.fill('#csName', 'Ann').catch(() => {});
    await pg.click('[data-act="csStarters"]');
    await pg.waitForSelector('#csP-welcome');
    await pg.waitForTimeout(400); // the step slides in by a few pixels
    const over = await pg.evaluate(() =>
      [...document.querySelectorAll('#csRun *')]
        .filter(e => e.getBoundingClientRect().right > innerWidth + 0.5)
        .slice(0, 4)
        .map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right)),
    );
    assert.deepEqual(over, [], 'set-up');
    await pg.click('#csP-call [data-act="csRow"]');
    await pg.click('#call');
    await pg.waitForTimeout(400);
    assert.ok((await pg.evaluate(() => document.querySelector('#csRun').scrollWidth - innerWidth)) <= 0, 'week');
    await pg.click('[data-act="coachSetupLater"]');
    await pg.waitForFunction(() => !document.querySelector('#csRun'));
    assert.ok((await stored(pg, 'profile').catch(() => null)) !== undefined);
    await pg.context().close();
  });

  if (SHOTS)
    await step('pictures in dark', async () => {
      const pg = await arrive(390, 844, true);
      await shot(pg, '01-account-390-dark');
      await account(pg);
      await pg.fill('#csName', 'Ann Coach');
      await pg.fill(
        '#csDesc',
        'I coach busy parents online. About 12 clients on Trainerize, check-ins on Sunday evenings.',
      );
      await pg.click('#csDraftGo');
      await pg.waitForSelector('[data-act="aiYes"]');
      await pg.click('[data-act="aiYes"]');
      await pg.waitForSelector('#csP-pkg');
      await shot(pg, '03-setup-390-dark');
      const p2 = await arrive(1440, 900, true);
      await account(p2);
      await p2.fill('#csName', 'Ann Coach');
      await p2.fill(
        '#csDesc',
        'I coach busy parents online. About 12 clients on Trainerize, check-ins on Sunday evenings.',
      );
      await p2.click('#csDraftGo');
      await p2.waitForSelector('[data-act="aiYes"]');
      await p2.click('[data-act="aiYes"]');
      await p2.waitForSelector('#csP-pkg');
      await shot(p2, '03-setup-1440-dark');
      await p2.click('#csP-checkin [data-act="csRow"]');
      await shot(p2, '04-week-1440-dark');
      await p2.click('[data-act="csSetupNext"]');
      await p2.click('[data-act="csFinish"][data-then="desk"]');
      await p2.waitForSelector('#csSetup');
      await shot(p2, '06-desk-1440-dark');
      await pg.context().close();
      await p2.context().close();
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
