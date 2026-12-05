/* ================= the Library: one place for what a coach makes once and gives to many =================
   Owner's request, 2 December 2026 ("Library looks like shit on the laptop", "rethink library altogether, the
   training feature is not existent"), to the approved plan "A new Library, with training at its heart".

   One Library, three areas: Training (programmes, workouts, exercises, rehab plans, and Ember's starters),
   Nutrition (recipes, books and menus, 08vd-recipes.js) and Learning (packages, 08vl-packages.js, and the vault,
   08vb-library.js). Forms have a page of their own. Groups, broadcasts and automations are ways of reaching
   clients, so they sit apart in the side bar.

   On a computer an area is a web application: a table that can be searched, filtered and sorted, and the row
   picked shown beside it. A programme has a page of its own with the whole week laid out, and it is built and
   changed on a page too, with the days side by side and exercises dragged in from the library. On a phone the
   same pages stack. The rules (rows, filters, weeks) are in library.js.

   What a coach keeps here stays in the coach's own documents as before: programmes in S.progs, workouts in
   CO.blocks (a workout and a reusable block are the same thing), their own exercises in TR.cx. */
const LB = {
  k: 'progs', // which kind of training: progs, wos, ex, rehab, starters
  q: '',
  tag: '',
  use: '',
  s: 'ed',
  up: false,
  sel: '', // the row shown in the preview
  open: '', // a page open: 'p:<id>' a programme, 't:<id>' a starter, 'w:<id>' a workout, 'r:<id>' a rehab plan
  wk: 0, // the week shown on a programme's page
  ed: null, // the builder: { kind: 'prog' | 'wo', p }
  fd: 0, // the day the exercise panel adds to
  xq: '',
  xg: '',
  learn: 'pkgs', // which part of Learning: pkgs or vault
};
const LB_TABS = ['library', 'ltrain', 'learn', 'recipes', 'vault', 'pkgs'];
const lbIsTab = t => LB_TABS.includes(t);
const lbArea = t =>
  t === 'ltrain' ? 'train' : t === 'recipes' ? 'food' : ['learn', 'vault', 'pkgs'].includes(t) ? 'learn' : '';
const lbPl = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');

/* a page's heading: the workspace's on a computer, the phone's own otherwise */
const lbHead = (title, sub, right = '') =>
  coDesk()
    ? cdHead(title, sub, right)
    : `<div class="lb-ph"><h2 class="sec-h">${title}</h2>${sub ? `<p class="small muted">${sub}</p>` : ''}</div>${right ? `<div class="row lb-acts">${right}</div>` : ''}`;

/* the three areas, along the top of every Library page */
function lbAreas(cur) {
  const b = (tab, l, here) =>
    `<button class="lb-a" data-act="tab" data-tab="${tab}" ${here ? 'aria-current="page"' : ''}>${l}</button>`;
  return `<nav class="lb-areas" aria-label="Library">${b('library', 'Library', !cur)}${b('ltrain', 'Training', cur === 'train')}${b('recipes', 'Nutrition', cur === 'food')}${b('learn', 'Learning', cur === 'learn')}</nav>`;
}

/* ---------- who is on what ---------- */
const lbClients = () => clientList().filter(c => c.kind !== 'me' && !coArchived(c));
const lbOnProg = id => lbClients().filter(c => (CO.clients[c.id] || {}).progId === id);
const lbOnRehab = r => lbClients().filter(c => c.st && c.st.rehabN && c.st.rehabN === r.n);
const lbProgs = () =>
  Object.values(S.progs || {})
    .filter(p => p && p.days)
    .map(p => progRow(p, lbOnProg(p.id).length));
const lbWos = () => (CO.blocks || []).filter(b => b && b.items);
const lbRehabs = () => REHAB.concat(Object.values(TR.rplans || {}));
const lbChanged = ed => (ed ? niceDate(dkey(new Date(ed))).replace(/^(Today|Yesterday)$/, m => m.toLowerCase()) : '');

/* ================= the Library's home ================= */
function libHome() {
  const q = LB.q.trim().toLowerCase(),
    progs = lbProgs(),
    inUse = progs.filter(r => r.on).length,
    items = libOn() && LIB.items ? LIB.items : null;
  if (libOn() && LIB.items === null) libLoad();
  const n = k => (items ? items.filter(it => it.kind === k).length : 0),
    vault = items ? items.filter(it => !isFood(it) && !isExVideo(it) && !isPkg(it)).length : 0;
  const card = (tab, icon, t, lines, acts) =>
    `<section class="card lb-card"><button class="lb-ch" data-act="tab" data-tab="${tab}"><span class="av sm">${ic(icon)}</span><span class="grow"><b>${t}</b><span class="small muted" style="display:block">${lines}</span></span>${ic('chev-r')}</button><div class="row lb-ca">${acts}</div></section>`;
  const recent = progs
    .filter(r => r.ed)
    .map(r => ({ ...r, k: 'p' }))
    .concat(lbWos().map(w => ({ id: w.id, n: w.n, ed: w.ed || 0, k: 'w', days: 1, about: '' })))
    .filter(r => r.ed)
    .sort((a, b) => b.ed - a.ed)
    .slice(0, 6);
  const found = q ? lbFind(q) : null;
  return `${lbAreas('')}${lbHead(
    'Library',
    'What you make once and give to many clients',
    `<input class="inp lb-q" id="lbQ" type="search" placeholder="Search the library" value="${esc(LB.q)}" data-on="lbQ" autocomplete="off" aria-label="Search the library"><button class="btn sm ember" data-act="lbNew">${ic('plus')} New</button>`,
  )}
  ${
    found
      ? `<section class="card" id="lbFound">${found.length ? found.map(f => `<button class="entry" data-act="${f.act}" ${f.data}><span class="n">${esc(f.n)}</span><span class="k"><span class="pill">${f.area}</span></span><span class="s">${esc(f.s)}</span></button>`).join('') : `<p class="empty">Nothing in your library matches that.</p>`}</section>`
      : `<div class="lb-cards">
    ${card(
      'ltrain',
      'dumbbell',
      'Training',
      [
        lbPl(progs.length, 'programme'),
        inUse ? inUse + ' in use' : '',
        lbPl(lbWos().length, 'workout'),
        lbPl(Object.keys(TR.cx || {}).length, 'exercise') + ' of your own',
      ]
        .filter(Boolean)
        .join(' · '),
      `<button class="btn sm ghost" data-act="lbNewProg">${ic('plus')} Programme</button><button class="btn sm ghost" data-act="pbOpen">${ic('bolt')} By body part</button><button class="btn sm ghost" data-act="lbKind" data-k="ex">${ic('search')} Exercises</button>`,
    )}
    ${card(
      'recipes',
      'fork',
      'Nutrition',
      libOn()
        ? [lbPl(n('recipe'), 'recipe'), lbPl(n('book'), 'book'), lbPl(n('menu'), 'menu')].join(' · ')
        : 'Recipes, books and menus, kept with your account',
      libOn()
        ? `<button class="btn sm ghost" data-act="tab" data-tab="recipes">${ic('fork')} Recipes and menus</button>`
        : '',
    )}
    ${card(
      'learn',
      'book',
      'Learning',
      libOn()
        ? [lbPl(n('package'), 'package'), lbPl(vault, 'item') + ' in the vault'].join(' · ')
        : 'Packages, lessons, guides and files, kept with your account',
      libOn()
        ? `<button class="btn sm ghost" data-act="tab" data-tab="pkgs">${ic('cal')} Packages</button><button class="btn sm ghost" data-act="tab" data-tab="vault">${ic('db')} Vault</button>`
        : '',
    )}</div>
  ${recent.length ? `<div class="grp">Recently changed</div><section class="card">${recent.map(r => `<button class="entry" data-act="lbOpen" data-id="${r.k}:${esc(r.id)}"><span class="n">${esc(r.n)}</span><span class="k muted small">${lbChanged(r.ed)}</span><span class="s">${r.k === 'w' ? 'Workout' : 'Programme · ' + lbPl(r.days, 'day') + ' a week'}</span></button>`).join('')}</section>` : ''}
  ${libOn() ? '' : `<p class="tiny muted">Nutrition and Learning are kept with your account and sent to clients who have their own. Training works on this device too.</p>`}`
  }
  ${coDesk() ? '' : lbReach()}
  ${feedbackOn() ? `<button class="link" data-act="feedback" style="align-self:flex-start">Send feedback about the Library</button>` : ''}`;
}
/* on a phone the Library's tab is also the way to what reaches every client: the side bar has it on a computer */
function lbReach() {
  const t = (act, icon, l, sm, data = '') =>
      `<button class="act" data-act="${act}" ${data}>${ic(icon)}<span>${l}<small>${sm}</small></span></button>`,
    tiles = [
      coachingOn() ? t('cfForms', 'pen', 'Forms', 'Consultation, check-ins') : '',
      coachingOn() || grSample()
        ? t('tab', 'users', 'Groups', 'A feed and a journey together', 'data-tab="groups"')
        : '',
      coachingOn() ? t('coAll', 'send', 'Broadcasts', 'One message to many') : '',
      t('coRules', 'bolt', 'Automations', 'What happens by itself'),
      coachingOn() ? t('vidUpload', 'play', 'Upload a video', 'For a lesson') : '',
    ].filter(Boolean);
  return `<div class="grp">Reach your clients</div><div class="lb-reach">${tiles.join('')}</div>${payKitTile()}`;
}
/* one search across the library */
function lbFind(q) {
  const has = s =>
      String(s || '')
        .toLowerCase()
        .includes(q),
    out = [];
  for (const p of Object.values(S.progs || {}))
    if (p && p.days && (has(p.n) || has(p.about) || p.days.some(d => d.items.some(it => has(exn(it))))))
      out.push({
        n: p.n,
        area: 'Programme',
        s: lbPl(p.days.length, 'day') + ' a week',
        act: 'lbOpen',
        data: `data-id="p:${esc(p.id)}"`,
      });
  for (const w of lbWos())
    if (has(w.n) || w.items.some(it => has(exn(it))))
      out.push({
        n: w.n,
        area: 'Workout',
        s: lbPl(w.items.length, 'exercise'),
        act: 'lbOpen',
        data: `data-id="w:${esc(w.id)}"`,
      });
  for (const t of TEMPLATES)
    if (has(t.n) || has(t.about))
      out.push({ n: t.n, area: 'Starter', s: t.about, act: 'lbOpen', data: `data-id="t:${t.id}"` });
  for (const r of lbRehabs())
    if (has(r.n))
      out.push({
        n: r.n,
        area: 'Rehab',
        s: lbPl(r.phases.length, 'phase'),
        act: 'lbOpen',
        data: `data-id="r:${esc(r.id)}"`,
      });
  for (const [id, x] of Object.entries(TR.cx || {}))
    if (has(x.n))
      out.push({ n: x.n, area: 'Your exercise', s: GROUPS[x.g] || '', act: 'cxEdit', data: `data-id="${esc(id)}"` });
  if (libOn() && LIB.items)
    for (const it of LIB.items)
      if (!isExVideo(it) && has(it.title))
        out.push({
          n: it.title,
          area: isFood(it) ? 'Nutrition' : 'Learning',
          s: (LIB_KINDS[it.kind] || ['', ''])[1],
          act: isFood(it) ? 'ktOpen' : isPkg(it) ? 'pkgOpen' : 'libEdit',
          data: `data-id="${esc(it.id)}"`,
        });
  return out.slice(0, 40);
}
I.lbQ = el => {
  LB.q = el.value;
  const at = el.selectionStart;
  render();
  const again = /** @type {HTMLInputElement} */ ($('#lbQ'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};
A.lbNew = () =>
  openSheet(
    `${sh('Add to your library')}<div class="sheet-b"><div class="grp">Training</div><div class="list">
    <button class="res" data-act="lbNewProg"><span class="n">A programme, written out</span><span class="s">Days side by side, exercises dragged in</span></button>
    <button class="res" data-act="pbOpen"><span class="n">A programme by body part</span><span class="s">Days, parts and kit: laid out at once</span></button>
    ${AI.sample ? `<button class="res" data-act="progAI"><span class="n">A programme with Ember AI</span><span class="s">Goal, days and kit; you change it before anyone sees it</span></button>` : ''}
    ${guided() ? `<button class="res" data-act="mvProgs"><span class="n">A programme from another app</span><span class="s">A PDF, photos of the pages, or pasted text</span></button>` : ''}
    <button class="res" data-act="lbNewWo"><span class="n">A workout</span><span class="s">One session to put on a client's day or into a programme</span></button>
    <button class="res" data-act="cxNew"><span class="n">An exercise of your own</span><span class="s">With a cue and your demonstration</span></button></div>
    ${libOn() ? `<div class="grp">Nutrition</div><div class="list"><button class="res" data-act="ktNew" data-kind="recipe"><span class="n">A recipe</span></button><button class="res" data-act="ktNew" data-kind="menu" data-days="7"><span class="n">A week's menu</span></button></div><div class="grp">Learning</div><div class="list"><button class="res" data-act="pkgNew"><span class="n">A package</span><span class="s">Lessons, habits and forms laid out by day</span></button><button class="res" data-act="libNew"><span class="n">A guide, link, checklist or file</span></button></div>` : ''}</div>`,
    true,
  );
A.lbLearn = ({ k }) => {
  LB.learn = k === 'vault' ? 'vault' : 'pkgs';
  closeAll();
  A.tab({ tab: 'learn' });
};
A.lbKind = ({ k }) => {
  LB.k = k;
  LB.sel = '';
  LB.open = '';
  LB.ed = null;
  if (S.tab !== 'ltrain') A.tab({ tab: 'ltrain' });
  else render();
};

/* ================= Training ================= */
const LB_KINDS = [
  ['progs', 'Programmes'],
  ['wos', 'Workouts'],
  ['ex', 'Exercises'],
  ['rehab', 'Rehab'],
  ['starters', 'Starters from Ember'],
];
function lbTraining() {
  if (LB.ed) return lbBuilder();
  if (LB.open) return lbPage();
  const count = {
    progs: Object.keys(S.progs || {}).length,
    wos: lbWos().length,
    ex: guided() ? xbAll().length : Object.keys(TR.cx || {}).length,
    rehab: lbRehabs().length,
    starters: TEMPLATES.length,
  };
  const tabs = `<div class="lb-kinds" role="tablist">${LB_KINDS.map(([k, l]) => `<button role="tab" class="lb-k" data-act="lbKind" data-k="${k}" aria-selected="${LB.k === k}">${l}<span class="lb-n">${count[k]}</span></button>`).join('')}</div>`;
  const body =
    LB.k === 'wos'
      ? lbWoList()
      : LB.k === 'ex'
        ? lbExercises()
        : LB.k === 'rehab'
          ? lbRehabList()
          : LB.k === 'starters'
            ? lbStarters()
            : lbProgList();
  const progs = lbProgs();
  return `${lbAreas('train')}${lbHead(
    'Training',
    lbPl(progs.length, 'programme') + (progs.some(r => r.on) ? ', ' + progs.filter(r => r.on).length + ' in use' : ''),
    `${LB.k === 'ex' ? '' : `<input class="inp lb-q" id="lbTq" type="search" placeholder="Search ${LB.k === 'wos' ? 'workouts' : LB.k === 'rehab' ? 'rehab plans' : LB.k === 'starters' ? 'starters' : 'programmes'}" value="${esc(LB.q)}" data-on="lbTq" autocomplete="off" aria-label="Search">`}<button class="btn sm ember" data-act="lbNew">${ic('plus')} New</button>`,
  )}${tabs}<div id="lbBody">${body}</div>`;
}
I.lbTq = el => {
  LB.q = el.value;
  LB.sel = '';
  const at = el.selectionStart;
  render();
  const again = /** @type {HTMLInputElement} */ ($('#lbTq'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};

/* ---------- programmes: a table and a preview on a computer, cards on a phone ---------- */
const LB_COLS = [
  ['n', 'Programme'],
  ['days', 'Days'],
  ['weeks', 'Weeks'],
  ['sets', 'Sets a week'],
  ['on', 'Clients'],
  ['ed', 'Changed'],
];
function lbProgList() {
  const all = lbProgs(),
    rows = libRows(all, { q: LB.q, tag: LB.tag, use: LB.use }, { k: LB.s, up: LB.up }),
    tags = libTags(all);
  if (!all.length)
    return `<section class="card stack lb-empty"><h2>Your programmes live here</h2><p class="small muted">Write one with the days side by side, lay one out by body part in a minute, or start from one of Ember's.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="lbNewProg" style="width:auto">${ic('edit')} Write a programme</button><button class="btn sm ghost" data-act="pbOpen" style="width:auto">${ic('bolt')} By body part</button><button class="btn sm ghost" data-act="lbKind" data-k="starters" style="width:auto">${ic('book')} Ember's starters</button></div></section>`;
  const filters = `<div class="lb-filters">${
    tags.length
      ? `<div class="chips">${[['', 'Every tag']]
          .concat(tags.map(t => [t, t]))
          .map(
            ([v, l]) =>
              `<button class="chip-b" data-act="lbTag" data-t="${esc(v)}" aria-pressed="${LB.tag === v}">${esc(l)}</button>`,
          )
          .join('')}</div>`
      : ''
  }${segHtml(
    'lbUse',
    [
      ['', 'All'],
      ['on', 'In use'],
      ['off', 'Not in use'],
    ],
    LB.use,
  )}</div>`;
  if (!coDesk())
    return `${filters}<div class="lb-grid">${rows.map(r => lbProgCard(r)).join('') || `<p class="empty">Nothing matches that.</p>`}</div>`;
  const th = ([k, l]) =>
    `<th aria-sort="${LB.s === k ? (LB.up ? 'ascending' : 'descending') : 'none'}" class="${k === 'n' ? '' : 'num'}"><button class="th-b" data-act="lbSort" data-k="${k}">${l}${LB.s === k ? `<span aria-hidden="true">${LB.up ? ' ↑' : ' ↓'}</span>` : ''}</button></th>`;
  const sel = rows.find(r => r.id === LB.sel) ? LB.sel : '';
  return `${filters}<div class="lb-split ${sel ? 'has-pv' : ''}"><section class="card ctab-w"><table class="ctab lb-tab"><thead><tr>${LB_COLS.map(th).join('')}</tr></thead><tbody id="lbRows">${
    rows
      .map(
        r =>
          `<tr data-act="lbSel" data-id="${esc(r.id)}" tabindex="0" ${r.id === sel ? 'aria-selected="true"' : ''}><td><b class="ell" style="display:block">${esc(r.n)}</b><span class="small muted ell" style="display:block">${esc(r.about || r.tags.join(', ') || lbPl(r.ex, 'exercise'))}</span></td><td class="num tn">${r.days}</td><td class="num tn">${r.weeks || '<span class="muted">Ongoing</span>'}</td><td class="num tn">${r.sets}</td><td class="num tn">${r.on || '<span class="muted">0</span>'}</td><td class="num small muted">${lbChanged(r.ed) || ''}</td></tr>`,
      )
      .join('') || `<tr><td colspan="6"><p class="empty">Nothing matches that.</p></td></tr>`
  }</tbody></table></section>${sel ? lbPreview(S.progs[sel]) : `<aside class="card lb-pv lb-pv0"><p class="small muted">Pick a programme to see its week here.</p></aside>`}</div>`;
}
const lbProgCard = r =>
  `<button class="card lb-pc" data-act="lbOpen" data-id="p:${esc(r.id)}"><b>${esc(r.n)}</b><span class="small muted">${[lbPl(r.days, 'day') + ' a week', r.weeks ? r.weeks + ' weeks' : '', r.sets + ' sets a week'].filter(Boolean).join(' · ')}</span>${r.tags.length ? `<span class="row" style="gap:4px;flex-wrap:wrap">${r.tags.map(t => `<span class="pill tag">${esc(t)}</span>`).join('')}</span>` : ''}<span class="small ${r.on ? '' : 'muted'}">${r.on ? lbPl(r.on, 'client') + ' on it' : 'Not given to anyone yet'}</span></button>`;
function lbPreview(p) {
  if (!p) return '';
  const r = progRow(p, 0),
    on = lbOnProg(p.id);
  return `<aside class="card lb-pv" id="lbPv"><div class="between"><h2 class="ell">${esc(p.n)}</h2><button class="icon-btn" data-act="lbSel" data-id="" aria-label="Close the preview">${ic('x')}</button></div>
    <p class="small muted">${[lbPl(r.days, 'day') + ' a week', r.weeks ? r.weeks + ' weeks' : 'Ongoing', r.sets + ' sets a week'].join(' · ')}</p>
    ${r.tags.length ? `<div class="row" style="gap:4px;flex-wrap:wrap">${r.tags.map(t => `<span class="pill tag">${esc(t)}</span>`).join('')}</div>` : ''}
    <div class="lb-mini">${p.days
      .map(
        d =>
          `<div><b class="small">${esc(d.n)}</b><span class="tiny muted">${d.items
            .slice(0, 6)
            .map(it => esc(exn(it)))
            .join(', ')}${d.items.length > 6 ? ' and ' + (d.items.length - 6) + ' more' : ''}</span></div>`,
      )
      .join('')}</div>
    <div><b class="small">${on.length ? lbPl(on.length, 'client') + ' on it' : 'Nobody on it yet'}</b>${
      on.length
        ? `<div class="small muted">${on
            .slice(0, 5)
            .map(c => esc(c.name))
            .join(', ')}${on.length > 5 ? ' and ' + (on.length - 5) + ' more' : ''}</div>`
        : ''
    }</div>
    ${p.ed ? `<p class="tiny muted">Changed ${lbChanged(p.ed)}</p>` : ''}
    <div class="stack" style="gap:8px"><button class="btn sm ghost" data-act="lbOpen" data-id="p:${esc(p.id)}">Open</button><button class="btn sm ghost" data-act="lbEdit" data-id="${esc(p.id)}">${ic('edit')} Edit</button><button class="btn sm ember" data-act="lbGive" data-what="prog" data-id="${esc(p.id)}">${ic('users')} Give to clients</button></div></aside>`;
}
A.lbSel = ({ id }) => {
  LB.sel = LB.sel === id ? '' : id;
  render();
};
A.lbSort = ({ k }) => {
  if (LB.s === k) LB.up = !LB.up;
  else {
    LB.s = k;
    LB.up = false;
  }
  render();
};
A.lbTag = ({ t }) => {
  LB.tag = t;
  render();
};
SEG.lbUse = v => {
  LB.use = v;
  render();
};
/* Enter or space on a focused row picks it, as a click would */
document.addEventListener('keydown', e => {
  const el = /** @type {HTMLElement} */ (e.target);
  if ((e.key === 'Enter' || e.key === ' ') && el && el.matches && el.matches('tr[data-act="lbSel"]')) {
    e.preventDefault();
    if (e.key === 'Enter' && LB.sel === el.dataset.id) A.lbOpen({ id: 'p:' + el.dataset.id });
    else A.lbSel({ id: el.dataset.id });
  }
});
document.addEventListener('dblclick', e => {
  const el = e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('tr[data-act="lbSel"]')) : null;
  if (el && el.dataset.id) A.lbOpen({ id: 'p:' + el.dataset.id });
});

/* ---------- a programme, a starter, a workout or a rehab plan, on a page of its own ---------- */
A.lbOpen = ({ id }) => {
  closeAll();
  LB.open = id;
  LB.wk = 0;
  LB.ed = null;
  if (S.tab !== 'ltrain') A.tab({ tab: 'ltrain' });
  else {
    render();
    $('#main').scrollTop = 0;
  }
};
A.lbBack = () => {
  LB.open = '';
  LB.ed = null;
  render();
};
/* what a page shows, whatever it is: a name, days (or phases) of exercises, and what can be done with it */
function lbSrc(open) {
  const k = open.slice(0, 1),
    id = open.slice(2);
  if (k === 'p' && S.progs[id]) {
    const p = S.progs[id];
    return {
      k,
      id,
      n: p.n,
      about: p.about || '',
      days: p.days,
      weeks: p.weeks || 0,
      rule: p.rule,
      tags: p.tags || [],
      ed: p.ed,
      own: true,
    };
  }
  if (k === 't') {
    const t = TEMPLATES.find(x => x.id === id);
    return t && { k, id, n: t.n, about: t.about, days: t.days, weeks: t.weeks || 0, tags: [t.tag], own: false };
  }
  if (k === 'w') {
    const w = lbWos().find(x => x.id === id);
    return (
      w && { k, id, n: w.n, about: w.about || '', days: [{ n: w.n, focus: '', items: w.items }], ed: w.ed, own: true }
    );
  }
  if (k === 'r') {
    const r = lbRehabs().find(x => x.id === id);
    return (
      r && {
        k,
        id,
        n: r.n,
        about: r.intro || '',
        days: r.phases.map(ph => ({ n: ph.n, focus: ph.goal || '', items: ph.items })),
        own: !!r.custom,
        rehab: true,
      }
    );
  }
  return null;
}
function lbPage() {
  const s = lbSrc(LB.open);
  if (!s) {
    LB.open = '';
    return lbTraining();
  }
  const r = progCounts(s),
    on = s.k === 'p' ? lbOnProg(s.id) : s.k === 'r' ? lbOnRehab(s) : [],
    back = s.k === 't' ? 'Starters from Ember' : s.k === 'w' ? 'Workouts' : s.k === 'r' ? 'Rehab' : 'Programmes',
    what = s.k === 'r' ? 'rehab' : 'prog';
  const acts = [
    s.k === 'p'
      ? `<button class="btn sm ghost" data-act="lbEdit" data-id="${esc(s.id)}">${ic('edit')} Edit</button>`
      : '',
    s.k === 'w'
      ? `<button class="btn sm ghost" data-act="lbEditWo" data-id="${esc(s.id)}">${ic('edit')} Edit</button>`
      : '',
    s.k === 't'
      ? `<button class="btn sm ghost" data-act="lbCopy" data-id="${s.id}">${ic('copy')} Copy to mine</button>`
      : '',
    s.k === 'p'
      ? `<button class="btn sm ghost" data-act="lbDup" data-id="${esc(s.id)}">${ic('copy')} Duplicate</button>`
      : '',
    s.k !== 'w'
      ? `<button class="btn sm ember" data-act="lbGive" data-what="${what}" data-id="${esc(s.id)}">${ic('users')} Give to clients</button>`
      : '',
  ].join('');
  const kinds = s.k === 'p' || s.k === 't' ? weekKinds(s.weeks, s.rule) : [];
  const wk = Math.min(LB.wk, Math.max(0, kinds.length - 1));
  const weeks = kinds.length
    ? `<div class="lb-weeks" role="tablist" aria-label="Weeks">${kinds.map((k, i) => `<button role="tab" class="lb-wk ${k}" data-act="lbWk" data-i="${i}" aria-selected="${i === wk}">Week ${i + 1}${k === 'light' ? '<small>Lighter</small>' : ''}</button>`).join('')}${s.weeks ? '' : '<span class="tiny muted">Ongoing: the same week again</span>'}</div><p class="small muted" id="lbWkNote">${kinds[wk] === 'light' ? 'A lighter week: about 60% of the usual weight, the same exercises.' : s.rule ? 'Week ' + (wk + 1) + ': ' + esc(ruleWords(s.rule)) + '.' : 'The same exercises each week. Set how it moves on from week to week when you edit it.'}</p>`
    : '';
  const clients =
    s.k === 'w'
      ? `<aside class="card lb-side stack"><h2>Use it</h2><p class="small muted">Put it on a client's day from their Calendar, or drop it into a programme from the builder.</p><button class="btn sm ghost" data-act="lbDelWo" data-id="${esc(s.id)}" id="lbDelWo">${ic('trash')} Delete</button></aside>`
      : `<aside class="card lb-side stack"><h2>${on.length ? lbPl(on.length, 'client') + ' on it' : 'Nobody on it yet'}</h2>${
          on.length
            ? `<div class="lb-who">${on
                .map(c => {
                  const a = adher(c.st);
                  return `<button class="entry" data-act="coClient" data-id="${c.id}"><span class="n">${esc(c.name)}</span><span class="k small tn">${a != null ? a + '%' : ''}</span><span class="s">${c.st.progWk ? 'Week ' + c.st.progWk + (c.st.progWeeks ? ' of ' + c.st.progWeeks : '') : s.k === 'r' ? 'Phase ' + (c.st.rehabPh || 1) : ''}${a != null ? ' · sessions done' : ''}</span></button>`;
                })
                .join('')}</div>`
            : `<p class="small muted">${s.k === 't' ? 'Copy it to your library to change it, or give it as it is.' : 'Give it to one client or several at once.'}</p>`
        }${s.k === 'p' ? `<button class="link" data-act="lbDel" data-id="${esc(s.id)}" id="lbDel" style="align-self:flex-start;color:var(--muted)">Delete this programme</button>` : ''}</aside>`;
  return `${lbAreas('train')}<button class="link lb-back" data-act="lbBack">${ic('chev-l')} ${back}</button>
    ${lbHead(esc(s.n), [s.rehab ? lbPl(s.days.length, 'phase') : s.k === 'w' ? 'Workout' : lbPl(r.days, 'day') + ' a week', s.weeks ? s.weeks + ' weeks' : '', lbPl(r.ex, 'exercise'), r.sets + ' sets' + (s.k === 'p' || s.k === 't' ? ' a week' : '')].filter(Boolean).join(' · '), acts)}
    ${s.about ? `<p class="lb-about">${esc(s.about)}</p>` : ''}${s.k === 'p' || s.k === 't' ? ruleLine(s) : ''}${s.tags && s.tags.length ? `<div class="row" style="gap:4px;flex-wrap:wrap">${s.tags.map(t => `<span class="pill tag">${esc(t)}</span>`).join('')}</div>` : ''}
    ${s.rehab ? `<p class="tiny muted">General guidance for a common problem, not a diagnosis. Anyone with pain that is getting worse should see a physio or doctor.</p>` : ''}
    ${weeks}
    <div class="lb-page"><div class="lb-days">${s.days.map((d, i) => lbDayCard(d, i, s, kinds[wk] === 'light')).join('')}</div>${clients}</div>`;
}
function lbDayCard(d, i, s, light) {
  const sets = (d.items || []).reduce((a, it) => a + (Number(it.sets) || 0), 0),
    gs = ssGroups(d.items || []),
    inGroup = j => gs.some(g => j >= g.from && j <= g.to);
  return `<section class="card lb-day"><div class="lb-dh"><b>${esc(d.n)}</b><span class="tiny muted">${[d.focus || d.goal || '', lbPl(sets, 'set')].filter(Boolean).join(' · ')}</span></div>
    ${
      (d.items || [])
        .map((it, j) => {
          const extra = [
            it.rest ? 'rest ' + (it.rest >= 120 && it.rest % 60 === 0 ? it.rest / 60 + ' min' : it.rest + ' s') : '',
            it.pct ? (light ? Math.round(it.pct * 0.6) : it.pct) + '% of best' : '',
            it.tempo ? 'tempo ' + it.tempo : '',
            it.effort || '',
          ].filter(Boolean);
          return `<div class="lb-ex ${inGroup(j) ? 'ss' : ''}"><div class="between"><span class="lb-en">${ssTag(d.items, j)}${esc(exn(it))}</span><b class="small tn">${esc(it.sets + ' × ' + it.reps)}</b></div>${extra.length ? `<span class="tiny muted">${esc(extra.join(' · '))}</span>` : ''}${it.alt && it.alt.length ? `<span class="tiny muted">Or ${esc(it.alt.join(', '))}</span>` : ''}${it.note ? `<span class="tiny">${esc(it.note)}</span>` : ''}</div>`;
        })
        .join('') || `<p class="small muted">No exercises.</p>`
    }${ssNote(d.items || [])}</section>`;
}
A.lbWk = ({ i }) => {
  LB.wk = +i;
  render();
};
A.lbCopy = ({ id }) => {
  const t = TEMPLATES.find(x => x.id === id);
  if (!t) return;
  const p = clone({ id: newId(), n: t.n, about: t.about, weeks: t.weeks, days: t.days, src: 'tpl', tags: [t.tag] });
  saveProg(p);
  saveTR();
  toast('Copied to your programmes. Change it as you like.', 'good');
  A.lbOpen({ id: 'p:' + p.id });
};
A.lbDup = ({ id }) => {
  const p0 = S.progs[id];
  if (!p0) return;
  const p = { ...clone(p0), id: newId(), n: p0.n + ' (copy)' };
  delete p.src;
  saveProg(p);
  saveTR();
  toast('Duplicated. The copy is yours to change; nobody is on it yet.', 'good');
  A.lbOpen({ id: 'p:' + p.id });
};
A.lbDel = ({ id }, el) => {
  if (!S.progs[id]) return;
  const on = lbOnProg(id).length;
  if (el.dataset.sure !== '1') {
    el.dataset.sure = '1';
    el.textContent = on ? `Delete it? ${lbPl(on, 'client')} keep their copy. Tap again` : 'Tap again to delete it';
    return;
  }
  delete S.progs[id];
  Store.del('programs', id);
  if (P.prog && P.prog.id === id) {
    P.prog = null;
    saveProfile();
  }
  LB.open = '';
  LB.sel = '';
  render();
  toast('Programme deleted.');
};

/* ---------- give to clients: one or several at once ---------- */
let LBG = null;
A.lbGive = ({ what, id }) => {
  const cs = lbClients();
  if (!cs.length) return toast('Add a client first, then give it to them.');
  LBG = { what, id, sel: new Set(), tag: '' };
  openSheet(
    `${sh('Give to clients')}<div class="sheet-b" id="lbGiveB"></div><div class="sheet-f"><button class="btn" data-act="lbGiveGo" id="lbGiveGo">Give it</button></div>`,
    true,
  );
  lbGiveDraw();
};
function lbGiveDraw() {
  const b = $('#lbGiveB');
  if (!b || !LBG) return;
  const src =
      LBG.what === 'rehab'
        ? lbRehabs().find(r => r.id === LBG.id)
        : S.progs[LBG.id] || TEMPLATES.find(t => t.id === LBG.id),
    tags = coAllTags(),
    cs = lbClients().filter(c => !LBG.tag || coTagsOf(c).includes(LBG.tag));
  b.innerHTML = `<p class="small"><b>${esc(src ? src.n : '')}</b></p><p class="small muted">${LBG.what === 'rehab' ? 'It replaces the rehab plan each one has now.' : 'It replaces the programme each one is on now. A client with their own account is offered it, and it starts when they accept.'}</p>
    ${
      tags.length
        ? `<div class="chips">${[['', 'Everyone']]
            .concat(tags.map(t => [t, t]))
            .map(
              ([v, l]) =>
                `<button class="chip-b" data-act="lbGiveTag" data-t="${esc(v)}" aria-pressed="${LBG.tag === v}">${esc(l)}</button>`,
            )
            .join('')}</div>`
        : ''
    }
    <div class="between"><span class="small muted">${LBG.sel.size ? LBG.sel.size + ' chosen' : 'Choose who'}</span><button class="link" data-act="lbGiveAll">${cs.length && cs.every(c => LBG.sel.has(c.id)) ? 'Choose none' : 'Choose all ' + cs.length}</button></div>
    <div class="list">${cs.map(c => `<button class="chk lb-gc" data-act="lbGiveOne" data-id="${c.id}" aria-pressed="${LBG.sel.has(c.id)}"><span class="tb"></span><span class="grow"><b>${esc(c.name)}</b> ${kindPill(c)}<span class="small muted" style="display:block">${esc(LBG.what === 'rehab' ? c.st.rehabN || 'No rehab plan' : c.st.progN || 'No programme yet')}</span></span></button>`).join('')}</div>`;
  const go = $('#lbGiveGo');
  if (go) go.textContent = LBG.sel.size ? 'Give it to ' + lbPl(LBG.sel.size, 'client') : 'Give it';
}
A.lbGiveTag = ({ t }) => {
  LBG.tag = t;
  lbGiveDraw();
};
A.lbGiveOne = ({ id }) => {
  LBG.sel.has(id) ? LBG.sel.delete(id) : LBG.sel.add(id);
  lbGiveDraw();
};
A.lbGiveAll = () => {
  const cs = lbClients().filter(c => !LBG.tag || coTagsOf(c).includes(LBG.tag));
  if (cs.every(c => LBG.sel.has(c.id))) cs.forEach(c => LBG.sel.delete(c.id));
  else cs.forEach(c => LBG.sel.add(c.id));
  lbGiveDraw();
};
A.lbGiveGo = async () => {
  if (!LBG || !LBG.sel.size) return toast('Choose at least one client.');
  const { what, id } = LBG,
    ids = [...LBG.sel];
  closeAll();
  for (const cid of ids) await assignItem(cid, what, id);
  if (ids.length > 1) toast('Given to ' + lbPl(ids.length, 'client') + '.', 'good');
  render();
};

/* ---------- workouts: one session kept on its own ---------- */
function lbWoList() {
  const q = LB.q.trim().toLowerCase(),
    all = lbWos(),
    list = all
      .filter(w => !q || (w.n + ' ' + w.items.map(it => exn(it)).join(' ')).toLowerCase().includes(q))
      .sort((a, b) => (b.ed || 0) - (a.ed || 0));
  if (!all.length)
    return `<section class="card stack lb-empty"><h2>Workouts you use again and again</h2><p class="small muted">A warm-up, a finisher, a hotel-room session, a Hyrox simulation. Put one on a client's day from their Calendar, or drop it into any programme.</p><button class="btn sm ember" data-act="lbNewWo" style="align-self:flex-start;width:auto">${ic('plus')} Write a workout</button></section>`;
  return `<div class="lb-grid">${
    list
      .map(
        w =>
          `<button class="card lb-pc" data-act="lbOpen" data-id="w:${esc(w.id)}"><b>${esc(w.n)}</b><span class="small muted">${lbPl(w.items.length, 'exercise')} · ${lbPl(
            w.items.reduce((a, it) => a + (Number(it.sets) || 0), 0),
            'set',
          )}</span><span class="tiny muted">${w.items
            .slice(0, 5)
            .map(it => esc(exn(it)))
            .join(
              ', ',
            )}${w.items.length > 5 ? ' and more' : ''}</span>${w.ed ? `<span class="tiny muted">Changed ${lbChanged(w.ed)}</span>` : ''}</button>`,
      )
      .join('') || `<p class="empty">Nothing matches that.</p>`
  }</div>`;
}
A.lbDelWo = ({ id }, el) => {
  if (el.dataset.sure !== '1') {
    el.dataset.sure = '1';
    el.textContent = 'Tap again to delete it';
    return;
  }
  CO.blocks = lbWos().filter(b => b.id !== id);
  saveCO();
  LB.open = '';
  LB.k = 'wos';
  render();
  toast('Workout deleted.');
};

/* ---------- rehab plans and Ember's starters ---------- */
function lbRehabList() {
  const q = LB.q.trim().toLowerCase(),
    list = lbRehabs().filter(r => !q || (r.n + ' ' + (r.intro || '')).toLowerCase().includes(q));
  return `<p class="tiny muted">General guidance for common problems, not a diagnosis. Anyone with pain that is getting worse should see a physio or doctor.</p><div class="lb-grid">${
    list
      .map(r => {
        const on = lbOnRehab(r).length;
        return `<button class="card lb-pc" data-act="lbOpen" data-id="r:${esc(r.id)}"><b>${esc(r.n)}</b><span class="small muted">${lbPl(r.phases.length, 'phase')}${r.custom ? ' · yours' : ''}</span><span class="tiny muted">${esc(r.intro || '')}</span><span class="small ${on ? '' : 'muted'}">${on ? lbPl(on, 'client') + ' on it' : ''}</span></button>`;
      })
      .join('') || `<p class="empty">Nothing matches that.</p>`
  }</div>`;
}
function lbStarters() {
  const q = LB.q.trim().toLowerCase(),
    list = TEMPLATES.filter(t => !q || (t.n + ' ' + t.about + ' ' + t.tag).toLowerCase().includes(q));
  return `<p class="small muted">Ready-made by Ember. Copy one to your library to make it yours, or give it as it is.</p><div class="lb-grid">${list.map(t => `<div class="card lb-pc lb-st"><button class="lb-stb" data-act="lbOpen" data-id="t:${t.id}"><b>${esc(t.n)}</b><span class="row" style="gap:4px"><span class="pill">${esc(t.tag)}</span><span class="small muted">${lbPl(t.days.length, 'day')} a week · ${t.weeks} weeks</span></span><span class="tiny muted">${esc(t.about)}</span></button><button class="link" data-act="lbCopy" data-id="${t.id}" style="align-self:flex-start">Copy to mine</button></div>`).join('') || `<p class="empty">Nothing matches that.</p>`}</div>`;
}

/* ---------- exercises: the library as a page ---------- */
function lbExercises() {
  return `<div id="lbEx">${xlHtml(true)}</div>`;
}

/* ================= the builder: a programme or a workout, on a page =================
   The days side by side on a computer (stacked on a phone); each exercise a row whose sets, reps and rest are
   typed straight in; the exercise library beside it to drag from, or to add to the day last touched. The rest of
   what an exercise can carry (tempo, effort, a share of their best, swaps, a note, a demo) is in its own sheet,
   the same one as before (A.peItem), because the builder edits the same PE. */
A.lbNewProg = () => {
  closeAll();
  lbEditStart({
    kind: 'prog',
    p: { id: '', n: '', about: '', tags: [], days: [{ n: 'Day 1', focus: '', items: [] }] },
  });
};
A.lbEdit = ({ id }) => {
  const p = S.progs[id];
  if (!p) return;
  closeAll();
  lbEditStart({ kind: 'prog', p: clone(p) });
};
A.lbNewWo = () => {
  closeAll();
  lbEditStart({ kind: 'wo', p: { id: '', n: '', about: '', days: [{ n: 'Workout', focus: '', items: [] }] } });
};
A.lbEditWo = ({ id }) => {
  const w = lbWos().find(x => x.id === id);
  if (!w) return;
  closeAll();
  lbEditStart({
    kind: 'wo',
    p: { id: w.id, n: w.n, about: w.about || '', days: [{ n: w.n, focus: '', items: clone(w.items) }] },
  });
};
function lbEditStart(ed) {
  LB.ed = ed;
  LB.fd = 0;
  PE = { kind: 'prog', p: ed.p }; // the exercise sheet, the blocks and the progression card all work on PE
  if (S.tab !== 'ltrain') A.tab({ tab: 'ltrain' });
  else {
    render();
    $('#main').scrollTop = 0;
  }
}
/* the exercise sheet (A.peItem) and the blocks finish by drawing the editor: on the builder's page, draw it */
function lbAfterEdit() {
  if (LB.ed && $('#lbBuild')) render();
}
function lbBuilder() {
  const ed = LB.ed,
    p = ed.p,
    wo = ed.kind === 'wo',
    tags = new Set(PROG_GOALS.concat(libTags(lbProgs())));
  const head = `<div class="lb-bh"><button class="link" data-act="lbEdCancel">${ic('chev-l')} ${p.id ? 'Back without saving' : 'Cancel'}</button><div class="row" style="gap:8px"><span class="tiny muted">${wo ? '' : lbPl(progCounts(p).sets, 'set') + ' a week'}</span><button class="btn sm ember" data-act="lbEdSave" id="lbEdSave">Save ${wo ? 'workout' : 'programme'}</button></div></div>`;
  const meta = `<div class="lb-meta"><input class="inp lb-name" value="${esc(p.n)}" placeholder="${wo ? 'Name the workout' : 'Name the programme'}" data-on="lbEdName" aria-label="Name" autocomplete="off" maxlength="80">
    <input class="inp" value="${esc(p.about || '')}" placeholder="What it is for, in a line (optional)" data-on="lbEdAbout" aria-label="What it is for" autocomplete="off" maxlength="200">
    ${wo ? '' : `<div class="row lb-mrow"><label class="f lb-weeksin">Weeks<input class="inp" inputmode="numeric" value="${p.weeks || ''}" placeholder="Ongoing" data-on="lbEdWeeks" aria-label="How many weeks"></label><div class="chips lb-tags">${[...tags].map(t => `<button class="chip-b" data-act="lbEdTag" data-t="${esc(t)}" aria-pressed="${(p.tags || []).includes(t)}">${esc(t)}</button>`).join('')}</div></div>`}</div>`;
  const days = p.days
    .map((d, i) => {
      const gs = ssGroups(d.items),
        inGroup = j => gs.some(g => j >= g.from && j <= g.to);
      return `<section class="card lb-bday ${LB.fd === i ? 'on' : ''}" data-lbz="${i}" data-act="lbFocus" data-i="${i}">
      ${wo ? '' : `<div class="lb-bdh"><input class="inp lb-dn" value="${esc(d.n)}" data-on="lbEdDay" data-i="${i}" aria-label="Name of day ${i + 1}" autocomplete="off"><button class="icon-btn" data-act="lbDayMenu" data-i="${i}" aria-label="More for this day">${ic('more', 'fill')}</button></div><input class="inp lb-df" value="${esc(d.focus || '')}" placeholder="Focus, optional" data-on="lbEdFocus" data-i="${i}" aria-label="Focus of day ${i + 1}" autocomplete="off">`}
      <div class="lb-rows">${d.items.length ? `<div class="lb-row lb-rh" aria-hidden="true"><span></span><span>Exercise</span><span>Sets</span><span>Reps</span><span class="lb-rest">Rest, s</span><span></span></div>` : ''}${
        d.items
          .map(
            (it, j) => `<div class="lb-row ${inGroup(j) ? 'ss' : ''}" draggable="true" data-lbd="${i}:${j}">
          <span class="lb-grip" aria-hidden="true"></span>
          <button class="lb-rn" data-act="peItem" data-i="${i}" data-j="${j}" title="Tempo, effort, load, swaps, note">${ssTag(d.items, j)}<span class="ell">${esc(exn(it))}</span></button>
          <label class="lb-in"><input class="inp" inputmode="numeric" value="${it.sets}" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="sets" aria-label="Sets of ${esc(exn(it))}"></label>
          <label class="lb-in"><input class="inp" value="${esc(it.reps)}" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="reps" aria-label="Reps of ${esc(exn(it))}"></label>
          <label class="lb-in lb-rest"><input class="inp" inputmode="numeric" value="${it.rest || 0}" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="rest" aria-label="Rest after ${esc(exn(it))}, seconds"></label>
          <span class="lb-ra">${d.items[j + 1] ? `<button class="icon-btn lb-pair" data-act="lbPair" data-i="${i}" data-j="${j}" aria-pressed="${!!it.ss}" aria-label="${it.ss ? 'Undo the superset with the next' : 'Superset with the next'}" title="${it.ss ? 'Undo the superset' : 'Superset with the next'}">${ic('link')}</button>` : ''}<button class="icon-btn" data-act="lbRm" data-i="${i}" data-j="${j}" aria-label="Remove ${esc(exn(it))}">${ic('x')}</button></span></div>`,
          )
          .join('') || `<p class="lb-drop small muted">Drag exercises here, or add one.</p>`
      }</div>
      <button class="addline" data-act="lbAdd" data-i="${i}">${ic('plus')} Add an exercise</button>${peBlockLinks(d, i)}</section>`;
    })
    .join('');
  return `<div id="lbBuild">${lbAreas('train')}${head}${meta}
    <div class="lb-bwrap"><div class="lb-bdays">${days}${wo ? '' : `<button class="card lb-addday" data-act="lbAddDay">${ic('plus')} Add a day</button>`}</div>${lbPanel()}</div>
    ${wo ? '' : ruleCard(p)}
    <p class="tiny muted">${coDesk() ? 'Drag a row to move it, within a day or to another. ' : ''}Tap an exercise's name for tempo, effort, a share of their best, swaps, a note and your demo. The link button pairs it with the next as a superset.</p></div>`;
}
/* the exercise library, beside the days */
function lbPanel() {
  const q = LB.xq.trim().toLowerCase(),
    all = xlAll(),
    // with an account the panel searches as the exercise browser does: other names, muscles, kit, a corrected spelling
    list = (
      guided()
        ? exSearch(xbAll(), LB.xq, {
            g: LB.xg === 'mine' ? '' : LB.xg,
            only: LB.xg === 'mine' ? 'mine' : '',
            hide: xbHas('xh'),
            fav: xbHas('xf'),
          }).list
        : all.filter(
            e => (!LB.xg || (LB.xg === 'mine' ? e.mine : e.g === LB.xg)) && (!q || e.n.toLowerCase().includes(q)),
          )
    ).slice(0, 60),
    day = LB.ed.p.days[LB.fd];
  return `<aside class="card lb-panel"><b>Exercise library</b><input class="inp" id="lbXq" type="search" placeholder="Search ${all.length} exercises" value="${esc(LB.xq)}" data-on="lbXq" autocomplete="off" aria-label="Search exercises">
    <select class="inp" data-on="lbXg" aria-label="Body part"><option value="">Every body part</option>${Object.entries(
      GROUPS,
    )
      .map(([k, l]) => `<option value="${k}" ${LB.xg === k ? 'selected' : ''}>${l}</option>`)
      .join('')}<option value="mine" ${LB.xg === 'mine' ? 'selected' : ''}>Your own</option></select>
    <p class="tiny muted">${coDesk() ? 'Drag one onto a day, or press + to add it to ' : 'Press + to add it to '}<b>${esc(day ? day.n : '')}</b>.</p>
    <div class="lb-xl" id="lbXl">${list.map(e => `<div class="lb-x" draggable="true" data-lbx="${esc(e.id)}"><span class="grow"><span class="small ell" style="display:block">${esc(e.n)}</span><span class="tiny muted">${guided() ? esc(exLine(e)) : GROUPS[e.g] || ''}${e.mine ? ' · yours' : ''}</span></span><button class="icon-btn" data-act="lbAddX" data-id="${esc(e.id)}" aria-label="Add ${esc(e.n)}">${ic('plus')}</button></div>`).join('') || `<p class="small muted">Nothing matches. <button class="link" data-act="cxNew">Add it as your own</button></p>`}</div></aside>`;
}
const lbNewItem = id => ({
  ex: id,
  sets: 3,
  reps: exg(id) === 'mobility' ? '30s' : isLift(id) ? '8-12' : '10',
  rest: isLift(id) ? 90 : 30,
});
I.lbEdName = el => (LB.ed.p.n = el.value);
I.lbEdAbout = el => (LB.ed.p.about = el.value);
I.lbEdWeeks = el => {
  const n = r0(num(el.value));
  LB.ed.p.weeks = n > 0 ? clamp(n, 1, 52) : 0;
};
I.lbEdDay = el => (LB.ed.p.days[+el.dataset.i].n = el.value);
I.lbEdFocus = el => (LB.ed.p.days[+el.dataset.i].focus = el.value);
I.lbEdIt = el => {
  const it = LB.ed.p.days[+el.dataset.i].items[+el.dataset.j],
    f = el.dataset.f,
    v = el.value.trim();
  if (!it) return;
  if (f === 'sets') it.sets = clamp(r0(num(v, it.sets)), 1, 12);
  else if (f === 'rest') it.rest = clamp(r0(num(v)), 0, 900);
  else if (v) it.reps = v.slice(0, 16);
};
I.lbXq = el => {
  LB.xq = el.value;
  const x = $('.lb-panel');
  if (x) x.outerHTML = lbPanel();
  const again = /** @type {HTMLInputElement} */ ($('#lbXq'));
  if (again) {
    again.focus();
    again.setSelectionRange(LB.xq.length, LB.xq.length);
  }
};
I.lbXg = el => {
  LB.xg = el.value;
  const x = $('.lb-panel');
  if (x) x.outerHTML = lbPanel();
};
A.lbFocus = ({ i }, el, e) => {
  // a tap on a day (not on one of its buttons or fields) makes it the one the library adds to
  if (
    e &&
    e.target instanceof Element &&
    e.target.closest('button, input, select, label') &&
    e.target.closest('[data-act]') !== el
  )
    return;
  if (LB.fd === +i) return;
  LB.fd = +i;
  $$('.lb-bday').forEach(x => x.classList.toggle('on', x.dataset.lbz === String(i)));
  const x = $('.lb-panel');
  if (x) x.outerHTML = lbPanel();
};
A.lbAdd = ({ i }) => {
  LB.fd = +i;
  openPicker(id => {
    LB.ed.p.days[+i].items.push(lbNewItem(id));
    render();
  });
};
A.lbAddX = ({ id }) => {
  const d = LB.ed.p.days[LB.fd] || LB.ed.p.days[0];
  d.items.push(lbNewItem(id));
  render();
  toast(exn(id) + ' added to ' + d.n + '.');
};
A.lbRm = ({ i, j }) => {
  const d = LB.ed.p.days[+i],
    [it] = d.items.splice(+j, 1);
  if (d.items[+j - 1] && !d.items[+j]) delete d.items[+j - 1].ss; // nothing left to pair with
  render();
  toast(exn(it) + ' removed.', '', { label: 'Undo', act: 'lbUndoRm' });
  LBRM = { i: +i, j: +j, it };
};
let LBRM = null;
A.lbUndoRm = () => {
  if (!LBRM || !LB.ed) return;
  LB.ed.p.days[LBRM.i].items.splice(LBRM.j, 0, LBRM.it);
  LBRM = null;
  render();
};
A.lbPair = ({ i, j }) => {
  const it = LB.ed.p.days[+i].items[+j];
  if (it.ss) delete it.ss;
  else it.ss = 1;
  render();
};
A.lbAddDay = () => {
  const ds = LB.ed.p.days;
  ds.push({ n: 'Day ' + (ds.length + 1), focus: '', items: [] });
  LB.fd = ds.length - 1;
  render();
};
A.lbDayMenu = ({ i }) => {
  const ds = LB.ed.p.days;
  openSheet(
    `${sh(esc(ds[+i].n))}<div class="sheet-b"><div class="list"><button class="res" data-act="lbDayCopy" data-i="${i}"><span class="n">Copy this day</span><span class="s">A new day with the same exercises, after the last</span></button>${+i > 0 ? `<button class="res" data-act="lbDayMove" data-i="${i}" data-by="-1"><span class="n">Move it earlier</span></button>` : ''}${+i < ds.length - 1 ? `<button class="res" data-act="lbDayMove" data-i="${i}" data-by="1"><span class="n">Move it later</span></button>` : ''}${ds.length > 1 ? `<button class="res" data-act="lbDayDel" data-i="${i}"><span class="n" style="color:var(--bad)">Remove this day</span></button>` : ''}</div></div>`,
  );
};
A.lbDayCopy = ({ i }) => {
  const ds = LB.ed.p.days,
    d = clone(ds[+i]);
  d.n = d.n + ' (copy)';
  ds.push(d);
  LB.fd = ds.length - 1;
  closeSheet();
  render();
};
A.lbDayMove = ({ i, by }) => {
  const ds = LB.ed.p.days,
    a = +i,
    b = a + +by;
  [ds[a], ds[b]] = [ds[b], ds[a]];
  LB.fd = b;
  closeSheet();
  render();
};
A.lbDayDel = ({ i }) => {
  LB.ed.p.days.splice(+i, 1);
  LB.fd = 0;
  closeSheet();
  render();
};
A.lbEdTag = ({ t }) => {
  const p = LB.ed.p,
    tags = new Set(p.tags || []);
  tags.has(t) ? tags.delete(t) : tags.add(t);
  p.tags = [...tags];
  render();
};
A.lbEdCancel = () => {
  const ed = LB.ed;
  LB.ed = null;
  PE = null;
  LB.open = ed && ed.p.id ? (ed.kind === 'wo' ? 'w:' : 'p:') + ed.p.id : '';
  render();
};
A.lbEdSave = () => {
  const ed = LB.ed,
    p = ed.p;
  p.n = (p.n || '').trim();
  if (!p.n) {
    const n = $('.lb-name');
    if (n) n.focus();
    return toast('Give it a name.');
  }
  const days = p.days.filter(d => d.items.length);
  if (!days.length) return toast('Add at least one exercise.');
  if (ed.kind === 'wo') {
    const id = p.id || 'b' + newId(),
      w = { id, n: p.n.slice(0, 80), about: (p.about || '').trim(), items: days[0].items, ed: Date.now() };
    CO.blocks = lbWos()
      .filter(b => b.id !== id)
      .concat([w]);
    saveCO();
    LB.ed = null;
    PE = null;
    LB.open = 'w:' + id;
    render();
    return toast('Workout saved.', 'good');
  }
  p.days = days.map(d => ({ ...d, n: (d.n || '').trim() || 'Day' }));
  p.about = (p.about || '').trim();
  if (!p.id) p.id = newId();
  saveProg(p);
  saveTR();
  progChanged(p.id); // a coach's clients on this programme can be sent the change
  LB.ed = null;
  PE = null;
  LB.open = 'p:' + p.id;
  LB.sel = p.id;
  render();
  toast('Programme saved.', 'good');
};

/* dragging in the builder: a row to another place, or an exercise from the library onto a day */
let LBDRAG = '';
const lbDropDay = e =>
  LBDRAG && e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('[data-lbz]')) : null;
document.addEventListener('dragstart', e => {
  const el =
    e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('[data-lbd], [data-lbx]')) : null;
  if (!el || !LB.ed) return;
  LBDRAG = el.dataset.lbd ? 'r:' + el.dataset.lbd : 'x:' + el.dataset.lbx;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = el.dataset.lbd ? 'move' : 'copy';
    e.dataTransfer.setData('text/plain', LBDRAG);
  }
  el.classList.add('dragging');
});
document.addEventListener('dragover', e => {
  const z = lbDropDay(e);
  if (!z) return;
  e.preventDefault();
  $$('.lb-over').forEach(x => x !== z && x.classList.remove('lb-over'));
  z.classList.add('lb-over');
  const row = e.target instanceof Element ? e.target.closest('.lb-row') : null;
  $$('.lb-before').forEach(x => x !== row && x.classList.remove('lb-before'));
  if (row) row.classList.add('lb-before');
});
document.addEventListener('drop', e => {
  const z = lbDropDay(e);
  if (!z) return;
  e.preventDefault();
  const row = e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('.lb-row')) : null,
    td = +z.dataset.lbz,
    ds = LB.ed.p.days,
    at = row ? +row.dataset.lbd.split(':')[1] : ds[td].items.length,
    from = LBDRAG;
  LBDRAG = '';
  if (from.startsWith('x:')) ds[td].items.splice(at, 0, lbNewItem(from.slice(2)));
  else {
    const [fd, fi] = from.slice(2).split(':').map(Number);
    // moving down within a day: the gap it leaves moves the place by one
    LB.ed.p.days = moveItem(ds, fd, fi, td, fd === td && at > fi ? at - 1 : at);
    PE.p = LB.ed.p;
  }
  LB.fd = td;
  render();
});
document.addEventListener('dragend', () => {
  LBDRAG = '';
  $$('.lb-over, .lb-before, .dragging').forEach(x => x.classList.remove('lb-over', 'lb-before', 'dragging'));
});

/* ================= Nutrition and Learning: the areas' own pages, inside the Library ================= */
function lbFood() {
  return `${lbAreas('food')}<div class="lb-in-area">${ktPage()}</div>`;
}
function lbLearn() {
  if (S.tab === 'vault') LB.learn = 'vault';
  if (S.tab === 'pkgs') LB.learn = 'pkgs';
  if (!libOn())
    return `${lbAreas('learn')}${lbHead('Learning', '')}<p class="empty">Packages, lessons, guides and files are kept with your account and sent to clients who have their own. Sign in and invite a client, and this is where you build them.</p>`;
  return `${lbAreas('learn')}<div class="lb-kinds" role="tablist">${[
    ['pkgs', 'Packages'],
    ['vault', 'Vault'],
  ]
    .map(
      ([k, l]) =>
        `<button role="tab" class="lb-k" data-act="lbLearn" data-k="${k}" aria-selected="${LB.learn === k}">${l}</button>`,
    )
    .join('')}</div><div class="lb-in-area">${LB.learn === 'vault' ? libVaultPage() : pkgPage()}</div>`;
}

/* which Library page to draw for a tab */
function lbView(tab) {
  return tab === 'ltrain'
    ? lbTraining()
    : tab === 'recipes'
      ? lbFood()
      : ['learn', 'vault', 'pkgs'].includes(tab)
        ? lbLearn()
        : libHome();
}
/* going to Training from anywhere opens its list, not a page left open earlier */
{
  const toTab = A.tab;
  A.tab = (d, el, e) => {
    if (d.tab === 'ltrain' && el && S.tab === 'ltrain') {
      LB.open = '';
      LB.ed = null;
    }
    if (d.tab === 'library' && S.tab !== 'library') LB.q = '';
    return toTab(d, el, e);
  };
}
