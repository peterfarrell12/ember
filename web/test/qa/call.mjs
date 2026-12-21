// Ember Call on two throwaway accounts, on a LOCAL Supabase only (never the live app): a coach and their client
// with a call booked now. Both open it from where they really would (the coach from the times they put up, the
// client from their Coach space), the two browsers connect through the real database (ember_call_* functions),
// both say yes, the coach ends it, and the words come back. The server function is answered here, because the
// local stack does not serve functions: it stands in for Deepgram with fixed words, as it would answer. The coach
// keeps the words; they are on the client's Notes tab for the coach and in the client's Coach space, where the
// client removes them. Both accounts are deleted.
//   cd supabase && npm run start && cd ../web && node test/qa/call.mjs [--no-build] [--port 8795] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { act, settle } from './boot.mjs';
import { local, until, closeSheets } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8795), build: !process.argv.includes('--no-build') });
const { admin, APP } = L;
const stamp = Date.now();
const who = {
  coach: { tag: 'coach', email: `qa-ccoach-${stamp}@example.test`, name: 'Johnny' },
  client: { tag: 'client', email: `qa-cclient-${stamp}@example.test`, name: 'Bee Walsh' },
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
          path: path.join(out, `shots/call-fail-${steps.length}-${pg.qaWho}.jpg`),
          type: 'jpeg',
          quality: 60,
        })
        .catch(() => {});
  }
};
const shot = (pg, name) => pg.screenshot({ path: path.join(out, `shots/call.${name}.jpg`), type: 'jpeg', quality: 80 });
const sql = q =>
  execFileSync(
    'psql',
    [process.env.EMBER_DB || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-qtAc', q],
    {
      encoding: 'utf8',
    },
  ).trim();

/* the call function: the addresses, whether the words are open, and the words, as it would answer */
const sent = [];
const callFn = ctx =>
  ctx.route('**/functions/v1/call', async route => {
    const rq = route.request();
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Content-Type': 'application/json',
    };
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors, body: 'ok' });
    const type = rq.headers()['content-type'] || '';
    if (/multipart/.test(type)) {
      const body = rq.postDataBuffer() || Buffer.alloc(0);
      sent.push({ bytes: body.length, auth: !!rq.headers().authorization });
      return route.fulfill({
        status: 200,
        headers: cors,
        body: JSON.stringify({
          segs: [
            { who: 'a', at: 1000, u: [{ start: 0.4, transcript: 'Hi Bee, how did the week go?' }] },
            { who: 'b', at: 1000, u: [{ start: 2.5, transcript: 'Better, I slept more and trained three times.' }] },
          ],
        }),
      });
    }
    const b = JSON.parse(rq.postData() || '{}');
    return route.fulfill({
      status: 200,
      headers: cors,
      body: JSON.stringify(b.ask === 'state' ? { words: true, turn: false } : { ice: [] }),
    });
  });

let link = null,
  slot = '';
try {
  for (const p of Object.values(who)) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error) throw error;
    p.id = data.user.id;
  }
  const a = await L.signIn(who.coach, { width: 1280, height: 860 });
  const b = await L.signIn(who.client);
  pages = [a, b];
  await callFn(a.context());
  await callFn(b.context());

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
    await b.fill('#cjName', who.client.name);
    await b.click('#cjGo');
    await b.click('[data-act="cgJoinNone"]');
    await b.waitForFunction(() => !document.querySelector('#cjBody'), null, { timeout: 20000 });
    await settle(b, 800);
    if (await b.locator('#tgBody').count()) await L.targets(b);
    await closeSheets(b);
    await until('the link on the server', async () => {
      const { data } = await admin.from('coach_links').select('*').eq('coach_id', who.coach.id);
      link = (data || []).find(l => l.client_id === who.client.id && l.status === 'active');
      return !!link;
    });
  });

  await step('a call booked for five minutes from now', async () => {
    slot = sql(
      `insert into public.coach_slots (coach_id, starts_at, mins, label, link_id, booked_at) values ('${who.coach.id}', date_trunc('minute', now()) + interval '5 minutes', 30, 'Check-in call', '${link.id}', now()) returning id`,
    );
    assert.match(slot, /^[0-9a-f-]{36}$/);
  });

  await step('the coach starts it from the times they put up', async () => {
    await L.fresh(a, true);
    await act(a, 'coSlots');
    await a.waitForSelector(`[data-act="callStart"][data-id="${slot}"]`, { timeout: 20000 });
    await shot(a, 'coach-slots');
    await a.click(`[data-act="callStart"][data-id="${slot}"]`);
    await a.waitForSelector('#callLayer #callJoin', { timeout: 20000 });
    assert.match(await a.innerText('#callPre'), /Your call with Bee/);
    await a.click('#callJoin');
    await a.waitForSelector('#callStage');
  });

  await step('the client joins from their Coach space, and the two are joined', async () => {
    await b.goto(APP + '#today');
    await L.fresh(b, false);
    await b.click('.tabs [data-tab="hub"]');
    await b.waitForSelector(`#cgSlots [data-act="callStart"][data-id="${slot}"]`, { timeout: 20000 });
    await shot(b, 'client-slot');
    await b.click(`#cgSlots [data-act="callStart"][data-id="${slot}"]`);
    await b.waitForSelector('#callLayer #callJoin', { timeout: 20000 });
    assert.match(await b.innerText('#callPre'), /Your call with Johnny/);
    await b.click('#callJoin');
    await a.waitForSelector('#callStage.on', { timeout: 30000 });
    await b.waitForSelector('#callStage.on', { timeout: 30000 });
    await shot(b, 'client-in');
  });

  await step('the two yeses are kept by the database, one at a time', async () => {
    await a.click('#callWords');
    await a.click('#callRecYes');
    await until(
      'the coach’s yes',
      async () =>
        sql(`select rec_h is not null and rec_g is null from public.ember_calls where slot_id = '${slot}'`) === 't',
    );
    await b.click('#callWords');
    await b.waitForFunction(() => /agreed/.test(document.querySelector('#callRecLine')?.textContent || ''), null, {
      timeout: 10000,
    });
    await b.click('#callRecYes');
    await a.waitForSelector('#callRecPill', { timeout: 10000 });
    await b.waitForSelector('#callRecPill', { timeout: 10000 });
    await a.waitForTimeout(3000);
  });

  await step('the coach ends it: the client is told, the sound goes signed in, and the words come back', async () => {
    await a.click('#callLeave');
    await b.waitForSelector('#callEnd', { timeout: 15000 });
    await a.waitForSelector('#callWordsText', { timeout: 20000 });
    assert.equal(sent.length, 1);
    assert.ok(sent[0].bytes > 1000 && sent[0].auth, JSON.stringify(sent));
    assert.match(await a.innerText('#callWordsText'), /You Hi Bee/);
    assert.equal(sql(`select ended_at is not null from public.ember_calls where slot_id = '${slot}'`), 't');
    await shot(a, 'coach-words');
  });

  await step('kept with a tick, the words are one row of the coach’s', async () => {
    await a.check('#callKeep');
    await a.click('#callDone');
    await a.waitForSelector('#callLayer', { state: 'detached' });
    await until(
      'the kept words',
      async () => +sql(`select count(*) from public.ember_call_words where ws = '${who.coach.id}'`) === 1,
    );
    assert.match(sql(`select words from public.ember_call_words where ws = '${who.coach.id}'`), /\[0:00\] You: Hi Bee/);
    assert.equal(
      +sql(
        `select count(*) from public.ember_call_signals s join public.ember_calls c on c.id = s.room where c.slot_id = '${slot}'`,
      ) > 0,
      true,
    );
  });

  await step('the client sees them in their Coach space and removes them', async () => {
    await closeSheets(b);
    await b.goto(APP + '#today');
    await L.fresh(b, false);
    await b.click('.tabs [data-tab="hub"]');
    await b.waitForSelector('#callW-memine details', { timeout: 20000 });
    await b.click('#callW-memine summary');
    assert.match(await b.innerText('#callW-memine'), /Hi Bee/);
    await shot(b, 'client-kept');
    await b.click('#callW-memine [data-act="callWordsDrop"]');
    await b.click('#callWordsDropGo');
    await until(
      'the words gone',
      async () => +sql(`select count(*) from public.ember_call_words where ws = '${who.coach.id}'`) === 0,
    );
  });

  await step('nothing went wrong on either side', async () => {
    for (const pg of pages) assert.deepEqual(pg.qaErrors, [], pg.qaWho);
  });
} finally {
  for (const p of Object.values(who)) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  await L.stop();
}
fs.writeFileSync(path.join(out, 'call.json'), JSON.stringify(steps, null, 1));
const bad = steps.filter(s => !s.ok).length;
console.log(`\n${steps.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
