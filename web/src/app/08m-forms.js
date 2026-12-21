/* ================= forms: a coach's own questions, and the answers =================
   Each coach builds their own forms: a consultation form, a check-in, anything else. Ember ships starters
   that a coach copies and changes; nothing is fixed. A form is kept with the coach's other documents. When a
   coach sets a form for a client, the questions travel with what the coach sets (so the client's app needs
   no access to the coach's documents), and each answer is stored with the question as it was asked, so
   changing a form later does not rewrite what someone already said.

   Kinds of form:
     consult  the consultation form, sent once when someone becomes a client
     checkin  a check-in on a schedule; the week's figures from the diary go with it
     self     a check-in the client does for themselves on a schedule (their relationship with food, say)
     daily    a short check-in (six questions at most) on the days the coach chooses, beside the weekly one;
              nobody replies to it, so it never waits in To answer (plan "Check-ins for everyone", part B) */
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
const FORM_KINDS = {
  consult: 'Consultation',
  checkin: 'Check-in',
  daily: 'Daily check-in',
  self: 'Self check-in',
  screen: 'Health screening',
};
/* the most questions a form of a kind can hold: a daily one is kept short */
const DAILY_MAX = 6;
const formMax = kind => (kind === 'daily' ? DAILY_MAX : 30);
/* is a form answer waiting for the coach: not the client's own check-in, and not an agreement, which needs no reply */
const ckWaits = k => !k.feedback && k.kind !== 'self' && k.kind !== 'agree' && k.kind !== 'daily';
/* forms asked once rather than on a schedule */
const FORM_ONCE = ['consult', 'screen'];
const qNorm = q => (typeof q === 'string' ? { t: q, k: 'long' } : { k: 'long', ...q });
const FORM_STARTERS = {
  consult: {
    title: 'Consultation',
    qs: [
      { t: 'What do you want to achieve, and by when?', k: 'long', r: 1, f: 'goal' },
      { t: 'What has got in the way before?', k: 'long' },
      {
        t: 'How many days a week can you train?',
        k: 'one',
        o: ['1', '2', '3', '4', '5', '6 or more'],
        r: 1,
        f: 'days',
      },
      { t: 'Where will you train?', k: 'many', o: ['A gym', 'At home with weights', 'At home, no kit', 'Outdoors'] },
      { t: 'Any injuries, pain or conditions I should know about?', k: 'long' },
      { t: 'Has a doctor ever told you not to exercise, or to take care with it?', k: 'yn', r: 1 },
      { t: 'What do you usually eat on a normal day?', k: 'long' },
      { t: 'Foods you do not eat or cannot eat', k: 'text', f: 'foods' },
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
  daily: {
    title: 'Daily check-in',
    qs: [
      { t: 'How are you feeling today?', k: 'scale5', r: 1 },
      { t: 'How did you sleep?', k: 'scale5' },
      { t: 'Hunger yesterday', k: 'scale5' },
      { t: 'Anything I should know?', k: 'text' },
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
function formFields(qs, pre, step = false) {
  return qs
    .map(qNorm)
    .map((q, i) => {
      const html = formFieldInner(q, i, pre),
        at = qIfAt(qs, i);
      // hidden until the answer it depends on is given; fmPick shows and hides it
      const one =
        at >= 0
          ? `<div class="fq-if" data-if="${pre + at}" data-v="${esc(String(q.if.v))}" hidden>${html}</div>`
          : html;
      // a section heading the coach put before this question (q.sec); a form with none reads as before
      const sec = typeof q.sec === 'string' && q.sec.trim() ? `<h3 class="fq-sec">${esc(q.sec.trim())}</h3>` : '';
      // one question a screen (on a phone): each is a step of its own, shown one at a time by fmStep
      return step ? `<div class="fq-st" data-st="${i}"${i ? ' hidden' : ''}>${sec}${one}</div>` : sec + one;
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
    // an answer to a question linked to the client's profile says which part, so the coach can copy it (formlink.js)
    return {
      q: q.t,
      a: a.slice(0, 1500),
      ...(q.k === 'meas' && a ? { cm: num(a) } : {}),
      ...(q.f && FORM_LINKS[q.f] ? { f: q.f } : {}),
    };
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
  if (asOn()) asStart('form'); // what it holds now is the starting point for autosave (08vw-autosave.js)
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
    `${sh(FE.id ? 'Edit form' : 'New form')}<div class="sheet-b" id="feBody"></div><div class="sheet-f">${asStatusHtml('form')}${FE.id ? `<button class="btn ghost" style="width:auto" data-act="cfDelete" aria-label="Delete this form">${ic('trash')}</button>` : ''}<button class="btn ghost" data-act="cfPreview">Preview</button><button class="btn" data-act="cfSave">${asFor('form') ? 'Done' : 'Save'}</button></div>`,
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
    // a section heading before this question: kept as typed while the editor is open, tidied on saving
    const sc = $('#feS' + i);
    if (sc) q.sec = sc.value.slice(0, SEC_MAX);
    // linked to a part of the client's profile: asked with the link's own kind and choices, in the coach's words
    const l = $('#feL' + i);
    if (l && l.value && FORM_LINKS[l.value]) Object.assign(q, linkQuestion(l.value, q));
    else if (l) delete q.f;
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
/* ---------- a consultation question linked to a part of the client's profile (formlink.js) ----------
   The answer comes back marked with that part, and the client's page offers to copy it into the coach's own
   record (the training profile, a goal, a note). The coach confirms each; nothing is copied by itself. */
function feLinkHtml(q, i) {
  if (FE.kind !== 'consult') return '';
  const taken = FE.qs.map((x, j) => (j !== i && x && x.f) || '').filter(Boolean);
  return `<label class="f tiny fe-link"${i === 0 ? ' data-tour="forms.link"' : ''}>Fills their profile<select class="inp" id="feL${i}" data-on="feLink" aria-label="Link question ${i + 1} to their profile"><option value="">No</option>${Object.entries(
    FORM_LINKS,
  )
    .map(
      ([k, L]) =>
        `<option value="${k}" ${q.f === k ? 'selected' : ''} ${taken.includes(k) ? 'disabled' : ''}>${esc(L.l)}</option>`,
    )
    .join('')}</select></label>`;
}
I.feLink = () => {
  feKeep();
  feDraw();
};
/* ---------- the question bank: common questions to tap in ---------- */
let FBQ = '';
A.fbOpen = () => {
  feKeep();
  FBQ = '';
  openSheet(
    `${sh('Question bank')}<div class="sheet-b"><input class="inp" id="fbQ" data-on="fbFind" placeholder="Find a question" autocomplete="off" aria-label="Find a question"><div id="fbList" class="stack" style="gap:14px">${fbList()}</div><p class="tiny muted">Tap to add. Each goes in at the end of your form, in your own words to change.${FE.kind === 'consult' ? " Questions marked Fills their profile are linked, so their answer can be copied into the client's profile." : ''}</p></div><div class="sheet-f"><button class="btn" data-act="fbDone">Done</button></div>`,
    true,
  );
};
function fbList() {
  const q = FBQ.trim().toLowerCase(),
    has = new Set(FE.qs.map(x => qNorm(x).t.trim().toLowerCase()));
  const groups = FORM_BANK.map((g, gi) => ({
    g,
    gi,
    qs: g.qs.map((b, bi) => ({ b, bi })).filter(({ b }) => !q || b.t.toLowerCase().includes(q)),
  })).filter(x => x.qs.length);
  return groups.length
    ? groups
        .map(
          ({ g, gi, qs }) =>
            `<div><div class="tiny muted" style="margin-bottom:4px">${esc(g.g)}</div><div class="stack" style="gap:6px">${qs
              .map(({ b, bi }) => {
                const on = has.has(b.t.toLowerCase()),
                  link = b.f && FE.kind === 'consult' && !FE.qs.some(x => x && x.f === b.f);
                return `<button class="fb-row" data-act="fbAdd" data-g="${gi}" data-i="${bi}" aria-pressed="${on}" ${on ? 'disabled' : ''}><span class="grow">${esc(b.t)}<small class="muted">${esc(Q_KINDS[b.k] || '')}${link ? ' · Fills their profile' : ''}</small></span>${ic(on ? 'check' : 'plus')}</button>`;
              })
              .join('')}</div></div>`,
        )
        .join('')
    : `<p class="small muted">No question in the bank has those words. Add your own with Add a question.</p>`;
}
I.fbFind = () => {
  FBQ = $('#fbQ').value || '';
  $('#fbList').innerHTML = fbList();
};
A.fbAdd = ({ g, i }) => {
  const b = (FORM_BANK[+g] || { qs: [] }).qs[+i];
  if (!b) return;
  if (FE.qs.length >= formMax(FE.kind)) return toast(formFull(FE.kind));
  // an empty question left at the end is filled rather than added after
  const last = FE.qs[FE.qs.length - 1];
  if (last && !qNorm(last).t.trim()) FE.qs.pop();
  FE.qs.push(bankQuestion(b, FE.kind, FE.qs));
  $('#fbList').innerHTML = fbList();
  feDraw();
};
A.fbDone = () => closeSheet();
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
        ${typeof q.sec === 'string' ? `<div class="row fe-sec" style="gap:6px"><input class="inp" id="feS${i}" maxlength="${SEC_MAX}" value="${esc(q.sec)}" placeholder="Section heading, for example Your training" aria-label="Section heading before question ${i + 1}"><button class="icon-btn" data-act="feSec" data-i="${i}" data-off="1" aria-label="Remove this section heading">${ic('x')}</button></div>` : ''}
        <input class="inp" id="feQ${i}" maxlength="160" value="${esc(q.t)}" placeholder="What do you want to ask?" aria-label="Question ${i + 1}">
        ${feLinkHtml(q, i)}<div class="two"><select class="inp" id="feK${i}" data-on="feKind" aria-label="Kind of answer" ${q.f ? 'disabled' : ''}>${Object.entries(
          Q_KINDS,
        )
          .map(([k, l]) => `<option value="${k}" ${k === q.k ? 'selected' : ''}>${l}</option>`)
          .join(
            '',
          )}</select><button class="chk" id="feR${i}" data-act="cgPageOpen" aria-pressed="${q.r ? 'true' : 'false'}"><span class="tb"></span><span>Needed</span></button></div>
        ${q.f && q.o ? `<p class="tiny muted">Choices: ${esc(q.o.join(', '))}. They match the profile, so the answer can be copied.</p>` : ''}${!q.f && (q.k === 'one' || q.k === 'many') ? `<input class="inp" id="feO${i}" maxlength="300" value="${esc((q.o || []).join(', '))}" placeholder="Choices, separated by commas" aria-label="Choices">` : ''}${q.k === 'num' ? `<input class="inp" id="feU${i}" maxlength="12" value="${esc(q.u || '')}" placeholder="Unit, for example hours" aria-label="Unit"><label class="f tiny">Also show in Wellness<select class="inp" id="feW${i}" aria-label="Show the answers in Wellness"><option value="">No</option><option value="sl" ${q.w === 'sl' ? 'selected' : ''}>As sleep, hours a night</option><option value="st" ${q.w === 'st' ? 'selected' : ''}>As steps a day</option></select></label>` : ''}${q.k === 'photo' ? `<p class="tiny muted">They are asked for a front, side and back photo. Each is theirs: you see only the ones they choose to share.</p>` : ''}${feIfOpts(i)}${typeof q.sec === 'string' ? '' : `<button class="link tiny" data-act="feSec" data-i="${i}" style="align-self:flex-start">${ic('plus')} Start a section here</button>`}</div>`;
      })
      .join('')}
    <div class="row fe-add" style="gap:8px;flex-wrap:wrap"><button class="addline" data-act="feAdd">${ic('plus')} Add a question</button><button class="addline" data-act="fbOpen" id="fbOpen" data-tour="forms.bank">${ic('book')} From the question bank</button></div>`;
}
const formFull = kind =>
  kind === 'daily'
    ? 'Six questions is the most a daily check-in can hold.'
    : 'Thirty questions is the most a form can hold.';
I.feKind = () => {
  feKeep();
  if (FE.kind === 'daily' && FE.qs.length > DAILY_MAX) toast('A daily check-in asks the first six of these.');
  feDraw();
};
A.feAdd = () => {
  feKeep();
  if (FE.qs.length >= formMax(FE.kind)) return toast(formFull(FE.kind));
  FE.qs.push({ t: '', k: 'long' });
  feDraw();
};
A.feDel = ({ i }) => {
  feKeep();
  FE.qs.splice(+i, 1);
  feDraw();
};
/* a section heading before a question, or taken away */
A.feSec = ({ i, off }) => {
  feKeep();
  if (!FE.qs[+i]) return;
  const q = (FE.qs[+i] = qNorm(FE.qs[+i]));
  if (off) delete q.sec;
  else q.sec = '';
  feDraw();
  if (!off) setTimeout(() => $('#feS' + i) && $('#feS' + i).focus(), 0);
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
  const qs = FE.qs.filter(q => q.t.trim()),
    // on a phone, a client with an account fills a longer form one question a screen, so the preview does too
    step = guided() && stepForm(qs.length, fmPhone());
  openSheet(
    `${sh(FE.title || 'Preview')}<div class="sheet-b"><div class="banner">${ic('search')}<span>This is how your client sees it. Nothing here is sent.</span></div>${step ? `<div class="fm-prog" id="fmProg"><span class="tiny muted" id="fmStepN"></span><span class="bar"><i id="fmStepBar"></i></span></div>` : ''}${formFields(
      qs,
      'pv',
      step,
    )}</div>${step ? `<div class="sheet-f"><button class="btn ghost" data-act="fmPrev" id="fmBack" style="width:auto">${ic('chev-l')} Back</button><button class="btn" data-act="fmNext" id="ckGo">Next</button></div>` : ''}`,
    true,
  );
  FST = step ? { i: 0, qs, pre: 'pv', end: 'Done' } : null;
  if (step) fmStep(0);
};
A.cfSave = () => {
  if (asFor('form')) return A.fmDone(); // with an account it has been saved as the coach worked
  feKeep();
  const before = FE.id ? (FORMS || []).find(f => f.id === FE.id) : null;
  FE.title = FE.title.trim().slice(0, 60);
  FE.qs = FE.qs
    .map(qNorm)
    .filter(q => q.t.trim())
    .map(({ ai, ...q }) => secClean(q))
    .map(q => (q.f && FE.kind === 'consult' && FORM_LINKS[q.f] ? { ...q, ...linkQuestion(q.f, q) } : q))
    .map(q => {
      if (FE.kind !== 'consult' || !FORM_LINKS[q.f]) delete q.f;
      return q;
    });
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
  'daily',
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
  'like',
  // a break the coach set: its first and last day only, never the reason (08va-break.js)
  'brk',
  'race', // the race they are training for: a day, a division and a goal time (07g-race.js)
  'term', // Money B1: their term, dates only (and the fee where the coach shows it), 08vy-moneyb.js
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
      // a monthly check-in keeps "every four weeks" for an older app, and says the date it really falls on
      ...(a.checkin.mo ? { mo: 1, md: clamp(r0(num(a.checkin.md)), 0, 28) } : {}),
      tm: CK_TM.test(a.checkin.tm || '') ? a.checkin.tm : '',
      late: a.checkin.late && a.checkin.late.on ? clamp(r0(num(a.checkin.late.n)), 1, 3) : 0,
      // weeks the coach excused: nothing is asked those weeks
      exc: excWeeks(a.checkin.exc),
      v: a.checkin.v,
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
      if (k === 'steps') planSteps((P.co.steps || {}).goal || 0, a.steps.goal || 0, a.steps.v); // said on Today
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
/* the check-in came with the coach's start, and the day it would fall this week was before they joined (or that
   day): the first one is asked a week later, as the coach was told when they were added */
const ckBeforeJoin = (f, due) =>
  !P.ckSent &&
  !!(CG.coach && CG.coach.accepted_at) &&
  ckCameWithStart(f, Date.parse(CG.coach.accepted_at)) &&
  due <= dkey(new Date(CG.coach.accepted_at));
const nowHm = () => {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
/* a monthly check-in: its date this month (or the last one gone by) has come, and nothing was sent since that week */
const ckMonthDue = f => {
  const at = dueNow(schedOf(f), today(), nowHm(), '');
  return !!at && !(P.ckSent && P.ckSent >= monday(at)) && !ckBeforeJoin(f, at);
};
/* the coach's daily check-in, when today is one of its days, its time has come, and it is not answered yet */
const dailyDue = () => {
  const dy = (P.co || {}).daily;
  return !!(
    dy &&
    dy.form &&
    dy.form.qs &&
    dy.form.qs.length &&
    dueNow(schedOf(dy), today(), nowHm(), P.dailySent || '')
  );
};
/* days in a row the daily check-in was answered, its own days only: a day it is not asked breaks nothing */
const dailyRun = () => {
  const dy = (P.co || {}).daily;
  return dy && dy.form ? dueRun(schedOf(dy), new Set(P.dailyDays || []), today()) : 0;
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
  if (
    f &&
    f.qs.length &&
    !(f.exc || []).includes(ckWeek()) &&
    (f.mo
      ? ckMonthDue(f)
      : weeksSince(P.ckSent) >= (f.every || 1) && ckReady(f) && !ckBeforeJoin(f, addDays(ckWeek(), f.wd || 0)))
  )
    out.push({ kind: 'checkin', form: f, note: 'Your figures for the week are filled in for you.' });
  if (dailyDue())
    out.push({ kind: 'daily', form: co.daily.form, note: 'A minute a day. Your coach sees your answers.' });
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
      ? guided()
        ? ckFbCard(last)
        : `<section class="card stack" style="border-color:var(--ember)"><div><div class="tiny muted">From your coach, ${who}</div><h2>A reply to your ${last.kind === 'consult' ? 'consultation' : 'check-in'}</h2></div>${fbCard(last.feedback, last.answers, last.id)}<button class="btn sm ghost" data-act="cgCkRead" style="align-self:flex-start">Got it</button></section>`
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
  // with an account the weekly check-in is three steps: the week, photos, measurements (08wn-feedback.js)
  if (d.kind === 'checkin' && guided()) return ck3Open(d);
  const step = guided() && stepForm(d.form.qs.length, fmPhone()),
    draft = fmDraftGet(d),
    later = guided()
      ? `<button class="btn ghost" data-act="fmLater" id="fmLater">${step ? 'Finish later' : 'Save and finish later'}</button>`
      : '';
  openSheet(
    `${sh((d.form.title || FORM_KINDS[d.kind]) + ' for ' + CG.coach.coach_name)}<div class="sheet-b">${draft ? `<div class="banner" id="fmPicked">${ic('edit')}<span>Picking up where you left off. <button class="link" data-act="fmRestart">Start again</button></span></div>` : ''}${step ? `<div class="fm-prog" id="fmProg"><span class="tiny muted" id="fmStepN"></span><span class="bar"><i id="fmStepBar"></i></span></div>` : ''}${d.kind === 'checkin' ? `<div class="card" id="fmFig" style="padding:6px 14px"><div class="tiny muted" style="padding-top:6px">Sent with your answers, from your diary</div>${ckFigureRows(ckFigures())}</div>` : ''}
    ${formFields(d.form.qs, 'ckA', step)}
    <p class="tiny muted">${d.kind === 'checkin' ? 'Only figures from what you share with your coach are included. You can send it again until they reply.' : 'Your answers go to your coach and to nobody else.'}</p>${d.kind === 'self' ? `<p class="tiny muted">${SUPPORT_LINE}</p>` : ''}</div>
    <div class="sheet-f">${step ? `<button class="btn ghost" data-act="fmPrev" id="fmBack" style="width:auto">${ic('chev-l')} Back</button>${later}<button class="btn ember" data-act="fmNext" id="ckGo">Next</button>` : `${later}<button class="btn ember" data-act="cgCheckinSend" id="ckGo">Send to ${esc(CG.coach.coach_name)}</button>`}</div>`,
    true,
  );
  FST = step ? { i: 0, qs: d.form.qs, pre: 'ckA', end: 'Send to ' + CG.coach.coach_name } : null;
  if (draft) fmFill(d.form.qs, 'ckA', draft.v);
  if (step) fmStep(draft ? Math.min(draft.i || 0, d.form.qs.length - 1) : 0);
};
/* ---------- filling a form on a phone: one question a screen, and saving part-way ----------
   A long consultation is the form most often left half done. On a phone each question has a screen of its own
   with a line of progress; on any screen the answers so far can be kept on this device and picked up later. The
   kept answers never leave the device until the person sends the form, and go when they sign out. */
const fmPhone = () => isNative() || matchMedia('(max-width: 640px)').matches;
let FST = null;
const fmDraftKey = d =>
  [d.kind, d.form.title || '', d.form.qs.length, d.kind === 'pkg' || d.kind === 'mine' ? d.week : ''].join('|');
const fmDraftAt = () => 'ember:fmDraft:' + (Store.uid || 'me');
function fmDraftGet(d) {
  const all = LS.get(fmDraftAt()) || {},
    x = all[fmDraftKey(d)];
  return x && Array.isArray(x.v) && x.v.length === d.form.qs.length ? x : null;
}
function fmDraftPut(d, i) {
  const all = LS.get(fmDraftAt()) || {};
  all[fmDraftKey(d)] = { v: fmRaw(d.form.qs, 'ckA'), i: i || 0, at: today() };
  LS.set(fmDraftAt(), all);
}
function fmDraftDrop(d) {
  const all = LS.get(fmDraftAt()) || {};
  delete all[fmDraftKey(d)];
  LS.set(fmDraftAt(), all);
}
/* what is in each field as it stands, to keep and to put back (photos are not kept: each is shared as it is taken) */
function fmRaw(qs, pre) {
  return qs.map((q, i) => {
    const el = $('#' + pre + i);
    if (!el || el.dataset.photo) return null;
    if (el.classList.contains('opts')) return $$('button[aria-pressed="true"]', el).map(b => b.dataset.v);
    return String(el.value || '');
  });
}
function fmFill(qs, pre, vals) {
  qs.forEach((q, i) => {
    const el = $('#' + pre + i),
      v = vals[i];
    if (!el || v == null || el.dataset.photo) return;
    if (el.classList.contains('opts')) {
      const on = Array.isArray(v) ? v.map(String) : [];
      $$('button', el).forEach(b => b.setAttribute('aria-pressed', String(on.includes(b.dataset.v))));
      $$(`.fq-if[data-if="${el.id}"]`).forEach(w => (w.hidden = !on.includes(w.dataset.v)));
    } else el.value = String(v);
  });
}
/* the questions asked this time: one that hangs on an earlier answer is passed over while it is hidden */
const fmAsked = i => {
  const w = $(`.fq-st[data-st="${i}"]`);
  return !!w && !w.querySelector('.fq-if[hidden]');
};
function fmStep(i) {
  if (!FST) return;
  const n = FST.qs.length;
  if (!fmAsked(i)) i = [...Array(n).keys()].find(j => j >= i && fmAsked(j)) ?? 0;
  FST.i = i;
  $$('.fq-st').forEach(w => (w.hidden = +w.dataset.st !== i));
  const asked = [...Array(n).keys()].filter(fmAsked),
    at = asked.indexOf(i) + 1,
    last = !asked.some(j => j > i);
  $('#fmStepN').textContent = `Question ${at} of ${asked.length}`;
  $('#fmStepBar').style.width = Math.round((at / asked.length) * 100) + '%';
  if ($('#fmFig')) $('#fmFig').hidden = i !== asked[0];
  $('#fmBack').disabled = i === asked[0];
  $('#ckGo').textContent = last ? FST.end : 'Next';
  const f = $(`.fq-st[data-st="${i}"] .inp`);
  if (f && !isNative()) f.focus({ preventScroll: true });
  const b = $('#fmProg') && $('#fmProg').closest('.sheet-b');
  if (b) b.scrollTop = 0;
}
A.fmNext = () => {
  if (!FST) return;
  const i = FST.i,
    pv = FST.pre === 'pv', // the coach's preview: nothing is kept or sent
    q = qNorm(FST.qs[i]),
    a = formRead(FST.qs, FST.pre).answers[i];
  if (q.r && !(a && a.a) && !pv) return toast('Please answer this one: it is needed.');
  const nx = [...Array(FST.qs.length).keys()].find(j => j > i && fmAsked(j));
  if (nx == null) return pv ? closeSheet() : FST.send ? A[FST.send]() : A.cgCheckinSend();
  if (!pv && FILL) fmDraftPut(FILL, nx);
  fmStep(nx);
};
A.fmPrev = () => {
  if (!FST) return;
  const pv = [...Array(FST.i).keys()].reverse().find(fmAsked);
  if (pv != null) fmStep(pv);
};
A.fmLater = () => {
  if (!FILL) return;
  fmDraftPut(FILL, FST ? FST.i : 0);
  closeSheet();
  toast('Saved on this phone. Open it again to carry on.', 'good');
};
A.fmRestart = () => {
  if (!FILL) return;
  fmDraftDrop(FILL);
  closeSheet();
  if (FILL.kind === 'mine') return A.mckAnswer({ id: FILL.id }); // a person's own check-in (08wp-myck.js)
  A.cgCheckin({ kind: FILL.kind });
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
      d.kind === 'consult'
        ? '1970-01-01'
        : d.kind === 'screen'
          ? '1970-01-02'
          : d.kind === 'pkg'
            ? d.week
            : d.kind === 'daily'
              ? today() // one a day: the day is its period
              : ckWeek();
    await (
      await cgApi()
    ).checkinSend(
      week,
      answers,
      d.kind === 'checkin' ? Object.fromEntries(ckFigures()) : {},
      d.kind,
      d.form.title || '',
    );
    fmDraftDrop(d); // what was kept part-way is not kept once it is sent
    if (d.kind === 'consult') P.consultSent = P.co.consult.v;
    else if (d.kind === 'screen') P.screenSent = P.co.screen.v;
    else if (d.kind === 'self') P.selfSent = week;
    else if (d.kind === 'daily') {
      P.dailySent = week;
      P.dailyDays = [...new Set([...(P.dailyDays || []), week])].sort().slice(-90);
    } else if (d.kind === 'pkg')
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
/* ---------- how often: one set of fields for a client's sheet and the Forms page ----------
   A check-in is every one, two or four weeks on a weekday, or every month on a date (kept as every: 4 with
   mo and md, so an older app still asks it every four weeks). A daily check-in is on the days chosen, from a
   time. The rules are in cksched.js. */
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const ckOftenWords = f => schedWords(schedOf(f));
/* the same inside a sentence: "every week on Monday", "weekdays at 08:00"; a day's name keeps its capital */
const ckOftenLow = f => ckOftenWords(f).replace(/^(Every|Weekdays|Weekends)/, w => w.toLowerCase());
function ckSchedFields(fk, cur, wdDefault = 0) {
  if (FORM_ONCE.includes(fk)) return '';
  if (fk === 'daily') {
    const days = cur && Array.isArray(cur.days) && cur.days.length ? cur.days : ALL_DAYS,
      tm = (cur && CK_TM.test(cur.tm || '') && cur.tm) || '07:00';
    return `<div class="stack" id="ckSched" style="gap:8px"><span class="small b">Which days</span><div class="chips ckd-days" role="group" aria-label="Which days">${CK_DAYS.map((d, i) => `<button class="chip-b" data-act="ckDay" data-i="${i}" aria-pressed="${days.includes(i)}">${d.slice(0, 3)}</button>`).join('')}</div>
      <div class="row" style="gap:14px"><button class="link" data-act="ckDays" data-k="all">Every day</button><button class="link" data-act="ckDays" data-k="wk">Weekdays</button></div>
      <label class="f">Ready from<input class="inp" type="time" id="ckDTm" value="${tm}"></label>
      <p class="tiny muted">It is ready from this time where they are and sits in their To do today until the day is over. It is short, at most six questions, and nobody needs to reply to it: their answers come to your Check-ins page under Daily.</p></div>`;
  }
  const mo = !!(cur && cur.mo),
    ev = mo ? 'mo' : String((cur && cur.every) || 1),
    wd = cur ? cur.wd || 0 : wdDefault,
    md = cur && cur.mo ? (cur.md == null ? 1 : cur.md) : 1;
  const often = [...Object.entries(EVERY), ['mo', 'Every month']]
    .map(([n, l]) => `<option value="${n}" ${n === ev ? 'selected' : ''}>${l}</option>`)
    .join('');
  return `<div class="two" id="ckSched"><label class="f">How often<select class="inp" id="ckEvery" data-on="ckEvery">${often}</select></label>
    <label class="f" id="ckWdF"${mo ? ' style="display:none"' : ''}>Ready from<select class="inp" id="ckWd">${CK_DAYS.map((d, i) => `<option value="${i}" ${i === wd ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
    <label class="f" id="ckMdF"${mo ? '' : ' style="display:none"'}>On the<select class="inp" id="ckMd">${Array.from(
      { length: 28 },
      (_, i) => i + 1,
    )
      .map(n => `<option value="${n}" ${n === md ? 'selected' : ''}>${nth(n)}</option>`)
      .join('')}<option value="0" ${md === 0 ? 'selected' : ''}>Last day of the month</option></select></label></div>`;
}
I.ckEvery = el => {
  const mo = el.value === 'mo';
  if ($('#ckWdF')) $('#ckWdF').style.display = mo ? 'none' : '';
  if ($('#ckMdF')) $('#ckMdF').style.display = mo ? '' : 'none';
};
A.ckDay = (_d, el) => {
  el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true'));
};
A.ckDays = ({ k }) => {
  $$('.ckd-days .chip-b').forEach(b => b.setAttribute('aria-pressed', String(k === 'all' || +b.dataset.i < 5)));
};
/* the schedule as the coach left it: { wd, every } with mo and md for a monthly one, { days, tm } for a daily
   one; null (with a word why) when it cannot be used */
function ckSchedRead(fk) {
  if (FORM_ONCE.includes(fk) || !$('#ckSched')) return { wd: 0, every: 1 };
  if (fk === 'daily') {
    const days = $$('.ckd-days .chip-b')
        .filter(b => b.getAttribute('aria-pressed') === 'true')
        .map(b => +b.dataset.i),
      tm = $('#ckDTm').value || '07:00';
    if (!days.length) return (toast('Choose at least one day.'), null);
    if (!CK_TM.test(tm)) return (toast('Choose a time, such as 07:00.'), null);
    return { days, tm };
  }
  const v = $('#ckEvery').value;
  if (v === 'mo') return { wd: 0, every: 4, mo: 1, md: clamp(r0(num($('#ckMd').value)), 0, 28) };
  return { wd: clamp(r0(num($('#ckWd').value)), 0, 6), every: clamp(r0(num(v)), 1, 4) };
}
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
    <p class="tiny muted">Each message starts as Ember's wording: change it to your own, or switch it off. They are sent in your conversation at that time where they are, even when Ember is closed. {name} becomes their first name. They see each one marked Scheduled, and a reminder goes once.</p></div>`;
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
    ${ckSchedFields(fk, cur)}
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
    sched = ckSchedRead(fk);
  if (!sched) return;
  const send = fk === 'checkin' ? ckSendRead() : {};
  if (send === null) return;
  if (!(await ckSetFor(c, fk, form, src.id || '', sched, send))) return;
  // what was chosen here is what each new client gets too
  if (fk === 'checkin' && form.qs.length) CO.ckSend = { ...send, wd: (CO.ckSend || {}).wd };
  saveCO();
  closeSheet();
  renderClient();
  toast(form.qs.length ? FORM_KINDS[fk] + ' set.' : 'Switched off.');
};
/* Send one client a form of one kind, and keep with the coach which form it was (fid), so a later change to the
   form can be offered to them. An empty form switches it off. `sched` is how often (ckSchedRead, or what the
   client has now: ckSchedOf). A daily one asks its first six questions. */
const ckSchedOf = r =>
  r && Array.isArray(r.days)
    ? { days: r.days, tm: r.tm || '' }
    : { wd: (r && r.wd) || 0, every: (r && r.every) || 1, ...(r && r.mo ? { mo: 1, md: r.md || 0 } : {}) };
async function ckSetFor(c, fk, form, fid, sched, send) {
  if (fk === 'daily') form = { ...form, qs: form.qs.slice(0, DAILY_MAX) };
  // the weeks the coach excused travel with the check-in, never the reasons (Clients, B2)
  const exc = fk === 'checkin' ? excWeeks(recOf(c.id).exc) : [];
  if (!(await pushAssign(c.uid, fk, { form, ...sched, ...send, ...(exc.length ? { exc } : {}) }))) return false;
  const rec = recOf(c.id),
    kind = FORM_REC[fk];
  if (form.qs.length) rec[kind] = { ...form, fid, ...sched, ...send };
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
            : k.kind === 'daily'
              ? (k.title || 'Daily check-in') + ', ' + inDate(k.week)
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
  // the review joins the overall words, each area's note and the changes made with it into one reply (ckJoinReply)
  // the queue as it stood when Send was pressed: the page is redrawn once the reply has gone, without this one
  const queue = RVW.q.slice(),
    inPage = ckrOn() && !!$('#ckrBody'),
    text = (inPage ? ckrText() : $('#ckReply').value || '').trim();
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
    vfSend(c, id); // a sample: the video is let go, never sent
    ckrSent(id);
    if (!inPage) closeSheet();
    if ($('#ccBody')) renderClient();
    render();
    toast('Reply kept. This is a sample client, so nothing was sent.', 'good');
    return rvAfter(id, queue);
  }
  go.disabled = true;
  try {
    // a video recorded with the reply goes first, as a message about this check-in (08vx-media.js)
    if (!(await vfSend(c, id))) return void (go.disabled = false);
    if (t) {
      if (!(await pushAssign(c.uid, 't', t))) return void (go.disabled = false);
      recOf(c.id).t = t;
      saveCO();
    }
    await (await cgApi()).checkinReply(id, text + (rec ? '\n\nRecording: ' + rec : ''));
    ckrSent(id);
    if (!inPage) closeSheet();
    CG.inboxAt = 0;
    CG.inbox2 = (CG.inbox2 || []).map(k =>
      k.id === id ? { ...k, feedback: text, feedback_at: new Date().toISOString() } : k,
    );
    await cgCkLoad(c);
    if (S.tab === 'forms' && !sheets.length) render(); // the Answers on the Forms page show it replied
    toast(t ? 'Reply sent, with new targets for them to accept.' : 'Reply sent.', 'good');
    rvAfter(id, queue);
  } catch (e) {
    go.disabled = false;
    toast(cgWhy(e));
  }
};
