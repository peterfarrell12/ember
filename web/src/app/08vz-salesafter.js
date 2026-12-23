// Sales, rebuilt: round 2, after a win (owner's approval, 17 December 2026, "Approve as recommended", of
// "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp). The screens; the rules are
// salesafter.js. State SLA2.
//
// A won lead's page shows one track from "yes" to their first fortnight (#slTrack), the board's Won column is the
// three columns after it (Paying, Invited, Coaching), and Today lists anyone stuck on the way (#slStuck). Every step
// is done where it always was (the sale, Money, the invitation, the client's page): this only shows the road and
// opens the next step. Nothing is sent or started by itself, and no amount is drawn here.

const SLA2 = { asked: {} };

/* the sale of a won lead, as the sale card already loads it; asked once a visit for the ones Today needs */
const slaSale = id => (typeof SLX !== 'undefined' && id in SLX.sale ? SLX.sale[id] : undefined);
function slaClientOf(l) {
  if (!l || !l.link || typeof clientList !== 'function') return null;
  return clientList().find(c => c.link === l.link) || null;
}
function slaTrackOf(l) {
  const sale = slaSale(l.id) || null,
    c = slaClientOf(l),
    acc = c && typeof attnSince === 'function' ? attnSince(c) : '',
    offer = sale && slOffersOf(SLS.settings).find(o => o.n === sale.offer);
  return wonTrack(l, sale, {
    today: today(),
    paidState: sale ? slSaleState(sale) : '',
    accepted: acc,
    firstDay: acc ? firstDay({ accepted: acc, today: today() }) : 0,
    agrUsed: !!(offer && offer.agr),
    invPaid: !!(offer && offer.inv),
  });
}

/* ---------- a won lead's page: the track ---------- */
function slaTrackCard(l) {
  if (!l || l.kind !== 'won') return '';
  const t = slaTrackOf(l),
    first = (l.first || 'They').trim(),
    sale = slaSale(l.id),
    cash = slxCash();
  const btn = {
    pkg: () => `<button class="btn sm" data-act="slSaleOpen" data-lead="${esc(l.id)}">Choose the package</button>`,
    paid: () =>
      cash && sale
        ? `<button class="btn sm" data-act="slSaleOpen" data-lead="${esc(l.id)}">Log a payment</button>`
        : '',
    agr: () => `<button class="btn sm" data-act="slSaleOpen" data-lead="${esc(l.id)}">Open the sale</button>`,
    inv: () =>
      SLS.ws === Store.uid && coachingOn() && !l.sample
        ? `<button class="btn sm ember" data-act="slInvite" data-id="${esc(l.id)}">${ic('send')} Invite ${esc(first)}</button>`
        : '',
    in: () =>
      l.code
        ? `<button class="btn sm ghost" data-act="cgInviteCopy" data-code="${esc(l.code)}">Copy their link</button>`
        : '',
    first: () => {
      const c = slaClientOf(l);
      return c
        ? `<button class="btn sm ghost" data-act="coClient" data-id="${esc(c.id)}">Open their page</button>`
        : '';
    },
  };
  const word = { done: 'Done', now: 'Next', part: 'Part paid', todo: '' };
  return `<section class="card stack" id="slTrack" data-tour="sales.track"><div class="between"><h2>After the yes</h2>${t.stuck ? '<span class="pill sla-stuck">Stuck</span>' : ''}</div>
    <ol class="sla-track">${t.steps
      .map(
        s =>
          `<li class="sla-s ${s.st}" data-k="${s.k}"><i aria-hidden="true">${s.st === 'done' ? ic('check') : ''}</i><span class="sla-n"><b>${esc(s.n)}</b><span class="tiny muted">${esc(s.by)}${word[s.st] ? ' · ' + word[s.st] : ''}</span></span>${s.k === t.next && btn[s.k] ? btn[s.k]() : ''}</li>`,
      )
      .join('')}</ol>
    ${t.stuck ? `<p class="small sla-why">${esc(stuckWords(t.stuck, first, t.days).why)}</p>` : ''}
    <p class="tiny muted">Each step is done where it always is: the sale, Finance, the invitation and their page. Nothing here sends anything.</p></section>`;
}

/* ---------- the board's columns after Won ---------- */
const slaCols = cols => wonSplit(cols);
const slaColWords = c => (c.sub ? AFTER_WORDS[c.sub] : SL_KIND_WORDS[c.kind]);

/* ---------- Today: anyone stuck after a yes ---------- */
function slaStuckRows() {
  if (SLS.sample && !slStand()) return [];
  const won = (SLS.leads || []).filter(l => l.kind === 'won' && !l.link);
  // ask for the sales Today needs, a few, once a visit; the card is drawn again when they come
  const ask = won.filter(l => slaSale(l.id) === undefined && !SLA2.asked[l.id]).slice(0, 8);
  if (ask.length && typeof slxSaleLoad === 'function') {
    ask.forEach(l => (SLA2.asked[l.id] = 1));
    Promise.all(ask.map(l => slxSaleLoad(l.id).catch(() => null))).then(() => slRedraw());
  }
  return won
    .map(l => ({ l, t: slaTrackOf(l) }))
    .filter(x => x.t.stuck)
    .sort((a, b) => (b.t.stuck === 'paid') - (a.t.stuck === 'paid') || b.t.days - a.t.days);
}
function slaStuckCard() {
  if (!slOwner() && SLS.role !== 'closer') return '';
  const rows = slaStuckRows();
  if (!rows.length) return '';
  return `<section class="card stack" id="slStuck"><h2>Stuck after a yes</h2><div class="sla-rows">${rows
    .slice(0, 6)
    .map(({ l, t }) => {
      const w = stuckWords(t.stuck, (l.first || '').trim() || 'Someone', t.days);
      return `<div class="sla-row" data-lead="${esc(l.id)}"><button class="sla-who" data-act="slLeadOpen" data-id="${esc(l.id)}"><b>${esc(w.head)}</b><span class="tiny muted">${esc(w.why)}</span></button>${
        t.stuck === 'inv' || t.stuck === 'paid'
          ? SLS.ws === Store.uid && coachingOn()
            ? `<button class="btn sm" data-act="slInvite" data-id="${esc(l.id)}">Invite</button>`
            : ''
          : l.code
            ? `<button class="btn sm ghost" data-act="cgInviteCopy" data-code="${esc(l.code)}">Copy their link</button>`
            : ''
      }</div>`;
    })
    .join(
      '',
    )}</div>${rows.length > 6 ? `<p class="tiny muted">${rows.length - 6} more on the board, under Paying and Invited.</p>` : ''}</section>`;
}

/* ---------- Your packages: what a package starts ---------- */
function slaStarts(o) {
  const pk = libOn() && LIB.items ? pkgList() : [],
    progs = coachingOn() ? ciProgs() : [];
  const w = startsWords(o, {
    pkgName: id => (pk.find(x => x.id === id) || {}).title || '',
    progName: id => (progs.find(p => p[0] === id) || [])[1] || '',
  });
  return w ? `<p class="tiny muted slx-starts">${esc(w)}</p>` : '';
}
