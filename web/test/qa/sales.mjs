// The Sales area on one throwaway coach account on a LOCAL Supabase only (never the live app): the enquiries a
// coach kept in their own record are carried into the database once, an application to their page arrives as a
// lead, someone is added by hand, moved through the pipeline with a reason, written about, given a follow-up and
// ticked, and all of it is still there after a reload; then calls: a call type and hours, a call booked for a
// lead, the lead's own pages (shut until both switches are on, a booking with no account, moved and cancelled from
// their own link, an enquiry) and a form sent to a lead and answered. The accounts are deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/sales.mjs [--no-build] [--port 8796] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { local, until, closeSheets, text } from './local.mjs';

// this pass walks the older Sales, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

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
// Ember's switch for the lead's pages is on since 20270217100000_sales_on.sql: the pass turns it off and
// on as it goes, so keep what the database had and put it back at the end.
const publicWas = ((await admin.from('ember_settings').select('value').eq('key', 'sales_public')).data || [])[0];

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
    await pg.click('#slQaFull');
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
    await pg.fill('#slQa', 'Darragh Darragh.QA@example.test');
    await pg.click('#slQaGo');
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

  /* ----- round 2: calls, the lead's own pages, a form for a lead ----- */
  const slug = 'qa-sales-' + String(stamp).slice(-8);
  const calls = () => rows('coach_calls');
  const settings = async () => ((await rows('coach_sales_settings'))[0] || {}).body || {};
  const publicSwitch = on => admin.from('ember_settings').upsert({ key: 'sales_public', value: on });
  const SITE = L.APP.replace(/index\.html$/, '');
  const visitor = async (url, width = 390) => {
    const ctx = await L.br.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
    const v = await ctx.newPage();
    v.outside = [];
    v.on('request', r => {
      const u = r.url();
      if (!u.startsWith(SITE) && !u.startsWith(L.env.API_URL) && !u.startsWith('data:')) v.outside.push(u);
    });
    await v.goto(SITE + url);
    await v.waitForSelector('#lead .ld-card', { timeout: 20000 });
    return v;
  };

  await step('call types and hours are set in one tap, and a call is booked for a lead from their page', async () => {
    await act(pg, 'slHome');
    await sales('calls');
    await pg.click('#slcStart');
    await until(
      'the call type on the server',
      async () => ((await settings()).calls || { types: [] }).types.length === 1,
    );
    const t = await lead('Tom');
    await act(pg, 'slLeadOpen', { id: t.id });
    await pg.click('#slcBookBtn');
    await pg.waitForSelector('#slcBkTimes .slc-time', { timeout: 20000 });
    await pg.click('#slcBkDays .slc-day:nth-child(2)');
    await pg.click('#slcBkTimes .slc-time:nth-child(2)');
    await pg.click('#slcBkGo');
    await until('the call on the server', async () => (await calls()).some(c => c.lead_id === t.id));
    assert.equal((await lead('Tom')).kind, 'booked', 'booking a call moves them to Call booked');
    await pg.waitForSelector('#slcWdT', { timeout: 20000 });
    assert.match(await pg.inputValue('#slcWdT'), /Tom/);
    await closeSheets(pg);
    await pg.waitForSelector('#slcLead .slc-r');
    await shot('lead-call-1280');
    await act(pg, 'slHome');
    await sales('calls');
    assert.match(await text(pg, '#slCalls'), /Tom Gallagher/);
    await shot('calls-1280');
  });

  await step('the lead’s pages stay shut until Ember opens them and the coach opens theirs', async () => {
    const r = await admin.from('coach_pages').upsert({ coach_id: me.id, slug, name: 'Cillian McCahey' });
    if (r.error) throw r.error;
    const shut = await publicSwitch(false);
    if (shut.error) throw shut.error;
    let v = await visitor(`lead.html?b=${slug}`);
    assert.match(await text(v, '#lead'), /not taking bookings here just now/);
    await v.context().close();
    const sw = await publicSwitch(true);
    if (sw.error) throw sw.error;
    v = await visitor(`lead.html?b=${slug}`);
    assert.match(await text(v, '#lead'), /not taking bookings here just now/, 'the coach’s own switch is still off');
    await v.context().close();
    await act(pg, 'slCallsEd', { tab: 'pages' });
    await pg.waitForSelector('#slcEd');
    assert.equal(await pg.locator('#slcNotLive').count(), 0, 'the coach is no longer told the pages are shut');
    await pg.click('#slcEd [data-p="pub.on"]');
    await pg.click('#slcEd [data-p="pub.form"]');
    await pg.click('#slcEdSave');
    await until('the coach’s switch on the server', async () => ((await settings()).pub || {}).on === true);
  });

  let callUrl = '';
  await step('a lead books a call with no account: details first, then a time, then the box they tick', async () => {
    const v = await visitor(`lead.html?b=${slug}&from=instagram`);
    assert.match(await text(v, '#lead'), /Cillian McCahey/);
    await v.click('#ldNext');
    assert.match(await text(v, '#ldErr'), /first name/);
    await v.fill('#ldFirst', 'Saoirse');
    await v.fill('#ldLast', 'Nolan');
    await v.fill('#ldEmail', 'saoirse.qa@example.test');
    await v.click('#ldNext');
    await v.waitForSelector('#ldTimes .ld-time', { timeout: 20000 });
    assert.equal(await v.isChecked('#ldAgree'), false, 'nothing is ticked for them');
    await v.click('#ldTimes .ld-time:nth-child(1)');
    await v.click('#ldBook');
    assert.match(await text(v, '#ldErr'), /Tick the box/);
    assert.equal((await leads()).filter(l => l.first === 'Saoirse').length, 0, 'nothing is kept before they agree');
    await v.check('#ldAgree');
    await v.click('#ldBook');
    await v.waitForSelector('#ldBooked', { timeout: 20000 });
    await v.screenshot({ path: path.join(out, 'shots/sales.lead-booked-390.png') });
    callUrl = (await text(v, '#ldKeep')).trim();
    assert.match(callUrl, /lead\.html\?c=[0-9a-f]{36}$/);
    const s = await lead('Saoirse');
    assert.equal(s.kind, 'booked');
    assert.equal(s.src, 'book');
    assert.equal(s.src_tag, 'instagram', 'the word on the link says where they came from');
    assert.ok(s.consent && Object.keys(s.consent).length, 'what they agreed to is written down, with when');
    const c = (await calls()).find(x => x.lead_id === s.id);
    assert.ok(c && c.key_hash && !callUrl.includes(c.key_hash), 'only a hash of their link is kept');
    assert.deepEqual(v.outside, [], 'the page loads nothing from any other site');
    await v.context().close();
  });

  await step('from their own link the lead moves the call, then cancels it, and the coach sees both', async () => {
    const s = await lead('Saoirse'),
      was = (await calls()).find(x => x.lead_id === s.id).starts_at;
    const ctx = await L.br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const v = await ctx.newPage();
    await v.goto(callUrl);
    await v.waitForSelector('#ldCall', { timeout: 20000 });
    await v.click('#ldMove');
    await v.waitForSelector('#ldTimes .ld-time', { timeout: 20000 });
    await v.click('#ldDays .ld-day:nth-child(2)');
    await v.click('#ldTimes .ld-time:nth-child(3)');
    await v.click('#ldMoveGo');
    await v.waitForSelector('#ldSaid', { timeout: 20000 });
    await until(
      'the new time on the server',
      async () => (await calls()).find(x => x.lead_id === s.id).starts_at !== was,
    );
    await v.click('#ldCancel');
    await v.click('#ldCancelGo');
    await v.waitForFunction(() => /was cancelled/.test(document.querySelector('#ldCall').innerText), null, {
      timeout: 20000,
    });
    const c = (await calls()).find(x => x.lead_id === s.id);
    assert.ok(c.cancelled_at);
    assert.equal(c.cancelled_by, 'lead');
    await ctx.close();
    await L.fresh(pg, true);
    await sales('calls');
    await pg.waitForSelector('#slCalls', { timeout: 20000 });
    assert.match(await text(pg, '#slCalls'), /Called off lately[\s\S]*Saoirse Nolan/);
    await act(pg, 'slLeadOpen', { id: s.id });
    await pg.waitForSelector('#slTl .sl-ev', { timeout: 20000 });
    const tl = await text(pg, '#slTl');
    assert.match(tl, /booked/i);
    assert.match(tl, /moved/i);
    assert.match(tl, /cancel|called off/i);
  });

  await step('someone not ready to book asks about coaching, and lands in the pipeline as new', async () => {
    const v = await visitor(`lead.html?e=${slug}`);
    await v.fill('#ldFirst', 'Padraig');
    await v.fill('#ldEmail', 'padraig.qa@example.test');
    await v.fill('#ldNote', 'Do you coach people who work shifts?');
    await v.check('#ldAgree');
    await v.click('#ldSend');
    await v.waitForSelector('#ldSent', { timeout: 20000 });
    const p = await lead('Padraig');
    assert.equal(p.kind, 'new');
    assert.match(p.last_line || '', /work shifts/);
    await v.context().close();
  });

  await step('a form is made, sent to a lead as their own link, answered once, and read on their page', async () => {
    await act(pg, 'slHome');
    await act(pg, 'slCallsEd', { tab: 'forms' });
    await pg.waitForSelector('#slcFormStarter');
    await pg.click('#slcFormStarter');
    await pg.click('#slcEdSave');
    await until('the form in the settings', async () => ((await settings()).forms || []).length === 1);
    const t = await lead('Tom');
    await act(pg, 'slLeadOpen', { id: t.id });
    await pg.waitForSelector('#slcFormBtn', { timeout: 20000 });
    await pg.click('#slcFormBtn');
    await pg.waitForSelector('#slcFmT', { timeout: 20000 });
    const url = (await pg.inputValue('#slcFmT')).match(/\S+lead\.html\?f=[0-9a-f]+/)[0];
    await closeSheets(pg);
    const ctx = await L.br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const v = await ctx.newPage();
    await v.goto(url);
    await v.waitForSelector('#ldSend', { timeout: 20000 });
    await v.check('#ldAgree');
    await v.click('#ldSend');
    assert.match(await text(v, '#ldErr'), /needs an answer/);
    await v.fill('#ldQ-goal', 'A first marathon in October.');
    await v.selectOption('#ldQ-place', 'Outdoors');
    await v.screenshot({ path: path.join(out, 'shots/sales.lead-form-390.png'), fullPage: true });
    await v.click('#ldSend');
    await v.waitForSelector('#ldSent', { timeout: 20000 });
    await v.reload();
    await v.waitForSelector('#lead .ld-card');
    assert.match(await text(v, '#lead'), /Already answered/);
    await ctx.close();
    const f = (await rows('coach_lead_forms')).find(x => x.lead_id === t.id);
    assert.ok(f.answered_at);
    assert.equal(f.answers.goal, 'A first marathon in October.');
    await L.fresh(pg, true);
    await sales();
    await act(pg, 'slLeadOpen', { id: t.id });
    await pg.waitForFunction(() => /Answered/.test((document.querySelector('#slcForms') || {}).innerText || ''), null, {
      timeout: 20000,
    });
    await pg.click('#slcForms .slc-form-b');
    await pg.waitForSelector('#slcFormView');
    assert.match(await text(pg, '#slcFormView'), /A first marathon in October/);
    await closeSheets(pg);
    await act(pg, 'slHome');
  });

  /* ----- round 3: the close, the cash and the hand-over ----- */
  await step(
    'a call that is over ends in a yes: notes, the sale, its plan and a deposit are all on the server',
    async () => {
      const t = await lead('Tom'),
        c = (await calls()).find(x => x.lead_id === t.id && !x.cancelled_at);
      assert.ok(c, 'Tom has a call');
      // its hour has gone by
      const moved = await admin
        .from('coach_calls')
        .update({ starts_at: new Date(Date.now() - 2 * 36e5).toISOString() })
        .eq('id', c.id);
      if (moved.error) throw moved.error;
      await act(pg, 'slHome');
      await act(pg, 'slCallOpen', { id: c.id });
      await pg.waitForSelector('#slxCall #slxNotes', { timeout: 20000 });
      await pg.fill('#slxNotes', 'Wants to be ready for a spring marathon.');
      await pg.click('#slxObj [data-k="price"]');
      await until('the notes on the server', async () => {
        const row = (await calls()).find(x => x.id === c.id);
        return row.body.notes === 'Wants to be ready for a spring marathon.' && row.body.obj[0] === 'price';
      });
      await shot('call-screen-1280');
      await pg.click('#slxRes [data-r="won"]');
      await pg.fill('#slxOfferName', 'Sixteen weeks to a marathon');
      await pg.fill('#slxVal', '1800');
      await pg.click('#slxEndGo');
      await pg.waitForSelector('#slxSaleB #slxGen', { timeout: 20000 });
      const row = (await calls()).find(x => x.id === c.id);
      assert.deepEqual([row.outcome, row.result], ['showed', 'won']);
      assert.equal((await lead('Tom')).kind, 'won');
      await pg.fill('#slxGen [data-k="dep"]', '300');
      await pg.selectOption('#slxGen [data-k="n"]', '3');
      await pg.click('#slxLay');
      await pg.waitForSelector('#slxParts .slx-part');
      await pg.click('#slxParts [data-ref="dep"] [data-act="slxPayNew"]');
      await pg.waitForSelector('#slxPayF');
      await pg.selectOption('#slxPayHow', 'bank');
      await pg.click('#slxPayGo');
      await pg.waitForSelector('#slxPays .slx-pay', { timeout: 20000 });
      const sale = (await rows('coach_sales')).find(x => x.lead_id === t.id && !x.void_at);
      assert.deepEqual(
        [Number(sale.value), sale.offer, sale.call_id, sale.body.plan.inst.length, Number(sale.body.plan.dep.amount)],
        [1800, 'Sixteen weeks to a marathon', c.id, 3, 300],
      );
      const pays = (await rows('coach_sale_payments')).filter(x => x.sale_id === sale.id);
      assert.deepEqual(
        pays.map(x => [Number(x.amount), x.ref, x.kind, x.src, x.how]),
        [[300, 'dep', 'sale', 'typed', 'bank']],
      );
      assert.match(await text(pg, '#slxSums'), /Collected[\s|]*€300/);
      await shot('sale-1280');
      await pg.click('#slxSaleSave');
      await closeSheets(pg);
    },
  );

  await step(
    'the note left for their coach, and what they answered, follow a won lead onto their client page',
    async () => {
      const d = await lead('Darragh');
      await act(pg, 'slHome');
      await act(pg, 'slLeadOpen', { id: d.id });
      await pg.waitForSelector('#slxSale #slxSaleBtn', { timeout: 20000 });
      await pg.click('#slxSaleBtn');
      await pg.waitForSelector('#slxSaleNote');
      await pg.fill('#slxSaleNote', 'Came from the parkrun talk. Wants three sessions a week.');
      await pg.click('#slxSaleSave');
      await until('the note on the server', async () =>
        (await rows('coach_sales')).some(
          x => x.lead_id === d.id && x.body.note === 'Came from the parkrun talk. Wants three sessions a week.',
        ),
      );
      await closeSheets(pg);
      // a qualifying question linked to their goal, and what Darragh answered to it
      const st = (await rows('coach_sales_settings'))[0];
      const qual = (st.body.qual || []).concat([{ id: 'qgoal', q: 'What is your goal?', k: 'text', f: 'goal' }]);
      let up = await admin
        .from('coach_sales_settings')
        .update({ body: { ...st.body, qual } })
        .eq('ws', me.id);
      if (up.error) throw up.error;
      up = await admin
        .from('coach_leads')
        .update({ qual: { ...(d.qual || {}), qgoal: 'A spring marathon' } })
        .eq('id', d.id);
      if (up.error) throw up.error;
      await L.fresh(pg, true);
      // the coach's To do says someone joined from sales until their page has been read
      await act(pg, 'tab', { tab: 'dash' });
      await pg.waitForFunction(() => /Joined from sales/.test(document.body.innerText), null, { timeout: 20000 });
      await act(pg, 'tab', { tab: 'clients' });
      await pg.waitForSelector(`[data-act="coClient"][data-id="u:${them.id}"]`, { timeout: 20000 });
      await act(pg, 'coClient', { id: 'u:' + them.id });
      // for their first fortnight it leads the Check-in tab, with the answer that can fill their record
      await pg.waitForSelector('#hoFirst', { timeout: 20000 });
      assert.match(await text(pg, '#hoFirst'), /Came from the parkrun talk[\s\S]*A spring marathon/);
      assert.doesNotMatch(await text(pg, '#hoFirst'), /€|\b1800\b/);
      await pg.click('#hoFirst [data-act="hoOpen"]');
      await pg.waitForSelector('#hoP0');
      assert.equal(await pg.getAttribute('#hoP0', 'aria-pressed'), 'true');
      await pg.click('[data-act="hoCopy"]');
      await pg.waitForSelector('#hoFirst');
      assert.equal(await pg.locator('#hoFirst [data-act="hoOpen"]').count(), 0, 'nothing left to copy');
      await shot('handover-first-1280');
      await act(pg, 'ccTab', { t: 'road' });
      await pg.waitForSelector('#slxHand', { timeout: 20000 });
      const h = await text(pg, '#slxHand');
      assert.match(h, /Came from the parkrun talk/);
      assert.doesNotMatch(h, /€|\b1800\b/);
      await shot('handover-1280');
      await closeSheets(pg);
      // read, it leaves To do
      await act(pg, 'tab', { tab: 'dash' });
      await pg.waitForTimeout(1500);
      assert.doesNotMatch(await pg.innerText('body'), /Joined from sales/);
    },
  );

  await step('a reload shows the same pipeline, and the list, on a phone too', async () => {
    await L.fresh(pg, true);
    await sales('board');
    await pg.waitForSelector('#slBoard .sl-c', { timeout: 20000 });
    // they accepted, so they are under Coaching, folded on a computer until it is opened
    const fold = pg.locator('#slBoard .sl-fold[aria-label^="Coaching"]');
    if (await fold.count()) await fold.click();
    await pg.waitForSelector('#slBoard .sl-c:has-text("Darragh Byrne")');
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
  if (publicWas) await admin.from('ember_settings').upsert({ key: 'sales_public', value: publicWas.value });
  else await admin.from('ember_settings').delete().eq('key', 'sales_public');
  for (const p of [me, them]) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  await L.stop();
}
const bad = steps.filter(s => !s.ok).length;
console.log(`\n${steps.length} steps, ${bad ? bad + ' failing' : 'all passing'}`);
process.exit(bad ? 1 : 0);
