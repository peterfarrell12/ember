/* ================= the client's end of a check-in: it fills itself, and the reply is a page =================
   Cillian's feedback of 8 December 2026 ("Check-ins that fill themselves in") and Peter's word the same day to go
   with it. With an account only: the device-only tests keep the older sheet and the reply card.

   The weekly check-in is three steps: Your week (the week's own averages pulled in from the diary, then the coach's
   questions), Photos, Measurements. The averages at the top are the person's own figures, shown to them; what
   reaches the coach is unchanged: the answers, and the figures from the areas the person shares (ckFigures). A
   photo is still shared one at a time, by choice, and a weight or measurement typed in the last step is kept in the
   person's own record, which the coach sees only where Weight is shared.

   The reply is a Feedback page: the coach's words (each note under the answers it is about), the changes for the
   week as lines the coach's app made by rules, and the person's own week beside it.

   A quick change from the coach to calories, protein or steps applies straight away (Peter's decision, 8 December
   2026) and is said on Today until the person has seen it. "Ask me first" under Your coach turns that off, and a
   change to calories or protein then arrives as an offer, as it always did. The sentences here are the owner's to
   change. */

/* ---------- a quick change from the coach ---------- */
/* targets marked as a quick change are taken at once; true when they were. The first "from" is kept until the
   person has seen the note, so two changes in a row read as one. */
function planQuick(o) {
  if (!o || !o.now || P.tgAsk || !(o.k >= 800 && o.k <= 7000)) return false;
  const was = { k: P.t.k || 0, p: P.t.p || 0 },
    open = P.planUpd && !P.planUpd.ok ? P.planUpd.chg || {} : {};
  tgTake(o);
  P.planUpd = { v: o.v, d: today(), chg: changeAdd(changeAdd(open, 'k', was.k, P.t.k || 0), 'p', was.p, P.t.p || 0) };
  if (P.offer) delete P.offer.t; // an older offer of targets is behind this now
  P.offerResp = { ...(P.offerResp || {}), t: { v: o.v, yes: true, d: today(), now: 1 } };
  return true;
}
/* a steps goal the coach changed: steps were never an offer, so this only adds the line on Today */
function planSteps(was, now, v) {
  if (!guided() || was === now || !now) return;
  const open = P.planUpd && !P.planUpd.ok ? P.planUpd.chg || {} : {};
  P.planUpd = { v, d: today(), chg: changeAdd(open, 'st', was, now) };
}
const planUpdLines = () => (P.planUpd && !P.planUpd.ok ? changeLines(P.planUpd.chg || {}, { k: P.t.k, p: P.t.p }) : []);
/* the row in the coach's box on Today: what changed, in the same words the Feedback page uses */
// eslint-disable-next-line no-unused-vars -- drawn in the coach's box on Today (03b-home.js)
function planUpdRow() {
  if (!hasCoach() || S.date !== today()) return '';
  const lines = planUpdLines();
  if (!lines.length) return '';
  return `<section class="card stack plu" id="planUpd"><div><div class="tiny muted">From your coach, ${esc(CG.coach.coach_name)}</div><h2>Your plan has been updated</h2></div>${lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}<div class="two"><button class="btn sm ember" data-act="planUpdOk">Got it</button><button class="btn sm ghost" data-act="myCoach">Ask me first</button></div></section>`;
}
A.planUpdOk = () => {
  if (P.planUpd) P.planUpd.ok = 1;
  saveProfile();
  render();
};
/* the switch under Your coach: straight away (as it comes), or asked first */
const tgAskRow = () =>
  `<button class="chk" data-act="tgAskFlip" id="tgAsk" aria-pressed="${P.tgAsk ? 'true' : 'false'}"><span class="tb">${P.tgAsk ? ic('check') : ''}</span><span><b>Ask me before my targets change</b><small class="muted" style="display:block;font-weight:400">${P.tgAsk ? 'A change to calories or protein waits on Today until you accept it.' : 'Off: when your coach changes your calories, protein or steps, your app updates straight away and tells you.'}</small></span></button>`;
A.tgAskFlip = () => {
  P.tgAsk = P.tgAsk ? 0 : 1;
  saveProfile();
  const b = $('#tgAsk');
  if (b) b.outerHTML = tgAskRow();
  if (S.tab === 'settings') stOk('stTgAsk');
};

/* ---------- the weekly check-in, in three steps ---------- */
const CK3 = { at: 0, steps: [] };
const CK3_NAMES = ['Your week', 'Photos', 'Measurements'];
/* which step a question of the coach's own form belongs to: a photo to Photos, a measurement to Measurements */
const ck3Of = q => (q.k === 'photo' ? 1 : q.k === 'meas' ? 2 : 0);
/* the person's own last seven days, for the top of the form */
function ck3Pulled() {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 7)),
    pl = plan(),
    sess = TR.sess.filter(s => s.d >= days[0] && s.d <= days[6] && s.kind !== 'rehab').length,
    planned = pl.since ? days.filter(d => pl.days.includes(wdOf(d)) && d >= pl.since).length : 0;
  return pulledIn(
    days.map(d => P.hist[d] || {}),
    sess,
    planned,
  );
}
function ck3PullCard() {
  const x = ck3Pulled();
  // nothing in the diary for the week: no card of nothings
  if (x.kcal == null && x.steps == null && x.sleep == null && !x.sess && !x.plan) return '';
  const tile = (v, l) =>
    `<div class="ck3-t"><b>${v == null ? '<span class="muted">None</span>' : v}</b><span>${l}</span></div>`;
  return `<div class="card ck3-pull" id="ck3Pull"><div class="ck3-lab">Pulled in for you</div><div class="ck3-n">${tile(x.kcal == null ? null : fmt(x.kcal), 'kcal a day')}${tile(x.steps == null ? null : fmt(x.steps), 'steps a day')}${tile(x.sleep == null ? null : sleepTxt(x.sleep).replace(' ', 'h ').replace('hh', 'h') + 'm', 'sleep a night')}${tile(x.plan ? `${x.sess} of ${x.plan}` : String(x.sess), x.sess === 1 && !x.plan ? 'session' : 'sessions')}</div><p class="tiny muted">Your last seven days, from your own diary. ${esc(CG.coach.coach_name)} is sent the figures only from what you share with them.</p></div>`;
}
function ck3Open(d) {
  const qs = d.form.qs.map(qNorm),
    who = esc(CG.coach.coach_name),
    draft = fmDraftGet(d),
    ownPhoto = qs.some(q => q.k === 'photo'),
    ownMeas = qs.some(q => q.k === 'meas'),
    last = (P.meas || []).slice(-1)[0],
    lw = P.wts.length ? P.wts[P.wts.length - 1].kg : '',
    ph = k => (last && last.v[k] ? last.v[k] : '');
  CK3.at = 0;
  FST = null;
  openSheet(
    `${sh(d.form.title && !/^check-in$/i.test(d.form.title) ? d.form.title : 'Weekly check-in')}<div class="sheet-b ck3" id="ck3">
    ${draft ? `<div class="banner" id="fmPicked">${ic('edit')}<span>Picking up where you left off. <button class="link" data-act="fmRestart">Start again</button></span></div>` : ''}
    <ol class="ck3-rail" id="ck3Rail">${CK3_NAMES.map((n, i) => `<li><button data-act="ck3Go" data-n="${i}"><i>${i + 1}</i> ${n}</button></li>`).join('')}</ol>
    <div data-s="0">${ck3PullCard()}</div>
    ${formFields(d.form.qs, 'ckA', true)}
    <div data-s="1" hidden><p class="small muted">Front, side and back, in the same light and the same place each time. Skip this step on a week you take none.</p>${ownPhoto ? '' : `<div class="fq-ph" id="ck3Ph" data-photo="1">${fmPhotoRow('ck3Ph')}</div>`}</div>
    <div data-s="2" hidden><p class="small muted">Today's. Fill in what you take and leave the rest.${CG.coach.share.weight ? ` ${who} sees these because you share weight with them.` : ` They stay with you: you do not share weight with ${who}.`}</p>
      <div class="grid2"><label class="f">Weight in kg<input class="inp" id="ck3Kg" inputmode="decimal" placeholder="${lw}"></label>${
        ownMeas
          ? ''
          : PG_SITES.slice(0, 3)
              .map(
                m =>
                  `<label class="f">${m} in cm<input class="inp" id="ck3M${m}" inputmode="decimal" placeholder="${ph(m)}"></label>`,
              )
              .join('')
      }</div></div>
    <p class="tiny muted" data-s="0">Only figures from what you share with ${who} are sent with your answers. You can send it again until they reply.</p></div>
    <div class="sheet-f ck3-f"><button class="btn ghost" data-act="ck3Back" id="fmBack" style="width:auto">${ic('chev-l')} Back</button><button class="btn ghost" data-act="fmLater" id="fmLater">Finish later</button><button class="btn ember" data-act="ck3Next" id="ckGo">Next: photos</button></div>`,
    true,
  );
  CK3.steps = qs.map(ck3Of);
  if (draft) fmFill(d.form.qs, 'ckA', draft.v);
  ck3Step(0);
}
function ck3Step(n) {
  CK3.at = n;
  const box = $('#ck3');
  if (!box) return;
  $$('[data-s]', box).forEach(el => (el.hidden = +el.dataset.s !== n));
  $$('.fq-st', box).forEach(el => (el.hidden = CK3.steps[+el.dataset.st] !== n));
  $$('#ck3Rail button').forEach((b, i) => {
    if (i === n) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
    b.classList.toggle('done', i < n);
  });
  $('#fmBack').disabled = !n;
  $('#ckGo').textContent = n === 0 ? 'Next: photos' : n === 1 ? 'Next: measurements' : 'Send to ' + CG.coach.coach_name;
  box.scrollTop = 0;
}
/* a needed question left empty on the step being left */
function ck3Missing(n) {
  if (!FILL) return '';
  const { answers } = formRead(FILL.form.qs, 'ckA'),
    i = FILL.form.qs.map(qNorm).findIndex((q, j) => CK3.steps[j] === n && q.r && !answers[j].skip && !answers[j].a);
  return i < 0 ? '' : qNorm(FILL.form.qs[i]).t;
}
A.ck3Go = ({ n }) => {
  n = +n;
  if (n > CK3.at) {
    const miss = ck3Missing(CK3.at);
    if (miss) return toast('Please answer: ' + miss);
  }
  if (FILL) fmDraftPut(FILL, 0);
  ck3Step(n);
};
A.ck3Back = () => CK3.at && ck3Step(CK3.at - 1);
A.ck3Next = async () => {
  const miss = ck3Missing(CK3.at);
  if (miss) return toast('Please answer: ' + miss);
  if (CK3.at < 2) return A.ck3Go({ n: CK3.at + 1 });
  // the last step: today's weight and measurements go into the person's own record, then the check-in is sent
  const kg = r1(num(($('#ck3Kg') || {}).value)),
    vals = Object.fromEntries(PG_SITES.map(m => [m, r1(num(($('#ck3M' + m) || {}).value))]));
  if (kg && (kg < 25 || kg > 400)) return toast('Enter a weight in kilograms.');
  const any = kg || Object.values(vals).some(x => x > 0);
  if (any) {
    bodyPut(kg, vals);
    saveProfile();
    lastPub = 0;
    publishStatus();
  }
  await A.cgCheckinSend();
  if (kg && !$('#ck3')) commitDay(await loadDay(today()));
};

/* ---------- the reply, as a page ---------- */
const ckFbDate = k => {
  const d = k.week && k.week > '1971' ? k.created_at || k.week : k.created_at;
  return d ? niceDate(dkey(new Date(d))) : '';
};
/* the newest reply not read yet, or null */
function ckFbNew() {
  if (!hasCoach()) return null;
  const last = (CG.cks || []).find(k => k.feedback);
  return last && last.feedback_at > (P.ckSeen || '') ? last : null;
}
/* the person's own week beside a reply: calories a day against target, and weight as a 7-day average */
function ckFbWeek(k) {
  const end = addDays(k.created_at ? dkey(new Date(k.created_at)) : today(), -1),
    days = Array.from({ length: 7 }, (_, i) => addDays(end, i - 6)),
    kc = days.map(d => (P.hist[d] && P.hist[d].n ? P.hist[d].k || 0 : 0)),
    wdays = Array.from({ length: 56 }, (_, i) => addDays(today(), i - 55)),
    wv = rollAvg(P.wts, wdays, addDays),
    got = wv.filter(v => v != null);
  if (!kc.some(Boolean) && got.length < 2) return '';
  return `<section class="card stack fb-wk" id="fbWeek"><div class="ck3-lab">Your week at a glance</div>${
    kc.some(Boolean)
      ? `<div class="fb-r"><span class="small muted">Calories</span>${chBars(
          kc.map((v, i) => ({
            v,
            tone: P.t.k && rvCell('k', v, P.t.k) === 'off' ? 'gold' : '',
            tip: `${WD[wdOf(days[i])]} ${v ? fmt(v) + ' kcal' : 'nothing logged'}`,
          })),
          { h: 64, guide: P.t.k || 0 },
        )}</div>`
      : ''
  }${
    got.length > 1
      ? `<div class="fb-r"><span class="small muted">Weight</span>${chLine(wv, { h: 64, tone: 'good', say: `Your weight as a 7-day average over eight weeks, from ${got[0]} to ${got[got.length - 1]} kg` })}</div>`
      : ''
  }<p class="tiny muted">${kc.some(Boolean) ? `The seven days before your check-in${P.t.k ? ', against your target of ' + fmt(P.t.k) + ' kcal' : ''}. ` : ''}${got.length > 1 ? 'Weight is your 7-day average over eight weeks.' : ''}</p></section>`;
}
/* a feedback video recorded in Ember plays at the top, where that is built (08vx-media.js) */
// eslint-disable-next-line no-undef -- declared by that file where it exists
const ckFbVideo = k => (typeof vfFor === 'function' ? vfFor(k.id) : '');
function ckFbHtml(k) {
  const who = esc(CG.coach.coach_name),
    text = String(k.feedback || ''),
    sp = ckSplitReply(text.replace(REC_LINE, '')),
    asked = P.offer && P.offer.t;
  return `<div class="sheet-b stack fbp" id="fbPage">
    <div id="fbVideo">${ckFbVideo(k)}</div>
    <div class="between"><b>From ${who}</b><span class="small muted">${k.feedback_at ? 'Sent ' + inDate(dkey(new Date(k.feedback_at))) : ''}</span></div>
    <section class="card stack" id="fbWords">${fbCard(text, k.answers, k.id, undefined, true)}</section>
    ${
      sp.changes.length
        ? `<section class="card stack fb-chg" id="fbChg"><div class="ck3-lab">Changes for this week</div>${sp.changes.map(l => `<p class="small">${esc(l)}</p>`).join('')}<p class="small fb-ok">${asked ? `${ic('clock')} Waiting on Today for you to accept` : `${ic('check')} Your plan has been updated`}</p></section>`
        : ''
    }
    ${ckFbWeek(k)}
    <button class="btn ghost" data-act="chat">${ic('chat')} Reply to ${who}</button></div>`;
}
A.ckFb = async ({ id } = {}) => {
  if (!hasCoach()) return;
  let list = CG.cks || [],
    k = id ? list.find(x => x.id === id) : list.find(x => x.feedback);
  if (!k && coachingOn())
    try {
      list = await (await cgApi()).checkins(CG.coach.id, 12);
      k = id ? list.find(x => x.id === id) : list.find(x => x.feedback);
    } catch (e) {}
  if (!k || !k.feedback) return toast('There is no reply to read yet.');
  openSheet(
    `<div class="sheet-h fb-h"><div><div class="tiny muted">${esc(k.kind === 'checkin' ? 'Check-in' : ckLabel(k).replace(/,.*/, ''))}${ckFbDate(k) ? ', ' + esc(ckFbDate(k)) : ''}</div><h3>Feedback</h3></div><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>${ckFbHtml(k)}`,
    true,
  );
  // opened is read: the card on Today is put away
  if (k.feedback_at > (P.ckSeen || '')) {
    P.ckSeen = new Date().toISOString();
    saveProfile();
    sheets[sheets.length - 1]._onClose = () => render();
  }
};
/* the card on Today: short, and it opens the page */
// eslint-disable-next-line no-unused-vars -- drawn by cgCheckinCard (08m-forms.js)
function ckFbCard(last) {
  const who = esc(CG.coach.coach_name),
    sp = ckSplitReply(String(last.feedback || '').replace(REC_LINE, ''));
  return `<section class="card stack fbc" id="fbReady" style="border-color:var(--ember)"><div class="between"><div><div class="tiny muted">From your coach, ${who}</div><h2>Feedback on your ${last.kind === 'consult' ? 'consultation' : 'check-in'}</h2></div><span class="pill bad">Ready</span></div>${sp.overall ? `<p class="small">${esc(cutWords(sp.overall, 160))}</p>` : ''}${sp.changes.length ? `<p class="small muted">${sp.changes.length === 1 ? 'One change' : sp.changes.length + ' changes'} for this week.</p>` : ''}<div class="two"><button class="btn sm ember" data-act="ckFb" data-id="${esc(last.id)}">Open feedback</button><button class="btn sm ghost" data-act="cgCkRead">Got it</button></div></section>`;
}
