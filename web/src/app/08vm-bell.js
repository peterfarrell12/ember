/* ================= the coach's bell: what needs them, in the header =================
   With an account the coach's Activity page becomes a bell beside the header's chips (owner's decision,
   2 December 2026). Its count is what has happened since the coach last opened it and deserves their
   attention: a check-in in, one gone late, a client's alert, an application, a follow-up due, an invitation
   accepted, a payment started, failed or stopped. Sessions, records and weigh-ins are shown under Earlier and
   do not count. Messages keep their own count and are not in it.
   Everything is read from what the app already holds (what clients share, the coach's own documents, the
   payment requests); the keys seen are kept in the coach's own documents (CO.bell), so they follow the coach
   from device to device. The rules are in bell.js. Device-only mode keeps the prototype's Feed. */
const BELL = { items: [], fresh: new Set(), pop: null };
const bellOn = () => isCoach() && guided();

/* every item the bell could show, from what the app holds. Worked out on each render: it takes about a millisecond */
function bellItems() {
  if (!bellOn()) return [];
  const out = [],
    tk = today(),
    wk = ckWeek(),
    cs = clientList().filter(c => c.kind !== 'me' && !coArchived(c)),
    byLink = id => cs.find(c => ckLink(c) === id) || null;
  // check-ins and forms in, waiting for a reply
  for (const k of ckInbox()) {
    if (!ckWaits(k)) continue;
    const c = byLink(k.link_id);
    if (c)
      out.push({
        key: 'ck:' + k.id,
        at: k.created_at,
        hot: true,
        icon: 'edit',
        c,
        s: k.kind === 'checkin' ? 'Sent their check-in' : 'Sent ' + (k.title || 'a form').toLowerCase(),
        go: 'ck',
        id: k.id,
      });
  }
  for (const c of cs) {
    // a check-in gone late: once a week while it stays late
    const st = ckStatus(c);
    if (st && st.k === 'late')
      out.push({ key: 'late:' + c.id + ':' + wk, at: tk, hot: true, icon: 'clock', c, s: 'Check-in is late', go: 'c' });
    // the alerts the clients list already raises: each kind once a week
    for (const a of alertsFor(c.st, c))
      out.push({
        key: 'al:' + c.id + ':' + alertKind(a) + ':' + wk,
        at: (c.st && c.st.upd) || tk,
        hot: true,
        icon: 'alert',
        c,
        s: a,
        go: 'c',
      });
    // what they have done: for context, not counted. A low recovery score is already an alert
    for (const e of c.ev || [])
      if (e.k !== 'alert' && e.d)
        out.push({
          key: 'ev:' + c.id + ':' + e.d + ':' + e.s,
          at: e.d,
          hot: false,
          icon: e.k || 'dumbbell',
          c,
          s: e.s,
          go: 'c',
        });
  }
  if (coachingOn()) {
    // an invitation accepted
    for (const l of CG.clients || [])
      if (l.client_id && l.accepted_at && !cgOwn(l)) {
        const c = cs.find(x => x.id === 'u:' + l.client_id);
        if (c)
          out.push({
            key: 'join:' + l.id,
            at: l.accepted_at,
            hot: true,
            icon: 'users',
            c,
            s: 'Accepted your invitation',
            go: 'c',
          });
      }
    // a client stopped sharing, deleted their account or ended it (08vq-ending.js)
    out.push(...fmrBellRows(cs));
    // someone asking to be coached, from the coach's page
    for (const a of CG.inbox || [])
      if (a.status === 'new')
        out.push({
          key: 'app:' + a.id,
          at: a.created_at,
          hot: true,
          icon: 'flag',
          who: a.name,
          s: 'Asked to be coached by you',
          go: 'leads',
        });
    // a payment started, failed or stopped
    for (const r of PAY.reqs || []) {
      const n = r.coach_id === Store.uid && payNews(r.status);
      if (!n) continue;
      const c = cs.find(x => x.id === 'u:' + r.client_id);
      out.push({
        key: 'pay:' + r.id + ':' + r.status,
        at: r.updated_at || r.created_at,
        hot: n.hot,
        icon: n.icon,
        c,
        who: c ? '' : r.name,
        s: n.s + (c && r.name ? ': ' + r.name : ''),
        go: c ? 'c' : 'pay',
      });
    }
  }
  if (typeof slBellRows === 'function') out.push(...slBellRows());
  // Money: a payment that looks missed, a term ending soon or passed with nothing recorded; never an amount
  out.push(...mnBellRows());
  // a lead whose day to get back to them has come
  for (const l of leadsDue())
    out.push({
      key: 'lead:' + l.id + ':' + l.follow,
      at: l.follow,
      hot: true,
      icon: 'users',
      who: l.name || 'A lead',
      s: 'Day to get back to them',
      go: 'leads',
    });
  // with an account, a Sample client's events are there to look at, never something waiting for the coach:
  // listed, not counted (the device-only mode, where every client is a sample, keeps its count)
  // an Ember admin: names reported in an Ember challenge wait for a look (08vm-challenges.js)
  if (typeof ecBellRows === 'function') out.push(...ecBellRows());
  // a coaching team: a move asked of this coach, how a move they asked went, and who joined or left (08vw-team.js)
  if (coachingOn()) out.push(...tmBellRows());
  if (typeof aiBellRows === 'function') out.push(...aiBellRows());
  out.push(...rpBellRows()); // an Ember admin: problems people reported (08wr-report.js)
  // the coach's own Ember plan: a payment that did not go through, once for each time it happens (08o-pay.js)
  out.push(...planBellRows());
  // a coach's email sender paused, or with a warning (08vn-mail.js)
  if (typeof mlBellRows === 'function') out.push(...mlBellRows());
  if (coachingOn()) for (const x of out) if (x.c && x.c.kind === 'sample') x.hot = false;
  // a kind the coach turned off under Settings, Notifications is left out of the bell as well as push
  const prefs = pushAcct() ? PU.prefs : null,
    off = k => !!(prefs && prefs.kinds && prefs.kinds[k] === 'off');
  BELL.items = bellSort(
    out.filter(i => !off(bellKind(i.key))),
    tk,
  );
  return BELL.items;
}
// With an account, Sample clients' items are listed, marked Sample, but never counted: a new coach starts at
// nought. On a device alone (the browser tests) the Sample clients are all there is, so they count.
const bellCount = () =>
  bellUnread(
    bellItems().filter(i => !(coachingOn() && i.c && i.c.kind === 'sample')),
    (CO.bell || {}).seen,
  ).length;

/* the bell in the header: shown in the coach view with an account, with the count */
function bellChip() {
  const b = $('#chipBell');
  if (!b) return;
  const on = bellOn();
  b.classList.toggle('hide', !on);
  if (!on) return;
  const n = bellCount();
  b.innerHTML = ic('bell') + (n ? `<b class="tab-n">${bellBadge(n)}</b>` : '');
  b.setAttribute('aria-label', n ? 'Notifications, ' + n + ' new' : 'Notifications');
  b.setAttribute('aria-expanded', String(!!BELL.pop));
}

const bellWhen = at =>
  at.length > 10 && day10(at) === today()
    ? new Date(at).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' })
    : niceDate(day10(at));
const day10 = at => (at.length > 10 ? dkey(new Date(at)) : at);
function bellRow(i) {
  const who = i.c ? i.c.name : i.who || '',
    fresh = BELL.fresh.has(i.key);
  return `<button class="bell-r ${fresh ? 'new' : ''}" data-act="bellGo" data-key="${esc(i.key)}"><span class="av sm">${ic(i.icon)}</span><span class="grow"><span class="bell-w"><b>${esc(who)}</b>${i.c && i.c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}</span><span class="small" style="display:block">${esc(i.s)}</span></span><span class="tiny muted bell-t">${esc(bellWhen(i.at))}${fresh ? '<i class="bell-dot" aria-label="New"></i>' : ''}</span></button>`;
}
function bellBody() {
  const items = BELL.items,
    fresh = items.filter(i => BELL.fresh.has(i.key)),
    rest = items.filter(i => !BELL.fresh.has(i.key)).slice(0, 40),
    sec = (t, list) => (list.length ? `<div class="bell-g">${t}</div>${list.map(bellRow).join('')}` : '');
  return items.length
    ? `${sec('New', fresh)}${sec(fresh.length ? 'Earlier' : 'The last two weeks', rest)}`
    : `<p class="empty">Nothing yet. Check-ins, new clients, payments and anything that needs a look will show here.</p>`;
}
const bellFoot = () =>
  `<p class="tiny muted bell-f">Messages have their own count, under Messages.${pushAcct() ? ` <button class="link" data-act="bellSet">Notification settings</button>` : ''}</p>`;
A.bellSet = () => {
  bellClose();
  A.stOpen({ sec: 'notif' });
};
const bellHead = () => (BELL.fresh.size ? `<button class="link" data-act="bellRead">Mark all as read</button>` : '');

/* open: what was new is marked seen at once, so the count clears; it stays under New while the panel is open */
A.bell = () => {
  if (!bellOn()) return;
  if (BELL.pop) return bellClose();
  const items = bellItems(),
    unread = bellUnread(items, (CO.bell || {}).seen);
  BELL.fresh = new Set(unread.map(i => i.key));
  if (unread.length) {
    CO.bell = { ...(CO.bell || {}), seen: bellSeen((CO.bell || {}).seen, unread) };
    saveCO();
  }
  if (coDesk()) bellPop();
  else {
    const box = openSheet(
      `${sh('Notifications')}<div class="sheet-b"><div class="between bell-top"><span class="small muted">${unread.length ? unread.length + ' new' : 'Nothing new'}</span><span id="bellHead">${bellHead()}</span></div><div id="bellBody">${bellBody()}</div>${bellFoot()}</div>`,
    );
    BELL.pop = box.parentElement;
    BELL.pop._onClose = () => {
      BELL.pop = null;
      bellChip();
    };
  }
  bellChip();
};
/* on a computer: a panel that drops from the bell */
function bellPop() {
  const b = $('#chipBell'),
    p = document.createElement('div');
  p.className = 'bellp';
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-label', 'Notifications');
  p.tabIndex = -1;
  p.innerHTML = `<div class="bell-h"><h3>Notifications</h3><span id="bellHead">${bellHead()}</span></div><div class="bell-b" id="bellBody">${bellBody()}</div>${bellFoot()}`;
  const app = $('#app').getBoundingClientRect(),
    r = b.getBoundingClientRect();
  p.style.top = r.bottom - app.top + 8 + 'px';
  p.style.right = Math.max(12, app.right - r.right) + 'px';
  $('#app').appendChild(p);
  BELL.pop = p;
  p.focus({ preventScroll: true });
  // the press that opened it is already over, so these are added at once
  document.addEventListener('mousedown', bellOutside, true);
  document.addEventListener('keydown', bellKey, true);
}
function bellOutside(e) {
  if (BELL.pop && !BELL.pop.contains(e.target) && !$('#chipBell').contains(e.target)) bellClose();
}
function bellKey(e) {
  if (e.key === 'Escape' && BELL.pop && !sheets.length) {
    e.stopPropagation();
    const b = $('#chipBell');
    bellClose();
    b.focus();
  }
}
function bellClose() {
  if (!BELL.pop) return;
  document.removeEventListener('mousedown', bellOutside, true);
  document.removeEventListener('keydown', bellKey, true);
  if (BELL.pop.classList.contains('bellp')) {
    BELL.pop.remove();
    BELL.pop = null;
  } else closeSheet(); // the sheet on a phone: its own close clears BELL.pop
  bellChip();
}
A.bellRead = () => {
  BELL.fresh.clear();
  const b = $('#bellBody'),
    h = $('#bellHead');
  if (b) b.innerHTML = bellBody();
  if (h) h.innerHTML = '';
};
A.bellGo = ({ key }) => {
  const i = BELL.items.find(x => x.key === key);
  bellClose();
  if (!i) return;
  if (i.go === 'ck') {
    const k = ckInbox().find(x => x.id === i.id);
    if (k) return void rvTo(k);
  }
  if (i.go === 'former') return A.fmOpen();
  if (i.go === 'ecadm') return A.ecAdmin();
  if (i.go === 'aiadm') return A.aiAdmin();
  if (i.go === 'rpadm') return A.rpAdmin();
  if (i.go === 'mail') return A.stOpen({ sec: 'mail' });
  if (i.go === 'leads') return A.coLeads();
  if (i.go === 'sales') return A.slOpen({ lead: i.lead });
  if (i.go === 'pay') return A.payHome();
  if (i.go === 'money') return A.mnOpen({ v: i.v || 'month' });
  if (i.go === 'team') return A.tmGo();
  if (i.go === 'plan') return A.payPlan();
  if (i.c) A.coClient({ id: i.c.id });
};
