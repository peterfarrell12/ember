/* Autosave in the coach's builders (Cillian's feedback, piece C14; the rules are in autosave.js).

   One engine for every builder. A builder is described once below (AS_B): what it is working on (`obj`), whether
   it is on the screen (`shown`), what it would save (`snap`, as JSON), whether that is a draft from Ember AI not
   yet kept (`ai`), whether a save would reach a client at once (`live`), and how to write it (`write`). The engine
   notices a change from any tap, key or drop, waits a moment, and writes; the builder's header says Saving… and
   then Saved (`asStatusHtml`, kept up to date by `asPaint`).

   With an account only (`guided()`): the device-only tests keep the prototype's Save buttons. */

const AV = {
  n: '',
  obj: null,
  key: '',
  last: '',
  base: '',
  orig: null,
  fresh: false,
  st: '',
  t: 0,
  busy: false,
  again: false,
  at: 0,
};
let AS_DRAFTS = null; // the coach's own drafts, by key: { at, snap }

/* ---------- the builders ---------- */
const AS_B = {
  /* programmes, workouts and rehab plans: one builder (08vn-library.js), kept in the coach's own records */
  lb: {
    obj: () => LB.ed,
    shown: () => !!LB.ed && (S.tab === 'ltrain' || S.tab === 'pbuild'),
    key: ed => asKey('lb' + ed.kind, ed.p.id),
    ai: ed => !!(ed.ai || ed.read),
    empty: ed => !(ed.p.n || '').trim() && !ed.p.days.some(d => d.items.length),
    live: () => false,
    snap: ed => JSON.stringify(lbShape(ed)),
    orig: ed => lbStored(ed),
    write: ed => lbWrite(ed),
    undo: (ed, orig) => lbPutBack(ed, orig),
  },
  /* forms, on the Forms page or in the sheet opened from a client (08m-forms.js, 08vn-forms.js) */
  form: {
    obj: () => FE,
    shown: () => !!FE && !!$('#feTitle'),
    key: f => asKey('form', f.id),
    ai: f => !!(f.ai || f.rd),
    empty: f => {
      const c = feClean(f);
      return !c.title && !c.qs.length;
    },
    live: () => false,
    sync: () => {
      if ($('#feTitle')) feKeep();
    },
    snap: f => JSON.stringify({ k: f.kind, ...feClean(f) }),
    orig: f => (f.id ? clone((FORMS || []).find(x => x.id === f.id) || null) : null),
    write: f => feWrite(f),
    undo: (f, orig) => {
      if (orig) {
        Store.put('forms', orig.id, orig);
        FORMS = (FORMS || []).filter(x => x.id !== orig.id).concat([orig]);
      } else if (f.id) {
        Store.del('forms', f.id);
        FORMS = (FORMS || []).filter(x => x.id !== f.id);
      }
    },
  },
  /* meal plans (08vn-mealplans.js): a Library item on the server, live for whoever has it */
  menu: {
    server: true,
    obj: () => MP.ed,
    shown: () => !!MP.ed && !!$('#mpT'),
    key: ed => asKey('menu', ed.id),
    ai: ed => ed.drafted != null || !!ed.read,
    empty: ed => !ed.title && !(ed.b.days || []).some(d => (d.meals || []).length),
    live: ed => asReaches(ed.id),
    sync: () => mpSync(),
    snap: ed => JSON.stringify({ t: ed.title, b: planClean(ed.b) }),
    write: async ed => {
      const body = planClean(ed.b);
      if (JSON.stringify(body).length > 110000) throw new Error('too large');
      await asItemPut(ed, 'menu', ed.title || 'Untitled meal plan', body);
    },
    load: (ed, snap) => {
      const d = JSON.parse(snap);
      ed.title = d.t;
      ed.b = { ...ed.b, ...d.b };
    },
  },
  /* packages (08vl-packages.js): a Library item on the server, live for whoever is on it */
  pkg: {
    server: true,
    obj: () => PKG.ed,
    shown: () => !!PKG.ed && !!$('#pkT'),
    key: ed => asKey('pkg', ed.id),
    ai: ed => !!ed.ai,
    empty: ed => !ed.title && !ed.steps.length,
    live: ed => asReaches(ed.id) || (!!ed.id && (CO.starter || {}).pkg === ed.id),
    sync: () => pkgKeep(),
    snap: ed => JSON.stringify({ t: ed.title, b: pkgBodyOf(ed) }),
    write: async ed => {
      const body = pkgBodyOf(ed);
      if (JSON.stringify(body).length > PKG_BODY_MAX) throw new Error('too large');
      await asItemPut(ed, 'package', ed.title || 'Untitled phase', body);
    },
    load: (ed, snap) => {
      const d = JSON.parse(snap),
        b = pkgClean(d.b);
      Object.assign(ed, b, { title: d.t, steps: b.steps.map(s => ({ ...s })), wk: { ...b.wk } });
    },
  },
  /* a coach's page on the web (08vu-webpage.js): a draft page is written as the coach works; a published one is
     public, so its changes are kept as the coach's own draft until Publish changes */
  page: {
    server: true,
    obj: () => (typeof WPE !== 'undefined' && WPE.on ? WPE : null),
    shown: () => !!$('#wpEd'),
    key: () => asKey('page', 'me'),
    ai: o => !!o.ai,
    empty: () => false,
    live: () => wpEdLive(),
    sync: () => wpKeep(),
    snap: () => JSON.stringify(wpPatch()),
    // a draft remembers the page it was made from, so only what the coach changed is ever laid over a newer one
    kept: s => JSON.stringify({ ...JSON.parse(s), _b: WPE.base }),
    write: () => wpWrite(wpPatch()),
    load: (ed, snap) => wpTake(JSON.parse(snap)),
    draftWords: 'Your published page has not changed',
  },
};
const asOn = () => guided();
/* whether autosave is what this builder does now: with an account, and not a draft from Ember AI */
function asFor(n) {
  const b = AS_B[n],
    o = b && b.obj();
  return asOn() && !!o && !b.ai(o);
}
/* someone has this item: it is sent to everyone, or to someone directly */
function asReaches(id) {
  if (!id) return false;
  const it = (LIB.items || []).find(x => x.id === id);
  return !!(it && it.to_all) || (LIB.sends || []).some(s => s.item_id === id && s.direct);
}
/* a Library item written as the coach works: never sent to anyone here (only Done or Update for clients sends) */
async function asItemPut(ed, kind, title, body) {
  const api = await cgApi();
  if (ed.id) await api.itemSet(ed.id, { title, body });
  else {
    const pos = (LIB.items || []).reduce((m, x) => Math.max(m, x.pos), 0) + 1;
    ed.id = (await api.itemsAdd([{ kind, title, body, folder: '', pinned: false, to_all: false, pos }]))[0].id;
  }
  const it = (LIB.items || []).find(x => x.id === ed.id);
  if (it) Object.assign(it, { title, body });
  else await libRefresh();
}

/* ---------- the programme builder's records ---------- */
/* what the builder would save: days with nothing in them are left out (all of them kept if none has anything) */
function lbShape(ed) {
  const p = ed.p,
    full = p.days.filter(d => d.items.length),
    days = (full.length ? full : p.days).map(d => ({
      ...d,
      n: (d.n || '').trim() || (ed.kind === 'rehab' ? 'Phase' : 'Day'),
    }));
  return { ...p, n: (p.n || '').trim(), about: (p.about || '').trim(), days };
}
function lbStored(ed) {
  const id = ed.p.id;
  if (!id) return null;
  if (ed.kind === 'wo') return clone(lbWos().find(b => b.id === id) || null);
  if (ed.kind === 'rehab') return clone(TR.rplans[id] || null);
  return clone(S.progs[id] || null);
}
function lbWrite(ed) {
  const p = ed.p,
    s = lbShape(ed),
    n = s.n || 'Untitled ' + (ed.kind === 'wo' ? 'workout' : ed.kind === 'rehab' ? 'rehab plan' : 'programme');
  if (ed.kind === 'wo') {
    if (!p.id) p.id = 'b' + newId();
    const w = {
      id: p.id,
      n: n.slice(0, 80),
      about: s.about,
      items: clone(s.days[0] ? s.days[0].items : []),
      ed: Date.now(),
    };
    CO.blocks = lbWos()
      .filter(b => b.id !== p.id)
      .concat([w]);
    saveCO();
    return;
  }
  if (ed.kind === 'rehab') {
    if (!p.id) p.id = 'c' + newId();
    TR.rplans[p.id] = {
      id: p.id,
      n: n.slice(0, 80),
      intro: s.about.slice(0, 200),
      custom: true,
      ...(p.flags ? { flags: p.flags } : {}),
      phases: s.days.map((d, i) => ({
        n: d.n || 'Phase ' + (i + 1),
        goal: (d.focus || '').trim(),
        items: clone(d.items),
      })),
      ed: Date.now(),
    };
    saveTR();
    return;
  }
  if (!p.id) p.id = newId();
  saveProg({ ...clone(s), id: p.id, n });
  saveTR();
}
function lbPutBack(ed, orig) {
  const id = ed.p.id;
  if (!id) return;
  if (ed.kind === 'wo') {
    CO.blocks = lbWos()
      .filter(b => b.id !== id)
      .concat(orig ? [orig] : []);
    saveCO();
  } else if (ed.kind === 'rehab') {
    if (orig) TR.rplans[id] = orig;
    else delete TR.rplans[id];
    saveTR();
  } else if (orig) {
    saveProg(orig);
    saveTR();
  } else {
    delete S.progs[id];
    Store.del('programs', id);
    saveTR();
  }
}

/* ---------- forms ---------- */
/* what a form saves as: the title and the questions that have words, cleaned as Save always cleaned them */
function feClean(f) {
  return {
    title: (f.title || '').trim().slice(0, 60),
    qs: f.qs
      .map(qNorm)
      .filter(q => q.t.trim())
      .map(({ ai, ...q }) => secClean(q))
      .map(q => (q.f && f.kind === 'consult' && FORM_LINKS[q.f] ? { ...q, ...linkQuestion(q.f, q) } : q))
      .map(q => {
        if (f.kind !== 'consult' || !FORM_LINKS[q.f]) delete q.f;
        return q;
      }),
  };
}
function feWrite(f) {
  const c = feClean(f);
  if (!f.id) f.id = newId();
  const rec = { ...clone(f), title: c.title || 'Untitled form', qs: c.qs, at: today() };
  delete rec.ai;
  delete rec.rd;
  Store.put('forms', f.id, rec);
  FORMS = (FORMS || []).filter(x => x.id !== f.id).concat([rec]);
  FORMS.sort((a, b) => (a.title < b.title ? -1 : 1));
  if (FEH === 'page' && FMV.id === 'new') {
    FMV.id = f.id; // the page now shows the saved form, Who gets it and all
    $$('#fmTabs button').forEach(b => (b.disabled = false));
  }
}

/* ---------- the coach's drafts of items clients have ---------- */
async function asDraftsLoad() {
  if (AS_DRAFTS || !Store.durable) return AS_DRAFTS || {};
  const m = {};
  try {
    for (const d of await Store.list('drafts')) if (d && d.key) m[d.key] = d;
  } catch (e) {}
  AS_DRAFTS = m;
  return m;
}
function asDraftPut(key, snap) {
  const d = { key, at: Date.now(), snap };
  (AS_DRAFTS || (AS_DRAFTS = {}))[key] = d;
  Store.put('drafts', key, d);
}
function asDraftDrop(key) {
  if (!AS_DRAFTS || !AS_DRAFTS[key]) return;
  delete AS_DRAFTS[key];
  Store.del('drafts', key);
}
/* opening a meal plan or a package that has a draft of the coach's own: the draft is what opens */
function asDraftInto(n, ed) {
  const b = AS_B[n],
    key = b.key(ed),
    d = asOn() && AS_DRAFTS && AS_DRAFTS[key],
    now = b.snap(ed);
  if (!d || !asDraftWorth(d, now)) {
    if (d) asDraftDrop(key);
    return false;
  }
  try {
    b.load(ed, d.snap);
  } catch (e) {
    return false;
  }
  asStart(n, { base: now, st: 'draft', at: d.at });
  return true;
}

/* ---------- the engine ---------- */
/* a builder has opened: what it holds now is the starting point, and is not saved until it changes */
function asStart(n, o = {}) {
  const b = AS_B[n],
    ed = b.obj();
  if (!ed) return;
  // read the screen only into the object it already shows: a builder just switched to another object (a copy,
  // another form) may still have the old one on the screen while it is being drawn
  if (b.sync && b.shown() && AV.obj === ed) b.sync();
  const now = b.snap(ed),
    orig = b.orig ? b.orig(ed) : null;
  Object.assign(AV, {
    n,
    obj: ed,
    key: b.key(ed),
    base: o.base || now,
    last: o.base || now,
    orig,
    fresh: !ed.id && !(ed.p && ed.p.id),
    st: o.st || (orig || ed.id ? 'saved' : 'wait'),
    at: o.at || 0,
    busy: false,
    again: false,
  });
  clearTimeout(AV.t);
}
/* which builder is in front: the one already started, else the first on the screen */
function asWhich() {
  if (AV.n && AS_B[AV.n].obj() === AV.obj && AV.obj) return AV.n;
  for (const n of ['page', 'pkg', 'menu', 'form', 'lb'])
    if (AS_B[n].shown()) {
      asStart(n);
      return '';
    }
  return '';
}
function asPoke() {
  if (!asOn()) return;
  clearTimeout(AV.t);
  const n = AV.n || '';
  AV.t = setTimeout(asTick, n && AS_B[n].server ? AS_WAIT_SERVER : AS_WAIT);
}
async function asTick() {
  const n = asWhich();
  if (!n) return;
  const b = AS_B[n],
    ed = AV.obj;
  if (AV.busy) {
    AV.again = true;
    return;
  }
  if (b.sync && b.shown()) b.sync();
  const s = b.snap(ed);
  if (!asChanged(s, AV.last)) return;
  const where = asWhere({ ai: b.ai(ed), live: !!b.live(ed), empty: b.empty(ed) });
  if (where === 'none') return;
  AV.busy = true;
  AV.st = 'saving';
  asPaint();
  try {
    if (where === 'item') {
      await b.write(ed);
      asDraftDrop(AV.key);
      AV.key = b.key(ed); // a new item has its id now
      AV.st = 'saved';
    } else {
      asDraftPut(AV.key, b.kept ? b.kept(s) : s);
      AV.st = 'draft';
      AV.at = Date.now();
    }
    AV.last = s;
  } catch (e) {
    if (b.server && ed.id) asDraftPut(AV.key, b.kept ? b.kept(s) : s); // kept on the coach's account until Ember can be reached
    AV.st = 'off';
  }
  AV.busy = false;
  asPaint();
  if (AV.again) {
    AV.again = false;
    asPoke();
  }
}
/* save what is waiting now, before the builder closes or the coach presses Done */
async function asFlush() {
  clearTimeout(AV.t);
  for (let i = 0; i < 20 && AV.busy; i++) await new Promise(r => setTimeout(r, 100));
  await asTick();
}
/* the same, at once, for a builder kept in the coach's own records (not a meal plan or a package) */
function asSaveNow() {
  const n = AV.n,
    ed = AV.obj;
  if (!n || !ed || AS_B[n].server || AS_B[n].obj() !== ed || AV.busy) return;
  const b = AS_B[n];
  if (b.sync && b.shown()) b.sync();
  const s = b.snap(ed);
  if (!asChanged(s, AV.last) || asWhere({ ai: b.ai(ed), live: false, empty: b.empty(ed) }) !== 'item') return;
  clearTimeout(AV.t);
  b.write(ed);
  AV.key = b.key(ed);
  AV.last = s;
  AV.st = 'saved';
}
/* a builder's sheet is closing: whatever was changed in the last moment is saved too */
const asBeforeClose = () => {
  if (AV.n && AS_B[AV.n].shown()) asFlush();
};
['input', 'change', 'click', 'drop', 'dragend', 'keyup'].forEach(ev => document.addEventListener(ev, asPoke, true));

/* ---------- what the header says ---------- */
function asWordsNow() {
  if (AV.st === 'draft' && AV.at)
    return `Draft saved ${asWhen(AV.at)}. ${(AS_B[AV.n] && AS_B[AV.n].draftWords) || 'Clients still have the last version'}`;
  return asWords(AV.st);
}
function asStatusHtml(n) {
  if (!asFor(n)) return '';
  if (AV.n !== n || AV.obj !== AS_B[n].obj()) asStart(n);
  return `<span class="as-st" id="asSt" role="status" aria-live="polite" data-st="${AV.st}">${esc(asWordsNow())}</span>`;
}
function asPaint() {
  const el = $('#asSt');
  if (el) {
    el.textContent = asWordsNow();
    el.dataset.st = AV.st;
  }
  const up = $('#asUpd');
  if (up) up.hidden = AV.st !== 'draft';
  // My page has the button that publishes them beside it, there only while something waits
  const go = $('#wpGo[data-wait]');
  if (go) go.hidden = AV.st !== 'draft';
}

/* ---------- Done ---------- */
/* Done in a builder: what is waiting is saved, and the coach is told so, with Undo where the item is the coach's
   own record. Returns what changed since it was opened. */
async function asDone() {
  await asFlush();
  const b = AS_B[AV.n],
    ed = AV.obj,
    changed = !!ed && asChanged(b.snap(ed), AV.base),
    out = { changed, fresh: AV.fresh, live: !!(ed && b.live(ed)), draft: AV.st === 'draft' };
  if (changed && b.undo) AS_UNDO = { n: AV.n, ed, orig: AV.orig };
  AV.n = '';
  AV.obj = null;
  return out;
}
let AS_UNDO = null;
const asUndoToast = words => toast(words, 'good', AS_UNDO ? { label: 'Undo', act: 'asUndo' } : undefined);
A.asUndo = () => {
  const u = AS_UNDO;
  AS_UNDO = null;
  if (!u) return;
  AS_B[u.n].undo(u.ed, u.orig);
  render();
  toast(u.orig ? 'Put back as it was.' : 'Removed.');
};
/* a meal plan or a package that clients have: the draft goes to them */
A.asUpdate = () => (AV.n === 'menu' ? A.mpSave() : AV.n === 'pkg' ? A.pkgSave() : null);
/* going to another page from the side bar or the tab bar: what was typed a moment ago is saved first */
{
  const toTab = A.tab;
  A.tab = (d, el, e) => {
    if (asOn()) asSaveNow();
    mqLeave();
    // Marketing pressed while it is open goes back to its front page
    if (d.tab === 'mkt' && el && S.tab === 'mkt' && mnOn()) {
      Object.assign(MK, { v: 'home', ed: null, rep: null });
      Object.assign(MQ, { id: '', all: false });
    }
    return toTab(d, el, e);
  };
}
