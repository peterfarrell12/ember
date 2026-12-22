/* ================= check-ins in three minutes, and the conversation around them =================
   - Review: a check-in opens on one screen with the answers, the client's week laid out in the order a coach
     reviews it, and the reply. The ones waiting are a queue: answer one and the next opens.
   - A comment on a particular thing (a meal, a session, a day): a message that says what it is about. It
     shows on that thing and in the conversation, on both sides.
   - Saved replies, a message written now and sent later, and "seen".
   - A daily pulse: three taps a day from the client, a line for the coach.
   The week shown to the coach is drawn from what the client shares and nothing else (cvData). */

/* ---------- comments on a thing ---------- */
const REF_WORD = {
  meal: '',
  sess: 'your session',
  wt: 'your weigh-in',
  photo: 'your photo',
  day: 'your day',
  ck: 'your check-in',
  hb: 'your habit',
  ex: 'an exercise',
  term: 'your coaching',
};
/* what a message is about, in words: "On Chicken wrap, Tue 1 Dec" */
function refWords(r, mine) {
  if (!r) return '';
  const what = r.n || (mine ? REF_WORD[r.k] : (REF_WORD[r.k] || '').replace('your', 'their')) || 'this';
  return 'On ' + what + (r.d ? ', ' + shortDate(r.d) : '');
}
/* the line above a message that is about something: a button that opens that thing, where it can be opened */
const REF_GO = ['meal', 'day', 'sess', 'wt', 'hb', 'ex', 'term'];
const refChip = (r, mine) =>
  (r.d || r.k === 'hb' || r.k === 'ex') && REF_GO.includes(r.k) && !(r.k === 'term' && mine)
    ? `<button class="bub-ref go" data-act="chRefGo" data-k="${esc(r.k)}" data-d="${esc(r.d)}" data-id="${esc(r.id || '')}">${esc(refWords(r, mine))}${ic('chev-r')}</button>`
    : `<small class="bub-ref">${esc(refWords(r, mine))}</small>`;
/* tapping it: for the person, that day in their diary, or the session itself; for the coach, the client's page
   at that day's diary, or their training */
A.chRefGo = ({ k, d, id }) => {
  if (!CH) return;
  if (k === 'ex') return xpOpen(id); // an exercise opens its page, for the person and for the coach
  if (CH.side === 'me') {
    const s = k === 'sess' ? TR.sess.find(x => x.id === id) : null;
    if (s) return sessSheet(s);
    // a habit opens its own page; one that has since been taken away has nowhere to go
    if (k === 'hb')
      return allHabits().some(h => h.id === id) ? A.hbPage({ id }) : toast('That habit is no longer set.');
    return goDate(d);
  }
  const cid = CH.cid,
    panel = CH.panel;
  if (!panel) {
    closeAll();
    A.coClient({ id: cid });
  }
  // Money B2: a client's word about their coaching opens their term in Billing
  CT = k === 'sess' ? 'train' : k === 'wt' ? 'prog' : k === 'hb' ? 'habits' : k === 'term' ? 'bill' : 'food';
  if (CT === 'food') CV.day = d;
  renderClient();
  const b = $('#ccBody');
  if (b) b.scrollTop = 0;
};
/* the person's own side: ask the coach about one of their things. The conversation opens with it attached;
   the coach sees what it is about and can open it in the person's diary. */
const askCoachBtn = (k, d, id, n) =>
  hasCoach() && FEATURES.coach && coachingOn()
    ? `<button class="link small" data-act="askCoach" data-k="${k}" data-d="${esc(d)}" data-id="${esc(id)}" data-n="${esc(n || '')}" style="align-self:center">${ic('chat')} Ask ${esc(coachCalled(CG.coach.coach_name))} about this</button>`
    : '';
A.askCoach = ({ k, d, id, n }) => {
  if (!hasCoach()) return;
  closeAll();
  A.chat({});
  if (!CH) return;
  CH.about = { k, d: d || '', id: id || '', n: (n || '').slice(0, 80) };
  chReplyDraw();
  $('#chT').focus();
};
const refIs = (m, k, id) => !!(m.ref && m.ref.k === k && (m.ref.id || m.ref.d) === id);
/* the coach's comments on one of the person's own things, as a line under it; tapping opens the conversation */
function cmtNotes(k, id) {
  if (!hasCoach()) return '';
  const ms = myThread().filter(m => m.f === 'c' && refIs(m, k, id));
  return ms.length
    ? `<button class="cmt" data-act="chat">${ic('chat')}<span><b>${esc(CG.coach.coach_name)}</b> ${ms.map(m => esc(m.t)).join(' · ')}</span></button>`
    : '';
}
/* the coach's side: what they have already said about a client's thing */
function cmtMine(c, k, id) {
  const ms = threadOf(c).filter(m => refIs(m, k, id));
  return ms.length
    ? `<div class="cmt" style="cursor:default">${ic('chat')}<span>${ms.map(m => `<b>${m.f === 'c' ? 'You' : esc(c.name.split(' ')[0])}</b> ${esc(m.t)}`).join(' · ')}</span></div>`
    : '';
}
const CMT_QUICK = ['Good choice', 'Nice work', 'Seen, thanks'];
let CMT = null;
A.cmtOn = ({ k, d, id, n }) => {
  const c = getClient(CC);
  if (!c || !c.link) return toast('Comments are for clients with their own Ember account.');
  CMT = { k, d: d || '', id: id || '', n: n || '' };
  // on a computer the conversation is beside the page: the comment is written there, with what it is about
  if (cpHere()) {
    cpFocus();
    if (CH && CH.panel) {
      CH.about = CMT;
      CH.reply = null;
      chReplyDraw();
    }
    return;
  }
  openSheet(
    `${sh('Comment for ' + c.name.split(' ')[0])}<div class="sheet-b"><p class="small muted">${esc(refWords(CMT, false))}</p><div class="also">${CMT_QUICK.map(q => `<button data-act="cmtQuick">${q}</button>`).join('')}</div><label class="f">Your comment<textarea class="inp" id="cmtT" rows="3" maxlength="600" autocapitalize="sentences"></textarea></label><p class="tiny muted">It shows beside this in their app, and in your conversation.</p></div><div class="sheet-f"><button class="btn ember" data-act="cmtGo" id="cmtGo">Send</button></div>`,
  );
  $('#cmtT').focus();
};
A.cmtQuick = (_, el) => {
  $('#cmtT').value = el.textContent;
  A.cmtGo();
};
A.cmtGo = async () => {
  const text = ($('#cmtT').value || '').trim(),
    c = getClient(CC);
  if (!text || !c || !CMT) return toast('Write the comment first.');
  $('#cmtGo').disabled = true;
  const how = await cgSendMsg(c.link, text, CMT);
  if (!how) return void ($('#cmtGo').disabled = false);
  recOf(c.id).seen = Date.now();
  saveCO();
  closeSheet();
  renderClient();
  toast(sentSay(how, 'Sent.'));
};

/* ---------- saved replies ---------- */
/* where a saved reply or a draft goes: whichever box for writing is open */
const writeBox = () =>
  (ckrOn() && CKR.box && $('#ckrBody #' + CKR.box)) || $('#ckReply') || $('#hbAbout #cmtT') || $('#chT') || $('#cmtT');
function snipFill(text) {
  const c = getClient((CH && CH.cid) || (CKO && CKO.c) || CC),
    box = writeBox();
  if (!box) return;
  const t = text.replace(/\{name\}/gi, c ? c.name.split(' ')[0] : '');
  box.value = box.value.trim() ? box.value.replace(/\s*$/, '\n\n') + t : t;
  box.dispatchEvent(new Event('input', { bubbles: true })); // the review keeps what is in its boxes as it changes
  box.focus();
}
A.snips = () => {
  const list = CO.snips || [];
  openSheet(
    `${sh('Saved replies')}<div class="sheet-b">${list.length ? `<div class="list">${list.map(x => `<div class="res" style="grid-template-columns:1fr auto;cursor:default"><button class="n" data-act="snipUse" data-id="${x.id}" style="text-align:left;white-space:normal">${esc(x.n)}<span class="small muted" style="display:block;font-weight:400">${esc(x.t.slice(0, 120))}</span></button><button class="icon-btn" data-act="snipDel" data-id="${x.id}" aria-label="Remove ${esc(x.n)}">${ic('x')}</button></div>`).join('')}</div>` : `<p class="small muted">Things you find yourself writing again and again. Tap one to put it into the message you are writing.</p>`}
    <div class="card stack"><h2>Add one</h2><label class="f">Name<input class="inp" id="snN" maxlength="40" placeholder="Missed check-in" autocomplete="off"></label><label class="f">The words<textarea class="inp" id="snT" rows="4" maxlength="1200" placeholder="Hi {name}, I have not had your check-in yet this week."></textarea></label><p class="tiny muted">Write {name} where the client's first name should go.</p><button class="btn sm" data-act="snipAdd" style="align-self:flex-start">Save</button></div></div>`,
    true,
  );
};
A.snipAdd = () => {
  const n = ($('#snN').value || '').trim().slice(0, 40),
    t = ($('#snT').value || '').trim().slice(0, 1200);
  if (!n || !t) return toast('Give it a name and some words.');
  CO.snips = (CO.snips || []).concat([{ id: newId(), n, t }]).slice(-40);
  saveCO();
  closeSheet();
  A.snips();
};
A.snipDel = ({ id }) => {
  CO.snips = (CO.snips || []).filter(x => x.id !== id);
  saveCO();
  closeSheet();
  A.snips();
};
A.snipUse = ({ id }) => {
  const x = (CO.snips || []).find(y => y.id === id);
  closeSheet();
  if (x) snipFill(x.t);
};

/* ---------- a message for later ---------- */
async function outboxLoad() {
  if (!coachingOn() || P.mode !== 'coach') return;
  try {
    CG.outbox = await (await cgApi()).outbox();
  } catch (e) {}
}
const outboxFor = link => (CG.outbox || []).filter(o => o.link_id === link);
const whenWordsAt = iso => {
  const d = new Date(iso);
  return inDate(dkey(d)) + ' at ' + hm(d.getTime());
};
A.chatLater = () => {
  const c = CH && getClient(CH.cid),
    text = ($('#chT').value || '').trim();
  if (!c || !c.link || !coachingOn()) return toast('Sending later is for clients with their own Ember account.');
  if (!text) return toast('Write the message first, then choose when it goes.');
  openSheet(
    `${sh('Send it later')}<div class="sheet-b"><p class="small" style="white-space:pre-wrap">${esc(text.slice(0, 300))}</p><div class="grid2"><label class="f">Day<input class="inp" type="date" id="clD" value="${addDays(today(), 1)}" min="${today()}" max="${addDays(today(), 90)}"></label><label class="f">Time<input class="inp" type="time" id="clTm" value="07:00"></label></div><p class="tiny muted">It arrives at that time, or the next time either of you opens Ember after it. You can take it back until then.</p></div><div class="sheet-f"><button class="btn" data-act="chatLaterGo" id="clGo">Schedule</button></div>`,
  );
};
A.chatLaterGo = async () => {
  const c = CH && getClient(CH.cid),
    d = $('#clD').value,
    tm = $('#clTm').value || '07:00',
    at = new Date(d + 'T' + tm + ':00');
  if (!c || !d || isNaN(at.getTime())) return toast('Choose a day and a time.');
  if (at.getTime() < Date.now() + 60000) return toast('Choose a time later than now.');
  $('#clGo').disabled = true;
  const text = $('#chT').value.trim(),
    there = () => outboxFor(c.link).some(o => o.body === text && +new Date(o.send_at) === +at);
  try {
    try {
      if (!there()) await (await cgApi()).sendLater(c.link, text, at.toISOString());
    } catch (e) {
      // the answer can be lost after the message was kept: looked for before saying it was not
      await outboxLoad();
      if (!there()) throw e;
    }
    $('#chT').value = '';
    if (MX.draft) delete MX.draft[c.id];
    await outboxLoad();
    closeSheet();
    renderChat();
    toast('Scheduled for ' + whenWordsAt(at.toISOString()) + '.');
  } catch (e) {
    $('#clGo').disabled = false;
    toast(cgWhy(e));
  }
};
A.outCancel = async ({ id }) => {
  try {
    await (await cgApi()).outboxCancel(+id);
    await outboxLoad();
    renderChat();
    toast('Taken back. It will not be sent.');
  } catch (e) {
    toast(cgWhy(e));
  }
};
/* what a conversation shows after its messages: the coach's messages still waiting, and whether the last was seen */
function chatTail(c, th) {
  if (!c || !c.link) return '';
  const wait = outboxFor(c.link)
    .map(
      o =>
        `<div class="bub me later"><p>${esc(o.body)}</p><span class="tn">Goes ${esc(whenWordsAt(o.send_at))} · <button class="link" data-act="outCancel" data-id="${o.id}">Take back</button></span></div>`,
    )
    .join('');
  return wait;
}
/* tell the server the conversation has been read, so the other person can see that it was */
function cgMarkRead(link, upTo) {
  if (!link || !coachingOn() || DEMO || LENS) return;
  CG.readSent = CG.readSent || {};
  // once for each message that arrives while the conversation is open, not on a timer
  if ((CG.readSent[link] || 0) >= (upTo || 1)) return;
  CG.readSent[link] = upTo || 1;
  cgApi()
    .then(api => api.read(link))
    .catch(() => {});
}
/* a coach's office hours, shown to their clients at the top of the conversation */
A.coHours = () =>
  openSheet(
    `${sh('When you reply')}<div class="sheet-b"><label class="f">Shown to your clients at the top of your conversation<input class="inp" id="chH" maxlength="100" value="${esc(CO.hours || '')}" placeholder="I reply Monday to Friday, usually within a day" autocomplete="off"></label><p class="tiny muted">Saying when you reply saves a client wondering, and saves you answering at midnight. Leave it empty to show nothing.</p></div><div class="sheet-f"><button class="btn" data-act="coHoursSave">Save</button></div>`,
  );
A.coHoursSave = async () => {
  const t = ($('#chH').value || '').trim().slice(0, 100);
  CO.hours = t;
  saveCO();
  closeSheet();
  if (coachingOn()) await cgSendAll('hours', { t });
  render();
  toast(t ? 'Saved. Your clients see it in your conversation.' : 'Removed.');
};

/* ---------- the daily pulse ---------- */
const PULSE = [
  ['m', 'Mood'],
  ['e', 'Energy'],
  ['h', 'Hunger'],
];
const pulseCoach = () => coached() && !!(P.co && P.co.pulse && P.co.pulse.on);
/* asked for by a coach, or switched on by the person for themselves (08w-mine.js) */
const pulseOn = () => pulseCoach() || (guided() && !!P.pulseSelf);
/* who sees the answers, as the person is told */
const pulseSay = () =>
  !coached()
    ? 'Kept in your diary, and shown as a line over the weeks under Progress.'
    : CG.coach.share && CG.coach.share.recovery
      ? 'Your coach sees these as a line over the weeks.'
      : 'Your coach sees these only if you share Recovery with them.';
/* on Today: three taps, for clients whose coach asked for it */
function pulseCard() {
  if (!pulseOn() || S.date !== today() || LENS) return '';
  const d = day(),
    pu = d.pu || {},
    done = PULSE.every(([k]) => pu[k]);
  if (done && !S.puEdit)
    return `<button class="pstrip" data-act="pulseEdit" id="pulseCard">${ic('pulse')}<span class="grow"><b>${pulseCoach() ? "Today's pulse sent" : 'How you feel today'}</b><small>${PULSE.map(([k, l]) => l + ' ' + pu[k]).join(' · ')} out of 5</small></span>${ic('chev-r')}</button>`;
  return `<section class="card stack" id="pulseCard"><div>${pulseCoach() ? `<div class="tiny muted">For your coach, ${esc(CG.coach.coach_name)}</div>` : ''}<h2>How are you today?</h2></div>${PULSE.map(
    ([k, l]) =>
      `<div class="f">${l}<div class="opts scale" data-many="0">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-act="pulseSet" data-k="${k}" data-n="${n}" aria-pressed="${pu[k] === n}">${n}</button>`).join('')}</div></div>`,
  ).join('')}<p class="tiny muted">1 is low, 5 is high. ${pulseSay()}</p></section>`;
}
A.pulseSet = ({ k, n }) => {
  const d = day();
  d.pu = { ...(d.pu || {}), [k]: clamp(+n, 1, 5) };
  if (PULSE.every(([x]) => d.pu[x])) S.puEdit = false;
  commitDay(d);
  render();
};
A.pulseEdit = () => {
  S.puEdit = true;
  render();
};
/* the coach: switch it on or off for one client */
function cgPulseCard(c) {
  if (c.kind !== 'live' || !c.link) return '';
  const on = !!(CO.clients[c.id] || {}).pulse,
    D = cvData(c),
    days = Array.from({ length: 28 }, (_, i) => addDays(today(), i - 27)),
    any = days.some(k => (D.hist[k] || {}).pm);
  return `<section class="card stack" id="cgPulse"><div class="between"><h2>Daily pulse</h2><button class="link" data-act="coPulse">${on ? 'Stop asking' : 'Ask for it'}</button></div>${
    on || any
      ? any
        ? PULSE.map(([k, l]) => {
            const vs = days.map(d => (D.hist[d] || {})['p' + k] || 0),
              got = vs.filter(Boolean);
            return `<div><div class="between small"><span>${l}</span><b class="tn">${got.length ? (got.reduce((a, b) => a + b, 0) / got.length).toFixed(1) : 'n/a'}</b></div><div class="pbars">${vs.map(v => `<i style="height:${v ? v * 20 : 4}%" class="${v ? '' : 'none'}"></i>`).join('')}</div></div>`;
          }).join('') + `<p class="tiny muted">The last four weeks, a bar a day, out of 5.</p>`
        : `<p class="small muted">${D.shares('recovery') ? 'Asked for. Their answers show here from tomorrow.' : 'Asked for, but they do not share Recovery with you, so their answers stay with them.'}</p>`
      : `<p class="small muted">Three taps a day for mood, energy and hunger. You see a line over the weeks, not thirty answers.</p>`
  }</section>`;
}
A.coPulse = async () => {
  const c = getClient(CC),
    r = recOf(c.id),
    on = !r.pulse;
  if (!(await pushAssign(c.uid, 'pulse', { on }))) return;
  r.pulse = on;
  saveCO();
  cvLog(c.id, on ? 'Asked for a daily pulse' : 'Stopped the daily pulse');
  renderClient();
  toast(on ? 'They are asked each day on Overview.' : 'Stopped.');
};

/* ---------- a reply, shown to the client: its words, and a link in it made into a button ---------- */
function fbHtml(text) {
  const parts = String(text || '').split(/(https?:\/\/[^\s<>"']+)/);
  return parts
    .map((p, i) =>
      i % 2
        ? `<a class="link" href="${esc(p)}" target="_blank" rel="noopener noreferrer">${esc(p.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48))}</a>`
        : esc(p),
    )
    .join('');
}
const REC_LINE = /\n*Recording: (https?:\/\/\S+)\s*$/;
/* the reply card's body: the words, then the recording as a button if there is one. A reply written in parts
   (ckJoinReply) shows each part under what the client said in that area, so they see what the coach picked up. */
/* a long answer cut at a word, with the mark that says it was cut */
const cutWords = (t, n) => {
  const s = String(t == null ? '' : t);
  return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…';
};
/* id: the check-in, whose video from the coach plays at the top (08vx-media.js); th: the conversation it is in,
   for the coach looking at a client's (the person's own otherwise) */
/* noChg: leave out the list of what the coach changed (the Feedback page gives it a card of its own) */
function fbCard(text, answers, id, th, noChg) {
  const m = REC_LINE.exec(String(text || '')),
    words = m ? text.slice(0, m.index) : text,
    sp = ckSplitReply(words),
    areas = ckByArea((answers || []).filter(a => a && a.a && !a.skip)).filter(g => sp.parts[g.id]),
    body = areas.length
      ? `${sp.overall ? `<p class="small" style="white-space:pre-wrap">${fbHtml(sp.overall)}</p>` : ''}${areas
          .map(
            g =>
              `<div class="fb-part"><b class="tiny muted">${esc(g.name)}</b>${g.answers
                .slice(0, 2)
                .map(a => `<p class="tiny muted fb-said">${esc(a.q)} <span>${esc(cutWords(a.a, 140))}</span></p>`)
                .join('')}<p class="small" style="white-space:pre-wrap">${fbHtml(sp.parts[g.id])}</p></div>`,
          )
          .join('')}`
      : `<p class="small" style="white-space:pre-wrap">${fbHtml(sp.changes.length ? ckJoinReply(sp.overall, sp.parts) : words)}</p>`,
    // what the coach changed with the reply, a line each (the Feedback page gives them a card of their own)
    chg =
      sp.changes.length && !noChg
        ? `<div class="fb-part"><b class="tiny muted">${CK_CHANGES}</b>${sp.changes.map(l => `<p class="small">${esc(l)}</p>`).join('')}</div>`
        : '';
  return `${id ? vfFor(id, th) : ''}${body}${chg}${m ? `<a class="btn sm ghost" href="${esc(m[1])}" target="_blank" rel="noopener noreferrer" style="align-self:flex-start">${ic('play', 'fill')} Your coach's recording</a><p class="tiny muted">Opens on ${esc(m[1].replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}, outside Ember.</p>` : ''}`;
}

/* ---------- review ---------- */
/* order: the ids as the Check-ins page listed them when the review was opened from there, so "next" is the next row */
const RVW = { q: [], targets: false, order: [] };
const rvAt = k => (i => (i < 0 ? 1e6 : i))(RVW.order.indexOf(k.id));
/** Check-ins in the order they are answered: whoever has waited longest first, and of one person's the newest leads. */
function ckByWait(list) {
  const since = {};
  for (const k of list) if (!since[k.link_id] || k.created_at < since[k.link_id]) since[k.link_id] = k.created_at;
  return list.slice().sort((a, b) => {
    if (a.link_id === b.link_id) return a.created_at < b.created_at ? 1 : -1;
    const x = since[a.link_id],
      y = since[b.link_id];
    return x < y ? -1 : x > y ? 1 : a.link_id < b.link_id ? -1 : 1;
  });
}
const rvQueue = () =>
  // the page's own order where it was opened from there, and a real client's always before a sample's
  ckByWait(ckInbox().filter(k => ckWaits(k) && ckClient(k.link_id))).sort(
    (a, b) => rvAt(a) - rvAt(b) || ckSample(a) - ckSample(b),
  );
const spark = vals => {
  const vs = vals.filter(v => v != null);
  if (vs.length < 2) return '';
  const lo = Math.min(...vs),
    hi = Math.max(...vs),
    W = 84,
    H = 22,
    pts = vs.map(
      (v, i) =>
        `${((i / (vs.length - 1)) * (W - 4) + 2).toFixed(1)},${(H - 3 - ((v - lo) / (hi - lo || 1)) * (H - 6)).toFixed(1)}`,
    );
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${pts[pts.length - 1].split(',')[0]}" cy="${pts[pts.length - 1].split(',')[1]}" r="2.2" fill="currentColor"/></svg>`;
};
/* the answers, with last time's beside each and, for a score, how it has moved */
function rvAnswers(k, list) {
  const same = list.filter(x => x.kind === k.kind && x.week <= k.week).sort((a, b) => (a.week < b.week ? -1 : 1)),
    prev = [...same].reverse().find(x => x.week < k.week);
  return k.answers
    .filter(a => !a.skip) // a question that was not asked this time is left out; one left empty says so
    .map(a => {
      const was = prev && (prev.answers.find(p => p.q === a.q) || {}).a,
        score = /^\d{1,2}$/.test(a.a || ''),
        hist = score
          ? same
              .slice(-8)
              .map(x => (v => (/^\d{1,2}$/.test(v || '') ? +v : null))((x.answers.find(p => p.q === a.q) || {}).a))
          : [],
        moved = score && /^\d{1,2}$/.test(was || '') ? +a.a - +was : 0;
      return `<div class="rv-q"><b class="small">${esc(a.q)}</b><p class="small" style="white-space:pre-wrap">${a.a ? esc(a.a) : '<span class="muted">No answer</span>'}${score && hist.filter(v => v != null).length > 1 ? `<span class="rv-tr ${Math.abs(moved) >= 2 ? 'big' : ''}">${spark(hist)}${moved ? (moved > 0 ? 'up ' : 'down ') + Math.abs(moved) : 'same'}</span>` : ''}</p>${was && was !== a.a && !score ? `<p class="tiny muted">Last time: ${esc(was.slice(0, 200))}</p>` : ''}</div>`;
    })
    .join('');
}
/* the client's week, in the order a coach reviews it: weight, measurements, steps and sleep, photos, training,
   food, how they felt. Each part says "Not shared" when it is not. */
function rvWeek(c, k) {
  const D = cvData(c),
    from = k.week,
    to = addDays(from, 6),
    days = Array.from({ length: 7 }, (_, i) => addDays(from, i)),
    wkRows = ckWeeks(c)
      .filter(w => w.week <= from)
      .slice(-5),
    now = (wkRows.find(w => w.week === from) || {}).data || {},
    was = (wkRows.filter(w => w.week < from).pop() || {}).data || {},
    part = (title, body, area) =>
      `<div class="rv-p"><h3>${title}</h3>${area && !D.shares(area) ? `<p class="small muted">Not shared.</p>` : body || `<p class="small muted">Nothing this week.</p>`}</div>`,
    dl = (a, b, dp, unit) => {
      if (a == null || b == null || !a || !b) return '';
      const d = Math.round((a - b) * 10 ** dp) / 10 ** dp;
      return d
        ? ` <span class="muted">(${d > 0 ? '+' : ''}${dp ? d.toFixed(dp) : fmt(d)}${unit} on the week before)</span>`
        : ' <span class="muted">(same as the week before)</span>';
    },
    avg = f => {
      const xs = days.map(d => (D.hist[d] || {})[f]).filter(x => x > 0);
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
  const wts = wkRows.filter(w => w.data && w.data.kg).map(w => ({ d: w.week, v: w.data.kg })),
    v = c.view && c.view.profile,
    meas = (v && v.meas) || [],
    photos = c.link ? photoSet(c.id).filter(p => p.d >= addDays(from, -1) && p.d <= addDays(to, 3)) : [],
    sess = D.sess.filter(s => s.d >= from && s.d <= to),
    steps = avg('st'),
    sleep = avg('sl'),
    tg = (D.t || {}).k,
    pulse = PULSE.map(([key, l]) => [l, avg('p' + key)]).filter(x => x[1]);
  return (
    part(
      'Weight',
      now.weighs
        ? `<p class="small"><b>${now.kg} kg</b> average from ${now.weighs} weigh-in${now.weighs === 1 ? '' : 's'}${dl(now.kg, was.kg, 1, ' kg')}</p>${miniLine(wts, 'Weekly average weight')}`
        : '',
      'weight',
    ) +
    (D.shares('weight') && meas.length ? part('Measurements', measTable(meas.slice(-3))) : '') +
    part(
      'Steps and sleep',
      steps || sleep
        ? `<p class="small">${[steps ? `<b>${fmt(r0(steps))}</b> steps a day${dl(now.steps, was.steps, 0, '')}` : '', sleep ? `<b>${sleepTxt(sleep)}</b> asleep a night` : ''].filter(Boolean).join(' · ')}</p>`
        : '',
      'recovery',
    ) +
    (photos.length
      ? part(
          'Photos',
          `<div class="phg">${photos.map(p => photoTile(p, c.id)).join('')}</div>${photoSet(c.id).length > photos.length ? `<button class="link" data-act="phCompare" data-id="${photos[0].id}" data-cid="${c.id}">Compare with an earlier one</button>` : ''}`,
        )
      : '') +
    part(
      'Training',
      sess.length || now.plan
        ? `<p class="small"><b>${sess.length}${now.plan ? ' of ' + now.plan : ''}</b> session${sess.length === 1 && !now.plan ? '' : 's'}${dl(now.sess, was.sess, 0, '')}</p>${sess.map(s => `<div class="between small"><span>${esc(s.n)}</span><span class="muted">${shortDate(s.d)} · ${s.dur} min${s.prs ? ' · ' + s.prs + ' record' + (s.prs === 1 ? '' : 's') : ''}</span></div>`).join('')}`
        : '',
      'training',
    ) +
    part(
      'Food',
      now.days != null
        ? `<p class="small"><b>${now.days} of 7</b> days logged${now.days ? ` · <b>${fmt(now.kcal)}</b> kcal a day${tg ? ' against ' + fmt(tg) : ''}${dl(now.kcal, was.kcal, 0, '')} · <b>${now.prot} g</b> protein` : ''}</p><div class="dstrip">${days
            .map(d => {
              const h = D.hist[d];
              return `<span class="dchip ${h && h.n ? cvNear(h.k, tg) : ''}" style="cursor:default"><small>${WD[wdOf(d)]}</small><b class="tn">${pdate(d).getDate()}</b><span class="tn">${h && h.n ? fmt(h.k) : '–'}</span></span>`;
            })
            .join('')}</div>`
        : '',
      'food',
    ) +
    (pulse.length
      ? part(
          'How they felt',
          `<p class="small">${pulse.map(([l, n]) => `${l} <b>${n.toFixed(1)}</b>`).join(' · ')} out of 5, from their daily pulse</p>`,
        )
      : '') +
    (now.hab
      ? part(
          'Habits',
          `<p class="small"><b>${now.hab.done} of ${now.hab.of}</b> ticked</p>${hbReviewLines(c, now.hab)}`,
        )
      : '')
  );
}
function rvWeekBox(c, k) {
  const figs = Object.entries(k.figures || {});
  return `<div class="rv-h">Their week, ${wkDate(k.week)} to ${wkDate(addDays(k.week, 6))}</div>${rvWeek(c, k)}${figs.length ? `<details class="rv-fig"><summary class="small">As sent with the check-in</summary>${ckFigureRows(figs)}</details>` : ''}`;
}
/* photos and weekly figures can arrive a moment after a review opens: the week is drawn again when they do */
function rvRedraw(cid) {
  if (ckrOn() && $('#ckrBody')) {
    // the review in the client's page: drawn again, keeping what the coach has written and where they were typing
    if (CC === cid && $('#ccBody')) ckrKeepFocus(renderClient);
    return;
  }
  const box = $('#rvW'),
    c = CKO && CKO.c === cid ? getClient(cid) : null,
    k = c && ckList(c).find(x => x.id === CKO.id);
  if (box && k) box.innerHTML = rvWeekBox(c, k);
}
function rvOpen(id) {
  if (ckrOn()) return ckrOpen(id); // with an account, the page by area (08vr-ckreview.js)
  const c = getClient(CC),
    list = ckList(c),
    k = list.find(x => x.id === id);
  if (!k) return;
  const q = rvQueue(),
    at = q.findIndex(x => x.id === id),
    first = c.name.split(' ')[0],
    rec = CO.clients[c.id] || {},
    tg = rec.t || cvData(c).t || {};
  CKO = { id, c: c.id, link: ckLink(c) };
  RVW.q = q;
  RVW.targets = false;
  const nav =
    at >= 0 && q.length > 1
      ? `<span class="rv-nav"><span class="small muted">${at + 1} of ${q.length} to answer</span><button class="icon-btn solid" data-act="rvGo" data-n="-1" aria-label="The one before" ${at ? '' : 'disabled'}>${ic('chev-l')}</button><button class="icon-btn solid" data-act="rvGo" data-n="1" aria-label="The next one" ${at < q.length - 1 ? '' : 'disabled'}>${ic('chev-r')}</button></span>`
      : '';
  const box = openSheet(
    `<div class="sheet-h rv-hd"><h3>${esc(first + ': ' + ckLabel(k))}</h3>${nav}<button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="sheet-b rv"><div class="rv-a" data-tour="ck.answers"><div class="rv-h">Their answers</div>${cyCkLine(c, k)}${(n => (k.kind === 'screen' && n ? `<div class="banner" style="background:var(--ember-soft)">${ic('alert')}<span>Answered yes to ${n} question${n === 1 ? '' : 's'}. Talk ${n === 1 ? 'it' : 'these'} through before training starts, and ask for a GP's go-ahead where it is called for. This is general guidance, not a medical assessment.</span></div>` : ''))(k.answers.filter(a => a.a === 'Yes').length)}${rvAnswers(k, list)}</div>
    ${k.kind === 'checkin' ? `<div class="rv-w" id="rvW" data-tour="ck.week">${rvWeekBox(c, k)}</div>` : ''}
    <div class="rv-r"><div class="rv-h">Your reply</div><div id="ckSum"></div>
    <textarea class="inp" id="ckReply" data-tour="ck.reply" rows="7" maxlength="4000" autocapitalize="sentences" aria-label="Your reply" placeholder="One thing that went well, one thing to work on, and the plan for next week.">${esc((k.feedback || '').replace(REC_LINE, ''))}</textarea>
    <div class="row" style="gap:14px;flex-wrap:wrap">${AI.sample ? `<button class="link" data-act="cgCkDraft">${ic('spark')} Summarise and draft a reply</button>` : ''}<button class="link" data-act="snips" data-tour="ck.saved">Saved replies</button>${dictBtn('#ckReply')}</div>
    <div id="ckrVideo" data-vf="1">${vfSlot(k, c)}</div>
      <label class="f">Or a link to a recording made elsewhere<input class="inp" id="ckRec" type="url" maxlength="300" placeholder="https://" value="${esc((REC_LINE.exec(k.feedback || '') || [])[1] || '')}" autocomplete="off"></label>
    ${
      k.kind === 'checkin'
        ? `<button class="chk" data-act="rvTargets" aria-pressed="false" id="rvTgOn" data-tour="ck.targets"><span class="tb"></span><span><b>Send new targets with this reply</b><small class="muted" style="display:block;font-weight:400">${esc(first)} is asked before anything changes</small></span></button><div class="grid2" id="rvTg" hidden><label class="f">Calories a day<input class="inp" id="rvK" inputmode="numeric" value="${tg.k || ''}"></label><label class="f">Protein, g<input class="inp" id="rvP" inputmode="numeric" value="${tg.p || ''}"></label></div>`
        : ''
    }
    <button class="btn ember" data-act="cgCkReply" id="ckSend" data-tour="ck.send">${k.feedback ? 'Send the changed reply' : rvNext(k.id, q) ? 'Send, and open the next' : 'Send reply'}</button><p class="tiny muted">Ctrl and Enter sends.</p></div></div>`,
    true,
  );
  box.parentElement.classList.add('rvw');
}
A.rvTargets = (_, el) => {
  RVW.targets = !RVW.targets;
  el.setAttribute('aria-pressed', RVW.targets);
  el.querySelector('.tb').innerHTML = RVW.targets ? ic('check') : '';
  $('#rvTg').hidden = !RVW.targets;
};
/* to another check-in in the queue: its client is opened underneath, so everything about them is to hand */
async function rvTo(k) {
  const c = ckClient(k.link_id);
  if (!c) return;
  if (ckrOn()) {
    // with an account the review is the client's own page: the next client opens in the page already open
    if (CC !== c.id || !$('#ccBody')) $('#ccBody') ? swGo(c.id) : A.coClient({ id: c.id });
  } else {
    closeSheet();
    if (CC !== c.id || !$('#ccBody')) A.coClient({ id: c.id });
  }
  await cgCkLoad(c);
  rvOpen(k.id);
}
A.rvGo = ({ n }) => {
  const at = RVW.q.findIndex(x => x.id === CKO.id),
    k = RVW.q[at + +n];
  if (k) rvTo(k);
};
/* after a reply: the next one waiting, if this one was part of the queue; from the end, back to any passed over */
const rvNext = (id, q = RVW.q) => {
  const at = q.findIndex(x => x.id === id);
  return at < 0 ? null : q[at + 1] || q.find(x => x.id !== id) || null;
};
function rvAfter(id, q = RVW.q) {
  const next = rvNext(id, q);
  if (next) rvTo(next);
}
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && $('#ckReply') && $('#ckSend') && !$('#ckSend').disabled) {
    e.preventDefault();
    A.cgCkReply();
  }
});
