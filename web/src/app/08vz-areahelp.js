/* How each coach area is learnt and set up (plan "How-to and Setup for every coach area", approved 17 December
   2026). The words and rows are in areahelp.js; this file draws them:
   - ahButtons(a): How this works and Set up, in the area's header, always there (data-tour area.how, area.setup)
   - ahWelcome(a): the card on a first visit, put away by Got it (CO.areaSeen, the coach's own record)
   - A.ahSetup: the Setup sheet (Get it working, Make it yours, Connected to), each row opening an editor that
     was already there, done by what is saved and never by a press
   - A.ahHow: the welcome again, the area's tour chapter, Ask Ember AI
   - A.ahAll: every area's setup from Settings
   Nothing here sends, saves anything but which welcome cards were put away, or is drawn differently for a client. */

/** an area whose Setup page is built, and which this person may set up */
function ahCanSet(/** @type {string} */ a) {
  if (a === 'sales') return typeof slOn === 'function' && slOn() && slOwner();
  // the other areas are the coach's own, in the coach view (a setter or closer who does not coach has none of them)
  const coach = !DEMO && guided() && isCoach() && !(typeof slSeatMode === 'function' && slSeatMode());
  if (a === 'marketing' || a === 'clients' || a === 'command') return coach;
  // Money is never drawn inside the phone apps; a team is set up by its owner, or by a coach with none yet
  if (a === 'money') return coach && areaOn('money') && trmServer();
  if (a === 'ai') return coach && areaOn('ai');
  if (a === 'team') return coach && teamOn() && TM.mine !== undefined && (!TM.mine || tmOwner());
  if (a === 'community')
    return !DEMO && guided() && isCoach() && !(typeof slSeatMode === 'function' && slSeatMode()) && areaOn('community');
  return false;
}
/* what each area has saved, gathered for its rows */
const ahMoving = () => !!(CO.about && CO.about.from && CO.about.from !== 'none');
function ahMktFacts() {
  const rows = (MH.res && MH.res.rows) || [];
  return {
    page: CG.page || null,
    links: rows.filter(r => r.kind === 'link' && !r.gone && ((r.visits || 0) > 0 || (r.leads || 0) > 0)).length,
    mail: mhOn(),
    email: (MH.live && MH.live.email) || '',
    content: (CO.content || []).length,
    sets: typeof MS !== 'undefined' ? (MS.sets || []).filter(x => x && x.on).length : 0,
  };
}
function ahClientFacts() {
  const links = CG.clients || [];
  return {
    starter: CO.starter || {},
    people: links.filter(l => !cgOwn(l)).length,
    moving: ahMoving(),
    forms: (FORMS || []).filter(x => !x.arch && (x.kind === 'consult' || x.kind === 'checkin')).length,
    snips: (CO.snips || []).length,
    progs: lbProgs().length,
    habits: (CO.hlib || []).length,
    attn: !!CO.attn,
  };
}
function ahMoneyFacts() {
  const s = mndSrv();
  return {
    terms: (TRN.rows || []).length,
    pays: (TRN.pays || []).length,
    connect: !!(s && s.set_up && s.connect !== false),
    cards: !!(PAY.acct && PAY.acct.ready),
    offers: (PAY.offers || []).length,
    how: !!payHowClean(CO.payHow),
    shown: mnLiveFacts().shown,
    clients: mnLiveFacts().clients,
    card: moneyLive({ ...mnLiveFacts(), srv: mndSrv() }).find(r => r.k === 'cards').w,
  };
}
function ahAiFacts() {
  const rows = MEMO.rows || [];
  return {
    tone: !!CO.tone,
    facts: rows.filter(r => r.kind === 'fact').length,
    avoid: rows.filter(r => r.kind === 'avoid').length,
    targets: ahCount(typeof bkTargets === 'function' ? bkTargets() : null),
    plan: !!(CO.aiDay && monthPlanClean(CO.aiDay.plan)),
  };
}
const ahCount = x => (Array.isArray(x) ? x.length : x && typeof x === 'object' ? Object.keys(x).length : 0);
function ahTeamFacts() {
  const ms = ((TM.mine && TM.mine.members) || []).filter(m => m.status !== 'removed' && !inviteGone(m));
  return {
    team: !!TM.mine,
    coaches: ms.filter(isTeamCoach).length,
    sales: ms.filter(m => !isTeamCoach(m)).length,
  };
}
function ahCmdFacts() {
  return {
    app: isNative() || !!CO.appSeen,
    canPush: pushAcct(),
    push: pushHereOn(),
    biz: bkOn(),
    targets: bkTargets().length,
    dash: !!CO.dash,
    lights: Object.values(CO.clients || {}).filter(r => r && r.tl && r.tl.c).length,
    revDay: CO.cmRevDay != null,
    canFeed: calfCan(),
    feed: !!CO.feed,
    tour: tuOn() ? tourProgress('coach', CO.tour, tuWho('coach')) : undefined,
  };
}
/** the rows of an area's setup, read from what it has saved */
function ahRows(/** @type {string} */ a) {
  // Sales has a Setup page of its own (A.slSetup, setupRows in salesone.js): the ring counts its rows
  if (a === 'sales' && typeof setupRows === 'function' && typeof slSetupFacts === 'function')
    return setupRows(SLS.settings, slSetupFacts()).map(r => ({
      k: r.k,
      part: r.grp,
      t: r.n,
      s: r.say,
      done: !!r.did,
      go: 'Set it',
      act: 'slSetup',
    }));
  if (a === 'sales')
    return salesSetup({
      settings: SLS.sample ? (SLS.keep && SLS.keep.settings) || {} : SLS.settings,
      offers: slOffersOf(SLS.sample ? (SLS.keep && SLS.keep.settings) || {} : SLS.settings).length,
      leads: SLS.sample ? ((SLS.keep && SLS.keep.leads) || []).length : SLS.leads.length,
      team: slTeam(),
      seats: SLS.people.filter(p => p.status === 'active' && p.id !== SLS.ws).length,
    });
  if (a === 'marketing') return marketingSetup(ahMktFacts());
  if (a === 'clients') return clientsSetup(ahClientFacts());
  if (a === 'command') return commandSetup(ahCmdFacts());
  if (a === 'money') return moneySetup(ahMoneyFacts());
  if (a === 'ai') return aiSetup(ahAiFacts());
  if (a === 'team') return teamSetup(ahTeamFacts());
  if (a === 'community') return communitySetup(cmhFacts());
  return [];
}
function ahLinks(/** @type {string} */ a) {
  if (a === 'sales') return salesLinks({ money: typeof areaOn === 'function' && areaOn('money') });
  if (a === 'marketing') return marketingLinks();
  if (a === 'clients') return clientsLinks();
  if (a === 'command') return commandLinks({ money: areaOn('money') });
  if (a === 'money') return moneyLinks();
  if (a === 'ai') return aiLinks();
  if (a === 'team') return teamLinks();
  if (a === 'community') return communityLinks({ casts: coachingOn() });
  return [];
}
/** the area's chapter, if this person can take it */
function ahChapter(/** @type {string} */ a) {
  const id = (AREA_HELP[a] || {}).ch;
  if (!id || typeof tuOn !== 'function' || !tuOn()) return '';
  const side = tuSide();
  return tourList(side, tuState(side), tuWho(side)).some(c => c.id === id) ? id : '';
}

/* the ring: one segment for each thing that gets the area working, lit as each is done */
function ahRing(/** @type {{ done: boolean }[]} */ items, cls = '') {
  const r = 20,
    c = 2 * Math.PI * r,
    gap = items.length > 1 ? 3 : 0,
    seg = c / Math.max(1, items.length) - gap;
  return `<svg class="cs-ring ${cls}" viewBox="0 0 48 48" aria-hidden="true">${items
    .map(
      (x, i) =>
        `<circle cx="24" cy="24" r="${r}" class="${x.done ? 'on' : ''}" stroke-dasharray="${seg.toFixed(2)} ${(c - seg).toFixed(2)}" stroke-dashoffset="${(-(c / items.length) * i).toFixed(2)}"/>`,
    )
    .join('')}</svg>`;
}

/** How this works and Set up, for an area's header @param {string} a */
function ahButtons(a) {
  if (!AREA_HELP[a]) return '';
  const how = `<button class="btn sm ghost ah-how" data-act="ahHow" data-a="${a}" id="ahHow" data-tour="area.how" aria-label="How ${esc(AREA_HELP[a].n)} works">${ic('book')}<span class="ah-w">How this works</span></button>`;
  // while Get set up is on Command it holds these steps and more: one list of what is next, not two
  if (!ahCanSet(a) || (a === 'command' && !CO.setupHide && typeof csSetupLeft === 'function' && csSetupLeft()))
    return how;
  const rows = ahRows(a),
    c = setupCount(rows);
  return `${how}<button class="btn sm ghost ah-set" data-act="ahSetup" data-a="${a}" id="ahSetBtn" data-tour="area.setup" aria-label="Set up ${esc(AREA_HELP[a].n)}${c.all ? '' : ', ' + c.done + ' of ' + c.n + ' done'}">${
    c.all
      ? ic('sliders')
      : ahRing(
          rows.filter(r => r.part === 'work'),
          'ah-ring',
        )
  }<span>Set up</span>${c.all ? '' : `<span class="ah-n">${c.done}/${c.n}</span>`}</button>`;
}

/** the card on a first visit, until it is put away @param {string} a */
function ahWelcome(a) {
  const h = AREA_HELP[a];
  if (!h || (CO.areaSeen && CO.areaSeen[a])) return '';
  const ch = ahChapter(a);
  return `<section class="card ah-wel" id="ahWel" data-tour="area.welcome"><div class="ah-wel-t"><h2>Welcome to ${esc(h.n)}</h2><p class="muted">${esc(h.s)}</p>
    <ol class="ah-flow" aria-label="How it works">${h.flow.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
    <div class="ah-wel-a">${ch ? `<button class="btn ember" data-act="ahTour" data-a="${a}" id="ahTour">${ic('play')} Show me round</button>` : ''}${ahCanSet(a) ? `<button class="btn ghost" data-act="ahSetup" data-a="${a}" id="ahWelSet">Set it up</button>` : ''}<button class="btn ghost ah-got" data-act="ahGot" data-a="${a}" id="ahGot">Got it</button></div></section>`;
}
A.ahGot = ({ a }) => {
  CO.areaSeen = { ...(CO.areaSeen || {}), [a]: 1 };
  saveCO();
  render();
  toast('How this works brings it back at any time.');
};
A.ahTour = ({ a }) => {
  const id = ahChapter(a);
  if (!id) return;
  CO.areaSeen = { ...(CO.areaSeen || {}), [a]: 1 };
  saveCO();
  A.tuStart({ id, from: 'top' });
};

/* How this works: three ways to learn the area */
A.ahHow = ({ a }) => {
  const h = AREA_HELP[a];
  if (!h) return;
  const ch = ahChapter(a),
    ask = typeof askOn === 'function' && askOn();
  openSheet(
    `${sh('How ' + h.n + ' works')}<div class="sheet-b stack" id="ahHowB">
      <p>${esc(h.s)}</p>
      <ol class="ah-flow" aria-label="How it works">${h.flow.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      <div class="cs-items">
        ${ch ? `<button class="cs-item" data-act="ahTour" data-a="${a}" id="ahHowTour"><span class="cs-tick">${ic('play')}</span><span class="grow"><b>Show me round</b><small>A short walk round ${esc(h.n)} on sample people. Nothing in it is saved or sent.</small></span>${ic('chev-r')}</button>` : ''}
        ${ahCanSet(a) ? `<button class="cs-item" data-act="ahSetup" data-a="${a}" id="ahHowSet"><span class="cs-tick">${ic('sliders')}</span><span class="grow"><b>Set it up</b><small>What ${esc(h.n)} needs to work for you, and what is done.</small></span>${ic('chev-r')}</button>` : ''}
        ${ask ? `<button class="cs-item" data-act="ahAsk" data-a="${a}" id="ahHowAsk"><span class="cs-tick">${ic('spark')}</span><span class="grow"><b>Ask Ember AI</b><small>A question about how to do something in ${esc(h.n)}.</small></span>${ic('chev-r')}</button>` : ''}
        ${CO.areaSeen && CO.areaSeen[a] ? `<button class="cs-item" data-act="ahAgain" data-a="${a}" id="ahHowAgain"><span class="cs-tick">${ic('book')}</span><span class="grow"><b>Show the welcome card again</b><small>At the top of ${esc(h.n)}, until you put it away.</small></span>${ic('chev-r')}</button>` : ''}
      </div></div>`,
  );
};
A.ahAgain = ({ a }) => {
  if (CO.areaSeen) delete CO.areaSeen[a];
  saveCO();
  closeAll();
  render();
  window.scrollTo(0, 0);
};
A.ahAsk = ({ a }) => {
  closeAll();
  A.askOpen({ q: 'How do I ' + (a === 'sales' ? 'use Sales' : 'use ' + AREA_HELP[a].n) + '?' });
};

/* ---------- the Setup sheet ---------- */
const AH = { a: '' };
function ahRowHtml(/** @type {SetupRow} */ r, off = false) {
  const data = Object.entries(r.data || {})
    .map(([k, v]) => ` data-${k}="${esc(v)}"`)
    .join('');
  return `<button class="cs-item ah-row ${r.done ? 'done' : ''}" data-act="ahGo" data-to="${esc(r.act)}"${data} data-k="${esc(r.k)}" id="ahR-${esc(r.k)}"${off ? ' disabled' : ''}><span class="cs-tick">${r.done ? ic('check') : ''}</span><span class="grow"><b>${esc(r.t)}</b><small>${esc(r.s)}</small></span><span class="ah-go">${r.done ? 'Done' : esc(r.go)}</span></button>`;
}
function ahSetupHtml(/** @type {string} */ a) {
  const rows = ahRows(a),
    c = setupCount(rows),
    links = ahLinks(a),
    off = a === 'sales' && !!SLS.sample,
    part = (/** @type {string} */ p) =>
      rows
        .filter(r => r.part === p)
        .map(r => ahRowHtml(r, off))
        .join('');
  const sample =
    a === 'sales' && SLS.sample
      ? `<div class="banner" id="ahSample">${ic('users')}<span>You are looking at the sample pipeline. Set up is for your own: <button class="link" data-act="ahSampleOff">put the sample away</button>.</span></div>`
      : '';
  return `${sample}<div class="row ah-sum" style="gap:12px">${ahRing(rows.filter(r => r.part === 'work'))}<p class="small muted">${esc(setupLine(c))}</p></div>
    <h3 class="ah-h">Get it working</h3><div class="cs-items ah-items">${part('work')}</div>
    ${(y => (y ? `<h3 class="ah-h">Make it yours</h3><div class="cs-items ah-items">${y}</div>` : ''))(part('yours'))}
    ${a === 'money' ? mnSetMore() : ''}
    ${links.length ? `<h3 class="ah-h">Connected to</h3><div class="ah-links">${links.map(l => `<button class="ah-link" data-act="ahTab" data-tab="${esc(l.tab)}" id="ahL-${esc(l.k)}"><b>${esc(l.t)}</b><small>${esc(l.s)}</small></button>`).join('')}</div>` : ''}`;
}
A.ahSetup = ({ a }) => {
  if (!ahCanSet(a)) return;
  // one Setup for Sales: its own page, where every row opens the editor that was already there
  if (a === 'sales' && typeof A.slSetup === 'function') {
    if (S.tab === 'biz') {
      closeAll();
      return A.slSetup();
    }
    return A.slOpen({ view: 'setup' }); // from Settings: to Sales, then its Setup page
  }
  AH.a = a;
  closeAll();
  const ch = ahChapter(a),
    ask = typeof askOn === 'function' && askOn();
  // some rows read what their pages load: fetched once here, then the sheet is drawn again
  const load =
    a === 'marketing'
      ? [mhLoad(), typeof msLoad === 'function' ? msLoad() : null]
      : a === 'ai'
        ? [memLoad()]
        : a === 'money'
          ? [trmLoad()]
          : null;
  if (load)
    Promise.all(load).then(() => {
      const box = $('#ahSetup');
      if (box && AH.a === a) box.innerHTML = ahSetupHtml(a);
    });
  openSheet(
    `${sh('Set up ' + AREA_HELP[a].n)}<div class="sheet-b stack" id="ahSetup">${ahSetupHtml(a)}</div><div class="sheet-f row ah-foot">${ch ? `<button class="link" data-act="ahTour" data-a="${a}">${ic('play')} Show me round</button>` : ''}${ask ? `<button class="link" data-act="ahAsk" data-a="${a}">${ic('spark')} Ask Ember AI how</button>` : ''}</div>`,
  );
};
/** the open Setup sheet drawn again, when something it says has changed @param {string} a */
function ahRedraw(a) {
  const box = $('#ahSetup');
  if (box && AH.a === a) box.innerHTML = ahSetupHtml(a);
}
/* a row opens its editor; when that editor is closed the Setup sheet is not reopened, but the ring in the header
   has caught up with what was saved */
A.ahGo = (d, el) => {
  const to = d.to;
  if (!to || typeof A[to] !== 'function') return;
  const rest = { ...d };
  for (const x of ['to', 'k', 'act']) delete rest[x];
  closeAll();
  A[to](rest, el);
};
A.ahTab = ({ tab }) => {
  closeAll();
  A.tab({ tab });
};
A.ahSampleOff = async () => {
  await A.slSampleOff();
  const box = $('#ahSetup');
  if (box && AH.a) box.innerHTML = ahSetupHtml(AH.a);
};

/* ---------- every area from Settings ---------- */
A.ahAll = () => {
  const list = Object.keys(AREA_HELP).filter(a => AREA_HELP[a].ready && ahCanSet(a));
  if (list.length === 1) return A.ahSetup({ a: list[0] });
  openSheet(
    `${sh('Set up each area')}<div class="sheet-b stack" id="ahAll"><p class="small muted">What each area needs to work for you. More areas join this list as their Set up is built.</p><div class="cs-items">${list
      .map(a => {
        const c = setupCount(ahRows(a));
        return `<button class="cs-item ${c.all ? 'done' : ''}" data-act="ahSetup" data-a="${a}"><span class="cs-tick">${c.all ? ic('check') : ''}</span><span class="grow"><b>${esc(AREA_HELP[a].n)}</b><small>${esc(setupLine(c))}</small></span>${ic('chev-r')}</button>`;
      })
      .join('')}</div></div>`,
  );
};
/** whether any area can be set up from Settings */
function ahAny() {
  // Settings can be opened before Sales has been read; once it has, the row appears on the next draw
  if (typeof slOn === 'function' && slOn() && SLS.home === undefined) slLoad();
  return Object.keys(AREA_HELP).some(a => AREA_HELP[a].ready && ahCanSet(a));
}
