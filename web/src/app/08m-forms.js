/* ================= forms: a coach's own questions, and the answers =================
   Each coach builds their own forms: a consultation form, a check-in, anything else. Ember ships starters
   that a coach copies and changes; nothing is fixed. A form is kept with the coach's other documents. When a
   coach sets a form for a client, the questions travel with what the coach sets (so the client's app needs
   no access to the coach's documents), and each answer is stored with the question as it was asked, so
   changing a form later does not rewrite what someone already said.

   Kinds of form:
     consult  the consultation form, sent once when someone becomes a client
     checkin  a check-in on a schedule; the week's figures from the diary go with it
     self     a check-in the client does for themselves on a schedule (their relationship with food, say) */
const Q_KINDS = {
  long: 'Long answer',
  text: 'Short answer',
  num: 'Number',
  scale: 'Scale, 1 to 10',
  scale5: 'Scale, 1 to 5',
  one: 'One choice',
  many: 'Several choices',
  yn: 'Yes or no',
  date: 'Date',
  meas: 'Measurement, cm',
  photo: 'Progress photos',
};
const FORM_KINDS = { consult: 'Consultation', checkin: 'Check-in', self: 'Self check-in', screen: 'Health screening' };
/* is a form answer waiting for the coach: not the client's own check-in, and not an agreement, which needs no reply */
const ckWaits = k => !k.feedback && k.kind !== 'self' && k.kind !== 'agree';
/* forms asked once rather than on a schedule */
const FORM_ONCE = ['consult', 'screen'];
const qNorm = q => (typeof q === 'string' ? { t: q, k: 'long' } : { k: 'long', ...q });
const FORM_STARTERS = {
  consult: {
    title: 'Consultation',
    qs: [
      { t: 'What do you want to achieve, and by when?', k: 'long', r: 1 },
      { t: 'What has got in the way before?', k: 'long' },
      { t: 'How many days a week can you train?', k: 'one', o: ['1', '2', '3', '4', '5', '6 or more'], r: 1 },
      { t: 'Where will you train?', k: 'many', o: ['A gym', 'At home with weights', 'At home, no kit', 'Outdoors'] },
      { t: 'Any injuries, pain or conditions I should know about?', k: 'long' },
      { t: 'Has a doctor ever told you not to exercise, or to take care with it?', k: 'yn', r: 1 },
      { t: 'What do you usually eat on a normal day?', k: 'long' },
      { t: 'Foods you do not eat or cannot eat', k: 'text' },
      { t: 'How many hours do you sleep on a typical night?', k: 'num', u: 'hours' },
      { t: 'How would you rate your stress at the moment?', k: 'scale' },
      { t: 'Anything else you want me to know?', k: 'long' },
    ],
  },
  checkin: {
    title: 'Weekly check-in',
    qs: [
      { t: 'How did the week go overall?', k: 'scale', r: 1 },
      { t: 'What went well?', k: 'long' },
      { t: 'What got in the way?', k: 'long' },
      { t: 'How was your energy?', k: 'scale5' },
      { t: 'How was your sleep?', k: 'scale5' },
      { t: 'Anything you want to change next week?', k: 'long' },
    ],
  },
  // Ember's own plain questions, for a coach to check with their insurer and change. General guidance: it is
  // not a medical assessment, and a "yes" is something to talk through, not a verdict.
  screen: {
    title: 'Health screening',
    qs: [
      {
        t: 'Has a doctor ever said you have a heart condition, or that you should only exercise under medical advice?',
        k: 'yn',
        r: 1,
      },
      { t: 'Do you get chest pain, or feel faint or dizzy, when you are active?', k: 'yn', r: 1 },
      { t: 'Do you have a bone, joint or muscle problem that exercise could make worse?', k: 'yn', r: 1 },
      { t: 'Are you taking medication for blood pressure, your heart or diabetes?', k: 'yn', r: 1 },
      { t: 'Are you pregnant, or have you given birth in the last six months?', k: 'yn', r: 1 },
      { t: 'Have you had an operation or been in hospital in the last year?', k: 'yn', r: 1 },
      { t: 'Have you ever been told you have an eating disorder, or do you worry about your eating?', k: 'yn', r: 1 },
      { t: 'If you answered yes to any of these, tell me a little more', k: 'long' },
      { t: 'Anything else about your health I should know before we start?', k: 'long' },
    ],
  },
  self: {
    title: 'Relationship with food',
    qs: [
      { t: 'How relaxed did you feel around food this week?', k: 'scale' },
      { t: 'Did you eat without distraction at least once a day?', k: 'yn' },
      { t: 'A meal you enjoyed this week', k: 'text' },
      { t: 'Anything that felt hard?', k: 'long' },
    ],
  },
};
/* ---------- drawing a form and reading it back ---------- */
/* a question asked only when an earlier one was answered a certain way: which question that is, by its place */
const qIfAt = (qs, i) => {
  const q = qNorm(qs[i]);
  if (!q.if || !q.if.q) return -1;
  const at = qs.findIndex(x => qNorm(x).t === q.if.q);
  return at >= 0 && at < i ? at : -1;
};
function formFields(qs, pre) {
  return qs
    .map(qNorm)
    .map((q, i) => {
      const html = formFieldInner(q, i, pre),
        at = qIfAt(qs, i);
      // hidden until the answer it depends on is given; fmPick shows and hides it
      return at >= 0
        ? `<div class="fq-if" data-if="${pre + at}" data-v="${esc(String(q.if.v))}" hidden>${html}</div>`
        : html;
    })
    .join('');
}
function formFieldInner(q0, i, pre) {
  return [q0]
    .map(q => {
      const id = pre + i,
        label = `${esc(q.t)}${q.r ? ' <span class="muted">(needed)</span>' : ''}`,
        pick = (opts, many, cls = '') =>
          `<div class="f">${label}<div class="opts ${cls}" id="${id}" data-many="${many ? 1 : 0}">${opts.map(o => `<button type="button" data-act="fmPick" data-v="${esc(String(o))}" aria-pressed="false">${esc(String(o))}</button>`).join('')}</div></div>`;
      if (q.k === 'one' || q.k === 'many') return pick(q.o && q.o.length ? q.o : ['Yes', 'No'], q.k === 'many');
      if (q.k === 'yn') return pick(['Yes', 'No'], false);
      if (q.k === 'scale' || q.k === 'scale5')
        return pick(
          Array.from({ length: q.k === 'scale' ? 10 : 5 }, (x, n) => n + 1),
          false,
          'scale',
        );
      if (q.k === 'text') return `<label class="f">${label}<input class="inp" id="${id}" maxlength="200"></label>`;
      if (q.k === 'num' || q.k === 'meas')
        return `<label class="f">${label}<span class="row" style="gap:8px"><input class="inp" id="${id}" inputmode="decimal" style="max-width:140px"><span class="muted small">${esc(q.k === 'meas' ? 'cm' : q.u || '')}</span></span></label>`;
      if (q.k === 'date') return `<label class="f">${label}<input class="inp" id="${id}" type="date"></label>`;
      if (q.k === 'photo')
        return `<div class="f">${label}<div class="fq-ph" id="${id}" data-photo="1">${fmPhotoRow(id)}</div></div>`;
      return `<label class="f">${label}<textarea class="inp" id="${id}" rows="2" maxlength="1500" autocapitalize="sentences"></textarea></label>`;
    })
    .join('');
}
A.fmPick = (d, el) => {
  const box = el.parentElement,
    on = el.getAttribute('aria-pressed') !== 'true';
  if (box.dataset.many !== '1') $$('button', box).forEach(b => b.setAttribute('aria-pressed', 'false'));
  el.setAttribute('aria-pressed', on ? 'true' : 'false');
  // questions that hang on this answer
  const picked = $$('button[aria-pressed="true"]', box).map(b => b.dataset.v);
  $$(`.fq-if[data-if="${box.id}"]`).forEach(w => (w.hidden = !picked.includes(w.dataset.v)));
};
/* progress photos asked for in a form: each is added through the usual photo sheet, and the person chooses,
   photo by photo, to share it with their coach. What the answer records is which poses were shared today. */
const FMP = {}; // by field id: the poses shared from this form
function fmPhotoRow(id) {
  const got = FMP[id] || {};
  return `<div class="row" style="gap:8px;flex-wrap:wrap">${Object.entries(POSES)
    .map(
      ([k, l]) =>
        `<button type="button" class="btn sm ${got[k] ? '' : 'ghost'}" data-act="fmPhoto" data-id="${id}" data-pose="${k}">${ic(got[k] ? 'check' : 'camera')} ${l}${got[k] ? ' shared' : ''}</button>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted" style="margin-top:6px">Each photo is yours. Your coach sees only the ones you share here, and you can unshare any of them later under Progress photos.</p>`;
}
A.fmPhoto = ({ id, pose }) => {
  PHO.pend = { cid: '', form: id, pose };
  $('#fileProg').click();
};
/* called when a photo added from a form has been saved */
function fmPhotoDone(id, pose, shared) {
  if (shared) (FMP[id] = FMP[id] || {})[pose] = 1;
  const box = $('#' + id);
  if (box) box.innerHTML = fmPhotoRow(id);
}
/* the answers, each with the question as asked; `missing` is the first needed question left empty */
function formRead(qs, pre) {
  let missing = '';
  const answers = qs.map(qNorm).map((q, i) => {
    const el = $('#' + pre + i);
    let a = '';
    if (el && el.closest('.fq-if[hidden]')) return { q: q.t, a: '', skip: 1 }; // not asked this time
    if (el && el.dataset.photo)
      a = Object.keys(FMP[el.id] || {})
        .map(k => POSES[k])
        .join(', ');
    else if (el && el.classList.contains('opts'))
      a = $$('button[aria-pressed="true"]', el)
        .map(b => b.dataset.v)
        .join(', ');
    else if (el) a = String(el.value || '').trim();
    if ((q.k === 'num' || q.k === 'meas') && a) a = String(num(a)) + (q.k === 'meas' ? ' cm' : q.u ? ' ' + q.u : '');
    if (q.r && !a && !missing) missing = q.t;
    return { q: q.t, a: a.slice(0, 1500), ...(q.k === 'meas' && a ? { cm: num(a) } : {}) };
  });
  return { answers, missing };
}

/* ---------- the coach's forms ---------- */
let FORMS = null,
  FE = null;
async function formsLoad() {
  if (!FORMS) FORMS = (await Store.list('forms')).filter(f => f && f.id).sort((a, b) => (a.title < b.title ? -1 : 1));
  return FORMS;
}
// an archived form stays on the Forms page, out of the way, and is not offered when a form is set for a client
const formsOf = kind => (FORMS || []).filter(f => f.kind === kind && !f.arch);
/* Forms is a page of its own (08vn-forms.js): the side bar, the Library and anywhere else that says Forms go to it */
A.cfForms = () => {
  closeAll();
  FMV.id = '';
  FMV.t = 'q';
  A.tab({ tab: 'forms' });
};
A.cfNew = ({ kind }) => {
  const st = FORM_STARTERS[kind];
  FE = st
    ? { id: '', kind, title: st.title, qs: clone(st.qs) }
    : { id: '', kind: 'checkin', title: '', qs: [{ t: '', k: 'long' }] };
  feOpen();
};
A.cfEdit = ({ id }) => {
  const f = (FORMS || []).find(x => x.id === id);
  if (!f) return;
  FE = clone(f);
  feOpen();
};
/* the builder opens on the Forms page there, and over whatever is open anywhere else (such as setting a client's
   check-in, where a new form is written without leaving the client) */
let FEH = 'sheet';
function feOpen() {
  if (S.tab === 'forms' && !sheets.length) {
    FEH = 'page';
    FMV.id = FE.id || 'new';
    FMV.t = 'q';
    render();
    $('#main').scrollTop = 0;
  } else cfOpenEditor();
}
function cfOpenEditor() {
  FEH = 'sheet';
  openSheet(
    `${sh(FE.id ? 'Edit form' : 'New form')}<div class="sheet-b" id="feBody"></div><div class="sheet-f">${FE.id ? `<button class="btn ghost" style="width:auto" data-act="cfDelete" aria-label="Delete this form">${ic('trash')}</button>` : ''}<button class="btn ghost" data-act="cfPreview">Preview</button><button class="btn" data-act="cfSave">Save</button></div>`,
    true,
  );
  feDraw();
}
/* keep what is typed in the editor before it is redrawn */
function feKeep() {
  if (!$('#feTitle')) return;
  FE.title = $('#feTitle').value;
  FE.kind = $('#feKind').value;
  FE.qs.forEach((q, i) => {
    q.t = $('#feQ' + i).value;
    q.k = $('#feK' + i).value;
    const o = $('#feO' + i),
      u = $('#feU' + i);
    if (o)
      q.o = o.value
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
        .slice(0, 12);
    if (u) q.u = u.value.trim().slice(0, 12);
    // a number answer drawn in the client's Wellness as sleep or steps, for clients without a watch (08vh-wellness.js)
    const w = $('#feW' + i);
    if (w && w.value && q.k === 'num') {
      q.w = w.value;
      if (!q.u) q.u = w.value === 'sl' ? 'hours' : 'steps';
    } else delete q.w;
    q.r = $('#feR' + i).getAttribute('aria-pressed') === 'true' ? 1 : 0;
  });
  // "only if": read after every question's wording is, since it names the question it hangs on
  FE.qs.forEach((q, i) => {
    const el = $('#feIf' + i),
      [j, v] = el && el.value ? el.value.split('|') : [];
    if (el && el.value && FE.qs[+j]) q.if = { q: FE.qs[+j].t, v };
    else delete q.if;
  });
}
/* the earlier questions a question can hang on (yes or no, or one choice), as the options of a select */
function feIfOpts(i) {
  const q = qNorm(FE.qs[i]),
    at = qIfAt(FE.qs, i);
  const opts = FE.qs
    .slice(0, i)
    .map(qNorm)
    .flatMap((p, j) =>
      p.t.trim() && (p.k === 'yn' || p.k === 'one')
        ? (p.k === 'yn' ? ['Yes', 'No'] : p.o || []).map(
            v =>
              `<option value="${j}|${esc(v)}" ${at === j && q.if.v === v ? 'selected' : ''}>Only if "${esc(p.t.slice(0, 40))}" is ${esc(v)}</option>`,
          )
        : [],
    );
  return opts.length
    ? `<select class="inp" id="feIf${i}" aria-label="When to ask question ${i + 1}"><option value="">Always ask</option>${opts.join('')}</select>`
    : '';
}
function feDraw() {
  const b = $('#feBody');
  if (!b) return;
  b.innerHTML = feHtml();
  fmPreview();
}
function feHtml() {
  const canAi = AI.sample && FE.kind !== 'screen';
  return `${FE.rd ? `<div class="banner" id="frStrip">${ic('spark')}<span>Read by Ember AI from your own form. Check each question against your original; saving it makes it yours.</span></div>` : ''}${FE.ai ? `<div class="banner" id="fdStrip">${ic('spark')}<span>Drafted by Ember AI. Read every question before you use it: nothing reaches a client until you save the form and set it for them.</span></div>` : ''}
    ${canAi ? `<button class="link" data-act="formAiOpen" data-in="1" id="fdEdit" style="align-self:flex-start">${ic('spark')} ${FE.qs.some(q => qNorm(q).t.trim()) ? 'Change with Ember AI' : 'Draft with Ember AI'}</button>` : ''}
    <label class="f">Title<input class="inp" id="feTitle" maxlength="60" value="${esc(FE.title)}" placeholder="Weekly check-in"></label>
    <label class="f">Used as<select class="inp" id="feKind">${Object.entries(FORM_KINDS)
      .map(([k, l]) => `<option value="${k}" ${k === FE.kind ? 'selected' : ''}>${l}</option>`)
      .join('')}</select></label>
    ${FE.qs
      .map((q, i) => {
        q = qNorm(q);
        return `<div class="card stack" style="gap:8px"><div class="between"><b class="small">Question ${i + 1}${q.ai ? ' <span class="pill" data-changed>Changed</span>' : ''}</b><span class="row" style="gap:2px"><button class="icon-btn" data-act="feMove" data-i="${i}" data-by="-1" aria-label="Move question ${i + 1} up" ${i ? '' : 'disabled'} style="transform:rotate(90deg)">${ic('chev-l')}</button><button class="icon-btn" data-act="feMove" data-i="${i}" data-by="1" aria-label="Move question ${i + 1} down" ${i < FE.qs.length - 1 ? '' : 'disabled'} style="transform:rotate(90deg)">${ic('chev-r')}</button><button class="icon-btn" data-act="feDel" data-i="${i}" aria-label="Remove question ${i + 1}">${ic('x')}</button></span></div>
        <input class="inp" id="feQ${i}" maxlength="160" value="${esc(q.t)}" placeholder="What do you want to ask?" aria-label="Question ${i + 1}">
        <div class="two"><select class="inp" id="feK${i}" data-on="feKind" aria-label="Kind of answer">${Object.entries(
          Q_KINDS,
        )
          .map(([k, l]) => `<option value="${k}" ${k === q.k ? 'selected' : ''}>${l}</option>`)
          .join(
            '',
          )}</select><button class="chk" id="feR${i}" data-act="cgPageOpen" aria-pressed="${q.r ? 'true' : 'false'}"><span class="tb"></span><span>Needed</span></button></div>
        ${q.k === 'one' || q.k === 'many' ? `<input class="inp" id="feO${i}" maxlength="300" value="${esc((q.o || []).join(', '))}" placeholder="Choices, separated by commas" aria-label="Choices">` : ''}${q.k === 'num' ? `<input class="inp" id="feU${i}" maxlength="12" value="${esc(q.u || '')}" placeholder="Unit, for example hours" aria-label="Unit"><label class="f tiny">Also show in Wellness<select class="inp" id="feW${i}" aria-label="Show the answers in Wellness"><option value="">No</option><option value="sl" ${q.w === 'sl' ? 'selected' : ''}>As sleep, hours a night</option><option value="st" ${q.w === 'st' ? 'selected' : ''}>As steps a day</option></select></label>` : ''}${q.k === 'photo' ? `<p class="tiny muted">They are asked for a front, side and back photo. Each is theirs: you see only the ones they choose to share.</p>` : ''}${feIfOpts(i)}</div>`;
      })
      .join('')}
    <button class="addline" data-act="feAdd">${ic('plus')} Add a question</button>`;
}
I.feKind = () => {
  feKeep();
  feDraw();
};
A.feAdd = () => {
  feKeep();
  if (FE.qs.length >= 30) return toast('Thirty questions is the most a form can hold.');
  FE.qs.push({ t: '', k: 'long' });
  feDraw();
};
A.feDel = ({ i }) => {
  feKeep();
  FE.qs.splice(+i, 1);
  feDraw();
};
A.feMove = ({ i, by }) => {
  feKeep();
  const a = +i,
    b = a + +by;
  if (b < 0 || b >= FE.qs.length) return;
  [FE.qs[a], FE.qs[b]] = [FE.qs[b], FE.qs[a]];
  feDraw();
};
A.cfPreview = () => {
  feKeep();
  openSheet(
    `${sh(FE.title || 'Preview')}<div class="sheet-b"><div class="banner">${ic('search')}<span>This is how your client sees it. Nothing here is sent.</span></div>${formFields(
      FE.qs.filter(q => q.t.trim()),
      'pv',
    )}</div>`,
    true,
  );
};
A.cfSave = () => {
  feKeep();
  const before = FE.id ? (FORMS || []).find(f => f.id === FE.id) : null;
  FE.title = FE.title.trim().slice(0, 60);
  FE.qs = FE.qs
    .map(qNorm)
    .filter(q => q.t.trim())
    .map(({ ai, ...q }) => q);
  delete FE.ai;
  delete FE.rd;
  if (!FE.title) return toast('Give the form a title.');
  if (!FE.qs.length) return toast('Add at least one question.');
  if (!FE.id) FE.id = newId();
  FE.at = today();
  Store.put('forms', FE.id, FE);
  FORMS = (FORMS || []).filter(f => f.id !== FE.id).concat([clone(FE)]);
  FORMS.sort((a, b) => (a.title < b.title ? -1 : 1));
  if (FEH === 'sheet') {
    closeSheet();
    if ($('#ccBody')) renderClient();
    // a form picker open underneath shows the form just saved, already chosen
    if ($('#ckPick') && CKF) $('#ckPick').innerHTML = ckPickOpts(CKF.fk, FE.kind === CKF.fk ? FE.id : '');
  } else {
    FMV.id = FE.id;
    render();
  }
  toast('Form saved.');
  // clients who have this form keep the questions they were sent until the coach says to update them
  fmAskUpdate(FE, before);
};
/* ---------- Ember AI drafts a form, or changes one, from what the coach asks for ---------- */
/* Only the coach's own words, the kind, the length, their style and the form being changed go to Ember AI,
   never a client's data. What comes back is checked twice (on the server and here) and opens in the builder
   unsaved, so the coach reads and changes it before it is used. A health screening is never drafted: its wording
   is for the coach to check with their insurer. */
const FD_KIND_WORDS = {
  checkin: 'check-in',
  consult: 'consultation form for a new client',
  self: 'self check-in the client does for themselves',
};
let FDR = null;
A.formAiOpen = ({ in: inEditor } = {}) => {
  if (!AI.sample) return;
  if (inEditor) feKeep();
  const change = !!inEditor && FE.qs.some(q => qNorm(q).t.trim());
  FDR = { inEditor: !!inEditor, change };
  const kind = inEditor ? FE.kind : 'checkin';
  openSheet(
    `${sh(change ? 'Change with Ember AI' : 'Draft a form with Ember AI')}<div class="sheet-b">
    <label class="f">${change ? 'What to change' : 'What it is for'}<textarea class="inp" id="fdAsk" rows="4" maxlength="400" placeholder="${change ? 'Make it shorter, and add a question about digestion' : 'A weekly check-in for fat-loss clients, under two minutes. Ask about hunger, stress and what got in the way.'}"></textarea></label>
    ${
      inEditor
        ? ''
        : `<label class="f">Used as<select class="inp" id="fdKind">${FORM_DRAFT_KINDS.map(k => `<option value="${k}" ${k === kind ? 'selected' : ''}>${FORM_KINDS[k]}</option>`).join('')}</select></label>`
    }
    ${
      change
        ? ''
        : `<label class="f">Length<select class="inp" id="fdLen"><option value="quick">Quick, about 5 questions</option><option value="standard" selected>Standard, about 8</option><option value="thorough">Thorough, about 12</option></select></label>`
    }
    <p class="tiny muted">Only what you write here${change ? ' and the form itself' : ''} goes to Ember AI, with your writing style if you have described it. No client's details are sent. ${kind === 'checkin' ? 'It leaves out what every check-in already brings: their calories, protein, sessions, weight and streak. ' : ''}You read and change the draft before you save it.</p></div>
    <div class="sheet-f"><button class="btn" data-act="formAiGo" id="fdGo">${change ? 'Change it' : 'Draft it'}</button></div>`,
    true,
  );
};
A.formAiGo = async () => {
  const ask = ($('#fdAsk').value || '').trim();
  if (ask.length < 4) return toast('Say in a few words what the form is for.');
  const kind = FDR.inEditor ? FE.kind : $('#fdKind').value,
    n = FDR.change
      ? FE.qs.filter(q => qNorm(q).t.trim()).length
      : FORM_DRAFT_LENGTHS[$('#fdLen') ? $('#fdLen').value : 'standard'] || 8;
  if (!FORM_DRAFT_KINDS.includes(kind)) return toast('Ember AI does not draft a health screening. Start from Ember’s.');
  const cur = FDR.change
      ? JSON.stringify({
          title: FE.title,
          qs: FE.qs
            .map(qNorm)
            .filter(q => q.t.trim())
            .map(({ t, k, o, u, r }) => ({ t, k, ...(o ? { o } : {}), ...(u ? { u } : {}), ...(r ? { r } : {}) })),
        }).slice(0, 8000)
      : 'none',
    go = $('#fdGo');
  go.disabled = true;
  go.textContent = 'Drafting…';
  let got = null;
  try {
    got = formDraftCheck(
      await AI.sample.json(
        [
          'form_draft',
          { kind: FD_KIND_WORDS[kind], n: String(n), ask: ask.slice(0, 400), current: cur, tone: coTone() || '' },
        ],
        { cache: false },
      ),
    );
    if (!got) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
  } catch (e) {
    if ($('#fdGo')) {
      go.disabled = false;
      go.textContent = FDR.change ? 'Change it' : 'Draft it';
    }
    return toast(aiError(e));
  }
  closeSheet();
  if (FDR.inEditor) {
    // what is new or worded differently is marked Changed until the form is saved
    const was = new Set(FE.qs.map(q => qNorm(q).t.trim().toLowerCase()));
    FE.qs = got.qs.map(q => (was.has(q.t.toLowerCase()) ? q : { ...q, ai: 1 }));
    if (!FDR.change) FE.title = FE.title.trim() || got.title;
    FE.ai = 1;
    feDraw();
  } else {
    FE = { id: '', kind, title: got.title, qs: got.qs.map(q => ({ ...q, ai: 1 })), ai: 1 };
    feOpen();
  }
  toast(FDR.change ? 'Changed. Check it, then save.' : 'Drafted. Check every question, then save.');
};
A.cfDelete = () => {
  Store.del('forms', FE.id);
  FORMS = FORMS.filter(f => f.id !== FE.id);
  if (FEH === 'sheet') closeSheet();
  else {
    FMV.id = '';
    render();
  }
  toast('Form deleted. Clients who have it keep it, and answers already given are kept.');
};

/* ---------- what a coach sets arrives in the client's app ---------- */
/* Everything set for a client beyond a programme and targets is kept as it came, under P.co, newest wins. */
const CO_PARTS = [
  'screen',
  'agree',
  'pack',
  'pulse',
  'hours',
  'report',
  'hold',
  'consult',
  'self',
  'phases',
  'habits',
  'supps',
  'vault',
  'extras',
  'recipes',
  'menu',
  'steps',
  'mealplan',
  'upd',
  'cal',
  'trv',
  'load',
];
function cgApplyMore(a, seen) {
  let changed = false;
  if (a.checkin && a.checkin.v > (seen.checkin || 0)) {
    const f = a.checkin.form || { title: 'Check-in', qs: a.checkin.qs || [] };
    P.ckForm = {
      title: f.title || 'Check-in',
      qs: (f.qs || []).slice(0, 30),
      wd: a.checkin.wd || 0,
      every: a.checkin.every || 1,
      tm: CK_TM.test(a.checkin.tm || '') ? a.checkin.tm : '',
      late: a.checkin.late && a.checkin.late.on ? clamp(r0(num(a.checkin.late.n)), 1, 3) : 0,
    };
    seen.checkin = a.checkin.v;
    changed = true;
  }
  if (a.brand && a.brand.v > (seen.brand || 0)) {
    P.coachBrand = a.brand.colour || '';
    P.coachPage = /^[a-z0-9][a-z0-9-]{2,29}$/.test(a.brand.slug || '') ? a.brand.slug : '';
    P.coachPhoto = photoOk(a.brand.photo) ? a.brand.photo : '';
    seen.brand = a.brand.v;
    changed = true;
  }
  // calls and events the coach suggests: each is offered once
  if (a.ev && a.ev.v > (seen.ev || 0)) {
    const known = new Set(P.evSeen || []),
      fresh = (a.ev.list || [])
        .filter(e => e && e.id && !known.has(e.id) && /^\d{4}-\d\d-\d\d$/.test(e.d) && e.d >= today())
        .map(e => ({
          id: String(e.id).slice(0, 20),
          t: String(e.t || 'Call').slice(0, 60),
          d: e.d,
          tm: /^\d\d:\d\d$/.test(e.tm) ? e.tm : '',
          min: clamp(r0(num(e.min)), 0, 600),
        }));
    if (fresh.length) {
      P.offer = P.offer || {};
      P.offer.ev = (P.offer.ev || []).concat(fresh).slice(-6);
      P.evSeen = (P.evSeen || []).concat(fresh.map(e => e.id)).slice(-40);
    }
    seen.ev = a.ev.v;
    changed = true;
  }
  // a reminder or a request for photos from one of the coach's rules: shown on Today until it is dealt with
  for (const k of ['nudge', 'photos'])
    if (a[k] && a[k].v > (seen[k] || 0)) {
      P.coAsk = {
        ...(P.coAsk || {}),
        [k]: { t: String(a[k].t || '').slice(0, 600), kind: String(a[k].k || ''), v: a[k].v },
      };
      seen[k] = a[k].v;
      changed = true;
    }
  P.co = P.co || {};
  for (const k of CO_PARTS)
    if (a[k] && a[k].v > (seen[k] || 0)) {
      P.co[k] = a[k];
      seen[k] = a[k].v;
      changed = true;
    }
  return changed;
}

/* ---------- the client: forms to fill in ---------- */
const CK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ckWeek = () => weekStart(today());
const weeksSince = k => (k ? Math.round((pdate(ckWeek()) - pdate(k)) / 6048e5) : 999);
const coached = () => hasCoach() && CG.coach.status === 'active';
/* the check-in's day has come, and on the day itself its time (the coach's, where the client is) */
const ckReady = f => {
  const wd = wdOf(today());
  if (wd !== (f.wd || 0)) return wd > (f.wd || 0);
  const now = new Date();
  return !f.tm || String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') >= f.tm;
};
/* which forms are waiting for this person, in the order to show them */
function formsDue() {
  if (!coached()) return [];
  const out = [],
    co = P.co || {};
  if (co.consult && co.consult.form && P.consultSent !== co.consult.v)
    out.push({ kind: 'consult', form: co.consult.form, note: 'Your coach reads this before building your plan.' });
  if (co.screen && co.screen.form && co.screen.form.qs.length && P.screenSent !== co.screen.v)
    out.push({
      kind: 'screen',
      form: co.screen.form,
      note: 'Your coach asks this before you train with them. It is not a medical assessment: if anything worries you, see your GP first.',
    });
  const f = P.ckForm;
  if (f && f.qs.length && weeksSince(P.ckSent) >= (f.every || 1) && ckReady(f))
    out.push({ kind: 'checkin', form: f, note: 'Your figures for the week are filled in for you.' });
  const s = co.self && co.self.form;
  if (s && s.qs.length && weeksSince(P.selfSent) >= (co.self.every || 1) && wdOf(today()) >= (co.self.wd || 0))
    out.push({ kind: 'self', form: s, note: 'A few questions for you. Your coach sees your answers.' });
  return out;
}
/* the week's figures, cut to what is shared, as label and value pairs */
function ckFigures() {
  const st = sharedCopy({ st: myStatus() }, CG.coach ? CG.coach.share : {}).st,
    out = [['Streak', st.streak + (st.streak === 1 ? ' day' : ' days')]];
  if (st.logged7 != null)
    out.push(
      ['Food logged', st.logged7 + ' of 7 days'],
      ['Calories', fmt(st.kcalAvg) + ' a day against ' + fmt(st.kcalT)],
      ['Protein', st.protAvg + ' g a day against ' + st.protT + ' g'],
    );
  if (st.sess7 != null) out.push(['Sessions', st.sess7 + (st.plan7 ? ' of ' + st.plan7 + ' planned' : '')]);
  if (st.prs14) out.push(['Records, last 14 days', String(st.prs14)]);
  if (st.pain != null) out.push(['Rehab pain', st.pain + ' out of 10']);
  if (st.kg != null)
    out.push([
      'Weight',
      st.kg + ' kg' + (st.kg30 != null ? ', ' + (st.kg30 > 0 ? '+' : '') + st.kg30 + ' kg in a month' : ''),
    ]);
  if (st.ready != null) out.push(['Recovery today', readyWords(st)]);
  return out;
}
const ckFigureRows = figs =>
  figs
    .map(
      ([l, v]) =>
        `<div class="between small" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="muted">${esc(l)}</span><b style="text-align:right">${esc(v)}</b></div>`,
    )
    .join('');
function cgCheckinCard() {
  if (!hasCoach()) return '';
  const who = esc(CG.coach.coach_name),
    last = (CG.cks || []).find(k => k.feedback);
  const reply =
    last && last.feedback_at > (P.ckSeen || '')
      ? `<section class="card stack" style="border-color:var(--ember)"><div><div class="tiny muted">From your coach, ${who}</div><h2>A reply to your ${last.kind === 'consult' ? 'consultation' : 'check-in'}</h2></div>${fbCard(last.feedback, last.answers)}<button class="btn sm ghost" data-act="cgCkRead" style="align-self:flex-start">Got it</button></section>`
      : '';
  return (
    reply +
    (guided() ? [] : formsDue()) // with an account, what is due is a row on To do today

      .map(
        d =>
          `<section class="card stack"><div><div class="tiny muted">For your coach, ${who}</div><h2>${esc(d.form.title || FORM_KINDS[d.kind])}</h2></div><p class="small muted">${d.form.qs.length} question${d.form.qs.length === 1 ? '' : 's'}. ${d.note}</p><button class="btn sm" data-act="cgCheckin" data-kind="${d.kind}" style="align-self:flex-start">Start</button></section>`,
      )
      .join('')
  );
}
/* what one of the coach's rules asked for: a reminder, or progress photos. The client decides; nothing is shared by it */
function cgAskCards() {
  if (!hasCoach() || !P.coAsk) return '';
  const who = esc(CG.coach.coach_name),
    n = P.coAsk.nudge,
    p = P.coAsk.photos,
    card = (title, t, btns) =>
      `<section class="card stack" style="border-color:var(--ember)"><div><div class="tiny muted">From your coach, ${who}</div><h2>${title}</h2></div>${t ? `<p class="small" style="white-space:pre-wrap">${esc(t)}</p>` : ''}<div class="row" style="gap:10px;flex-wrap:wrap">${btns}</div></section>`;
  return (
    (n
      ? card(
          n.kind === 'due' || n.kind === 'late' ? 'Your check-in' : 'A reminder',
          n.t,
          `<button class="btn sm ghost" data-act="cgAskDone" data-k="nudge">Got it</button>`,
        )
      : '') +
    (p
      ? card(
          'Progress photos',
          p.t,
          `<button class="btn sm ember" data-act="cgAskPhotos">${ic('camera')} Add photos</button><button class="btn sm ghost" data-act="cgAskDone" data-k="photos">Not now</button>`,
        ) + ''
      : '')
  );
}
A.cgAskDone = ({ k }) => {
  if (P.coAsk) delete P.coAsk[k];
  saveProfile();
  render();
};
A.cgAskPhotos = () => {
  if (P.coAsk) delete P.coAsk.photos;
  saveProfile();
  render();
  A.photos();
};
A.cgCkRead = () => {
  P.ckSeen = new Date().toISOString();
  saveProfile();
  render();
};
/* shown with any self check-in: where to turn if food is a struggle. General guidance, not a diagnosis. */
const SUPPORT_LINE =
  'If food or eating is weighing on you, you do not have to manage it alone. Bodywhys (bodywhys.ie) in Ireland and Beat (beateatingdisorders.org.uk) in the UK give free, confidential support, and your GP can help too.';
let FILL = null;
A.cgCheckin = ({ kind } = {}) => {
  const d = formsDue().find(x => x.kind === (kind || 'checkin')) || formsDue()[0];
  if (!d) return toast('There is nothing waiting for you to fill in.');
  FILL = d;
  if (d.kind === 'checkin' && coachingOn() && CG.ckOpened !== ckWeek()) {
    CG.ckOpened = ckWeek();
    cgApi()
      .then(api => api.ckOpened())
      .catch(() => {});
  }
  openSheet(
    `${sh((d.form.title || FORM_KINDS[d.kind]) + ' for ' + CG.coach.coach_name)}<div class="sheet-b">${d.kind === 'checkin' ? `<div class="card" style="padding:6px 14px"><div class="tiny muted" style="padding-top:6px">Sent with your answers, from your diary</div>${ckFigureRows(ckFigures())}</div>` : ''}
    ${formFields(d.form.qs, 'ckA')}
    <p class="tiny muted">${d.kind === 'checkin' ? 'Only figures from what you share with your coach are included. You can send it again until they reply.' : 'Your answers go to your coach and to nobody else.'}</p>${d.kind === 'self' ? `<p class="tiny muted">${SUPPORT_LINE}</p>` : ''}</div>
    <div class="sheet-f"><button class="btn ember" data-act="cgCheckinSend" id="ckGo">Send to ${esc(CG.coach.coach_name)}</button></div>`,
    true,
  );
};
A.cgCheckinSend = async () => {
  const d = FILL,
    { answers, missing } = formRead(d.form.qs, 'ckA');
  if (missing) return toast('Please answer: ' + missing);
  if (!answers.some(x => x.a)) return toast('Answer at least one question first.');
  const go = $('#ckGo');
  go.disabled = true;
  try {
    const week =
      d.kind === 'consult' ? '1970-01-01' : d.kind === 'screen' ? '1970-01-02' : d.kind === 'pkg' ? d.week : ckWeek();
    await (
      await cgApi()
    ).checkinSend(
      week,
      answers,
      d.kind === 'checkin' ? Object.fromEntries(ckFigures()) : {},
      d.kind,
      d.form.title || '',
    );
    if (d.kind === 'consult') P.consultSent = P.co.consult.v;
    else if (d.kind === 'screen') P.screenSent = P.co.screen.v;
    else if (d.kind === 'self') P.selfSent = week;
    else if (d.kind === 'pkg')
      pkgMark(d.pkg, d.step, true); // a form in a package: that step is done
    else P.ckSent = week;
    // a measurement asked for in a form is also kept with the person's own measurements
    const cm = answers.filter(a => a.cm);
    if (cm.length) measAdd(Object.fromEntries(cm.map(a => [a.q.slice(0, 24), a.cm])));
    saveProfile();
    closeAll();
    render();
    toast('Sent to your coach.', 'good');
  } catch (e) {
    go.disabled = false;
    toast(e && e.code === 'already_answered' ? 'Your coach has already replied to this one.' : cgWhy(e));
  }
};

/* ---------- the coach: setting forms for a client, and reading what comes back ---------- */
const EVERY = { 1: 'Every week', 2: 'Every two weeks', 4: 'Every four weeks' };
/* ---------- a check-in that sends itself ----------
   The server's clock (coach_ck_tick, every 15 minutes) opens each round at the coach's day and time in the
   client's own time zone and, if the coach asked, puts their own "ready" message in the conversation, then their
   own reminder once if it is not in after so many days. Only the coach's words go; Ember AI writes none of it.
   What the coach chose last is what each new client gets (CO.ckSend). */
const CK_SEND = {
  tm: '09:00',
  auto: { on: true, text: 'Hi {name}, your check-in is ready. A couple of minutes is all it takes.' },
  late: {
    on: true,
    n: 2,
    text: 'Hi {name}, your check-in has not come in yet. Send it over when you get a minute and I will go through it.',
  },
};
const CK_TM = /^([01]\d|2[0-3]):[0-5]\d$/;
/* the sending settings of a check-in, with Ember's defaults filling any gap */
const ckSendOf = cur => {
  const c = cur || {};
  return {
    tm: CK_TM.test(c.tm || '') ? c.tm : CK_SEND.tm,
    auto: { ...CK_SEND.auto, ...(c.auto || {}) },
    late: { ...CK_SEND.late, ...(c.late || {}) },
  };
};
/* the day new clients' check-ins fall on (0 Monday to 6 Sunday): the coach's choice in their first run, else Friday */
const ckNewDay = cur => (cur && Number.isInteger(cur.wd) && cur.wd >= 0 && cur.wd <= 6 ? cur.wd : 4);
/* a check-in set before sending existed has no settings of its own: it keeps working as before, unsent */
const ckSendOn = f => !!(f && f.auto && f.auto.on);
function ckSendFields(cur) {
  const s = ckSendOf(cur && cur.tm ? cur : CO.ckSend),
    chk = (id, on, label) =>
      `<button class="chk" id="${id}" data-act="cgPageOpen" aria-pressed="${on ? 'true' : 'false'}"><span class="tb"></span><span>${label}</span></button>`;
  return `<div class="card stack" id="ckSend" style="gap:10px"><label class="f">At<input class="inp" type="time" id="ckTm" value="${s.tm}"></label>
    ${chk('ckAuto', s.auto.on, 'Send it for me')}
    <textarea class="inp" id="ckAutoT" rows="2" maxlength="600" aria-label="Your message when it is ready">${esc(s.auto.text)}</textarea>
    ${chk('ckLate', s.late.on, 'Remind them if it is not in')}<select class="inp" id="ckLateN" aria-label="When to remind them">${[1, 2, 3].map(n => `<option value="${n}" ${n === s.late.n ? 'selected' : ''}>After ${n} day${n === 1 ? '' : 's'}</option>`).join('')}</select>
    <textarea class="inp" id="ckLateT" rows="2" maxlength="600" aria-label="Your reminder">${esc(s.late.text)}</textarea>
    <p class="tiny muted">These are your own words, sent in your conversation at that time where they are, even when Ember is closed. {name} becomes their first name. They see each one marked Scheduled, and a reminder goes once.</p></div>`;
}
/* the settings as the coach left them; null (with a word why) if one cannot be used */
function ckSendRead() {
  if (!$('#ckSend')) return {};
  const on = id => $('#' + id).getAttribute('aria-pressed') === 'true',
    tm = $('#ckTm').value || CK_SEND.tm,
    auto = { on: on('ckAuto'), text: $('#ckAutoT').value.trim().slice(0, 600) },
    late = {
      on: on('ckLate'),
      n: clamp(r0(num($('#ckLateN').value)), 1, 3),
      text: $('#ckLateT').value.trim().slice(0, 600),
    };
  if (!CK_TM.test(tm)) return (toast('Choose a time, such as 09:00.'), null);
  if ((auto.on && !auto.text) || (late.on && !late.text)) return (toast('Write the message, or switch it off.'), null);
  return { tm, auto, late };
}
let CKF = null;
/* the coach's own forms of one kind, then Ember's starter, then off */
/* the form chosen is found by its id (cur), or by its title for one set before forms were tracked */
const ckPickOpts = (fk, cur) => {
  const mine = formsOf(fk),
    is = f => (cur && typeof cur === 'object' ? (cur.fid ? cur.fid === f.id : cur.title === f.title) : cur === f.id);
  return `${mine.map(f => `<option value="${f.id}" ${is(f) ? 'selected' : ''}>${esc(f.title)}</option>`).join('')}<option value="starter" ${mine.some(is) ? '' : 'selected'}>Ember's starter: ${esc(FORM_STARTERS[fk].title)}</option><option value="off">None: stop asking</option>`;
};
A.cgCkForm = async ({ kind } = {}) => {
  kind = kind || 'ck';
  const c = getClient(CC),
    fk = kind === 'ck' ? 'checkin' : kind,
    cur = (CO.clients[c.id] || {})[kind];
  await formsLoad();
  CKF = { kind, fk };
  openSheet(
    `${sh(FORM_KINDS[fk] + ' for ' + c.name)}<div class="sheet-b"><label class="f">Which form<select class="inp" id="ckPick">${ckPickOpts(fk, cur)}</select></label>
    ${
      FORM_ONCE.includes(fk)
        ? ''
        : `<div class="two"><label class="f">How often<select class="inp" id="ckEvery">${Object.entries(EVERY)
            .map(([n, l]) => `<option value="${n}" ${+n === ((cur && cur.every) || 1) ? 'selected' : ''}>${l}</option>`)
            .join(
              '',
            )}</select></label><label class="f">Ready from<select class="inp" id="ckWd">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === ((cur && cur.wd) || 0) ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>`
    }
    ${fk === 'checkin' ? ckSendFields(cur) : ''}
    <div class="row" style="gap:16px;flex-wrap:wrap"><button class="link" data-act="cfNew" data-kind="${fk}">${ic('plus')} Write a new form</button><button class="link" data-act="cfForms">All your forms</button></div>
    <p class="tiny muted">They get the questions as they are now. When you change the form later, Ember asks whether to send them the new questions; what they have already answered stays as it was.</p></div>
    <div class="sheet-f"><button class="btn" data-act="cgCkFormSave">Save</button></div>`,
    true,
  );
};
A.cgCkFormSave = async () => {
  const c = getClient(CC),
    { kind, fk } = CKF,
    pick = $('#ckPick').value,
    src =
      pick === 'starter'
        ? FORM_STARTERS[fk]
        : pick === 'off'
          ? { title: '', qs: [] }
          : (FORMS || []).find(f => f.id === pick),
    form = { title: src.title, qs: clone(src.qs) },
    every = $('#ckEvery') ? clamp(r0(num($('#ckEvery').value)), 1, 4) : 1,
    wd = $('#ckWd') ? clamp(r0(num($('#ckWd').value)), 0, 6) : 0;
  const send = fk === 'checkin' ? ckSendRead() : {};
  if (send === null) return;
  if (!(await ckSetFor(c, fk, form, src.id || '', wd, every, send))) return;
  // what was chosen here is what each new client gets too
  if (fk === 'checkin' && form.qs.length) CO.ckSend = { ...send, wd: (CO.ckSend || {}).wd };
  saveCO();
  closeSheet();
  renderClient();
  toast(form.qs.length ? FORM_KINDS[fk] + ' set.' : 'Switched off.');
};
/* Send one client a form of one kind, and keep with the coach which form it was (fid), so a later change to the
   form can be offered to them. An empty form switches it off. */
async function ckSetFor(c, fk, form, fid, wd, every, send) {
  if (!(await pushAssign(c.uid, fk, { form, wd, every, ...send }))) return false;
  const rec = recOf(c.id),
    kind = FORM_REC[fk];
  if (form.qs.length) rec[kind] = { ...form, fid, wd, every, ...send };
  else delete rec[kind];
  return true;
}
/* a client's answers, read when their workspace opens */
async function cgCkLoad(c) {
  if (!c || !c.link) return;
  CG.ck = CG.ck || {};
  try {
    CG.ck[c.link] = await (await cgApi()).checkins(c.link, 30);
    const rec = recOf(c.id),
      had = !!rec.consultIn;
    rec.consultIn = CG.ck[c.link].some(k => k.kind === 'consult');
    if (had !== rec.consultIn) saveCO();
    if ($('#ccBody') && CC === c.id) renderClient();
  } catch (e) {}
}
const ckLabel = k =>
  k.kind === 'consult'
    ? 'Consultation'
    : k.kind === 'screen'
      ? 'Health screening'
      : k.kind === 'agree'
        ? 'Agreement, signed ' + inDate(dkey(new Date(k.created_at)))
        : k.kind === 'pkg'
          ? (k.title || 'Form') + ', ' + inDate(k.week) // a form a package asked on that day
          : k.kind === 'form'
            ? (k.title || 'Form') + ', for ' + inDate(k.week) // a form put on a day of their calendar (08vl-calitems.js)
            : (k.title || 'Check-in') + ', week of ' + wkDate(k.week);
function cgClientCheckins(c, n = 6) {
  const sample = c.kind === 'sample';
  if (!sample && (c.kind !== 'live' || !c.link)) return '';
  const list = sample ? sampleCheckins(c) : (CG.ck || {})[c.link];
  if (list === undefined) {
    cgCkLoad(c);
    return '';
  }
  if (!list.length) return '';
  return `<section class="card" id="ckForms"><div class="between"><h2>Check-ins and forms</h2>${sample ? '<span class="pill">Sample</span>' : ''}</div>${list
    .slice(0, n)
    .map(
      k =>
        `<button class="entry" data-act="cgCkOpen" data-id="${k.id}"><span class="n">${esc(ckLabel(k))}</span><span class="k">${k.feedback || k.kind === 'self' ? '' : '<span class="pill gold">To answer</span>'}</span><span class="s" style="white-space:normal">${esc(((k.answers.find(a => a.a.length > 3) || k.answers.find(a => a.a) || {}).a || '').slice(0, 110))}</span></button>`,
    )
    .join('')}</section>`;
}
let CKO = null;
A.cgCkOpen = ({ id }) => rvOpen(id);
A.cgCkDraft = async () => {
  const c = getClient(CKO.c),
    list = ckList(c),
    k = list.find(x => x.id === CKO.id),
    prev = list.find(x => x.week < k.week && x.feedback),
    out = $('#ckSum');
  out.innerHTML = `<div class="busy"><div class="spinner"></div>Reading it</div>`;
  try {
    const r = await AI.sample.json([
      'checkin_read',
      {
        name: c.name,
        figures:
          Object.entries(k.figures || {})
            .map(([l, v]) => l + ': ' + v)
            .join('; ') || 'none shared',
        answers: k.answers.map(a => a.q + '\n' + (a.a || '(no answer)')).join('\n\n'),
        last: (prev ? prev.feedback.slice(0, 600) : '') + coTone(),
      },
    ]);
    if (!$('#ckSum')) return;
    out.innerHTML = `<div class="card stack" style="gap:4px"><span class="src e" style="align-self:flex-start">Ember AI's summary</span><p class="small">${esc(String(r.summary || ''))}</p></div>`;
    const box = $('#ckReply');
    if (r.reply && !box.value.trim()) {
      box.value = String(r.reply);
      out.innerHTML += `<p class="tiny muted">A draft reply is in the box below. It is Ember AI's wording: read it, change it, and send it only when it says what you mean.</p>`;
    }
  } catch (e) {
    if ($('#ckSum')) out.innerHTML = `<div class="banner">${ic('spark')}<span>${esc(aiError(e))}</span></div>`;
  }
};
A.cgCkReply = async () => {
  // the page by area joins the overall words and each area's note into one reply (ckJoinReply)
  const text = ($('#ckrBody') ? ckrText() : $('#ckReply').value || '').trim();
  if (text.length < 2) return toast('Write your reply first.');
  if (text.length > 3900) return toast('That reply is too long to send. Shorten one of the notes.');
  const go = $('#ckSend'),
    rec = ($('#ckRec') ? $('#ckRec').value : '').trim(),
    c = getClient(CKO.c),
    id = CKO.id;
  if (rec && !/^https:\/\/[^\s<>"']{4,290}$/.test(rec)) return toast('The recording link should start with https://');
  // new targets sent with the reply go as an offer, as they always do
  let t = null;
  if (RVW.targets) {
    const k = r0(num($('#rvK').value)),
      pr = r0(num($('#rvP').value));
    if (k < 800 || k > 7000) return toast('Enter the calories for the new targets, or untick them.');
    t = { ...(recOf(c.id).t || {}), k, p: pr > 0 ? pr : (recOf(c.id).t || {}).p || 0 };
  }
  if (c.kind === 'sample') {
    // a sample client: the reply stays with the sample on this device, and nothing is sent
    if (t) recOf(c.id).t = t;
    sampleCkReply(c, id, text + (rec ? '\n\nRecording: ' + rec : ''));
    delete CKR.keep[id];
    closeSheet();
    if ($('#ccBody')) renderClient();
    render();
    toast('Reply kept. This is a sample client, so nothing was sent.', 'good');
    return rvAfter(id);
  }
  go.disabled = true;
  try {
    if (t) {
      if (!(await pushAssign(c.uid, 't', t))) return void (go.disabled = false);
      recOf(c.id).t = t;
      saveCO();
    }
    await (await cgApi()).checkinReply(id, text + (rec ? '\n\nRecording: ' + rec : ''));
    delete CKR.keep[id];
    closeSheet();
    CG.inboxAt = 0;
    CG.inbox2 = (CG.inbox2 || []).map(k =>
      k.id === id ? { ...k, feedback: text, feedback_at: new Date().toISOString() } : k,
    );
    await cgCkLoad(c);
    if (S.tab === 'forms' && !sheets.length) render(); // the Answers on the Forms page show it replied
    toast(t ? 'Reply sent, with new targets for them to accept.' : 'Reply sent.', 'good');
    rvAfter(id);
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
