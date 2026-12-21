/* ================= payments =================
   Money between a coach and a client, and between an account and Ember, all through Stripe. The server
   function is supabase/functions/pay; pay.js holds the words and sums. This file is the screens.

   A coach    Library, Payments: connect a Stripe account of their own, keep a price list, see income.
              On a client: ask for payment, which makes a link to send them; see whether it is paid; stop it.
   A client   In their Coach space and under You, Payments: what they pay, when the next payment is, and a
              way to stop it that is as easy as starting. On the website an unpaid request has a Pay button.

   The rules that must hold:
   - Only Stripe's signed notice to the server marks anything as paid. The app reads the result; it cannot
     write it, and coming back from Stripe's page proves nothing.
   - Nothing is sold inside the iPhone or Android app (payCanBuy). There, an unpaid request is not shown to
     the person asked to pay, no price is offered and no link leads to a payment page. What is already
     being paid is shown, with the way to stop it. A coach's own tools (their price list, making a link to
     send) are the coach's business records and are shown everywhere.
   - Stopping payment and ending the coaching are separate, and each says so about the other. Ending the
     coaching does stop the payments for it.
   - Ember holds no card or bank details: people type those on Stripe's pages. */
const PAY = { at: 0, busy: false, acct: null, offers: [], reqs: [], receipts: [], srv: null, plans: null, plan: null };
const payAccess = { ...aiAccess, url: aiAccess.url.replace(/\/ai$/, '/pay') };
const payHere = () => coachingOn();
const payCanBuy = () => !isNative();
const payApiNow = async () => payApi(await supabaseClient(), Store.uid);
const PAY_WHY = {
  not_set_up: 'Card payments are not switched on for Ember yet.',
  connect_off: 'Taking payments from clients in Ember is coming later.',
  not_ready: 'Finish setting up Stripe first, under Library, Payments.',
  not_found: 'That is no longer there. Close this and look again.',
  not_allowed: 'That can no longer be changed here.',
  stripe_busy: 'Stripe is busy. Try again in a minute.',
  stripe_refused: 'Stripe did not accept that. Try again, or check your Stripe account.',
  stripe_unreachable: 'Stripe did not answer. Try again in a minute.',
  session_expired: 'Sign in to Ember again first.',
  bad_amount: 'That is more than is left to give back, or under the smallest amount.',
  bad_currency: 'Card payments are in euro or sterling.',
  given_back: 'All of this payment has been given back already.',
  term_ending: 'This term ends today. Record what happened with it first.',
};
const payWhy = e => PAY_WHY[e && e.code] || 'That did not go through. Check your connection and try again.';
const payDay = when => (when ? new Date(when).toLocaleDateString('en-IE', { day: 'numeric', month: 'long' }) : '');
const payLink = code => siteBase() + 'pay.html?c=' + encodeURIComponent(code);
const payClientName = r => {
  const l = r.link_id && CG.clients.find(x => x.id === r.link_id);
  return l ? l.client_name || 'Client' : r.client_id ? 'A former client' : 'Someone not on Ember yet';
};

/* The tiers and the free days as the server last gave them (the pay function's `plans` reply signed in,
   plan_facts() before that): no person is in them. The sign-in screen says the free days, so it asks once. */
const PLAN_FACTS = 'ember:planFacts';
function planFactsKeep(f) {
  LS.set(PLAN_FACTS, JSON.stringify({ tiers: f.tiers || [], trial_days: f.trial_days, grace_days: f.grace_days }));
}
(() => {
  try {
    setPlans(JSON.parse(LS.get(PLAN_FACTS) || 'null'));
  } catch (e) {
    /* the starting figures stand */
  }
})();
let planFactsAsked = false;
async function planFactsLoad() {
  if (planFactsAsked || DEMO) return;
  planFactsAsked = true;
  try {
    const { data } = await (await supabaseClient()).rpc('plan_facts');
    if (data && setPlans(data)) planFactsKeep(data);
  } catch (e) {
    planFactsAsked = false;
  }
}

/* What the database holds for this person, under its own rules: read here, never written. */
async function payLoad(force) {
  if (!payHere() || PAY.busy || DEMO || (!force && Date.now() - PAY.at < 20000)) return;
  PAY.busy = true;
  try {
    const api = await payApiNow(),
      d = new Date(),
      since = new Date(d.getFullYear(), d.getMonth() - 1, 1).toISOString();
    const lead = isCoach(),
      // asked for alongside the rest; each keeps what was last known when it fails
      own = api.myPlan().catch(() => PAY.plan),
      // the tiers, once
      plans = PAY.plans || !lead ? PAY.plans : payCall(payAccess, 'plans').catch(() => null),
      // a coach's way in is shown only once the server says card payments are switched on: asked once
      srv = PAY.srv || !lead ? PAY.srv : payCall(payAccess, 'account').catch(() => null);
    const [acct, offers, reqs, receipts] = await Promise.all([
      api.account(),
      api.offers(),
      api.requests(),
      api.receipts(since),
    ]);
    Object.assign(PAY, { acct, offers, reqs, receipts, at: Date.now() });
    // where this person stands with Ember's own plans; before that part of the server exists, nothing changes
    PAY.plan = await own;
    PAY.plans = await plans;
    // the tiers' names and limits, and the free days, are the server's (ember_plans): laid over what the app
    // starts with, and kept on the device for the next time it opens
    if (PAY.plans && setPlans(PAY.plans)) planFactsKeep(PAY.plans);
    PAY.srv = await srv;
  } catch (e) {
    /* shown as it was last known */
  } finally {
    PAY.busy = false;
  }
}
/* what this person is asked to pay, or is paying, as a client */
const payMine = () =>
  PAY.reqs.filter(r => r.client_id === Store.uid && r.status !== 'withdrawn' && (payCanBuy() || r.status !== 'open'));

function payState(r, who) {
  const end = payDay(r.period_end);
  switch (r.status) {
    case 'open':
      return ['', who === 'coach' ? 'Waiting to be paid' : 'Not paid yet'];
    case 'paid':
      return ['good', 'Paid'];
    case 'active':
      return ['good', end ? 'Paying. Next payment ' + end : 'Paying'];
    case 'cancelling':
      return ['', end ? 'Stops on ' + end + '. No more payments are taken.' : 'Stopping. No more payments are taken.'];
    case 'late':
      // C4: Stripe tries again by itself; nothing in Ember is switched off for anyone
      return [
        'bad',
        who === 'coach'
          ? 'The last payment did not go through. Stripe tries again over the next days; they keep everything in Ember.'
          : 'The last payment did not go through. Stripe tries again over the next days, and nothing in Ember is switched off.',
      ];
    case 'ended':
      return ['', 'Ended'];
    default:
      return ['', 'Withdrawn'];
  }
}
/* one request: what it is, its terms, where it stands, and what can be done about it */
function payRow(r, who) {
  const [tone, state] = payState(r, who),
    acts = [];
  if (who === 'coach') {
    if (r.status === 'open')
      acts.push(
        `<button class="link" data-act="payCopy" data-code="${esc(r.code)}">Copy link</button>`,
        `<button class="link" data-act="payWithdraw" data-id="${r.id}">Withdraw</button>`,
      );
    if (r.status === 'active' || r.status === 'late')
      acts.push(`<button class="link" data-act="payStop" data-id="${r.id}">Stop</button>`);
  } else {
    if (r.status === 'open' && payCanBuy())
      acts.push(
        `<a class="btn sm ember" href="${esc(payLink(r.code))}" target="_blank" rel="noopener">Pay by card</a>`,
      );
    if (r.status === 'active' || r.status === 'late')
      acts.push(`<button class="link" data-act="payStop" data-id="${r.id}">Stop payments</button>`);
    if (r.status === 'cancelling')
      acts.push(`<button class="link" data-act="payKeep" data-id="${r.id}">Keep it going</button>`);
  }
  return `<div class="pay-row"><div class="grow" style="min-width:0"><b class="ell">${esc(r.name)}</b><small>${esc((who === 'coach' ? payClientName(r) + ' · ' : r.coach_name ? r.coach_name + ' · ' : '') + termsWords(r))}</small><small class="pay-st ${tone}">${esc(state)}</small></div>${acts.length ? `<div class="pay-acts">${acts.join('')}</div>` : ''}</div>`;
}

/* ---------- the coach: Library, Payments ---------- */
function payKitTile() {
  // hidden until Ember's own Stripe account exists, like any feature that is waiting for its switch
  if (!payHere() || !PAY.srv || !PAY.srv.set_up) return '';
  const paying = PAY.reqs.filter(r => r.coach_id === Store.uid && stillPaying(r)).length;
  if (PAY.srv.connect === false && !PAY.srv.connected)
    return `<button class="act" data-act="payHome" style="width:100%">${ic('card')}<span>Payments<small>Your Ember plan</small></span></button>`;
  return `<button class="act" data-act="payHome" style="width:100%">${ic('card')}<span>Payments<small>${PAY.acct && PAY.acct.ready ? (paying ? paying + ' client' + (paying === 1 ? '' : 's') + ' paying' : 'Ready to take payments') : 'Get paid by card'}</small></span></button>`;
}
function payHomeHtml() {
  const s = PAY.srv,
    out = [];
  if (!s) return `<div class="busy"><div class="spinner"></div>Checking with Stripe</div>`;
  const cut = s.fee > 0 ? `Ember keeps ${s.fee}% of each payment.` : 'Ember takes no cut.';
  if (!s.set_up)
    out.push(
      `<div class="banner">${ic('label')}<span>Card payments are not switched on for Ember yet. Nothing here can be used until they are.</span></div>`,
    );
  else if (s.connect === false && !s.connected)
    // Connect is off (the owner's decision, December 2026): say so plainly rather than offer a button that fails
    out.push(`<section class="card stack" id="payLater"><h2>Payments from your clients</h2>
      <p class="small">Taking payment from your clients inside Ember is coming later. For now, bill your clients the way you do today.</p>
      <p class="tiny muted">Your own Ember plan is below.</p></section>`);
  else if (!s.connected)
    out.push(`<section class="card stack"><h2>Get paid by card</h2>
      <p class="small">Your clients pay you directly. The money goes to a Stripe account of your own and from there to your bank. Ember never holds it. ${cut} Stripe, the payment company, charges its own fee on each payment.</p>
      <button class="btn ember" data-act="payConnect" id="payGo">Set up with Stripe</button>
      <p class="tiny muted">You fill in Stripe's own form: who you are and where to pay you. Ember does not see your bank details. You are the seller, so receipts, refunds and tax on what you charge are yours to look after.</p><div id="payOut"></div></section>`);
  else if (!s.ready)
    out.push(`<section class="card stack"><h2>Stripe needs a little more</h2>
      <p class="small">Your Stripe account exists, but Stripe will not take payments for it until its form is finished.</p>
      <button class="btn ember" data-act="payConnect" id="payGo">Continue with Stripe</button><div id="payOut"></div></section>`);
  else
    out.push(`<section class="card stack"><div class="between"><h2>Stripe</h2><span class="pill good">Ready</span></div>
      <p class="small muted">Payments go to your own Stripe account. ${cut} Payouts, receipts and refunds are in your Stripe dashboard.</p>
      <a class="link" href="https://dashboard.stripe.com/" target="_blank" rel="noopener" style="align-self:flex-start">Open my Stripe dashboard</a></section>`);
  if (s.set_up && s.connect !== false && (s.ready || PAY.offers.length)) {
    out.push(
      `<div class="grp">What you sell</div><section class="card stack" id="payOffers">${
        PAY.offers
          .map(
            o =>
              `<div class="pay-row"><div class="grow" style="min-width:0"><b class="ell">${esc(o.name)}</b><small>${esc(termsWords(o))}</small></div><div class="pay-acts"><button class="link" data-act="payOfferDel" data-id="${o.id}" aria-label="Remove ${esc(o.name)}">Remove</button></div></div>`,
          )
          .join('') ||
        `<p class="small muted">Nothing yet. Add what you charge, such as monthly coaching or a six-week plan.</p>`
      }<button class="btn ghost" data-act="payOfferNew">${ic('plus')} Add a price</button></section>`,
    );
    const mine = PAY.reqs.filter(r => r.coach_id === Store.uid),
      inc = income(PAY.receipts, Date.now()),
      paying = mine.filter(stillPaying).length;
    out.push(`<div class="grp between"><span>Income</span><button class="link" data-act="payIncome" style="text-transform:none;letter-spacing:0">Month by month</button></div><div class="two"><section class="card"><div class="tiny muted">This month</div><b class="pay-sum">${esc(incomeWords(inc.now))}</b></section><section class="card"><div class="tiny muted">Last month</div><b class="pay-sum">${esc(incomeWords(inc.last))}</b></section></div>
      <p class="tiny muted">${paying} client${paying === 1 ? '' : 's'} paying by subscription. Figures are payments made through Ember, less refunds, before Stripe's fees. Your Stripe dashboard is the full record.</p>`);
    const shownReqs = mine.filter(r => r.status !== 'withdrawn').slice(0, 30);
    out.push(
      `<div class="grp">Requests</div><section class="card stack" id="payReqs">${shownReqs.map(r => payRow(r, 'coach')).join('') || `<p class="small muted">Ask a client to pay from their page: Clients, the client, Plan, Payment.</p>`}${s.ready ? `<button class="btn ghost" data-act="payAsk">${ic('link')} A payment link for a new client</button>` : ''}</section>`,
    );
  }
  out.push(coachPlanHtml());
  return out.join('');
}
const payRedraw = () => {
  const b = $('#payBody');
  if (b) b.innerHTML = payHomeHtml();
  const m = $('#payMineBody');
  if (m) m.innerHTML = payMineHtml();
  const pp = $('#payPlanBody');
  if (pp) {
    // the sheet that says why a plan is needed keeps its reason above the plans
    const why = $('#payFullWhy'),
      plans = coachPlanHtml(true);
    if (why)
      pp.innerHTML =
        why.outerHTML +
        (plans ||
          (payCanBuy()
            ? `<div class="banner" id="payNoPlans">${ic('label')}<span>The plans could not be loaded. Check your connection and try again.</span></div><button class="btn ghost" data-act="payPlanAgain">Try again</button>`
            : ''));
    else pp.innerHTML = plans || `<p class="empty">Plans are not switched on yet. Everything is free for now.</p>`;
  }
  if ($('#csBody')) coachSpaceRedraw();
};
const paySay = text => {
  const o = $('#payOut');
  if (o) o.innerHTML = text ? `<div class="banner">${ic('label')}<span>${esc(text)}</span></div>` : '';
};
/* ask the server where things stand (it asks Stripe), then read what the database holds */
async function payRefresh() {
  try {
    PAY.srv = await payCall(payAccess, 'account');
  } catch (e) {
    PAY.srv = PAY.srv || { set_up: false, connected: false, ready: false, submitted: false, fee: 0 };
  }
  try {
    PAY.plans = await payCall(payAccess, 'plans');
  } catch (e) {
    PAY.plans = PAY.plans || null;
  }
  await payLoad(true);
  payRedraw();
}
A.payHome = async () => {
  if (!payHere()) return;
  openSheet(`${sh('Payments')}<div class="sheet-b" id="payBody">${payHomeHtml()}</div>`, true);
  await payRefresh();
};
A.payConnect = async () => {
  const go = $('#payGo');
  if (go) go.disabled = true;
  try {
    const r = await payCall(payAccess, 'connect', { back: isNative() ? 'app' : location.origin + location.pathname });
    // the phone app hands over to the phone's browser and comes back by its own link; the website goes there itself
    if (isNative()) {
      window.open(r.url, '_blank');
      if (go) go.disabled = false;
      paySay("Finish Stripe's form in your browser. Ember carries on when you come back.");
    } else location.href = r.url;
  } catch (e) {
    if (go) go.disabled = false;
    paySay(payWhy(e));
  }
};

/* the price list */
const PO = { currency: 'eur', every: 'month', trial: '0' };
A.payOfferNew = () => {
  const lastOne = PAY.offers[PAY.offers.length - 1];
  Object.assign(PO, { currency: lastOne ? lastOne.currency : 'eur', every: 'month', trial: '0' });
  openSheet(
    `${sh('Add a price')}<div class="sheet-b stack">
    <label class="f">What it is<input class="inp" id="poName" maxlength="60" autocomplete="off" autocapitalize="sentences" placeholder="Monthly coaching"></label>
    <div class="grid2"><label class="f">Price<input class="inp" id="poAmt" inputmode="decimal" autocomplete="off" placeholder="120"></label><div><div class="tiny muted" style="font-weight:700;margin-bottom:5px">Currency</div>${segHtml(
      'poCur',
      [
        ['eur', 'Euro'],
        ['gbp', 'Pounds'],
      ],
      PO.currency,
    )}</div></div>
    <div><div class="tiny muted" style="font-weight:700;margin-bottom:5px">How it is paid</div>${segHtml(
      'poEvery',
      [
        ['month', PAY_EVERY.month],
        ['week', PAY_EVERY.week],
        ['once', PAY_EVERY.once],
      ],
      PO.every,
    )}</div>
    <div id="poTrialWrap"><div class="tiny muted" style="font-weight:700;margin-bottom:5px">Free trial before the first payment</div>${segHtml(
      'poTrial',
      [
        ['0', 'None'],
        ['7', '7 days'],
        ['14', '14 days'],
        ['30', '30 days'],
      ],
      PO.trial,
    )}</div>
    <p class="tiny muted">The price is what your client is charged, including any tax you have to charge. Changing your list later does not change what someone already agreed to pay.</p><div id="payOut"></div></div>
    <div class="sheet-f"><button class="btn ember" data-act="payOfferSave" id="poGo">Add to my prices</button></div>`,
  );
  SEG.poCur = v => (PO.currency = v);
  SEG.poTrial = v => (PO.trial = v);
  SEG.poEvery = v => {
    PO.every = v;
    $('#poTrialWrap').classList.toggle('hide', v === 'once');
  };
};
A.payOfferSave = async () => {
  const o = {
      name: $('#poName').value,
      amount: toMinor($('#poAmt').value),
      currency: PO.currency,
      every: PO.every,
      trial_days: PO.every === 'once' ? 0 : +PO.trial,
    },
    wrong = offerProblem(o);
  if (wrong) return paySay(wrong);
  const go = $('#poGo');
  go.disabled = true;
  try {
    await (await payApiNow()).addOffer(o);
    await payLoad(true);
    closeSheet();
    payRedraw();
    toast('Added to your prices.', 'good');
  } catch (e) {
    go.disabled = false;
    paySay(payWhy(e));
  }
};
A.payOfferDel = async ({ id }) => {
  try {
    await (await payApiNow()).removeOffer(id);
    await payLoad(true);
    payRedraw();
    toast('Removed. Anyone already paying is not affected.');
  } catch (e) {
    toast(payWhy(e));
  }
};

/* asking someone to pay: pick from the price list, get a link to send */
A.payAsk = async ({ link } = {}) => {
  if (!payHere()) return;
  if (!PAY.at) await payLoad(true);
  if (!PAY.acct || !PAY.acct.ready) {
    toast('Set up Stripe first.');
    return A.payHome();
  }
  if (!PAY.offers.length) {
    toast('Add what you charge first.');
    return A.payHome();
  }
  const l = link && CG.clients.find(x => x.id === link),
    who = l ? l.client_name || 'your client' : '';
  openSheet(
    `${sh(l ? 'Ask ' + who + ' to pay' : 'A payment link')}<div class="sheet-b"><p class="small muted">${l ? 'Choose what it is for. You get a link to send them.' : 'For someone who is not your client on Ember yet. Choose what it is for.'}</p><div class="list" id="payPick">${PAY.offers.map(o => `<button class="res" data-act="payAskGo" data-offer="${o.id}" data-link="${l ? l.id : ''}"><span class="n">${esc(o.name)}</span><span class="k">${ic('chev-r')}</span><span class="s">${esc(termsWords(o))}</span></button>`).join('')}</div><div id="payOut"></div></div>`,
  );
};
A.payAskGo = async ({ offer, link }) => {
  $$('#payPick button').forEach(b => (b.disabled = true));
  try {
    const r = await payCall(payAccess, 'request', { offer, link: link || undefined, coach_name: P.coachName || '' });
    await payLoad(true);
    closeSheet();
    const l = link && CG.clients.find(x => x.id === link),
      who = l ? l.client_name || 'your client' : 'them';
    openSheet(
      `${sh('Send this link to ' + who)}<div class="sheet-b stack"><p class="small"><b>${esc(r.request.name)}</b>, ${esc(termsWords(r.request))}.</p>
      <input class="inp" id="payUrl" readonly value="${esc(payLink(r.request.code))}" aria-label="Payment link">
      <button class="btn ember" data-act="payCopy" data-code="${esc(r.request.code)}">${ic('copy')} Copy link</button>
      <p class="tiny muted">Send it however you usually talk: a text, WhatsApp, an email. They see what it is for and pay on Stripe's own page. ${l ? 'On the website it also shows in their Coach space. ' : ''}Ember marks it as paid when Stripe confirms it, usually within a minute.</p></div>`,
    );
    payRedraw();
    render();
  } catch (e) {
    $$('#payPick button').forEach(b => (b.disabled = false));
    paySay(payWhy(e));
  }
};
A.payCopy = ({ code }) => copyText(payLink(code), 'Link copied. Send it to the person paying.');
async function payDo(action, id, done) {
  try {
    await payCall(payAccess, action, { id });
    await payLoad(true);
    while (sheets.length && $('#payConfirm')) closeSheet();
    payRedraw();
    render();
    toast(done);
  } catch (e) {
    await payLoad(true);
    payRedraw();
    toast(payWhy(e));
  }
}
A.payWithdraw = ({ id }) => payDo('withdraw', id, 'Withdrawn. The link no longer works.');
A.payKeep = ({ id }) => payDo('keep', id, 'Your payments carry on as before.');
A.payStop = ({ id }) => {
  const r = PAY.reqs.find(x => x.id === id);
  if (!r) return;
  const mine = r.client_id === Store.uid,
    end = payDay(r.period_end),
    until = r.status === 'late' ? 'It ends straight away.' : end ? `What is already paid for runs until ${end}.` : '';
  openSheet(
    `${sh(mine ? 'Stop these payments?' : 'Stop taking these payments?')}<div class="sheet-b stack" id="payConfirm"><p><b>${esc(r.name)}</b>, ${esc(termsWords(r))}${mine ? '' : ', from ' + esc(payClientName(r))}.</p><p>No more payments are taken. ${until}</p>
    <p class="small muted">${mine ? `This stops the payments only. ${esc(r.coach_name || 'Your coach')} can still see what you share until you stop sharing under ${setAt('coach')}.` : 'This stops the payments only. It does not end your coaching link with them, and it does not give anything back: refunds are made in your Stripe dashboard.'}</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Keep paying</button><button class="btn ember" data-act="payStopGo" data-id="${r.id}">Stop payments</button></div>`,
  );
};
A.payStopGo = ({ id }) => payDo('stop', id, 'Stopped. No more payments are taken.');

/* a card on the coach's page for one client */
function payClientCard(c) {
  if (!payHere() || c.kind !== 'live' || !c.link || c.self) return ''; // nobody pays themselves
  const list = PAY.reqs
    .filter(r => r.link_id === c.link && r.coach_id === Store.uid && r.status !== 'withdrawn')
    .slice(0, 4);
  return `<section class="card stack" id="payClient"><div class="between"><h2>Payment</h2><button class="link" data-act="payAsk" data-link="${c.link}">Ask for payment</button></div>${list.map(r => payRow(r, 'coach')).join('') || `<p class="small muted">Nothing asked for yet. They pay you by card on a secure page, and the money goes to your own Stripe account.</p>`}</section>`;
}

/* ---------- the client ---------- */
/* in the Coach space: what this coach has asked for, or is being paid */
function payCoachSpace() {
  if (!payHere() || !CG.coach) return '';
  const list = payMine()
    .filter(r => r.link_id === CG.coach.id && r.status !== 'ended')
    .slice(0, 4);
  if (!list.length) return '';
  return `<div class="grp">Payment</div><section class="card stack" id="payCs">${list.map(r => payRow(r, 'client')).join('')}<p class="tiny muted">You pay ${esc(CG.coach.coach_name)} directly, by card, through Stripe. Ember does not hold your card details.</p></section>`;
}
const payYouRow = row => {
  if (!payHere()) return '';
  const list = payMine(),
    on = list.filter(stillPaying).length,
    prem = PAY.plan && PAY.plan.premium && /^coach/.test(PAY.plan.premium_via || '') && !isCoach();
  return (prem ? row('payMine', 'star', 'Premium', premiumLine(PAY.plan, payDay)) : '') + payYouPaid(row, list, on);
};
const payYouPaid = (row, list, on) =>
  list.length
    ? row(
        'payMine',
        'card',
        'Payments',
        on
          ? on + ' being paid'
          : list.some(r => r.status === 'open')
            ? 'One waiting for you'
            : 'What you have paid a coach',
      )
    : '';
function payMineHtml() {
  const list = payMine();
  return `${list.length ? `<section class="card stack">${list.map(r => payRow(r, 'client')).join('')}</section>` : `<p class="empty">Nothing here.</p>`}<p class="tiny muted">You pay your coach directly, by card, through Stripe; your coach is the seller. Ember does not hold your card details. For a refund or a receipt, ask your coach: Stripe emails a receipt for each payment if they have that switched on.</p>${payPremiumNote()}${payPlanCard('plus')}`;
}
A.payMine = async () => {
  if (!payHere()) return;
  openSheet(`${sh('Payments')}<div class="sheet-b" id="payMineBody">${payMineHtml()}</div>`);
  await payLoad(true);
  payRedraw();
};

/* ---------- paying Ember ----------
   A product is on sale only when the server has a price for it, and only on the website. What is already
   held is shown anywhere, with the way to stop it. */
const PLAN_NAME = { coach: 'Ember for coaches', plus: 'Ember Premium' };
function payPlanCard(product) {
  const pl = PAY.plans;
  if (!pl) return '';
  const ent = (pl.mine || []).find(e => e.product === product && e.status !== 'ended'),
    price = pl[product];
  if (ent) {
    const end = payDay(ent.period_end),
      line =
        ent.status === 'active'
          ? end
            ? 'Next payment ' + end + '.'
            : 'Active.'
          : ent.status === 'cancelling'
            ? end
              ? 'Stops on ' + end + '. No more payments are taken.'
              : 'Stopping.'
            : 'The last payment did not go through.';
    const mayChange = ent.source === 'stripe';
    return `<div class="grp">${PLAN_NAME[product]}</div><section class="card stack" id="payPlan"><p class="small">${price ? esc(termsWords(price)) + '. ' : ''}${line}</p>${
      mayChange
        ? ent.status === 'cancelling'
          ? `<button class="link" data-act="payResub" data-product="${product}" style="align-self:flex-start">Keep it going</button>`
          : `<button class="link" data-act="payUnsub" data-product="${product}" style="align-self:flex-start">Stop this subscription</button>`
        : `<p class="tiny muted">Bought in the ${ent.source === 'apple' ? 'App Store' : 'Play Store'}: change or stop it in your subscriptions there.</p>`
    }</section>`;
  }
  if (!price || !payCanBuy() || (PAY.plan && PAY.plan.premium)) return '';
  return `<div class="grp">${PLAN_NAME[product]}</div><section class="card stack" id="payPlan"><p class="small">${esc(termsWords(price))}${price.vat === 'included' ? ', VAT included' : ''}, paid to Ember by card. Stop whenever you like, from this screen.</p><button class="btn" data-act="paySub" data-product="${product}" id="paySubGo">Subscribe</button><div id="paySubOut"></div></section>`;
}
/* Premium that comes with a coach, said where a client looks at what they pay. A client who also pays for
   Premium themselves is told, and stops it themselves: it is never stopped for them. */
function payPremiumNote() {
  const p = PAY.plan;
  if (!p || !p.premium || !/^coach/.test(p.premium_via || '') || isCoach()) return '';
  const own = p.own_plus
    ? ` You also pay for Premium yourself, which you no longer need while you have a coach. Stop it below if you like; it is not stopped for you.`
    : '';
  return `<section class="card stack" id="payPrem"><div class="between"><h2>Premium</h2><span class="pill good">Included</span></div><p class="small">${esc(premiumLine(p, payDay))}${esc(own)}</p></section>`;
}

/* ---------- a coach's own plan: Starter, Pro or Unlimited ----------
   Chosen on the website, never in the phone apps, where the plan and the count are shown and can be stopped.
   The client limit is the database's (my_plan, coach_invite); this only says it. */
const planIsOn = () => {
  const p = PAY.plan;
  return !!p && isCoach() && (p.limits || !!(p.coach && p.coach.tier) || !!(PAY.plans && PAY.plans.coach));
};
const planPrice = pr =>
  money(pr.amount, pr.currency) +
  ' a month' +
  (pr.vat === 'added' ? ' plus VAT' : pr.vat === 'included' ? ', VAT included' : '');
/* The plan to suggest, from how many clients the coach said they have in the first run (CO.about.size). */
const planSuggested = () => {
  const n = { none: 1, few: 5, some: 50, many: 51 }[(CO.about && CO.about.size) || ''];
  return n ? tierFor(n) : '';
};
function coachPlanHtml(inSheet) {
  if (!planIsOn()) return '';
  const p = PAY.plan,
    c = p.coach || {},
    prices = (PAY.plans && PAY.plans.coach) || null,
    mine = c.tier && c.status !== 'ended' ? c : null,
    paying = !!(mine && mine.source === 'stripe'),
    movable = paying && mine.status !== 'late',
    st = coachPlanLine(c, payDay),
    trial0 = c.source !== 'stripe',
    days = PAY.plans && PAY.plans.trial_days != null ? PAY.plans.trial_days : trialDays();
  const trial = trial0 && days > 0;
  const options =
    prices && payCanBuy() && (!paying || movable)
      ? TIERS.filter(t => prices[t] && PLANS[t])
          .map(t => {
            const pr = prices[t],
              here = mine && mine.tier === t,
              lim = PLANS[t].clients,
              sug = !mine && planSuggested() === t;
            const btn = here
              ? `<span class="pill good">Your plan</span>`
              : movable
                ? `<button class="btn sm ghost" data-act="payChange" data-tier="${t}">Move to ${PLANS[t].name}</button>`
                : `<button class="btn sm${sug ? ' ember' : ''}" data-act="paySub" data-product="coach" data-tier="${t}">${trial ? days + ' days free' : 'Choose'}</button>`;
            return `<div class="pay-row${sug ? ' sug' : ''}" id="plan-${t}"><div class="grow" style="min-width:0"><b>${PLANS[t].name}</b>${sug ? ' <span class="pill gold">Suggested</span>' : ''}<small>${lim == null ? 'No client limit' : 'Up to ' + lim + ' clients'} · ${esc(planPrice(pr))}</small></div><div class="pay-acts">${btn}</div></div>`;
          })
          .join('')
      : '';
  const notes = [];
  if (options && !paying && trial)
    notes.push(
      `Free until ${payDay(Date.now() + days * 864e5)}, then paid monthly by card. Your card is taken now and nothing is charged before then. Stop whenever you like, from Settings.`,
    );
  if (options && movable)
    notes.push(
      'A move takes effect at once; Stripe works out the difference on your next payment. Moving to a smaller plan never removes a client: you keep everyone, and add more once you are under its limit.',
    );
  if (c.founding) notes.push('You are a founding coach: the price you start at is kept for a year.');
  if (p.coach && p.coach.tier && !p.limits) notes.push('Client limits are not switched on yet.');
  const manage = paying
    ? `<div class="row" style="gap:14px;flex-wrap:wrap">${payCanBuy() ? `<button class="link" data-act="payBilling">${mine.status === 'late' ? 'Update your card' : 'Card, invoices and VAT number'}</button>` : ''}${
        mine.status === 'cancelling'
          ? `<button class="link" data-act="payResub" data-product="coach">Keep it going</button>`
          : `<button class="link" data-act="payUnsub" data-product="coach">Stop this plan</button>`
      }</div>`
    : '';
  return `${inSheet ? '' : `<div class="grp">Your Ember plan</div>`}<section class="card stack" id="payCoachPlan"><div class="between"><h2>${mine ? esc(planName(mine.tier)) : 'Plans'}</h2>${mine || c.used ? `<span class="pill">${esc(clientsWords(c.used, p.limits && mine ? c.limit : null))}</span>` : ''}</div>${mine ? `<p class="small" id="payPlanLine">${esc(st.line)}</p>` : ''}<p class="tiny muted">Invitations not yet accepted count as clients. Sample clients never do. Clients have Premium included while you have a plan.</p>${options}${manage}${notes.map(n => `<p class="tiny muted">${esc(n)}</p>`).join('')}<div id="paySubOut"></div></section>`;
}
/* A payment for the coach's own plan that did not go through: one line at the top of Coach Command and one
   row in the bell, from the same rule (planAlert in plans.js). Paid again, both go by themselves. On the
   website the line has the way to put it right; inside the phone apps it is words only, with no button and no
   link to a payment page. The bell row carries no figure, no plan's name and no date. */
const planAlertNow = () => (payHere() && isCoach() && !DEMO ? planAlert(PAY.plan, payDay) : null);
function planNoteHtml() {
  const a = planAlertNow();
  if (!a) return '';
  const btn = !payCanBuy()
    ? ''
    : a.act === 'card'
      ? `<button class="btn sm" data-act="payBilling">Update card</button>`
      : `<button class="btn sm" data-act="payPlan">Choose a plan</button>`;
  return `<section class="card plan-note ${a.tone}" id="planNote" role="status"><span class="plan-note-i">${ic('alert')}</span><p class="small grow">${esc(a.line)}${payCanBuy() ? '' : ' Your plan is managed on the Ember website.'}</p>${btn}</section>`;
}
function planBellRows() {
  const a = planAlertNow();
  return a && a.at
    ? [{ key: a.key, at: a.at, hot: true, icon: 'card', who: 'Your Ember plan', s: a.bell, go: 'plan' }]
    : [];
}
A.payPlan = async () => {
  if (!payHere()) return;
  openSheet(`${sh('Your Ember plan')}<div class="sheet-b" id="payPlanBody">${coachPlanHtml(true)}</div>`, true);
  await payRefresh();
};
/* the limit, said before an invitation is made rather than after */
A.payPlanFull = () => {
  const p = PAY.plan || {},
    c = p.coach || {},
    name = c.tier && PLANS[c.tier] ? PLANS[c.tier].name : '';
  // Inside the phone apps nothing is sold and no link leads to a payment page (Apple's rule): one neutral line,
  // and the way back to the Sample clients, rather than a sheet with nothing in it
  if (!payCanBuy() && !c.live)
    return void openSheet(
      `${sh('Inviting clients')}<div class="sheet-b" id="payPlanBody"><p class="small" id="payFullWhy">${c.tier ? 'Your coach plan needs attention before you can invite anyone new. You can still read everything and message your clients.' : 'Inviting clients opens once your coach plan is active. Your plan is managed on the Ember website.'}</p><p class="small muted">Meanwhile, the clients marked Sample show how everything works.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Close</button></div>`,
      true,
    );
  const why = c.live
    ? `Your ${name} plan is for up to ${c.limit} client${c.limit === 1 ? '' : 's'}, and you have ${c.used}, counting invitations not yet accepted. Nobody is removed. Cancel an invitation you no longer need, or move to a bigger plan.`
    : c.tier
      ? 'Your Ember plan needs paying before you can invite anyone new. You can still read everything and message your clients.'
      : 'Choose a plan to invite real clients. Sample clients are free to try at any time.';
  const plans = coachPlanHtml(true);
  openSheet(
    `${sh(c.live ? 'Your plan is full' : 'Choose a plan')}<div class="sheet-b" id="payPlanBody"><p class="small" id="payFullWhy">${esc(why)}</p>${plans || `<div class="banner" id="payNoPlans">${ic('label')}<span>The plans could not be loaded. Check your connection and try again.</span></div><button class="btn ghost" data-act="payPlanAgain">Try again</button>`}</div><div class="sheet-f stack"><button class="btn ghost" data-act="close">${c.live ? 'Close' : 'Not yet: keep looking round with the Sample clients'}</button></div>`,
    true,
  );
  if (!plans) payRefresh();
};
A.payPlanAgain = async () => {
  await payRefresh();
  if (!coachPlanHtml(true)) toast('Still could not load the plans. Try again in a minute.');
};
A.payChange = async ({ tier }) => {
  try {
    await payCall(payAccess, 'change', { tier });
    toast(`Moved to ${planName(tier)}.`, 'good');
  } catch (e) {
    toast(payWhy(e));
  }
  await payRefresh();
};
A.payBilling = async () => {
  if (!payCanBuy()) return;
  try {
    const r = await payCall(payAccess, 'billing', { back: location.origin + location.pathname });
    location.href = r.url;
  } catch (e) {
    toast(payWhy(e));
  }
};
A.paySub = async ({ product, tier }) => {
  if (!payCanBuy()) return;
  const go = $('#paySubGo');
  if (go) go.disabled = true;
  try {
    const r = await payCall(payAccess, 'subscribe', {
      product,
      ...(tier ? { tier } : {}),
      back: location.origin + location.pathname,
    });
    location.href = r.url;
  } catch (e) {
    if (go) go.disabled = false;
    const o = $('#paySubOut');
    if (o) o.innerHTML = `<div class="banner">${ic('label')}<span>${esc(payWhy(e))}</span></div>`;
  }
};
const paySubChange =
  (action, done) =>
  async ({ product }) => {
    try {
      await payCall(payAccess, action, { product });
      toast(done);
    } catch (e) {
      toast(payWhy(e));
    }
    await payRefresh();
  };
A.payUnsub = paySubChange('unsubscribe', 'Stopped. No more payments are taken.');
A.payResub = paySubChange('resubscribe', 'Your subscription carries on.');

/* ---------- coming back from one of Stripe's pages ---------- */
async function payBack(result) {
  if (!payHere()) return;
  await A.payHome();
  const s = PAY.srv || {};
  if (result === 'connected')
    toast(
      s.ready ? 'Stripe is ready. Add what you charge.' : 'Stripe still needs a few details from you.',
      s.ready ? 'good' : '',
    );
  else if (result === 'again') toast('That Stripe page had run out of time. Start it again.');
  else if (result === 'subscribed')
    toast('Thank you. It shows here once Stripe confirms it, usually within a minute.', 'good');
}
// the website: the browser comes back to this page with #pay=connected
(() => {
  const r = payResult(location.hash);
  if (!r) return;
  LS.set('ember:payback', r);
  history.replaceState(null, '', location.pathname + location.search + '#today');
})();
function payAuto() {
  if (!payHere() || !S.ready || !P.onboarded || document.hidden) return;
  const back = LS.get('ember:payback');
  if (!back) return;
  LS.del('ember:payback');
  payBack(back);
}
document.addEventListener('visibilitychange', payAuto);
setTimeout(payAuto, 3000);
setInterval(payAuto, 30000);

/* coach and client have parted: the server stops any payments for that coaching */
const payLinkEnded = link => payCall(payAccess, 'link_ended', { link }).catch(() => {});
