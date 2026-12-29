/* ---------- Money, round two (18 December 2026) ----------
   From "Money: research, round two" (Peter's "follow the process", built to the report's recommendations with no
   approval stop). The rules are in moneyday.js; the server's one addition is money_owed_ahead
   (supabase/migrations/20270419100000_money_owed_ahead.sql).

   Round 1, say plainly what is on: a strip at the top of Money with each way money reaches the coach in a word
   (mnLiveStrip), so nothing looks live that is not (card payments say "Not open yet" until the owner switches them
   on, and Stripe's own answer decides Live); the old Payments card's empty lines are gone, its agreements not yet
   signed are rows of Needs a look; an empty page is one card with three ways to start; on a phone the header is
   Log a payment and More.

   Round 2, the monthly job in a minute: This month (A.mnMonth) is every fee and plan part owed now or falling due
   before the month is out, each ticked off with one press (logged as a typed payment, with Undo); Coming in is the
   next 30 days by week, marked Expected and never counted as collected; Your payment details (CO.payHow, the
   coach's own record) are added to a reminder's words, and shown to a client who sees their term only where the
   coach ticks it.

   Round 3, the client's side: Your coaching says when the next payment falls due (no amount) and has "I've paid",
   one message about their coaching (ref k 'term', id 'paid'); the coach sees "Says they've paid" in Needs a look
   and To do until something is logged for them or it is put aside. A message is never a payment.

   The rules that hold: typed money is drawn on the web only (trmCash); To do, the bell and a reminder name no
   amount; nothing is sent by itself; a sample is marked Sample and logs nothing. */
const MNC = {
  how: 'bank', // how ticked payments were paid, kept for this visit
  when: 'due', // logged on its own day, or today
  busy: '', // the row being logged
  undo: null, // { id } of the last payment logged here
  asked: 0, // when the strip last asked where card payments stand
};

/* ---------- round 1: what is switched on ---------- */
function mnLiveFacts() {
  const cs = clientList().filter(c => c.kind === 'live' && !c.self && !coArchived(c));
  return {
    srv: PAY.srv,
    asked: !coachingOn() || !!PAY.at || !!PAY.srv || (!!MNC.asked && !PAY.busy),
    how: CO.payHow || null,
    shown: cs.filter(c => (trmShowOf(c) || {}).on).length,
    clients: cs.length,
  };
}
function mnLiveStrip() {
  if (!trmCash() || !trmServer()) return '';
  // asked once, and again at most every 20 seconds while it has no answer: a failed read never loops
  if (coachingOn() && !PAY.at && !PAY.busy && typeof payLoad === 'function' && Date.now() - MNC.asked > 20e3) {
    MNC.asked = Date.now();
    payLoad().then(() => {
      const s = $('#mnLive');
      if (s && PAY.at) s.outerHTML = mnLiveStrip();
    });
  }
  const rows = moneyLive(mnLiveFacts()),
    acts = { how: 'mnHow', shown: 'mnShown', cards: 'mnCards' },
    cards = rows.find(r => r.k === 'cards');
  return `<section class="card stack" id="mnLive" data-tour="money.live"><div class="mh-live">${rows
    .map(
      r =>
        `<${acts[r.k] ? `button data-act="${acts[r.k]}"` : 'div'} class="mh-live-i mh-t-${r.tone}" data-k="${r.k}"><span class="tiny muted">${esc(r.t)}</span><b>${esc(r.w)}</b></${acts[r.k] ? 'button' : 'div'}>`,
    )
    .join(
      '',
    )}</div>${cards && cards.w === 'Not open yet' ? `<p class="tiny muted" id="mnCardsLine">${esc(CARDS_NOT_OPEN)}</p>` : ''}</section>`;
}
A.mnCards = () => {
  const r = moneyLive(mnLiveFacts()).find(x => x.k === 'cards');
  if (r && r.w !== 'Not open yet' && r.w !== 'Checking' && payHere()) return A.payHome && A.payHome();
  openSheet(
    `${sh('Card payments in Ember')}<div class="sheet-b stack" id="mnCardsB"><p class="small">${esc(CARDS_NOT_OPEN)}</p><p class="small muted">When they are switched on, you connect a Stripe account of your own and clients pay you directly. Ember never holds the money and takes no cut. Until then, every payment you log here counts the same in Finance and Coach Command.</p><button class="btn" data-act="trmPayAny">Log a payment</button></div>`,
  );
};
/* who sees their term: every client with an account in one list, each with the switch from their Billing */
A.mnShown = () => {
  openSheet(`${sh('Clients who see their term')}<div class="sheet-b stack" id="mnShownB">${mnShownHtml()}</div>`);
};
function mnShownHtml() {
  const cs = clientList().filter(c => c.kind === 'live' && !c.self && !coArchived(c));
  if (!cs.length)
    return `<p class="small muted">Nobody yet. Once a client accepts your invitation, you can show them their term here.</p>`;
  return `<p class="small muted">Off until you switch it on. They see when they started, when it runs to and when the next payment is due; the fee only if you tick it on their Billing. Never what is owed or paid.</p><div class="mn-list">${cs
    .map(c => {
      const t = termOf(c),
        on = !!(trmShowOf(c) || {}).on;
      return `<div class="mn-r"><span class="grow"><b>${esc(c.name)}</b><span class="small muted">${t ? 'Has a term' : 'No term yet: they would see that there is none'}</span></span>${stSwitch('mnShowT', on, 'Show ' + c.name.split(' ')[0] + ' their term', `data-c="${esc(c.id)}"`)}</div>`;
    })
    .join('')}</div>`;
}
A.mnShowT = async ({ c }) => {
  await A.trmShow({ c, k: 'on' });
  const b = $('#mnShownB');
  if (b) b.innerHTML = mnShownHtml();
  const s = $('#mnLive');
  if (s) s.outerHTML = mnLiveStrip();
};

/* card payments that are live: who pays by subscription and what failed, drawn only once Stripe says so */
function mnCardsCard() {
  const s = PAY.srv;
  if (!(s && s.set_up && s.connect !== false && s.connected) || !payHere()) return '';
  const mine = PAY.reqs.filter(r => r.coach_id === Store.uid),
    paying = mine.filter(stillPaying),
    late = mine.filter(r => r.status === 'late');
  if (!paying.length && !late.length) return '';
  const row = (r, words, tone) => {
    const c = bzClientOfLink(r.link_id);
    return `<div class="mn-r"><span class="grow"><b>${esc(c ? c.name : payClientName(r))}</b><span class="small muted">${esc(words)}</span></span>${tone ? `<span class="pill bad">Failed</span>` : ''}${c ? `<button class="btn sm ghost" data-act="coClient" data-id="${esc(c.id)}">Open</button>` : ''}</div>`;
  };
  return `<section class="card stack" id="mnCardsCard"><div class="between"><h2>Paying by card</h2><span class="pill">From Stripe</span></div><div class="mn-list">${late.map(r => row(r, r.name + ': the last payment did not go through', 1)).join('')}${paying.map(r => row(r, r.name + ' · ' + termsWords(r), 0)).join('')}</div><button class="link" data-act="payHome" style="align-self:flex-start">Payments through Ember</button></section>`;
}

/* agreements sent and not signed, for Needs a look (they were a line of the old Payments card) */
function mnAgreeRows(D) {
  if (D.sample) return [];
  return clientList()
    .filter(c => c.kind === 'live' && c.link && !coArchived(c))
    .filter(c => {
      const rec = CO.clients[c.id] || {};
      if (!rec.agree) return false;
      return !((CG.ck || {})[c.link] || []).some(
        k => k.kind === 'agree' && dkey(new Date(k.created_at)) >= rec.agree.d,
      );
    })
    .map(c => ({ c, k: 'agree', words: 'Agreement not signed yet', day: CO.clients[c.id].agree.d }));
}

/* ---------- round 3, the coach's side: clients who said they paid ---------- */
function mnSaidRows(D) {
  if (D.sample) return [];
  const last = {},
    at = {};
  (D.pays || []).forEach(p => {
    if (!p.client_ref) return;
    if (!last[p.client_ref] || p.paid_on > last[p.client_ref]) last[p.client_ref] = p.paid_on;
    const t = Date.parse(p.created_at || '') || 0;
    if (t > (at[p.client_ref] || 0)) at[p.client_ref] = t;
  });
  return clientList()
    .filter(c => c.kind === 'live' && c.link && !c.self && !coArchived(c))
    .map(c => {
      const r = CO.clients[c.id] || {},
        s = saysPaid(r.thread || [], last[c.link] || '', r.paidAside || '', at[c.link] || 0);
      return s ? { c, k: 'said', words: 'Says they’ve paid', day: s.d || dkey(new Date(s.ts)), msg: s.id } : null;
    })
    .filter(Boolean);
}
function mnSaidNow() {
  if (!trmCash() || !coachingOn() || !TRN.at) return [];
  return mnSaidRows({ pays: TRN.pays || [], sample: false });
}
A.mnPaidAside = ({ c: id, m }) => {
  const r = recOf(id);
  r.paidAside = m;
  saveCO();
  trmRedraw();
  toast('Put aside', '', { act: 'mnPaidBack', label: 'Undo', data: { c: id } });
};
A.mnPaidBack = ({ c: id }) => {
  const r = recOf(id);
  delete r.paidAside;
  saveCO();
  trmRedraw();
};
/* rows of Needs a look made here: said they paid, agreements */
function mnMoreNeeds(D) {
  const said = mnSaidRows(D),
    agree = mnAgreeRows(D);
  return {
    n: said.length + agree.length,
    html:
      said
        .map(
          s =>
            `<div class="mn-r" data-k="said"><span class="grow"><b>${esc(s.c.name)}</b><span class="small muted">${esc(s.words)}${s.day ? ' · for ' + esc(mnFmt(s.day)) : ''}</span></span><span class="row mn-b"><button class="btn sm ghost" data-act="mnPaidAside" data-c="${esc(s.c.id)}" data-m="${esc(s.msg)}">Put aside</button><button class="btn sm" data-act="trmPay" data-c="${esc(s.c.id)}">Log it</button></span></div>`,
        )
        .join('') +
      agree
        .map(
          a =>
            `<div class="mn-r" data-k="agree"><span class="grow"><b>${esc(a.c.name)}</b><span class="small muted">${esc(a.words)} · sent ${esc(mnFmt(a.day))}</span></span><span class="row mn-b"><button class="btn sm" data-act="coClient" data-id="${esc(a.c.id)}">Open</button></span></div>`,
        )
        .join(''),
  };
}

/* ---------- round 1: the empty page and the phone's header ---------- */
function mnEmptyHtml() {
  return `<div id="mnBody" class="stack"><section class="card stack" id="mnEmpty"><h2>Start with one of these</h2><p class="small muted">Finance is what each client pays you and when. Only you see it, and every amount is your own typing until card payments are switched on.</p><div class="mn-starts">
    <button class="mn-start" data-act="trmEditAny" id="mnStartTerm"><b>Give a client a fee</b><span class="small muted">What they pay, how often, for how long. Ember then says what is owed and who renews.</span></button>
    <button class="mn-start" data-act="trmPayAny" id="mnStartPay"><b>Log a payment</b><span class="small muted">Something a client paid you, by bank, card, cash or Revolut.</span></button>
    <button class="mn-start" data-act="mnImport" id="mnStartImp"><b>Bring in past payments</b><span class="small muted">A bank statement or Stripe export as CSV, read on this device.</span></button>
  </div><button class="link" data-act="mnSample" id="mnSampleOn" style="align-self:flex-start">See it with sample figures</button></section></div>`;
}
function mnHeadPhone() {
  return `<div class="row" style="gap:var(--s2)"><button class="icon-btn" data-act="mnMore" id="mnMoreB" aria-label="More">${ic('more', 'fill')}</button><button class="btn sm" data-act="trmPayAny" aria-label="Log a payment">${ic('plus')} Log<span class="ah-w"> a payment</span></button></div>`;
}
A.mnMore = () => {
  openSheet(
    `${sh('Finance')}<div class="sheet-b stack" id="mnMoreS"><button class="btn ghost" data-act="mnMonth">This month</button><button class="btn ghost" data-act="mnImport" id="mnImportB">Bring in past payments</button><button class="btn ghost" data-act="mnExport" id="mnExportB">Export</button><button class="btn ghost" data-act="mnHow">Your payment details</button></div>`,
  );
};

/* ---------- round 2: This month ---------- */
function mnMonthRows(D) {
  const d = today();
  if (D.sample) return monthRows(owedRows(D.terms, D.pays, [], monthEnd(d)), d);
  return monthRows(TRN.ahead || [], d);
}
/* the card on the page: how many are left to tick off this month, and the button */
function mnMonthCard(D) {
  const rows = mnMonthRows(D);
  if (!rows.length) return '';
  const now = rows.filter(r => !r.soon),
    late = rows.filter(r => r.late),
    left = trmMoneyWords(mnSum(rows, r => r.take));
  return `<section class="card between" id="mnMonthCard" data-tour="money.month"><span class="grow"><b>This month</b><span class="small muted" style="display:block">${rows.length} to tick off${late.length ? ', ' + late.length + ' late' : ''}${now.length > late.length ? ', ' + (now.length - late.length) + ' due now' : ''} · ${esc(left)} ${D.sample ? 'Sample' : 'Expected'}</span></span><button class="btn sm" data-act="mnMonth" id="mnMonthB">Tick them off</button></section>`;
}
A.mnMonth = () => {
  MNC.undo = null;
  openSheet(`${sh('This month')}<div class="sheet-b stack" id="mnMonthS">${mnMonthHtml()}</div>`, true);
};
function mnMonthHtml() {
  const D = mnData(),
    rows = mnMonthRows(D),
    d = today();
  if (!rows.length)
    return `${MNC.undo ? mnUndoLine() : ''}<p class="small">Nothing left to tick off before ${esc(mnFmt(monthEnd(d)))}.</p>`;
  const opts = PAY_HOW.map(
    ([k, w]) => `<option value="${k}" ${k === MNC.how ? 'selected' : ''}>${esc(w)}</option>`,
  ).join('');
  return `<p class="small muted">Everything owed now or falling due before ${esc(mnFmt(monthEnd(d)))}. Tick one when the money is in: it is logged as a payment you typed in.</p>${
    D.sample
      ? `<p class="small"><span class="pill">Sample</span> Made-up figures; ticking is off.</p>`
      : `<div class="row mn-month-opts" style="gap:var(--s2);flex-wrap:wrap"><label class="f">Paid by<select class="inp" id="mnMonthHow">${opts}</select></label><label class="f">Logged on<select class="inp" id="mnMonthWhen"><option value="due" ${MNC.when === 'due' ? 'selected' : ''}>Its own day</option><option value="today" ${MNC.when === 'today' ? 'selected' : ''}>Today</option></select></label></div>`
  }${MNC.undo ? mnUndoLine() : ''}<div class="mn-list" id="mnMonthL">${rows
    .map(
      r =>
        `<div class="mn-r" data-key="${esc(r.key)}"><span class="grow"><b>${esc(r.name || 'A client')}</b><span class="small muted">${esc(r.k === 'part' ? 'Payment plan' : 'Fee')} · ${r.soon ? 'due ' : r.late ? 'late, due ' : 'due '}${esc(mnFmt(r.due))}</span></span><b class="tn">${esc(amountWords(r.take, r.currency))}</b>${
          D.sample
            ? ''
            : `${typeof mndRowBtn === 'function' ? mndRowBtn(r) : ''}<button class="btn sm${r.soon ? ' ghost' : ''}" data-act="mnTick" data-key="${esc(r.key)}" ${MNC.busy ? 'disabled' : ''}>${MNC.busy === r.key ? 'Logging…' : 'Paid'}</button>`
        }</div>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">Expected, not collected, until ticked. A part payment is logged from Log a payment.</p>`;
}
const mnUndoLine = () =>
  `<div class="between banner" id="mnUndo"><span class="small">Logged ${esc(MNC.undo.name)}.</span>${MNC.undo.id ? `<button class="link small" data-act="mnTickUndo">Undo</button>` : `<span class="tiny muted">Remove it from their sale in Sales</span>`}</div>`;
const mnMonthDraw = () => {
  const b = $('#mnMonthS');
  if (b) b.innerHTML = mnMonthHtml();
};
A.mnTick = async ({ key }) => {
  if (MNC.busy || !trmCash()) return;
  const r = mnMonthRows(mnData()).find(x => x.key === key);
  if (!r) return;
  const h = $('#mnMonthHow'),
    w = $('#mnMonthWhen');
  if (h && h.value) MNC.how = h.value;
  if (w && w.value) MNC.when = w.value === 'today' ? 'today' : 'due';
  const plan = tickPlan(r, MNC.when, today(), MNC.how);
  MNC.busy = key;
  mnMonthDraw();
  try {
    const out = await trmRpc(plan.fn, plan.args);
    MNC.undo = { id: plan.fn === 'money_pay_put' && out && out.id && !out.sale_id ? out.id : '', name: r.name || 'it' };
    await trmLoad(true);
  } catch (e) {
    toast('That could not be logged just now. Try again in a moment.', 'bad');
  } finally {
    MNC.busy = '';
  }
  mnMonthDraw();
  trmRedraw();
};
A.mnTickUndo = async () => {
  const u = MNC.undo;
  if (!u || !u.id) return;
  try {
    await trmRpc('money_pay_drop', { p_id: u.id });
    MNC.undo = null;
    await trmLoad(true);
    toast('Taken off');
  } catch (e) {
    toast('That could not be taken off just now.', 'bad');
  }
  mnMonthDraw();
  trmRedraw();
};

/* ---------- round 2: Coming in, the next 30 days ---------- */
function mnComingCard(D) {
  const d = today(),
    ahead = D.sample ? owedRows(D.terms, D.pays, [], addDays(d, 31)) : TRN.ahead || [],
    c = comingIn(D.terms, D.pays, ahead, d, 30);
  if (!c.n) return '';
  return `<section class="card stack" id="mnComing" data-tour="money.coming"><div class="between"><h2>Coming in</h2><span class="pill">${D.sample ? 'Sample' : 'Expected'}</span></div><div class="mn-weeks">${c.weeks
    .map(
      w =>
        `<div class="mn-wk${w.rows.length ? '' : ' none'}"><span class="tiny muted">${esc(mnFmt(w.from))} to ${esc(mnFmt(w.to))}</span><b class="tn">${esc(trmMoneyWords(w.sum) || 'Nothing due')}</b><span class="tiny muted">${w.rows.length ? w.rows.length + ' payment' + (w.rows.length === 1 ? '' : 's') : ''}</span></div>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">${esc(trmMoneyWords(c.sum))} falls due over the next 30 days by the fees and plans you set. It counts only once it is logged.</p></section>`;
}

/* ---------- round 2: the coach's own payment details ---------- */
A.mnHow = () => {
  const h = CO.payHow || {};
  openSheet(
    `${sh('Your payment details')}<div class="sheet-b stack" id="mnHowS"><p class="small muted">How clients pay you, in your own words. Ember adds them to a reminder you send and never takes a payment.</p><label class="f">Details<textarea class="inp" id="mnHowT" rows="4" maxlength="${HOW_MAX}" placeholder="IBAN IE00 0000 0000 0000 0000 00, Revolut @yourname">${esc(h.t || '')}</textarea></label><label class="f">A link of your own <span class="tiny muted">(optional, https)</span><input class="inp" id="mnHowU" type="url" value="${esc(h.url || '')}" placeholder="https://"></label><label class="row small mn-howck"><input type="checkbox" id="mnHowShow" ${h.show ? 'checked' : ''}><span>Show them to clients who see their term, on the web only</span></label><p class="tiny muted" id="mnHowSay"></p><div class="row" style="gap:var(--s2)"><button class="btn" data-act="mnHowSave">Save</button>${h.t || h.url ? `<button class="btn ghost" data-act="mnHowDrop">Remove them</button>` : ''}</div></div>`,
  );
};
A.mnHowSave = async () => {
  const t = /** @type {HTMLTextAreaElement} */ ($('#mnHowT')).value,
    u = /** @type {HTMLInputElement} */ ($('#mnHowU')).value,
    show = /** @type {HTMLInputElement} */ ($('#mnHowShow')).checked;
  if (payHowBadUrl(u)) {
    $('#mnHowSay').textContent = 'The link must start with https://, or leave it empty.';
    return;
  }
  const h = payHowClean({ t, url: u });
  if (h) CO.payHow = { ...h, ...(show ? { show: 1 } : {}) };
  else delete CO.payHow;
  saveCO();
  closeSheet();
  toast(h ? 'Saved' : 'Removed');
  mnAfterHow();
};
A.mnHowDrop = () => {
  delete CO.payHow;
  saveCO();
  closeSheet();
  toast('Removed');
  mnAfterHow();
};
function mnAfterHow() {
  const s = $('#mnLive');
  if (s) s.outerHTML = mnLiveStrip();
  if (typeof trmShareAll === 'function') trmShareAll(); // a client shown their term sees the new details
}

/* ---------- round 3, the client's side: the next payment and "I've paid" ---------- */
function myPayHtml(who) {
  const part = myTerm(),
    d = today(),
    next = nextDueOf(part, d),
    forDay = payForOf(part, d);
  if (!part || !part.due) return '';
  const said = P.trmPaidSaid && P.trmPaidSaid === forDay,
    how = part.how && trmCash() ? part.how : null;
  return `<div class="stack" id="myPay">${next ? `<div class="trm-r"><span class="muted">Next payment due</span><b>${esc(trmFmt(next))}</b></div>` : ''}${
    how
      ? `<div class="stack mn-howc" id="myPayHow"><span class="small"><b>How to pay ${who}</b></span>${how.t ? `<p class="small" style="white-space:pre-wrap">${esc(how.t)}</p>` : ''}${how.url ? `<a class="link small" href="${esc(how.url)}" target="_blank" rel="noopener noreferrer">${esc(how.url.replace(/^https:\/\//, ''))}</a>` : ''}</div>`
      : ''
  }${
    forDay
      ? said
        ? `<p class="small" id="myPaidSaid">You told ${who} you paid for ${esc(trmFmt(forDay))}. They log it when it is in.</p>`
        : `<button class="btn ghost" data-act="myPaid" id="myPaidB">I’ve paid</button><p class="tiny muted">Sends ${who} a message saying so. It is not a payment.</p>`
      : ''
  }</div>`;
}
A.myPaid = async (_, el) => {
  const part = myTerm(),
    forDay = payForOf(part, today());
  if (!forDay) return;
  if (el) el.disabled = true;
  const ok = await msgSend(null, paidWords(trmFmt(forDay)), PAID_REF(forDay));
  if (ok === false) {
    if (el) el.disabled = false;
    return;
  }
  P.trmPaidSaid = forDay;
  saveProfile();
  const b = $('#myPay');
  if (b) b.outerHTML = myPayHtml(esc(CG.coach.coach_name || 'your coach'));
  toast(sentSay(msgSend.how, 'Sent to ' + (CG.coach.coach_name || 'your coach')));
};
