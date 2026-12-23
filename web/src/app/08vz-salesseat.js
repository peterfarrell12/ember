// @ts-check
/* Sales, round 4: a setter's or closer's own screens ("Sales area: the build plan", approved by the owner
   15 December 2026: https://claude.ai/artifact/Vp5odfLwuf5fdM2dN8Lo8u).

   Someone who works in another coach's Sales and does not coach themselves has no coach view to find Sales
   in. This file gives them one: a Sales and Me switch where a coach has Coach and Me, a phone bar of Today,
   Leads, Add, Calls and More, a short side bar on a computer, and a More page. Everything they see is still
   the Sales page of 08vz-sales.js, read through the same sales_* functions, which decide in the database
   what a setter or closer may read: this file only gives the page somewhere to stand.

   The rules:
   - A seat is somebody the Team area let in (its invitation, its join screen). Nothing here invites, joins,
     changes a role or reads who is in a team: it asks sales_home() once a visit whether this person works in
     anyone's Sales, and keeps only yes or no on the device, by account.
   - A setter or closer never reads a client: no client, Library, check-in or message of the coach's is
     reachable from this frame, and "Invite as a client" stays the owner's own (slEnd).
   - The pool is the leads nobody has taken. A setter can take one (the database lets a seat take only a lead
     nobody has, sales_lead_assign), and it is then theirs.
   - Their own diary is untouched and one tap away, and nothing of it is shown to the team. */

/** what is known this visit: whether the first screen was chosen, and when the server was last asked */
const SEAT = { first: true, at: 0, busy: false, team: /** @type {string|null} */ (null) };
const seatKey = () => 'ember:slSeat:' + (Store.uid || '');
/* does this person work in someone's Sales without coaching themselves? (the browser test says so itself) */
const slSeat = () =>
  !!(
    !DEMO &&
    guided() &&
    !amCoach() &&
    (slStand()
      ? /** @type {any} */ (window).__salesStand.seatOnly
      : coachingOn() && Store.uid && LS.get(seatKey()) === '1')
  );
/* and are they in it now, rather than in their own diary? */
const slSeatMode = () => slSeat() && !isCoach() && !isGym() && LS.get('ember:slSeatMe') !== '1';
/* Sales laid out for a computer: a coach's workspace, or a seat's own frame */
const slDesk = () => coDesk() || (slSeatMode() && meDesk());

/* Called at the top of every draw (render in 03-ui.js). The first draw of a visit opens Sales for a seat who
   left the switch on it; the server is asked once a visit, and again when their team changes. */
function slSeatSync() {
  if (SEAT.first && S.ready && slSeatMode()) {
    SEAT.first = false;
    if (S.tab === 'today') S.tab = 'biz';
  }
  // joining or leaving a team (the Team area's screens) may give or take a seat: ask again when it changes
  const team = (TM.mine && TM.mine.id) || '';
  if (team !== SEAT.team) {
    const first = SEAT.team === null;
    SEAT.team = team;
    if (!first) return void slSeatLook(true);
  }
  slSeatLook(false);
}
/** @param {boolean} force */
async function slSeatLook(force) {
  if (DEMO || !guided() || slStand() || !coachingOn() || !Store.uid || amCoach() || SEAT.busy) return;
  if (!force && SEAT.at && Date.now() - SEAT.at < 6 * 3600e3) return;
  SEAT.busy = true;
  SEAT.at = Date.now();
  try {
    const home = await (await cgApi()).salesHome(),
      on = (home || []).some(h => h.role && h.role !== 'owner'),
      was = LS.get(seatKey()) === '1';
    if (on) LS.set(seatKey(), '1');
    else LS.del(seatKey());
    if (on !== was) {
      if (on && slSeatMode() && S.tab === 'today') S.tab = 'biz';
      if (!on && ['biz', 'slmore'].includes(S.tab)) S.tab = 'today';
      SLS.home = undefined; // the pipeline they work in is read afresh
      SLS.at = 0;
      render();
    }
  } catch (e) {
    SEAT.at = Date.now() - 6 * 3600e3 + 120e3; // not reached: asked again in a couple of minutes
  }
  SEAT.busy = false;
}
/* ---------- the switch: Sales and Me, where a coach has Coach and Me ---------- */
const seatSegHtml = () => {
  const on = slSeatMode();
  return `<span class="mseg" data-on="${on ? 'coach' : 'me'}" aria-hidden="true"><b class="knob"></b><i class="${on ? 'on' : ''}">Sales</i><i class="${on ? '' : 'on'}">Me</i></span>`;
};
const seatSwitchWords = () => (slSeatMode() ? 'Sales. Switch to your own view' : 'Your own view. Switch to Sales');
const seatSideHtml = () =>
  `<button class="sb-mode" id="seatSwitch" data-act="slSeatToggle" role="switch" aria-checked="${slSeatMode()}" aria-label="${seatSwitchWords()}">${seatSegHtml()}</button>`;
/** the header's chip on a phone (renderChrome in 08-coach.js hands it over) @param {HTMLElement} m @param {boolean} side */
function seatChip(m, side) {
  m.classList.add('sw');
  m.classList.toggle('hide', side);
  m.innerHTML = seatSegHtml();
  m.dataset.act = 'slSeatToggle';
  m.setAttribute('role', 'switch');
  m.setAttribute('aria-checked', String(slSeatMode()));
  m.setAttribute('aria-label', seatSwitchWords());
}
A.slSeatToggle = () => {
  if (!slSeat()) return;
  const toMe = slSeatMode();
  if (toMe) LS.set('ember:slSeatMe', '1');
  else LS.del('ember:slSeatMe');
  closeAll();
  SLS.open = '';
  S.tab = toMe ? 'today' : 'biz';
  render();
  $('#main').scrollTop = 0;
  toast(toMe ? 'Your view' : 'Sales');
};

/* ---------- the phone's bar and the computer's side bar ---------- */
/* which entry is lit: a lead's page keeps the view it was opened from */
function seatCur() {
  if (S.tab === 'slmore' || S.tab === 'settings') return 'more';
  if (S.tab !== 'biz') return '';
  const v = slView();
  if (snOn()) return snTab(v) === 'leads' ? 'today' : v;
  return v === 'calls' ? 'calls' : v === 'report' ? 'report' : v === 'board' || v === 'list' ? v : 'today';
}
function seatTabs() {
  const cur = seatCur(),
    n = slWaiting(),
    tab = (k, icon, label, lit, more = '') =>
      `<button class="tab" data-act="slSeatGo" data-v="${k}" data-tab="sl-${k}" ${lit ? 'aria-current="page"' : ''}>${ic(icon)}${label}${more}</button>`;
  // the simpler Sales is the same three places here as in its own tabs
  if (snOn())
    return (
      tab('today', 'users', 'Leads', cur === 'today', n ? `<b class="tab-n">${n}</b>` : '') +
      tab('calls', 'cal', 'Calls', cur === 'calls') +
      `<button class="fab" data-act="slQuick" id="seatAdd" aria-label="Add a lead">${ic('plus')}</button>` +
      tab('report', 'chart', 'Results', cur === 'report') +
      tab('more', 'more', 'More', cur === 'more')
    );
  return (
    tab('today', 'home', 'Today', cur === 'today', n ? `<b class="tab-n">${n}</b>` : '') +
    tab('board', 'users', 'Leads', cur === 'board' || cur === 'list') +
    `<button class="fab" data-act="slQuick" id="seatAdd" aria-label="Add a lead">${ic('plus')}</button>` +
    tab('calls', 'cal', 'Calls', cur === 'calls') +
    tab('more', 'more', 'More', cur === 'more' || cur === 'report')
  );
}
/* render() marks the bar again after each draw: this is the entry it should light */
const seatLit = () => {
  const c = seatCur();
  return 'sl-' + (c === 'list' ? 'board' : c === 'report' && !snOn() ? 'more' : c);
};
function seatSidebar() {
  const cur = seatCur(),
    n = slWaiting(),
    item = (k, icon, label, more = '') =>
      `<button class="sb-i" data-act="slSeatGo" data-v="${k}" ${cur === k ? 'aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${more}</button>`;
  return sbFrame(
    '',
    `<div class="sb-g">Sales</div>
    ${snOn() ? item('today', 'users', 'Leads', n ? `<b class="sb-n hot">${n}</b>` : '') : item('today', 'home', 'Today', n ? `<b class="sb-n hot">${n}</b>` : '') + item('board', 'grid', 'Pipeline') + item('list', 'users', 'Leads')}
    ${item('calls', 'cal', 'Calls')}
    ${item('report', 'chart', snOn() ? 'Results' : 'Report')}
    <div class="sb-g">You</div>
    ${item('more', 'more', 'More')}
    <button class="sb-i" data-act="tab" data-tab="settings" ${S.tab === 'settings' ? 'aria-current="page"' : ''}>${ic('sliders')}<span>Settings</span></button>`,
    true,
  );
}
A.slSeatGo = ({ v }) => {
  if (!slSeatMode()) return;
  if ($('.scrim')) closeAll();
  SLS.open = '';
  if (v === 'more') return A.tab({ tab: 'slmore' });
  SLS.view = snOn() && v === 'today' ? LS.get('ember:snView') || v : v;
  if (!snOn() && ['today', 'board', 'list', 'calls'].includes(v)) LS.set('ember:slView', v);
  if (S.tab !== 'biz') return A.tab({ tab: 'biz' });
  render();
  $('#main').scrollTop = 0;
};

/* ---------- the pages ---------- */
const SEAT_ROLE = { setter: 'a setter', closer: 'a closer', both: 'a setter and closer' };
function viewSeat() {
  return `<div class="sl-seat ${slDesk() ? 'sl-seat-desk' : ''}">${S.tab === 'slmore' ? seatMore() : slPage()}</div>`;
}
function seatMore() {
  if (SLS.home === undefined) slLoad();
  const row = (act, icon, label, sub, data = '') =>
      `<button class="row-btn seat-row" data-act="${act}" ${data}>${ic(icon)}<span><b>${label}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</span>${ic('chev-r')}</button>`,
    who = SLS.role && SEAT_ROLE[SLS.role];
  return `<div class="sl" id="seatMore">
    <div class="between sl-h"><h2 class="sec-h pg-t">More</h2></div>
    ${who ? `<p class="small muted sl-sub" id="seatWho">You work in this team’s Sales as ${who}. You see its leads and calls, never its clients.</p>` : ''}
    <section class="card seat-rows">
      ${snOn() ? '' : row('slSeatGo', 'users', 'Everyone as a list', 'Search, filter and sort', 'data-v="list"') + row('slSeatGo', 'chart', 'Report', 'Your own figures', 'data-v="report"')}
      ${row('slScripts', 'pen', 'Scripts', 'Words to start from')}
    </section>
    <section class="card seat-rows">
      ${row('slSeatToggle', 'user', 'Your own Ember', 'Your food, training and progress. The team sees none of it')}
      ${row('tab', 'sliders', 'Settings', 'Your account, reminders and how Ember looks', 'data-tab="settings"')}
    </section>
  </div>`;
}

/* ---------- the pool: leads nobody has taken ---------- */
const slSetsLeads = () => !slOwner() && ['setter', 'both'].includes(SLS.role);
const slPool = () => SLS.leads.filter(l => !l.sample && !l.setter && !l.closer && SL_OPEN.includes(l.kind));
/* on Today, for a setter: how many wait in the pool, and the oldest three to take */
function slPoolCard() {
  if (!slTeam() || !slSetsLeads()) return '';
  const pool = slPool().sort((a, b) => (new Date(a.at).getTime() || 0) - (new Date(b.at).getTime() || 0));
  if (!pool.length) return '';
  return `<section class="card stack" id="slPool"><div class="between"><h2>Nobody’s yet</h2><button class="link" data-act="slOpen" data-who="none" id="slPoolAll">See all ${pool.length}</button></div>
    <p class="small muted">People who asked and have nobody looking after them. Take one and it is yours.</p>
    <div class="seat-pool">${pool
      .slice(0, 3)
      .map(
        l =>
          `<div class="seat-pool-r" data-lead="${esc(l.id)}"><button class="link seat-pool-n" data-act="slLeadOpen" data-id="${esc(l.id)}"><b class="ell">${esc(leadName(l))}</b><span class="tiny muted">${esc(srcWords(l.src) || 'No source')} · ${slSince(l.at)}</span></button><button class="btn sm ghost" data-act="slTake" data-id="${esc(l.id)}">Take</button></div>`,
      )
      .join('')}</div></section>`;
}
/* on a lead's page: one button where the pickers would be two */
const slTakeBtn = l =>
  slTeam() && slSetsLeads() && !l.sample && !l.setter && SL_OPEN.includes(l.kind)
    ? `<button class="btn sm ember" data-act="slTake" data-id="${esc(l.id)}" id="slTakeBtn">Take this lead</button>`
    : '';
A.slTake = async ({ id }, el) => {
  const l = slLead(id);
  if (!l || l.setter) return;
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesAssign(id, slMe(), l.closer || null);
    await slLoad(true);
    toast(leadName(l) + ' is yours.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
    await slLoad(true); // somebody else may have taken them first
  }
  render();
};
