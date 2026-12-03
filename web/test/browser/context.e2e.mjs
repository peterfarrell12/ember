// "Bring what you already use": a coach gives Ember their own material (a pasted form, a text file, a sheet
// of clients) in the first run and from the desk. Ember AI (a stand-in here) says what is in it; the coach
// looks at each piece beside the original, and what is kept becomes their set-up in their own words. A sheet
// of clients is set aside and never sent, and a health screening is named but never brought in.
//   node web/test/browser/context.e2e.mjs  (after a build); SHOTS=dir also saves pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));
const SHOTS = process.env.SHOTS || '';

const server = spawn('python3', ['-m', 'http.server', '8796'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8796/index.html';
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

/* the stand-in for Ember AI: what it "reads" from each source, with things the check must drop or only name */
const standIn = () => {
  const use = window.claude.use;
  window.__reads = [];
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (!/material that a fitness and nutrition coach already uses/.test(input)) return json(input, o);
      window.__reads.push(input);
      if (/Eating out guide/.test(input))
        return {
          pieces: [
            {
              kind: 'guide',
              title: 'Eating out without losing the week',
              text: 'Pick a protein first, then vegetables, then decide on the rest. Have a glass of water before you order.',
            },
            { kind: 'list', title: 'Before your first session', lines: ['Water bottle', 'Trainers', 'A towel'] },
            { kind: 'link', title: 'Book a call', url: 'https://cal.example.org/dara' },
            { kind: 'link', title: 'Not a link', url: 'javascript:alert(1)' },
            { kind: 'habit', name: 'Hit your protein target' },
            { kind: 'habit', name: 'Phone out of the bedroom' },
            { kind: 'recipes', title: 'High protein breakfasts', n: 6 },
          ],
          missed: ['A price list'],
        };
      return {
        pieces: [
          {
            kind: 'consult',
            title: 'Getting started with Dara',
            qs: [
              { t: 'What would make the next three months a success?', k: 'long', r: 1 },
              { t: 'How many days a week can you train?', k: 'num', u: 'days' },
              { t: 'Upload your bloods', k: 'file' },
            ],
          },
          {
            kind: 'checkin',
            title: 'Sunday check-in',
            qs: [
              { question: 'How did the week go, out of 10?', type: 'scale', required: true },
              { question: 'What got in the way?', type: 'single', options: ['Time', 'Sleep', 'Stress'] },
            ],
          },
          { kind: 'screening', title: 'PAR-Q', qs: [{ t: 'Do you have a heart condition?', k: 'yn' }] },
          {
            kind: 'welcome',
            text: 'Welcome to the team. Fill in your consultation when you have ten minutes and I will build your plan.',
          },
          { kind: 'about', about: 'I coach shift workers online.', offers: 'Online coaching', how: '' },
          { kind: 'programme', title: 'Four day upper lower' },
        ],
        missed: [],
      };
    };
    return cap;
  };
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s*\n+\s*/g, ' | ');
// device-only mode keeps every document in the stand-in store, by path
const docs = (pg, part) =>
  pg.evaluate(p => {
    const d = JSON.parse(localStorage.getItem('mockdb') || '{}');
    return Object.keys(d)
      .filter(k => k.includes(p))
      .map(k => d[k]);
  }, part);
const coachRec = async pg => (await docs(pg, '/meta/coach'))[0] || (await pg.evaluate(() => CO));
const shot = async (pg, name) => {
  if (!SHOTS) return;
  await pg.waitForTimeout(600);
  await pg.screenshot({ path: path.join(SHOTS, name + '.png') });
};
const arrive = async (width, height = 844, dark = false) => {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('set')) return;
    sessionStorage.setItem('set', '1');
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    localStorage.setItem('ember:usage:asked', '1');
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP + '#coach-start');
  await pg.waitForSelector('#csAcct');
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1988');
  await pg.click('#csTerms');
  await pg.click('#csAcctGo');
  await pg.waitForSelector('#csRun #csDesc');
  return pg;
};
const FORMS = `Getting started with Dara
1. What would make the next three months a success?
2. How many days a week can you train?
Sunday check-in
1. How did the week go, out of 10?
2. What got in the way? Time / Sleep / Stress
PAR-Q: Do you have a heart condition?
Welcome to the team. Fill in your consultation when you have ten minutes and I will build your plan.`;
const file = (name, body, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(body) });
const noOverflow = async (pg, sel) =>
  assert.ok(
    await pg.evaluate(s => {
      const el = document.querySelector(s);
      return el.scrollWidth <= el.clientWidth + 1;
    }, sel),
    'nothing is wider than the screen',
  );

try {
  await step('in the first run a coach brings their own forms instead of describing their coaching', async () => {
    const pg = await arrive(1280, 900);
    await pg.fill('#csName', 'Dara Coach');
    await pg.click('#csOwnGo');
    await pg.waitForSelector('#cxDrop');
    await shot(pg, '01-add-1280');
    assert.match(await text(pg, '.sheet'), /never asks for a password/);
    assert.ok(await pg.isDisabled('#cxGo'), 'nothing to read yet');
    // pasted text, a text file, a sheet of clients and a kind of file Ember cannot read
    await pg.fill('#cxPaste', FORMS);
    await pg.click('[data-act="ctxPasteAdd"]');
    const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#cxDrop')]);
    await chooser.setFiles([
      file(
        'Eating out guide.txt',
        'Eating out guide\nPick a protein first, then vegetables.\nBook a call: https://cal.example.org/dara',
      ),
      file('clients.csv', 'Name,Email\nAoife Byrne,aoife@example.org\nCian Daly,cian@example.org', 'text/csv'),
      file('deck.key', 'x', 'application/octet-stream'),
    ]);
    await pg.waitForFunction(() => document.querySelectorAll('#cxSrcs .cx-src').length === 4);
    const srcs = await text(pg, '#cxSrcs');
    assert.match(srcs, /clients\.csv \| A list of people: not read here \| Bring your clients in with Moving to Ember/);
    assert.match(srcs, /deck\.key \| Ember cannot read this kind of file/);
    assert.match(await text(pg, '.sheet-f'), /Read all 2/);
    assert.match(await text(pg, '.sheet-f'), /Takes 2 of today’s 40/);
    await shot(pg, '02-added-1280');
    await pg.click('#cxGo');
    await pg.waitForSelector('[data-act="aiYes"]'); // Ember AI asks before its first use
    await pg.click('[data-act="aiYes"]');
    await pg.waitForSelector('#cxSave');
    const reads = await pg.evaluate(() => window.__reads);
    assert.equal(reads.length, 2, 'one request for each source that can be read');
    assert.ok(!reads.some(r => /aoife@example\.org|Cian Daly/.test(r)), 'the sheet of clients is never sent');
    assert.match(reads[0], /What would make the next three months a success/);
    const found = await text(pg, '.sheet-b');
    assert.match(
      found,
      /Ember AI found 1 consultation form \(2 questions\), 1 check-in form \(2 questions\), your welcome, words for your page, 1 guide, 1 checklist, 1 link, 2 habits, 1 programme and recipes/,
    );
    assert.match(found, /PAR-Q \| Health screening \| Not brought in/);
    assert.doesNotMatch(found, /heart condition/, 'a screening’s questions never come back');
    assert.doesNotMatch(found, /Upload your bloods|Not a link/);
    assert.match(found, /left out because it fits nothing above: A price list/);
    // look at a piece beside the original
    await pg.click('[data-act="ctxLook"] >> nth=1');
    const look = await text(pg, '.cx-look');
    assert.match(look, /How did the week go, out of 10\?.*required/);
    assert.match(look, /What got in the way\?.*Time, Sleep, Stress/);
    assert.match(look, /Your original: Pasted text/);
    await shot(pg, '03-found-1280');
    // leave the checklist out, then use the rest
    await pg.click('.cx-piece:has-text("Before your first session") [data-act="ctxKeep"]');
    await pg.click('#cxSave');
    await pg.waitForSelector('#csP-consult');
    const t = await text(pg, '#csBody');
    assert.match(t, /From your own material/);
    assert.match(t, /Getting started with Dara/);
    assert.match(t, /Sunday check-in/);
    assert.equal(await pg.inputValue('#csAbout'), 'I coach shift workers online.');
    assert.equal(
      await pg.inputValue('#csHello'),
      'Welcome to the team. Fill in your consultation when you have ten minutes and I will build your plan.',
    );
    assert.match(await text(pg, '.cs-phone'), /Welcome to the team/);
    await shot(pg, '04-setup-own-1280');
    // through the rest of the run: the forms saved are the coach's own, marked as read, and chosen for new clients
    await pg.click('[data-act="csSetupNext"]');
    await pg.click('[data-act="csWeekNext"]');
    await pg.click('[data-act="csFinish"][data-then="desk"]');
    await pg.waitForSelector('#csSetup');
    const fs = await docs(pg, '/forms/'),
      co = await coachRec(pg);
    assert.deepEqual(fs.map(f => f.kind).sort(), ['checkin', 'consult']);
    assert.ok(
      fs.every(f => f.rd === 1 && !f.ai),
      'read from the coach’s own, not drafted',
    );
    assert.equal(fs.find(f => f.kind === 'checkin').qs[1].k, 'one');
    assert.equal(co.newForm.consult, fs.find(f => f.kind === 'consult').id);
    assert.equal(co.starter.msg.slice(0, 19), 'Welcome to the team');
    assert.ok(co.starter.consult && co.starter.ck);
    assert.deepEqual(co.hlib.map(h => h.n).sort(), ['Hit your protein target', 'Phone out of the bedroom']);
    await pg.context().close();
  });

  await step(
    'from the desk on a phone: what is found is saved at once, and nothing is wider than the screen',
    async () => {
      const pg = await arrive(390);
      // set up from Ember's starters first, then bring their own material from Get set up
      await pg.fill('#csName', 'Dara Coach');
      await pg.click('[data-act="csStarters"]');
      await pg.click('[data-act="csSetupNext"]');
      await pg.click('[data-act="csWeekNext"]');
      await pg.click('[data-act="csFinish"][data-then="desk"]');
      await pg.waitForSelector('#csSetup');
      await pg.click('#csSetup [data-act="ctxOpen"]');
      await pg.waitForSelector('#cxDrop');
      await noOverflow(pg, '.sheet');
      await shot(pg, '05-add-390');
      await pg.fill('#cxPaste', FORMS);
      await pg.click('[data-act="ctxPasteAdd"]');
      await pg.click('#cxGo');
      await pg.waitForSelector('[data-act="aiYes"]');
      await pg.click('[data-act="aiYes"]');
      await pg.waitForSelector('#cxSave');
      await pg.click('[data-act="ctxLook"] >> nth=0');
      await noOverflow(pg, '.sheet');
      await shot(pg, '06-found-390');
      assert.match(await text(pg, '#cxSave'), /Save the 4 ticked as my own/);
      await pg.click('#cxSave');
      await pg.waitForSelector('.banner.good');
      const done = await text(pg, '.sheet-b');
      assert.match(done, /Saved as your own: 2 forms, your welcome/);
      assert.match(done, /Four day upper lower/, 'a programme is handed to its own reader');
      await shot(pg, '07-done-390');
      const co = await coachRec(pg);
      assert.ok(co.starter.consult && co.starter.ck && /Welcome to the team/.test(co.starter.msg));
      await pg.context().close();
    },
  );

  await step('dark, at 320: the screens hold', async () => {
    const pg = await arrive(320, 700, true);
    await pg.fill('#csName', 'Dara Coach');
    await pg.click('#csOwnGo');
    await pg.waitForSelector('#cxDrop');
    await pg.fill('#cxPaste', FORMS);
    await pg.click('[data-act="ctxPasteAdd"]');
    await noOverflow(pg, '.sheet');
    await shot(pg, '08-add-320-dark');
    await pg.click('#cxGo');
    await pg.waitForSelector('[data-act="aiYes"]');
    await pg.click('[data-act="aiYes"]');
    await pg.waitForSelector('#cxSave');
    await noOverflow(pg, '.sheet');
    await shot(pg, '09-found-320-dark');
    await pg.context().close();
  });

  await step('no errors on the page', async () => assert.deepEqual(errs, []));
} finally {
  await browser.close();
  server.kill();
}
for (const [s, n] of results) console.log(s, n);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
