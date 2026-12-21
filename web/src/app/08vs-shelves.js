/* ================= the Library as one page: shelves, one list, one search, one New, one Assign =================
   Owner's request, 5 December 2026 ("Library feels really poor, layout, structure, subgroups ... a complete
   rethink and rebuild here to make it waaaay easier"), to the approved plan "Plan: one Library, one list".

   Before this the Library was four layers deep (the side bar, three areas as tabs, a row of kinds, and sometimes
   another row inside that), and each layer looked different. Now it is one page:

   - a flat list of SHELVES named for what a coach makes (Programmes, Workouts, Exercises, Rehab plans, Recipes,
     Meal plans, Recipe books, Packages, Guides and files, and Habits and Forms, which keep their own pages).
     Training, Nutrition and Learning are only headings in that list. On a computer the list sits beside whatever
     shelf is open (lbFrame); on a phone the Library tab is that list, and a shelf opens from it.
   - it opens on Everything: the coach's own work, newest first, each row saying what it is.
   - one row for every kind of thing (lbRowsHtml): its name, what is in it, who has it, when it changed, Assign.
   - one search across every shelf, one New menu in the order of the shelves, and one word, Assign, for giving
     anything to a client (A.lbAssign), which hands over to the flow each kind already had.

   Nothing stored or sent changed: a shelf is one of the tabs the Library always had (ltrain, recipes, pkgs, vault)
   plus which kind it shows, and the builders, editors and pages inside are the ones in 08vn-library.js,
   08vd-recipes.js, 08vn-mealplans.js, 08vl-packages.js and 08vb-library.js. What is inside the Exercises shelf
   belongs to 08vk-training.js. */

/* ---------- the shelves ---------- */
const LB_SHELVES = [
  { s: 'progs', g: 'Training', l: 'Programmes' },
  { s: 'wos', g: 'Training', l: 'Workouts' },
  { s: 'ex', g: 'Training', l: 'Exercises' },
  { s: 'rehab', g: 'Training', l: 'Rehab plans' },
  { s: 'recipe', g: 'Nutrition', l: 'Recipes' },
  { s: 'menu', g: 'Nutrition', l: 'Meal plans' },
  { s: 'book', g: 'Nutrition', l: 'Recipe books' },
  { s: 'stacks', g: 'Nutrition', l: 'Supplement stacks', out: true },
  { s: 'pkgs', g: 'Learning', l: 'Phases' },
  { s: 'vault', g: 'Learning', l: 'Guides and files' },
  { s: 'habits', g: 'Also yours', l: 'Habits', out: true },
  { s: 'forms', g: 'Also yours', l: 'Forms', out: true },
];
const LBX = { q: '', f: '' }; // the one search, and Everything's chip: '', 'on', 'off', 'ember'
const lbItemsIn = () => (libOn() && LIB.items ? LIB.items.filter(it => !isExVideo(it)) : []);
/* what belongs on Guides and files: everything that is not a recipe, a book, a meal plan or a package, so a file
   uploaded from Recipes is here too */
const lbIsDoc = it => !isPkg(it) && !isExVideo(it) && !['recipe', 'book', 'menu'].includes(it.kind);
/* which shelves show: Habits and Forms only where those pages exist */
const lbShelves = () => LB_SHELVES.filter(x => (x.s === 'habits' ? guided() : x.s === 'forms' ? coachingOn() : true));
/* the shelf a tab is showing */
function lbShelfNow(tab = S.tab) {
  if (tab === 'ltrain') return LB.k === 'starters' ? 'progs' : LB.k;
  if (tab === 'recipes') return ['menu', 'book'].includes(KT.tab) ? KT.tab : 'recipe';
  if (tab === 'pkgs') return 'pkgs';
  if (tab === 'vault') return 'vault';
  if (tab === 'learn') return LB.learn === 'vault' ? 'vault' : 'pkgs';
  return '';
}
/* how many things are on a shelf; '' while the coach's items are still on their way */
function lbShelfCount(s) {
  const items = libOn() ? LIB.items : [],
    n = f => (items ? items.filter(f).length : '');
  return s === 'progs'
    ? Object.keys(S.progs || {}).length
    : s === 'wos'
      ? lbWos().length
      : s === 'ex'
        ? guided()
          ? xbAll().length
          : xlAll().length
        : s === 'rehab'
          ? lbRehabs().length
          : s === 'recipe' || s === 'menu' || s === 'book'
            ? n(it => it.kind === s)
            : s === 'pkgs'
              ? n(isPkg)
              : s === 'vault'
                ? n(lbIsDoc)
                : s === 'habits'
                  ? hlList().length
                  : s === 'stacks'
                    ? (CO.stacks || []).length
                    : s === 'forms'
                      ? (FORMS || []).filter(f => !f.arch).length
                      : '';
}
A.lbShelf = ({ s }) => {
  closeAll();
  LB.open = '';
  LB.ed = null;
  LB.q = '';
  LB.tag = '';
  LB.use = '';
  KT.open = '';
  KT.q = '';
  KT.tag = '';
  PKG.view = '';
  LIB.q = '';
  LIB.f = '';
  LBX.q = '';
  if (s === 'habits') {
    HBV = 'mine';
    return A.tab({ tab: 'hbs' });
  }
  if (s === 'forms') return A.cfForms();
  if (s === 'stacks') return A.skLib();
  if (['progs', 'wos', 'ex', 'rehab'].includes(s)) {
    LB.k = s;
    return A.tab({ tab: 'ltrain' });
  }
  if (['recipe', 'menu', 'book'].includes(s)) {
    KT.tab = s;
    return A.tab({ tab: 'recipes' });
  }
  if (s === 'pkgs' || s === 'vault') {
    LB.learn = s;
    return A.tab({ tab: s });
  }
  A.tab({ tab: 'library' });
};

/* ---------- the frame: the shelves beside the page on a computer ---------- */
function lbRail(cur) {
  let g = '';
  const row = x => {
    const n = lbShelfCount(x.s),
      head = x.g !== g ? `<div class="lbx-g">${(g = x.g)}</div>` : '';
    return `${head}<button class="lbx-s" data-act="lbShelf" data-s="${x.s}" ${cur === x.s ? 'aria-current="page"' : ''}><span>${x.l}</span><span class="lbx-n tn">${x.out ? (n || '') + ic('chev-r') : n}</span></button>`;
  };
  return `<nav class="lbx-rail" aria-label="Library shelves" id="lbRail" data-tour="lib.shelves"><button class="lbx-s" data-act="lbShelf" data-s="" ${cur ? '' : 'aria-current="page"'}><span>Everything</span><span class="lbx-n tn">${lbMine().length || ''}</span></button>${lbShelves().map(row).join('')}</nav>`;
}
/* a list has the shelves beside it; a page of one thing, or a builder, has the whole width */
function lbWant() {
  if (libOn() && LIB.items === null) libLoad();
  if (coachingOn() && !FORMS) formsLoad().then(() => isCoach() && lbIsTab(S.tab) && !sheets.length && render());
}
function lbFrame(tab, inner) {
  const page =
    tab === 'ltrain'
      ? !!(LB.ed || LB.open)
      : tab === 'recipes'
        ? !!KT.open
        : tab === 'pkgs'
          ? !!(PKG.view && pkgList().some(x => x.id === PKG.view))
          : false;
  if (!coDesk() || page) return inner;
  return `<div class="lbx"><div class="lbx-side">${lbRail(lbShelfNow(tab))}</div><div class="lbx-main">${inner}</div></div>`;
}

/* ---------- one row for every kind of thing ----------
   { key, kind, shelf, n, s, who, ed, tags, find, ember }. key says what it is and which: 'p:' a programme, 't:' one of
   Ember's starters, 'w:' a workout, 'r:' a rehab plan, 'x:' an exercise of the coach's own, 'i:' an item kept with
   their account (a recipe, a book, a meal plan, a package, a guide, a link, a checklist, a file, a video), 'h:' a
   saved habit, 'f:' a form. who is { n, all } or null where a thing is not assigned (a workout, an exercise). */
const lbWhen = ed => (ed ? lbChanged(ed) : '');
function lbRowProg(p) {
  const r = progRow(p, lbOnProg(p.id).length);
  return {
    key: 'p:' + p.id,
    kind: 'Programme',
    shelf: 'progs',
    n: r.n,
    s: [
      lbPl(r.days, 'day') + ' a week',
      guided() && hasBlocks(p)
        ? lbPl(progBlocks(p).length, 'block') + (progWeeks(p) ? ', ' + progWeeks(p) + ' weeks' : '')
        : r.weeks
          ? r.weeks + ' weeks'
          : 'Ongoing',
      r.sets + ' sets',
    ].join(' · '),
    who: { n: r.on },
    ed: r.ed,
    tags: r.tags,
    find: (p.about || '') + ' ' + p.days.map(d => d.items.map(it => exn(it)).join(' ')).join(' '),
  };
}
const lbRowStarter = t => ({
  key: 't:' + t.id,
  kind: 'Programme',
  shelf: 'progs',
  n: t.n,
  s: [lbPl(t.days.length, 'day') + ' a week', t.weeks ? t.weeks + ' weeks' : '', t.about].filter(Boolean).join(' · '),
  who: { n: lbOnProg(t.id).length },
  ed: 0,
  tags: [t.tag],
  find: t.about,
  ember: true,
});
const lbRowWo = w => ({
  key: 'w:' + w.id,
  kind: 'Workout',
  shelf: 'wos',
  n: w.n,
  s:
    lbPl(w.items.length, 'exercise') +
    ' · ' +
    lbPl(
      w.items.reduce((a, it) => a + (Number(it.sets) || 0), 0),
      'set',
    ),
  who: null,
  ed: w.ed || 0,
  find: w.items.map(it => exn(it)).join(' '),
});
const lbRowRehab = r => ({
  key: 'r:' + r.id,
  kind: 'Rehab plan',
  shelf: 'rehab',
  n: r.n,
  s: lbPl(r.phases.length, 'phase') + (r.intro ? ' · ' + r.intro : ''),
  who: { n: lbOnRehab(r).length },
  ed: r.ed || 0,
  find: (r.intro || '') + ' ' + r.phases.map(ph => (ph.items || []).map(it => exn(it)).join(' ')).join(' '),
  ember: !r.custom,
});
const LBX_KIND = {
  recipe: 'Recipe',
  book: 'Recipe book',
  menu: 'Meal plan',
  package: 'Phase',
  guide: 'Guide',
  link: 'Link',
  list: 'Checklist',
  file: 'File',
  video: 'Video',
};
function lbRowItem(it) {
  const b = it.body || {},
    pkg = isPkg(it),
    reach = pkg ? pkgPeople(it.id) : libReach(it);
  return {
    key: 'i:' + it.id,
    kind: LBX_KIND[it.kind] || 'Item',
    shelf: pkg ? 'pkgs' : ['recipe', 'book', 'menu'].includes(it.kind) ? it.kind : 'vault',
    n: it.title,
    s: pkg
      ? [pkgSummary(b), b.about].filter(Boolean).join(' · ')
      : libSub(it) + (it.kind === 'menu' && b.tg ? ' · built to ' + fmt(b.tg.k) + ' kcal' : ''),
    pic: it.kind === 'recipe' ? it : null,
    more: pkg ? pkgRowMore(it, reach) : it.kind === 'menu' ? mpRowMore(b) : it.kind === 'recipe' ? ktRowMore(it) : '',
    who: { n: reach.length, all: !pkg && !!it.to_all, auto: pkg && (CO.starter || {}).pkg === it.id },
    ed: Date.parse(it.updated_at || it.created_at || '') || 0,
    tags: b.tags || [],
    find:
      (it.folder || '') +
      ' ' +
      (it.kind === 'recipe' ? (b.items || []).map(x => x.n || '').join(' ') : '') +
      ' ' +
      (b.about || b.note || ''),
  };
}
const lbRowHabit = sv => ({
  key: 'h:' + sv.lid,
  kind: 'Habit',
  shelf: 'habits',
  n: sv.n,
  s: hlSub(sv),
  who: { n: hlHolders(sv).length },
  ed: 0,
  find: sv.why || '',
});
const lbRowForm = f => ({
  key: 'f:' + f.id,
  kind: 'Form',
  shelf: 'forms',
  n: f.title || FORM_KINDS[f.kind] || 'Form',
  s: (FORM_KINDS[f.kind] || 'Form') + ' · ' + lbPl((f.qs || []).length, 'question'),
  who: null,
  ed: 0,
  find: '',
});
const lbRowEx = ([id, x]) => ({
  key: 'x:' + id,
  kind: 'Exercise',
  shelf: 'ex',
  n: x.n,
  s: [GROUPS[x.g] || '', 'yours'].filter(Boolean).join(' · '),
  who: null,
  ed: 0,
  find: x.cue || '',
});
/* everything the coach made, newest first; what has no date keeps the order it was listed in, after the rest */
function lbMine() {
  const rows = Object.values(S.progs || {})
    .filter(p => p && p.days)
    .map(lbRowProg)
    .concat(lbWos().map(lbRowWo))
    .concat(lbRehabMine().map(lbRowRehab))
    .concat(lbItemsIn().map(lbRowItem))
    .concat((CO.stacks || []).map(lbRowStack))
    .concat(guided() ? hlList().map(lbRowHabit) : [])
    .concat(coachingOn() ? (FORMS || []).filter(f => !f.arch).map(lbRowForm) : [])
    .concat(Object.entries(TR.cx || {}).map(lbRowEx));
  return rows
    .map((r, i) => [r, i])
    .sort((a, b) => b[0].ed - a[0].ed || a[1] - b[1])
    .map(x => x[0]);
}
/* what Ember gives a coach to start from */
const lbEmbers = () => TEMPLATES.map(lbRowStarter).concat(REHAB.map(lbRowRehab));
const lbInUse = r => !!(r.who && (r.who.all || r.who.n || r.who.auto));
/* the one search: every shelf, by name, tag, what kind of thing it is and what is inside it */
function lbFind(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/),
    text = r => (r.n + ' ' + r.kind + ' ' + r.s + ' ' + (r.tags || []).join(' ') + ' ' + (r.find || '')).toLowerCase(),
    hit = lbMine()
      .concat(lbEmbers())
      .filter(r => {
        const t = text(r);
        return words.every(w => t.includes(w));
      }),
    // a name that starts with what was typed leads, then a name that holds it, then the rest
    rank = r => (r.n.toLowerCase().startsWith(q) ? 0 : r.n.toLowerCase().includes(q) ? 1 : 2);
  return hit
    .map((r, i) => [r, i])
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
    .map(x => x[0])
    .slice(0, 60);
}

/* who has it, in the same words and colours on every shelf */
function lbWho(w) {
  if (!w) return '';
  const l = w.all ? 'Everyone' : w.n ? lbPl(w.n, 'client') : w.auto ? '' : 'Nobody yet';
  return `${l ? `<span class="pill ${w.all || w.n ? 'good' : 'none'}">${l}</span>` : ''}${w.auto ? '<span class="pill">Each new client</span>' : ''}`;
}
const lbCanAssign = r => !!r.who || r.key[0] === 'f';
/**
 * Rows as a table on a computer and as a list on a phone.
 * @param {any[]} rows
 * @param {{ kind?: boolean, who?: boolean, assign?: boolean, empty?: string, id?: string, recent?: boolean,
 *   pic?: boolean, head?: string, cols?: { h: string, v: (r: any) => string, num?: boolean, who?: boolean, tn?: boolean }[] }} [o] kind: say what each row is under
 *   its name (off on a shelf, where they are all the same); who and assign: those columns; pic: a recipe's picture;
 *   cols: a shelf's own columns in place of "What is in it" and "Changed" (recipes: the figures)
 */
function lbRowsHtml(rows, o = {}) {
  const kind = o.kind !== false,
    who = o.who !== false,
    pick = lbmOn() && !o.recent,
    assign = o.assign !== false && who && !pick,
    id = o.id || 'lbxRows',
    // several can be ticked and assigned together (08vs-several.js), wherever a row can be assigned
    line = o.recent || o.assign === false ? '' : lbmLine(rows),
    go = pick ? 'lbmPick' : 'lbGo';
  if (!rows.length)
    return `${lbmOn() ? line : ''}<p class="empty" id="${id}">${o.empty || 'Nothing matches that.'}</p>`;
  const pic = r => (o.pic && r.pic ? ktThumb(r.pic) : ''),
    tag = r =>
      `${kind ? `<span class="lbx-k">${r.kind}</span>` : ''}${r.ember ? '<span class="lbx-k em">From Ember</span>' : ''}${r.more || ''}`,
    btn = r =>
      lbCanAssign(r)
        ? `<button class="btn sm ghost lbx-as" data-act="lbAssign" data-id="${esc(r.key)}">Assign</button>`
        : '';
  if (!coDesk())
    return `${line}<section class="card lbx-list" id="${id}">${rows
      .map(
        r =>
          `<div class="lbx-row">${pick ? lbmTick(r) : ''}<button class="lbx-rb" data-act="${go}" data-id="${esc(r.key)}">${pic(r)}<span class="lbx-rt"><b class="ell">${esc(r.n)}</b><span class="small muted lbx-rs">${esc([kind ? r.kind : '', r.ember && !kind ? 'From Ember' : '', r.s].filter(Boolean).join(' · '))}</span>${r.more ? `<span class="lbx-rm">${r.more}</span>` : ''}</span></button>${o.recent ? btn(r) : who ? `<span class="lbx-rw">${lbWho(r.who)}</span>` : ''}</div>`,
      )
      .join('')}</section>`;
  const cols = o.cols || [
    { h: '<th>What is in it</th>', v: r => `<span class="lbx-in">${esc(r.s)}</span>` },
    ...(who ? [{ h: '<th>Who has it</th>', v: r => lbWho(r.who), who: true }] : []),
    { h: '<th>Changed</th>', v: r => lbWhen(r.ed), tn: true },
  ];
  return `${line}<section class="card ctab-w"><table class="ctab lbx-tab" id="${id}"><thead><tr>${pick ? '<th class="lbm-th"><span class="sr">Chosen</span></th>' : ''}${o.head || '<th>Name</th>'}${cols.map(c => c.h).join('')}${assign ? '<th><span class="sr">Assign</span></th>' : ''}</tr></thead><tbody>${rows
    .map(
      r =>
        `<tr data-act="${go}" data-id="${esc(r.key)}" tabindex="0">${pick ? `<td class="lbm-th">${lbmTick(r)}</td>` : ''}<td><span class="lbx-nm">${pic(r)}<span class="lbx-rt"><b class="ell">${esc(r.n)}</b><span>${tag(r)}</span></span></span></td>${cols.map(c => `<td class="${c.num ? 'num tn' : c.who ? '' : `small muted ${c.tn ? 'tn' : ''}`}">${c.v(r)}</td>`).join('')}${assign ? `<td class="num">${btn(r)}</td>` : ''}</tr>`,
    )
    .join('')}</tbody></table></section>`;
}
/* Enter on a focused row opens it, as a click would */
document.addEventListener('keydown', e => {
  const el = /** @type {HTMLElement} */ (e.target);
  if (e.key === 'Enter' && el && el.matches && el.matches('tr[data-act="lbGo"], tr[data-act="lbmPick"]')) {
    e.preventDefault();
    A[el.dataset.act]({ id: el.dataset.id });
  }
});

/* ---------- open a thing, and assign it: one way in for every kind ---------- */
const lbItemOf = key => (LIB.items || []).find(x => x.id === key.slice(2));
A.lbGo = ({ id }) => {
  const k = id[0],
    v = id.slice(2);
  if ('ptwr'.includes(k)) return A.lbOpen({ id });
  if (k === 'x') return A.cxEdit({ id: v });
  if (k === 'h') return A.hlOpen({ l: v });
  if (k === 'k') return A.skEdit({ sid: v });
  if (k === 'f') {
    closeAll();
    FMV.id = v;
    FMV.t = 'q';
    return A.tab({ tab: 'forms' });
  }
  const it = lbItemOf(id);
  if (!it) return;
  if (it.kind === 'recipe') {
    closeAll();
    KT.tab = 'recipe';
    KT.open = v;
    if (S.tab !== 'recipes') return A.tab({ tab: 'recipes' });
    return A.ktOpen({ id: v });
  }
  if (isPkg(it)) return A.pkgView({ id: v });
  A.libEdit({ id: v });
};
/* Assign: who gets it. A programme and a rehab plan go to the clients chosen; a package and a dated meal plan start
   for the clients chosen from a day; a habit and a form have their own "who gets it"; anything else kept with the
   account goes to everyone, a tag or chosen clients. Each is the flow that kind already had. */
A.lbAssign = ({ id }) => {
  const k = id[0],
    v = id.slice(2);
  if (k === 'p' || k === 't') return A.lbGive({ what: 'prog', id: v });
  if (k === 'r') return A.lbGive({ what: 'rehab', id: v });
  if (k === 'h') return A.hlAssign({ l: v });
  if (k === 'k') return A.skAssign({ sid: v });
  if (k === 'f') {
    closeAll();
    FMV.id = v;
    FMV.t = 'who';
    return A.tab({ tab: 'forms' });
  }
  const it = lbItemOf(id);
  if (!it) return;
  if (isPkg(it)) return A.pkgStartFor({ id: v });
  if (it.kind === 'menu' && planDated(it.body || {})) return A.mpStartFor({ id: v });
  if (!libClients().length) return toast('Invite a client first: this goes to clients with their own Ember account.');
  audPick(
    ktAudOf(it),
    async aud => {
      try {
        await libPut(
          it.id,
          { kind: it.kind, title: it.title, body: it.body, folder: it.folder || '', pinned: !!it.pinned },
          aud,
        );
        // whoever gets a book or a menu gets the recipes in it
        if (it.kind === 'book') await ktSpread((it.body || {}).ids || [], aud);
        if (it.kind === 'menu') await ktSpread(mpRids(it.body || {}), aud);
        await libRefresh();
        if (it.kind === 'link') await libLegacySync();
        render();
        const n = aud.all ? libClients().length : audLinks(aud).length;
        toast(
          n ? `Assigned. ${lbPl(n, 'client')} ${n === 1 ? 'has' : 'have'} it now.` : 'Nobody has it now.',
          n ? 'good' : '',
        );
      } catch (e) {
        toast(cgWhy(e));
      }
    },
    { title: 'Assign', sub: it.title },
  );
};
/* the two views under a page's header, the same on every page that has them */
const lbViews = (cur, n) =>
  `<div class="chips lbx-views" role="tablist" id="lbViews"><button class="chip-b" role="tab" data-act="lbPv" data-v="in" aria-pressed="${cur !== 'who'}">What is in it</button><button class="chip-b" role="tab" data-act="lbPv" data-v="who" aria-pressed="${cur === 'who'}">Who has it${n ? ' · ' + n : ''}</button></div>`;
A.lbPv = ({ v }) => {
  LB.pv = v === 'who' ? 'who' : 'in';
  render();
};

/* ---------- Everything: the Library's opening page ---------- */
function lbEverything() {
  const q = LBX.q.trim(),
    desk = coDesk(),
    mine = lbMine(),
    find = `<input class="inp lb-q" id="lbQ" data-tour="lib.find" type="search" placeholder="Search your library" value="${esc(LBX.q)}" data-on="lbQ" autocomplete="off" aria-label="Search everything in your library">`,
    make = `<button class="btn sm ember" data-act="lbNew" id="lbNewB" data-tour="lib.new">${ic('plus')} New</button>`,
    // with an account the page opens with the box to describe something to Ember AI, which holds the way to New
    ask = ptOn() && !q ? ptAskHtml() : '',
    head =
      (desk
        ? lbHead('Library', 'Everything you make once and give to many clients', find + (ask ? '' : make))
        : `<div class="between lbx-ph"><h2 class="sec-h">Library</h2>${ask ? '' : make}</div>${find}`) + ask,
    foot = `${libOn() ? '' : `<p class="tiny muted">Recipes, meal plans, phases and guides are kept with your account and go to clients who have their own. Programmes, workouts and exercises work on this device too.</p>`}${desk || guided() ? '' : lbReach()}${feedbackOn() ? `<button class="link" data-act="feedback" style="align-self:flex-start">Send feedback about the Library</button>` : ''}`;
  if (q)
    return `${head}<div id="lbFound">${lbRowsHtml(lbFind(q), { empty: 'Nothing in your library matches that.' })}</div>${foot}`;
  if (!desk) {
    let g = '';
    const groups = [];
    for (const x of lbShelves()) {
      if (x.g !== g) groups.push({ g: (g = x.g), list: [] });
      groups[groups.length - 1].list.push(x);
    }
    const recent = mine.filter(r => r.ed).slice(0, 3);
    return `${head}${lbmOn() ? lbmLine([]) : ''}${recent.length ? `<div class="grp">Recent</div>${lbRowsHtml(recent, { recent: true, id: 'lbRecent' })}` : ''}<div id="lbShelves" data-tour="lib.shelves">${groups
      .map(
        gr =>
          `<div class="grp">${gr.g}</div><section class="card lbx-list">${gr.list
            .map(
              x =>
                `<button class="lbx-row lbx-sh" data-act="lbShelf" data-s="${x.s}"><b>${x.l}</b><span class="lbx-n tn">${lbShelfCount(x.s)}${ic('chev-r')}</span></button>`,
            )
            .join('')}</section>`,
      )
      .join('')}</div>${foot}`;
  }
  const f = LBX.f,
    rows =
      f === 'ember'
        ? lbEmbers()
        : mine.filter(r => (f === 'on' ? lbInUse(r) : f === 'off' ? r.who && !lbInUse(r) : true)),
    chip = (v, l) => `<button class="chip-b" data-act="lbxF" data-v="${v}" aria-pressed="${f === v}">${l}</button>`;
  return `${head}<div class="chips lbx-chips" id="lbChips">${chip('', 'All')}${chip('on', 'In use')}${chip('off', 'Not given to anyone')}${chip('ember', 'From Ember')}</div>
    ${
      mine.length || f === 'ember'
        ? lbRowsHtml(rows.slice(0, 200), {
            id: 'lbAll',
            empty: f === 'on' ? 'Nothing is with a client yet.' : 'Everything you have made is with someone.',
          })
        : ask
          ? `<p class="small muted" id="lbAll">Everything you make is listed here, with who has it.</p>`
          : `<section class="card stack lb-empty" id="lbAll"><h2>Make something once, give it to anyone</h2><p class="small muted">A programme, a recipe, a meal plan, a package of lessons, a guide. Everything you make is listed here, with who has it.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ember" data-act="lbNew" style="width:auto">${ic('plus')} New</button><button class="btn sm ghost" data-act="lbxF" data-v="ember" style="width:auto">${ic('book')} Start from Ember's</button></div></section>`
    }
    ${f === 'ember' ? `<p class="small muted">Ember also has ${libOn() ? `<button class="link" data-act="pkgExamples">example packages</button> and ` : ''}${guided() ? `<button class="link" data-act="lbShelf" data-s="habits">a library of habits</button>` : "a library of habits on each client's page"}.</p>` : ''}${rows.length > 200 ? `<p class="tiny muted">The first 200 are shown. Search, or open a shelf, for the rest.</p>` : ''}${foot}`;
}
A.lbxF = ({ v }) => {
  LBX.f = v || '';
  render();
};
I.lbQ = el => {
  LBX.q = el.value;
  const at = el.selectionStart;
  render();
  const again = /** @type {HTMLInputElement} */ ($('#lbQ'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};
/* device-only mode on a phone has no other way to these: with an account they are on the Home screen's shortcuts */
function lbReach() {
  const t = (act, icon, l, sm, data = '') =>
      `<button class="act" data-act="${act}" ${data}>${ic(icon)}<span>${l}<small>${sm}</small></span></button>`,
    tiles = [
      grSample() ? t('tab', 'users', 'Group chats', 'Conversations with several clients', 'data-tab="groups"') : '',
      grSample() ? t('tab', 'flag', 'Journeys', 'A route travelled by keeping habits', 'data-tab="journeys"') : '',
      t('coRules', 'bolt', 'Automations', 'What happens by itself'),
    ].filter(Boolean);
  return `<div class="grp">Reach your clients</div><div class="lb-reach">${tiles.join('')}</div>`;
}

/* ---------- one New menu, in the order of the shelves ---------- */
A.lbNew = ({ s } = {}) => {
  const row = (act, n, sub, data = '') =>
      `<button class="res" data-act="lbNewGo" data-a="${act}" ${data}><span class="n">${n}</span>${sub ? `<span class="s">${sub}</span>` : ''}</button>`,
    progs = `${row('lbNewProg', 'A programme, written out', 'Days side by side, exercises dragged in')}
    ${row('pbOpen', 'A programme by body part', 'Days, parts and kit: laid out at once')}
    ${AI.sample && !ptOn() ? row('progAI', 'A programme with Ember AI', 'Goal, days and kit; you change it before anyone sees it') : ''}
    ${guided() ? row('mvProgs', 'A programme from another app', 'A PDF, photos of the pages, or pasted text') : ''}
    ${row('lbKind', "One of Ember's starters", 'Copy it and make it yours', 'data-k="starters"')}`;
  if (s === 'progs')
    return openSheet(`${sh('New programme')}<div class="sheet-b"><div class="list">${progs}</div></div>`, true);
  openSheet(
    `${sh('New')}<div class="sheet-b" id="lbNewS"><div class="grp" style="margin-top:0">Training</div><div class="list">${progs}
    ${row('lbNewWo', 'A workout', "One session to put on a client's day or into a programme")}
    ${row('cxNew', 'An exercise of your own', 'With a cue and your demonstration')}
    ${row('lbNewRehab', 'A rehab plan', "By hand, from a physio's sheet, or from one of Ember's")}</div>
    ${
      libOn()
        ? `<div class="grp">Nutrition</div><div class="list">${row('ktNew', 'A recipe', 'Typed, from the food list, from a link or from a PDF', 'data-kind="recipe"')}${row('ktNew', 'A meal plan', 'One to four weeks, day by day', 'data-kind="menu" data-days="7"')}${guided() && AI.sample ? row('mrOpen', 'A meal plan from a file', 'A plan you already use, opened in the planner as you wrote it') : ''}${row('ktNew', 'A recipe book', 'A named set of your recipes', 'data-kind="book"')}${row('skEdit', 'A supplement stack', 'Doses, brands, links and your codes, for a time of day')}</div>
    <div class="grp">Learning</div><div class="list">${row('pkgNew', 'A phase', 'Lessons, habits, workouts and forms laid out by day')}${row('libNew', 'A guide', 'Written here, with headings and lists', 'data-kind="guide"')}${row('libNew', 'A link', 'A page, a video or a file that lives somewhere else', 'data-kind="link"')}${row('libNew', 'A checklist', 'Lines for the client to tick off', 'data-kind="list"')}${row('libNew', 'A file', 'A PDF or a picture you upload, up to 25 MB', 'data-kind="file"')}${row('libNew', 'A video', 'One you upload, up to 200 MB', 'data-kind="video"')}</div>`
        : ''
    }
    ${guided() || coachingOn() ? `<div class="grp">Also yours</div><div class="list">${guided() ? row('lbNewHabit', 'A habit', 'Saved once, assigned to anyone') : ''}${coachingOn() ? row('cfForms', 'A form', 'A consultation, a check-in or a form for one day') : ''}</div>` : ''}</div>`,
    true,
  );
};
/* a choice on the New menu puts the menu away first, so nothing is left open under what it starts */
A.lbNewGo = d => {
  closeAll();
  if (A[d.a]) A[d.a](d);
};
A.lbNewHabit = () => {
  closeAll();
  A.hlNew();
};

/* ---------- the client's side: everything from the coach in one list ----------
   The same order as the coach's Library (Training, Nutrition, Learning), one search across all of it, and New
   on what has not been opened. It draws only what the client's app was already given (CG.lib, the coach's
   programme, what was set for them alone); nothing more is asked for or sent. */
const FC_KIND = { menu: 'Meal plan', book: 'Recipe book', recipe: 'Recipe', file: 'File' };
function fromCoachHtml(co, who) {
  const q = (CG.libQ || '').trim().toLowerCase(),
    hit = (...t) => !q || t.join(' ').toLowerCase().includes(q),
    mark = it =>
      `${it.id && !it.opened ? ' <span class="pill gold">New</span>' : ''}${it.done ? ` <span class="pill good">${it.kind === 'recipe' ? 'Logged' : 'Done'}</span>` : ''}`,
    line = (attrs, n, s, pills = '', tag = 'button') =>
      `<${tag} class="entry" ${attrs}><span class="n">${esc(n)}${pills}</span><span class="k">${tag === 'div' ? '' : ic('chev-r')}</span><span class="s" style="white-space:normal">${esc(s)}</span></${tag}>`,
    box = rows => (rows.length ? `<section class="card" style="padding:4px 14px">${rows.join('')}</section>` : ''),
    sec = (id, title, html) => (html ? `<div class="grp">${title}</div><div id="${id}">${html}</div>` : '');
  /* Training: the programme the coach gave */
  const cp = hasCoach() && S.progs && S.progs.coach,
    train = [];
  if (cp && hit(cp.n, 'programme'))
    train.push(
      line(
        'data-act="myPlanGo" data-to="train"',
        cp.n,
        `Programme · ${lbPl(cp.days.length, 'day')} a week${P.prog && P.prog.id === 'coach' ? ' · the one you are on' : ''}`,
      ),
    );
  /* Nutrition: meal plans, books, recipes, files */
  const food = foodMine(),
    order = ['menu', 'book', 'recipe', 'file'],
    fshown = food
      .filter(it => hit(it.title, FC_KIND[it.kind] || '', ((it.body || {}).tags || []).join(' ')))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)),
    recs = fshown.filter(x => x.kind === 'recipe'),
    cut = !q && recs.length > 4 ? fshown.filter(x => x.kind !== 'recipe').concat(recs.slice(0, 4)) : fshown,
    n = k => food.filter(x => x.kind === k).length,
    words = [
      n('recipe') ? ktPlural(n('recipe'), 'recipe') : '',
      n('book') ? ktPlural(n('book'), 'book') : '',
      n('menu') ? ktPlural(n('menu'), 'meal plan') : '',
      n('file') ? ktPlural(n('file'), 'file') : '',
    ]
      .filter(Boolean)
      .join(', '),
    fresh = food.filter(x => !x.opened).length,
    foodHtml =
      box(
        cut.map(it =>
          line(
            `data-act="foodOpen" data-id="${it.id}"`,
            it.title,
            [FC_KIND[it.kind], ktSub(it)].filter(Boolean).join(' · '),
            mark(it),
          ),
        ),
      ) +
      (food.length && !q
        ? `<button class="btn ghost" data-act="cgFood" id="cgFoodAll">${ic('fork')} See all: ${words}${fresh ? ` · ${fresh} new` : ''}</button>`
        : '');
  /* Learning: packages, then what was sent to read, watch or tick off */
  const mine = ((co.extras && co.extras.list) || []).filter(v => hit(v.t, v.note || '')),
    hidden = pkgHidden(),
    all = libMine().filter(it => !hidden.has(it.id)),
    shown = all.filter(it => hit(it.title, it.folder || '')),
    item = (it, pill = '') => {
      const url = it.kind === 'link' ? safeUrl((it.body || {}).url || '') : '',
        sub = [libSub(it), !it.pinned && !COURSE_RE.test(it.folder || '') ? it.folder : ''].filter(Boolean).join(' · ');
      return it.kind === 'link' && url
        ? line(
            `href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit" ${it.id ? `data-act="libSeen" data-id="${it.id}"` : ''}`,
            it.title,
            sub,
            pill + mark(it),
            'a',
          )
        : it.kind === 'link'
          ? line('style="cursor:default"', it.title, sub, pill + mark(it), 'div')
          : line(`data-act="libOpen" data-id="${it.id}"`, it.title, sub, pill + mark(it));
    },
    courses = [];
  for (const it of shown.filter(x => !x.pinned && COURSE_RE.test(x.folder || ''))) {
    let g = courses.find(x => x.f === it.folder);
    if (!g) courses.push((g = { f: it.folder, list: [] }));
    g.list.push(it);
  }
  const learnRows = mine
      .map(v =>
        item(
          { id: '', kind: 'link', title: v.t, body: { url: v.url || '', note: v.note || '' }, folder: '' },
          ' <span class="pill">Just for you</span>',
        ),
      )
      .concat(shown.filter(x => x.pinned).map(it => item(it, ' <span class="pill">Start here</span>')))
      .concat(shown.filter(x => !x.pinned && !COURSE_RE.test(x.folder || '')).map(it => item(it))),
    learnHtml =
      pkgSpaceHtml(true, q) +
      courses.map(g => courseHtml({ f: g.f, list: g.list.map(libAsLesson) })).join('') +
      (learnRows.length ? `<div id="cgLib">${box(learnRows)}</div>` : '');
  const total =
    (cp ? 1 : 0) + food.length + all.length + ((co.extras && co.extras.list) || []).length + pkgMine().length;
  if (!total) return '';
  const body =
    sec('fcTrain', 'Training', box(train)) +
    sec('fcFood', 'Nutrition', foodHtml) +
    sec('fcLearn', 'Learning', learnHtml);
  return (
    `<div id="fromCo"><h2 class="fc-h">From ${who}</h2>` +
    (total > 6 || q
      ? `<div class="searchbar">${ic('search')}<input id="cgLibQ" type="text" placeholder="Search what ${who} gave you" autocomplete="off" data-on="cgLibQ" value="${esc(CG.libQ || '')}"></div>`
      : '') +
    (body || `<p class="empty">Nothing matches that.</p>`) +
    `</div>`
  );
}
