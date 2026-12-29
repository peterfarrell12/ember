// Hawkeye's live pass on Sales: is the area joined up end to end? One throwaway coach on a LOCAL Supabase only.
// A known pipeline is seeded through Sales' own functions (so every rule is kept), with numbers that cannot
// agree by accident, and then each figure is read everywhere it is shown: the rows themselves, sales_figures,
// the Sales report, the four figures on Today, the board's columns, Coach Command's Business half and Money.
// One number, read in several places, must be the same number. Then what a coach types on a lead's page is
// changed, and must still be there after a reload, on the screen and in the database.
//   cd supabase && npm run start && cd ../web && node test/qa/modules/sales.live.mjs [--no-build] [--out qa-out]
// Writes <out>/live-sales.json (the ledger and the saved-and-read-back checks) and pictures in <out>/shots.
import fs from 'node:fs';
import path from 'node:path';
import { act, settle } from '../boot.mjs';
import { local, closeSheets } from '../local.mjs';
import { asUser, ledger, roundTrip, num, nOf, words, twins } from '../probe.mjs';

// this pass walks the older Sales, for as long as ?try=off goes back to it
process.env.EMBER_OLDER_SALES = '1';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8795), build: !process.argv.includes('--no-build') });
const { admin } = L;
const me = { tag: 'coach', email: `qa-hawkeye-${Date.now()}@example.test`, name: 'Clint Barton' };
const book = ledger();
const trips = [];
const notes = [];
const note = (sev, title, detail) => {
  notes.push({ sev, title, detail });
  console.log(`note ${sev} ${title}: ${detail}`);
};
let pg = null;
const shot = name =>
  pg
    .screenshot({ path: path.join(out, `shots/live-sales.${name}.jpg`), type: 'jpeg', quality: 70, fullPage: true })
    .catch(() => {});
const iso = d => d.toISOString().slice(0, 10);
const hours = h => new Date(Date.now() + h * 36e5);

/* what the seed makes true, for a period that holds all of it */
const WANT = {
  leads: 11,
  contacted: 8, // seven written to, and one whose first reply was a call booked for them (20270207100000)
  booked: 8,
  due: 6,
  showed: 3,
  noShow: 1,
  noout: 2,
  showedLeads: 3,
  wonOfShowed: 2,
  won: 3,
  contracted: 2550,
  collected: 1100,
  refunds: -50,
  pipeline: 2000,
};

try {
  const made = await admin.auth.admin.createUser({ email: me.email, email_confirm: true });
  if (made.error) throw made.error;
  me.id = made.data.user.id;
  pg = await L.signIn(me, { width: 1440, height: 900 });
  await L.coachView(pg);
  const db = await asUser(L, me);
  const ws = me.id;
  const home0 = ((await db.call('sales_home')) || []).find(h => h.ws === ws) || {};

  /* ---------- the seed ---------- */
  const set0 = home0.settings || {};
  await db.call('sales_settings_save', {
    p: {
      ...set0,
      cur: 'EUR',
      calls: { ...(set0.calls || {}), tz: 'Europe/Dublin', types: [{ id: 'disc', n: 'Discovery call', mins: 15 }] },
    },
  });
  const stages = (((await db.call('sales_home')) || []).find(h => h.ws === ws) || {}).stages || [];
  const stage = kind => (stages.find(s => s.kind === kind) || {}).k;
  const names = ['Ava', 'Ben', 'Cara', 'Dan', 'Eve', 'Finn', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit'];
  const srcs = ['ig', 'ig', 'ig', 'ig', 'ig', 'ref', 'ref', 'ref', 'page', 'page', 'gym'];
  const id = {};
  for (let i = 0; i < names.length; i++) {
    const r = await db.call('sales_lead_save', {
      p_ws: ws,
      p_id: null,
      p: { first: names[i], last: 'Ledger', email: `${names[i].toLowerCase()}.ledger@example.test`, src: srcs[i] },
    });
    id[names[i]] = (r && (r.id || (r.lead && r.lead.id))) || r;
  }
  // seven of the eleven have been written to
  for (const n of names.slice(0, 7))
    await db.call('sales_lead_log', {
      p_id: id[n],
      p_kind: 'talk',
      p: { t: `Hi ${n}, thanks for getting in touch`, ch: 'ig', dir: 'us' },
    });
  // eight calls booked: six already due (3 showed, 1 did not, 2 with no answer yet), one cancelled, one to come
  const call = {};
  const callers = ['Ava', 'Ben', 'Cara', 'Dan', 'Eve', 'Finn', 'Gus', 'Hal'];
  for (let i = 0; i < callers.length; i++)
    call[callers[i]] = await db.call('sales_call_book', {
      p_lead: id[callers[i]],
      p: { type: 'disc', at: hours(30 + i * 2).toISOString() },
    });
  for (const [i, n] of ['Ava', 'Ben', 'Cara', 'Dan', 'Eve', 'Finn'].entries()) {
    const up = await admin
      .from('coach_calls')
      .update({ starts_at: hours(-(3 + i)).toISOString() })
      .eq('id', call[n]);
    if (up.error) throw up.error;
  }
  await db.call('sales_call_cancel', { p_id: call.Gus, p_why: 'Away that day' });
  for (const n of ['Ava', 'Ben', 'Cara']) await db.call('sales_call_outcome', { p_id: call[n], p_outcome: 'showed' });
  await db.call('sales_call_outcome', { p_id: call.Dan, p_outcome: 'no_show' });
  // of the three who showed: two said yes on the call, one was made an offer worth 1,300
  await db.call('sales_call_close', { p_id: call.Ava, p: { result: 'won', value: '1200', offer: '12 weeks' } });
  await db.call('sales_call_close', { p_id: call.Ben, p: { result: 'won', value: '900', offer: '8 weeks' } });
  await db.call('sales_call_close', {
    p_id: call.Cara,
    p: { result: 'offer', value: '1300', offer: '12 weeks', due: iso(hours(72)) },
  });
  // a third yes with no call at all, moved by hand
  await db.call('sales_lead_move', { p_id: id.Ivy, p_to: stage('won'), p: { value: '450' } });
  // what is standing: Hal has a call to come and is expected to be worth 700; Jo is only talking, worth 999
  await db.call('sales_lead_save', { p_ws: ws, p_id: id.Hal, p: { first: 'Hal', last: 'Ledger', value: '700' } });
  await db.call('sales_lead_save', { p_ws: ws, p_id: id.Jo, p: { first: 'Jo', last: 'Ledger', value: '999' } });
  await db.call('sales_lead_move', { p_id: id.Kit, p_to: stage('lost'), p: { why: 'price' } });
  await db.call('sales_lead_move', { p_id: id.Gus, p_to: stage('nurture'), p: { back: iso(hours(24 * 30)) } });
  // money in: 400 and 300 on the first sale, 450 on the third, and 50 given back
  const sale = async n => {
    const s = await db.call('sales_sale', { p_lead: id[n] });
    return (s && (s.id || (s.sale && s.sale.id))) || null;
  };
  const sA = await sale('Ava'),
    sI = await sale('Ivy');
  await db.call('sales_pay_put', { p_sale: sA, p: { amount: '400', on: iso(new Date()), how: 'bank' } });
  await db.call('sales_pay_put', { p_sale: sA, p: { amount: '300', on: iso(new Date()), how: 'bank' } });
  await db.call('sales_pay_put', { p_sale: sI, p: { amount: '450', on: iso(new Date()), how: 'cash' } });
  await db.call('sales_pay_put', {
    p_sale: sA,
    p: { amount: '-50', on: iso(new Date()), how: 'bank', note: 'Refund' },
  });

  /* ---------- the rows themselves ---------- */
  const t = async (table, q = x => x) => (await q(admin.from(table).select('*').eq('ws', ws))).data || [];
  const leads = await t('coach_leads'),
    calls = await t('coach_calls'),
    sales = await t('coach_sales'),
    pays = await t('coach_sale_payments');
  const past = c => new Date(c.starts_at) < new Date() && !c.cancelled_at;
  const rows = {
    leads: leads.length,
    contacted: leads.filter(l => l.first_touch).length,
    booked: calls.length,
    due: calls.filter(past).length,
    showed: calls.filter(c => past(c) && c.outcome === 'showed').length,
    noout: calls.filter(c => past(c) && !c.outcome).length,
    won: sales.filter(s => !s.void_at).length,
    contracted: sales.filter(s => !s.void_at).reduce((a, s) => a + +s.value, 0),
    collected: pays.reduce((a, p) => a + +p.amount, 0),
    pipeline: leads
      .filter(l => ['booked', 'showed', 'offer'].includes(l.kind))
      .reduce((a, l) => a + +(l.value || 0), 0),
  };

  /* ---------- the function every figure is meant to come from ---------- */
  const from = iso(hours(-24 * 40)),
    to = iso(hours(24));
  const fig =
    ((await db.call('sales_figures', { p_ws: ws, p_from: from, p_to: iso(new Date()), p_by: '' })).rows || [])[0] || {};
  const bySrc =
    (await db.call('sales_figures', { p_ws: ws, p_from: from, p_to: iso(new Date()), p_by: 'src' })).rows || [];
  void to;

  /* ---------- Sales: the report ---------- */
  await L.fresh(pg, true);
  await closeSheets(pg);
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#slPage', { timeout: 20000 });
  await act(pg, 'slView', { v: 'report' });
  await pg.waitForSelector('#slrTop', { timeout: 20000 });
  await pg.selectOption('#slrP', 'tq');
  await pg.waitForSelector('#slrFunnel', { timeout: 20000 });
  await settle(pg, 800);
  await shot('report');
  const step = async k => num(await words(pg, `#slrFunnel .slr-step[data-k="${k}"] b`));
  const rate = async k => nOf(await words(pg, `#slrRates .slr-rate[data-k="${k}"]`));
  const rep = {
    leads: await step('leads'),
    contacted: await step('contacted'),
    booked: await step('booked'),
    showed: await step('showed'),
    won: await step('won'),
    show: await rate('show'),
    close: await rate('close'),
  };
  const moneyText = (await words(pg, '#slrMoney')) || '';
  const after = label => {
    const m = moneyText.match(new RegExp(label + '[^€\\-\\d]*(-?\\s?€\\s?[\\d,]+(?:\\.\\d+)?)'));
    return m ? num(m[1]) : undefined;
  };
  rep.contracted = after('Agreed');
  rep.collected = after('Collected');
  rep.pipeline = after('Standing in the pipeline');
  const srcRows = await pg.$$eval('#slrParts tbody tr', trs =>
    trs.map(tr => [tr.dataset.k, +tr.children[1].innerText]),
  );

  /* ---------- Sales: Today's four figures (this month so far) ---------- */
  await act(pg, 'slView', { v: 'today' });
  await pg.waitForSelector('#slToday', { timeout: 20000 });
  await pg.waitForSelector('#slFigs', { timeout: 8000 }).catch(() => {});
  await shot('today');
  const tf = async k => num(await words(pg, `#slFigs .slf-c[data-k="${k}"] b`));
  const tod = {
    leads: await tf('leads'),
    showed: await tf('showed'),
    won: await tf('won'),
    collected: await tf('cash'),
  };
  // Today's row is the calendar month: only compare when the whole seed sits inside it
  const month = iso(new Date()).slice(0, 7);
  const inMonth = calls.every(
    c => c.cancelled_at || new Date(c.starts_at) > new Date() || c.starts_at.slice(0, 7) === month,
  );

  /* ---------- Sales: the board ---------- */
  await act(pg, 'slView', { v: 'board' });
  await pg.waitForSelector('#slBoard', { timeout: 20000 });
  await settle(pg, 500);
  await shot('board');
  const cols = await pg.$$eval('#slBoard [data-stage]', els =>
    els.map(e => ({
      k: e.dataset.stage,
      n: +((e.querySelector('.tn') || {}).innerText || 0),
      text: e.innerText.replace(/\s+/g, ' ').slice(0, 160),
    })),
  );
  const boardTotal = cols.reduce((a, c) => a + c.n, 0);
  const tw = await twins(pg);
  if (tw.length) note('P1', 'Two things on the board carry one id', JSON.stringify(tw));

  /* ---------- Coach Command, Business half ---------- */
  await act(pg, 'tab', { tab: 'home' });
  await act(pg, 'cmHalf', { h: 'b' });
  await settle(pg, 600);
  if (await pg.locator('#bkP').count()) await pg.selectOption('#bkP', 'tq').catch(() => {});
  await settle(pg, 2500);
  await shot('command');
  const tile = async k => await words(pg, `#bkTiles .bk-t[data-k="${k}"]`);
  const cmd = {};
  for (const k of ['leads', 'calls', 'show', 'close', 'contracted', 'cash']) cmd[k] = await tile(k);
  const cmdShow = cmd.show ? nOf(cmd.show) : undefined,
    cmdClose = cmd.close ? nOf(cmd.close) : undefined;

  /* ---------- Money ---------- */
  // the figures and every payment are under Results
  await act(pg, 'mnOpen', { v: 'results' });
  await settle(pg, 1200);
  await shot('money');
  const money = (await words(pg, '#mnPage')) || (await words(pg, '#main')) || '';
  const moneyHas = v => new RegExp(`€\\s?${v.toLocaleString('en-IE')}\\b`).test(money);

  /* ---------- the ledger ---------- */
  book.figure('New leads', WANT.leads, {
    'the rows': rows.leads,
    sales_figures: +fig.leads,
    'Sales report': rep.leads,
    'Sales board (all columns)': boardTotal,
    'Coach Command': cmd.leads == null ? undefined : num(cmd.leads),
  });
  book.figure('Leads answered', WANT.contacted, {
    'the rows': rows.contacted,
    sales_figures: +fig.contacted,
    'Sales report': rep.contacted,
  });
  book.figure('Calls booked', WANT.booked, {
    'the rows': rows.booked,
    sales_figures: +fig.booked,
    'Sales report': rep.booked,
    'Coach Command': cmd.calls == null ? undefined : num(cmd.calls),
  });
  book.figure('Calls that showed', WANT.showed, {
    'the rows': rows.showed,
    sales_figures: +fig.showed,
    'Sales report': rep.showed,
  });
  book.figure(
    'Show rate (showed of the calls due that have an answer)',
    [WANT.showed, WANT.due - WANT.noout],
    {
      sales_figures: [+fig.showed, +fig.due - +fig.noout],
      'Sales report': rep.show || undefined,
      'Coach Command': cmdShow || undefined,
    },
    'The plan: calls with no outcome are left out of the rate and counted beside it.',
  );
  book.figure(
    'Close rate (said yes, of those whose first call showed)',
    [WANT.wonOfShowed, WANT.showedLeads],
    {
      sales_figures: [+fig.wonOfShowed, +fig.showedLeads],
      'Sales report': rep.close || undefined,
      'Coach Command': cmdClose || undefined,
    },
    'Under five the screens show the counts ("2 of 3"), which is what is compared.',
  );
  book.figure('Sales (said yes)', WANT.won, { 'the rows': rows.won, sales_figures: +fig.won, 'Sales report': rep.won });
  book.figure('Agreed (contract value)', WANT.contracted, {
    'the rows': rows.contracted,
    sales_figures: +fig.contracted,
    'Sales report': rep.contracted,
    'Coach Command': cmd.contracted == null ? undefined : num(cmd.contracted),
  });
  book.figure('Collected (payments less refunds)', WANT.collected, {
    'the rows': rows.collected,
    sales_figures: +fig.collected,
    'Sales report': rep.collected,
    'Coach Command': cmd.cash == null ? undefined : num(cmd.cash),
    Money: moneyHas(WANT.collected) ? WANT.collected : undefined,
  });
  book.figure('Standing in the pipeline (expected)', WANT.pipeline, {
    'the rows': rows.pipeline,
    sales_figures: +fig.pipeline,
    'Sales report': rep.pipeline,
  });
  const srcWant = { ig: 5, ref: 3, page: 2, gym: 1 };
  for (const [k, n] of Object.entries(srcWant))
    book.figure(`Leads from "${k}"`, n, {
      sales_figures: +((bySrc.find(r => r.k === k) || {}).leads || 0),
      'Sales report': (srcRows.find(r => r[0] === k) || [])[1],
    });
  if (inMonth) {
    book.figure('Today: new leads this month', WANT.leads, { "Today's figures": tod.leads ?? undefined });
    book.figure('Today: calls held this month', WANT.showed, { "Today's figures": tod.showed ?? undefined });
    book.figure('Today: collected this month', WANT.collected, { "Today's figures": tod.collected ?? undefined });
  } else
    note('P3', "Today's figures not compared", 'The seed crosses a month end today, so the month row was left out.');

  /* ---------- saved and read back, on a lead's page ---------- */
  const leadRow = async () => (await admin.from('coach_leads').select('*').eq('id', id.Jo).single()).data || {};
  const openJo = async () => {
    await closeSheets(pg);
    await L.coachView(pg);
    await act(pg, 'tab', { tab: 'biz' });
    await pg.waitForSelector('#slPage', { timeout: 20000 });
    await act(pg, 'slLeadOpen', { id: id.Jo });
    await pg.waitForSelector('#slOne', { timeout: 20000 });
    await settle(pg, 500);
  };
  await openJo();
  await shot('lead');
  const TRY = {
    last: 'Barton',
    phone: '+353 87 000 0199',
    email: 'jo.changed@example.test',
    value: '1234',
    tags: 'runner, hawkeye',
  };
  const col = { last: 'last', phone: 'phone', email: 'email', value: 'value', tags: 'tags' };
  for (const [k, v] of Object.entries(TRY)) {
    const sel = `#slDetails [data-slf="${k}"]`;
    if (!(await pg.locator(sel).count())) {
      note('P2', `A lead's page has no "${k}" field`, 'The plan lists it among a lead\u2019s fields.');
      continue;
    }
    const flat = x => (Array.isArray(x) ? x.join(', ') : String(x == null ? '' : x)).replace(/\s+/g, ' ').trim();
    trips.push(
      await roundTrip(pg, {
        name: `a lead's ${k}`,
        want: k === 'phone' ? v.replace(/\s/g, '') : v,
        change: async () => {
          await pg.fill(sel, v);
          await pg.locator(sel).blur();
          await settle(pg, 900);
        },
        stored: async () => {
          const got = flat((await leadRow())[col[k]]);
          return k === 'phone' ? got.replace(/\s/g, '') : k === 'value' ? String(+got) : got;
        },
        reopen: openJo,
        read: async () => {
          const got = (await pg.locator(sel).count()) ? await pg.inputValue(sel) : null;
          return got == null
            ? null
            : k === 'phone'
              ? got.replace(/\s/g, '')
              : k === 'value'
                ? String(+got.replace(/,/g, ''))
                : got;
        },
      }),
    );
  }
  if (!trips.length)
    note(
      'P2',
      'No field on a lead’s page could be tried',
      `Fields found: ${fields.map(f => f.id).join(', ') || 'none'}`,
    );
} catch (e) {
  note(
    'P0',
    'The live pass stopped',
    String((e && e.stack) || e)
      .split('\n')
      .slice(0, 3)
      .join(' | '),
  );
  if (pg) await shot('stopped');
} finally {
  if (me.id) await admin.auth.admin.deleteUser(me.id).catch(() => {});
  fs.writeFileSync(
    path.join(out, 'live-sales.json'),
    JSON.stringify(
      { at: new Date().toISOString(), want: WANT, ledger: book.lines, trips, notes, errors: (pg && pg.qaErrors) || [] },
      null,
      1,
    ),
  );
  await L.stop();
}
const bad = book.lines.filter(l => l.state === 'disagree').length,
  gap = book.lines.filter(l => l.state === 'not-shown').length;
console.log(
  `\nLedger: ${book.lines.length} figures, ${bad} disagree, ${gap} not shown somewhere. Saved and read back: ${trips.filter(t => t.ok).length} of ${trips.length}.`,
);
process.exit(0);
