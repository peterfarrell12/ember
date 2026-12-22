/* ================= Sales: calls and the lead's side (round 2) =================
   Calls a lead can book, and what the team does with them: the Calls view, booking for a lead, moving and
   calling off, saying whether they showed, the words to send about a call, qualifying answers, forms sent to
   a lead by private link, and the owner's set-up of call types, hours, questions, forms and the lead's own
   pages. The rules are in salescalls.js, the database's side in 20270123100000_sales_calls.sql and the
   pages a lead sees, which need no account, in src/lead-page.js.

   - Open times come from the server (sales_times), so the team's sheet and a lead's page never disagree.
     Someone in the team may also book any other time, since they have spoken to the person, but never on
     top of another call.
   - Ember sends nothing to a lead. After a booking the team is given the words to paste into whatever they
     talk in, with the lead's own link to move or cancel once the lead's pages are open.
   - The lead's pages are off for everyone while Ember's owner has them off; the words people agree to on
     them are LEAD_CONSENT (ember_settings 'sales_public', on since 16 December 2026). With it off a coach
     sets everything up and is told so.
   - Questions for a lead are about goals, never health: a lead has agreed to nothing yet. */
const SLC = {
  bk: null, // the booking sheet: { lead, call, type, day, times, at, any, busy }
  ed: null, // the set-up being edited, a copy
  tab: 'types',
  open: -1, // the call type opened in the editor
  fopen: -1, // the form opened in the editor
  forms: {}, // lead id -> the forms sent to them
  state: null, // sales_pub_state: { live, on, slug }
  words: null, // the words sheet: { call, kind, key }
};
/* the reader's own clock, for saying when; the owner's, for which day a call falls on */
const slcMyTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Dublin';
  } catch {
    return 'Europe/Dublin';
  }
};
const slcTz = () => callsOf(SLS.settings).tz;
const slcCalls = () => SLS.calls || [];
const slcCall = id => slcCalls().find(c => c.id === id) || null;
const slcBase = () => siteBase();
Object.assign(SL_WHY, {
  no_type: 'That kind of call is no longer there.',
  no_time: 'Choose a time that is still to come.',
  taken: 'There is already a call then. Choose another time.',
  closed: 'That can no longer be changed.',
  too_soon: 'You can say how it went once the call has started.',
  no_screening: 'A health screening is not sent to a lead. Send it once they are your client.',
  bad_form: 'That form has no questions yet.',
  too_many: 'They already have five forms waiting. Take one back first.',
});
async function slcState() {
  try {
    SLC.state = await (await slApi()).salesPubState(SLS.ws);
  } catch (e) {
    SLC.state = SLC.state || { live: false, on: false, slug: '' };
  }
  return SLC.state;
}
const slcMins = m => (m >= 60 && m % 60 === 0 ? m / 60 + (m === 60 ? ' hour' : ' hours') : m + ' min');

/* ---------- the Calls view ---------- */
function slcRow(c, grp) {
  const l = slLead(c.lead),
    over = grp === 'needs',
    off = grp === 'off',
    soon = !over && !off && new Date(c.at).getTime() - Date.now() < 36e5,
    who = slTeam() && c.closer ? slWho(c.closer) : '';
  return `<div class="slc-r ${over ? 'over' : ''} ${off ? 'off' : ''}" data-call="${esc(c.id)}">
    <button class="slc-r-m" data-act="slLeadOpen" data-id="${esc(c.lead)}" ${l ? '' : 'disabled'}>
      <span class="slc-when tn">${esc(callWhen(c.at, slcMyTz()))}</span>
      <span class="slc-who"><b class="ell">${esc(c.name || (l ? leadName(l) : 'Someone'))}</b><span class="tiny muted ell">${esc(c.n)} · ${slcMins(c.mins)}${who ? ' · ' + esc(who) : ''}${c.by === 'lead' ? ' · booked by them' : ''}${off ? ' · called off' + (c.cancelledBy === 'lead' ? ' by them' : '') : ''}</span></span>
      ${l ? slPill(l) : ''}
    </button>
    <div class="slc-r-a">${
      over
        ? `<button class="btn sm" data-act="slCallOpen" data-id="${esc(c.id)}">How did it go?</button><button class="btn sm ghost" data-act="slcWent" data-id="${esc(c.id)}" data-o="no_show">No show</button>`
        : off
          ? `<button class="btn sm ghost" data-act="slBook" data-lead="${esc(c.lead)}">Book again</button>`
          : `${c.link ? `<a class="btn sm ${soon ? 'ember' : 'ghost'}" href="${esc(c.link)}" target="_blank" rel="noopener noreferrer">${ic('video')} Join</a>` : bookedElsewhere(c.type) ? '' : callBtn('sales', SLS.sample ? '' : c.id, c.at, c.mins, 'Start')}${soon ? `<button class="btn sm ghost" data-act="slCallOpen" data-id="${esc(c.id)}">Open</button>` : ''}<button class="icon-btn" data-act="slcMenu" data-id="${esc(c.id)}" aria-label="More for this call">${ic('more')}</button>`
    }</div></div>`;
}
function slCalls() {
  const g = callGroups(slcCalls(), { tz: slcMyTz() }),
    any = CALL_GROUPS.some(([k]) => g[k].length),
    types = callTypes(SLS.settings);
  if (!types.length && !slcCalls().length)
    return `<section class="card stack" id="slcEmpty"><h2>Calls</h2><p class="small">Book a call with a lead and it is here: who, when, the link to join, and whether they showed. ${slOwner() ? 'Start by saying what kind of call you offer and when you take them.' : 'The owner sets up the kinds of call first.'}</p>${slOwner() ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ember" data-act="slcStart" id="slcStart">Use a 30 minute intro call, weekdays 9 to 5</button><button class="btn ghost" data-act="slCallsEd">Set it up my way</button></div>` : ''}</section>`;
  return `<div id="slCalls" class="stack">${
    any
      ? CALL_GROUPS.filter(([k]) => g[k].length)
          .map(
            ([k, title, sub]) =>
              `<section class="card stack slc-g" data-g="${k}"><div><h2>${title} <span class="muted tn">${g[k].length}</span></h2>${sub ? `<p class="tiny muted">${sub}</p>` : ''}</div><div class="slc-rows">${g[k].map(c => slcRow(c, k)).join('')}</div></section>`,
          )
          .join('')
      : `<section class="card"><p class="empty">No calls booked. Open a lead and choose Book a call.</p></section>`
  }<p class="tiny muted slc-tz">Times are in ${esc(tzWords(slcMyTz()))}, yours on this device.${slOwner() ? ` <button class="link" data-act="slCallsEd">${ic('sliders')} Calls, booking and forms</button>` : ''}</p></div>`;
}
/* on Today: calls people booked themselves this week, still to come (today's are in the card below). A lead who
   was already in the pipeline moves no stage when they book, so this is where the booking is seen. */
function slcBookedCard() {
  const today = new Set(callGroups(slcCalls(), { tz: slcMyTz() }).today.map(c => c.id)),
    rows = freshBookings(slcCalls())
      .filter(c => !today.has(c.id))
      .map(c => slcRow(c, 'later'));
  if (!rows.length) return '';
  return `<section class="card stack slc-g" id="slcBooked"><div class="between"><h2>Just booked <span class="muted tn">${rows.length}</span></h2><button class="link" data-act="slView" data-v="calls">All calls</button></div><p class="tiny muted">Booked by them in the last week.</p><div class="slc-rows">${rows.join('')}</div></section>`;
}
/* on Today: what is over with no outcome, and today's calls */
function slcTodayCard() {
  // a call "Did they show?" is asking about just above is not asked about a second time here
  const asked = new Set(showAsks(slcCalls(), Date.now(), SLN.late).map(c => c.id)),
    g = callGroups(slcCalls(), { tz: slcMyTz() }),
    rows = [...g.needs.map(c => [c, 'needs']), ...g.today.map(c => [c, 'today'])]
      .filter(([c]) => !asked.has(c.id))
      .map(([c, k]) => slcRow(c, k));
  if (!rows.length) return '';
  return `<section class="card stack slc-g" id="slcToday"><div class="between"><h2>Calls <span class="muted tn">${rows.length}</span></h2><button class="link" data-act="slView" data-v="calls">All calls</button></div><div class="slc-rows">${rows.join('')}</div></section>`;
}
A.slcStart = async (d, el) => {
  if (!slOwner()) return;
  if (el) el.disabled = true;
  try {
    await (
      await slApi()
    ).salesSettingsSave({
      ...SLS.settings,
      calls: { tz: slcMyTz(), week: WEEK_STARTER(), off: [], types: [CALL_STARTER()] },
    });
    await slLoad(true);
    render();
    toast('Set up. Open a lead and choose Book a call.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
A.slcMenu = ({ id }, el) => {
  const c = slcCall(id);
  if (!c) return;
  // one booked in Calendly or Cal.com is moved and called off there, and follows here
  const away = bookedElsewhere(c.type) ? (connTool(c.type) || {}).n : '';
  if (away) {
    openMenu(el, [
      { label: 'Open the call screen', act: 'slCallOpen', data: { id: c.id } },
      { label: `Move or call off in ${away}`, act: 'slcAway', data: { id: c.id } },
      { label: 'A reminder to send', act: 'slcWords', data: { id: c.id, kind: 'tomorrow' } },
      { label: 'Take it off Ember only', act: 'slcOffAsk', data: { id: c.id } },
    ]);
    return;
  }
  openMenu(el, [
    { label: 'Open the call screen', act: 'slCallOpen', data: { id: c.id } },
    { label: 'Move it', act: 'slBook', data: { lead: c.lead, call: c.id } },
    { label: 'Words to send them', act: 'slcWords', data: { id: c.id, kind: 'booked' } },
    { label: 'A reminder to send', act: 'slcWords', data: { id: c.id, kind: 'tomorrow' } },
    { label: 'Call it off', act: 'slcOffAsk', data: { id: c.id } },
  ]);
};
A.slcAway = ({ id }) => {
  const c = slcCall(id),
    n = c && (connTool(c.type) || {}).n;
  if (n) toast(`They booked this in ${n}. Move or cancel it there: they are told by ${n}, and it changes here.`);
};
A.slcWent = async ({ id, o }, el) => {
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesCallOutcome(id, o || null);
    const c = slcCall(id);
    if (c) delete SLS.one[c.lead];
    await slLoad(true);
    if (c && SLS.open === c.lead) await slOneLoad(c.lead, true);
    render();
    if (!o) {
      // the words to send after a no show no longer hold
      if ($('#slnRb')) closeAll();
      toast('Taken back. They are where they were.');
    } else
      toast(
        o === 'showed' ? 'Marked as showed.' : 'Marked as a no show. A task to book again is on their page.',
        o === 'showed' ? 'good' : '',
        { act: 'slcWent', label: 'Undo', data: { id, o: '' } },
      );
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
A.slcOffAsk = ({ id }) => {
  const c = slcCall(id);
  if (!c) return;
  openSheet(
    `${sh('Call it off')}<div class="sheet-b stack"><p class="small">${esc(c.name || 'They')}: ${esc(c.n)}, ${esc(callWhen(c.at, slcMyTz()))}. ${bookedElsewhere(c.type) ? `It is taken off Ember only. The booking in ${esc((connTool(c.type) || {}).n)} still stands, so cancel it there as well.` : 'The time is freed and they go back to the people you are talking to. Ember tells them nothing: you are given the words to send.'}</p><label class="f">Why, if it helps<input class="inp" id="slcOffWhy" maxlength="120" placeholder="Such as: they asked to leave it for now"></label></div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep it</button><button class="btn ember" data-act="slcOffGo" data-id="${esc(id)}" id="slcOffGo">Call it off</button></div>`,
  );
};
A.slcOffGo = async ({ id }, el) => {
  const c = slcCall(id);
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesCallCancel(id, ($('#slcOffWhy').value || '').trim());
    if (c) delete SLS.one[c.lead];
    closeAll();
    await slLoad(true);
    render();
    if (c) slcWordsOpen({ ...c, cancelledAt: 1 }, 'off');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- booking, and moving, a call for a lead ---------- */
A.slBook = async ({ lead, call, to }) => {
  const l = slLead(lead),
    types = callTypes(SLS.settings),
    moving = call ? slcCall(call) : null;
  if (!l) return;
  if (!types.length && !moving)
    return openSheet(
      `${sh('Book a call')}<div class="sheet-b stack"><p class="small">${slOwner() ? 'Say what kind of call you offer and when you take them, once. After that booking is two taps.' : 'The owner of this pipeline has not set up a kind of call yet. Ask them to, under Calls.'}</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Not now</button>${slOwner() ? `<button class="btn ember" data-act="slCallsEd">Set up calls</button>` : ''}</div>`,
    );
  SLC.bk = {
    lead,
    call: moving ? moving.id : '',
    to: to || '',
    type: moving ? moving.type : types[0].id,
    day: '',
    times: null,
    at: '',
    any: false,
    busy: false,
  };
  openSheet(
    `${sh(moving ? 'Move the call' : 'Book a call with ' + l.first)}<div class="sheet-b stack" id="slcBk"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slcBkGo" id="slcBkGo" disabled>${moving ? 'Move it' : 'Book it'}</button></div>`,
  );
  slcBkDraw();
  slcBkLoad();
};
async function slcBkLoad() {
  const bk = SLC.bk,
    t = callsOf(SLS.settings).types.find(x => x.id === bk.type),
    from = zoneParts(Date.now(), slcTz()).date;
  bk.times = null;
  slcBkDraw();
  try {
    bk.times =
      (await (await slApi()).salesTimes(SLS.ws, bk.type, from, plusDay(from, t ? t.ahead : 21), bk.call || null)) || [];
  } catch (e) {
    bk.times = [];
  }
  if (SLC.bk !== bk) return;
  const days = slcBkDays();
  bk.day = days.includes(bk.day) ? bk.day : days[0] || '';
  slcBkDraw();
}
/* the days with something open, as the reader's own calendar has them */
const slcBkDays = () => [...new Set((SLC.bk.times || []).map(t => zoneParts(t, slcMyTz()).date))];
/* A sheet drawn again in place keeps the keyboard where it was, and a strip of days or tabs where it stood,
   with the chosen one in view. Returns what to call once the new markup is in. */
function slcHold(box) {
  const CAN = 'button, input, textarea, select, a[href]',
    a = document.activeElement,
    inside = !!a && box.contains(a),
    id = inside && a.id ? a.id : '',
    at = inside ? [...box.querySelectorAll(CAN)].indexOf(a) : -1,
    xs = [...box.querySelectorAll('[role="tablist"]')].map(e => e.scrollLeft);
  return () => {
    [...box.querySelectorAll('[role="tablist"]')].forEach((e, i) => {
      e.scrollLeft = xs[i] || 0;
      const on = e.querySelector('[aria-selected="true"]');
      if (!on) return;
      const r = on.getBoundingClientRect(),
        b = e.getBoundingClientRect();
      if (r.left < b.left) e.scrollLeft -= b.left - r.left + 8;
      else if (r.right > b.right) e.scrollLeft += r.right - b.right + 8;
    });
    if (!inside) return;
    const el = (id && document.getElementById(id)) || box.querySelectorAll(CAN)[at];
    if (el && !el.disabled && box.contains(el)) el.focus({ preventScroll: true });
  };
}
function slcBkDraw() {
  const box = $('#slcBk'),
    bk = SLC.bk;
  if (!box || !bk) return;
  const back = slcHold(box);
  const l = slLead(bk.lead),
    types = callTypes(SLS.settings),
    t = callsOf(SLS.settings).types.find(x => x.id === bk.type),
    days = slcBkDays(),
    mine = slcMyTz(),
    theirs = l && l.tz && slTzOk(l.tz) && l.tz !== mine ? l.tz : '',
    times = (bk.times || []).filter(x => zoneParts(x, mine).date === bk.day);
  box.innerHTML = `${
    !bk.call && types.length > 1
      ? `<div class="sl-picks" id="slcBkTypes">${types.map(x => `<button class="sl-pick" data-act="slcBkType" data-t="${esc(x.id)}" aria-pressed="${x.id === bk.type}">${esc(x.n)} · ${slcMins(x.mins)}</button>`).join('')}</div>`
      : t
        ? `<p class="small muted">${esc(t.n)} · ${slcMins(t.mins)}${t.where ? ' · ' + esc(t.where) : ''}</p>`
        : ''
  }
  ${
    bk.any
      ? `<div class="sl-two"><label class="f">Day<input class="inp" type="date" id="slcAnyDay" data-on="slcAny" min="${today()}" value="${esc(bk.anyDay || today())}"></label><label class="f">Time<input class="inp" type="time" id="slcAnyTm" data-on="slcAny" step="300" value="${esc(bk.anyTm || '')}"></label></div><p class="tiny muted">Any time you have agreed with them, in ${esc(tzWords(mine))}. Ember still stops two calls landing on each other. <button class="link" data-act="slcBkAny">Back to the open times</button></p>`
      : bk.times === null
        ? `<p class="empty">Finding the open times.</p>`
        : !days.length
          ? `<p class="small" id="slcBkNone">${bk.call && !t ? 'This kind of call is no longer offered, so it has no open times' : `Nothing is open in the next ${t ? t.ahead : 21} days${hasHours(SLS.settings) ? '' : ', because no hours are set yet'}`}. <button class="link" data-act="slcBkAny">Choose any time</button>${slOwner() ? ` or <button class="link" data-act="slCallsEd" data-tab="hours">set your hours</button>` : ''}.</p>`
          : `<div class="slc-days" id="slcBkDays" role="tablist" aria-label="Day">${days
              .slice(0, 21)
              .map(
                d =>
                  `<button class="slc-day" role="tab" data-act="slcBkDay" data-d="${d}" aria-selected="${d === bk.day}"><span>${esc(dayWords(d).split(' ')[0])}</span><b>${esc(dayWords(d).split(' ').slice(1).join(' '))}</b></button>`,
              )
              .join('')}</div>
            <div class="slc-times" id="slcBkTimes">${times
              .map(
                x =>
                  `<button class="slc-time" data-act="slcBkAt" data-at="${esc(x)}" aria-pressed="${x === bk.at}"><b class="tn">${zoneParts(x, mine).tm}</b>${theirs ? `<span class="tiny muted tn">${zoneParts(x, theirs).tm} for them</span>` : ''}</button>`,
              )
              .join('')}</div>
            <p class="tiny muted">In ${esc(tzWords(mine))}${theirs ? `; ${esc(l.first)} is on ${esc(tzWords(theirs))}` : ''}. <button class="link" data-act="slcBkAny">Another time</button></p>`
  }`;
  back();
  const go = $('#slcBkGo');
  if (go) go.disabled = !bk.at || bk.busy;
}
A.slcBkType = ({ t }) => {
  Object.assign(SLC.bk, { type: t, at: '', day: '' });
  slcBkLoad();
};
A.slcBkDay = ({ d }) => {
  Object.assign(SLC.bk, { day: d, at: '' });
  slcBkDraw();
};
A.slcBkAt = ({ at }) => {
  SLC.bk.at = at;
  slcBkDraw();
};
A.slcBkAny = () => {
  Object.assign(SLC.bk, { any: !SLC.bk.any, at: '' });
  slcBkDraw();
};
I.slcAny = () => {
  const bk = SLC.bk,
    d = $('#slcAnyDay').value,
    tm = $('#slcAnyTm').value;
  Object.assign(bk, { anyDay: d, anyTm: tm });
  bk.at = d && tm ? new Date(zoneTime(d, tm, slcMyTz())).toISOString() : '';
  const go = $('#slcBkGo');
  if (go) go.disabled = !bk.at;
};
A.slcBkGo = async (d, el) => {
  const bk = SLC.bk;
  if (!bk || !bk.at || bk.busy) return;
  bk.busy = true;
  if (el) el.disabled = true;
  try {
    const api = await slApi();
    let id = bk.call;
    if (bk.call) await api.salesCallMove(bk.call, bk.at);
    else id = await api.salesCallBook(bk.lead, { type: bk.type, at: bk.at });
    closeAll();
    // read before the words to paste open over the page: nothing redraws under a sheet
    await Promise.all([slLoad(true), SLS.open === bk.lead ? slOneLoad(bk.lead, true) : delete SLS.one[bk.lead]]);
    render();
    const c = slcCall(id);
    if (c) slcWordsOpen(c, bk.call ? 'moved' : 'booked');
    else toast(bk.call ? 'Moved.' : 'Booked.', 'good');
  } catch (e) {
    bk.busy = false;
    if (e && e.code === 'taken' && !bk.any) {
      bk.at = '';
      await slcBkLoad();
    }
    slcBkDraw();
    toast(slWhy(e));
  }
};

/* ---------- the words to send about a call ---------- */
A.slcWords = ({ id, kind }) => {
  const c = slcCall(id);
  if (c) slcWordsOpen(c, kind || 'booked');
};
function slcWordsOpen(c, kind) {
  SLC.words = { call: c, kind, key: '' };
  const l = slLead(c.lead);
  openSheet(
    `${sh(kind === 'off' ? 'Called off' : kind === 'moved' ? 'Moved' : kind === 'tomorrow' ? 'A reminder to send' : 'Booked')}<div class="sheet-b stack" id="slcWd"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Done</button><button class="btn ember" data-act="slcWdCopy" id="slcWdCopy">${ic('copy')} Copy the words</button></div>`,
  );
  slcWdDraw();
  // their own link to move or cancel it, once the lead's pages are open
  if (kind !== 'off' && !SLS.sample && l)
    slcState().then(async st => {
      if (!st.live || SLC.words.call !== c) return;
      try {
        SLC.words.key = await (await slApi()).salesCallKey(c.id);
        slcWdDraw();
      } catch (e) {
        /* the words stand without it */
      }
    });
}
function slcWdText() {
  const w = SLC.words,
    c = w.call,
    l = slLead(c.lead);
  return callWords(w.kind, {
    first: l ? l.first : 'there',
    n: c.n,
    at: c.at,
    mins: c.mins,
    tz: l && l.tz && slTzOk(l.tz) ? l.tz : slcTz(),
    link: c.link,
    own: w.key ? callLink(slcBase(), w.key) : '',
  });
}
function slcWdDraw() {
  const box = $('#slcWd'),
    w = SLC.words;
  if (!box || !w) return;
  const c = w.call,
    l = slLead(c.lead),
    words = slcWdText(),
    ways = l ? openChat(l, words) : [];
  box.innerHTML = `<p class="small">${w.kind === 'off' ? '' : `<b>${esc(c.n)}</b>, ${esc(callWhen(c.at, slcMyTz()))}. `}Ember sends them nothing. These are words to send yourself, with the time said in ${l && l.tz && slTzOk(l.tz) ? 'their own time zone' : esc(tzWords(slcTz()))}.</p>
    <textarea class="inp" id="slcWdT" rows="5" aria-label="The words to send">${esc(words)}</textarea>
    ${ways.length ? `<div class="sl-ways">${ways.map(x => `<a class="btn sm ghost" href="${esc(x.href)}" target="_blank" rel="noopener noreferrer" data-act="slChatWent" data-id="${esc(l.id)}" data-ch="${x.ch}">${esc(x.label)}</a>`).join('')}</div>` : ''}
    ${w.key ? `<p class="tiny muted">The last link is theirs alone: it opens this one call so they can move or cancel it.</p>` : ''}`;
}
A.slcWdCopy = () => copyText(($('#slcWdT') || {}).value || slcWdText(), 'Copied. Paste it into the chat.');

/* ---------- on a lead's page: their calls, their answers, their forms ---------- */
function slcLeadCard(l) {
  const mine = slcCalls().filter(c => c.lead === l.id),
    now = Date.now(),
    up = mine.filter(c => !c.cancelledAt && !c.outcome && new Date(c.at).getTime() + c.mins * 6e4 > now),
    over = mine.filter(c => !c.cancelledAt && !c.outcome && new Date(c.at).getTime() + c.mins * 6e4 <= now),
    past = mine.filter(c => c.outcome || c.cancelledAt).slice(-3);
  return `<section class="card stack" id="slcLead"><div class="between"><h2>Calls</h2><button class="btn sm ${up.length ? 'ghost' : ''}" data-act="slBook" data-lead="${esc(l.id)}" id="slcBookBtn">${ic('cal')} Book a call</button></div>
    ${
      up.length || over.length
        ? `<div class="slc-rows">${over.map(c => slcRow(c, 'needs')).join('')}${up.map(c => slcRow(c, 'up')).join('')}</div>`
        : `<p class="small muted">No call booked.</p>`
    }${past.length ? `<div class="slx-past" id="slcPast">${past.map(c => `<button class="link" data-act="slCallOpen" data-id="${esc(c.id)}">${esc(`${c.n}, ${callWhen(c.at, slcMyTz())}: ${c.cancelledAt ? 'called off' : c.outcome === 'showed' ? (c.result ? slResultWords(c.result).toLowerCase() : l.kind === 'showed' ? 'showed, no result yet' : 'showed') : 'no show'}`)}</button>`).join('')}</div>` : ''}</section>`;
}
/* the fit mark on a lead's page: the word, and which answers counted one tap away */
function slcFitMark(l, qs) {
  const m = fitMark(l.qual, fitOf(SLS.settings, qs), qs);
  if (!m) return '<div id="slFit" hidden></div>';
  return `<details class="sl-fit" id="slFit" data-k="${m.k}"><summary><span class="pill sl-fit-p" data-k="${m.k}">${FIT_WORDS[m.k]}</span><span class="tiny muted">${m.hit} of ${m.of} ${ic('chev-d')}</span></summary><ul class="sl-fit-l">${m.rows
    .map(
      r =>
        `<li><span>${esc(r.q)}</span><span class="tiny ${r.ok ? '' : 'muted'}">${r.ok == null ? 'Not answered yet' : `${esc(r.a)}: ${r.ok ? 'counts' : `does not count (a good fit answers ${esc(r.wants)})`}`}</span></li>`,
    )
    .join('')}</ul><p class="tiny muted">${esc(slTeam() ? FIT_NOTE : FIT_NOTE_SOLO)}</p></details>`;
}
function slcQualCard(l) {
  const qs = qualOf(SLS.settings);
  if (!qs.length) return '';
  const a = l.qual || {};
  return `<section class="card stack" id="slcQual"><h2>Qualifying answers</h2>${slcFitMark(l, qs)}${qs
    .map(q => {
      const v = a[q.id] == null ? '' : String(a[q.id]),
        at = `data-on="slcQual" data-id="${esc(l.id)}" data-q="${esc(q.id)}"`;
      return `<label class="f">${esc(q.q)}${
        q.k === 'pick'
          ? `<select class="inp" ${at}><option value=""></option>${q.o.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
          : q.k === 'yn'
            ? `<select class="inp" ${at}><option value=""></option><option value="yes" ${v === 'yes' ? 'selected' : ''}>Yes</option><option value="no" ${v === 'no' ? 'selected' : ''}>No</option></select>`
            : q.k === 'long'
              ? `<textarea class="inp" rows="2" maxlength="1200" ${at}>${esc(v)}</textarea>`
              : `<input class="inp" ${q.k === 'num' ? 'inputmode="decimal"' : ''} maxlength="300" value="${esc(v)}" ${at}>`
      }</label>`;
    })
    .join(
      '',
    )}<p class="tiny muted" id="slcQualSaved">Saved as you leave each one. Keep health details out of here.</p></section>`;
}
/* an answer is saved when its field is left */
document.addEventListener(
  'change',
  async e => {
    const el = /** @type {any} */ (e.target);
    if (!el || !el.matches || !el.matches('#slcQual [data-q]')) return;
    const l = slLead(el.dataset.id),
      qs = qualOf(SLS.settings);
    if (!l) return;
    const qual = answersClean(qs, { ...(l.qual || {}), [el.dataset.q]: el.value });
    try {
      await (await slApi()).salesLeadSave(SLS.ws, l.id, { qual });
      l.qual = qual;
      const fit = $('#slFit');
      if (fit) fit.outerHTML = slcFitMark(l, qs);
      const note = $('#slcQualSaved');
      if (note) note.textContent = 'Saved.';
    } catch (err) {
      toast(slWhy(err));
    }
  },
  true,
);
I.slcQual = () => {};
async function slcFormsLoad(id, quiet) {
  try {
    SLC.forms[id] = (await (await slApi()).salesForms(SLS.ws, id)) || [];
  } catch (e) {
    SLC.forms[id] = SLC.forms[id] || [];
  }
  if (!quiet && SLS.open === id) slRedraw();
}
function slcFormsCard(l) {
  const have = leadFormsOf(SLS.settings),
    sent = SLC.forms[l.id];
  if (sent === undefined) slcFormsLoad(l.id);
  if (!have.length && !(sent || []).length && !slOwner()) return '';
  return `<section class="card stack" id="slcForms"><div class="between"><h2>Forms</h2>${have.length ? `<button class="btn sm ghost" data-act="slcFormPick" data-lead="${esc(l.id)}" id="slcFormBtn">${ic('send')} Send a form</button>` : ''}</div>
    ${
      (sent || []).length
        ? `<div class="slc-forms">${sent
            .map(
              f =>
                `<div class="slc-form"><button class="slc-form-b" data-act="slcFormOpen" data-lead="${esc(l.id)}" data-id="${esc(f.id)}"><b class="ell">${esc(f.form.title)}</b><span class="tiny ${f.answeredAt ? '' : 'muted'}">${f.answeredAt ? 'Answered ' + esc(inDate(leadDay(f.answeredAt))) : f.openedAt ? 'Opened, not answered yet' : 'Sent ' + esc(inDate(leadDay(f.at))) + ', not opened yet'}</span></button>${f.answeredAt ? '' : `<button class="icon-btn" data-act="slcFormDrop" data-lead="${esc(l.id)}" data-id="${esc(f.id)}" aria-label="Take this form back">${ic('x')}</button>`}</div>`,
            )
            .join('')}</div>`
        : `<p class="small muted">${have.length ? 'Nothing sent. A form goes to them as a private link, answered once, with no account.' : 'No form to send yet.'}${!have.length && slOwner() ? ` <button class="link" data-act="slCallsEd" data-tab="forms">Make one</button>` : ''}</p>`
    }</section>`;
}
A.slcFormPick = ({ lead }, el) => {
  const have = leadFormsOf(SLS.settings);
  if (have.length === 1) return A.slcFormSend({ lead, fid: have[0].fid });
  openMenu(
    el,
    have.map(f => ({ label: f.title, act: 'slcFormSend', data: { lead, fid: f.fid } })),
  );
};
A.slcFormSend = async ({ lead, fid }) => {
  const f = leadFormsOf(SLS.settings).find(x => x.fid === fid),
    l = slLead(lead);
  if (!f || !l) return;
  try {
    const r = await (await slApi()).salesFormSend(lead, f),
      st = SLS.sample ? { live: false } : await slcState(),
      link = formLink(slcBase(), r.key),
      words = `Hi ${l.first}, before we talk, could you answer a few questions? It takes about five minutes: ${link}`;
    await Promise.all([slcFormsLoad(lead, true), SLS.open === lead ? slOneLoad(lead, true) : delete SLS.one[lead]]);
    render();
    openSheet(
      `${sh(f.title + ' for ' + l.first)}<div class="sheet-b stack"><p class="small">This link is theirs alone and is shown once. Ember sends them nothing: copy the words and send them yourself.</p>${st.live ? '' : `<div class="banner" id="slcNotLive">${ic('lock')}<span>${SLS.sample ? 'A sample: this link opens nothing.' : 'The link will not open yet. Ember has the pages a lead sees switched off for now; you are told here when they open.'}</span></div>`}<textarea class="inp" id="slcFmT" rows="4" aria-label="The words to send">${esc(words)}</textarea></div><div class="sheet-f"><button class="btn ghost" data-act="close">Done</button><button class="btn ember" data-act="slcFmCopy" id="slcFmCopy">${ic('copy')} Copy the words</button></div>`,
    );
  } catch (e) {
    toast(slWhy(e));
  }
};
A.slcFmCopy = () => copyText(($('#slcFmT') || {}).value || '', 'Copied. Paste it into the chat.');
A.slcFormDrop = async ({ lead, id }) => {
  try {
    await (await slApi()).salesFormDrop(id);
    await slcFormsLoad(lead, true);
    render();
    toast('Taken back. Its link no longer opens.');
  } catch (e) {
    toast(slWhy(e));
  }
};
A.slcFormOpen = ({ lead, id }) => {
  const f = (SLC.forms[lead] || []).find(x => x.id === id),
    l = slLead(lead);
  if (!f) return;
  openSheet(
    `${sh(f.form.title + (l ? ': ' + leadName(l) : ''))}<div class="sheet-b stack" id="slcFormView">${
      f.answeredAt
        ? f.form.secs
            .map(
              s =>
                `${s.t ? `<div class="grp">${esc(s.t)}</div>` : ''}${s.qs.map(q => `<div class="slc-qa"><span class="tiny muted">${esc(q.q)}</span><p>${esc(answerWords(q, (f.answers || {})[q.id])) || '<span class="muted">No answer</span>'}</p></div>`).join('')}`,
            )
            .join('')
        : `<p class="small muted">Not answered yet. These are the questions they were sent.</p>${f.form.secs.map(s => `${s.t ? `<div class="grp">${esc(s.t)}</div>` : ''}${s.qs.map(q => `<p class="small">${esc(q.q)}</p>`).join('')}`).join('')}`
    }</div><div class="sheet-f"><button class="btn ghost" data-act="close">Close</button></div>`,
  );
};

/* ---------- the owner's set-up: call types, hours, questions, forms, the lead's pages ---------- */
const SLC_TABS = [
  ['types', 'Call types'],
  ['hours', 'Hours'],
  ['qs', 'Questions'],
  ['forms', 'Forms'],
  ['pages', "Lead's pages"],
];
A.slCallsEd = ({ tab } = {}) => {
  if (!slOwner()) return;
  closeAll();
  const c = callsOf(SLS.settings),
    pub = SLS.settings.pub || {};
  const fresh = JSON.stringify({
    calls: {
      ...c,
      mail: (SLS.settings.calls || {}).mail !== false,
      tz: (SLS.settings.calls || {}).tz ? c.tz : slcMyTz(),
    },
    qual: slcFitLay(qualOf(SLS.settings)),
    forms: leadFormsOf(SLS.settings),
    pub: {
      on: pub.on === true,
      form: pub.form === true,
      qs: Array.isArray(pub.qs) ? pub.qs : [],
      intro: String(pub.intro || ''),
      after: String(pub.after || ''),
      afterLink: String(pub.afterLink || ''),
    },
  });
  // closed without saving (Escape, the cross): what was changed is still here when the sheet is opened again
  SLC.kept = !!(SLC.ed && SLC.from === fresh && JSON.stringify(SLC.ed) !== fresh);
  if (!SLC.kept) {
    SLC.ed = JSON.parse(fresh);
    SLC.from = fresh;
    SLC.open = SLC.ed.calls.types.length === 1 ? 0 : -1;
    SLC.fopen = -1;
  }
  SLC.tab = SLC_TABS.some(t => t[0] === tab) ? tab : SLC.kept && SLC.tab ? SLC.tab : 'types';
  openSheet(
    `${sh('Calls, booking and forms')}<div class="sheet-b stack" id="slcEd"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slcEdSave" id="slcEdSave">Save</button></div>`,
  );
  slcEdDraw();
  if (!SLS.sample) slcState().then(() => SLC.tab === 'pages' && slcEdDraw());
};
/* a place in the copy being edited, by its path: "calls.types.0.n" */
const slcAt = path => {
  const keys = path.split('.'),
    last = keys.pop();
  let o = SLC.ed;
  for (const k of keys) o = o[k];
  return [o, last];
};
I.slcSet = el => {
  const [o, k] = slcAt(el.dataset.p);
  o[k] = el.dataset.list
    ? el.value
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : el.value;
};
A.slcFlip = ({ p }, el) => {
  const [o, k] = slcAt(p);
  o[k] = !o[k];
  if (el.dataset.draw) slcEdDraw();
  else el.setAttribute('aria-pressed', o[k]);
};
A.slcEdFresh = () => {
  SLC.ed = null;
  A.slCallsEd({ tab: SLC.tab });
};
A.slcTab = ({ t }) => {
  SLC.tab = t;
  slcEdDraw();
};
const slcSwitch = (p, label, on, draw) =>
  `<button class="chk" data-act="slcFlip" data-p="${p}" ${draw ? 'data-draw="1"' : ''} aria-pressed="${!!on}"><span class="tb"></span><span>${label}</span></button>`;
/* a short list of choices, with the figure already saved kept among them */
const slcPick = (list, v, words) =>
  [...new Set([...list, v].filter(n => Number.isFinite(n)))]
    .sort((a, b) => a - b)
    .map(n => `<option value="${n}" ${n === v ? 'selected' : ''}>${esc(words(n))}</option>`)
    .join('');
const slcIn = (p, v, more = '') =>
  `<input class="inp" data-on="slcSet" data-p="${p}" value="${esc(v == null ? '' : v)}" ${more}>`;
/* one question's row, wherever it is edited */
function slcQRow(p, q, i, n) {
  return `<div class="slc-q"><div class="slc-q-top"><input class="inp" data-on="slcSet" data-p="${p}.q" maxlength="200" value="${esc(q.q || '')}" placeholder="The question" aria-label="Question ${i + 1}"><button class="icon-btn" data-act="slcQDrop" data-p="${p}" aria-label="Remove this question">${ic('trash')}</button></div>
    <div class="slc-q-b"><select class="inp" data-on="slcQKind" data-p="${p}" aria-label="How question ${i + 1} is answered"${slcLinkFixed(q) ? ' disabled' : ''}>${LEAD_Q_KINDS.map(([k, w]) => `<option value="${k}" ${k === (q.k || 'text') ? 'selected' : ''}>${w}</option>`).join('')}</select>${slcSwitch(p + '.r', 'Needed', q.r)}</div>
    ${q.k === 'pick' && !slcLinkFixed(q) ? `<input class="inp" data-on="slcSet" data-list="1" data-p="${p}.o" value="${esc((q.o || []).join(', '))}" placeholder="The choices, with commas between" aria-label="Choices for question ${i + 1}">` : ''}${p.startsWith('qual.') ? slcLinkHtml(p, q, i) + slcFitHtml(q, i) : ''}</div>`;
}
/* a qualifying question can be linked to a part of a client's profile (LEAD_LINKS in formlink.js), so that when
   the lead becomes a client their coach can tick the answer into their own record. A linked question with fixed
   choices is asked with Ember's own, so the answer reads back exactly. Never a health question. */
const slcLinkFixed = q => LEAD_LINKS.includes(q.f) && !!FORM_LINKS[q.f].o;
function slcLinkHtml(p, q, i) {
  if (!guided()) return '';
  return `<label class="slc-link tiny muted">When they become a client, offer the answer for <select class="inp" data-on="slcQLink" data-p="${p}" aria-label="What question ${i + 1} fills in on a client's profile"><option value="">Nothing</option>${LEAD_LINKS.map(f => `<option value="${f}" ${q.f === f ? 'selected' : ''}>${esc(FORM_LINKS[f].l)}</option>`).join('')}</select></label>${slcLinkFixed(q) ? `<p class="tiny muted">Asked with Ember's own choices (${esc(FORM_LINKS[q.f].o.join(', '))}), so the answer can be copied exactly.</p>` : ''}`;
}
I.slcQLink = el => {
  const [o, k] = slcAt(el.dataset.p),
    q = o[k],
    f = el.value;
  if (f && SLC.ed.qual.some(x => x !== q && x.f === f)) {
    el.value = q.f || '';
    return toast('Another question already fills that in.');
  }
  if (f) q.f = f;
  else delete q.f;
  if (f && FORM_LINKS[f].o) {
    q.k = 'pick';
    q.o = FORM_LINKS[f].o.slice();
    if (q.fit) q.fit.ok = (q.fit.ok || []).filter(x => q.o.includes(x));
  }
  if (f && !String(q.q || '').trim()) q.q = FORM_LINKS[f].t;
  slcEdDraw();
};
/* what a good fit answers: up to three of the workspace's questions, kept apart from them (settings.fit) so
   it is never part of what a lead's page is given */
function slcFitLay(qs) {
  const rules = fitOf(SLS.settings, qs);
  return qs.map(q => {
    const f = rules.find(x => x.q === q.id);
    return f
      ? {
          ...q,
          fit: {
            on: true,
            ok: f.ok || [],
            min: f.min == null ? '' : String(f.min),
            max: f.max == null ? '' : String(f.max),
          },
        }
      : q;
  });
}
function slcFitHtml(q, i) {
  if (!FIT_KINDS.includes(q.k)) return '';
  const f = q.fit || {},
    on = f.on === true,
    used = SLC.ed.qual.filter(x => x.fit && x.fit.on && FIT_KINDS.includes(x.k)).length;
  if (!on && used >= FIT_MAX) return `<div class="slc-fit" id="slcFit${i}"></div>`;
  const opts =
    q.k === 'yn'
      ? [
          ['yes', 'Yes'],
          ['no', 'No'],
        ]
      : (q.o || []).map(o => [o, o]);
  return `<div class="slc-fit" id="slcFit${i}"><button class="sl-pick" data-act="slcFitOn" data-i="${i}" aria-pressed="${on}">Counts toward fit</button>${
    !on
      ? ''
      : q.k === 'num'
        ? `<span class="slc-fit-r"><span class="tiny muted">A good fit answers from</span><input class="inp" inputmode="decimal" maxlength="10" data-on="slcFitNum" data-i="${i}" data-k="min" value="${esc(f.min || '')}" aria-label="Lowest number that is a good fit, question ${i + 1}"><span class="tiny muted">to</span><input class="inp" inputmode="decimal" maxlength="10" data-on="slcFitNum" data-i="${i}" data-k="max" value="${esc(f.max || '')}" aria-label="Highest number that is a good fit, question ${i + 1}"></span>`
        : opts.length < 2
          ? `<span class="tiny muted">Add the choices first.</span>`
          : `<span class="slc-fit-r"><span class="tiny muted">A good fit answers</span>${opts.map(([v, w]) => `<button class="sl-pick" data-act="slcFitOk" data-i="${i}" data-v="${esc(v)}" aria-pressed="${(f.ok || []).includes(v)}">${esc(w)}</button>`).join('')}</span>`
  }</div>`;
}
A.slcFitOn = ({ i }) => {
  const q = SLC.ed.qual[+i];
  if (!q) return;
  q.fit = { ok: [], min: '', max: '', ...(q.fit || {}), on: !(q.fit && q.fit.on) };
  slcEdDraw();
};
A.slcFitOk = ({ i, v }, el) => {
  const q = SLC.ed.qual[+i];
  if (!q || !q.fit) return;
  const ok = q.fit.ok || [];
  q.fit.ok = ok.includes(v) ? ok.filter(x => x !== v) : [...ok, v];
  el.setAttribute('aria-pressed', String(q.fit.ok.includes(v)));
};
I.slcFitNum = el => {
  const q = SLC.ed.qual[+el.dataset.i];
  if (q && q.fit) q.fit[el.dataset.k] = el.value.trim();
};
/* the choices of a list were changed: its good-fit choices follow, without redrawing the sheet under a press */
document.addEventListener(
  'change',
  e => {
    const el = /** @type {any} */ (e.target);
    if (!el || !el.matches || !el.matches('#slcQs [data-list][data-p^="qual."]') || !SLC.ed) return;
    const i = +el.dataset.p.split('.')[1],
      q = SLC.ed.qual[i],
      box = $('#slcFit' + i);
    if (!q || !box) return;
    if (q.fit) q.fit.ok = (q.fit.ok || []).filter(o => (q.o || []).includes(o));
    box.outerHTML = slcFitHtml(q, i);
  },
  true,
);
I.slcQKind = el => {
  const [o, k] = slcAt(el.dataset.p);
  o[k].k = el.value;
  if (el.value === 'pick' && !Array.isArray(o[k].o)) o[k].o = [];
  slcEdDraw();
};
A.slcQDrop = ({ p }) => {
  const [o, k] = slcAt(p);
  o.splice(+k, 1);
  slcEdDraw();
};
A.slcQAdd = ({ p }) => {
  const [o, k] = slcAt(p);
  o[k].push({ id: 'q' + Math.random().toString(36).slice(2, 8), q: '', k: 'text' });
  slcEdDraw();
};
const SLC_DAYS = [
  [1, 'Monday'],
  [2, 'Tuesday'],
  [3, 'Wednesday'],
  [4, 'Thursday'],
  [5, 'Friday'],
  [6, 'Saturday'],
  [0, 'Sunday'],
];
function slcZones(cur) {
  let all = [];
  try {
    all = /** @type {any} */ (Intl).supportedValuesOf('timeZone');
  } catch {
    all = [
      'Europe/Dublin',
      'Europe/London',
      'Europe/Lisbon',
      'Europe/Madrid',
      'Europe/Paris',
      'Asia/Dubai',
      'America/New_York',
      'America/Los_Angeles',
      'Australia/Sydney',
    ];
  }
  if (!all.includes(cur)) all = [cur, ...all];
  return all.map(z => `<option ${z === cur ? 'selected' : ''}>${esc(z)}</option>`).join('');
}
function slcEdDraw() {
  const box = $('#slcEd'),
    ed = SLC.ed;
  if (!box || !ed) return;
  const back = slcHold(box);
  const tabs = `<div class="seg slc-tabs" role="tablist" aria-label="What to set up">${SLC_TABS.map(([k, w]) => `<button type="button" role="tab" data-act="slcTab" data-t="${k}" aria-selected="${SLC.tab === k}" aria-pressed="${SLC.tab === k}">${w}</button>`).join('')}</div>`;
  let body = '';
  if (SLC.tab === 'types') {
    body = `<p class="small muted">The kinds of call you take with a lead. Each has its own length and its own rules for when it can be booked.</p>
      <div class="slc-types" id="slcTypes">${ed.calls.types
        .map((t, i) => {
          const p = 'calls.types.' + i,
            open = SLC.open === i;
          return `<div class="slc-type ${open ? 'open' : ''}"><div class="slc-type-h"><button class="slc-type-n" data-act="slcTypeOpen" data-i="${i}" aria-expanded="${open}"><b>${esc(t.n || 'A call')}</b><span class="tiny muted">${slcMins(+t.mins || 30)}${t.on === false ? ' · switched off' : ''}${t.pub === false ? ' · only you can book it' : ''}</span></button><button class="icon-btn" data-act="slcTypeOpen" data-i="${i}" aria-label="${open ? 'Fold' : 'Open'}">${ic(open ? 'chev-u' : 'chev-d')}</button></div>
            ${
              open
                ? `<div class="slc-type-b stack">
              <label class="f">What it is called${slcIn(p + '.n', t.n, 'maxlength="40"')}</label>
              <div class="sl-two"><label class="f">Minutes${slcIn(p + '.mins', t.mins, 'inputmode="numeric" maxlength="3"')}</label><label class="f">Where<input class="inp" data-on="slcSet" data-p="${p}.where" maxlength="40" value="${esc(t.where || '')}" placeholder="Video call, phone, in the gym"></label></div>
              <label class="f">The link to join, if it is always the same<input class="inp" data-on="slcSet" data-p="${p}.link" maxlength="250" value="${esc(t.link || '')}" placeholder="https://" autocapitalize="none" inputmode="url"></label>
              <div class="sl-two"><label class="f">Minutes kept free before${slcIn(p + '.before', t.before, 'inputmode="numeric" maxlength="3"')}</label><label class="f">Minutes kept free after${slcIn(p + '.after', t.after, 'inputmode="numeric" maxlength="3"')}</label></div>
              <div class="sl-two"><label class="f">The soonest it can be booked<select class="inp" data-on="slcSet" data-p="${p}.notice" data-num="1">${slcPick(SL_NOTICE_PICK, +t.notice, noticeWords)}</select></label><label class="f">How far ahead it can be booked<select class="inp" data-on="slcSet" data-p="${p}.ahead" data-num="1">${slcPick(SL_AHEAD_PICK, +t.ahead, aheadWords)}</select></label></div>
              ${slcSwitch(p + '.pub', 'A lead can book this themselves from your booking page', t.pub !== false)}
              ${ed.qual.length ? `<div class="grp">Asked when a lead books it themselves</div><div class="sl-picks">${ed.qual.map(q => `<button class="sl-pick" data-act="slcTypeQ" data-i="${i}" data-q="${esc(q.id)}" aria-pressed="${(t.qs || []).includes(q.id)}">${esc(q.q || 'A question')}</button>`).join('')}</div>` : ''}
              <div class="row" style="gap:8px;flex-wrap:wrap">${slcSwitch(p + '.on', 'On', t.on !== false)}<button class="btn sm ghost" data-act="slcTypeDrop" data-i="${i}">${ic('trash')} Remove</button></div></div>`
                : ''
            }</div>`;
        })
        .join('')}</div>
      ${ed.calls.types.length < CALL_TYPE_MAX ? `<button class="btn sm ghost" data-act="slcTypeAdd" id="slcTypeAdd" style="align-self:flex-start">${ic('plus')} A kind of call</button>` : ''}`;
  } else if (SLC.tab === 'hours') {
    body = `<p class="small muted">When a call can be booked. A lead sees these times in their own time zone, less what is already taken.</p>
      <div class="slc-week" id="slcWeek">${SLC_DAYS.map(([d, w]) => {
        const h = ed.calls.week[d] || [];
        return `<div class="slc-wd"><button class="chk" data-act="slcDay" data-d="${d}" aria-pressed="${h.length > 0}"><span class="tb"></span><span>${w}</span></button>${
          h.length
            ? `<div class="slc-wd-h">${h.map((x, i) => `<span class="slc-win"><input class="inp" type="time" data-on="slcSet" data-p="calls.week.${d}.${i}.0" value="${esc(x[0])}" aria-label="${w} from"><span class="muted">to</span><input class="inp" type="time" data-on="slcSet" data-p="calls.week.${d}.${i}.1" value="${esc(x[1])}" aria-label="${w} to">${i ? `<button class="icon-btn" data-act="slcWinDrop" data-d="${d}" data-i="${i}" aria-label="Remove these hours">${ic('x')}</button>` : ''}</span>`).join('')}${h.length < 3 ? `<button class="link" data-act="slcWinAdd" data-d="${d}">Add hours</button>` : ''}</div>`
            : `<span class="tiny muted">No calls</span>`
        }</div>`;
      }).join('')}</div>
      <label class="f">Your time zone<select class="inp" data-on="slcSet" data-p="calls.tz">${slcZones(ed.calls.tz)}</select></label>
      <div class="grp">Days off</div>
      <div class="sl-picks" id="slcOff">${ed.calls.off.map((d, i) => `<button class="sl-pick" data-act="slcOffDrop" data-i="${i}" aria-label="Remove ${esc(dayWords(d))}">${esc(dayWords(d))} ${ic('x')}</button>`).join('') || '<span class="tiny muted">None</span>'}</div>
      <div class="row" style="gap:8px"><input class="inp" type="date" id="slcOffDay" min="${today()}" aria-label="A day off" style="max-width:180px"><button class="btn sm ghost" data-act="slcOffAdd">Add a day off</button></div>`;
  } else if (SLC.tab === 'qs') {
    body = `<p class="small muted">What you want to know about someone before a call. The answers sit on their page; a lead can be asked them when they book or enquire. ${esc(LEAD_Q_HINT)}</p>
      <div class="slc-qs" id="slcQs">${ed.qual.map((q, i) => slcQRow('qual.' + i, q, i)).join('')}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${ed.qual.length < QUAL_MAX ? `<button class="btn sm ghost" data-act="slcQAdd" data-p="qual" id="slcQAdd">${ic('plus')} A question</button>` : ''}${ed.qual.length ? '' : `<button class="btn sm ghost" data-act="slcQStarter" id="slcQStarter">Start from four common ones</button>`}</div>`;
  } else if (SLC.tab === 'forms') {
    body = `<p class="small muted">A longer set of questions sent to one lead as a private link, answered once, with no account. ${esc(LEAD_Q_HINT)}</p>
      <div class="slc-types" id="slcFormsEd">${ed.forms
        .map((f, i) => {
          const p = 'forms.' + i,
            open = SLC.fopen === i,
            n = f.secs.reduce((a, s) => a + s.qs.length, 0);
          return `<div class="slc-type ${open ? 'open' : ''}"><div class="slc-type-h"><button class="slc-type-n" data-act="slcFormEd" data-i="${i}" aria-expanded="${open}"><b>${esc(f.title || 'A form')}</b><span class="tiny muted">${n} ${n === 1 ? 'question' : 'questions'}</span></button><button class="icon-btn" data-act="slcFormEd" data-i="${i}" aria-label="${open ? 'Fold' : 'Open'}">${ic(open ? 'chev-u' : 'chev-d')}</button></div>
          ${
            open
              ? `<div class="slc-type-b stack"><label class="f">Title${slcIn(p + '.title', f.title, 'maxlength="60"')}</label><label class="f">A line before the questions<input class="inp" data-on="slcSet" data-p="${p}.intro" maxlength="400" value="${esc(f.intro || '')}"></label>
              ${f.secs
                .map(
                  (s, j) =>
                    `<div class="grp">Section ${j + 1}</div><input class="inp" data-on="slcSet" data-p="${p}.secs.${j}.t" maxlength="60" value="${esc(s.t || '')}" placeholder="A heading for this section, if you want one" aria-label="Heading of section ${j + 1}"><div class="slc-qs">${s.qs.map((q, k) => slcQRow(`${p}.secs.${j}.qs.${k}`, q, k)).join('')}</div>${n < 20 ? `<button class="btn sm ghost" data-act="slcQAdd" data-p="${p}.secs.${j}.qs" style="align-self:flex-start">${ic('plus')} A question</button>` : ''}`,
                )
                .join('')}
              <div class="row" style="gap:8px;flex-wrap:wrap">${f.secs.length < 8 && n < 20 ? `<button class="btn sm ghost" data-act="slcSecAdd" data-i="${i}">${ic('plus')} A section</button>` : ''}<button class="btn sm ghost" data-act="slcAnswers" data-i="${i}">Answers as a spreadsheet</button><button class="btn sm ghost" data-act="slcFormRm" data-i="${i}">${ic('trash')} Remove</button></div></div>`
              : ''
          }</div>`;
        })
        .join('')}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${ed.forms.length < LEAD_FORM_MAX ? `<button class="btn sm ghost" data-act="slcFormNew" id="slcFormNew">${ic('plus')} A blank form</button>` : ''}${ed.forms.some(f => f.fid === 'apply') || ed.forms.length >= LEAD_FORM_MAX ? '' : `<button class="btn sm ghost" data-act="slcFormNew" data-starter="1" id="slcFormStarter">Start from an application form</button>`}</div>`;
  } else {
    const st = SLC.state,
      slug = (st && st.slug) || (CG.page && CG.page.slug) || '',
      name = (CG.page && CG.page.name) || 'your coach',
      pubTypes = ed.calls.types.filter(t => t.on !== false && t.pub !== false);
    body = `${
      st && st.live
        ? ''
        : `<div class="banner" id="slcNotLive">${ic('lock')}<span><b>Not open yet.</b> Ember has these pages switched off for now. Set everything up now: your links start working the day they open, and you are told here.</span></div>`
    }
      <p class="small muted">Two pages a lead can open with no Ember account: one to book a call, one to ask about coaching. Whoever uses them lands in your pipeline as a new lead.</p>
      ${slcSwitch('pub.on', 'My booking page is open', ed.pub.on, true)}
      ${
        slug
          ? pubTypes.length
            ? `<div class="slc-links" id="slcLinks">${pubTypes.map(t => `<div class="bz-link"><span class="ell small">${esc(t.n)}: ${esc(bookLink(slcBase(), slug, t.id).replace(/^https?:\/\//, ''))}</span><button class="btn sm ghost" data-act="slcLinkCopy" data-u="${esc(bookLink(slcBase(), slug, t.id))}">${ic('copy')} Copy</button></div>`).join('')}</div>`
            : `<p class="small muted">Add a kind of call a lead can book themselves and its link appears here.</p>`
          : `<p class="small muted">Your links use the address of your page. <button class="link" data-act="cgPage">Set up your page</button> first.</p>`
      }
      ${slcSwitch('pub.form', 'My enquiry form is open too, for people not ready to book', ed.pub.form, true)}
      ${
        ed.pub.form
          ? `${slug ? `<div class="bz-link"><span class="ell small">${esc(enquireLink(slcBase(), slug).replace(/^https?:\/\//, ''))}</span><button class="btn sm ghost" data-act="slcLinkCopy" data-u="${esc(enquireLink(slcBase(), slug))}">${ic('copy')} Copy</button></div>` : ''}${ed.qual.length ? `<div class="grp">Asked on the enquiry form</div><div class="sl-picks">${ed.qual.map(q => `<button class="sl-pick" data-act="slcPubQ" data-q="${esc(q.id)}" aria-pressed="${ed.pub.qs.includes(q.id)}">${esc(q.q || 'A question')}</button>`).join('')}</div>` : ''}`
          : ''
      }
      <div class="grp">Emails about a booking</div>
      ${slcSwitch('calls.mail', 'Email people about their call', ed.calls.mail !== false)}
      <p class="tiny muted" id="slcMailNote">${esc(SL_MAIL_WORDS.what)} ${esc(st && st.live ? SL_MAIL_WORDS.on : SL_MAIL_WORDS.off)}</p>
      <label class="f">A line at the top of both pages<input class="inp" data-on="slcSet" data-p="pub.intro" maxlength="400" value="${esc(ed.pub.intro)}" placeholder="Such as: a 30 minute call to see if we are a fit"></label>
      <div class="grp">After they book</div>
      <label class="f">How to prepare for the call<textarea class="inp" rows="2" data-on="slcSet" data-p="pub.after" maxlength="300" id="slcAfter" placeholder="Such as: have a think about what a good three months would look like">${esc(ed.pub.after || '')}</textarea></label>
      <label class="f">A link of your own for them to open first<input class="inp" data-on="slcSet" data-p="pub.afterLink" maxlength="250" id="slcAfterLink" value="${esc(ed.pub.afterLink || '')}" placeholder="https://" autocapitalize="none" autocomplete="off"></label>
      <p class="tiny muted">Shown once a call is booked, and on the page their own link opens. The link is shown as a link: Ember loads nothing from the other site.</p>
      <div class="grp">What they agree to before sending</div>
      <p class="small slc-consent">“${esc(LEAD_CONSENT.book(name))}”</p><p class="tiny muted">${esc(LEAD_CONSENT.foot)} This wording is Ember's and is the same for every coach. Add <b>&amp;from=instagram</b> to a link to see where people came from.</p>`;
  }
  box.innerHTML =
    (SLC.kept
      ? `<p class="small slc-kept" id="slcKept">These are the changes you had not saved. <button class="link" data-act="slcEdFresh">Start again from what is saved</button></p>`
      : '') +
    tabs +
    body;
  back();
}
A.slcTypeOpen = ({ i }) => {
  SLC.open = SLC.open === +i ? -1 : +i;
  slcEdDraw();
};
A.slcTypeAdd = () => {
  SLC.ed.calls.types.push(
    callTypeClean({ n: SLC.ed.calls.types.length ? 'Strategy call' : 'Intro call', after: 15, notice: 24, ahead: 7 }),
  );
  SLC.open = SLC.ed.calls.types.length - 1;
  slcEdDraw();
};
A.slcTypeDrop = ({ i }) => {
  const [gone] = SLC.ed.calls.types.splice(+i, 1);
  if (gone && slcCalls().some(c => c.type === gone.id && !c.cancelledAt && !c.outcome))
    toast('Calls of this kind already booked stay booked. Nothing new can be booked once you save.');
  SLC.open = -1;
  slcEdDraw();
};
A.slcTypeQ = ({ i, q }, el) => {
  const t = SLC.ed.calls.types[+i];
  t.qs = (t.qs || []).includes(q) ? t.qs.filter(x => x !== q) : [...(t.qs || []), q];
  el.setAttribute('aria-pressed', t.qs.includes(q));
};
A.slcPubQ = ({ q }, el) => {
  const p = SLC.ed.pub;
  p.qs = p.qs.includes(q) ? p.qs.filter(x => x !== q) : [...p.qs, q];
  el.setAttribute('aria-pressed', p.qs.includes(q));
};
A.slcDay = ({ d }) => {
  const w = SLC.ed.calls.week;
  if ((w[d] || []).length) delete w[d];
  else w[d] = [['09:00', '17:00']];
  slcEdDraw();
};
A.slcWinAdd = ({ d }) => {
  const h = SLC.ed.calls.week[d],
    last = h[h.length - 1][1],
    from = last < '21:00' ? String(Number(last.slice(0, 2)) + 1).padStart(2, '0') + ':00' : '22:00';
  h.push([from, from < '22:00' ? String(Number(from.slice(0, 2)) + 2).padStart(2, '0') + ':00' : '23:00']);
  slcEdDraw();
};
A.slcWinDrop = ({ d, i }) => {
  SLC.ed.calls.week[d].splice(+i, 1);
  slcEdDraw();
};
A.slcOffAdd = () => {
  const d = ($('#slcOffDay') || {}).value,
    off = SLC.ed.calls.off;
  if (!d) return toast('Choose the day.');
  if (!off.includes(d)) off.push(d);
  off.sort();
  slcEdDraw();
};
A.slcOffDrop = ({ i }) => {
  SLC.ed.calls.off.splice(+i, 1);
  slcEdDraw();
};
A.slcQStarter = () => {
  SLC.ed.qual = QUAL_STARTER();
  slcEdDraw();
};
A.slcFormEd = ({ i }) => {
  SLC.fopen = SLC.fopen === +i ? -1 : +i;
  slcEdDraw();
};
A.slcFormNew = ({ starter }) => {
  SLC.ed.forms.push(
    starter
      ? FORM_STARTER()
      : {
          fid: 'f' + Math.random().toString(36).slice(2, 8),
          title: '',
          intro: '',
          secs: [{ t: '', qs: [{ id: 'q' + Math.random().toString(36).slice(2, 8), q: '', k: 'text' }] }],
        },
  );
  SLC.fopen = SLC.ed.forms.length - 1;
  slcEdDraw();
};
A.slcFormRm = ({ i }) => {
  SLC.ed.forms.splice(+i, 1);
  SLC.fopen = -1;
  slcEdDraw();
};
A.slcSecAdd = ({ i }) => {
  SLC.ed.forms[+i].secs.push({ t: '', qs: [{ id: 'q' + Math.random().toString(36).slice(2, 8), q: '', k: 'text' }] });
  slcEdDraw();
};
A.slcLinkCopy = ({ u }) => copyText(u, 'Link copied.');
/* every lead's answers to one form, as a file for a spreadsheet */
A.slcAnswers = async ({ i }) => {
  const f = SLC.ed.forms[+i];
  try {
    const all = (await (await slApi()).salesForms(SLS.ws, null)) || [],
      rows = all.filter(x => x.form && x.form.title === f.title);
    if (!rows.length) return toast('Nobody has answered this form yet.');
    saveFile(
      'ember-' + (f.title || 'form').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-answers.csv',
      answersCsv(all, f.title),
      'text/csv',
    );
  } catch (e) {
    toast(slWhy(e));
  }
};
/* what would be saved, and what stops it */
function slcEdOut() {
  const ed = SLC.ed,
    types = ed.calls.types.map(callTypeClean),
    qual = ed.qual.map(qClean).filter(Boolean),
    forms = [];
  if (ed.calls.types.some(t => !String(t.n || '').trim()))
    return { wrong: 'Give every kind of call a name.', tab: 'types' };
  if (ed.calls.types.some(t => t.link && !linkOk(t.link)))
    return { wrong: 'A link to join starts with https://', tab: 'types' };
  for (const [d, h] of Object.entries(ed.calls.week))
    if (hoursClean(h).length !== h.length)
      return {
        wrong: `${(SLC_DAYS.find(x => String(x[0]) === d) || [0, 'A day'])[1]}'s hours do not add up: each must end after it starts, and they cannot overlap.`,
        tab: 'hours',
      };
  if (ed.qual.some(q => String(q.q || '').trim() && !qClean(q)) || ed.qual.some(q => !String(q.q || '').trim()))
    return { wrong: 'Each question needs its words, and a list needs at least two choices.', tab: 'qs' };
  const fit = [];
  for (const q of ed.qual) {
    if (!q.fit || !q.fit.on || !FIT_KINDS.includes(q.k)) continue;
    const r = fitRule(q.fit, qClean(q));
    if (!r)
      return {
        wrong: `“${q.q}”: say what a good fit answers (some of the choices, not all, or a range that adds up), or switch it off.`,
        tab: 'qs',
      };
    if (fit.length < FIT_MAX) fit.push(r);
  }
  for (const f of ed.forms) {
    const c = formClean(f);
    if (!String(f.title || '').trim()) return { wrong: 'Give each form a title.', tab: 'forms' };
    if (!c || formQs(c).length !== f.secs.reduce((a, s) => a + s.qs.length, 0))
      return {
        wrong: `“${f.title}”: each question needs its words, and a list needs at least two choices.`,
        tab: 'forms',
      };
    forms.push({ ...c, fid: f.fid });
  }
  const afterLink = String(ed.pub.afterLink || '').trim();
  if (afterLink && !linkOk(afterLink))
    return { wrong: 'The link for after they book starts with https://', tab: 'pages' };
  const ids = qual.map(q => q.id);
  return {
    body: {
      ...SLS.settings,
      calls: {
        tz: slTzOk(ed.calls.tz) ? ed.calls.tz : 'Europe/Dublin',
        week: Object.fromEntries(Object.entries(ed.calls.week).filter(([, h]) => h.length)),
        off: ed.calls.off.filter(d => d >= today()),
        types: types.map(t => ({ ...t, qs: t.qs.filter(q => ids.includes(q)) })),
        mail: ed.calls.mail !== false,
      },
      qual,
      fit,
      forms,
      pub: {
        on: !!ed.pub.on,
        form: !!ed.pub.form,
        qs: ed.pub.qs.filter(q => ids.includes(q)),
        intro: String(ed.pub.intro || '')
          .trim()
          .slice(0, 400),
        after: String(ed.pub.after || '')
          .trim()
          .slice(0, 300),
        afterLink,
      },
    },
  };
}
A.slcEdSave = async (d, el) => {
  const out = slcEdOut();
  if (out.wrong) {
    SLC.tab = out.tab;
    slcEdDraw();
    return toast(out.wrong);
  }
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesSettingsSave(out.body);
    SLC.ed = null;
    closeAll();
    await slLoad(true);
    render();
    toast('Saved.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
