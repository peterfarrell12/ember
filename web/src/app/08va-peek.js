/* Clients round two, F: who owes a reply, the ready-made views over the clients list, and a look at one client
   without leaving the list. All of it reads what the coach's app already holds (the conversation, the one
   attention rule, the check-in's standing, the coach's own notes); nothing new is stored, sent to the client
   or asked of Ember AI. With an account, on a computer. */

/* who the conversation waits on (replyState in clientlife.js) */
const replyOf = c => {
  if (!c || c.kind === 'me') return { k: '', at: 0 };
  const d = attnSince(c);
  return replyState(threadOf(c), Date.now(), d ? new Date(d + 'T00:00:00').getTime() : 0);
};
/* the ready views: a client counts in one only while they are coached (not archived, not stopped sharing,
   not on a break) */
const readyIn = (c, k) => {
  if (!c || c.kind === 'me' || c.self || coArchived(c) || c.paused || brkOnFor(c)) return false;
  if (k === 'lined') return typeof lineupOf === 'function' && lineupOf(c).length > 0;
  // a client kept by hand has no conversation in Ember to wait on
  if (c.kind === 'manual') return false;
  return replyOf(c).k === k;
};
const readyFilter = () => (CD.f.startsWith('rv:') ? CD.f.slice(3) : '');
/* the chips above the list, with how many are in each; one with nobody in it is not drawn unless chosen */
function cdReadyChips() {
  if (!guided()) return '';
  const cs = clientsShown(),
    cur = readyFilter();
  const chips = READY_VIEWS.map(([k, l]) => {
    const n = cs.filter(c => readyIn(c, k)).length;
    return n || cur === k
      ? `<button class="chip-b rv-c" data-act="cdReady" data-k="${k}" aria-pressed="${cur === k}">${esc(l)}<span class="tn">${n}</span></button>`
      : '';
  }).join('');
  return chips ? `<span class="rv-h tiny muted">Ready views</span>${chips}` : '';
}
A.cdReady = ({ k }) => {
  CD.f = readyFilter() === k ? 'all' : 'rv:' + k;
  CD.view = '';
  cdRedrawRows();
};
/* the line under a name in those views: how long the conversation has waited */
function rvWaitLine(c) {
  const k = readyFilter();
  if (k !== 'you' && k !== 'them') return '';
  const r = replyOf(c);
  return r.at
    ? `<span class="tiny rv-w" data-k="${k}">${k === 'you' ? 'Wrote ' + esc(waitedFor(r.at, Date.now())) + ' ago' : 'You wrote ' + esc(waitedFor(r.at, Date.now())) + ' ago'}</span>`
    : '';
}

/* ---------- a look at one client from their row ---------- */
const PEEK = { id: '', /** @type {MutationObserver | null} */ obs: null };
const peekBtn = c =>
  guided() && coDesk() && c.kind !== 'me'
    ? `<button class="icon-btn pv-btn" data-act="cdPeek" data-id="${c.id}" aria-label="A quick look at ${esc(c.name)}" title="Quick look (Space)">${ic('search')}</button>`
    : '';
A.cdPeek = ({ id }) => {
  PEEK.id = id;
  peekDraw();
};
function peekDraw() {
  const c = clientList().find(x => x.id === PEEK.id);
  let el = $('#cdPeek');
  if (!c) return peekShut();
  if (!el) {
    el = document.createElement('aside');
    el.id = 'cdPeek';
    el.className = 'pv';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'A quick look');
    $('#app').appendChild(el);
    /* leaving the clients table, by any way at all, puts the look away */
    PEEK.obs = new MutationObserver(() => {
      if (!$('#cdBody')) peekShut();
    });
    PEEK.obs.observe($('#app'), { childList: true, subtree: true });
  }
  el.innerHTML = peekHtml(c);
  document.querySelectorAll('#cdBody tr[data-id]').forEach(r => r.classList.toggle('pv-on', r.dataset.id === c.id));
  const f = el.querySelector('[data-to="coClient"]');
  if (f && !el.contains(document.activeElement)) f.focus({ preventScroll: true });
}
function peekShut() {
  const el = $('#cdPeek');
  if (el) el.remove();
  if (PEEK.obs) PEEK.obs.disconnect();
  PEEK.obs = null;
  PEEK.id = '';
  document.querySelectorAll('#cdBody tr.pv-on').forEach(r => r.classList.remove('pv-on'));
}
A.cdPeekShut = () => peekShut();
/* Message or Open: the look is put away first, then the page or the conversation opens as from the row */
A.cdPeekGo = ({ to, id }) => {
  peekShut();
  if (to === 'chat' || to === 'coClient') A[to]({ id });
};
/* the clients in the order the list shows them, to step through with J and K */
function peekStep(d) {
  const ids = cdRows()
      .map(x => x.c)
      .filter(c => c.kind !== 'me')
      .map(c => c.id),
    i = ids.indexOf(PEEK.id);
  if (!ids.length) return;
  PEEK.id = ids[(i + d + ids.length) % ids.length];
  peekDraw();
}
A.cdPeekStep = ({ d }) => peekStep(+d);
function peekHtml(c) {
  const life = lifeFor(c),
    a = attnOf(c),
    th = threadOf(c),
    lastU = th.filter(m => m.f === 'u').pop(),
    lastC = th.filter(m => m.f === 'c').pop(),
    ck = ckStatus(c),
    note = (c.notes || [])[0],
    first = esc(c.name.split(' ')[0]),
    msg = (m, who) =>
      m
        ? `<div class="pv-m"><span class="tiny muted">${who}, ${esc(waitedFor(m.ts, Date.now()))} ago</span><span class="small pv-t">${esc(m.t ? String(m.t).slice(0, 160) : m.media ? 'A file' : 'A message')}</span></div>`
        : '',
    rs = replyOf(c);
  return `<div class="pv-h"><span class="av">${esc(initials(c.name))}</span><div class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(c.name)}</b><span class="row" style="gap:6px;flex-wrap:wrap">${kindPill(c)}${lifePill(life, true)}</span></div><button class="icon-btn" data-act="cdPeekStep" data-d="-1" aria-label="The client before" title="K">${ic('chev-l')}</button><button class="icon-btn" data-act="cdPeekStep" data-d="1" aria-label="The next client" title="J">${ic('chev-r')}</button><button class="icon-btn" data-act="cdPeekShut" aria-label="Close">${ic('x')}</button></div>
  <div class="pv-body stack">
    ${life && life.k !== 'active' ? `<p class="small" id="pkLife">${esc(life.words)}.</p>` : ''}
    ${lifeQuiet(c) || c.paused ? '' : a.level === 'ok' ? `<p class="small" id="pkAttn">Nothing needs you by Ember's count.</p>` : `<div class="at-line" id="pkAttn" data-attn="${a.level}"><b>${ATTN_NAME[a.level]}</b>${a.level === 'unknown' ? '' : attnWhyHtml(a, 4)}</div>`}
    <div class="pv-s"><span class="tiny muted">Check-in</span><span class="small">${ck ? `<span class="pill ${ck.tone}">${esc(ck.label)}</span> ${esc(ck.sub || '')}` : 'None set'}</span></div>
    ${
      c.kind === 'manual'
        ? ''
        : `<div class="pv-s" id="pkMsgs"><span class="tiny muted">Messages${rs.k === 'you' ? ' · waiting on you' : rs.k === 'them' ? ' · no reply yet' : ''}</span>${msg(lastU, first) + msg(lastC, 'You') || '<span class="small muted">Nothing yet either way.</span>'}</div>`
    }
    ${note ? `<div class="pv-s"><span class="tiny muted">Your latest note, ${esc(niceDate(note.d))}</span><span class="small pv-t">${esc(note.t.slice(0, 200))}</span></div>` : ''}
  </div>
  <div class="pv-f">${c.kind === 'manual' ? '' : `<button class="btn sm ember" data-act="cdPeekGo" data-to="chat" data-id="${c.id}">${ic('chat')} Message</button>`}<button class="btn sm ghost" data-act="cdPeekGo" data-to="coClient" data-id="${c.id}">Open their page</button></div>
  <p class="tiny muted pv-k">J and K for the next and the last, Esc to close.</p>`;
}
/* Space on a row opens the look; J, K and Esc while it is open */
document.addEventListener('keydown', e => {
  const t = /** @type {HTMLElement} */ (e.target),
    typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (PEEK.id && !$('#cdPeek')) PEEK.id = '';
  if (PEEK.id && !$('#cdBody')) return peekShut();
  if (PEEK.id) {
    if (e.key === 'Escape') {
      e.preventDefault();
      peekShut();
    } else if (e.key === 'j' || e.key === 'k') {
      e.preventDefault();
      peekStep(e.key === 'j' ? 1 : -1);
    }
    return;
  }
  if (e.key === ' ' && t && t.matches && t.matches('#cdBody tr[data-id]') && guided() && coDesk()) {
    e.preventDefault();
    A.cdPeek({ id: t.dataset.id });
  }
});
