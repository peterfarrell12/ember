/* ================= Sales: leads and the pipeline (round 1 of "Sales area: the build plan") =================
   Owner's approval, 15 December 2026, of https://claude.ai/artifact/Vp5odfLwuf5fdM2dN8Lo8u. The rules are in
   sales.js, a lead's own page in 08vz-saleslead.js, the styles in web/src/sales.css and the database's side in
   supabase/migrations/20270102100000_sales.sql.

   Tab `biz` (the side bar's Sales entry, a tile under More on a phone) draws this page for anyone with an
   account. It has three views of the same leads: Today (what to do, in the order to do it), Pipeline (a
   column a stage) and List (everyone, sorted and filtered). A lead opens as a page of its own.

   The rules that hold:
   - A lead is someone who has not agreed to anything with Ember. What is kept is what the coach's team typed
     or what the person sent from the coach's page; the owner can delete a person and everything goes.
   - Nobody reads a table: every call is a sales_* function that checks the caller's seat. Someone in a seat
     is shown no money unless the owner switched it on (the database leaves the figures out, not this file).
   - Ember sends nothing to a lead. "Open the chat" is a link into the other app; a conversation on the
     timeline is the team's own record of what was said there.
   - The sample pipeline is invented on the device (sampleLeads), marked Sample on every card and page, kept
     in memory only, and never mixed with real leads or counted in any figure.
   - Nothing here goes to Ember AI. No price, plan or payment link is on these screens.
   The browser test stands in for the server with window.__salesStand, honoured only in the device-only mode. */
const SLS = {
  home: undefined, // undefined: not asked yet; null: could not be read
  ws: '',
  role: '',
  stages: SL_STAGES,
  settings: {},
  people: [],
  leads: [],
  owed: [], // every part of a payment plan not yet covered (08vz-salesclose.js)
  calls: [], // the workspace's calls from six weeks back to four months ahead (08vz-salescalls.js)
  at: 0,
  busy: false,
  view: '', // today | board | list | calls | page | money
  f: {}, // the filters: { stage, src, who, quiet, from, to, tag }
  q: '',
  sort: 'last',
  open: '', // the lead whose page is open
  one: {}, // lead id -> what sales_lead gave
  sample: null, // the sample pipeline's own workspace, while it is being looked at
  col: '', // on a phone, the stage the board is showing
  unfold: {}, // on a computer, the Lost and Not now columns that were opened (stage key -> true)
  carried: false,
};
const slStand = () => !Store.durable && guided() && !!window.__salesStand;
const slOn = () => (coachingOn() || slStand()) && !DEMO;
/* the browser test's stand-in is made from the same in-memory workspace the sample pipeline uses: the test
   says only who is in it ({ leads: 'people' } for ten invented people who are not marked Sample, or a list) */
function slStandApi() {
  const w = window.__salesStand;
  if (!w.salesHome) {
    const leads =
      w.leads === 'people'
        ? // the tests' own world starts with no call booked; the sample itself has the calls its board shows
          sampleLeads(Date.now()).map(({ _calls, ...l }) => ({
            ...l,
            sample: false,
            id: l.id.replace('sample-', 'lead-'),
          }))
        : w.leads || [];
    window.__salesStand = Object.assign(
      salesLocal({
        me: 'me',
        leads,
        people: w.people || [],
        role: w.role || 'owner',
        settings: w.settings || {},
        live: !!w.live,
        slug: w.slug || '',
        adminState: w.adminState,
        stay: w.stay,
        former: w.former,
      }),
      { me: 'me', seatOnly: !!w.seatOnly, admin: !!w.admin },
    );
  }
  return window.__salesStand;
}
const slApi = async () => (SLS.sample ? SLS.sample : slStand() ? slStandApi() : await cgApi());
const slMe = () => (SLS.sample || slStand() ? 'me' : Store.uid);
const slOwner = () => SLS.role === 'owner';
const slMoney = () => slOwner() || !!SLS.settings.seatMoney;
const slCur = () => (SL_CUR.includes(SLS.settings.cur) ? SLS.settings.cur : 'EUR');
const slQuietDays = () => (Number(SLS.settings.quiet) >= 1 ? Math.min(30, Number(SLS.settings.quiet)) : SL_QUIET_DAYS);
const slTeam = () => SLS.people.some(p => p.status === 'active');
const slNames = () =>
  Object.fromEntries(SLS.people.filter(p => p.id).map(p => [p.id, p.name || 'Someone on the team']));
const slWho = id =>
  !id ? '' : id === slMe() ? 'You' : slNames()[id] || (id === SLS.ws ? 'The owner' : 'Someone on the team');
const slView = () =>
  snOn() ? SLS.view || LS.get('ember:snView') || 'today' : SLS.view || LS.get('ember:slView') || 'today';
const SL_WHY = {
  not_allowed: 'That is not yours to do in this workspace.',
  two_sales: 'Both of these have a sale that counts. Move one out of Won first, then join them.',
  two_clients: 'These are two different clients, so they are not joined.',
  bad_list: 'That is too many at once. Do it in parts.',
  not_found: 'That person is no longer here, or is not yours to see.',
  no_name: 'Add their first name.',
  bad_email: 'That email address does not look right.',
  no_reason: 'Say why they are not going ahead.',
  no_day: 'Choose the day.',
  no_stage: 'That stage is no longer there. The page has been brought up to date.',
  bad_stages: 'Those stages cannot be saved as they are.',
  stage_in_use: 'Someone is standing in a stage you took away. Move them first.',
  not_in_team: 'That person is not in your team.',
  empty: 'Write something first.',
};
const slWhy = e => SL_WHY[e && e.code] || 'That did not go through. Check your connection and try again.';
const slRedraw = () => S.tab === 'biz' && (isCoach() || slSeatMode()) && !sheets.length && render();
const slLead = id => SLS.leads.find(l => l.id === id) || null;
/* how long ago, in a few letters: "now", "3h", "2d", "5w" */
function slAgo(at) {
  const ms = Date.now() - new Date(at).getTime();
  if (!at || isNaN(ms)) return '';
  if (ms < 36e5) return ms < 6e4 ? 'now' : Math.floor(ms / 6e4) + 'm';
  if (ms < 864e5) return Math.floor(ms / 36e5) + 'h';
  if (ms < 14 * 864e5) return Math.floor(ms / 864e5) + 'd';
  return Math.floor(ms / (7 * 864e5)) + 'w';
}

/* the same after "They wrote", or on its own with a capital: a minute gone by is "just now", never "now ago" */
const slSince = (at, cap = false) => (slAgo(at) === 'now' ? (cap ? 'Just now' : 'just now') : slAgo(at) + ' ago');

/* ---------- loading ---------- */
async function slLoad(force) {
  if (!slOn() || SLS.busy || (!force && Date.now() - SLS.at < 15000)) return;
  SLS.busy = true;
  const before =
    SLS.home === undefined
      ? ''
      : JSON.stringify([SLS.stages, SLS.settings, SLS.people, SLS.leads, SLS.calls, SLS.owed]);
  try {
    const api = await slApi();
    const home = (await api.salesHome()) || [];
    // someone with a seat in a team works in the team's pipeline; everyone else in their own
    const mine = home.find(h => h.role !== 'owner') || home[0];
    if (!mine) throw { code: 'not_allowed' };
    SLS.home = home;
    SLS.ws = mine.ws;
    SLS.role = mine.role;
    SLS.stages = mine.stages && mine.stages.length ? mine.stages : SL_STAGES;
    SLS.saved = SLS.stages;
    if (snOn()) SLS.stages = plainStages(SLS.stages);
    SLS.settings = mine.settings || {};
    SLS.people = mine.people || [];
    if (!SLS.sample && !slStand() && slOwner() && !SLS.carried) await slCarry(api);
    SLS.leads = (await api.salesLeads(SLS.ws)) || [];
    // calls are a second question: an older database without them still opens the pipeline
    try {
      const day = 864e5,
        at = Date.now();
      SLS.calls =
        (await api.salesCalls(SLS.ws, new Date(at - 45 * day).toISOString(), new Date(at + 120 * day).toISOString())) ||
        [];
    } catch (e) {
      SLS.calls = SLS.calls || [];
    }
    // what is owed on payment plans: only for someone who may see money, and an older database has none
    try {
      SLS.owed = slMoney() && api.salesOwed ? (await api.salesOwed(SLS.ws)) || [] : [];
    } catch (e) {
      SLS.owed = SLS.owed || [];
    }
    SLS.at = Date.now();
    slnRefTidy();
    if (SLS.open && !slLead(SLS.open)) SLS.open = '';
  } catch (e) {
    if (SLS.home === undefined) SLS.home = null;
  }
  SLS.busy = false;
  if (JSON.stringify([SLS.stages, SLS.settings, SLS.people, SLS.leads, SLS.calls, SLS.owed]) !== before) {
    slrStale(); // the figures are counted again when they are next looked at
    // the side bar's count and the bell are drawn with the page
    if (S.tab === 'biz') slRedraw();
    else
      drawSoon(
        () =>
          (isCoach() || (slSeatMode() && S.tab === 'slmore')) &&
          !(document.activeElement && document.activeElement.matches('input, textarea, select')),
      );
  }
}
/* The enquiries a coach kept in their own record move into Sales once. Each carries its old id, so the
   database adds none twice; the coach's record remembers the day it was done. */
async function slCarry(api) {
  SLS.carried = true;
  const list = carryList(CO.leads || []);
  if (!list.length || CO.slCarried) return;
  try {
    await api.salesCarry(list);
    CO.slCarried = today();
    saveCO();
  } catch (e) {
    SLS.carried = false;
  }
}
/* for the side bar's count and the tile under More: people waiting on whoever is signed in */
function slWaiting() {
  // without Sales (the older Business page) the count is what that page always counted
  if (!slOn()) return (coachingOn() ? (CG.inbox || []).filter(a => a.status === 'new').length : 0) + leadsDue().length;
  if (SLS.sample) return 0;
  if (SLS.home === undefined) slLoad();
  if (snOn()) return snNeeds().length;
  return waitingCount(SLS.leads, { me: slMe(), quietDays: slQuietDays() });
}
/* Sales, opened as another page asks for it: A.slOpen({ stage, from, to, who, src }) for a list with those
   filters, { lead } for one person, { view } for a view. Coach Command's figures open their people this way. */
A.slOpen = (d = {}) => {
  closeAll();
  SLS.open = '';
  if (d.lead) SLS.open = d.lead;
  else if (d.view) {
    SLS.view = d.view;
    // what they came for is under Everything else in Results
    if (d.rest) SNW.more = true;
  } else {
    SLS.f = {};
    for (const k of ['stage', 'from', 'to', 'who', 'src', 'tag', 'link', 'linkName']) if (d[k]) SLS.f[k] = d[k];
    if (d.quiet) SLS.f.quiet = true;
    SLS.q = '';
    SLS.view = 'list';
  }
  if (S.tab !== 'biz') return A.tab({ tab: 'biz' });
  render();
};

/* ---------- the page ---------- */
function slPage() {
  if (SLS.home === undefined || Date.now() - SLS.at > 15000) slLoad();
  const desk = slDesk(),
    wrap = inner => `<div class="sl ${desk ? 'sl-desk' : ''}" id="slPage" data-tour="sales.page">${inner}</div>`;
  if (SLS.home === undefined)
    return wrap(`${slHead('Sales', '')}<section class="card"><p class="empty">Opening your pipeline</p></section>`);
  if (SLS.home === null)
    return wrap(
      `${slHead('Sales', '')}<section class="card stack"><p class="empty">Your pipeline could not be opened. Check your connection and try again.</p><button class="btn ghost" data-act="slRetry" style="align-self:center">Try again</button></section>`,
    );
  const view = slView();
  if (snOn() && !['setup', 'page', 'money'].includes(view)) return wrap(snPage(view));
  if (SLS.open && slLead(SLS.open)) return wrap(slOnePage());
  if (view === 'setup') return wrap(slSetupPage());
  if (view === 'page' || view === 'money') {
    bzPrep();
    return wrap(
      `<div class="bz ${desk ? 'bz-desk' : ''}">${slBack('Sales')}${view === 'page' ? bzPageCard() : isNative() ? '' : bzMoney()}</div>`,
    );
  }
  // for a setter the people nobody has taken are in the pool card, so Today lists only their own
  const pooled = slTeam() && typeof slSetsLeads === 'function' && slSetsLeads(),
    mineNow = pooled ? SLS.leads.filter(l => l.setter || l.closer || (l.next && l.next.who === slMe())) : SLS.leads;
  const g = todayGroups(mineNow, { me: slMe(), mine: slTeam() && !slOwner(), quietDays: slQuietDays() }),
    open = SLS.leads.filter(l => SL_OPEN.includes(l.kind)).length;
  const sub = SLS.leads.length
    ? `${open} ${open === 1 ? 'person' : 'people'} in your pipeline. ${esc(todayLine(g, slnShowAsks().length + slnEndAsks().length))}`
    : 'Everyone who asks about coaching, from the first message to the day they start';
  const right = `${ahButtons('sales')}<button class="btn sm ember" data-act="slQuick" id="slAddBtn" data-tour="sales.add" aria-label="Add a lead">${ic('plus')}<span class="ah-w"> Add a lead</span></button>`;
  return wrap(
    `${slHead('Sales', sub, right)}${ahWelcome('sales')}${slSampleNote()}${slNineNote()}${slBar(view)}${
      view === 'calls'
        ? slCalls()
        : view === 'report'
          ? slReport()
          : !SLS.leads.length
            ? slEmpty()
            : view === 'board'
              ? slBoard()
              : view === 'list'
                ? slToolsRow() + slList()
                : slbMorning(g) +
                  // a call that has been is the first thing asked: every step after it waits on the answer
                  slnShowCard() +
                  slnEndCard() +
                  slFigRow() +
                  slWorkCard(g) +
                  slnDayCard() +
                  slcBookedCard() +
                  slcTodayCard() +
                  slPoolCard() +
                  slxOwedCard() +
                  slaStuckCard() +
                  slbWinCard() +
                  slgTodayCard() +
                  ((slnShowCard() || slnEndCard() || slcBookedCard() || slcTodayCard() || slxOwedCard()) &&
                  !SL_TODAY.some(([k]) => g[k].length)
                    ? ''
                    : slToday(g))
    }${slFoot()}`,
  );
}
const slHead = (title, sub, right = '') =>
  slDesk()
    ? cdHead(title, sub, right)
    : `<div class="between sl-h"><h2 class="sec-h pg-t">${title}</h2><div class="row" style="gap:8px">${right}</div></div>${sub ? `<p class="small muted sl-sub">${sub}</p>` : ''}`;
const slBack = label => `<button class="link sl-back" data-act="slHome">${ic('chev-l')} ${esc(label)}</button>`;
A.slRetry = () => {
  SLS.home = undefined;
  SLS.at = 0;
  render();
};
A.slHome = () => {
  const back = snOn() && SLS.open ? SNW.back : 0;
  SLS.open = '';
  if (['page', 'money', 'setup'].includes(SLS.view)) SLS.view = '';
  render();
  window.scrollTo(0, back);
};
A.slView = ({ v }) => {
  SLS.view = v;
  if (['today', 'board', 'list', 'calls'].includes(v)) LS.set('ember:slView', v);
  if (['board', 'list', 'calls'].includes(v)) LS.set('ember:slPipe', v);
  render();
};
/* The first setter or closer: the owner is offered the two stages a team works with, once. Nothing is added
   until they say so, and Not now puts the offer away on this device. */
const slNineKey = () => 'ember:slNine:' + (Store.uid || '');
function slNineNote() {
  if (SLS.sample || !slOwner() || !slTeam() || LS.get(slNineKey()) || !teamStages(SLS.stages)) return '';
  return `<div class="banner" id="slNine">${ic('users')}<span><b>You have a team now.</b> Add two stages, Qualified and Offer made, so a setter’s hand-over and a closer’s offer each have a place on the board? Nobody moves and no figure changes, and you can rename or remove them under Stages and settings. <span class="row" style="gap:8px;margin-top:8px"><button class="btn sm ember" data-act="slNineAdd" id="slNineAdd">Add the two stages</button><button class="btn sm ghost" data-act="slNineNo" id="slNineNo">Not now</button></span></span></div>`;
}
A.slNineNo = () => {
  LS.set(slNineKey(), 1);
  render();
};
A.slNineAdd = async (d, el) => {
  const stages = teamStages(SLS.stages);
  if (!stages || !slOwner()) return;
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesSettingsSave({ ...SLS.settings, stages: ownStages(stages, SLS.saved) });
    LS.set(slNineKey(), 1);
    await slLoad(true);
    render();
    toast('Two stages added.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
/* the sample pipeline says what it is on every screen it is on */
const slSampleNote = () =>
  SLS.sample
    ? `<div class="banner" id="slSample">${ic('users')}<span><b>Sample pipeline.</b> These people are invented so you can try the board. Nothing here is saved, sent or counted in your figures. <button class="link" data-act="slSampleOff">Back to your own pipeline</button></span></div>`
    : '';
const slPill = l => (l.sample ? '<span class="pill gold sl-smp">Sample</span>' : '');

/* the views, the search and the filters, in one row */
function slBar(view) {
  const f = SLS.f,
    srcs = [...new Set(SLS.leads.map(l => l.src).filter(Boolean))],
    chips = filterWords(f, { stages: SLS.stages, names: { ...slNames(), [slMe()]: 'Yours' } }),
    on = chips.length || SLS.q;
  return `<div class="sl-bar" id="slBar">
    <div class="seg sl-views" role="tablist" aria-label="Views" data-tour="sales.views">${[
      ['today', 'Today', ['today']],
      ['board', 'Pipeline', ['board', 'list', 'calls']],
      ['report', 'Numbers', ['report']],
    ]
      .map(
        ([v, l, all]) =>
          `<button type="button" role="tab" data-act="slView" data-v="${all.includes(view) ? view : v === 'board' ? LS.get('ember:slPipe') || 'board' : v}" aria-selected="${all.includes(view)}" aria-pressed="${all.includes(view)}">${l}</button>`,
      )
      .join('')}</div>
    ${
      ['board', 'list', 'calls'].includes(view)
        ? `<div class="seg sl-sub" role="tablist" aria-label="Pipeline as" id="slSub">${[
            ['board', 'Board'],
            ['list', 'List'],
            ['calls', 'Calls'],
          ]
            .map(
              ([v, l]) =>
                `<button type="button" role="tab" data-act="slView" data-v="${v}" aria-selected="${view === v}" aria-pressed="${view === v}">${l}</button>`,
            )
            .join('')}</div>`
        : ''
    }
    ${
      SLS.leads.length && view !== 'calls' && view !== 'report'
        ? `<label class="sl-q">${ic('search')}<input type="search" id="slQ" data-on="slQ" placeholder="Search by name, phone, email, tag" value="${esc(SLS.q)}" aria-label="Search your leads" autocomplete="off"></label>
    <div class="sl-fs">${srcs.length ? `<button class="btn sm ghost ${f.src ? 'on' : ''}" data-act="slFilter" data-k="src">${ic('sliders')} Source</button>` : ''}${slTeam() ? `<button class="btn sm ghost ${f.who ? 'on' : ''}" data-act="slFilter" data-k="who">${ic('user')} Whose</button>` : ''}<button class="btn sm ghost ${f.quiet ? 'on' : ''}" data-act="slQuiet" aria-pressed="${!!f.quiet}">Going quiet</button></div>`
        : ''
    }
  </div>${
    on
      ? `<p class="small sl-on" id="slOn">${SLS.q ? `Matching “${esc(SLS.q)}”` : 'Showing'}${chips.length ? (SLS.q ? ', ' : ': ') + chips.map(esc).join(', ') : ''}. <button class="link" data-act="slClear">Show everyone</button></p>`
      : ''
  }`;
}
let slQTimer = 0;
I.slQ = el => {
  SLS.q = el.value;
  clearTimeout(slQTimer);
  // a search looks through everyone, so it shows the list; the box keeps its place while typing
  slQTimer = setTimeout(() => {
    if (SLS.q && slView() === 'today') SLS.view = 'list';
    render();
    const box = $('#slQ');
    if (box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  }, 180);
};
A.slQuiet = () => {
  SLS.f.quiet = !SLS.f.quiet;
  if (slView() === 'today') SLS.view = 'list';
  render();
};
A.slClear = () => {
  SLS.f = {};
  SLS.q = '';
  render();
};
A.slFilter = ({ k }, el) => {
  const cur = SLS.f[k] || '',
    count = v => SLS.leads.filter(l => (k === 'src' ? l.src === v : l.setter === v || l.closer === v)).length,
    opts =
      k === 'src'
        ? [...new Set(SLS.leads.map(l => l.src).filter(Boolean))].map(s => [s, srcWords(s) || s])
        : [
            [slMe(), 'Yours'],
            ...SLS.people.filter(p => p.id && p.id !== slMe() && p.status === 'active').map(p => [p.id, p.name]),
            ['none', 'Nobody’s yet'],
          ];
  openMenu(el, [
    { act: 'slFilterSet', data: { k, v: '' }, label: k === 'src' ? 'Every source' : 'Everyone’s', on: !cur },
    ...opts.map(([v, l]) => ({
      act: 'slFilterSet',
      data: { k, v },
      label: l,
      on: cur === v,
      n: v === 'none' ? SLS.leads.filter(x => !x.setter && !x.closer).length : count(v),
    })),
  ]);
};
A.slFilterSet = ({ k, v }) => {
  if (v) SLS.f[k] = v;
  else delete SLS.f[k];
  if (slView() === 'today') SLS.view = 'list';
  render();
};
const slShown = () => leadFilter(SLS.leads, { ...SLS.f, q: SLS.q }, { quietDays: slQuietDays() });

/* nobody yet: add someone, or look round with invented people */
function slEmpty() {
  const page = coachingOn() && CG.page && CG.page.slug;
  return `<section class="card sl-empty" id="slEmpty">
    <div class="sl-empty-i">${ic('users')}</div>
    <h2>Your pipeline starts with one person</h2>
    <p class="muted">Add someone who asked about coaching, and Ember keeps what was said, what you promised to do next and where they stand. ${page ? 'Anyone who applies from your page arrives here by themselves.' : ''}</p>
    <div class="row sl-empty-a"><button class="btn ember" data-act="slQuick">${ic('plus')} Add your first lead</button>${SLS.sample ? '' : `<button class="btn ghost" data-act="slSampleOn" id="slSampleOn">See it with sample people</button>`}</div>
    <p class="tiny muted">Sample people are invented and marked Sample. They are never saved or counted.</p>
    ${ahCanSet('sales') && !SLS.sample && !setupCount(ahRows('sales')).all ? `<p class="small sl-empty-set">People can also arrive by themselves once your booking page or enquiry form is on. <button class="link" data-act="ahSetup" data-a="sales" id="slEmptySet">Set up Sales</button></p>` : ''}
  </section>`;
}
/* a read already under way finishes first, or the one asked for here would be passed over */
async function slIdle() {
  for (let t = 0; t < 60 && SLS.busy; t++) await new Promise(r => setTimeout(r, 50));
}
A.slSampleOn = async () => {
  SLS.sample = salesLocal({ me: 'me', leads: sampleLeads(Date.now()) });
  SLS.keep = {
    leads: SLS.leads,
    calls: SLS.calls,
    stages: SLS.stages,
    settings: SLS.settings,
    people: SLS.people,
    ws: SLS.ws,
    role: SLS.role,
  };
  SLS.view = 'board';
  SLS.open = '';
  SLS.one = {};
  await slIdle();
  await slLoad(true);
  render();
};
A.slSampleOff = async () => {
  SLS.sample = null;
  SLS.open = '';
  SLS.one = {};
  SLS.view = '';
  if (SLS.keep) Object.assign(SLS, SLS.keep);
  SLS.keep = null;
  SLS.at = 0;
  await slIdle();
  await slLoad(true);
  render();
};
/* the foot of the page: what else is here, said quietly */
function slFoot() {
  const links = [];
  // Your page and Money sat on this tab as Business. Until their own side bar entries land they open from here.
  if (!SLS.sample && slOwner() && coachingOn() && typeof mkPage !== 'function')
    links.push(`<button class="link" data-act="slView" data-v="page">${ic('flag')} Your page</button>`);
  if (!SLS.sample && slOwner() && coachingOn() && !isNative() && typeof moneyPage !== 'function')
    links.push(`<button class="link" data-act="slView" data-v="money">${ic('card')} Finance</button>`);
  // the owner's stages, booking, what you sell and scripts are on the Setup page (Set up in the header)
  if (!slOwner()) links.push(`<button class="link" data-act="slScripts">${ic('pen')} Scripts</button>`);
  return links.length ? `<div class="sl-foot">${links.join('')}</div>` : '';
}

/* ---------- a lead as a card or a row ---------- */
const slStageOf = l => stageOf(SLS.stages, l.stage) || { n: l.stage, kind: l.kind, k: l.stage };
const slStagePill = l => `<span class="sl-st k-${esc(l.kind)}"><i></i>${esc(slStageOf(l).n)}</span>`;
/* the one line under a name: the pinned note, else the last thing said or noted */
function slLine(l) {
  if (l.pin) return `<span class="sl-pin">${ic('flag')} ${esc(l.pin)}</span>`;
  if (!l.lastLine) return '';
  const who = l.lastDir === 'them' ? '' : l.lastDir === 'us' ? 'You: ' : 'Note: ';
  return `<span class="sl-last ${l.lastDir === 'them' ? 'them' : ''}">${who}${esc(l.lastLine)}</span>`;
}
/* what stands out about a lead today, as one small mark */
function slFlag(l) {
  const f = cardFacts(l, Date.now(), slQuietDays());
  if (f.back) return `<span class="sl-flag due">Come back today</span>`;
  if (f.late) return `<span class="sl-flag due">${esc(l.next.what)}: was ${esc(inDate(l.next.due))}</span>`;
  if (f.due)
    return `<span class="sl-flag due">${esc(l.next.what)}: today${l.next.tm ? ' ' + esc(l.next.tm) : ''}</span>`;
  // a call to come says so on the card, whatever stage they are in: a lead already won who books shows here
  const call = nextCall(SLS.calls, l.id);
  if (call) return `<span class="sl-flag call">${ic('video')} Call ${esc(callWhen(call.at, slcMyTz()))}</span>`;
  if (f.fresh) {
    // working time only: the clock stands still outside the owner's replying hours
    const w = waitFacts(l.at, Date.now(), replySet(SLS.settings));
    return `<span class="sl-flag new ${w.late ? 'late' : ''}" data-wait="${w.mins}">New · ${esc(w.words)}</span>`;
  }
  if (f.waiting) return `<span class="sl-flag wait">They wrote ${slSince(l.lastAt)}</span>`;
  if (f.quiet) return `<span class="sl-flag quiet">Quiet ${leadQuiet(l, Date.now())} days</span>`;
  if (l.next) return `<span class="sl-flag">${esc(l.next.what)}: ${esc(inDate(l.next.due))}</span>`;
  if (l.kind === 'nurture' && l.backOn) return `<span class="sl-flag">Back ${esc(inDate(l.backOn))}</span>`;
  if (l.kind === 'lost' && l.lostWhy) return `<span class="sl-flag">${esc(lostWords(l.lostWhy))}</span>`;
  return '';
}
/* where they came from and whose they are can be cut short on a narrow card; what they are worth never is */
const slMeta = l => {
  const words = [
      l.src ? srcWords(l.src) || l.src : '',
      slTeam() && l.setter && l.setter !== slMe() ? slWho(l.setter) : '',
    ]
      .filter(Boolean)
      .map(esc)
      .join(' · '),
    worth =
      slMoney() && l.value != null
        ? `<span class="tiny tn sl-c-val" title="${moneyMark(l.kind)}">${esc(moneyWords(l.value, slCur()))}</span>`
        : '';
  return `${words ? `<span class="tiny muted ell">${words}</span>` : ''}${worth}`;
};
function slCard(l) {
  const f = cardFacts(l, Date.now(), slQuietDays()),
    drag = slDesk() ? `draggable="true" data-sl-drag="${esc(l.id)}"` : '';
  return `<div class="sl-c ${f.due || f.back ? 'due' : ''} ${f.fresh ? 'fresh' : ''}" ${drag} data-lead="${esc(l.id)}">
    <button class="sl-c-m" data-act="slLeadOpen" data-id="${esc(l.id)}">
      <span class="sl-c-top"><b class="ell">${esc(leadName(l))}</b></span>
      ${slLine(l)}
      <span class="sl-c-ft">${slPill(l)}${slFlag(l)}${slMeta(l)}</span>
    </button>
    <button class="icon-btn sl-c-mv" data-act="slMoveMenu" data-id="${esc(l.id)}" aria-label="Move ${esc(leadName(l))} to another stage">${ic('swap')}</button>
  </div>`;
}
function slRow(l, act = '') {
  return `<div class="sl-r" data-lead="${esc(l.id)}"><button class="sl-r-m" data-act="slLeadOpen" data-id="${esc(l.id)}">
      <span class="av sm">${esc(initials(leadName(l)))}</span>
      <span class="sl-r-b"><span class="sl-c-top"><b class="ell">${esc(leadName(l))}</b>${slPill(l)}${slStagePill(l)}</span>${slLine(l)}<span class="sl-c-ft">${slFlag(l)}${slMeta(l)}</span></span>
    </button>${act}</div>`;
}

/* ---------- Today ---------- */
function slToday(g) {
  const any = SL_TODAY.some(([k]) => g[k].length);
  const act = (k, l) => {
    if (k === 'due' && l.next)
      return `<button class="btn sm ghost sl-r-a" data-act="slTaskTick" data-id="${esc(l.next.id)}" data-lead="${esc(l.id)}">${ic('check')} Done</button>`;
    const ways = openChat(l);
    return ways.length
      ? `<a class="btn sm ghost sl-r-a" href="${esc(ways[0].href)}" target="_blank" rel="noopener noreferrer" data-act="slChatWent" data-id="${esc(l.id)}" data-ch="${ways[0].ch}">${ways[0].ch === 'phone' ? 'Call' : 'Open ' + esc(ways[0].label)}</a>`
      : '';
  };
  if (!any)
    return `<section class="card sl-clear" id="slToday" data-tour="sales.today"><div class="sl-empty-i good">${ic('check')}</div><h2>You are up to date</h2><p class="muted">Nobody is waiting on you. The pipeline has everyone you are still working with.</p><button class="btn ghost" data-act="slView" data-v="board" style="align-self:center">Open the pipeline</button></section>`;
  return `<div class="sl-today" id="slToday" data-tour="sales.today">${SL_TODAY.filter(([k]) => g[k].length)
    .map(
      ([k, h, sub]) =>
        `<section class="card sl-grp" data-grp="${k}"><div class="between"><div><h2>${h}</h2><p class="small muted">${sub}</p></div><span class="sl-n tn">${g[k].length}</span></div><div class="sl-rows">${g[k].map(l => slRow(l, act(k, l))).join('')}</div></section>`,
    )
    .join('')}</div>`;
}
/* a follow-up ticked from Today, with a way to take it back */
A.slTaskTick = async ({ id, lead }, el) => {
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesTaskDone(id, true);
    delete SLS.one[lead];
    slnAfter(lead, 'done');
    await slLoad(true);
    if (SLS.open === lead) await slOneLoad(lead, true);
    render();
    toast('Follow-up done.', 'good', { act: 'slTaskUntick', label: 'Undo', data: { id, lead } });
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
A.slTaskUntick = async ({ id, lead }) => {
  try {
    await (await slApi()).salesTaskDone(id, false);
    delete SLS.one[lead];
    await slLoad(true);
    render();
  } catch (e) {
    toast(slWhy(e));
  }
};
/* a tap on a way to reach someone opens the other app; coming back, the lead's page offers to write down what
   was said, with the channel already chosen. Nothing is logged by itself. */
A.slChatWent = ({ id, ch }) => {
  SLS.went = { id, ch, at: Date.now() };
};

/* ---------- the pipeline: a column a stage ---------- */
// Invited and Coaching (after Won) fold too: they wait on the client (Today's Stuck card says who), or are
// clients now, worked from Clients, not the pipeline
const slFolds = c => c.kind === 'lost' || c.kind === 'nurture' || c.sub === 'coach' || c.sub === 'inv';
A.slFold = ({ k }) => {
  SLS.unfold[k] = !SLS.unfold[k];
  render();
  const b = $(`#slBoard [data-act="slFold"][data-k="${k}"]`);
  if (b) b.focus();
};
function slBoard() {
  const cols = slaCols(boardCols(SLS.stages, slShown(), { quietDays: slQuietDays() })),
    desk = slDesk();
  if (!desk && !cols.some(c => c.k === SLS.col)) SLS.col = (cols.find(c => c.rows.length) || cols[0]).k;
  const col = c =>
    `<div class="sl-col k-${c.kind} ${c.rows.length ? '' : 'none'}" data-stage="${esc(c.k)}"${c.sub && c.sub !== 'pay' ? '' : ` data-sl-drop="${esc(c.drop || c.k)}"`}>
      <div class="sl-col-h"><span class="sl-st k-${c.kind}"><i></i><b>${esc(c.n)}</b></span><span class="tn muted">${c.total}</span>${desk && slFolds(c) ? `<button class="icon-btn sl-col-f" data-act="slFold" data-k="${esc(c.k)}" aria-expanded="true" aria-label="Fold ${esc(c.n)} away">${ic('chev-r')}</button>` : ''}</div>
      <span class="tiny muted sl-col-s">${esc(slaColWords(c))}${slMoney() && c.value && !slFolds(c) ? ` · ${esc(moneyWords(c.value, slCur()))} ${moneyMark(c.kind).toLowerCase()}` : ''}</span>
      <div class="sl-col-b">${c.rows.map(slCard).join('') || `<span class="sl-col-e tiny muted">${desk && (!c.sub || c.sub === 'pay') ? 'Drop someone here' : 'No one here'}</span>`}</div>
      ${c.more ? `<button class="link sl-col-m" data-act="slOpen" data-stage="${esc(c.drop || c.k)}">${c.more} more, older than 30 days</button>` : ''}
    </div>`;
  // on a computer the columns nobody is working (Coaching, Lost, Not now) are folded to a strip each until opened,
  // so the stages in play have the width; a card can still be dropped on one
  const shut = c => slFolds(c) && !SLS.unfold[c.k],
    folded = c =>
      `<button class="sl-col sl-fold k-${c.kind}" data-act="slFold" data-k="${esc(c.k)}" data-stage="${esc(c.k)}"${c.sub && c.sub !== 'pay' ? '' : ` data-sl-drop="${esc(c.drop || c.k)}"`} aria-expanded="false" aria-label="${esc(c.n)}: ${c.total}. Show them"><span class="tn muted">${c.total}</span><span class="sl-st k-${c.kind}"><i></i><b>${esc(c.n)}</b></span></button>`;
  if (desk)
    return `<div class="sl-board" id="slBoard" data-tour="sales.board" style="grid-template-columns:${cols.map(c => (shut(c) ? '48px' : 'minmax(140px, 1fr)')).join(' ')}">${cols.map(c => (shut(c) ? folded(c) : col(c))).join('')}</div>`;
  // on a phone: the stages as a strip with their counts, and one column at a time
  return `<div id="slBoard" data-tour="sales.board"><div class="sl-strip" role="tablist" aria-label="Stages">${cols
    .map(
      c =>
        `<button role="tab" class="sl-tab k-${c.kind}" data-act="slCol" data-k="${esc(c.k)}" aria-selected="${c.k === SLS.col}"><span>${esc(c.n)}</span><b class="tn">${c.total}</b></button>`,
    )
    .join('')}</div>${col(cols.find(c => c.k === SLS.col))}</div>`;
}
A.slCol = ({ k }) => {
  SLS.col = k;
  render();
  const on = $('.sl-tab[aria-selected="true"]');
  if (on && on.scrollIntoView) on.scrollIntoView({ inline: 'center', block: 'nearest' });
};
/* dragging a card to a column, on a computer; the same move as the menu makes */
document.addEventListener('dragstart', e => {
  const c =
    /** @type {HTMLElement} */ (e.target).closest && /** @type {HTMLElement} */ (e.target).closest('[data-sl-drag]');
  if (!c || !e.dataTransfer) return;
  e.dataTransfer.setData('text/x-ember-lead', c.dataset.slDrag);
  e.dataTransfer.effectAllowed = 'move';
  SLS.drag = c.dataset.slDrag;
  c.classList.add('drag');
});
document.addEventListener('dragend', () => {
  SLS.drag = '';
  $$('.sl-c.drag').forEach(c => c.classList.remove('drag'));
  $$('.sl-col.over').forEach(c => c.classList.remove('over'));
});
document.addEventListener('dragover', e => {
  if (!SLS.drag) return;
  const col =
    /** @type {HTMLElement} */ (e.target).closest && /** @type {HTMLElement} */ (e.target).closest('[data-sl-drop]');
  $$('.sl-col.over').forEach(c => c !== col && c.classList.remove('over'));
  if (!col) return;
  e.preventDefault();
  col.classList.add('over');
});
document.addEventListener('drop', e => {
  if (!SLS.drag) return;
  const col =
    /** @type {HTMLElement} */ (e.target).closest && /** @type {HTMLElement} */ (e.target).closest('[data-sl-drop]');
  if (!col) return;
  e.preventDefault();
  const id = SLS.drag;
  SLS.drag = '';
  slMoveTo(id, col.dataset.slDrop);
});

/* ---------- moving someone ---------- */
A.slMoveMenu = ({ id }, el) => {
  const l = slLead(id);
  if (!l) return;
  openMenu(
    el,
    SLS.stages
      .filter(s => !(s.kind === 'won' && SLS.role === 'setter'))
      .map(s => ({ act: 'slMove', data: { id, to: s.k }, label: s.n, on: s.k === l.stage })),
  );
};
A.slMove = ({ id, to }) => slMoveTo(id, to);
/* A move records the fact its stage stands for, so Lost asks why, Not now asks for the day and Won asks what
   it was worth. Anything else moves at once, with Undo. */
function slMoveTo(id, to) {
  const l = slLead(id),
    s = stageOf(SLS.stages, to);
  if (!l || !s || l.stage === to) return;
  if (s.kind === 'won' && SLS.role === 'setter') return toast('Marking a sale is for the closer or the owner.');
  const needs = moveNeeds(s.kind);
  if (needs === 'why') return slLostSheet(l, s);
  if (needs === 'back') return slBackSheet(l, s);
  if (needs === 'value') return snOn() ? snYes(l, s) : slWonSheet(l, s);
  slMoveGo(id, to, {}, l.stage);
}
/* A follow-up still open on someone who has said yes or is not going ahead would sit overdue for good, so the
   Won and Lost sheets offer to close it with the move (ticked; the coach can leave it open). */
function slOpenTasks(l) {
  const one = SLS.one[l.id],
    open = one ? one.tasks.filter(t => !t.doneAt) : l.next ? [l.next] : [];
  return open.filter(t => t && t.id);
}
function slShutHtml(l) {
  const open = slOpenTasks(l);
  SLS.mv.shut = open.map(t => t.id);
  if (!open.length) return '';
  const what =
    open.length === 1
      ? `Close their follow-up too: ${open[0].what}, ${inDate(open[0].due)}`
      : `Close their ${open.length} open follow-ups too`;
  return `<button class="chk" id="slMvShut" data-act="slMvShut" aria-pressed="true"><span class="tb"></span><span>${esc(what)}</span></button>`;
}
A.slMvShut = (d, el) => {
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', String(on));
  SLS.mv.keep = !on;
};
async function slMoveGo(id, to, more, from, shut) {
  const l = slLead(id),
    s = stageOf(SLS.stages, to);
  try {
    const api = await slApi();
    await api.salesMove(id, to, more);
    // the follow-ups the sheet offered to close; one that will not close is left as it was
    for (const t of shut || []) await api.salesTaskDone(t, true).catch(() => {});
    // someone who applied from the coach's page and is not going ahead: their application is answered too
    if (s && s.kind === 'lost' && l && slAppWaits(l))
      await (
        await cgApi()
      )
        .answerApplication(l.app, false)
        .then(() => cgLoad(true))
        .catch(() => {});
    closeAll();
    delete SLS.one[id];
    await slLoad(true);
    render();
    const back = from && stageOf(SLS.stages, from),
      undo = back && !moveNeeds(back.kind) ? { act: 'slMove', label: 'Undo', data: { id, to: from } } : null;
    toast(`${l ? leadName(l) : 'They'} moved to ${s ? s.n : 'that stage'}.`, s && s.kind === 'won' ? 'good' : '', undo);
    // moved to a stage that means a call is booked, with none to come: offer to book it now
    if (s && s.kind === 'booked' && callTypes(SLS.settings).length && !nextCall(SLS.calls, id)) A.slBook({ lead: id });
  } catch (e) {
    if (e && e.code === 'no_stage') await slLoad(true);
    toast(slWhy(e));
    render();
  }
}
function slLostSheet(l, s) {
  SLS.mv = { id: l.id, to: s.k, from: l.stage, why: '' };
  openSheet(
    `${sh(leadName(l) + ': ' + s.n)}<div class="sheet-b stack"><p class="small muted">Why are they not going ahead? The reasons add up in your figures, so you can see what loses you people.</p>
    <div class="sl-picks" id="slWhy">${SL_LOST.filter(x => !['declined', 'before'].includes(x[0]))
      .map(
        ([k, w]) =>
          `<button class="sl-pick" data-act="slWhyPick" data-k="${k}" aria-pressed="false">${esc(w)}</button>`,
      )
      .join('')}</div>
    <label class="f">A note, if it helps<input class="inp" id="slLostNote" maxlength="200" placeholder="Such as: wants to try again in the spring"></label>${slShutHtml(l)}</div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slLostGo" id="slLostGo">Move to ${esc(s.n)}</button></div>`,
  );
}
A.slWhyPick = ({ k }, el) => {
  SLS.mv.why = k;
  $$('.sl-pick', el.parentNode).forEach(b => b.setAttribute('aria-pressed', b === el));
};
A.slLostGo = () => {
  if (!SLS.mv.why) return toast(SL_WHY.no_reason);
  slMoveGo(
    SLS.mv.id,
    SLS.mv.to,
    { why: SLS.mv.why, note: ($('#slLostNote').value || '').trim() },
    SLS.mv.from,
    SLS.mv.keep ? [] : SLS.mv.shut,
  );
};
const slDayIn = n => leadDay(Date.now() + n * 864e5);
function slBackSheet(l, s) {
  SLS.mv = { id: l.id, to: s.k, from: l.stage };
  openSheet(
    `${sh(leadName(l) + ': ' + s.n)}<div class="sheet-b stack"><p class="small muted">Not now is not no. Choose the day to come back to them and Ember puts it on your Today.</p>
    <div class="sl-picks">${[
      [14, 'In 2 weeks'],
      [30, 'In a month'],
      [90, 'In 3 months'],
    ]
      .map(
        ([n, w]) =>
          `<button class="sl-pick" data-act="slBackPick" data-d="${slDayIn(n)}" aria-pressed="${n === 30}">${w}</button>`,
      )
      .join('')}</div>
    <label class="f">Or a day of your own<input class="inp" type="date" id="slBackDay" min="${slDayIn(1)}" value="${slDayIn(30)}"></label></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slBackGo">Move them</button></div>`,
  );
}
A.slBackPick = ({ d }, el) => {
  $('#slBackDay').value = d;
  $$('.sl-pick', el.parentNode).forEach(b => b.setAttribute('aria-pressed', b === el));
};
A.slBackGo = () => {
  const d = $('#slBackDay').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d <= today()) return toast('Choose a day after today.');
  slMoveGo(SLS.mv.id, SLS.mv.to, { back: d }, SLS.mv.from);
};
function slWonSheet(l, s) {
  SLS.mv = { id: l.id, to: s.k, from: l.stage };
  const money = slMoney();
  openSheet(
    `${sh(leadName(l) + ': ' + s.n)}<div class="sheet-b stack"><p class="small muted">Well done. ${money ? 'What they agreed to pay goes into your figures as cash contracted. It is your own record: Ember takes no payment here.' : 'This goes into the figures as a sale.'}</p>
    ${money ? `<label class="f">What it is worth, in ${esc(slCur())}<input class="inp" id="slWonVal" inputmode="decimal" maxlength="10" value="${l.value != null ? esc(String(l.value)) : ''}" placeholder="Such as 1200"></label>${l.value != null ? `<p class="tiny muted" id="slWonStands">Left empty, the ${esc(moneyWords(l.value, slCur()))} you expected stands as what it was worth.</p>` : ''}` : ''}
    <label class="f">What they bought, if you want to say<input class="inp" id="slWonOffer" maxlength="60" placeholder="Such as: 12 weeks of coaching"></label>${slShutHtml(l)}
    ${l.link || l.sample ? '' : `<p class="tiny muted">They become a client in Ember once you invite them and they accept. You can invite them from their page.</p>`}</div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slWonGo">Mark as ${esc(s.n)}</button></div>`,
  );
}
A.slWonGo = () => {
  const v = $('#slWonVal') ? ($('#slWonVal').value || '').trim().replace(',', '.') : '';
  if (v && !/^\d+(\.\d{1,2})?$/.test(v)) return toast('Write what it is worth as a number, such as 1200.');
  slMoveGo(
    SLS.mv.id,
    SLS.mv.to,
    { ...(v ? { value: v } : {}), offer: ($('#slWonOffer').value || '').trim() },
    SLS.mv.from,
    SLS.mv.keep ? [] : SLS.mv.shut,
  );
};

/* ---------- the list: everyone, sorted ---------- */
const SL_SORT = {
  last: ['Last touch', (a, b) => String(b.lastAt || b.at).localeCompare(String(a.lastAt || a.at))],
  name: ['Name', (a, b) => leadName(a).localeCompare(leadName(b))],
  stage: ['Stage', (a, b) => SLS.stages.findIndex(s => s.k === a.stage) - SLS.stages.findIndex(s => s.k === b.stage)],
  next: ['Next step', (a, b) => String((a.next || {}).due || '9').localeCompare(String((b.next || {}).due || '9'))],
  value: ['Worth', (a, b) => (Number(b.value) || 0) - (Number(a.value) || 0)],
  at: ['Came in', (a, b) => String(b.at).localeCompare(String(a.at))],
  fit: [
    'Best fit',
    (a, b) => slFitRank(a) - slFitRank(b) || String(b.lastAt || b.at).localeCompare(String(a.lastAt || a.at)),
  ],
};
/* the fit mark, by the workspace's own rules; offered as a way to sort only once rules are set */
function slFitOf(l) {
  const qs = qualOf(SLS.settings);
  return fitMark(l.qual, fitOf(SLS.settings, qs), qs);
}
const slFitRank = l => fitRank(slFitOf(l));
function slFitPill(l) {
  const m = slFitOf(l);
  return m ? `<span class="pill sl-fit-p" data-k="${m.k}">${FIT_WORDS[m.k]}</span>` : '';
}
const slFitOn = () => fitOf(SLS.settings, qualOf(SLS.settings)).length > 0;
function slList() {
  const rows = slShown()
      .slice()
      .sort((SL_SORT[SLS.sort] || SL_SORT.last)[1]),
    money = slMoney(),
    fit = slFitOn(),
    cols = ['name', 'stage', ...(fit ? ['fit'] : []), 'last', 'next', ...(money ? ['value'] : []), 'at'];
  if (!rows.length) return `<section class="card" id="slList"><p class="empty">Nobody matches.</p></section>`;
  if (!slDesk())
    return `<section class="card sl-grp" id="slList" data-tour="sales.list"><div class="between"><p class="small muted">${rows.length} ${rows.length === 1 ? 'person' : 'people'}</p><button class="link" data-act="slSortMenu">Sorted by ${SL_SORT[SLS.sort][0].toLowerCase()}</button></div><div class="sl-rows">${rows.map(l => slRow(l)).join('')}</div></section>`;
  const th = k =>
    `<th aria-sort="${SLS.sort === k ? 'descending' : 'none'}"><button data-act="slSort" data-k="${k}">${SL_SORT[k][0]}${SLS.sort === k ? ic('chev-d') : ''}</button></th>`;
  return `<section class="card sl-tblw" id="slList" data-tour="sales.list"><table class="sl-tbl"><thead><tr>${cols.map(th).join('')}<th>Source</th>${slTeam() ? '<th>Setter</th>' : ''}</tr></thead><tbody>${rows
    .map(
      l =>
        `<tr data-act="slLeadOpen" data-id="${esc(l.id)}" data-lead="${esc(l.id)}" tabindex="0"><td><span class="sl-c-top"><b class="ell">${esc(leadName(l))}</b>${slPill(l)}</span><span class="sl-tbl-l">${slLine(l)}</span></td><td>${slStagePill(l)}</td>${fit ? `<td>${slFitPill(l)}</td>` : ''}<td class="tn">${l.lastAt ? slSince(l.lastAt, true) : '<span class="muted">Nothing yet</span>'}</td><td>${slFlag(l) || '<span class="muted">None set</span>'}</td>${money ? `<td class="tn">${l.value != null ? `${esc(moneyWords(l.value, slCur()))} <span class="tiny muted">${moneyMark(l.kind)}</span>` : ''}</td>` : ''}<td class="tn">${esc(inDate(leadDay(l.at)))}</td><td>${esc(srcWords(l.src) || '')}</td>${slTeam() ? `<td>${esc(slWho(l.setter)) || '<span class="muted">Nobody yet</span>'}</td>` : ''}</tr>`,
    )
    .join('')}</tbody></table></section>`;
}
A.slSort = ({ k }) => {
  SLS.sort = k;
  render();
};
A.slSortMenu = (d, el) =>
  openMenu(
    el,
    Object.entries(SL_SORT)
      .filter(([k]) => (k !== 'value' || slMoney()) && (k !== 'fit' || slFitOn()))
      .map(([k, v]) => ({ act: 'slSort', data: { k }, label: v[0], on: SLS.sort === k })),
  );
document.addEventListener('keydown', e => {
  const tr = /** @type {HTMLElement} */ (e.target);
  if (e.key === 'Enter' && tr.matches && tr.matches('.sl-tbl tr[data-act]')) A.slLeadOpen(tr.dataset);
});

/* ---------- adding someone ---------- */
A.slAdd = () => {
  openSheet(
    `${sh('Add a lead')}<div class="sheet-b stack" id="slAddForm">
    ${SLS.sample ? `<p class="banner">${ic('users')}<span>You are in the sample pipeline, so this person will not be saved.</span></p>` : ''}
    <div class="sl-two"><label class="f">First name<input class="inp" id="slFirst" maxlength="40" autocomplete="off"></label><label class="f">Last name<input class="inp" id="slLast" maxlength="40" autocomplete="off"></label></div>
    <div class="grp">How you reach them (any one is enough)</div>
    <div class="sl-two"><label class="f">Instagram<input class="inp" id="slIg" maxlength="80" placeholder="@their.name" autocomplete="off" autocapitalize="none"></label><label class="f">Phone<input class="inp" id="slPhone" type="tel" maxlength="24" placeholder="087 123 4567" autocomplete="off"></label></div>
    <label class="f">Email<input class="inp" id="slEmail" type="email" maxlength="120" autocomplete="off" autocapitalize="none"></label>
    <div class="sl-two"><label class="f">Where they came from<select class="inp" id="slSrc"><option value="">Choose</option>${SL_SRC_PICK.map(([k, w]) => `<option value="${k}">${esc(w)}</option>`).join('')}</select></label>${slMoney() ? `<label class="f">What they might be worth, in ${esc(slCur())}<input class="inp" id="slVal" inputmode="decimal" maxlength="10" placeholder="Optional"></label>` : ''}</div>
    <label class="f">A first note<textarea class="inp" id="slNote" rows="3" maxlength="2000" placeholder="What they asked, what they want, anything worth remembering"></textarea></label>
    <p class="tiny muted">Keep only what you need to help them decide. They have not agreed to anything with Ember, and you can delete them at any time.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slAddGo" id="slAddGo">Add them</button></div>`,
  );
  setTimeout(() => $('#slFirst') && $('#slFirst').focus(), 50);
};
/* someone else in the pipeline under the same first and last name (a first name alone says nothing) */
function slTwin(id) {
  const l = slLead(id),
    key = x => (x.first + ' ' + (x.last || '')).trim().toLowerCase();
  if (!l || !(l.last || '').trim()) return null;
  return SLS.leads.find(x => x.id !== id && !x.merged && key(x) === key(l)) || null;
}
A.slAddGo = async (d, el) => {
  const v = id => ($('#' + id) ? $('#' + id).value : ''),
    { lead, why } = leadClean({
      first: v('slFirst'),
      last: v('slLast'),
      ig: v('slIg'),
      phone: v('slPhone'),
      email: v('slEmail'),
      src: v('slSrc'),
      value: v('slVal').trim().replace(',', '.'),
      note: v('slNote'),
    });
  if (why) return toast(why);
  if (el) el.disabled = true;
  try {
    const r = await (await slApi()).salesLeadSave(SLS.ws, null, lead);
    closeAll();
    await slLoad(true);
    SLS.open = r.id;
    delete SLS.one[r.id];
    render();
    window.scrollTo(0, 0);
    // the same name with another way to reach them is added, and pointed out: only the coach can say if it is
    // one person (the same email, phone or Instagram name is what joins two by itself)
    const twin = r.dup ? null : slTwin(r.id);
    if (twin)
      toast(`There is another ${leadName(twin)} in your pipeline. They may be the same person.`, '', {
        act: 'slLeadOpen',
        label: 'Open theirs',
        data: { id: twin.id },
      });
    else
      toast(
        r.dup
          ? 'They were already here, so this was added to their page instead of making a second one.'
          : lead.first + ' is in your pipeline.',
        r.dup ? '' : 'good',
      );
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- stages and settings: the owner's ---------- */
A.slStages = () => {
  if (!slOwner()) return;
  SLS.ed = {
    stages: SLS.stages.map(s => ({ ...s })),
    quiet: slQuietDays(),
    reply: replySet(SLS.settings),
    follow: followSet(SLS.settings),
    cur: slCur(),
    seatMoney: !!SLS.settings.seatMoney,
  };
  openSheet(
    `${sh('Stages and settings')}<div class="sheet-b stack" id="slEd"></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn" data-act="slEdSave" id="slEdSave">Save</button></div>`,
  );
  slEdDraw();
};
function slEdDraw() {
  const box = $('#slEd'),
    ed = SLS.ed;
  if (!box) return;
  const inUse = k => SLS.leads.filter(l => l.stage === k).length,
    fixed = kind =>
      !['working', 'offer'].includes(kind) ||
      (kind === 'working' && ed.stages.filter(s => s.kind === 'working').length === 1);
  box.innerHTML = `<p class="small muted">Name the stages your way. What each one counts as stays the same, so your figures never move when you rename one.</p>
    <div class="sl-eds">${ed.stages
      .map(
        (s, i) =>
          `<div class="sl-edr"><span class="sl-st k-${s.kind}"><i></i></span><div class="sl-edr-b"><input class="inp" data-on="slEdName" data-i="${i}" maxlength="24" value="${esc(s.n)}" aria-label="Name of stage ${i + 1}"><span class="tiny muted">${esc(SL_KIND_WORDS[s.kind])}${inUse(s.k) ? ' · ' + inUse(s.k) + ' here' : ''}</span></div>
          <button class="icon-btn" data-act="slEdUp" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move up">${ic('chev-u')}</button><button class="icon-btn" data-act="slEdDown" data-i="${i}" ${i < ed.stages.length - 1 ? '' : 'disabled'} aria-label="Move down">${ic('chev-d')}</button>
          <button class="icon-btn" data-act="slEdDrop" data-i="${i}" ${fixed(s.kind) || inUse(s.k) ? 'disabled' : ''} aria-label="Remove this stage" title="${fixed(s.kind) ? 'Your figures need this stage' : inUse(s.k) ? 'Move the people in it first' : 'Remove'}">${ic('trash')}</button></div>`,
      )
      .join('')}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap">${ed.stages.length < SL_STAGE_MAX && ed.stages.filter(s => s.kind === 'working').length < 4 ? `<button class="btn sm ghost" data-act="slEdAdd" data-kind="working">${ic('plus')} A stage for people you are talking to</button>` : ''}${ed.stages.length < SL_STAGE_MAX && !ed.stages.some(s => s.kind === 'offer') ? `<button class="btn sm ghost" data-act="slEdAdd" data-kind="offer">${ic('plus')} An “Offer made” stage</button>` : ''}</div>
    <div class="grp">Going quiet</div>
    <label class="f">Days with nothing said or planned before someone is “going quiet”<input class="inp" type="number" min="1" max="30" id="slEdQuiet" value="${ed.quiet}" style="max-width:120px"></label>
    <div class="grp">Following up</div>
    <p class="small muted">After you write down a conversation, Ember offers these days for the next follow-up. Nothing is set until you choose one.</p>
    <label class="f">Days between follow-ups<input class="inp" id="slEdCad" inputmode="numeric" maxlength="20" value="${esc(ed.follow.days.join(', '))}" placeholder="1, 3, 7" style="max-width:180px"></label>
    <label class="f">Messages with no reply before the last try<select class="inp" id="slEdTries" style="max-width:120px">${[2, 3, 4, 5, 6].map(n => `<option ${n === ed.follow.tries ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <div class="grp">Answering new people</div>
    <p class="small muted">Someone new shows how long they have waited, and turns amber past what you aim for. Only your working time counts: the clock stands still outside these hours.</p>
    <label class="f">Aim to answer within<select class="inp" id="slEdRm" style="max-width:180px">${SL_REPLY_PICK.concat(
      SL_REPLY_PICK.some(([m]) => m === ed.reply.mins) ? [] : [[ed.reply.mins, minsWords(ed.reply.mins)]],
    )
      .map(([m, w]) => `<option value="${m}" ${m === ed.reply.mins ? 'selected' : ''}>${w}</option>`)
      .join('')}</select></label>
    <div class="row" style="gap:var(--s2);flex-wrap:wrap"><label class="f">From<input class="inp" type="time" id="slEdRf" value="${esc(ed.reply.from)}" style="max-width:130px"></label><label class="f">To<input class="inp" type="time" id="slEdRt" value="${esc(ed.reply.to)}" style="max-width:130px"></label></div>
    <div class="row" style="gap:var(--s1);flex-wrap:wrap" id="slEdRd">${[
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]
      .map(
        (d, i) =>
          `<button type="button" class="chip ${ed.reply.days.includes(i) ? 'on' : ''}" data-act="slEdRday" data-i="${i}" aria-pressed="${ed.reply.days.includes(i)}">${d}</button>`,
      )
      .join('')}</div>
    <div class="grp">Money</div>
    <label class="f">Currency for your sales figures<select class="inp" id="slEdCur" style="max-width:160px">${SL_CUR.map(c => `<option ${c === ed.cur ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    ${slTeam() ? `<button class="chk" id="slEdSeat" data-act="slEdSeat" aria-pressed="${ed.seatMoney}"><span class="tb"></span><span>Let setters and closers see what a lead is worth and the money in their own figures</span></button>` : ''}`;
}
I.slEdName = el => (SLS.ed.stages[+el.dataset.i].n = el.value);
const slEdKeep = () => {
  if ($('#slEdQuiet')) SLS.ed.quiet = Math.max(1, Math.min(30, parseInt($('#slEdQuiet').value, 10) || SL_QUIET_DAYS));
  if ($('#slEdCur')) SLS.ed.cur = $('#slEdCur').value;
  if ($('#slEdCad'))
    SLS.ed.follow = { days: followDays($('#slEdCad').value), tries: parseInt($('#slEdTries').value, 10) || SL_TRIES0 };
  if ($('#slEdRm')) {
    const r = SLS.ed.reply,
      f = $('#slEdRf').value,
      t = $('#slEdRt').value;
    r.mins = parseInt($('#slEdRm').value, 10) || r.mins;
    if (f && t && f < t) Object.assign(r, { from: f, to: t });
  }
};
A.slEdRday = ({ i }, el) => {
  const r = SLS.ed.reply,
    n = +i;
  r.days = r.days.includes(n) ? r.days.filter(x => x !== n) : r.days.concat([n]).sort();
  if (!r.days.length) r.days = [n];
  el.classList.toggle('on', r.days.includes(n));
  el.setAttribute('aria-pressed', String(r.days.includes(n)));
};
const slEdSwap = (i, j) => {
  slEdKeep();
  const a = SLS.ed.stages;
  [a[i], a[j]] = [a[j], a[i]];
  slEdDraw();
};
A.slEdUp = ({ i }) => slEdSwap(+i, +i - 1);
A.slEdDown = ({ i }) => slEdSwap(+i, +i + 1);
A.slEdDrop = ({ i }) => {
  slEdKeep();
  SLS.ed.stages.splice(+i, 1);
  slEdDraw();
};
A.slEdAdd = ({ kind }) => {
  slEdKeep();
  const a = SLS.ed.stages,
    s = { k: stageKey(a), n: kind === 'offer' ? 'Offer made' : 'Qualified', kind },
    // a working stage goes after the last working one; the offer goes just before Won
    at = kind === 'offer' ? a.findIndex(x => x.kind === 'won') : a.map(x => x.kind).lastIndexOf('working') + 1;
  a.splice(at < 0 ? a.length : at, 0, s);
  slEdDraw();
};
A.slEdSeat = (d, el) => {
  SLS.ed.seatMoney = !SLS.ed.seatMoney;
  el.setAttribute('aria-pressed', SLS.ed.seatMoney);
};
A.slEdSave = async (d, el) => {
  slEdKeep();
  const ed = SLS.ed,
    stages = ed.stages.map(s => ({ k: s.k, n: String(s.n || '').trim(), kind: s.kind })),
    wrong = stagesWrong(stages);
  if (wrong) return toast(wrong);
  if (el) el.disabled = true;
  try {
    await (
      await slApi()
    ).salesSettingsSave({
      ...SLS.settings,
      stages: ownStages(stages, SLS.saved),
      quiet: ed.quiet,
      cur: ed.cur,
      seatMoney: ed.seatMoney,
      reply: { mins: ed.reply.mins, days: ed.reply.days, from: ed.reply.from, to: ed.reply.to },
      follow: ed.follow,
    });
    closeAll();
    await slLoad(true);
    render();
    toast('Saved.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- what Sales adds to the coach's To do and bell ---------- */
/* One row a person for whoever is signed in: someone new to answer, a follow-up whose day has come, someone to
   come back to. A sample is never there. Ids begin "sl:", filed under Business in dash.js. */
/* a call that is this person's: theirs to take or set, or nobody's and they own the pipeline */
const slCallMine = c => {
  const me = slMe();
  return c.closer === me || c.setter === me || (!c.closer && !c.setter && slOwner());
};
function slQueueRows() {
  if (!slOn() || SLS.sample) return [];
  if (SLS.home === undefined) slLoad();
  const g = todayGroups(SLS.leads, { me: slMe(), mine: true, quietDays: slQuietDays() }),
    row = (l, what, why, pri) => ({
      id: 'sl:' + l.id + ':' + what.slice(0, 1) + ':' + ((l.next && l.next.due) || l.backOn || leadDay(l.at)),
      pri,
      name: leadName(l),
      tone: 'gold',
      what,
      why,
      go: 'Open',
      act: `data-act="slOpen" data-lead="${l.id}"`,
    });
  return [
    ...slnShowAsks()
      .filter(c => slCallMine(c) && slLead(c.lead))
      .map(c => row(slLead(c.lead), 'Did they show?', `${c.n}, ${callWhen(c.at, slcMyTz())}`, 48)),
    ...slnEndAsks()
      .filter(slCallMine)
      .map(c => row(slLead(c.lead), 'How did the call end?', `${c.n}, ${callWhen(c.at, slcMyTz())}`, 47)),
    ...g.fresh
      .filter(l => !slAppWaits(l))
      .map(l => row(l, 'New lead to answer', (l.lastLine || srcWords(l.src) || '').slice(0, 90), 46)),
    ...g.due.map(l => row(l, 'Follow-up due', l.next.what.slice(0, 90), 45)),
    ...g.back.map(l => row(l, 'Come back to this lead', (l.lastLine || '').slice(0, 90), 44)),
    ...slxQueueRows(),
  ];
}
/* the fortnight ahead (coAgenda) and the calendar feed: a follow-up on its day, a day to come back on. Only the
   signed-in person's own, as the To do rows; a sample is never there. `past` keeps the calls that have been. */
function slAgendaRows(from, to, past = false) {
  if (!slOn() || SLS.sample) return [];
  if (SLS.home === undefined) slLoad();
  const me = slMe(),
    out = [];
  for (const l of SLS.leads || []) {
    const taskMine = l.next && l.next.who === me;
    if (l.setter !== me && l.closer !== me && !taskMine && (l.setter || l.closer)) continue;
    const open = SL_OPEN.includes(l.kind),
      d = open && l.next && l.next.due ? l.next.due : l.kind === 'nurture' ? l.backOn : '';
    if (!d || d < from || d > to) continue;
    out.push({
      d,
      tm: (open && l.next && l.next.tm) || '',
      icon: 'users',
      t: (open ? 'Get back to ' : 'Come back to ') + leadName(l),
      s: 'Lead',
      lead: l.id,
      sl: 1,
      k: 'lead',
      n: leadName(l),
    });
  }
  // sales calls still to come, on the day and at the time they fall here; the calendar address names the
  // first name and the kind of call, nothing else
  for (const c of SLS.calls || []) {
    if (c.cancelledAt || (c.outcome && !past)) continue;
    if (!slCallMine(c)) continue;
    const at = new Date(c.at),
      p2 = n => String(n).padStart(2, '0'),
      d = `${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`;
    if (isNaN(at.getTime()) || d < from || d > to) continue;
    out.push({
      d,
      tm: p2(at.getHours()) + ':' + p2(at.getMinutes()),
      mins: c.mins,
      icon: 'video',
      t: `${c.n || 'Call'} with ${c.name || 'a lead'}`,
      s: 'Sales call',
      lead: c.lead,
      sl: 1,
      k: 'call',
      n: c.name || 'A lead',
    });
  }
  return out.sort((a, b) => (a.d + (a.tm || '')).localeCompare(b.d + (b.tm || '')));
}
/* an application to the coach's page that has not been answered: it has a row of its own already */
const slAppWaits = l => !!l.app && coachingOn() && (CG.inbox || []).some(a => a.id === l.app && a.status === 'new');
function slBellRows() {
  if (!slOn() || SLS.sample) return [];
  if (SLS.home === undefined) slLoad();
  const g = todayGroups(SLS.leads, { me: slMe(), mine: true, quietDays: slQuietDays() }),
    me = slMe();
  return [
    // a call a lead booked themselves, whatever stage they were in
    ...freshBookings(SLS.calls)
      .filter(c => !c.closer || c.closer === me || c.setter === me || slOwner())
      .map(c => ({
        key: 'sl:bk:' + c.id,
        at: c.bookedAt,
        hot: true,
        icon: 'video',
        who: c.name || 'Someone',
        s: `Booked a call: ${c.n || 'Call'}, ${callWhen(c.at, slcMyTz())}`,
        go: 'sales',
        lead: c.lead,
      })),
    ...g.fresh
      .filter(l => !slAppWaits(l))
      .map(l => ({
        key: 'sl:new:' + l.id,
        at: l.at,
        hot: true,
        icon: 'users',
        who: leadName(l),
        s: 'New lead to answer',
        go: 'sales',
        lead: l.id,
      })),
    ...g.due.map(l => ({
      key: 'sl:due:' + l.id + ':' + l.next.due,
      at: l.next.due,
      hot: true,
      icon: 'users',
      who: leadName(l),
      s: 'Follow-up due: ' + l.next.what,
      go: 'sales',
      lead: l.id,
    })),
  ];
}
