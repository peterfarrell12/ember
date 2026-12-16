/* A client's first fortnight, for the coach (rules in firstdays.js): the marks under a new client's header,
   the "New this fortnight" card on Coach Command, a column when Clients is filtered to New, and each waiting
   invitation with its age and words to copy. Everything is read from what the coach's app already holds: the
   link's dates, the check-ins that came in, the client's status and what they answered to an offer. The only
   things kept are the day a programme or targets went (progSent, tSent) and a strip the coach put away
   (fdHide), all in the coach's own record. With an account only; nothing here goes to the client or Ember AI. */
function fdLinkOf(c) {
  return c.link ? (CG.clients || []).find(x => x.id === c.link) || null : null;
}
/* what is known about a client's first days, for the rules; an invitation (a link not yet accepted) too */
function fdFacts(c, link) {
  const l = link || fdLinkOf(c),
    rec = c ? coMeta(c.id) : {},
    st = (c && c.st) || {},
    sample = c && c.kind === 'sample',
    share = sample ? { food: true, training: true } : (c && c.share) || {},
    seen = new Set(),
    list = c
      ? ckList(c)
          .concat(sample ? [] : (CG.inbox2 || []).filter(k => k.link_id === c.link))
          .filter(k => !seen.has(k.id) && seen.add(k.id))
      : [],
    cks = list.filter(k => k.kind === 'checkin'),
    resp = (c && c.resp) || {},
    offer = (k, sent, live) => (!sent ? null : resp[k] ? (resp[k].yes ? 'yes' : 'no') : live ? 'yes' : 'wait');
  return {
    today: today(),
    invited: l && l.created_at ? String(l.created_at).slice(0, 10) : '',
    accepted: c ? attnSince(c) : '',
    share: { food: !!share.food, training: !!share.training },
    consult: list.some(k => k.kind === 'consult') ? true : rec.consult ? false : null,
    food: share.food ? (st.logged7 || 0) > 0 || (st.kcalAvg || 0) > 0 : null,
    session: share.training ? st.lastSess != null || (st.sess7 || 0) > 0 : null,
    checkin: cks.length ? true : rec.ck && rec.ck.qs && rec.ck.qs.length ? false : null,
    replied: cks.some(k => k.feedback_at || k.feedback),
    prog: offer('prog', rec.progId, !!st.progN),
    progSent: rec.progSent || '',
    // a quick change (now: 1) is in place the moment it is sent
    targets: offer('t', rec.t, !!(rec.t && rec.t.now)),
    targetsSent: rec.tSent || '',
  };
}
/* is this client in their first fortnight, for the coach's screens? never a coach as their own client */
function fdNew(c) {
  if (!guided() || !c || c.kind === 'me' || c.self || c.paused || coArchived(c)) return 0;
  return firstDay({ accepted: attnSince(c), today: today() });
}
/* a stalled new client, as a reason for the one rule (08va-attention.js) */
function fdStalledFor(c) {
  return fdNew(c) ? firstStalled(fdFacts(c)) : null;
}
const fdMarksHtml = marks =>
  `<span class="fd-marks">${marks.map(m => `<span class="fd-m${m.done ? ' on' : ''}" data-k="${m.k}">${ic(m.done ? 'check' : 'clock')}${esc(m.label)}</span>`).join('')}</span>`;

/* ---------- under a new client's header ---------- */
function fdStrip(c) {
  const day = fdNew(c);
  if (!day || coMeta(c.id).fdHide) return '';
  const f = fdFacts(c),
    marks = firstMarks(f),
    stall = firstStalled(f);
  return `<div class="fd-strip wide" id="fdStrip" data-tour="client.first"><div class="fd-h"><b>First fortnight</b><span class="tiny muted">Day ${day} of ${FIRST_DAYS.window} · ${marksCount(marks)}</span>${c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}<button class="icon-btn fd-x" data-act="fdHide" data-id="${c.id}" aria-label="Put the first fortnight away" title="Put away">${ic('x')}</button></div>${fdMarksHtml(marks)}${stall ? `<p class="small fd-stall">${ic('alert')}<span>${esc(stall.words)}</span></p>` : ''}</div>`;
}
A.fdHide = ({ id }) => {
  recOf(id).fdHide = 1;
  saveCO();
  render();
  toast('Put away. Their marks are still on Coach Command.');
};

/* ---------- a column when Clients is filtered to New ---------- */
CD_COLS.first = [
  'First fortnight',
  x => fdNew(x.c),
  c => {
    const day = fdNew(c);
    if (!day) return '<span class="muted">–</span>';
    const f = fdFacts(c),
      stall = firstStalled(f);
    return `<span class="small">Day ${day} · ${marksCount(firstMarks(f))}</span>${stall ? `<span class="tiny fd-stall" style="display:block">${esc(stall.words)}</span>` : ''}`;
  },
];

/* ---------- invitations waiting, each with its age ---------- */
const fdWaiting = () => (coachingOn() ? (CG.clients || []).filter(l => l.status === 'invited') : []);
function fdInvAge(l) {
  const n = daysAgo(String(l.created_at || '').slice(0, 10)) || 0;
  return n <= 0 ? 'Sent today' : n === 1 ? 'Sent yesterday' : 'Sent ' + n + ' days ago';
}
const fdInvLate = l => (daysAgo(String(l.created_at || '').slice(0, 10)) || 0) >= FIRST_DAYS.invite;
function fdInvitesHtml() {
  const w = fdWaiting().sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  if (!w.length) return '<p class="empty">No invitations are waiting.</p>';
  return `<section class="card" id="fdInv"><h2>Invitations waiting</h2>${w
    .map(
      l =>
        `<div class="fd-inv"><div class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(l.client_name || 'No name')}</b><span class="tiny ${fdInvLate(l) ? 'fd-stall' : 'muted'}">${fdInvAge(l)}${fdInvLate(l) ? ', not accepted yet' : ''} · Code ${esc(l.code)}</span></div><button class="btn sm ghost" data-act="fdNudge" data-code="${esc(l.code)}" data-name="${esc(l.client_name || '')}">Copy a reminder</button><button class="link" data-act="cgInviteCopy" data-code="${esc(l.code)}">Copy link</button><button class="icon-btn" data-act="cgInviteCancel" data-id="${l.id}" aria-label="Withdraw the invitation for ${esc(l.client_name || 'this client')}">${ic('x')}</button></div>`,
    )
    .join('')}<p class="tiny muted">A reminder is words for you to send yourself: Ember sends nothing.</p></section>`;
}
A.fdNudge = ({ code, name }) =>
  copyText(
    inviteNudge({ first: String(name || '').split(' ')[0], coach: P.coachName || '', link: cgInviteLink(code) }),
    'Reminder copied. Paste it to them.',
  );

/* ---------- Coach Command: New this fortnight ---------- */
function fdCard() {
  if (!guided()) return '';
  const cs = dhClients()
      .map(c => ({ c, day: fdNew(c) }))
      .filter(x => x.day)
      .sort((a, b) => a.day - b.day),
    inv = fdWaiting();
  if (!cs.length && !inv.length) return '';
  const rows = cs
    .map(({ c, day }) => {
      const f = fdFacts(c),
        marks = firstMarks(f),
        stall = firstStalled(f),
        n = marks.filter(m => m.done).length;
      return `<button class="fd-row" data-act="coClient" data-id="${c.id}"><span class="av sm">${esc(initials(c.name))}</span><span class="grow" style="min-width:0"><span class="row" style="gap:6px"><b class="ell">${esc(c.name)}</b>${c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}</span><span class="tiny ${stall ? 'fd-stall' : 'muted'}" style="display:block">${esc(stall ? stall.words : 'Day ' + day + ' · next: ' + ((marks.find(m => !m.done) || {}).label || 'nothing left'))}</span><span class="fd-bar" aria-hidden="true">${marks.map(m => `<i class="${m.done ? 'on' : ''}"></i>`).join('')}</span></span><span class="tn small fd-n">${n} of ${marks.length}</span></button>`;
    })
    .join('');
  return `<section class="card fd-card" id="fdCard" data-tour="dash.first"><div class="between"><h2>New this fortnight</h2>${cs.length ? `<button class="link" data-act="dhState" data-k="new">See all</button>` : ''}</div>${rows}${
    inv.length
      ? `<button class="fd-row fd-invrow" data-act="dhInvites"><span class="av sm">${ic('mail')}</span><span class="grow"><b>${inv.length} invitation${inv.length === 1 ? '' : 's'} waiting</b><span class="tiny ${inv.some(fdInvLate) ? 'fd-stall' : 'muted'}" style="display:block">${inv.some(fdInvLate) ? inv.filter(fdInvLate).length + ' sent ' + FIRST_DAYS.invite + ' days ago or more' : 'Sent, not accepted yet'}</span></span>${ic('chev-r')}</button>`
      : ''
  }</section>`;
}

/* ---------- To do: a new client who has stalled, and an invitation gone quiet ---------- */
function fdQueueRows() {
  if (!guided() || !coachingOn()) return [];
  const out = [];
  for (const l of fdWaiting())
    if (fdInvLate(l))
      out.push({
        id: 'newc:inv:' + l.id,
        pri: 30,
        tone: 'gold',
        name: l.client_name || 'An invitation',
        what: 'Invitation not accepted',
        why: fdInvAge(l),
        go: 'Open',
        act: 'data-act="dhInvites"',
      });
  return out;
}
