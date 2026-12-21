/* ================= Sales, rebuilt: round 3, ways in =================
   Owner's approval, 17 December 2026, "Approve as recommended", of "Sales, rebuilt: the plan":
   https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp (round 3). The rules are in salesin.js.

   What is here:
   - Shared into Ember: a profile from Instagram, TikTok, Facebook, LinkedIn or X finds the lead or makes them;
     a chat shared as text is laid on a lead's timeline as their words and yours, once the coach says which of
     the two is the lead. Anything else shared (a recipe page) goes on to the recipe reader as before.
   - The phone's contacts: "From your contacts" in Add a lead opens the phone's own picker, and the one
     contact chosen fills the line. Asked only when tapped (decision 4), never in a browser without a picker.
   - Bring in from Stripe: the coach's own prices on their own connected Stripe account become what they sell,
     each with a payment link Ember makes on that account; a lead who pays through it is marked paid by Stripe's
     signed notice (supabase/functions/pay, sales_stripe_paid), never by the app. Until Stripe for clients is
     switched on (the Connect webhook secret), the button says so and nothing else happens.

   The rules that hold: nothing is sent to a lead, nothing is read from another site, nothing goes to Ember AI,
   and nothing is saved without a press. */
const SLI = { got: null, sh: null, them: '', to: '', ch: 'ig', rows: null, pick: {}, busy: false };
const slInOk = () =>
  slOn() && !SLS.sample && (amCoach() || slStand() || (typeof slSeatMode === 'function' && slSeatMode()));

/* ---------- something shared into Ember ---------- */
/* Called by the recipe share's drain (04d-share.js) before anything else: true when Sales takes the share. */
function slShareTake(got) {
  if (!slInOk()) return false;
  const sh = shareLead(got);
  if (!sh) return false;
  SLI.got = got;
  SLI.sh = sh;
  SLI.them = '';
  SLI.to = '';
  SLI.ch = sh.kind === 'chat' ? (sh.ch === 'wa' ? 'wa' : 'ig') : sh.net === 'ig' ? 'ig' : 'other';
  closeAll();
  const go = async () => {
    await slIdle();
    await slLoad(true);
    slInOpen();
  };
  if (S.tab !== 'biz') {
    A.tab({ tab: 'biz' });
    setTimeout(go, 80);
  } else go();
  return true;
}
/* someone already in the pipeline with this profile */
function slInFound(sh) {
  if (!sh || sh.kind !== 'profile') return null;
  return (
    SLS.leads.find(l =>
      sh.net === 'ig'
        ? igKey(l.ig) === sh.user
        : [l.contact, l.handle].some(v => v && String(v).toLowerCase().replace(/\/+$/, '') === sh.url.toLowerCase()),
    ) || null
  );
}
function slInOpen() {
  const w = SLI.sh;
  if (!w) return;
  const not = `<button class="link" data-act="slInNot" id="slInNot">This is not a lead</button>`;
  if (w.kind === 'profile') {
    const had = slInFound(w);
    if (had)
      return openSheet(
        `${sh('Shared into Sales')}<div class="sheet-b stack" id="slIn"><p>${esc(leadName(had))} is already in your pipeline, with ${esc(socialWord(w.net))} ${esc(w.net === 'ig' ? '@' + w.user : w.user)}.</p></div><div class="sheet-f">${not}<button class="btn ember" data-act="slLeadOpen" data-id="${esc(had.id)}" id="slInOpen">Open ${esc(had.first || 'them')}</button></div>`,
      );
    return openSheet(
      `${sh('Add to Sales')}<div class="sheet-b stack" id="slIn">
      <p class="small"><b>${esc(socialWord(w.net))}</b> ${esc(w.net === 'ig' || w.net === 'tt' ? '@' + w.user : w.user)}</p>
      <div class="sl-two"><label class="f">First name<input class="inp" id="slInFirst" maxlength="40" value="${esc(w.first || '')}" autocomplete="off"></label><label class="f">Last name<input class="inp" id="slInLast" maxlength="40" value="${esc(w.last || '')}" autocomplete="off"></label></div>
      <label class="f">A first note, if any<input class="inp" id="slInNote" maxlength="300" placeholder="Such as: asked about the 12 weeks"></label>
      <p class="tiny muted">Read from the link only. Ember opens nothing on ${esc(socialWord(w.net))} and keeps the link on their page, so you can open their profile from there.</p></div>
      <div class="sheet-f">${not}<button class="btn ember" data-act="slInAdd" id="slInAdd">Add them</button></div>`,
    );
  }
  // a chat: which of the two is the lead, then whose page it goes on
  const [a, b] = w.names;
  const pick = SLI.them;
  const same = pick
    ? SLS.leads.filter(l => (l.first || '').toLowerCase() === splitName(pick).first.toLowerCase()).slice(0, 5)
    : [];
  const sp = pick ? chatSplit(w.text, { first: pick }) : null;
  openSheet(
    `${sh('A chat shared into Sales')}<div class="sheet-b stack" id="slIn">
    <p class="small">Which of these two is the lead?</p>
    <div class="sl-picks" role="group" aria-label="Who is the lead" id="slInWho">${[a, b]
      .map(
        n =>
          `<button type="button" aria-pressed="${n === pick}" class="sl-pick" data-act="slInWho" data-n="${esc(n)}">${esc(n)}</button>`,
      )
      .join('')}</div>
    ${
      pick
        ? `<p class="small muted">${sp ? `${sp.them} from ${esc(pick)}, ${sp.us} from you, in the order they were said.` : 'This chat could not be split into who said what.'}</p>
      <label class="f">Where was it said<select class="inp" id="slInCh" data-on="slInCh">${SL_CH.filter(([k]) =>
        ['ig', 'wa', 'sms', 'email', 'other'].includes(k),
      )
        .map(([k, w]) => `<option value="${k}" ${k === SLI.ch ? 'selected' : ''}>${esc(w)}</option>`)
        .join('')}</select></label>
      <div class="stack" id="slInTo" role="radiogroup" aria-label="Whose page">${same
        .map(
          l =>
            `<button type="button" role="radio" aria-checked="${SLI.to === l.id}" class="sl-in-to" data-act="slInTo" data-id="${esc(l.id)}"><span class="grow"><b>${esc(leadName(l))}</b><small>${esc(slStageName(l))}</small></span></button>`,
        )
        .join(
          '',
        )}<button type="button" role="radio" aria-checked="${SLI.to === 'new'}" class="sl-in-to" data-act="slInTo" data-id="new" id="slInNew"><span class="grow"><b>Someone new</b><small>${esc(pick)}, added to your pipeline</small></span></button></div>`
        : ''
    }
    <p class="tiny muted">Read on this device, never by Ember AI. It goes on their timeline as your own record of what was said.</p></div>
    <div class="sheet-f">${not}<button class="btn ember" data-act="slInChat" id="slInGo" ${pick && sp && SLI.to ? '' : 'disabled'}>Add the chat</button></div>`,
  );
}
const slStageName = l => (SLS.stages.find(s => s.k === l.stage) || { n: '' }).n;
A.slInWho = ({ n }) => {
  SLI.them = n;
  SLI.to = '';
  closeAll();
  slInOpen();
};
A.slInTo = ({ id }) => {
  SLI.to = id;
  closeAll();
  slInOpen();
};
I.slInCh = el => (SLI.ch = el.value);
A.slInNot = () => {
  const got = SLI.got;
  SLI.got = SLI.sh = null;
  closeAll();
  if (got && typeof rsStart === 'function' && recipeLinkOn()) rsStart(got);
};
A.slInAdd = async (d, el) => {
  const sh = SLI.sh;
  if (!sh || sh.kind !== 'profile' || SLI.busy) return;
  const f = id => ($('#' + id) ? $('#' + id).value : '');
  const { lead, why } = leadClean({
    first: f('slInFirst'),
    last: f('slInLast'),
    ig: sh.net === 'ig' ? sh.user : '',
    contact: sh.net === 'ig' ? '' : sh.url,
    src: sh.net,
    note: f('slInNote'),
  });
  if (why) return toast(why);
  SLI.busy = true;
  if (el) el.disabled = true;
  try {
    const r = await (await slApi()).salesLeadSave(SLS.ws, null, lead);
    SLI.got = SLI.sh = null;
    closeAll();
    await slLoad(true);
    A.slLeadOpen({ id: r.id });
    toast(r.dup ? 'They were already here, so this went on their page.' : lead.first + ' is in your pipeline.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
  SLI.busy = false;
};
A.slInChat = async (d, el) => {
  const sh = SLI.sh;
  if (!sh || sh.kind !== 'chat' || !SLI.them || !SLI.to || SLI.busy) return;
  const sp = chatSplit(sh.text, { first: SLI.them });
  if (!sp) return toast('This chat could not be split into who said what.');
  SLI.busy = true;
  if (el) el.disabled = true;
  let id = SLI.to,
    done = 0;
  try {
    const api = await slApi();
    if (id === 'new') {
      const { lead, why } = leadClean({
        ...splitName(SLI.them),
        src: SLI.ch === 'wa' ? 'wa' : SLI.ch === 'ig' ? 'ig' : 'dm',
      });
      if (why) throw { code: 'no_name' };
      id = (await api.salesLeadSave(SLS.ws, null, lead)).id;
    }
    for (const p of sp.parts) {
      await api.salesLog(id, 'talk', { t: p.t, ch: SLI.ch, dir: p.dir, paste: true });
      done++;
    }
    SLI.got = SLI.sh = null;
    closeAll();
    await slLoad(true);
    A.slLeadOpen({ id });
    toast(`Added ${done} messages to their timeline.`, 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(done ? `${done} of ${sp.parts.length} were added. ${slWhy(e)}` : slWhy(e));
  }
  SLI.busy = false;
};

/* ---------- the phone's contacts, in Add a lead ---------- */
const slContactBtn = () =>
  contactsHere() && !SLS.sample
    ? `<button class="btn sm ghost" data-act="slQaContact" id="slQaContact" style="align-self:flex-start">${ic('users')} From your contacts</button>`
    : '';
A.slQaContact = async () => {
  const c = contactLead(await pickContact());
  if (!c) return;
  const box = $('#slQa');
  if (!box) return;
  box.value = [c.first, c.last, c.phone, c.email, box.value.trim()].filter(Boolean).join(' ');
  SLQ.t = box.value;
  slQaDraw();
  box.focus();
};

/* ---------- packages brought in from Stripe, in What you sell ---------- */
/* The list is drawn inside the What you sell sheet (one sheet at a time), above the offers it adds to. What is
   brought in waits there with the rest until Save, like an offer typed by hand. On the web only, and the owner's. */
const slStripeBtn = () =>
  slOwner() && slxCash() && !SLS.sample
    ? `<button class="btn sm ghost" data-act="slStripeIn" id="slStripeIn" style="align-self:flex-start">${ic('card')} Bring in from Stripe</button><div id="slxStripe"></div>`
    : '';
const SL_STRIPE_WHY = {
  not_set_up: 'Stripe is not set up on Ember yet, so nothing can be brought in. Type your packages in by hand for now.',
  connect_off:
    'Bringing packages in from Stripe starts once Stripe for client payments is switched on in Ember. Type them in by hand for now.',
  not_connected: 'Connect your own Stripe account first, under Settings, Plan and payments. Then come back here.',
};
A.slStripeIn = async (d, el) => {
  const box = $('#slxStripe');
  if (!box || SLI.busy) return;
  SLI.busy = true;
  if (el) el.disabled = true;
  box.innerHTML = `<p class="small muted">Reading your prices on Stripe…</p>`;
  try {
    const r = await (window.__stripeStand
      ? window.__stripeStand('stripe_prices')
      : payCall(payAccess, 'stripe_prices'));
    SLI.rows = (r && Array.isArray(r.prices) ? r.prices : []).map(p => stripeRow(p, SLX.off));
    SLI.pick = {};
  } catch (e) {
    SLI.rows = null;
    box.innerHTML = `<p class="small slx-stripe-why" id="slxStripeWhy">${esc(SL_STRIPE_WHY[e && e.code] || 'Stripe could not be reached just now. Try again in a moment.')}</p>`;
  }
  SLI.busy = false;
  if (el) el.disabled = false;
  if (SLI.rows) slStripeDraw();
};
function slStripeDraw() {
  const box = $('#slxStripe');
  if (!box || !SLI.rows) return;
  const rows = SLI.rows,
    n = Object.values(SLI.pick).filter(Boolean).length,
    every = k => (k === 'full' ? 'paid in one' : (TERM_EVERY.find(x => x[0] === k) || ['', ''])[1].toLowerCase());
  box.innerHTML = rows.length
    ? `<div class="slx-stripe stack" id="slxStripeList"><p class="small muted">Your prices on Stripe, as Stripe holds them. Each one you bring in gets a payment link on your own Stripe account; a lead who pays through it is marked paid by Stripe's own notice.</p>
      ${rows
        .map(
          r =>
            `<label class="slx-stripe-r ${r.why || r.had ? 'off' : ''}"><input type="checkbox" data-on="slStripePick" data-id="${esc(r.id)}" ${SLI.pick[r.id] ? 'checked' : ''} ${r.why || r.had ? 'disabled' : ''}><span class="grow"><b>${esc(r.n || 'No name')}</b><small>${esc(r.why || (r.had ? 'Already in what you sell' : [r.amount != null ? moneyWords(String(r.amount), r.cur) : '', every(r.every)].filter(Boolean).join(' · ')))}</small></span></label>`,
        )
        .join('')}
      <button class="btn sm ember" data-act="slStripeGo" id="slStripeGo" ${n ? '' : 'disabled'} style="align-self:flex-start">${n ? 'Bring in ' + n : 'Choose what to bring in'}</button></div>`
    : `<p class="small" id="slxStripeWhy">There are no prices on your Stripe account yet. Make a product with a price on Stripe, then come back.</p>`;
}
I.slStripePick = el => {
  SLI.pick[el.dataset.id] = el.checked;
  slStripeDraw();
};
A.slStripeGo = async (d, el) => {
  const want = (SLI.rows || []).filter(r => SLI.pick[r.id] && !r.why && !r.had);
  if (!want.length || SLI.busy) return;
  SLI.busy = true;
  if (el) el.disabled = true;
  let done = 0;
  for (const r of want) {
    if (SLX.off.length >= SL_OFFER_MAX) break;
    try {
      const got = await (window.__stripeStand
        ? window.__stripeStand('stripe_import', { price: r.id })
        : payCall(payAccess, 'stripe_import', { price: r.id }));
      SLX.off.push(stripeOffer(r, String((got && got.url) || '')));
      done++;
    } catch (e) {
      toast(`“${r.n}” could not be brought in. ${SL_STRIPE_WHY[e && e.code] || ''}`.trim());
    }
  }
  SLI.busy = false;
  SLI.rows = null;
  SLX.offOpen = -1;
  slxOffDraw();
  const left = want.length - done;
  if (done)
    toast(
      `Brought in ${done}. Save to keep ${done === 1 ? 'it' : 'them'}.` +
        (left && SLX.off.length >= SL_OFFER_MAX
          ? ` ${left} more did not fit: you can sell ${SL_OFFER_MAX} things at most.`
          : ''),
      'good',
    );
};
