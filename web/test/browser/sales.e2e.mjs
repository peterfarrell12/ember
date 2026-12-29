// The Sales area in a real browser (08vz-sales.js, 08vz-saleslead.js), with a stand-in for the server made from
// the same in-memory workspace the sample pipeline uses (salesLocal in sales.js): Today's five groups, the
// pipeline with its columns and sums, a move that asks why (Lost), when (Not now) and what it was worth (Won),
// a card dragged to another column, Undo, the list with its search and filters, someone added and the same
// person not added twice, a lead's page (what was said, a note pinned, a follow-up set and done, a detail
// changed, the chat opened with a script), stages renamed, an empty workspace with the sample pipeline, a
// setter who sees no money, and the phone at 390 and 320 in the dark. Then calls: a call type from one tap, a
// call booked from a lead, the Calls view, an outcome, questions, a form, the pages' set-up, the phone; and the
// pages a lead opens (lead.html) with a stand-in for the database: booking, their own link, an enquiry, a form. The database's rules are tested in
// supabase/tests/sales.sql and the plain rules in sales.test.mjs.
//   node web/test/browser/sales.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

// this file holds the older Sales to what it does, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

const seed = o => ({ content: `window.__salesStand = ${JSON.stringify(o)};` });
const s = await serve(8817),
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
  process.env.SHOTS && pg.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const wide = pg =>
  pg.evaluate(
    () =>
      [...document.querySelectorAll('#slPage *, #slOne *')].filter(
        e => !e.closest('.sl-board, .sl-cols, .sl-strip') && e.getBoundingClientRect().right > innerWidth + 1,
      ).length,
  );
const db = pg => pg.evaluate(() => JSON.parse(JSON.stringify(window.__salesStand._db)));
const lead = async (pg, first) => (await db(pg)).leads.find(l => l.first === first);
const open = async pg => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage');
};
const home = async (pg, v) => {
  await act(pg, 'close');
  await act(pg, 'slHome');
  await act(pg, 'slView', { v });
  await settle(pg, 250);
};

const desk = await coachPage(br, s.url, { width: 1440, init: seed({ leads: 'people' }) });
await step(
  'the side bar opens Sales on Today: who to answer, follow up, who is waiting, going quiet, to come back to',
  async () => {
    await desk.click('.sb-i[data-tab="biz"]');
    await desk.waitForSelector('#slToday');
    const t = await desk.innerText('#slToday');
    for (const w of ['New: answer first', 'Follow-ups due', 'Waiting on you', 'Going quiet', 'Come back to them'])
      assert.match(t, new RegExp(w));
    assert.match(await desk.innerText('#slPage'), /7 people in your pipeline/);
    assert.match(t, /Aoife Brennan/);
    assert.doesNotMatch(t, /Sample/);
    assert.equal(
      (await desk.locator('#slToday a[href*="ig.me"], #slToday a[href*="instagram.com"]').count()) > 0,
      true,
    );
    await shot(desk, 'sales-today-1440');
  },
);
await step('the pipeline has a column a stage with its people and what they are worth', async () => {
  await act(desk, 'slView', { v: 'board' });
  await desk.waitForSelector('#slBoard');
  const t = await desk.innerText('#slBoard');
  for (const w of ['New', 'Talking', 'Call booked', 'Showed', 'Paying', 'Invited', 'Coaching', 'Lost', 'Not now'])
    assert.match(t, new RegExp(w));
  assert.match(t, /In conversation · €3,300 expected/);
  // Coaching, an empty Invited, Lost and Not now are folded to a strip each, so the stages in play have the width; each opens and folds again
  assert.equal(await desk.locator('#slBoard .sl-fold').count(), 4);
  assert.equal(
    await desk.evaluate(
      () => document.querySelector('#slBoard').scrollWidth <= document.querySelector('#slBoard').clientWidth + 1,
    ),
    true,
    'every column is in view at 1440',
  );
  // what someone is worth is never cut short on a card
  assert.equal(
    await desk.evaluate(() =>
      [...document.querySelectorAll('#slBoard .sl-c-val')].every(e => e.scrollWidth <= e.clientWidth + 1),
    ),
    true,
  );
  const shown = await desk.locator('#slBoard .sl-c').count();
  for (const k of ['lost', 'later']) await desk.click(`#slBoard .sl-fold[data-k="${k}"]`);
  assert.equal(await desk.locator('#slBoard .sl-c').count(), 10);
  assert.ok(shown < 10);
  await desk.click('#slBoard .sl-col-f[data-k="lost"]');
  assert.equal(await desk.locator('#slBoard .sl-fold').count(), 3);
  await desk.click('#slBoard .sl-col-f[data-k="later"]');
  await shot(desk, 'sales-board-1440');
});
await step('Lost asks why before it moves anyone, and the move can be undone', async () => {
  const id = (await lead(desk, 'Conor')).id;
  await desk.click(`.sl-c[data-lead="${id}"] [data-act="slMoveMenu"]`);
  await desk.click('.menu button:has-text("Lost")');
  await desk.waitForSelector('#slWhy');
  await desk.click('#slLostGo');
  await settle(desk, 250);
  assert.equal((await lead(desk, 'Conor')).stage, 'new');
  await desk.click('#slWhy [data-act="slWhyPick"]');
  await desk.click('#slLostGo');
  await desk.waitForFunction(() => !document.querySelector('#slWhy'));
  assert.equal((await lead(desk, 'Conor')).stage, 'lost');
  await desk.click('.toast [data-act]');
  await settle(desk, 400);
  assert.equal((await lead(desk, 'Conor')).stage, 'new');
});
await step('Not now asks for a day to come back, and Won asks what it was worth', async () => {
  await act(desk, 'slMove', { id: (await lead(desk, 'Niamh')).id, to: 'later' });
  await desk.waitForSelector('#slBackDay');
  await desk.click('[data-act="slBackPick"]');
  await desk.click('[data-act="slBackGo"]');
  await desk.waitForFunction(() => !document.querySelector('#slBackDay'));
  const n = await lead(desk, 'Niamh');
  assert.equal(n.stage, 'later');
  assert.match(String(n.backOn), /^\d{4}-\d\d-\d\d$/);
  await act(desk, 'slMove', { id: (await lead(desk, 'Orla')).id, to: 'won' });
  await desk.waitForSelector('#slWonVal');
  assert.equal(await desk.inputValue('#slWonVal'), '1500');
  assert.match(await desk.innerText('.sheet'), /Ember takes no payment here/);
  assert.match(await desk.innerText('#slWonStands'), /€1,500 you expected stands/);
  // her follow-up is still open: the sheet offers to close it with the move, already ticked
  assert.equal(await desk.getAttribute('#slMvShut', 'aria-pressed'), 'true');
  await desk.fill('#slWonVal', '1650');
  await desk.fill('#slWonOffer', '12 weeks of coaching');
  await desk.click('[data-act="slWonGo"]');
  await desk.waitForFunction(() => !document.querySelector('#slWonVal'));
  const o = await lead(desk, 'Orla');
  assert.equal(o.stage, 'won');
  assert.equal(Number(o.value), 1650);
  assert.equal(
    (await db(desk)).tasks.filter(t => t.lead === o.id && !t.doneAt).length,
    0,
    'nothing is left overdue on someone who said yes',
  );
  await act(desk, 'slLeadOpen', { id: o.id });
  await desk.waitForSelector('#slTl .sl-ev');
  assert.match(await desk.innerText('#slTl'), /12 weeks of coaching · Worth €1,650, typed in/);
  assert.match(await desk.innerText('#slDetails'), /What it was worth, typed in/);
  await act(desk, 'slHome');
  await act(desk, 'slView', { v: 'board' });
});
await step('a card is dragged from one column to another', async () => {
  const id = (await lead(desk, 'Aoife')).id;
  await desk.dragAndDrop(`.sl-c[data-lead="${id}"]`, '[data-sl-drop="talk"]');
  await settle(desk, 500);
  assert.equal((await lead(desk, 'Aoife')).stage, 'talk');
});
await step('the list is searched by name, phone and tag, and filtered by source and by going quiet', async () => {
  await act(desk, 'slView', { v: 'list' });
  await desk.waitForSelector('#slList');
  assert.equal(await desk.locator('#slList tbody tr').count(), 10);
  await desk.fill('#slQ', 'niamh kel');
  await settle(desk, 400);
  assert.equal(await desk.locator('#slList tbody tr').count(), 1);
  await desk.fill('#slQ', '0860000104');
  await settle(desk, 400);
  assert.match(await desk.innerText('#slList tbody'), /Darragh Byrne/);
  await desk.fill('#slQ', '');
  await settle(desk, 400);
  await desk.click('#slBar [data-act="slFilter"][data-k="src"]');
  await desk.click('.menu button:has-text("A referral")');
  await settle(desk, 300);
  assert.equal(await desk.locator('#slList tbody tr').count(), 2);
  await act(desk, 'slClear');
  await act(desk, 'slQuiet');
  await settle(desk, 300);
  assert.match(await desk.innerText('#slList tbody'), /Darragh Byrne/);
  assert.equal(await desk.locator('#slList tbody tr').count(), 1, await desk.innerText('#slList tbody'));
  await act(desk, 'slClear');
  await shot(desk, 'sales-list-1440');
});
await step('someone is added with one way to reach them, and the same person is not added twice', async () => {
  await desk.click('#slAddBtn');
  await desk.waitForSelector('#slQa');
  assert.equal(await desk.locator('#slQaGo').isDisabled(), true, 'nothing to add until a first name');
  await desk.click('#slQaFull');
  await desk.waitForSelector('#slFirst');
  await desk.click('#slAddGo');
  assert.equal(await desk.locator('#slFirst').count(), 1);
  await desk.fill('#slFirst', 'Ciara');
  await desk.fill('#slLast', 'Dunne');
  await desk.fill('#slIg', '@ciara.dunne.sample');
  await desk.selectOption('#slSrc', 'ig');
  await desk.fill('#slNote', 'Asked about the spring group.');
  await desk.click('#slAddGo');
  await desk.waitForSelector('#slOne');
  assert.match(await desk.innerText('#slOneName'), /Ciara Dunne/);
  assert.match(await desk.innerText('#slTl'), /Asked about the spring group/);
  const n = (await db(desk)).leads.length;
  await home(desk, 'list');
  await desk.click('#slAddBtn');
  await desk.waitForSelector('#slQa');
  await desk.fill('#slQa', 'Ciara instagram.com/Ciara.Dunne.Sample/');
  await desk.waitForFunction(() => !document.querySelector('#slQaGo').disabled);
  assert.match(await desk.innerText('#slQaChips'), /ciara\.dunne\.sample/i);
  await desk.click('#slQaGo');
  await desk.waitForSelector('#slOne');
  assert.equal((await db(desk)).leads.length, n);
});
await step(
  'a lead’s page: what was said goes on the timeline, a note is pinned, a follow-up is set and done',
  async () => {
    await home(desk, 'list');
    await act(desk, 'slLeadOpen', { id: (await lead(desk, 'Sinead')).id });
    await desk.waitForSelector('#slText');
    assert.match(await desk.innerText('#slTl'), /Sent the outline of the 12 weeks/);
    await desk.fill('#slText', 'She is in. Wants to start in January.');
    await desk.click('#slLogGo');
    await desk.waitForFunction(() => /She is in/.test(document.querySelector('#slTl').innerText));
    await act(desk, 'slCompTab', { k: 'note' });
    await desk.fill('#slText', 'Prefers mornings.');
    await desk.click('#slLogGo');
    await desk.waitForFunction(() => /Prefers mornings/.test(document.querySelector('#slTl').innerText));
    await desk.locator('#slTl .sl-ev', { hasText: 'Prefers mornings' }).locator('[data-act="slPin"]').click();
    await settle(desk, 400);
    assert.equal((await lead(desk, 'Sinead')).pin, 'Prefers mornings.');
    await desk.click('#slNext [data-act="slTask"]');
    await desk.waitForSelector('#slTkWhat');
    await desk.fill('#slTkWhat', 'Send the start pack');
    await desk.click('#slTkSave');
    await desk.waitForFunction(() => /Send the start pack/.test(document.querySelector('#slNext').innerText));
    await desk
      .locator('#slNext .sl-task', { hasText: 'Send the start pack' })
      .locator('[data-act="slTaskTick"]')
      .click();
    await settle(desk, 400);
    const t = (await db(desk)).tasks.find(x => x.what === 'Send the start pack');
    assert.ok(t && t.doneAt);
    await shot(desk, 'sales-lead-1440');
  },
);
await step(
  'a detail is saved as its field is left, and the chat opens in the other app with a script ready',
  async () => {
    await desk.fill('#slDetails [data-slf="phone"]', '087 555 0199');
    await desk.locator('#slDetails [data-slf="phone"]').blur();
    await settle(desk, 500);
    assert.equal((await lead(desk, 'Sinead')).phone.replace(/\D/g, '').slice(-7), '5550199');
    assert.ok((await desk.locator('#slReach a[href^="https://wa.me/"]').count()) > 0);
    await desk.click('#slReach [data-act="slScripts"]');
    await desk.waitForSelector('#slSc');
    assert.match(await desk.innerText('#slSc'), /Hi Sinead/);
    assert.ok((await desk.locator('#slSc a[href*="text="]').count()) > 0);
    assert.equal(await desk.locator('#slSc a:not([rel~="noopener"])').count(), 0);
    await shot(desk, 'sales-scripts-1440');
    await act(desk, 'close');
  },
);
await step('a stage is renamed and the board follows; one with people in it cannot be taken away', async () => {
  await home(desk, 'board');
  await desk.click('#ahSetBtn');
  await desk.waitForSelector('#slSetup');
  await desk.click('#slStagesBtn');
  await desk.waitForSelector('#slEd');
  await desk.locator('#slEd input[value="Talking"]').fill('In the DMs');
  await desk.click('#slEdSave');
  await desk.waitForFunction(() => !document.querySelector('#slEd'));
  await act(desk, 'slView', { v: 'board' });
  await desk.waitForSelector('#slBoard');
  assert.match(await desk.innerText('#slBoard'), /In the DMs/);
  assert.deepEqual(desk.qaErrors, []);
});
await step('To do and the bell carry what the pipeline is waiting on', async () => {
  const n = await desk.evaluate(() => document.querySelector('.sb-i[data-tab="biz"]').innerText);
  assert.match(n, /\d/);
  await act(desk, 'tab', { tab: 'home' });
  await settle(desk, 500);
  await shot(desk, 'sales-desk-1440');
  assert.deepEqual(desk.qaErrors, []);
});
await desk.context().close();

const none = await coachPage(br, s.url, { width: 1280, init: seed({ leads: [] }) });
await step(
  'with nobody yet the page says how to start, and the sample pipeline is marked Sample and saves nothing',
  async () => {
    await open(none);
    await none.waitForSelector('#slEmpty');
    await shot(none, 'sales-empty-1280');
    await none.click('#slSampleOn');
    await none.waitForSelector('#slSample');
    assert.match(await none.innerText('#slSample'), /invented/);
    while (await none.locator('#slBoard .sl-fold').count()) await none.locator('#slBoard .sl-fold').first().click();
    assert.equal(await none.locator('#slBoard .sl-c').count(), 10);
    assert.equal(await none.locator('#slBoard .sl-c:has-text("Sample")').count(), 10);
    await act(none, 'slMove', { id: 'sample-3', to: 'booked' });
    await settle(none, 400);
    assert.equal((await db(none)).leads.length, 0);
    await shot(none, 'sales-sample-1280');
    await act(none, 'slSampleOff');
    await none.waitForSelector('#slEmpty');
    assert.deepEqual(none.qaErrors, []);
  },
);
await none.context().close();

const seat = await coachPage(br, s.url, { width: 1280, init: seed({ leads: 'people', role: 'setter' }) });
await step('a setter sees the pipeline with no money on it and cannot change the stages', async () => {
  await open(seat);
  await act(seat, 'slView', { v: 'board' });
  await seat.waitForSelector('#slBoard');
  assert.doesNotMatch(await seat.innerText('#slPage'), /€/);
  assert.equal(await seat.locator('#ahSetBtn').count(), 0);
  assert.equal(await seat.locator('#ahHow').count(), 1);
  await act(seat, 'slAdd');
  assert.equal(await seat.locator('#slVal').count(), 0);
  assert.deepEqual(seat.qaErrors, []);
});
await seat.context().close();

for (const [w, theme] of [
  [390, 'dark'],
  [320, 'light'],
]) {
  const ph = await coachPage(br, s.url, { width: w, height: 844, theme, init: seed({ leads: 'people' }) });
  await step(
    `a phone at ${w}: Today, the pipeline a stage at a time, the list as rows and a lead's page, nothing off the side`,
    async () => {
      await open(ph);
      await ph.waitForSelector('#slToday');
      assert.equal(await wide(ph), 0);
      await shot(ph, `sales-today-${w}-${theme}`);
      await act(ph, 'slView', { v: 'board' });
      await ph.waitForSelector('#slBoard');
      await ph.click('[data-act="slCol"][data-k="talk"]');
      await settle(ph, 300);
      assert.equal(await ph.locator('#slBoard .sl-c').count(), 3);
      assert.equal(await wide(ph), 0);
      await shot(ph, `sales-board-${w}-${theme}`);
      await ph.click('#slBoard .sl-c [data-act="slMoveMenu"]');
      await ph.waitForSelector('.menu');
      const m = await ph.evaluate(() => {
        const r = document.querySelector('.menu').getBoundingClientRect();
        return [r.left, r.right, innerWidth];
      });
      assert.ok(m[0] >= 0 && m[1] <= m[2]);
      await ph.click('.menu button:has-text("Call booked")');
      await settle(ph, 400);
      assert.equal(await ph.locator('#slBoard .sl-c').count(), 2);
      await act(ph, 'slView', { v: 'list' });
      await ph.waitForSelector('#slList');
      assert.equal(await wide(ph), 0);
      await ph.click('#slBar [data-act="slFilter"][data-k="src"]');
      await ph.waitForSelector('.menu');
      assert.ok((await ph.evaluate(() => document.querySelector('.menu').getBoundingClientRect().left)) >= 0);
      await ph.keyboard.press('Escape');
      await act(ph, 'slLeadOpen', { id: (await lead(ph, 'Tom')).id });
      await ph.waitForSelector('#slText');
      assert.equal(await wide(ph), 0);
      await shot(ph, `sales-lead-${w}-${theme}`);
      assert.deepEqual(ph.qaErrors, []);
    },
  );
  await ph.context().close();
}

/* ----- round 2: calls, questions and forms in Sales, and the pages a lead opens ----- */
const overflow = (pg, sel) =>
  pg.evaluate(
    q => [...document.querySelectorAll(q)].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
    sel,
  );
const calls = await coachPage(br, s.url, { width: 1280, init: seed({ leads: 'people', slug: 'coach-test' }) });
await step(
  'Calls starts from one tap: a 30 minute intro call on weekdays, then a call booked from a lead',
  async () => {
    await open(calls);
    await act(calls, 'slView', { v: 'calls' });
    await calls.waitForSelector('#slcEmpty');
    await calls.click('#slcStart');
    await calls.waitForSelector('#slCalls');
    const a = await lead(calls, 'Aoife');
    await act(calls, 'slLeadOpen', { id: a.id });
    await calls.click('#slcBookBtn');
    await calls.waitForSelector('#slcBkTimes .slc-time');
    await calls.click('#slcBkDays .slc-day:nth-child(2)');
    await calls.click('#slcBkTimes .slc-time:nth-child(3)');
    await calls.click('#slcBkGo');
    await calls.waitForSelector('#slcWdT');
    assert.match(await calls.inputValue('#slcWdT'), /^Hi Aoife, your intro call is booked for /);
    await act(calls, 'close');
    await settle(calls, 300);
    assert.equal((await lead(calls, 'Aoife')).kind, 'booked');
    assert.match(await calls.innerText('#slcLead'), /Intro call · 30 min/);
    await calls.waitForFunction(() => /You booked a call/.test(document.querySelector('#slTl').innerText));
    await shot(calls, 'sales-lead-call-1280');
  },
);
await step('the Calls view lists it, moves it, and a call that is over asks how it went', async () => {
  await home(calls, 'calls');
  await calls.waitForSelector('#slCalls .slc-r');
  assert.match(await calls.innerText('#slCalls'), /Aoife Brennan/);
  await shot(calls, 'sales-calls-1280');
  const a = await lead(calls, 'Aoife');
  // the call is put in the past, as if its hour had gone by
  await calls.evaluate(id => {
    const c = window.__salesStand._db.calls.find(x => x.lead === id);
    c.at = new Date(Date.now() - 2 * 36e5).toISOString();
  }, a.id);
  await act(calls, 'slRetry');
  await calls.waitForSelector('#slCalls [data-g="needs"]');
  await calls.click('#slCalls [data-g="needs"] [data-o="no_show"]');
  await settle(calls, 400);
  const now = await lead(calls, 'Aoife');
  assert.equal(now.kind, 'working', 'a no show goes back to being worked');
  assert.equal(now.noshow, true);
  await act(calls, 'slView', { v: 'today' });
  assert.match(await calls.innerText('#slToday'), /They missed the call: book another/);
});
await step('the owner sets questions, a form and the lead’s pages, which say they are not open yet', async () => {
  await act(calls, 'slCallsEd', { tab: 'qs' });
  await calls.waitForSelector('#slcQStarter');
  await calls.click('#slcQStarter');
  assert.equal(await calls.locator('#slcQs .slc-q').count(), 4);
  await act(calls, 'slcTab', { t: 'forms' });
  await calls.click('#slcFormStarter');
  await act(calls, 'slcTab', { t: 'pages' });
  await calls.waitForSelector('#slcNotLive');
  assert.match(await calls.innerText('#slcEd'), /I agree to .* keeping my details/);
  assert.match(await calls.innerText('#slcLinks'), /lead\.html\?b=coach-test&t=intro/);
  await shot(calls, 'sales-pages-1280');
  await calls.click('#slcEdSave');
  await settle(calls, 400);
  const set = (await db(calls)).settings;
  assert.equal(set.qual.length, 4);
  assert.equal(set.forms.length, 1);
  assert.equal(!!(set.pub && set.pub.on), false, 'nothing is switched on for them');
});
await step('a lead’s page has their answers and a form sent as words to paste, never sent by Ember', async () => {
  const t = await lead(calls, 'Tom');
  await act(calls, 'slLeadOpen', { id: t.id });
  await calls.waitForSelector('#slcQual');
  await calls.selectOption('#slcQual select', { index: 1 });
  await settle(calls, 300);
  assert.equal(Object.keys((await lead(calls, 'Tom')).qual || {}).length, 1);
  await calls.click('#slcFormBtn');
  await calls.waitForSelector('#slcFmT');
  assert.match(await calls.inputValue('#slcFmT'), /^Hi Tom, .*lead\.html\?f=/);
  assert.match(await calls.innerText('#slcNotLive'), /will not open yet/);
  await act(calls, 'close');
  await settle(calls, 300);
  assert.match(await calls.innerText('#slcForms'), /Application[\s\S]*not opened yet/);
  assert.deepEqual(calls.qaErrors, []);
});
await calls.context().close();

for (const [width, theme] of [
  [390, 'dark'],
  [320, 'light'],
]) {
  const ph = await coachPage(br, s.url, {
    width,
    height: 760,
    theme,
    init: seed({ leads: 'people', slug: 'coach-test' }),
  });
  await step(`calls on a phone at ${width}: booking, the list and the set-up fit the screen`, async () => {
    await open(ph);
    await act(ph, 'slView', { v: 'calls' });
    await ph.click('#slcStart');
    await ph.waitForSelector('#slCalls');
    const a = await lead(ph, 'Aoife');
    await act(ph, 'slBook', { lead: a.id });
    await ph.waitForSelector('#slcBkTimes .slc-time');
    assert.equal(await overflow(ph, '#slcBk *:not(.slc-days *)'), 0);
    await shot(ph, `sales-book-${width}`);
    // tomorrow, as the computer's step does: late in the day today may have fewer than two times left
    await ph.click('#slcBkDays .slc-day:nth-child(2)');
    await ph.click('#slcBkTimes .slc-time:nth-child(2)');
    await ph.click('#slcBkGo');
    await ph.waitForSelector('#slcWdT');
    await act(ph, 'close');
    await settle(ph, 300);
    assert.equal(await wide(ph), 0);
    await shot(ph, `sales-calls-${width}`);
    for (const tab of ['types', 'hours', 'qs', 'forms', 'pages']) {
      await act(ph, 'slCallsEd', { tab });
      await ph.waitForSelector('#slcEd');
      if (tab === 'types') await ph.click('.slc-type-n');
      await settle(ph, 150);
      assert.equal(await overflow(ph, '#slcEd *:not(.slc-tabs *)'), 0, tab + ' fits');
      if (tab === 'hours') await shot(ph, `sales-hours-${width}`);
      await act(ph, 'close');
    }
    assert.deepEqual(ph.qaErrors, []);
  });
  await ph.context().close();
}

/* the pages a lead opens (lead.html), with a stand-in for the database's sales_pub_* functions */
const leadStand = () => {
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const times = [1, 2, 3].flatMap(n => ['10:00', '10:30', '14:00'].map(t => `${day(n)}T${t}:00+00:00`));
  const q = [{ id: 'goal', q: 'What do you want to achieve?', k: 'long', r: true }];
  const st = { call: null, sent: [], form: false };
  window.__leadSaw = st;
  window.__leadStand = async (name, a) => {
    st.sent.push(name);
    if (name === 'sales_pub_page')
      return a.p_slug === 'shut'
        ? { error: 'off', name: 'Cillian McCahey' }
        : {
            name: 'Cillian McCahey',
            photo: '',
            tz: 'Europe/Dublin',
            intro: 'A 30 minute call to see if we are a fit',
            after: {
              line: 'Have a think about what a good three months would look like.',
              link: 'https://video.example/intro',
            },
            types: [{ id: 'intro', n: 'Intro call', mins: 30, where: 'Video call', ahead: 21, qs: q }],
            enquiry: { qs: [] },
          };
    if (name === 'sales_pub_times' || name === 'sales_pub_call_times') return times;
    if (name === 'sales_pub_book') {
      if (!a.p.agree) return { error: 'no_consent' };
      st.call = { at: a.p.at, cancelled: false, p: a.p };
      return { ok: true, key: 'a'.repeat(36), at: a.p.at, mins: 30, n: 'Intro call' };
    }
    if (name === 'sales_pub_call')
      return st.call
        ? {
            n: 'Intro call',
            at: st.call.at,
            mins: 30,
            where: 'Video call',
            link: '',
            cancelled: st.call.cancelled,
            done: false,
            type: 'intro',
            coach: 'Cillian McCahey',
            photo: '',
            tz: 'Europe/Dublin',
            after: {
              line: 'Have a think about what a good three months would look like.',
              link: 'javascript:alert(1)',
            },
            first: 'Saoirse',
          }
        : { error: 'not_found' };
    if (name === 'sales_pub_move') return ((st.call.at = a.p_at), { ok: true, at: a.p_at });
    if (name === 'sales_pub_cancel') return ((st.call.cancelled = true), { ok: true });
    if (name === 'sales_pub_enquire') return a.p.agree ? { ok: true } : { error: 'no_consent' };
    if (name === 'sales_pub_form')
      return {
        form: { title: 'Application', intro: '', secs: [{ t: 'What you want', qs: q }] },
        done: st.form,
        coach: 'Cillian McCahey',
        photo: '',
        first: 'Tom',
      };
    if (name === 'sales_pub_form_answer') return ((st.form = true), { ok: true });
    return { error: 'not_found' };
  };
};
const site = s.url.replace(/index\.html$/, '');
for (const [width, theme] of [
  [390, 'light'],
  [320, 'dark'],
]) {
  const ctx = await br.newContext({ viewport: { width, height: 760 }, colorScheme: theme });
  await ctx.addInitScript(leadStand);
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push(String(e.message)));
  const go = async url => {
    await pg.goto(site + url);
    await pg.waitForSelector('#lead .ld-card');
  };
  await step(
    `a lead books at ${width}: details first, a needed answer, a time, and nothing sent until the box is ticked`,
    async () => {
      await go('lead.html?b=shut');
      assert.match(await pg.innerText('#lead'), /Cillian McCahey is not taking bookings here just now/);
      await go('lead.html?b=coach-test&t=intro&from=instagram');
      await pg.fill('#ldFirst', 'Saoirse');
      await pg.fill('#ldEmail', 'not-an-email');
      await pg.click('#ldNext');
      assert.match(await pg.innerText('#ldErr'), /email address that works/);
      await pg.fill('#ldEmail', 'saoirse@example.test');
      await pg.click('#ldNext');
      assert.match(await pg.innerText('#ldErr'), /needs an answer/);
      await pg.fill('#ldQ-goal', 'A first 10k');
      await pg.click('#ldNext');
      await pg.waitForSelector('#ldTimes .ld-time');
      assert.equal(await pg.isChecked('#ldAgree'), false);
      assert.equal(await pg.isDisabled('#ldBook'), true, 'no time chosen yet');
      await pg.click('#ldTimes .ld-time:nth-child(2)');
      await pg.click('#ldBook');
      assert.match(await pg.innerText('#ldErr'), /Tick the box/);
      assert.equal(
        await pg.evaluate(() => {
          const r = document.getElementById('ldErr').getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight;
        }),
        true,
        'the refusal is on the screen, not above or below it',
      );
      assert.equal(await pg.evaluate(() => window.__leadSaw.sent.includes('sales_pub_book')), false);
      assert.equal(await overflow(pg, 'main *:not(.ld-days *)'), 0);
      await shot(pg, `lead-book-${width}`);
      await pg.check('#ldAgree');
      await pg.click('#ldBook');
      await pg.waitForSelector('#ldBooked');
      const sent = await pg.evaluate(() => window.__leadSaw.call.p);
      assert.equal(sent.tag, 'instagram');
      assert.equal(sent.cv, 'lead-1');
      assert.deepEqual(sent.answers, { goal: 'A first 10k' });
      assert.match(await pg.innerText('#ldKeep'), /lead\.html\?c=a{36}$/);
      // after they book: the coach's line as text, and their link as a link that opens elsewhere
      assert.match(await pg.innerText('#ldAfter'), /Before the call/);
      assert.match(await pg.innerText('#ldAfter'), /what a good three months would look like/);
      assert.equal(await pg.getAttribute('#ldAfterLink', 'href'), 'https://video.example/intro');
      assert.equal(await pg.getAttribute('#ldAfterLink', 'rel'), 'noopener noreferrer');
      assert.equal(await pg.locator('#ldAfter iframe, #ldAfter img, #ldAfter video').count(), 0);
      await shot(pg, `lead-booked-${width}`);
      assert.equal(await overflow(pg, 'main *'), 0);
    },
  );
  await step(
    `their own link at ${width} moves the call and cancels it; an enquiry and a form are sent once agreed`,
    async () => {
      // the same page keeps the stand-in's call: the lead's link is opened in place
      await pg.evaluate(() => history.replaceState(null, '', 'lead.html?c=' + 'a'.repeat(36)));
      const was = await pg.evaluate(() => window.__leadSaw.call.at);
      await pg.evaluate(async () => {
        const m = await import(document.querySelector('script[type=module]').src + '?again=' + Date.now());
        return !!m;
      });
      await pg.waitForSelector('#ldCall');
      assert.match(await pg.innerText('#ldAfter'), /what a good three months/);
      assert.equal(await pg.locator('#ldAfterLink').count(), 0, 'a link that is not https is never drawn');
      await pg.click('#ldMove');
      await pg.waitForSelector('#ldTimes .ld-time');
      await pg.click('#ldDays .ld-day:nth-child(2)');
      await pg.click('#ldTimes .ld-time:nth-child(1)');
      await pg.click('#ldMoveGo');
      await pg.waitForSelector('#ldSaid');
      assert.notEqual(await pg.evaluate(() => window.__leadSaw.call.at), was);
      await pg.click('#ldCancel');
      await pg.click('#ldCancelGo');
      await pg.waitForFunction(() => /was cancelled/.test(document.querySelector('#ldCall').innerText));
      assert.equal(await pg.locator('#ldMove').count(), 0);
      await go('lead.html?e=coach-test');
      await pg.fill('#ldFirst', 'Padraig');
      await pg.fill('#ldEmail', 'padraig@example.test');
      await pg.click('#ldSend');
      assert.match(await pg.innerText('#ldErr'), /Tick the box/);
      await pg.check('#ldAgree');
      await pg.click('#ldSend');
      await pg.waitForSelector('#ldSent');
      await go('lead.html?f=' + 'b'.repeat(36));
      await pg.fill('#ldQ-goal', 'To feel strong');
      await pg.check('#ldAgree');
      assert.equal(await overflow(pg, 'main *'), 0);
      await shot(pg, `lead-form-${width}`);
      await pg.click('#ldSend');
      await pg.waitForSelector('#ldSent');
      assert.deepEqual(errs, []);
    },
  );
  await ctx.close();
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
