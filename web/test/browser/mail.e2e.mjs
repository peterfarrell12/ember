// A coach's Email sender in a real browser, with a stand-in for the server (window.__mailStand): the section
// in Settings and the row under Messages and calls; what is still needed, said plainly; the from details saved
// as each field is left; a reply address that must be confirmed; that nothing is sent until email is switched
// on; a domain of their own with its DNS records to copy and Check again; today's limit, what Gmail and Yahoo
// ask of senders, the never-email list and a test; and the layout at 390 and 320 wide, light and dark, and on
// a computer. What may be sent is tested on the server (supabase/tests/email.sql, mail-handler.test.mjs), and
// the client's switch on two accounts (the sharing flow of npm run qa:client).
//   node web/test/browser/mail.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = fileURLToPath(new URL('../..', import.meta.url));
const proto = fileURLToPath(new URL('../../../prototype/test/', import.meta.url));

const server = spawn('python3', ['-m', 'http.server', '8797'], { cwd: path.join(web, 'dist'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const APP = 'http://127.0.0.1:8797/index.html';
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
const LIMITS = { shared_first: 200, shared_days: 14, shared_after: 1000, own: 500, warn: 0.001, pause: 0.003 };
const NEW = {
  on: false,
  marketing: false,
  shared: null,
  from_name: '',
  reply_to: null,
  reply_ok: false,
  biz: '',
  addr: '',
  mode: 'shared',
  domain: null,
  domain_state: 'none',
  records: [],
  left: 200,
  sent_today: 0,
  limits: LIMITS,
  delivered: 0,
  complaints: 0,
  never: 2,
  own_room: true,
};
const READY = {
  ...NEW,
  on: true,
  marketing: true,
  shared: 'c0b7c1f0e11@coach.embertrain.ie',
  from_name: 'Dara Coach',
  reply_to: 'dara@studio.test',
  reply_ok: true,
  biz: 'Dara Coaching',
  addr: '1 Main Street, Castlerea',
  first_sent_on: '2026-12-01',
  left: 163,
  sent_today: 37,
  delivered: 412,
  complaints: 0,
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
const errs = [];
/* a coach who agreed to the coach terms and put the set-up aside */
const coach = async (width, sender, height = 800, colorScheme = 'light') => {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: process.env.SHOTS ? 2 : 1,
  });
  await ctx.addInitScript({ path: proto + 'mock.js' });
  await ctx.addInitScript(s => {
    localStorage.setItem('ember:device-only', '1');
    localStorage.setItem('ember:guided', '1');
    window.__pushStand = true;
    window.__mailStand = {
      sender: s,
      clients: [
        { link_id: 'a', news: true },
        { link_id: 'b', news: false },
        { link_id: 'c', news: false },
      ],
      never: [
        { email: 'gone@nowhere.test', why: 'unsub', at: '2026-12-10T10:00:00Z' },
        {
          email: 'a-very-long-address-that-must-wrap-on-a-narrow-phone@a-long-domain-name.example.test',
          why: 'complaint',
          at: '2026-12-11T10:00:00Z',
        },
      ],
    };
  }, sender);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:8797' });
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
/* to the section, the way a coach gets there: the bell's settings, then Email sender */
const open = async (pg, phone) => {
  await pg.click('#chipBell');
  await pg.click('[data-act="bellSet"]');
  await pg.waitForSelector('#st-notif');
  if (phone) await pg.click('.st-back');
  await pg.click('[data-act="stGo"][data-sec="mail"]');
  await pg.waitForSelector('#mlSay');
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
/* nothing in the section is wider than its own box */
const fits = async pg => {
  const bad = await pg.evaluate(() => {
    const box = document.querySelector('#st-mail');
    const r = box.getBoundingClientRect();
    const out = [...box.querySelectorAll('.st-r, .st-c, .seg, button, input, code, .ml-rec, .ml-say')]
      .filter(e => e.getClientRects().length)
      .filter(e => e.getBoundingClientRect().right > r.right + 1)
      .map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().right));
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page wider than the screen');
    return out;
  });
  assert.deepEqual(bad, []);
  return true;
};
const fill = async (pg, id, v) => {
  await pg.fill(id, v);
  await pg.locator(id).blur();
  await pg.waitForTimeout(150);
};
try {
  const pg = await coach(1280, NEW);

  await step('a new coach: the section says what is needed, and that nothing is sent yet', async () => {
    await open(pg, false);
    const say = await pg.innerText('#mlSay');
    assert.match(say, /Not set up/);
    assert.match(say, /your from name, a reply address, your business name, a contact address/);
    assert.match(say, /nothing is sent until Ember switches email on/);
    assert.ok(await pg.isDisabled('#mlTest'), 'no test before the sender is set up');
    assert.match(await pg.innerText('#stMlShared'), /given once Ember switches email on/);
    assert.match(await pg.innerText('#st-mail'), /Ember does not track who opens an email/);
    assert.ok(await fits(pg));
    await shot(pg, 'mail-1280-new');
  });

  await step('the from details save as each field is left; a reply address waits to be confirmed', async () => {
    await fill(pg, '#mlFrom', 'Dara Coach');
    await fill(pg, '#mlBiz', 'Dara Coaching');
    await fill(pg, '#mlAddr', '1 Main Street, Castlerea');
    await fill(pg, '#mlReply', 'dara@studio.test');
    assert.equal(await pg.inputValue('#mlFrom'), 'Dara Coach');
    assert.match(await pg.innerText('#stMlReply'), /Not confirmed yet/);
    assert.equal(await pg.locator('[data-act="mlResend"]').count(), 1);
    assert.match(await pg.innerText('#mlSay'), /Still needed: your reply address confirmed/);
    const kept = await pg.evaluate(() => window.__mailStand.sender);
    assert.deepEqual(
      [kept.from_name, kept.biz, kept.addr, kept.reply_to, kept.reply_ok],
      ['Dara Coach', 'Dara Coaching', '1 Main Street, Castlerea', 'dara@studio.test', false],
    );
  });

  await step('confirmed but email not switched on: set up, and it says nothing is sent', async () => {
    // the link in the email was opened elsewhere; the next save reads it
    await pg.evaluate(() => (window.__mailStand.sender.reply_ok = true));
    await fill(pg, '#mlBiz', 'Dara Coaching Ltd');
    assert.match(await pg.innerText('#mlSay'), /Set up, not switched on[\s\S]*nothing is sent until it is/);
    assert.match(await pg.innerText('#stMlReply'), /Confirmed/);
    // Messages and calls has the row too, with how it stands
    await pg.click('[data-act="stGo"][data-sec="msg"]');
    await pg.waitForSelector('#st-msg');
    assert.match(await pg.innerText('#st-msg [data-sec="mail"]'), /Email sender[\s\S]*Set up, not switched on/);
  });
  await pg.context().close();

  const p2 = await coach(1280, READY);
  await step("switched on: ready, the address it comes from, today's limit and where the sender stands", async () => {
    await open(p2, false);
    assert.match(await p2.innerText('#mlSay'), /Ready/);
    const all = await p2.innerText('#st-mail');
    assert.match(all, /Your emails will read as from Dara Coach <c0b7c1f0e11@coach\.embertrain\.ie>/);
    assert.match(all, /163 left today, 37 sent\. The limit on the shared address is 1,000 a day\./);
    assert.match(all, /0% of your last 412 delivered\. Ember warns at 0\.1% and pauses your sending at 0\.3%\./);
    assert.equal(await p2.locator('.ml-ck.ok').count(), 5);
    assert.match(await p2.innerText('#stMlClients'), /1 of 3/);
    await p2.click('#mlTest');
    await p2.waitForFunction(() => /On its way to dara@studio\.test/.test(document.body.innerText));
    assert.ok(await fits(p2));
    await shot(p2, 'mail-1280-ready');
  });

  await step('a domain of their own: added, its records to copy, checked, removed', async () => {
    await p2.click('[data-act="mlMode"][data-v="own"]');
    await p2.waitForSelector('#mlDom');
    await p2.fill('#mlDom', 'gmail');
    await p2.click('[data-act="mlDomAdd"]');
    await p2.waitForFunction(() => /not a domain you can send from/.test(document.body.innerText));
    await p2.fill('#mlDom', 'https://Mail.Studio.test/');
    await p2.click('[data-act="mlDomAdd"]');
    await p2.waitForSelector('#mlRecs .ml-rec');
    assert.equal(await p2.evaluate(() => window.__mailStand.sender.domain), 'mail.studio.test');
    assert.equal(await p2.locator('#mlRecs .ml-rec').count(), 3);
    assert.match(
      await p2.innerText('#stMlDom'),
      /Waiting for DNS\. Until it is checked, your email goes from the shared address\./,
    );
    assert.match(await p2.innerText('#st-mail'), /Your emails will read as from Dara Coach <c0b7c1f0e11@coach/);
    await p2.locator('#mlRecs .ml-rec').first().locator('[data-act="mlCopy"]').nth(1).click();
    await p2.waitForTimeout(150);
    assert.match(await p2.evaluate(() => navigator.clipboard.readText()), /^p=MIG/);
    assert.ok(await fits(p2));
    await shot(p2, 'mail-1280-records');
    await p2.click('[data-act="mlDomCheck"]');
    await p2.waitForFunction(() => /Checked/.test(document.querySelector('#stMlDom')?.innerText || ''));
    const all = await p2.innerText('#st-mail');
    assert.match(all, /Your emails will read as from Dara Coach <hello@mail\.studio\.test>/);
    assert.match(all, /On your own domain the limit is 500 a day/);
    assert.equal(await p2.locator('#mlRecs .ml-rec.ok').count(), 3);
    await p2.click('[data-act="mlDomDrop"]');
    await p2.waitForFunction(() => !document.querySelector('#mlRecs'));
    assert.equal(await p2.getAttribute('[data-act="mlMode"][data-v="shared"]', 'aria-pressed'), 'true');
  });

  await step('the never-email list: who, why and when, and that only the person can change it', async () => {
    await p2.click('[data-act="mlNever"]');
    await p2.waitForSelector('#mlNeverB .ml-never');
    const t = await p2.innerText('#mlNeverB');
    assert.match(t, /gone@nowhere\.test[\s\S]*Unsubscribed · 10 Dec 2026/);
    assert.match(t, /Marked an email as spam/);
    assert.match(t, /Only the person can change that/);
    await shot(p2, 'mail-1280-never');
  });
  await p2.context().close();

  const p3 = await coach(1280, {
    ...READY,
    paused_at: new Date(Date.now() - 2 * 864e5).toISOString(), // the bell shows what is recent
    paused_why: 'complaints',
    left: 0,
    complaints: 3,
    delivered: 412,
  });
  await step('paused: it says why, that nothing goes, and the rule that was broken', async () => {
    await open(p3, false);
    assert.match(await p3.innerText('#mlSay'), /Paused[\s\S]*too many people marked your emails as spam/);
    assert.match(await p3.innerText('#stMlLimit'), /Nothing can be sent while your sender is paused/);
    assert.equal(await p3.locator('#mlCk3.no').count(), 1);
    await shot(p3, 'mail-1280-paused');
  });
  await step('paused: the bell says so, with the reason and no address, and leads to the section', async () => {
    await p3.click('.sb-i[data-tab="home"]');
    await p3.click('#chipBell');
    await p3.waitForSelector('.bellp');
    const row = p3.locator('.bellp .bell-r[data-key^="mlp:"]');
    assert.equal(await row.count(), 1);
    const t = (await row.innerText()).replace(/\s+/g, ' ');
    assert.match(t, /Your email sender Paused: too many spam complaints/);
    assert.ok(!/@/.test(t));
    await row.click();
    await p3.waitForSelector('#st-mail #mlSay');
  });
  await p3.context().close();

  const p4 = await coach(1280, { ...READY, complaints: 2, delivered: 1000 });
  await step('complaints at the warning line: the page opens with the warning, not "Ready"', async () => {
    await open(p4, false);
    const say = await p4.innerText('#mlSay');
    assert.match(say, /Ready, with a warning/);
    assert.match(say, /0\.2% of your last 1,000 emails were marked as spam/);
    assert.equal(await p4.locator('#mlSay.ml-warn').count(), 1);
    assert.equal(await p4.locator('#mlCk3.no').count(), 1);
    await shot(p4, 'mail-1280-warn');
  });
  await p4.context().close();

  for (const [w, scheme] of [
    [390, 'light'],
    [390, 'dark'],
    [320, 'light'],
    [320, 'dark'],
  ])
    await step(`on a phone at ${w}, ${scheme}: the section, a domain's records and the list fit`, async () => {
      const p = await coach(
        w,
        {
          ...READY,
          mode: 'own',
          domain: 'mail.studio.test',
          domain_state: 'waiting',
          records: [
            {
              what: 'DKIM',
              type: 'TXT',
              name: 'resend._domainkey.mail',
              value: 'p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC7' + 'x'.repeat(120),
              ok: true,
            },
            {
              what: 'SPF',
              type: 'MX',
              name: 'send.mail',
              value: 'feedback-smtp.eu-west-1.amazonses.com',
              priority: 10,
              ok: false,
            },
          ],
        },
        800,
        scheme,
      );
      await open(p, true);
      assert.ok(await p.locator('.st-back').count(), 'a way back to Settings');
      assert.equal(await p.locator('#mlRecs .ml-rec').count(), 2);
      assert.ok(await fits(p));
      // the figure is whole: "1 of 3", never "1…"
      assert.deepEqual(
        await p.$eval('#stMlClients .st-v', e => [e.innerText.trim(), e.scrollWidth <= e.clientWidth + 1]),
        ['1 of 3', true],
      );
      await shot(p, `mail-${w}-${scheme}`);
      await p.click('[data-act="mlNever"]');
      await p.waitForSelector('#mlNeverB .ml-never');
      assert.ok(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            [...document.querySelectorAll('#mlNeverB *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1),
        ),
      );
      await shot(p, `mail-${w}-${scheme}-never`);
      await p.context().close();
    });

  // the page a link in an email opens, with the server function answered here
  const linkPage = async (query, answers, w = 320) => {
    const ctx = await browser.newContext({
      viewport: { width: w, height: 700 },
      deviceScaleFactor: process.env.SHOTS ? 2 : 1,
    });
    const p = await ctx.newPage();
    const asked = [];
    p.on('pageerror', e => errs.push(String(e)));
    await p.route('**/functions/v1/mail', async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      asked.push(body);
      const a = answers[body.do];
      await route.fulfill({
        status: a ? 200 : 404,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(a || { error: { code: 'not_found' } }),
      });
    });
    await p.goto(APP.replace('index.html', 'email.html') + query);
    await p.waitForSelector('#mail h1');
    return { p, asked };
  };
  const KEY = 'ab'.repeat(32);
  await step('the unsubscribe link: one press, no sign-in, and it says what still comes', async () => {
    const { p, asked } = await linkPage('?u=' + KEY, {
      peek: { biz: 'Dara Coaching', done: false },
      unsub: { biz: 'Dara Coaching', done: true },
    });
    assert.equal(await p.innerText('#mail h1'), 'Stop email from Dara Coaching?');
    assert.deepEqual(asked, [{ do: 'peek', u: KEY }], 'opening the page unsubscribes nobody');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(p, 'mail-link-320-ask');
    await p.click('#mailGo');
    await p.waitForFunction(() => /You are unsubscribed/.test(document.querySelector('#mail h1').textContent));
    assert.deepEqual(asked[1], { do: 'unsub', u: KEY });
    assert.match(
      await p.innerText('#mail'),
      /will not email you news or offers again[\s\S]*may still get emails about that/,
    );
    await shot(p, 'mail-link-320-done');
    await p.context().close();
    const again = await linkPage('?u=' + KEY, { peek: { biz: 'Dara Coaching', done: true } });
    assert.equal(await again.p.innerText('#mail h1'), 'You are unsubscribed');
    await again.p.context().close();
    const bad = await linkPage('?u=nope', {});
    assert.equal(await bad.p.innerText('#mail h1'), 'This link is not valid');
    assert.equal(bad.asked.length, 0);
    await bad.p.context().close();
  });
  await step('the confirmation link: confirmed once, and an old one says how to get another', async () => {
    const ok = await linkPage('?c=' + KEY, { confirm: { done: true } });
    assert.equal(await ok.p.innerText('#mail h1'), 'Your reply address is confirmed');
    await ok.p.context().close();
    const old = await linkPage('?c=' + KEY, {});
    assert.match(
      await old.p.innerText('#mail'),
      /This link is not valid[\s\S]*Email sender and send yourself a new one/,
    );
    await old.p.context().close();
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
