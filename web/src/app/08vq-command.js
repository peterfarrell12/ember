/* ================= Coach Command: the board, the day's numbers, the brief =================
   The coach's first screen as Cillian drew it (8 December 2026; the owner: "default to Cillian's feedback"). It is
   his Trello board inside Ember: check-ins by day, every client a card under one of three lights (On track, Check
   in, Book a call), with the coach's note for next week on the card. The page itself is put together in
   08vq-dash.js (dhDesk on a computer, dhPhone on a phone); this file holds the new parts, and command.js the rules.

   The rules that hold:
   - A light and its note are the coach's own judgement. They live in the coach's own record for the client
     (CO.clients[id].tl = { c: 'g' | 'a' | 'r', n, at }) and are never sent to the client. The check-in review
     writes the same key (tlOf, tlSet in its own file); this file reads and writes it as lightOf and lightPut.
   - Until the coach sets one, the colour is Ember's suggestion, worked out by rules (lightSuggest) and never
     stored. A card says so. The light takes the place of the engagement score in the coach's lists.
   - Compliance, the line on a card and "Today in brief" are counted by rules from what a client shares, so none
     of them carries Ember AI's name. Ember AI's own brief is asked for with a button, as before.
   - Nothing new is read or sent, a sample client stays marked Sample, and "payments due" is drawn on the web
     only, never inside the phone apps.
   Only with an account: the device-only tests keep the older dashboard and phone home. */
const CM = {
  day: /** @type {null | 'all' | number} */ (null), // the board's day: null until chosen, then 'all' or 0 (Monday) to 6
  ed: /** @type {null | { id: string, c: string }} */ (null), // the light being set in the sheet
  undo: /** @type {null | { id: string, was: any }} */ (null), // what a card was before it was dragged
};
const lightOf = c => lightClean(coMeta(c.id).tl);
/* set a client's colour, their note, or both; null takes the coach's choice away and Ember's suggestion returns */
function lightPut(id, part) {
  const r = recOf(id);
  if (!part) delete r.tl;
  else {
    const was = lightClean(r.tl) || { c: '', n: '' };
    r.tl = lightClean({ c: part.c != null ? part.c : was.c, n: part.n != null ? part.n : was.n, at: Date.now() });
    if (!r.tl) delete r.tl;
  }
  saveCO();
}

/* ---------- what the board knows about one client ---------- */
function cmCompliance(c) {
  const D = cvData(c),
    st = c.st || {},
    tg = (D.t || {}).k,
    tk = today();
  let food = null;
  if (D.diary && D.shares('food') && tg) {
    // the seven days before today: today is not over, so it is not counted against anyone
    const on = Array.from({ length: 7 }, (_, i) => D.hist[addDays(tk, -1 - i)]).filter(
      h => h && h.n > 0 && !h.im && cvNear(h.k, tg) === 'in',
    ).length;
    food = { on, of: 7 };
  }
  const sess = D.shares('training') && st.plan7 > 0 ? { on: Math.min(st.sess7 || 0, st.plan7), of: st.plan7 } : null,
    hw = c.kind === 'live' || c.kind === 'sample' ? hbWeekOf(c).sum : null,
    hab = hw && hw.o > 0 ? { on: Math.min(hw.d, hw.o), of: hw.o } : null;
  return compliance({ food, sess, hab });
}
function cmInfo(c) {
  const x = attnCk(c) || { ck: null, form: null, stand: '' },
    ck = x.ck,
    form = x.form,
    stand = x.stand,
    al = alertsFor(c.st, c),
    at = attnOf(c),
    tl = lightOf(c),
    // the one rule suggests the colour (attention.js); the coach's own choice always stands in its place
    sug = attnLight(at, { paused: !!c.paused });
  return {
    c,
    ck,
    wd: stand ? (form && form.wd) || 0 : -1, // the weekday their check-in falls on, -1 when none is asked
    stand,
    al,
    at,
    tl,
    own: !!(tl && tl.c), // the coach chose this colour
    light: (tl && tl.c) || sug,
    sug,
    // the reasons behind Ember's suggestion, in the one rule's words, said on a dashed card and in the sheet
    why: attnWhyWords(at).length ? attnWhyWords(at) : ['Check-ins in and nothing flagged'],
    comp: cmCompliance(c),
  };
}
const cmInfos = () =>
  dhClients()
    .filter(c => !c.paused)
    .map(cmInfo)
    .filter(x => x.light);
/* the day the board shows: the coach's choice, else today when someone's check-in falls on it, else everyone */
function cmDayOf(infos) {
  if (CM.day === 'all' || (typeof CM.day === 'number' && infos.some(x => x.wd === CM.day))) return CM.day;
  const wd = wdOf(today());
  return infos.some(x => x.wd === wd) ? wd : 'all';
}
const cmOn = (infos, day) => (day === 'all' ? infos : infos.filter(x => x.wd === day));
const cmDayName = day => (day === 'all' ? 'This week' : day === wdOf(today()) ? 'Today' : CK_DAYS[day]);

/* ---------- the day's numbers ---------- */
function cmPayDue() {
  if (isNative() || !(PAY.srv && PAY.srv.set_up)) return null;
  return PAY.reqs.filter(r => r.coach_id === Store.uid && (r.status === 'open' || r.status === 'late')).length;
}
/* each number opens the Check-ins page at the list it counts: due, answered, or late (overdue and missed) */
const CM_NUM_TO = { due: 'due', in: 'wait', done: 'done', over: 'late', missed: 'late' };
A.cmNumGo = ({ k }) => {
  if (typeof CKQ === 'object' && CM_NUM_TO[k]) CKQ.f = CM_NUM_TO[k];
  A.tab({ tab: 'inbox' });
};
function cmNums(infos, day) {
  const t = ckTally(cmOn(infos, day).map(x => x.stand)),
    pay = cmPayDue(),
    inbox = coachingOn() || ckInbox().length,
    of = v => (t.due ? Math.round((v / t.due) * 100) : 0),
    tile = ({ k, n, label, tone, icon, bar, sub, act }) => {
      const go = act || (inbox ? `data-act="cmNumGo" data-k="${k}"` : '');
      return `<${go ? `button ${go}` : 'div'} class="cm-num ${tone}${n ? '' : ' nil'}" data-k="${k}"><span class="cm-nh"><span class="cm-nl">${label}</span><span class="cm-ni">${ic(icon)}</span></span><b class="tn">${n}</b>${
        bar != null ? `<span class="cm-nb" aria-hidden="true"><i style="width:${bar}%"></i></span>` : ''
      }<small class="cm-ns">${sub}</small></${go ? 'button' : 'div'}>`;
    };
  const dueWord = day === 'all' ? 'Due this week' : day === wdOf(today()) ? 'Due today' : 'Due on ' + CK_DAYS[day];
  return `<div class="cm-nums" id="cmNums" data-tour="dash.nums">${tile({
    k: t.in ? 'in' : 'due',
    n: t.due,
    label: dueWord,
    tone: 'due',
    icon: 'cal',
    bar: of(t.in + t.done),
    sub: t.due ? (t.in ? t.in + ' in, to answer' : t.in + t.done + ' of ' + t.due + ' in') : 'No check-ins fall here',
  })}${tile({
    k: 'done',
    n: t.done,
    label: 'Done',
    tone: 'good',
    icon: 'check',
    bar: of(t.done),
    sub: t.due ? 'Answered, of ' + t.due : 'Answered',
  })}${tile({
    k: 'over',
    n: t.over,
    label: 'Overdue',
    tone: 'warn',
    icon: 'clock',
    bar: of(t.over),
    sub: t.over ? 'Not in yet, past the day' : 'Nobody behind',
  })}${tile({
    k: 'missed',
    n: t.missed,
    label: 'Missed',
    tone: 'bad',
    icon: 'alert',
    bar: of(t.missed),
    sub: t.missed ? 'No check-in this round' : 'None missed',
  })}${
    pay != null
      ? tile({
          k: 'pay',
          n: pay,
          label: pay === 1 ? 'Payment due' : 'Payments due',
          tone: 'pay',
          icon: 'card',
          sub: 'Open or late',
          act: 'data-act="payHome"',
        })
      : ''
  }</div>`;
}

/* ---------- the board ---------- */
const CM_STAND = {
  in: ['To answer', 'gold'],
  done: ['Answered', 'good'],
  over: ['Overdue', 'bad'],
  missed: ['Missed', 'bad'],
};
function cmFlag(x) {
  // why they are where they are: the first reason the one rule gives, and how many more
  return x.stand === 'over' && x.ck && x.ck.sub && x.at.why.length === 1
    ? 'Check-in overdue · ' + x.ck.sub.toLowerCase()
    : attnLine(x.at) || x.al[0] || '';
}
/* a first name and an initial, as a card has room for: "Aoife B." */
const cmShort = name => {
  const p = String(name).trim().split(/\s+/);
  return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0].toUpperCase() + '.' : p[0];
};
function cmCard(x) {
  const c = x.c,
    tl = x.tl,
    note = tl && tl.n,
    // a note written before this week began is last week's; one written since is this week's
    old = note && tl.at && dkey(new Date(tl.at)) < ckWeek(),
    flag = cmFlag(x),
    st = CM_STAND[x.stand],
    was = cmWasOf(c.id),
    mo = cmDropMonth(c),
    tip = x.own ? '' : "Ember's suggestion, until you set it: " + x.why.join(', ').toLowerCase();
  return `<div class="cm-card${x.own ? '' : ' sug'}" draggable="true" data-tlc="${c.id}"${tip ? ` title="${esc(tip)}"` : ''}><button class="cm-open" data-act="coClient" data-id="${c.id}" aria-label="Open ${esc(c.name)}"><span class="cm-top"><b class="ell">${esc(cmShort(c.name))}</b>${
    x.comp
      ? `<span class="cm-pct tn" title="Compliance: ${esc(x.comp.parts.join(', '))}. Counted from what ${esc(dhFirst(c))} shares.">${x.comp.pct}%</span>`
      : ''
  }</span>${was && was !== x.light ? `<span class="cm-was tiny muted">Was ${esc(cmLightName(was))} last week</span>` : ''}${note ? `<span class="cm-note"><span class="muted">${old ? 'Last week' : 'Note'}:</span> ${esc(note)}</span>` : ''}${
    flag
      ? `<span class="cm-flag" data-why title="${esc(attnWhyWords(x.at).join(' · '))}">${ic('alert')}<span>${esc(flag)}</span></span>`
      : ''
  }${
    st || c.kind === 'sample' || c.self || mo
      ? `<span class="cm-foot">${st ? `<span class="pill ${st[1]}">${st[0]}</span>` : ''}${mo ? `<span class="pill cm-mo" title="Months 3 to 6, when coaching most often stops">Month ${mo}</span>` : ''}${c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}${youPill(c)}</span>`
      : ''
  }</button><button class="icon-btn cm-set" data-act="cmLight" data-id="${c.id}" aria-label="Set the light and note for ${esc(c.name)}" title="Light and note">${ic('more')}</button></div>`;
}
function cmBoard(infos, day) {
  const on = cmOn(infos, day),
    days = [0, 1, 2, 3, 4, 5, 6].filter(d => infos.some(x => x.wd === d)),
    rank = { in: 0, missed: 1, over: 2, due: 3, done: 4, '': 5 },
    tabs =
      days.length > 0
        ? `<div class="chips cm-days" id="cmDays" role="tablist" aria-label="Check-in day">${[['all', 'Everyone']]
            .concat(days.map(d => [d, CK_DAYS[d]]))
            .map(
              ([d, l]) =>
                `<button class="chip-b" role="tab" data-act="cmDay" data-d="${d}" aria-selected="${day === d}" aria-pressed="${day === d}">${l}<span class="dh-n">${d === 'all' ? infos.length : infos.filter(x => x.wd === d).length}</span></button>`,
            )
            .join('')}</div>`
        : '';
  return `<section class="card cm-board" id="cmBoard" data-tour="dash.board"><div class="between cm-bh"><div><h2>${day === 'all' ? 'Everyone' : CK_DAYS[day] + ' check-ins'}</h2><p class="tiny muted">${day === 'all' ? 'Every client, by the light you give them' : 'Clients whose check-in falls on a ' + CK_DAYS[day]}. Drag a card to change its light. A dashed card is Ember's suggestion until you set it.</p></div>${tabs}</div><div class="cm-cols">${LIGHTS.map(
    ([k, name]) => {
      const cards = on
        .filter(x => x.light === k)
        .sort((a, b) => rank[a.stand] - rank[b.stand] || (a.c.name < b.c.name ? -1 : 1));
      return `<div class="cm-col" data-tlcol="${k}"><div class="cm-ch"><i class="cm-dot ${k}"></i><b>${name}</b><span class="muted tn">${cards.length}</span></div>${cards.length ? cards.map(cmCard).join('') : `<p class="cm-none tiny muted">Nobody here</p>`}</div>`;
    },
  ).join('')}</div></section>`;
}
A.cmDay = ({ d }) => {
  CM.day = d === 'all' ? 'all' : +d;
  render();
};

/* dragging a card to another column sets the client's light; the sheet below does the same for touch and keys */
let CMDRAG = '';
const cmColOf = e =>
  CMDRAG && e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('[data-tlcol]')) : null;
document.addEventListener('dragstart', e => {
  const el = e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('[data-tlc]')) : null;
  CMDRAG = el ? el.dataset.tlc || '' : '';
  if (el && e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', CMDRAG);
    el.classList.add('dragging');
  }
});
document.addEventListener('dragover', e => {
  const el = cmColOf(e);
  if (!el) return;
  e.preventDefault();
  $$('.cm-over').forEach(x => x !== el && x.classList.remove('cm-over'));
  el.classList.add('cm-over');
});
document.addEventListener('drop', e => {
  const el = cmColOf(e),
    id = CMDRAG;
  $$('.cm-over').forEach(x => x.classList.remove('cm-over'));
  CMDRAG = '';
  if (!el || !id) return;
  e.preventDefault();
  cmLightTo(id, el.dataset.tlcol);
});
document.addEventListener('dragend', () => {
  CMDRAG = '';
  $$('.cm-over').forEach(x => x.classList.remove('cm-over'));
  $$('.cm-card.dragging').forEach(x => x.classList.remove('dragging'));
});
function cmLightTo(id, k) {
  const c = getClient(id),
    name = (LIGHTS.find(l => l[0] === k) || [])[1];
  if (!c || !name) return;
  CM.undo = { id, was: coMeta(id).tl ? { ...coMeta(id).tl } : null };
  lightPut(id, { c: k });
  render();
  toast(dhFirst(c) + ' is under ' + name + '. Only you see this.', '', { act: 'cmLightUndo', label: 'Undo' });
}
A.cmLightUndo = () => {
  const u = CM.undo;
  if (!u) return;
  CM.undo = null;
  const r = recOf(u.id);
  if (u.was) r.tl = u.was;
  else delete r.tl;
  saveCO();
  render();
};

/* the light and the note in one sheet */
function cmLightBody(c) {
  const tl = lightOf(c),
    x = cmInfo(c),
    sugName = cmLightName(x.sug);
  return `<div class="stack" style="gap:14px"><div class="cm-pick" role="radiogroup" aria-label="Light">${LIGHTS.map(
    ([k, name, word]) =>
      `<button class="cm-pk" role="radio" data-act="cmLightPick" data-c="${k}" aria-checked="${CM.ed.c === k}"><i class="cm-dot ${k}"></i><span><b>${name}</b><small class="tiny muted">${word}</small></span></button>`,
  ).join(
    '',
  )}</div><label class="f">A note for next week<textarea class="inp" id="cmNote" rows="3" maxlength="${LIGHT_NOTE}" placeholder="Keep 2,100, add a fourth set to the press">${esc((tl && tl.n) || '')}</textarea></label>${sugName ? `<div class="cm-why" id="cmWhy"><span class="tiny muted">Ember suggests ${esc(sugName)}, because</span><ul class="tiny">${x.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}<p class="tiny muted">Your own judgement and your own note, kept with your account. ${esc(dhFirst(c))} never sees either.${tl && tl.c ? '' : " The colour marked is Ember's suggestion, from their check-ins and what they share."}</p>${tl ? `<button class="link" data-act="cmLightClear" style="align-self:flex-start">Go back to Ember's suggestion</button>` : ''}</div>`;
}
A.cmLight = ({ id }) => {
  const c = getClient(id);
  if (!c || c.kind === 'me') return;
  const x = cmInfo(c);
  CM.ed = { id, c: x.light || 'g' };
  openSheet(
    `${sh(esc(c.name))}<div class="sheet-b" id="cmLightB">${cmLightBody(c)}</div><div class="sheet-f"><button class="btn" data-act="cmLightSave">Save</button></div>`,
  );
};
A.cmLightPick = ({ c }) => {
  if (!CM.ed) return;
  CM.ed.c = c;
  $$('#cmLightB .cm-pk').forEach(b => b.setAttribute('aria-checked', String(b.dataset.c === c)));
};
A.cmLightSave = () => {
  if (!CM.ed) return;
  const t = /** @type {HTMLTextAreaElement | null} */ ($('#cmNote'));
  lightPut(CM.ed.id, { c: CM.ed.c, n: t ? t.value : '' });
  CM.ed = null;
  closeSheet();
  render();
  toast('Saved. Only you see this.', 'good');
};
A.cmLightClear = () => {
  if (!CM.ed) return;
  lightPut(CM.ed.id, null);
  CM.ed = null;
  closeSheet();
  render();
};
/* a client's light as a dot with its name, for the coach's lists (in place of the engagement score) */
function lightPill(c) {
  if (!guided() || c.kind === 'me' || c.paused || coArchived(c)) return '';
  const x = cmInfo(c),
    l = LIGHTS.find(v => v[0] === x.light);
  return l
    ? `<span class="cm-lp" title="${esc(l[1] + (x.own ? '' : ", Ember's suggestion") + (attnWhyWords(x.at).length ? ': ' + attnWhyWords(x.at).join(' · ') : ''))}"><i class="cm-dot ${x.light}${x.own ? '' : ' sug'}"></i>${l[1]}</span>`
    : '';
}

/* ---------- today in brief: counted by rules; Ember AI's read only when asked ---------- */
function cmBriefCard(infos, day) {
  const on = cmOn(infos, day),
    names = k => on.filter(x => x.light === k).map(x => dhFirst(x.c)),
    lines = briefLines({
      tally: ckTally(on.map(x => x.stand)),
      red: names('r'),
      amber: names('a'),
      unset: on.filter(x => !x.own).length,
      total: on.length,
    }),
    b = AI.sample && CO.brief && CO.brief.d === today() ? CO.brief : null;
  return `<section class="card cm-brief" id="cmBrief" data-tour="dash.brief"><div class="between"><h2>${cmDayName(day)} in brief</h2>${askOn() && AI.sample ? `<button class="link" data-act="askOpen" id="cmAsk">${ic('spark')} Ask Ember AI</button>` : ''}</div><ul class="cm-bl" id="cmBriefL">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>${
    b
      ? `<div class="cm-ai" id="coBrief"><div class="between"><b class="small">A longer read</b><span class="src e">Ember AI</span></div>${b.lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}<p class="tiny muted">${esc(sourceLine('brief', { clients: b.n || 0 }))} It can be wrong: the board is the record. <button class="link" data-act="coBriefGo">Write it again</button></p></div>`
      : AI.sample
        ? `<button class="btn sm ghost" data-act="coBriefGo" id="coBriefGo" style="align-self:flex-start">${ic('spark')} Ask Ember AI for a longer read</button>`
        : ''
  }</section>`;
}

/* ---------- group chats, as a card ---------- */
function cmGroupsCard() {
  if (!(coachingOn() || grSample())) return '';
  if (grOn() && GR.list === null) grLoad();
  const gs = grChats().slice(0, 3);
  if (!gs.length) return '';
  return `<section class="card cm-gr" id="cmGroups"><div class="between"><h2>Group chats</h2><button class="link" data-act="tab" data-tab="groups">All</button></div>${gs.map(g => grRow(g, false)).join('')}</section>`;
}

/* ---------- the phone: the day's numbers as one card ---------- */
function cmNumsPhone(infos, day) {
  const t = ckTally(cmOn(infos, day).map(x => x.stand)),
    inbox = coachingOn() || ckInbox().length,
    pct = t.due ? Math.round(((t.in + t.done) / t.due) * 100) : 0,
    n = (k, v, l) =>
      `<${inbox ? `button data-act="cmNumGo" data-k="${k}"` : 'span'} class="cm-pn ${k}${v ? '' : ' nil'}"><b class="tn">${v}</b><small>${l}</small></${inbox ? 'button' : 'span'}>`;
  return `<div class="cm-pnums" id="cmNums" data-tour="dash.nums"><span class="cm-ph"><span class="cm-pt">${day === 'all' ? "This week's check-ins" : day === wdOf(today()) ? "Today's check-ins" : CK_DAYS[day] + "'s check-ins"}</span>${t.due ? `<span class="cm-pin tn">${t.in + t.done} of ${t.due} in</span>` : ''}</span>${
    t.due ? `<span class="cm-pb" aria-hidden="true"><i style="width:${pct}%"></i></span>` : ''
  }<span class="cm-pg">${n(t.in ? 'in' : 'due', t.due, 'due')}${n('done', t.done, 'done')}${n('over', t.over, 'overdue')}${n('missed', t.missed, 'missed')}</span></div>`;
}

/* ---------- the phone: Clients, the list ---------- */
/* the phone's way to one person in a long list: a search over names, tags and programmes, and the ready views
   the computer's table has (08va-peek.js). Kept for the visit only. */
const CMF = { q: '', k: '' };
const CM_FIND_FROM = 8;
const cmFound = c => {
  const q = CMF.q.trim().toLowerCase();
  return (
    (!CMF.k || readyIn(c, CMF.k)) &&
    (!q || [c.name, (c.st || {}).progN || '', ...coTagsOf(c)].some(t => t.toLowerCase().includes(q)))
  );
};
function cmFindHtml(cs) {
  if (!guided() || cs.length < CM_FIND_FROM) {
    CMF.q = CMF.k = '';
    return '';
  }
  const chips = READY_VIEWS.map(([k, l]) => {
    const n = cs.filter(c => readyIn(c, k)).length;
    if (!n && CMF.k !== k) return '';
    return `<button class="chip-b" data-act="cmReady" data-k="${k}" aria-pressed="${CMF.k === k}">${esc(l)} <span class="tn">${n}</span></button>`;
  }).join('');
  return `<div class="cm-find" id="cmFind"><input class="inp" type="search" data-on="cmFindQ" value="${esc(CMF.q)}" placeholder="Search clients and tags" autocomplete="off" aria-label="Search clients">${chips ? `<div class="cm-fc">${chips}</div>` : ''}</div>`;
}
/* only the list is drawn again, so the keyboard stays up while a name is typed */
function cmListAgain() {
  const old = $('#cmList');
  if (!old) return;
  const t = document.createElement('div');
  t.innerHTML = cmClientsPhone();
  old.replaceWith(t.querySelector('#cmList'));
}
I.cmFindQ = el => {
  CMF.q = el.value;
  cmListAgain();
};
A.cmReady = ({ k }) => {
  CMF.k = CMF.k === k ? '' : k;
  render();
};
function cmClientsPhone() {
  const shown = dhShown(),
    cs = shown.filter(c => !coArchived(c)),
    arch = shown.filter(coArchived),
    mine = cs.filter(c => c.kind !== 'me'),
    order = { r: 0, a: 1, g: 2, '': 3 },
    crow = c => {
      const a = adher(c.st),
        al = coArchived(c) ? [] : alertsFor(c.st, c),
        un = unreadFrom(c);
      return `<button class="crow" data-act="coClient" data-id="${c.id}"><span class="av">${esc(initials(c.name))}</span><span class="grow"><span class="row" style="gap:6px"><b class="ell">${esc(c.name)}</b>${guided() && c.kind === 'live' ? youPill(c) : kindPill(c)}${guided() ? '' : tagPills(c)}</span><span class="small muted ell" style="display:block">${esc(c.st.progN || 'No programme')}${c.st.rehabN ? ' · rehab: ' + esc(c.st.rehabN) : ''}</span>${guided() ? `<span class="row" style="gap:6px;flex-wrap:wrap">${lifePill(lifeFor(c))}${lifeQuiet(c) ? '' : lightPill(c)}</span>${cdTagLine(c)}` : lightPill(c)}</span><span class="cr">${a != null ? (guided() ? `<span class="tiny muted cm-lab"><b class="tn">${a}%</b> of sessions</span>` : `<b class="tn" title="Sessions done, 7 days">${a}%</b>`) : ''}${al.length ? (guided() ? `<span class="pill bad cm-lab">${al.length} to look at</span>` : `<span class="pill bad">${al.length}</span>`) : ''}${un ? `<span class="pill ice">${ic('chat')} ${un}</span>` : ''}</span></button>`;
    },
    light = c => (c.kind === 'me' || c.paused ? '' : cmInfo(c).light),
    sorted = cs
      .map(c => ({ c, l: light(c) }))
      .sort((a, b) => order[a.l] - order[b.l] || (a.c.name < b.c.name ? -1 : 1))
      .map(x => x.c),
    find = cmFindHtml(mine);
  return `<div class="between" id="dhList"><h1 class="sec-h pg-t">Clients</h1><span class="row" style="gap:8px">${mine.length ? `<span class="muted small">${mine.length}</span>` : ''}${ahButtons('clients')}<button class="btn sm ghost" data-act="coAdd">${ic('plus')} Add</button></span></div>${ahWelcome('clients')}
  ${find}${sorted.length ? `<section class="card" style="padding:4px 14px" id="cmList">${sorted.filter(cmFound).map(crow).join('') || '<p class="empty">No client matches that.</p>'}</section>` : `<section class="card"><p class="empty">Nobody yet. Add a client to invite them, or to keep their record by hand.</p>${smpOffer()}</section>`}
  ${cmInvitesPhone()}
  ${arch.length ? `<div class="grp">Archived</div><section class="card" style="padding:4px 14px">${arch.map(crow).join('')}</section>` : ''}
  <div class="row" style="gap:18px;flex-wrap:wrap"><button class="link" data-act="coHeat">Everyone, day by day</button><button class="link" data-act="cdMany">Add several at once</button><button class="link" data-act="mvOpen">Move clients from another app</button>${fmrLink()}</div>
  ${coachingOn() ? '' : shown.some(c => c.kind === 'sample') ? `<div class="banner">${ic('users')}<span>Clients marked Sample are invented, with made-up numbers, plans and notes, so you can see this view working. <button class="link" data-act="coDropSamples">Put the Sample clients away</button></span></div>` : `<button class="link" data-act="coDemoOn" style="align-self:flex-start">Show the Sample clients</button>`}
  <p class="tiny muted">${coachingOn() ? 'Clients who accepted your invitation chose what to share with you.' : 'Live clients are people who share this workspace and open Ember after you share it with them as contributors.'} Everyone else you add here is tracked by you.</p>`;
}

/* ---------- the phone: More, every page that is not on the bar ---------- */
function cmMore() {
  const on = coachingOn(),
    tile = (act, icon, label, data = '', n = 0) =>
      `<button class="dh-sc" data-act="${act}" ${data}>${ic(icon)}<span>${label}</span>${n ? `<b class="cm-tn">${n}</b>` : ''}</button>`,
    // the same groups as the side bar on a computer, each folding by its heading (sbGroup in 08p-codesk.js)
    grid = (k, name, tiles, hot = 0) =>
      sbGroup(k, name, tiles ? `<div class="dh-scs">${tiles}</div>` : '', hot, false, 'cm'),
    due = on || ckInbox().length ? cdToAnswer() : 0;
  const business = grid(
      'business',
      'Business',
      `${tile('tab', 'card', 'Sales', 'data-tab="biz" data-tour="nav.biz"', salesWaiting())}${areaOn('mkt') ? tile('tab', 'flag', 'Marketing', 'data-tab="mkt" data-tour="nav.mkt"') : ''}${areaOn('money') ? tile('tab', 'chart', 'Finance', 'data-tab="money" data-tour="nav.money"') : ''}${teamOn() ? tile('tab', 'users', 'Team', 'data-tab="team" data-tour="nav.team"') : ''}`,
      salesWaiting(),
    ),
    up = jnOn(); // under Clients, as in the side bar
  return `<div class="between"><h1 class="sec-h pg-t">More</h1></div>
  <div id="dhShort" class="stack">${grid(
    'clients',
    'Clients',
    `${on || ckInbox().length ? tile('tab', 'edit', 'Check-ins', 'data-tab="inbox" data-tour="nav.inbox"', due) : ''}${tile('tab', 'cal', 'Calendar', 'data-tab="ccal" data-tour="nav.ccal"')}${tile('tab', 'check', 'Habits', 'data-tab="hbs" data-tour="nav.hbs"', hbSlipCount())}${tile('coHeat', 'pulse', 'Day by day', 'data-tour="nav.coHeat"')}`,
    due + hbSlipCount(),
  )}${up ? business : ''}${grid(
    'library',
    'Library',
    `${tile('lbShelf', 'dumbbell', 'Programmes', 'data-s="progs" data-tour="nav.ltrain"')}${tile('lbShelf', 'fork', 'Nutrition', 'data-s="recipe" data-tour="nav.recipes"')}${tile('lbShelf', 'book', 'Vault', 'data-s="pkgs" data-tour="nav.vault"')}${on ? tile('cfForms', 'pen', 'Forms', 'data-tour="nav.forms"') : ''}${tile('tab', 'search', 'Everything', 'data-tab="library" data-tour="nav.library"')}`,
  )}${grid(
    'community',
    'Community',
    `${areaOn('community') ? tile('tab', 'grid', 'Overview', 'data-tab="community" data-tour="nav.cmyhome"', cmhCount()) + tile('tab', 'users', 'Group chats', 'data-tab="groups" data-tour="nav.community"') + tile('tab', 'trophy', 'Challenges', 'data-tab="journeys" data-tour="nav.journeys"') : ''}${on ? tile('coAll', 'send', 'Broadcasts', 'data-tour="nav.casts"') : ''}${tile('coRules', 'bolt', 'Automations', 'data-tour="nav.rules"')}`,
    cmhCount(),
  )}${up ? '' : business}${grid(
    'adding',
    'Adding clients',
    `${on ? tile('cgInvite', 'link', 'Invite a client') : tile('coProfile', 'shield', 'Your profile')}${tile('cdMany', 'plus', 'Add several')}${tile('mvOpen', 'upload', 'Move clients in')}${on ? tile('coSlots', 'clock', 'Times for calls') : ''}`,
  )}${grid(
    'you',
    'You',
    `${areaOn('ai') ? tile('tab', 'spark', 'Ember AI', 'data-tab="ai" data-tour="nav.ai"') : ''}${tile('coToneEdit', 'edit', 'How you write')}${tile('coExport', 'book', 'Export your work')}${tile('tab', 'sliders', 'Settings', 'data-tab="settings"')}${tile('dhArrange', 'menu', 'Arrange Command')}`,
  )}</div>${payKitTile()}`;
}
