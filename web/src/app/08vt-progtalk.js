/* ================= building a programme or a workout by talking to Ember AI =================
   Owner's request, 6 December 2026 ("should be more working in unison with ai, being able to talk to it about
   creating a programme"), and his approval the same day of "Library with Ember AI: the plan"
   (https://claude.ai/artifact/GnQVWE3mwbimAa9gZXyqhR). Round 1: programmes and workouts, for a coach in the
   Library and for a person on their own Train tab. With an account only (ptOn); the device-only tests keep the
   New menu and the drop-down form.

   Three parts:
   - the box on the Library (ptAskHtml): say what you want, and it opens in the builder already drafted;
   - Ember AI beside the builder (ptSide, ptPanel; a bar at the foot on a phone, ptDock): ask for a change and
     it is made in the programme on the page, each changed exercise marked until it is saved, with Undo;
   - the same conversation for a person's own programme, in a sheet (A.progAI, pmDraw).

   The rules (progtalk.js has the ones that can be tested on their own):
   - Ember AI prepares and the person decides: nothing is saved until they save, and nothing reaches a client
     until the coach assigns it. A draft says "Drafted by Ember AI, not saved" until then.
   - Each turn Ember AI gives the whole programme back; what changed is worked out here by comparing (talkDiff),
     never taken from what it says it did.
   - Only exercises in the library, and the coach's own: one it names that is not there is left out, and the
     reply says so (talkMerge, ptFind). Nothing is added to the coach's own exercises.
   - What is sent: the person's words, the draft's days (talkDraft: no tempo, swaps, cues or anything else a
     coach put on an exercise), the last few turns, and the exercise list (for a change, only the part that
     could fit, talkCatalog). Never a client's diary, sessions or figures. Built from a client's page, the words
     start from the coach's own training note on that client (tpOf), which the coach can change before sending.
   - Working around an area is general guidance: the panel says it is not a diagnosis or a rehab plan.
   - Each turn is one request against the day's allowance, as any other Ember AI request. */
const ptOn = () => guided() && !!AI.sample;
/* the Library's box: what has been typed, kept while the page is redrawn */
const PTA = { t: '' };
/* a person's own programme being talked into shape (the Train tab's sheet) */
let PM = null;

/* the conversation that goes with whatever is being built: the Library's editor, or a person's own sheet */
function ptT(h) {
  if (!h.talk) h.talk = { turns: [], hist: [], marks: new WeakSet(), busy: false, t: '', side: 'x' };
  return h.talk;
}
const ptHold = () => (PM && $('#pmBody') ? PM : LB.ed);
/* every exercise Ember AI may pick from: the library's and the coach's own */
const ptLib = () => xbAll().map(e => ({ id: e.id, n: e.n, g: e.g, eq: e.eq || 'other' }));
/* the library's id for what Ember AI named, or nothing: by id first, then by its name and nothing looser */
function ptFind(ex, name) {
  if (ex && (EXS[ex] || TR.cx[ex])) return ex;
  const hit = exNamed(name) || exNamed(ex),
    own = low => Object.keys(TR.cx).find(id => (TR.cx[id].n || '').trim().toLowerCase() === low);
  return hit
    ? hit.id
    : own(
        String(name || ex || '')
          .trim()
          .toLowerCase(),
      ) || '';
}

/* ---------- one turn ---------- */
async function ptSay(h, text, redraw) {
  const T = ptT(h);
  text = String(text || '').trim();
  if (T.busy || !text) return;
  if (!AI.sample) return toast('Ember AI is not available in this view.');
  const wo = h.kind === 'wo',
    who = h === PM ? 'me' : 'coach',
    draft = talkDraft(h.p),
    first = draft === 'none';
  T.turns.push({ who: 'me', t: text.slice(0, TALK_ASK_MAX) });
  T.busy = true;
  T.t = '';
  redraw();
  try {
    const r = programmeTalkCheck(
      await AI.sample.json(
        [
          'programme_talk',
          {
            kind: wo ? 'workout' : 'programme',
            who,
            ask: text.slice(0, TALK_ASK_MAX),
            talk: talkHistory(T.turns.slice(0, -1), who === 'me' ? 'Person' : 'Coach'),
            draft,
            catalog: talkCatalogText(talkCatalog(ptLib(), h.p, text), k => EQUIP[k] || 'other'),
          },
        ],
        { cache: false, modelTier: 'default' },
      ),
    );
    if (ptHold() !== h) return; // they left while it was being written
    if (!r) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
    if ('q' in r) T.turns.push({ who: 'ai', t: r.q, q: 1 });
    else {
      const before = clone(h.p),
        { p: next, left } = talkMerge(h.p, r, ptFind);
      if (wo) {
        next.days = next.days.slice(0, 1);
        if (!before.rule) delete next.rule; // one session has no week to week
      }
      if (!next.days.length) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
      const d = talkDiff(before, next, exn);
      h.p = next;
      if (h === LB.ed) {
        PE = { kind: 'prog', p: next };
        LB.fd = Math.min(LB.fd, next.days.length - 1);
      }
      if (first) h.ai = 1;
      T.hist.push(before);
      T.marks = new WeakSet(d.marks.map(([i, j]) => next.days[i].items[j]));
      T.turns.push({
        who: 'ai',
        t: r.say || (first ? 'Here is a first draft.' : 'Done.'),
        lines: d.lines,
        more: d.more,
        h: T.hist.length - 1,
        left,
        first,
        same: !first && !d.lines.length,
      });
    }
  } catch (e) {
    if (ptHold() !== h) return;
    T.turns.push({ who: 'ai', t: aiError(e), err: 1, again: text });
  }
  T.busy = false;
  redraw();
}
/* take the last change back: the programme as it stood before that turn */
function ptUndoIn(h, i) {
  const T = ptT(h),
    turn = T.turns[+i];
  if (!turn || turn.undone || turn.h !== T.hist.length - 1) return false;
  h.p = T.hist.pop();
  if (h === LB.ed) {
    PE = { kind: 'prog', p: h.p };
    LB.fd = Math.min(LB.fd, h.p.days.length - 1);
  }
  if (turn.first) h.ai = 0;
  turn.undone = 1;
  T.marks = new WeakSet();
  return true;
}

/* ---------- drawing the conversation ---------- */
/* a programme's days as plain lines, for a person's own draft and for "Show before" */
function ptDaysHtml(p, marks) {
  return p.days
    .map(
      d =>
        `<section class="card pt-day"><h3>${esc(d.n)}</h3>${d.focus ? `<p class="tiny muted">${esc(d.focus)}</p>` : ''}${d.items
          .map(
            (it, j) =>
              `<div class="pt-ex ${marks && marks.has(it) ? 'pt-chg' : ''}"><span class="n">${ssTag(d.items, j)}${esc(exn(it))}${marks && marks.has(it) ? ' <span class="pt-chgw">Changed</span>' : ''}</span><span class="r tn">${esc(it.sets + ' × ' + it.reps)}${it.rest ? ' · ' + it.rest + 's' : ''}</span>${it.note ? `<span class="s">${esc(it.note)}</span>` : ''}</div>`,
          )
          .join('')}</section>`,
    )
    .join('');
}
function ptTurnHtml(T, t, i) {
  if (t.who === 'me') return `<div class="pt-me">${esc(t.t)}</div>`;
  const last = t.h != null && t.h === T.hist.length - 1 && !t.undone,
    was = t.h != null && !t.first && !t.undone && T.hist[t.h];
  return `<div class="pt-ai ${t.err ? 'err' : ''} ${t.undone ? 'undone' : ''}">${esc(t.t)}${
    t.lines && t.lines.length
      ? `<ul>${t.lines.map(l => `<li>${esc(l)}</li>`).join('')}${t.more ? `<li>and ${t.more} more</li>` : ''}</ul>`
      : ''
  }${t.same ? `<p class="tiny muted">Nothing in it changed.</p>` : ''}${
    t.left && t.left.length
      ? `<p class="tiny muted">Left out, because ${t.left.length === 1 ? 'it is' : 'they are'} not in your library: ${esc(t.left.slice(0, 4).join(', '))}.</p>`
      : ''
  }${
    t.undone
      ? `<p class="tiny muted">Undone.</p>`
      : last || was || t.again
        ? `<div class="pt-acts">${last ? `<button class="link" data-act="ptUndo" data-i="${i}">${t.first ? 'Undo the draft' : t.lines && t.lines.length === 1 ? 'Undo this' : 'Undo these'}</button>` : ''}${was ? `<button class="link" data-act="ptBefore" data-i="${i}">Show before</button>` : ''}${t.again ? `<button class="link" data-act="ptAgain" data-i="${i}">Try again</button>` : ''}</div>`
        : ''
  }</div>`;
}
const ptTurnsHtml = T =>
  T.turns.map((t, i) => ptTurnHtml(T, t, i)).join('') +
  (T.busy ? `<div class="pt-ai busy"><span class="spinner"></span>Working on it</div>` : '');
/* things to ask for in one tap: all of them things the builder can also do by hand */
function ptHints(h) {
  const n = h.p.days.filter(d => d.items.length).length;
  if (!n)
    return h.kind === 'wo'
      ? ['A 30 minute session with dumbbells', 'A bodyweight circuit for a hotel room', 'Upper body, about 45 minutes']
      : ['4 days, upper and lower, full gym', '3 days at home with dumbbells', 'A beginner full body, 3 days'];
  return h.kind === 'wo'
    ? ['Make it shorter', 'Bodyweight only', 'Pair into supersets']
    : [
        `Make it ${n > 3 ? n - 1 : n + 1} days`,
        'Shorter sessions',
        'Pair into supersets',
        ...(h.p.rule && h.p.rule.deload ? [] : ['Add a lighter week']),
        'Easier for a beginner',
      ];
}
const ptBoxHtml = (T, ph, cls = '', id = 'ptIn') =>
  `<div class="pt-box ${cls}"><textarea class="inp" id="${id}" rows="1" placeholder="${ph}" data-on="ptIn" aria-label="${ph}" autocomplete="off" maxlength="${TALK_ASK_MAX}" ${T.busy ? 'disabled' : ''}>${esc(T.t)}</textarea>${ptMic('#' + id)}<button class="icon-btn solid pt-go" data-act="ptSend" aria-label="Send to Ember AI" ${T.busy ? 'disabled' : ''}>${ic('send')}</button></div>`;
const ptMic = to =>
  AI.dict
    ? `<button class="icon-btn solid dict-b" data-act="coDictate" data-to="${to}" data-keep="1" aria-label="Say it">${ic('mic')}</button>`
    : '';
const PT_NOTE =
  'Ember AI picks only from the exercises in the library and your own. Working around an injury is general guidance, not a diagnosis or a rehab plan.';
/* the conversation beside the builder, on a computer */
function ptPanel() {
  const ed = LB.ed,
    T = ptT(ed),
    has = ed.p.days.some(d => d.items.length);
  return `<aside class="card pt-panel" id="ptPanel" data-tour="lib.talk"><div class="pt-body" id="ptBody">${
    T.turns.length
      ? ptTurnsHtml(T)
      : `<p class="small muted pt-empty">${has ? `Ask for a change to this ${ed.kind === 'wo' ? 'workout' : 'programme'} and it is made here, for you to check. Nothing is saved until you save.` : `Say what you want and Ember AI drafts it here. You can change anything by hand at any point.`}</p>`
  }</div><div class="pt-ft"><div class="chips pt-hints">${ptHints(ed)
    .map(
      s => `<button class="chip-b" data-act="ptHint" data-t="${esc(s)}" ${T.busy ? 'disabled' : ''}>${esc(s)}</button>`,
    )
    .join(
      '',
    )}</div>${ptBoxHtml(T, has ? 'Ask for a change' : 'Describe it')}<p class="tiny muted pt-note">${PT_NOTE}</p></div></aside>`;
}
/* beside the days: Ember AI, or the exercise library, one at a time */
function ptSide() {
  const T = ptT(LB.ed),
    b = (v, l, icon) =>
      `<button data-act="ptSideGo" data-v="${v}" aria-pressed="${T.side === v}">${icon ? ic(icon) : ''}${l}</button>`;
  return `<div class="pt-side"><div class="seg pt-seg" id="ptSeg">${b('ai', 'Ember AI', 'spark')}${b('x', 'Exercises', '')}</div>${T.side === 'ai' ? ptPanel() : lbPanel()}</div>`;
}
/* on a phone: the last thing Ember AI did in a line, and the box, at the foot of the builder */
function ptDock() {
  const ed = LB.ed,
    T = ptT(ed),
    i = T.turns.length - 1,
    t = T.turns[i],
    has = ed.p.days.some(d => d.items.length),
    lastAi = t && t.who === 'ai',
    can = lastAi && t.h != null && t.h === T.hist.length - 1 && !t.undone,
    n = lastAi && t.lines ? t.lines.length + (t.more || 0) : 0,
    line = T.busy
      ? `<span class="spinner"></span><span class="grow">Working on it</span>`
      : lastAi
        ? `${ic('spark')}<button class="pt-last grow" data-act="ptOpen"><b>${esc(t.q || t.err ? t.t : t.undone ? 'Undone.' : t.first ? 'A first draft, not saved.' : n ? n + (n === 1 ? ' change' : ' changes') + ', marked below.' : 'Nothing changed.')}</b></button>${can ? `<button class="link" data-act="ptUndo" data-i="${i}">Undo</button>` : ''}`
        : `${ic('spark')}<span class="grow muted">${has ? 'Ask Ember AI for a change, or carry on by hand.' : 'Say what you want and Ember AI drafts it.'}</span>`;
  return `<div class="pt-dock" id="ptDock" data-tour="lib.talk"><div class="pt-dl">${line}</div>${ptBoxHtml(T, has ? 'Ask for a change' : 'Describe it')}</div>`;
}
/* what the builder shows in its header while a draft of Ember AI's is not saved */
const ptPill = () =>
  LB.ed && LB.ed.ai ? `<span class="pill pt-pill" id="ptPill">Drafted by Ember AI · not saved</span>` : '';
const ptMarked = it => !!(LB.ed && LB.ed.talk && LB.ed.talk.marks.has(it));

/* draw only what the conversation changes when nothing in the programme did */
function ptRedraw() {
  if (!LB.ed) return;
  render();
  const b = $('#ptBody');
  if (b) b.scrollTop = b.scrollHeight;
}
I.ptIn = el => {
  const h = ptHold();
  if (h) ptT(h).t = el.value;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
};
A.ptSend = () => {
  // the phone's sheet with the whole conversation has a box of its own (#ptInS); sending from it closes the sheet
  // so the changes can be seen marked in the builder
  const h = ptHold(),
    el = /** @type {HTMLTextAreaElement} */ ($('#ptConv') && $('#ptInS') ? $('#ptInS') : $('#ptIn'));
  if (!h || !el) return;
  const text = el.value.trim();
  if (text.length < 3) return el.focus();
  if (AI.dict) AI.dict.stop().catch(() => {});
  if (el.id === 'ptInS') closeSheet();
  ptSay(h, text, h === PM ? pmDraw : ptRedraw);
};
A.ptHint = ({ t }) => {
  const h = ptHold();
  if (h) ptSay(h, t, h === PM ? pmDraw : ptRedraw);
};
A.ptAgain = ({ i }) => {
  const h = ptHold(),
    turn = h && ptT(h).turns[+i];
  if (!turn || !turn.again) return;
  // the words that did not get through are sent again, and the failed pair is cleared away
  ptT(h).turns.splice(+i - 1, 2);
  if (topSheet() && $('#ptConv')) closeSheet();
  ptSay(h, turn.again, h === PM ? pmDraw : ptRedraw);
};
A.ptUndo = ({ i }) => {
  const h = ptHold();
  if (!h || !ptUndoIn(h, i)) return;
  if ($('#ptConv')) closeSheet();
  h === PM ? pmDraw() : ptRedraw();
};
A.ptBefore = ({ i }) => {
  const h = ptHold(),
    turn = h && ptT(h).turns[+i],
    was = turn && ptT(h).hist[turn.h];
  if (!was) return;
  openSheet(
    `${sh('Before this change')}<div class="sheet-b"><p class="small muted">${esc(was.n || 'Not named yet')}${was.weeks ? ' · ' + was.weeks + ' weeks' : ''}</p>${ptDaysHtml(was)}</div>`,
    true,
  );
};
A.ptSideGo = ({ v }) => {
  if (!LB.ed) return;
  ptT(LB.ed).side = v === 'ai' ? 'ai' : 'x';
  render();
};
/* the whole conversation, on a phone */
A.ptOpen = () => {
  if (!LB.ed) return;
  const T = ptT(LB.ed);
  openSheet(
    `${sh('Ember AI')}<div class="sheet-b" id="ptConv"><div class="pt-body">${ptTurnsHtml(T)}</div><p class="tiny muted">${PT_NOTE}</p></div><div class="sheet-f pt-sf">${ptBoxHtml(T, 'Ask for a change', '', 'ptInS')}</div>`,
    true,
  );
};
/* Enter sends, Shift and Enter is a new line */
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !(e.target instanceof HTMLElement)) return;
  if (e.target.id === 'ptIn' || e.target.id === 'ptInS') {
    e.preventDefault();
    A.ptSend();
  } else if (e.target.id === 'ptAskT') {
    e.preventDefault();
    // the shelf the box is on says what kind of thing is asked for, as its button does
    const box = $('#ptAsk'),
      go = /** @type {HTMLElement} */ ($('.sheet-f [data-act="ptAsk"]'));
    A.ptAsk(go ? { ...go.dataset } : { kind: (box && box.dataset.kind) || '' });
  }
});

/* ---------- the box on the Library ---------- */
/* What the box says for each shelf it opens: Everything (''), Programmes, Workouts, and since Plan 12 (7 December
   2026) Recipes, Meal plans and Guides and files (08vu-libask.js does those). */
const PT_BOX = {
  '': {
    h: 'Make something with Ember AI',
    p: 'A programme, a workout, a meal plan, a recipe, a guide, a phase or a form, in your own words. ',
    eg: ['4 days, upper and lower, full gym', 'A week of meals at 2,000 kcal, high protein', 'A guide on eating out'],
    ph: 'A 4-day upper and lower programme, a week of meals at 2,000 kcal, or a guide on eating out',
  },
  prog: {
    h: 'Describe a programme',
    p: '',
    eg: ['4 days, upper and lower, full gym', '3 days at home with dumbbells'],
    ph: 'A 4-day upper and lower programme for a beginner, dumbbells and a bench, about 45 minutes',
  },
  wo: {
    h: 'Describe a workout',
    p: '',
    eg: ['A 30 minute session with dumbbells', 'A bodyweight circuit for a hotel room'],
    ph: 'A 40 minute lower body session, dumbbells only',
  },
  recipe: {
    h: 'Describe a recipe',
    p: 'Ember AI writes it, and every figure is worked out from Ember’s food data. ',
    eg: ['High protein overnight oats', 'A chicken curry for four, with rice'],
    ph: 'A high protein chicken curry for four, mild, with rice on the side',
  },
  menu: {
    h: 'Describe a meal plan',
    p: 'Ember AI lays out a week from your own recipes, each with its own figures. ',
    eg: ['A week at 2,000 kcal, high protein', 'A week at 1,800 kcal, quick breakfasts'],
    ph: 'A week at 2,000 kcal, high protein, no fish, the same lunch Monday to Thursday',
  },
  guide: {
    h: 'Describe a guide',
    p: '',
    eg: ['A guide on eating out', 'How to track a takeaway'],
    ph: 'A guide on eating out without losing the week: what to order, drinks, and getting back on track',
  },
  pkg: {
    h: 'Describe a phase',
    p: 'Lessons, habits, workouts, check-ins and messages, each on its day, from what you have and what you say. ',
    eg: ['A four-week start for new clients', 'Six weeks back into training'],
    ph: 'Four weeks for someone new: a short lesson every second day, one habit a week, a weigh-in every Monday',
  },
  form: {
    h: 'Describe a form',
    p: 'A consultation, a check-in or a daily one, in your own words. ',
    eg: ['A weekly check-in under two minutes', 'A consultation for new clients'],
    ph: 'A weekly check-in for fat-loss clients, under two minutes: hunger, stress and what got in the way',
  },
};
/* the ways to start by hand under the box, for each shelf */
function ptHand(kind) {
  const l = (act, t, data = '') => `<button class="link" data-act="${act}" ${data}>${t}</button>`;
  if (kind === 'wo') return l('lbNewWo', 'Blank workout');
  if (kind === 'recipe')
    return (
      l('ktNew', 'Blank recipe', 'data-kind="recipe"') + l('ktLink', 'From a link') + l('ktMine', 'From your own book')
    );
  if (kind === 'menu')
    return (
      l('ktNew', 'Blank meal plan', 'data-kind="menu" data-days="7"') +
      l('ktNew', 'A day of eating', 'data-kind="menu" data-days="1"')
    );
  if (kind === 'guide')
    return (
      l('libNew', 'Blank guide', 'data-kind="guide"') +
      l('libNew', 'A checklist', 'data-kind="list"') +
      l('libNew', 'A link', 'data-kind="link"')
    );
  if (kind === 'pkg') return l('pkgNew', 'Blank phase') + l('pkgExamples', 'From an example');
  if (kind === 'form') return l('cfNew', 'Blank form', 'data-kind="blank"');
  return `${l('lbNewProg', 'Blank programme')}${l('pbOpen', 'Lay out by body part')}${l('lbKind', "Ember's starters", 'data-k="starters"')}${kind ? '' : `<button class="link" data-act="lbNew" id="lbNewB" data-tour="lib.new">Everything else</button>`}`;
}
function ptAskHtml(kind = '') {
  const c = PT_BOX[kind] || PT_BOX[''],
    // a file goes to the reader that says what is in it (08vu-libask.js); a programme shelf keeps its own reader
    up =
      kind === 'wo'
        ? ''
        : kind === 'prog'
          ? `<button class="chip-b" data-act="mvProgs">${ic('upload')}From a PDF or photos</button>`
          : `<button class="chip-b" data-act="laUpload" id="laUpB">${ic('upload')}Upload a file</button>`;
  return `<section class="card pt-ask" id="ptAsk" data-tour="${kind === 'form' ? 'forms.ask' : 'lib.ask'}" data-kind="${kind}"><h2>${ic('spark')}${c.h}</h2><p class="small muted">${c.p}Ember AI drafts it, you change it, and nothing reaches a client until you ${kind === 'form' ? 'set it for them' : 'assign it'}.</p>
    <div class="pt-box big"><textarea class="inp" id="ptAskT" rows="2" placeholder="${c.ph}" data-on="ptAskIn" aria-label="Describe what you want" autocomplete="off" maxlength="${TALK_ASK_MAX}">${esc(PTA.t)}</textarea>${ptMic('#ptAskT')}<button class="icon-btn solid pt-go" data-act="ptAsk" data-kind="${kind}" aria-label="Draft it with Ember AI">${ic('send')}</button></div>
    <div class="chips pt-hints">${c.eg.map(s => `<button class="chip-b" data-act="ptEg" data-t="${esc(s)}">${esc(s)}</button>`).join('')}${up}</div>
    <p class="small muted pt-hand">Or start by hand: ${ptHand(kind)}</p></section>`;
}
I.ptAskIn = el => (PTA.t = el.value);
A.ptEg = ({ t }) => {
  const el = /** @type {HTMLTextAreaElement} */ ($('#ptAskT'));
  if (!el) return;
  PTA.t = el.value = t;
  el.focus();
};
/* what was asked for opens in the builder, with Ember AI already writing it */
A.ptAsk = ({ kind, cid } = {}) => {
  const el = /** @type {HTMLTextAreaElement} */ ($('#ptAskT')),
    text = (el ? el.value : PTA.t).trim();
  if (text.length < 6) {
    if (el) el.focus();
    return toast('Say what you want first, in a line or two.');
  }
  if (!ptOn()) return toast('Ember AI is not available in this view.');
  if (AI.dict) AI.dict.stop().catch(() => {});
  const k = kind && PT_BOX[kind] ? kind : cid ? 'prog' : askKind(text);
  // a meal plan, a recipe, a guide or a habit goes to its own editor (08vu-libask.js)
  if (k !== 'wo' && k !== 'prog') return laGo(k, text);
  PTA.t = '';
  closeAll();
  const ed =
    k === 'wo'
      ? { kind: 'wo', p: { id: '', n: '', about: '', days: [{ n: 'Workout', focus: '', items: [] }] } }
      : { kind: 'prog', p: { id: '', n: '', about: '', tags: [], days: [{ n: 'Day 1', focus: '', items: [] }] } };
  if (cid) ed.cid = cid;
  ptT(ed).side = 'ai';
  lbEditStart(ed);
  ptSay(ed, text, ptRedraw);
};
/* from the command bar and anywhere else that asks for "a programme with Ember AI": the Library's box */
function ptCoachStart() {
  closeAll();
  LB.ed = null;
  LB.open = '';
  if (S.tab !== 'library') A.tab({ tab: 'library' });
  else render();
  setTimeout(() => {
    const el = $('#ptAskT');
    if (el) el.focus();
  }, 60);
}

/* ---------- for one client: the words start from the coach's own training note on them ---------- */
A.ptClient = () => {
  const c = getClient(CC);
  if (!c) return;
  if (!ptOn()) return A.pbClient();
  const tp = tpOf(c),
    first = c.name.split(' ')[0],
    words = [
      tp.days ? tp.days + ' sessions a week' : '',
      tp.len ? 'about ' + tp.len + ' minutes each' : '',
      tp.kit ? 'Kit: ' + (TP_KIT.find(k => k[0] === tp.kit) || [])[1] : '',
      tp.lvl ? 'Experience: ' + (TP_LVL.find(k => k[0] === tp.lvl) || [])[1] : '',
      (tp.limits || []).length ? 'Work around: ' + tp.limits.map(l => TP_LIMITS[l][0].toLowerCase()).join(', ') : '',
      tp.note ? String(tp.note).slice(0, 300) : '',
    ]
      .filter(Boolean)
      .join('. ');
  PTA.t = words ? 'A programme. ' + words + '.' : '';
  openSheet(
    `${sh('A programme for ' + c.name)}<div class="sheet-b"><p class="small muted">${words ? `This starts from your training note on ${esc(first)}. Change it to say what you want.` : `${esc(first)} has no training note yet. Say what you want: days a week, kit, experience, anything to work around.`} Only these words go to Ember AI, nothing from ${esc(first)}'s diary.</p>
    <div class="pt-box big"><textarea class="inp" id="ptAskT" rows="5" data-on="ptAskIn" aria-label="Describe the programme" autocomplete="off" maxlength="${TALK_ASK_MAX}">${esc(PTA.t)}</textarea>${ptMic('#ptAskT')}</div></div>
    <div class="sheet-f"><button class="btn ember" data-act="ptAsk" data-kind="prog" data-cid="${esc(c.id)}">${ic('spark')} Draft it</button></div>`,
    true,
  );
};
/* saved from a client's page: one tap gives it to them, as an offer where they have their own account */
let PTG = null;
{
  const save = A.lbEdSave;
  A.lbEdSave = () => {
    const ed = LB.ed,
      c = ed && ed.cid ? getClient(ed.cid) : null;
    save();
    if (c && !LB.ed && ed.kind === 'prog' && ed.p.id) {
      PTG = { cid: c.id, id: ed.p.id };
      toast('Programme saved.', 'good', { label: 'Assign to ' + c.name.split(' ')[0], act: 'ptGive' });
    }
  };
}
A.ptGive = async () => {
  const g = PTG;
  PTG = null;
  if (!g || !getClient(g.cid) || !S.progs[g.id]) return;
  await assignItem(g.cid, 'prog', g.id);
  render();
};

/* ---------- a person's own programme, on the Train tab ---------- */
function pmOpen() {
  PM = { kind: 'prog', p: { id: '', n: '', about: '', days: [] } };
  openSheet(
    `${sh('Build a programme')}<div class="sheet-b" id="pmBody"></div><div class="sheet-f pt-pmf" id="pmFoot"></div>`,
    true,
  );
  const w = sheets[sheets.length - 1];
  w._onClose = () => {
    if (AI.dict) AI.dict.stop().catch(() => {});
    PM = null;
  };
  pmDraw();
}
function pmDraw() {
  const b = $('#pmBody'),
    f = $('#pmFoot');
  if (!b || !f || !PM) return;
  const T = ptT(PM),
    p = PM.p,
    has = p.days.some(d => d.items.length);
  b.innerHTML = `${
    has
      ? `<div class="pt-pmh"><h2>${esc(p.n || 'Your programme')}</h2><span class="pill pt-pill" id="ptPill">Drafted by Ember AI · not saved</span></div><p class="small muted">${esc(p.about || '')}${p.weeks ? (p.about ? ' ' : '') + p.weeks + ' weeks.' : ''}</p>${ptDaysHtml(p, T.marks)}`
      : `<p class="muted">Say what you are after: your goal, how many days a week, how long, what kit you have, and anything to work around. Then ask for changes until it suits.</p>`
  }<div class="pt-body pt-pmt" id="ptBody">${ptTurnsHtml(T)}</div>${
    has
      ? ''
      : `<div class="chips pt-hints">${ptHints(PM)
          .map(
            s =>
              `<button class="chip-b" data-act="ptHint" data-t="${esc(s)}" ${T.busy ? 'disabled' : ''}>${esc(s)}</button>`,
          )
          .join('')}</div>`
  }<p class="tiny muted">${PT_NOTE}</p>`;
  f.innerHTML = `${ptBoxHtml(T, has ? 'Ask for a change' : '3 days at home, dumbbells')}${has ? `<div class="row pt-pmb"><button class="btn ghost" data-act="pmKeep" data-edit="1" ${T.busy ? 'disabled' : ''}>Change by hand</button><button class="btn ember" data-act="pmKeep" id="pmStart" ${T.busy ? 'disabled' : ''}>Start this programme</button></div>` : ''}`;
  const last = b.querySelector('.pt-body > :last-child');
  if (last && T.turns.length > 1) last.scrollIntoView({ block: 'nearest' });
}
/* keep it: saved as one of their programmes, then started or opened to change by hand */
A.pmKeep = ({ edit }) => {
  if (!PM || !PM.p.days.some(d => d.items.length)) return;
  const p = { ...PM.p, id: newId(), n: (PM.p.n || 'My programme').slice(0, 50), src: 'ai' };
  saveProg(p);
  saveTR();
  if (edit) {
    closeAll();
    return A.progEdit({ id: p.id });
  }
  A.progUse({ id: p.id });
};
/* "Build one for me", and the same asked for anywhere else: the conversation, in place of the six drop-downs */
{
  const form = A.progAI;
  A.progAI = d => (ptOn() ? (isCoach() ? ptCoachStart() : pmOpen()) : form(d));
}
