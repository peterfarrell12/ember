/* ---------- Money, wave C (21 December 2026) ----------
   Card payments through Ember, asked for from a client's term or from one part of a sale's plan (C2, C3); giving
   back a payment Stripe took (C5); the coach's payouts, balance and disputes read from Stripe on a press (C5); who
   is at risk of not carrying on, by rules (C6); Ember AI's renewal draft (C7); a receipt for a typed payment (C9).
   The rules are in moneycards.js; the pay function (supabase/functions/pay) is the only thing that talks to Stripe.

   The rules that hold: everything here is on the web only (`trmCash()`), never inside the phone apps; anything that
   needs Stripe is drawn only once `cardsLive(PAY.srv)` holds, which needs the owner's `client_pay` switch (testers
   first), the coach's connected account and Stripe's own yes, and otherwise the strip at the top says Not open yet;
   only Stripe's signed notice marks a payment or a refund in the ledger, so nothing here writes one; Ember AI's draft
   goes into the conversation's box and is never sent by itself; the at-risk list is counted, never by Ember AI, and
   tells nobody. */

const MND = { money: null, moneyBusy: false, moneyErr: '', draft: '' };
/* the browser test stands in for the pay function with window.__termStand.pay and .srv, only in the device-only mode */
const mndStand = () => (trmStand() && window.__termStand.pay ? window.__termStand : null);
const mndSrv = () => (mndStand() ? mndStand().srv : PAY.srv);
const mndCall = (action, body) =>
  mndStand() ? Promise.resolve(mndStand().pay(action, body || {})) : payCall(payAccess, action, body);
const mndLive = () =>
  trmCash() && (!!mndStand() || (typeof payHere === 'function' && payHere())) && cardsLive(mndSrv());
/* the line beside an ask while card payments wait: never a date */
const mndWaitLine = () =>
  trmCash() && mndSrv() && !cardsLive(mndSrv())
    ? `<span class="tiny muted" id="mndWait">Card payments in Ember: not open yet</span>`
    : '';

/* ---------- asking to pay (C2, C3) ---------- */
/* on a client's term card, beside Log a payment */
function trmAskBtn(c, t) {
  if (!t || !c || c.kind === 'sample' || c.self || !trmCash()) return '';
  if (!mndLive()) return '';
  const ok = askTermOk(t);
  return ok.ok
    ? `<button class="btn sm ghost" data-act="mndAskTerm" data-id="${esc(t.id)}">${ic('card')} Ask to pay by card</button>`
    : '';
}
/* on a row of This month: a fee asks for the term, a plan part for what is left of that part */
function mndRowBtn(r) {
  if (!mndLive() || !r) return '';
  if (r.k === 'part')
    return askPartOk(r)
      ? `<button class="btn sm ghost" data-act="mndAskPart" data-sale="${esc(r.id)}" data-ref="${esc(r.ref || '')}" aria-label="Ask ${esc(r.name || 'them')} to pay by card">Card link</button>`
      : '';
  const t = (TRN.rows || []).find(x => x.id === r.id);
  return t && askTermOk(t).ok
    ? `<button class="btn sm ghost" data-act="mndAskTerm" data-id="${esc(t.id)}" aria-label="Ask ${esc(r.name || 'them')} to pay by card">Card link</button>`
    : '';
}
A.mndAskTerm = ({ id }, el) => mndAsk({ term: id }, el);
A.mndAskPart = ({ sale, ref }, el) => mndAsk({ sale, part: ref }, el);
async function mndAsk(body, el) {
  if (!mndLive()) return;
  if (el) el.disabled = true;
  try {
    const r = await mndCall('request', { ...body, coach_name: P.coachName || '' });
    if (!mndStand()) await payLoad(true).catch(() => {});
    const q = r.request || {};
    openSheet(
      `${sh('Send this link')}<div class="sheet-b stack" id="mndAskOut"><p class="small"><b>${esc(q.name || 'Coaching')}</b>, ${esc(termsWords(q))}.</p>
      <input class="inp" id="mndUrl" readonly value="${esc(payLink(q.code))}" aria-label="Payment link">
      <button class="btn ember" data-act="payCopy" data-code="${esc(q.code)}">${ic('copy')} Copy link</button>
      <p class="tiny muted">Send it however you usually talk. They pay on Stripe's own page, into your own Stripe account; Ember takes no cut. It is marked paid in Finance once Stripe confirms it, usually within a minute. Asking again for the same thing gives the same link. If a card payment fails, Stripe tries again over the next days and nothing in Ember is switched off for them.</p></div>`,
    );
  } catch (e) {
    toast(typeof payWhy === 'function' ? payWhy(e) : 'That did not work. Try again.');
  }
  if (el) el.disabled = false;
}

/* ---------- a row of the ledger: give back (C5) or a receipt (C9) ---------- */
function mndPayBtns(p, D) {
  if (!trmCash() || (D && D.sample)) return '';
  if (canGiveBack(p, mndLive()))
    return `<button class="link small" data-act="mndBack" data-id="${esc(p.id)}">Give back</button>`;
  if (p.src === 'typed' && Number(p.amount) > 0)
    return `<button class="link small" data-act="mndReceipt" data-id="${esc(p.id)}">Receipt</button>`;
  return '';
}
const mndPay = id => (TRN.pays || []).find(p => String(p.id) === String(id));
A.mndBack = ({ id }) => {
  const p = mndPay(id);
  if (!p || !mndLive()) return;
  MND.once = String(Date.now());
  openSheet(
    `${sh('Give back to ' + (trmWho(p).split(' ')[0] || 'them'))}<div class="sheet-b stack"><p class="small">${esc(amountWords(p.amount, p.currency))} was paid by card on ${esc(mnFmt(p.paid_on))}. Type how much to give back. If some of it was given back already, Stripe says how much is left.</p>
    <label class="f">Amount to give back<input class="inp tn" id="mndBackAmt" inputmode="decimal" value="${esc(String(p.amount))}" autocomplete="off"></label>
    <p class="tiny muted" id="mndBackSay">Stripe returns it to the card they paid with, from your Stripe balance. It shows in Finance once Stripe confirms it. A refund cannot be taken back.</p></div>
    <div class="sheet-f"><button class="btn" data-act="mndBackGo" data-id="${esc(p.id)}">Give it back</button></div>`,
  );
};
A.mndBackGo = async ({ id }, el) => {
  const p = mndPay(id),
    inp = /** @type {HTMLInputElement | null} */ ($('#mndBackAmt')),
    say = $('#mndBackSay');
  if (!p || !inp) return;
  const cents = giveBackCents(inp.value, p.amount);
  if (cents == null) {
    if (say) say.textContent = 'Type an amount above nought and no more than was paid.';
    return;
  }
  if (el) el.disabled = true;
  try {
    const r = await mndCall('refund', { id: p.id, amount: cents, once: MND.once });
    closeSheet();
    toast(
      `Stripe is giving back ${amountWords((r.refund && r.refund.amount ? r.refund.amount : cents) / 100, p.currency)}. It shows here once Stripe confirms it.`,
      'good',
    );
    setTimeout(() => trmLoad(true).then(trmRedraw), 4000);
  } catch (e) {
    if (el) el.disabled = false;
    if (say) say.textContent = typeof payWhy === 'function' ? payWhy(e) : 'That did not go through. Try again.';
  }
};
A.mndReceipt = ({ id }) => {
  const p = mndPay(id);
  if (!p || p.src !== 'typed') return;
  const how = Object.fromEntries(PAY_HOW.map(h => [h[0], h[1]])),
    page = (typeof CG !== 'undefined' && CG.page) || {},
    bytes = receiptPdf({
      coach: P.coachName || page.name || 'Your coach',
      who: trmWho(p),
      amount: p.amount,
      currency: p.currency,
      on: p.paid_on,
      what: TRM_KIND[p.kind] || 'Coaching',
      how: how[p.how] || '',
      ref: p.ref && p.kind !== 'sale' && !/^imp:/.test(p.ref) ? p.ref : '',
      no: receiptNo(p.id),
    }),
    file = new File([bytes], 'receipt-' + receiptNo(p.id) + '.pdf', { type: 'application/pdf' }),
    a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Receipt made on this device. Ember keeps no copy.');
};

/* ---------- payouts, balance and disputes, read from Stripe on a press (C5) ---------- */
function mndStripeCard(D) {
  if (!mndLive() || (D && D.sample)) return '';
  const m = MND.money;
  const amt = (v, c) => amountWords((Number(v) || 0) / 100, String(c || '').toUpperCase());
  const body = MND.moneyBusy
    ? `<div class="busy"><div class="spinner"></div>Asking Stripe</div>`
    : MND.moneyErr
      ? `<p class="small">${esc(MND.moneyErr)}</p>`
      : m
        ? `${
            m.balance && (m.balance.available.length || m.balance.pending.length)
              ? `<p class="small">${m.balance.available.map(b => 'Available ' + esc(amt(b.amount, b.currency))).join(' · ')}${m.balance.pending.length ? ' · ' + m.balance.pending.map(b => 'On its way ' + esc(amt(b.amount, b.currency))).join(' · ') : ''}</p>`
              : ''
          }${
            m.disputes.length
              ? `<div class="mn-list" id="mndDisputes">${m.disputes
                  .map(
                    x =>
                      `<div class="mn-r"><span class="grow"><b>Disputed ${esc(amt(x.amount, x.currency))}</b><span class="small muted">${esc(x.on ? mnFmt(x.on) : '')}${x.reason ? ' · ' + esc(x.reason.replace(/_/g, ' ')) : ''}${x.by && /needs_response|warning_needs_response/.test(x.status) ? ' · answer by ' + esc(mnFmt(x.by)) : ''}</span></span>${/needs_response/.test(x.status) ? '<span class="pill bad">Needs an answer</span>' : `<span class="pill">${esc(x.status.replace(/_/g, ' '))}</span>`}</div>`,
                  )
                  .join(
                    '',
                  )}</div><p class="tiny muted">Answer a dispute in your Stripe dashboard. Ember cannot answer one for you.</p>`
              : `<p class="small muted">No disputes.</p>`
          }${
            m.payouts.length
              ? `<h3 class="small" style="margin-top:var(--s3)">Payouts to your bank</h3><div class="mn-list" id="mndPayouts">${m.payouts
                  .map(
                    x =>
                      `<div class="mn-r"><span class="grow"><b>${esc(amt(x.amount, x.currency))}</b><span class="small muted">${esc(x.on ? mnFmt(x.on) : '')}</span></span><span class="pill">${esc(x.status.replace(/_/g, ' '))}</span></div>`,
                  )
                  .join('')}</div>`
              : `<p class="small muted">No payouts yet.</p>`
          }`
        : `<p class="small muted">What Stripe holds for you, what it has sent to your bank and any dispute, read from your own Stripe account when you ask. Ember keeps none of it.</p>`;
  return `<section class="card stack" id="mndStripe"><div class="between"><h2>Payouts and disputes</h2><span class="pill">From Stripe</span></div><div id="mndStripeB">${body}</div><button class="btn sm ghost" data-act="mndMoney" style="align-self:flex-start"${MND.moneyBusy ? ' disabled' : ''}>${m ? 'Ask again' : 'Read from Stripe'}</button></section>`;
}
A.mndMoney = async () => {
  if (!mndLive() || MND.moneyBusy) return;
  MND.moneyBusy = true;
  MND.moneyErr = '';
  trmRedraw();
  try {
    MND.money = await mndCall('stripe_money');
  } catch (e) {
    MND.moneyErr = typeof payWhy === 'function' ? payWhy(e) : 'Stripe could not be reached. Try again.';
  }
  MND.moneyBusy = false;
  trmRedraw();
};

/* ---------- who is at risk of not carrying on (C6) ---------- */
function mndRiskPeople(D, d) {
  if (D.sample) return [];
  const late = new Set((D.owed || []).filter(o => Number(o.late) > 0 && o.client_ref).map(o => o.client_ref));
  return clientList()
    .filter(
      c =>
        (c.kind === 'live' || c.kind === 'manual') && !c.self && !(typeof coArchived === 'function' && coArchived(c)),
    )
    .map(c => {
      const ref = c.kind === 'live' ? c.link : 'h:' + c.id,
        t = (D.terms || []).find(x => x.client_ref === ref && !x.closed),
        ck = typeof attnCk === 'function' ? attnCk(c) : null,
        tl = typeof lightOf === 'function' ? lightOf(c) : null;
      if (!t && !late.has(ref)) return null;
      return {
        ref,
        name: c.name,
        late: late.has(ref),
        ends: t && t.kind !== 'rolling' && t.ends_on && !t.outcome ? t.ends_on : null,
        missed: (ck && ck.missed) || 0,
        red: !!(tl && tl.c === 'r'),
      };
    })
    .filter(Boolean);
}
function mndRiskCard(D, d) {
  const rows = atRisk(mndRiskPeople(D, d), d);
  if (!rows.length) return '';
  return `<section class="card stack" id="mndRisk"><div class="between"><h2>At risk of not carrying on</h2><span class="pill">${rows.length}</span></div><div class="mn-list">${rows
    .slice(0, 12)
    .map(r => {
      const c = trmClientOf(r.ref);
      return `<div class="mn-r"><span class="grow"><b>${esc(r.name || 'A client')}</b><span class="small muted">${r.why.map(k => esc(RISK_WORDS[k])).join(' · ')}${r.ends ? ' · ends ' + esc(mnFmt(r.ends)) : ''}</span></span>${c ? `<span class="row mn-b"><button class="btn sm ghost" data-act="coClient" data-id="${esc(c.id)}">Open</button>${c.kind === 'live' ? `<button class="btn sm ghost" data-act="chat" data-id="${esc(c.id)}">Message</button>` : ''}</span>` : ''}</div>`;
    })
    .join(
      '',
    )}</div><p class="tiny muted">Counted by rules from what you already see: a payment that looks missed, a term ending within ${RISK.days} days with ${RISK.missed} or more check-ins missed, or a light you set to red. Nobody is told, and Ember AI is not asked.</p></section>`;
}

/* ---------- Ember AI's renewal draft (C7) ---------- */
function mndDraftBtn(t) {
  const c = trmClientOf(t.client_ref);
  if (!c || c.kind !== 'live' || c.self || !AI.sample) return '';
  return `<button class="btn sm ghost" data-act="mndDraft" data-id="${esc(t.id)}">${ic('spark')} Draft a message</button>`;
}
A.mndDraft = async ({ id }, el) => {
  const t = (TRN.rows || []).find(x => x.id === id),
    c = t && trmClientOf(t.client_ref);
  if (!t || !c || MND.draft) return;
  MND.draft = id;
  if (el) {
    el.disabled = true;
    el.textContent = 'Drafting…';
  }
  const comp = typeof cmCompliance === 'function' ? cmCompliance(c) : null,
    v = renewVars(
      {
        name: c.name,
        since: (typeof attnSince === 'function' && attnSince(c)) || t.starts_on || null,
        ends: t.ends_on || null,
        parts: comp ? comp.parts : [],
      },
      today(),
    );
  if (typeof coTone === 'function' && coTone()) v.tone = coTone();
  try {
    const r = await AI.sample.json(['renewal_draft', v], { cache: false }),
      got = renewalDraftCheck(r, v.nums.split(',').map(Number));
    if (!got || !got.text) throw { code: 'bad_reply' };
    MND.draft = '';
    closeAll();
    A.chat({ id: c.id });
    setTimeout(() => {
      const box = /** @type {HTMLTextAreaElement | null} */ ($('#chT'));
      if (box) {
        box.value = got.text;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.focus();
      }
      toast(
        'Drafted by Ember AI · not sent. Read it, change it and send it yourself.' +
          (got.left ? ` ${got.left} line${got.left === 1 ? ' was' : 's were'} left out.` : ''),
      );
    }, 250);
  } catch (e) {
    MND.draft = '';
    if (el) {
      el.disabled = false;
      el.textContent = 'Draft a message';
    }
    toast(
      e && e.code === 'bad_reply' ? 'The draft came back with something Ember does not send. Try again.' : aiError(e),
    );
  }
};

/* a term paused, changed or ended: the card payments that followed it are stopped by the pay function, asked once
   each time the terms are read again (it stops only requests whose term has closed, at the end of what is paid) */
function mndSweep() {
  if (!mndLive() || mndStand()) return;
  const closed = (TRN.rows || []).filter(t => t.ended_on).length;
  if (closed === MND.closed) return;
  MND.closed = closed;
  payCall(payAccess, 'term_sweep').catch(() => {});
}
