// Saying something is wrong, from any page: the ways in, the sheet and exactly what goes with a report, a picture,
// words kept when sending fails, Ember's answer, a button that breaks, and an Ember admin's list of reports and of
// what broke. A stand-in answers for the database (report-stand.js). Every width the owner checks, light and dark.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { serve, browser, coachPage, mePage, act, settle, tap } from '../qa/boot.mjs';

const stand = { path: fileURLToPath(new URL('./report-stand.js', import.meta.url)) };
const s = await serve(8867),
  br = await browser(),
  results = [];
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
          .slice(0, 6)
          .join(' | '),
    ]);
  }
};
const shot = async (pg, name) =>
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false });
const wide = (pg, sel) =>
  pg.evaluate(
    q => [...document.querySelectorAll(q + ' *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
    sel,
  );
const st = (pg, k) => pg.evaluate(k => window.__rpStand[k], k);
const shut = async pg => {
  while (await pg.locator('#sheets .scrim').count()) {
    await pg.evaluate(() => document.querySelector('#sheets .scrim:last-child [data-act="close"]').click());
    await settle(pg, 350);
  }
};
/* a button that breaks: the list it reads is only there for an admin who has opened it */
const breaks = pg => act(pg, 'rpFixed', { id: 'x' });
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

for (const [width, theme] of [
  [390, 'light'],
  [320, 'dark'],
  [1280, 'dark'],
  [1440, 'light'],
]) {
  const phone = width < 500,
    size = { width, height: phone ? 844 : 900, theme, init: stand };
  const me = await mePage(br, s.url, size);
  await step(`a person has a way in from every page (${width}, ${theme})`, async () => {
    if (!phone) return assert.equal(await me.locator('.sb-i[data-act="feedback"]').count(), 1);
    for (const tab of ['today', 'nutrition', 'train', 'hub']) {
      await tap(me, `.tabs [data-tab="${tab}"]`);
      await settle(me, 300);
      assert.equal(await me.locator('.rp-foot').count(), 1, tab);
    }
    await me.locator('.rp-foot').scrollIntoViewIfNeeded();
    await shot(me, `rp-foot-${width}-${theme}`);
    await tap(me, '.tabs [data-tab="you"]');
    await settle(me, 300);
    assert.equal(await me.locator('.rp-foot').count(), 0, 'More has a row of its own');
    assert.ok(await me.locator('#main [data-act="feedback"]').count());
  });
  await step(`the sheet says where, what goes with it, and sends only that (${width})`, async () => {
    await act(me, 'feedback');
    await me.waitForSelector('#fbBody');
    assert.ok((await me.locator('#fbWhere button').count()) >= 2);
    assert.equal(await me.locator('#fbWhere [aria-pressed="true"]').count(), 1);
    await tap(me, '#fbGo');
    assert.equal((await st(me, 'sent')).length, 0, 'nothing goes without words');
    await me.fill('#fbBody', 'The plus does nothing on the second press');
    await me.setInputFiles('#fbPic input[type="file"]', { name: 's.png', mimeType: 'image/png', buffer: png });
    await me.waitForSelector('#fbPic img');
    await me.locator('.rp-what summary').first().click();
    const what = await me.innerText('.rp-what');
    assert.match(what, /The names of the last buttons you pressed/);
    assert.match(what, new RegExp(`a screen ${width} by`));
    assert.equal(await wide(me, '#fbSheet'), 0, 'nothing is wider than the page');
    await shot(me, `rp-sheet-${width}-${theme}`);
    await tap(me, '#fbSheet [data-act="fbContact"]');
    await tap(me, '#fbGo');
    await settle(me, 700);
    const [p] = await st(me, 'sent');
    assert.equal(p.kind, 'problem');
    assert.equal(p.contact, true);
    assert.equal(p.photo, 'me/1.jpg');
    assert.deepEqual(Object.keys(p.detail).sort(), ['acts', 'agent', 'dark', 'errs', 'h', 'online', 'w']);
    assert.equal(p.detail.w, width);
    assert.equal(p.detail.dark, theme === 'dark');
    assert.equal(await me.locator('#fbBody').count(), 0, 'and the sheet is closed');
  });
  await step(`words that did not send are kept, and so is a sheet closed early (${width})`, async () => {
    await act(me, 'feedback');
    await me.fill('#fbBody', 'Half a thought');
    await me.evaluate(() => (window.__rpStand.fail = 'down'));
    await tap(me, '#fbGo');
    await settle(me, 400);
    assert.match(await me.innerText('#toasts'), /Your words are still here/);
    await me.evaluate(() => (window.__rpStand.fail = ''));
    await shut(me);
    await act(me, 'feedback');
    assert.equal(await me.inputValue('#fbBody'), 'Half a thought');
    await shut(me);
  });
  await step(`Ember's answer is shown, and is read once (${width})`, async () => {
    await me.evaluate(
      () =>
        (window.__rpStand.mine = [
          {
            id: 'm1',
            created_at: '2026-12-20T10:00:00Z',
            kind: 'problem',
            body: 'The clock stops',
            screen: 'train',
            state: 'fixed',
            reply: 'Fixed this morning. Close Ember and open it again.',
            reply_new: true,
          },
        ]),
    );
    await act(me, 'feedback');
    await me.waitForSelector('#fbNew');
    assert.match(await me.innerText('#fbNew'), /Fixed this morning/);
    await shot(me, `rp-answer-${width}-${theme}`);
    await shut(me);
    await act(me, 'feedback');
    await me.waitForSelector('#fbSent');
    assert.equal(await me.locator('#fbNew').count(), 0);
    await shut(me);
  });
  await step(
    `a button that breaks is reported by name, and the person can say so in two presses (${width})`,
    async () => {
      await breaks(me);
      await me.waitForSelector('#toasts [data-act="rpFault"]');
      await shot(me, `rp-toast-${width}-${theme}`);
      const [f] = await st(me, 'faults');
      assert.equal(f.act, 'rpFixed');
      assert.match(f.message, /reading '…'/, 'nothing that was in quotes');
      await tap(me, '#toasts [data-act="rpFault"]');
      await me.waitForSelector('#fbFaultNote');
      await me.fill('#fbBody', '');
      await tap(me, '#fbGo');
      await settle(me, 600);
      const sent = (await st(me, 'sent')).at(-1);
      assert.equal(sent.body, 'No words, only the error.');
      assert.equal(sent.detail.errs.length, 1);
      await settle(me, 3200);
      await breaks(me);
      await settle(me, 400);
      assert.equal(await me.locator('#toasts [data-act="rpFault"]').count(), 0, 'the same one is not brought up again');
    },
  );
  await step(`no page errors for a person (${width})`, async () => assert.deepEqual(me.qaErrors, []));
  await me.context().close();

  const co = await coachPage(br, s.url, size);
  await step(`a coach has a way in, and someone who is not an admin sees no list (${width})`, async () => {
    assert.equal(await co.locator(phone ? '.rp-foot' : '.sb-i[data-act="feedback"]').count(), 1);
    await co.locator(phone ? '.rp-foot' : '.sb-i[data-act="feedback"]').scrollIntoViewIfNeeded();
    await shot(co, `rp-coach-${width}-${theme}`);
    if (phone) {
      await tap(co, '.tabs [data-tab="msgs"]');
      await settle(co, 400);
      await shot(co, `rp-msgs-${width}-${theme}`);
    }
    await act(co, 'stOpen', { sec: 'acct' });
    assert.equal(await co.locator('[data-act="rpAdmin"]').count(), 0);
    await act(co, 'rpAdmin');
    assert.equal(await co.locator('#rpAdmB').count(), 0);
  });
  await step(`an admin reads a report, answers it and says where it stands (${width}, ${theme})`, async () => {
    await co.evaluate(() => (window.__rpStand.admin = true));
    await act(co, 'stOpen', { sec: 'ai' });
    await act(co, 'stOpen', { sec: 'acct' });
    await tap(co, '[data-act="rpAdmin"]');
    await co.waitForSelector('#rpList .rp-c');
    assert.equal(await co.locator('#rpList .rp-c').count(), 1, 'the fixed one waits under Show all');
    await co.click('#rpList .rp-h');
    await co.waitForSelector('#rpShot img');
    const t = await co.innerText('#rpList');
    assert.match(t, /Problem, Check-ins/);
    assert.match(t, /Mac, Chrome, 1440 by 900, light/);
    assert.match(t, /tab, ckOpen, cgCkReply/);
    assert.equal(await wide(co, '#rpAdmB'), 0);
    await shot(co, `rp-admin-${width}-${theme}`);
    await co.locator('#rpReply').scrollIntoViewIfNeeded();
    await co.fill('#rpReply', 'Fixed. Open Ember again.');
    await tap(co, '[data-act="rpState"][data-k="seen"]');
    assert.equal(await co.inputValue('#rpReply'), 'Fixed. Open Ember again.', 'an answer being written stays');
    await shot(co, `rp-admin2-${width}-${theme}`);
    await tap(co, '[data-act="rpReplyGo"]');
    assert.deepEqual(await st(co, 'set'), [
      { p_id: 'r1', p_state: 'seen', p_reply: null },
      { p_id: 'r1', p_state: 'seen', p_reply: 'Fixed. Open Ember again.' },
    ]);
    await tap(co, '[data-act="rpAll"]');
    assert.equal(await co.locator('#rpList .rp-c').count(), 2);
  });
  await step(`what broke: one row a fault, copied for a fix, marked fixed (${width})`, async () => {
    await co.click('#rpAdmB .seg button:nth-child(2)');
    await co.waitForSelector('#rpList .rp-c');
    assert.match(await co.innerText('#rpList'), /3 people, 7 times/);
    await co.click('#rpList .rp-h');
    await settle(co, 200);
    await shot(co, `rp-broke-${width}-${theme}`);
    assert.equal(await wide(co, '#rpAdmB'), 0);
    // no connection where nothing expected it: the person is told, and it is not a fault
    await co.evaluate(() => {
      const was = Array.prototype.find;
      Array.prototype.find = () => {
        throw new TypeError('Failed to fetch');
      };
      document.querySelector('[data-act="rpFixed"]').click();
      Array.prototype.find = was;
    });
    await settle(co, 200);
    assert.match(await co.innerText('#toasts'), /did not go through\. Check your connection/);
    assert.equal((await st(co, 'faults')).length, 0);
    await tap(co, '[data-act="rpFixed"]');
    assert.deepEqual(await st(co, 'marks'), [{ p_key: 'a'.repeat(32), p_fixed: true }]);
    await shut(co);
  });
  await step(`no page errors for a coach (${width})`, async () => assert.deepEqual(co.qaErrors, []));
  await co.context().close();
}

await br.close();
s.stop();
for (const [k, n] of results) console.log(k, n);
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(bad ? `${bad} of ${results.length} failed` : `all ${results.length} passed`);
process.exit(bad ? 1 : 0);
