/* ================= the business side (upgrade plan, phase 5) =================
   Leads, a coaching agreement signed in the app, a health screening form, packs of sessions that count
   down, income month by month with a file for the accountant, and an export of everything a coach has made.
   Nothing here sells anything: prices and paying stay where they are (08o-pay.js), on the web. */

/* ---------- leads: people who might become clients, before they are ---------- */
const LEAD_STAGES = [
  ['new', 'New'],
  ['talk', 'Talking'],
  ['invited', 'Invited'],
  ['won', 'Became a client'],
  ['lost', 'Not now'],
];
const leadOpen = l => l.stage !== 'won' && l.stage !== 'lost';
let LEAD = null;
/* Leads live on the Business page now, as cards on its Enquiries board (08vu-business.js) */
A.coLeads = () => {
  closeAll();
  A.tab({ tab: 'biz' });
  setTimeout(() => {
    const e = $('#bzEnq');
    if (e) e.scrollIntoView({ block: 'start' });
  }, 50);
};
const leadsRedraw = () => render();
A.leadEdit = ({ id } = {}) => {
  const l = (CO.leads || []).find(x => x.id === id) || {
    id: '',
    n: '',
    contact: '',
    note: '',
    stage: 'new',
    follow: '',
    src: '',
  };
  LEAD = { ...l };
  openSheet(
    `${sh(l.id ? l.n : 'A new lead')}<div class="sheet-b"><label class="f">Name<input class="inp" id="ldN" maxlength="50" value="${esc(l.n)}" autocomplete="off"></label><label class="f">How to reach them<input class="inp" id="ldC" maxlength="80" value="${esc(l.contact || '')}" placeholder="Phone, email or where you met" autocomplete="off"></label>${segHtml('ldStage', LEAD_STAGES, l.stage)}<label class="f">Where they came from<select class="inp" id="ldSrc"><option value="">Not known</option>${LEAD_FROM.map(x => `<option value="${x[0]}" ${l.src === x[0] ? 'selected' : ''}>${x[1].charAt(0).toUpperCase() + x[1].slice(1)}</option>`).join('')}</select></label><label class="f">Get back to them on<input class="inp" type="date" id="ldF" value="${esc(l.follow || '')}"></label><label class="f">Notes<textarea class="inp" id="ldNote" rows="4" maxlength="800" placeholder="What they want, what you said, what you agreed">${esc(l.note || '')}</textarea></label>${l.id && coachingOn() ? `<button class="btn ghost" data-act="leadInvite">${ic('link')} Invite them to Ember</button>` : ''}</div><div class="sheet-f">${l.id ? `<button class="btn ghost" data-act="leadDel">Remove</button>` : ''}<button class="btn" data-act="leadSave">Save</button></div>`,
    true,
  );
  SEG.ldStage = v => (LEAD.stage = v);
  if (!l.id) $('#ldN').focus();
};
function leadRead() {
  const n = ($('#ldN').value || '').trim().slice(0, 50);
  if (!n) return (toast('Give them a name.'), null);
  return {
    id: LEAD.id || newId(),
    n,
    contact: ($('#ldC').value || '').trim().slice(0, 80),
    note: ($('#ldNote').value || '').trim().slice(0, 800),
    stage: LEAD.stage || 'new',
    follow: $('#ldF').value || '',
    at: LEAD.at || today(),
    src: srcOk($('#ldSrc') ? $('#ldSrc').value : ''),
    ...(LEAD.app ? { app: LEAD.app } : {}),
  };
}
A.leadSave = () => {
  const l = leadRead();
  if (!l) return;
  CO.leads = (CO.leads || [])
    .filter(x => x.id !== l.id)
    .concat([l])
    .slice(-200);
  saveCO();
  closeSheet();
  leadsRedraw();
};
A.leadDel = () => {
  CO.leads = (CO.leads || []).filter(x => x.id !== LEAD.id);
  saveCO();
  closeSheet();
  leadsRedraw();
};
A.leadInvite = () => {
  const l = leadRead();
  if (!l) return;
  l.stage = 'invited';
  CO.leads = (CO.leads || []).filter(x => x.id !== l.id).concat([l]);
  saveCO();
  closeSheet();
  leadsRedraw();
  // a lead made from an application is invited by accepting the application, which makes its invitation
  if (l.app && (CG.inbox || []).some(a => a.id === l.app && a.status === 'new')) return A.cgAppYes({ id: l.app });
  A.cgInvite();
  setTimeout(() => ciPrefill(l.n, l.contact), 60);
};
/* leads whose day to get back to them has come: for the queue */
// once Sales holds them (08vz-sales.js) the coach's own list stands down, so nobody is asked about twice
const leadsDue = () =>
  typeof slOn === 'function' && slOn()
    ? []
    : (CO.leads || []).filter(l => leadOpen(l) && l.follow && l.follow <= today());

/* ---------- a coaching agreement, signed in the app by typing a name ---------- */
const AGREE_START = `What we are agreeing to

I will coach you towards the goals we set together: training and nutrition guidance, a weekly check-in, and answers to your messages on working days.

You will tell me about any injury, illness or medical condition, and about anything that changes. My guidance is general fitness and nutrition guidance. It is not medical advice, and it does not replace your doctor.

You train at your own pace and stop if something hurts or feels wrong.

Either of us can end this at any time by telling the other.`;
/* Money wave B6: up to five templates of the coach's own (CO.agreeTpl), each with {name}, {start}, {end} and {fee}
   filled for the client (agrFill in business.js); the fee only on the web. What is sent is the words with the
   fields filled, and once signed it is never changed: a new agreement is a new one to sign. An agreement's end
   offers to set the term's end. Ember says it is not legal advice. */
const AGS = { raw: '', start: '', end: '', tpl: '' };
const agrVals = c => {
  const t = typeof termOf === 'function' ? termOf(c) : null;
  return {
    name: c.name,
    start: AGS.start ? longDate(AGS.start) : '',
    end: AGS.end ? longDate(AGS.end) : '',
    fee: t && t.fee && typeof trmCash === 'function' && trmCash() ? feeWords(t) : '',
  };
};
function agrPreview(c) {
  const f = agrFill(AGS.raw, agrVals(c)),
    words = Object.fromEntries(AGR_FIELDS);
  return `${f.left.length ? `<p class="small" id="agLeft"><span class="pill bad">To fill in</span> ${f.left.map(k => esc('{' + k + '}') + ' (' + esc(words[k]) + (k === 'fee' && !trmCash() ? ', filled on Ember on the web' : '') + ')').join(', ')}</p>` : ''}<div class="small ag-pv" id="agP" style="white-space:pre-wrap">${esc(f.text)}</div>`;
}
function agrTplHtml() {
  const list = agrTpls(CO.agreeTpl);
  return `<div class="two"><label class="f">Start from<select class="inp" id="agTpl" data-on="agTpl"><option value="">${AGS.tpl === '' ? 'As it is' : 'Ember’s starter'}</option>${list.map(t => `<option value="${esc(t.id)}" ${AGS.tpl === t.id ? 'selected' : ''}>${esc(t.n)}</option>`).join('')}</select></label>${AGS.tpl ? `<button class="link small" data-act="agTplDrop" style="align-self:flex-end">Remove this template</button>` : ''}</div>`;
}
A.coAgree = () => {
  const c = getClient(CC),
    rec = CO.clients[c.id] || {},
    t = typeof termOf === 'function' ? termOf(c) : null;
  AGS.raw = (rec.agree && (rec.agree.raw || rec.agree.text)) || CO.agreeText || AGREE_START;
  AGS.start = (rec.agree && rec.agree.start) || (t && t.starts_on) || today();
  AGS.end = (rec.agree && rec.agree.end) || (t && t.ends_on) || '';
  AGS.tpl = '';
  const signed = c.link && ((CG.ck || {})[c.link] || []).some(k => k.kind === 'agree');
  openSheet(
    `${sh('An agreement for ' + c.name.split(' ')[0])}<div class="sheet-b"><div id="agTplRow">${agrTplHtml()}</div>
    <div class="two"><label class="f">Starts<input class="inp" type="date" id="agS" value="${esc(AGS.start)}" data-on="agF"></label><label class="f">Ends<input class="inp" type="date" id="agE" value="${esc(AGS.end)}" data-on="agF"></label></div>
    <label class="f">The agreement<textarea class="inp" id="agT" rows="12" maxlength="6000" data-on="agF">${esc(AGS.raw)}</textarea></label>
    <p class="tiny muted">Fields filled in for each client: ${AGR_FIELDS.map(f => esc('{' + f[0] + '}')).join(', ')}.</p>
    <details class="ag-what"><summary class="small">What ${esc(c.name.split(' ')[0])} will read</summary><div id="agPw">${agrPreview(c)}</div></details>
    <div class="row" style="gap:var(--s2);flex-wrap:wrap;align-items:flex-end"><label class="f grow">Save these words as a template<input class="inp" id="agTn" maxlength="40" placeholder="A name, like 12 weeks"></label><button class="btn sm ghost" data-act="agTplSave">Save</button></div>
    <p class="tiny muted">${esc(c.name.split(' ')[0])} reads this in their app and signs by typing their name. ${signed ? 'What they already signed stays exactly as it was; this sends a new one to sign. ' : ''}The words are yours: what Ember starts you with is a plain starter, not legal advice. Have your insurer or a solicitor read your own version, and remember that a signature does not remove your duty of care.</p></div><div class="sheet-f"><button class="btn" data-act="coAgreeSend">Send it to sign</button></div>`,
    true,
  );
};
I.agF = () => {
  const c = getClient(CC);
  AGS.raw = $('#agT') ? $('#agT').value : AGS.raw;
  AGS.start = $('#agS') ? $('#agS').value : AGS.start;
  AGS.end = $('#agE') ? $('#agE').value : AGS.end;
  if (c && $('#agPw')) $('#agPw').innerHTML = agrPreview(c);
};
I.agTpl = el => {
  const t = agrTpls(CO.agreeTpl).find(x => x.id === el.value);
  AGS.tpl = t ? t.id : '';
  AGS.raw = t ? t.text : CO.agreeText || AGREE_START;
  if ($('#agT')) $('#agT').value = AGS.raw;
  $('#agTplRow').innerHTML = agrTplHtml();
  I.agF();
};
A.agTplSave = () => {
  const n = ($('#agTn').value || '').trim(),
    list = agrTpls(CO.agreeTpl);
  I.agF();
  if (!n) return toast('Give the template a name.');
  const same = list.find(t => t.n.toLowerCase() === n.toLowerCase());
  if (!same && list.length >= AGR_TPL_MAX) return toast('You keep five templates at most. Remove one first.');
  const t = agrTplClean({ id: same ? same.id : 'a' + Date.now().toString(36), n, text: AGS.raw });
  if (!t) return toast('Write the agreement first.');
  CO.agreeTpl = same ? list.map(x => (x.id === same.id ? t : x)) : [...list, t];
  saveCO();
  AGS.tpl = t.id;
  $('#agTn').value = '';
  $('#agTplRow').innerHTML = agrTplHtml();
  toast(same ? 'Template updated' : 'Saved as a template');
};
A.agTplDrop = () => {
  CO.agreeTpl = agrTpls(CO.agreeTpl).filter(t => t.id !== AGS.tpl);
  saveCO();
  AGS.tpl = '';
  $('#agTplRow').innerHTML = agrTplHtml();
  toast('Template removed. Agreements already sent are not changed.');
};
A.coAgreeSend = async () => {
  const c = getClient(CC);
  I.agF();
  const raw = AGS.raw.trim().slice(0, 6000);
  if (raw.length < 40) return toast('Write the agreement first.');
  const f = agrFill(raw, agrVals(c));
  if (f.left.length) return toast('Fill in ' + f.left.map(k => '{' + k + '}').join(', ') + ' first, or take it out.');
  if (!(await pushAssign(c.uid, 'agree', { text: f.text }))) return;
  CO.agreeText = raw; // the coach's own wording, ready for the next client
  recOf(c.id).agree = {
    text: f.text,
    raw,
    d: today(),
    ...(AGS.start ? { start: AGS.start } : {}),
    ...(AGS.end ? { end: AGS.end } : {}),
  };
  saveCO();
  cvLog(c.id, 'Sent an agreement to sign');
  closeSheet();
  renderClient();
  toast('Sent. You will see it here when they sign.');
};
/* an agreement that names its end offers to set the term to end then; nothing changes until the coach presses */
function agrTermLine(c, rec) {
  const end = rec.agree && rec.agree.end;
  if (!end || typeof termOf !== 'function' || !trmCan(c)) return '';
  const t = termOf(c);
  if (t && (t.kind === 'rolling' || t.ends_on === end)) return '';
  if (end <= today()) return '';
  return `<p class="small" id="agTerm">The agreement runs to ${esc(longDate(end))}${t ? ', and the term ends ' + esc(trmFmt(t.ends_on)) : ''}. <button class="link small" data-act="agTerm">${t ? 'End the term then' : 'Set a term to match'}</button></p>`;
}
A.agTerm = async () => {
  const c = getClient(CC),
    rec = (c && CO.clients[c.id]) || {},
    end = rec.agree && rec.agree.end;
  if (!c || !end) return;
  const t = termOf(c);
  if (!t) {
    A.trmEdit({ c: c.id });
    const start = rec.agree.start || today(),
      wk = Math.max(1, Math.round(daysBetween(start, end) / 7));
    TRE.f = { ...TRE.f, starts_on: start, kind: 'weeks', len: wk };
    if ($('#trmForm')) $('#trmForm').innerHTML = trmFormHtml(false);
    return toast('Check the weeks and the fee, then save.');
  }
  if (end <= t.starts_on) return toast('The agreement ends before this term started.');
  try {
    await trmRpc('client_term_put', {
      p: {
        id: t.id,
        starts_on: t.starts_on,
        kind: t.kind,
        len: t.len,
        ends_on: end,
        fee: t.fee,
        currency: t.currency,
        every: t.every,
        note: t.note,
        name: t.name,
      },
    });
    await trmLoad(true);
    toast('The term now ends ' + trmFmt(end));
    renderClient();
  } catch (e) {
    toast('That did not save. Check your connection and try again.');
  }
};
function cgAgreeCard(c) {
  if (c.kind !== 'live' || !c.link) return '';
  const rec = CO.clients[c.id] || {},
    signed = ((CG.ck || {})[c.link] || []).find(k => k.kind === 'agree'),
    who = signed && (signed.answers.find(a => a.q === 'Signed by') || {}).a;
  return `<section class="card stack" id="cgAgree"><div class="between"><h2>Agreement</h2><button class="link" data-act="coAgree">${rec.agree ? 'Send a new one' : 'Write one'}</button></div><p class="small muted">${signed ? 'Signed by ' + esc(who || c.name) + ' ' + inDate(dkey(new Date(signed.created_at))) + '.' : rec.agree ? 'Sent ' + inDate(rec.agree.d) + '. Waiting for them to sign.' : 'What you each agree to, in your own words, signed in their app by typing their name.'}</p>${signed ? `<button class="btn sm ghost" data-act="cgCkOpen" data-id="${signed.id}" style="align-self:flex-start">Read what was signed</button>` : ''}${agrTermLine(c, rec)}</section>`;
}
/* the client: read it, type a name, sign */
const agreeDue = () => coached() && P.co && P.co.agree && P.co.agree.text && P.agreeSent !== P.co.agree.v;
function agreeCard() {
  return agreeDue()
    ? `<section class="card stack" id="agreeCard"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}</div><h2>An agreement to read and sign</h2></div><p class="small muted">What you and your coach each agree to. It takes a minute.</p><button class="btn sm" data-act="agreeOpen" style="align-self:flex-start">Read it</button></section>`
    : '';
}
A.agreeOpen = () => {
  if (!agreeDue()) return;
  openSheet(
    `${sh('Your agreement with ' + CG.coach.coach_name)}<div class="sheet-b"><p class="small" style="white-space:pre-wrap">${esc(P.co.agree.text)}</p><label class="f">Type your full name to sign<input class="inp" id="agName" maxlength="60" autocomplete="name"></label><p class="tiny muted">Signing sends your name and today's date to your coach with these words, and both of you keep a copy. These are your coach's words, not Ember's.</p></div><div class="sheet-f"><button class="btn ember" data-act="agreeSign" id="agGo">I agree</button></div>`,
    true,
  );
};
A.agreeSign = async () => {
  const name = ($('#agName').value || '').trim().slice(0, 60);
  if (name.split(/\s+/).length < 2) return toast('Type your first and last name.');
  const go = $('#agGo');
  go.disabled = true;
  try {
    await (
      await cgApi()
    ).checkinSend(
      today(),
      [
        { q: 'Agreement', a: P.co.agree.text.slice(0, 6000) },
        { q: 'Signed by', a: name },
        { q: 'On', a: longDate(today()) },
      ],
      {},
      'agree',
      'Agreement',
    );
    P.agreeSent = P.co.agree.v;
    P.agreeKept = { text: P.co.agree.text, name, d: today() };
    saveProfile();
    closeAll();
    render();
    toast('Signed. Your coach has it, and it is kept in your Coach space.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};

/* ---------- a pack of sessions that counts down (Money B3: dated uses, a price on the web, a last day) ---------- */
const packOf = c => packClean((CO.clients[c.id] || {}).pack);
function cgPackCard(c) {
  if (c.kind === 'me') return '';
  const pk = packOf(c),
    st = pk && packState(pk, today()),
    cash = typeof trmCash === 'function' && trmCash();
  return `<section class="card stack" id="cgPack"><div class="between"><h2>Sessions pack</h2><button class="link" data-act="coPack">${pk ? 'Change' : 'Set'}</button></div>${
    pk && st
      ? `<div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:34px;line-height:1">${Math.max(0, st.left)}</span><span class="muted small">of ${pk.of} sessions left${pk.exp ? ' · ' + (st.expired ? 'ran out ' : 'use by ') + esc(niceDate(pk.exp)) : ''}</span>${st.expired ? '<span class="pill bad">Past its date</span>' : st.soon ? '<span class="pill gold">Runs out soon</span>' : ''}</div><div class="bar ${st.low ? 'ember' : ''}"><i style="width:${Math.round((pk.used / pk.of) * 100)}%"></i></div>${cash && pk.price ? `<p class="small muted" id="cgPackPrice">${esc(amountWords(pk.price, pk.cur))} a pack <span class="pill">Typed in</span></p>` : ''}${
          pk.log.length
            ? `<p class="tiny muted" id="cgPackLog">Used ${pk.log
                .slice(-4)
                .map(x => esc(niceDate(x)))
                .join(', ')}${pk.log.length > 4 ? ' and ' + (pk.log.length - 4) + ' more' : ''}</p>`
            : ''
        }<div class="row" style="gap:10px;flex-wrap:wrap">${st.renew ? `<button class="btn sm" data-act="coPackRenew" id="cgPackRenew">${ic('plus')} Renew the pack</button>` : `<button class="btn sm" data-act="coPackUse">${ic('check')} One done</button>`}${pk.used ? `<button class="link" data-act="coPackUndo">Take one back</button>` : ''}</div>`
      : `<p class="small muted">For in-person or call sessions bought as a block: how many there are, how many are left and when it runs out. They see the count and the date, never the price.</p>`
  }</section>`;
}
async function packSave(c, pk) {
  const r = recOf(c.id),
    p = packClean(pk);
  if (c.kind === 'live' && c.link && !(await pushAssign(c.uid, 'pack', packForClient(p)))) return false;
  if (p) r.pack = p;
  else delete r.pack;
  saveCO();
  renderClient();
  return true;
}
A.coPack = () => {
  const c = getClient(CC),
    pk = packOf(c),
    cash = typeof trmCash === 'function' && trmCash();
  openSheet(
    `${sh('Sessions pack for ' + c.name.split(' ')[0])}<div class="sheet-b"><div class="grid2"><label class="f">Sessions in the pack<input class="inp" id="pkOf" inputmode="numeric" value="${pk ? pk.of : 10}"></label><label class="f">Already done<input class="inp" id="pkUsed" inputmode="numeric" value="${pk ? pk.used : 0}"></label></div><label class="f">Use by <span class="muted">(optional)</span><input class="inp" type="date" id="pkExp" value="${esc((pk && pk.exp) || '')}"></label>${cash ? `<div class="grid2"><label class="f">Price of the pack <span class="muted">(optional, only you see it)</span><input class="inp" id="pkPrice" inputmode="decimal" maxlength="12" value="${pk && pk.price ? esc(String(pk.price)) : ''}"></label><label class="f">Currency<select class="inp" id="pkCur">${CURRENCIES.map(([k, s]) => `<option value="${k}" ${k === ((pk && pk.cur) || CO.trmCur || 'EUR') ? 'selected' : ''}>${esc(s + ' ' + k)}</option>`).join('')}</select></label></div>` : ''}<p class="tiny muted">Set the pack to 0 to remove it. The price is what you charge for it; money counts only when you log a payment for it.</p></div><div class="sheet-f"><button class="btn" data-act="coPackSave">Save</button></div>`,
  );
};
A.coPackSave = async () => {
  const of = clamp(r0(num($('#pkOf').value)), 0, 200),
    used = clamp(r0(num($('#pkUsed').value)), 0, of),
    c = getClient(CC),
    was = packOf(c),
    price = $('#pkPrice') ? parseAmount($('#pkPrice').value.trim() || '0') : was && was.price,
    exp = $('#pkExp').value;
  if ($('#pkPrice') && $('#pkPrice').value.trim() && !(price > 0)) return toast('The price is not an amount.');
  if (exp && exp < today() && !(was && was.exp === exp)) return toast('The last day is already past.');
  const log = was ? was.log.slice(0, used) : [];
  const pk = of
    ? {
        of,
        used,
        log,
        exp,
        from: (was && was.from) || today(),
        price,
        cur: $('#pkCur') ? $('#pkCur').value : was && was.cur,
      }
    : null;
  if (await packSave(c, pk)) closeSheet();
};
A.coPackUse = async () => {
  const c = getClient(CC),
    pk = packOf(c);
  if (!pk || pk.used >= pk.of) return;
  if (!(await packSave(c, packUse(pk, today())))) return;
  const left = pk.of - pk.used - 1;
  toast(left ? left + ' left in the pack.' : 'That was the last one in the pack.');
};
A.coPackUndo = async () => {
  const c = getClient(CC),
    pk = packOf(c);
  if (pk && pk.used > 0) await packSave(c, packUndo(pk));
};
/* Renew: the same pack again from today, running for as long as the last one did; then Log a payment opens with
   its price, for the coach to log when the money comes in. Nothing is counted until then. */
A.coPackRenew = async () => {
  const c = getClient(CC),
    pk = packOf(c);
  if (!pk) return;
  const days = pk.exp && pk.from ? Math.max(1, Math.round((Date.parse(pk.exp) - Date.parse(pk.from)) / 864e5)) : 0;
  if (!(await packSave(c, packRenew(pk, today(), days)))) return;
  toast('A new pack of ' + pk.of + ' started today');
  if (typeof trmCan === 'function' && trmCan(c) && trmCash())
    A.trmPay({ c: c.id, amt: pk.price ? String(pk.price) : '', for: 'pack', cur: pk.cur || '' });
};
/* the client's Coach space: how many are left, and the last day where there is one */
const packLine = () => {
  const pk = coached() && P.co && P.co.pack,
    st = pk && pk.of ? packState(pk, today()) : null;
  return pk && pk.of && st
    ? `<div class="grp">Your sessions</div><section class="card stack" id="myPack"><div class="row" style="align-items:baseline;gap:8px"><span class="num" style="font-size:30px;line-height:1">${Math.max(0, st.left)}</span><span class="muted small">of ${pk.of} sessions left in your pack${pk.exp ? ' · ' + (st.expired ? 'ran out ' : 'use by ') + esc(niceDate(pk.exp)) : ''}</span></div><div class="bar"><i style="width:${Math.round((pk.used / pk.of) * 100)}%"></i></div></section>`
    : '';
};

/* ---------- income, month by month, and a file for the accountant ---------- */
let INC = null;
A.payIncome = async () => {
  const box = openSheet(
    `${sh('Income, month by month')}<div class="sheet-b" id="incBody"><div class="busy"><div class="spinner"></div>Adding it up</div></div>`,
    true,
  );
  try {
    const d = new Date(),
      since = new Date(d.getFullYear(), d.getMonth() - 11, 1).toISOString(),
      rows = await (await payApiNow()).receipts(since),
      byMonth = {};
    INC = rows;
    for (const r of rows) {
      const k = String(r.at).slice(0, 7);
      (byMonth[k] = byMonth[k] || {})[r.currency] = ((byMonth[k] || {})[r.currency] || 0) + r.amount;
    }
    const months = Object.keys(byMonth).sort().reverse(),
      b = box.querySelector('#incBody');
    if (!b) return;
    b.innerHTML = months.length
      ? `<section class="card" style="padding:6px 14px"><table class="mini"><tr><th>Month</th><th>Paid to you</th></tr>${months.map(m => `<tr><td>${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}</td><td>${esc(incomeWords(byMonth[m]))}</td></tr>`).join('')}</table></section><button class="btn ghost" data-act="payIncomeCsv">${ic('book')} Save as a spreadsheet</button><p class="tiny muted">What Stripe has told Ember was paid to you in the last twelve months, with refunds taken off the month they were given back. Stripe's own fees and your payouts are in your Stripe dashboard, which is the record to give your accountant.</p>`
      : `<p class="empty">No payments have come in yet.</p>`;
  } catch (e) {
    const b = box.querySelector('#incBody');
    if (b)
      b.innerHTML = `<div class="banner">${ic('label')}<span>That could not be read just now. Check your connection and try again.</span></div>`;
  }
};
A.payIncomeCsv = () => {
  if (!INC) return;
  const name = id => (PAY.reqs.find(r => r.id === id) || {}).name || '',
    lines = [['Date', 'For', 'Amount', 'Currency']].concat(
      INC.map(r => [
        String(r.at).slice(0, 10),
        name(r.request_id),
        (r.amount / 100).toFixed(2),
        String(r.currency).toUpperCase(),
      ]),
    );
  saveFile('ember-income.csv', csv(lines), 'text/csv');
  toast('Saved as ember-income.csv.');
};

/* ---------- everything a coach has made, to keep or to take elsewhere ---------- */
A.coExport = () =>
  openSheet(
    `${sh('Export your work')}<div class="sheet-b"><p class="small">Your client list, your programmes, your forms, your saved replies and your rules are yours. Save them whenever you like.</p><button class="btn ghost" data-act="coExportGo" data-what="clients">${ic('users')} Client list, as a spreadsheet</button><button class="btn ghost" data-act="coExportGo" data-what="work">${ic('book')} Programmes, forms, replies and rules</button><p class="tiny muted">The client list holds names, tags, goals and your own notes, with the figures each client shares with you as they stand today. Treat the file as you would any record about a person's health. What a client logs in their own diary is theirs: they can export it themselves under Settings, Privacy and data.</p></div>`,
  );
A.coExportGo = async ({ what }) => {
  if (what === 'clients') {
    const cs = clientList().filter(c => c.kind !== 'me' && c.kind !== 'sample'),
      lines = [
        [
          'Name',
          'Kind',
          'Tags',
          'Goal',
          'Programme',
          'Sessions in 7 days',
          'Food logged in 7 days',
          'Weight kg',
          'Last active',
          'Archived',
          'Notes',
        ],
      ].concat(
        cs.map(c => [
          c.name,
          c.kind === 'live' ? 'Own Ember account' : 'Tracked by you',
          coTagsOf(c).join('; '),
          c.goal || '',
          c.st.progN || '',
          c.st.plan7 ? c.st.sess7 + ' of ' + c.st.plan7 : '',
          c.st.logged7 ?? '',
          c.st.kg ?? '',
          c.st.upd || '',
          coArchived(c) ? 'yes' : '',
          (c.notes || []).map(n => n.d + ': ' + n.t).join(' | '),
        ]),
      );
    if (!cs.length) return toast('There are no clients to export yet.');
    saveFile('ember-clients.csv', csv(lines), 'text/csv');
    return toast('Saved as ember-clients.csv.');
  }
  await formsLoad();
  saveFile(
    'ember-coach-work.json',
    JSON.stringify(
      {
        exported: new Date().toISOString(),
        programmes: Object.values(S.progs),
        forms: FORMS || [],
        savedReplies: CO.snips || [],
        rules: auRules(),
        vault: (CO.vault && CO.vault.list) || [],
        agreement: CO.agreeText || '',
        tone: CO.tone || '',
      },
      null,
      2,
    ),
    'application/json',
  );
  toast('Saved as ember-coach-work.json.');
};

/* ---------- a client recommends their coach: a link to the coach's page that says who sent it ---------- */
A.coRecommend = () => {
  if (!P.coachPage) return;
  const by = (P.coachName || (CG.coach && CG.coach.client_name) || '').split(' ')[0];
  copyText(
    cgPageLink(P.coachPage) + (by ? '&by=' + encodeURIComponent(by) : ''),
    'Link copied. Send it to your friend.',
  );
};

/* ---------- the fortnight ahead, across every client: calls, check-ins due, phases ending, leads to get back to ---------- */
/* What is coming up for the coach, day by day: the dashboard's Today and fortnight (13 days on from today), and
   the calendar link (calfeed). Each carries `k`, its kind on the calendar link, and `n`, the person's name. */
function coAgenda(days = 13) {
  const out = [],
    tk = today(),
    end = addDays(tk, days);
  // calls booked into the times the coach put up
  if (coachingOn() && Store.durable) {
    if (!SL.list) slotsLoad();
    for (const x of SL.list || []) {
      const w = slotWhen(x.starts_at),
        c = x.link_id && clientList().find(k => k.link === x.link_id);
      if (c && w.d >= tk && w.d <= end)
        out.push({
          d: w.d,
          tm: w.tm,
          icon: 'clock',
          t: (x.label || 'Call') + ' with ' + c.name.split(' ')[0],
          s: 'Booked by them, ' + x.mins + ' min',
          id: c.id,
          tab: 'cal',
          k: 'slot',
          n: c.name,
        });
    }
  }
  for (const c of clientList()) {
    if (c.kind === 'me' || coArchived(c)) continue;
    const rec = coMeta(c.id),
      resp = c.resp || {};
    for (const e of rec.calls || [])
      if (e.d >= tk && e.d <= end) {
        const r = resp['ev' + e.id];
        if (!r || r.yes)
          out.push({
            d: e.d,
            tm: e.tm || '',
            icon: 'clock',
            t: e.t + ' with ' + c.name.split(' ')[0],
            s: r ? 'In their calendar' : 'Offered, not answered yet',
            id: c.id,
            tab: 'cal',
            k: 'call',
            n: c.name,
            mins: e.min,
          });
      }
    const f = rec.ck;
    if (c.kind === 'live' && f && f.qs && f.qs.length && !c.paused) {
      // its day in each week it falls due, counting on from the last one that came in; one already late is in the queue
      const step = 7 * (f.every || 1),
        last = cdLastCk(c);
      let w = last ? addDays(last, step) : weekStart(tk);
      while (w < weekStart(tk)) w = addDays(w, step);
      for (; w <= end; w = addDays(w, step)) {
        const k = addDays(w, f.wd || 0);
        if (k >= tk && k <= end)
          out.push({
            d: k,
            tm: '',
            icon: 'edit',
            t: 'Check-in due from ' + c.name.split(' ')[0],
            s: f.title || 'Check-in',
            id: c.id,
            tab: 'ck',
            k: 'ck',
            n: c.name,
          });
      }
    }
    const p = cdPhase(c);
    if (p && p.to >= tk && p.to <= end)
      out.push({
        d: p.to,
        tm: '',
        icon: 'flag',
        t: c.name.split(' ')[0] + "'s phase ends",
        s: p.n,
        id: c.id,
        tab: 'prog',
        k: 'phase',
        n: c.name,
      });
  }
  // with Sales on, a follow-up or a day to come back is a lead's in Sales; the old list was carried over once
  if (slOn()) out.push(...slAgendaRows(tk, end));
  else
    for (const l of CO.leads || [])
      if (leadOpen(l) && l.follow && l.follow >= tk && l.follow <= end)
        out.push({
          d: l.follow,
          tm: '',
          icon: 'users',
          t: 'Get back to ' + l.n,
          s: 'Lead',
          lead: l.id,
          k: 'lead',
          n: l.n,
        });
  return out.sort((a, b) => (a.d + (a.tm || '99') < b.d + (b.tm || '99') ? -1 : 1));
}
function coAgendaCard() {
  const items = coAgenda();
  if (!items.length) return '';
  let last = '';
  return `<section class="card" id="coAgenda"><div class="between"><h2>The fortnight ahead</h2><span class="muted small">${items.length} thing${items.length === 1 ? '' : 's'}</span></div>${items
    .slice(0, 14)
    .map(x => {
      const head =
        x.d !== last
          ? `<div class="tiny muted" style="padding:8px 0 2px;font-weight:700">${x.d === today() ? 'Today' : longDate(x.d)}</div>`
          : '';
      last = x.d;
      return `${head}<button class="crow" ${x.lead ? (x.sl ? `data-act="slOpen" data-lead="${x.lead}"` : `data-act="leadEdit" data-id="${x.lead}"`) : `data-act="coClientAt" data-id="${x.id}" data-t="${x.tab}"`}><span class="av sm">${ic(x.icon)}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(x.t)}</b><span class="small muted ell" style="display:block">${esc([x.tm, x.s].filter(Boolean).join(' · '))}</span></span></button>`;
    })
    .join('')}</section>`;
}

/* ---------- times for a call: the coach puts them up, a client books one ----------
   The coach's own list (coach_slots). A client never reads it: their app asks for the open times of their own
   coach and the ones they hold. Booking is one statement on the server, so a time cannot be taken twice. */
const SL = { list: null, busy: false, again: false };
const slotWhen = iso => {
  const d = new Date(iso);
  return { d: dkey(d), tm: pad(d.getHours()) + ':' + pad(d.getMinutes()) };
};
const slotWords = x => {
  const w = slotWhen(x.starts_at);
  return shortDate(w.d) + ' at ' + w.tm;
};
async function slotsLoad() {
  if (!Store.durable) return;
  // asked again while a load is under way (a time put up just after the sheet opened): load once more after it
  if (SL.busy) return void (SL.again = true);
  SL.busy = true;
  try {
    SL.list = await (await cgApi()).slots();
  } catch (e) {
    SL.list = SL.list || [];
  }
  SL.busy = false;
  if (SL.again) {
    SL.again = false;
    return slotsLoad();
  }
  if ($('#slBody')) {
    // the list arrives after the sheet opens: what the coach has already typed in the form stays, and so does
    // the box they are typing in, or the rest of the word would go nowhere
    const ids = ['slD', 'slT', 'slM', 'slW', 'slL'],
      on = document.activeElement && ids.includes(document.activeElement.id) ? document.activeElement : null,
      sel = on && on.id === 'slL' ? [on.selectionStart, on.selectionEnd] : null,
      was = ids.map(id => ($('#' + id) ? $('#' + id).value : null));
    $('#slBody').innerHTML = coSlotsHtml();
    ids.forEach((id, i) => {
      if (was[i] !== null && $('#' + id)) $('#' + id).value = was[i];
    });
    if (on) {
      $('#' + on.id).focus({ preventScroll: true });
      if (sel) $('#slL').setSelectionRange(...sel);
    }
  }
  if (isCoach() && !sheets.length) drawSoon();
  else if (isCoach() && $('#slBody')) render(); // the fortnight ahead, behind the sheet, shows a booking
}
function coSlotsHtml() {
  const list = (SL.list || []).filter(x => Date.parse(x.starts_at) > Date.now() - 36e5),
    who = id => (clientList().find(c => c.link === id) || {}).name;
  let last = '';
  return `<div class="card stack"><b>Put up a time</b><div class="grid2"><label class="f">Day<input class="inp" type="date" id="slD" min="${today()}" value="${addDays(today(), 1)}"></label><label class="f">Time<input class="inp" type="time" id="slT" value="18:00"></label></div>
      <div class="grid2"><label class="f">Length<select class="inp" id="slM">${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${m === 30 ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></label><label class="f">Each week for<select class="inp" id="slW">${[1, 2, 4, 8, 12].map(n => `<option value="${n}">${n === 1 ? 'Just this once' : n + ' weeks'}</option>`).join('')}</select></label></div>
      <label class="f">What it is, optional<input class="inp" id="slL" maxlength="40" placeholder="Check-in call" autocomplete="off"></label><button class="btn" data-act="slotAdd">Put it up</button></div>
    ${
      SL.list === null
        ? `<div class="busy"><div class="spinner"></div>Loading your times</div>`
        : list.length
          ? `<div class="card" style="padding:4px 14px" id="slList">${list
              .map(x => {
                const w = slotWhen(x.starts_at),
                  head =
                    w.d !== last
                      ? `<div class="tiny muted" style="padding:10px 0 2px;font-weight:700">${longDate(w.d)}</div>`
                      : '';
                last = w.d;
                return `${head}<div class="between small" style="padding:8px 0;border-top:1px solid var(--line)"><span><b class="tn">${w.tm}</b> · ${x.mins} min${x.label ? ' · ' + esc(x.label) : ''}</span><span class="row" style="gap:8px">${x.link_id ? `${callBtn('client', x.id, x.starts_at, x.mins, 'Start the call')}<span class="pill good">${esc(who(x.link_id) || 'Booked')}</span>` : `<span class="pill">Open</span>`}<button class="icon-btn" data-act="slotDel" data-id="${x.id}" aria-label="Take this time down">${ic('x')}</button></span></div>`;
              })
              .join('')}</div>`
          : `<p class="empty">No times up yet. Put some up and your clients can book a call from their Coach space.</p>`
    }
    ${list.some(x => x.link_id) ? `<button class="btn ghost" data-act="slotsIcs">${ic('cal')} Save booked calls to your calendar</button>` : ''}
    <p class="tiny muted">Times are shown in each person's own time zone. Your clients see only the times that are still open and the ones they hold themselves, never who else has booked. Taking down a booked time removes it for the client too, so tell them first.</p>`;
}
A.coSlots = () => {
  if (!coachingOn() || !Store.durable) return toast('Booking works between real accounts, signed in.');
  openSheet(`${sh('Times you are free for calls')}<div class="sheet-b" id="slBody">${coSlotsHtml()}</div>`, true);
  slotsLoad();
};
A.slotAdd = async () => {
  const d = $('#slD').value,
    t = $('#slT').value,
    mins = +$('#slM').value || 30,
    weeks = +$('#slW').value || 1,
    label = ($('#slL').value || '').trim().slice(0, 40);
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || !/^\d\d:\d\d$/.test(t)) return toast('Pick a day and a time.');
  const rows = [];
  for (let i = 0; i < weeks; i++) {
    const at = new Date(addDays(d, 7 * i) + 'T' + t + ':00');
    if (at.getTime() > Date.now() && at.getTime() < Date.now() + 91 * 864e5)
      rows.push({ starts_at: at.toISOString(), mins, label });
  }
  if (!rows.length) return toast('That time has passed, or is more than three months away.');
  try {
    await (await cgApi()).slotAdd(rows);
  } catch (e) {
    return toast(cgWhy(e));
  }
  toast(rows.length === 1 ? 'It is up. Your clients can book it.' : rows.length + ' times are up.', 'good');
  SL.list = null;
  slotsLoad();
};
A.slotDel = async ({ id }) => {
  const x = (SL.list || []).find(s => s.id === id);
  if (!x) return;
  try {
    await (await cgApi()).slotDel(id);
  } catch (e) {
    return toast(cgWhy(e));
  }
  SL.list = SL.list.filter(s => s.id !== id);
  $('#slBody').innerHTML = coSlotsHtml();
  toast(x.link_id ? 'Taken down. It is gone from their Coach space too.' : 'Taken down.');
};
/* the booked calls as a calendar file, for the coach's own calendar: a file to open, not a feed that updates */
A.slotsIcs = () => {
  const booked = (SL.list || []).filter(x => x.link_id && Date.parse(x.starts_at) > Date.now());
  if (!booked.length) return toast('No calls are booked yet.');
  const stamp = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''),
    who = id => (clientList().find(c => c.link === id) || {}).name || 'a client',
    text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ember//Calls//EN']
      .concat(
        booked.flatMap(x => [
          'BEGIN:VEVENT',
          'UID:' + x.id + '@ember',
          'DTSTAMP:' + stamp(Date.now()),
          'DTSTART:' + stamp(x.starts_at),
          'DTEND:' + stamp(Date.parse(x.starts_at) + x.mins * 60000),
          'SUMMARY:' + ((x.label || 'Call') + ' with ' + who(x.link_id)).replace(/[\\;,]/g, ' '),
          'END:VEVENT',
        ]),
        ['END:VCALENDAR'],
      )
      .join('\r\n'),
    a = document.createElement('a');
  a.href = URL.createObjectURL(new File([text], 'ember-calls.ics', { type: 'text/calendar' }));
  a.download = 'ember-calls.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(
    booked.length +
      (booked.length === 1 ? ' call' : ' calls') +
      ' saved as ember-calls.ics. Open it to add them to your calendar.',
  );
};
/* on a client's calendar section: the calls they have booked */
function slotsOfClient(c) {
  if (!c.link || !Store.durable) return '';
  if (!SL.list) slotsLoad();
  const mine = (SL.list || []).filter(
    x => x.link_id === c.link && Date.parse(x.starts_at) + (x.mins || 0) * 6e4 > Date.now(),
  );
  return `<div id="slClient">${mine.map(x => `<div class="between small"><span>${esc(x.label || 'Call')}, ${slotWords(x)}, ${x.mins} min</span><span class="row" style="gap:8px">${callBtn('client', x.id, x.starts_at, x.mins, 'Start')}<span class="pill good">Booked by them</span></span></div>`).join('')}<button class="link small" data-act="coSlots" style="align-self:flex-start">Times you are free for calls</button></div>`;
}

/* the client: book one of the coach's open times, from the Coach space */
async function cgSlotsLoad() {
  if (CG.slotsBusy || !coached() || !Store.durable) return;
  CG.slotsBusy = true;
  try {
    CG.slots = (await (await cgApi()).slotsFor(CG.coach.id)) || [];
  } catch (e) {
    CG.slots = CG.slots || [];
  }
  CG.slotsBusy = false;
  CG.slotsAt = Date.now();
  coachSpaceRedraw();
  if (navNew() && (S.tab === 'hub' || (S.tab === 'today' && !sheets.length && (CG.slots || []).some(x => x.mine))))
    render();
}
function cgSlotsBlock() {
  if (!coached() || !Store.durable) return '';
  if (!CG.slots || Date.now() - (CG.slotsAt || 0) > 60000) cgSlotsLoad();
  const all = (CG.slots || []).filter(x => Date.parse(x.starts_at) + (x.mine ? (x.mins || 0) * 6e4 : 0) > Date.now()),
    mine = all.filter(x => x.mine),
    open = all.filter(x => !x.mine);
  if (!all.length) return '';
  const days = [...new Set(open.map(x => slotWhen(x.starts_at).d))].slice(0, CG.slotsAll ? 30 : 4);
  return `<div class="grp">A call with ${esc(CG.coach.coach_name)}</div><section class="card stack" id="cgSlots">${mine
    .map(
      x =>
        `<div class="stack" style="gap:8px"><span><b>${slotWords(x)}</b><small class="muted" style="display:block">${esc(x.label || 'Call')}, ${x.mins} minutes. It is in your calendar.</small></span><span class="row" style="gap:8px;flex-wrap:wrap">${callBtn('client', x.id, x.starts_at, x.mins, 'Join the call')}${Date.parse(x.starts_at) > Date.now() ? `<button class="btn sm ghost" data-act="slotCancel" data-id="${x.id}">Cancel</button>` : ''}</span></div>`,
    )
    .join('')}${
    open.length
      ? `${mine.length ? '<div class="cg-rule"></div>' : ''}<div class="small muted">${mine.length ? 'Other times that are open' : 'Pick a time that suits you'}</div>${days
          .map(
            d =>
              `<div><div class="tiny muted" style="font-weight:700;margin-bottom:6px">${longDate(d)}</div><div class="chips">${open
                .filter(x => slotWhen(x.starts_at).d === d)
                .map(
                  x =>
                    `<button class="chip-b" data-act="slotBook" data-id="${x.id}">${slotWhen(x.starts_at).tm}<small class="muted"> ${x.mins} min</small></button>`,
                )
                .join('')}</div></div>`,
          )
          .join(
            '',
          )}${!CG.slotsAll && new Set(open.map(x => slotWhen(x.starts_at).d)).size > 4 ? `<button class="link small" data-act="slotsMore" style="align-self:flex-start">More days</button>` : ''}`
      : ''
  }<p class="tiny muted">Times are in your own time zone.</p></section>`;
}
A.slotsMore = () => {
  CG.slotsAll = true;
  coachSpaceRedraw();
};
A.slotBook = async ({ id }) => {
  const x = (CG.slots || []).find(s => s.id === id);
  if (!x) return;
  let ok = false;
  try {
    ok = await (await cgApi()).slotBook(id, CG.coach.id);
  } catch (e) {
    return toast(
      /too_many/.test(String(e && e.message)) ? 'You hold four times already. Cancel one to book another.' : cgWhy(e),
    );
  }
  if (!ok) {
    toast('That time has just been taken. Pick another.');
    return cgSlotsLoad();
  }
  x.mine = true;
  const w = slotWhen(x.starts_at),
    pl = plan();
  pl.ev = pl.ev
    .filter(e => e.id !== 'sl' + id)
    .concat([
      {
        id: 'sl' + id,
        k: 'appt',
        t: (x.label || 'Call') + ' with ' + CG.coach.coach_name,
        tm: w.tm,
        min: x.mins,
        wd: null,
        d: w.d,
      },
    ]);
  saveProfile();
  coachSpaceRedraw();
  toast('Booked for ' + slotWords(x) + '. It is in your calendar.', 'good');
  cgSendMsg(CG.coach.id, 'Booked a call: ' + longDate(w.d) + ' at ' + w.tm + '.').catch(() => {});
};
A.slotCancel = async ({ id }) => {
  const x = (CG.slots || []).find(s => s.id === id);
  if (!x) return;
  try {
    await (await cgApi()).slotFree(id);
  } catch (e) {
    return toast(cgWhy(e));
  }
  x.mine = false;
  const w = slotWhen(x.starts_at),
    pl = plan();
  pl.ev = pl.ev.filter(e => e.id !== 'sl' + id);
  saveProfile();
  coachSpaceRedraw();
  toast('Cancelled. The time is open again.');
  cgSendMsg(CG.coach.id, 'Cancelled the call on ' + longDate(w.d) + ' at ' + w.tm + '.').catch(() => {});
};
