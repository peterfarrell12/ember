/* ================= the Library's Ember AI box, for meal plans, recipes, guides and files =================
   Plan 12 of "Coach walkthrough part two, 7 Dec: the plans" (https://claude.ai/artifact/SkW8nAXKFN9UacEz1NYeTE),
   approved by the owner on 7 December 2026: round 2 of "Library with Ember AI: the plan" (meal plans and
   recipes) with the guide part of round 3, and uploads. The box itself is ptAskHtml in 08vt-progtalk.js; what
   the words ask for is told apart by askKind (libask.js), and everything that is not training comes here.

   - A meal plan opens the planner with a week drafted from the coach's own recipes (task plan_draft), and is
     then changed by talking, as a programme is: Ember AI gives the whole week back, what changed is worked out
     by comparing (weekDiff), marked Changed until saved, with Undo. Every figure is a recipe's own. With fewer
     than three recipes with figures it offers to draft a recipe first.
   - A recipe is written by Ember AI (task recipe_draft) as ingredient lines and a method, and the lines go
     through the same reading a recipe from a link does (recipe_items, matchAll, 04d-share.js), so every figure
     is from the food tables or marked Estimate. It opens in the recipe editor to check before saving.
   - A guide opens the guide editor drafted (task guide_draft, with Ember AI choosing the title), assigned to
     nobody until the coach chooses.
   - A phase opens the phase editor with its days laid out (08vu-phasetalk.js), and a form the form builder with its
     questions written (08vu-formtalk.js), each changed by talking from there.
   - A habit goes to the Habits page's own box (08wi-habitdesk.js) where it exists.
   - A file goes to the reader that says what is in it (08xc-context.js), which hands a programme and recipes to
     their own readers and keeps guides, checklists, links, forms and habits as the coach's own.

   The rules that hold: only the coach's words go to Ember AI, with the target and the recipes' names and
   figures for a meal plan, never a client's data; nothing is saved until the coach saves, a draft says it was
   drafted by Ember AI until then, and nothing reaches a client until it is assigned. Each request counts toward
   the day's allowance. */
const LA = { t: '', k: { k: 0, p: 0, wk: 0 } };

/* the coach's recipes a meal plan can be made from: those with figures, in the Library's order */
const laRecipes = () => (LIB.items || []).filter(x => x.kind === 'recipe' && ktPer(x.body || {})).slice(0, 120);

/* the words in the box, sent to what they ask for */
async function laGo(kind, text) {
  if (kind === 'form') return feStart(text);
  if (kind === 'habit') {
    PTA.t = '';
    closeAll();
    if (typeof A.hbAskGo === 'function') return A.hbAskGo({ t: text });
    A.tab({ tab: 'hbs' });
    return toast('Habits are made on the Habits page, and assigned from there.');
  }
  if (!libOn()) return toast('Recipes, meal plans, phases and guides are kept with your account. Sign in first.');
  if (LIB.items === null) await libLoad();
  PTA.t = '';
  if (kind === 'pkg') return phStart(text);
  if (kind === 'recipe') return laRecipe(text);
  if (kind === 'guide') return laGuide(text);
  return laMenu(text);
}

/* ---------- a meal plan ---------- */
function laMenu(text) {
  const t = askTarget(text),
    n = laRecipes().length;
  LA.t = text;
  LA.k = t;
  closeAll();
  if (n < 3) return laFew(n);
  if (!t.k) return laTarget();
  laMenuGo();
}
/* fewer than three recipes with figures: a plan is made from the coach's own, so make some first */
function laFew(n) {
  openSheet(
    `${sh('First, a few recipes')}<div class="sheet-b" id="laFew"><p class="small">A meal plan is built from your own recipes, so every figure on it is a recipe's own. You have ${n ? ktPlural(n, 'recipe') + ' with figures' : 'no recipes with figures yet'}, and Ember AI needs at least three to lay out a week.</p>
    <div class="list"><button class="res" data-act="laRecipeAsk"><span class="n">${ic('spark')} Draft a recipe with Ember AI</span><span class="s">Say the dish: it is written, matched to Ember's food data and opened for you to check</span></button><button class="res" data-act="laHand" data-a="ktNew" data-kind="recipe"><span class="n">Write one by hand</span><span class="s">Ingredients from the food list, a method, what a serving comes to</span></button><button class="res" data-act="laHand" data-a="ktLink"><span class="n">From a link</span><span class="s">Ember reads the ingredients from the page</span></button></div>
    <p class="tiny muted">What you asked for is kept here: come back to the box when you have three.</p></div>`,
    true,
  );
  PTA.t = LA.t;
}
A.laHand = d => {
  closeAll();
  if (A[d.a]) A[d.a](d);
};
/* the words do not say what a day is built to: ask, with the words kept */
function laTarget() {
  const t = LA.k;
  openSheet(
    `${sh('What is a day built to?')}<div class="sheet-b"><p class="small muted">“${esc(LA.t.slice(0, 160))}”</p><div class="grid2"><label class="f">kcal a day<input class="inp" id="laK" inputmode="numeric" placeholder="2,000" autocomplete="off"></label><label class="f">Protein, g, optional<input class="inp" id="laP" inputmode="numeric" value="${t.p || ''}" autocomplete="off"></label></div><p class="tiny muted">For building the plan. A client's own targets stay as they are, and each day can be sized to them later.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="laTargetGo" id="laTgGo">${ic('spark')} Draft the week</button></div>`,
    true,
  );
  setTimeout(() => $('#laK') && $('#laK').focus(), 60);
}
A.laTargetGo = () => {
  const k = Math.round(num(String(($('#laK') || {}).value || '').replace(/,/g, ''))),
    p = Math.round(num(($('#laP') || {}).value));
  if (!(k >= 800 && k <= 6000)) return (toast('Say the calories for a day, between 800 and 6,000.'), $('#laK').focus());
  LA.k = { ...LA.k, k, p: p >= 30 && p <= 400 ? p : 0 };
  closeAll();
  laMenuGo();
};
function laMenuGo() {
  const t = LA.k,
    wk = t.wk || 1;
  mpEditor({
    id: '',
    kind: 'menu',
    title: `${wk > 1 ? wk + ' weeks' : 'A week'} at ${fmt(t.k)}`,
    body: { about: '', fit: true, wk, rep: false, days: planBlank(wk), tg: { k: t.k, p: t.p || 0, c: 0, f: 0 } },
    to_all: false,
  });
  laPlanSay(LA.t);
}

/* ---------- talking a meal plan's week into shape, in the planner ---------- */
const laTalk = ed => ed && (ed.talk || (ed.talk = { turns: [], hist: [], marks: new WeakSet(), busy: false, t: '' }));
const mpMarked = x => !!(MP.ed && MP.ed.talk && MP.ed.talk.marks.has(x));
/* only a plan of weeks is talked about: an older day that goes round is laid out by hand */
const laCanTalk = () => ptOn() && MP.ed && planDated(MP.ed.b);
function mpTalkDraw() {
  const box = $('#mpTalk');
  if (!box) return;
  if (!laCanTalk()) return (box.innerHTML = '');
  const T = laTalk(MP.ed),
    days = mpDays().days,
    has = days.some(d => d.meals.length),
    i = T.turns.length - 1,
    t = T.turns[i],
    can = t && t.h != null && t.h === T.hist.length - 1 && !t.undone && t.wk === MP.wk;
  const last = T.busy
    ? `<div class="pt-ai busy"><span class="spinner"></span>Ember AI is working on week ${MP.wk + 1}</div>`
    : t
      ? `<div class="pt-ai ${t.err ? 'err' : ''} ${t.undone ? 'undone' : ''}" id="mpTalkLast">${esc(t.t)}${t.lines && t.lines.length ? `<ul>${t.lines.map(l => `<li>${esc(l)}</li>`).join('')}${t.more ? `<li>and ${t.more} more</li>` : ''}</ul>` : ''}${t.same ? `<p class="tiny muted">Nothing in the week changed.</p>` : ''}${t.undone ? `<p class="tiny muted">Undone.</p>` : can || t.again ? `<div class="pt-acts">${can ? `<button class="link" data-act="mpTalkUndo">${t.first ? 'Undo the draft' : 'Undo'}</button>` : ''}${t.again ? `<button class="link" data-act="mpTalkAgain">Try again</button>` : ''}</div>` : ''}</div>`
      : '';
  const hints = has
    ? ['Less repetition at lunch', 'More protein at breakfast', 'Fish twice this week']
    : ['A balanced week', 'Quick breakfasts', 'Batch cook the lunches'];
  box.innerHTML = `<section class="card mp-talk"><div class="mp-talkh">${ic('spark')}<b>Ember AI</b><span class="tiny muted">${has ? `Ask for a change to week ${MP.wk + 1}` : `Say what week ${MP.wk + 1} should be like`}: it is laid out from your recipes, each with its own figures.</span></div>${last}
    <div class="chips pt-hints">${hints.map(s => `<button class="chip-b" data-act="mpTalkHint" data-t="${esc(s)}" ${T.busy ? 'disabled' : ''}>${esc(s)}</button>`).join('')}</div>
    <div class="pt-box"><textarea class="inp" id="mpTalkIn" rows="1" placeholder="${has ? 'Swap Tuesday’s dinner for something with fish' : 'Fish twice, the same lunch Monday to Thursday'}" data-on="mpTalkIn" aria-label="Ask Ember AI about this week" autocomplete="off" maxlength="${TALK_ASK_MAX}" ${T.busy ? 'disabled' : ''}>${esc(T.t)}</textarea>${ptMic('#mpTalkIn')}<button class="icon-btn solid pt-go" data-act="mpTalkSend" aria-label="Send to Ember AI" ${T.busy ? 'disabled' : ''}>${ic('send')}</button></div>
    <p class="tiny muted">Sent to Ember AI: your words, the day's target, your recipes' names, calories, protein and tags, and this week as it stands. Nothing about any client. Nothing is saved until you save the plan.</p></section>`;
}
I.mpTalkIn = el => {
  if (MP.ed) laTalk(MP.ed).t = el.value;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
};
A.mpTalkSend = () => {
  const el = /** @type {HTMLTextAreaElement} */ ($('#mpTalkIn')),
    text = el ? el.value.trim() : '';
  if (text.length < 3) return el && el.focus();
  if (AI.dict) AI.dict.stop().catch(() => {});
  laPlanSay(text);
};
A.mpTalkHint = ({ t }) => laPlanSay(t);
A.mpTalkAgain = () => {
  const T = MP.ed && laTalk(MP.ed),
    t = T && T.turns[T.turns.length - 1];
  if (!t || !t.again) return;
  T.turns.splice(-2, 2);
  laPlanSay(t.again);
};
A.mpTalkUndo = () => {
  const ed = MP.ed,
    T = ed && laTalk(ed),
    t = T && T.turns[T.turns.length - 1];
  if (!t || t.h == null || t.h !== T.hist.length - 1 || t.undone) return;
  const was = T.hist.pop();
  ed.b.days.splice(t.wk * 7, 7, ...was);
  if (t.first) delete ed.drafted;
  t.undone = 1;
  T.marks = new WeakSet();
  mpDraw();
};
/* one turn: the week on screen, drafted or changed */
async function laPlanSay(text) {
  const ed = MP.ed;
  if (!ed || !laCanTalk()) return;
  const T = laTalk(ed);
  if (T.busy) return;
  mpSync();
  const rs = laRecipes();
  if (rs.length < 3) return laFew(rs.length);
  if (!(ed.b.tg || {}).k) return toast('Say what a day is built to first: the calories at least.');
  const wk = MP.wk,
    before = ed.b.days.slice(wk * 7, wk * 7 + 7),
    first = !before.some(d => d.meals.length),
    tg = ed.b.tg,
    rids = rs.map(x => x.id),
    ask = String(text).trim().slice(0, TALK_ASK_MAX);
  T.turns.push({ who: 'me', t: ask });
  T.busy = true;
  T.t = '';
  mpTalkDraw();
  try {
    const vars = {
      ask,
      target: `${tg.k} kcal${tg.p ? ', ' + tg.p + ' g protein' : ''}`,
      recipes: JSON.stringify(
        rs.map((x, i) => {
          const per = ktPer(x.body);
          return [i + 1, x.title, per.k, r0(per.p), (x.body.tags || []).join(', ')];
        }),
      ),
    };
    if (!first) {
      vars.week = weekOut(before, rids);
      const talk = talkHistory(T.turns.slice(0, -1), 'Coach');
      if (talk) vars.talk = talk;
    }
    const r = await AI.sample.json(['plan_draft', vars], { cache: false });
    if (MP.ed !== ed) return; // the planner was closed while it was being written
    const next = weekIn(r, before, i => mpOfRecipe(rs[i]));
    if (!next) throw { code: 'empty' };
    const d = weekDiff(
      before,
      next,
      before.map(x => x.n),
    );
    T.hist.push(before);
    ed.b.days.splice(wk * 7, 7, ...next);
    ed.drafted = wk;
    T.marks = new WeakSet(first ? [] : d.marks);
    T.turns.push({
      who: 'ai',
      t: String((r && r.say) || '').slice(0, 300) || (first ? 'Here is a first draft of the week.' : 'Done.'),
      lines: first ? [] : d.lines,
      more: first ? 0 : d.more,
      h: T.hist.length - 1,
      wk,
      first,
      same: !first && !d.lines.length,
    });
  } catch (e) {
    if (MP.ed !== ed) return;
    T.turns.push({
      who: 'ai',
      t:
        e && e.code === 'empty'
          ? 'Ember AI could not make a week from your recipes. Lay it out by hand, or ask another way.'
          : aiError(e),
      err: 1,
      again: ask,
    });
  }
  T.busy = false;
  mpDraw();
}

/* ---------- a recipe ---------- */
/* the box of its own, for a recipe asked for from somewhere other than the Library's box */
A.laRecipeAsk = () => {
  closeAll();
  openSheet(
    `${sh('Draft a recipe with Ember AI')}<div class="sheet-b"><p class="small muted">Say the dish, how many it serves and anything to keep in mind. Ember AI writes it, and every ingredient is matched to Ember's food data for you to check.</p><div class="pt-box big"><textarea class="inp" id="laRecT" rows="3" placeholder="A high protein chicken curry for four, with rice" aria-label="Describe the recipe" autocomplete="off" maxlength="${TALK_ASK_MAX}"></textarea>${ptMic('#laRecT')}</div><p class="tiny muted">Counts as two of today's ${aiDaily()} Ember AI requests: one to write it, one to match the foods.</p></div>
    <div class="sheet-f"><button class="btn ember" data-act="laRecipeGo" id="laRecGo">${ic('spark')} Draft it</button></div>`,
    true,
  );
  setTimeout(() => $('#laRecT') && $('#laRecT').focus(), 60);
};
A.laRecipeGo = () => {
  const text = String(($('#laRecT') || {}).value || '').trim();
  if (text.length < 4) return toast('Say the dish first.');
  laRecipe(text);
};
/* the same screen a recipe from a link opens on (04d-share.js), with Ember AI writing it first */
function laRecipe(text) {
  closeAll();
  RS = {
    got: { kind: 'draft', ask: String(text).slice(0, TALK_ASK_MAX) },
    dest: 'lib',
    link: '',
    site: '',
    name: '',
    sv: 2,
    svSaid: false,
    mins: 0,
    lines: [],
    items: [],
    skipped: [],
    said: null,
    steps: [],
    dsteps: [],
    how: false,
    by: 'draft',
    meal: mealNow(),
  };
  openSheet(
    `${sh('A recipe by Ember AI')}<div class="sheet-b" id="rsBody"></div><div class="sheet-f stack hide" id="rsFoot" style="gap:8px"></div>`,
    true,
  );
  laRecipeRun();
}
async function laRecipeRun() {
  const me = RS,
    here = () => RS === me && !!$('#rsBody');
  rsBusy('Ember AI is writing the recipe');
  let r = null;
  try {
    r = recipeIn(await AI.sample.json(['recipe_draft', { ask: me.got.ask }], { modelTier: 'default', cache: false }));
  } catch (e) {
    if (here()) rsFail(aiError(e), true);
    return;
  }
  if (!here()) return;
  if (!r)
    return rsFail(
      'Ember AI could not make a recipe from that. Say the dish you want, for example “a chicken curry for four”.',
      false,
    );
  me.name = r.name;
  me.svSaid = !!r.servings;
  me.sv = r.servings || 2;
  me.mins = r.mins;
  me.lines = r.ingredients;
  me.dsteps = r.steps;
  await rsMatch(me);
}
{
  const again = A.rsAgain;
  A.rsAgain = d => (RS && RS.got && RS.got.kind === 'draft' ? laRecipeRun() : again(d));
}

/* ---------- a guide ---------- */
async function laGuide(text) {
  closeAll();
  libEditor({ id: '', kind: 'guide', title: '', body: { text: '' }, folder: '', pinned: false, to_all: false });
  const ed = LIB.ed,
    box = /** @type {HTMLTextAreaElement} */ ($('#liB'));
  // a draft is assigned when the coach chooses, never sent on saving
  ed.aud = { all: false, tags: [], ids: [] };
  if ($('#liAud')) $('#liAud').textContent = audWords(ed.aud);
  if ($('#liGo')) $('#liGo').textContent = 'Save';
  if (!box) return;
  box.value = 'Ember AI is writing it…';
  box.disabled = true;
  box
    .closest('.stack')
    .insertAdjacentHTML(
      'afterbegin',
      `<span class="pill pt-pill" id="laPill">${ic('spark')} Drafting with Ember AI</span>`,
    );
  let g = null,
    err = '';
  try {
    g = guideIn(
      await AI.sample.json(
        ['guide_draft', { title: 'none given', outline: String(text).slice(0, 1500), tone: coTone() || '' }],
        { cache: false },
      ),
    );
    if (!g) err = 'Ember AI could not write a guide from that. Say what it should cover, in a line or two.';
  } catch (e) {
    err = aiError(e);
  }
  if (LIB.ed !== ed || !$('#liB')) return; // closed while it was being written
  const b2 = /** @type {HTMLTextAreaElement} */ ($('#liB'));
  b2.disabled = false;
  if (!g) {
    b2.value = '';
    $('#laPill').remove();
    I.libPrev();
    return toast(err);
  }
  /** @type {HTMLInputElement} */ ($('#liT')).value = g.title;
  b2.value = g.text;
  $('#laPill').innerHTML = 'Drafted by Ember AI · not saved';
  I.libPrev();
}

/* ---------- a file: the reader that says what is in it ---------- */
A.laUpload = () => {
  if (!AI.sample) return toast('Reading a file needs Ember AI, which is not available here.');
  A.ctxOpen({ lib: 1 });
  A.ctxPick();
};
/* files dropped on the box go the same way */
document.addEventListener('dragover', e => {
  const box = e.target instanceof Element && e.target.closest('#ptAsk');
  if (!box || !ptOn() || box.getAttribute('data-kind') === 'wo') return;
  e.preventDefault();
  box.classList.add('over');
});
document.addEventListener('dragleave', e => {
  const box = e.target instanceof Element && e.target.closest('#ptAsk');
  if (box) box.classList.remove('over');
});
document.addEventListener('drop', e => {
  const box = e.target instanceof Element && e.target.closest('#ptAsk'),
    files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
  if (!box || !ptOn() || !files.length || box.getAttribute('data-kind') === 'wo') return;
  e.preventDefault();
  box.classList.remove('over');
  if (box.getAttribute('data-kind') === 'prog') {
    A.mvProgs();
    return;
  }
  A.ctxOpen({ lib: 1 });
  ctxAddFiles(files);
});
/* Enter sends, Shift and Enter is a new line, as in the builder's box */
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !(e.target instanceof HTMLElement)) return;
  if (e.target.id === 'mpTalkIn') {
    e.preventDefault();
    A.mpTalkSend();
  } else if (e.target.id === 'laRecT') {
    e.preventDefault();
    A.laRecipeGo();
  }
});
