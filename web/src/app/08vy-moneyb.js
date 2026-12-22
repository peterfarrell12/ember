/* Money, wave B (Doctor Strange's feature set, 16 December 2026).
   B1, the client's side: "Your coaching". A coach switches it on for one client at a time from the term card in
   Billing (off until they do, decision 5); the client then has a Your coaching row in Your plan (Hub and the Coach
   space) with when they started and when it runs to. It travels as the part `term` of coach_assign, cut on the
   coach's side by termForClient (terms.js) to dates and, only if the coach also ticks it, the fee. Never what was
   paid, what is owed, a note or why anyone left. Inside the phone apps the client sees dates only. An older app
   ignores the part. A sample client's switch stays on this device. */

/* ---------- the coach's side ---------- */
const trmShowOf = c => (CO.clients[c.id] && CO.clients[c.id].trmShow) || null;
/** the switch on the term card, for a client with their own account or a sample */
function trmShowHtml(c) {
  if (!c || !(cgLinked(c) || c.kind === 'sample')) return '';
  const s = trmShowOf(c) || {},
    first = esc(c.name.split(' ')[0]),
    on = !!s.on;
  return `<div class="trm-show" id="trmShow"><div class="between"><span class="small"><b>Show ${first} in their app</b><span class="tiny muted" style="display:block">${on ? 'They see when they started and when it runs to' + (s.fee ? ', and the fee' : '') + '. Never what is owed or paid.' : 'Off. They see nothing of their term until you switch it on.'}</span></span>${stSwitch('trmShow', on, 'Show ' + c.name.split(' ')[0] + ' their term', `data-c="${esc(c.id)}" data-k="on"`)}</div>${on && trmCash() ? `<div class="between"><span class="small">Include the fee <span class="tiny muted">(only on the web)</span></span>${stSwitch('trmShow', !!s.fee, 'Include the fee', `data-c="${esc(c.id)}" data-k="fee"`)}</div>` : ''}${c.kind === 'sample' ? '<p class="tiny muted">A sample client: kept on this device, sent to nobody.</p>' : ''}</div>`;
}
A.trmShow = async ({ c: id, k }) => {
  const c = getClient(id);
  if (!c) return;
  const r = recOf(c.id),
    s = { ...(r.trmShow || {}) };
  s[k] = s[k] ? 0 : 1;
  if (!s.on) s.fee = 0;
  r.trmShow = s;
  saveCO();
  if (c.kind === 'live') await trmShareOne(c, true);
  trmRedraw();
  if (k === 'on') toast(s.on ? 'They now see their term in their app' : 'Their term is no longer shown to them');
};
/* send the part when what the client would see has changed since it was last sent */
async function trmShareOne(c, loud) {
  if (!c || c.kind !== 'live' || !c.uid || !TRN.at) return;
  const r = recOf(c.id),
    s = r.trmShow;
  if (!s) return; // never switched: nothing is sent, as an older app would have it
  const part = termForClient(termOf(c), s, CO.payHow || null),
    key = JSON.stringify(part);
  if (r.trmSent === key) return;
  const ok = loud ? await pushAssign(c.uid, 'term', part) : await cgAssignQuiet(c.uid, 'term', part);
  if (ok) {
    r.trmSent = key;
    saveCO();
  }
}
/* after the terms are read: anything shown to a client follows a change of dates or fee */
let trmShareBusy = false;
async function trmShareAll() {
  if (trmShareBusy || !coachingOn()) return;
  trmShareBusy = true;
  try {
    for (const c of clientList()) if (c.kind === 'live' && trmShowOf(c)) await trmShareOne(c, false);
  } finally {
    trmShareBusy = false;
  }
}
/* cgAssign without a toast when it fails: tried again at the next read */
async function cgAssignQuiet(uid, part, val) {
  const l = CG.clients.find(x => x.client_id === uid && x.status !== 'invited');
  if (!l) return false;
  try {
    await (await cgApi()).assign(l.id, part, val);
    return true;
  } catch (e) {
    return false;
  }
}

/* ---------- the client's side ---------- */
const myTerm = () => (P.co && P.co.term) || null;
/** a row of Your plan, or '' when the coach has not switched it on or there is no term */
function myTermRow(row) {
  const lines = termLines(myTerm(), today(), trmCash(), trmFmt);
  if (!lines.length) return '';
  const end = lines.find(l => l.k === 'Ends' || l.k === 'Ended' || l.k === 'Runs');
  return row(
    'Your coaching',
    `<b>Since ${esc(lines[0].v)}</b>${end ? ' · ' + esc(end.k === 'Runs' ? 'rolling' : end.k.toLowerCase() + ' ' + end.v) : ''}`,
    'data-act="myTerm" id="myTermRow"',
  );
}
A.myTerm = () => {
  const lines = termLines(myTerm(), today(), trmCash(), trmFmt),
    who = esc(CG.coach.coach_name || 'your coach');
  if (!lines.length) return;
  openSheet(
    `${sh('Your coaching')}<div class="sheet-b stack" id="myTermB"><div class="trm-g">${lines.map(l => `<div class="trm-r"><span class="muted">${esc(l.k)}</span><b>${esc(l.v)}</b></div>`).join('')}</div>${myPayHtml(who)}<p class="small muted">As ${who} set it. Anything about paying is between you and ${who}${trmCash() ? '' : '; amounts are not shown in the app'}.</p>${myRenewHtml(who)}<button class="btn ghost" data-act="chat">Message ${who}</button></div>`,
  );
};
/* B2, behind FEATURES.renewTalk: near the end the client can say they would like to carry on, or ask to talk.
   Each is one message about their coaching (ref k 'term'); no price, no payment, nothing agreed by a tap: the
   coach records the outcome. What was said is remembered for that end date, so it is not offered twice. */
function myRenewHtml(who) {
  const part = myTerm();
  if (!FEATURES.renewTalk || !renewAsk(part, today())) return '';
  const said = P.trmSaid && P.trmSaid.e === part.ends_on ? P.trmSaid.k : '';
  if (said)
    return `<p class="small" id="myRenew">You told ${who} ${said === 'carry' ? 'you would like to carry on' : 'you would like to talk'}. Nothing changes until ${who} sets it.</p>`;
  return `<div class="stack" id="myRenew"><p class="small">Your block ends ${esc(trmFmt(part.ends_on))}. What would you like to do?</p><div class="row" style="gap:var(--s2);flex-wrap:wrap">${RENEW_SAY.map(([k, l]) => `<button class="btn sm${k === 'carry' ? '' : ' ghost'}" data-act="myRenew" data-k="${k}">${esc(l)}</button>`).join('')}</div><p class="tiny muted">Either one sends ${who} a message. Nothing is agreed or paid by it.</p></div>`;
}
A.myRenew = async ({ k }, el) => {
  const part = myTerm(),
    say = RENEW_SAY.find(x => x[0] === k);
  if (!FEATURES.renewTalk || !say || !renewAsk(part, today())) return;
  if (el) el.disabled = true;
  // msgSend answers false when nothing went
  const ok = await msgSend(null, say[2], { k: 'term', id: 'term', d: part.ends_on });
  if (ok === false) {
    if (el) el.disabled = false;
    return;
  }
  P.trmSaid = { e: part.ends_on, k };
  saveProfile();
  const b = $('#myRenew');
  if (b) b.outerHTML = myRenewHtml(esc(CG.coach.coach_name || 'your coach'));
  toast(sentSay(msgSend.how, 'Sent to ' + (CG.coach.coach_name || 'your coach')));
};

/* B7: a pause moves the term. When a client takes a break the coach chooses what happens to the money, and nothing
   happens by itself: the fee pauses too (client_term_pause closes the term today as paused, so nothing more falls
   due and recurring income leaves them out, never counted as lost), or the fee carries on and a fixed term's end
   moves by the days away (client_term_put with the new end). Starting the fee again (client_term_resume) opens the
   next term from today with the same fee, offer and sale, moving a fixed term's end by the days paused if the
   coach ticks it. A fee paid in full is never paused. A sample client's changes stay on this device. */
const TPZ = { c: '', k: 'pause', n: '', move: true };
/** the button beside Change on an open term */
function trmPauseBtn(c, t) {
  return canPause(t, today())
    ? `<button class="btn sm ghost" data-act="trmPause" data-c="${esc(c.id)}" id="trmPauseB">Pause</button>`
    : '';
}
/** a line on the card when the client stopped sharing and the fee runs on */
function trmPauseLine(c, t) {
  if (!c.paused || !canPause(t, today())) return '';
  return `<p class="small" id="trmPauseLine">${esc(c.name.split(' ')[0])} has stopped sharing with you. If the coaching is on hold, you can pause the fee too, or keep it and move the end. <button class="link small" data-act="trmPause" data-c="${esc(c.id)}">Choose</button></p>`;
}
/** the card while the fee is paused: since when, and starting it again */
function trmPausedCard(c, t) {
  const d = today(),
    n = pauseDays(t, d),
    fixed = t.kind !== 'rolling' && !!t.ends_on,
    mark = c.kind === 'sample' ? '<span class="pill">Sample</span>' : '<span class="pill">Typed in</span>',
    endNow = fixed ? addDays(t.ends_on, TPZ.c === c.id && !TPZ.move ? 0 : n) : '';
  return `<section class="card stack" id="trmCard" data-tour="client.term"><div class="between"><h2>Term and fee</h2>${mark}</div>
    <div class="row" style="gap:var(--s2);flex-wrap:wrap"><span class="pill gold" id="trmPaused">Fee paused since ${esc(trmFmt(t.ended_on))}</span></div>
    <p class="small muted">Nothing falls due while it is paused, and they are not counted in your recurring income or as a client who left.${trmCash() && t.fee ? ' The fee was ' + esc(feeWords(t)) + '.' : ''}</p>
    ${fixed && n ? `<label class="row small" style="gap:var(--s2)"><input type="checkbox" id="trmMove" data-on="trmMoveTick" data-c="${esc(c.id)}" ${TPZ.c === c.id && !TPZ.move ? '' : 'checked'}> Move the end by the ${n} day${n === 1 ? '' : 's'} paused <span class="muted">(ends ${esc(trmFmt(endNow))})</span></label>` : ''}
    <div class="row" style="gap:var(--s2);flex-wrap:wrap"><button class="btn sm" data-act="trmResume" data-c="${esc(c.id)}" id="trmResumeB">Start the fee again</button></div>
    ${trmPaysHtml(c)}
    <p class="tiny muted">Only you see this${c.kind === 'sample' ? '. A sample client: kept on this device, sent to nobody' : ''}.</p></section>`;
}
const trmPausedOf = c => (trmCan(c) ? pausedTerm(termsOf(c)) : null);
I.trmMoveTick = el => {
  TPZ.c = el.dataset.c;
  TPZ.move = !!el.checked;
  trmRedraw();
};
A.trmPause = ({ c: id }) => {
  const c = getClient(id || CC),
    t = c && termOf(c);
  if (!canPause(t, today())) return;
  TPZ.c = c.id;
  TPZ.k = 'pause';
  TPZ.n = '';
  TPZ.move = true;
  openSheet(
    `${sh('A break for ' + c.name.split(' ')[0])}<div class="sheet-b" id="tpzB">${trmPauseSheet(c, t)}</div><div class="sheet-f"><button class="btn" data-act="trmPauseGo" id="tpzGo">Save</button></div>`,
  );
};
function trmPauseSheet(c, t) {
  const fixed = t.kind !== 'rolling',
    first = esc(c.name.split(' ')[0]),
    opt = (k, h, p) =>
      `<label class="row" style="gap:var(--s2);align-items:flex-start"><input type="radio" name="tpzK" value="${k}" data-on="tpzK" ${TPZ.k === k ? 'checked' : ''}><span><b>${h}</b><span class="tiny muted" style="display:block">${p}</span></span></label>`;
  return `${opt('pause', 'Pause the fee', `From today nothing more falls due for ${first}. When they are back, start it again${fixed ? ' and move the end by the days paused' : ''}.`)}
    ${fixed ? opt('move', 'Keep the fee, move the end', `The fee carries on as it is, and the term runs on by the days of the break.`) : ''}
    ${fixed && TPZ.k === 'move' ? `<label class="f">Days to move the end<input class="inp" type="number" inputmode="numeric" min="1" max="365" id="tpzN" value="${esc(TPZ.n)}" data-on="tpzN"></label><p class="tiny muted">Ends ${esc(trmFmt(addDays(t.ends_on, Math.max(0, Math.round(Number(TPZ.n)) || 0))))}.</p>` : ''}
    <p class="tiny muted">Nothing is sent to ${first}. ${typeof trmShowOf === 'function' && trmShowOf(c) && trmShowOf(c).on ? 'They see the new dates in their app.' : ''}</p>`;
}
I.tpzK = el => {
  TPZ.k = el.value;
  const c = getClient(TPZ.c);
  if (c) $('#tpzB').innerHTML = trmPauseSheet(c, termOf(c));
};
I.tpzN = el => {
  TPZ.n = el.value;
  const c = getClient(TPZ.c),
    p = $('#tpzB .tiny.muted');
  if (c && p)
    p.textContent = 'Ends ' + trmFmt(addDays(termOf(c).ends_on, Math.max(0, Math.round(Number(TPZ.n)) || 0))) + '.';
};
/* a sample client's terms change on this device only */
function trmSampleSet(c, r, words, shut = true) {
  if (!r || !r.ok) return toast('That did not go through. Try again.');
  trmSample(c).terms = r.terms;
  if (shut) closeSheet();
  toast(words + ' Kept on this device: a sample client is never sent anywhere.');
  trmRedraw();
}
A.trmPauseGo = async () => {
  const c = getClient(TPZ.c),
    t = c && termOf(c),
    go = $('#tpzGo');
  if (!t) return closeSheet();
  const d = today();
  if (TPZ.k === 'move') {
    const n = Math.round(Number(TPZ.n));
    if (!(n >= 1 && n <= 365)) return toast('How many days?');
    const ends_on = addDays(/** @type {string} */ (t.ends_on), n);
    if (c.kind === 'sample')
      return trmSampleSet(
        c,
        { ok: true, terms: trmSample(c).terms.map(x => (x.id === t.id ? { ...x, ends_on } : x)) },
        'End moved.',
      );
    if (go) go.disabled = true;
    try {
      await trmRpc('client_term_put', {
        p: {
          id: t.id,
          starts_on: t.starts_on,
          kind: t.kind,
          len: t.len,
          ends_on,
          fee: t.fee,
          currency: t.currency,
          every: t.every,
          note: t.note,
          name: t.name,
        },
      });
      await trmLoad(true);
      closeSheet();
      toast('The term now ends ' + trmFmt(ends_on));
      trmRedraw();
    } catch (e) {
      if (go) go.disabled = false;
      toast('That did not save. Check your connection and try again.');
    }
    return;
  }
  if (c.kind === 'sample') return trmSampleSet(c, termPause(trmSample(c).terms, t.id, d), 'Fee paused.');
  if (go) go.disabled = true;
  try {
    await trmRpc('client_term_pause', { p_id: t.id });
    await trmLoad(true);
    closeSheet();
    toast('Fee paused. Nothing more falls due until you start it again.');
    trmRedraw();
  } catch (e) {
    if (go) go.disabled = false;
    toast('That did not save. Check your connection and try again.');
  }
};
A.trmResume = async ({ c: id }, el) => {
  const c = getClient(id || CC),
    t = c && trmPausedOf(c);
  if (!t) return;
  const move = !(TPZ.c === c.id && !TPZ.move),
    d = today();
  if (c.kind === 'sample')
    return trmSampleSet(c, termResume(trmSample(c).terms, t.id, move, d), 'Fee started again.', false);
  if (el) el.disabled = true;
  try {
    await trmRpc('client_term_resume', { p_id: t.id, p_move: move });
    TPZ.c = '';
    await trmLoad(true);
    toast('Fee started again from today');
    trmRedraw();
  } catch (e) {
    if (el) el.disabled = false;
    toast(
      e && /ended/.test(e.message || '')
        ? 'That term’s end has passed. Set a new term instead.'
        : 'That did not go through. Check your connection and try again.',
    );
  }
};
