/* ---------- Finance in three tabs (29 December 2026) ----------
   Peter's yes of 29 December 2026 to "Sales, Marketing and Finance: the flows and what coaches come to do"
   (https://claude.ai/artifact/UygB1U9wnphu89qBtPCk5Y): the page that had grown to about a dozen cards is three tabs,
   one question each, with one main button and everything that is set once behind Set up. It is what every coach
   sees; there is no switch.

     This month  who has paid and who has not: the fees and plan parts to tick off, what needs a look, what was paid,
                 what falls due over the next 30 days. Log a payment
     Renewals    who is ending and what happens next: terms ending, who is at risk, who left and why. Renew
     Results     how the business is doing: the figures, by client, by package, every payment. Export

   The cards themselves are where they were (08vy-money.js, 08vy-moneyc.js, 08vy-moneyd.js); this file is the page
   around them. Set up is the area's own sheet (08vz-areahelp.js, moneySetup in areahelp.js) with Finance's extras
   under it (mnSetMore). A client's term stays on their own page: their name in any row opens it.

   A new card goes inside one of the three tabs, never a fourth tab and never a card above them. */
const MN_TABS = [
  ['month', 'This month'],
  ['renew', 'Renewals'],
  ['results', 'Results'],
];

function viewMoney() {
  bzPrep();
  return `<div class="bz ${coDesk() ? 'bz-desk' : ''}" id="mnPage">${areaHead('Finance', 'What your clients pay you', `<span class="row ah-bar">${ahButtons('money')}${mnMainBtn()}</span>`)}${ahWelcome('money')}${mnPageBody()}</div>`;
}
/** to Finance, on the tab named (month, renew or results) or the one last open */
A.mnOpen = ({ v } = {}) => {
  if (MN_TABS.some(t => t[0] === v)) MNS.tab = v;
  A.tab({ tab: 'money' });
};
A.mnTab = ({ v }) => {
  MNS.tab = MN_TABS.some(t => t[0] === v) ? v : 'month';
  render();
};

/* the tab's one main button */
function mnMainBtn() {
  if (!trmCash() || !trmServer()) return '';
  if (MNS.tab === 'renew')
    return `<button class="btn sm ember" data-act="mnRenewPick" id="mnRenewB">${ic('check')} Renew</button>`;
  if (MNS.tab === 'results')
    return `<button class="btn sm" data-act="mnExport" id="mnExportB">${ic('out')} Export</button>`;
  return `<button class="btn sm ember" data-act="trmPayAny" id="mnPayB" aria-label="Log a payment">${ic('plus')} <span>Log<span class="ah-w"> a payment</span></span></button>`;
}

function mnPageBody() {
  if (!trmCash() || !trmServer()) return '';
  trmWant();
  mnAskPay();
  if (!TRN.at && !MNS.sample)
    return `<div id="mnBody" class="stack">${mnTabsHtml('', 0)}<section class="card"><div class="busy"><div class="spinner"></div>Reading what you logged</div></section></div>`;
  const D = mnData(),
    d = today(),
    needs = mnNeeds(D, d),
    none = !D.terms.length && !D.pays.length && !D.owed.length && !needs && !MNC.undo;
  if (none) return mnEmptyHtml();
  const late = mnMonthRows(D).filter(r => r.late).length,
    ends = moneyAlerts(D.terms, [], d).length;
  return `<div id="mnBody" class="stack">${mnTabsHtml(late, ends)}${
    D.sample
      ? `<section class="card between" id="mnSampleBar"><span class="small"><span class="pill">Sample</span> Made-up figures from the Sample clients, on this device only. None of it is counted.</span><button class="btn sm ghost" data-act="mnSample">Put the sample away</button></section>`
      : ''
  }${MNS.tab === 'renew' ? mnRenewTab(D, d) : MNS.tab === 'results' ? mnResultsTab(D, d) : mnMonthTab(D, d, needs)}</div>`;
}
function mnTabsHtml(late, ends) {
  const n = { month: [late, 'late'], renew: [ends, 'ending soon'] };
  return `<div class="seg mn-tabs" id="mnTabs" role="tablist" aria-label="Finance" data-tour="money.tabs">${MN_TABS.map(
    ([k, w]) =>
      `<button type="button" role="tab" data-act="mnTab" data-v="${k}" aria-selected="${MNS.tab === k}" aria-pressed="${MNS.tab === k}">${w}${n[k] && n[k][0] ? ` <b class="tn" aria-label="${n[k][0]} ${n[k][1]}">${n[k][0]}</b>` : ''}</button>`,
  ).join('')}</div>`;
}

/* ---------- This month ---------- */
const mnMonthTab = (D, d, needs) =>
  mnMonthFigs(D, d) + mnMonthCard(D) + needs + mnPaidCard(D, d) + mnComingCard(D) + (D.sample ? '' : mnCardsCard());
const mnMonthPays = (D, d) => D.pays.filter(p => p.paid_on >= d.slice(0, 7) + '-01' && p.paid_on <= d);
/* in so far, still to come and how much of that is late: only what has something behind it */
function mnMonthFigs(D, d) {
  const rows = mnMonthRows(D),
    figs = [
      [mnMoney(mnSum(mnMonthPays(D, d), p => p.amount)), 'In so far', 'mnIn'],
      [mnMoney(mnSum(rows, r => r.take)), 'Still to come', 'mnToCome'],
      [
        mnMoney(
          mnSum(
            rows.filter(r => r.late),
            r => r.take,
          ),
        ),
        'Of that, late',
        'mnLate',
      ],
    ].filter(x => x[0]);
  if (!figs.length) return '';
  return `<section class="card" id="mnMonthFigs"><div class="mh-figs mn-figs">${figs
    .map(([v, l, id]) => `<div id="${id}"><b class="tn">${esc(v)}</b><span class="tiny muted">${l}</span></div>`)
    .join('')}</div></section>`;
}
/* who has paid, this month: the newest first, the rest under Results */
function mnPaidCard(D, d) {
  const all = mnMonthPays(D, d).filter(p => p.amount > 0);
  if (!all.length) return '';
  return `<section class="card stack" id="mnPaid"><div class="between"><h2>Paid this month</h2><span class="pill">${all.length}</span></div><div class="trm-pays">${all
    .slice(0, 6)
    .map(
      p =>
        `<div class="trm-p"><span class="grow">${mnName(p.client_ref, trmWho(p), D)}<span class="small muted">${esc(mnFmt(p.paid_on))} · ${esc(TRM_KIND[p.kind] || 'Payment')}${p.src === 'stripe' ? ' · From Stripe' : ''}</span></span><b class="tn">${esc(amountWords(p.amount, p.currency))}</b></div>`,
    )
    .join(
      '',
    )}</div><button class="link small" data-act="mnTab" data-v="results" style="align-self:flex-start">Every payment, under Results</button></section>`;
}
/* a payment that looks missed and is not on the list to tick off (an older server gives no month ahead) */
function mnMissedLeft(D, d) {
  const on = new Set(mnMonthRows(D).map(r => r.id + ':' + r.due));
  return moneyAlerts([], D.owed, d).filter(a => !on.has(a.id + ':' + a.day));
}
/* chasing a late payment: a message with words to start from, or the lead's own page when they are not a client yet */
function mnChaseBtns(ref, lead, D) {
  if (D.sample) return '';
  const c = trmClientOf(ref || '');
  if (c)
    return c.kind === 'live'
      ? `<button class="btn sm ghost" data-act="mnRemind" data-c="${esc(c.id)}">${ic('chat')} Remind</button>`
      : '';
  return lead
    ? `<button class="btn sm ghost" data-act="slOpen" data-lead="${esc(lead)}" aria-label="Open in Sales">In Sales</button>`
    : '';
}

/* ---------- Renewals ---------- */
const mnRenewTab = (D, d) => mnRenewals(D, d) + mndRiskCard(D, d) + mnLeft(D);
/* Renew: who, soonest first, then the same sheet each row opens */
A.mnRenewPick = () => {
  const D = mnData(),
    rows = renewRows(D.terms, today(), 3650);
  openSheet(
    `${sh('Who is renewing?')}<div class="sheet-b stack" id="mnRenewS">${
      rows.length
        ? `<p class="small muted">Everyone on a term with an end and no answer recorded, soonest first.</p><div class="stack" style="gap:var(--s1)">${rows
            .map(
              t =>
                `<button class="crow" data-act="mnRenewGo" data-id="${esc(t.id)}"><span class="av sm">${esc(initials(t.name || 'A client'))}</span><span class="grow"><b>${esc(t.name || 'A client')}</b><span class="small muted" style="display:block">${t.ends_on < today() ? 'Ended' : 'Ends'} ${esc(mnFmt(t.ends_on))}${t.fee ? ' · ' + esc(feeWords(t)) : ''}</span></span></button>`,
            )
            .join('')}</div>`
        : `<p class="small">Nobody is on a term with an end that is still to be settled.</p>${D.sample ? '' : `<button class="btn" data-act="trmEditAny">Set a term</button>`}`
    }</div>`,
  );
};
A.mnRenewGo = ({ id }) => {
  closeSheet();
  A.mnOutcome({ id });
};

/* ---------- Results ---------- */
const mnResultsTab = (D, d) =>
  mnTiles(D, d) + mnByClient(D, d) + mnByOffer(D, d) + mnPaysCard(D) ||
  `<section class="card"><p class="small muted">Nothing to count yet. Your figures show here once a fee is set or a payment is logged.</p></section>`;

/* ---------- a name in a row: the client's own term, on their page ---------- */
function mnName(ref, name, D) {
  const c = D.sample ? null : trmClientOf(ref || '');
  return c
    ? `<button class="mn-nm" data-act="mnTo" data-id="${esc(c.id)}" title="Their term and fee">${esc(name || c.name)}</button>`
    : `<b>${esc(name || 'A client')}</b>`;
}
A.mnTo = ({ id }) => {
  A.coClient({ id });
  A.ccTab({ t: 'bill' });
};

/* ---------- Set up: what is done once in a while, under the rows of the area's own sheet ---------- */
function mnSetMore() {
  const row = (act, id, icon, t, s) =>
    `<button class="cs-item" data-act="ahGo" data-to="${act}" id="${id}"><span class="cs-tick">${ic(icon)}</span><span class="grow"><b>${t}</b><small>${s}</small></span>${ic('chev-r')}</button>`;
  return `<h3 class="ah-h">When you need it</h3><div class="cs-items ah-items">${row('mnImport', 'mnImportB', 'upload', 'Bring in past payments', 'A bank statement or Stripe export as CSV, read on this device.')}${
    MNS.sample
      ? row('mnSample', 'mnSampleB', 'users', 'Put the sample away', 'Back to your own figures.')
      : row('mnSample', 'mnSampleB', 'users', 'See it with sample figures', 'Made up, marked Sample and never counted.')
  }</div>${mndStripeCard({})}`;
}
