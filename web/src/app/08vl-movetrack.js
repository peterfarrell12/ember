/* ================= Moving to Ember: the tracker =================
   Build thread 6, "Import on real exports: the plan" (owner's approval, 15 December 2026:
   https://claude.ai/artifact/LzdiMLpxndHCzkXFgGL2Sn). One row for each coach being moved, kept by the database
   (supabase/migrations/20270206140600_coach_moves.sql) and read only through its functions. The rules:
   - The row holds stages and counts, never a client's name, email, file or anything they share. What this
     screen sends is a kind and a number ("3 programmes"), and whether the forms and welcome are set.
   - The row starts when the coach says which app they are leaving, or when an Ember admin adds them by the
     email of their Ember account. Nothing here promises a time.
   - The coach sees only their own row, at the top of Moving to Ember. An Ember admin sees every row under
     Settings, Account ("Coaches moving"), beside Ember challenges; the database refuses anyone else.
   The rules for the stages are in migrate.js (`moveStages`, `moveNext`, `moveLine`).
   The browser test stands in for the server with window.__moveStand, honoured only in the device-only mode. */
const MT = { row: /** @type {any} */ (undefined), busy: false, adm: /** @type {any[] | null} */ (null), err: '' };
const mtStand = () => (!Store.durable && guided() && /** @type {any} */ (window).__moveStand) || null;
const mtOn = () => (!!mtStand() || coachingOn()) && guided() && !DEMO && !LENS;
const mtApi = async () => mtStand() || cgApi();

/* the coach's forms and welcome are set: a welcome for new clients, and a form of their own */
async function mtKit() {
  await formsLoad();
  return !!(CO.starter && CO.starter.msg) && (FORMS || []).some(f => !f.arch);
}
/* read the coach's own row; start it once they have said which app they are leaving */
async function mtLoad() {
  if (!mtOn() || MT.busy) return;
  MT.busy = true;
  try {
    const api = await mtApi();
    let row = moveClean(await api.moveMine());
    if (platformOf(MV.pf) && (!row || row.from !== MV.pf)) row = moveClean(await api.moveStart(MV.pf)) || row;
    if (row) {
      const kit = await mtKit();
      if (kit !== row.kit) row = moveClean(await api.moveMark(kit, null)) || row;
    }
    MT.row = row;
  } catch (e) {
    if (MT.row === undefined) MT.row = null;
  }
  MT.busy = false;
  if (MV.step === 'hub') mvDraw();
}
/* something was brought in: tell the tracker the kind and how many, and nothing else */
async function mvMoveTell(kind, n = 1) {
  if (!mtOn() || !MT.row || !(n > 0)) return;
  try {
    const row = moveClean(await (await mtApi()).moveTell(kind, n));
    if (row) MT.row = row;
    if (MV.step === 'hub') mvDraw();
  } catch (e) {
    /* the tracker is a record of the move, never a reason for the move to fail */
  }
}

const MT_NEXT = {
  clients: ['Next: bring your clients', 'mvClients'],
  progs: ['Next: bring your programmes', 'mvProgs'],
  kit: ['Next: set your forms and welcome', 'mtKitGo'],
  accepted: ['Copy a message to send them', 'mvCopy'],
};
const mtStagesHtml = m =>
  `<ol class="mt-st">${moveStages(m)
    .map(
      s =>
        `<li class="${s.done ? 'on' : ''}" data-st="${s.id}"><span class="mt-d">${s.done ? ic('check') : ''}</span><span class="grow">${esc(s.n)}</span><small class="muted">${esc(s.line)}</small></li>`,
    )
    .join('')}</ol>`;
/* the coach's own row, at the top of Moving to Ember */
function mtCard() {
  const m = mtOn() && MT.row;
  if (!m) return '';
  const nx = MT_NEXT[moveNext(m)],
    wait = m.invited - m.accepted;
  return `<div class="card stack" id="mtCard"><div class="row" style="gap:var(--s2)"><h2 class="grow">Your move so far</h2>${m.done ? '<span class="pill good">Done</span>' : ''}</div>
    ${mtStagesHtml(m)}
    ${!m.done && wait > 0 ? `<p class="small muted">${wait} client${wait === 1 ? ' has' : 's have'} not accepted yet. Each sees your invitation when they sign in to Ember with the email you have for them.</p>` : ''}
    <div class="row" style="gap:var(--s2);flex-wrap:wrap">${nx && !m.done ? `<button class="btn" data-act="${nx[1]}" id="mtNext">${nx[0]}</button>` : ''}${m.done ? '<button class="link" data-act="mtDone">Not finished after all</button>' : m.clients || m.progs ? '<button class="link" data-act="mtDone" data-on="1" id="mtDone">I have finished moving</button>' : ''}</div>
    <p class="tiny muted">Ember keeps this as stages and counts only, so that you and Ember can both see how far the move has got. No client's name or details are in it.</p></div>`;
}
A.mtDone = async ({ on }) => {
  if (!MT.row) return;
  try {
    const row = moveClean(await (await mtApi()).moveMark(null, !!on));
    if (row) MT.row = row;
  } catch (e) {
    toast('That could not be saved. Check your connection and try again.');
  }
  mvDraw();
};
A.mtKitGo = () => A.cfForms();

/* ---------- Ember's own side: only an admin is shown this, and the database refuses anyone else ---------- */
const mtAdminOn = () => mtOn() && (mtStand() ? !!mtStand().admin : !!EC.admin);
const mtAdminRow = () =>
  mtAdminOn() ? stLink('mtAdmin', 'Coaches moving', 'How far each coach has got in moving to Ember', 'Admin') : '';
A.mtAdmin = () => {
  if (!mtAdminOn()) return;
  MT.adm = null;
  MT.err = '';
  openSheet(`${sh('Coaches moving')}<div class="sheet-b stack" id="mtAdmB">${mtAdmHtml()}</div>`, true);
  mtAdmLoad();
};
/* redrawn without losing what the admin has open or is typing: the email, a note, a folded-out list of stages */
const mtAdmDraw = (clear = false) => {
  const b = $('#mtAdmB');
  if (!b) return;
  const cards = () => [...b.querySelectorAll('.mt-adm')],
    email = clear ? '' : ($('#mtAddE') || {}).value || '',
    from = ($('#mtAddF') || {}).value || '',
    open = cards()
      .filter(x => x.querySelector('details[open]'))
      .map(x => x.dataset.id),
    notes = Object.fromEntries(cards().map(x => [x.dataset.id, (x.querySelector('input.inp') || {}).value]));
  b.innerHTML = mtAdmHtml();
  if ($('#mtAddE')) $('#mtAddE').value = email;
  if (from && $('#mtAddF')) $('#mtAddF').value = from;
  for (const x of cards()) {
    if (open.includes(x.dataset.id)) x.querySelector('details').open = true;
    const n = x.querySelector('input.inp');
    if (n && notes[x.dataset.id] != null) n.value = notes[x.dataset.id];
  }
};
async function mtAdmLoad() {
  try {
    MT.adm = ((await (await mtApi()).moves()) || []).map(moveClean).filter(Boolean);
  } catch (e) {
    MT.adm = MT.adm || [];
    MT.err = 'The list could not be read. Check your connection and open this again.';
  }
  mtAdmDraw();
}
function mtAdmHtml() {
  if (!MT.adm) return '<p class="empty">Loading.</p>';
  const card = m => {
    const pf = platformOf(m.from),
      id = esc(m.coach);
    return `<section class="card stack mt-adm" data-id="${id}"><div class="row" style="gap:var(--s2);flex-wrap:wrap"><b class="grow ell">${esc(m.email || 'A coach')}</b>${m.done ? '<span class="pill good">Done</span>' : '<span class="pill">Under way</span>'}</div>
      <p class="small muted">From ${esc(pf ? pf.n : m.from)}${m.started ? ' · started ' + esc(niceDate(m.started.slice(0, 10)).replace(/^(Today|Yesterday|Tomorrow)$/, w => w.toLowerCase())) : ''} · ${esc(moveLine(m))}</p>
      <details class="mv-how"><summary><b class="small">Every stage</b><span class="small muted mv-show">Show</span></summary>${mtStagesHtml(m)}</details>
      <div class="st-l">${stRowHtml('Exports received', 'Ember has their files', stSwitch('mtAdmSet', m.exports, 'Exports received', `data-id="${id}" data-k="exports"`))}${stRowHtml('Done', '', stSwitch('mtAdmSet', m.done, 'Done', `data-id="${id}" data-k="done"`))}</div>
      <label class="f">Ember's note (the coach never sees it)<input class="inp" maxlength="280" value="${esc(m.note || '')}" data-on="mtAdmNote" data-id="${id}" aria-label="Note about ${esc(m.email || 'this coach')}"></label>
      <button class="link" data-act="mtAdmDrop" data-id="${id}" style="align-self:flex-start">Take off this list</button></section>`;
  };
  return `<p class="small muted">Each coach being moved to Ember from another app, with the stages reached and counts of what came in. Nothing of a client's is here. A coach is listed once they say which app they are leaving, or when you add them.</p>
    ${MT.err ? `<div class="banner">${ic('label')}<span>${esc(MT.err)}</span></div>` : ''}
    <div class="card stack" id="mtAdd"><h2>Add a coach</h2>
      <label class="f">The email of their Ember account<input class="inp" type="email" id="mtAddE" autocomplete="off" placeholder="coach@example.com"></label>
      <label class="f">Coming from<select class="inp" id="mtAddF">${PLATFORMS.map(p => `<option value="${p.id}">${esc(p.n)}</option>`).join('')}</select></label>
      <button class="btn" data-act="mtAdmAdd" style="align-self:flex-start">Add</button></div>
    ${MT.adm.length ? MT.adm.map(card).join('') : '<p class="empty">No coach is being moved yet.</p>'}`;
}
const mtAdmPut = row => {
  const m = moveClean(row);
  if (!m || !MT.adm) return;
  const i = MT.adm.findIndex(x => x.coach === m.coach);
  if (i < 0) MT.adm.unshift(m);
  else MT.adm[i] = m;
};
A.mtAdmAdd = async () => {
  const email = (($('#mtAddE') || {}).value || '').trim(),
    from = ($('#mtAddF') || {}).value || 'other';
  if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Type the email of their Ember account.');
  MT.err = '';
  let ok = true;
  try {
    mtAdmPut(await (await mtApi()).moveAdd(email, from));
  } catch (e) {
    ok = false;
    MT.err =
      e && e.code === 'no_account'
        ? 'No Ember account has that email. Ask the coach to sign up first, then add them.'
        : 'That could not be added. Check your connection and try again.';
  }
  mtAdmDraw(ok);
};
A.mtAdmSet = async ({ id, k }) => {
  const m = (MT.adm || []).find(x => x.coach === id);
  if (!m || !['exports', 'done'].includes(k)) return;
  try {
    mtAdmPut(await (await mtApi()).moveSet(id, { [k]: !m[k] }));
  } catch (e) {
    toast('That could not be saved.');
  }
  mtAdmDraw();
};
let mtNoteT = 0;
I.mtAdmNote = el => {
  const id = el.dataset.id,
    note = el.value;
  clearTimeout(mtNoteT);
  mtNoteT = setTimeout(async () => {
    try {
      mtAdmPut(await (await mtApi()).moveSet(id, { note }));
    } catch (e) {
      toast('The note could not be saved.');
    }
  }, 700);
};
A.mtAdmDrop = async ({ id }) => {
  try {
    await (await mtApi()).moveDrop(id);
    MT.adm = (MT.adm || []).filter(x => x.coach !== id);
  } catch (e) {
    toast('That could not be done.');
  }
  mtAdmDraw();
};
