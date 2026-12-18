// A coaching team on three throwaway accounts, on a LOCAL Supabase only (never the live app): an owner, a coach
// in their team and that coach's client. The coach invites the client; the owner makes a team and invites the
// coach; the owner sees nobody until the client switches it on in their own app; then the owner sees what the
// client shares, writes into the conversation, and both the client and the coach read it under the owner's
// name; the owner sets the coach's room and marks them away, covering the client; the coach marks themselves
// away with a note the client receives on the first day; the owner looks at the coach's reply to a check-in and
// the coach reads the note; the activity names no client; the client switches it off and is gone from the
// owner's list. All three accounts are deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/team.mjs [--no-build] [--port 8796] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { act, settle } from './boot.mjs';
import { local, until, closeSheets, celebrations } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8796), build: !process.argv.includes('--no-build') });
const { admin, APP } = L;
const stamp = Date.now();
const who = {
  owner: { tag: 'owner', email: `qa-owner-${stamp}@example.test`, name: 'Cillian' },
  coach: { tag: 'coach', email: `qa-tcoach-${stamp}@example.test`, name: 'Johnny' },
  client: { tag: 'client', email: `qa-tclient-${stamp}@example.test`, name: 'Bee Walsh' },
};
const steps = [];
let pages = [];
const step = async (name, run) => {
  const t0 = Date.now();
  try {
    await run();
    steps.push({ ok: true, name });
    console.log('ok  ', name, `(${Math.round((Date.now() - t0) / 1000)}s)`);
  } catch (e) {
    const msg = String((e && e.message) || e)
      .split('\n')
      .slice(0, 4)
      .join(' | ');
    steps.push({ ok: false, name, error: msg });
    console.log('FAIL', name, '\n     ', msg);
    for (const pg of pages)
      await pg
        .screenshot({
          path: path.join(out, `shots/team-fail-${steps.length}-${pg.qaWho}.jpg`),
          type: 'jpeg',
          quality: 60,
        })
        .catch(() => {});
    for (const pg of pages) await closeSheets(pg).catch(() => {});
  }
};
const shot = (pg, name) =>
  pg.screenshot({ path: path.join(out, `shots/team.${name}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
const teamPage = async pg => {
  await L.fresh(pg, true);
  await act(pg, 'tab', { tab: 'team' });
  await pg.waitForSelector('#tmMake, #tmCoaches, #tmMine', { timeout: 20000 });
  await settle(pg, 400);
};
const home = async pg => {
  await pg.goto(APP + '#today');
  await L.fresh(pg, false);
  await act(pg, 'tab', { tab: 'today' }).catch(() => {});
  await settle(pg, 1500);
  await celebrations(pg);
};
let link = null,
  code = '';

try {
  for (const p of Object.values(who)) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error) throw error;
    p.id = data.user.id;
  }
  const o = await L.signIn(who.owner, { width: 1440, height: 900 });
  const a = await L.signIn(who.coach, { width: 1280, height: 860 });
  const b = await L.signIn(who.client);
  pages = [o, a, b];

  await step('the coach invites the client, who shares every area and accepts', async () => {
    await L.coachView(a);
    await act(a, 'cgInvite');
    await a.waitForSelector('#ciFirst', { timeout: 15000 });
    if (await a.locator('#ciMe').isHidden()) await act(a, 'cgInviteName');
    await a.fill('#ciMe', who.coach.name);
    await a.fill('#ciFirst', who.client.name);
    await a.click('#ciGo');
    await a.waitForSelector('#ciOut .sq-code', { timeout: 15000 });
    const cc = (await a.innerText('#ciOut .sq-code')).trim();
    await closeSheets(a);
    await b.goto(APP + '#coach=' + cc.toLowerCase());
    await b.waitForSelector('#cjBody', { timeout: 30000 });
    for (let i = 0; i < 12; i++) {
      const off = b.locator('#cjBody [data-act="cgShare"][aria-pressed="false"]');
      if (!(await off.count())) break;
      await off.first().click();
      await settle(b, 200);
    }
    await b.fill('#cjName', who.client.name);
    await b.click('#cjGo');
    await b.waitForFunction(() => !document.querySelector('#cjBody'), null, { timeout: 20000 });
    await settle(b, 800);
    if (await b.locator('#tgBody').count()) await L.targets(b);
    await L.saved(b);
    await closeSheets(b);
    await until('the link on the server', async () => {
      const { data } = await admin.from('coach_links').select('*').eq('coach_id', who.coach.id);
      link = (data || []).find(l => l.client_id === who.client.id && l.status === 'active');
      return !!link;
    });
    await until("the client's shared copy on the server", async () => {
      const { data } = await admin.from('coach_status').select('link_id').eq('link_id', link.id);
      return !!(data && data.length);
    });
    // with no team, the client is asked nothing about one
    await home(b);
    assert.equal(await b.locator('#tmAsk').count(), 0);
  });

  await step('the owner makes a team and invites the coach, who reads what it means and joins', async () => {
    await L.coachView(o);
    await teamPage(o);
    await o.fill('#tmName', 'McCahey Coaching');
    await o.fill('#tmMe', who.owner.name);
    await o.click('[data-act="tmMake"]');
    await o.waitForSelector('#tmCoaches', { timeout: 15000 });
    await act(o, 'tmInvite');
    await o.fill('#tmInvN', who.coach.name);
    await o.click('[data-act="tmInviteGo"]');
    await o.waitForSelector('#tmInvText', { timeout: 15000 });
    code = /#team=([A-Z0-9]{8})/.exec(await o.inputValue('#tmInvText'))[1];
    await closeSheets(o);
    await a.goto(APP + '#team=' + code);
    await a.waitForSelector('#tjPts', { timeout: 30000 });
    assert.match(await a.innerText('#tjBody'), /Cillian has invited you to join McCahey Coaching/);
    await shot(a, 'coach-join');
    await a.fill('#tjName', who.coach.name);
    await a.click('#tjGo');
    await a.waitForSelector('#tmMine', { timeout: 20000 });
    assert.match(await a.innerText('#tmMineN'), /0 of your 1 client have switched on sharing with Cillian/);
  });

  await step('before the client agrees the owner is told a number and sees nobody', async () => {
    await teamPage(o);
    assert.match(await o.innerText('#tmFigs'), /1\s*Coach\b[\s\S]*1\s*Client in the team[\s\S]*0\s*You can see/);
    assert.equal(await o.locator('#tmList').count(), 0);
    assert.doesNotMatch(await o.innerText('#tmPage'), /Bee/);
  });

  await step('the client is asked once on Today, reads it, and switches it on', async () => {
    await home(b);
    await b.waitForSelector('#tmAsk', { timeout: 20000 });
    assert.match(await b.innerText('#tmAsk'), /Johnny coaches as part of McCahey Coaching/);
    await shot(b, 'client-asked');
    await b.click('#tmAsk [data-act="tmConsent"]');
    await b.waitForSelector('#tmOkRow');
    assert.equal(await b.getAttribute('#tmOkRow', 'aria-pressed'), 'false'); // nothing is switched on for them
    assert.match(await b.innerText('#tmConsent'), /Never your progress photos, and never your cycle/);
    await shot(b, 'client-consent');
    await b.click('#tmOkRow');
    await until('the agreement on the server', async () => {
      const { data } = await admin.from('coach_links').select('team_ok').eq('id', link.id);
      return !!(data && data[0] && data[0].team_ok);
    });
    await b.click('[data-act="tmConsentDone"]');
    await settle(b, 500);
    assert.equal(await b.locator('#tmAsk').count(), 0);
    // and it is a row of its own under Your coach
    await act(b, 'myCoach');
    await b.waitForSelector('#tmShareRow');
    assert.equal(await b.getAttribute('#tmShareRow', 'aria-pressed'), 'true');
    await shot(b, 'client-your-coach');
    await closeSheets(b);
  });

  await step('the owner now has the client under their coach, opens them and writes to them', async () => {
    await teamPage(o);
    await act(o, 'tmTab', { t: 'clients' });
    await o.waitForSelector('.tm-tab tbody tr', { timeout: 20000 });
    assert.match(await o.innerText('.tm-tab tbody'), /Bee Walsh\s+Johnny/);
    await shot(o, 'owner-list');
    await o.click('.tm-tab tbody tr');
    await o.waitForSelector('#tmCks', { timeout: 20000 });
    assert.match(await o.innerText('#tmNote'), /what Bee shares with Johnny: food, training, weight and recovery/);
    await o.fill('#tmT', 'Welcome to the team, Bee.');
    await o.click('[data-act="tmSend"]');
    await o.waitForFunction(() => /Welcome to the team/.test(document.querySelector('#tmBody').innerText));
    await shot(o, 'owner-client');
    // the owner's own clients list and desk do not gain a client
    await act(o, 'tab', { tab: 'clients' });
    await settle(o, 500);
    assert.equal(await o.locator('[data-act="coClient"][data-id^="u:"]').count(), 0);
  });

  await step("the client and the coach both read it, under the owner's name", async () => {
    await home(b);
    await act(b, 'chat');
    await b.waitForSelector('#chBody .bub', { timeout: 20000 });
    await until('the message in the client’s conversation', async () =>
      /Welcome to the team/.test(await b.innerText('#chBody')),
    );
    assert.match(await b.innerText('#chBody'), /Cillian · runs the team\s*Welcome to the team, Bee\./);
    await shot(b, 'client-chat');
    await closeSheets(b);
    await L.fresh(a, true);
    await act(a, 'tab', { tab: 'clients' });
    await a.waitForSelector('[data-act="coClient"][data-id^="u:"]', { timeout: 20000 });
    await act(a, 'chat', { id: await a.getAttribute('[data-act="coClient"][data-id^="u:"]', 'data-id') });
    await a.waitForSelector('#chBody .bub', { timeout: 20000 });
    assert.match(await a.innerText('#chBody'), /Cillian · runs the team\s*Welcome to the team, Bee\./);
    assert.equal(await a.locator('#chBody .bub.me').count(), 0); // it is not shown as the coach's own
    await shot(a, 'coach-chat');
    await closeSheets(a);
  });

  /* running the team (08vw-teamrun.js) */
  const sql = q =>
    execFileSync(
      'psql',
      [process.env.EMBER_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qtAc', q],
      {
        encoding: 'utf8',
      },
    ).trim();
  const manage = async (pg, k) => {
    await act(pg, 'tmTab', { t: 'people' });
    await pg.locator('#tmCoaches .tm-m', { hasText: who.coach.name }).locator('[data-act="tmMan"]').click();
    await pg.click(`#tmManB [data-k="${k}"]`);
  };
  await step('the owner sets the coach’s room and marks them away, and covers the client who agreed', async () => {
    await teamPage(o);
    await manage(o, 'tmRoom');
    await o.fill('#tmRoomN', '1');
    await o.click('[data-act="tmRoomGo"]:not([data-clear])');
    await o.waitForFunction(() => /Johnny is full: 1 of 1/.test(document.body.innerText), null, { timeout: 20000 });
    await manage(o, 'tmAway');
    assert.match(await o.innerText('#tmAwayB'), /\(1 of 1\)/);
    await o.click('[data-act="tmAwayGo"]:not([data-clear])');
    await o.waitForFunction(() => /You cover 1 client who agreed/.test(document.body.innerText), null, {
      timeout: 20000,
    });
    await shot(o, 'owner-away');
    await o.locator('#tmNeeds .tm-need', { hasText: 'You cover' }).click();
    await o.waitForSelector('#tmList', { timeout: 20000 });
    assert.match(await o.innerText('#tmList'), /Bee Walsh/);
    const { data } = await admin
      .from('coach_team_members')
      .select('cap, away_from, away_tell')
      .eq('coach_id', who.coach.id);
    assert.equal(data[0].cap, 1);
    assert.ok(data[0].away_from);
    assert.equal(data[0].away_tell, false); // only the coach tells their own clients
    await manage(o, 'tmAway');
    await o.click('[data-act="tmAwayGo"][data-clear]');
    await o.waitForFunction(() => !/You cover/.test(document.body.innerText), null, { timeout: 20000 });
  });

  await step('the coach marks themselves away with a note, and the client gets it on the first day', async () => {
    await teamPage(a);
    assert.match(await a.innerText('#tmRoomMine'), /1 of 1 · full/);
    await a.click('#tmAwayMine [data-act="tmAway"]');
    await a.click('#tmAwTell');
    await a.fill('#tmAwN', 'Off for a few days, back on Monday. Keep logging.');
    await a.click('[data-act="tmAwayGo"]:not([data-clear])');
    await a.waitForFunction(() => /Your clients get your note/.test(document.body.innerText), null, { timeout: 20000 });
    await shot(a, 'coach-away');
    assert.equal(sql('select public.coach_team_away_tick()'), '1');
    assert.equal(sql('select public.coach_team_away_tick()'), '0'); // once
    await home(b);
    await b.waitForSelector('#tmAwayC', { timeout: 20000 });
    assert.match(await b.innerText('#tmAwayC'), /Johnny is away until[\s\S]*Cillian is looking after things/);
    await shot(b, 'client-away');
    await act(b, 'chat');
    await until('the note in the conversation', async () => /back on Monday/.test(await b.innerText('#chBody')));
    await closeSheets(b);
    await teamPage(a);
    await a.click('#tmAwayMine [data-act="tmAway"]');
    await a.click('[data-act="tmAwayGo"][data-clear]');
    await a.waitForFunction(() => /Mark away/.test(document.querySelector('#tmAwayMine').innerText), null, {
      timeout: 20000,
    });
  });

  await step('the owner looks at a check-in reply, and the coach reads the note', async () => {
    sql(
      `insert into public.coach_checkins (link_id, week, kind, answers, feedback, created_at, feedback_at) values ('${link.id}', current_date - 6, 'checkin', '[{"q":"How was the week?","a":"Tired but I trained three times."}]', 'Good work, sleep is the next thing to look at.', now() - interval '2 days', now() - interval '1 day')`,
    );
    await teamPage(o);
    await act(o, 'tmTab', { t: 'spots' });
    await o.waitForSelector('#tmSpots .tm-spk', { timeout: 20000 });
    assert.match(await o.innerText('#tmSpots'), /Bee Walsh[\s\S]*Tired but I trained[\s\S]*sleep is the next thing/);
    await shot(o, 'owner-spots');
    await o.click('#tmSpots [data-act="tmSpotWord"]');
    await o.fill('#tmSpN', 'Give her one thing to try for sleep this week.');
    await o.click('#tmSpots [data-act="tmSpotGo"]');
    await o.waitForFunction(() => /1 of 5 this week/.test(document.querySelector('#tmSpotLine').innerText), null, {
      timeout: 20000,
    });
    await teamPage(a);
    await a.waitForSelector('#tmNotes', { timeout: 20000 });
    assert.match(await a.innerText('#tmNotes'), /Worth a word[\s\S]*Bee Walsh[\s\S]*one thing to try for sleep/);
    await shot(a, 'coach-notes');
  });

  await step('the activity says what happened and names no client', async () => {
    await teamPage(o);
    await act(o, 'tmTab', { t: 'activity' });
    await o.waitForSelector('#tmAct .tm-acts li', { timeout: 20000 });
    const t = await o.innerText('#tmAct');
    for (const re of [
      /Johnny joined the team/,
      /set Johnny’s room to 1 client/,
      /Johnny is away/,
      /Johnny’s check-in replies: worth a word/,
    ])
      assert.match(t, re);
    assert.doesNotMatch(t, /Bee/);
    await shot(o, 'owner-activity');
    await act(o, 'tmTab', { t: 'people' });
  });

  await step('the client switches it off, and is gone from the owner at once', async () => {
    await act(b, 'myCoach');
    await b.waitForSelector('#tmShareRow');
    await b.click('#tmShareRow');
    await b.waitForSelector('#tmOkRow');
    await b.click('#tmOkRow');
    await until('the agreement taken back on the server', async () => {
      const { data } = await admin.from('coach_links').select('team_ok').eq('id', link.id);
      return !!(data && data[0] && !data[0].team_ok);
    });
    await closeSheets(b);
    await teamPage(o);
    assert.equal(await o.locator('#tmList').count(), 0);
    assert.doesNotMatch(await o.innerText('#tmPage'), /Bee/);
  });

  await step('the figures count the coach, and the coach sees only their own', async () => {
    await teamPage(o);
    await act(o, 'tmTab', { t: 'figures' });
    await o.waitForSelector('.tm-ftab tbody tr', { timeout: 20000 });
    assert.match(await o.innerText('#tmFigCard'), /Cillian\s*You[\s\S]*Johnny\s*1\b[\s\S]*Under 5 clients/);
    await shot(o, 'owner-figures');
    await teamPage(a);
    await a.waitForSelector('#tmFigCard .tm-ftab tbody tr', { timeout: 20000 });
    assert.equal(await a.locator('#tmFigCard .tm-ftab tbody tr').count(), 1);
    assert.doesNotMatch(await a.innerText('#tmFigCard'), /Cillian/);
  });

  await step('the coach asks to move the client to the owner, who takes them on, and the client agrees', async () => {
    await act(a, 'tmMoveNew');
    await a.waitForSelector('#tmMvC');
    assert.match(await a.innerText('#tmMvTo'), /Cillian/);
    await a.selectOption('#tmMvWhy', 'capacity');
    await a.fill('#tmMvNote', 'Training for a 10k in March.');
    await a.click('[data-act="tmMoveGo"]');
    await a.waitForSelector('#tmMoves .tm-mv', { timeout: 20000 });
    assert.match(await a.innerText('#tmMoves'), /Bee Walsh[\s\S]*Waiting for Cillian to take them on/);
    await shot(a, 'coach-move-asked');
    // the owner is the coach taking them on, so is told who it is
    await teamPage(o);
    await o.waitForSelector('#tmNeeds', { timeout: 20000 });
    assert.match(await o.innerText('#tmNeeds'), /Bee Walsh · asked to move to you by Johnny/);
    await act(o, 'tmTab', { t: 'moves' });
    await o.click('#tmMoves [data-act="tmMoveTake"]');
    await until('the move taken on, on the server', async () => {
      const { data } = await admin.from('coach_team_moves').select('state').eq('link_id', link.id);
      return !!(data && data[0] && data[0].state === 'taken');
    });
    await home(b);
    await b.waitForSelector('#tmMoveCard', { timeout: 20000 });
    assert.match(await b.innerText('#tmMoveCard'), /Move to Cillian\?[\s\S]*Johnny would like Cillian/);
    assert.equal(await b.getAttribute('#tmMvCk', 'aria-pressed'), 'false');
    await shot(b, 'client-move-card');
    await b.click('#tmMoveCard [data-act="tmMoveYes"]');
    let moved = null;
    await until('the new link on the server', async () => {
      const { data } = await admin
        .from('coach_links')
        .select('*')
        .eq('client_id', who.client.id)
        .eq('status', 'active');
      moved = (data || [])[0];
      return !!(moved && moved.coach_id === who.owner.id);
    });
    assert.equal(moved.moved_from, link.id);
    const { data: old } = await admin.from('coach_links').select('status, ended_by').eq('id', link.id);
    assert.deepEqual(old[0], { status: 'ended', ended_by: 'move' });
    // the old conversation stays with the old link
    const { data: m2 } = await admin.from('coach_messages').select('id').eq('link_id', moved.id);
    assert.equal((m2 || []).length, 0);
    await settle(b, 800);
    assert.equal(await b.locator('#tmMoveCard').count(), 0);
    await shot(b, 'client-moved');
  });

  await step('nothing went wrong on any of the three', async () => {
    for (const pg of pages) assert.deepEqual(pg.qaErrors, [], pg.qaWho);
  });
} finally {
  for (const p of Object.values(who)) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  await L.stop();
}
fs.writeFileSync(path.join(out, 'team.json'), JSON.stringify(steps, null, 1));
const bad = steps.filter(s => !s.ok).length;
console.log(`\n${steps.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
