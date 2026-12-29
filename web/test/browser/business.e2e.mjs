// The coach's Business page in a real browser (08vu-business.js): one side bar entry, one page with Your page,
// Enquiries as a board and Money; a person added, moved along and counted by where they came from; the phone's
// Home shortcut; nothing running off the screen at 320 wide in the dark. Device-only mode, so the parts that need
// an account (the page, applications, Stripe) say so instead; business.test.mjs covers the board's rules.
//   node web/test/browser/business.e2e.mjs  (after a build)
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const s = await serve(8813),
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
const addLead = async (pg, n, src, follow = '') => {
  await act(pg, 'leadEdit');
  await pg.fill('#ldN', n);
  await pg.selectOption('#ldSrc', src);
  if (follow) await pg.fill('#ldF', follow);
  await act(pg, 'leadSave');
  await settle(pg, 250);
};
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);

const desk = await coachPage(br, s.url, { width: 1440 });
await step('under Business, Sales holds the enquiries, Marketing Your page and Finance a page of its own', async () => {
  assert.equal(await desk.locator('.sb-i[data-tab="biz"]').count(), 1);
  assert.match(await desk.innerText('.sb-i[data-tab="biz"]'), /Sales/);
  assert.equal(await desk.locator('.sb-i[data-act="coLeads"], .sb-i[data-act="cgPage"]').count(), 0);
  await desk.click('.sb-i[data-tab="mkt"]');
  await settle(desk);
  assert.equal(await desk.locator('#mkPage #bzPage').count(), 1);
  await desk.click('.sb-i[data-tab="money"]');
  await settle(desk);
  assert.match(await desk.innerText('#mnPage'), /Finance\s+What your clients pay you/);
  await desk.click('.sb-i[data-tab="biz"]');
  await settle(desk);
  assert.equal(await desk.locator('#bzEnq').count(), 1);
  assert.equal(await desk.locator('#bzPage, #bzMoney').count(), 0, 'Your page and Money have moved');
  assert.match(await desk.innerText('#bzEnq'), /Nobody yet/);
});
await step('someone added lands in Applied, says where they came from, and moves to Talking', async () => {
  await addLead(desk, 'Brian Kelly', 'gym');
  await addLead(desk, 'Aoife Byrne', 'friend', yesterday);
  const applied = desk.locator('.bz-col[data-stage="applied"]');
  assert.equal(await applied.locator('.bz-c').count(), 2);
  // the day to get back to her has come, so she is first, marked
  assert.match(await applied.locator('.bz-c').first().innerText(), /Aoife Byrne[\s\S]*Get back to them/);
  assert.match(await desk.innerText('#bzEnqSrc'), /1 from a friend or client, 1 from the gym/);
  await applied.locator('.bz-c').nth(1).locator('[data-act="bzStage"]').click();
  await settle(desk);
  assert.match(await desk.innerText('.bz-col[data-stage="talk"]'), /Brian Kelly/);
  // the side bar counts the one whose day has come
  assert.equal((await desk.innerText('.sb-i[data-tab="biz"] .sb-n')).trim(), '1');
});
await step('a card opens the lead, and the dashboard card and the old Leads action lead here', async () => {
  await desk.locator('.bz-c-m', { hasText: 'Brian Kelly' }).click();
  await settle(desk);
  assert.equal(await desk.inputValue('#ldSrc'), 'gym');
  await act(desk, 'close');
  await act(desk, 'tab', { tab: 'home' });
  await act(desk, 'coLeads');
  await settle(desk, 300);
  assert.equal(await desk.locator('#bzEnq').count(), 1);
});
await step('no errors on the computer', async () => assert.deepEqual(desk.qaErrors, []));

const ph = await coachPage(br, s.url, { width: 320, height: 700, theme: 'dark' });
await step('on a phone Sales is under More, and at 320 in the dark nothing runs off the screen', async () => {
  await act(ph, 'tab', { tab: 'more' });
  assert.equal(await ph.locator('#dhShort [data-tab="biz"]').count(), 1);
  assert.equal(await ph.locator('#dhShort [data-tab="mkt"]').count(), 1);
  assert.equal(await ph.locator('#dhShort [data-act="coLeads"], #dhShort [data-act="cgPage"]').count(), 0);
  await ph.click('#dhShort [data-tab="biz"]');
  await settle(ph);
  await addLead(ph, 'Gráinne Walsh-Fitzgerald', 'social');
  const wide = await ph.evaluate(
    () => [...document.querySelectorAll('.bz *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
  );
  assert.equal(wide, 0);
  assert.deepEqual(ph.qaErrors, []);
});

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
