/* ================= Forms: a page of its own =================
   The owner asked for forms to be "its own page completely" (December 2026). A coach's consultation forms,
   check-ins, self check-ins and health screenings were a list in a sheet, with the builder in a second sheet
   and no way to see who had which form or what came back. Here they are one page, in the side bar on a computer
   and from the Library on a phone:

     the list     every form by kind, who it is set for, and how many answers came in over four weeks
     a form       three parts: Questions (the builder, with what the client sees beside it), Who gets it (set it
                  for several clients at once, change their schedule, choose it for new clients) and Answers
                  (every client's answers to it, side by side)

   A form belongs to the coach (Store 'forms'). A client is sent a copy of the questions as they are; when the
   coach changes a form some clients have, Ember asks before sending them the new questions, and what they have
   already answered stays as it was. Which form a client has is kept in the coach's record (fid), never sent.
   Nothing here goes to Ember AI except a draft the coach asks for in the builder (08m-forms.js). */
const FMV = { id: '', t: 'q', sel: new Set() };
const FM_ORDER = ['checkin', 'daily', 'consult', 'self', 'screen'];
const FM_GROUP = {
  checkin: 'Check-ins',
  daily: 'Daily check-ins',
  consult: 'Consultation forms',
  self: 'Self check-ins',
  screen: 'Health screenings',
};
const fmClients = () => clientList().filter(c => c.kind === 'live' && c.link && !coArchived(c));
/* every check-in and form answered that the app holds: the inbox, each client's own list, and the samples */
function fmRows() {
  const out = new Map();
  for (const k of ckInbox()) out.set(k.id, k);
  for (const [link, ks] of Object.entries(CG.ck || {}))
    for (const k of ks || []) if (!out.has(k.id)) out.set(k.id, { ...k, link_id: k.link_id || link });
  return [...out.values()];
}
const fmAnswersOf = f =>
  fmRows()
    .filter(k => (k.title || '') === f.title && (k.kind === f.kind || k.kind === 'pkg' || k.kind === 'form'))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
const fmRecent = f => {
  const from = Date.now() - 28 * 864e5;
  return fmAnswersOf(f).filter(k => Date.parse(k.created_at) >= from).length;
};
const fmPlural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
/* the page's heading: the desk's on a computer, and on a phone a way back to the Library */
const fmHead = (title, sub, right, back) =>
  coDesk()
    ? `${back ? `<button class="link" data-act="${back}" style="align-self:flex-start">${ic('chev-l')} Forms</button>` : ''}${cdHead(title, sub, right)}`
    : `<button class="link" data-act="${back || 'tab'}" data-tab="library" style="align-self:flex-start">${ic('chev-l')} ${back ? 'Forms' : 'Library'}</button><div class="between"><h2 class="sec-h" style="font-size:22px">${title}</h2></div>${sub ? `<p class="small muted" style="margin-top:-8px">${sub}</p>` : ''}${right ? `<div class="row" style="gap:8px;flex-wrap:wrap">${right}</div>` : ''}`;

function fmPage() {
  if (FORMS === null) {
    formsLoad().then(() => S.tab === 'forms' && !sheets.length && render());
    return `<div class="pg-fm" id="fmPage">${fmHead('Forms', '', '')}<div class="busy"><div class="spinner"></div>Opening your forms</div></div>`;
  }
  // what was typed into the builder is kept before the page is drawn again
  // (only into the form it was typed for: a copy or another form put in its place starts as it is)
  if (FEH === 'page' && $('#feTitle') && FEDOM === FE) feKeep();
  if (FMV.id && !(FMV.id === 'new' ? FE && !FE.id : FORMS.some(f => f.id === FMV.id))) FMV.id = '';
  return `<div class="pg-fm" id="fmPage" data-tour="forms.page">${FMV.id ? fmOne() : fmList()}</div>`;
}

/* ---------- the list ---------- */
function fmList() {
  const live = FORMS.filter(f => !f.arch),
    arch = FORMS.filter(f => f.arch),
    cs = fmClients();
  const row = f => {
    const on = formHolders(cs, CO.clients, f).length,
      got = fmRecent(f),
      isNew = Object.values(CO.newForm || {}).includes(f.id);
    return `<button class="lib-i" data-act="cfEdit" data-id="${f.id}"><span class="av sm">${ic(f.kind === 'screen' ? 'alert' : f.kind === 'consult' ? 'user' : 'edit')}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(f.title)}</b><span class="small muted ell" style="display:block">${fmPlural(f.qs.length, 'question')}${f.at ? ' · changed ' + inDate(f.at) : ''}${isNew ? ' · for new clients' : ''}</span></span><span class="lib-m">${f.arch ? '<span class="pill">Archived</span>' : `<span class="pill ${on ? '' : 'bad'}">${on ? 'Set for ' + on : 'Not set'}</span>`}${got ? `<span class="tiny muted">${fmPlural(got, 'answer')} in 4 weeks</span>` : ''}</span></button>`;
  };
  const groups = FM_ORDER.map(k => [k, live.filter(f => f.kind === k)]).filter(([, fs]) => fs.length);
  return `${fmHead(
    'Forms',
    live.length
      ? fmPlural(live.length, 'form') + ': your consultation, check-ins and anything else you ask clients'
      : 'Your consultation, check-ins and anything else you ask clients',
    `${AI.sample ? `<button class="btn sm ghost" data-act="formAiOpen" id="fdNew">${ic('spark')} Draft with Ember AI</button>` : ''}<button class="btn sm ember" data-act="cfNew" data-kind="checkin">${ic('plus')} New check-in</button>`,
  )}
    ${
      groups.length
        ? groups
            .map(
              ([k, fs]) =>
                `<div class="grp">${FM_GROUP[k]}</div><section class="card lib-l" id="fmL-${k}">${fs.map(row).join('')}</section>`,
            )
            .join('')
        : `<section class="card stack"><h2>Ask your own questions</h2><p class="small muted">Build your consultation form and your weekly check-in once, then set them for each client. Their figures for the week come with every check-in, so your questions are only about what the numbers cannot say.</p></section>`
    }
    <section class="card stack" id="fmStart" data-tour="forms.start"><h2>Start a new form</h2><p class="small muted">From one of Ember's starters, made yours as soon as you change it, or from nothing.</p><div class="opts">${Object.entries(
      FORM_KINDS,
    )
      .map(([k, l]) => `<button data-act="cfNew" data-kind="${k}">${l}</button>`)
      .join('')}<button data-act="cfNew" data-kind="blank">A blank form</button></div></section>
    ${arch.length ? `<details class="card" id="fmArch"><summary class="between"><b>Archived</b><span class="small muted">${arch.length}</span></summary><div class="lib-l">${arch.map(row).join('')}</div></details>` : ''}
    <p class="tiny muted">Clients get a form's questions as they are when it is set for them. When you change one that clients have, Ember asks before sending them the new questions.</p>`;
}

/* ---------- one form ---------- */
function fmOne() {
  if (FMV.id !== 'new' && (!FE || FE.id !== FMV.id)) {
    FE = clone(FORMS.find(f => f.id === FMV.id));
  }
  if (!sheets.length) FEH = 'page';
  const saved = !!FE.id,
    f = saved ? FORMS.find(x => x.id === FE.id) : null,
    on = f ? formHolders(fmClients(), CO.clients, f).length : 0,
    got = f ? fmAnswersOf(f).length : 0,
    t = saved ? FMV.t : 'q',
    tab = (k, l) =>
      `<button data-act="fmTab" data-t="${k}" aria-pressed="${t === k}" ${saved || k === 'q' ? '' : 'disabled'}>${l}</button>`;
  return `${fmHead(
    esc(FE.title || (saved ? 'Form' : 'New form')),
    `${FORM_KINDS[FE.kind] || 'Form'} · ${fmPlural(FE.qs.length, 'question')}${f && f.arch ? ' · archived' : ''}`,
    `${saved ? `<button class="btn sm ghost" data-act="fmCopy">Duplicate</button><button class="btn sm ghost" data-act="fmArchive">${f.arch ? 'Bring back' : 'Archive'}</button><button class="btn sm ghost" data-act="cfDelete" aria-label="Delete this form">${ic('trash')}</button>` : ''}${t === 'q' ? (asFor('form') ? `${asStatusHtml('form')}<button class="btn sm ember" data-act="cfSave" id="fmSave">Done</button>` : `<button class="btn sm ember" data-act="cfSave" id="fmSave">Save</button>`) : ''}`,
    'fmBack',
  )}
    <div class="seg" id="fmTabs" role="tablist">${tab('q', 'Questions')}${tab('who', on ? 'Who gets it, ' + on : 'Who gets it')}${tab('ans', got ? 'Answers, ' + got : 'Answers')}</div>
    ${t === 'who' ? fmWho(f) : t === 'ans' ? fmAns(f) : fmQuestions()}`;
}
let FEDOM = null; // the form the builder on the page was drawn for
function fmQuestions() {
  FEDOM = FE;
  return `<div class="lib-ed"><div class="stack" id="feBody">${feHtml()}</div>${
    coDesk()
      ? `<div class="lib-pv"><div class="tiny muted" style="margin-bottom:6px">What your client sees, as you type</div><div class="phone"><div class="ph-h" id="fmPvT">${esc(FE.title || 'Your form')}</div><div class="ph-b" id="fmPv">${fmPvHtml()}</div></div></div>`
      : `<button class="btn ghost" data-act="cfPreview">${ic('search')} See it as your client does</button>`
  }</div>`;
}
const fmPvHtml = () =>
  (qs => (qs.length ? formFields(qs, 'pv') : `<p class="small muted">Your questions show here.</p>`))(
    FE.qs.map(qNorm).filter(q => q.t.trim()),
  );
/* what the client sees, drawn again a moment after the coach stops typing */
function fmPreview() {
  if (!$('#fmPv')) return;
  $('#fmPv').innerHTML = fmPvHtml();
  $('#fmPvT').textContent = FE.title || 'Your form';
}
let fmPvT = 0;
const fmTyped = e => {
  if (FEH !== 'page' || !$('#fmPv') || !e.target.closest || !e.target.closest('#feBody')) return;
  clearTimeout(fmPvT);
  fmPvT = setTimeout(() => {
    if (!$('#feTitle')) return;
    feKeep();
    fmPreview();
  }, 250);
};
document.addEventListener('input', fmTyped);
document.addEventListener('change', fmTyped);
document.addEventListener('click', e => {
  // a tick, a move or a removal in the builder changes the preview too
  if (e.target.closest && e.target.closest('#feBody .chk')) fmTyped(e);
});
/* whether what is in the builder differs from the form as saved */
function fmDirty() {
  if (FEH !== 'page' || !FE) return false;
  if ($('#feTitle')) feKeep();
  const f = FE.id && (FORMS || []).find(x => x.id === FE.id),
    qs = x => JSON.stringify(x.qs.map(qNorm).filter(q => q.t.trim()));
  return f ? f.title !== FE.title.trim() || f.kind !== FE.kind || qs(f) !== qs(FE) : FE.qs.some(q => qNorm(q).t.trim());
}
A.fmTab = ({ t }) => {
  if ($('#feTitle')) feKeep();
  FMV.t = t;
  render();
};
A.fmBack = () => {
  if (asFor('form')) return A.fmDone();
  if (fmDirty())
    return openSheet(
      `${sh('Leave without saving?')}<div class="sheet-b"><p class="small">The changes you made to this form are not saved. Clients are not sent anything until you save it.</p></div><div class="sheet-f"><button class="btn ghost" data-act="fmLeave">Leave it</button><button class="btn" data-act="fmSaveLeave">Save</button></div>`,
    );
  A.fmLeave();
};
A.fmLeave = () => {
  if (sheets.length) closeSheet();
  FMV.id = '';
  FE = null;
  FEH = 'sheet';
  render();
};
A.fmSaveLeave = () => {
  closeSheet();
  A.cfSave();
};
/* Done, with an account: the form was saved as the coach worked. Clients who have it keep the questions they
   were sent, and are offered the new ones, as Save always offered */
A.fmDone = async () => {
  const f0 = FE,
    r = await asDone(),
    f = f0 && f0.id ? (FORMS || []).find(x => x.id === f0.id) : null;
  if (FEH === 'sheet') {
    closeSheet();
    if ($('#ccBody')) renderClient();
    if ($('#ckPick') && CKF && f) $('#ckPick').innerHTML = ckPickOpts(CKF.fk, f.kind === CKF.fk ? f.id : '');
  } else {
    FMV.id = '';
    FE = null;
    FEH = 'sheet';
    render();
  }
  if (!r.changed || !f) return;
  asUndoToast('Form saved.');
  fmAskUpdate(f, f);
};
A.fmCopy = () => {
  if ($('#feTitle')) feKeep();
  asSaveNow(); // the form being copied keeps what was changed in the last moment
  const f = FORMS.find(x => x.id === FE.id);
  if (!f) return;
  FE = { ...clone(f), id: '', title: (f.title + ' (copy)').slice(0, 60) };
  delete FE.arch;
  delete FE.at;
  FMV.id = 'new';
  FMV.t = 'q';
  if (asOn()) {
    // with an account a copy is made at once, and saves as the coach changes it
    feWrite(FE);
    FMV.id = FE.id;
    render(); // draw the copy first: starting reads the builder on the screen into the form
    asStart('form');
    return toast('A copy, saved. Change it as you like.');
  }
  render();
  toast('A copy, not saved yet. Change it, then save.');
};
A.fmArchive = () => {
  const f = FORMS.find(x => x.id === FE.id);
  if (!f) return;
  if (f.arch) delete f.arch;
  else f.arch = 1;
  Store.put('forms', f.id, f);
  FE.arch = f.arch;
  if (f.arch && CO.newForm) for (const k of Object.keys(CO.newForm)) if (CO.newForm[k] === f.id) delete CO.newForm[k];
  saveCO();
  render();
  toast(
    f.arch
      ? 'Archived. Clients who have it keep it; it is no longer offered when you set a form.'
      : 'Back with your forms.',
  );
};

/* ---------- who gets it ---------- */
function fmHas(c, f) {
  const r = (CO.clients[c.id] || {})[FORM_REC[f.kind]];
  if (!r || !r.qs || !r.qs.length) return { k: 'none', t: 'Nothing set' };
  const mine = r.fid ? r.fid === f.id : r.title === f.title;
  if (!mine) return { k: 'other', t: 'Has ' + (r.title || 'another form') };
  const when = FORM_ONCE.includes(f.kind)
    ? f.kind === 'consult'
      ? (CO.clients[c.id] || {}).consultIn
        ? 'answered'
        : 'waiting for their answers'
      : ((CG.ck || {})[c.link] || []).some(k => k.kind === 'screen')
        ? 'answered'
        : 'waiting for their answers'
    : `${ckOftenLow(r)}${ckSendOn(r) ? ', sends itself' : ''}`;
  return {
    k: 'this',
    t: 'This form, ' + when,
    old: formQsKey(r) !== formQsKey(f) || r.title !== f.title,
  };
}
function fmWho(f) {
  const cs = fmClients(),
    k = FORM_REC[f.kind],
    nk = f.kind === 'checkin' ? 'ck' : f.kind === 'consult' ? 'consult' : '',
    isNew = nk && (CO.newForm || {})[f.kind] === f.id,
    sel = [...FMV.sel].filter(id => cs.some(c => c.id === id));
  const dirty = fmDirtyNote();
  const rows = cs.map(c => {
    const h = fmHas(c, f),
      on = FMV.sel.has(c.id);
    return `<div class="lib-i fm-who"><button class="chk" data-act="fmWho" data-id="${c.id}" aria-pressed="${on}" aria-label="Choose ${esc(c.name)}"><span class="tb"></span></button><span class="av sm">${esc(initials(c.name))}</span><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(c.name)}</b><span class="small muted" style="display:block">${esc(h.t)}</span></span>${h.k === 'this' ? `<span class="pill ${h.old ? 'gold' : 'good'}">${h.old ? 'Older version' : 'Has it'}</span>` : ''}</div>`;
  });
  return `${dirty}${
    cs.length
      ? `<section class="card stack" id="fmWho"><div class="between"><h2>Your clients</h2><button class="link" data-act="fmWhoAll">${sel.length === cs.length ? 'Choose none' : 'Choose all'}</button></div><div class="lib-l">${rows.join('')}</div>
        <div class="row" style="gap:10px;flex-wrap:wrap"><button class="btn sm ember" data-act="fmSetOpen" id="fmSet" ${sel.length ? '' : 'disabled'}>${sel.length ? `Set it for ${fmPlural(sel.length, 'client')}` : 'Choose clients to set it for'}</button>${cs.some(c => fmHas(c, f).old) ? `<button class="btn sm ghost" data-act="fmUpdateAsk">Send the new questions to those with an older version</button>` : ''}</div>
        <p class="tiny muted">${FORM_ONCE.includes(f.kind) ? 'Sent once: they are asked to fill it in when they next open Ember.' : 'Setting it again changes how often it is asked, the day and the time. A client has one ' + (FORM_KINDS[f.kind] || 'form').toLowerCase() + ' at a time, so this takes the place of the one they have.'}</p></section>`
      : `<section class="card stack" id="fmWho"><h2>Nobody to set it for yet</h2><p class="small muted">A form is set for clients with their own Ember account. Invite one from Clients, then set it here or from their page. Sample clients show how check-ins look and are sent nothing.</p><button class="btn sm ghost" data-act="cgInvite" style="align-self:flex-start">${ic('link')} Invite a client</button></section>`
  }
    ${
      nk
        ? `<section class="card stack" id="fmNew"><div class="between"><h2>For each new client</h2><button class="chk" data-act="fmNewFor" aria-pressed="${isNew ? 'true' : 'false'}"><span class="tb"></span><span>Use this one</span></button></div><p class="small muted">${
            isNew
              ? `New clients are sent this ${f.kind === 'checkin' ? 'check-in' : 'consultation form'} when they join.`
              : `New clients are sent your ${(FORM_KINDS[f.kind] || '').toLowerCase()} when they join: choose this one to make it the one they get.`
          } ${(CO.starter || {})[nk] ? '' : `Sending it to new clients is switched off on Your page.`}</p>${(CO.starter || {})[nk] ? '' : `<button class="link" data-act="cgPage" style="align-self:flex-start">Open Your page</button>`}</section>`
        : ''
    }`;
}
const fmDirtyNote = () =>
  fmDirty()
    ? `<div class="banner">${ic('alert')}<span>This form has changes that are not saved. Clients are sent it as it was last saved. <button class="link" data-act="fmTab" data-t="q">Back to the questions</button></span></div>`
    : '';
A.fmWho = ({ id }, el) => {
  if (FMV.sel.has(id)) FMV.sel.delete(id);
  else FMV.sel.add(id);
  if (el) el.setAttribute('aria-pressed', FMV.sel.has(id) ? 'true' : 'false');
  fmSetLabel();
};
A.fmWhoAll = () => {
  const cs = fmClients();
  if (cs.every(c => FMV.sel.has(c.id))) FMV.sel.clear();
  else cs.forEach(c => FMV.sel.add(c.id));
  render();
};
function fmSetLabel() {
  const b = $('#fmSet'),
    n = [...FMV.sel].filter(id => fmClients().some(c => c.id === id)).length;
  if (!b) return;
  b.disabled = !n;
  b.textContent = n ? `Set it for ${fmPlural(n, 'client')}` : 'Choose clients to set it for';
}
A.fmNewFor = () => {
  const f = FORMS.find(x => x.id === FE.id);
  if (!f) return;
  CO.newForm = CO.newForm || {};
  if (CO.newForm[f.kind] === f.id) delete CO.newForm[f.kind];
  else CO.newForm[f.kind] = f.id;
  saveCO();
  render();
};
A.fmSetOpen = () => {
  const f = FORMS.find(x => x.id === FE.id),
    cs = fmClients().filter(c => FMV.sel.has(c.id));
  if (!f || !cs.length) return;
  // the schedule shown is the one the first of them has, or Ember's
  const cur = cs.map(c => (CO.clients[c.id] || {})[FORM_REC[f.kind]]).find(r => r && r.qs && r.qs.length) || null,
    wd = cur ? cur.wd || 0 : 4;
  openSheet(
    `${sh('Set ' + f.title)}<div class="sheet-b"><p class="small">For ${esc(cs.map(c => c.name.split(' ')[0]).join(', '))}.</p>
    ${ckSchedFields(f.kind, cur, wd)}
    ${f.kind === 'checkin' ? ckSendFields(cur) : ''}
    <p class="tiny muted">${FORM_ONCE.includes(f.kind) ? 'Each of them is asked to fill it in when they next open Ember.' : 'This takes the place of the ' + (FORM_KINDS[f.kind] || 'form').toLowerCase() + ' each of them has now. What they have already answered stays as it was.'}</p></div>
    <div class="sheet-f"><button class="btn" data-act="fmSetGo" id="fmSetGo">Set it for ${fmPlural(cs.length, 'client')}</button></div>`,
    true,
  );
};
A.fmSetGo = async () => {
  const f = FORMS.find(x => x.id === FE.id),
    cs = fmClients().filter(c => FMV.sel.has(c.id));
  if (!f || !cs.length) return;
  const sched = ckSchedRead(f.kind);
  if (!sched) return;
  const send = f.kind === 'checkin' ? ckSendRead() : {};
  if (send === null) return;
  const go = $('#fmSetGo');
  go.disabled = true;
  let ok = 0;
  for (const c of cs) if (await ckSetFor(c, f.kind, { title: f.title, qs: clone(f.qs) }, f.id, sched, send)) ok++;
  if (f.kind === 'checkin' && ok) CO.ckSend = { ...send, wd: (CO.ckSend || {}).wd };
  saveCO();
  closeSheet();
  FMV.sel.clear();
  render();
  toast(
    ok === cs.length
      ? `Set for ${fmPlural(ok, 'client')}.`
      : `Set for ${ok} of ${cs.length}. Check your connection and try the rest again.`,
    ok ? 'good' : '',
  );
};

/* ---------- sending a changed form to the clients who have it, once the coach says so ---------- */
let FMU = null;
/* the clients who have this form (or had it under its old title) with questions that differ from it now; a
   consultation or a screening they have already answered is not asked again */
function fmStale(f, before) {
  const cs = fmClients(),
    k = FORM_REC[f.kind];
  if (!k) return [];
  const seen = new Set(),
    all = formHolders(cs, CO.clients, f)
      .concat(before ? formHolders(cs, CO.clients, before) : [])
      .filter(c => !seen.has(c.id) && seen.add(c.id));
  return all.filter(c => {
    const rec = CO.clients[c.id] || {},
      r = rec[k];
    if (formQsKey(r) === formQsKey(f) && r.title === f.title) return false;
    if (f.kind === 'consult') return !rec.consultIn;
    if (f.kind === 'screen') return !((CG.ck || {})[c.link] || []).some(x => x.kind === 'screen');
    return true;
  });
}
function fmAskUpdate(f, before) {
  if (!before) return;
  const cs = fmStale(f, before);
  if (!cs.length) return;
  FMU = { id: f.id, cs: cs.map(c => c.id) };
  const names = cs.map(c => c.name.split(' ')[0]);
  openSheet(
    `${sh(`Update it for ${fmPlural(cs.length, 'client')}?`)}<div class="sheet-b" id="fmUpd"><p class="small">${esc(names.slice(0, 6).join(', '))}${names.length > 6 ? ' and ' + (names.length - 6) + ' more' : ''} ${cs.length === 1 ? 'has' : 'have'} ${esc(f.title)} with the questions as they were.</p><p class="small muted">Update sends them the new questions, with the same schedule, and their next ${f.kind === 'checkin' ? 'check-in' : 'one'} asks them. What they have already answered stays as it was. Not now leaves them as they are; you can send it later from Who gets it.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Not now</button><button class="btn" data-act="fmUpdate" id="fmUpdGo">Update for ${fmPlural(cs.length, 'client')}</button></div>`,
  );
}
A.fmUpdateAsk = () => {
  const f = FORMS.find(x => x.id === FE.id);
  if (f) fmAskUpdate(f, f);
};
A.fmUpdate = async () => {
  const f = FORMS.find(x => x.id === (FMU && FMU.id));
  if (!f) return closeSheet();
  const k = FORM_REC[f.kind],
    go = $('#fmUpdGo');
  if (go) go.disabled = true;
  let ok = 0;
  for (const id of FMU.cs) {
    const c = getClient(id),
      r = c && (CO.clients[id] || {})[k];
    if (!r) continue;
    const send = {};
    if (k === 'ck') for (const x of ['tm', 'auto', 'late']) if (r[x] != null) send[x] = r[x];
    if (await ckSetFor(c, f.kind, { title: f.title, qs: clone(f.qs) }, f.id, ckSchedOf(r), send)) ok++;
  }
  saveCO();
  closeSheet();
  if ($('#ccBody') && CC) renderClient();
  else if (S.tab === 'forms' && !sheets.length) render();
  toast(
    ok === FMU.cs.length
      ? `Updated for ${fmPlural(ok, 'client')}.`
      : `Updated for ${ok} of ${FMU.cs.length}. Check your connection and try the rest from Who gets it.`,
    ok ? 'good' : '',
  );
  FMU = null;
};

/* ---------- the answers to one form, from every client ---------- */
function fmAns(f) {
  const rows = fmAnswersOf(f).slice(0, 60);
  if (!rows.length)
    return `<section class="card stack" id="fmAns"><h2>No answers yet</h2><p class="small muted">Answers to ${esc(f.title)} show here as they come in, every client's side by side, newest first.</p></section>`;
  const qs = ckQuestions(rows),
    cols = qs.filter(q => q.shape !== 'text').slice(0, 6),
    said = qs.find(q => q.shape === 'text'),
    who = k => {
      const c = ckClient(k.link_id);
      return c ? c.name : 'A former client';
    },
    when = k => (k.kind === 'checkin' ? wkDate(k.week) : inDate(dkey(new Date(k.created_at)))),
    sample = rows.some(ckSample),
    short = s => (s.length > 26 ? s.slice(0, 24) + '…' : s);
  const body = coDesk()
    ? `<section class="card ctab-w"><table class="ctab" id="fmAnsT"><thead><tr><th>Client</th><th>${f.kind === 'checkin' ? 'Week of' : 'Sent'}</th>${cols.map(q => `<th title="${esc(q.q)}">${esc(short(q.q))}</th>`).join('')}${said ? `<th title="${esc(said.q)}">${esc(short(said.q))}</th>` : ''}<th>Your reply</th></tr></thead><tbody>${rows
        .map(
          k =>
            `<tr data-act="fmAnsOpen" data-id="${esc(k.id)}" data-link="${esc(k.link_id || '')}" tabindex="0"><td><b>${esc(who(k))}</b>${ckSample(k) ? ' <span class="pill">Sample</span>' : ''}</td><td class="tn">${when(k)}</td>${cols.map(q => `<td class="tn">${esc(q.by[k.id] || '')}</td>`).join('')}${said ? `<td class="small" style="max-width:280px;white-space:normal">${esc((said.by[k.id] || '').slice(0, 90))}</td>` : ''}<td>${k.feedback ? '<span class="pill good">Replied</span>' : ckWaits(k) ? '<span class="pill gold">To answer</span>' : ''}</td></tr>`,
        )
        .join('')}</tbody></table></section>`
    : `<section class="card" id="fmAnsT">${rows
        .map(
          k =>
            `<button class="entry" data-act="fmAnsOpen" data-id="${esc(k.id)}" data-link="${esc(k.link_id || '')}"><span class="n">${esc(who(k))}, ${when(k)}</span><span class="k">${k.feedback ? '' : ckWaits(k) ? '<span class="pill gold">To answer</span>' : ''}</span><span class="s" style="white-space:normal">${esc(
              cols
                .map(q => (q.by[k.id] ? short(q.q) + ' ' + q.by[k.id] : ''))
                .filter(Boolean)
                .join(' · ') || (said ? (said.by[k.id] || '').slice(0, 90) : ''),
            )}</span></button>`,
        )
        .join('')}</section>`;
  // the answers as a file for a spreadsheet: on the web only, as other exports are
  const dl = isNative()
    ? ''
    : `<div class="row" style="justify-content:flex-end"><button class="btn ghost sm" style="width:auto" data-act="fmAnsCsv" data-id="${esc(f.id)}" id="fmAnsCsv">${ic('out')} Download as CSV</button></div>`;
  return `${fmDirtyNote()}${sample ? `<div class="banner">${ic('users')}<span>Answers marked Sample are invented, from your sample clients.</span></div>` : ''}${dl}${body}
    <p class="tiny muted">${fmPlural(rows.length, 'answer')} from what Ember holds: the last weeks of each client, and older ones once you have opened that client. A question you changed shows under its new wording from then on.</p>`;
}
A.fmAnsCsv = ({ id }) => {
  const f = (FORMS || []).find(x => x.id === id);
  if (!f || isNative()) return;
  const rows = fmAnswersOf(f);
  if (!rows.length) return toast('Nobody has answered this form yet.');
  const meta = k => {
    const c = ckClient(k.link_id);
    return [
      (c ? c.name : 'A former client') + (ckSample(k) ? ' (Sample)' : ''),
      k.kind === 'checkin' && k.week ? k.week : dkey(new Date(k.created_at)),
    ];
  };
  saveFile(
    'ember-' + (f.title || 'form').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-answers.csv',
    ckAnswersCsv(rows, meta),
    'text/csv',
  );
};
A.fmAnsOpen = async ({ id, link }) => {
  const c = ckClient(link);
  if (!c) return toast('That client is no longer with you.');
  CC = c.id;
  if (!ckList(c).some(k => k.id === id)) await cgCkLoad(c);
  rvOpen(id);
};
