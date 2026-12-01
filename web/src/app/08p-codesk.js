/* ================= the coach's workspace on a computer =================
   A coach works at a desk; a client works on a phone. On a wide screen in a browser the coach view is a web
   application: a side bar with every section, a dashboard, a table of clients that can be searched and
   filtered, a client's page that fills the screen, and dialogs in the middle of it. On a phone, and always
   inside the phone app, it stays the phone layout it was (08-coach.js). The two are the same data and the
   same actions; only the frame differs, so nothing here stores anything.

   Which one is shown is decided by the screen, and re-decided when a window is resized (coDesk). */
const CO_WIDE = '(min-width: 1000px)';
const coDesk = () => isCoach() && !isNative() && matchMedia(CO_WIDE).matches;
matchMedia(CO_WIDE).addEventListener('change', () => {
  if (S.ready && isCoach()) render();
});
const CD = { q: '', f: 'all', s: '', up: false }; // search, filter, and the column the table is sorted by
const cdToAnswer = () => (CG.inbox2 || []).filter(k => !k.feedback && k.kind !== 'self').length;

/* the side bar: where the tab bar is on a phone */
function coSidebar() {
  const here = S.tab === 'library' || S.tab === 'feed' || S.tab === 'clients' || S.tab === 'inbox' ? S.tab : 'home',
    item = (tab, icon, label, n, hot) =>
      `<button class="sb-i" data-act="tab" data-tab="${tab}" ${here === tab ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${n ? `<b class="sb-n ${hot ? 'hot' : ''}">${n}</b>` : ''}</button>`,
    tool = (act, icon, label) => `<button class="sb-i" data-act="${act}">${ic(icon)}<span>${label}</span></button>`,
    n = clientList().filter(c => c.kind !== 'me').length,
    due = coachingOn() ? cdToAnswer() : 0;
  return `<div class="sb-g">Workspace</div>
    ${item('home', 'home', 'Dashboard')}
    ${item('clients', 'users', 'Clients', n)}
    ${coachingOn() ? item('inbox', 'edit', 'Check-ins', due, true) : ''}
    ${item('library', 'book', 'Library')}
    ${item('feed', 'pulse', 'Activity')}
    ${
      coachingOn()
        ? `<div class="sb-g">For all your clients</div>
    ${tool('cfForms', 'pen', 'Forms')}
    ${tool('coVault', 'db', 'Vault')}
    ${tool('coMenu', 'fork', 'Recipes and menu')}
    ${tool('coAll', 'send', 'Message everyone')}
    <div class="sb-g">Your business</div>
    ${tool('cgPage', 'flag', 'Your page')}
    ${PAY.srv && PAY.srv.set_up ? tool('payHome', 'card', 'Payments') : ''}`
        : ''
    }
    <div class="sb-sp"></div>
    <button class="btn ember sb-add" data-act="coAdd">${ic('plus')} Add a client</button>`;
}
const cdHead = (title, sub, right = '') =>
  `<div class="pg-h"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="pg-a">${right}</div></div>`;
const cdSampleNote = cs =>
  cs.some(c => c.kind === 'sample')
    ? `<div class="banner">${ic('users')}<span>Clients marked Sample are invented, with made-up numbers, plans and notes, so you can see the workspace working. <button class="link" data-act="coDropSamples">Remove demo data</button></span></div>`
    : '';

/* ---------- dashboard ---------- */
function coDashboard() {
  const cs = clientList(),
    withAl = cs.map(c => ({ c, al: alertsFor(c.st) })),
    flagged = withAl.filter(x => x.al.length),
    ad = cs.map(c => adher(c.st)).filter(v => v != null),
    due = coachingOn() ? cdToAnswer() : 0,
    paying = PAY.reqs.filter(r => r.coach_id === Store.uid && stillPaying(r)).length,
    stat = (v, l, tab) =>
      `<button class="stat" data-act="tab" data-tab="${tab}"><div class="num">${v}</div><span>${l}</span></button>`;
  const ev = cs
    .flatMap(c => (c.ev || []).map(e => ({ ...e, c })))
    .sort((a, b) => (a.d < b.d ? 1 : -1))
    .slice(0, 9);
  const inbox = cgInboxCard();
  return `${cdHead('Dashboard', niceDate(today()))}
  <div class="dash-stats">${stat(cs.filter(c => c.kind !== 'me').length, 'Clients', 'clients')}${stat(ad.length ? r0(ad.reduce((a, b) => a + b, 0) / ad.length) + '%' : 'n/a', 'Sessions done, 7 days', 'clients')}${stat(flagged.length, 'Need a look', 'clients')}${coachingOn() ? stat(due, 'Check-ins to answer', 'inbox') : ''}${PAY.srv && PAY.srv.set_up ? `<button class="stat" data-act="payHome"><div class="num">${paying}</div><span>Paying by subscription</span></button>` : ''}</div>
  ${WK ? `<section class="card stack" style="border-color:var(--ember)"><div class="between"><b>${esc(WK.name)}${WK.client && CO.clients[WK.client] ? ' with ' + esc(CO.clients[WK.client].name) : ''}</b><span class="pill gold">In progress</span></div><div class="row" style="gap:10px"><button class="btn sm ember" data-act="wkResume">Resume</button></div></section>` : ''}
  <div class="dash">
    <div class="stack">
      <section class="card" id="cdLook"><div class="between"><h2>Needs a look</h2><span class="muted small">${flagged.length ? flagged.length + ' of ' + cs.length : ''}</span></div>${
        flagged.length
          ? flagged
              .map(
                ({ c, al }) =>
                  `<button class="entry" data-act="coClient" data-id="${c.id}"><span class="n">${esc(c.name)}</span><span class="k">${ic('chev-r')}</span><span class="s" style="white-space:normal;color:var(--bad)">${esc(al.join(' · '))}</span></button>`,
              )
              .join('')
          : `<p class="empty">Nobody is flagged. Clients show here when they fall behind on sessions, stop logging, or report pain.</p>`
      }</section>
      ${inbox || (coachingOn() ? `<section class="card"><h2>Check-ins</h2><p class="empty">Nothing waiting for an answer.</p></section>` : '')}
    </div>
    <div class="stack">
      <section class="card" id="cdAct"><div class="between"><h2>Recent activity</h2><button class="link" data-act="tab" data-tab="feed">All activity</button></div>${
        ev.length
          ? ev
              .map(
                e =>
                  `<button class="crow" data-act="coClient" data-id="${e.c.id}"><span class="av sm">${ic(e.k || 'dumbbell')}</span><span class="grow"><b>${esc(e.c.name)}</b><span class="small" style="display:block">${esc(e.s)}</span></span><span class="tiny muted">${niceDate(e.d)}</span></button>`,
              )
              .join('')
          : `<p class="empty">What your clients do shows here as it happens.</p>`
      }</section>
    </div>
  </div>
  ${cdSampleNote(cs)}`;
}

/* ---------- clients: a table ---------- */
function cdRows() {
  const q = CD.q.trim().toLowerCase();
  const rows = clientList()
    .map(c => ({ c, al: alertsFor(c.st) }))
    .filter(
      ({ c, al }) =>
        (!q || c.name.toLowerCase().includes(q) || (c.st.progN || '').toLowerCase().includes(q)) &&
        (CD.f === 'all' || (CD.f === 'look' && al.length) || (CD.f === 'live' && c.kind === 'live')),
    );
  // sorted by the column chosen; a client with no figure for it goes last either way
  const val = {
    name: x => x.c.name.toLowerCase(),
    prog: x => (x.c.st.progN || '').toLowerCase() || null,
    sess: x => adher(x.c.st),
    food: x => (x.c.st.logged7 != null ? x.c.st.logged7 : null),
    kg: x => (x.c.st.kg30 != null ? x.c.st.kg30 : null),
    look: x => x.al.length,
  }[CD.s];
  if (val)
    rows.sort((a, b) => {
      const x = val(a),
        y = val(b);
      if (x == null || y == null) return (x == null) - (y == null);
      return (x < y ? -1 : x > y ? 1 : 0) * (CD.up ? 1 : -1);
    });
  return rows;
}
function cdTableBody() {
  const rows = cdRows();
  if (!rows.length)
    return `<tr><td colspan="6"><p class="empty">${CD.q || CD.f !== 'all' ? 'No client matches that.' : 'No clients yet. Invite one from Add a client.'}</p></td></tr>`;
  return rows
    .map(({ c, al }) => {
      const st = c.st || {},
        a = adher(st);
      return `<tr data-act="coClient" data-id="${c.id}" role="button" tabindex="0" aria-label="Open ${esc(c.name)}">
        <td><span class="row" style="gap:10px"><span class="av sm">${esc(initials(c.name))}</span><span style="min-width:0"><b class="ell" style="display:block">${esc(c.name)}</b><span class="row" style="gap:6px">${kindPill(c)}${engPill(c)}${c.paused ? '<span class="pill">Paused</span>' : ''}</span></span></span></td>
        <td>${st.progN ? `<span class="ell" style="display:block">${esc(st.progN)}</span><span class="tiny muted">Week ${st.progWk || 1}${st.progWeeks ? ' of ' + st.progWeeks : ''}</span>` : '<span class="muted">None</span>'}</td>
        <td>${a != null ? `<span class="row" style="gap:8px"><span class="bar" style="flex:1;min-width:60px"><i style="width:${a}%"></i></span><b class="tn">${a}%</b></span><span class="tiny muted">${st.sess7 || 0} of ${st.plan7}</span>` : '<span class="muted">–</span>'}</td>
        <td class="tn">${st.logged7 != null ? `${st.logged7} of 7 days${st.kcalAvg ? `<span class="tiny muted" style="display:block">${fmt(st.kcalAvg)} kcal a day</span>` : ''}` : '<span class="muted">Not shared</span>'}</td>
        <td class="tn">${st.kg ? `${st.kg} kg${st.kg30 != null ? `<span class="tiny muted" style="display:block">${st.kg30 > 0 ? '+' : ''}${st.kg30} kg in a month</span>` : ''}` : '<span class="muted">–</span>'}</td>
        <td>${al.length ? `<span class="small" style="color:var(--bad)">${esc(al[0])}${al.length > 1 ? ' and ' + (al.length - 1) + ' more' : ''}</span>` : '<span class="muted small">On track</span>'}</td>
      </tr>`;
    })
    .join('');
}
function coClientsDesk() {
  const cs = clientList();
  return `${cdHead(
    'Clients',
    cs.filter(c => c.kind !== 'me').length + ' in your workspace',
    `<input class="inp" id="cdQ" type="search" placeholder="Search clients" value="${esc(CD.q)}" data-on="cdQ" autocomplete="off" aria-label="Search clients">${segHtml(
      'cdF',
      [
        ['all', 'All'],
        ['look', 'Need a look'],
        ['live', 'Live'],
      ],
      CD.f,
    )}<button class="btn sm ember" data-act="coAdd">${ic('plus')} Add a client</button>`,
  )}
  <section class="card ctab-w"><table class="ctab"><thead><tr id="cdHead">${cdHeadCells()}</tr></thead><tbody id="cdBody">${cdTableBody()}</tbody></table></section>
  ${cdSampleNote(cs)}
  <p class="tiny muted">${coachingOn() ? 'Live clients are people who accepted your invitation and chose what to share with you: a figure they do not share shows as not shared.' : 'Everyone you add here is tracked by you.'}</p>`;
}
const CD_COLS = [
  ['name', 'Client'],
  ['prog', 'Programme'],
  ['sess', 'Sessions, 7 days'],
  ['food', 'Food logged'],
  ['kg', 'Weight'],
  ['look', 'Status'],
];
function cdHeadCells() {
  return CD_COLS.map(
    ([k, l]) =>
      `<th aria-sort="${CD.s === k ? (CD.up ? 'ascending' : 'descending') : 'none'}"><button class="th-b" data-act="cdSort" data-k="${k}">${l}${CD.s === k ? `<span aria-hidden="true">${CD.up ? ' ↑' : ' ↓'}</span>` : ''}</button></th>`,
  ).join('');
}
const cdRedrawRows = () => {
  const b = $('#cdBody'),
    h = $('#cdHead');
  if (b) b.innerHTML = cdTableBody();
  if (h) h.innerHTML = cdHeadCells();
};
/* a column heading: sort by it; again to turn it round. Names start A to Z, figures highest first. */
A.cdSort = ({ k }) => {
  if (CD.s === k) CD.up = !CD.up;
  else Object.assign(CD, { s: k, up: k === 'name' || k === 'prog' });
  cdRedrawRows();
};
I.cdQ = el => {
  CD.q = el.value;
  cdRedrawRows();
};
SEG.cdF = v => {
  CD.f = v;
  cdRedrawRows();
};

/* ---------- check-ins ---------- */
function coInboxDesk() {
  const card = cgInboxCard();
  return `${cdHead('Check-ins', 'Answers waiting for you, and check-ins that are late')}
  <div class="dash"><div class="stack">${card || `<section class="card"><h2>Check-ins</h2><p class="empty">Nothing waiting for an answer, and nobody is late.</p></section>`}</div>
  <div class="stack"><section class="card stack"><h2>How check-ins work</h2><p class="small muted">Each client can have their own form, how often it is sent and on which day: open a client, then Plan, then Check-in. Their week's figures travel with their answers, and your reply goes back to their Coach space.</p><button class="btn ghost" data-act="cfForms" style="align-self:flex-start">${ic('pen')} Your forms</button></section></div></div>`;
}

/* which page the workspace shows */
function coDeskView() {
  return S.tab === 'clients'
    ? coClientsDesk()
    : S.tab === 'inbox' && coachingOn()
      ? coInboxDesk()
      : S.tab === 'library'
        ? `<div class="pg-lib">${coLibrary()}</div>`
        : S.tab === 'feed'
          ? `<div class="pg-feed">${coFeed()}</div>`
          : coDashboard();
}
