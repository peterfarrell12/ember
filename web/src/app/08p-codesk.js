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
const CD = { q: '', f: 'all', tag: '', s: '', up: false, board: false, view: '', sel: new Set() };
const cdToAnswer = () => ckInbox().filter(k => ckWaits(k)).length;
const cdUnread = () =>
  clientList()
    .filter(c => c.kind !== 'me')
    .reduce((n, c) => n + (unreadFrom(c) ? 1 : 0), 0);

/* the side bar: where the tab bar is on a phone */
function coSidebar() {
  const here = lbIsTab(S.tab)
      ? 'library'
      : ['feed', 'clients', 'inbox', 'msgs', 'casts', 'groups', 'journeys', 'hbs', 'settings', 'forms'].includes(S.tab)
        ? S.tab
        : 'home',
    item = (tab, icon, label, n, hot) =>
      `<button class="sb-i" data-act="tab" data-tab="${tab}" data-tour="nav.${tab}" ${here === tab ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${n ? `<b class="sb-n ${hot ? 'hot' : ''}">${n}</b>` : ''}</button>`,
    tool = (act, icon, label, name = '') =>
      `<button class="sb-i" data-act="${act}"${name ? ` data-tour="${name}"` : ''}>${ic(icon)}<span>${label}</span></button>`,
    n = clientList().filter(c => c.kind !== 'me' && !coArchived(c)).length,
    due = cdToAnswer();
  return sbFrame(
    `<button class="btn ember sb-main sb-add" data-act="coAdd">${ic('plus')} Add a client</button>`,
    `<div class="sb-g">Workspace</div>
    ${item('home', 'home', 'Dashboard')}
    ${item('clients', 'users', 'Clients', n)}
    ${coachingOn() || ckInbox().length ? item('inbox', 'edit', 'Check-ins', due, true) : ''}
    ${item('msgs', 'chat', 'Messages', cdUnread(), true)}
    ${guided() ? item('hbs', 'check', 'Habits', hbSlipCount(), true) : ''}
    ${coachingOn() ? item('forms', 'pen', 'Forms') : ''}
    ${guided() ? '' : item('feed', 'pulse', 'Activity')}
    ${item('library', 'book', 'Library')}
    ${
      coachingOn()
        ? `<div class="sb-g">Reach your clients</div>
    ${item('groups', 'users', 'Group chats')}
    ${item('journeys', 'flag', 'Journeys')}
    ${item('casts', 'send', 'Broadcasts')}
    ${tool('coRules', 'bolt', 'Automations', 'nav.rules')}
    <div class="sb-g">Your business</div>
    ${tool('cgPage', 'flag', 'Your page')}
    ${tool('coLeads', 'users', 'Leads')}`
        : `<div class="sb-g">Your business</div>
    ${tool('coLeads', 'users', 'Leads')}`
    }
    ${item('settings', 'sliders', 'Settings')}`,
  );
}
/* Both side bars, the coach's and a person's own (08w-mine.js), have one frame, so swapping one for the other
   moves nothing: the switch, the main button and the search stay pinned at the top, and on a short screen the
   list scrolls between them. Times for calls, Export your work and Payments are rows in Settings (Messages and
   calls, Clients and data, Plan and payments), and on a phone Home shortcuts. */
function sbFrame(main, list) {
  return `<div class="sb-top">${modeSideHtml()}${main}<button class="sb-find" data-act="cmdk" data-tour="nav.find">${ic('search')}<span>Search or jump to</span><kbd>Ctrl K</kbd></button></div><div class="sb-list">${list}</div>`;
}
const cdHead = (title, sub, right = '') =>
  `<div class="pg-h"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="pg-a">${right}</div></div>`;
const cdSampleNote = cs =>
  cs.some(c => c.kind === 'sample')
    ? `<div class="banner">${ic('users')}<span>Clients marked Sample are invented, with made-up numbers, plans and notes, so you can see the workspace working. <button class="link" data-act="coDropSamples">Remove demo data</button></span></div>`
    : '';

/* ---------- dashboard: the day's work, in order ---------- */
function coDashboard() {
  const cs = clientsShown().filter(c => !coArchived(c)),
    flagged = cs.filter(c => alertsFor(c.st).length),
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
        m = th[th.length - 1],
        n = unreadFrom(c);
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
  look: [
    'Status',
    x => x.al.length,
    (c, st, al) =>
      al.length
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
const cdCols = () =>
  (CO.cols && CO.cols.length ? CO.cols : CD_DEFAULT).filter(
    k => CD_COLS[k] && (k !== 'pay' || (PAY.srv && PAY.srv.set_up)),
  );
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
    .map(c => ({ c, al: alertsFor(c.st) }))
    .filter(
      ({ c, al }) =>
        (CD.f === 'arch' ? coArchived(c) : !coArchived(c)) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          (c.st.progN || '').toLowerCase().includes(q) ||
          coTagsOf(c).some(t => t.toLowerCase().includes(q))) &&
        (!CD.tag || coTagsOf(c).includes(CD.tag)) &&
        (CD.f === 'all' ||
          CD.f === 'arch' ||
          (CD.f === 'look' && al.length) ||
          (CD.f === 'live' && c.kind === 'live') ||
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
    cols = cdCols();
  if (!rows.length)
    return `<tr><td colspan="${cols.length + 2}"><p class="empty">${CD.q || CD.f !== 'all' || CD.tag ? 'No client matches that.' : 'No clients yet. Invite one from Add a client.'}</p></td></tr>`;
  return rows
    .map(({ c, al }) => {
      const st = c.st || {};
      return `<tr data-act="coClient" data-id="${c.id}" role="button" tabindex="0" aria-label="Open ${esc(c.name)}">
        <td class="pick">${c.kind === 'me' ? '' : `<input type="checkbox" data-act="cdPick" data-id="${c.id}" ${CD.sel.has(c.id) ? 'checked' : ''} aria-label="Select ${esc(c.name)}">`}</td>
        <td><span class="row" style="gap:10px"><span class="av sm">${esc(initials(c.name))}</span><span style="min-width:0"><b class="ell" style="display:block">${esc(c.name)}</b><span class="row" style="gap:6px;flex-wrap:wrap">${kindPill(c)}${engPill(c)}${c.paused ? '<span class="pill">Paused</span>' : ''}${cols.includes('tags') ? '' : tagPills(c)}</span></span>${c.kind === 'me' || cols.includes('msg') ? '' : cdMsgBtn(c)}</span></td>
        ${cols.map(k => `<td class="c-${k}">${CD_COLS[k][2](c, st, al)}</td>`).join('')}
      </tr>`;
    })
    .join('');
}
/* the fortnight: everyone on one screen, a row a client and a square a day. Food against target where it is
   shared, a dot for a session; a client tracked by hand has sessions only. Read from what is already here. */
function cdHeat(all) {
  const tk = today(),
    keys = Array.from({ length: 14 }, (_, i) => addDays(tk, i - 13)),
    rows = (all ? clientList().map(c => ({ c })) : cdRows()).filter(
      x => x.c.kind !== 'me' && (all ? !coArchived(x.c) : true),
    );
  if (!rows.length) return `<section class="card"><p class="empty">No client matches that.</p></section>`;
  return `<section class="card ctab-w" id="cdHeat"><table class="ctab heat"><thead><tr><th>Client</th>${keys.map(k => `<th class="hd${wdOf(k) === 0 ? ' mon' : ''}">${WD[wdOf(k)].slice(0, 1)}<small>${pdate(k).getDate()}</small></th>`).join('')}<th>Food</th><th>Sessions</th></tr></thead><tbody>${rows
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
      return `<tr data-act="coClient" data-id="${c.id}" role="button" tabindex="0" aria-label="Open ${esc(c.name)}"><td><b class="ell" style="display:block;max-width:180px">${esc(c.name)}</b>${c.kind === 'sample' ? kindPill(c) : ''}</td>${cells}<td class="tn">${food ? nf + ' of 14' : '<span class="muted">' + (D.own ? 'By hand' : 'Not shared') + '</span>'}</td><td class="tn">${train ? nt : '<span class="muted">Not shared</span>'}</td></tr>`;
    })
    .join('')}</tbody></table>
    <div class="row tiny muted" style="gap:12px;flex-wrap:wrap;padding:10px 14px"><span class="row" style="gap:5px"><i class="ag-k in"></i>Within 10% of target</span><span class="row" style="gap:5px"><i class="ag-k under"></i>Under</span><span class="row" style="gap:5px"><i class="ag-k over"></i>Over</span><span class="row" style="gap:5px"><i class="ag-k none"></i>Not logged</span><span class="row" style="gap:5px"><i class="ag-k tr"></i>A dot is a session</span></div></section>`;
}
/* the same on a phone, from the clients list */
A.coHeat = () =>
  openSheet(
    `${sh('The fortnight')}<div class="sheet-b"><div style="overflow-x:auto">${cdHeat(true)}</div><p class="tiny muted">Everyone's last 14 days. Tap a row to open the client.</p></div>`,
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
  if (c.paused) return 'paused';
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
function cdViewsBar() {
  const tags = coAllTags(),
    views = CO.views || [],
    arch = clientList().some(coArchived);
  return `<div class="cd-bar" id="cdBar"><div class="chips">${views
    .map(
      v =>
        `<button class="chip-b" data-act="cdView" data-id="${v.id}" aria-pressed="${CD.view === v.id}">${esc(v.n)}</button>`,
    )
    .join(
      '',
    )}${tags.map(t => `<button class="chip-b tag" data-act="cdTag" data-t="${esc(t)}" aria-pressed="${CD.tag === t}">${esc(t)}</button>`).join('')}${arch ? `<button class="chip-b" data-act="cdArch" aria-pressed="${CD.f === 'arch'}">Archived</button>` : ''}</div><div class="row" style="gap:10px;margin-left:auto">${CD.view ? `<button class="link" data-act="cdViewDel">Remove this view</button>` : CD.q || CD.tag || CD.f !== 'all' || CD.s ? `<button class="link" data-act="cdViewSave">Save this view</button>` : ''}<button class="link" data-act="cdColsPick">Columns</button><button class="link" data-act="cdMany">Add several</button><button class="link" data-act="mvOpen">Move from another app</button></div></div>`;
}
function coClientsDesk() {
  const cs = clientList();
  return `${cdHead(
    'Clients',
    cs.filter(c => c.kind !== 'me' && !coArchived(c)).length + ' in your workspace',
    `<input class="inp" id="cdQ" type="search" placeholder="Search clients and tags" value="${esc(CD.q)}" data-on="cdQ" autocomplete="off" aria-label="Search clients">${segHtml(
      'cdF',
      [
        ['all', 'All'],
        ['look', 'Need a look'],
        ['live', 'Live'],
      ].concat(CD.f.startsWith('st:') ? [[CD.f, dhStateName(CD.f.slice(3))]] : []),
      CD.f === 'arch' ? '' : CD.f,
    )}${segHtml(
      'cdB',
      [
        ['t', 'Table'],
        ['b', 'Board'],
        ['h', 'Fortnight'],
      ],
      CD.heat ? 'h' : CD.board ? 'b' : 't',
    )}<button class="btn sm ember" data-act="coAdd">${ic('plus')} Add a client</button>`,
  )}
  <div id="cdBarAt">${cdViewsBar()}</div><div id="cdBulkAt">${bulkBar()}</div>
  <div id="cdMainAt">${cdMain()}</div>
  ${cdSampleNote(cs)}
  <p class="tiny muted">${coachingOn() ? 'Live clients are people who accepted your invitation and chose what to share with you: a figure they do not share shows as not shared.' : 'Everyone you add here is tracked by you.'}</p>`;
}
const cdMain = () =>
  CD.heat
    ? cdHeat()
    : CD.board
      ? cdBoard()
      : `<section class="card ctab-w"><table class="ctab"><thead><tr id="cdHead">${cdHeadCells()}</tr></thead><tbody id="cdBody">${cdTableBody()}</tbody></table></section>`;
function cdHeadCells() {
  const th = (k, l, sortable) =>
    `<th aria-sort="${CD.s === k ? (CD.up ? 'ascending' : 'descending') : 'none'}">${sortable ? `<button class="th-b" data-act="cdSort" data-k="${k}">${l}${CD.s === k ? `<span aria-hidden="true">${CD.up ? ' ↑' : ' ↓'}</span>` : ''}</button>` : `<span class="th-b" style="cursor:default">${l}</span>`}</th>`;
  return (
    `<th class="pick"><input type="checkbox" data-act="cdPickAll" aria-label="Select all" ${CD.sel.size && cdRows().every(x => x.c.kind === 'me' || CD.sel.has(x.c.id)) ? 'checked' : ''}></th>` +
    th('name', 'Client', true) +
    cdCols()
      .map(k => th(k, CD_COLS[k][0], !!CD_COLS[k][1]))
      .join('')
  );
}
const cdRedrawRows = () => {
  const m = $('#cdMainAt'),
    bar = $('#cdBarAt'),
    bulk = $('#cdBulkAt');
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
SEG.cdF = v => {
  CD.f = v;
  CD.view = '';
  cdRedrawRows();
};
SEG.cdB = v => {
  CD.board = v === 'b';
  CD.heat = v === 'h';
  cdRedrawRows();
};
A.cdTag = ({ t }) => {
  CD.tag = CD.tag === t ? '' : t;
  CD.view = '';
  cdRedrawRows();
};
A.cdArch = () => {
  CD.f = CD.f === 'arch' ? 'all' : 'arch';
  CD.view = '';
  render();
};
/* a saved view: the search, filter, tag and order as they stand, under a name */
A.cdViewSave = () =>
  openSheet(
    `${sh('Save this view')}<div class="sheet-b"><label class="f">Call it<input class="inp" id="cvwN" maxlength="24" placeholder="Monday check-ins" autocomplete="off"></label><p class="tiny muted">Keeps the search, filter, tag and order as they are now, one tap away above the list.</p></div><div class="sheet-f"><button class="btn" data-act="cdViewSaveGo">Save</button></div>`,
  );
A.cdViewSaveGo = () => {
  const n = ($('#cvwN').value || '').trim().slice(0, 24);
  if (!n) return toast('Give it a name.');
  const v = { id: newId(), n, q: CD.q, f: CD.f, tag: CD.tag, s: CD.s, up: CD.up };
  CO.views = (CO.views || []).concat([v]).slice(-12);
  CD.view = v.id;
  saveCO();
  closeSheet();
  render();
};
A.cdView = ({ id }) => {
  const v = (CO.views || []).find(x => x.id === id);
  if (!v) return;
  if (CD.view === id) Object.assign(CD, { view: '', q: '', f: 'all', tag: '', s: '', up: false });
  else Object.assign(CD, { view: id, q: v.q || '', f: v.f || 'all', tag: v.tag || '', s: v.s || '', up: !!v.up });
  render();
};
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
          : S.tab === 'casts' && coachingOn()
            ? `<div class="pg-lib">${libCastsPage()}</div>`
            : S.tab === 'groups'
              ? `<div class="pg-lib pg-gr">${grPage()}</div>`
              : S.tab === 'journeys'
                ? `<div class="pg-lib pg-jr">${jrPage()}</div>`
                : S.tab === 'hbs'
                  ? `<div class="pg-lib pg-hb">${coHabitsPage()}</div>`
                  : S.tab === 'settings'
                    ? `<div class="pg-set">${coSettings()}</div>`
                    : S.tab === 'forms'
                      ? fmPage()
                      : S.tab === 'feed'
                        ? `<div class="pg-feed">${coFeed()}</div>`
                        : guided()
                          ? dhDesk()
                          : coDashboard();
}
