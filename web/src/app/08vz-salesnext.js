/* Sales, the researched feature set (16 December 2026; report https://claude.ai/artifact/G43s3rVTZBGLzM8YpmzMMU).
   What keeps a follow-up moving, and Ember's own view of what the lead's side waits on. The rules are in
   salesnext.js; the database's side is 20270208100000_sales_mail.sql.

   - the next touch: after a conversation is written down or a follow-up ticked, one row of days to come back
     on. Nothing is chosen for the person, and "No follow-up" is one of the choices
   - messages with no reply: counted from the timeline. One short of the workspace's limit the page says the
     next is the last try and offers the closing script; at the limit it offers Not now or Lost, with "Went
     quiet" already picked in the Lost sheet. Nobody is moved without a press
   - did they show: ten minutes into a call with nothing said, Today asks. No show gives the words to send
     with the link to book again where the booking page is open
   - an Ember admin's card: each switch and key the lead's side waits on, and who acts. It changes nothing

   Ember sends nothing here: every word is for the team to copy. The sentences were drafted for the owner and
   Cillian to check. */
const SLN = {
  day: null, // today's figures for the end of the day: { key, x, by }
  dayBusy: '',
  next: null, // { id, why } the lead a "when next?" row is showing for
  late: {}, // call id -> the moment to ask "did they show?" again
  keep: {}, // lead id -> the count of unanswered messages at which "Keep going" was pressed
  adm: null, // what sales_admin_state() answered
  rb: null, // the words in the "book again" sheet
};

/* ---------- the next touch ---------- */
const slnOpenTasks = one => (one ? one.tasks.filter(t => !t.doneAt) : []);
/* called once something is logged or ticked on the page that is open */
function slnAfter(id, why) {
  const l = slLead(id);
  SLN.next = l && SLS.open === id && SL_OPEN.includes(l.kind) ? { id, why } : null;
}
function slnNextStrip(l) {
  const one = SLS.one[l.id];
  if (!SLN.next || SLN.next.id !== l.id || !one || !SL_OPEN.includes(l.kind)) return '';
  const open = slnOpenTasks(one),
    due = open.filter(t => t.due <= today());
  // something is already planned for a day to come: the page says so under Next step, and no more is asked
  if (open.some(t => t.due > today())) return '';
  const days = followSet(SLS.settings).days;
  return `<section class="card stack sln-next" id="slnNext"><div class="between"><b>When will you come back to ${esc(l.first || 'them')}?</b><button class="icon-btn" data-act="slnNextNo" aria-label="Put this away">${ic('x')}</button></div>
    <div class="sl-picks">${days.map(n => `<button class="sl-pick" data-act="slnNextGo" data-n="${n}">${esc(nextWords(n))}</button>`).join('')}<button class="sl-pick" data-act="slnNextPick">Pick a day</button><button class="sl-pick" data-act="slnNextNo" data-said="1">No follow-up</button></div>
    ${due.length ? `<p class="tiny muted" id="slnNextDue">Choosing a day also ticks off “${esc(due[0].what)}”${due.length > 1 ? ' and ' + (due.length - 1) + ' more' : ''}, due ${due[0].due < today() ? 'before today' : 'today'}.</p>` : ''}</section>`;
}
A.slnNextGo = async ({ n }, el) => {
  const id = SLN.next && SLN.next.id,
    l = id && slLead(id),
    one = id && SLS.one[id];
  if (!l) return;
  if (el) el.disabled = true;
  const day = slDayIn(Math.max(1, +n || 1)),
    lad = ladderOf(l, one ? one.events : [], SLS.settings, !!nextCall(SLS.calls, id));
  try {
    const api = await slApi();
    for (const t of slnOpenTasks(one).filter(x => x.due <= today()))
      await api.salesTaskDone(t.id, true).catch(() => {});
    await api.salesTaskSave(id, null, {
      what: lad.step === 'last' ? 'Last try' : 'Follow up',
      due: day,
      tm: '',
      who: '',
      why: '',
    });
    SLN.next = null;
    await slOneFresh(id);
    toast('Follow-up set for ' + inDate(day) + '.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
A.slnNextPick = () => {
  const id = SLN.next && SLN.next.id;
  SLN.next = null;
  if (id) A.slTask({ lead: id });
};
A.slnNextNo = () => {
  SLN.next = null;
  render();
};

/* ---------- messages with no reply ---------- */
function slnLadder(l) {
  const one = SLS.one[l.id];
  if (!one || !one.events.length) return '';
  const lad = ladderOf(l, one.events, SLS.settings, !!nextCall(SLS.calls, l.id)),
    who = esc(l.first || 'They');
  if (!lad.step || SLN.keep[l.id] === lad.n) return '';
  if (lad.step === 'last')
    return `<div class="banner sln-lad" id="slnLadder" data-step="last">${ic('clock')}<span><b>${lad.n} ${lad.n === 1 ? 'message' : 'messages'} with no reply.</b> Make the next one the last try: say you will leave it there, and that the door is open. <button class="link" data-act="slnLast" data-id="${esc(l.id)}">Use the last-try words</button></span></div>`;
  const later = SLS.stages.find(s => s.kind === 'nurture'),
    lost = SLS.stages.find(s => s.kind === 'lost');
  return `<div class="banner sln-lad" id="slnLadder" data-step="done">${ic('clock')}<span><b>No reply after ${lad.n} messages.</b> ${who} can wait for a better time, or be closed off, so your list stays the people you are really talking to.
    <span class="sln-lad-a">${later ? `<button class="btn sm" data-act="slMove" data-id="${esc(l.id)}" data-to="${esc(later.k)}">${esc(later.n)}</button>` : ''}${lost ? `<button class="btn sm ghost" data-act="slnQuiet" data-id="${esc(l.id)}" data-to="${esc(lost.k)}">${esc(lost.n)}</button>` : ''}<button class="link" data-act="slnKeep" data-id="${esc(l.id)}" data-n="${lad.n}">Keep going</button></span></span></div>`;
}
/* the closing words, into the box and on the clipboard: sent by the person, in the other app */
A.slnLast = ({ id }) => {
  const l = slLead(id);
  if (!l) return;
  const s = lastScript(scriptsOf(SLS.settings));
  SLO.words = scriptFill(s.t, l, { coach: ((CG.page && CG.page.name) || P.coachName || '').split(' ')[0] });
  SLO.tab = 'talk';
  SLO.dir = 'us';
  render();
  copyText(SLO.words, 'Copied. Paste it into the chat, then add it to the timeline below.');
};
/* Lost, with "Went quiet" already picked: the sheet still asks, and nothing moves until it is pressed */
A.slnQuiet = ({ id, to }) => {
  slMoveTo(id, to);
  const b = $('#slWhy [data-k="quiet"]');
  if (b) A.slWhyPick({ k: 'quiet' }, b);
};
A.slnKeep = ({ id, n }) => {
  SLN.keep[id] = +n;
  render();
};

/* ---------- did they show ---------- */
const slnShowAsks = () => showAsks(slcCalls(), Date.now(), SLN.late);
const slnEndAsks = () => endAsks(slcCalls(), SLS.leads, Date.now());
/* the call was had: how it ended is the one thing still to say, and it says what happens next */
function slnEndCard() {
  const asks = slnEndAsks();
  if (!asks.length) return '';
  return `<section class="card stack sln-show" id="slnEnd"><h2>How did it end?</h2>${asks
    .map(c => {
      const l = slLead(c.lead);
      return `<div class="sln-show-r" data-call="${esc(c.id)}"><button class="sln-show-w" data-act="slLeadOpen" data-id="${esc(c.lead)}"><b class="ell">${esc(c.name || leadName(l))}</b><span class="tiny muted ell">${esc(c.n)} · ${esc(callWhen(c.at, slcMyTz()))}</span></button>
        <div class="sln-show-a"><button class="btn sm" data-act="slCallOpen" data-to="end" data-id="${esc(c.id)}">Say how it ended</button></div></div>`;
    })
    .join('')}</section>`;
}
function slnShowCard() {
  const asks = slnShowAsks();
  if (!asks.length) return '';
  return `<section class="card stack sln-show" id="slnShow"><h2>Did they show?</h2>${asks
    .map(c => {
      const l = slLead(c.lead),
        name = c.name || (l ? leadName(l) : 'Someone');
      return `<div class="sln-show-r" data-call="${esc(c.id)}"><button class="sln-show-w" data-act="slLeadOpen" data-id="${esc(c.lead)}" ${l ? '' : 'disabled'}><b class="ell">${esc(name)}</b><span class="tiny muted ell">${esc(c.n)} · ${esc(callWhen(c.at, slcMyTz()))}</span></button>
        <div class="sln-show-a"><button class="btn sm" data-act="slnShowed" data-id="${esc(c.id)}">Showed</button><button class="btn sm ghost" data-act="slnNoShow" data-id="${esc(c.id)}">No show</button><button class="btn sm ghost" data-act="slnLate" data-id="${esc(c.id)}">Running late</button></div></div>`;
    })
    .join('')}</section>`;
}
A.slnShowed = ({ id }, el) => A.slcWent({ id, o: 'showed' }, el);
A.slnLate = ({ id }) => {
  SLN.late[id] = Date.now() + SHOW_ASK_MINS * 6e4;
  render();
  toast('Left for ten minutes.');
};
A.slnNoShow = async ({ id }, el) => {
  const c = slcCall(id);
  await A.slcWent({ id, o: 'no_show' }, el);
  if (c && (slcCall(id) || {}).outcome === 'no_show') slnRebook(c);
};
/* the words to send after a missed call, with the link to book again where the booking page is open */
function slnRebook(c) {
  const l = slLead(c.lead);
  if (!l) return;
  SLN.rb = { lead: l.id, type: c.type, link: '' };
  openSheet(
    `${sh('Book again')}<div class="sheet-b stack" id="slnRb"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Done</button><button class="btn ember" data-act="slnRbCopy" id="slnRbCopy">${ic('copy')} Copy the words</button></div>`,
  );
  slnRbDraw();
  if (!SLS.sample)
    slcState().then(st => {
      const t = callTypes(SLS.settings).find(x => x.id === c.type && x.pub) || callTypes(SLS.settings).find(x => x.pub);
      if (!SLN.rb || SLN.rb.lead !== l.id || !st.live || !st.on || !st.slug || !t) return;
      SLN.rb.link = bookLink(slcBase(), st.slug, t.id);
      slnRbDraw();
    });
}
const slnRbText = () => {
  const l = SLN.rb && slLead(SLN.rb.lead),
    list = scriptsOf(SLS.settings),
    s = list.find(x => /miss/i.test(String(x.n || ''))) || SL_SCRIPTS.find(x => x.id === 'e4');
  return l ? rebookWords(l.first, scriptFill(s.t, l), SLN.rb.link) : '';
};
function slnRbDraw() {
  const box = $('#slnRb'),
    l = SLN.rb && slLead(SLN.rb.lead);
  if (!box || !l) return;
  const ways = openChat(l);
  box.innerHTML = `<p class="small muted">Marked as a no show, and a task to book again is on ${esc(l.first || 'their')}${l.first ? '’s' : ''} page. Ember tells them nothing: these are words to send yourself.</p>
    <p class="slc-words" id="slnRbWords">${esc(slnRbText())}</p>
    ${SLN.rb.link ? '' : `<p class="tiny muted">The link to book again is added once your booking page is open.</p>`}
    ${ways.length ? `<div class="sl-ways">${ways.map(w => `<a class="btn sm ghost" href="${esc(w.href)}" target="_blank" rel="noopener noreferrer" data-act="slChatWent" data-id="${esc(l.id)}" data-ch="${w.ch}">${esc(w.label)}</a>`).join('')}</div>` : ''}`;
}
A.slnRbCopy = () => copyText(slnRbText(), 'Copied. Paste it into the chat.');

/* ---------- what the lead's side waits on: Settings, Account, for an Ember admin ---------- */
const slnAdminOn = () => slOn() && (slStand() ? !!window.__salesStand.admin : !!EC.admin);
const slnAdminRow = () =>
  slnAdminOn()
    ? stLink(
        'slnAdmin',
        'Sales: the lead’s side',
        'What booking pages, forms and booking emails are waiting on',
        'Admin',
      )
    : '';
A.slnAdmin = async () => {
  if (!slnAdminOn()) return;
  SLN.adm = null;
  openSheet(`${sh('Sales: the lead’s side')}<div class="sheet-b stack" id="slnAdm">${slnAdmHtml()}</div>`, true);
  try {
    SLN.adm = (await (await slApi()).salesAdminState()) || {};
  } catch (e) {
    SLN.adm = { failed: true };
  }
  if ($('#slnAdm')) $('#slnAdm').innerHTML = slnAdmHtml();
};
function slnAdmHtml() {
  const st = SLN.adm;
  if (!st) return `<p class="small muted">Looking…</p>`;
  if (st.failed) return `<p class="small">That could not be read just now. Try again in a moment.</p>`;
  return `<p class="small muted">Everything a lead can open or be sent stays off until each of these is in place. This page only reads: nothing here switches anything on.</p>
    <div class="sln-adm" id="slnAdmRows">${leadSideChecks(st, LEAD_CONSENT.v)
      .map(
        c =>
          `<div class="sln-adm-r" data-k="${c.k}" data-ok="${c.ok === null ? 'unknown' : c.ok ? 'yes' : 'no'}"><span class="pill ${c.ok ? 'good' : c.ok === null ? '' : 'gold'}">${c.ok ? 'In place' : c.ok === null ? 'To check' : 'Waiting'}</span><div><b>${esc(c.t)}</b><p class="small">${esc(c.line)}</p><p class="tiny muted">${esc(c.who)}</p></div></div>`,
      )
      .join('')}</div>
    <p class="tiny muted" id="slnAdmCounts">${esc(leadSideCounts(st))}</p>`;
}

/* ---------- a pasted chat: offered as separate messages, theirs and yours ---------- */
function slnSplitHtml(l) {
  const sp = chatSplit(SLO.words, { first: l.first });
  if (!sp) return '';
  const n = (k, w) => `${k} from ${w}`;
  return `<div class="sln-split" id="slSplit"><span class="small">This reads as a chat: ${esc(n(sp.them, l.first))}, ${n(sp.us, 'you')}.</span><button class="btn sm" data-act="slnSplitGo" id="slSplitGo">Add as ${sp.parts.length} messages</button></div>`;
}
A.slnSplitGo = async (d, el) => {
  const id = SLS.open,
    l = slLead(id),
    sp = l && chatSplit(SLO.words, { first: l.first });
  if (!sp) return;
  if (el) el.disabled = true;
  const ch = ($('#slCh') || {}).value || SLO.ch || 'other';
  let done = 0;
  try {
    const api = await slApi();
    // one at a time, in the order they were said, so the timeline and "who spoke last" read true
    for (const p of sp.parts) {
      await api.salesLog(id, 'talk', { t: p.t, ch, dir: p.dir, paste: true });
      done++;
    }
    SLO.words = '';
    if (SLS.went && SLS.went.id === id) SLS.went = null;
    slnAfter(id, 'talk');
    await slOneFresh(id);
    toast(`Added ${done} messages to their timeline.`, 'good');
  } catch (e) {
    if (el) el.disabled = false;
    if (done) await slOneFresh(id).catch(() => {});
    toast(done ? `${done} of ${sp.parts.length} were added. ${slWhy(e)}` : slWhy(e));
  }
};

/* ---------- the end of the day: today in numbers, counted by sales_figures, and what waits tomorrow ----------
   Drawn on Today once the working day is over (the hours under Stages and settings). It is the person's own:
   a setter's row is theirs, since the database answers a seat with their own figures; the owner of a team
   also gets a line a person. Nothing is drawn with nothing behind it, and it is never the sample's. */
async function slnDayLoad(key) {
  if (SLN.dayBusy === key) return;
  SLN.dayBusy = key;
  try {
    const api = await slApi(),
      d = today(),
      all = await api.salesFigures(SLS.ws, d, d, ''),
      by = slOwner() && slTeam() ? await api.salesFigures(SLS.ws, d, d, 'setter').catch(() => null) : null;
    SLN.day = { key, x: srTotal(all.rows), by: by ? by.rows || [] : [] };
  } catch (e) {
    SLN.day = { key, x: null, by: [] };
  }
  SLN.dayBusy = '';
  if (S.tab === 'biz' && (snOn() || slView() === 'today')) render();
}
function slnDayCard() {
  if (SLS.sample || !SLS.leads.length) return '';
  const now = new Date(),
    hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  if (!dayOver(replySet(SLS.settings), hhmm)) return '';
  const key = [SLS.ws, today()].join('|');
  if (!SLN.day || SLN.day.key !== key) {
    slnDayLoad(key);
    if (!SLN.day) return '';
  }
  const tmr = plusDay(today(), 1),
    tasks = SLS.leads.filter(l => l.next && l.next.due === tmr).length,
    calls = slcCalls().filter(c => !c.cancelledAt && zoneParts(c.at, slcMyTz()).date === tmr).length,
    lines = dayLines(SLN.day.x, { cash: slrCash(), money: n => moneyWords(n, slCur()) }),
    left = tomorrowWords(tasks, calls);
  if (!lines.length && !left) return '';
  const people = (SLN.day.by || [])
    .map(r => [r.k ? slWho(r.k) : 'Nobody yet', dayLines(r, {})])
    .filter(([, l]) => l.length);
  return `<section class="card stack sln-day" id="slnDay"><div class="between"><h2>Today in numbers</h2><button class="link" data-act="slView" data-v="report">The report</button></div>
    ${lines.length ? `<div class="sln-day-row">${lines.map(l => `<div class="slf-c" data-k="${l.k}"><b class="tn">${esc(l.n)}</b><span class="tiny muted">${esc(l.w)}${l.k === 'cash' ? ' <i class="slf-m">Typed in</i>' : ''}</span></div>`).join('')}</div>` : '<p class="small muted">Nothing new came in or moved today.</p>'}
    ${people.length > 1 ? `<div class="sln-day-by" id="slnDayBy">${people.map(([w, l]) => `<p class="small"><b>${esc(w)}</b> <span class="muted">${esc(l.map(x => x.n + ' ' + x.w).join(', '))}</span></p>`).join('')}</div>` : ''}
    ${left ? `<p class="small" id="slnDayLeft">For tomorrow: ${esc(left)}.</p>` : ''}</section>`;
}

/* ---------- referred by a client ----------
   Which client sent a lead is the owner's own note, kept on their record of that client (rec.refs, lead ids):
   never sent to the lead, the client, a setter or closer, or Ember AI. A client's Notes tab says how many. */
const slnRefOn = () => slOwner() && !SLS.sample && typeof CO === 'object' && !!CO && !!CO.clients;
function slnRefField(l) {
  if (!slnRefOn() || l.src !== 'client') return '';
  const cur = slRefOf(CO.clients, l.id),
    list = clientList()
      .filter(c => c.kind !== 'me' && c.kind !== 'sample' && !c.self)
      .sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) return '';
  return `<label class="f sl-df" id="slRefBox">Which client sent them<select class="inp" id="slRefBy" data-on="slnRefBy" data-id="${esc(l.id)}"><option value="">Not said</option>${list.map(c => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><p class="tiny muted">Only you see this. Neither of them is told.</p>`;
}
I.slnRefBy = el => {
  if (!slnRefOn()) return;
  if (el.value) recOf(el.value);
  if (slRefPut(CO.clients, el.dataset.id, el.value)) {
    saveCO();
    toast(el.value ? 'Noted.' : 'Taken off.');
  }
};
/* once the pipeline is read: a lead that is gone is forgotten here too */
function slnRefTidy() {
  if (!slnRefOn() || !SLS.at) return;
  if (
    slRefPrune(
      CO.clients,
      SLS.leads.map(l => l.id),
    )
  )
    saveCO();
}
/* on a client's Notes tab, for the coach alone */
function slnRefLine(c) {
  const rec = typeof CO === 'object' && CO && CO.clients ? CO.clients[c.id] : null,
    n = rec && Array.isArray(rec.refs) ? rec.refs.length : 0;
  if (!n || c.kind === 'sample' || !guided()) return '';
  return `<p class="small" id="cvRefs"><b>${esc(slRefWords(n))}</b> <button class="link" data-act="slOpen" data-src="client">See who came from clients</button><br><span class="tiny muted">Your own note from Sales. ${esc(String(c.name || '').split(' ')[0])} is not told.</span></p>`;
}
