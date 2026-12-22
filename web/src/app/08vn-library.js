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
  open: '', // a page open: 'p:<id>' a programme, 't:<id>' a starter, 'w:<id>' a workout, 'r:<id>' a rehab plan
  wk: 0, // the week shown on a programme's page
  ed: null, // the builder: { kind: 'prog' | 'wo', p }
  fd: 0, // the day the exercise panel adds to
  xq: '',
  xg: '',
  learn: 'pkgs', // which part of Learning: pkgs or vault
  pv: 'in', // what a page shows under its header: 'in' what is in it, 'who' who has it
  eb: 0, // the block open in the builder (08vw-progblocks.js)
  bk: 0, // the block shown on a programme's page
  fold: '', // the folder of programmes shown: '' all, '-' those in none
  det: false, // on a phone, whether the builder's details (what it is for, weeks, tags, columns) are open
};
const LB_TABS = ['library', 'ltrain', 'learn', 'recipes', 'vault', 'pkgs'];
const lbIsTab = t => LB_TABS.includes(t);
const lbPl = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');

/* a page's heading: the workspace's on a computer, the phone's own otherwise */
const lbHead = (title, sub, right = '', back = true) =>
  coDesk()
    ? cdHead(title, sub, right)
    : `${back ? `<button class="link lb-back" data-act="tab" data-tab="library">${ic('chev-l')} Library</button>` : ''}<div class="lb-ph"><h2 class="sec-h">${title}</h2>${sub ? `<p class="small muted">${sub}</p>` : ''}</div>${right ? `<div class="row lb-acts">${right}</div>` : ''}`;

/* ---------- who is on what ---------- */
const lbClients = () => clientList().filter(c => c.kind !== 'me' && !coArchived(c));
const lbOnProg = id => lbClients().filter(c => (CO.clients[c.id] || {}).progId === id);
const lbOnRehab = r => lbClients().filter(c => c.st && c.st.rehabN && c.st.rehabN === r.n);
const lbProgs = () =>
  Object.values(S.progs || {})
    .filter(p => p && p.days)
    .map(p => progRow(p, lbOnProg(p.id).length));
const lbWos = () => (CO.blocks || []).filter(b => b && b.items);
/* the coach's own rehab plans first, then Ember's; 'coach' is a plan the coach's own coach gave them, not theirs to give */
const lbRehabMine = () => Object.values(TR.rplans || {}).filter(r => r && r.id !== 'coach' && r.phases);
const lbRehabs = () => lbRehabMine().concat(REHAB);
const lbChanged = ed => (ed ? niceDate(dkey(new Date(ed))).replace(/^(Today|Yesterday)$/, m => m.toLowerCase()) : '');

/* The Library's opening page, its one search and its one New menu are in 08vs-shelves.js. */
A.lbLearn = ({ k }) => {
  LB.learn = k === 'vault' ? 'vault' : 'pkgs';
  closeAll();
  A.tab({ tab: 'learn' });
};
A.lbKind = ({ k }) => {
  LB.k = k;
  LB.open = '';
  LB.ed = null;
  if (S.tab !== 'ltrain') A.tab({ tab: 'ltrain' });
  else render();
};

/* ================= Training: four shelves (programmes, workouts, exercises, rehab plans) =================
   Each is a list drawn with the Library's one row (lbRowsHtml in 08vs-shelves.js). Ember's starter programmes are
   the Programmes shelf with "From Ember" chosen (LB.k 'starters'), not a shelf of their own. */
const LB_TITLE = {
  progs: 'Programmes',
  starters: 'Programmes',
  wos: 'Workouts',
  ex: 'Exercises',
  rehab: 'Rehab plans',
};
function lbTraining() {
  if (LB.ed) return lbBuilder();
  if (LB.open) return lbPage();
  if (!LB_TITLE[LB.k]) LB.k = 'progs';
  const k = LB.k,
    progs = lbProgs(),
    body =
      k === 'wos'
        ? lbWoList()
        : k === 'ex'
          ? lbExercises()
          : k === 'rehab'
            ? lbRehabList()
            : k === 'starters'
              ? lbStarters()
              : lbProgList(),
    sub =
      k === 'wos'
        ? "One session kept on its own, to put on a client's day or into a programme"
        : k === 'ex'
          ? 'Every exercise, and your own'
          : k === 'rehab'
            ? "Your own and Ember's, each assigned to one client or many"
            : progs.length
              ? lbPl(progs.length, 'programme') +
                (progs.some(r => r.on) ? ', ' + progs.filter(r => r.on).length + ' in use' : '')
              : 'Written once, assigned to as many clients as you like',
    make =
      k === 'wos'
        ? `<button class="btn sm ember" data-act="lbNewWo">${ic('plus')} New workout</button>`
        : k === 'ex'
          ? ''
          : k === 'rehab'
            ? `<button class="btn sm ember" data-act="lbNewRehab" id="lbNewRehab">${ic('plus')} New rehab plan</button>`
            : `<button class="btn sm ember" data-act="lbNew" data-s="progs">${ic('plus')} New programme</button>`,
    find =
      k === 'ex'
        ? ''
        : `<input class="inp lb-q" id="lbTq" type="search" placeholder="Search ${k === 'wos' ? 'workouts' : k === 'rehab' ? 'rehab plans' : 'programmes'}" value="${esc(LB.q)}" data-on="lbTq" autocomplete="off" aria-label="Search">`;
  // with an account the shelf opens with the box to describe one to Ember AI (08vt-progtalk.js)
  const ask = ptOn() && !LB.q && (k === 'progs' || k === 'wos') ? ptAskHtml(k === 'wos' ? 'wo' : 'prog') : '';
  return `${lbHead(LB_TITLE[k], sub, find + (ask ? '' : make))}${ask}<div id="lbBody">${body}</div>`;
}
I.lbTq = el => {
  LB.q = el.value;
  const at = el.selectionStart;
  render();
  const again = /** @type {HTMLInputElement} */ ($('#lbTq'));
  if (again) {
    again.focus();
    again.setSelectionRange(at, at);
  }
};

/* ---------- programmes ---------- */
/* yours or Ember's, then in use or not, then your tags: one line of chips */
function lbProgChips(tags) {
  const chip = (act, data, l, on) =>
      `<button class="chip-b" data-act="${act}" ${data} aria-pressed="${on}">${esc(l)}</button>`,
    mine = LB.k !== 'starters';
  return `<div class="chips lbx-chips" id="lbChips">${chip('lbUse', 'data-v=""', 'All', mine && !LB.use)}${chip('lbUse', 'data-v="on"', 'In use', mine && LB.use === 'on')}${chip('lbUse', 'data-v="off"', 'Not given to anyone', mine && LB.use === 'off')}${chip('lbKind', 'data-k="starters"', 'From Ember', !mine)}${mine ? tags.map(t => chip('lbTag', `data-t="${esc(t)}"`, t, LB.tag === t)).join('') : ''}</div>`;
}
function lbProgList() {
  const all = lbProgs(),
    rows = pfShown(libRows(all, { q: LB.q, tag: LB.tag, use: LB.use }, { k: 'ed' }));
  if (!all.length)
    return `${lbProgChips([])}<section class="card stack lb-empty"><h2>Your programmes live here</h2><p class="small muted">Write one with the days side by side, lay one out by body part in a minute, or start from one of Ember's.</p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm ghost" data-act="lbNewProg" style="width:auto">${ic('edit')} Write a programme</button><button class="btn sm ghost" data-act="pbOpen" style="width:auto">${ic('bolt')} By body part</button><button class="btn sm ghost" data-act="lbKind" data-k="starters" style="width:auto">${ic('book')} Ember's starters</button></div></section>`;
  const list = lbRowsHtml(
    rows.map(r => lbRowProg(S.progs[r.id])),
    {
      kind: false,
      ...(guided() && LB.fold && !LB.q && !LB.tag && !LB.use
        ? { empty: 'Nothing in this folder yet. Open a programme and choose Folder to move it here.' }
        : {}),
    },
  );
  // with an account the folders sit beside the list (08vw-progblocks.js)
  return guided()
    ? `${lbProgChips(libTags(all))}<div class="pf-wrap">${pfRail(all.length)}<div class="pf-main">${list}</div></div>`
    : `${lbProgChips(libTags(all))}${list}`;
}
A.lbUse = ({ v }) => {
  LB.use = v || '';
  LB.k = 'progs';
  render();
};
A.lbTag = ({ t }) => {
  LB.tag = LB.tag === t ? '' : t;
  render();
};

/* ---------- a programme, a starter, a workout or a rehab plan, on a page of its own ---------- */
A.lbOpen = ({ id }) => {
  LB.bk = 0;
  closeAll();
  LB.open = id;
  LB.wk = 0;
  LB.pv = 'in';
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
      ...(p.blocks ? { blocks: p.blocks } : {}),
      ...(p.folder ? { folder: p.folder } : {}),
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
        flags: r.flags || '',
      }
    );
  }
  return null;
}
function lbPage() {
  const s0 = lbSrc(LB.open);
  if (!s0) {
    LB.open = '';
    return lbTraining();
  }
  // a programme in blocks shows one block at a time
  const s = pbPageSrc(s0),
    nb = guided() && hasBlocks(s0) ? progBlocks(s0) : null;
  const r = progCounts(s),
    on = s.k === 'p' ? lbOnProg(s.id) : s.k === 'r' ? lbOnRehab(s) : [],
    back = s.k === 'w' ? 'Workouts' : s.k === 'r' ? 'Rehab plans' : 'Programmes',
    what = s.k === 'r' ? 'rehab' : 'prog';
  const btn = (act, icon, l, cls = 'ghost') =>
    `<button class="btn sm ${cls}" data-act="${act}" data-id="${esc(s.id)}">${ic(icon)} ${l}</button>`;
  // the same order on every page of the Library: copy, change, then Assign
  const acts = [
    s.k === 't' ? btn('lbCopy', 'copy', 'Copy to mine') : '',
    s.k === 'p' ? btn('lbDup', 'copy', 'Duplicate') : '',
    s.k === 'p' && guided()
      ? `<button class="btn sm ghost" data-act="pfMove" data-id="${esc(s.id)}" id="pfMove">${ic('book')} ${cleanFolder(s.folder) ? esc(cleanFolder(s.folder)) : 'Folder'}</button>`
      : '',
    s.k === 'r' ? btn('lbRDup', 'copy', s.own ? 'Duplicate' : 'Copy to mine') : '',
    s.k === 'p' ? btn('lbEdit', 'edit', 'Edit') : '',
    s.k === 'r' && s.own ? btn('lbREdit', 'edit', 'Edit') : '',
    s.k === 'w' ? btn('lbEditWo', 'edit', 'Edit') : '',
    s.k !== 'w'
      ? `<button class="btn sm ember" data-act="lbGive" data-what="${what}" data-id="${esc(s.id)}" id="lbAssign">${ic('users')} Assign</button>`
      : '',
  ].join('');
  const kinds = s.k === 'p' || s.k === 't' ? weekKinds(s.weeks, s.rule) : [];
  const wk = Math.min(LB.wk, Math.max(0, kinds.length - 1));
  const weeks = kinds.length
    ? `<div class="lb-weeks" role="tablist" aria-label="Weeks">${kinds.map((k, i) => `<button role="tab" class="lb-wk ${k}" data-act="lbWk" data-i="${i}" aria-selected="${i === wk}">Week ${i + 1}${k === 'light' ? '<small>Lighter</small>' : ''}</button>`).join('')}${s.weeks ? '' : '<span class="tiny muted">Ongoing: the same week again</span>'}</div><p class="small muted" id="lbWkNote">${kinds[wk] === 'light' ? 'A lighter week: about 60% of the usual weight, the same exercises.' : s.rule ? 'Week ' + (wk + 1) + ': ' + esc(ruleWords(s.rule)) + '.' : 'The same exercises each week. Set how it moves on from week to week when you edit it.'}</p>`
    : '';
  const who = s.k === 'w' ? 'in' : LB.pv === 'who' ? 'who' : 'in';
  const clients =
    s.k === 'w'
      ? `<section class="card stack lb-use"><h2>Use it</h2><p class="small muted">Put it on a client's day from their Calendar, or drop it into a programme from the builder.</p><button class="link" data-act="lbDelWo" data-id="${esc(s.id)}" id="lbDelWo" style="align-self:flex-start;color:var(--muted)">Delete this workout</button></section>`
      : `<section class="card lb-side stack" id="lbWho"><h2>${on.length ? lbPl(on.length, 'client') + ' on it' : 'Nobody on it yet'}</h2>${
          on.length
            ? `<div class="lb-who">${on
                .map(c => {
                  const a = adher(c.st);
                  return `<button class="entry" data-act="coClient" data-id="${c.id}"><span class="n">${esc(c.name)}</span><span class="k small tn">${a != null ? a + '%' : ''}</span><span class="s">${c.st.progWk ? 'Week ' + c.st.progWk + (c.st.progWeeks ? ' of ' + c.st.progWeeks : '') : s.k === 'r' ? 'Phase ' + (c.st.rehabPh || 1) : ''}${a != null ? ' · sessions done' : ''}</span></button>`;
                })
                .join('')}</div>`
            : `<p class="small muted">${s.k === 't' || (s.k === 'r' && !s.own) ? 'Copy it to your library to change it, or assign it as it is.' : 'Assign it to one client or several at once.'}</p>`
        }${s.k === 'p' ? `<button class="link" data-act="lbDel" data-id="${esc(s.id)}" id="lbDel" style="align-self:flex-start;color:var(--muted)">Delete this programme</button>` : ''}${s.k === 'r' && s.own ? `<button class="link" data-act="lbRDel" data-id="${esc(s.id)}" id="lbRDel" style="align-self:flex-start;color:var(--muted)">Delete this rehab plan</button>` : ''}</section>`;
  return `<button class="link lb-back" data-act="lbBack">${ic('chev-l')} Library / ${back}</button>
    ${lbHead(esc(s.n), [s.rehab ? lbPl(s.days.length, 'phase') : s.k === 'w' ? 'Workout' : lbPl(r.days, 'day') + ' a week', nb ? lbPl(nb.length, 'block') + (progWeeks(s0) ? ', ' + progWeeks(s0) + ' weeks in all' : '') : s.weeks ? s.weeks + ' weeks' : '', lbPl(r.ex, 'exercise'), r.sets + ' sets' + (s.k === 'p' || s.k === 't' ? ' a week' : '')].filter(Boolean).join(' · '), acts, false)}
    ${s.about ? `<p class="lb-about">${esc(s.about)}</p>` : ''}${s.k === 'p' || s.k === 't' ? ruleLine(s) : ''}${s.tags && s.tags.length ? `<div class="row" style="gap:4px;flex-wrap:wrap">${s.tags.map(t => `<span class="pill tag">${esc(t)}</span>`).join('')}</div>` : ''}
    ${s.rehab ? `<p class="tiny muted" id="lbRehabNote">${REHAB_NOTE}</p>` : ''}
    ${s.k === 'w' ? '' : lbViews(who, on.length)}
    ${who === 'who' ? clients : `${pbPageTabs(s0)}${weeks}<div class="lb-days">${s.days.map((d, i) => lbDayCard(d, i, s, kinds[wk] === 'light')).join('')}</div>${s.k === 'w' ? clients : ''}`}`;
}
function lbDayCard(d, i, s, light) {
  const sets = (d.items || []).reduce((a, it) => a + (Number(it.sets) || 0), 0),
    gs = ssGroups(d.items || []),
    inGroup = j => gs.some(g => j >= g.from && j <= g.to),
    letters = guided() ? rowLetters(d.items || []) : null;
  return `<section class="card lb-day"><div class="lb-dh"><b>${esc(d.n)}</b><span class="tiny muted">${[d.focus || d.goal || '', lbPl(sets, 'set')].filter(Boolean).join(' · ')}</span></div>
    ${
      (d.items || [])
        .map((it, j) => {
          const extra = [
            it.rest && !(letters && minOf(d.items, j))
              ? 'rest ' + (it.rest >= 120 && it.rest % 60 === 0 ? it.rest / 60 + ' min' : it.rest + ' s')
              : '',
            it.pct ? (light ? Math.round(it.pct * 0.6) : it.pct) + '% of best' : '',
            it.tempo ? 'tempo ' + it.tempo : '',
            it.effort || '',
          ]
            .concat(letters ? pbRowWords(d.items, j) : [])
            .filter(Boolean);
          return `<div class="lb-ex ${inGroup(j) ? 'ss' : ''}"><div class="between"><span class="lb-en">${letters ? `<span class="pb-l tn">${letters[j]}</span>` : ssTag(d.items, j)}${esc(exn(it))}</span><b class="small tn">${esc(letters && stOf(d.items, j) && minOf(d.items, j) ? it.reps : it.sets + ' × ' + it.reps)}</b></div>${extra.length ? `<span class="tiny muted">${esc(extra.join(' · '))}</span>` : ''}${it.alt && it.alt.length ? `<span class="tiny muted">Or ${esc(it.alt.join(', '))}</span>` : ''}${it.note ? `<span class="tiny">${esc(it.note)}</span>` : ''}</div>`;
        })
        .join('') || `<p class="small muted">No exercises.</p>`
    }${letters ? '' : ssNote(d.items || [])}</section>`;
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
  render();
  toast('Programme deleted.');
};

/* ---------- assign a programme or a rehab plan: one client or several at once ---------- */
let LBG = null;
A.lbGive = ({ what, id }) => {
  const cs = lbClients();
  if (!cs.length) return toast('Add a client first, then assign it to them.');
  LBG = { what, id, sel: new Set(), tag: '' };
  openSheet(
    `${sh('Assign')}<div class="sheet-b" id="lbGiveB"></div><div class="sheet-f"><button class="btn" data-act="lbGiveGo" id="lbGiveGo">Assign</button></div>`,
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
  if (go) go.textContent = LBG.sel.size ? 'Assign to ' + lbPl(LBG.sel.size, 'client') : 'Assign';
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
  if (ids.length > 1) toast('Assigned to ' + lbPl(ids.length, 'client') + '.', 'good');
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
    return `<section class="card stack lb-empty"><h2>Workouts you use again and again</h2><p class="small muted">A warm-up, a finisher, a hotel-room session, a race simulation. Put one on a client's day from their Calendar, or drop it into any programme.</p><button class="btn sm ember" data-act="lbNewWo" style="align-self:flex-start;width:auto">${ic('plus')} Write a workout</button></section>`;
  return lbRowsHtml(list.map(lbRowWo), { kind: false, who: false });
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
  return `<p class="tiny muted">${REHAB_NOTE}</p>${lbRowsHtml(list.map(lbRowRehab), { kind: false, empty: 'No rehab plan matches that.' })}`;
}
/* ---------- a rehab plan of the coach's own (plan 13 of the 7 December walkthrough) ----------
   Three ways in, the owner's choice: written by hand in the builder, phase by phase; read from a physio's sheet,
   which Ember AI lays out exactly as written (read_rehab_plan, the same task as "Use my physio's plan" on Train);
   or copied from one of Ember's. Ember AI never writes one from a description: that would read as treatment
   advice. It is kept in the coach's own training record (TR.rplans, custom), assigned as any rehab plan is, and
   every view of it keeps the line that it is general guidance, not a diagnosis. */
const REHAB_NOTE =
  'General guidance for a common problem, not a diagnosis. Anyone with pain that is getting worse should see a physio or doctor.';
const lbReadPill = () =>
  LB.ed && LB.ed.read ? `<span class="pill pt-pill" id="lbReadPill">Read from the sheet · not saved</span>` : '';
A.lbNewRehab = () => {
  const row = (act, n, sub, id) =>
    `<button class="res" data-act="${act}" id="${id}"><span class="n">${n}</span><span class="s" style="white-space:normal">${sub}</span></button>`;
  openSheet(
    `${sh('New rehab plan')}<div class="sheet-b" id="lbNewRehabS"><div class="list">
    ${row('lbRehabHand', 'Write it by hand', 'Phase by phase, from the exercise library', 'lbRhHand')}
    ${AI.sample ? row('lbRehabSheet', "From a physio's sheet", 'Paste it or photograph it. Ember AI lays it out exactly as written', 'lbRhSheet') : ''}
    ${row('lbRehabFrom', "Copy one of Ember's", 'Start from a plan for a common problem and change it', 'lbRhCopy')}</div>
    <p class="tiny muted">${REHAB_NOTE}</p></div>`,
    true,
  );
};
A.lbRehabHand = () => {
  closeAll();
  lbEditStart({ kind: 'rehab', p: { id: '', n: '', about: '', days: [{ n: 'Phase 1', focus: '', items: [] }] } });
};
A.lbRehabSheet = () => {
  closeAll();
  RC_TO = 'lib';
  rcSheet(true);
};
A.lbRehabFrom = () =>
  openSheet(
    `${sh("Copy one of Ember's")}<div class="sheet-b"><div class="list" id="lbRhList">${REHAB.map(
      r =>
        `<button class="res" data-act="lbRDup" data-id="${esc(r.id)}"><span class="n">${esc(r.n)}</span><span class="k muted small">${lbPl(r.phases.length, 'phase')}</span><span class="s" style="white-space:normal">${esc(r.intro || '')}</span></button>`,
    ).join('')}</div></div>`,
    true,
  );
/* the plan as the builder holds it: phases are the builder's days, a phase's goal its focus */
const lbRehabEd = (r, id, n) => ({
  id,
  n,
  about: r.intro || '',
  flags: r.flags || '',
  days: clone(r.phases).map(ph => ({ n: ph.n, focus: ph.goal || '', items: ph.items })),
});
/* Duplicate one of the coach's own, or copy one of Ember's: the copy opens in the builder, unsaved */
A.lbRDup = ({ id }) => {
  const r = lbRehabs().find(x => x.id === id);
  if (!r) return;
  closeAll();
  lbEditStart({ kind: 'rehab', p: lbRehabEd(r, '', r.custom ? r.n + ' (copy)' : r.n) });
  if (asOn() && AV.n === 'lb') {
    // with an account a copy is made at once, as a form's Duplicate does, and saves as the coach changes it
    AV.last = '';
    asSaveNow();
    return toast('A copy, saved as your own. Change it as you like.');
  }
  toast(
    r.custom
      ? 'A copy, not saved yet. Change it, then save.'
      : "A copy of Ember's, not saved yet. Change it, then save.",
  );
};
A.lbREdit = ({ id }) => {
  const r = (TR.rplans || {})[id];
  if (!r || !r.custom) return;
  closeAll();
  lbEditStart({ kind: 'rehab', p: lbRehabEd(r, r.id, r.n) });
};
function lbRehabSave(ed, days) {
  const p = ed.p,
    id = p.id || 'c' + newId(),
    was = TR.rplans[id];
  TR.rplans[id] = {
    id,
    n: p.n.slice(0, 80),
    intro: (p.about || '').trim().slice(0, 200),
    custom: true,
    ...(p.flags ? { flags: p.flags } : {}),
    phases: days.map((d, i) => ({
      n: (d.n || '').trim() || 'Phase ' + (i + 1),
      goal: (d.focus || '').trim(),
      items: d.items,
    })),
    ed: Date.now(),
  };
  saveTR();
  LB.ed = null;
  PE = null;
  LB.k = 'rehab';
  LB.open = 'r:' + id;
  render();
  const on = was ? lbOnRehab(was).length : 0;
  toast(
    on
      ? `Saved. ${lbPl(on, 'client')} keep the plan they were given; assign it again to send them this one.`
      : 'Rehab plan saved.',
    'good',
  );
}
A.lbRDel = ({ id }, el) => {
  const r = (TR.rplans || {})[id];
  if (!r || !r.custom) return;
  const on = lbOnRehab(r).length;
  if (el.dataset.sure !== '1') {
    el.dataset.sure = '1';
    el.textContent = on ? `Delete it? ${lbPl(on, 'client')} keep their copy. Tap again` : 'Tap again to delete it';
    return;
  }
  delete TR.rplans[id];
  if (TR.rehab && TR.rehab.id === id) TR.rehab = null;
  saveTR();
  LB.open = '';
  LB.k = 'rehab';
  render();
  toast('Rehab plan deleted.');
};
function lbStarters() {
  const q = LB.q.trim().toLowerCase(),
    list = TEMPLATES.filter(t => !q || (t.n + ' ' + t.about + ' ' + t.tag).toLowerCase().includes(q));
  return `${lbProgChips([])}<p class="small muted">Ready-made by Ember. Copy one to your library to make it yours, or assign it as it is.</p>${lbRowsHtml(list.map(lbRowStarter), { kind: false })}`;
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
  pbStart(ed); // a programme in blocks opens on its first
  PE = { kind: 'prog', p: ed.p }; // the exercise sheet, the blocks and the progression card all work on PE
  if (asOn()) asStart('lb'); // what it holds now is the starting point for autosave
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
    rh = ed.kind === 'rehab', // a rehab plan: phases in place of days, no weeks, tags, progression or Ember AI beside it
    w = rh ? 'phase' : 'day',
    tags = new Set(PROG_GOALS.concat(libTags(lbProgs()))),
    me = lbMe(), // a person's own programme (08vy-mybuild.js): no folders, tags or clients
    tb = pbOn(), // with an account the rows are a table (08vw-progblocks.js)
    cols = tb ? pbCols() : { tempo: false, rir: false },
    folders = tb && !wo && !me ? pfAll() : [];
  // with an account the builder saves as the coach works (08vw-autosave.js): Done in place of Save, unless it is a
  // draft from Ember AI or read from a sheet, which stays unsaved until the coach keeps it
  const auto = asFor('lb'),
    head = auto
      ? `<div class="lb-bh"><button class="link" data-act="lbEdDone">${ic('chev-l')} ${me ? 'Fitness' : wo ? 'Workouts' : rh ? 'Rehab plans' : 'Programmes'}</button><div class="row" style="gap:8px;min-width:0">${asStatusHtml('lb')}<span class="tiny muted">${wo ? '' : rh ? lbPl(p.days.length, 'phase') : lbPl(progCounts(p).sets, 'set') + ' a week'}</span><button class="btn sm ember" data-act="lbEdSave" id="lbEdSave">Done</button></div></div>`
      : `<div class="lb-bh"><button class="link" data-act="lbEdCancel">${ic('chev-l')} ${p.id ? 'Back without saving' : 'Cancel'}</button><div class="row" style="gap:8px">${lbDesk() ? (rh ? lbReadPill() : ptPill()) : ''}<span class="tiny muted">${wo ? '' : rh ? lbPl(p.days.length, 'phase') : lbPl(progCounts(p).sets, 'set') + ' a week'}</span><button class="btn sm ember" data-act="lbEdSave" id="lbEdSave">Save ${wo ? 'workout' : rh ? 'rehab plan' : 'programme'}</button></div></div>`;
  const nameIn = `<input class="inp lb-name" value="${esc(p.n)}" placeholder="${wo ? 'Name the workout' : rh ? 'Name the rehab plan' : 'Name the programme'}" data-on="lbEdName" aria-label="Name" autocomplete="off" maxlength="80">`,
    // on a phone the rest of what describes a programme folds to one line, so the days are near the top
    lean = tb && !rh && !lbDesk(),
    detWords = [
      wo ? '' : p.weeks ? lbPl(p.weeks, 'week') : 'Ongoing',
      ...(me ? [] : (p.tags || []).slice(0, 2)),
      cols.tempo && cols.rir ? 'Tempo and RIR' : cols.tempo ? 'Tempo' : cols.rir ? 'RIR' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    detBtn = lean
      ? `<button class="pb-det" data-act="pbDet" aria-expanded="${!!LB.det}"><span><b>Details</b><small>${esc(LB.det ? (me ? 'What it is for, weeks and columns' : 'What it is for, weeks, tags and columns') : detWords || 'What it is for and columns')}</small></span>${ic(LB.det ? 'chev-u' : 'chev-d')}</button>`
      : '';
  const meta =
    lean && !LB.det
      ? `<div class="lb-meta">${nameIn}${detBtn}</div>`
      : `<div class="lb-meta">${nameIn}${detBtn}
    <input class="inp" value="${esc(p.about || '')}" placeholder="${rh ? 'Who it is for, in a line (optional)' : 'What it is for, in a line (optional)'}" data-on="lbEdAbout" aria-label="What it is for" autocomplete="off" maxlength="200">
    ${wo || rh ? '' : `<div class="row lb-mrow"><label class="f lb-weeksin">${Array.isArray(p.blocks) ? 'Weeks in this block' : 'Weeks'}<input class="inp" inputmode="numeric" value="${p.weeks || ''}" placeholder="Ongoing" data-on="lbEdWeeks" aria-label="How many weeks"></label>${folders.length ? `<label class="f lb-foldin">Folder<select class="inp" data-on="pfEd" aria-label="Folder"><option value="">None</option>${folders.map(f => `<option ${cleanFolder(p.folder).toLowerCase() === f.n.toLowerCase() ? 'selected' : ''}>${esc(f.n)}</option>`).join('')}</select></label>` : ''}${me ? '' : `<div class="chips lb-tags">${[...tags].map(t => `<button class="chip-b" data-act="lbEdTag" data-t="${esc(t)}" aria-pressed="${(p.tags || []).includes(t)}">${esc(t)}</button>`).join('')}</div>`}</div>`}${tb && !rh ? pbShowHtml() : ''}</div>`;
  const days = p.days
    .map((d, i) => {
      const gs = ssGroups(d.items),
        inGroup = j => gs.some(g => j >= g.from && j <= g.to);
      return `<section class="card lb-bday ${LB.fd === i ? 'on' : ''}" data-lbz="${i}" data-act="lbFocus" data-i="${i}">
      ${wo ? '' : `<div class="lb-bdh"><input class="inp lb-dn" value="${esc(d.n)}" data-on="lbEdDay" data-i="${i}" aria-label="Name of ${w} ${i + 1}" autocomplete="off"><button class="icon-btn" data-act="lbDayMenu" data-i="${i}" aria-label="More for this ${w}">${ic('more', 'fill')}</button></div><input class="inp lb-df" value="${esc(d.focus || '')}" placeholder="${rh ? 'Goal of this phase, optional' : 'Focus, optional'}" data-on="lbEdFocus" data-i="${i}" aria-label="${rh ? 'Goal' : 'Focus'} of ${w} ${i + 1}" autocomplete="off">`}
      <div class="lb-rows ${tb ? 'pb-rows' + (cols.tempo && !rh ? ' pb-tp' : '') + (cols.rir && !rh ? ' pb-ri' : '') + (rh ? ' pb-rhb' : '') : ''}">${d.items.length ? (tb ? pbHeadHtml() : `<div class="lb-row lb-rh" aria-hidden="true"><span></span><span>Exercise</span><span>Sets</span><span>Reps</span><span class="lb-rest">Rest, s</span><span></span></div>`) : ''}${
        (tb
          ? pbRowsHtml(d, i, rh)
          : d.items
              .map(
                (it, j) =>
                  `<div class="lb-row ${inGroup(j) ? 'ss' : ''} ${ptMarked(it) ? 'pt-chg' : ''}" draggable="true" data-lbd="${i}:${j}">
          <span class="lb-grip" aria-hidden="true"></span>
          <button class="lb-rn" data-act="peItem" data-i="${i}" data-j="${j}" title="Tempo, effort, load, swaps, note">${ptMarked(it) ? `<span class="pt-nmw"><span class="pt-nml">${ssTag(d.items, j)}<span class="ell">${esc(exn(it))}</span></span><span class="pt-chgw">Changed</span></span>` : `${ssTag(d.items, j)}<span class="ell">${esc(exn(it))}</span>`}</button>
          <label class="lb-in"><input class="inp" inputmode="numeric" value="${it.sets}" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="sets" aria-label="Sets of ${esc(exn(it))}"></label>
          <label class="lb-in"><input class="inp" value="${esc(it.reps)}" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="reps" aria-label="Reps of ${esc(exn(it))}"></label>
          <label class="lb-in lb-rest"><input class="inp" inputmode="numeric" value="${it.rest || 0}" data-on="lbEdIt" data-i="${i}" data-j="${j}" data-f="rest" aria-label="Rest after ${esc(exn(it))}, seconds"></label>
          <span class="lb-ra">${d.items[j + 1] && !rh ? `<button class="icon-btn lb-pair" data-act="lbPair" data-i="${i}" data-j="${j}" aria-pressed="${!!it.ss}" aria-label="${it.ss ? 'Undo the superset with the next' : 'Superset with the next'}" title="${it.ss ? 'Undo the superset' : 'Superset with the next'}">${ic('link')}</button>` : ''}<button class="icon-btn" data-act="lbRm" data-i="${i}" data-j="${j}" aria-label="Remove ${esc(exn(it))}">${ic('x')}</button></span></div>`,
              )
              .join('')) ||
        `<p class="lb-drop small muted">${lbDesk() ? 'Drag exercises here, or add one.' : 'Nothing here yet. Add an exercise to start.'}</p>`
      }</div>
      <div class="lb-adds"><button class="addline" data-act="lbAdd" data-i="${i}">${ic('plus')} Add an exercise</button>${tb && !rh ? `<button class="addline pb-fin" data-act="pbFin" data-i="${i}">${ic('timer')} Add a finisher</button><button class="addline pb-fin" data-act="pbSim" data-i="${i}">${ic('flag')} Add a race simulation</button>` : ''}</div>${rh ? '' : peBlockLinks(d, i)}</section>`;
    })
    .join('');
  // with an account Ember AI sits beside the days (08vt-progtalk.js): a panel on a computer, a bar at the foot on a phone
  const talk = ptOn() && !rh,
    desk = lbDesk(),
    pill = rh ? lbReadPill() : ptPill();
  return `<div id="lbBuild" class="${talk && !desk ? 'pt-phone' : ''} ${tb ? 'pb' : ''}">${head}${!desk && pill ? `<div class="pt-pillrow">${pill}</div>` : ''}${meta}${tb ? pbTabsHtml(p, wo) : ''}
    ${rh ? `<p class="tiny muted" id="lbRehabNote">${REHAB_NOTE}${ed.read ? ' Ember AI laid this out from the sheet as written: check every exercise, set and rep against the original before you save.' : ''}</p>` : ''}
    <div class="lb-bwrap ${talk && desk && ptT(ed).side === 'ai' ? 'pt-wide' : ''}"><div class="lb-bdays">${days}${wo ? '' : `<button class="card lb-addday" data-act="lbAddDay">${ic('plus')} Add a ${w}</button>`}</div>${talk && desk ? ptSide() : lbPanel()}</div>
    ${wo || rh ? '' : ruleCard(p)}
    <p class="tiny muted">${lbDesk() ? `Drag a row to move it, within a ${w} or to another${tb ? '; drop it on a block to add it to the block' : ''}. ` : ''}${tb ? (me ? 'Your workout shows only the fields you fill in.' : 'Your client sees only the fields you fill in.') + ' The link button groups a row with the next, and the three dots on a row or a block hold everything else you can do to it.' : `Tap an exercise's name for tempo, effort, a share of their best, swaps, a note and your demo. ${rh ? '' : ' The link button pairs it with the next as a superset.'}`}</p>${talk && !desk ? ptDock() : ''}</div>`;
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
    <p class="tiny muted">${lbDesk() ? `Drag one onto a ${LB.ed.kind === 'rehab' ? 'phase' : 'day'}, or press + to add it to ` : 'Press + to add it to '}<b>${esc(day ? day.n : '')}</b>.</p>
    <div class="lb-xl" id="lbXl">${list.map(e => `<div class="lb-x" draggable="true" data-lbx="${esc(e.id)}"><span class="grow"><span class="small ell" style="display:block">${esc(e.n)}</span><span class="tiny muted">${guided() ? esc(exLine(e)) : GROUPS[e.g] || ''}${e.mine ? ' · yours' : ''}</span></span><button class="icon-btn" data-act="lbAddX" data-id="${esc(e.id)}" aria-label="Add ${esc(e.n)}">${ic('plus')}</button></div>`).join('') || `<p class="small muted">Nothing matches. <button class="link" data-act="cxNew">Add it as your own</button></p>`}</div></aside>`;
}
const lbNewItem = id => ({
  ex: id,
  sets: 3,
  reps: exg(id) === 'mobility' ? '30s' : isLift(id) && !(LB.ed && LB.ed.kind === 'rehab') ? '8-12' : '10',
  rest: isLift(id) && !(LB.ed && LB.ed.kind === 'rehab') ? 90 : 30,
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
  if (pbEdit(it, f, v)) return;
  if (f === 'sets') it.sets = clamp(r0(num(v, it.sets)), 1, 12);
  else if (f === 'rest') it.rest = clamp(r0(num(v)), 0, 900);
  else if (v) it.reps = v.slice(0, 16);
};
I.pfEd = el => {
  const f = cleanFolder(el.value);
  f ? (LB.ed.p.folder = f) : delete LB.ed.p.folder;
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
  if (guided()) {
    // the group it was in stays sound, and a clock it carried stays with the group
    d.items.splice(+j, 0, it);
    const was = clone(d.items);
    takeRow(d.items, +j);
    render();
    return pbUndoable(+i, was, exn(it) + ' removed.');
  } else if (d.items[+j - 1] && !d.items[+j]) delete d.items[+j - 1].ss; // nothing left to pair with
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
  const d = LB.ed.p.days[+i],
    it = d.items[+j];
  if (!it) return;
  if (guided()) {
    // one Group control: with the next row it makes a superset, beside a block it joins the block
    if (it.ss) {
      delete it.ss;
      tidyRows(d.items);
    } else if (!groupJoin(d.items, +j)) return;
    return render();
  }
  if (it.ss) delete it.ss;
  else it.ss = 1;
  render();
};
A.lbAddDay = () => {
  const ds = LB.ed.p.days;
  ds.push({ n: (LB.ed.kind === 'rehab' ? 'Phase ' : 'Day ') + (ds.length + 1), focus: '', items: [] });
  LB.fd = ds.length - 1;
  render();
};
A.lbDayMenu = ({ i }) => {
  const ds = LB.ed.p.days,
    w = LB.ed.kind === 'rehab' ? 'phase' : 'day';
  openSheet(
    `${sh(esc(ds[+i].n))}<div class="sheet-b"><div class="list"><button class="res" data-act="lbDayCopy" data-i="${i}"><span class="n">Copy this ${w}</span><span class="s">A new ${w} with the same exercises, after the last</span></button>${+i > 0 ? `<button class="res" data-act="lbDayMove" data-i="${i}" data-by="-1"><span class="n">Move it earlier</span></button>` : ''}${+i < ds.length - 1 ? `<button class="res" data-act="lbDayMove" data-i="${i}" data-by="1"><span class="n">Move it later</span></button>` : ''}${ds.length > 1 ? `<button class="res" data-act="lbDayDel" data-i="${i}"><span class="n" style="color:var(--bad)">Remove this ${w}</span></button>` : ''}</div></div>`,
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
  LB.open = ed && ed.p.id ? (ed.kind === 'wo' ? 'w:' : ed.kind === 'rehab' ? 'r:' : 'p:') + ed.p.id : '';
  render();
};
A.lbEdSave = () => {
  if (asFor('lb')) return A.lbEdDone(); // with an account it was saved as the coach worked: Save is Done
  const ed = LB.ed,
    p = ed.p;
  p.n = (p.n || '').trim();
  if (!p.n) {
    const n = $('.lb-name');
    if (n) n.focus();
    return toast('Give it a name.');
  }
  if (guided() && ed.kind === 'prog' && Array.isArray(p.blocks)) {
    pbSync();
    const empty = p.blocks.find(b => !b.days.some(d => d.items.length));
    if (empty) return toast(empty.n + ' has no exercises yet. Add one, or remove the block.');
  }
  const days = p.days.filter(d => d.items.length);
  if (!days.length) return toast('Add at least one exercise.');
  if (ed.kind === 'rehab') return lbRehabSave(ed, days);
  if (guided()) pbCleanDays(days);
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
  if (guided()) pbSaveBlocks(p);
  p.about = (p.about || '').trim();
  if (!p.id) p.id = newId();
  saveProg(p);
  saveTR();
  progChanged(p.id); // a coach's clients on this programme can be sent the change
  LB.ed = null;
  PE = null;
  LB.open = 'p:' + p.id;
  render();
  toast('Programme saved.', 'good');
};

/* Done, with an account: what is waiting is saved, then the builder closes. A programme's clients are offered the
   change as before; a rehab plan's keep the one they were given. Otherwise Undo puts it back as it was opened. */
A.lbEdDone = async () => {
  const ed = LB.ed;
  if (!ed) return;
  const r = await asDone(),
    p = ed.p,
    id = p.id;
  LB.ed = null;
  PE = null;
  if (ed.kind === 'rehab') LB.k = 'rehab';
  LB.open = id ? (ed.kind === 'wo' ? 'w:' : ed.kind === 'rehab' ? 'r:' : 'p:') + id : '';
  render();
  if (!r.changed || !id) return;
  const word = ed.kind === 'wo' ? 'Workout' : ed.kind === 'rehab' ? 'Rehab plan' : 'Programme',
    c = ed.kind === 'prog' && ed.cid ? getClient(ed.cid) : null;
  if (c) {
    // built from a client's page: one tap gives it to them, as Save offered (08vt-progtalk.js)
    PTG = { cid: c.id, id };
    return toast('Programme saved.', 'good', { label: 'Assign to ' + c.name.split(' ')[0], act: 'ptGive' });
  }
  if (
    ed.kind === 'prog' &&
    Object.values(CO.clients || {}).some(c => c.progId === id && c.kind !== 'sample' && !c.arch)
  )
    return progChanged(id);
  const was = ed.kind === 'rehab' && AS_UNDO && AS_UNDO.orig,
    on = was ? lbOnRehab(was).length : 0;
  if (on)
    return toast(
      `Saved. ${lbPl(on, 'client')} keep the plan they were given; assign it again to send them this one.`,
      'good',
    );
  asUndoToast(word + ' saved.');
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
/* the row under the pointer, and whether the pointer is in its lower half (the header row is not a place) */
function lbDropRow(e) {
  const row = e.target instanceof Element ? /** @type {HTMLElement} */ (e.target.closest('.lb-row[data-lbd]')) : null;
  if (!row) return { row: null, after: false };
  const r = row.getBoundingClientRect();
  return { row, after: guided() && e.clientY > r.top + r.height / 2 };
}
document.addEventListener('dragover', e => {
  const z = lbDropDay(e);
  if (!z) return;
  e.preventDefault();
  $$('.lb-over').forEach(x => x !== z && x.classList.remove('lb-over'));
  z.classList.add('lb-over');
  const { row, after } = lbDropRow(e);
  $$('.lb-before, .lb-after').forEach(x => x.classList.remove('lb-before', 'lb-after'));
  if (row) row.classList.add(after ? 'lb-after' : 'lb-before');
  $$('.pb-g.pb-over').forEach(x => x.classList.remove('pb-over'));
  const box = !row && e.target instanceof Element ? e.target.closest('.pb-g') : null;
  if (box) box.classList.add('pb-over');
});
document.addEventListener('drop', e => {
  const z = lbDropDay(e);
  if (!z) return;
  e.preventDefault();
  const { row, after } = lbDropRow(e),
    td = +z.dataset.lbz,
    ds = LB.ed.p.days,
    from = LBDRAG;
  LBDRAG = '';
  if (!ds[td]) return;
  // dropped on a block's heading or its foot, it goes to the end of that block
  const box =
      !row && guided() && e.target instanceof Element
        ? /** @type {HTMLElement} */ (e.target.closest('.pb-g[data-pbz]'))
        : null,
    bj = box ? +box.dataset.pbz.split(':')[1] : -1,
    j = row ? +row.dataset.lbd.split(':')[1] : bj,
    at = row ? j + (after ? 1 : 0) : box ? bj + 1 : ds[td].items.length;
  if (guided()) {
    // dropped on a row that is done with others, it joins them: after any of them, or before any but the first
    const g = row ? groupOf(ds[td].items, j) : null,
      join = box ? true : !!g && (after || j > g.from);
    if (from.startsWith('x:')) placeRow(ds[td].items, at, lbNewItem(from.slice(2)), join);
    else {
      const [fd, fi] = from.slice(2).split(':').map(Number);
      LB.ed.p.days = moveRow(ds, fd, fi, td, at, join);
      PE.p = LB.ed.p;
    }
  } else if (from.startsWith('x:')) ds[td].items.splice(at, 0, lbNewItem(from.slice(2)));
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
  $$('.lb-over, .lb-before, .lb-after, .dragging, .pb-over').forEach(x =>
    x.classList.remove('lb-over', 'lb-before', 'lb-after', 'dragging', 'pb-over'),
  );
});

/* ================= which Library page to draw for a tab =================
   The tabs are the ones the Library has always had (library, ltrain, recipes, pkgs, vault; learn is kept for old
   links): a shelf is a tab plus which kind it shows. lbFrame (08vs-shelves.js) puts the list of shelves beside it
   on a computer. */
function lbView(tab) {
  lbWant();
  if (tab === 'learn') tab = LB.learn === 'vault' ? 'vault' : 'pkgs';
  const inner =
    tab === 'ltrain'
      ? lbTraining()
      : tab === 'recipes'
        ? `<div class="lb-in-area">${ktPage()}</div>`
        : tab === 'vault'
          ? `<div class="lb-in-area">${libVaultPage()}</div>`
          : tab === 'pkgs'
            ? `<div class="lb-in-area">${pkgPage()}</div>`
            : lbEverything();
  return lbFrame(tab, inner);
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
