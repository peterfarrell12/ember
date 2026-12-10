/* ================= the exercise library: one browser and one page, for a coach and a client =================
   Owner's approval, 5 December 2026, of "Exercise library, rebuilt: the plan". With an account, every way to an
   exercise comes here: the Exercises page of the coach's Library (#lbEx), the sheet a coach opens from a client's
   Training section (A.exLibrary), the picker when anyone adds or swaps an exercise (openPicker), "All exercises" on
   the Train tab (A.exLib), and an exercise's own page (A.exInfo). The rules are in exercises.js; the data in
   traindata.js, exdata.js and exsteps.js. The device-only tests keep the prototype's picker and sheet.

   What a person keeps is in their own training record (TR): favourites `xf`, hidden `xh`, the kit they have `kit`,
   the last few picked `xr`, and for a coach `cov`, their own cue, link, video and note on a built-in exercise.
   Only the cue, link and video travel, inside a programme given to a client (progForClient); the note, favourites
   and hidden exercises are never sent. Nothing here goes to Ember AI. */
const XB = {
  q: '',
  m: '',
  eq: '',
  lv: 0,
  mv: '',
  g: '',
  tab: 'all',
  kit: false,
  open: '',
  pick: false,
  like: '',
  n: 40,
  sel: '',
};
const xbHas = k => new Set((TR && TR[k]) || []);
const xbKitKey = () => (TR.kit && Object.prototype.hasOwnProperty.call(KIT_EQ, TR.kit) ? TR.kit : '');
const xbAll = () => exAll(TR.cx);
const xbCov = id => (TR.cov && TR.cov[id]) || null;
const xbProgIds = () => {
  const p = activeProg();
  return new Set(p ? p.days.flatMap(d => d.items.map(it => it.ex)) : []);
};
/* lately picked, then lately trained */
function xbRecent() {
  const seen = new Set(),
    out = [];
  const add = id => {
    if (seen.has(id) || !exOf(id, TR.cx)) return;
    seen.add(id);
    out.push(id);
  };
  (TR.xr || []).forEach(add);
  Object.entries(lifts())
    .filter(([, L]) => L && L.h && L.h.length)
    .sort((a, b) => (String(b[1].h[b[1].h.length - 1][0]) > String(a[1].h[a[1].h.length - 1][0]) ? 1 : -1))
    .forEach(([id]) => add(id));
  return out.slice(0, 20);
}
function xbTouch(id) {
  TR.xr = [id].concat((TR.xr || []).filter(x => x !== id)).slice(0, 12);
  saveTR();
}
function xbFind(tab = XB.tab) {
  let list = xbAll();
  if (tab === 'prog') {
    const ids = xbProgIds();
    list = list.filter(e => ids.has(e.id));
  }
  if (tab === 'recent') list = xbRecent().map(id => exOf(id, TR.cx));
  return exSearch(list, XB.q, {
    g: XB.g,
    m: XB.m,
    eq: XB.eq,
    lv: XB.lv,
    mv: XB.mv,
    kit: XB.kit ? xbKitKey() : '',
    only: tab === 'fav' ? 'fav' : tab === 'mine' ? 'mine' : tab === 'hidden' ? 'hidden' : '',
    fav: xbHas('xf'),
    hide: xbHas('xh'),
  });
}
const xbFiltered = () => !!(XB.m || XB.eq || XB.lv || XB.mv || XB.g || XB.kit);

/* ---------- the browser ---------- */
function xbRow(e, pick, favs) {
  const L = lifts()[e.id],
    cov = xbCov(e.id),
    demo = e.vid || e.url || (cov && (cov.vid || cov.url));
  return `<div class="xb-row"><button class="res xb-r" data-act="${pick ? 'pkPick' : 'xbOpen'}" data-id="${esc(e.id)}" aria-current="${!pick && XB.sel === e.id}"><span class="n">${esc(e.n)}${e.mine ? ' <span class="src m">Yours</span>' : ''}${cov && (cov.cue || cov.vid || cov.url) ? ' <span class="src m">Your cue</span>' : ''}</span><span class="k muted small">${favs.has(e.id) ? `<span class="xb-mk" title="Favourite">${ic('star', 'fill')}</span>` : ''}${demo ? `<span class="xb-mk" title="Has a demonstration">${ic('play', 'fill')}</span>` : ''}${L && L.pr ? 'Best ' + r0(L.pr) + ' kg' : ''}</span><span class="s">${esc(exLine(e))}</span></button>${pick ? `<button class="icon-btn xb-i" data-act="exInfo" data-id="${esc(e.id)}" aria-label="How to do ${esc(e.n)}">${ic('book')}</button>` : ''}</div>`;
}
function xbResHtml(pick) {
  const q = XB.q.trim(),
    own = xbFind(),
    // a search or a filter that finds nothing in Recent, Favourites or Your own looks in the whole library,
    // and says so, instead of an empty list
    typedInRecent = XB.tab === 'recent' && !!q,
    wider =
      typedInRecent || (!own.list.length && XB.tab !== 'all' && XB.tab !== 'hidden' && (q || xbFiltered()))
        ? xbFind('all')
        : null,
    { list, fixed } = wider && wider.list.length ? wider : own,
    favs = xbHas('xf'),
    tabName = { recent: 'Recent', fav: 'Favourites', mine: isCoach() ? 'Yours' : 'Your own', prog: 'your programme' }[
      XB.tab
    ],
    plain = !q && XB.tab === 'all' && !xbFiltered(),
    like = pick && XB.like && plain ? exSwaps(exOf(XB.like, TR.cx), xbAll(), xbKitKey() || 'gym') : [],
    mineProg = plain && !pick && !isCoach() ? xbAll().filter(e => xbProgIds().has(e.id)) : [],
    shown = list.slice(0, XB.n);
  const none =
    XB.tab === 'fav' && !q
      ? 'No favourites yet. Open an exercise and tap the star.'
      : XB.tab === 'mine' && !q
        ? 'None of your own yet. Add one below.'
        : XB.tab === 'recent' && !q
          ? 'Nothing yet. Exercises you pick or train show here.'
          : 'Nothing matches that.';
  return `${fixed ? `<p class="small" id="xbFixed">Showing results for <b>${esc(fixed)}</b></p>` : ''}
    ${wider && wider.list.length ? `<p class="small muted" id="xbWider">${typedInRecent && own.list.length ? 'A search looks in the whole library, not only in Recent.' : `Nothing in ${esc(tabName || 'this list')} matches, so this is the whole library.`} <button class="link" data-act="xbTab" data-tab="all">Show All</button></p>` : ''}
    ${like.length ? `<div class="grp">Does the same job as ${esc(exn(XB.like))}</div><div class="list" id="xbLike">${like.map(e => xbRow(e, true, favs)).join('')}</div><div class="grp">Everything</div>` : ''}
    ${mineProg.length ? `<div class="grp">In your programme</div><div class="list" id="xbProg">${mineProg.map(e => xbRow(e, false, favs)).join('')}</div><div class="grp">Everything</div>` : ''}
    <div class="between xb-count"><span class="small muted" id="xlN">${list.length} exercise${list.length === 1 ? '' : 's'}</span><button class="btn sm ghost" data-act="cxNew" style="width:auto">${ic('plus')} Add your own</button></div>
    <div class="list" id="${pick ? 'pkList' : 'xlList'}">${shown.map(e => xbRow(e, pick, favs)).join('') || `<p class="empty">${none}</p>`}</div>
    ${list.length > shown.length ? `<button class="btn ghost" data-act="xbMore" style="margin-top:10px">Show more</button>` : ''}
    ${q.length > 2 && !list.some(e => e.n.toLowerCase() === q.toLowerCase()) ? `<button class="btn sm ghost" data-act="xbNew" data-q="1" style="margin-top:10px;width:auto">${ic('plus')} Add "${esc(q)}" as ${isCoach() ? 'one of your own' : 'my own exercise'}</button>` : ''}`;
}
const xbChip = (act, k, v, label, on) =>
  `<button class="chip-b" data-act="${act}" data-${k}="${esc(String(v))}" aria-pressed="${!!on}">${esc(label)}</button>`;
function xbPanel() {
  if (XB.open === 'm')
    return `<div class="xb-pan xb-mus" id="xbPan"><div class="xb-map">${muscleMap(XB.m, [], { tap: true })}</div><div class="xb-reg">${REGIONS.map(([t, ms]) => `<div><small class="muted">${t}</small><div class="chips">${ms.map(m => xbChip('xbM', 'm', m, MUSCLES[m], XB.m === m)).join('')}</div></div>`).join('')}</div></div>`;
  if (XB.open === 'eq') {
    const kit = xbKitKey();
    return `<div class="xb-pan" id="xbPan"><div class="chips">${xbChip('xbEq', 'eq', '', 'Any kit', !XB.eq)}${Object.entries(
      EQUIP,
    )
      .map(([k, l]) => xbChip('xbEq', 'eq', k, l, XB.eq === k))
      .join(
        '',
      )}</div><div class="xb-kit"><small class="muted">The kit you have. Set it once and tick "Only my kit" to keep to it.</small><div class="chips">${Object.entries(
      KIT_NAMES,
    )
      .map(([k, l]) => xbChip('xbKit', 'kit', k, l, kit === k))
      .join('')}</div></div></div>`;
  }
  if (XB.open === 'lv')
    return `<div class="xb-pan" id="xbPan"><div class="chips">${xbChip('xbLv', 'lv', 0, 'Any level', !XB.lv)}${Object.entries(
      LEVELS,
    )
      .map(([k, l]) => xbChip('xbLv', 'lv', k, l, +XB.lv === +k))
      .join('')}</div></div>`;
  if (XB.open === 'mv')
    return `<div class="xb-pan" id="xbPan"><div class="chips">${xbChip('xbMv', 'mv', '', 'Any movement', !XB.mv)}${Object.entries(
      MOVES,
    )
      .map(([k, l]) => xbChip('xbMv', 'mv', k, l, XB.mv === k))
      .join('')}</div></div>`;
  return '';
}
function xbHead(pick) {
  const favs = xbHas('xf').size,
    mine = Object.keys(TR.cx).length,
    hid = xbHas('xh').size,
    kit = xbKitKey(),
    tabs = [
      ['all', 'All'],
      !isCoach() && xbProgIds().size ? ['prog', 'In your programme'] : null,
      ['recent', 'Recent'],
      ['fav', 'Favourites' + (favs ? ' ' + favs : '')],
      ['mine', (isCoach() ? 'Yours' : 'Your own') + (mine ? ' ' + mine : '')],
      hid ? ['hidden', 'Hidden ' + hid] : null,
    ].filter(Boolean),
    pill = (k, label, val) =>
      `<button class="chip-b xb-fp" data-act="xbOpenF" data-k="${k}" aria-expanded="${XB.open === k}" aria-pressed="${!!val}">${esc(val || label)}${ic('chev-d')}</button>`;
  return `<div class="searchbar">${ic('search')}<input id="${pick ? 'pkQ' : 'xlQ'}" class="xb-q" type="text" placeholder="Search ${xbAll().length} exercises" autocomplete="off" autocapitalize="off" data-on="xbQ" value="${esc(XB.q)}" aria-label="Search exercises"></div>
    <div class="chips xb-tabs" role="tablist" aria-label="Which exercises">${tabs.map(([k, l]) => `<button class="chip-b" role="tab" data-act="xbTab" data-tab="${k}" aria-selected="${XB.tab === k}" aria-pressed="${XB.tab === k}">${esc(l)}</button>`).join('')}</div>
    <div class="chips xb-fs" aria-label="Filters">${pill('m', 'Muscle', MUSCLES[XB.m])}${pill('eq', 'Kit', EQUIP[XB.eq])}${pill('lv', 'Level', LEVELS[XB.lv])}${pill('mv', 'Movement', MOVES[XB.mv])}${kit && kit !== 'gym' ? `<button class="chip-b" data-act="xbKitOn" aria-pressed="${!!XB.kit}">Only my kit</button>` : ''}${xbFiltered() ? `<button class="link small" data-act="xbClear">Clear</button>` : ''}</div>
    ${xbPanel()}`;
}
/* the browser, in a sheet or on the Library's page. On a computer the page has the open exercise beside the list. */
function xbHtml(mode) {
  const pick = mode === 'pick',
    wide = mode === 'page' && coDesk();
  return `<div class="xb${wide ? ' xb-wide' : ''}" data-mode="${mode}"><div class="xb-main"><div class="xb-head">${xbHead(pick)}</div><div class="xb-res">${xbResHtml(pick)}</div></div>${wide ? `<aside class="card xb-prev" id="xbPrev">${XB.sel && exOf(XB.sel, TR.cx) ? xpHtml(XB.sel) : `<p class="empty">Choose an exercise to see how it is done, what it works and what to swap it for.</p>`}</aside>` : ''}</div>`;
}
/* draw it again wherever it is; `only` 'res' leaves the search box and filters alone, so typing is not interrupted */
function xbDraw(only) {
  $$('.xb').forEach(box => {
    const mode = box.dataset.mode,
      pick = mode === 'pick';
    if (only === 'res') {
      const r = $('.xb-res', box);
      if (r) r.innerHTML = xbResHtml(pick);
      return;
    }
    const at = document.activeElement,
      typing = at && at.classList && at.classList.contains('xb-q') && box.contains(at),
      pos = typing ? /** @type {HTMLInputElement} */ (at).selectionStart : 0;
    box.outerHTML = xbHtml(mode);
    if (typing) {
      const again = /** @type {HTMLInputElement} */ ($('.xb[data-mode="' + mode + '"] .xb-q'));
      if (again) {
        again.focus();
        again.setSelectionRange(pos, pos);
      }
    }
  });
  xpFill();
}
const xbReset = (keep = {}) =>
  Object.assign(
    XB,
    { q: '', m: '', eq: '', lv: 0, mv: '', g: '', tab: 'all', open: '', pick: false, like: '', n: 40 },
    keep,
  );
I.xbQ = el => {
  XB.q = el.value;
  XB.n = 40;
  xbDraw('res');
};
A.xbTab = ({ tab }) => {
  XB.tab = tab;
  XB.n = 40;
  xbDraw();
};
A.xbOpenF = ({ k }) => {
  XB.open = XB.open === k ? '' : k;
  xbDraw();
};
/* Recent is a short list of what was picked lately: a filter chosen there is meant for the whole library */
const xbOutOfRecent = on => {
  if (on && XB.tab === 'recent') XB.tab = 'all';
};
A.xbM = ({ m }) => {
  XB.m = XB.m === m ? '' : m;
  xbOutOfRecent(XB.m);
  XB.n = 40;
  XB.open = XB.m ? '' : 'm';
  xbDraw();
};
A.xbEq = ({ eq }) => {
  XB.eq = eq;
  xbOutOfRecent(eq);
  XB.open = '';
  XB.n = 40;
  xbDraw();
};
A.xbLv = ({ lv }) => {
  XB.lv = +lv;
  xbOutOfRecent(+lv);
  XB.open = '';
  xbDraw();
};
A.xbMv = ({ mv }) => {
  XB.mv = mv;
  xbOutOfRecent(mv);
  XB.open = '';
  xbDraw();
};
A.xbKit = ({ kit }) => {
  TR.kit = kit;
  saveTR();
  XB.kit = kit !== 'gym';
  XB.eq = '';
  xbDraw();
};
A.xbKitOn = () => {
  XB.kit = !XB.kit;
  xbDraw();
};
A.xbClear = () => {
  Object.assign(XB, { m: '', eq: '', lv: 0, mv: '', g: '', kit: false, open: '', n: 40 });
  xbDraw();
};
A.xbMore = () => {
  XB.n += 60;
  xbDraw('res');
};
/* an exercise opens beside the list on a computer's Library page, and over it everywhere else */
A.xbOpen = ({ id }, el) => {
  if (el && el.closest('.xb-wide')) {
    XB.sel = id;
    $$('.xb-wide .xb-r').forEach(b => b.setAttribute('aria-current', String(b.dataset.id === id)));
    const p = $('#xbPrev');
    if (p) {
      p.innerHTML = xpHtml(id);
      p.scrollTop = 0;
    }
    return xpFill();
  }
  xpOpen(id);
};
/* adding one of your own: with the words typed, the muscle and the kit already chosen */
A.xbNew = ({ q }) => cxSheet('', { n: q ? XB.q.trim() : '', m: XB.m, eq: XB.eq });

/* a stretch or a rehab exercise is picked from its own kind; anything else from everything */
const SOFT_GROUP = { rehab: 1, mobility: 1 };
/* the picker: choose an exercise for a programme, a session or a swap */
function xbPick(cb, title, g, like) {
  PK = { cb, q: '', g: '' };
  xbReset({ pick: true, like: like || '', g: like ? '' : SOFT_GROUP[g] ? g : '', kit: XB.kit });
  openSheet(`${sh(title)}<div class="sheet-b" id="xbBody">${xbHtml('pick')}</div>`, true);
  topSheet().parentElement._onClose = () => {
    XB.pick = false;
  };
}
function xbBrowse() {
  xbReset({ kit: XB.kit });
  openSheet(`${sh('Exercise library')}<div class="sheet-b" id="xbBody">${xbHtml('sheet')}</div>`, true);
}

/* a person's record on one exercise: the best, last time, the line over time and each session's best set */
function exHist(id) {
  const L = lifts()[id];
  if (!L || !(L.pr || L.last)) return `<p class="small muted">No sessions logged for this one yet.</p>`;
  let chart = '',
    hist = '';
  if (L.h && L.h.length > 1) {
    const v = L.h.map(h => h[1] * (1 + h[2] / 30)),
      lo = Math.min(...v) * 0.97,
      hi = Math.max(...v) * 1.03,
      W = 320,
      H = 90;
    const pts = v
      .map(
        (y, i) =>
          (8 + ((W - 16) * i) / (v.length - 1)).toFixed(1) +
          ',' +
          (8 + (H - 26) * (1 - (y - lo) / (hi - lo || 1))).toFixed(1),
      )
      .join(' ');
    chart = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Strength over time"><polyline points="${pts}" fill="none" stroke="var(--ember)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><text x="8" y="${H - 4}">${niceDate(L.h[0][0])}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">${niceDate(L.h[L.h.length - 1][0])}</text></svg>`;
  }
  if (L.h && L.h.length) {
    const top = L.h.reduce((b, h) => (h[1] > b[1] ? h : b), L.h[0]);
    hist = `<div class="list">${L.h
      .slice(-6)
      .reverse()
      .map(
        h =>
          `<div class="res" style="cursor:default"><span class="n tn">${h[1]} kg × ${h[2]}</span><span class="k muted small tn">${r0(h[1] * (1 + h[2] / 30))} kg est. max</span><span class="s">${niceDate(h[0])}${h === top ? ' · heaviest' : ''}</span></div>`,
      )
      .join(
        '',
      )}</div><p class="tiny muted">The best set of each session. The estimated one-rep max is worked out from weight and reps, so it is an estimate.</p>`;
  }
  return `<div class="card stack">${L.pr ? `<div><span class="num" style="font-size:30px">${r0(L.pr)} kg</span> <span class="muted small">best estimated one-rep max</span></div><div class="small muted tn">${[90, 80, 70, 60].map(p => p + '% is ' + round25((L.pr * p) / 100) + ' kg').join(' · ')}</div>` : ''}${L.note ? `<div class="small">${ic('pen')} ${esc(L.note)}</div>` : ''}${L.last ? `<div class="small">Last time: ${esc(L.last.map(s => (s[0] ? s[0] + ' kg × ' : '') + s[1]).join(', '))}</div>` : ''}${chart}</div>${hist}`;
}
/* ---------- an exercise's page ---------- */
/* what the person's coach put on this exercise in the programme they follow, or in the session under way */
function xpFromCoach(id) {
  const out = {};
  const take = t => {
    if (!t) return;
    for (const k of ['cue', 'vid', 'url', 'name']) if (t[k] && !out[k]) out[k] = t[k];
  };
  if (WK) WK.items.filter(it => it.ex === id).forEach(it => take(it.t));
  const p = activeProg();
  if (p) p.days.forEach(d => d.items.filter(it => it.ex === id).forEach(take));
  return out;
}
const xpUsed = id => {
  const inDays = days => (days || []).some(d => (d.items || []).some(it => it.ex === id));
  const progs = Object.values(S.progs || {}).filter(p => p && inDays(p.days)).length,
    wos = ((CO && CO.blocks) || []).filter(b => b && (b.items || []).some(it => it.ex === id)).length;
  return { progs, wos };
};
function xpDemo(e, coach, cov) {
  const vid = e.vid || (cov && cov.vid) || coach.vid,
    url = safeUrl(e.url || (cov && cov.url) || coach.url || ''),
    whose = e.mine || cov ? 'your' : "your coach's";
  return (
    (vid
      ? `<button class="btn sm ghost" data-act="vidOpen" data-path="${esc(vid)}" data-n="${esc(e.n)}" style="width:auto">${ic('play', 'fill')} Watch ${whose} demonstration</button>`
      : '') +
    (url
      ? videoEmbed(url)
        ? // a YouTube or Vimeo link plays in Ember, asked for only on the tap (07f-fitness.js)
          `<button class="btn sm ghost" data-act="fitPlay" data-url="${esc(url)}" data-n="${esc(e.n)}" style="width:auto">${ic('play', 'fill')} Watch ${whose} demo</button>`
        : `<a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="width:auto">${ic('play')} Watch ${whose} demo</a>`
      : '')
  );
}
function xpHtml(id) {
  const coach = isCoach() ? {} : xpFromCoach(id),
    e = exOf(id, TR.cx) || {
      id,
      n: coach.name || exn(id),
      g: exg(id),
      eq: '',
      cue: '',
      m: '',
      m2: [],
      mv: '',
      lv: 0,
      log: '',
      aka: [],
      steps: [],
      unknown: true,
    },
    cov = isCoach() ? xbCov(id) : null,
    fav = xbHas('xf').has(id),
    hid = xbHas('xh').has(id),
    all = xbAll(),
    swaps = exSwaps(e, all, xbKitKey() || 'gym'),
    wi = WK ? WK.items.findIndex(it => it.ex === id) : -1,
    soft = SOFT_GROUP[e.g],
    demo = xpDemo(e, coach, cov),
    cue = (cov && cov.cue) || coach.cue,
    used = isCoach() ? xpUsed(id) : null,
    go = x =>
      `<button class="res" data-act="xpGo" data-id="${esc(x.id)}"><span class="n">${esc(x.n)}</span><span class="k muted small">${ic('chev-r')}</span><span class="s">${esc(exLine(x))}</span></button>`;
  const facts = [
    e.m ? `<div><small class="muted">Main muscle</small><b>${MUSCLES[e.m]}</b></div>` : '',
    e.m2.length
      ? `<div><small class="muted">Also works</small><b>${e.m2.map(m => MUSCLES[m]).join(', ')}</b></div>`
      : '',
    e.mv ? `<div><small class="muted">Movement</small><b>${MOVES[e.mv]}</b></div>` : '',
    e.log ? `<div><small class="muted">Logged as</small><b>${LOGS[e.log]}${e.uni ? ', each side' : ''}</b></div>` : '',
  ].join('');
  return `<div class="xp" data-xp="${esc(id)}">
    <div class="between xp-h"><div><h3 class="xp-n">${esc(e.n)}</h3><div class="row xp-pills">${e.mine ? '<span class="src m">Yours</span>' : ''}${e.m || GROUPS[e.g] ? `<span class="pill">${MUSCLES[e.m] || GROUPS[e.g]}</span>` : ''}${EQUIP[e.eq] ? `<span class="pill">${EQUIP[e.eq]}</span>` : ''}${LEVELS[e.lv] ? `<span class="pill">${LEVELS[e.lv]}</span>` : ''}</div></div>${e.unknown ? '' : `<button class="icon-btn fav" data-act="xpFav" data-id="${esc(id)}" aria-pressed="${fav}" aria-label="Favourite">${ic('star', fav ? 'fill' : '')}</button>`}</div>
    ${XB.pick && PK && PK.cb && !e.unknown ? `<button class="btn ember xp-pick" data-act="pkPick" data-id="${esc(id)}">${ic('plus')} Choose this exercise</button>` : ''}
    ${demo ? `<div class="row xp-demo">${demo}</div>` : ''}
    ${cue ? `<div class="card xp-cue"><small class="muted">${isCoach() ? 'Your cue, which your clients see' : 'From your coach'}</small><p>${esc(cue)}</p></div>` : ''}
    ${e.m ? `<div class="xp-top"><div class="xp-map">${muscleMap(e.m, e.m2)}</div><div class="xp-facts">${facts}</div></div>` : ''}
    ${e.cue ? `<p class="xp-line">${esc(e.cue)}</p>` : ''}
    ${
      e.mine
        ? e.steps.length
          ? `<h4>How to do it</h4><ol class="xp-steps">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>`
          : ''
        : e.unknown
          ? `<p class="small muted">One of your coach's own exercises.</p>`
          : `<div data-steps="${esc(id)}"><div class="busy"><div class="spinner"></div></div></div>`
    }
    ${soft ? `<p class="tiny muted">General guidance on how the movement is done. It is not a diagnosis or a rehab plan.</p>` : ''}
    ${
      e.easier || e.harder
        ? `<h4>Easier and harder</h4><div class="xp-eh">${e.easier && EXS[e.easier] ? `<button class="card" data-act="xpGo" data-id="${e.easier}"><small class="muted">Easier</small><b>${esc(EXS[e.easier].n)}</b></button>` : ''}${e.harder && EXS[e.harder] ? `<button class="card" data-act="xpGo" data-id="${e.harder}"><small class="muted">Harder</small><b>${esc(EXS[e.harder].n)}</b></button>` : ''}</div>`
        : ''
    }
    ${
      swaps.length
        ? `<h4>Swap it for</h4><p class="tiny muted">The same movement for the same muscle${xbKitKey() && xbKitKey() !== 'gym' ? ', what fits your kit first' : ''}.</p><div class="list" id="xpSwaps">${swaps
            .map(x =>
              wi >= 0
                ? `<div class="xb-row">${go(x)}<button class="btn sm ghost xp-use" data-act="xpUse" data-i="${wi}" data-id="${esc(x.id)}" style="width:auto">Use it today</button></div>`
                : go(x),
            )
            .join('')}</div>`
        : ''
    }
    ${
      isCoach()
        ? e.unknown
          ? ''
          : `<h4>${e.mine ? 'Your exercise' : 'Make it yours'}</h4>
        <div class="card stack xp-coach">${
          e.mine
            ? `<p class="small muted">${used.progs || used.wos ? 'In ' + [used.progs ? used.progs + ' programme' + (used.progs === 1 ? '' : 's') : '', used.wos ? used.wos + ' workout' + (used.wos === 1 ? '' : 's') : ''].filter(Boolean).join(' and ') + '.' : 'Not in a programme yet.'}</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="cxEdit" data-id="${esc(id)}" style="width:auto">${ic('edit')} Edit</button></div>`
            : `<p class="small muted">${used.progs || used.wos ? 'In ' + [used.progs ? used.progs + ' of your programmes' : '', used.wos ? used.wos + ' of your workouts' : ''].filter(Boolean).join(' and ') + '. ' : ''}Add your own cue and demonstration and your clients see yours on this exercise. Ember's steps stay underneath.</p>${cov && cov.note ? `<p class="small">${ic('pen')} ${esc(cov.note)} <span class="muted">Only you see this note.</span></p>` : ''}<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="covEdit" data-id="${esc(id)}" style="width:auto">${ic('edit')} ${cov ? 'Change your cue and demo' : 'Add your cue and demo'}</button><button class="btn sm ghost" data-act="xpDup" data-id="${esc(id)}" style="width:auto">${ic('copy')} Duplicate to adapt</button></div>`
        }<button class="link small" data-act="xpHide" data-id="${esc(id)}" style="align-self:flex-start">${hid ? 'Show it in my lists again' : 'Hide it from my lists'}</button></div>`
        : e.unknown
          ? exHist(id)
          : `${e.mine ? `<div class="row" style="gap:8px"><button class="btn sm ghost" data-act="cxEdit" data-id="${esc(id)}" style="width:auto">${ic('edit')} Edit</button></div>` : ''}<h4>Your record</h4>${exHist(id)}<div class="row xp-acts">${askCoachBtn('ex', '', id, e.n)}<button class="link small" data-act="xpHide" data-id="${esc(id)}">${hid ? 'Show it in my lists again' : 'Hide it from my lists'}</button></div>`
    }
  </div>`;
}
/* the steps arrive a moment after the page: they are kept apart so the list of exercises stays light */
function xpFill() {
  const waiting = $$('[data-steps]');
  if (!waiting.length) return;
  loadSteps().then(
    S2 => {
      for (const el of $$('[data-steps]')) {
        const s = S2[el.dataset.steps];
        el.outerHTML = s
          ? `<div class="xp-how"><h4>How to do it</h4><ol class="xp-steps">${s.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol>${s.miss.length ? `<h4>Common mistakes</h4><ul class="xp-miss">${s.miss.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</div>`
          : '';
      }
    },
    () => {
      for (const el of $$('[data-steps]'))
        el.outerHTML = `<p class="small muted">The steps could not be loaded. Check your connection and open it again.</p>`;
    },
  );
}
function xpOpen(id) {
  openSheet(
    `<div class="sheet-h"><h3>Exercise</h3><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div><div class="sheet-b" id="xpBody">${xpHtml(id)}</div>`,
    true,
  );
  xpFill();
}
/* the page again, wherever it is showing */
function xpDraw(id) {
  for (const el of $$('[data-xp]')) if (!id || el.dataset.xp === id) el.outerHTML = xpHtml(el.dataset.xp);
  xpFill();
}
/* from one exercise to another on the page already open */
A.xpGo = ({ id }, el) => {
  const box = el && el.closest('[data-xp]');
  if (!box) return xpOpen(id);
  const scroller = box.closest('.sheet-b, .xb-prev');
  if (box.closest('.xb-wide')) XB.sel = id;
  box.outerHTML = xpHtml(id);
  if (scroller) scroller.scrollTop = 0;
  xpFill();
};
const xbFlip = (k, id) => {
  const s = xbHas(k);
  s.has(id) ? s.delete(id) : s.add(id);
  TR[k] = [...s];
  saveTR();
  return s.has(id);
};
A.xpFav = ({ id }) => {
  const on = xbFlip('xf', id);
  xpDraw(id);
  xbDraw();
  toast(on ? 'Added to your favourites.' : 'Taken off your favourites.');
};
A.xpHide = ({ id }) => {
  const on = xbFlip('xh', id);
  xpDraw(id);
  xbDraw();
  toast(on ? 'Hidden from your lists. Find it again under Hidden.' : 'Back in your lists.');
};
/* mid-session: use an alternative today, keeping the sets, reps and rest that were set */
A.xpUse = ({ i, id }) => {
  const it = WK && WK.items[+i];
  if (!it) return;
  WK.items[+i] = mkItem({ ex: id, sets: it.sets.length, reps: it.t.reps, rest: it.t.rest });
  saveDraft();
  xbTouch(id);
  closeSheet();
  renderPlayer();
  toast('Swapped for ' + exn(id) + ' today.');
};
/* a coach's copy of a built-in exercise, to adapt: opens unsaved with everything filled in */
A.xpDup = ({ id }) => {
  const e = EXS[id];
  if (!e) return;
  loadSteps().then(
    S2 => cxSheet('', { ...e, n: e.n + ' (yours)', steps: (S2[id] || { steps: [] }).steps, from: id }),
    () => cxSheet('', { ...e, n: e.n + ' (yours)', from: id }),
  );
};

/* ---------- a coach's own cue, demonstration and note on a built-in exercise ---------- */
let COV = '';
function covSheet(id) {
  const e = EXS[id],
    c = xbCov(id) || {};
  if (!e) return;
  COV = id;
  openSheet(
    `${sh('Your cue and demo')}<div class="sheet-b"><p class="small muted">For <b>${esc(e.n)}</b>. Your clients see these on this exercise in any programme you give them from now on. Ember's steps stay underneath.</p>
    <label class="f">Your cue, in a line<textarea class="inp" id="covCue" rows="2" maxlength="200" placeholder="${esc(e.cue)}">${esc(c.cue || '')}</textarea></label>
    <label class="f">A link to your demonstration, optional<input class="inp" id="covUrl" type="url" maxlength="300" value="${esc(c.url || '')}" placeholder="https://" autocapitalize="off" spellcheck="false"><small class="muted">Your own video, wherever you keep it. A YouTube or Vimeo link plays inside Ember; any other opens outside it.</small></label>
    <label class="f">A note for yourself, optional<input class="inp" id="covNote" maxlength="200" value="${esc(c.note || '')}" autocomplete="off" placeholder="When you use it, who it suits"><small class="muted">Only you see this. It is never sent to a client.</small></label>
    ${libOn() ? `<div class="card stack" id="covVid"><b>Your video, uploaded</b>${c.vid ? `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="vidOpen" data-path="${esc(c.vid)}" data-n="${esc(e.n)}" style="width:auto">${ic('play', 'fill')} Watch it</button><button class="btn sm ghost" data-act="covVideo" id="covVidGo" style="width:auto">Replace it</button><button class="link" data-act="covVideoX">Remove</button></div>` : `<button class="btn sm ghost" data-act="covVideo" id="covVidGo" style="align-self:flex-start;width:auto">${ic('upload')} Upload a video</button>`}<p class="tiny muted">An MP4, MOV or WebM up to 50 MB. Only you and your clients can open it.</p></div>` : ''}</div>
    <div class="sheet-f row" style="gap:8px">${xbCov(id) ? `<button class="btn ghost" style="width:auto" data-act="covDel">Remove yours</button>` : ''}<button class="btn" data-act="covSave">Save</button></div>`,
    true,
  );
}
A.covEdit = ({ id }) => covSheet(id);
/* what is typed in the sheet, kept with whatever video is already there */
function covRead() {
  const cue = ($('#covCue').value || '').trim().slice(0, 200),
    url = ($('#covUrl').value || '').trim(),
    note = ($('#covNote').value || '').trim().slice(0, 200),
    was = xbCov(COV) || {};
  if (url && !/^https:\/\/[^\s<>"']{4,290}$/.test(url)) return (toast('The link should start with https://'), null);
  return {
    ...(cue ? { cue } : {}),
    ...(url ? { url } : {}),
    ...(note ? { note } : {}),
    ...(was.vid ? { vid: was.vid } : {}),
    ...(was.vidItem ? { vidItem: was.vidItem } : {}),
  };
}
function covPut(c) {
  TR.cov = TR.cov || {};
  if (Object.keys(c).length) TR.cov[COV] = c;
  else delete TR.cov[COV];
  saveTR();
}
A.covSave = () => {
  const c = covRead();
  if (!c) return;
  covPut(c);
  closeSheet();
  xpDraw(COV);
  xbDraw();
  toast(
    Object.keys(c).length ? 'Saved. Your clients see it in the next programme you give them.' : 'Nothing to save.',
    'good',
  );
};
A.covDel = async () => {
  const c = xbCov(COV);
  if (c && c.vid) await cxVideoDrop(await cgApi(), c).catch(() => {});
  if (TR.cov) delete TR.cov[COV];
  saveTR();
  if (c && c.vid) await libRefresh().catch(() => {});
  closeSheet();
  xpDraw(COV);
  xbDraw();
  toast("Removed. Your clients see Ember's own again.");
};
/* the video goes where a coach's other exercise videos go: a library item for every client, in the private bucket */
A.covVideo = async () => {
  const c = covRead();
  if (!c) return;
  covPut(c);
  const file = await pickFile('video/mp4,video/quicktime,video/webm');
  if (!file) return;
  if (!VID_TYPES[file.type]) return toast('Choose an MP4, MOV or WebM video.');
  if (file.size > VID_MAX) return toast('That video is over 50 MB. Trim it or lower the quality and try again.');
  const go = $('#covVidGo'),
    id = COV;
  if (go) {
    go.disabled = true;
    go.textContent = 'Uploading';
  }
  try {
    const api = await cgApi(),
      path = await api.fileUp(file, VID_TYPES[file.type], file.type);
    if (LIB.items === null) await libLoad();
    try {
      const made = await api.itemsAdd([
        {
          kind: 'file',
          title: ('Demonstration: ' + EXS[id].n).slice(0, 80),
          body: { path, name: file.name.slice(0, 120), size: file.size, type: file.type, area: 'ex' },
          folder: '',
          pos: 0,
          to_all: true,
        },
      ]);
      const cur = { ...(xbCov(id) || {}) };
      if (cur.vid) await cxVideoDrop(api, cur);
      cur.vid = path;
      cur.vidItem = made[0].id;
      TR.cov = TR.cov || {};
      TR.cov[id] = cur;
    } catch (e) {
      await api.filesDel([path]).catch(() => {});
      throw e;
    }
    saveTR();
    await libRefresh();
    closeSheet();
    covSheet(id);
    xpDraw(id);
    toast('Video saved. Your clients can watch it from the exercise in their session.', 'good');
  } catch (e) {
    if (go) {
      go.disabled = false;
      go.textContent = 'Upload a video';
    }
    toast(/exceed|too large|size/i.test((e && e.message) || '') ? 'That video is too large.' : cgWhy(e));
  }
};
A.covVideoX = async () => {
  const c = xbCov(COV);
  if (!c || !c.vid) return;
  const cur = { ...c };
  await cxVideoDrop(await cgApi(), cur);
  TR.cov[COV] = cur;
  if (!Object.keys(cur).length) delete TR.cov[COV];
  saveTR();
  await libRefresh().catch(() => {});
  closeSheet();
  covSheet(COV);
  xpDraw(COV);
  toast('Video removed.');
};
/* for the Library's one search (and anything else that wants exercise matches for some words) */
const exMatches = (q, n = 8) =>
  exSearch(xbAll(), q, { hide: xbHas('xh') })
    .list.slice(0, n)
    .map(e => ({ id: e.id, n: e.n, line: exLine(e), mine: !!e.mine }));
