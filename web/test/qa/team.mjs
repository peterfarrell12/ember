// A coaching team on three throwaway accounts, on a LOCAL Supabase only (never the live app): an owner, a coach
// in their team and that coach's client. The coach invites the client; the owner makes a team and invites the
// coach; the owner sees nobody until the client switches it on in their own app; then the owner sees what the
// client shares, writes into the conversation, and both the client and the coach read it under the owner's
// name; the client switches it off and is gone from the owner's list. All three accounts are deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/team.mjs [--no-build] [--port 8796] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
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
