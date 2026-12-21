// Ember challenges in a real browser (08vm-challenges.js), with a stand-in for the server (challenges-stand.js):
// finding one in Hub and on Overview, what it says before joining, joining with nothing ticked, the journey with
// its map, stamps and travellers by stretch, being seen under a chosen name, a name reported, the row in To do
// today, the finish, leaving, the Ember admin's screens, what a coach sees, and the page at 320 in the dark and
// on a computer. The database's own rules are tested in supabase/tests/challenges.sql.
//   node web/test/browser/challenges.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { serve, browser, coachPage, mePage, act, settle, tap } from '../qa/boot.mjs';

const stand = { path: fileURLToPath(new URL('./challenges-stand.js', import.meta.url)) };
const s = await serve(8826),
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
const wide = (pg, sel = '#ecBody') =>
  pg.evaluate(
    q => [...document.querySelectorAll(q + ' *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
    sel,
  );
const NOW = 'ec-now-000001',
  JAN = 'ec-jan-000002';
const hub = async pg => {
  await act(pg, 'tab', { tab: 'hub' });
  await pg.waitForSelector('#hubTiles [data-ec]');
};
const joinPlain = async (pg, id = NOW) => {
  await hub(pg);
  await tap(pg, `#hubTiles [data-id="${id}"]`);
  await pg.waitForSelector('#ecJoinB');
  await tap(pg, '#ecJoinB');
  await pg.waitForSelector('#ecJoinGo');
  await tap(pg, '#ecJoinGo');
  await pg.waitForSelector('#ecYou');
  await settle(pg, 600);
};

const ph = await mePage(br, s.url, { width: 390, height: 844, init: stand });
await step('Hub has a tile for each challenge open to join, and Overview a strip that can be put aside', async () => {
  await act(ph, 'tab', { tab: 'today' });
  await ph.waitForSelector('#ecStrip');
  assert.match(
    await ph.innerText('#ecStrip'),
    /Wild Atlantic Way in December[\s\S]*An Ember challenge anyone can join/,
  );
  await shot(ph, 'ec-overview-390');
  await hub(ph);
  assert.equal(await ph.locator('#hubTiles [data-ec="join"]').count(), 2);
  assert.match(await ph.innerText(`#hubTiles [data-id="${JAN}"]`), /EMBER CHALLENGE[\s\S]*Starts in 9 days · 14 days/i);
  await shot(ph, 'ec-hub-390');
});
await step('before joining it says what it is, shows the route and what counts, and ranks nobody', async () => {
  await tap(ph, `#hubTiles [data-id="${NOW}"]`);
  await ph.waitForSelector('#ecJoinB');
  const t = await ph.innerText('#ecBody');
  assert.match(t, /Ember challenge[\s\S]*Day 6 of 28/i);
  assert.match(t, /1,800\s*km[\s\S]*12\s*stamps[\s\S]*28\s*days[\s\S]*46\s*joined/);
  assert.match(t, /Old Head of Kinsale to Malin Head/);
  assert.match(
    t,
    /Behaviours only: weight lost or calories under a target never count\. Strava never counts[\s\S]*Nobody is ranked/,
  );
  assert.equal(await ph.locator('#ecBody svg.jmap').count(), 1);
  assert.equal(await wide(ph), 0);
  await shot(ph, 'ec-intro-390');
});
await step('joining ticks nothing: no name, unseen, and the person is told what is sent', async () => {
  await tap(ph, '#ecJoinB');
  await ph.waitForSelector('#ecJoinGo');
  assert.equal(await ph.inputValue('#ecN'), '');
  assert.equal(await ph.getAttribute('#ecSeen', 'aria-pressed'), 'false');
  assert.equal(await ph.locator('#ecCo').count(), 0, 'no coach, so no coach switch');
  assert.equal(await ph.getAttribute('#ecTell', 'aria-pressed'), 'false', 'no notification unless asked for');
  assert.match(
    await ph.innerText('#ecJoinS'),
    /Ember is sent which of these you did each day[\s\S]*Never what you ate, your weight or any other figure/,
  );
  await shot(ph, 'ec-join-390');
  // to be seen needs a name, and a name cannot be a way to reach someone
  await tap(ph, '#ecSeen');
  await tap(ph, '#ecJoinGo');
  assert.equal(await ph.locator('#ecJoinGo').count(), 1, 'seen with no name is refused');
  await ph.fill('#ecN', 'me@mail.ie');
  await tap(ph, '#ecJoinGo');
  assert.equal(await ph.locator('#ecJoinGo').count(), 1, 'an email as a name is refused');
  await ph.fill('#ecN', '');
  await tap(ph, '#ecSeen');
  await tap(ph, '#ecJoinGo');
  await ph.waitForSelector('#ecYou');
  assert.match(await ph.innerText('#ecYou'), /Nothing: you travel unseen/);
  const me = await ph.evaluate(id => window.__echStand.state.list.find(c => c.id === id).me, NOW);
  assert.equal(me.seen, false);
  assert.equal(me.coach, false);
});
await step(
  'the journey: kilometres the server summed from the diary, the map, stamps and travellers by stretch',
  async () => {
    await settle(ph, 500);
    const me = await ph.evaluate(id => window.__echStand.state.list.find(c => c.id === id).me, NOW);
    assert.ok(me.km > 0, 'the seeded diary earned something in the last week');
    assert.ok(Object.values(me.days).every(d => d.kept >= 1 && d.kept <= 31));
    const t = await ph.innerText('#ecBody');
    assert.match(t, new RegExp(me.km.toLocaleString('en-IE') + '\\s*km of 1,800'));
    assert.match(t, /Next stop\s*(Mizen Head|Kenmare|Slea Head)/);
    assert.equal(await ph.locator('#ecBody .jst-card .jst').count(), 12);
    assert.ok((await ph.locator('#ecBody .jst.jst-got').count()) >= 1);
    const crowd = await ph.innerText('#ecCrowd');
    assert.match(crowd, /47 travellers[\s\S]*km\s*travelled together[\s\S]*at the finish/);
    assert.match(crowd, /You are here/i);
    assert.match(crowd, /Malin Head\s*6 finished/);
    assert.match(crowd, /Mizen Head\s*\d+ have been here/, 'milestones: how many have been through each stop');
    assert.equal(/\b1st\b|\b2nd\b|leaderboard|rank/i.test(crowd), false);
    // the person's own bests, against nobody else; and a stamp opens to say when, and how many have been there
    assert.match(
      await ph.innerText('#ecBest'),
      /Against nobody but you[\s\S]*in a row, your longest[\s\S]*your furthest day/,
    );
    assert.match(await ph.innerText('#ecToday'), /Today[\s\S]*Food logged[\s\S]*All four in a day/);
    await tap(ph, '#ecStamps .jst-got .ecs-b');
    await ph.waitForSelector('#ecStampS');
    assert.match(await ph.innerText('#ecStampS'), /Old Head of Kinsale[\s\S]*Where it sets off/);
    assert.equal(await ph.locator('#ecStampShare').count(), 1);
    await act(ph, 'close');
    await settle(ph, 300);
    // told about it only by choice: the switch is off until pressed
    assert.equal(await ph.getAttribute('#ecNotify', 'aria-pressed'), 'false');
    await tap(ph, '#ecNotify');
    await settle(ph, 500);
    assert.equal(await ph.getAttribute('#ecNotify', 'aria-pressed'), 'true');
    assert.equal(await ph.evaluate(id => window.__echStand.state.list.find(c => c.id === id).me.notify, NOW), true);
    assert.equal(await wide(ph), 0);
    await shot(ph, 'ec-journey-390');
    await ph.evaluate(() => document.querySelector('#ecCrowd').scrollIntoView());
    await shot(ph, 'ec-travellers-390');
  },
);
await step('a name on the stretch can be reported, and is gone at once for whoever reported it', async () => {
  const before = await ph.locator('#ecNear .ec-nm').count();
  assert.ok(before >= 1, 'someone who chose to be seen is on this stretch');
  const names = await ph.locator('#ecNear .ec-nm').allInnerTexts();
  assert.deepEqual(
    names,
    [...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
    'in the order of their names',
  );
  await tap(ph, '#ecNear .ec-nm');
  await tap(ph, '[data-act="ecReport"]');
  await ph.waitForFunction(n => document.querySelectorAll('#ecNear .ec-nm').length === n - 1, before);
});
await step('being seen is a choice made afterwards too, under a name of one own choosing', async () => {
  await tap(ph, '#ecYou [data-act="ecJoin"]');
  await ph.waitForSelector('#ecJoinGo');
  await ph.fill('#ecN', 'Castlerea Walker');
  await tap(ph, '#ecSeen');
  await tap(ph, '#ecJoinGo');
  await ph.waitForFunction(() => /Castlerea Walker/.test(document.querySelector('#ecYou').innerText));
});
await step('it is a row in To do today and a tile in Hub, never a card of its own', async () => {
  await act(ph, 'close');
  await act(ph, 'tab', { tab: 'today' });
  await ph.waitForSelector('#todo');
  assert.match(await ph.innerText('#todo'), /Wild Atlantic Way in December: [\d,]+ km to /);
  assert.equal(await ph.locator('#ecStrip').count(), 1, 'the other challenge is still offered');
  await tap(ph, '#ecStrip [data-act="ecStripNo"]');
  assert.equal(await ph.locator('#ecStrip').count(), 0);
  await hub(ph);
  assert.match(await ph.innerText(`#hubTiles [data-id="${NOW}"]`), /km to /);
  await shot(ph, 'ec-hub-in-390');
});
await step('the finish: a card to keep, with what it took, and the picture to share', async () => {
  await ph.evaluate(id => (window.__echStand.state.list.find(c => c.id === id).me.head = 1800), NOW);
  await tap(ph, `#hubTiles [data-id="${NOW}"]`);
  await ph.waitForSelector('#ecFin');
  assert.match(await ph.innerText('#ecFin'), /You reached Malin Head[\s\S]*days on the road[\s\S]*Share my finish/);
  // the last stamp is shown once, by itself, with its picture to share
  await ph.waitForSelector('#ecStampS');
  assert.match(await ph.innerText('.sheet:has(#ecStampS)'), /You made it[\s\S]*Malin Head[\s\S]*Share this stamp/);
  await tap(ph, '#ecStampShare');
  await settle(ph, 900);
  await act(ph, 'close');
  await settle(ph, 300);
  assert.equal(await ph.locator('#ecStampS').count(), 0);
  assert.equal(await ph.locator('#ecBody .jst.jst-got').count(), 12);
  assert.match(await ph.innerText('#ecCrowd'), /Malin Head\s*7 finished\s*You are here/i);
  // the finishers wall: chosen names in the order they joined, the person's own marked, and no order of finishing
  const wall = await ph.innerText('#ecWall');
  assert.match(wall, /Early Bird[\s\S]*Deirdre[\s\S]*in the order they joined[\s\S]*Nobody is ranked/);
  assert.equal(/\b1st\b|\b2nd\b|fastest|first to/i.test(wall), false);
  await shot(ph, 'ec-finish-390');
  await tap(ph, '#ecFin [data-act="ecShare"]');
  await settle(ph, 900);
});
await step('leaving takes the days and the name, and the challenge can be joined again', async () => {
  await tap(ph, '#ecYou [data-act="ecLeave"]');
  await tap(ph, '[data-act="ecLeaveGo"]');
  await settle(ph, 700);
  assert.equal(await ph.evaluate(id => window.__echStand.state.list.find(c => c.id === id).me, NOW), null);
  await hub(ph);
  assert.equal(await ph.locator(`#hubTiles [data-id="${NOW}"][data-ec="join"]`).count(), 1);
});
await step('one that has not started says when it does, and asks nothing until then', async () => {
  await joinPlain(ph, JAN);
  const t = await ph.innerText('#ecBody');
  assert.match(t, /Starts in 9 days[\s\S]*You are in\. It sets off from Killarney on /);
  assert.match(await ph.innerText('#ecCrowd'), /You are the first on the road/);
  assert.equal(await ph.locator('#ecBody .jst-card').count(), 0);
  await act(ph, 'close');
  await act(ph, 'tab', { tab: 'today' });
  assert.equal(/Ring of Kerry/.test(await ph.innerText('#todo')), false, 'nothing to do today for one not started');
  await shot(ph, 'ec-soon-390');
});
await step('someone who is not an Ember admin has no way to the set-up screens', async () => {
  await act(ph, 'tab', { tab: 'settings' });
  await act(ph, 'stGo', { sec: 'acct' });
  await settle(ph, 400);
  assert.equal(await ph.locator('[data-act="ecAdmin"]').count(), 0);
  await act(ph, 'ecAdmin');
  assert.equal(await ph.locator('#ecAdmB').count(), 0);
  assert.deepEqual(ph.qaErrors, []);
});
await ph.context().close();

/* the Ember admin */
{
  // the stand-in reads who is an admin when the page loads
  const ctxPage = await mePage(br, s.url, { width: 1280, height: 900, init: stand });
  await ctxPage.evaluate(() => localStorage.setItem('ember:echAdmin', '1'));
  await ctxPage.reload();
  await ctxPage.waitForSelector('.sb-i, .tabs');
  await settle(ctxPage, 900);
  const ad = ctxPage;
  await step('an Ember admin sets up a challenge as a draft, opens it, and it is in Hub', async () => {
    await act(ad, 'tab', { tab: 'hub' });
    await ad.waitForSelector('#hubTiles [data-ec]');
    await act(ad, 'tab', { tab: 'settings' });
    await act(ad, 'stGo', { sec: 'acct' });
    await ad.waitForSelector('[data-act="ecAdmin"]');
    await tap(ad, '[data-act="ecAdmin"]');
    await ad.waitForSelector('#ecAdmB .ec-adm');
    assert.equal(await ad.locator('#ecAdmB .ec-adm').count(), 2);
    assert.match(
      await ad.innerText(`#ecAdmB .ec-adm[data-id="${NOW}"]`),
      /46\s*joined[\s\S]*finished[\s\S]*km together[\s\S]*chose to be seen/,
    );
    await shot(ad, 'ec-admin-1280');
    await tap(ad, '#ecAdmNew');
    await ad.waitForSelector('#ecEdN');
    await tap(ad, '#ecAdmSave');
    assert.equal(await ad.locator('#ecEdN').count(), 1, 'a name is needed');
    await ad.fill('#ecEdN', 'The Wicklow Way in February');
    await ad.fill('#ecEdA', 'Marlay Park to Clonegal.');
    await ad.selectOption('#ecEdR', 'wicklow');
    // a first day of its own: on a Monday the form offers today, and the challenge would already be under way
    await ad.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      const i = document.querySelector('#ecEdS');
      i.value = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
      i.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await ad.fill('#ecEdD', '14');
    await tap(ad, '[data-act="ecEdSuggest"]');
    assert.equal(await ad.inputValue('#ecEdF'), '910');
    await shot(ad, 'ec-admin-new-1280');
    await tap(ad, '#ecAdmSave');
    await ad.waitForFunction(() => document.querySelectorAll('#ecAdmB .ec-adm').length === 3);
    const made = await ad.evaluate(() => window.__echStand.state.list[2]);
    assert.equal(made.state, 'draft');
    assert.equal(made.route, 'wicklow');
    assert.equal(made.stops[0], 0);
    assert.equal(made.stops[made.stops.length - 1], 910);
    assert.equal(made.stops.length, 8);
    assert.match(await ad.innerText(`#ecAdmB .ec-adm[data-id="${made.id}"]`), /Draft/);
    await tap(ad, `#ecAdmB .ec-adm[data-id="${made.id}"] [data-act="ecAdmState"]`);
    // the first day offered is the next Monday, which on a Monday is today: it is then under way at once
    await ad.waitForFunction(
      id => /Open to join|Under way/.test(document.querySelector(`#ecAdmB .ec-adm[data-id="${id}"]`).innerText),
      made.id,
    );
    await act(ad, 'close');
    await act(ad, 'tab', { tab: 'hub' });
    await ad.waitForFunction(() => document.querySelectorAll('#hubTiles [data-ec="join"]').length === 3);
  });
  await step(
    'a reported name reaches the admin, who takes it off; a challenge with travellers cannot be deleted',
    async () => {
      await ad.evaluate(id => {
        const m = window.__echStand.state.list.find(c => c.id === id).others[0];
        m.reports = 3;
        m.hidden = true;
      }, NOW);
      await act(ad, 'ecAdmin');
      await ad.waitForSelector(`#ecAdmB .ec-adm[data-id="${NOW}"] [data-act="ecAdmName"]`);
      assert.match(
        await ad.innerText(`#ecAdmB .ec-adm[data-id="${NOW}"]`),
        /Reported names[\s\S]*Mossy[\s\S]*3 reports · hidden/,
      );
      assert.equal(await ad.locator(`#ecAdmB .ec-adm[data-id="${NOW}"] [data-act="ecAdmDel"]`).count(), 0);
      await tap(ad, `#ecAdmB .ec-adm[data-id="${NOW}"] [data-act="ecAdmName"]:not([data-keep])`);
      await ad.waitForFunction(
        id => !/Reported names/.test(document.querySelector(`#ecAdmB .ec-adm[data-id="${id}"]`).innerText),
        NOW,
      );
      assert.equal(
        await ad.evaluate(id => window.__echStand.state.list.find(c => c.id === id).others[0].name, NOW),
        '',
      );
      assert.deepEqual(ad.qaErrors, []);
    },
  );
  await step('on a computer the journey reads in the sheet without running off it', async () => {
    await act(ad, 'close');
    await joinPlain(ad);
    assert.equal(await wide(ad), 0);
    await shot(ad, 'ec-journey-1280');
  });
  await ad.context().close();
}

/* the coach */
{
  const co = await coachPage(br, s.url, { width: 1440, init: stand });
  await step(
    'a coach sees Ember challenges on their Challenges page, with the sample clients who are in marked Sample',
    async () => {
      await act(co, 'tab', { tab: 'journeys' });
      await co.waitForSelector('#echCard');
      const t = await co.innerText('#echCard');
      assert.match(t, /Ember challenges[\s\S]*Run by Ember, open to everyone/);
      assert.match(t, /Wild Atlantic Way in December/);
      assert.match(t, /Your clients in it:[\s\S]*Sample/);
      assert.match(t, /You see a client here only if they chose to tell you/);
      await shot(co, 'ec-coach-1440');
      await tap(co, '#echCard [data-act="echSee"]');
      await co.waitForSelector('.gc-page svg.jmap');
      const sheet = await co.innerText('.sheet:last-child, .scrim:last-child');
      assert.match(sheet, /Sample: invented on this device/);
      assert.match(sheet, /You do not see the name they travel under, and you set nothing here/);
      await shot(co, 'ec-coach-client-1440');
      assert.deepEqual(co.qaErrors, []);
    },
  );
  await co.context().close();
}

/* narrow and dark */
for (const [w, theme] of [
  [320, 'dark'],
  [390, 'dark'],
]) {
  const pg = await mePage(br, s.url, { width: w, height: 760, theme, init: stand });
  await step(`at ${w} in the ${theme}: the intro, the join sheet and the journey fit the screen`, async () => {
    await hub(pg);
    await tap(pg, `#hubTiles [data-id="${NOW}"]`);
    await pg.waitForSelector('#ecJoinB');
    assert.equal(await wide(pg), 0);
    await shot(pg, `ec-intro-${w}-${theme}`);
    await tap(pg, '#ecJoinB');
    await pg.waitForSelector('#ecJoinGo');
    assert.equal(await wide(pg, '#ecJoinS'), 0);
    await shot(pg, `ec-join-${w}-${theme}`);
    await pg.fill('#ecN', 'A Long Enough Name Here');
    await tap(pg, '#ecSeen');
    await tap(pg, '#ecJoinGo');
    await pg.waitForSelector('#ecYou');
    await settle(pg, 500);
    assert.equal(await wide(pg), 0);
    await shot(pg, `ec-journey-${w}-${theme}`);
    await pg.evaluate(() => document.querySelector('#ecCrowd').scrollIntoView());
    await shot(pg, `ec-travellers-${w}-${theme}`);
    assert.deepEqual(pg.qaErrors, []);
  });
  await pg.context().close();
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
