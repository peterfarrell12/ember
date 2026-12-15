// The Sales area on one throwaway coach account on a LOCAL Supabase only (never the live app): the enquiries a
// coach kept in their own record are carried into the database once, an application to their page arrives as a
// lead, someone is added by hand, moved through the pipeline with a reason, written about, given a follow-up and
// ticked, and all of it is still there after a reload. The accounts are deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/sales.mjs [--no-build] [--port 8796] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { local, until, closeSheets, text } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8796), build: !process.argv.includes('--no-build') });
const { admin } = L;
const stamp = Date.now();
const me = { tag: 'coach', email: `qa-sales-${stamp}@example.test`, name: 'Cillian McCahey' };
const them = { email: `qa-sales-app-${stamp}@example.test` };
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
        .screenshot({ path: path.join(out, `shots/sales-fail-${steps.length}.jpg`), type: 'jpeg', quality: 60 })
        .catch(() => {});
    if (pg) await closeSheets(pg).catch(() => {});
  }
};
const shot = name => pg.screenshot({ path: path.join(out, `shots/sales.${name}.png`), type: 'png' }).catch(() => {});
const rows = async (t, col = 'ws') => (await admin.from(t).select('*').eq(col, me.id)).data || [];
const leads = () => rows('coach_leads');
const lead = async first => (await leads()).find(l => l.first === first);
const sales = async v => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage', { timeout: 20000 });
  if (v) await act(pg, 'slView', { v });
  await settle(pg, 400);
};
const day = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);

try {
  for (const p of [me, them]) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error) throw error;
    p.id = data.user.id;
  }
  // what this coach kept in their own record before Sales: three enquiries on the old board
  const old = await admin.from('user_docs').upsert({
    user_id: me.id,
    kind: 'meta',
    id: 'coach',
    data: {
      leads: [
        {
          id: 'l1',
          n: 'Aoife Brennan',
          contact: 'aoife.qa@example.test',
          note: 'Wants to run a 10k',
          stage: 'new',
          at: day(-3),
          src: 'social',
        },
        { id: 'l2', n: 'Tom Gallagher', contact: '087 000 0106', note: '', stage: 'talk', follow: day(0), at: day(-9) },
        { id: 'l3', n: 'Emma Ryan', contact: '', note: 'Too dear for now', stage: 'lost', at: day(-20) },
      ],
    },
  });
  if (old.error) throw old.error;
  pg = await L.signIn(me, { width: 1280, height: 860 });

  await step('the enquiries a coach already kept are carried into the pipeline once, each where it stood', async () => {
    await L.coachView(pg);
    await sales('board');
    await until('three leads on the server', async () => (await leads()).length === 3);
    const a = await lead('Aoife'),
      t = await lead('Tom'),
      e = await lead('Emma');
    assert.equal(a.email, 'aoife.qa@example.test');
    assert.equal(a.kind, 'new');
    assert.equal(t.kind, 'working');
    assert.match(t.phone || '', /0106/);
    assert.equal(e.kind, 'lost');
    assert.equal(
      (await rows('coach_lead_tasks')).filter(x => x.lead_id === t.id && !x.done_at).length,
      1,
      'the day to get back is a follow-up',
    );
    await L.fresh(pg, true);
    await sales('board');
    await pg.waitForSelector('#slBoard .sl-c', { timeout: 20000 });
    assert.equal((await leads()).length, 3, 'opening it again adds nobody twice');
    // Lost is folded to a strip on a computer: two cards are in view, and Emma is there once it is opened
    assert.equal(await pg.locator('#slBoard .sl-c').count(), 2);
    await pg.click('#slBoard .sl-fold[data-k="lost"]');
    assert.equal(await pg.locator('#slBoard .sl-c').count(), 3);
    await pg.click('#slBoard .sl-col-f[data-k="lost"]');
    assert.match(await text(pg, '#slBoard'), /Aoife Brennan/);
    await shot('board-1280');
  });

  await step('Today leads with the new person and the follow-up that is due', async () => {
    await sales('today');
    await pg.waitForSelector('#slToday');
    const t = await text(pg, '#slToday');
    assert.match(t, /New: answer first[\s\S]*Aoife Brennan/);
    assert.match(t, /Follow-ups due[\s\S]*Tom Gallagher/);
    await shot('today-1280');
  });

  await step('an application to the coach’s page arrives as a lead by itself', async () => {
    const r = await admin
      .from('coach_applications')
      .insert({ coach_id: me.id, user_id: them.id, name: 'Niamh Kelly', note: 'Saw you at the gym.', src: 'gym' });
    if (r.error) throw r.error;
    await until('the lead on the server', async () => !!(await lead('Niamh')));
    const n = await lead('Niamh');
    assert.equal(n.kind, 'new');
    assert.equal(n.src, 'gym');
    await L.fresh(pg, true);
    await sales('list');
    await pg.waitForSelector('#slList');
    assert.match(await text(pg, '#slList'), /Niamh Kelly/);
  });

  await step('someone is added by hand, and the same email again is the same person', async () => {
    await pg.click('#slAddBtn');
    await pg.waitForSelector('#slFirst');
    await pg.fill('#slFirst', 'Darragh');
    await pg.fill('#slLast', 'Byrne');
    await pg.fill('#slEmail', 'darragh.qa@example.test');
    await pg.fill('#slVal', '1200');
    await pg.selectOption('#slSrc', 'ref');
    await pg.fill('#slNote', 'Asked about the 12 weeks.');
    await pg.click('#slAddGo');
    await pg.waitForSelector('#slOne', { timeout: 20000 });
    const d = await lead('Darragh');
    assert.equal(Number(d.value), 1200);
    assert.equal(d.src, 'ref');
    assert.match(await text(pg, '#slTl'), /Asked about the 12 weeks/);
    await act(pg, 'slHome');
    await pg.click('#slAddBtn');
    await pg.fill('#slFirst', 'Darragh');
    await pg.fill('#slEmail', 'Darragh.QA@example.test');
    await pg.click('#slAddGo');
    await pg.waitForSelector('#slOne', { timeout: 20000 });
    assert.equal((await leads()).filter(l => l.first === 'Darragh').length, 1);
  });

  await step('what was said, a pinned note, a follow-up set and ticked are all kept on the server', async () => {
    const d = await lead('Darragh');
    await pg.fill('#slText', 'Sent the outline. He will read it tonight.');
    await pg.click('#slLogGo');
    await pg.waitForFunction(() => /Sent the outline/.test(document.querySelector('#slTl').innerText));
    await act(pg, 'slCompTab', { k: 'note' });
    await pg.fill('#slText', 'Works nights.');
    await pg.click('#slLogGo');
    await pg.waitForFunction(() => /Works nights/.test(document.querySelector('#slTl').innerText));
    await pg.locator('#slTl .sl-ev', { hasText: 'Works nights' }).locator('[data-act="slPin"]').click();
    await until('the pin on the server', async () => (await lead('Darragh')).pin === 'Works nights.');
    await pg.click('#slNext [data-act="slTask"]');
    await pg.waitForSelector('#slTkWhat');
    await pg.fill('#slTkWhat', 'Ask what he thought');
    await pg.click('#slTkSave');
    await until('the task on the server', async () =>
      (await rows('coach_lead_tasks')).some(t => t.lead_id === d.id && t.what === 'Ask what he thought'),
    );
    await pg.waitForFunction(() => /Ask what he thought/.test(document.querySelector('#slNext').innerText));
    await pg.locator('#slNext .sl-task', { hasText: 'Ask what he thought' }).locator('[data-act="slTaskTick"]').click();
    await until('the task done on the server', async () =>
      (await rows('coach_lead_tasks')).some(t => t.what === 'Ask what he thought' && t.done_at),
    );
    const ev = (await rows('coach_lead_events')).filter(e => e.lead_id === d.id).map(e => e.kind);
    for (const k of ['created', 'talk', 'note']) assert.ok(ev.includes(k), k + ' is on the timeline');
    const now = await lead('Darragh');
    assert.ok(now.first_touch, 'the first answer is timed');
    await shot('lead-1280');
  });

  await step(
    'the pipeline moves him: Lost needs a reason, Won asks what it was worth and writes the sale',
    async () => {
      const d = await lead('Darragh');
      await act(pg, 'slHome');
      await sales('board');
      await act(pg, 'slMove', { id: d.id, to: 'lost' });
      await pg.waitForSelector('#slWhy');
      await pg.click('#slWhy [data-act="slWhyPick"]');
      await pg.click('#slLostGo');
      await until('lost on the server', async () => (await lead('Darragh')).kind === 'lost');
      assert.ok((await lead('Darragh')).lost_reason);
      await pg.click('.toast [data-act]');
      await until('back where he was', async () => (await lead('Darragh')).kind !== 'lost');
      await settle(pg, 500);
      await act(pg, 'slMove', { id: d.id, to: 'won' });
      await pg.waitForSelector('#slWonVal');
      await pg.fill('#slWonVal', '1500');
      await pg.click('[data-act="slWonGo"]');
      await until('won on the server', async () => (await lead('Darragh')).kind === 'won');
      const s = (await rows('coach_sales')).filter(x => x.lead_id === d.id);
      assert.equal(s.length, 1);
      assert.equal(Number(s[0].value), 1500);
    },
  );

  await step('invited from his page, the lead keeps the code, and joins the client when it is accepted', async () => {
    const d = await lead('Darragh');
    await act(pg, 'slOpen', { lead: d.id });
    await pg.waitForSelector('#slEnd [data-act="slInvite"]', { timeout: 20000 });
    await pg.click('#slEnd [data-act="slInvite"]');
    await pg.waitForSelector('#ciFirst');
    await until('his name is in the form', async () => (await pg.inputValue('#ciFirst')) === 'Darragh');
    assert.equal(await pg.inputValue('#ciMail'), 'darragh.qa@example.test');
    if (!(await pg.inputValue('#ciMe'))) await pg.fill('#ciMe', 'Cillian');
    await pg.click('#ciGo');
    await pg.waitForSelector('#ciOut .sq-code', { timeout: 20000 });
    const code = (await text(pg, '#ciOut .sq-code')).trim();
    await until('the lead has the code', async () => (await lead('Darragh')).invite_code === code);
    await closeSheets(pg);
    await until('his page says invited', async () => /Invited, not in yet/.test(await text(pg, '#slEnd')));
    // the person accepts: the database joins the lead to the client and keeps the one sale
    const up = await admin
      .from('coach_links')
      .update({ status: 'active', client_id: them.id, accepted_at: new Date().toISOString() })
      .eq('code', code)
      .select();
    if (up.error) throw up.error;
    await until('joined', async () => (await lead('Darragh')).link_id === up.data[0].id);
    assert.equal((await rows('coach_sales')).filter(x => x.lead_id === d.id).length, 1);
    await act(pg, 'slHome');
  });

  await step('a reload shows the same pipeline, and the list, on a phone too', async () => {
    await L.fresh(pg, true);
    await sales('board');
    await pg.waitForSelector('#slBoard .sl-c', { timeout: 20000 });
    assert.match(await text(pg, '#slBoard'), /Darragh Byrne/);
    await pg.setViewportSize({ width: 390, height: 844 });
    await L.fresh(pg, true);
    await sales('list');
    await pg.waitForSelector('#slList', { timeout: 20000 });
    assert.match(await text(pg, '#slList'), /Niamh Kelly/);
    const off = await pg.evaluate(
      () =>
        [...document.querySelectorAll('#slPage *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
          .length,
    );
    assert.equal(off, 0);
    await shot('list-390');
  });
} finally {
  for (const p of [me, them]) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  await L.stop();
}
const bad = steps.filter(s => !s.ok).length;
console.log(`\n${steps.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
