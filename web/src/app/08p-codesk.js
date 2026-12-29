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
// search, filter, tag, the column sorted by, whether it is the board, and the clients ticked
const CD = { q: '', f: 'all', tags: [], s: '', up: false, board: false, view: '', sel: new Set() };
const cdToAnswer = () => ckInbox().filter(k => ckWaits(k)).length;
const cdUnread = () =>
  clientList()
    .filter(c => c.kind !== 'me')
    .reduce((n, c) => n + (unreadFrom(c) ? 1 : 0), 0);

/* the side bar: where the tab bar is on a phone.
   With an account it is the eight areas (the owner's approval, 15 December 2026): Coach Command first, then a
   Coaching heading (Clients and the tools used on clients, with Programmes, Nutrition and Vault each opening the
   Library at those shelves, and Community for group chats and challenges), then a Business heading (Sales on the
   tab `biz`, Marketing, Money, Team), then Ember AI once its page exists and Settings. An entry with nothing
   behind it is not drawn (areaOn in 08vz-areas.js). Search and Add client are in the bar across the top
   (coTopHtml). The device-only tests keep the older list. */
function coSidebar() {
  const lib = lbIsTab(S.tab),
    here = lib
      ? guided()
        ? S.tab === 'ltrain'
          ? 'ltrain'
          : S.tab === 'recipes'
            ? 'recipes'
            : S.tab === 'library'
              ? ''
              : 'vault'
        : 'library'
      : S.tab === 'community' && guided()
        ? 'community'
        : [
              'feed',
              'clients',
              'inbox',
              'msgs',
              'ccal',
              'casts',
              'groups',
              'journeys',
              'hbs',
              'settings',
              'forms',
              'biz',
              'team',
              'mkt',
              'money',
              'ai',
            ].includes(S.tab)
          ? S.tab
          : 'home',
    item = (tab, icon, label, n, hot) =>
      `<button class="sb-i" data-act="tab" data-tab="${tab}" data-tour="nav.${tab}" ${here === tab ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${n ? `<b class="sb-n ${hot ? 'hot' : ''}">${n}</b>` : ''}</button>`,
    tool = (act, icon, label, name = '', more = '', on = false) =>
      `<button class="sb-i" data-act="${act}"${name ? ` data-tour="${name}"` : ''} ${more} ${on ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span></button>`,
    n = clientList().filter(c => c.kind !== 'me' && !coArchived(c)).length,
    due = cdToAnswer();
  if (guided()) {
    const cy = here,
      one = (tab, icon, label, tour, cur) =>
        `<button class="sb-i" data-act="tab" data-tab="${tab}" data-tour="${tour}" ${cur ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span></button>`,
      ck = coachingOn() || ckInbox().length ? due : 0,
      groups = [
        [
          'clients',
          'Clients',
          ['clients', 'inbox', 'msgs', 'ccal', 'hbs'],
          cdUnread() + ck + hbSlipCount(),
          `${item('clients', 'users', 'Clients', n)}
    ${coachingOn() || ckInbox().length ? item('inbox', 'edit', 'Check-ins', due, true) : ''}
    ${item('msgs', 'chat', 'Messages', cdUnread(), true)}
    ${item('ccal', 'cal', 'Calendar')}
    ${item('hbs', 'check', 'Habits', hbSlipCount(), true)}`,
        ],
        [
          'library',
          'Library',
          ['ltrain', 'recipes', 'vault', 'forms'],
          0,
          `${tool('lbShelf', 'dumbbell', 'Programmes', 'nav.ltrain', 'data-s="progs"', here === 'ltrain')}
    ${tool('lbShelf', 'fork', 'Nutrition', 'nav.recipes', 'data-s="recipe"', here === 'recipes')}
    ${tool('lbShelf', 'book', 'Vault', 'nav.vault', 'data-s="pkgs"', here === 'vault')}
    ${coachingOn() ? item('forms', 'pen', 'Forms') : ''}`,
        ],
        [
          'community',
          'Community',
          ['community', 'groups', 'journeys', 'casts'],
          cmhCount(),
          `${areaOn('community') ? `<button class="sb-i" data-act="tab" data-tab="community" data-tour="nav.cmyhome" ${cy === 'community' ? 'aria-current="page"' : ''}>${ic('grid')}<span>Overview</span>${cmhCount() ? `<b class="sb-n hot">${cmhCount()}</b>` : ''}</button>` + one('groups', 'users', 'Group chats', 'nav.community', cy === 'groups') + one('journeys', 'trophy', 'Challenges', 'nav.journeys', cy === 'journeys') : ''}
    ${coachingOn() ? item('casts', 'send', 'Broadcasts') : ''}
    ${tool('coRules', 'bolt', 'Automations', 'nav.rules')}`,
        ],
        [
          'business',
          'Business',
          ['biz', 'mkt', 'money', 'team'],
          salesWaiting(),
          `${item('biz', 'card', 'Sales', salesWaiting(), true)}
    ${areaOn('mkt') ? item('mkt', 'flag', 'Marketing') : ''}
    ${areaOn('money') ? item('money', 'chart', 'Finance') : ''}
    ${teamOn() ? item('team', 'users', 'Team') : ''}`,
        ],
      ];
    // Business sits under Clients once Sales and Marketing are the simpler ones (the approved plan, round 3)
    if (jnOn()) groups.splice(1, 0, ...groups.splice(3, 1));
    return sbFrame(
      '',
      `${item('home', 'target', 'Coach Command')}
    ${groups.map(([k, label, tabs, hot, body]) => sbGroup(k, label, body, hot, tabs.includes(cy))).join('')}
    <div class="sb-sep"></div>
    ${areaOn('ai') ? item('ai', 'spark', 'Ember AI') : ''}
    ${item('settings', 'sliders', 'Settings')}`,
      true,
    );
  }
  return sbFrame(
    `<button class="btn ember sb-main sb-add" data-act="coAdd" data-tour="nav.coAdd">${ic('plus')} Add a client</button>`,
    `<div class="sb-g">Workspace</div>
    ${item('home', 'home', 'Dashboard')}
    ${item('clients', 'users', 'Clients', n)}
    ${coachingOn() || ckInbox().length ? item('inbox', 'edit', 'Check-ins', due, true) : ''}
    ${item('msgs', 'chat', 'Messages', cdUnread(), true)}
    ${item('feed', 'pulse', 'Activity')}
    ${item('library', 'book', 'Library')}
    ${item('biz', 'flag', 'Business', bzWaiting(), true)}
    ${teamOn() ? item('team', 'users', 'Team') : ''}
    ${
      coachingOn()
        ? `<div class="sb-g">Reach your clients</div>
    ${item('groups', 'users', 'Group chats')}
    ${item('journeys', 'flag', 'Journeys')}
    ${item('casts', 'send', 'Broadcasts')}
    ${tool('coRules', 'bolt', 'Automations', 'nav.rules')}`
        : ''
    }
    ${item('settings', 'sliders', 'Settings')}`,
  );
}
/* The bar across the top of the coach's workspace on a computer, with an account: one search on the left, and on
   the right whatever filters the whole workspace, then Add client. It is drawn into the header by renderChrome
   (08-coach.js). Another feature that filters every list (the team's "All coaches") adds a function to CO_TOP that
   returns its control's HTML, or '' when it has nothing to show. */
/** @type {(() => string)[]} */
const CO_TOP = [];
const coTopFind = () =>
  `<button class="co-find" data-act="cmdk" data-tour="nav.find">${ic('search')}<span>Search clients, pages and actions</span><kbd>Ctrl K</kbd></button>`;
const coTopRight = () =>
  `${CO_TOP.map(f => f()).join('')}<button class="btn ember sm co-add" data-act="coAdd" data-tour="nav.coAdd">${ic('plus')} Add client</button>`;
/* Both side bars, the coach's and a person's own (08w-mine.js), have one frame, so swapping one for the other
   moves nothing: the switch, the main button and the search stay pinned at the top, and on a short screen the
   list scrolls between them. Times for calls, Export your work and Payments are rows in Settings (Messages and
   calls, Clients and data, Plan and payments), and on a phone Home shortcuts. */
function sbFrame(main, list, bare = false) {
  // bare: the coach's frame with an account, whose main button and search are in the bar across the top
  if (bare) return `<div class="sb-top bare">${modeSideHtml()}</div><div class="sb-list">${list}${rpSide()}</div>`;
  return `<div class="sb-top">${modeSideHtml()}${main}<button class="sb-find" data-act="cmdk" data-tour="nav.find">${ic('search')}<span>Search or jump to</span><kbd>Ctrl K</kbd></button></div><div class="sb-list">${list}${rpSide()}</div>`;
}
/* A group of the coach's side bar (or of More on a phone) folds by its heading. Folded or open is kept on
   this device (ember:sbShut, a list of group keys), never sent. The group holding the open page is always
   drawn open, and a folded group's heading carries the sum of its red counts, so nothing waiting is hidden. */
const sbShut = () => /** @type {string[]} */ (LS.get('ember:sbShut') || []);
/** @param {string} k @param {string} label @param {string} body @param {number} hot @param {boolean} here */
function sbGroup(k, label, body, hot, here, cls = 'sb') {
  if (!body.trim()) return '';
  const shut = !here && sbShut().includes(k);
  return `<div class="${cls}-grp${shut ? ' shut' : ''}" data-g="${k}"><button class="${cls === 'sb' ? 'sb-g ' : ''}${cls}-gb" data-act="sbFold" data-g="${k}" aria-expanded="${!shut}">${label}${hot ? `<b class="sb-gn">${hot}</b>` : ''}${ic('chev-d')}</button><div class="${cls}-gi">${body}</div></div>`;
}
A.sbFold = ({ g }, el) => {
  const box = el.parentElement;
  if (!box || !g) return;
  const shut = !box.classList.contains('shut'),
    list = sbShut().filter(x => x !== g);
  if (shut) list.push(g);
  LS.set('ember:sbShut', list);
  box.classList.toggle('shut', shut);
  el.setAttribute('aria-expanded', String(!shut));
};
const cdHead = (title, sub, right = '') =>
  `<div class="pg-h"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="pg-a">${right}</div></div>`;
const cdSampleNote = cs =>
  !coachingOn() && cs.some(c => c.kind === 'sample')
    ? `<div class="banner">${ic('users')}<span>Clients marked Sample are invented, with made-up numbers, plans and notes, so you can see the workspace working. <button class="link" data-act="coDropSamples">Put the Sample clients away</button></span></div>`
    : '';

/* ---------- dashboard: the day's work, in order ---------- */
function coDashboard() {
  const cs = clientsShown().filter(c => !coArchived(c)),
    flagged = cs.filter(c => alertsFor(c.st, c).length),
    ad = cs.map(c => adher(c.st)).filter(v => v != null),
    due = cdToAnswer(),
    paying = PAY.reqs.filter(r => r.coach_id === Store.uid && stillPaying(r)).length,
    sv = coachingOn() ? coService() : null,
    stat = (v, l, tab) =>
      `<button class="stat" data-act="tab" data-tab="${tab}"><div class="num">${v}</div><span>${l}</span></button>`;
  // what clients did; the coach's own diary is not shown on their work screen
  const ev = cs
    .filter(c => c.kind !== 'me')
    .flatMap(c => (c.ev || []).map(e => ({ ...e, c })))
    .sort((a, b) => (a.d < b.d ? 1 : -1))
    .slice(0, 9);
  return `${cdHead('Dashboard', niceDate(today()))}${cdSampleNote(cs)}${csSetupCard()}
  <div class="dash-stats">${stat(cs.filter(c => c.kind !== 'me').length, 'Clients', 'clients')}${stat(ad.length ? r0(ad.reduce((a, b) => a + b, 0) / ad.length) + '%' : 'n/a', 'Sessions done, 7 days', 'clients')}${stat(flagged.length, 'Need a look', 'clients')}${coachingOn() ? stat(due, 'Check-ins to answer', 'inbox') : ''}${stat(cdUnread(), 'Unread conversations', 'msgs')}${PAY.srv && PAY.srv.set_up ? `<button class="stat" data-act="payHome"><div class="num">${paying}</div><span>Paying by subscription</span></button>` : ''}</div>
  ${WK ? `<section class="card stack" style="border-color:var(--ember)"><div class="between"><b>${esc(WK.name)}${WK.client && CO.clients[WK.client] ? ' with ' + esc(CO.clients[WK.client].name) : ''}</b><span class="pill gold">In progress</span></div><div class="row" style="gap:10px"><button class="btn sm ember" data-act="wkResume">Resume</button></div></section>` : ''}
  <div class="dash">
    <div class="stack">${coBriefCard()}${coQueueCard()}</div>
    <div class="stack">
      ${cgApplicationsCard()}${cgInvitesCard()}${coAgendaCard()}${coPhasesCard()}
      ${sv ? `<section class="card stack" id="cdService"><h2>Your replies</h2><div><div class="between small"><span>Check-ins answered within a day</span><b class="tn">${sv.fast} of ${sv.of}</b></div><div class="bar ${sv.fast / sv.of >= 0.8 ? 'good' : ''}" style="margin-top:4px"><i style="width:${Math.round((sv.fast / sv.of) * 100)}%"></i></div></div><p class="tiny muted">The last four weeks. ${sv.of - sv.done ? sv.of - sv.done + ' still waiting for you.' : 'None waiting.'}</p></section>` : ''}
      <section class="card" id="cdAct"><div class="between"><h2>Recent activity</h2>${guided() ? `<button class="link" data-act="bell">All activity</button>` : `<button class="link" data-act="tab" data-tab="feed">All activity</button>`}</div>${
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
  </div>`;
}

/* ---------- clients: a table, or a board ---------- */
/* the columns a coach can choose from; Client is always there */
const CD_COLS = {
  tags: ['Tags', null, c => tagPills(c) || '<span class="muted">–</span>'],
  // where they stand with their check-in: the ones to answer sort first
  ck: [
    'Check-in',
    x => (s => (s ? -s.sort : null))(ckStatus(x.c)),
    c => {
      const s = ckStatus(c);
      return s
        ? `<span class="pill ${s.tone}">${s.label}</span>${s.sub ? `<span class="tiny muted" style="display:block">${esc(s.sub)}</span>` : ''}`
        : '<span class="muted">–</span>';
    },
  ],
  prog: [
    'Programme',
    x => (x.c.st.progN || '').toLowerCase() || null,
    (c, st) =>
      st.progN
        ? `<span class="ell" style="display:block">${esc(st.progN)}</span><span class="tiny muted">Week ${st.progWk || 1}${st.progWeeks ? ' of ' + st.progWeeks : ''}</span>`
        : '<span class="muted">None</span>',
  ],
  sess: [
    'Sessions, 7 days',
    x => adher(x.c.st),
    (c, st) => {
      const a = adher(st);
      return a != null
        ? `<span class="row" style="gap:8px"><span class="bar" style="flex:1;min-width:60px"><i style="width:${a}%"></i></span><b class="tn">${a}%</b></span><span class="tiny muted">${st.sess7 || 0} of ${st.plan7}</span>`
        : '<span class="muted">–</span>';
    },
  ],
  food: [
    'Food logged',
    x => (x.c.st.logged7 != null ? x.c.st.logged7 : null),
    (c, st) =>
      st.logged7 != null
        ? `<span class="tn">${st.logged7} of 7 days</span>${st.kcalAvg ? `<span class="tiny muted" style="display:block">${fmt(st.kcalAvg)} kcal a day</span>` : ''}`
        : `<span class="muted">${c.kind === 'live' ? 'Not shared' : '–'}</span>`,
  ],
  kcal: [
    'Calories against target',
    x => (x.c.st.kcalAvg && x.c.st.kcalT ? x.c.st.kcalAvg / x.c.st.kcalT : null),
    (c, st) =>
      st.kcalAvg && st.kcalT
        ? `<span class="tn">${Math.round((st.kcalAvg / st.kcalT) * 100)}%</span><span class="tiny muted" style="display:block">${fmt(st.kcalAvg)} of ${fmt(st.kcalT)}</span>`
        : '<span class="muted">–</span>',
  ],
  kg: [
    'Weight',
    x => (x.c.st.kg30 != null ? x.c.st.kg30 : null),
    (c, st) =>
      st.kg
        ? `<span class="tn">${st.kg} kg</span>${st.kg30 != null ? `<span class="tiny muted" style="display:block">${st.kg30 > 0 ? '+' : ''}${st.kg30} kg in a month</span>` : ''}`
        : '<span class="muted">–</span>',
  ],
  last: [
    'Last active',
    x => (x.c.st.upd ? -daysAgo(x.c.st.upd) : null),
    (c, st) => (st.upd ? `<span class="small">${niceDate(st.upd)}</span>` : '<span class="muted">–</span>'),
  ],
  // who has written: unread first, then the latest; the last line, and a button to answer beside the page
  msg: [
    'Messages',
    x => (t => (t.length ? unreadFrom(x.c) * 1e13 + t[t.length - 1].ts : null))(threadOf(x.c)),
    c => {
      const th = threadOf(c),
        n = unreadFrom(c),
        m = msgTop(c, th, n);
      return `<span class="row cd-msg" style="gap:8px">${c.kind === 'me' ? '' : cdMsgBtn(c, true)}${
        m
          ? `<span style="min-width:0"><span class="small ell" style="display:block;${n ? 'font-weight:600' : ''}">${esc((m.f === 'c' ? 'You: ' : '') + m.t)}</span><span class="tiny muted">${niceDate(dkey(new Date(m.ts)))}</span></span>${n ? `<b class="tab-n" style="position:static;flex:none">${n}</b>` : ''}`
          : '<span class="muted">–</span>'
      }</span>`;
    },
  ],
  phase: [
    'Phase',
    x => (p => (p ? p.n.toLowerCase() : null))(cdPhase(x.c)),
    c => {
      const p = cdPhase(c);
      return p
        ? `<span class="ell" style="display:block">${esc(p.n)}</span><span class="tiny muted">Week ${Math.floor((pdate(today()) - pdate(p.from)) / 6048e5) + 1} of ${p.w || 1}</span>`
        : '<span class="muted">–</span>';
    },
  ],
  pay: [
    'Payment',
    x => (r => (r ? r.status : null))(cdPay(x.c)),
    c => {
      const r = cdPay(c);
      return r
        ? `<span class="pill ${r.status === 'late' ? 'bad' : r.status === 'active' ? 'good' : ''}">${r.status === 'late' ? 'Payment failed' : r.status === 'cancelling' ? 'Stopping' : 'Paying'}</span><span class="tiny muted" style="display:block">${esc(termsWords(r))}</span>`
        : '<span class="muted">–</span>';
    },
  ],
  // who keeps the record: the client in their own Ember account, Ember's sample, or the coach by hand
  acct: [
    'Account',
    x => ({ live: 'a', sample: 'c', manual: 'b' })[x.c.kind] || null,
    c =>
      c.kind === 'live'
        ? c.self
          ? '<span class="small">Your own account</span>'
          : '<span class="small">Ember account</span>'
        : c.kind === 'sample'
          ? '<span class="pill">Sample</span>'
          : c.kind === 'manual'
            ? '<span class="small muted">Kept by you</span>'
            : '<span class="muted">–</span>',
  ],
  look: [
    'Status',
    x =>
      guided() && x.c.kind !== 'me' ? attnOf(x.c).why.length + (attnOf(x.c).level === 'act' ? 10 : 0) : x.al.length,
    (c, st, al) =>
      guided() && c.kind !== 'me'
        ? (a =>
            a.level === 'ok'
              ? '<span class="muted small">On track</span>'
              : `<span class="small at-cell" data-attn="${a.level}" title="${esc(attnWhyWords(a).join(' · '))}">${esc(attnLine(a))}</span>`)(
            attnOf(c),
          )
        : al.length
          ? `<span class="small" style="color:var(--bad)">${esc(al[0])}${al.length > 1 ? ' and ' + (al.length - 1) + ' more' : ''}</span>`
          : '<span class="muted small">On track</span>',
  ],
};
/* a client's conversation from their row, with what is unread on it: their page opens with the cursor in the box */
const cdMsgBtn = (c, bare) => {
  const n = unreadFrom(c);
  return `<button class="icon-btn cd-mb" data-act="cpMsg" data-id="${c.id}" aria-label="Message ${esc(c.name)}${n ? ', ' + n + ' unread' : ''}">${ic('chat')}${n && !bare ? `<b class="tab-n">${n}</b>` : ''}</button>`;
};
const CD_DEFAULT = ['prog', 'ck', 'sess', 'food', 'kg', 'look'];
const cdCols = () => {
  const cols = (CO.cols && CO.cols.length ? CO.cols : CD_DEFAULT).filter(
    k => CD_COLS[k] && (k !== 'pay' || (PAY.srv && PAY.srv.set_up)),
  );
  // filtered to renewals due, when each renews leads the table
  // filtered to New, the first fortnight's marks lead the table
  if (CD.f === 'st:new' && CD_COLS.first) return ['first', ...cols.filter(k => k !== 'first')];
  return CD.f === 'renew' && CD_COLS.renew && trmCash() ? ['renew', ...cols.filter(k => k !== 'renew')] : cols;
};
const cdLastCk = c =>
  c.link
    ? (CG.inbox2 || [])
        .filter(k => k.link_id === c.link && k.kind === 'checkin')
        .map(k => k.week)
        .sort()
        .pop()
    : '';
const cdPhase = c => (p => (p ? phaseNow(p) : null))(coMeta(c.id).phases);
const cdPay = c =>
  c.uid ? PAY.reqs.find(r => r.coach_id === Store.uid && r.client_id === c.uid && stillPaying(r)) : null;
function cdRows() {
  const q = CD.q.trim().toLowerCase();
  const rows = clientsShown()
    .map(c => ({ c, al: alertsFor(c.st, c) }))
    .filter(
      ({ c, al }) =>
        (CD.f === 'arch' ? coArchived(c) : !coArchived(c)) &&
        // the tab of where they are (08va-life.js): Joining, On a break, Stopped sharing...
        (!CD.f.startsWith('life:') || cdLifeOk(c)) &&
        // a ready view (08va-peek.js): Waiting on you, No reply yet, Nothing lined up, No message in 30 days
        (!CD.f.startsWith('rv:') || readyIn(c, CD.f.slice(3))) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          (c.st.progN || '').toLowerCase().includes(q) ||
          coTagsOf(c).some(t => t.toLowerCase().includes(q))) &&
        // any of the tags chosen
        (!CD.tags.length || coTagsOf(c).some(t => CD.tags.includes(t))) &&
        (CD.f === 'all' ||
          CD.f === 'arch' ||
          CD.f.startsWith('life:') ||
          CD.f.startsWith('rv:') ||
          // a term near its end or past it (08vx-terms.js)
          (CD.f === 'renew' && trmDue(c)) ||
          // one of the dashboard's states (08vq-dash.js)
          (CD.f.startsWith('st:') && c.kind !== 'me' && dhStateOf(c, al) === CD.f.slice(3))),
    );
  // sorted by the column chosen; a client with no figure for it goes last either way
  const val = CD.s === 'name' ? x => x.c.name.toLowerCase() : (CD_COLS[CD.s] || [])[1];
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
  const rows = cdRows(),
    cols = cdCols(),
    inv = cdInvRows(cols);
  if (!rows.length)
    return (
      (inv
        ? ''
        : `<tr><td colspan="${cols.length + 3}"><p class="empty">${cdFiltered() ? (CD.f === 'life:invited' ? 'No invitations are waiting.' : 'No client matches that.') : 'No clients yet. Invite one from Add a client.'}</p>${cdFiltered() ? '' : smpOffer()}</td></tr>`) +
      inv
    );
  return (
    rows
      .map(({ c, al }) => {
        const st = c.st || {};
        return `<tr data-act="coClient" data-id="${c.id}" role="button" tabindex="0" aria-label="Open ${esc(c.name)}">
        <td class="pick">${c.kind === 'me' ? '' : `<input type="checkbox" data-act="cdPick" data-id="${c.id}" ${CD.sel.has(c.id) ? 'checked' : ''} aria-label="Select ${esc(c.name)}">`}</td>
        <td><span class="row" style="gap:10px"><span class="av sm">${esc(initials(c.name))}</span><span class="cd-who"><b class="ell" style="display:block">${esc(c.name)}</b><span class="row" style="gap:6px;flex-wrap:wrap">${c.kind === 'live' ? youPill(c) : kindPill(c)}${guided() ? lifePill(lifeFor(c)) + (lifeQuiet(c) ? '' : lightPill(c)) : engPill(c) + (c.paused ? '<span class="pill">Paused</span>' : '')}${cols.includes('tags') || guided() ? '' : tagPills(c)}</span>${guided() ? (cols.includes('tags') ? '' : cdTagLine(c)) + rvWaitLine(c) : ''}</span><span class="cd-btns">${c.kind === 'me' || cols.includes('msg') ? '' : cdMsgBtn(c)}${peekBtn(c)}</span></span></td>
        ${cols.map(k => `<td class="c-${k}">${CD_COLS[k][2](c, st, al)}</td>`).join('')}<td class="cd-ce"></td>
      </tr>`;
      })
      .join('') + inv
  );
}
/* a client's tags under their name, as one line of words: as pills, two of them made every row half as tall again */
function cdTagLine(c) {
  const t = coTagsOf(c);
  return t.length ? `<span class="cd-tags" title="${esc(t.join(', '))}">${esc(t.join(' · '))}</span>` : '';
}
/* the week: everyone on one screen, a row a client and a square a day, over the last 7, 14 or 30 days (the
   same choice a client's Overview keeps, ovDays). Food against target where it is shared, a dot for a session;
   a client tracked by hand has sessions only. Read from what is already here. */
function cdHeat(all) {
  const tk = today(),
    N = ovDays(),
    keys = ovSpan(N),
    rows = (all ? clientList().map(c => ({ c })) : cdRows()).filter(
      x => x.c.kind !== 'me' && (all ? !coArchived(x.c) : true),
    );
  // on a computer the choice of days sits over the squares
  const top = !all && guided() ? `<div class="between cd-hh"><b>The last ${N} days</b>${cdDaysSeg()}</div>` : '';
  if (!rows.length) return `${top}<section class="card"><p class="empty">No client matches that.</p></section>`;
  return `${top}<section class="card ctab-w" id="cdHeat"><table class="ctab heat d${N}"><thead><tr><th>Client</th>${keys.map(k => `<th class="hd${wdOf(k) === 0 ? ' mon' : ''}">${WD[wdOf(k)].slice(0, 1)}<small>${pdate(k).getDate()}</small></th>`).join('')}<th>Food</th><th>Sessions</th></tr></thead><tbody>${rows
    .map(({ c }) => {
      const D = cvData(c),
        food = D.shares('food') && D.diary,
        train = D.shares('training'),
        tg = (D.t || {}).k;
      let nf = 0,
        nt = 0;
      const cells = keys
        .map(k => {
          const h = D.hist[k],
            on = food && h && h.n > 0 && !h.im,
            tr = train && D.sess.some(s => s.d === k && s.kind !== 'rehab');
          if (on) nf++;
          if (tr) nt++;
          return `<td class="hc${wdOf(k) === 0 ? ' mon' : ''}"><i class="${!food ? 'ns' : on ? cvNear(h.k, tg) : 'none'}${tr ? ' tr' : ''}" title="${shortDate(k)}: ${!food ? 'food not shown' : on ? fmt(h.k) + ' kcal' : 'nothing logged'}${tr ? ', trained' : ''}"></i></td>`;
        })
        .join('');
      return `<tr data-act="coClient" data-id="${c.id}" role="button" tabindex="0" aria-label="Open ${esc(c.name)}"><td><b class="ell" style="display:block;max-width:180px">${esc(c.name)}</b>${c.kind === 'sample' ? kindPill(c) : ''}</td>${cells}<td class="tn">${food ? nf + ' of ' + N : '<span class="muted">' + (D.own ? 'By hand' : 'Not shared') + '</span>'}</td><td class="tn">${train ? nt : '<span class="muted">Not shared</span>'}</td></tr>`;
    })
    .join('')}</tbody></table>
    <div class="row tiny muted" style="gap:12px;flex-wrap:wrap;padding:10px 14px"><span class="row" style="gap:5px"><i class="ag-k in"></i>Within 10% of target</span><span class="row" style="gap:5px"><i class="ag-k under"></i>Under</span><span class="row" style="gap:5px"><i class="ag-k over"></i>Over</span><span class="row" style="gap:5px"><i class="ag-k none"></i>Not logged</span><span class="row" style="gap:5px"><i class="ag-k tr"></i>A dot is a session</span></div></section>`;
}
/* how many days the week view covers: 7, 14 or 30, kept with a client's Overview's choice */
const cdDaysSeg = () =>
  segHtml(
    'cdDays',
    OV_DAYS.map(n => [String(n), n + ' days']),
    String(ovDays()),
  );
SEG.cdDays = v => {
  LS.set('ember:ovDays', +v);
  const sh = $('#cdHeatAt');
  if (sh) sh.innerHTML = cdHeat(true);
  else cdRedrawRows();
};
/* the same on a phone, from the clients list */
A.coHeat = () =>
  openSheet(
    `${sh('Everyone, day by day')}<div class="sheet-b">${guided() ? cdDaysSeg() : ''}<div style="overflow-x:auto" id="cdHeatAt">${cdHeat(true)}</div><p class="tiny muted">A square a day for each client. Tap a row to open the client.</p></div>`,
    true,
  );
/* the board: every client in the column their state puts them in, worked out, not dragged */
const CD_STAGES = [
  ['lead', 'Invited and applied'],
  ['new', 'First fortnight'],
  ['active', 'Active'],
  ['look', 'Need a look'],
  ['paused', 'Paused'],
];
function cdStage(c, al) {
  if (c.paused || brkOnFor(c)) return 'paused';
  if (guided()) return (k => (k === 'look' || k === 'quiet' ? 'look' : k === 'new' ? 'new' : 'active'))(attnStateOf(c));
  const e = c.kind === 'live' && c.link && coachingOn() ? engOf(c) : null;
  if (al.length || (e && (e.state === 'Slipping' || e.state === 'Behind'))) return 'look';
  const l = c.link ? CG.clients.find(x => x.id === c.link) : null,
    since = l && l.accepted_at ? dkey(new Date(l.accepted_at)) : coMeta(c.id).since || '';
  return since && since > addDays(today(), -14) ? 'new' : 'active';
}
function cdBoard() {
  const rows = cdRows().filter(x => x.c.kind !== 'me'),
    leads = coachingOn()
      ? CG.clients
          .filter(l => l.status === 'invited')
          .map(l => ({ n: l.client_name || 'No name', s: 'Invited, not accepted yet' }))
          .concat(
            (CG.inbox || []).filter(a => a.status === 'new').map(a => ({ n: a.name, s: 'Applied from your page' })),
          )
      : [];
  return `<div class="board" id="cdBoard">${CD_STAGES.map(([k, l]) => {
    const inn = k === 'lead' ? [] : rows.filter(x => cdStage(x.c, x.al) === k),
      n = k === 'lead' ? leads.length : inn.length;
    return `<div class="b-col"><div class="b-h"><b>${l}</b><span class="muted">${n}</span></div>${
      k === 'lead'
        ? leads
            .map(
              x =>
                `<div class="b-card" style="cursor:default"><b class="ell">${esc(x.n)}</b><span class="tiny muted">${x.s}</span></div>`,
            )
            .join('')
        : inn
            .map(
              ({ c, al }) =>
                `<button class="b-card" data-act="coClient" data-id="${c.id}"><b class="ell">${esc(c.name)}</b><span class="row" style="gap:5px;flex-wrap:wrap">${kindPill(c)}${tagPills(c)}</span><span class="tiny ${al.length ? '' : 'muted'}" style="${al.length ? 'color:var(--bad)' : ''}">${esc(al[0] || c.st.progN || 'No programme')}</span></button>`,
            )
            .join('')
    }${n ? '' : '<p class="tiny muted" style="padding:6px 2px">Nobody here.</p>'}</div>`;
  }).join('')}</div>`;
}
/* is anything narrowing the list? */
const cdFiltered = () => !!(CD.q || CD.tags.length || CD.f !== 'all');
/* a saved view's chips, and the way to save one, show only once there is something to show: a view saved, or a
   search or filter that could be kept */
function cdViewsBar() {
  const views = CO.views || [],
    save = !CD.view && (cdFiltered() || CD.s),
    ready = cdReadyChips();
  if (!views.length && !save && !CD.view && !ready) return '';
  return `<div class="cd-bar" id="cdBar"><div class="chips">${ready}${views
    .map(
      v =>
        `<button class="chip-b" data-act="cdView" data-id="${v.id}" aria-pressed="${CD.view === v.id}">${esc(v.n)}</button>`,
    )
    .join(
      '',
    )}</div>${CD.view ? `<button class="link" data-act="cdViewDel">Remove this view</button>` : save ? `<button class="link" data-act="cdViewSave">Save this view</button>` : ''}</div>`;
}
/* the controls over the list, in one row: search, Status, Tags, how it is laid out, and Add */
const cdStatusName = () =>
  CD.f === 'arch' || CD.f.startsWith('life:') || CD.f.startsWith('rv:')
    ? 'Status'
    : CD.f === 'renew'
      ? 'Renewal due'
      : CD.f.startsWith('st:')
        ? dhStateName(CD.f.slice(3))
        : 'Status';
const cdTagsName = () => (CD.tags.length === 1 ? CD.tags[0] : CD.tags.length ? CD.tags.length + ' tags' : 'Tags');
const cdDrop = (act, id, label, on) =>
  `<button class="btn sm ghost cd-dd${on ? ' on' : ''}" data-act="${act}" id="${id}" aria-haspopup="menu" aria-expanded="false">${esc(label)}${ic('chev-d')}</button>`;
function cdControls() {
  return `<div class="cd-ctl" id="cdCtl"><input class="inp" id="cdQ" type="search" placeholder="Search clients and tags" value="${esc(CD.q)}" data-on="cdQ" autocomplete="off" aria-label="Search clients"><span class="cd-ctr" id="cdCtlR">${cdCtlRest()}</span></div>`;
}
/* everything in the row but the search, which keeps its cursor while the list is drawn again */
function cdCtlRest() {
  return `${cdDrop(
    'cdStatus',
    'cdStatusB',
    cdStatusName(),
    CD.f !== 'all' && !CD.f.startsWith('life:') && !CD.f.startsWith('rv:') && !(guided() && CD.f === 'arch'),
  )}${cdDrop('cdTags', 'cdTagsB', cdTagsName(), CD.tags.length)}${segHtml(
    'cdB',
    [
      ['t', 'Table'],
      ['b', 'Board'],
      ['h', 'Week'],
    ],
    CD.heat ? 'h' : CD.board ? 'b' : 't',
  )}<span class="cd-add"><button class="btn sm ember" data-act="coAdd">${ic('plus')} Add a client</button><button class="btn sm ember cd-addm" data-act="cdAddMenu" aria-label="More ways to add clients" aria-haspopup="menu">${ic('chev-d')}</button></span>`;
}
function coClientsDesk() {
  const cs = clientList();
  return `${cdHead('Clients', cs.filter(c => c.kind !== 'me' && !coArchived(c)).length + ' in your workspace', `<span class="row ah-bar">${ahButtons('clients')}</span><div id="cdCtlAt">${cdControls()}</div>`)}${ahWelcome('clients')}
  <div id="cdBarAt">${cdViewsBar()}</div><div id="cdBulkAt">${bulkBar()}</div>
  <div id="cdMainAt">${cdMain()}</div>
  ${cdSampleNote(cs)}${fmrLink()}
  <p class="tiny muted">${coachingOn() ? 'A client with an Ember account accepted your invitation and chose what to share with you: a figure they do not share shows as not shared.' : 'Everyone you add here is tracked by you.'}</p>`;
}
/* the other ways to add clients, under the arrow beside Add a client */
A.cdAddMenu = (_, el) =>
  openMenu(
    el,
    [
      coachingOn() && { act: 'cgInvite', icon: 'link', label: 'Invite to Ember' },
      { act: 'cdMany', icon: 'users', label: 'Add several clients' },
      { act: 'mvOpen', icon: 'upload', label: 'Move clients from another app' },
    ].filter(Boolean),
  );
/* Status: the five states the dashboard uses, each with how many are in it, and Archived */
A.cdStatus = (_, el) => {
  const all = clientsShown().filter(c => c.kind !== 'me'),
    on = all.filter(c => !coArchived(c)),
    n = {};
  on.forEach(c => {
    const k = dhStateOf(c);
    n[k] = (n[k] || 0) + 1;
  });
  const arch = all.length - on.length,
    renew = on.filter(c => trmDue(c)).length;
  openMenu(
    el,
    [{ act: 'cdF', icon: 'users', label: 'Everyone', data: { f: 'all' }, on: CD.f === 'all', n: on.length }]
      .concat(
        DASH_STATES.map(([k, l]) => ({
          act: 'cdF',
          dot: k,
          label: l,
          data: { f: 'st:' + k },
          on: CD.f === 'st:' + k,
          n: n[k] || 0,
        })),
      )
      .concat(
        renew || CD.f === 'renew'
          ? [{ act: 'cdF', icon: 'cal', label: 'Renewal due', data: { f: 'renew' }, on: CD.f === 'renew', n: renew }]
          : [],
      )
      .concat(
        arch && !guided()
          ? [{ act: 'cdF', icon: 'lock', label: 'Archived', data: { f: 'arch' }, on: CD.f === 'arch', n: arch }]
          : [],
      ),
  );
};
A.cdF = ({ f }) => {
  CD.f = f;
  CD.view = '';
  cdRedrawRows();
};
/* Tags: the coach's own, several at once (a client with any of them shows); the menu stays open while ticking */
A.cdTags = (_, el) => {
  const tags = coAllTags(),
    cs = clientsShown().filter(c => c.kind !== 'me' && !coArchived(c));
  openMenu(
    el,
    tags.length
      ? tags
          .map(t => ({
            act: 'cdTagFlip',
            label: t,
            data: { t },
            on: CD.tags.includes(t),
            n: cs.filter(c => coTagsOf(c).includes(t)).length,
          }))
          .concat(CD.tags.length ? [{ act: 'cdTagsClear', icon: 'x', label: 'Clear tags' }] : [])
      : [{ note: 'No tags yet. Give a client one from their page, under Set up, then Tags.' }],
  );
};
A.cdTagFlip = ({ t }) => {
  CD.tags = CD.tags.includes(t) ? CD.tags.filter(x => x !== t) : CD.tags.concat([t]);
  CD.view = '';
  cdRedrawRows();
  setTimeout(() => {
    const b = $('#cdTagsB');
    if (b) A.cdTags({}, b);
  }, 0);
};
A.cdTagsClear = () => {
  CD.tags = [];
  CD.view = '';
  cdRedrawRows();
};
const cdMain = () =>
  CD.heat
    ? cdHeat()
    : CD.board
      ? cdBoard()
      : `${cdLifeTabs()}<section class="card ctab-w"><table class="ctab"><thead><tr id="cdHead">${cdHeadCells()}</tr></thead><tbody id="cdBody">${cdTableBody()}</tbody></table></section>`;
function cdHeadCells() {
  const th = (k, l, sortable) =>
    `<th aria-sort="${CD.s === k ? (CD.up ? 'ascending' : 'descending') : 'none'}">${sortable ? `<button class="th-b" data-act="cdSort" data-k="${k}">${l}${CD.s === k ? `<span aria-hidden="true">${CD.up ? ' ↑' : ' ↓'}</span>` : ''}</button>` : `<span class="th-b" style="cursor:default">${l}</span>`}</th>`;
  return (
    `<th class="pick"><input type="checkbox" data-act="cdPickAll" aria-label="Select all" ${CD.sel.size && cdRows().every(x => x.c.kind === 'me' || CD.sel.has(x.c.id)) ? 'checked' : ''}></th>` +
    th('name', 'Client', true) +
    cdCols()
      .map(k => th(k, CD_COLS[k][0], !!CD_COLS[k][1]))
      .join('') +
    `<th class="cd-ce"><button class="icon-btn" data-act="cdColsPick" aria-label="Choose columns" title="Columns">${ic('sliders')}</button></th>`
  );
}
const cdRedrawRows = () => {
  const m = $('#cdMainAt'),
    bar = $('#cdBarAt'),
    bulk = $('#cdBulkAt'),
    ctl = $('#cdCtlR');
  if (ctl) ctl.innerHTML = cdCtlRest();
  if (m) m.innerHTML = cdMain();
  if (bar) bar.innerHTML = cdViewsBar();
  if (bulk) bulk.innerHTML = bulkBar();
};
/* a column heading: sort by it; again to turn it round. Names start A to Z, figures highest first. */
A.cdSort = ({ k }) => {
  if (CD.s === k) CD.up = !CD.up;
  else Object.assign(CD, { s: k, up: k === 'name' || k === 'prog' || k === 'phase' });
  CD.view = '';
  cdRedrawRows();
};
I.cdQ = el => {
  CD.q = el.value;
  CD.view = '';
  cdRedrawRows();
};
SEG.cdB = v => {
  CD.board = v === 'b';
  CD.heat = v === 'h';
  cdRedrawRows();
};
/* a saved view: the search, filter, tag and order as they stand, under a name */
A.cdViewSave = () =>
  openSheet(
    `${sh('Save this view')}<div class="sheet-b"><label class="f">Call it<input class="inp" id="cvwN" maxlength="24" placeholder="Monday check-ins" autocomplete="off"></label><p class="tiny muted">Keeps the search, status, tags and order as they are now, one tap away above the list.</p></div><div class="sheet-f"><button class="btn" data-act="cdViewSaveGo">Save</button></div>`,
  );
A.cdViewSaveGo = () => {
  const n = ($('#cvwN').value || '').trim().slice(0, 24);
  if (!n) return toast('Give it a name.');
  const v = { id: newId(), n, q: CD.q, f: CD.f, tags: CD.tags.slice(), s: CD.s, up: CD.up };
  CO.views = (CO.views || []).concat([v]).slice(-12);
  CD.view = v.id;
  saveCO();
  closeSheet();
  render();
};
A.cdView = ({ id }) => {
  const v = (CO.views || []).find(x => x.id === id);
  if (!v) return;
  if (CD.view === id) Object.assign(CD, { view: '', q: '', f: 'all', tags: [], s: '', up: false });
  else
    Object.assign(CD, {
      view: id,
      q: v.q || '',
      f: cdOldF(v.f),
      tags: v.tags || (v.tag ? [v.tag] : []),
      s: v.s || '',
      up: !!v.up,
    });
  render();
};
/* a view saved before the Status menu: "Need a look" is that state now, and "Live" became the Account column */
const cdOldF = f => (f === 'look' ? 'st:look' : !f || f === 'live' ? 'all' : f);
A.cdViewDel = () => {
  CO.views = (CO.views || []).filter(v => v.id !== CD.view);
  CD.view = '';
  saveCO();
  render();
};
A.cdColsPick = () =>
  openSheet(
    `${sh('Columns')}<div class="sheet-b"><p class="small muted">Choose what the list shows beside each client's name.</p>${Object.entries(
      CD_COLS,
    )
      .filter(([k]) => k !== 'pay' || (PAY.srv && PAY.srv.set_up))
      .filter(([k]) => !['term', 'renew', 'fee'].includes(k) || trmCash()) // typed money: on the web only
      .map(
        ([k, d]) =>
          `<button class="chk" data-act="cdColFlip" data-k="${k}" aria-pressed="${cdCols().includes(k)}"><span class="tb"></span><span><b>${d[0]}</b></span></button>`,
      )
      .join('')}</div><div class="sheet-f"><button class="btn" data-act="close">Done</button></div>`,
    true,
  );
A.cdColFlip = ({ k }, el) => {
  const on = el.getAttribute('aria-pressed') !== 'true',
    cur = cdCols().filter(x => x !== k),
    all = Object.keys(CD_COLS);
  el.setAttribute('aria-pressed', on);
  CO.cols = (on ? cur.concat([k]) : cur).sort((a, b) => all.indexOf(a) - all.indexOf(b));
  if (!CO.cols.length) CO.cols = ['look'];
  saveCO();
  cdRedrawRows();
};

/* ---------- check-ins ---------- */
function coInboxDesk() {
  if (ckrOn()) return coInboxQueue(); // with an account, the queue (08vr-ckreview.js)
  const card = cgInboxCard();
  return `${cdHead('Check-ins', 'Answers waiting for you, and check-ins that are late')}
  <div class="dash" data-tour="ck.page"><div class="stack">${card || `<section class="card"><h2>Check-ins</h2><p class="empty">Nothing waiting for an answer, and nobody is late.</p></section>`}</div>
  <div class="stack"><section class="card stack"><h2>How check-ins work</h2><p class="small muted">Each client can have their own form, how often it is sent and on which day: open a client, then Check-ins. Their week's figures travel with their answers, and your reply goes back to their Coach space.</p><button class="btn ghost" data-act="cfForms" style="align-self:flex-start">${ic('pen')} Your forms</button></section></div></div>`;
}

/* which page the workspace shows */
function coDeskView() {
  if (S.tab !== 'msgs') mxStop();
  return S.tab === 'clients'
    ? coClientsDesk()
    : S.tab === 'inbox' && (coachingOn() || ckInbox().length)
      ? coInboxDesk()
      : S.tab === 'msgs'
        ? coMessagesDesk()
        : lbIsTab(S.tab)
          ? `<div class="pg-lib pg-lb ${S.tab === 'recipes' ? 'pg-kt' : ''}">${lbView(S.tab)}</div>`
          : S.tab === 'casts' && (coachingOn() || !!libStand())
            ? `<div class="pg-lib">${libCastsPage()}</div>`
            : S.tab === 'groups'
              ? `<div class="pg-lib pg-gr">${guided() ? cmyPage('groups') : grPage()}</div>`
              : S.tab === 'journeys'
                ? `<div class="pg-lib pg-jr">${guided() ? cmyPage('journeys') : jrPage()}</div>`
                : S.tab === 'hbs'
                  ? `<div class="pg-lib pg-hb">${coHabitsPage()}</div>`
                  : S.tab === 'settings'
                    ? `<div class="pg-set">${coSettings()}</div>`
                    : S.tab === 'forms'
                      ? fmPage()
                      : S.tab === 'biz'
                        ? bzPage()
                        : areaTab(S.tab)
                          ? areaView(S.tab)
                          : S.tab === 'ccal' && guided()
                            ? cclPage()
                            : S.tab === 'team' && teamOn()
                              ? `<div class="pg-lib pg-tm">${tmPage()}</div>`
                              : S.tab === 'feed'
                                ? `<div class="pg-feed">${coFeed()}</div>`
                                : guided()
                                  ? dhDesk()
                                  : coDashboard();
}
