/* ---------- a client's term and fee, and payments the coach logs (Money round 1) ----------
   Build-plan threads 14 and 39, approved by the owner 15 Dec 2026 (https://claude.ai/artifact/Y7T4fR4eto2bEjiqYKtjYc).
   The rules are in terms.js; the server keeps terms in client_terms and payments in coach_sale_payments, and counts
   every figure in money_figures (supabase/migrations/20270109100000_client_terms.sql).

   What is here: the Term and fee card in a client's Billing (Notes tab), the sheet that sets a term, Log a payment
   (from Billing, the command bar and a client's row), the Term, Renews and Fee columns of the clients table and its
   "Renewal due" filter, setting a term for several clients at once, and the sample clients' sample terms.

   The rules: every amount is the coach's own and says Typed in; a term is the coach's own record and is never
   sent to the client, Ember AI or a widget; a sample client's term and payments are invented on the device, marked
   Sample and never stored or counted; nobody is given a term for coaching themselves. With an account only; the
   browser test stands in for the server with window.__termStand, honoured only in the device-only mode. */
const TRN = {
  at: 0, // when the coach's terms were last read
  busy: null,
  rows: [], // every term of the coach's, newest first
  paid: {}, // term id -> what has been paid towards it
  pays: [], // the coach's payments, newest first: the one ledger, typed in and from Stripe (money_ledger)
  owed: [], // the one schedule of what is owed (money_owed): a sale's plan parts and fee periods, each once
  sample: {}, // sample client id -> { terms, pays }, on this device only
  offers: [], // B4: what Sales sells, ids and names (money_offers)
  ahead: [], // round two: the schedule read 31 days ahead (money_owed_ahead), for This month and Coming in
  del: '', // a term waiting for a second tap to be removed
};
const trmStand = () => !Store.durable && guided() && !!window.__termStand;
const trmServer = () => coachingOn() || trmStand();
/* typed money is shown on the web only: inside the phone apps a term shows its dates and counts, never an amount */
const trmCash = () => !isNative();
/* who can have a term: a client of the coach's, never the coach as their own client */
const trmCan = c =>
  !!c &&
  guided() &&
  c.kind !== 'me' &&
  !c.self &&
  (c.kind === 'sample' || (trmServer() && (c.kind === 'manual' || (c.kind === 'live' && !!c.link))));
/* the key a term is filed under: the link for a client with an account, the coach's own id for one by hand */
const trmRef = c => (c.kind === 'live' ? c.link : c.kind === 'manual' ? 'h:' + c.id : 's:' + c.id);
const trmFmt = k => {
  if (!k) return '';
  const d = pdate(k),
    s = d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
  return d.getFullYear() === new Date().getFullYear() ? s : s + ' ' + d.getFullYear();
};

/* ---------- reading and writing ---------- */
const trmRpc = async (fn, args) => {
  if (trmStand()) return window.__termStand[fn](args || {});
  const { data, error } = await (await supabaseClient()).rpc(fn, args || {});
  if (error) throw error;
  return data;
};
async function trmLoad(force) {
  if (!trmServer()) return;
  if (TRN.busy) return TRN.busy;
  if (!force && TRN.at && Date.now() - TRN.at < 60e3) return;
  TRN.busy = (async () => {
    try {
      // the stand-in of an older test may offer only money_pays: the ledger and the schedule then come from it
      const stand = trmStand() ? window.__termStand : null,
        [rows, pays, owed] = await Promise.all([
          trmRpc('client_terms_mine'),
          stand && !stand.money_ledger
            ? trmRpc('money_pays', { p_from: '2000-01-01', p_to: addDays(today(), 1) })
            : trmRpc('money_ledger', { p_from: '2000-01-01', p_to: addDays(today(), 1) }),
          stand && !stand.money_owed ? Promise.resolve(null) : trmRpc('money_owed'),
        ]);
      TRN.rows = (rows || []).map(r => r.term || r);
      TRN.paid = Object.fromEntries((rows || []).map(r => [(r.term || r).id, Number(r.paid) || 0]));
      TRN.pays = (pays || []).map(p => ({ ...p, amount: Number(p.amount) }));
      TRN.owed = owed
        ? owed.map(o => ({ ...o, amount: Number(o.amount), left: Number(o.left), late: Number(o.late) }))
        : owedRows(TRN.rows, TRN.pays, [], today());
      // round two: the schedule a month ahead, for This month and Coming in; a stand-in without it, or an older
      // server, is counted here from the same rules
      const ahead =
        stand && !stand.money_owed_ahead ? null : await trmRpc('money_owed_ahead', { p_days: 31 }).catch(() => null);
      TRN.ahead = Array.isArray(ahead)
        ? ahead.map(o => ({ ...o, amount: Number(o.amount), left: Number(o.left), late: Number(o.late) }))
        : owedRows(TRN.rows, TRN.pays, [], addDays(today(), 31));
      TRN.offers = await trmRpc('money_offers').catch(() => []);
      if (!Array.isArray(TRN.offers)) TRN.offers = [];
      TRN.at = Date.now();
      if (typeof mndSweep === 'function') mndSweep();
      if (typeof trmShareAll === 'function') trmShareAll(); // B1: what a client is shown follows a change
    } catch (e) {
      TRN.at = Date.now() - 50e3; // try again in a little while
    } finally {
      TRN.busy = null;
    }
  })();
  return TRN.busy;
}
/* read once when first needed, then draw again */
function trmWant() {
  if (TRN.at || TRN.busy || !trmServer()) return;
  trmLoad().then(() => {
    trmRedraw();
    // Command, To do, the bell, the Clients table and a client's page read Money's alerts too: once the first
    // read is in and there is something to say, they are drawn again (render keeps a box being typed in)
    if (TRN.at && typeof mnAlertsNow === 'function' && mnAlertsNow().length && isCoach()) {
      drawSoon();
      if (CC && typeof renderClient === 'function') renderClient();
    }
  });
}
function trmRedraw() {
  const mn = $('#mnTyped');
  if (mn) mn.outerHTML = trmMoneyCard();
  const mb = $('#mnBody');
  if (mb) mb.outerHTML = mnPageBody();
  if (S.tab === 'clients' && typeof cdRedrawRows === 'function' && $('#cdMainAt')) cdRedrawRows();
  const b = $('#trmCard');
  if (b && CC) {
    const c = getClient(CC);
    if (c) b.outerHTML = termCard(c);
  }
}

/* ---------- a sample client's term, invented on the device ---------- */
const SAMPLE_TERMS = [
  // a rolling monthly fee, paid every month but this one
  { kind: 'rolling', every: 'month', fee: 150, ago: 95, paidN: 3 },
  // a 12-week block paid in full, ending this week: a renewal due
  { kind: 'weeks', len: 12, every: 'full', fee: 450, ago: 80, paidN: 1 },
  // three months, monthly, ending in a few weeks
  { kind: 'months', len: 3, every: 'month', fee: 120, ago: 70, paidN: 3 },
  // a weekly fee
  { kind: 'rolling', every: 'week', fee: 40, ago: 30, paidN: 4 },
];
/* B4: what Sales sells, as Money reads it (money_offers: ids and names only); the Sample clients' two made-up ones */
const TRM_SAMPLE_OFFERS = [
  { id: 'o12wk', n: '12 weeks of coaching' },
  { id: 'omon', n: 'Monthly coaching' },
];
const trmOffers = c => (c && c.kind === 'sample' ? TRM_SAMPLE_OFFERS : TRN.offers || []);
function trmSample(c) {
  if (TRN.sample[c.id]) return TRN.sample[c.id];
  const i = Math.max(0, parseInt(String(c.id).replace(/\D/g, ''), 10) || 0) % SAMPLE_TERMS.length,
    s = SAMPLE_TERMS[i],
    starts_on = addDays(today(), -s.ago),
    t = {
      id: 'st:' + c.id,
      client_ref: trmRef(c),
      name: c.name,
      starts_on,
      kind: s.kind,
      len: s.len || null,
      ends_on: termEnd(starts_on, s.kind, s.len || 0),
      fee: s.fee,
      currency: 'EUR',
      every: s.every,
      note: '',
      offer_id: s.kind === 'rolling' ? 'omon' : 'o12wk',
      sample: true,
    },
    due = dueDates(t, today()),
    pays = due.slice(0, s.paidN).map((d, k) => ({
      id: 'sp:' + c.id + ':' + k,
      term_id: t.id,
      client_ref: t.client_ref,
      kind: 'fee',
      paid_on: d,
      amount: s.fee,
      currency: 'EUR',
      how: k % 2 ? 'revolut' : 'bank',
      src: 'typed',
      sample: true,
    }));
  return (TRN.sample[c.id] = { terms: [t], pays: pays.reverse() });
}

/* ---------- what is held for one client ---------- */
function termsOf(c) {
  if (!trmCan(c)) return [];
  if (c.kind === 'sample') return trmSample(c).terms;
  trmWant();
  const ref = trmRef(c);
  return TRN.rows.filter(t => t.client_ref === ref);
}
const termOf = c => termsOf(c).find(t => !t.ended_on) || null;
function paysOf(c) {
  if (!trmCan(c)) return [];
  if (c.kind === 'sample') return trmSample(c).pays;
  const ref = trmRef(c);
  return TRN.pays.filter(p => p.client_ref === ref);
}
const paidTo = (c, t) =>
  c.kind === 'sample'
    ? trmSample(c)
        .pays.filter(p => p.term_id === t.id)
        .reduce((s, p) => s + p.amount, 0)
    : TRN.paid[t.id] || 0;
/* what one term is owed: from the one schedule for a real client (so a sale's plan is counted once), else as
   before for a sample client */
function trmOwedOn(c, t, d) {
  if (c.kind === 'sample' || !TRN.at) return owedOn(t, paidTo(c, t), d);
  const rows = (TRN.owed || []).filter(o => o.client_ref === t.client_ref && o.due <= d),
    out = rows.reduce((a, o) => a + (o.currency === t.currency ? o.left : 0), 0),
    missed = rows.reduce((a, o) => a + (o.currency === t.currency ? o.late : 0), 0);
  return { out: Math.round(out * 100) / 100, missed: Math.round(missed * 100) / 100 };
}
/* one line for the header of a client's page: where the term stands, when it is near its end or past it */
function trmWhere(c) {
  const t = termOf(c);
  if (!t) return '';
  const b = renewBand(t, today());
  if (b === 'over') return 'Term ended ' + trmFmt(t.ends_on) + ', nothing recorded';
  if (b) return (t.every === 'full' || !t.fee ? 'Term ends ' : 'Renews ') + trmFmt(t.ends_on);
  return '';
}

/* ---------- the card in Billing ---------- */
function termCard(c) {
  if (!trmCan(c)) return '';
  const first = esc(c.name.split(' ')[0]),
    t = termOf(c),
    sample = c.kind === 'sample',
    loading = !sample && !TRN.at,
    mark = sample ? '<span class="pill">Sample</span>' : '<span class="pill">Typed in</span>';
  if (loading)
    return `<section class="card stack" id="trmCard" data-tour="client.term"><h2>Term and fee</h2><div class="busy"><div class="spinner"></div>Reading</div></section>`;
  const pz = !t && typeof trmPausedOf === 'function' ? trmPausedOf(c) : null;
  if (pz) return trmPausedCard(c, pz);
  if (!t)
    return `<section class="card stack" id="trmCard" data-tour="client.term"><div class="between"><h2>Term and fee</h2></div><p class="small muted">No term set for ${first} yet. Add when they started, how long for and what they pay, and their renewal and what is owed follow from it. Only you see it.</p><div class="row" style="gap:var(--s2);flex-wrap:wrap"><button class="btn sm" data-act="trmEdit" data-c="${esc(c.id)}">Set a term</button>${paysOf(c).length || !trmCash() ? '' : `<button class="btn sm ghost" data-act="trmPay" data-c="${esc(c.id)}">Log a payment</button>`}</div>${trmPaysHtml(c)}</section>`;
  const d = today(),
    o = trmOwedOn(c, t, d),
    rn = renewsOn(t, d),
    band = renewBand(t, d),
    old = termsOf(c).filter(x => x.ended_on),
    row = (k, v, id = '') =>
      `<div class="trm-r"${id ? ` id="${id}"` : ''}><span class="muted">${k}</span><b>${v}</b></div>`;
  return `<section class="card stack" id="trmCard" data-tour="client.term"><div class="between"><h2>Term and fee</h2>${mark}</div>
    <div class="trm-g">
      ${row('Started', esc(trmFmt(t.starts_on)))}
      ${row('Term', t.kind === 'rolling' ? 'Rolling' : esc(t.len + ' ' + (t.kind === 'weeks' ? 'week' : 'month') + (t.len === 1 ? '' : 's')))}
      ${rn ? row(t.kind === 'rolling' ? 'Next due' : 'Ends', esc(trmFmt(rn)) + (band === 'over' ? ' <span class="pill bad">Passed</span>' : band ? ` <span class="pill gold">${band === '7' ? 'This week' : 'Soon'}</span>` : ''), 'trmEnds') : ''}
      ${trmCash() ? row('Fee', t.fee ? esc(feeWords(t)) : '<span class="muted">None set</span>', 'trmFeeRow') : ''}
      ${t.fee && trmCash() ? row('Owed', o.out ? esc(amountWords(o.out, t.currency)) + (o.missed ? ` <span class="pill bad">${o.missed === o.out ? 'Late' : esc(amountWords(o.missed, t.currency)) + ' late'}</span>` : '') : 'Nothing', 'trmOwed') : ''}
    </div>
    ${t.note ? `<p class="small" style="white-space:pre-wrap">${esc(t.note)}</p>` : ''}
    ${band === 'over' ? `<p class="small" id="trmOver">${first}'s term ended ${esc(trmFmt(t.ends_on))} and nothing is recorded yet. Say what happened: renewed, talking about it, or not renewing.</p>` : ''}
    ${trmOutcomeLine(c, t)}
    ${typeof trmPauseLine === 'function' ? trmPauseLine(c, t) : ''}
    ${typeof trmShowHtml === 'function' ? trmShowHtml(c) : ''}
    <div class="row" style="gap:var(--s2);flex-wrap:wrap">${trmCash() ? `<button class="btn sm" data-act="trmPay" data-c="${esc(c.id)}">Log a payment</button>` : ''}<button class="btn sm ghost" data-act="trmEdit" data-c="${esc(c.id)}">Change</button>${typeof trmPauseBtn === 'function' ? trmPauseBtn(c, t) : ''}${typeof trmAskBtn === 'function' ? trmAskBtn(c, t) : ''}</div>
    ${old.length ? `<details class="trm-old"><summary class="small">Earlier fees (${old.length})</summary>${old.map(x => `<div class="trm-r small"><span class="muted">${esc(trmFmt(x.starts_on))} to ${esc(trmFmt(x.ended_on))}</span><span>${trmCash() ? esc(feeWords(x) || 'No fee') : x.fee ? 'Fee' : 'No fee'}${x.closed === 'left' ? ' · left' : x.closed === 'paused' ? ' · paused' : ''}</span></div>`).join('')}</details>` : ''}
    ${trmPaysHtml(c)}
    <p class="tiny muted">Only you see this. Figures are what you typed in${paysOf(c).some(p => p.src === 'stripe') ? ' and what Stripe took' : ''}${sample ? '; a sample client’s are made up on this device' : ''}.</p></section>`;
}
function trmPaysHtml(c) {
  const list = paysOf(c);
  if (!list.length) return '';
  if (!trmCash())
    return `<p class="small muted" id="trmPays">${list.length} payment${list.length === 1 ? '' : 's'} logged. Amounts are on Ember on the web.</p>`;
  const word = k => (PAY_HOW.find(h => h[0] === k) || [0, ''])[1];
  return `<div class="grp">Payments</div><div class="trm-pays" id="trmPays">${list
    .slice(0, 6)
    .map(
      p =>
        `<div class="trm-p"><span class="grow"><b class="tn">${esc(amountWords(p.amount, p.currency))}</b> <span class="small muted">${esc(trmFmt(p.paid_on))}${word(p.how) ? ' · ' + esc(word(p.how)) : ''}${p.kind && p.kind !== 'fee' ? ' · ' + esc((PAY_FOR.find(f => f[0] === p.kind) || [0, p.kind])[1].toLowerCase()) : ''}${p.ref ? ' · Ref ' + esc(p.ref) : ''}</span>${p.note ? `<span class="tiny muted trm-pn">${esc(p.note)}</span>` : ''}</span>${p.sale_id || p.sample || p.src === 'stripe' ? (p.src === 'stripe' ? '<span class="pill">From Stripe</span>' : '') : `<button class="link small" data-act="trmPayDrop" data-id="${esc(p.id)}">Remove</button>`}</div>`,
    )
    .join(
      '',
    )}</div>${list.length > 6 ? `<p class="tiny muted">And ${list.length - 6} more.</p>` : ''}<p class="tiny muted">${esc(trmMoneyWords(paidAll(list)))} in all${list.length > 1 ? ', ' + list.length + ' payments' : ''}.</p>`;
}
const paidAll = list => {
  const o = {};
  list.forEach(p => (o[p.currency || 'EUR'] = (o[p.currency || 'EUR'] || 0) + p.amount));
  return o;
};

/* ---------- setting a term ---------- */
const TRE = { c: '', f: null };
A.trmEdit = ({ c: id }) => {
  const c = getClient(id || CC);
  if (!trmCan(c)) return;
  const t = termOf(c);
  TRE.c = c.id;
  TRE.f = t
    ? { ...t, fee: t.fee == null ? '' : String(t.fee) }
    : {
        starts_on: c.kind === 'live' ? cgSince(c) || today() : today(),
        kind: 'rolling',
        len: 12,
        fee: '',
        currency: CO.trmCur || 'EUR',
        every: 'month',
        note: '',
      };
  openSheet(
    `${sh((t ? 'Term and fee for ' : 'A term for ') + c.name.split(' ')[0])}<div class="sheet-b" id="trmForm">${trmFormHtml(!!t)}</div><div class="sheet-f"><button class="btn" data-act="trmSave" id="trmGo">Save</button></div>`,
  );
};
/* when a client with an account accepted, as a date; '' when not known */
const cgSince = c => {
  const l = (CG.links || []).find(x => x.id === c.link);
  return l && l.accepted_at ? dkey(new Date(l.accepted_at)) : '';
};
function trmFormHtml(has) {
  const f = TRE.f,
    opt = (list, v) =>
      list.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<label class="f">Started<input class="inp" type="date" id="trmStart" value="${esc(f.starts_on)}" data-on="trmF"></label>
    <div class="two"><label class="f">How long<select class="inp" id="trmKind" data-on="trmF">${opt(TERM_KINDS, f.kind)}</select></label>
      <label class="f ${f.kind === 'rolling' ? 'hide' : ''}" id="trmLenF">${f.kind === 'months' ? 'Months' : 'Weeks'}<input class="inp" type="number" inputmode="numeric" min="1" max="260" id="trmLen" value="${esc(f.len || '')}" data-on="trmF"></label></div>
    <p class="tiny muted" id="trmEndW">${esc(trmEndWords())}</p>
    ${
      trmCash()
        ? `<div class="two"><label class="f">Fee<input class="inp" id="trmFee" inputmode="decimal" placeholder="Optional" maxlength="12" value="${esc(f.fee)}" data-on="trmF"></label>
      <label class="f">Paid<select class="inp" id="trmEvery" data-on="trmF">${opt(
        TERM_EVERY.filter(e => f.kind !== 'rolling' || e[0] !== 'full'),
        f.every,
      )}</select></label></div>
    <label class="f">Currency<select class="inp" id="trmCur" data-on="trmF">${opt(
      CURRENCIES.map(([k, s]) => [k, s + ' ' + k]),
      f.currency,
    )}</select></label>`
        : `<p class="tiny muted">The fee is set and changed on Ember on the web.</p>`
    }
    ${(o =>
      o.length
        ? `<label class="f">Offer<select class="inp" id="trmOffer" data-on="trmF"><option value="">None</option>${o
            .map(x => `<option value="${esc(x.id)}" ${x.id === f.offer_id ? 'selected' : ''}>${esc(x.n)}</option>`)
            .join('')}</select></label>`
        : '')(trmOffers(getClient(TRE.c)))}
    <label class="f">Note<textarea class="inp" id="trmNote" rows="2" maxlength="500" placeholder="Optional, for you">${esc(f.note || '')}</textarea></label>
    <p class="tiny muted">${has ? 'Changing the fee keeps the old one with its dates, so your figures stay right. ' : ''}Only you see this: it is never sent to your client or to Ember AI.</p>
    ${has ? `<button class="link small" data-act="trmDrop" style="align-self:flex-start">${TRN.del === TRE.f.id ? 'Tap again to remove this term' : 'Remove this term'}</button>` : ''}`;
}
function trmEndWords() {
  const f = TRE.f;
  if (f.kind === 'rolling') return 'Rolling until you or they stop.';
  const n = r0(num(f.len)),
    e = n >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(f.starts_on) ? termEnd(f.starts_on, f.kind, n) : '';
  return e ? 'Ends ' + trmFmt(e) + '.' : '';
}
const trmRead = () => {
  const v = id => ($('#' + id) ? $('#' + id).value : undefined);
  const f = TRE.f;
  f.starts_on = v('trmStart') ?? f.starts_on;
  f.kind = v('trmKind') ?? f.kind;
  f.len = v('trmLen') ?? f.len;
  f.fee = v('trmFee') ?? f.fee;
  f.every = v('trmEvery') ?? f.every;
  f.currency = v('trmCur') ?? f.currency;
  f.note = v('trmNote') ?? f.note;
  f.offer_id = v('trmOffer') ?? f.offer_id;
};
I.trmF = (_, el) => {
  const kind = TRE.f.kind;
  trmRead();
  if (TRE.f.kind === 'rolling' && TRE.f.every === 'full') TRE.f.every = 'month';
  if (el && el.id === 'trmKind' && kind !== TRE.f.kind) {
    // the form changes shape: draw it again, keeping what was typed
    $('#trmForm').innerHTML = trmFormHtml(!!termOf(getClient(TRE.c)));
    return;
  }
  const w = $('#trmEndW');
  if (w) w.textContent = trmEndWords();
};
A.trmSave = async () => {
  const c = getClient(TRE.c);
  if (!c) return closeSheet();
  trmRead();
  const r = cleanTerm(TRE.f, today());
  if (!r.ok) return toast(r.err);
  const was = termOf(c),
    go = $('#trmGo');
  if (c.kind === 'sample') {
    // a sample client's term changes on this device only
    const s = trmSample(c);
    s.terms[0] = { ...s.terms[0], ...r.p, offer_id: TRE.f.offer_id || null };
    closeSheet();
    toast('Saved on this device. A sample client is never sent anywhere.');
    return trmRedraw();
  }
  if (go) go.disabled = true;
  try {
    const row = await trmRpc('client_term_put', {
      p: {
        ...r.p,
        ...(was ? { id: was.id } : c.kind === 'live' ? { link_id: c.link } : { client_ref: trmRef(c) }),
        name: shortName(c.name),
      },
    });
    // B4: the offer it names, set apart so an older server without it still saves the term
    const want = TRE.f.offer_id || '';
    if ($('#trmOffer') && row && row.id && want !== (row.offer_id || ''))
      await trmRpc('client_term_offer', { p_id: row.id, p_offer: want }).catch(() => null);
    if (CO.trmCur !== r.p.currency) {
      CO.trmCur = r.p.currency; // what the next term or new client starts with
      saveCO();
    }
    await trmLoad(true);
    closeSheet();
    toast(was ? 'Term saved' : 'Term set');
    trmRedraw();
  } catch (e) {
    if (go) go.disabled = false;
    toast(
      e && /open/.test(e.message || '')
        ? 'There is already a term for them. Close this and change that one.'
        : 'That did not save. Check your connection and try again.',
    );
  }
};
A.trmDrop = async () => {
  const c = getClient(TRE.c),
    t = c && termOf(c);
  if (!t) return;
  if (TRN.del !== t.id) {
    TRN.del = t.id;
    $('#trmForm').innerHTML = trmFormHtml(true);
    return;
  }
  TRN.del = '';
  if (c.kind === 'sample') {
    delete TRN.sample[c.id];
    closeSheet();
    return trmRedraw();
  }
  try {
    await trmRpc('client_term_drop', { p_id: t.id });
    await trmLoad(true);
    closeSheet();
    toast('Term removed. Its payments are kept.');
    trmRedraw();
  } catch (e) {
    toast('That did not go through. Try again.');
  }
};

/* ---------- logging a payment ---------- */
const TRP = { c: '' };
A.trmPay = ({ c: id, amt, for: fk, cur }) => {
  const c = getClient(id || CC);
  if (!trmCan(c) || !trmCash()) return;
  const t = termOf(c);
  TRP.c = c.id;
  const opt = (list, v) =>
    list.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const last = paysOf(c)[0];
  openSheet(
    `${sh('A payment from ' + c.name.split(' ')[0])}<div class="sheet-b">
      <div class="two"><label class="f">Amount<input class="inp" id="trpAmt" inputmode="decimal" maxlength="12" value="${amt != null && amt !== '' ? esc(String(amt)) : !fk && t && t.fee ? esc(String(t.fee)) : ''}" autocomplete="off"></label>
        <label class="f">Currency<select class="inp" id="trpCur">${opt(
          CURRENCIES.map(([k, s]) => [k, s + ' ' + k]),
          cur || (t && t.currency) || 'EUR',
        )}</select></label></div>
      <div class="two"><label class="f">Received<input class="inp" type="date" id="trpOn" value="${today()}" max="${today()}"></label>
        <label class="f">How<select class="inp" id="trpHow">${opt(PAY_HOW, (last && last.how) || 'bank')}</select></label></div>
      <label class="f">For<select class="inp" id="trpFor">${opt(PAY_FOR, PAY_FOR.some(f => f[0] === fk) ? fk : 'fee')}</select></label>
      <label class="f">Reference<input class="inp" id="trpRef" maxlength="80" placeholder="Optional, such as the bank's"></label>
      <label class="f">Note<input class="inp" id="trpNote" maxlength="300" placeholder="Optional"></label>
      <p class="tiny muted">Marked Typed in. Only you see it; nothing is sent to ${esc(c.name.split(' ')[0])}. A refund is the amount with a minus in front.</p>
    </div><div class="sheet-f"><button class="btn" data-act="trmPayGo" id="trpGo">Log it</button></div>`,
  );
  setTimeout(() => $('#trpAmt') && $('#trpAmt').focus(), 50);
};
A.trmPayGo = async () => {
  const c = getClient(TRP.c);
  if (!c) return closeSheet();
  const v = id => $('#' + id).value,
    r = cleanPay(
      {
        amount: v('trpAmt'),
        currency: v('trpCur'),
        paid_on: v('trpOn'),
        how: v('trpHow'),
        kind: v('trpFor'),
        ref: v('trpRef'),
        note: v('trpNote'),
      },
      today(),
    );
  if (!r.ok) return toast(r.err);
  const t = termOf(c),
    term_id = r.p.kind === 'fee' && t && t.currency === r.p.currency ? t.id : null;
  if (c.kind === 'sample') {
    trmSample(c).pays.unshift({
      ...r.p,
      id: 'sp:' + newId(),
      term_id,
      client_ref: trmRef(c),
      src: 'typed',
      sample: true,
    });
    closeSheet();
    toast('Logged on this device. A sample client is never sent anywhere.');
    return trmRedraw();
  }
  const go = $('#trpGo');
  go.disabled = true;
  try {
    await trmRpc('money_pay_put', { p: { ...r.p, term_id, client_ref: trmRef(c) } });
    await trmLoad(true);
    closeSheet();
    toast('Payment logged: ' + amountWords(r.p.amount, r.p.currency));
    trmRedraw();
  } catch (e) {
    go.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
A.trmPayDrop = async ({ id }, el) => {
  if (el && !el.dataset.sure) {
    el.dataset.sure = '1';
    el.textContent = 'Tap again to remove';
    return;
  }
  try {
    await trmRpc('money_pay_drop', { p_id: id });
    await trmLoad(true);
    toast('Payment removed');
    trmRedraw();
  } catch (e) {
    toast('That did not go through. Try again.');
  }
};
/* from the command bar: whose payment, then the sheet */
A.trmPayAny = () => {
  if (!trmCash()) return toast('Payments are logged on Ember on the web.');
  const cs = clientsShown().filter(c => trmCan(c) && !coArchived(c));
  if (!cs.length) return toast('Add a client first.');
  openSheet(
    `${sh('Log a payment')}<div class="sheet-b"><p class="small muted">Who paid?</p><div class="stack" style="gap:var(--s1)">${cs
      .map(
        c =>
          `<button class="crow" data-act="trmPayWho" data-c="${esc(c.id)}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b>${(t => (t && t.fee ? `<span class="small muted" style="display:block">${esc(feeWords(t))}</span>` : ''))(termOf(c))}</span>${kindPill(c)}</button>`,
      )
      .join('')}</div></div>`,
  );
};
/* from Money's Set up: whose fee, then the term sheet */
A.trmEditAny = () => {
  const cs = clientsShown().filter(c => trmCan(c) && !coArchived(c));
  if (!cs.length) return toast('Add a client first.');
  openSheet(
    `${sh('A fee and a term')}<div class="sheet-b"><p class="small muted">For whom?</p><div class="stack" style="gap:var(--s1)">${cs
      .map(
        c =>
          `<button class="crow" data-act="trmEditWho" data-c="${esc(c.id)}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b>${(t => (t ? `<span class="small muted" style="display:block">${esc(t.fee ? feeWords(t) : 'A term is set')}</span>` : ''))(termOf(c))}</span>${kindPill(c)}</button>`,
      )
      .join('')}</div></div>`,
  );
};
A.trmEditWho = ({ c }) => {
  closeSheet();
  A.trmEdit({ c });
};
A.trmPayWho = ({ c }) => {
  closeSheet();
  A.trmPay({ c });
};

/* ---------- several clients at once, from the clients table ---------- */
A.bulkTerm = () => {
  const ids = bulkIds().filter(id => trmCan(getClient(id)));
  if (!ids.length) return toast('None of those can have a term here.');
  TRE.c = '';
  TRE.f = {
    starts_on: today(),
    kind: 'rolling',
    len: 12,
    fee: '',
    currency: CO.trmCur || 'EUR',
    every: 'month',
    note: '',
  };
  TRE.many = ids;
  openSheet(
    `${sh('A term for ' + ids.length + ' client' + (ids.length === 1 ? '' : 's'))}<div class="sheet-b" id="trmForm">${trmFormHtml(false)}${(() => {
      const had = ids.filter(id => termOf(getClient(id))).length;
      return had
        ? `<label class="row small trm-over"><input type="checkbox" id="trmOver"> Also change the term of the ${had === 1 ? 'one who has one' : had + ' who have one'} already</label><p class="tiny muted">Left unticked, anyone with a term keeps it. Ticked, theirs is changed, and a new fee keeps their old one with its dates.</p>`
        : '<p class="tiny muted">Each gets the same term from the same day.</p>';
    })()}</div><div class="sheet-f"><button class="btn" data-act="trmBulkGo" id="trmGo">Set for ${ids.length}</button></div>`,
  );
};
A.trmBulkGo = async () => {
  trmRead();
  const r = cleanTerm(TRE.f, today());
  if (!r.ok) return toast(r.err);
  const go = $('#trmGo');
  go.disabled = true;
  let n = 0,
    kept = 0;
  const over = !!($('#trmOver') || {}).checked;
  for (const id of TRE.many || []) {
    const c = getClient(id);
    if (!c) continue;
    if (!over && termOf(c)) {
      kept++;
      continue;
    }
    if (c.kind === 'sample') {
      const s = trmSample(c);
      s.terms[0] = { ...s.terms[0], ...r.p };
      n++;
      continue;
    }
    const was = termOf(c);
    try {
      await trmRpc('client_term_put', {
        p: {
          ...r.p,
          ...(was ? { id: was.id } : c.kind === 'live' ? { link_id: c.link } : { client_ref: trmRef(c) }),
          name: shortName(c.name),
        },
      });
      n++;
    } catch (e) {}
  }
  await trmLoad(true);
  closeSheet();
  const want = (TRE.many || []).length - kept;
  toast(
    (n === want ? 'Term set for ' + n : 'Set for ' + n + ' of ' + want + '. Try the rest again.') +
      (kept ? '. ' + kept + ' kept the term they had.' : ''),
  );
  trmRedraw();
};

/* ---------- on the clients table ---------- */
const trmCol = (c, f) => {
  if (!trmCan(c)) return '<span class="muted">–</span>';
  if (c.kind !== 'sample' && !TRN.at) return '<span class="muted">…</span>';
  const t = termOf(c);
  return t ? f(t) : '<span class="muted">None set</span>';
};
CD_COLS.term = [
  'Term',
  x => (t => (t ? (t.kind === 'rolling' ? 'zz' : t.ends_on) : null))(termOf(x.c)),
  c =>
    trmCol(
      c,
      t =>
        `<span class="small">${t.kind === 'rolling' ? 'Rolling' : esc(t.len + ' ' + (t.kind === 'weeks' ? 'wk' : 'mo'))}</span><span class="tiny muted" style="display:block">From ${esc(trmFmt(t.starts_on))}</span>`,
    ),
];
CD_COLS.renew = [
  'Renews',
  x => (t => (t ? renewsOn(t, today()) : null))(termOf(x.c)),
  c =>
    trmCol(c, t => {
      const rn = renewsOn(t, today()),
        b = renewBand(t, today());
      return rn
        ? `<span class="small">${esc(trmFmt(rn))}</span>${b === 'over' ? ' <span class="pill bad">Passed</span>' : b ? ` <span class="pill gold">${b === '7' ? 'This week' : 'Within ' + b + ' days'}</span>` : ''}`
        : '<span class="muted">–</span>';
    }),
];
CD_COLS.fee = [
  'Fee',
  x => (t => (t && t.fee ? monthWorth(t) : null))(termOf(x.c)),
  c =>
    trmCol(c, t =>
      t.fee
        ? `<span class="small">${esc(feeWords(t))}</span>${c.kind === 'sample' ? '<span class="tiny muted" style="display:block">Sample</span>' : ''}`
        : '<span class="muted">None set</span>',
    ),
];
/* "Renewal due" on Clients: a term ending in the next 30 days with nothing recorded, or one already past */
const trmDue = c => !!(t => t && renewBand(t, today()))(termOf(c));
CK_DO.push(['trmPayAny', 'Log a payment', 'plus']);

/* ---------- Add a client: a fee and term from the start, optional ---------- */
const CIT = { fee: '', every: 'month', len: '' };
function ciTermHtml() {
  if (!trmCash() || !coachingOn()) return '';
  const opt = (list, v) =>
    list.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<details class="ci-term" id="ciTerm"${CIT.fee || CIT.len ? ' open' : ''}><summary class="small">Fee and term <span class="muted">(optional, only you see it)</span></summary>${CI && CI.sale ? '<p class="tiny muted" id="ciFromSale">Filled in from the sale. Check it: it is what Finance counts as owed after their payment plan.</p>' : ''}
    <div class="two"><label class="f">Fee<input class="inp" id="ciFee" inputmode="decimal" maxlength="12" placeholder="${esc(CURRENCIES.find(c => c[0] === (CO.trmCur || 'EUR'))[1])}" value="${esc(CIT.fee)}"></label>
      <label class="f">Paid<select class="inp" id="ciEvery">${opt(TERM_EVERY, CIT.every)}</select></label></div>
    <label class="f">Term<select class="inp" id="ciLen">${opt(
      [
        ['', 'Rolling'],
        ['3', '3 months'],
        ['6', '6 months'],
        ['12', '12 months'],
      ],
      CIT.len,
    )}</select></label></details>`;
}
/* after the invitation is made: the term starts today on that invitation; false when it could not be saved */
async function ciTermPut(linkId, name) {
  if (!$('#ciFee')) return true;
  CIT.fee = $('#ciFee').value.trim();
  CIT.every = $('#ciEvery').value;
  CIT.len = $('#ciLen').value;
  // a length with no fee is a term too: its dates are kept, and it counts in no figure until a fee is typed
  if (!CIT.fee && !CIT.len) return true;
  const r = cleanTerm(
    {
      starts_on: today(),
      kind: CIT.len ? 'months' : 'rolling',
      len: CIT.len,
      fee: CIT.fee,
      every: !CIT.len && CIT.every === 'full' ? 'month' : CIT.every,
      currency: CO.trmCur || 'EUR',
    },
    today(),
  );
  if (!r.ok) return false;
  try {
    await trmRpc('client_term_put', {
      p: { ...r.p, link_id: linkId, name: shortName(name), ...(CI && CI.sale ? { sale_id: CI.sale } : {}) },
    });
    TRN.at = 0;
    CIT.fee = CIT.len = '';
    return true;
  } catch (e) {
    return false;
  }
}

/* ---------- the Money page: what was typed in, fees and Sales' payments alike (web only) ---------- */
const TRM_KIND = { sale: 'A sale', fee: 'Fee', pack: 'Session pack', other: 'Something else' };
/* whose a payment is: the client by name, else the lead the sale was made with (Hawkeye H13), never "From Sales" */
function trmWho(p) {
  const c = trmClientOf(p.client_ref || '');
  return c ? c.name : p.who || (p.sale_id ? 'A sale' : 'A client');
}
const trmClientOf = ref =>
  ref
    ? clientList().find(x => (x.kind === 'live' && x.link === ref) || (x.kind === 'manual' && 'h:' + x.id === ref)) ||
      null
    : null;
function trmMoneyCard() {
  if (!trmCash() || !trmServer()) return '';
  trmWant();
  const pays = TRN.pays || [],
    mon = today().slice(0, 7),
    last = addDays(mon + '-01', -1).slice(0, 7),
    sum = (/** @type {string} */ m) => {
      const o = {};
      pays
        .filter(p => (p.paid_on || '').slice(0, 7) === m)
        .forEach(p => {
          const k = p.currency || 'EUR';
          o[k] = (o[k] || 0) + p.amount;
        });
      return trmMoneyWords(o);
    },
    sales = pays.filter(p => p.kind === 'sale').length,
    rows = pays
      .slice(0, 8)
      .map(
        p =>
          `<div class="trm-p"><span class="grow"><b>${esc(trmWho(p))}</b><span class="small muted">${esc(trmFmt(p.paid_on))} · ${esc(TRM_KIND[p.kind] || 'Payment')}${p.ref ? ' · Ref ' + esc(p.ref) : ''}</span></span><b class="tn">${esc(amountWords(p.amount, p.currency))}</b></div>`,
      )
      .join('');
  const body = !TRN.at
    ? '<div class="busy"><div class="spinner"></div>Reading what you logged</div>'
    : pays.length
      ? `<div class="bz-figs">${[
          [sum(mon), 'Collected this month'],
          [sum(last), 'Last month'],
          [sales ? String(sales) : '', 'Payment' + (sales === 1 ? '' : 's') + ' from Sales'],
        ]
          .filter(x => x[0])
          .map(x => `<div><b class="tn">${esc(x[0])}</b><span class="tiny muted">${x[1]}</span></div>`)
          .join(
            '',
          )}</div><div class="grp">Latest</div><div class="trm-pays">${rows}</div>${pays.length > 8 ? `<p class="tiny muted">And ${pays.length - 8} more.</p>` : ''}`
      : '<p class="small muted">Nothing logged yet. A payment logged on a client\'s Billing, or with a sale in Sales, shows here.</p>';
  return `<section class="card stack" id="mnTyped" data-tour="money.typed"><div class="between"><h2>Payments you logged</h2><span class="pill">Typed in</span></div>${body}<p class="tiny muted">Fees, packs and sales you typed in, less refunds. Coach Command counts the same.</p></section>`;
}
