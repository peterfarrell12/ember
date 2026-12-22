// A coach as their own client, on one throwaway account on a LOCAL Supabase only (never the live app): a new coach
// is shown no sample clients until they ask; the coach
// adds themselves from Add a client, is marked You in their lists, writes to themselves from each side of the one
// conversation and reads each message on the right side in both views, reads what the Your coach sheet says, and
// ends it without being told their coach ended it. The account is deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/own.mjs [--no-build] [--port 8795] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { local, until, closeSheets, celebrations, fillSure, text } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8795), build: !process.argv.includes('--no-build') });
const { admin } = L;
const me = { tag: 'coach', email: `qa-own-${Date.now()}@example.test`, name: 'Cillian McCahey' };
const steps = [];
let pg = null;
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
    if (pg)
      await pg
        .screenshot({ path: path.join(out, `shots/own-fail-${steps.length}.jpg`), type: 'jpeg', quality: 60 })
        .catch(() => {});
    if (pg) await closeSheets(pg).catch(() => {});
  }
};
const shot = name => pg.screenshot({ path: path.join(out, `shots/own.${name}.png`), type: 'png' }).catch(() => {});
const links = async () => (await admin.from('coach_links').select('*').eq('coach_id', me.id)).data || [];
const msgs = async id => (await admin.from('coach_messages').select('*').eq('link_id', id).order('id')).data || [];
const send = async (id, t) => {
  await fillSure(pg, '#chT', t);
  await pg.click('[data-act="chatGo"]');
  await until('"' + t + '" on the server', async () => (await msgs(id)).some(m => m.body === t));
  await settle(pg, 400);
};
const bub = t => `#chBody .bub:has-text("${t}") >> nth=0`;
const mine = async t => (await pg.getAttribute(bub(t), 'class')).split(/\s+/).includes('me');
const myView = async () => {
  await act(pg, 'modeGo', { m: 'me' });
  await settle(pg, 800);
  await celebrations(pg);
  await closeSheets(pg);
};
let link = null;

try {
  const { data, error } = await admin.auth.admin.createUser({ email: me.email, email_confirm: true });
  if (error) throw error;
  me.id = data.user.id;
  pg = await L.signIn(me, { width: 1280, height: 860 });

  await step(
    'a new coach is shown no sample clients until they ask, an empty Check-ins page says so plainly, and they go again',
    async () => {
      await L.coachView(pg);
      await act(pg, 'tab', { tab: 'dash' });
      await pg.waitForSelector('#cmEmpty [data-act="coDemoOn"]', { timeout: 15000 });
      assert.doesNotMatch(await text(pg, 'main'), /\bSample\b(?! clients)/, 'nothing marked Sample is on Command');
      await act(pg, 'tab', { tab: 'inbox' });
      await pg.waitForSelector('#ckqNone');
      await shot('checkins-none-1280');
      await pg.click('#ckqNone [data-act="coDemoOn"]');
      await pg.waitForSelector('.ckq-tabs');
      await act(pg, 'coDropSamples');
      await act(pg, 'tab', { tab: 'inbox' });
      await pg.waitForSelector('#ckqNone');
      await act(pg, 'tab', { tab: 'dash' });
    },
  );
  await step(
    'Add a client offers "Add yourself as a client"; the sheet says what it is; it is made in one step',
    async () => {
      await L.coachView(pg);
      await act(pg, 'cgInvite');
      await pg.waitForSelector('#ciSelf [data-act="cgSelf"]', { timeout: 15000 });
      assert.match(await text(pg, '#ciSelf'), /Add yourself as a client.*never counts toward your plan/);
      await shot('add-client-1280');
      await pg.click('#ciSelf [data-act="cgSelf"]');
      await pg.waitForSelector('#csfBody');
      assert.match(await text(pg, '#csfBody'), /See Ember as your clients do/);
      assert.match(await text(pg, '#csfBody'), /never count toward your plan/);
      await settle(pg, 500);
      await shot('sheet-1280');
      await pg.fill('#csfName', me.name);
      await pg.click('#csfGo');
      await until('the link on the server', async () => {
        link = (await links()).find(l => l.client_id === me.id && l.status === 'active');
        return !!link;
      });
      assert.equal(link.coach_id, link.client_id);
      assert.deepEqual(
        Object.keys(link.share)
          .filter(k => link.share[k])
          .sort(),
        ['food', 'recovery', 'training', 'weight'],
      );
      await pg.waitForFunction(() => !document.querySelector('#csfBody'), null, { timeout: 20000 });
    },
  );

  await step('the coach is in their own clients, marked You, and is offered no second go', async () => {
    await L.fresh(pg, true);
    await act(pg, 'tab', { tab: 'clients' });
    const row = `[data-act="coClient"][data-id="u:${me.id}"]`;
    await pg.waitForSelector(row, { timeout: 20000 });
    assert.equal(await pg.locator(row + ' [data-you]').count(), 1, 'marked You in the clients table');
    assert.match(await text(pg, row), /Cillian McCahey/);
    await shot('clients-1280');
    await act(pg, 'cgInvite');
    await pg.waitForSelector('#ciSelf');
    assert.match(await text(pg, '#ciSelf'), /You are your own client, marked You/);
    assert.equal(await pg.locator('#ciSelf [data-act="cgSelf"]').count(), 0);
    await closeSheets(pg);
    await act(pg, 'coClient', { id: 'u:' + me.id });
    await pg.waitForSelector('#ccBody, #cvBody, .ch-pills', { timeout: 15000 });
    await settle(pg, 600);
    assert.ok(await pg.locator('.ch-pills [data-you]').count(), "marked You in the client page's header");
    assert.equal(await pg.locator('#payClient').count(), 0, 'nobody is asked to pay themselves');
    await shot('client-page-1280');
  });

  await step(
    "the coach writes; in Me it is the coach who wrote it; the reply is the client's in both views",
    async () => {
      await act(pg, 'chat', { id: 'u:' + me.id });
      await pg.waitForSelector('#chT');
      await send(link.id, 'Welcome. This is what a client reads.');
      assert.equal(await mine('Welcome. This is what a client reads.'), true, "the coach's own in the coach view");
      assert.equal((await msgs(link.id))[0].side, 'coach');
      await closeSheets(pg);

      await pg.setViewportSize({ width: 390, height: 844 });
      await myView();
      await pg.click('.tabs [data-tab="hub"]');
      await pg.waitForSelector('#hubMsgs', { timeout: 15000 });
      assert.match(await text(pg, '#hubMsgs'), /Welcome\. This is what a client reads\./);
      await shot('hub-390');
      await pg.click('#hubMsgs');
      await pg.waitForSelector(bub('Welcome. This is what a client reads.'));
      assert.equal(await mine('Welcome. This is what a client reads.'), false, 'from the coach, in the Me view');
      await send(link.id, 'Thanks coach, got it.');
      assert.equal(await mine('Thanks coach, got it.'), true, "the client's own in the Me view");
      assert.equal((await msgs(link.id)).find(m => m.body === 'Thanks coach, got it.').side, 'client');
      await shot('chat-me-390');
      await closeSheets(pg);
    },
  );

  await step('Your coach says this coach is you, and how to end it', async () => {
    await act(pg, 'myCoach');
    await pg.waitForSelector('#cgEndNote');
    assert.match(await text(pg, '#cgEndNote'), /This coach is you, trying Ember as your own client/);
    assert.equal(await pg.locator('#cgEndNote [data-act="cgAskEnd"]').count(), 0);
    await shot('your-coach-390');
    await closeSheets(pg);
    await pg.emulateMedia({ colorScheme: 'dark' });
    await pg.setViewportSize({ width: 320, height: 700 });
    await act(pg, 'myCoach');
    await pg.waitForSelector('#cgEndNote');
    await shot('your-coach-320-dark');
    await closeSheets(pg);
    await pg.emulateMedia({ colorScheme: 'light' });
  });

  await step("back in the coach view the client's reply is the client's", async () => {
    await pg.setViewportSize({ width: 1280, height: 860 });
    await L.coachView(pg);
    await act(pg, 'chat', { id: 'u:' + me.id });
    await pg.waitForSelector(bub('Thanks coach, got it.'), { timeout: 15000 });
    assert.equal(await mine('Thanks coach, got it.'), false);
    assert.equal(await mine('Welcome. This is what a client reads.'), true);
    await shot('chat-coach-1280');
    await closeSheets(pg);
  });

  await step('the coach ends it: no former client, and their own view is not told a coach ended it', async () => {
    await act(pg, 'coClient', { id: 'u:' + me.id });
    await settle(pg, 600);
    await act(pg, 'coEndAsk');
    await pg.waitForSelector('#coEndBody');
    await pg.click('[data-act="coEndGo"]');
    await until('the link ended on the server', async () => (await links()).every(l => l.status === 'ended'));
    const former = (await admin.from('coach_former').select('id').eq('coach_id', me.id)).data || [];
    assert.equal(former.length, 0, 'a coach is not kept as their own former client');
    await settle(pg, 800);
    await closeSheets(pg);
    await L.fresh(pg, false);
    await myView();
    await act(pg, 'tab', { tab: 'today' }).catch(() => {});
    await settle(pg, 1500);
    assert.doesNotMatch(await pg.innerText('#main'), /coaching (with .* )?has ended/i);
    // and it is on offer again
    await L.coachView(pg);
    await act(pg, 'cgInvite');
    await pg.waitForSelector('#ciSelf [data-act="cgSelf"]', { timeout: 15000 });
    await closeSheets(pg);
  });

  assert.deepEqual(pg.qaErrors, [], 'errors on the page');
} finally {
  if (me.id) await admin.auth.admin.deleteUser(me.id).catch(() => {});
  await L.stop();
}
const bad = steps.filter(s => !s.ok);
console.log(bad.length ? `${bad.length} of ${steps.length} steps failed` : `all ${steps.length} steps passed`);
process.exit(bad.length ? 1 : 0);
