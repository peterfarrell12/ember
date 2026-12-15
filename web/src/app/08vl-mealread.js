/* ================= a coach's meal plan, read from a file =================
   Thread 6, "Import on real exports: the plan" (approved 15 December 2026). A coach gives the plan they
   already send to clients (a PDF, a Word or Excel file, photos of the pages, or pasted text) and it opens in
   the meal planner, unsaved, with the original beside it. The rules are in mealread.js and the check on Ember
   AI's reply in supabase/functions/_shared/meal-plan-read.js:
   - Ember AI lays the file out exactly as written (task read_meal_plan) and works out no figure.
   - A figure the file prints is the coach's own. Where it prints none, a meal is added up from Ember's food
     data only when every food has a weight written and is found there, and is marked Estimate. Otherwise the
     meal has no figure, the planner says which food, and the plan cannot be saved until the coach types one
     or takes the meal off.
   - Only the coach's own template is sent, never a client's data. Nothing is saved until the coach saves, and
     nothing reaches a client until the plan is assigned, as with any plan.
   With an account only (the planner's reader needs the Library). */
const MR = { box: null, busy: '', err: '' };
const mrOn = () => guided() && libOn();
A.mrOpen = () => {
  if (!mrOn()) return toast('Meal plans are kept with your account: sign in first.');
  if (!AI.sample) return toast('Reading a meal plan needs Ember AI, which is not available here.');
  MR.err = '';
  MR.box = openSheet(mrHtml(), true);
  sheets[sheets.length - 1]._onClose = () => (MR.box = null);
};
const mrDrawSheet = () => {
  if (MR.box && MR.box.isConnected) MR.box.innerHTML = mrHtml();
};
function mrHtml() {
  if (MR.busy)
    return `${sh('A meal plan from a file')}<div class="sheet-b"><div class="busy"><div class="spinner"></div>${esc(MR.busy)}</div><p class="tiny muted">It opens in the planner for you to check. Nothing is saved yet.</p></div>`;
  return `${sh('A meal plan from a file')}<div class="sheet-b" id="mrS">
    <p class="small">Give Ember a meal plan you already use and it opens in the planner as you wrote it, for you to check beside the original.</p>
    <div class="card stack"><h2>Bring it in</h2><button class="btn" data-act="mrPick">${ic('upload')} Choose the file</button>
      <p class="tiny muted">A PDF, a Word or Excel file, a CSV, or up to four photos of the pages. One plan at a time, up to four weeks.</p>
      <label class="f">Or paste the plan as text<textarea class="inp" id="mrT" rows="5" placeholder="Monday. Breakfast: porridge, 60 g oats, 250 ml milk, 420 kcal. Lunch: chicken salad wrap..."></textarea></label>
      <button class="btn ghost" data-act="mrText">Read it</button>
      ${MR.err ? `<div class="banner" id="mrErr">${ic('label')}<span>${esc(MR.err)}</span></div>` : ''}</div>
    <p class="tiny muted">Ember AI lays the plan out exactly as written and works out no figure. Calories and macros are kept where your file gives them, as your own. Where it gives none, a meal is added up from Ember’s food data only if every food has a weight in grams, and is marked Estimate; otherwise it is left for you to type.</p>
    <p class="tiny muted">Bring your own template, not a client’s copy. The words of the file go to Ember AI, an outside AI service in the United States; the file stays on this device. It counts as one of today’s Ember AI requests.</p></div>`;
}
const mrFail = msg => {
  MR.busy = '';
  MR.err = msg;
  mrDrawSheet();
  if (!(MR.box && MR.box.isConnected)) toast(msg);
};
A.mrPick = async () => {
  const files = await mvPickMany(
    'application/pdf,.pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,text/plain,image/jpeg,image/png,image/webp',
  );
  if (files.length) mrFiles(files);
};
A.mrText = () => {
  const t = (($('#mrT') || {}).value || '').trim();
  if (t.length < 30) return toast('Paste the meal plan first.');
  mrRead({ kind: 'text', name: 'Pasted text', text: t.slice(0, MR_TEXT_MAX) });
};
const MR_TEXT_MAX = 24000;
/* what was chosen: photos together are the pages of one plan; otherwise the first file is the plan */
async function mrFiles(files) {
  const pics = files.filter(f => ctxType(f.name, f.type) === 'image').slice(0, 4),
    f = files.find(x => ctxType(x.name, x.type) && ctxType(x.name, x.type) !== 'image');
  if (!f && !pics.length) return mrFail('Ember cannot read that kind of file. Save the plan as a PDF and choose that.');
  if (!f) return mrRead({ kind: 'img', name: pics.length === 1 ? pics[0].name : pics.length + ' photos', files: pics });
  const type = ctxType(f.name, f.type);
  MR.busy = 'Opening ' + f.name;
  mrDrawSheet();
  try {
    if (type === 'pdf') {
      if (f.size <= 6 * 1048576) return mrRead({ kind: 'pdf', name: f.name, files: [f] });
      // a long PDF goes as its words; a long scan has none to send
      const text = (await pdfText(await f.arrayBuffer())).pages.filter(Boolean).join('\n\n');
      if (text.length < 200)
        return mrFail('A scanned PDF over 6 MB is too big to read. Choose photos of the pages instead.');
      return mrRead({ kind: 'text', name: f.name, text: text.slice(0, MR_TEXT_MAX), file: f });
    }
    const text =
      type === 'docx'
        ? await docxText(await f.arrayBuffer())
        : type === 'xlsx'
          ? await xlsxText(await f.arrayBuffer())
          : await f.text();
    if (text.trim().length < 30) return mrFail('No words could be read from that file.');
    // a sheet of people is a client list, not a meal plan: it is never sent
    if (peopleLike(text))
      return mrFail(
        'That looks like a list of people, so it was not sent. Bring your clients in with Moving to Ember.',
      );
    mrRead({ kind: 'text', name: f.name, text: text.slice(0, MR_TEXT_MAX) });
  } catch (e) {
    mrFail('That file could not be opened. If it has a password, save a copy without one.');
  }
}
/* a food's figures per 100 g from Ember's food data, or nothing: never Ember AI's estimate */
function mrPer100(name) {
  const hit = matchItem({ name, grams: 100 }),
    f = hit && hit.food;
  return f && f.id && f.k > 0 ? { k: f.k, p: f.p || 0, c: f.c || 0, f: f.f || 0 } : null;
}
async function mrRead(job) {
  MR.err = '';
  MR.busy = 'Reading ' + job.name;
  mrDrawSheet();
  // the planner draws the coach's recipes beside the week, so the Library is read before Ember AI is asked (it
  // may not be yet when the coach came from Moving to Ember)
  if (!LIB.items) await libLoad().catch(() => {});
  if (!LIB.items) return mrFail('Your Library could not be read. Check your connection and try again.');
  try {
    const opts = { cache: false };
    if (job.kind === 'pdf') opts.docs = job.files;
    if (job.kind === 'img') opts.images = await prepImages(job.files);
    const r = mealPlanReadCheck(
      await AI.sample.json(
        [
          'read_meal_plan',
          {
            intro: job.kind === 'pdf' ? 'The document is' : job.kind === 'img' ? 'The photos show' : 'Below is',
            plan: job.kind === 'text' ? '\n\nMeal plan:\n"""' + job.text + '"""' : '',
          },
        ],
        opts,
      ),
    );
    if (!r) throw { code: 'nothing' };
    const plan = planFromRead(r, mrPer100),
      orig = {
        kind: job.kind,
        url: job.kind === 'pdf' ? URL.createObjectURL(job.files[0]) : '',
        urls: job.kind === 'img' ? job.files.map(f => URL.createObjectURL(f)) : [],
        text: job.kind === 'text' ? job.text : '',
      };
    MR.busy = '';
    closeAll();
    const of = new WeakMap();
    mpEditor(
      { id: '', kind: 'menu', title: plan.title, body: plan.body, to_all: false },
      { read: { name: job.name, orig, of, notes: plan.notes, missed: r.missed, counts: plan.counts } },
    );
    // the planner works on a copy: what was read about each meal is found again by its place
    plan.slots.forEach(s => {
      const day = MP.ed.b.days[s.d],
        slot = day && day.meals[s.i];
      if (slot) of.set(slot, s);
    });
    mpDraw();
  } catch (e) {
    mrFail(
      e && e.code === 'nothing'
        ? 'No meals could be read from ' +
            job.name +
            '. If it is a scan, try photos of the pages, or paste the plan as text.'
        : aiError(e),
    );
  }
}

/* ---------- in the planner: what was read, beside the original ---------- */
const mrOf = x => (MP.ed && MP.ed.read ? MP.ed.read.of.get(x) : null);
/* the meals of the plan in the planner that still have no calories */
const mrOpenMeals = () =>
  MP.ed ? MP.ed.b.days.reduce((n, d) => n + (d.meals || []).filter(x => !(x.k > 0)).length, 0) : 0;
function mrDraw() {
  const box = $('#mpRead');
  if (!box) return;
  const rd = MP.ed && MP.ed.read;
  if (!rd) return (box.innerHTML = '');
  const c = rd.counts,
    open = mrOpenMeals(),
    o = rd.orig,
    orig =
      o.kind === 'pdf'
        ? `<object class="mv-pdf" data="${o.url}" type="application/pdf" aria-label="The original PDF"><p class="small"><a href="${o.url}" target="_blank" rel="noopener">Open the original PDF</a></p></object>`
        : o.kind === 'img'
          ? o.urls.map(u => `<img class="mv-img" src="${u}" alt="A page of the original">`).join('')
          : `<pre class="mv-txt">${esc(o.text)}</pre>`,
    parts = [
      c.file ? `${c.file} with your file’s own figures` : '',
      c.est ? `${c.est} added up from Ember’s food data ${srcBadge('AI')}` : '',
      c.none ? `${c.none} with no figure in the file` : '',
    ].filter(Boolean);
  box.innerHTML = `<div class="card stack mr-card" id="mrCard"><div class="row" style="gap:var(--s2);flex-wrap:wrap;align-items:center"><span class="pill gold" id="mrPill">${ic('label')} Read from your file · not saved</span><span class="small muted ell">${esc(rd.name)}</span></div>
    <p class="small">${c.meals} meal${c.meals === 1 ? '' : 's'} read: ${parts.join(', ')}. Compare it with the original, then save.</p>
    ${open ? `<p class="small mv-warn" id="mrOpen">${open} meal${open === 1 ? ' has' : 's have'} no calories yet. Tap ${open === 1 ? 'it' : 'each'} to type its figures or take it off: the plan cannot be saved until then.</p>` : ''}
    ${rd.notes.length ? `<div class="mv-missed" id="mrNotes"><b class="small">Worth a look</b>${rd.notes.map(n => `<span class="tiny muted">${esc(n)}</span>`).join('')}</div>` : ''}
    ${rd.missed.length ? `<div class="mv-missed" id="mrMissed"><b class="small">Not brought in</b>${rd.missed.map(n => `<span class="tiny muted">${esc(n)}</span>`).join('')}</div>` : ''}
    <details class="mv-orig mr-orig"${coDesk() ? ' open' : ''}><summary><b class="small">The original</b><span class="small muted mv-show">Show</span></summary>${orig}${o.url ? `<a class="link small" href="${o.url}" target="_blank" rel="noopener">Open it in a new tab</a>` : ''}</details></div>`;
}
/* a meal's line in the planner's grid: no figure yet, or an estimate, said on the meal itself */
const mrSlotWord = x =>
  !(x.k > 0)
    ? '<span class="mv-warn">No figure yet</span>'
    : `${fmt(x.k)} kcal · ${r0(x.p)} g${x.e ? ' · Estimate' : ''}`;
/* in a meal's sheet: what the file said, and its figures to type or change (a typed meal only) */
function mrSlotHtml(x) {
  if (x.rid || !(MP.ed.read || !(x.k > 0) || x.e)) return '';
  const s = mrOf(x),
    v = k => (x[k] != null && (k !== 'k' || x.k > 0) && (k !== 'p' || x.k > 0) ? x[k] : '');
  return `<div class="card stack" id="mrFig" style="gap:var(--s2)"><b>Its figures</b>
    ${s && s.foods.length ? `<p class="small muted">In your file: ${s.foods.map(f => esc(f.amount ? f.amount + ' ' + f.name : f.name)).join(', ')}.</p>` : ''}
    <p class="tiny muted">${
      !(x.k > 0)
        ? esc((s && s.why) || 'This meal has no figure yet.') + ' Type what a serving comes to.'
        : x.e
          ? `Added up from Ember’s food data by the weights in your file ${srcBadge('AI')}. Change it if you have your own figure, and it is shown as yours.`
          : 'Shown to the client as your own figures.'
    }</p>
    <div class="kt-hand"><label class="f">kcal<input class="inp" id="mrK" inputmode="numeric" value="${v('k')}"></label><label class="f">Protein, g<input class="inp" id="mrP" inputmode="numeric" value="${v('p')}"></label><label class="f">Carbs, g<input class="inp" id="mrC" inputmode="numeric" value="${v('c')}" placeholder="Optional"></label><label class="f">Fat, g<input class="inp" id="mrF" inputmode="numeric" value="${v('f')}" placeholder="Optional"></label></div>
    <button class="btn sm" data-act="mrFigSave" style="align-self:flex-start">Save its figures</button></div>`;
}
A.mrFigSave = () => {
  const s = MP.slot,
    x = MP.ed && MP.ed.b.days[s.d] && MP.ed.b.days[s.d].meals[s.i];
  if (!x || x.rid) return;
  const v = id => (($(id) || {}).value || '').trim().replace(/,/g, ''),
    k = clamp(r0(num(v('#mrK'))), 0, 5000);
  if (!k) return toast('Add its calories.');
  x.k = k;
  x.p = clamp(r0(num(v('#mrP'))), 0, 400);
  if (v('#mrC') !== '' && v('#mrF') !== '') {
    x.c = clamp(r0(num(v('#mrC'))), 0, 900);
    x.f = clamp(r0(num(v('#mrF'))), 0, 400);
  } else {
    delete x.c;
    delete x.f;
  }
  delete x.e; // the coach's own figure now
  closeSheet();
  mpDraw();
};
/* once the plan is saved it is the coach's own: the original's copy in memory goes */
function mrKept(ed) {
  if (!ed || !ed.read) return;
  const o = ed.read.orig;
  [o.url, ...o.urls].filter(Boolean).forEach(u => URL.revokeObjectURL(u));
  delete ed.read;
  mvMoveTell('plans');
}
