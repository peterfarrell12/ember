/* ---------- the Money page, renewals and the alerts (Money wave A) ----------
   From "Money: the research and the improved feature set" (Doctor Strange, 16 Dec 2026), built at Peter's word
   overnight without the usual approval step: A2 one list of what is owed, A3 one ledger, A4 the page, A5 renewal
   outcomes and why a client left, A6 To do, bell and push, A7's admin card. The rules are in terms.js; the server
   keeps them in supabase/migrations/20270415100000_money_seams.sql.

   The page reads three things the terms file loads (08vx-terms.js): the coach's terms (client_terms_mine), the one
   ledger (money_ledger: what was typed in and what Stripe took) and the one schedule (money_owed: a won sale's plan
   parts and a client's fee periods, each counted once). It is drawn on the web only (areaOn('money')).

   The rules: every amount is the coach's own typing and says Typed in, or came from Stripe and says so; a figure
   with nothing behind it is not drawn; currencies are never added together; nothing here is sent to a client,
   Ember AI or a widget; To do, the bell and a push name a first name and the kind of thing, never an amount;
   "Remind" only opens the conversation with words to start from, unsent; a sample is shown only when asked,
   marked Sample, and kept on this device. */
const MNS = {
  per: 30, // renewals shown this many days ahead
  f: 'all', // the payments' filter
  q: '', // the payments' search
  all: false, // every payment, not the newest 25
  sample: false, // the page with the Sample clients' made-up terms
  adm: null, // what an Ember admin is told
  out: null, // the outcome sheet: { id, k }
};

/* what the page counts from: the coach's own, or the Sample clients' when asked */
function mnData() {
  if (!MNS.sample)
    return {
      terms: TRN.rows || [],
      pays: TRN.pays || [],
      owed: TRN.owed || [],
      offers: TRN.offers || [],
      sample: false,
    };
  const cs = clientsAll().filter(c => c.kind === 'sample'),
    terms = [],
    pays = [];
  cs.forEach(c => {
    const s = trmSample(c);
    terms.push(...s.terms.map(t => ({ ...t, name: c.name })));
    pays.push(...s.pays.map(p => ({ ...p, who: c.name })));
  });
  pays.sort((a, b) => (a.paid_on > b.paid_on ? -1 : 1));
  return { terms, pays, owed: owedRows(terms, pays, [], today()), offers: TRM_SAMPLE_OFFERS, sample: true };
}
const mnFmt = k => (k ? trmFmt(k) : '');
const mnMoney = o => trmMoneyWords(o) || '';
const mnSum = (rows, f) => {
  const o = {};
  rows.forEach(r => {
    const v = f(r);
    if (v) o[r.currency || 'EUR'] = Math.round(((o[r.currency || 'EUR'] || 0) + v) * 100) / 100;
  });
  return o;
};
const mnFirst = n => esc(String(n || 'A client').split(' ')[0]);

/* ---------- the page ---------- */
function mnHeadRight() {
  if (!trmCash() || !trmServer()) return '';
  if (!coDesk()) return mnHeadPhone();
  return `<div class="row" style="gap:var(--s2)"><button class="btn sm ghost" data-act="mnImport" id="mnImportB">Bring in</button><button class="btn sm ghost" data-act="mnExport" id="mnExportB">Export</button><button class="btn sm" data-act="trmPayAny">${ic('plus')} Log a payment</button></div>`;
}
function mnPageBody() {
  if (!trmCash() || !trmServer()) return '';
  trmWant();
  if (!TRN.at && !MNS.sample)
    return `<div id="mnBody" class="stack"><section class="card"><div class="busy"><div class="spinner"></div>Reading what you logged</div></section></div>`;
  const D = mnData(),
    d = today(),
    none = !D.terms.length && !D.pays.length && !D.owed.length;
  if (none) return mnEmptyHtml();
  return `<div id="mnBody" class="stack">${
    D.sample
      ? `<section class="card between" id="mnSampleBar"><span class="small"><span class="pill">Sample</span> Made-up figures from the Sample clients, on this device only. None of it is counted.</span><button class="btn sm ghost" data-act="mnSample">Put the sample away</button></section>`
      : ''
  }${mnTiles(D, d)}${mnMonthCard(D)}${mnNeeds(D, d)}${typeof mndRiskCard === 'function' ? mndRiskCard(D, d) : ''}${mnComingCard(D)}${mnRenewals(D, d)}${mnPaysCard(D)}${mnByClient(D, d)}${mnByOffer(D, d)}${mnLeft(D)}${D.sample ? '' : mnCardsCard()}${typeof mndStripeCard === 'function' ? mndStripeCard(D) : ''}</div>`;
}
A.mnSample = () => {
  MNS.sample = !MNS.sample;
  render();
};

/* the figures that have something behind them, and only those */
function mnTiles(D, d) {
  const mon = d.slice(0, 7) + '-01',
    f = trmFigures(D.terms, D.pays, mon, d, d),
    now = D.owed.filter(o => o.due <= d),
    out = mnSum(now, o => o.left),
    missed = mnSum(now, o => o.late),
    rate = renewalRate(D.terms, addDays(d, -90), d),
    tiles = [
      [mnMoney(f.cash), 'Collected this month', 'mnCash'],
      [mnMoney(f.mrr), 'Recurring, a month', 'mnMrr'],
      [f.paying ? String(f.paying) : '', 'Clients paying', 'mnPaying'],
      [mnMoney(out), 'Owed now', 'mnOut'],
      [mnMoney(missed), 'Looks missed', 'mnMissed'],
      [f.due30 ? String(f.due30) : '', 'Renewals in 30 days', 'mnDue'],
      [rate ? Math.round(rate.v * 100) + '%' : '', rate ? `Renewed, of the last ${rate.n}` : '', 'mnRate'],
    ].filter(x => x[0]);
  if (!tiles.length) return '';
  return `<section class="card stack" id="mnTiles" data-tour="money.figs"><div class="between"><h2>Where it stands</h2><span class="pill">${D.sample ? 'Sample' : 'Typed in'}</span></div><div class="mh-figs mn-figs">${tiles
    .map(([v, l, id]) => `<div id="${id}"><b class="tn">${esc(v)}</b><span class="tiny muted">${esc(l)}</span></div>`)
    .join(
      '',
    )}</div><p class="tiny muted">What you typed in, and anything Stripe took for you. A payment is missed three days after its day. Coach Command counts the same.</p></section>`;
}

/* what needs a look, made by rules: a payment that looks missed, a term ending with nothing recorded */
/* packs of sessions (B3) that are used up, past their date or running out: from the coach's own record, never a sample's */
function mnPackRows(D, d) {
  if (D.sample || typeof packState !== 'function') return [];
  return clientList()
    .filter(c => c.kind !== 'sample' && c.kind !== 'me' && !c.self)
    .map(c => {
      const pk = packClean((CO.clients[c.id] || {}).pack),
        st = pk && packState(pk, d);
      if (!st || !(st.renew || st.soon || st.left === 1)) return null;
      return {
        c,
        k: st.renew ? 'pk-renew' : 'pk-soon',
        words:
          st.left <= 0
            ? 'Pack used up'
            : st.expired
              ? 'Pack past its date'
              : st.soon
                ? 'Pack runs out soon'
                : 'One session left in the pack',
        day: pk.exp || '',
      };
    })
    .filter(Boolean);
}
function mnNeeds(D, d) {
  const rows = moneyAlerts(D.terms, D.owed, d),
    packs = mnPackRows(D, d),
    more = mnMoreNeeds(D);
  if (!rows.length && !packs.length && !more.n) return '';
  const packHtml = packs
    .map(
      p =>
        `<div class="mn-r" data-k="${p.k}"><span class="grow"><b>${esc(p.c.name)}</b><span class="small muted">${esc(p.words)}${p.day ? ' · use by ' + esc(mnFmt(p.day)) : ''}</span></span><span class="row mn-b"><button class="btn sm" data-act="coClient" data-id="${esc(p.c.id)}">Open</button></span></div>`,
    )
    .join('');
  return `<section class="card stack" id="mnNeeds"><div class="between"><h2>Needs a look</h2><span class="pill gold">${rows.length + packs.length + more.n}</span></div><div class="mn-list">${more.html}${packHtml}${rows
    .slice(0, 12)
    .map(a => {
      const c = trmClientOf(a.ref || ''),
        t = a.k === 'missed' ? null : D.terms.find(x => x.id === a.id),
        btns =
          a.k === 'missed'
            ? (c && c.kind === 'live' && !D.sample
                ? `<button class="btn sm ghost" data-act="mnRemind" data-c="${esc(c.id)}">${ic('chat')} Remind</button>`
                : '') +
              (c && !D.sample
                ? `<button class="btn sm" data-act="trmPay" data-c="${esc(c.id)}">Log a payment</button>`
                : a.lead && !D.sample
                  ? `<button class="btn sm" data-act="slOpen" data-lead="${esc(a.lead)}">Open in Sales</button>`
                  : '')
            : t
              ? `<button class="btn sm" data-act="mnOutcome" data-id="${esc(t.id)}">What happened?</button>`
              : '';
      return `<div class="mn-r" data-k="${a.k}"><span class="grow"><b>${esc(a.name || 'A client')}</b><span class="small muted">${esc(a.words)} · ${esc(a.k === 'missed' ? 'due ' + mnFmt(a.day) : 'ends ' + mnFmt(a.day))}</span></span><span class="row mn-b">${btns}</span></div>`;
    })
    .join('')}</div></section>`;
}
/* Remind: the conversation opens with words to start from, nothing sent and no amount in them */
/* round two: the coach's own payment details go under the words where they set them (moneyday.js) */
const MN_REMIND = first => remindWords(first, CO.payHow || null);
A.mnRemind = ({ c: id }) => {
  const c = getClient(id);
  if (!c) return;
  closeAll();
  A.chat({ id: c.id });
  setTimeout(() => {
    const t = /** @type {HTMLTextAreaElement | null} */ ($('#chT'));
    if (t && !t.value) {
      t.value = MN_REMIND(c.name.split(' ')[0]);
      t.dispatchEvent(new Event('input', { bubbles: true }));
      t.focus();
    }
  }, 250);
};

/* renewals: fixed terms ending in the next 30, 60 or 90 days, or past, with nothing settled */
function mnRenewals(D, d) {
  const rows = renewRows(D.terms, d, MNS.per),
    any = D.terms.some(t => t.kind !== 'rolling');
  if (!any) return '';
  return `<section class="card stack" id="mnRenew" data-tour="money.renew"><div class="between"><h2>Renewals</h2><div class="seg" role="tablist" aria-label="How far ahead">${[
    30, 60, 90,
  ]
    .map(
      n =>
        `<button type="button" role="tab" data-act="mnPer" data-n="${n}" aria-selected="${MNS.per === n}" aria-pressed="${MNS.per === n}">${n} days</button>`,
    )
    .join('')}</div></div>${
    rows.length
      ? `<div class="mn-list">${rows
          .map(t => {
            const b = renewBand(t, d);
            return `<div class="mn-r"><span class="grow"><b>${esc(t.name || 'A client')}</b><span class="small muted">${esc(termWords(t, mnFmt))}${t.fee ? ' · ' + esc(feeWords(t)) : ''}${t.outcome === 'talk' ? ' · Talking about it' + (t.follow_on ? ', back to it ' + esc(mnFmt(t.follow_on)) : '') : ''}</span></span>${b === 'over' ? '<span class="pill bad">Passed</span>' : b === '7' ? '<span class="pill gold">This week</span>' : ''}<span class="row mn-b">${!D.sample && typeof mndDraftBtn === 'function' ? mndDraftBtn(t) : ''}<button class="btn sm" data-act="mnOutcome" data-id="${esc(t.id)}">What happened?</button></span></div>`;
          })
          .join('')}</div>`
      : `<p class="small muted">Nobody's term ends in the next ${MNS.per} days without an answer recorded.</p>`
  }</section>`;
}
A.mnPer = ({ n }) => {
  MNS.per = +n || 30;
  trmRedraw();
};

/* the one ledger: typed in and from Stripe, with a search and a filter */
const MN_F = [
  ['all', 'All'],
  ['fee', 'Fees'],
  ['sale', 'Sales'],
  ['pack', 'Packs and other'],
  ['stripe', 'From Stripe'],
];
const mnFilter = list =>
  list.filter(p => {
    if (MNS.f === 'stripe' && p.src !== 'stripe') return false;
    if (MNS.f === 'fee' && (p.kind !== 'fee' || p.src === 'stripe')) return false;
    if (MNS.f === 'sale' && p.kind !== 'sale') return false;
    if (MNS.f === 'pack' && !['pack', 'other'].includes(p.kind)) return false;
    const q = MNS.q.trim().toLowerCase();
    return (
      !q ||
      trmWho(p).toLowerCase().includes(q) ||
      String(p.ref || '')
        .toLowerCase()
        .includes(q)
    );
  });
function mnPaysCard(D) {
  if (!D.pays.length) return '';
  return `<section class="card stack" id="mnPays" data-tour="money.pays"><div class="between"><h2>Payments</h2><span class="pill">${D.sample ? 'Sample' : D.pays.some(p => p.src === 'stripe') ? 'Typed in and Stripe' : 'Typed in'}</span></div>
    <div class="row mn-tools"><label class="sl-q">${ic('search')}<input type="search" id="mnQ" data-on="mnQ" placeholder="Search by name or reference" value="${esc(MNS.q)}" aria-label="Search payments" autocomplete="off"></label><div class="seg" role="tablist" aria-label="Which payments">${MN_F.map(
      ([k, l]) =>
        `<button type="button" role="tab" data-act="mnF" data-f="${k}" aria-selected="${MNS.f === k}" aria-pressed="${MNS.f === k}">${l}</button>`,
    ).join('')}</div></div><div id="mnPayRows">${mnPayRows(D)}</div></section>`;
}
function mnPayRows(D) {
  const list = mnFilter(D.pays),
    shown = MNS.all ? list : list.slice(0, 25),
    how = Object.fromEntries(PAY_HOW.map(h => [h[0], h[1]]));
  if (!list.length) return `<p class="small muted">No payment fits that.</p>`;
  return `<div class="trm-pays">${shown
    .map(
      p =>
        `<div class="trm-p"><span class="grow"><b>${esc(trmWho(p))}</b><span class="small muted">${esc(mnFmt(p.paid_on))} · ${esc(TRM_KIND[p.kind] || 'Payment')}${p.src === 'stripe' ? ' · From Stripe' : how[p.how] ? ' · ' + esc(how[p.how]) : ''}${p.ref && p.kind !== 'sale' ? ' · Ref ' + esc(p.ref) : ''}</span></span><b class="tn">${esc(amountWords(p.amount, p.currency))}</b>${typeof mndPayBtns === 'function' ? mndPayBtns(p, D) : ''}</div>`,
    )
    .join(
      '',
    )}</div>${list.length > shown.length ? `<button class="link small" data-act="mnAll">Show all ${list.length}</button>` : ''}<p class="tiny muted">${esc(mnMoney(mnSum(list, p => p.amount)))} in all${list.filter(p => p.amount > 0).length > 1 ? ', ' + list.filter(p => p.amount > 0).length + ' payments' : ''}, less refunds.</p>`;
}
I.mnQ = el => {
  MNS.q = el.value;
  const b = $('#mnPayRows');
  if (b) b.innerHTML = mnPayRows(mnData());
};
A.mnF = ({ f }) => {
  MNS.f = f;
  trmRedraw();
};
A.mnAll = () => {
  MNS.all = true;
  const b = $('#mnPayRows');
  if (b) b.innerHTML = mnPayRows(mnData());
};

/* by client: what each pays now, what came in, what is owed */
function mnByClient(D, d) {
  const rows = byClient(D.terms, D.pays, D.owed, d);
  if (!rows.length) return '';
  return `<section class="card stack" id="mnClients"><h2>By client</h2><div class="mn-tab" role="table">${`<div class="mn-th" role="row"><span role="columnheader">Client</span><span role="columnheader">A month now</span><span role="columnheader">Paid in all</span><span role="columnheader">Owed</span></div>`}${rows
    .slice(0, 60)
    .map(r => {
      const c = trmClientOf(r.ref);
      return `<div class="mn-tr" role="row"><span role="cell">${c && !D.sample ? `<button class="link" data-act="coClient" data-id="${esc(c.id)}">${esc(r.name || c.name)}</button>` : esc(r.name || (c && c.name) || 'A client')}${r.left ? ' <span class="pill">Left</span>' : r.paused ? ' <span class="pill gold">Fee paused</span>' : ''}</span><span role="cell" class="tn" data-h="A month now">${esc(mnMoney(r.month) || '–')}</span><span role="cell" class="tn" data-h="Paid in all">${esc(mnMoney(r.paid) || '–')}</span><span role="cell" class="tn" data-h="Owed">${esc(mnMoney(r.out) || 'Nothing')}${r.missed ? ' <span class="pill bad">Late</span>' : ''}</span></div>`;
    })
    .join('')}</div></section>`;
}

/* who left, and why: one fixed list, never free text about health */
function mnLeft(D) {
  const rows = leftRows(D.terms).slice(0, 20);
  if (!rows.length) return '';
  const counts = leftCounts(rows),
    why = Object.fromEntries(LEFT_WHY.map(w => [w[0], w[1]]));
  return `<section class="card stack" id="mnLeft"><h2>Who left</h2>${counts.length ? `<p class="small">${counts.map(([, w, n]) => `${esc(w)}: ${n}`).join(' · ')}</p>` : ''}<div class="mn-list">${rows
    .map(
      t =>
        `<div class="mn-r"><span class="grow"><b>${esc(t.name || 'A client')}</b><span class="small muted">Left ${esc(mnFmt(t.ended_on))} · ${t.left_why ? esc(why[t.left_why]) : 'No reason recorded'}</span></span>${!t.left_why && !D.sample ? `<span class="row mn-b"><button class="btn sm ghost" data-act="mnWhy" data-ref="${esc(t.client_ref)}" data-n="${esc(t.name || '')}">Add why</button></span>` : ''}</div>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">The reason is your own record, chosen from a fixed list. It is never sent to them.</p></section>`;
}
A.mnWhy = ({ ref, n }) => {
  openSheet(
    `${sh('Why ' + (String(n).split(' ')[0] || 'they') + ' left')}<div class="sheet-b"><label class="f">Reason<select class="inp" id="mnWhyK">${LEFT_WHY.map(([k, w]) => `<option value="${k}">${esc(w)}</option>`).join('')}</select></label><p class="tiny muted">Only you see this.</p></div><div class="sheet-f"><button class="btn" data-act="mnWhyGo" data-ref="${esc(ref)}">Save</button></div>`,
  );
};
A.mnWhyGo = async ({ ref }, el) => {
  if (el) el.disabled = true;
  try {
    await trmRpc('client_term_left', { p_ref: ref, p_why: $('#mnWhyK').value, p_note: null });
    await trmLoad(true);
    closeSheet();
    trmRedraw();
  } catch (e) {
    if (el) el.disabled = false;
    toast('That did not save. Try again.');
  }
};

/* ---------- what happened as a term came to its end ---------- */
const mnTermById = id => mnData().terms.find(t => t.id === id) || TRN.rows.find(t => t.id === id) || mnSampleTerm(id);
function mnSampleTerm(id) {
  for (const c of clientsAll().filter(x => x.kind === 'sample')) {
    const t = trmSample(c).terms.find(x => x.id === id);
    if (t) return { ...t, name: c.name };
  }
  return null;
}
A.mnOutcome = ({ id }) => {
  const t = mnTermById(id);
  if (!t || t.ended_on || t.kind === 'rolling') return;
  MNS.out = {
    id,
    k: t.outcome === 'talk' ? 'talk' : 'renewed',
    len: String(t.len || ''),
    kind: t.kind,
    fee: t.fee == null ? '' : String(t.fee),
    every: t.every,
    follow: addDays(today(), 7),
    why: 'unsaid',
  };
  openSheet(
    `${sh('What happened with ' + mnFirst(t.name) + '?')}<div class="sheet-b stack" id="mnOutB">${mnOutHtml(t)}</div><div class="sheet-f"><button class="btn" data-act="mnOutGo" id="mnOutGo">Save</button></div>`,
  );
};
function mnOutHtml(t) {
  const o = MNS.out,
    opt = (list, v) =>
      list.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<p class="small muted">Their term ${t.ends_on < today() ? 'ended' : 'ends'} ${esc(mnFmt(t.ends_on))}.</p>
    <div class="seg" role="radiogroup" aria-label="What happened">${OUTCOMES.map(
      ([k, l]) =>
        `<button type="button" role="radio" data-act="mnOutK" data-k="${k}" aria-checked="${o.k === k}" aria-pressed="${o.k === k}">${l}</button>`,
    ).join('')}</div>
    ${
      o.k === 'renewed' || o.k === 'extended'
        ? `<div class="two"><label class="f">Next term<select class="inp" id="mnOutKind" data-on="mnOutF">${opt(TERM_KINDS, o.kind)}</select></label><label class="f ${o.kind === 'rolling' ? 'hide' : ''}">${o.kind === 'weeks' ? 'Weeks' : 'Months'}<input class="inp" id="mnOutLen" inputmode="numeric" maxlength="3" value="${esc(o.len)}" data-on="mnOutF"></label></div>
      <div class="two"><label class="f">Fee<input class="inp" id="mnOutFee" inputmode="decimal" maxlength="12" value="${esc(o.fee)}" data-on="mnOutF"></label><label class="f">Paid<select class="inp" id="mnOutEvery" data-on="mnOutF">${opt(
        TERM_EVERY.filter(e => o.kind !== 'rolling' || e[0] !== 'full'),
        o.every,
      )}</select></label></div>
      <p class="tiny muted">The next term starts the day this one ends, so nothing is counted twice. A new fee keeps the old one with its dates.</p>`
        : o.k === 'talk'
          ? `<label class="f">Come back to it on<input class="inp" type="date" id="mnOutFollow" value="${esc(o.follow)}" data-on="mnOutF"></label><p class="tiny muted">It stays in Renewals and comes back to Needs a look on that day.</p>`
          : `<label class="f">Why<select class="inp" id="mnOutWhy" data-on="mnOutF">${opt(LEFT_WHY, o.why)}</select></label><p class="tiny muted">Their term runs to its end as agreed. End the coaching from their Set up when it is over.</p>`
    }
    <p class="tiny muted">Only you see this. Nothing is sent to them.</p>`;
}
A.mnOutK = ({ k }) => {
  mnOutRead();
  MNS.out.k = k;
  const t = mnTermById(MNS.out.id);
  if (t && $('#mnOutB')) $('#mnOutB').innerHTML = mnOutHtml(t);
};
function mnOutRead() {
  const o = MNS.out,
    v = id => ($('#' + id) ? $('#' + id).value : undefined);
  o.kind = v('mnOutKind') ?? o.kind;
  o.len = v('mnOutLen') ?? o.len;
  o.fee = v('mnOutFee') ?? o.fee;
  o.every = v('mnOutEvery') ?? o.every;
  o.follow = v('mnOutFollow') ?? o.follow;
  o.why = v('mnOutWhy') ?? o.why;
}
I.mnOutF = el => {
  const was = MNS.out.kind;
  mnOutRead();
  if (el && el.id === 'mnOutKind' && was !== MNS.out.kind) {
    const t = mnTermById(MNS.out.id);
    if (t && $('#mnOutB')) $('#mnOutB').innerHTML = mnOutHtml(t);
  }
};
A.mnOutGo = async (_, el) => {
  mnOutRead();
  const o = MNS.out,
    t = mnTermById(o.id);
  if (!t) return closeSheet();
  const fee = o.fee.trim() === '' ? '' : parseAmount(o.fee);
  if (fee !== '' && !(fee >= 0)) return toast('The fee is not an amount.');
  const p =
    o.k === 'talk'
      ? { outcome: 'talk', follow_on: o.follow }
      : o.k === 'not'
        ? { outcome: 'not', why: o.why }
        : {
            outcome: o.k,
            kind: o.kind,
            len: o.kind === 'rolling' ? null : Math.round(Number(o.len)),
            fee,
            every: o.every,
          };
  if ((o.k === 'renewed' || o.k === 'extended') && o.kind !== 'rolling' && !(p.len >= 1))
    return toast('How many ' + (o.kind === 'weeks' ? 'weeks' : 'months') + '?');
  if (t.sample) {
    const c = clientsAll().find(x => x.kind === 'sample' && trmSample(x).terms.some(y => y.id === t.id)),
      s = c && trmSample(c),
      r = s && applyOutcome(s.terms, t.id, p, today());
    if (!r || !r.ok) return toast('That did not go through. Try again.');
    s.terms = r.terms;
    closeSheet();
    toast('Kept on this device. A sample client is never sent anywhere.');
    return trmRedraw();
  }
  if (el) el.disabled = true;
  try {
    await trmRpc('client_term_outcome', { p_id: t.id, p });
    await trmLoad(true);
    closeSheet();
    toast(
      o.k === 'talk' ? 'Noted. It comes back on that day.' : o.k === 'not' ? 'Noted: not renewing' : 'Next term set',
    );
    trmRedraw();
  } catch (e) {
    if (el) el.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
A.mnOutUndo = async ({ id }) => {
  try {
    await trmRpc('client_term_outcome_undo', { p_id: id });
    await trmLoad(true);
    toast('Taken back');
    trmRedraw();
  } catch (e) {
    toast(
      e && /paid/.test(e.message || '')
        ? 'Something was already paid towards the next term, so it stays.'
        : 'That did not go through. Try again.',
    );
  }
};
/* on a client's Term and fee card: the outcome recorded, or the question while the end is near */
function trmOutcomeLine(c, t) {
  if (t.kind === 'rolling' || !t.ends_on) return '';
  const real = c.kind !== 'sample',
    prev = termsOf(c).find(x => x.next_id === t.id && x.closed === 'renewed');
  if (t.outcome === 'not')
    return `<p class="small" id="trmOutcome">Not renewing${t.left_why ? ': ' + esc((LEFT_WHY.find(w => w[0] === t.left_why) || ['', ''])[1].toLowerCase()) : ''}. ${real ? `<button class="link small" data-act="mnOutUndo" data-id="${esc(t.id)}">Take this back</button>` : ''}</p>`;
  const ask = renewBand(t, today()) || t.outcome === 'talk';
  return `${prev && real ? `<p class="tiny muted" id="trmRenewed">${prev.outcome === 'extended' ? 'Extended' : 'Renewed'} ${esc(mnFmt(prev.outcome_on))}. <button class="link small" data-act="mnOutUndo" data-id="${esc(prev.id)}">Take it back</button></p>` : ''}${ask ? `<div class="row" style="gap:var(--s2);flex-wrap:wrap" id="trmOutcome">${t.outcome === 'talk' ? `<span class="small">Talking about it${t.follow_on ? ', back to it ' + esc(mnFmt(t.follow_on)) : ''}.</span>` : ''}<button class="btn sm" data-act="mnOutcome" data-id="${esc(t.id)}">What happened?</button></div>` : ''}`;
}

/* ---------- Sales' hand-over card: a prompt to set the term from the sale (the Clients area draws it) ---------- */
function trmHandRow(c) {
  if (!trmCan(c) || c.kind === 'sample' || !trmCash() || !TRN.at || termOf(c)) return '';
  return `<div class="row mn-hand" id="trmHand" style="gap:var(--s2);flex-wrap:wrap"><span class="small grow">No term or fee set for ${mnFirst(c.name)} yet. Finance counts what is owed after their payment plan from it.</span><button class="btn sm" data-act="trmEdit" data-c="${esc(c.id)}">Set their term</button></div>`;
}

/* ---------- ending the coaching: why they left, asked once ---------- */
function trmWhyField(c) {
  if (!trmCan(c) || c.kind === 'sample' || !termsOf(c).length) return '';
  return `<label class="f" id="coEndWhyF">Why are they leaving? <span class="muted">(optional, only you see it)</span><select class="inp" id="coEndWhy"><option value="">Choose</option>${LEFT_WHY.map(([k, w]) => `<option value="${k}">${esc(w)}</option>`).join('')}</select></label>`;
}
async function trmWhyKeep(c) {
  const el = /** @type {HTMLSelectElement | null} */ ($('#coEndWhy'));
  if (!el || !el.value || !c) return;
  try {
    await trmRpc('client_term_left', { p_ref: trmRef(c), p_why: el.value, p_note: null });
    TRN.at = 0;
  } catch (e) {
    /* the coaching still ended: the reason can be added from Money's Who left */
  }
}

/* ---------- To do and the bell: a first name and the kind of thing, never an amount ---------- */
function mnAlertsNow() {
  if (!trmCash() || !coachingOn()) return [];
  // To do, the bell and the Clients area ask before anything has read the terms: read them, and draw again then
  if (!TRN.at) {
    trmWant();
    return [];
  }
  return moneyAlerts(TRN.rows || [], TRN.owed || [], today());
}
function mnQueueRows() {
  const said = mnSaidNow().map(s => ({
    id: 'money:said:' + s.msg,
    pri: 43,
    c: s.c,
    tone: 'gold',
    what: s.words,
    why: s.day ? 'For ' + mnFmt(s.day) : 'In a message',
    go: 'Log it',
    act: `data-act="trmPay" data-c="${esc(s.c.id)}"`,
  }));
  return said.concat(
    mnAlertsNow().map(a => {
      const c = trmClientOf(a.ref || '');
      return {
        id: 'money:' + a.key,
        pri: a.k === 'missed' ? 42 : a.k === 'over' ? 44 : 47,
        ...(c ? { c } : { name: a.name || 'A client' }),
        tone: a.k === 'missed' || a.k === 'over' ? 'gold' : '',
        what: a.words,
        why: a.k === 'missed' ? 'Due ' + mnFmt(a.day) : 'Term ends ' + mnFmt(a.day),
        go: a.k === 'missed' ? 'Finance' : a.k === 'over' ? 'What happened?' : 'Renewal',
        act: a.k === 'missed' ? `data-act="mnOpen"` : `data-act="mnOutcome" data-id="${esc(a.id)}"`,
      };
    }),
  );
}
function mnBellRows() {
  const said = mnSaidNow().map(s => ({
    key: 'mn:said:' + s.msg,
    at: s.day,
    hot: true,
    icon: 'users',
    who: s.c.name,
    s: s.words,
    go: 'money',
  }));
  return said.concat(
    mnAlertsNow().map(a => ({
      key: a.key,
      at: a.day,
      hot: a.k !== 'r30',
      icon: 'users',
      who: (trmClientOf(a.ref || '') || {}).name || a.name || 'A client',
      s: a.words,
      go: 'money',
    })),
  );
}

/* ---------- export: payments and terms as CSV ---------- */
A.mnExport = () => {
  if (!trmCash()) return;
  openSheet(
    `${sh('Export')}<div class="sheet-b stack"><p class="small muted">A spreadsheet of what you logged, for you or your accountant. Amounts are what you typed in and what Stripe took.</p><button class="btn" data-act="mnCsv" data-k="pays">Payments</button><button class="btn ghost" data-act="mnCsv" data-k="terms">Terms and fees</button></div>`,
  );
};
A.mnCsv = ({ k }) => {
  const D = mnData();
  if (k === 'pays') saveFile('ember-payments.csv', ledgerCsv(D.pays, trmWho), 'text/csv');
  else saveFile('ember-terms.csv', termsCsv(D.terms), 'text/csv');
  closeSheet();
};

/* ---------- an Ember admin: what is live for money (Settings, Account). It switches nothing ---------- */
const mnAdminRow = () =>
  coachingOn() && WEB.admin
    ? stLink('mnAdmin', 'Finance: what is live', 'Plans, payments and typed money, counted', 'Admin')
    : '';
A.mnAdmin = async () => {
  if (!WEB.admin && !trmStand()) return;
  MNS.adm = null;
  openSheet(`${sh('Finance: what is live')}<div class="sheet-b stack" id="mnAdm">${mnAdmHtml()}</div>`, true);
  try {
    MNS.adm = (await trmRpc('money_admin_state')) || {};
  } catch (e) {
    MNS.adm = { failed: true };
  }
  if ($('#mnAdm')) $('#mnAdm').innerHTML = mnAdmHtml();
};
function mnAdmHtml() {
  const a = MNS.adm;
  if (!a) return `<p class="small muted">Looking…</p>`;
  if (a.failed) return `<p class="small">That could not be read just now. Try again in a moment.</p>`;
  const row = (t, v, line) =>
    `<div class="sln-adm-r"><span class="pill">${esc(String(v))}</span><div><b>${esc(t)}</b><p class="small">${esc(line)}</p></div></div>`;
  return `<p class="small muted">Counts and switches only: no coach, client or amount. This page only reads.</p><div class="sln-adm" id="mnAdmRows">
    ${row('Who is offered a plan', a.plan_sales, a.plan_sales === 'on' ? 'Every coach. Only with Stripe’s live keys.' : a.plan_sales === 'testers' ? 'Only accounts on the testers list (' + a.testers + ').' : 'Nobody.')}
    ${row('Client limits', a.coach_limits ? 'On' : 'Off', a.coach_limits ? 'A coach’s plan limits how many clients they invite.' : 'No limit is applied yet.')}
    ${row('Plans paid through Stripe', a.paid_plans, 'Gifted plans: ' + a.gift_plans + '.')}
    ${a.client_pay ? row('Who can take card payments from clients', a.client_pay, a.client_pay === 'on' ? 'Every coach with Stripe connected. Only with Stripe’s live keys.' : a.client_pay === 'testers' ? 'Only coaches on the card testers list (' + (a.pay_testers || 0) + '), at no cut to Ember.' : 'Nobody: every coach sees Not open yet.') : ''}
    ${a.accounts != null ? row('Coaches with Stripe connected', a.accounts, (a.accounts_ready || 0) + ' of them can take payments.') : ''}
    ${row('Clients paying coaches through Ember', a.requests_live, 'Of ' + a.requests + ' requests made; ' + a.receipts + ' payments taken. Needs the Connect webhook secret before any can start.')}
    ${row('Coaches typing in money', a.typed_coaches, a.typed_terms + ' open terms and ' + a.typed_pays + ' payments typed in.')}
  </div><p class="tiny muted">Stripe’s test run waits on the owner’s test key. Switching anything on is done in SQL by the owner.</p>`;
}

/* ---------- the Clients area's attention rule and hand-over card read Money through their own lists ---------- */
function mnAttn(c) {
  const ref = trmCan(c) && c.kind !== 'sample' ? trmRef(c) : '';
  if (!ref) return [];
  return mnAlertsNow()
    .filter(a => a.ref === ref)
    .map(a =>
      a.k === 'missed'
        ? { k: 'pay_missed', words: 'A payment looks missed', n: 1, level: 'act' }
        : { k: 'term_ends', words: a.words, n: 1, level: a.k === 'r30' ? 'watch' : 'act' },
    );
}
/* global ATTN_MORE, HO_MORE -- the Clients area's lists (08va-attention.js, 08va-handover.js), there once it lands */
if (typeof ATTN_MORE !== 'undefined') ATTN_MORE.push(mnAttn);
if (typeof HO_MORE !== 'undefined') HO_MORE.push(trmHandRow);

/* ---------- B4: by offer. Sales keeps the list; a term names one by its id, so a name changed in Sales is the name
   here. "No offer" holds the rest, so the rows add up to the page's own figures. Drawn only once Sales has an offer. ---------- */
function mnByOffer(D, d) {
  if (!(D.offers || []).length || !D.terms.length) return '';
  const rows = byOffer(D.terms, D.offers, d, addDays(d, -365), d);
  if (!rows.some(r => r.id)) return '';
  return `<section class="card stack" id="mnByOffer"><div class="between"><h2>By offer</h2><span class="pill">${D.sample ? 'Sample' : 'Typed in'}</span></div><div class="mn-tab" role="table"><div class="mn-th" role="row"><span role="columnheader">Offer</span><span role="columnheader">Clients now</span><span role="columnheader">A month now</span><span role="columnheader">Renewed, last year</span></div>${rows
    .map(
      r =>
        `<div class="mn-tr" role="row" data-offer="${esc(r.id)}"><span role="cell">${esc(r.n)}</span><span role="cell" class="tn" data-h="Clients now">${r.clients}</span><span role="cell" class="tn" data-h="A month now">${esc(mnMoney(r.month) || '–')}</span><span role="cell" class="tn" data-h="Renewed, last year">${r.rate ? Math.round(r.rate.v * 100) + '% of ' + r.rate.n : '–'}</span></div>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">Offers are the ones you set up in Sales, and a term names one from its Billing. A renewal rate shows once five terms of an offer have come to their end.</p></section>`;
}
