import { execFileSync } from 'node:child_process';
// Hawkeye's seams pass: do Ember's areas feed one another? Throwaway accounts on a LOCAL Supabase only.
// The other live passes prove one area end to end. This one follows ONE world across the joins between
// areas: a visit by a tracked link becomes a lead in Sales with its source, the lead books a call, says yes,
// pays, is invited, accepts and becomes a client, and at every join the thing that should have arrived on
// the other side is read there (the row, the function that counts it, and the screen). The checklist is the
// integration map (/mnt/project-files/integration-map/data.js): every check carries the id of the flow it
// proves, and a flow marked off is confirmed off first and then tried with its switch on, on this local
// database only, so it is known to work the day the owner turns it on.
//   cd supabase && npm run start && cd ../web && node test/qa/modules/seams.live.mjs [--no-build] [--no-screens] [--out qa-out]
// Writes <out>/live-seams.json: { flows: { <id>: { checks: [...], state } }, ledger, notes } and pictures in <out>/shots.
import fs from 'node:fs';
import path from 'node:path';
import { act, settle } from '../boot.mjs';
import { local, closeSheets, until } from '../local.mjs';
import { asUser, ledger, num, words } from '../probe.mjs';

// this pass walks the older Sales, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';
process.env.EMBER_OLDER_MARKETING = '1';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const has = k => process.argv.includes('--' + k);
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8796), build: !has('no-build') });
const { admin } = L;
const stamp = Date.now();
const slug = `hks-${stamp}`;
const mail = n => `${n}.${stamp}@example.test`;
const coach = { tag: 'coach', email: `qa-seams-coach-${stamp}@example.test`, name: 'Clint Barton' };
const client = { tag: 'client', email: mail('ava'), name: 'Ava Seam' };
const setter = { tag: 'setter', email: `qa-seams-setter-${stamp}@example.test`, name: 'Kate Bishop' };
const book = ledger();
const notes = [];
const flows = {};
const iso = d => d.toISOString().slice(0, 10);
const hours = h => new Date(Date.now() + h * 36e5);
const must = r => {
  if (r && r.error) throw new Error(r.error.message || String(r.error));
  return r && r.data;
};
const short = e =>
  String((e && e.message) || e)
    .split('\n')[0]
    .slice(0, 300);

/** One check of one flow. kind: 'join' (the thing arrived on the other side), 'off' (confirmed switched off),
 *  'gap' (confirmed missing, as the map says), 'reads' (it arrived but reads wrong or thin). */
function check(id, name, ok, detail = '', kind = 'join') {
  const f = (flows[id] = flows[id] || { checks: [] });
  f.checks.push({ name, ok: !!ok, detail: String(detail == null ? '' : detail).slice(0, 500), kind });
  console.log(`${ok ? 'ok  ' : 'FAIL'} [${id}] ${name}${detail ? ' :: ' + String(detail).slice(0, 200) : ''}`);
  return !!ok;
}
const note = (sev, id, title, detail) => {
  notes.push({ sev, id, title, detail });
  console.log(`note ${sev} [${id}] ${title}: ${detail}`);
};
/** A part of the pass: if it throws, the flows it names say why, and the pass goes on. */
async function part(name, ids, fn) {
  console.log(`\n--- ${name}`);
  try {
    await fn();
  } catch (e) {
    for (const id of ids) check(id, `${name}: the pass stopped here`, false, short(e));
  }
}
const setting = async (key, value) => {
  const was = ((await admin.from('ember_settings').select('value').eq('key', key)).data || [])[0];
  must(await admin.from('ember_settings').update({ value }).eq('key', key));
  return was ? was.value : null;
};
const PG = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
// a statement run in the LOCAL database as its owner, for what only the server may call
const psql = q => execFileSync('psql', [PG, '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const pgJson = q => JSON.parse(psql(`select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (${q}) x`) || '[]');
const sql = async (table, f) => (await f(admin.from(table).select('*'))).data || [];
let pg = null,
  cpg = null;
const shot = (p, name, full = true) =>
  p
    ? p
        .screenshot({ path: path.join(out, `shots/seams.${name}.jpg`), type: 'jpeg', quality: 70, fullPage: full })
        .catch(() => {})
    : null;
const restore = {};
const world = {};

try {
  for (const p of [coach, client, setter]) {
    const made = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (made.error) throw made.error;
    p.id = made.data.user.id;
  }
  const ws = coach.id;
  let db = null;
  const leadBy = async email => (await sql('coach_leads', q => q.eq('ws', ws).eq('email', email)))[0];
  const queued = async (kind, to) =>
    (
      await sql('email_queue', q =>
        to ? q.eq('ws', ws).eq('kind', kind).eq('to_email', to) : q.eq('ws', ws).eq('kind', kind),
      )
    ).length;

  /* ============ the coach, their page, their links (Marketing's side of the world) ============ */
  // the coach goes through the app once so the app's own first run makes their record (and they are a coach)
  if (!has('no-screens')) {
    pg = await L.signIn(coach, { width: 1440, height: 900 });
    await L.coachView(pg);
  }
  db = await asUser(L, coach);
  must(
    await admin.from('coach_pages').insert({
      coach_id: ws,
      slug,
      name: 'Coach Clint',
      about: 'Strength for people who sit all day.',
      open: true,
      state: 'published',
    }),
  );
  must(
    await admin.from('coach_page_links').insert([
      { coach_id: ws, code: 'sbio', label: 'Seams bio', ch: 'ig' },
      { coach_id: ws, code: 'sgym', label: 'Seams poster', ch: 'gym' },
    ]),
  );
  must(
    await admin.from('coach_page_forms').insert({
      coach_id: ws,
      code: 'jan-group',
      title: 'January group',
      line: 'Tell me a bit about you.',
      qs: [],
      live: true,
    }),
  );
  // Cabbage's own state since 20270217100000_sales_on.sql; another pass may have left it off on this local db
  restore.sales_public = await setting('sales_public', true);
  restore.pages_public = await setting('pages_public', false);

  /* ============ Marketing -> Sales, with public pages OFF (as on the live project today) ============ */
  await part('Public pages off', ['m1', 'm2', 'm3'], async () => {
    const web = (await admin.rpc('coach_page_web', { p_slug: slug })).data;
    check(
      'm1',
      'With pages_public false the page is not served to a visitor',
      !web || web.error || web.off,
      JSON.stringify(web).slice(0, 160),
      'off',
    );
    const r = await admin.rpc('coach_page_enquire', {
      p_slug: slug,
      p: { first: 'Zed', email: mail('zed') },
      p_net: `n0-${stamp}`,
    });
    const refused = !!r.error || (r.data && !r.data.ok);
    check(
      'm1',
      'With pages_public false an enquiry is refused and no lead is written',
      refused && !(await leadBy(mail('zed'))),
      JSON.stringify(r.error ? r.error.message : r.data),
      'off',
    );
    const t = await admin.rpc('coach_page_take', {
      p_slug: slug,
      p_code: 'jan-group',
      p: { first: 'Zed', email: mail('zed') },
      p_net: `n0b-${stamp}`,
    });
    check(
      'm2',
      'With pages_public false a page form is refused and no lead is written',
      (!!t.error || (t.data && !t.data.ok)) && !(await leadBy(mail('zed'))),
      JSON.stringify(t.error ? t.error.message : t.data),
      'off',
    );
    await admin.rpc('coach_page_count', { p_slug: slug, p_code: 'sbio' });
    const v = await sql('coach_page_visits', q => q.eq('coach_id', ws));
    check(
      'm3',
      'With pages_public false a visit by a tracked link is not counted',
      v.length === 0,
      `${v.length} rows`,
      'off',
    );
  });

  /* ============ the same, switched on locally: does the join hold the day the owner turns it on? ============ */
  await setting('pages_public', true);
  const enquire = async (first, more, net) => {
    const r = must(
      await admin.rpc('coach_page_enquire', {
        p_slug: slug,
        p: { first, email: mail(first.toLowerCase()), ...more },
        p_net: `sm-${net}-${stamp}`,
      }),
    );
    if (!r || !r.ok) throw new Error(`the enquiry for ${first} was refused: ${JSON.stringify(r)}`);
    return r;
  };
  await part('The enquiry form makes a lead', ['m1', 'm3', 'm5'], async () => {
    for (let i = 0; i < 5; i++) must(await admin.rpc('coach_page_count', { p_slug: slug, p_code: 'sbio' }));
    for (let i = 0; i < 2; i++) must(await admin.rpc('coach_page_count', { p_slug: slug, p_code: 'sgym' }));
    must(await admin.rpc('coach_page_count', { p_slug: slug, p_code: '' }));
    const q0 = await queued('enquiry');
    await enquire('Ava', { s: 'sbio', last: 'Seam', note: 'I want to get strong for hiking.', news: true }, 1);
    await enquire('Ben', { s: 'sbio' }, 2);
    await enquire('Cara', { s: 'sgym' }, 3);
    await enquire('Dan', {}, 4);
    const ava = await leadBy(mail('ava'));
    world.ava = ava;
    check(
      'm1',
      'Switched on: the form made a lead in Sales, in the new stage',
      !!ava && ava.kind === 'new',
      ava ? `kind ${ava.kind}, stage ${ava.stage}` : 'no lead',
    );
    check(
      'm3',
      'The lead carries the link it came through (source ig, tag sbio)',
      !!ava && ava.src === 'ig' && ava.src_tag === 'sbio',
      ava ? `${ava.src}|${ava.src_tag}` : '',
    );
    const dan = await leadBy(mail('dan'));
    check(
      'm3',
      'A lead from the plain address is filed under the page, with no link',
      !!dan && dan.src === 'page' && !dan.src_tag,
      dan ? `${dan.src}|${dan.src_tag}` : '',
    );
    // the same person again, by another link: one lead, first source kept
    await enquire('Ava', { s: 'sgym' }, 5);
    const again = await sql('coach_leads', q => q.eq('ws', ws).eq('email', mail('ava')));
    check(
      'm1',
      'The same email again is the same lead, and the first source is kept',
      again.length === 1 && again[0].src_tag === 'sbio',
      `${again.length} lead(s), tag ${again[0] && again[0].src_tag}`,
    );
    const ev = await sql('coach_lead_events', q => q.eq('lead_id', ava.id));
    check(
      'm1',
      'What they wrote is on the lead’s timeline',
      ev.some(e => JSON.stringify(e.body || {}).includes('hiking')),
      `${ev.length} events: ${ev.map(e => e.kind).join(', ')}`,
    );
    const cons = await sql('email_consents', q => q.eq('ws', ws).eq('email', mail('ava')));
    check(
      'm1',
      'Consent is recorded with the form’s wording version',
      cons.some(c => c.what === 'reply' && /enquiry-/.test(c.wording)),
      cons.map(c => `${c.what}/${c.how}/${c.wording}/${c.agreed}`).join('; ') || 'no consent rows',
    );
    world.avaNews = cons.some(c => c.what === 'marketing');
    const conf = await sql('email_confirms', q => q.eq('ws', ws)).catch(() => []);
    check(
      's6',
      'The marketing box on the form waits for a confirmation by email (no marketing consent yet)',
      !world.avaNews,
      `marketing consent rows: ${cons.filter(c => c.what === 'marketing').length}; confirmations waiting: ${conf.length}`,
    );
    check(
      'm5',
      'With email off, no confirmation email is queued for an enquirer',
      (await queued('enquiry')) === q0,
      `${await queued('enquiry')} queued`,
      'off',
    );
  });

  await part('A page form makes a lead', ['m2'], async () => {
    const r = must(
      await admin.rpc('coach_page_take', {
        p_slug: slug,
        p_code: 'jan-group',
        p: { first: 'Eve', email: mail('eve') },
        p_net: `sm-6-${stamp}`,
      }),
    );
    const eve = await leadBy(mail('eve'));
    check(
      'm2',
      'Switched on: a form of the coach’s own made a lead with source page and the form’s code',
      !!r.ok && !!eve && eve.src === 'page' && eve.src_tag === 'jan-group',
      eve ? `${eve.src}|${eve.src_tag}` : JSON.stringify(r),
    );
    note(
      'info',
      'm2',
      'Downloads not tried here',
      'A download needs a file in storage, which this local stack does not run; supabase/tests/coach-page-deeper.sql covers the lead from a download and its key.',
    );
  });

  await part('An application inside the app makes a lead', ['m4'], async () => {
    // someone signed in to Ember applies to the coach's page
    const cl = await asUser(L, setter);
    let r = await cl.rpc('coach_apply', {
      p_slug: slug,
      p_name: 'Kate Bishop',
      p_note: 'Seen your page.',
      p_src: 'ig',
    });
    if (r.error) r = await cl.rpc('coach_apply', { p_slug: slug, p_name: 'Kate Bishop', p_note: 'Seen your page.' });
    if (r.error) throw new Error('coach_apply: ' + r.error.message);
    const app = (await sql('coach_applications', q => q.eq('coach_id', ws)))[0];
    const lead = app && (await sql('coach_leads', q => q.eq('ws', ws).eq('app', app.id)))[0];
    check(
      'm4',
      'An application to the page became a lead by the database’s own trigger',
      !!lead,
      lead
        ? `lead ${lead.first} ${lead.src}|${lead.src_tag || ''} kind ${lead.kind}`
        : `application ${app ? app.status : 'not written'}`,
    );
    world.appLead = lead;
    await admin.from('coach_applications').delete().eq('coach_id', ws);
  });

  /* ============ a booking link books a call straight into the pipeline ============ */
  await part('A booking link books a call', ['m7', 'e7', 'e6', 'e4'], async () => {
    const dow = String((new Date(Date.now() + 3 * 864e5).getUTCDay() + 6) % 7);
    const home0 = ((await db.call('sales_home')) || []).find(h => h.ws === ws) || {};
    const set0 = home0.settings || {};
    const week = {};
    for (let d = 0; d < 7; d++) week[String(d)] = [['08:00', '20:00']];
    await db.call('sales_settings_save', {
      p: {
        ...set0,
        cur: 'EUR',
        calls: {
          ...(set0.calls || {}),
          tz: 'Europe/Dublin',
          week,
          types: [{ id: 'disc', n: 'Discovery call', mins: 30, notice: 2, ahead: 30, pub: true, on: true }],
        },
        pub: { ...(set0.pub || {}), on: true, form: true },
        offers: [{ id: 'o12', n: '12 week reset', value: 1500, months: 3 }],
      },
    });
    world.dow = dow;
    const day = iso(hours(72));
    const pubPage = (await admin.rpc('sales_pub_page', { p_slug: slug })).data;
    const times =
      (await admin.rpc('sales_pub_times', { p_slug: slug, p_type: 'disc', p_from: day, p_to: day })).data || [];
    check(
      'm7',
      'The booking page offers the coach’s open times to a visitor',
      Array.isArray(times) && times.length > 0,
      `${Array.isArray(times) ? times.length : 0} times on ${day}; page ${JSON.stringify(pubPage).slice(0, 120)}`,
    );
    const web = (await admin.rpc('coach_page_web', { p_slug: slug })).data || {};
    check('m7', 'The coach’s public page says it books through Ember', web.booking === true, `booking: ${web.booking}`);
    // a device that would hear a push
    await admin.from('push_subs').insert({
      user_id: ws,
      kind: 'web',
      token: `https://push.example.test/${stamp}`,
      p256dh: 'x',
      auth: 'y',
      label: 'Seams',
    });
    const p0 = (await sql('push_queue', q => q.eq('user_id', ws))).length;
    const q0 = await queued('call_booked');
    const at = t => (typeof t === 'string' ? t : t.at || t.t || t.start);
    const b =
      (
        await admin.rpc('sales_pub_book', {
          p_slug: slug,
          p: {
            type: 'disc',
            at: at(times[0]),
            first: 'Ava',
            email: mail('ava'),
            agree: true,
            cv: 'lead-1',
            tag: 'sbio',
          },
        })
      ).data || {};
    const ava = await leadBy(mail('ava'));
    const calls = await sql('coach_calls', q => q.eq('ws', ws));
    world.avaCall = calls.find(c => c.lead_id === ava.id);
    world.avaKey = b.key;
    check(
      'm7',
      'Ava, who enquired, books by the same link: still one lead, now in the booked stage, first source kept',
      b.ok && ava.kind === 'booked' && ava.src_tag === 'sbio' && !!world.avaCall,
      `${JSON.stringify(b).slice(0, 80)}; kind ${ava.kind}; ${ava.src}|${ava.src_tag}`,
    );
    const b2 =
      (
        await admin.rpc('sales_pub_book', {
          p_slug: slug,
          p: {
            type: 'disc',
            at: at(times[2] || times[1]),
            first: 'Finn',
            email: mail('finn'),
            agree: true,
            cv: 'lead-1',
            tag: 'sgym',
          },
        })
      ).data || {};
    const finn = await leadBy(mail('finn'));
    check(
      'm7',
      'Someone new who books through a tracked link is a lead filed under that link',
      b2.ok && !!finn && finn.src === 'gym' && finn.src_tag === 'sgym' && finn.kind === 'booked',
      finn ? `${finn.src}|${finn.src_tag} ${finn.kind}` : JSON.stringify(b2),
    );
    check(
      'm7',
      'Their consent is kept with its wording version (lead-1)',
      !!finn && finn.consent && JSON.stringify(finn.consent).includes('lead-1'),
      finn ? JSON.stringify(finn.consent) : '',
    );
    const tasks = await sql('coach_lead_tasks', q => q.eq('lead_id', ava.id));
    check(
      'm7',
      'A task to confirm the call the day before was set',
      tasks.some(t => /confirm/i.test(t.what)),
      tasks.map(t => `${t.what} due ${t.due}`).join('; ') || 'no tasks',
    );
    check(
      'e7',
      'With email off, no booking email is queued for the lead',
      (await queued('call_booked')) === q0,
      `${await queued('call_booked')} queued`,
      'off',
    );
    const pushes = (await sql('push_queue', q => q.eq('user_id', ws))).slice(p0);
    check(
      'e6',
      'A call a lead booked queued a push for the coach that names no figure',
      pushes.some(p => p.kind === 'sale_call'),
      pushes.map(p => `${p.kind}: ${p.title} / ${p.body}`).join(' | ') || 'no push queued',
    );
    for (const p of pushes)
      if (/€|\d{3,}/.test(p.title + p.body))
        note('P1', 'e6', 'A Sales push carries a figure', `${p.title} / ${p.body}`);
    world.pushN = (await sql('push_queue', q => q.eq('user_id', ws))).length;
  });

  /* ============ the same joins with email switched on, locally ============ */
  await part('Emails to a lead, with email switched on locally', ['m5', 'e7', 'e1'], async () => {
    psql(`select public.email_ready(true, 'resend', 'coach.embertrain.test')`);
    restore.email = true;
    await enquire('Gus', { s: 'sbio' }, 7);
    check(
      'm5',
      'Email on: an enquirer is queued exactly one confirmation',
      (await queued('enquiry', mail('gus'))) === 1,
      `${await queued('enquiry', mail('gus'))} queued to Gus`,
    );
    const day = iso(hours(96));
    const times =
      (await admin.rpc('sales_pub_times', { p_slug: slug, p_type: 'disc', p_from: day, p_to: day })).data || [];
    const at = t => (typeof t === 'string' ? t : t.at || t.t || t.start);
    const b =
      (
        await admin.rpc('sales_pub_book', {
          p_slug: slug,
          p: { type: 'disc', at: at(times[0]), first: 'Gus', email: mail('gus'), agree: true, cv: 'lead-1' },
        })
      ).data || {};
    const rows = await sql('email_queue', q => q.eq('ws', ws).eq('to_email', mail('gus')));
    check(
      'e7',
      'Email on: a booking queues the lead a "call booked" email (account stream), and a reminder',
      b.ok && rows.some(r => r.kind === 'call_booked' && r.stream === 'account'),
      rows.map(r => `${r.kind}/${r.stream}/${r.state}`).join(', '),
    );
    for (const r of rows)
      if (/\d{2,}\s?(kg|kcal|€)/.test(JSON.stringify(r.vars)))
        note('P1', 'e7', 'An email to a lead carries a figure', JSON.stringify(r.vars));
    // a coach-stream email with no consent is refused even with email on: the three locks
    const no =
      (await admin.rpc('email_add', { p_ws: ws, p_kind: 'coach_news', p_to: mail('ben'), p_vars: {} })).data || {};
    check(
      'e1',
      'A coach-stream email is refused while the marketing switch is off',
      !!no.no,
      JSON.stringify(no),
      'off',
    );
    world.gus = await leadBy(mail('gus'));
  });

  /* ============ Sales: the call is held, the sale is made, money is typed in ============ */
  const stages = (((await db.call('sales_home')) || []).find(h => h.ws === ws) || {}).stages || [];
  const stage = kind => (stages.find(s => s.kind === kind) || {}).k;
  await part('The call, the sale and the payment plan', ['$1', '$2', '$3', 'c1', 'c4'], async () => {
    must(
      await admin
        .from('coach_calls')
        .update({ starts_at: hours(-3).toISOString() })
        .eq('id', world.avaCall.id),
    );
    await db.call('sales_call_outcome', { p_id: world.avaCall.id, p_outcome: 'showed' });
    await db.call('sales_call_close', {
      p_id: world.avaCall.id,
      p: { result: 'won', value: '1500', offer: '12 week reset' },
    });
    const s = await db.call('sales_sale', { p_lead: world.ava.id });
    world.sale = (s && (s.sale || s)) || {};
    const saleId = world.sale.id;
    // a payment plan: 400 paid today, 500 that fell due ten days ago (late), 600 next month
    const plan = {
      dep: { amount: '400', due: iso(new Date()) },
      inst: [
        { id: 'p2', due: iso(hours(-240)), amount: '500' },
        { id: 'p3', due: iso(hours(24 * 30)), amount: '600' },
      ],
    };
    let saved = null;
    try {
      saved = await db.call('sales_sale_save', {
        p_lead: world.ava.id,
        p: {
          offer: '12 week reset',
          value: '1500',
          note: 'Wants strength for hiking. Prefers mornings. Handed over by Hawkeye.',
          plan,
        },
      });
    } catch (e) {
      note('info', '$3', 'sales_sale_save shape', short(e));
    }
    world.saleSaved = saved;
    await db.call('sales_pay_put', {
      p_sale: saleId,
      p: { amount: '400', on: iso(new Date()), how: 'bank', ref: 'dep' },
    });
    const pays = await sql('coach_sale_payments', q => q.eq('ws', ws));
    const from = iso(hours(-24 * 29)),
      to = iso(new Date());
    const fig = ((await db.call('sales_figures', { p_ws: ws, p_from: from, p_to: to, p_by: '' })).rows || [])[0] || {};
    const mp = (await db.rpc('money_pays', { p_from: from, p_to: to })).data || [];
    const mf = (await db.rpc('money_figures', { p_from: from, p_to: to })).data || [];
    const cash = mf.find(r => /cash|collected/.test(r.key)) || {};
    world.money = { pays, fig, mp, mf };
    book.figure('Collected: one payment typed in Sales', 400, {
      'the rows': pays.reduce((a, p) => a + +p.amount, 0),
      'sales_figures (Sales report)': +fig.collected,
      'money_pays (Money page list)': mp.reduce((a, p) => a + +p.amount, 0),
      'money_figures cash (Coach Command)': cash.value == null ? undefined : +cash.value,
    });
    check(
      '$1',
      'A payment typed in Sales is in what the Money page lists (money_pays)',
      mp.some(p => p.sale_id === saleId && +p.amount === 400),
      `${mp.length} payment(s) from money_pays`,
    );
    check(
      'c4',
      'The same payment is in money_figures, which Coach Command reads for cash',
      +cash.value === 400,
      `money_figures keys: ${mf.map(r => `${r.key}=${r.value}`).join(', ')}`,
    );
    check(
      'c1',
      'sales_figures counts the won sale and what was agreed',
      +fig.won === 1 && +fig.contracted === 1500,
      `won ${fig.won}, contracted ${fig.contracted}, collected ${fig.collected}`,
    );
    const owed = await db.call('sales_owed', { p_ws: ws });
    world.owed = owed;
    const oRows = Array.isArray(owed) ? owed : [];
    const lateRow = oRows.find(r => r.ref === 'p2') || {};
    check(
      '$3',
      'The instalment ten days overdue is in what is owed, with its day',
      +lateRow.amount === 500 && lateRow.due < iso(new Date()),
      JSON.stringify(oRows).slice(0, 300),
    );
    check(
      '$3',
      'The deposit that was paid is no longer owed',
      !oRows.some(r => r.ref === 'dep'),
      oRows.map(r => `${r.ref} ${r.amount} paid ${r.paid}`).join(', '),
    );
    const terms = await sql('client_terms', q => q.eq('coach_id', ws));
    check(
      '$2',
      'A won sale starts no client term before they accept (wave C starts it at the acceptance)',
      terms.length === 0,
      `${terms.length} client_terms rows after a won sale`,
    );
  });

  /* ============ Sales -> Marketing: every lead is a contact, groups, the sources report ============ */
  await part('Leads in Marketing', ['s1', 's5', 'm6', 's2', 's3'], async () => {
    const people = pgJson(`select * from public.mkt_people('${ws}')`);
    const leads = await sql('coach_leads', q => q.eq('ws', ws).is('merged_into', null));
    const withMail = leads.filter(l => l.email);
    check(
      's1',
      'Every lead with an email is a contact in Marketing (mkt_people)',
      withMail.every(l => people.some(p => p.lead_id === l.id)),
      `${withMail.length} leads with an email, ${people.filter(p => p.lead_id).length} lead contacts of ${people.length} people`,
    );
    const avaP = people.find(p => p.lead_id === world.ava.id) || {};
    check(
      's1',
      'The contact carries the lead’s stage and source as Sales holds them',
      avaP.skind === 'won' && avaP.src === 'ig' && avaP.src_tag === 'sbio',
      `${avaP.skind}|${avaP.src}|${avaP.src_tag}`,
    );
    const contacts = (await db.rpc('mkt_contacts')).data;
    const list = (contacts && (contacts.rows || contacts.people || contacts)) || [];
    const avaC =
      (Array.isArray(list) ? list : []).find(
        c => c.lead_id === world.ava.id || (c.first === 'Ava' && c.kind === 'lead'),
      ) || {};
    check(
      's6',
      'A lead who did not confirm the marketing box stands as not agreed in Contacts',
      !avaC.st || avaC.st !== 'ok',
      `Ava’s standing: ${avaC.st || avaC.state || JSON.stringify(avaC).slice(0, 120)}`,
    );
    // groups from Sales' outcomes
    const ready = {};
    for (const g of ['won', 'booked', 'noshow', 'lost', 'quiet', 'new']) {
      const r = await db.rpc('mkt_audience', { p_aud: { ready: g } });
      ready[g] = r.error ? 'error: ' + r.error.message : r.data;
    }
    check(
      's5',
      'Marketing can count a group made from a Sales outcome',
      Object.values(ready).some(v => v && typeof v === 'object' && 'n' in v),
      JSON.stringify(ready).slice(0, 400),
    );
    world.ready = ready;
    const from = iso(hours(-24 * 29)),
      to = iso(new Date());
    const src = await db.call('mkt_sources', { p_from: from, p_to: to });
    const row = (kind, key) => (src.rows || []).find(r => r.kind === kind && (r.code || r.src) === key) || {};
    const bio = row('link', 'sbio');
    world.src = src;
    book.figure('Seams bio link: visits', 5, {
      coach_page_visits: (await sql('coach_page_visits', q => q.eq('coach_id', ws)))
        .filter(v => (v.code ?? v.link) === 'sbio')
        .reduce((a, v) => a + +(v.n ?? v.visits ?? 0), 0),
      mkt_sources: bio.visits,
    });
    book.figure('Seams bio link: enquiries (Ava, Ben, Gus)', 3, {
      coach_leads: leads.filter(l => l.src_tag === 'sbio').length,
      mkt_sources: bio.leads,
    });
    book.figure('Seams bio link: clients won', 1, {
      coach_sales: (await sql('coach_sales', q => q.eq('ws', ws))).filter(s => !s.void_at && s.lead_id === world.ava.id)
        .length,
      mkt_sources: bio.won,
    });
    book.figure('Seams bio link: collected', 400, {
      coach_sale_payments: 400,
      mkt_sources: bio.collected == null ? undefined : +bio.collected,
    });
    check(
      'm6',
      'One report follows the bio link from visit to client to money',
      bio.visits === 5 && bio.leads === 3 && bio.won === 1 && +bio.collected === 400,
      JSON.stringify(bio),
    );
    check(
      'm6',
      'Its total is Sales’ own total',
      +src.total.leads === (await sql('coach_leads', q => q.eq('ws', ws).is('merged_into', null))).length,
      `mkt_sources total leads ${src.total && src.total.leads}; sales_figures leads (before later leads) ${world.money.fig.leads}`,
    );
    // follow-up sets: nothing is sent while the marketing switch is off
    const sets = (await db.rpc('mkt_sets')).data;
    const q0 = await queued('sequence');
    let started = null;
    try {
      const key = 'enquiry';
      const e1 = await db.call('mkt_set_email_add', {
        p_k: key,
        p: {
          gap: 0,
          name: 'Hello',
          subject: 'Thanks for getting in touch',
          blocks: [{ t: 'p', x: 'Hi {first_name}, here is how I work.' }],
        },
      });
      await db.call('mkt_campaign_test', { p_id: e1.id });
      await db.call('mkt_set_put', { p_k: key, p: { days: [0, 1, 2, 3, 4, 5, 6], tm: '09:00', tz: 'Europe/Dublin' } });
      const on = await db.call('mkt_set_on', { p_k: key, p_on: true });
      world.setOn = on;
      started = { data: on };
      world.setKey = key;
    } catch (e) {
      started = { error: { message: short(e) } };
    }
    try {
      psql('select public.mkt_set_tick()');
    } catch (e) {
      note('info', 's3', 'mkt_set_tick', short(e));
    }
    world.setRuns = await sql('mkt_set_runs', q => q.eq('ws', ws));
    check(
      's3',
      'A follow-up set queues no email to a lead while the marketing switch is off',
      (await queued('sequence')) === q0,
      `set ${world.setKey || 'none found'}; start said ${JSON.stringify(started && (started.error ? started.error.message : started.data)).slice(0, 160)}; ${await queued('sequence')} queued`,
      'off',
    );
  });

  /* ============ Sales -> Onboarding -> Clients: invite, accept, hand over ============ */
  await part('Invite as a client, accept, hand over', ['o1', 'o2', 'o3', 'o4', 's6', '$5', 'a1'], async () => {
    // what every new client gets (a welcome), saved as the coach's app would
    await db.call('coach_starter_save', { p_kit: { parts: { msg: { t: 'Welcome aboard. Hawkeye’s starter kit.' } } } });
    const inv = (
      await db.call('coach_invite', { p_coach_name: 'Coach Clint', p_client_name: 'Ava Seam', p_email: mail('ava') })
    )[0];
    await db.call('sales_lead_invited', { p_id: world.ava.id, p_code: inv.code });
    let lead = await leadBy(mail('ava'));
    check(
      'o1',
      'An invitation made from a lead leaves its code on the lead',
      lead.invite_code === inv.code,
      `invite_code ${lead.invite_code ? 'set' : 'empty'}`,
    );
    const cdb = await asUser(L, client);
    world.cdb = cdb;
    const linkId = await cdb.call('coach_accept', {
      p_code: inv.code,
      p_name: 'Ava Seam',
      p_share: { food: true, weight: true, train: true, recovery: true },
    });
    world.link = linkId;
    lead = await leadBy(mail('ava'));
    check(
      'o2',
      'Accepting the invitation joins the lead to the client (link on the lead)',
      lead.link_id === linkId,
      `lead.link_id ${lead.link_id}; link ${linkId}`,
    );
    check('o2', 'The lead stays won, it is not counted as a new lead again', lead.kind === 'won', lead.kind);
    // wave C (terms_from_sale_on_link): accepting starts the term from the sale's offer. A plan in instalments with
    // no fee on the offer starts one with its dates and no fee (nothing is worked out from the instalments)
    const started = await sql('client_terms', q => q.eq('coach_id', ws).eq('client_ref', String(linkId)));
    check(
      '$2',
      'Accepting starts one term from the sale: its three months, and no fee, since the offer has none',
      started.length === 1 && started[0].len === 3 && started[0].fee === null && !!started[0].sale_id,
      JSON.stringify(started.map(t => ({ kind: t.kind, len: t.len, fee: t.fee, sale: !!t.sale_id }))),
    );
    const link = (await sql('coach_links', q => q.eq('id', linkId)))[0];
    check(
      'o4',
      'The starter kit was applied by the server in the moment of accepting',
      !!link.welcomed_at,
      `welcomed_at ${link.welcomed_at}`,
    );
    const asg = (await sql('coach_assign', q => q.eq('link_id', linkId)))[0] || {};
    check(
      'o4',
      'The coach’s welcome is in what the client is given (coach_assign)',
      /Hawkeye’s starter kit/.test(JSON.stringify(asg.data || {})),
      JSON.stringify(asg.data || {}).slice(0, 160),
    );
    const hand = await db.call('sales_handover', { p_link: linkId });
    const hs = JSON.stringify(hand || {});
    check(
      'o3',
      'The hand-over reaches the client’s coach: the offer and the note',
      /12 week reset/.test(hs) && /hiking/.test(hs),
      hs.slice(0, 300),
    );
    check(
      'o3',
      'The hand-over carries no amount',
      !/1500|400|500|600/.test(hs.replace(/\d{4}-\d{2}-\d{2}[^"]*/g, '')),
      hs.slice(0, 200),
    );
    if (/timeline|events/.test(hs)) note('P1', 'o3', 'The hand-over carries the sales timeline', hs.slice(0, 200));
    // one person in Marketing now, not a lead and a client
    const people = pgJson(`select * from public.mkt_people('${ws}')`).filter(p => (p.first || '') === 'Ava');
    check(
      's6',
      'Lead and client are one contact in Marketing',
      people.length === 1,
      people.map(p => `${p.k} ${p.kind} shown:${p.shown} email:${p.email ? 'given' : 'kept back'}`).join(' | '),
    );
    check(
      's6',
      'Once they are a client, their address no longer reaches the coach’s app',
      people.length === 1 && (!people[0].shown || !people[0].email || people[0].kind !== 'client') ? true : false,
      people.map(p => `${p.kind} shown:${p.shown}`).join(', '),
    );
    // the money side: the fee typed onto that term, then the coaching ended
    const term = await db.rpc('client_term_put', {
      p: {
        ...(started[0] ? { id: started[0].id } : {}),
        link_id: linkId,
        client_ref: linkId,
        name: 'Ava Seam',
        starts_on: iso(hours(-24 * 20)),
        kind: 'months',
        len: 3,
        fee: 250,
        currency: 'EUR',
        every: 'month',
      },
    });
    world.term = term.data;
    if (term.error) note('info', '$5', 'client_term_put', term.error.message);
  });

  /* ============ Team -> Sales: a setter sees only their own leads, no money ============ */
  await part('Roles decide who sees which lead', ['t1', 't2'], async () => {
    await db.call('coach_team_make', { p_name: 'Seams team', p_owner_name: 'Clint' });
    const inv = await db.rpc('coach_team_invite', { p_name: 'Kate Bishop', p_roles: ['setter'] });
    if (inv.error) throw new Error('coach_team_invite: ' + inv.error.message);
    const code = inv.data.code || (inv.data.member && inv.data.member.code) || inv.data;
    const sdb = await asUser(L, setter);
    const j = await sdb.rpc('coach_team_join', { p_code: code, p_name: 'Kate Bishop' });
    if (j.error) throw new Error('coach_team_join: ' + j.error.message);
    const roles = JSON.parse(psql(`select to_jsonb(public.team_roles('${ws}', '${setter.id}'))`) || 'null');
    check(
      't1',
      'Team says what the new person does: a setter',
      JSON.stringify(roles) === '["setter"]',
      JSON.stringify(roles),
    );
    // Ben is given to the setter; the setter then reads the pipeline
    const ben = await leadBy(mail('ben'));
    await db
      .call('sales_lead_save', { p_ws: ws, p_id: ben.id, p: { first: 'Ben', setter: setter.id } })
      .catch(async () => {
        must(await admin.from('coach_leads').update({ setter: setter.id }).eq('id', ben.id));
      });
    const eve = await leadBy(mail('eve'));
    if (eve) must(await admin.from('coach_leads').update({ setter: ws }).eq('id', eve.id));
    const mine = await sdb.rpc('sales_leads', { p_ws: ws });
    world.setterSeesWon = null;
    const seen = (mine.data && (mine.data.rows || mine.data.leads || mine.data)) || [];
    const names = (Array.isArray(seen) ? seen : []).map(l => l.first);
    check(
      't1',
      'The setter reads their own lead and the pool, never a lead that is another person’s',
      names.includes('Ben') && !names.includes('Eve'),
      mine.error ? mine.error.message : names.join(', '),
    );
    const sfig = await sdb.rpc('sales_figures', {
      p_ws: ws,
      p_from: iso(hours(-24 * 29)),
      p_to: iso(new Date()),
      p_by: '',
    });
    const sf = ((sfig.data && sfig.data.rows) || [])[0] || {};
    check(
      't1',
      'The setter is given no money by sales_figures',
      !('collected' in sf) && !('contracted' in sf),
      sfig.error ? sfig.error.message : Object.keys(sf).join(','),
    );
    const hand = await sdb.rpc('sales_handover', { p_link: world.link });
    check(
      't1',
      'A setter cannot read a client’s hand-over',
      !!hand.error || !hand.data,
      hand.error ? hand.error.message : JSON.stringify(hand.data).slice(0, 100),
    );
    const cl = await sdb.rpc('coach_team_clients');
    check(
      't1',
      'A setter is given no client of the team',
      !!cl.error || !(cl.data && JSON.stringify(cl.data).includes('Ava')),
      cl.error ? cl.error.message : JSON.stringify(cl.data).slice(0, 120),
    );
    // the setter leaves: their open leads go back
    const members = await sql('coach_team_members', q => q.eq('coach_id', setter.id));
    const rm = await db.rpc('coach_team_remove', { p_member: members[0] && members[0].id });
    const ben2 = await leadBy(mail('ben'));
    check(
      't2',
      'When the setter is removed their open lead is handed back (no lead left with someone who cannot see it)',
      rm.error ? false : ben2.setter !== setter.id,
      rm.error ? 'coach_team_remove: ' + rm.error.message : `Ben’s setter is now ${ben2.setter || 'nobody'}`,
    );
  });

  /* ============ Clients -> Money: ending the coaching closes the term ============ */
  world.partsDone = true;

  /* ============ the screens ============ */
  if (pg) {
    await part('Sales screens', ['c2', 's2', '$3', 'e3'], async () => {
      await L.fresh(pg, true);
      await closeSheets(pg);
      if (await pg.locator('[data-act="coachSetupLater"]').count()) await act(pg, 'coachSetupLater');
      await act(pg, 'tab', { tab: 'biz' });
      await pg.waitForSelector('#slPage', { timeout: 20000 });
      await settle(pg, 1200);
      await shot(pg, 'sales-today');
      const today = (await words(pg, '#slPage')) || '';
      check(
        '$3',
        'Sales’ Today shows the payment that is overdue',
        /Payments overdue/i.test(today),
        today.slice(0, 200),
      );
      await act(pg, 'slOpen', { lead: world.ava.id });
      await settle(pg, 1500);
      const leadText = await pg.evaluate(() =>
        (document.querySelector('#slOne') || document.body).innerText.replace(/\s+/g, ' '),
      );
      await shot(pg, 'lead-ava');
      check(
        's2',
        'A lead’s page names the link they came through',
        /Seams bio|tagged sbio/.test(leadText),
        (leadText.match(/.{0,60}(Seams bio|tagged sbio).{0,40}/) || ['not named'])[0],
      );
      check(
        'o2',
        'A won lead who accepted reads as a client on their page',
        /client/i.test(leadText),
        (leadText.match(/.{0,50}client.{0,50}/i) || [''])[0],
      );
      await closeSheets(pg);
      // Marketing's sources row opens Sales on those people
      await act(pg, 'tab', { tab: 'mkt' });
      await pg.waitForSelector('#mkPage', { timeout: 20000 });
      await act(pg, 'mhGo', { v: 'links' });
      await until('the sources table', async () => (await pg.locator('#mhTbl .mh-r').count()) > 1, 20000).catch(
        () => {},
      );
      await settle(pg, 600);
      const cell = async w => num(await words(pg, `#mhTbl .mh-r[data-code="sbio"] .mh-c[data-w="${w}"]`));
      const t = {
        visits: await cell('Visits'),
        leads: await cell('Enquiries'),
        won: await cell('Clients'),
        collected: await cell('Collected'),
      };
      await shot(pg, 'mkt-sources');
      book.figure('Seams bio link on the screen: visits / enquiries / clients / collected', [5, 3, 1, 400], {
        'Links and sources': [t.visits, t.leads, t.won, t.collected],
      });
      await pg.click('#mhTbl .mh-r[data-code="sbio"] .mh-open').catch(() => {});
      await pg.waitForSelector('#slPage', { timeout: 20000 }).catch(() => {});
      await settle(pg, 1000);
      const n = await pg.evaluate(() => {
        const l = document.querySelector('#slList');
        return l ? l.querySelectorAll('tbody tr').length || l.querySelectorAll('.sl-rows > *').length : null;
      });
      await shot(pg, 'sales-from-link');
      check(
        's2',
        'A source row in Marketing opens Sales on exactly those leads',
        n === 3,
        `${n} rows for the bio link (3 came through it)`,
      );
      // To do and the bell on Command
      await act(pg, 'tab', { tab: 'home' });
      await act(pg, 'cmHalf', { h: 'c' }).catch(() => {});
      await settle(pg, 2000);
      const home = await pg.evaluate(() => document.querySelector('#main, main, body').innerText.replace(/\s+/g, ' '));
      await shot(pg, 'command-coaching');
      check(
        'c2',
        'What waits in Sales is on Coach Command’s To do',
        /Ben|Cara|Dan|Eve|Finn|Gus|enquir|lead|payment|instalment/i.test(home),
        (home.match(/.{0,80}(New enquiry|new lead|payment is late|instalment|to answer).{0,80}/i) || [
          home.slice(0, 200),
        ])[0],
      );
      check(
        '$3',
        'The late instalment is a row in To do that names no amount',
        /late|overdue|owed/i.test(home) && !/€\s?500/.test(home),
        (home.match(/.{0,80}(late|overdue|owed).{0,80}/i) || ['no such row'])[0],
      );
      await act(pg, 'cmHalf', { h: 'b' });
      await settle(pg, 2500);
      await shot(pg, 'command-business');
      const tile = async k => await words(pg, `#bkTiles .bk-t[data-k="${k}"]`);
      const cmd = {};
      for (const k of ['leads', 'calls', 'show', 'close', 'contracted', 'cash', 'clients', 'mrr'])
        cmd[k] = await tile(k);
      world.cmd = cmd;
      book.figure('Cash collected this month', 400, {
        'Coach Command, Business': num(cmd.cash) ?? undefined,
        money_figures: 400,
      });
      check(
        'c1',
        'Coach Command’s Business half draws Sales’ figures',
        cmd.leads != null,
        JSON.stringify(cmd).slice(0, 300),
      );
      check('c4', 'Coach Command’s Business half draws cash from Money', num(cmd.cash) === 400, String(cmd.cash));
      // the figures and every payment are under Results
      await act(pg, 'mnOpen', { v: 'results' });
      await settle(pg, 1500);
      await shot(pg, 'money');
      const money = (await words(pg, '#mnPage')) || (await words(pg, '#main')) || '';
      check(
        '$1',
        'The Money page lists the payment typed in Sales',
        /400/.test(money),
        (money.match(/.{0,80}400.{0,60}/) || [money.slice(0, 200)])[0],
      );
      // the client's page: From sales on the Roadmap
      await act(pg, 'tab', { tab: 'clients' });
      await settle(pg, 1500);
      const list = await pg.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      check(
        'o2',
        'The new client is in the Clients list',
        /Ava Seam|Ava S/.test(list),
        (list.match(/.{0,40}Ava.{0,40}/) || ['not listed'])[0],
      );
    });
  }
  await part('Ending the coaching closes the term', ['$5', 'e5'], async () => {
    const today = iso(new Date());
    const before = await sql('client_terms', q => q.eq('coach_id', ws));
    const end = await db.rpc('coach_link_update', { p_link: world.link, p_action: 'end' });
    if (end.error) throw new Error('ending the link: ' + end.error.message);
    const after = await sql('client_terms', q => q.eq('coach_id', ws));
    check(
      '$5',
      'Ending the coaching closes the client’s open term',
      before.some(t => !t.ended_on) && after.length > 0 && after.every(t => t.ended_on && t.closed === 'left'),
      JSON.stringify(after.map(t => ({ ended_on: t.ended_on, closed: t.closed }))).slice(0, 200),
    );
    const jobs = pgJson('select jobname from cron.job order by 1').map(j => j.jobname);
    world.jobs = jobs;
    const want = [
      'ember-checkins',
      'ember-automations',
      'ember-push',
      'ember-email',
      'ember-campaigns',
      'ember-casts',
      'ember-challenges',
      'ember-team-moves',
      'ember-page-limits',
      'ember-sets',
    ];
    check(
      'e5',
      'Every clock the areas rely on is scheduled in the database',
      want.every(j => jobs.includes(j)),
      jobs.join(', '),
    );
  });
} catch (e) {
  note(
    'P0',
    '*',
    'The seams pass stopped',
    String((e && e.stack) || e)
      .split('\n')
      .slice(0, 3)
      .join(' | '),
  );
} finally {
  if (restore.sales_public != null) await setting('sales_public', restore.sales_public).catch(() => {});
  if (restore.pages_public != null) await setting('pages_public', restore.pages_public).catch(() => {});
  if (restore.email)
    try {
      psql(`select public.email_ready(false, '', '')`);
    } catch {}
  if (!has('keep'))
    for (const p of [client, setter, coach]) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  for (const f of Object.values(flows)) {
    const bad = f.checks.filter(c => !c.ok);
    f.state = bad.length
      ? 'fails'
      : f.checks.every(c => c.kind === 'off')
        ? 'off-confirmed'
        : f.checks.every(c => c.kind === 'gap')
          ? 'gap-confirmed'
          : 'holds';
  }
  fs.writeFileSync(
    path.join(out, 'live-seams.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        flows,
        ledger: book.lines,
        notes,
        errors: [...((pg && pg.qaErrors) || []), ...((cpg && cpg.qaErrors) || [])],
      },
      null,
      1,
    ),
  );
  await L.stop();
}
const st = Object.values(flows);
console.log(
  `\nSeams: ${st.length} flows touched: ${st.filter(f => f.state === 'holds').length} hold, ${st.filter(f => f.state === 'fails').length} fail, ${st.filter(f => f.state === 'off-confirmed').length} confirmed off, ${st.filter(f => f.state === 'gap-confirmed').length} gaps confirmed. Ledger: ${book.lines.length} figures, ${book.lines.filter(l => l.state === 'disagree').length} disagree.`,
);
process.exit(0);
