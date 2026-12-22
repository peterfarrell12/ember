/* ================= the coach's dashboard =================
   The one screen a coach opens in the morning and works down: the day in a line, everyone in one bar, what is
   waiting with one row a person, and the reply written where they stand. On a computer it is the Dashboard; on
   a phone it is the home screen, above the list of clients. The rules (grouping, kinds, states, the day's
   sentence, the arrangement) are in dash.js.

   It stores one thing, how the coach arranged the page (CO.dash, in the coach's own record). Everything else is
   read from what the desk already has: the queue (coQueue), the fortnight ahead (coAgenda), each client's
   shared copy (cvData). A reply written here goes through msgSend, as every message does, when the coach
   presses Send. The device-only tests keep the older dashboard (coDashboard) and phone home (coClients). */
const DH = {
  f: 'all', // the kind To do is filtered by
  all: false, // every row, not the first few
  ahead: false, // the days after today, unfolded
  open: '', // the row with something open under it
  mode: '', // 'msg' or 'later'
  cid: '',
  text: '',
  hide: [], // what a reply puts aside until tomorrow
  win: '', // the win a reply answers
  busy: false,
  undo: null, // what the last "later" hid, to put back
  ideas: [], // the ideas under the open reply: made by rules, then the coach's saved replies, then Ember AI's
  ai: null, // Ember AI's ideas for the open row, { key, list }, once asked for
  aiBusy: false,
  auto: '', // the words an idea put in the box, so the next idea replaces them rather than adding to them
  laterKey: '', // the row whose Later notification Undo takes back
};
/* the clients a coach's lists show (with an account the coach's own diary is not one of them) */
const dhShown = () => clientList().filter(c => !(c.kind === 'me' && coachingOn()));
const dhClients = () => dhShown().filter(c => c.kind !== 'me' && !coArchived(c));
const dhFirst = c => c.name.split(' ')[0];
function dhStateOf(c, al) {
  // with an account the one rule decides (08va-attention.js); the device-only tests keep the older reading
  if (guided()) return attnStateOf(c);
  const e = c.kind === 'live' && c.link && !c.paused && coachingOn() ? engOf(c) : null;
  return clientState({
    paused: !!c.paused,
    alerts: al || alertsFor(c.st, c),
    slipping: !!(e && (e.state === 'Slipping' || e.state === 'Behind')),
    since: attnSince(c),
    today: today(),
  });
}
const dhStateName = k => (DASH_STATES.find(s => s[0] === k) || ['', ''])[1];

/* ---------- 1. the day in one line ---------- */
function dhHead(rows, phone) {
  const tk = today(),
    ag = coAgenda().filter(x => x.d === tk),
    line = dayLine({
      rows: rows.length,
      n: kindCounts(rows),
      calls: ag.filter(cmIsCall).length,
      due: ag.filter(x => x.icon === 'edit').length,
      none: guided() && coachingOn() && !dhClients().length,
    }),
    name = String(P.coachName || '').split(' ')[0];
  // on a computer the page is named, as its side bar entry is; on a phone it greets, as Cillian drew it
  return `<header class="dh-h" id="dhHead" data-tour="dash.line"><div class="dh-hl"><div class="tiny muted dh-d">${longDate(tk)}</div><h1>${phone ? dayGreeting(new Date().getHours()) + (name ? ', ' + esc(name) : '') : 'Coach Command'}</h1><p id="dhLine">${esc(line).replace(/check-ins?/g, '<span class="nb">$&</span>')}</p>${phone ? '' : cmSwitchHtml()}</div><div class="dh-ha">${ahButtons('command')}${phone || (bkOn() && cmHalf() !== 'c') ? '' : `<button class="btn sm ghost" data-act="dhArrange" data-tour="dash.arrange">${ic('sliders')} Arrange</button>`}</div></header>${phone ? cmSwitchHtml(true) : ''}`;
}
/* the clients in one state: the table on a computer, a sheet on a phone */
A.dhState = ({ k }) => {
  if (coDesk()) {
    Object.assign(CD, { f: 'st:' + k, view: '', q: '', tags: [], board: false, heat: false });
    return A.tab({ tab: 'clients' });
  }
  const list = dhClients()
    .map(c => ({ c, al: alertsFor(c.st, c) }))
    .filter(x => dhStateOf(x.c, x.al) === k);
  openSheet(
    `${sh(dhStateName(k))}<div class="sheet-b">${list
      .map(
        ({ c, al }) =>
          `<button class="crow" data-act="coClient" data-id="${c.id}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="ell">${esc(c.name)}</b>${c.kind === 'sample' || c.self ? kindPill(c) : ''}</span><span class="small muted" style="display:block">${esc(al[0] || c.st.progN || 'No programme')}</span></span></button>`,
      )
      .join('')}</div>`,
    true,
  );
};

/* ---------- 3, 4, 5. To do: a row a person, filtered by kind, answered in place ---------- */
const dhCanLater = r => r.items.some(x => !x.fixed);
/* the first line of a message, from what the row is about; the coach changes it before it goes */
function dhStarter(c, x) {
  const k = x.id.split(':')[0];
  // someone who has written is answered: a line about something else is never put in the box for them
  return k === 'msg' || unreadFrom(c)
    ? ''
    : k === 'late'
      ? `Hi ${dhFirst(c)}, your check-in for this week has not come in yet. Send it over when you get a minute and I will go through it.`
      : `Hi ${dhFirst(c)}, just checking in. How has the week been going?`;
}
function dhPanel(r, c) {
  if (DH.open !== r.key) return '';
  if (DH.mode === 'later')
    return `<div class="dh-panel" id="dhPanel" data-tour="dash.later"><span class="small muted">Bring ${c ? esc(dhFirst(c)) : 'this'} back</span>${LATER.map(([d, l]) => `<button class="btn sm ghost" data-act="dhLater" data-d="${d}">${l}</button>`).join('')}<button class="link" data-act="dhShut">Cancel</button></div>`;
  if (!c) return '';
  const un = unreadFrom(c),
    inn = un
      ? threadOf(c)
          .filter(m => m.f === 'u')
          .slice(-Math.min(un, 3))
      : [];
  return `<div class="dh-panel msg" id="dhPanel" data-tour="dash.reply">${inn.map(m => `<p class="dh-in">${esc(m.t)}</p>`).join('')}<textarea class="inp" id="dhT" rows="2" data-on="dhT" placeholder="Write to ${esc(dhFirst(c))}" autocapitalize="sentences" aria-label="Message to ${esc(c.name)}">${esc(DH.text)}</textarea>${dhIdeasHtml(r, c)}<div class="dh-pa"><button class="btn sm ember" data-act="dhSend" id="dhSend">${ic('send')} Send</button><button class="btn sm ghost" data-act="dhShut">Cancel</button><button class="link" data-act="dhChat" data-id="${c.id}">Open the conversation</button></div>${c.kind === 'sample' ? `<p class="tiny muted">A sample client: this is kept with the sample and sent to nobody.</p>` : c.kind === 'manual' ? `<p class="tiny muted">${esc(dhFirst(c))} is not on Ember: this is saved to their record and copied, for you to paste into a message.</p>` : ''}</div>`;
}
/* ---------- ideas under the reply: made by rules, the coach's saved replies, and Ember AI's on a tap ---------- */
/* the last day food was logged, only where the client shares food */
function dhLastFood(c) {
  const D = cvData(c);
  if (!D.diary || !D.shares('food')) return null;
  const ks = Object.keys(D.hist || {})
    .filter(k => k <= today() && D.hist[k] && D.hist[k].n > 0)
    .sort();
  return ks.length ? ks[ks.length - 1] : null;
}
function dhRuleIdeas(r, c) {
  const top = (r.items && r.items[0]) || null,
    kind = r.key.startsWith('w:') ? 'w' : top ? top.id.split(':')[0] : '',
    f = kind === 'late' ? coMeta(c.id).ck : null;
  // the first line already in the box is not offered again as an idea
  const starter = top && !r.key.startsWith('w:') ? dhStarter(c, top).trim() : '';
  return msgIdeas({
    first: dhFirst(c),
    kind,
    why: top ? top.why || '' : '',
    st: c.st,
    lastFood: dhLastFood(c),
    late: f ? wdOf(today()) - (f.wd || 0) : 0,
    now: new Date(),
  }).filter(x => x.t !== starter);
}
function dhIdeasHtml(r, c) {
  const rule = dhRuleIdeas(r, c),
    snips = (CO.snips || []).slice(-8).map(x => ({ l: x.n, t: x.t.replace(/\{name\}/gi, dhFirst(c)), s: 1 })),
    ai = DH.ai && DH.ai.key === r.key ? DH.ai.list : [];
  DH.ideas = ai.map(x => ({ ...x, ai: 1 })).concat(rule, snips);
  const pill = (x, i) =>
    `<button class="dh-idea${x.ai ? ' ai' : x.s ? ' sv' : ''}" data-act="dhIdea" data-i="${i}" title="${esc(x.t)}">${x.s ? ic('book') : ''}${esc(x.l)}</button>`;
  const aiBtn = AI.sample
    ? DH.aiBusy
      ? `<span class="dh-idea ai wait" role="status">${ic('spark')} Thinking of ideas</span>`
      : `<button class="dh-idea ai ask" data-act="dhAiIdeas" id="dhAiIdeas">${ic('spark')} ${ai.length ? 'Three more from Ember AI' : 'Ideas from Ember AI'}</button>`
    : '';
  return `<div class="dh-ideas" data-tour="dash.ideas" aria-label="Ideas to start from">${DH.ideas.map(pill).join('')}${aiBtn}</div>${
    ai.length
      ? `<p class="tiny muted">The ideas in gold are Ember AI's, written from the row and what ${esc(dhFirst(c))} shares. Change anything before you send.</p>`
      : ''
  }`;
}
/* an idea goes into the box: in place of the first line or the last idea, after anything the coach wrote */
A.dhIdea = ({ i }) => {
  const x = DH.ideas[+i],
    box = /** @type {HTMLTextAreaElement | null} */ ($('#dhT'));
  if (!x || !box) return;
  const was = box.value.trim(),
    c = getClient(DH.cid),
    r = dhFind(DH.open),
    starter = c && r ? dhStarter(c, r.items[0]).trim() : '';
  box.value = !was || was === DH.auto.trim() || was === starter ? x.t : box.value.replace(/\s*$/, '\n\n') + x.t;
  DH.text = box.value;
  DH.auto = x.t;
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
};
/* what Ember AI is told: the row, the first name and the week they share. Never steps, sleep or recovery,
   which may come from a watch, and nothing from WHOOP */
function dhAiWeek(c) {
  const st = c.st || {},
    D = cvData(c),
    food = D.shares('food'),
    weeks = (typeof cvWeeksRows === 'function' ? cvWeeksRows(c, D) || [] : []).slice(-2);
  return (
    [
      food && st.logged7 != null ? 'food logged ' + st.logged7 + ' of the last 7 days' : '',
      food && st.kcalAvg && st.kcalT ? fmt(st.kcalAvg) + ' kcal a day against ' + fmt(st.kcalT) : '',
      food && st.protAvg && st.protT ? st.protAvg + ' g protein a day against ' + st.protT : '',
      D.shares('training') && st.plan7 ? st.sess7 + ' of ' + st.plan7 + ' sessions' : '',
      D.shares('weight') && st.kg30 != null ? 'weight ' + (st.kg30 > 0 ? '+' : '') + st.kg30 + ' kg in a month' : '',
      st.streak ? st.streak + '-day streak' : '',
      weeks.length ? 'weekly: ' + weeks.map(aiWeek).join('; ') : '',
    ]
      .filter(Boolean)
      .join(', ') || 'nothing shared this week'
  );
}
A.dhAiIdeas = async () => {
  const c = getClient(DH.cid),
    r = DH.open.startsWith('w:') ? { key: DH.open, items: [] } : dhFind(DH.open),
    key = DH.open;
  if (!c || !r || !AI.sample || DH.aiBusy) return;
  const w = DH.open.startsWith('w:') ? coWins().find(x => 'w:' + x.id === DH.open) : null,
    row = w
      ? 'a win worth a word: ' + w.what
      : r.items
          .map(x => x.what + (x.why ? ' (' + x.why + ')' : ''))
          .filter(x => !/recovery|sleep|steps|whoop/i.test(x))
          .join('; ') || 'nothing in particular',
    h = new Date().getHours();
  DH.aiBusy = true;
  dhIdeasDraw();
  try {
    const res = await AI.sample.json(
        [
          'msg_ideas',
          {
            name: dhFirst(c),
            row: row.slice(0, 600),
            week: dhAiWeek(c).slice(0, 1200),
            day: longDate(today()) + ', in the ' + (h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'),
            tone: coTone(),
          },
        ],
        { cache: false },
      ),
      list = aiIdeas(res);
    if (!list.length) throw { code: 'bad_reply' };
    if (DH.open === key) DH.ai = { key, list };
  } catch (e) {
    toast(aiError(e));
  }
  DH.aiBusy = false;
  dhIdeasDraw();
};
/* only the ideas are drawn again, so what the coach has written in the box stays as it is */
function dhIdeasDraw() {
  const box = $('#dhPanel .dh-ideas'),
    c = getClient(DH.cid),
    r = DH.open.startsWith('w:') ? { key: DH.open, items: [] } : dhFind(DH.open);
  if (!box || !c || !r) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = dhIdeasHtml(r, c);
  const note = box.nextElementSibling && box.nextElementSibling.matches('p.tiny') ? box.nextElementSibling : null;
  if (note) note.remove();
  box.replaceWith(...tmp.childNodes);
}
function dhRow(r, area = false) {
  const top = r.items[0],
    c = top.c || null,
    name = c ? c.name : top.name || '',
    chats = /data-act="(chat|cqNudge)"/.test(top.act),
    canMsg = !!c && c.kind !== 'me',
    alt = top.alt && !/cqNudge/.test(top.alt) ? top.alt : '',
    open = DH.open === r.key;
  return `<div class="dh-row${open ? ' on' : ''}" data-q="${esc(r.key)}"><div class="dh-rm"><button class="dh-who" ${c ? `data-act="coClient" data-id="${c.id}"` : top.act} aria-label="Open ${esc(name)}"><span class="av sm">${esc(initials(name))}</span></button><div class="dh-rb"><div class="row" style="gap:6px"><b class="ell">${esc(name)}</b>${c && c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}${area ? `<span class="dh-area tiny muted">${esc(rowArea(top.id))}</span>` : ''}</div><div class="dh-what"><span class="q-dot ${top.tone || ''}"></span><span>${esc(top.what)}${top.why ? `<span class="muted"> · ${esc(top.why)}</span>` : ''}</span></div>${
    r.items.length > 1
      ? `<div class="dh-more">${r.items
          .slice(1)
          .map(
            x =>
              `<button class="dh-x" ${x.act} title="${esc(x.why || '')}"><span class="q-dot ${x.tone || ''}"></span>${esc(x.what)}</button>`,
          )
          .join('')}</div>`
      : ''
  }</div><div class="dh-ra">${alt}${
    chats && canMsg
      ? `<button class="btn sm" data-act="dhMsg" data-tour="dash.row.msg" data-key="${esc(r.key)}">${top.go}</button>`
      : `<button class="btn sm" ${top.act}>${top.go}</button>${canMsg ? `<button class="icon-btn" data-act="dhMsg" data-tour="dash.row.msg" data-key="${esc(r.key)}" aria-label="Message ${esc(name)}" title="Message">${ic('chat')}</button>` : ''}`
  }${dhCanLater(r) ? `<button class="icon-btn" data-act="dhLaterAsk" data-tour="dash.row.later" data-key="${esc(r.key)}" aria-label="Later" title="Later">${ic('clock')}</button>` : ''}</div></div>${dhPanel(r, c)}</div>`;
}
function dhTodoCard(rows, limit, phone = false) {
  const n = kindCounts(rows),
    kinds = DASH_KINDS.filter(([k]) => n[k]);
  if (DH.f !== 'all' && !n[DH.f]) DH.f = 'all';
  const shown = filterRows(rows, DH.f),
    // a row with something open under it is never folded away
    cut = DH.all ? shown : shown.filter((r, i) => i < limit || r.key === DH.open);
  // the area is named on each row once the list holds more than one (Clients, Sales, Money, your week)
  const area = new Set(rows.map(r => rowArea(r.items[0].id))).size > 1;
  return `<section class="card" id="coQueue" data-tour="dash.todo"><div class="between"><h2>Needs you</h2><span class="muted small">${rows.length ? rows.length + ' waiting' : ''}</span></div>${
    kinds.length > 1
      ? `<div class="chips dh-f" id="dhF">${[['all', 'All']]
          .concat(kinds)
          .map(
            ([k, l]) =>
              `<button class="chip-b" data-act="dhF" data-k="${k}" aria-pressed="${DH.f === k}">${l}<span class="dh-n">${n[k]}</span></button>`,
          )
          .join('')}</div>`
      : ''
  }${
    cut.length
      ? cut.map(r => dhRow(r, area)).join('') +
        (shown.length > cut.length
          ? `<button class="link dh-all" data-act="dhAll">${shown.length - cut.length} more</button>`
          : '')
      : `<p class="empty">Nothing is waiting for you. Check-ins to answer, unread messages, clients who are slipping and plans about to end show here.</p>`
  }</section>`;
}
function dhWinsCard(limit) {
  const wins = coWins().slice(0, limit);
  if (!wins.length) return '';
  return `<section class="card" id="coWins"><div class="between"><h2>Wins</h2><span class="muted small">Worth a word</span></div>${wins
    .map(w => {
      const key = 'w:' + w.id,
        open = DH.open === key;
      return `<div class="dh-row${open ? ' on' : ''}"><div class="dh-rm"><button class="dh-who" data-act="coClient" data-id="${w.c.id}" aria-label="Open ${esc(w.c.name)}"><span class="av sm">${ic('trophy')}</span></button><div class="dh-rb"><b class="ell">${esc(w.c.name)}</b><div class="dh-what"><span>${esc(w.what)}</span></div></div><div class="dh-ra"><button class="btn sm ghost" data-act="dhMsg" data-key="${esc(key)}">Say well done</button><button class="icon-btn" data-act="cqLater" data-id="${esc(w.id)}" data-days="14" aria-label="Dismiss">${ic('x')}</button></div></div>${open ? dhPanel({ key }, w.c) : ''}</div>`;
    })
    .join('')}</section>`;
}
const dhFind = key => groupQueue(coQueue()).find(r => r.key === key);
A.dhF = ({ k }) => {
  Object.assign(DH, { f: k, all: false, open: '' });
  render();
};
A.dhAll = () => {
  DH.all = true;
  render();
};
A.dhShut = () => {
  Object.assign(DH, { open: '', mode: '', text: '', ai: null, auto: '' });
  render();
};
function dhFocus() {
  setTimeout(() => {
    const t = $('#dhT');
    if (!t) return;
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }, 0);
}
/* Message: a box under the row with a first line written. Nothing goes until Send. */
A.dhMsg = ({ key }) => {
  if (DH.open === key && DH.mode === 'msg') return A.dhShut();
  if (key.startsWith('w:')) {
    const w = coWins().find(x => 'w:' + x.id === key);
    if (!w) return;
    Object.assign(DH, { open: key, mode: 'msg', cid: w.c.id, text: w.say, hide: [], win: w.id, ai: null, auto: w.say });
  } else {
    const r = dhFind(key),
      c = r && r.items[0].c;
    if (!c) return;
    Object.assign(DH, {
      open: key,
      mode: 'msg',
      cid: c.id,
      text: dhStarter(c, r.items[0]),
      // once the coach has written, what asked for a word is put aside until tomorrow
      hide: r.items.filter(x => !x.fixed && /^(flag|late|hbm|pkg|no):/.test(x.id)).map(x => x.id),
      win: '',
      ai: null,
      auto: '',
    });
  }
  render();
  dhFocus();
};
I.dhT = el => {
  DH.text = el.value;
};
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && /** @type {HTMLElement} */ (e.target).id === 'dhT') A.dhSend();
});
A.dhChat = ({ id }) => {
  const text = DH.text;
  Object.assign(DH, { open: '', mode: '', text: '' });
  // what was written so far goes with the coach into the conversation
  if (text.trim()) chatWith(id, text);
  else A.chat({ id });
};
function dhHideSome(ids, days) {
  const was = {};
  for (const id of ids) {
    was[id] = (CO.qs || {})[id];
    queueHide(id, days);
  }
  DH.undo = was;
  DH.laterKey = '';
}
A.dhUndo = () => {
  if (!DH.undo) return;
  CO.qs = CO.qs || {};
  for (const [id, v] of Object.entries(DH.undo)) {
    if (v) CO.qs[id] = v;
    else delete CO.qs[id];
  }
  DH.undo = null;
  if (DH.laterKey) pushLaterDrop(DH.laterKey);
  DH.laterKey = '';
  saveCO();
  render();
};
A.dhSend = async () => {
  const c = getClient(DH.cid),
    text = DH.text.trim();
  if (!c || DH.mode !== 'msg' || DH.busy) return;
  if (!text) return toast('Write something first.');
  DH.busy = true;
  const b = $('#dhSend');
  if (b) b.disabled = true;
  let copy;
  try {
    copy = await msgSend(c, text);
  } finally {
    DH.busy = false;
  }
  if (copy === false) {
    if (b) b.disabled = false;
    return;
  }
  const put = DH.hide.length > 0,
    key = DH.open;
  if (DH.win) queueHide(DH.win, 14);
  if (put) dhHideSome(DH.hide, 1);
  Object.assign(DH, { open: '', mode: '', text: '', hide: [], win: '', ai: null, auto: '' });
  render();
  if (copy) copyText(copy, 'Saved and copied. Paste it into a message to them.');
  else
    toast(
      (c.kind === 'sample' ? 'Kept with the sample.' : sentSay(msgSend.how, 'Sent to ' + dhFirst(c) + '.')) +
        (put
          ? dhFind(key)
            ? ' What is left on their row still needs you.'
            : ' Their row is put aside until tomorrow.'
          : ''),
      'good',
      put ? { label: 'Undo', act: 'dhUndo' } : null,
    );
};
/* Later: tomorrow, in three days or next week, and it can be taken back */
A.dhLaterAsk = ({ key }) => {
  if (DH.open === key && DH.mode === 'later') return A.dhShut();
  const r = dhFind(key);
  if (!r) return;
  Object.assign(DH, { open: key, mode: 'later', cid: r.cid, text: '' });
  render();
};
A.dhLater = ({ d }) => {
  const r = dhFind(DH.open),
    days = +d || 1;
  if (!r) return A.dhShut();
  const ids = r.items.filter(x => !x.fixed).map(x => x.id),
    kept = r.items.length - ids.length,
    name = r.items[0].c ? dhFirst(r.items[0].c) : r.items[0].name || 'This';
  dhHideSome(ids, days);
  // and on its day it comes back as a notification, where the coach has turned them on (08vn-push.js)
  DH.laterKey = r.key;
  pushLater(r, days);
  Object.assign(DH, { open: '', mode: '' });
  render();
  toast(
    name +
      (days === 1 ? ' is back tomorrow.' : ' is back in ' + days + ' days.') +
      (kept ? ' What cannot wait stays.' : ''),
    '',
    { label: 'Undo', act: 'dhUndo' },
  );
};

/* ---------- 6. today, then the fortnight ---------- */
function dhTodayCard() {
  const items = coAgenda(),
    tk = today(),
    now = items.filter(x => x.d === tk),
    later = items.filter(x => x.d > tk),
    row = x =>
      `<button class="crow dh-ag" ${x.lead ? (x.sl ? `data-act="slOpen" data-lead="${x.lead}"` : `data-act="leadEdit" data-id="${x.lead}"`) : `data-act="coClientAt" data-id="${x.id}" data-t="${x.tab}"`}><span class="dh-tm tn">${x.tm ? esc(x.tm) : ic(x.icon)}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(x.t)}</b><span class="small muted ell" style="display:block">${esc(x.s)}</span></span></button>`;
  let last = '';
  return `<section class="card" id="coAgenda"><div class="between"><h2>Today</h2><span class="row" style="gap:10px"><span class="muted small">${now.length ? now.length + ' in the diary' : ''}</span>${Store.durable && !CO.feed ? `<button class="link small" data-act="calFeed" id="dhCalFeed">Add to Google Calendar</button>` : ''}</span></div>${
    now.length
      ? now.map(row).join('')
      : `<p class="empty">Nothing in the diary today. Calls, check-ins due and phases ending show here on their day.</p>`
  }${
    later.length
      ? `<button class="dh-fold" data-act="dhAhead" aria-expanded="${DH.ahead}" id="dhAhead"><span>The next 13 days</span><span class="muted tn">${later.length}</span>${ic('chev-r')}</button>${
          DH.ahead
            ? later
                .slice(0, 20)
                .map(x => {
                  const head = x.d !== last ? `<div class="tiny muted dh-day">${longDate(x.d)}</div>` : '';
                  last = x.d;
                  return head + row(x);
                })
                .join('')
            : ''
        }`
      : ''
  }</section>`;
}
A.dhAhead = () => {
  DH.ahead = !DH.ahead;
  render();
};

/* ---------- 7. this week, everyone: a row a client, a square a day ----------
   Food against target where it is shared, a dot for a session; read from each client's shared copy. */
function dhWeekCard(cs, limit) {
  if (!cs.length) return '';
  const tk = today(),
    keys = Array.from({ length: 7 }, (_, i) => addDays(tk, i - 6)),
    order = DASH_STATES.map(s => s[0]),
    rows = cs
      .map(c => ({ c, s: dhStateOf(c) }))
      .sort((a, b) => order.indexOf(a.s) - order.indexOf(b.s) || (a.c.name < b.c.name ? -1 : 1)),
    cut = rows.slice(0, limit);
  return `<section class="card" id="dhWeek"><div class="between"><h2>This week, everyone</h2><button class="link" data-act="dhWeekAll">${rows.length > cut.length ? 'All ' + rows.length + ', day by day' : 'Day by day'}</button></div>
    <div class="dh-wk"><div class="dh-wr hd" aria-hidden="true"><span></span><span class="dh-sq">${keys.map(k => `<small>${WD[wdOf(k)].slice(0, 1)}</small>`).join('')}</span><span class="dh-ck"></span></div>${cut
      .map(({ c, s }) => {
        const D = cvData(c),
          food = D.shares('food') && D.diary,
          train = D.shares('training'),
          tg = (D.t || {}).k,
          ck = ckStatus(c);
        return `<button class="dh-wr" data-act="coClient" data-id="${c.id}"><span class="dh-wn"><i class="dh-k ${s}" title="${dhStateName(s)}"></i><b class="ell">${esc(c.name)}</b></span><span class="dh-sq">${keys
          .map(k => {
            const h = D.hist[k],
              on = food && h && h.n > 0 && !h.im,
              tr = train && D.sess.some(x => x.d === k && x.kind !== 'rehab');
            return `<i class="${!food ? 'ns' : on ? cvNear(h.k, tg) : 'none'}${tr ? ' tr' : ''}" title="${shortDate(k)}: ${!food ? 'food not shown' : on ? fmt(h.k) + ' kcal' : 'nothing logged'}${tr ? ', trained' : ''}"></i>`;
          })
          .join(
            '',
          )}</span><span class="dh-ck">${ck && ck.k !== 'none' ? `<span class="pill ${ck.tone}">${ck.label}</span>` : ''}</span></button>`;
      })
      .join('')}</div>
    <div class="dh-lg tiny muted"><span><i class="dh-k in"></i>On target</span><span><i class="dh-k under"></i>Under</span><span><i class="dh-k over"></i>Over</span><span><i class="dh-k none"></i>Not logged</span><span><i class="dh-k tr"></i>Trained</span></div></section>`;
}
A.dhWeekAll = () => {
  if (!coDesk()) return A.coHeat();
  Object.assign(CD, { heat: true, board: false });
  A.tab({ tab: 'clients' });
};

/* ---------- 8. the business in one card ---------- */
function dhBizCard() {
  const cs = dhClients(),
    plan = PAY.plan && PAY.plan.limits && PAY.plan.coach ? PAY.plan.coach : null,
    inv = coachingOn() ? (CG.clients || []).filter(l => l.status === 'invited').length : 0,
    leads = (CO.leads || []).filter(leadOpen),
    due = slOn() ? slWaiting() : leadsDue().length,
    sv = coachingOn() ? coService() : null,
    paying =
      PAY.srv && PAY.srv.set_up && !isNative()
        ? PAY.reqs.filter(r => r.coach_id === Store.uid && stillPaying(r)).length
        : null,
    /* with Sales on, the pipeline is the one count of who is still to become a client */
    sales = slOn() && !SLS.sample,
    board = sales ? null : typeof bzBoard === 'function' ? bzBoard() : null,
    enq = sales
      ? SLS.leads.filter(l => SL_OPEN.includes(l.kind)).length
      : board
        ? board.applied.length + board.talk.length + board.invited.length
        : leads.length,
    bar = (pct, cls = '') =>
      `<span class="bar dh-bzbar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span>`,
    fig = (act, label, val, sub, extra = '') =>
      `<button ${act} class="dh-bzf"><span class="dh-bzl">${label}</span><b class="tn">${val}</b>${extra}<span class="tiny muted dh-bzs">${sub}</span></button>`,
    row = (act, label, val, sub = '', extra = '') =>
      `<${act ? `button ${act}` : 'div'} class="dh-b"><span class="grow"><span class="dh-bl">${label}</span>${sub ? `<span class="tiny muted" style="display:block">${sub}</span>` : ''}${extra}</span><b class="tn">${val}</b>${act ? ic('chev-r') : ''}</${act ? 'button' : 'div'}>`;
  const limited = plan && plan.limit != null,
    clientsFig = fig(
      'data-act="tab" data-tab="clients"',
      'Clients',
      limited ? esc(clientsWords(plan.used || 0, plan.limit).replace(/ clients?$/, '')) : cs.length,
      limited ? 'On your plan' : cs.length === 1 ? 'Person you coach' : 'People you coach',
      limited && plan.limit ? bar(Math.round(((plan.used || 0) / plan.limit) * 100)) : '',
    ),
    enqFig = fig(
      'data-act="tab" data-tab="biz"',
      slOn() ? 'Pipeline' : 'Enquiries',
      enq,
      due
        ? due + (slOn() ? ' waiting on you' : ' to get back to today')
        : enq
          ? 'Still to become clients'
          : 'People asking about coaching',
      due ? `<span class="pill gold dh-bzdue">${due} ${slOn() ? 'waiting' : 'today'}</span>` : '',
    ),
    pipe = board
      ? `<button class="dh-bzp" data-act="tab" data-tab="biz" aria-label="Enquiries, stage by stage">${ENQ_STAGES.map(
          ([k, l], i) =>
            `${i ? `<span class="dh-bzar" aria-hidden="true">${ic('chev-r')}</span>` : ''}<span class="dh-bzst ${board[k].length ? '' : 'nil'}"><b class="tn">${board[k].length}</b><span>${k === 'won' ? 'Clients' : l}</span></span>`,
        ).join('')}</button>`
      : '';
  return `<section class="card dh-bz" id="dhBiz"><div class="between"><h2>Your business</h2><button class="link" data-act="${bkOn() ? 'cmHalf" data-h="b' : 'tab" data-tab="biz'}">Open</button></div>${bkStrip()}<div class="dh-bzg">${clientsFig}${enqFig}</div>${pipe}${
    inv ? row('data-act="dhInvites"', 'Invitations waiting', inv, 'Sent, not accepted yet') : ''
  }${
    sv
      ? row(
          '',
          'Check-ins answered within a day',
          sv.fast + ' of ' + sv.of,
          'The last four weeks',
          bar(Math.round((sv.fast / sv.of) * 100), sv.fast / sv.of >= 0.8 ? 'good' : ''),
        )
      : ''
  }${paying != null ? row('data-act="payHome"', 'Paying by subscription', paying) : ''}</section>`;
}
A.dhInvites = () =>
  openSheet(
    `${sh('Invitations')}<div class="sheet-b">${typeof fdInvitesHtml === 'function' && guided() ? fdInvitesHtml() : cgInvitesCard()}</div>`,
    true,
  );

/* ---------- recent activity, shorter ---------- */
function dhActCard() {
  const ev = dhClients()
    .flatMap(c => (c.ev || []).map(e => ({ ...e, c })))
    .sort((a, b) => (a.d < b.d ? 1 : -1))
    .slice(0, 5);
  return `<section class="card" id="cdAct"><div class="between"><h2>Recent activity</h2>${guided() ? `<button class="link" data-act="bell">All activity</button>` : `<button class="link" data-act="tab" data-tab="feed">All activity</button>`}</div>${
    ev.length
      ? ev
          .map(
            e =>
              `<div class="lk-row"><button class="crow" data-act="coClient" data-id="${e.c.id}"><span class="av sm">${ic(e.k || 'dumbbell')}</span><span class="grow" style="min-width:0"><b>${esc(e.c.name)}</b><span class="small" style="display:block">${esc(e.s)}</span></span><span class="tiny muted">${niceDate(e.d)}</span></button>${likeBtn(e.c, e)}</div>`,
          )
          .join('')
      : `<p class="empty">What your clients do shows here as it happens.</p>`
  }</section>`;
}

/* ---------- 9. arrange it your way ---------- */
const dhLay = () => dashLayout(CO.dash);
function dhArrangeHtml() {
  const lay = dhLay(),
    desk = coDesk(),
    col = n =>
      lay.o
        .filter(k => DASH_CARDS.find(c => c[0] === k)[2] === n)
        .map((k, i, a) => {
          const name = DASH_CARDS.find(c => c[0] === k)[1];
          return `<div class="dh-ar"><span class="grow"><b>${name}</b></span><button class="icon-btn up" data-act="dhCardMove" data-k="${k}" data-d="-1" aria-label="Move ${name} up" ${i ? '' : 'disabled'}>${ic('chev-r')}</button><button class="icon-btn down" data-act="dhCardMove" data-k="${k}" data-d="1" aria-label="Move ${name} down" ${i < a.length - 1 ? '' : 'disabled'}>${ic('chev-r')}</button>${stSwitch('dhCardFlip', !lay.off.includes(k), 'Show ' + name, `data-k="${k}"`)}</div>`;
        })
        .join('');
  // Get set up sits above the cards until everything on it is done; hidden, it is brought back here
  const setup = csSetupLeft()
    ? `<div class="grp">At the top</div><div class="dh-arl" id="dhArSetup"><div class="dh-ar"><span class="grow"><b>Get set up</b><small class="tiny muted" style="display:block">Until everything on it is done</small></span>${stSwitch('csFlip', !CO.setupHide, 'Show Get set up')}</div></div>`
    : '';
  return `<p class="small muted">Show what you use, hide what you do not, and put it in your order. It is kept with your account${desk ? '' : '; a phone shows Needs you, Wins, Today, Recent activity and Your business'}.</p>${setup}<div class="grp">${desk ? 'Left column' : 'The work'}</div><div class="dh-arl">${col(0)}</div><div class="grp">${desk ? 'Right column' : 'Beside it on a computer'}</div><div class="dh-arl">${col(1)}</div>${CO.dash ? `<button class="link" data-act="dhCardReset" style="margin-top:12px">Put it back as it was</button>` : ''}`;
}
A.dhArrange = () =>
  openSheet(
    `${sh('Arrange Command')}<div class="sheet-b" id="dhArr">${dhArrangeHtml()}</div><div class="sheet-f"><button class="btn" data-act="close">Done</button></div>`,
    true,
  );
function dhArrSave(lay) {
  CO.dash = lay;
  saveCO();
  const b = $('#dhArr');
  if (b) b.innerHTML = dhArrangeHtml();
  render();
}
A.dhCardMove = ({ k, d }) => dhArrSave(dashMove(dhLay(), k, +d));
A.dhCardFlip = ({ k }) => {
  const lay = dhLay(),
    off = lay.off.includes(k) ? lay.off.filter(x => x !== k) : lay.off.concat([k]);
  dhArrSave({ o: lay.o, off });
};
A.dhCardReset = () => dhArrSave(null);

/* ---------- the page on a computer ---------- */
const dhWork = () =>
  WK
    ? `<section class="card stack" style="border-color:var(--ember)"><div class="between"><b>${esc(WK.name)}${WK.client && CO.clients[WK.client] ? ' with ' + esc(CO.clients[WK.client].name) : ''}</b><span class="pill gold">In progress</span></div><div class="row" style="gap:10px"><button class="btn sm ember" data-act="wkResume">Resume</button><button class="btn sm ghost" data-act="wkDiscard">Discard</button></div></section>`
    : '';
function dhCards(rows, cs, phone) {
  return {
    todo: () => dhTodoCard(rows, phone ? 5 : 8, phone),
    wins: () => dhWinsCard(phone ? 3 : 5),
    week: () => dhWeekCard(cs, 8),
    today: dhTodayCard,
    newc: () => (typeof fdCard === 'function' ? fdCard() : ''),
    svc: () => (typeof svcCard === 'function' ? svcCard() : ''),
    biz: dhBizCard,
    phases: coPhasesCard,
    act: dhActCard,
  };
}
/* Coach Command on a computer, in three views on one switch (cmHalf): Today leads with Needs you, under Today at a
   glance, then the board with the brief, Activity and group chats down its right side (08vq-command.js), then the
   cards the coach arranges; This week is the weekly review and Numbers the business (08vr-cmweek.js, 08vr-bizcmd.js).
   The tour's offer, the sample note and Get set up sit under Needs you, so the first thing is always who needs you. */
/* the tour's offer on a first visit, else Command's welcome card (never both: they say the same thing) */
function dhWelcome() {
  // Get set up already opens with the tour: one way in is enough
  if (!CO.setupHide && csSetupLeft()) return '';
  const offer = tuOfferCard();
  return offer || ahWelcome('command');
}
/* A coach with nobody of their own yet: what waits on them if anything does, then the next steps, then one way to see
   the page working. The board, the brief and the rest come with the first client, so nothing on it is a row of noughts. */
const dhFresh = cs => coachingOn() && guided() && !cs.length;
function dhStart(rows, card, phone) {
  const inv = card.newc(),
    today0 = coAgenda().length ? card.today() : '',
    biz = slOn() && SLS.leads.length && !SLS.sample ? card.biz() : '';
  return `${rows.length ? cmGlance(phone) + card.todo() : ''}${csSetupCard()}${dhWelcome()}${dhWork()}${inv}<section class="card stack" id="cmEmpty"><h2>Your clients</h2><p class="small muted">Nobody here yet. Once someone accepts your invitation, this is where you see who needs you: their check-ins by day, and a light you set for each of them.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="coAdd" style="width:auto">${ic('plus')} Add a client</button>${smpOffer()}</div></section>${today0 || biz ? `<div class="dash dh"><div class="stack">${biz}</div><div class="stack">${today0}</div></div>` : ''}`;
}
function dhDesk() {
  const cs = dhClients(),
    rows = groupQueue(coQueue()),
    lay = dhLay(),
    card = dhCards(rows, cs, false),
    infos = cmInfos(),
    day = cmDayOf(infos),
    col = n =>
      lay.o
        .filter(k => k !== 'act' && k !== 'todo' && !lay.off.includes(k) && DASH_CARDS.find(c => c[0] === k)[2] === n)
        .map(k => card[k]())
        .join('');
  cmSnapTake(infos);
  const v = bkOn() ? cmHalf() : 'c';
  if (v === 'b') return `${dhHead(rows, false)}${planNoteHtml()}${bkHalf(false)}${cmSourcesCard()}`;
  if (v === 'w') return `${dhHead(rows, false)}${planNoteHtml()}${cmWeekView(false)}`;
  if (dhFresh(cs)) return `${dhHead(rows, false)}${planNoteHtml()}${dhStart(rows, card, false)}`;
  return `${dhHead(rows, false)}${planNoteHtml()}${cmGlance(false)}${lay.off.includes('todo') ? '' : card.todo()}${dhWelcome()}${coachingOn() ? '' : cdSampleNote(cs)}${csSetupCard()}${dhWork()}${
    cs.length
      ? `${cmNums(infos, day)}<div class="cm-main"><div class="cm-l">${cmBoard(infos, day)}</div><div class="cm-r stack">${cmBriefCard(infos, day)}${lay.off.includes('act') ? '' : dhActCard()}${cmGroupsCard()}</div></div>`
      : `<section class="card stack" id="cmEmpty"><h2>Your clients</h2><p class="small muted">Nobody here yet. When you add or invite a client, this is where you see who needs you: their check-ins by day, and a light you set for each of them.</p><button class="btn sm ember" data-act="coAdd" style="align-self:flex-start">${ic('plus')} Add a client</button></section>`
  }
  <div class="dash dh"><div class="stack">${col(0)}</div><div class="stack">${col(1)}</div></div>`;
}

/* ---------- 10. Command on a phone: the day's numbers, who needs you, activity ----------
   The list of clients is the Clients tab and every other page is under More (cmClientsPhone, cmMore). */
function dhPhone() {
  const mine = dhClients(),
    rows = groupQueue(coQueue()),
    lay = dhLay(),
    card = dhCards(rows, mine, true),
    infos = cmInfos(),
    day = cmDayOf(infos),
    put = ks =>
      lay.o
        .filter(k => ks.includes(k) && !lay.off.includes(k))
        .map(k => card[k]())
        .join('');
  cmSnapTake(infos);
  const v = bkOn() ? cmHalf() : 'c';
  if (v === 'b') return `${dhHead(rows, true)}${planNoteHtml()}${bkHalf(true)}${cmSourcesCard()}`;
  if (v === 'w') return `${dhHead(rows, true)}${planNoteHtml()}${cmWeekView(true)}`;
  if (dhFresh(mine)) return `${dhHead(rows, true)}${planNoteHtml()}${dhStart(rows, card, true)}`;
  return `${dhHead(rows, true)}${planNoteHtml()}${cmGlance(true)}${put(['todo'])}${dhWelcome()}${csSetupCard()}${dhWork()}${
    mine.length
      ? cmNumsPhone(infos, day)
      : `<section class="card stack" id="cmEmpty"><h2>Your clients</h2><p class="small muted">Nobody here yet. When you add or invite a client, this is where you see who needs you.</p><button class="btn sm ember" data-act="coAdd" style="align-self:flex-start">${ic('plus')} Add a client</button></section>`
  }${put(['newc'])}${mine.length ? cmBoard(infos, day) + cmBriefCard(infos, day) : ''}${put(['act', 'wins', 'today', 'biz'])}`;
}
