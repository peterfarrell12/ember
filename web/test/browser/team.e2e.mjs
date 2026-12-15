// A coaching team in a real browser (08vw-team.js), with a stand-in for the server (team-stand.js): no team
// yet, a team made and coaches invited, the owner's list across coaches with its filter and search, a client
// opened (what they share, their check-in with the coach's reply, the conversation written into, their app
// through the read-only lens and back), a coach removed, a coach's own view of the team they joined, and the
// phone at 390 and 320 in the dark. The rules themselves are tested in supabase/tests/teams.sql and team.test.mjs.
//   node web/test/browser/team.e2e.mjs  (after a build)      SHOTS=dir keeps pictures of each screen
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { serve, browser, coachPage, act, settle } from '../qa/boot.mjs';

const stand = { path: fileURLToPath(new URL('./team-stand.js', import.meta.url)) };
const s = await serve(8814),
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
    () => [...document.querySelectorAll('.tm *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
  );
/* the team is asked for again a few seconds after the last answer: come back to the page then */
const again = async pg => {
  await pg.waitForTimeout(5200);
  await act(pg, 'tab', { tab: 'home' });
  await act(pg, 'tab', { tab: 'team' });
  await settle(pg, 700);
};
/* an owner with two coaches who joined and one still invited */
const makeTeam = async pg => {
  await act(pg, 'tab', { tab: 'team' });
  await pg.waitForSelector('#tmMake');
  await pg.fill('#tmName', 'McCahey Coaching');
  await pg.fill('#tmMe', 'Cillian');
  await pg.click('[data-act="tmMake"]');
  await pg.waitForSelector('#tmCoaches');
  for (const n of ['Johnny', 'Liam', 'Stephen']) {
    await act(pg, 'tmInvite');
    await pg.fill('#tmInvN', n);
    await pg.click('[data-act="tmInviteGo"]');
    await pg.waitForSelector('#tmInvText');
    await act(pg, 'close');
  }
  await pg.evaluate(() => {
    const t = window.__teamStand;
    t.accept(t.state.members[0].id, 'u-johnny');
    t.accept(t.state.members[1].id, 'u-liam');
  });
  await again(pg);
  await act(pg, 'tmTab', { t: 'clients' });
};

const desk = await coachPage(br, s.url, { width: 1440, init: stand });
await step('the side bar has a Team entry, and with no team the page offers to start or join one', async () => {
  assert.equal(await desk.locator('.sb-i[data-tab="team"]').count(), 1);
  await desk.click('.sb-i[data-tab="team"]');
  await desk.waitForSelector('#tmMake');
  assert.equal(await desk.locator('#tmJoinCard').count(), 1);
  assert.match(await desk.innerText('#tmMake'), /Nothing is shared until a client says yes/);
  await shot(desk, 'team-none-1440');
});
await step('a team is made, a coach invited by a link, and nobody is seen before a client agrees', async () => {
  await desk.fill('#tmName', 'McCahey Coaching');
  await desk.fill('#tmMe', 'Cillian');
  await desk.click('[data-act="tmMake"]');
  await desk.waitForSelector('#tmCoaches');
  await act(desk, 'tmTab', { t: 'clients' });
  assert.match(await desk.innerText('#tmEmpty'), /Invite a coach to begin/);
  await act(desk, 'tmTab', { t: 'people' });
  await act(desk, 'tmInvite');
  await desk.fill('#tmInvN', 'Johnny');
  await desk.click('[data-act="tmInviteGo"]');
  await desk.waitForSelector('#tmInvText');
  assert.match(await desk.inputValue('#tmInvText'), /#team=TEAM\d{4}/);
  await act(desk, 'close');
  assert.match(await desk.innerText('#tmCoaches'), /Johnny[\s\S]*Invited · Runs out in 1[34] days · code TEAM/);
  for (const n of ['Liam', 'Stephen']) {
    await act(desk, 'tmInvite');
    await desk.fill('#tmInvN', n);
    await desk.click('[data-act="tmInviteGo"]');
    await desk.waitForSelector('#tmInvText');
    await act(desk, 'close');
  }
});
await step('once coaches join, the owner has the clients who agreed in one list, each with their coach', async () => {
  await desk.evaluate(() => {
    const t = window.__teamStand;
    t.accept(t.state.members[0].id, 'u-johnny');
    t.accept(t.state.members[1].id, 'u-liam');
  });
  await again(desk);
  await act(desk, 'tmTab', { t: 'clients' });
  assert.equal(await desk.locator('.tm-tab tbody tr').count(), 3);
  assert.match(
    await desk.innerText('#tmFigs'),
    /2\s*Coaches\s*1 invited[\s\S]*8\s*Clients in the team[\s\S]*3\s*You can see\s*5 have not switched it on/,
  );
  assert.match(await desk.locator('.tm-tab tbody tr').first().innerText(), /Aoife Byrne\s+Johnny/);
  await shot(desk, 'team-owner-1440');
  // a client who has not agreed is counted against their coach and never named
  await act(desk, 'tmTab', { t: 'people' });
  assert.match(await desk.innerText('#tmCoaches'), /Johnny\s*Coach\s*5 clients · 3 clients have not switched this on/);
  assert.match(await desk.innerText('#tmCount'), /2 of 20 coaches/);
  await shot(desk, 'team-people-1440');
  await act(desk, 'tmTab', { t: 'clients' });
});
await step('All coaches narrows to one coach, and the search finds a client by name', async () => {
  await desk.click('.tm-p[data-id="u-liam"]');
  await settle(desk);
  assert.equal(await desk.locator('.tm-tab tbody tr').count(), 1);
  assert.match(await desk.innerText('.tm-tab tbody'), /Ciara Walsh/);
  await desk.click('.tm-p[data-id=""]');
  await settle(desk);
  await desk.fill('#tmQ', 'bri');
  assert.equal(await desk.locator('.tm-tab tbody tr').count(), 1);
  assert.match(await desk.innerText('.tm-tab tbody'), /Brian Kelly[\s\S]*Needs a look/);
  await desk.fill('#tmQ', '');
});
await step("a team's clients are not among the owner's own clients", async () => {
  await act(desk, 'tab', { tab: 'clients' });
  await settle(desk);
  assert.doesNotMatch(await desk.innerText('#main'), /Aoife Byrne|Ciara Walsh/);
  await act(desk, 'tab', { tab: 'team' });
  await settle(desk);
});
await step('a client opens with what they share, an area not shared saying so, and their check-in', async () => {
  await desk.locator('.tm-tab tbody tr', { hasText: 'Aoife Byrne' }).click();
  await desk.waitForSelector('#tmCks');
  assert.match(await desk.innerText('.tm-oh'), /Aoife Byrne\s*Coached by Johnny/);
  assert.match(await desk.innerText('#tmNote'), /what Aoife shares with Johnny: food, training and weight/);
  const cards = await desk.innerText('.tm-cards');
  assert.match(cards, /Nutrition[\s\S]*kcal a day of 1,900/);
  assert.match(cards, /Wellness\s*Not shared[\s\S]*not switched recovery on for their coach/);
  // the area cards are there to read: nothing in them opens a coach's section or sets anything
  assert.equal(await desk.locator('.tm-cards [data-act="ccTab"]').count(), 0);
  await desk.click('.tm-ck summary');
  assert.match(await desk.innerText('#tmCks'), /More protein at breakfast[\s\S]*Johnny replied[\s\S]*Eggs or yoghurt/);
  await shot(desk, 'team-client-1440');
});
await step('the conversation names who wrote each message, and the owner writes into it', async () => {
  assert.match(await desk.innerText('#tmBody'), /Johnny\s*Morning Aoife[\s\S]*Aoife\s*Good, legs are tired/);
  await desk.fill('#tmT', 'Great week, Aoife. Cillian here.');
  await desk.click('[data-act="tmSend"]');
  await desk.waitForFunction(() => /Cillian here/.test(document.querySelector('#tmBody').innerText));
  assert.equal(await desk.locator('#tmBody .bub.me').count(), 1);
  assert.equal(await desk.inputValue('#tmT'), '');
});
await step('See their app shows their own screens read-only, and coming back lands on the same client', async () => {
  await desk.click('[data-act="tmLens"]');
  await settle(desk, 800);
  assert.equal(await desk.evaluate(() => !!document.querySelector('[data-act="previewOff"]')), true);
  await act(desk, 'previewOff');
  await desk.waitForSelector('.tm-oh');
  assert.match(await desk.innerText('.tm-oh'), /Aoife Byrne/);
  await desk.click('[data-act="tmBack"]');
  await desk.waitForSelector('#tmList');
});
await step(
  'someone is invited as a setter, the Roles screen says what each does, and a setter is no coach',
  async () => {
    await act(desk, 'tmTab', { t: 'people' });
    await act(desk, 'tmRoles');
    assert.match(
      await desk.innerText('#tmRolesB'),
      /Coach[\s\S]*Setter[\s\S]*Closer[\s\S]*do not count toward that or toward a plan/,
    );
    await act(desk, 'close');
    await act(desk, 'tmInvite');
    await desk.fill('#tmInvN', 'Orla');
    await desk.click('#tmRoleF [data-k="coach"]');
    await desk.click('[data-act="tmInviteGo"]');
    await desk.waitForFunction(() => /Choose at least one/.test(document.body.innerText));
    await desk.click('#tmRoleF [data-k="setter"]');
    await desk.click('[data-act="tmInviteGo"]');
    await desk.waitForSelector('#tmInvText');
    await act(desk, 'close');
    await settle(desk);
    assert.match(await desk.innerText('#tmCoaches'), /Orla\s*Setter\s*Invited/);
    assert.equal(
      await desk.evaluate(() => window.__teamStand.state.members.find(m => m.name === 'Orla').roles.join()),
      'setter',
    );
  },
);
await step('a coach who still has clients cannot be made only a closer', async () => {
  await desk.locator('#tmCoaches .tm-m', { hasText: 'Johnny' }).locator('[data-act="tmRoleAsk"]').click();
  await desk.click('#tmRoleF [data-k="coach"]');
  await desk.click('#tmRoleF [data-k="closer"]');
  await desk.click('[data-act="tmRoleGo"]');
  await desk.waitForFunction(() => /Move their clients first/.test(document.body.innerText));
  await act(desk, 'close');
});
await step(
  'Figures by coach: counted, a rate left out under five clients, and late check-ins in Needs you',
  async () => {
    await act(desk, 'tmTab', { t: 'figures' });
    await desk.waitForSelector('.tm-ftab tbody tr');
    const t = await desk.innerText('#tmFigCard');
    assert.match(t, /Cillian\s*You[\s\S]*Johnny[\s\S]*7 of 8 \(88%\)[\s\S]*1\.5 h/);
    assert.match(t, /Liam[\s\S]*Under 5 clients/);
    await act(desk, 'tmFigDays', { d: 7 });
    await settle(desk);
    assert.match(await desk.innerText('#tmFigCard'), /Check-ins on time/);
    assert.match(await desk.innerText('#tmNeeds'), /Liam has 1 check-in waiting over 48 hours/);
    await shot(desk, 'team-figures-1440');
  },
);
await step('a client who agreed is moved to another coach: asked, waiting for them, and taken back', async () => {
  await act(desk, 'tmTab', { t: 'moves' });
  assert.match(await desk.innerText('#tmMoves'), /No move under way/);
  await act(desk, 'tmMoveNew');
  await desk.selectOption('#tmMvC', 'l1');
  await desk.selectOption('#tmMvTo', 'u-liam');
  await desk.selectOption('#tmMvWhy', 'capacity');
  await desk.fill('#tmMvNote', 'Training for a marathon in May.');
  await desk.click('[data-act="tmMoveGo"]');
  await desk.waitForFunction(() => !document.querySelector('.sheet'));
  await settle(desk);
  assert.match(
    await desk.innerText('#tmMoves'),
    /Aoife Byrne\s*Johnny to Liam · Their coach is full[\s\S]*Waiting for Liam to take them on/,
  );
  assert.match(await desk.innerText('.tm-tabs'), /Moves\s*1/);
  await shot(desk, 'team-moves-1440');
  // a client already moving is not offered again
  await act(desk, 'tmMoveNew');
  assert.equal(await desk.locator('#tmMvC option[value="l1"]').count(), 0);
  await act(desk, 'close');
  await desk.click('#tmMoves [data-act="tmMoveCancel"]');
  await settle(desk);
  assert.match(await desk.innerText('#tmMoves'), /No move under way[\s\S]*Earlier \(1\)/);
  await act(desk, 'tmTab', { t: 'people' });
});
await step('removing a coach says what it does, and their clients leave the list', async () => {
  await desk.locator('#tmCoaches .tm-m', { hasText: 'Liam' }).locator('[data-act="tmRemoveAsk"]').click();
  assert.match(await desk.innerText('.sheet'), /Liam keeps every client/);
  await desk.click('[data-act="tmRemove"]');
  await desk.waitForFunction(() => !document.querySelector('.sheet'));
  await settle(desk);
  await act(desk, 'tmTab', { t: 'clients' });
  assert.equal(await desk.locator('.tm-tab tbody tr').count(), 2);
  assert.doesNotMatch(await desk.innerText('#tmList'), /Ciara Walsh/);
});
await step('no errors on the computer', async () => assert.deepEqual(desk.qaErrors, []));

const coach = await coachPage(br, s.url, { width: 1280, init: stand });
await step('a coach joins with a code, reads what it means first, and can leave', async () => {
  await act(coach, 'tab', { tab: 'team' });
  await coach.waitForSelector('#tmJoinCard');
  await coach.click('[data-act="tmJoin"]');
  await coach.fill('#tjCode', 'WRONGONE');
  await coach.waitForFunction(() => /not right/.test(document.querySelector('#tjBody').innerText));
  await coach.fill('#tjCode', 'JOINTEAM');
  await coach.waitForSelector('#tjPts');
  assert.match(await coach.innerText('#tjBody'), /Cillian has invited you to join McCahey Coaching/);
  assert.match(
    await coach.innerText('#tjPts'),
    /Your clients stay yours[\s\S]*only after that client switches it on themselves/,
  );
  await coach.fill('#tjName', 'Johnny M');
  await coach.click('#tjGo');
  await coach.waitForSelector('#tmMine');
  assert.match(await coach.innerText('#tmMineN'), /1 of your 4 clients has switched on sharing with Cillian/);
  // their own figures, and nobody else's
  await coach.waitForSelector('#tmFigCard .tm-ftab tbody tr');
  assert.equal(await coach.locator('#tmFigCard .tm-ftab tbody tr').count(), 1);
  assert.match(await coach.innerText('#tmFigCard'), /Your figures[\s\S]*Under 5 clients/);
  assert.equal(await coach.locator('#tmMoves [data-act="tmMoveNew"]').count(), 1);
  // a coach in a team has no list of anyone else's clients
  assert.equal(await coach.locator('#tmList, .tm-tab, #tmCoaches').count(), 0);
  await shot(coach, 'team-coach-1280');
  await coach.click('[data-act="tmLeaveAsk"]');
  assert.match(await coach.innerText('.sheet'), /Cillian stops seeing your clients at once/);
  await coach.click('[data-act="tmLeave"]');
  await coach.waitForSelector('#tmMake');
  assert.deepEqual(coach.qaErrors, []);
});

for (const [w, theme] of [
  [390, 'light'],
  [320, 'dark'],
]) {
  const ph = await coachPage(br, s.url, { width: w, height: 760, theme, init: stand });
  await step(
    `on a phone at ${w} Team is a tile under More, the list is rows, and nothing runs off the screen`,
    async () => {
      // on a phone Team is a tile under More, beside Business
      await act(ph, 'tab', { tab: 'more' });
      assert.equal(await ph.locator('#dhShort [data-tab="team"]').count(), 1);
      await makeTeam(ph);
      assert.equal(await ph.locator('#tmRows .crow').count(), 3);
      assert.equal(await wide(ph), 0);
      await shot(ph, `team-owner-${w}-${theme}`);
      await ph.locator('#tmRows .crow', { hasText: 'Aoife Byrne' }).click();
      await ph.waitForSelector('#tmCks');
      assert.equal(await wide(ph), 0);
      await shot(ph, `team-client-${w}-${theme}`);
      await ph.fill('#tmT', 'Well done this week.');
      await ph.click('[data-act="tmSend"]');
      await ph.waitForFunction(() => /Well done this week/.test(document.querySelector('#tmBody').innerText));
      assert.deepEqual(ph.qaErrors, []);
    },
  );
  await ph.context().close();
}

await br.close();
s.stop();
for (const r of results) console.log(r.join(' '));
const bad = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
