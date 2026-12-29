/* Sales, round 3: the close, the cash and the hand-over ("Sales area: the build plan", approved by the owner
   15 December 2026). The call screen (what is known, notes, what is in the way, how it ended), the sale (what
   was sold, what it is worth, a deposit and instalments, payments typed in), what is overdue on Today, the
   offers a coach sells, inviting a won lead as a client with the offer's package and programme, and what came
   with a client from Sales on their page. The rules are in salesclose.js, the database's side in
   20270124100000_sales_close.sql.

   The rules that hold: money here is the team's own record, marked Typed in, and Ember takes no payment;
   amounts are drawn on the web only (slxCash), never inside the phone apps, and never for someone in a seat
   unless the owner switched that on; a part of a plan is paid by the payments that name it, never by hand;
   the hand-over carries no amount and no sales notes; nothing here is sent to a lead or to Ember AI. */
const SLX = {
  call: null, // the call open on the call screen, as sales_call_get gave it
  res: '', // the result being chosen there
  why: '', // the reason, when that result is lost
  busy: false,
  t: 0, // the notes' timer
  sale: {}, // lead id -> the sale (null when there is none)
  ed: null, // the sale sheet: { lead, id, offer, value, note, plan, gen, pay }
  ho: {}, // a client's link id -> what came with them from Sales (null: nothing)
  off: null, // the offers being edited
};
/* typed amounts are for the web, and for someone who may see money */
const slxCash = () => slMoney() && !isNative();
const slxEur = n => moneyWords(n, slCur());
Object.assign(SL_WHY, {
  bad_result: 'Choose how the call ended.',
  no_show: 'A call they missed has no result. Book another instead.',
  no_sale: 'They are not marked as won yet.',
  bad_amount: 'Write the amount as a number, such as 300.',
  bad_day: 'Choose the day it came in: today or a day gone by.',
  bad_people: 'Choose two different people.',
});
const slxDay = d => (d ? inDate(d) : '');

/* ---------- the call screen ---------- */
A.slCallOpen = async ({ id, to }) => {
  let c;
  try {
    c = await (await slApi()).salesCallGet(id);
  } catch (e) {
    return toast(slWhy(e));
  }
  closeAll();
  SLX.call = { ...c, obj: Array.isArray(c.obj) ? c.obj : [], notes: c.notes || '', rec: c.rec || '' };
  SLX.res = '';
  SLX.why = '';
  const box = openSheet(
    `${sh((c.name || 'Someone') + ': ' + (c.n || 'Call'))}<div class="sheet-b slx-call" id="slxCall"></div>`,
    true,
  );
  box.parentElement.classList.add('slx-dlg');
  slxCallDraw();
  // opened to say how it ended: that is what is on the screen, with the notes above it
  if (to === 'end' && $('#slxEnd')) $('#slxEnd').parentElement.scrollIntoView({ block: 'start' });
};
/* what the team already knows about them, so nobody asks twice */
function slxKnown(c, l) {
  const rows = [];
  if (l && l.src) rows.push(['Came from', (srcWords(l.src) || l.src) + (l.tag ? ' (' + l.tag + ')' : '')]);
  if (l && l.pin) rows.push(['Pinned', l.pin]);
  const all = { ...((l && l.qual) || {}), ...(c.answers || {}) };
  for (const q of qualOf(SLS.settings)) {
    const v = all[q.id];
    if (v != null && String(v).trim()) rows.push([q.q, answerWords(q, v)]);
  }
  if (l && l.lastLine) rows.push([l.lastDir === 'them' ? 'They last said' : 'Last on their page', l.lastLine]);
  return rows.length
    ? `<dl class="slx-known" id="slxKnown">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
    : `<p class="small muted" id="slxKnown">Nothing written about them yet. Their answers to your qualifying questions show here.</p>`;
}
function slxObjHtml(c) {
  const last = c.obj[c.obj.length - 1],
    ask = last && (SL_OBJ.find(x => x[0] === last) || [])[2];
  return `<div class="sl-picks" id="slxObj">${SL_OBJ.map(
    ([k, w]) =>
      `<button class="sl-pick" data-act="slxObj" data-k="${k}" aria-pressed="${c.obj.includes(k)}">${esc(w)}</button>`,
  ).join(
    '',
  )}</div><p class="small slx-ask" id="slxAsk" ${ask ? '' : 'hidden'}>${ask ? `${ic('chat')} You could ask: “${esc(ask)}”` : ''}</p>`;
}
function slxEndHtml(c) {
  const l = slLead(c.lead),
    started = new Date(c.at).getTime() <= Date.now() + 15 * 6e4,
    cash = slxCash();
  if (c.cancelledAt) return `<p class="small muted">This call was called off.</p>`;
  if (!started)
    return `<p class="small muted">${esc(callWhen(c.at, slcMyTz()))}. You can say how it went once the call has started.</p>${c.link ? `<a class="btn ember" href="${esc(c.link)}" target="_blank" rel="noopener noreferrer" style="align-self:flex-start">${ic('video')} Join the call</a>` : ''}`;
  if (c.outcome === 'no_show')
    return `<p class="small">They did not show. A task to book another is on their page.</p><div class="row slx-row"><button class="btn sm" data-act="slBook" data-lead="${esc(c.lead)}">${ic('cal')} Book another</button><button class="btn sm ghost" data-act="slxUnshow" data-id="${esc(c.id)}">Take that back</button></div>`;
  if (c.result)
    return `<p class="small" id="slxEnded">${ic('check')} It ended: ${esc(slResultWords(c.result).toLowerCase())}.</p>${c.result === 'won' && l && l.kind === 'won' && SLS.role !== 'setter' ? `<button class="btn sm" data-act="slSaleOpen" data-lead="${esc(c.lead)}" style="align-self:flex-start">Open the sale</button>` : ''}`;
  const r = SLX.res,
    offers = slOffersOf(SLS.settings),
    day = n => leadDay(Date.now() + n * 864e5);
  let more = '';
  if (r === 'won')
    more = `${offers.length ? `<label class="f">What they bought<select class="inp" id="slxOffer" data-on="slxOfferPick"><option value="">Something else</option>${offers.map(o => `<option value="${esc(o.id)}">${esc(o.n)}</option>`).join('')}</select></label>` : ''}
      <label class="f" id="slxOfferNameF">${offers.length ? 'Or in your own words' : 'What they bought, if you want to say'}<input class="inp" id="slxOfferName" maxlength="60" placeholder="Such as: 12 weeks of coaching"></label>
      ${cash ? `<label class="f">What it is worth over its term, in ${esc(slCur())}<input class="inp" id="slxVal" inputmode="decimal" maxlength="10" value="${l && l.value != null ? esc(String(l.value)) : ''}" placeholder="Such as 1800"></label><p class="tiny muted">Your own record of what was agreed. Ember takes no payment here. The deposit and instalments come next.</p>` : slMoney() ? `<p class="tiny muted">What it is worth, and how it is paid, are typed in on the website.</p>` : ''}`;
  else if (r === 'offer')
    more = `${cash ? `<label class="f">What it might be worth (expected), in ${esc(slCur())}<input class="inp" id="slxVal" inputmode="decimal" maxlength="10" value="${l && l.value != null ? esc(String(l.value)) : ''}"></label>` : ''}
      <label class="f">Follow up on<input class="inp" type="date" id="slxDue" min="${today()}" value="${day(2)}"></label>`;
  else if (r === 'follow_up')
    more = `<label class="f">What you will do<input class="inp" id="slxNote" maxlength="200" placeholder="Follow up after the call"></label>
      <label class="f">When<input class="inp" type="date" id="slxDue" min="${today()}" value="${day(2)}"></label>`;
  else if (r === 'lost')
    more = `<div class="sl-picks" id="slxWhy">${SL_LOST.filter(x => !['declined', 'before', 'fit'].includes(x[0]))
      .map(
        ([k, w]) =>
          `<button class="sl-pick" data-act="slxWhy" data-k="${k}" aria-pressed="${SLX.why === k}">${esc(w)}</button>`,
      )
      .join(
        '',
      )}</div><label class="f">A note, if it helps<input class="inp" id="slxNote" maxlength="200" placeholder="Such as: wants to try again in the spring"></label>`;
  else if (r === 'not_fit')
    more = `<label class="f">A note, if it helps<input class="inp" id="slxNote" maxlength="200" placeholder="Such as: wants a meal plan only"></label>`;
  const seat = SLS.role === 'setter';
  return `<div class="slx-res" id="slxRes">${SL_RESULTS.filter(([k]) => !(seat && k === 'won'))
    .map(
      ([k, w, sub]) =>
        `<button class="slx-r ${k === 'won' ? 'good' : ''}" data-act="slxRes" data-r="${k}" aria-pressed="${r === k}"><b>${esc(w)}</b><span class="tiny">${esc(sub)}</span></button>`,
    )
    .join('')}</div>
    ${r ? `<div class="stack slx-more" id="slxMore">${more}<button class="btn ember" data-act="slxEndGo" id="slxEndGo">${r === 'won' ? 'Mark as won' : r === 'lost' || r === 'not_fit' ? 'Move to lost' : 'Save'}</button></div>` : ''}
    ${c.outcome ? '' : `<button class="link slx-ns" data-act="slxNoShow" id="slxNoShow">They did not show</button>`}`;
}
/* a recording made elsewhere (Zoom, Meet, Loom): the link only, opened outside Ember */
const slxRecNote = c =>
  slRecUrl(c.rec)
    ? `<a class="link" href="${esc(slRecUrl(c.rec))}" target="_blank" rel="noopener noreferrer">Open the recording</a> It opens outside Ember, which records nothing itself.`
    : c.rec && c.rec.trim()
      ? 'A link starts with https://'
      : 'Ember records nothing. Only record a call the other person agreed to.';
I.slxRec = el => {
  const c = SLX.call;
  if (!c) return;
  c.rec = el.value;
  c.dirty = true;
  if ($('#slxRecNote')) $('#slxRecNote').innerHTML = slxRecNote(c);
  slxNoteSoon();
};
function slxCallDraw() {
  const c = SLX.call,
    box = $('#slxCall');
  if (!c || !box) return;
  const l = slLead(c.lead);
  box.innerHTML = `<div class="slx-cols">
    <div class="stack slx-left">
      <p class="small muted slx-when">${esc(callWhen(c.at, slcMyTz()))} · ${slcMins(c.mins)}${c.where ? ' · ' + esc(c.where) : ''}${l ? ` · <button class="link" data-act="slxLead" data-id="${esc(c.lead)}">Their page</button>` : ''}</p>
      ${c.link ? '' : callSalesBtn(c)}
      <section class="stack"><h4 class="slx-h">What you know</h4>${slxKnown(c, l)}</section>
      <section class="stack"><div class="between"><h4 class="slx-h">Notes</h4><span class="tiny muted" id="slxSaved" aria-live="polite"></span></div>
        <textarea class="inp slx-notes" id="slxNotes" aria-label="Notes from the call" data-on="slxNotes" maxlength="6000" rows="7" placeholder="What they want, what has stopped them, what you agreed." ${c.cancelledAt ? 'disabled' : ''}>${esc(c.notes)}</textarea>
        <p class="tiny muted">${slTeam() ? 'Only your sales team reads these.' : 'Only you read these.'} Keep health details for their consultation, once they are a client.</p>${slAiTrBtn(c)}
        <label class="f">A link to your recording, if you made one<input class="inp" id="slxRec" type="url" data-on="slxRec" maxlength="250" autocapitalize="none" value="${esc(c.rec)}" placeholder="https://" ${c.cancelledAt ? 'disabled' : ''}></label>
        <p class="tiny muted" id="slxRecNote">${slxRecNote(c)}</p></section>
    </div>
    <div class="stack slx-right">
      <section class="stack"><h4 class="slx-h">What is in the way</h4><div id="slxObjBox" class="stack">${slxObjHtml(c)}</div></section>
      <section class="stack"><h4 class="slx-h">How it ended</h4><div class="stack" id="slxEnd">${slxEndHtml(c)}</div></section>
    </div></div>`;
}
const slxEndDraw = () => {
  if ($('#slxEnd')) $('#slxEnd').innerHTML = slxEndHtml(SLX.call);
};
A.slxLead = ({ id }) => {
  slxNoteNow();
  closeAll();
  A.slLeadOpen({ id });
};
async function slxNoteNow() {
  clearTimeout(SLX.t);
  const c = SLX.call;
  if (!c || c.cancelledAt || !c.dirty) return;
  c.dirty = false;
  try {
    await (
      await slApi()
    ).salesCallNote(c.id, {
      notes: c.notes,
      obj: c.obj,
      rec: slRecUrl(c.rec),
      ...(c.recok ? { recok: c.recok } : {}),
    });
    if ($('#slxSaved')) $('#slxSaved').textContent = 'Saved';
  } catch (e) {
    c.dirty = true;
    if ($('#slxSaved')) $('#slxSaved').textContent = 'Not saved yet';
  }
}
const slxNoteSoon = () => {
  SLX.call.dirty = true;
  if ($('#slxSaved')) $('#slxSaved').textContent = '';
  clearTimeout(SLX.t);
  SLX.t = setTimeout(slxNoteNow, 700);
};
I.slxNotes = el => {
  if (!SLX.call) return;
  SLX.call.notes = el.value;
  slxNoteSoon();
};
A.slxObj = ({ k }) => {
  const c = SLX.call;
  if (!c || c.cancelledAt) return;
  c.obj = c.obj.includes(k) ? c.obj.filter(x => x !== k) : [...c.obj, k].slice(0, 8);
  $('#slxObjBox').innerHTML = slxObjHtml(c);
  const again = $(`#slxObj [data-k="${k}"]`);
  if (again) again.focus();
  slxNoteSoon();
};
A.slxRes = async ({ r }) => {
  const l = SLX.call && slLead(SLX.call.lead),
    won = r === 'won' && snOn() && l && l.kind !== 'won' && stageForKind(SLS.stages, 'won');
  if (won) {
    // one way to say yes, wherever it is said (08vz-salesnew.js)
    const id = SLX.call.id;
    await slxNoteNow();
    closeAll();
    return snYes(l, won, id);
  }
  SLX.res = SLX.res === r ? '' : r;
  slxEndDraw();
  const f = $('#slxMore input, #slxMore select');
  if (f && slDesk()) f.focus();
};
A.slxWhy = ({ k }, el) => {
  SLX.why = k;
  $$('.sl-pick', el.parentNode).forEach(b => b.setAttribute('aria-pressed', b === el));
};
I.slxOfferPick = el => {
  const o = slOffersOf(SLS.settings).find(x => x.id === el.value);
  if ($('#slxOfferNameF')) $('#slxOfferNameF').style.display = o ? 'none' : '';
  if (o && o.value != null && $('#slxVal')) $('#slxVal').value = String(o.value);
};
async function slxAfter(lead) {
  delete SLS.one[lead];
  delete SLX.sale[lead];
  await slLoad(true);
  if (SLS.open === lead) await slOneLoad(lead, true);
  render();
}
A.slxNoShow = async (d, el) => {
  const c = SLX.call;
  if (!c) return;
  if (el) el.disabled = true;
  try {
    await slxNoteNow();
    await (await slApi()).salesCallOutcome(c.id, 'no_show');
    closeAll();
    await slxAfter(c.lead);
    toast('Marked as a no show. A task to book again is on their page.', '', {
      act: 'slBook',
      label: 'Book another',
      data: { lead: c.lead },
    });
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
A.slxUnshow = async ({ id }) => {
  await A.slcWent({ id, o: '' });
  if (SLX.call && SLX.call.id === id && $('#slxCall')) {
    SLX.call.outcome = null;
    slxEndDraw();
  }
};
A.slxEndGo = async (d, el) => {
  const c = SLX.call,
    r = SLX.res;
  if (!c || !r || SLX.busy) return;
  const v = id => ($('#' + id) ? ($('#' + id).value || '').trim() : ''),
    p = { result: r };
  if ($('#slxVal') && v('slxVal')) {
    const n = slMoneyNum(v('slxVal'));
    if (n == null || n < 0) return toast('Write what it is worth as a number, such as 1800.');
    p.value = String(n);
  }
  const offer = r === 'won' ? slOffersOf(SLS.settings).find(o => o.id === v('slxOffer')) : null;
  if (r === 'won') p.offer = offer ? offer.n : v('slxOfferName');
  if (r === 'lost') {
    if (!SLX.why) return toast(SL_WHY.no_reason);
    p.why = SLX.why;
  }
  if ($('#slxNote')) p.note = v('slxNote');
  const due = v('slxDue');
  if ($('#slxDue') && (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due < today()))
    return toast('Choose today or a day to come.');
  if (r === 'follow_up') p.due = due;
  SLX.busy = true;
  if (el) el.disabled = true;
  try {
    await slxNoteNow();
    const api = await slApi();
    await api.salesCallClose(c.id, p);
    if (r === 'offer')
      await api
        .salesTaskSave(c.lead, null, { what: 'Follow up on the offer', due, who: c.closer || slMe() })
        .catch(() => {});
    closeAll();
    await slxAfter(c.lead);
    if (r === 'won' && slxCash()) {
      toast(`${c.name || 'They'} said yes.`, 'good');
      await A.slSaleOpen({ lead: c.lead, offer: offer ? offer.id : '' });
    } else
      toast(
        r === 'won'
          ? `${c.name || 'They'} said yes. Marked as won.`
          : r === 'offer'
            ? 'Offer made. A follow-up is on their page.'
            : r === 'follow_up'
              ? 'A follow-up is on their page.'
              : 'Moved to lost.',
        r === 'won' ? 'good' : '',
      );
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
  SLX.busy = false;
};

/* ---------- the sale ---------- */
async function slxSaleLoad(lead, force) {
  if (!force && lead in SLX.sale) return SLX.sale[lead];
  try {
    SLX.sale[lead] = (await (await slApi()).salesSale(lead)) || null;
  } catch (e) {
    SLX.sale[lead] = null;
  }
  return SLX.sale[lead];
}
const SLX_STATE = { paid: 'Paid', part: 'Part paid', late: 'Overdue', due: 'Due soon', later: '' };
/* the card on a won lead's page */
function slxSaleCard(l) {
  if (l.kind !== 'won') return '';
  if (!(l.id in SLX.sale)) {
    slxSaleLoad(l.id).then(() => SLS.open === l.id && slRedraw());
    return `<section class="card stack" id="slxSale"><h2>The sale</h2><p class="small muted">Opening it</p></section>`;
  }
  const s = SLX.sale[l.id];
  if (!s) return '';
  const cash = slxCash() && s.money,
    sums = cash ? slSaleSums(s, today()) : null,
    seat = SLS.role === 'setter';
  return `<section class="card stack" id="slxSale"><div class="between"><h2>The sale</h2>${cash && (sums.value != null || sums.collected) ? '<span class="pill slx-typed">Typed in</span>' : ''}</div>
    <p class="small">${s.offer ? `<b>${esc(s.offer)}</b> · won ` : 'Won '}${esc(slxDay(leadDay(s.wonAt)))}</p>
    ${
      cash
        ? `<div class="slx-sums">${[
            ['Agreed', sums.value == null ? 'Not typed in' : slxEur(sums.value)],
            ['Collected', slxEur(sums.collected)],
            ...(sums.left != null ? [['Still to come', slxEur(sums.left)]] : []),
          ]
            .map(([k, v]) => `<div><span class="tiny muted">${k}</span><b class="tn">${esc(v)}</b></div>`)
            .join(
              '',
            )}</div>${sums.lateN ? `<p class="small slx-late" id="slxLate">${ic('alert')} ${esc(slxEur(sums.late))} overdue, across ${sums.lateN} ${sums.lateN === 1 ? 'payment' : 'payments'}.</p>` : sums.next ? `<p class="tiny muted">Next: ${esc(slxEur(sums.next.left))}, ${esc(slxDay(sums.next.due))}.</p>` : ''}`
        : slMoney() && isNative()
          ? `<p class="tiny muted">What was agreed and what has come in are kept on the website.</p>`
          : ''
    }
    ${s.note ? `<p class="small slx-note"><span class="tiny muted">For their coach</span>${esc(s.note)}</p>` : ''}
    ${seat ? '' : `<button class="btn sm ${cash && sums.value == null ? '' : 'ghost'}" data-act="slSaleOpen" data-lead="${esc(l.id)}" id="slxSaleBtn" style="align-self:flex-start">${cash ? 'Open the sale' : s.note ? 'Change the note for their coach' : 'Write a note for their coach'}</button>`}</section>`;
}
A.slSaleOpen = async ({ lead, offer }) => {
  if (SLS.role === 'setter') return;
  const l = slLead(lead);
  if (!l) return;
  const s = await slxSaleLoad(lead, true);
  if (!s) return toast(SL_WHY.no_sale);
  closeAll();
  const o = offer ? slOffersOf(SLS.settings).find(x => x.id === offer) : null,
    plan = s.plan && (s.plan.dep || (s.plan.inst || []).length) ? JSON.parse(JSON.stringify(s.plan)) : null;
  SLX.ed = {
    lead,
    id: s.id,
    offer: s.offer || '',
    oid: o ? o.id : (slOffersOf(SLS.settings).find(x => x.n === s.offer) || { id: '' }).id,
    value: s.value == null ? '' : String(s.value),
    note: s.note || '',
    plan,
    gen: {
      dep: o && o.dep ? String(o.dep) : '',
      n: String((o && o.inst) || 1),
      first: today(),
      every: 'month',
    },
    pay: null,
    dirty: false,
  };
  const box = openSheet(
    `${sh(leadName(l) + ': the sale')}<div class="sheet-b stack" id="slxSaleB"></div><div class="sheet-f" id="slxSaleFoot">${slxSaleFoot(false)}</div>`,
    true,
  );
  if (slxCash() && s.money) box.parentElement.classList.add('slx-dlg');
  slxSaleDraw();
};
function slxPlanHtml(ed, s) {
  const cash = { ...s, plan: ed.plan || {} },
    parts = slPlanParts(cash, today());
  if (!ed.plan) {
    const g = ed.gen;
    return `<div class="stack slx-gen" id="slxGen"><p class="small muted">Say how it is being paid and Ember lays out the dates. You can change any of them after.</p>
      <div class="sl-two"><label class="f">A deposit first, if any<input class="inp" data-on="slxGen" data-k="dep" inputmode="decimal" maxlength="10" value="${esc(g.dep)}" placeholder="None"></label>
      <label class="f">Payments after that<select class="inp" data-on="slxGen" data-k="n">${Array.from(
        { length: 12 },
        (_, i) => i + 1,
      )
        .concat([18, 24, 36])
        .map(n => `<option value="${n}" ${String(n) === g.n ? 'selected' : ''}>${n === 1 ? 'Paid in one' : n}</option>`)
        .join('')}</select></label></div>
      <div class="sl-two"><label class="f">First payment on<input class="inp" type="date" data-on="slxGen" data-k="first" value="${esc(g.first)}"></label>
      <label class="f">Then<select class="inp" data-on="slxGen" data-k="every">${SL_PLAN_EVERY.map(([k, w]) => `<option value="${k}" ${k === g.every ? 'selected' : ''}>${w}</option>`).join('')}</select></label></div>
      <button class="btn sm" data-act="slxLay" id="slxLay" style="align-self:flex-start">Lay out the payments</button></div>`;
  }
  const sums = slSaleSums({ ...cash, value: slMoneyNum(ed.value) }, today());
  return `<div class="slx-parts" id="slxParts">${parts
    .map(
      (p, i) =>
        `<div class="slx-part s-${p.state}" data-ref="${esc(p.ref)}"><span class="slx-part-n"><b>${esc(p.label)}</b>${SLX_STATE[p.state] ? `<span class="pill slx-st s-${p.state}">${SLX_STATE[p.state]}${p.state === 'part' || (p.state === 'late' && p.paid > 0) ? ' · ' + esc(slxEur(p.paid)) + ' in' : ''}</span>` : ''}</span>
        <input class="inp" type="date" aria-label="${esc(p.label)}: due" data-on="slxPart" data-i="${i}" data-k="due" value="${esc(p.due)}">
        <input class="inp tn" inputmode="decimal" maxlength="10" aria-label="${esc(p.label)}: amount in ${esc(slCur())}" data-on="slxPart" data-i="${i}" data-k="amount" value="${esc(String(p.amount))}">
        ${p.left > 0 ? `<button class="btn sm ghost" data-act="slxPayNew" data-ref="${esc(p.ref)}">Log it</button>` : `<span class="slx-part-ok">${ic('check')}</span>`}
        <button class="icon-btn" data-act="slxPartDrop" data-i="${i}" aria-label="Take ${esc(p.label)} out of the plan" ${p.paid > 0 ? 'disabled title="Something is paid against this one, so it stays in the plan"' : ''}>${ic('x')}</button></div>`,
    )
    .join(
      '',
    )}</div>${sums.gap ? `<p class="small slx-late" id="slxGap">${ic('alert')} The plan adds up to ${esc(slxEur(sums.planned))}, ${esc(slxEur(Math.abs(sums.gap)))} ${sums.gap > 0 ? 'less' : 'more'} than what it is worth. Change a payment or the total.</p>` : ''}
    <div class="row slx-row"><button class="link" data-act="slxPartAdd">${ic('plus')} Add a payment to the plan</button><button class="link" data-act="slxPlanAgain">Lay it out again</button></div>`;
}
function slxPaysHtml(ed, s) {
  const parts = slPlanParts({ ...s, plan: ed.plan || s.plan || {} }, today()),
    label = ref => (parts.find(p => p.ref === ref) || { label: '' }).label,
    pays = s.pays || [],
    f = ed.pay;
  return `<div class="between"><h4 class="slx-h">What has come in</h4>${f ? '' : `<button class="btn sm" data-act="slxPayNew" id="slxPayNew">${ic('plus')} Log a payment</button>`}</div>
    ${
      f
        ? `<div class="stack slx-payf" id="slxPayF"><div class="sl-two"><label class="f">Amount, in ${esc(slCur())}<input class="inp" id="slxPayAmt" inputmode="decimal" maxlength="10" value="${esc(f.amount)}" placeholder="Such as 300"></label><label class="f">The day it came in<input class="inp" type="date" id="slxPayOn" max="${today()}" value="${esc(f.on)}"></label></div>
        <div class="sl-two"><label class="f">How<select class="inp" id="slxPayHow"><option value="">Not said</option>${SL_PAY_HOW.map(([k, w]) => `<option value="${k}" ${k === f.how ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
        <label class="f">Which payment it is<select class="inp" id="slxPayRef"><option value="">None of the plan</option>${parts.map(p => `<option value="${esc(p.ref)}" ${p.ref === f.ref ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label></div>
        <label class="f">A note, if it helps<input class="inp" id="slxPayNote" maxlength="300" value="${esc(f.note)}"></label>
        <p class="tiny muted">A refund is an amount below zero, such as -100. Ember moves no money: this is your record.</p>
        <div class="row slx-row"><button class="btn sm ember" data-act="slxPayGo" id="slxPayGo">${f.id ? 'Save the change' : 'Add it'}</button><button class="btn sm ghost" data-act="slxPayNo">Cancel</button></div></div>`
        : ''
    }
    ${
      pays.length
        ? `<div class="slx-pays" id="slxPays">${pays
            .map(
              p =>
                `<div class="slx-pay"><button class="slx-pay-b" data-act="slxPayEd" data-id="${esc(p.id)}"><b class="tn">${esc(slxEur(p.amount))}</b><span class="tiny muted">${esc(slxDay(p.on))}${slHowWords(p.how) ? ' · ' + esc(slHowWords(p.how).toLowerCase()) : ''}${p.ref && label(p.ref) ? ' · ' + esc(label(p.ref).toLowerCase()) : ''}${p.amount < 0 ? ' · refund' : ''}${p.note ? ' · ' + esc(p.note) : ''}</span></button><button class="icon-btn" data-act="slxPayDrop" data-id="${esc(p.id)}" aria-label="Take this payment off">${ic('trash')}</button></div>`,
            )
            .join('')}</div>`
        : f
          ? ''
          : `<p class="small muted">Nothing typed in yet.</p>`
    }`;
}
/* signed and paid: the agreement's two ticks (the team's own note), the coach's own payment link to copy where
   the owner has switched that on (FEATURES.salesPayLink), and one press to type in the rest as paid today.
   Ember takes no payment, opens no link for the person and says no amount in the words to paste. */
// never inside the phone apps, where no way to pay may be shown or handed on
const slxPayLinkOn = () => FEATURES.salesPayLink === true && !isNative();
function slxGetPaid(ed, s, l, cash, sums) {
  const agr = slAgrOf(s),
    o = slOffersOf(SLS.settings).find(x => x.id === ed.oid),
    link = slxPayLinkOn() && o ? o.pay : '',
    tick = (k, w) =>
      `<button class="chk" data-act="slxAgr" data-k="${k}" aria-pressed="${!!agr[k]}"><span class="tb"></span><span>${w}${agr[k] ? ` <span class="tiny muted">${esc(slxDay(agr[k]))}</span>` : ''}</span></button>`;
  return `<section class="stack" id="slxGetPaid"><h4 class="slx-h">Signed and paid</h4>
    ${tick('sent', 'Agreement sent')}${tick('signed', 'Agreement signed')}
    <p class="tiny muted">Your own note of where the paperwork stands. Ember sends and signs nothing.</p>
    ${
      link
        ? `<div class="slx-link" id="slxLink"><span class="small ell">${esc(link)}</span><div class="row slx-row"><button class="btn sm" data-act="slxLinkCopy" data-w="link">${ic('copy')} Copy the link</button><button class="btn sm ghost" data-act="slxLinkCopy" data-w="words">Copy the words</button></div></div><p class="tiny muted">Your own payment link, from this offer. Ember takes no payment and sends them nothing: paste it where you talk.</p>`
        : slxPayLinkOn() && o && slOwner()
          ? `<button class="link" data-act="slOffers" style="align-self:flex-start">${ic('plus')} Add your payment link to this offer</button>`
          : ''
    }
    ${cash && sums && sums.left > 0 && !ed.pay ? `<button class="btn sm ghost" data-act="slxPaidAll" id="slxPaidAll" style="align-self:flex-start">${ic('check')} Mark the rest as paid today</button>` : ''}</section>`;
}
A.slxAgr = async ({ k }) => {
  const ed = SLX.ed;
  if (!ed || !['sent', 'signed'].includes(k)) return;
  const agr = slAgrOf(SLX.sale[ed.lead]),
    next = { sent: !!agr.sent, signed: !!agr.signed, [k]: !agr[k] };
  try {
    const got = await (await slApi()).salesSaleSave(ed.lead, { agr: next });
    SLX.sale[ed.lead] = { ...SLX.sale[ed.lead], agr: (got && got.agr) || {} };
    delete SLS.one[ed.lead];
    slxSaleDraw();
  } catch (e) {
    toast(slWhy(e));
  }
};
A.slxLinkCopy = ({ w }) => {
  const ed = SLX.ed,
    l = ed && slLead(ed.lead),
    o = ed && slOffersOf(SLS.settings).find(x => x.id === ed.oid);
  if (!slxPayLinkOn() || !l || !o || !o.pay) return;
  if (w === 'words') copyText(slPayWords(l.first, o.n, o.pay), 'Copied. Paste it into the chat.');
  else copyText(o.pay, 'Link copied.');
};
A.slxPaidAll = async (d, el) => {
  const ed = SLX.ed;
  if (!ed || !slxCash()) return;
  if (el) el.disabled = true;
  try {
    if (ed.dirty && !(await slxSalePut())) throw null;
    const s = SLX.sale[ed.lead],
      sums = slSaleSums(s, today());
    if (!(sums.left > 0)) return slxSaleDraw();
    SLX.sale[ed.lead] = await (
      await slApi()
    ).salesPayPut(ed.id, { amount: String(sums.left), on: today(), how: '', ref: '', note: '' });
    delete SLS.one[ed.lead];
    SLS.at = 0;
    slxSaleDraw();
    toast('Typed in as paid today.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    if (e) toast(slWhy(e));
  }
};
function slxSaleDraw() {
  const ed = SLX.ed,
    box = $('#slxSaleB');
  if (!ed || !box) return;
  const s = SLX.sale[ed.lead],
    l = slLead(ed.lead),
    cash = slxCash() && s.money,
    offers = slOffersOf(SLS.settings),
    sums = cash ? slSaleSums({ ...s, value: slMoneyNum(ed.value), plan: ed.plan || {} }, today()) : null,
    canInvite = l && !l.sample && coachingOn() && SLS.ws === Store.uid && !l.link && !l.code,
    y = box.scrollTop;
  box.innerHTML = `${
    cash
      ? `<div class="slx-sums big" id="slxSums">${[
          ['Agreed', sums.value == null ? 'Not typed in' : slxEur(sums.value)],
          ['Collected', slxEur(sums.collected)],
          ['Still to come', sums.left == null ? '' : slxEur(sums.left)],
          ['Overdue', sums.late ? slxEur(sums.late) : ''],
        ]
          .filter(x => x[1])
          .map(
            ([k, v]) =>
              `<div class="${k === 'Overdue' ? 'late' : ''}"><span class="tiny muted">${k}</span><b class="tn">${esc(v)}</b></div>`,
          )
          .join(
            '',
          )}<span class="pill slx-typed">Typed in</span><span class="pill ${{ paid: 'good', await: 'gold', part: 'gold', agreed: '' }[slSaleState({ ...s, value: slMoneyNum(ed.value) })]}" id="slxState">${SL_SALE_STATE[slSaleState({ ...s, value: slMoneyNum(ed.value) })]}</span></div><p class="tiny muted">Your own record of what was agreed and what came in. Ember takes no payment here, and tells them nothing.</p>`
      : ''
  }
    <div class="${cash ? 'slx-cols' : 'stack'}"><div class="stack slx-left">
      <section class="stack"><h4 class="slx-h">What they bought</h4>
        ${offers.length ? `<label class="f">One of your offers<select class="inp" id="slxSaleOffer" data-on="slxSaleOffer"><option value="">Something else</option>${offers.map(o => `<option value="${esc(o.id)}" ${o.id === ed.oid ? 'selected' : ''}>${esc(o.n)}</option>`).join('')}</select></label>` : ''}
        ${ed.oid ? '' : `<label class="f">${offers.length ? 'In your own words' : 'What it was'}<input class="inp" id="slxSaleName" data-on="slxSaleF" data-k="offer" maxlength="60" value="${esc(ed.offer)}" placeholder="Such as: 12 weeks of coaching"></label>`}
        ${cash ? `<label class="f">What it is worth over its term, in ${esc(slCur())}<input class="inp" id="slxSaleVal" data-on="slxSaleF" data-k="value" inputmode="decimal" maxlength="10" value="${esc(ed.value)}" placeholder="Such as 1800"></label>` : ''}
        ${slOwner() ? `<button class="link" data-act="slOffers" style="align-self:flex-start">${ic('sliders')} ${offers.length ? 'Your offers' : 'Set up what you sell, to fill this in one tap'}</button>` : ''}
      </section>
      ${slxGetPaid(ed, s, l, cash, sums)}
      <section class="stack"><h4 class="slx-h">${slTeam() ? 'For whoever coaches them' : 'To remember on day one'}</h4>
        <textarea class="inp" id="slxSaleNote" aria-label="${slTeam() ? 'A note for whoever coaches them' : 'A note for their first day'}" data-on="slxSaleF" data-k="note" maxlength="${SL_HAND_MAX}" rows="5" placeholder="Why they came, what they want, what you promised.">${esc(ed.note)}</textarea>
        <p class="tiny muted">${esc(slTeam() ? SL_HAND_HINT : SL_HAND_SOLO)} It shows on their page once they are a client, with the answers they gave you. No amount goes with it.</p>
        ${l && l.link ? `<p class="small">${ic('check')} They are a client now.</p>` : l && l.code ? `<p class="small">Invited, not in yet. <button class="link" data-act="cgInviteCopy" data-code="${esc(l.code)}">Copy their link</button></p>` : canInvite ? `<button class="btn sm" data-act="slxInvite" id="slxInvite" style="align-self:flex-start">${ic('send')} Invite as a client</button><p class="tiny muted">Saves this, then opens the invitation with their name${ed.oid && (offers.find(o => o.id === ed.oid) || {}).pkg ? ', the phase' : ''}${ed.oid && (offers.find(o => o.id === ed.oid) || {}).prog ? ' and the programme' : ''} filled in.</p>` : ''}
      </section></div>
    ${
      cash
        ? `<div class="stack slx-right"><section class="stack"><h4 class="slx-h">How it is paid</h4>${slxPlanHtml(ed, s)}</section>
        <section class="stack" id="slxPaysBox">${slxPaysHtml(ed, s)}</section></div>`
        : ''
    }</div>`;
  box.scrollTop = y;
}
I.slxSaleF = el => {
  const ed = SLX.ed;
  if (!ed) return;
  ed[el.dataset.k] = el.value;
  ed.dirty = true;
};
/* the total changed: the sums and the gap follow once the field is left */
document.addEventListener('change', e => {
  const el = /** @type {HTMLElement} */ (e.target);
  if (SLX.ed && el && (el.id === 'slxSaleVal' || (el.dataset && el.dataset.on === 'slxPart'))) slxSaleDraw();
});
I.slxSaleOffer = el => {
  const ed = SLX.ed,
    o = slOffersOf(SLS.settings).find(x => x.id === el.value);
  ed.oid = o ? o.id : '';
  ed.dirty = true;
  if (o) {
    ed.offer = o.n;
    if (o.value != null && !ed.value) ed.value = String(o.value);
    if (!ed.plan) Object.assign(ed.gen, { dep: o.dep ? String(o.dep) : '', n: String(o.inst || 1) });
  }
  slxSaleDraw();
};
I.slxGen = el => {
  if (SLX.ed) SLX.ed.gen[el.dataset.k] = el.value;
};
A.slxLay = () => {
  const ed = SLX.ed,
    value = slMoneyNum(ed.value);
  if (value == null || value <= 0) {
    toast('Type what it is worth first, such as 1800.');
    return $('#slxSaleVal') && $('#slxSaleVal').focus();
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ed.gen.first)) return toast('Choose the day of the first payment.');
  if (ed.gen.dep && (slMoneyNum(ed.gen.dep) == null || slMoneyNum(ed.gen.dep) < 0 || slMoneyNum(ed.gen.dep) > value))
    return toast('The deposit is a number no bigger than the total.');
  ed.plan = slPlanMake({ value, dep: ed.gen.dep, n: ed.gen.n, first: ed.gen.first, every: ed.gen.every });
  ed.dirty = true;
  slxSaleDraw();
};
const slxPartAt = i => {
  const p = SLX.ed.plan,
    k = p.dep ? i - 1 : i;
  return p.dep && i === 0 ? p.dep : p.inst[k];
};
I.slxPart = el => {
  const ed = SLX.ed,
    part = ed && ed.plan && slxPartAt(+el.dataset.i);
  if (!part) return;
  if (el.dataset.k === 'due') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) part.due = el.value;
  } else {
    const n = slMoneyNum(el.value);
    if (n != null && n > 0) part.amount = n;
  }
  ed.dirty = true;
};
A.slxPartDrop = ({ i }) => {
  const ed = SLX.ed,
    p = ed.plan;
  if (p.dep && +i === 0) delete p.dep;
  else p.inst.splice(p.dep ? +i - 1 : +i, 1);
  if (!p.dep && !p.inst.length) ed.plan = null;
  ed.dirty = true;
  slxSaleDraw();
};
A.slxPartAdd = () => {
  const ed = SLX.ed,
    p = ed.plan,
    last = p.inst[p.inst.length - 1],
    ids = p.inst.map(x => x.id);
  if (p.inst.length >= 36) return toast('A plan holds 36 payments at most.');
  let n = p.inst.length + 1;
  while (ids.includes('i' + n)) n++;
  const sums = slSaleSums({ value: slMoneyNum(ed.value), plan: p, pays: [] }, today());
  p.inst.push({
    id: 'i' + n,
    due: last ? slAddMonths(last.due, 1) : today(),
    amount: sums.gap > 0 ? sums.gap : last ? last.amount : 100,
  });
  ed.dirty = true;
  slxSaleDraw();
};
A.slxPlanAgain = () => {
  const ed = SLX.ed,
    s = SLX.sale[ed.lead];
  if ((s.pays || []).some(p => p.ref))
    return toast('Payments already name parts of this plan. Change the dates and amounts instead.');
  ed.plan = null;
  ed.dirty = true;
  slxSaleDraw();
};
const slxSaleOut = () => {
  const ed = SLX.ed,
    s = SLX.sale[ed.lead],
    cash = slxCash() && s.money,
    out = { offer: ed.offer.trim(), note: ed.note.trim() };
  if (cash) {
    out.value = ed.value.trim() ? String(slMoneyNum(ed.value)) : '';
    out.plan = ed.plan || {};
  }
  return out;
};
async function slxSalePut() {
  const ed = SLX.ed;
  if (ed.value.trim() && (slMoneyNum(ed.value) == null || slMoneyNum(ed.value) < 0)) {
    toast('Write what it is worth as a number, such as 1800.');
    return false;
  }
  try {
    SLX.sale[ed.lead] = await (await slApi()).salesSaleSave(ed.lead, slxSaleOut());
    ed.dirty = false;
    return true;
  } catch (e) {
    toast(slWhy(e));
    return false;
  }
}
function slxSaleFoot(ask) {
  return ask
    ? `<span class="small" id="slxSaleAsk" style="margin-right:auto">Close without saving what you changed?</span><button class="btn ghost" data-act="close" id="slxSaleDrop">Do not save</button><button class="btn ember" data-act="slxSaleSave" id="slxSaleSave">Save</button>`
    : `<button class="btn ghost" data-act="slxSaleShut" id="slxSaleShut">Close</button><button class="btn ember" data-act="slxSaleSave" id="slxSaleSave">Save</button>`;
}
A.slxSaleShut = () => {
  const f = $('#slxSaleFoot');
  if (!SLX.ed || !SLX.ed.dirty || !f) return closeSheet();
  f.innerHTML = slxSaleFoot(true);
  const b = $('#slxSaleSave');
  if (b) b.focus();
};
A.slxSaleSave = async (d, el) => {
  if (el) el.disabled = true;
  const ok = await slxSalePut(),
    lead = SLX.ed.lead;
  if (el) el.disabled = false;
  if (!ok) return;
  closeAll();
  const keep = SLX.sale[lead];
  await slxAfter(lead);
  SLX.sale[lead] = keep;
  render();
  toast('Saved.', 'good');
};
/* a payment is saved at once, on its own: the plan as it stands is saved first, so the part it names is there */
A.slxPayNew = ({ ref }) => {
  const ed = SLX.ed,
    s = SLX.sale[ed.lead],
    cashSale = { ...s, plan: ed.plan || {} },
    part = ref ? slPlanParts(cashSale, today()).find(p => p.ref === ref) : null,
    guess = part ? { ref: part.ref, amount: part.left } : slPayFor(cashSale, today());
  ed.pay = {
    id: '',
    amount: guess.amount == null ? '' : String(guess.amount),
    on: today(),
    how: '',
    ref: guess.ref,
    note: '',
  };
  slxSaleDraw();
  if ($('#slxPayF')) $('#slxPayF').scrollIntoView({ block: 'nearest' });
  if ($('#slxPayAmt') && slDesk()) $('#slxPayAmt').focus();
};
A.slxPayEd = ({ id }) => {
  const ed = SLX.ed,
    p = (SLX.sale[ed.lead].pays || []).find(x => x.id === id);
  if (!p) return;
  ed.pay = { id, amount: String(p.amount), on: p.on, how: p.how || '', ref: p.ref || '', note: p.note || '' };
  slxSaleDraw();
};
A.slxPayNo = () => {
  SLX.ed.pay = null;
  slxSaleDraw();
};
A.slxPayGo = async (d, el) => {
  const ed = SLX.ed,
    v = id => ($('#' + id).value || '').trim(),
    p = {
      id: ed.pay.id || undefined,
      amount: v('slxPayAmt'),
      on: v('slxPayOn'),
      how: v('slxPayHow'),
      ref: v('slxPayRef'),
      note: v('slxPayNote'),
    },
    bad = slPayCheck(p, today());
  if (bad) return toast(SL_WHY[bad]);
  p.amount = String(slMoneyNum(p.amount));
  if (el) el.disabled = true;
  try {
    if (ed.dirty && !(await slxSalePut())) throw null;
    SLX.sale[ed.lead] = await (await slApi()).salesPayPut(ed.id, p);
    ed.pay = null;
    delete SLS.one[ed.lead];
    SLS.at = 0;
    slxSaleDraw();
    toast(p.id ? 'Changed.' : 'Typed in.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    if (e) toast(slWhy(e));
  }
};
A.slxPayDrop = async ({ id }) => {
  const ed = SLX.ed,
    was = (SLX.sale[ed.lead].pays || []).find(x => x.id === id);
  if (!was) return;
  try {
    SLX.sale[ed.lead] = await (await slApi()).salesPayDrop(id);
    delete SLS.one[ed.lead];
    SLS.at = 0;
    slxSaleDraw();
    toast('Taken off.', '', {
      act: 'slxPayBack',
      label: 'Undo',
      data: {
        p: JSON.stringify({ amount: String(was.amount), on: was.on, how: was.how, ref: was.ref, note: was.note }),
      },
    });
  } catch (e) {
    toast(slWhy(e));
  }
};
A.slxPayBack = async ({ p }) => {
  const ed = SLX.ed;
  if (!ed) return;
  try {
    SLX.sale[ed.lead] = await (await slApi()).salesPayPut(ed.id, JSON.parse(p));
    if ($('#slxSaleB')) slxSaleDraw();
    else render();
  } catch (e) {
    toast(slWhy(e));
  }
};
/* Invite as a client in one step: the sale is saved, then the invitation opens with their name, and the package
   and programme the offer names, already chosen. The invitation itself is the one Clients has always made. */
A.slxInvite = async (d, el) => {
  const ed = SLX.ed,
    l = slLead(ed.lead);
  if (!l) return;
  if (el) el.disabled = true;
  if (!(await slxSalePut())) {
    if (el) el.disabled = false;
    return;
  }
  const o = slOffersOf(SLS.settings).find(x => x.id === ed.oid);
  closeAll();
  const a = l.app && (CG.inbox || []).find(x => x.id === l.app && x.status === 'new');
  if (a) {
    await A.cgAppYes({ id: a.id });
    return slOneFresh(l.id);
  }
  A.cgInvite();
  if (!CI || CI.made) return;
  CI.lead = l.id;
  setTimeout(() => {
    ciPrefill(leadName(l), l.email);
    if (o && o.prog && $('#ciProg') && [...$('#ciProg').options].some(x => x.value === o.prog)) {
      $('#ciProg').value = o.prog;
      CI.pid = o.prog;
    }
    if (o && o.pkg && $('#ciPkg') && [...$('#ciPkg').options].some(x => x.value === o.pkg)) {
      $('#ciPkg').value = o.pkg;
      CI.pkg = o.pkg;
    }
    // the client's term and fee from the sale, for the coach to check (Money A1): the term names the sale
    if (slxCash() && typeof CIT !== 'undefined') {
      const st = saleTerm(o, { value: slMoneyNum(ed.value), plan: ed.plan });
      CIT.fee = ed.fee || st.fee;
      CIT.every = st.every;
      CIT.len = st.len;
      CI.sale = ed.id;
      const box = $('#ciTerm');
      if (box) box.outerHTML = ciTermHtml(); // drawn again with the sale's figures in it, open
    }
    ciKeep();
    ciDraw();
    // from Said yes the invitation is made at once, with the name a new coach gave there
    if (ed.me && $('#ciMe') && !P.coachName) $('#ciMe').value = ed.me;
    if (ed.go && ($('#ciMe') || {}).value && CI.first) A.cgInviteGo();
  }, 400);
};

/* ---------- what is overdue, on Today and in the coach's To do ---------- */
function slxOwedCard() {
  if (!slxCash() || SLS.sample) return '';
  const g = slOwedGroups(SLS.owed || [], today()).filter(x => x.lateN);
  if (!g.length) return '';
  return `<section class="card stack sl-grp" id="slxOwed" data-grp="owed"><div class="between"><div><h2>Payments overdue</h2><p class="small muted">Typed in by you. Ember has told them nothing.</p></div><span class="sl-n tn">${g.length}</span></div>
    <div class="slx-owed">${g
      .map(
        x =>
          `<button class="slx-owe" data-act="slxOweOpen" data-lead="${esc(x.lead)}"><b class="ell">${esc(x.name || 'Someone')}</b><span class="tiny muted">${x.lateN === 1 ? 'A payment' : x.lateN + ' payments'}, since ${esc(slxDay(x.first))}</span><b class="tn slx-owe-n">${esc(slxEur(x.late))}</b>${ic('chev-r')}</button>`,
      )
      .join('')}</div></section>`;
}
A.slxOweOpen = async ({ lead }) => {
  if (!slLead(lead)) return;
  A.slLeadOpen({ id: lead });
  await A.slSaleOpen({ lead });
};
/* rows for the coach's To do: who, and that a payment is overdue. Never the amount: the desk is drawn in the
   phone apps too. */
function slxQueueRows() {
  if (!slOn() || SLS.sample || !slMoney()) return [];
  // the owner on the web has these in Money's own rows (mnQueueRows), from the one list of what is owed
  if (slOwner() && slxCash() && typeof mnQueueRows === 'function') return [];
  return slOwedGroups(SLS.owed || [], today())
    .filter(x => x.lateN)
    .map(x => ({
      id: 'sl:' + x.lead + ':owed:' + x.first,
      pri: 43,
      name: x.name || 'Someone',
      tone: 'gold',
      what: 'Payment overdue',
      why: 'A payment in their plan was due ' + slxDay(x.first) + '.',
      go: 'Open',
      act: `data-act="slOpen" data-lead="${x.lead}"`,
    }));
}

/* ---------- offers: what the coach sells ---------- */
A.slOffers = () => {
  if (!slOwner()) return;
  // from the sale sheet: what was typed there is saved first, since this sheet takes its place
  SLX.offBack = SLX.ed && $('#slxSaleB') ? SLX.ed.lead : '';
  closeAll();
  SLX.off = slOffersOf(SLS.settings).map(o => ({
    ...o,
    value: o.value == null ? '' : String(o.value),
    dep: o.dep == null ? '' : String(o.dep),
    months: o.months == null ? '' : String(o.months),
    fee: o.fee == null ? '' : String(o.fee),
    every: o.every || 'month',
  }));
  SLX.offOpen = SLX.off.length === 1 ? 0 : -1;
  if (libOn())
    libLoad()
      .then(() => $('#slxOff') && slxOffDraw())
      .catch(() => {});
  openSheet(
    `${sh('Your packages')}<div class="sheet-b stack" id="slxOff"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="slxOffSave" id="slxOffSave">Save</button></div>`,
  );
  slxOffDraw();
};
function slxOffDraw() {
  const box = $('#slxOff');
  if (!box) return;
  const cash = slxCash(),
    pk = libOn() && LIB.items ? pkgList() : [],
    progs = coachingOn() ? ciProgs() : [];
  box.innerHTML = `<p class="small muted">Each package is something a lead can say yes to. Finance reads the same list for a client's term. Choosing one when you win a sale fills in its name${cash ? ', what it is worth and how it is paid' : ''}, and the phase and programme they start on. Nothing here is shown to a lead unless you put a package on a page of its own.</p>
    ${
      SLX.off.length
        ? SLX.off
            .map((o, i) =>
              i === SLX.offOpen
                ? `<div class="stack slx-off open" data-i="${i}">
              <label class="f">Its name<input class="inp" data-on="slxOffF" data-i="${i}" data-k="n" maxlength="60" value="${esc(o.n)}" placeholder="Such as: 12 weeks of coaching"></label>
              ${
                cash
                  ? `<div class="sl-two"><label class="f">Worth over its term, in ${esc(slCur())}<input class="inp" data-on="slxOffF" data-i="${i}" data-k="value" inputmode="decimal" maxlength="10" value="${esc(o.value)}"></label><label class="f">Months it runs<input class="inp" data-on="slxOffF" data-i="${i}" data-k="months" inputmode="numeric" maxlength="2" value="${esc(o.months)}"></label></div>
              <div class="sl-two"><label class="f">A deposit first, if any<input class="inp" data-on="slxOffF" data-i="${i}" data-k="dep" inputmode="decimal" maxlength="10" value="${esc(o.dep)}" placeholder="None"></label><label class="f">Payments after that<select class="inp" data-on="slxOffF" data-i="${i}" data-k="inst">${Array.from(
                { length: 12 },
                (_, n) => n + 1,
              )
                .concat([18, 24, 36])
                .map(
                  n =>
                    `<option value="${n}" ${n === Number(o.inst) ? 'selected' : ''}>${n === 1 ? 'Paid in one' : n}</option>`,
                )
                .join('')}</select></label></div>
              <div class="sl-two"><label class="f">Their fee once they start, if any<input class="inp" data-on="slxOffF" data-i="${i}" data-k="fee" inputmode="decimal" maxlength="10" value="${esc(o.fee || '')}" placeholder="None"></label><label class="f">Paid<select class="inp" data-on="slxOffF" data-i="${i}" data-k="every">${TERM_EVERY.map(([k, w]) => `<option value="${k}" ${k === (o.every || 'month') ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label></div>
              <p class="tiny muted">The fee fills in their term in Finance when you invite them from a sale. Leave it empty if the sale above is all they pay.</p>`
                  : ''
              }
              ${slxPayLinkOn() ? `<label class="f">Your payment link for it, if you have one<input class="inp" data-on="slxOffF" data-i="${i}" data-k="pay" type="url" maxlength="280" autocapitalize="none" value="${esc(o.pay || '')}" placeholder="https://"></label><p class="tiny muted">A link of your own, such as Stripe, PayPal or Revolut. Ember takes no payment: you copy it from the sale and paste it to them.</p>` : ''}
              ${pk.length ? `<label class="f">The phase they start on<select class="inp" data-on="slxOffF" data-i="${i}" data-k="pkg"><option value="">None chosen</option>${pk.map(x => `<option value="${esc(x.id)}" ${x.id === o.pkg ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label>` : ''}
              ${progs.length ? `<label class="f">The programme they start on<select class="inp" data-on="slxOffF" data-i="${i}" data-k="prog"><option value="">Decide later</option>${progs.map(([id, n, k]) => `<option value="${esc(id)}" ${id === o.prog ? 'selected' : ''}>${esc(n)} · ${k}</option>`).join('')}</select></label>` : ''}
              <label class="row slx-inv" style="gap:8px"><input type="checkbox" data-on="slxOffF" data-i="${i}" data-k="inv" ${o.inv ? 'checked' : ''}> <span class="small">Invite when paid: have their invitation ready for you to send once it is paid</span></label>
              ${slaStarts(o)}
              ${slxOffPageHtml(o, i, cash)}
              <button class="link sl-del" data-act="slxOffDrop" data-i="${i}" style="align-self:flex-start">${ic('trash')} Remove this package</button></div>`
                : `<button class="slx-off" data-act="slxOffOpen" data-i="${i}"><b class="ell">${esc(o.n || 'A package with no name yet')}</b><span class="tiny muted">${esc([cash && slMoneyNum(o.value) != null ? slxEur(slMoneyNum(o.value)) : '', slOfferLine({ ...o, value: slMoneyNum(o.value), months: Number(o.months) || null, inst: Number(o.inst) || 1, dep: slMoneyNum(o.dep) })].filter(Boolean).join(' · '))}</span>${ic('chev-r')}</button>`,
            )
            .join('')
        : `<p class="empty">No packages yet.</p>`
    }
    ${SLX.off.length < SL_OFFER_MAX ? `<button class="btn sm ghost" data-act="slxOffAdd" id="slxOffAdd" style="align-self:flex-start">${ic('plus')} Add a package</button>` : ''}
    ${SLX.off.length < SL_OFFER_MAX && typeof slStripeBtn === 'function' ? slStripeBtn() : ''}`;
}
I.slxOffF = el => {
  const o = SLX.off[+el.dataset.i];
  if (o) o[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
  if (o && el.type === 'checkbox') slxOffDraw();
};
/* the page a lead can open (round 4): web only, behind Ember's switch; nothing is paid or agreed on it */
function slxOffPageHtml(o, i, cash) {
  if (!slxCash()) return '';
  const st = SLC.state,
    saved = o.id && (SLS.settings.offers || []).some(x => x.id === o.id && x.page),
    url = saved && st && st.slug ? offerLink(slcBase(), st.slug, o.id) : '';
  if (st == null && !SLX.stAsk) {
    SLX.stAsk = true;
    slcState().then(() => slxOffDraw());
  }
  return `<div class="stack slx-pg"><label class="row" style="gap:8px"><input type="checkbox" data-on="slxOffF" data-i="${i}" data-k="page" ${o.page ? 'checked' : ''}> <span class="small">Put it on a page a lead can open</span></label>
    ${
      o.page
        ? `<label class="f">A line about it<textarea class="inp" data-on="slxOffF" data-i="${i}" data-k="about" maxlength="400" rows="2" placeholder="Who it is for and what changes">${esc(o.about || '')}</textarea></label>
      <label class="f">What it includes, one a line<textarea class="inp" data-on="slxOffF" data-i="${i}" data-k="points" rows="4" placeholder="A plan written for you each week&#10;A check-in every Sunday">${esc(Array.isArray(o.points) ? o.points.join('\n') : o.points || '')}</textarea></label>
      ${cash ? `<label class="row" style="gap:8px"><input type="checkbox" data-on="slxOffF" data-i="${i}" data-k="price" ${o.price ? 'checked' : ''}> <span class="small">Show what it costs</span></label>` : ''}
      <p class="tiny muted">The page shows its name, how many months, your line and these points, with your booking page and enquiry form. Never the deposit, the payments or your payment link.</p>
      ${url ? `<div class="bz-link" id="slxOffLink"><span class="ell small">${esc(url.replace(/^https?:\/\//, ''))}</span><button class="btn sm ghost" data-act="slcLinkCopy" data-u="${esc(url)}">${ic('copy')} Copy</button></div>` : st && !st.live ? `<p class="tiny muted">Lead pages are not open yet, so its link is not shown.</p>` : !saved ? `<p class="tiny muted">Save to get its link.</p>` : ''}`
        : ''
    }</div>`;
}
A.slxOffOpen = ({ i }) => {
  SLX.offOpen = +i;
  slxOffDraw();
};
A.slxOffAdd = () => {
  SLX.off.push({
    id: '',
    n: '',
    value: '',
    months: '',
    inst: 1,
    dep: '',
    pkg: '',
    prog: '',
    pay: '',
    fee: '',
    every: 'month',
  });
  SLX.offOpen = SLX.off.length - 1;
  slxOffDraw();
  const f = $('#slxOff .slx-off.open input');
  if (f) f.focus();
};
A.slxOffDrop = ({ i }) => {
  SLX.off.splice(+i, 1);
  SLX.offOpen = -1;
  slxOffDraw();
};
A.slxOffSave = async (d, el) => {
  const named = SLX.off.filter(o => String(o.n || '').trim());
  for (const o of named) {
    if (String(o.value).trim() && (slMoneyNum(o.value) == null || slMoneyNum(o.value) < 0))
      return toast(`Write what “${o.n}” is worth as a number, such as 1800.`);
    if (String(o.dep).trim() && (slMoneyNum(o.dep) == null || slMoneyNum(o.dep) < 0))
      return toast(`Write the deposit of “${o.n}” as a number.`);
    if (String(o.fee || '').trim() && (slMoneyNum(o.fee) == null || slMoneyNum(o.fee) < 0))
      return toast(`Write the fee of “${o.n}” as a number, such as 150.`);
    if (String(o.pay || '').trim() && !slPayUrl(o.pay))
      return toast(`The payment link of “${o.n}” should start with https://`);
  }
  const offers = named.map(slOfferClean).filter(Boolean);
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesSettingsSave({ ...SLS.settings, offers });
    closeAll();
    await slLoad(true);
    render();
    toast('Saved.', 'good');
    if (SLX.offBack && slLead(SLX.offBack)) A.slSaleOpen({ lead: SLX.offBack });
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- on a client's page: what came with them from Sales ---------- */
/* The person who coaches a client reads the offer's name, the note left for them and the answers the lead gave.
   Never an amount, never the sales notes; nothing of it is sent to the client or to Ember AI. */
function slxHandCard(c, D) {
  if (D.me || c.kind !== 'live' || !c.link || !coachingOn() || c.self) return '';
  if (!(c.link in SLX.ho)) {
    SLX.ho[c.link] = null;
    cgApi()
      .then(api => api.salesHandover(c.link))
      .then(h => {
        SLX.ho[c.link] = h || null;
        if (h && CC === c.id) renderClient();
      })
      .catch(() => {});
    return '';
  }
  const h = SLX.ho[c.link];
  if (!h) return '';
  const rows = slHandRows(h);
  if (!h.note && !h.offer && !rows.length) return '';
  return `<section class="card stack" id="slxHand"><div class="between"><h2>From sales</h2>${h.offer ? `<span class="pill">${esc(h.offer)}</span>` : ''}</div>
    ${h.note ? `<p class="small slx-note"><span class="tiny muted">Left for you when they said yes</span>${esc(h.note)}</p>` : ''}
    ${rows.length ? `<div class="fc-rows">${rows.map(r => `<div class="fc-row"><span class="tiny muted">${esc(r.q)}</span><b class="small">${esc(r.a)}</b></div>`).join('')}</div>` : ''}
    <p class="tiny muted">What ${esc(D.first)} told you before they joined. It is your own record: nothing of it is sent to ${esc(D.first)}.</p></section>`;
}
