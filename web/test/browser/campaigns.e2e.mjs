// A coach's Email pages under Marketing in a real browser, with a stand-in for the server (window.__campStand):
// the chips beside Your page; Contacts as one list of leads, clients (by name only) and the coach's own, with
// where each stands; a contact added by hand with how they agreed; a list brought in with the coach's
// statement, the unsubscribed kept as never to email; a campaign from a starter that cannot go while a prompt
// is left, written, previewed, tested and sent; who is left out and why; one scheduled; the log; a draft from
// Ember AI with a claim dropped; and the layout at 390 and 320, light and dark, and on a computer.
// What may be sent to whom is tested on the server (supabase/tests/campaigns.sql, mail-handler.test.mjs).
//   node web/test/browser/campaigns.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

// Email is under Grow: the Grow tab, then Email in its switch
const toMail = async pg => {
  await pg.click('#mkSeg [data-v="grow"]');
  await pg.waitForSelector('#mkGrow');
  await pg.click('#mkGrow [data-v="mail"]');
  await pg.waitForSelector('.mk-subs');
};

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8798'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8798/index.html';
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
          .slice(0, 9)
          .join(' | '),
    ]);
  }
};
const PEOPLE = [
  {
    k: 'l:1',
    kind: 'lead',
    first: 'Aoife',
    last: 'Byrne',
    email: 'aoife@example.test',
    stage: 'new',
    src: 'ig',
    tags: ['gym'],
    st: 'ok',
  },
  {
    k: 'l:2',
    kind: 'lead',
    first: 'Cian',
    last: 'Daly',
    email: 'cian@example.test',
    stage: 'working',
    src: 'ref',
    tags: [],
    st: 'none',
  },
  {
    k: 'l:3',
    kind: 'lead',
    first: 'Niamh',
    last: 'Kelly',
    email: 'niamh@example.test',
    stage: 'new',
    src: 'ig',
    tags: ['gym'],
    st: 'wait',
  },
  { k: 'c:1', kind: 'client', first: 'Sean', last: 'M', tags: [], st: 'ok' },
  { k: 'c:2', kind: 'client', first: 'Orla', last: 'F', tags: [], st: 'none' },
  {
    k: 'e:gone@example.test',
    kind: 'own',
    own: true,
    first: 'Gone',
    last: 'Away',
    email: 'gone@example.test',
    tags: ['newsletter'],
    st: 'withdrawn',
    why: 'unsub',
  },
  {
    k: 'e:long',
    kind: 'own',
    own: true,
    first: 'Bartholomew-Maximilian',
    last: 'Featherstonehaugh-Cholmondeley',
    email: 'a-very-long-address-that-must-not-push-the-page-wide@a-long-domain-name.example.test',
    tags: ['newsletter', 'spring workshop', 'gym', 'five', 'six'],
    st: 'ok',
  },
];

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* the stand-in for Ember AI: a draft with one sentence that promises a result, which must not survive */
const standIn = () => {
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap) return cap;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (!/write one marketing email/.test(input)) return json(input, o);
      window.__campPrompts = (window.__campPrompts || []).concat([input]);
      return {
        subject: 'Three places from January',
        preview: 'A short note from me',
        blocks: [
          {
            t: 'p',
            x: 'Hi {first_name},\n\nI have three places opening in January. You are guaranteed to lose 5 kg in a month.',
          },
          { t: 'btn', x: 'Book a call', u: 'https://evil.example/track' },
          { t: 'btn', x: 'See my page', u: '{page_link}' },
        ],
      };
    };
    return cap;
  };
};
/* a coach who agreed to the coach terms and put the set-up aside */
const coach = async (width, stand, height = 900, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(standIn);
  await ctx.addInitScript(s => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    // the older Marketing, held to what it does for as long as ?try=off goes back to it
    localStorage.setItem('ember:marketingNew', '0');
    window.__pushStand = true;
    window.__campStand = s;
  }, stand);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(APP + '#coach-start');
  await pg.waitForSelector('#csAcct');
  await pg.fill('#hcD', '03');
  await pg.fill('#hcM', '03');
  await pg.fill('#hcY', '1988');
  await pg.click('#csTerms');
  await pg.click('#csAcctGo');
  await pg.waitForSelector('#csRun');
  await pg.click('[data-act="coachSetupLater"]');
  await pg.waitForFunction(() => !document.querySelector('#csRun'));
  await pg.waitForSelector('#dhHead');
  await pg.waitForTimeout(2600);
  return pg;
};
const STAND = () => ({
  people: JSON.parse(JSON.stringify(PEOPLE)),
  camps: [],
  reply: 'dara@studio.test',
  ready: 'ok',
  fields: { coach: 'Dara Coach', slug: 'dara', book: '' },
});
/* to Marketing, then Email, the way a coach gets there */
const open = async (pg, phone) => {
  if (phone) {
    await pg.click('.tabs [data-tab="more"], .tabs [data-act="coMore"], .tabs button:last-child');
    await pg.waitForSelector('#dhShort [data-tab="mkt"]');
    await pg.click('#dhShort [data-tab="mkt"]');
  } else await pg.click('.sb-i[data-tab="mkt"]');
  await pg.waitForSelector('#mkSeg');
  await toMail(pg);
  await pg.waitForSelector('#mkCamps, #mkPeople');
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
/* nothing is wider than the screen, and nothing inside a card or a sheet pokes out of it */
const fits = async pg => {
  const bad = await pg.evaluate(() => {
    const out = [];
    for (const box of document.querySelectorAll('#mkPage .card, .sheet')) {
      const r = box.getBoundingClientRect();
      for (const e of box.querySelectorAll(
        'button, input, select, textarea, .mk-st, .mk-tag, li, td, .mk-pv, .mk-count',
      ))
        if (e.getClientRects().length && !e.closest('.mk-tblw') && e.getBoundingClientRect().right > r.right + 1)
          out.push((e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().right));
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page wider than the screen');
    return out;
  });
  assert.deepEqual(bad, []);
  return true;
};
const stand = pg => pg.evaluate(() => JSON.parse(JSON.stringify(window.__campStand)));

try {
  const pg = await coach(1280, STAND());

  await step(
    'Marketing opens on Home with Email under Grow; Email opens on Campaigns with what a campaign is',
    async () => {
      await pg.click('.sb-i[data-tab="mkt"]');
      await pg.waitForSelector('#mkSeg');
      assert.equal(await pg.getAttribute('#mkSeg [data-v="home"]', 'aria-pressed'), 'true');
      await toMail(pg);
      await pg.waitForSelector('#mkCamps');
      const t = await pg.innerText('#mkCamps');
      assert.match(t, /One email to a group you choose/);
      assert.match(t, /an unsubscribe link, added by Ember/);
      assert.match(t, /only goes to people who agreed/);
      assert.equal(await pg.locator('#mkWhy').count(), 0);
      assert.ok(await fits(pg));
      await shot(pg, 'camp-1280-empty');
    },
  );

  await step(
    'Contacts: leads, clients and the coach’s own in one list; a client by name, never an address',
    async () => {
      await pg.click('.mk-subs [data-v="people"]');
      await pg.waitForSelector('#mkPeople .mk-tbl');
      assert.match(await pg.innerText('#mkCan'), /7 people\. 3 can be emailed\./);
      const sean = await pg.innerText('.mk-tbl tr[data-k="c:1"]');
      assert.match(sean, /Sean M[\s\S]*kept private[\s\S]*Client[\s\S]*Can be emailed/);
      assert.doesNotMatch(sean, /@/);
      assert.match(await pg.innerText('.mk-tbl tr[data-k="l:3"]'), /Waiting to confirm/);
      assert.match(await pg.innerText('.mk-tbl tr[data-k="l:2"]'), /No consent recorded/);
      assert.match(await pg.innerText('.mk-tbl tr[data-k="e:gone@example.test"]'), /Unsubscribed/);
      await pg.fill('#mkQ', 'gym');
      assert.equal(await pg.locator('.mk-tbl tbody tr').count(), 3);
      await pg.fill('#mkQ', '');
      await pg.click('.mk-chips [data-act="mkF"][data-v="stop"]');
      assert.equal(await pg.locator('.mk-tbl tbody tr').count(), 1);
      await pg.click('.mk-chips [data-act="mkF"][data-v=""]');
      assert.ok(await fits(pg));
      await shot(pg, 'camp-1280-contacts');
    },
  );

  await step('one person: consent history, a tag added, and a client’s sheet says their switch decides', async () => {
    await pg.click('.mk-tbl tr[data-k="c:2"]');
    await pg.waitForSelector('#mkOne .mk-one-h');
    const t = await pg.innerText('#mkOne');
    assert.match(t, /not shown to you[\s\S]*a switch in their own app/);
    assert.equal(await pg.locator('#mkSayOpen').count(), 0, 'a coach cannot state consent for a client');
    await pg.click('[data-act="close"], .sheet-x');
    await pg.click('.mk-tbl tr[data-k="l:2"]');
    await pg.waitForSelector('#mkTagIn');
    await pg.fill('#mkTagIn', 'January');
    await pg.click('[data-act="mkTagAdd"]');
    await pg.waitForTimeout(200);
    assert.deepEqual((await stand(pg)).people.find(p => p.k === 'l:2').tags, ['january']);
    // recording how they agreed needs how, when and the tick
    await pg.click('#mkSayOpen');
    await pg.click('[data-act="mkSayGo"]');
    assert.equal((await stand(pg)).people.find(p => p.k === 'l:2').st, 'none');
    await pg.selectOption('#mkSayHow', { index: 1 });
    await pg.fill('#mkSayWhen', 'at the March workshop');
    await pg.click('#mkSayYes');
    await pg.click('[data-act="mkSayGo"]');
    await pg.waitForFunction(() => !document.querySelector('#mkOne'));
    const cian = (await stand(pg)).people.find(p => p.k === 'l:2');
    assert.equal(cian.st, 'ok');
    assert.equal(cian.consents[0].how, 'coach');
    assert.equal(cian.consents[0].said.when, 'at the March workshop');
  });

  await step('a contact by hand: kept with no consent unless the coach says how they agreed', async () => {
    await pg.click('#mkAddBtn');
    await pg.fill('#mkFirst', 'Tara');
    await pg.fill('#mkEmail', 'not-an-address');
    await pg.click('#mkAddGo');
    assert.equal(await pg.locator('#mkAddGo').count(), 1, 'a bad address is refused');
    await pg.fill('#mkEmail', 'Tara@Example.test');
    await pg.click('#mkAddGo');
    await pg.waitForFunction(() => !document.querySelector('#mkAddGo'));
    const tara = (await stand(pg)).people.find(p => p.email === 'tara@example.test');
    assert.equal(tara.st, 'none');
    await pg.waitForSelector('.mk-tbl tr[data-k="e:tara@example.test"]');
    assert.match(await pg.innerText('.mk-tbl tr[data-k="e:tara@example.test"]'), /No consent recorded/);
  });

  await step('a list pasted in: counted, the coach’s statement asked for, the unsubscribed never emailed', async () => {
    await pg.click('#mkImportBtn');
    await pg.waitForSelector('#mkImpT');
    await pg.fill(
      '#mkImpT',
      'email,first name,status\nfiona@example.test,Fiona,subscribed\nliam@example.test,Liam,unsubscribed\nfiona@example.test,Fiona,subscribed\nnot an address,Nobody,subscribed',
    );
    await pg.click('#mkImpPaste');
    await pg.waitForSelector('#mkImpN');
    const n = await pg.innerText('#mkImpN');
    assert.match(n, /2\s*people found/);
    assert.match(n, /1\s*marked unsubscribed or bounced/);
    assert.ok(await pg.isDisabled('#mkImpGo'), 'nothing comes in until the coach answers whether they agreed');
    await pg.click('#mkImpSay');
    await pg.waitForSelector('#mkSay');
    assert.match(await pg.innerText('#mkSayYes'), /each of these people/);
    await pg.click('#mkImpGo');
    assert.equal(await pg.locator('#mkImpDone').count(), 0, 'the statement is needed first');
    await pg.selectOption('#mkSayHow', { index: 1 });
    await pg.fill('#mkSayWhen', '2025 to 2026');
    await pg.click('#mkSayYes');
    await shot(pg, 'camp-1280-import');
    await pg.click('#mkImpGo');
    await pg.waitForSelector('#mkImpDone');
    const s = await stand(pg);
    assert.equal(s.people.find(p => p.email === 'fiona@example.test').st, 'ok');
    assert.equal(s.people.find(p => p.email === 'fiona@example.test').consents[0].said.by, 'import');
    assert.equal(s.people.find(p => p.email === 'liam@example.test').st, 'withdrawn');
    await pg.click('.sheet-f [data-act="close"]');
  });

  await step('a starter: its prompts stop it; written, the preview is the email and a test must go first', async () => {
    await pg.click('.mk-subs [data-v="camps"]');
    await pg.click('#mkNewBtn');
    await pg.waitForSelector('#mkNewList');
    await pg.click('#mkNewList [data-from^="s:"]');
    await pg.waitForSelector('#mkEd');
    assert.equal(await pg.locator('#mkSeg').count(), 0, 'the editor has the page to itself');
    assert.match(await pg.innerText('#mkChecks'), /square brackets/i);
    assert.ok(await pg.isDisabled('#mkTestBtn'));
    assert.ok(await pg.isDisabled('#mkSendBtn'));
    // write over the whole thing
    await pg.fill('#mkSubject', 'Three places from January, {first_name}');
    const n = await pg.locator('#mkBlocks .mk-b').count();
    for (let i = n - 1; i > 0; i--) await pg.click(`#mkBlocks .mk-b[data-b="${i}"] [data-act="mkBDrop"]`);
    await pg.fill(
      '#mkBlocks .mk-b[data-b="0"] .inp',
      'Hi {first_name},\n\nI have three places opening. <b>No tags</b> here.',
    );
    await pg.click('[data-act="mkBAdd"][data-t="btn"]');
    await pg.fill('#mkBlocks .mk-b-btn input[data-k="x"]', 'See my page');
    await pg.waitForTimeout(900);
    assert.equal(await pg.getAttribute('#mkSt', 'data-st'), 'saved');
    const pv = await pg.innerHTML('#mkPv');
    assert.match(pv, /Three places from January, Aoife/);
    assert.match(pv, /Hi Aoife,/);
    assert.match(pv, /&lt;b&gt;No tags&lt;\/b&gt;/, 'what the coach types is text, never markup');
    assert.match(pv, /href="https:\/\/embertrain\.com\/dara"/);
    assert.match(await pg.innerText('#mkPv'), /Unsubscribe/);
    await pg.click('#mkPvWho');
    assert.match(await pg.innerText('#mkPv'), /Hi there,/);
    assert.match(await pg.innerText('#mkChecks'), /Nothing to fix/);
    assert.ok(!(await pg.isDisabled('#mkTestBtn')));
    assert.ok(await pg.isDisabled('#mkSendBtn'));
    assert.match(await pg.innerText('#mkSendWhy'), /Send yourself a test of this version/);
    assert.match(await pg.innerText('#mkCheckCard'), /does not count opens or clicks/);
    assert.ok(await fits(pg));
    await shot(pg, 'camp-1280-editor');
  });

  await step(
    'who it goes to: counted, with everyone left out and why; a change after the test asks for another',
    async () => {
      const all = await pg.innerText('#mkCount');
      assert.match(all, /5\s*people get it/);
      assert.match(all, /left out: no consent recorded/);
      assert.match(all, /left out: unsubscribed/);
      await pg.click('#mkAud [data-act="mkAudWho"][data-v="lead"]');
      await pg.waitForFunction(() => /2\s*people get it/.test(document.querySelector('#mkCount').innerText));
      await pg.click('#mkTestBtn');
      await pg.waitForSelector('#mkTested');
      assert.equal((await stand(pg)).tests, 1);
      assert.ok(!(await pg.isDisabled('#mkSendBtn')));
      await pg.fill('#mkSubject', 'Three places from January');
      assert.ok(await pg.isDisabled('#mkSendBtn'), 'a changed email needs its own test');
      await pg.waitForTimeout(900);
      await pg.click('#mkTestBtn');
      await pg.waitForSelector('#mkTested');
    },
  );

  await step('Send: the count and who is left out once more, then the log of who got it', async () => {
    await pg.click('#mkSendBtn');
    await pg.waitForSelector('#mkSendSheet');
    assert.match(await pg.innerText('#mkSendSheet'), /2\s*people get it[\s\S]*cannot be taken back/);
    await pg.click('#mkWhenNow');
    assert.match(await pg.innerText('#mkSendGo'), /Send to 2/);
    await shot(pg, 'camp-1280-send');
    await pg.click('#mkSendGo');
    await pg.waitForSelector('#mkRep #mkFigs');
    const c = (await stand(pg)).camps[0];
    assert.equal(c.state, 'sent');
    assert.match(await pg.innerText('#mkFigs'), /2\s*sent/);
    await pg.waitForSelector('#mkLog .mk-log li');
    const log = await pg.innerText('#mkLog');
    assert.match(log, /Aoife Byrne[\s\S]*Delivered/);
    assert.match(log, /Niamh Kelly[\s\S]*Has not confirmed yet/);
    assert.match(await pg.innerText('#mkRep'), /does not count opens or clicks/);
    assert.ok(await fits(pg));
    await shot(pg, 'camp-1280-report');
    await pg.click('[data-act="mkRepBack"]');
    await pg.waitForSelector('#mkCamps .mk-camp');
    assert.match(await pg.innerText('#mkCamps .mk-camp'), /A monthly note[\s\S]*Sent/);
  });

  await step(
    'Ember AI drafts from the coach’s words only; a promise is dropped and a button goes nowhere else',
    async () => {
      await pg.fill('#mkAskT', 'Tell my leads I have three places from January and ask them to book a call.');
      await pg.click('#mkAskGo');
      // Ember AI asks before its first use
      await pg.click('[data-act="aiYes"]');
      await pg.waitForSelector('#mkAiNote');
      assert.match(await pg.innerText('#mkAiNote'), /Drafted by Ember AI[\s\S]*left out a sentence/);
      const body = await pg.inputValue('#mkBlocks .mk-b[data-b="0"] textarea');
      assert.match(body, /three places opening in January/);
      assert.doesNotMatch(body, /guaranteed/);
      assert.doesNotMatch(await pg.innerHTML('#mkPv'), /evil\.example/);
      const prompt = (await pg.evaluate(() => window.__campPrompts))[0];
      assert.doesNotMatch(prompt, /example\.test|Aoife|Sean/, 'no contact reaches Ember AI');
      assert.ok(await pg.isDisabled('#mkSendBtn'), 'a draft is never ready to send by itself');
    },
  );

  await step('a time picked: scheduled, shown as such, and taken off the clock to edit', async () => {
    await pg.click('#mkTestBtn');
    await pg.waitForSelector('#mkTested');
    await pg.click('#mkSendBtn');
    await pg.waitForSelector('#mkSendSheet');
    await pg.click('#mkWhenLater');
    const at = new Date(Date.now() + 26 * 3600000);
    const v = new Date(+at - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    await pg.fill('#mkAt', v);
    assert.match(await pg.innerText('#mkSendGo'), /Schedule it/);
    await pg.click('#mkSendGo');
    await pg.waitForSelector('#mkUnsched');
    assert.equal((await stand(pg)).camps[0].state, 'scheduled');
    assert.match(await pg.innerText('#mkRep'), /Scheduled[\s\S]*counted at the moment it goes/);
    await pg.click('#mkUnsched');
    await pg.waitForSelector('#mkEd');
    assert.equal((await stand(pg)).camps[0].state, 'draft');
    await pg.click('[data-act="mkEdBack"]');
    await pg.waitForSelector('#mkCamps');
  });
  await pg.context().close();

  await step('email not switched on: the page says so, and nothing can be sent', async () => {
    const off = await coach(1280, { ...STAND(), ready: 'marketing_off' });
    await open(off, false);
    await off.waitForSelector('#mkWhy');
    assert.match(await off.innerText('#mkWhy'), /Ember/);
    await off.context().close();
  });

  for (const [w, theme] of [
    [390, 'light'],
    [390, 'dark'],
    [320, 'light'],
    [320, 'dark'],
    [1440, 'dark'],
  ]) {
    await step(`at ${w} in ${theme}: contacts, a person, the editor and a report, nothing off the side`, async () => {
      const s = STAND();
      s.camps = [
        {
          id: 'c1',
          name: 'A campaign with a long name that has to fold on a narrow phone',
          subject: 'Three places from January',
          preview: '',
          blocks: [
            { t: 'h', x: 'Three places' },
            {
              t: 'p',
              x: 'Hi {first_name},\n\nA-very-long-word-that-must-wrap-in-the-preview-and-never-push-the-page-wide-on-a-phone.',
            },
            { t: 'btn', x: 'See my page', u: '{page_link}' },
          ],
          fallback: 'there',
          aud: {},
          state: 'draft',
          created_at: '2026-12-14T10:00:00Z',
          n: {},
        },
        {
          id: 'c0',
          name: 'December news',
          subject: 'December news',
          preview: '',
          blocks: [{ t: 'p', x: 'Hello.' }],
          fallback: 'there',
          aud: {},
          state: 'sent',
          sent_at: '2026-12-10T10:00:00Z',
          created_at: '2026-12-09T10:00:00Z',
          n: { to: 3, gone: 3, delivered: 2, bounced: 1, out: 2, unsub: 1 },
          log: [
            { name: 'Aoife Byrne', email: 'aoife@example.test', st: 'delivered' },
            { name: 'Sean M', st: 'delivered' },
            { name: PEOPLE[6].first + ' ' + PEOPLE[6].last, email: PEOPLE[6].email, st: 'bounced' },
            { name: 'Cian Daly', email: 'cian@example.test', st: 'out', why: 'none' },
          ],
        },
      ];
      const ph = await coach(w, s, w > 1000 ? 900 : 844, theme);
      const phone = w < 1000;
      await open(ph, phone);
      assert.ok(await fits(ph));
      await shot(ph, `camp-${w}-${theme}-list`);
      await ph.click('.mk-subs [data-v="people"]');
      await ph.waitForSelector(phone ? '#mkPeople .mk-row' : '#mkPeople .mk-tbl');
      assert.ok(await fits(ph));
      await shot(ph, `camp-${w}-${theme}-contacts`);
      await ph.click('[data-act="mkPerson"][data-k="e:long"]');
      await ph.waitForSelector('#mkOne .mk-one-h');
      await ph.waitForTimeout(450);
      assert.ok(await fits(ph));
      await shot(ph, `camp-${w}-${theme}-person`);
      await ph.keyboard.press('Escape');
      await ph.waitForTimeout(350);
      if (await ph.locator('#mkOne').count()) await ph.click('.sheet [data-act="close"]');
      await ph.click('.mk-subs [data-v="camps"]');
      await ph.click('.mk-camp[data-id="c1"]');
      await ph.waitForSelector('#mkEd');
      await ph.waitForFunction(() => /get it/.test(document.querySelector('#mkCount').innerText));
      assert.ok(await fits(ph));
      await shot(ph, `camp-${w}-${theme}-editor`);
      await ph.click('[data-act="mkEdBack"]');
      await ph.waitForSelector('#mkCamps');
      await ph.click('.mk-camp[data-id="c0"]');
      await ph.waitForSelector('#mkLog .mk-log li');
      assert.ok(await fits(ph));
      await shot(ph, `camp-${w}-${theme}-report`);
      await ph.context().close();
    });
  }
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
