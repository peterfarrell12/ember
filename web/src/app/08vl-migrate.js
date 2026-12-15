/* ================= moving to Ember from another coaching app =================
   Step 1 of the plan "Bring coaches over from Trainerize, Kahunas and 1Fit" (approved 2 December 2026):
   the coach's clients. The rules:
   - Ember never asks for a password to another app and never copies from one. The coach exports what that
     app lets them, and the screen says how, for each app.
   - The file is read on the coach's device (migrate.js). Nothing is guessed: what is missing is said, and
     the coach ticks who comes in before anyone is added.
   - With an email (and an account), an invitation waits for that person, as "Add several clients" does;
     the client still chooses what to share. Without one, they are a client the coach tracks themselves.
   - Anyone already a client by email is shown and cannot be ticked; one with the same name only is left
     unticked, since it may be someone else.
   Step 2, the coach's programmes:
   - Ember AI reads a PDF the other app printed, photos of the pages, or pasted text (task read_programme),
     exactly as written. Nothing is filled in: a set count or rep range it could not find is marked, and the
     coach types it before the programme can be saved. An exercise not in Ember's list keeps the name the
     coach wrote, as one of their own exercises.
   - The coach sees the original beside Ember's reading, and nothing is saved until they press Save.
     What was read but waits to be checked is kept for this visit, so the screen can be closed and opened.
   Step 3, each client's targets (1Fit got a coach's macros wrong, so this is the careful part):
   - The figures are the coach's, typed or from a spreadsheet, copied exactly. Ember never works one out.
   - checkTargets says when protein, carbohydrate and fat do not make the calories, when a figure looks like
     kilojoules, or when grams cannot be grams; the coach chooses which figure is right before it can go.
   - Each set goes the way the targets sheet sends it (setTargets): an offer the client accepts. */
const MV = {
  step: 'from',
  pf: '',
  file: '',
  found: [],
  pick: new Set(),
  res: null,
  err: '',
  skipped: 0,
  q: [],
  cur: '',
  running: false,
  saved: 0,
  box: null,
  tg: {},
  tgNote: '',
  left: [],
};

A.mvOpen = () => {
  const waiting = MV.q.some(x => ['wait', 'read', 'check'].includes(x.st));
  Object.assign(MV, { file: '', found: [], pick: new Set(), res: null, err: '', skipped: 0, left: [] });
  // the app they said they come from in their set-up is not asked for again ("Choose another app" is still there)
  const said = (CO.about && CO.about.from) || '';
  if (platformOf(said)) MV.pf = said;
  MV.cur = '';
  MV.step = waiting ? 'progs' : platformOf(said) ? 'hub' : 'from';
  mvOpenSheet();
  mtLoad();
};
/* the screen's own sheet: another (Ember AI's consent question) can open above it while a programme is read */
const mvOpenSheet = () => {
  MV.box = openSheet(mvHtml(), true);
  sheets[sheets.length - 1]._onClose = () => (MV.box = null);
};
const mvDraw = () => {
  if (MV.box && MV.box.isConnected) MV.box.innerHTML = mvHtml();
};
function mvHtml() {
  const pf = platformOf(MV.pf);
  if (MV.step === 'from')
    return `${sh('Moving to Ember')}<div class="sheet-b">
      <p class="small">Bring your clients and programmes over from the app you use now. You export what that app lets you, and you check everything here before anything is added.</p>
      <div class="card stack"><h2>Where are you coming from?</h2><div class="stack" style="gap:8px">${PLATFORMS.map(
        p =>
          `<button class="res" data-act="mvFrom" data-id="${p.id}"><span class="n">${esc(p.n)}</span><span class="k">${ic('chev-r')}</span></button>`,
      ).join('')}</div></div>
      <p class="tiny muted">Ember never asks for your password to another app and never signs in to one for you. Your file is read on this device.</p>
      <p class="tiny muted">Set each client's nutrition targets from their page for now.</p></div>`;
  if (MV.step === 'hub')
    return `${sh('Moving from ' + (pf ? pf.n : 'another app'))}<div class="sheet-b">
      ${mtCard()}
      <div class="card stack"><h2>Your clients</h2><p class="small muted">Your client list, from a file or pasted. Each one is checked before they are added.</p><button class="btn" data-act="mvClients">Bring your clients</button></div>
      <div class="card stack"><h2>Your programmes</h2><p class="small muted">Ember AI reads each programme from a PDF, photos or text, and you check it against the original before it is saved.</p>${MV.saved ? `<p class="small">${MV.saved} programme${MV.saved === 1 ? '' : 's'} saved so far.</p>` : ''}<button class="btn" data-act="mvProgs">Bring your programmes</button></div>
      ${mrOn() ? `<div class="card stack" id="mvMeal"><h2>Your meal plans</h2><p class="small muted">A meal plan you already use, from a PDF, a Word or Excel file, photos or text. It opens in the planner as you wrote it, and you check it against the original before it is saved.</p><button class="btn" data-act="mrOpen">Bring a meal plan</button></div>` : ''}
      <div class="card stack"><h2>Nutrition targets</h2><p class="small muted">Each client's calories, protein, carbohydrate and fat, as you had them. Ember copies them exactly, checks that they add up, and sends them for the client to accept.</p><button class="btn" data-act="mvTargets">Bring your targets</button></div>
      <button class="link" data-act="mvBack" style="align-self:center">Choose another app</button></div>`;
  if (MV.step === 'targets') return mvTargetsHtml(pf);
  if (MV.step === 'progs') return mvProgsHtml(pf);
  if (MV.step === 'check') return mvCheckHtml();
  if (MV.step === 'clients')
    return `${sh('Your clients from ' + (pf ? pf.n : 'another app'))}<div class="sheet-b">
      <div class="card stack"><h2>Get your client list out</h2><ol class="small mv-steps">${(pf ? pf.steps : [])
        .map(s => `<li>${esc(s)}</li>`)
        .join('')}</ol>${pf ? `<p class="tiny muted">${esc(pf.note)}</p>` : ''}</div>
      <div class="card stack"><h2>Bring it in</h2><button class="btn" data-act="mvPick">${ic('upload')} Choose the file</button>
        <label class="f">Or paste: one client a line, a name and an email if you have it<textarea class="inp" id="mvT" rows="5" placeholder="Aoife Brennan, aoife@example.com\nConor Walsh"></textarea></label>
        <button class="btn ghost" data-act="mvPaste">Read the list</button>
        <div id="mvOut">${MV.err ? `<div class="banner">${ic('label')}<span>${esc(MV.err)}</span></div>` : ''}</div></div>
      <button class="link" data-act="mvBack" style="align-self:center">Back</button></div>`;
  if (MV.step === 'review') {
    const n = MV.pick.size,
      fresh = MV.found.filter(c => !c.have),
      on = coachingOn();
    return `${sh('Check your clients')}<div class="sheet-b">
      <p class="small">${MV.found.length} client${MV.found.length === 1 ? '' : 's'} found${MV.file ? ' in ' + esc(MV.file) : ''}. Untick anyone you do not want to bring.</p>
      ${MV.skipped ? `<p class="tiny muted">${MV.skipped} row${MV.skipped === 1 ? ' was' : 's were'} left out: empty, or the same client again.</p>` : ''}
      ${mvLeftHtml()}
      <div class="row" style="gap:14px"><button class="link" data-act="mvAll" data-on="1">Tick all new</button><button class="link" data-act="mvAll">Untick all</button></div>
      <div class="card mv-list">${MV.found
        .map((c, i) => {
          const notes = c.have
            ? ['Already your client, so left out.']
            : (c.same ? ['You already have a client with this name. Tick only if this is someone else.'] : []).concat(
                c.issues,
              );
          return `<label class="mv-r${c.have ? ' have' : ''}"><input type="checkbox" data-act="mvTick" data-i="${i}" ${MV.pick.has(i) ? 'checked' : ''} ${c.have ? 'disabled' : ''} aria-label="Bring ${esc(c.name)}"><span class="mv-c"><b>${esc(c.name)}</b>${c.email ? `<span class="muted small ell">${esc(c.email)}</span>` : ''}${mvMoreLine(c)}${notes.length ? `<span class="tiny ${c.have ? 'muted' : 'mv-warn'}">${notes.map(esc).join(' ')}</span>` : ''}</span></label>`;
        })
        .join('')}</div>
      <p class="tiny muted">${on ? 'With an email, an invitation waits for that person when they sign in to Ember with that address, and they choose what to share with you. Ember does not email them for you yet, so tell them to sign up. Without an email, a client is added for you to track yourself. A phone number and your note are kept in your own record of that client and are never sent to them.' : 'Each is added as a client you track yourself.'}</p>
      ${fresh.length ? '' : '<p class="small">Everyone in this list is already your client.</p>'}</div>
      <div class="sheet-f"><button class="btn ghost" data-act="mvBack">Back</button><button class="btn ember" data-act="mvGo" id="mvGo" ${n ? '' : 'disabled'}>Bring ${n} in</button></div>`;
  }
  const r = MV.res || { invited: 0, added: 0, failed: 0 };
  return `${sh('Moving to Ember')}<div class="sheet-b">
    <div class="card stack"><h2>${esc(addedWords(r))}</h2>
      ${r.invited ? `<p class="small">${r.invited} invitation${r.invited === 1 ? ' is' : 's are'} waiting. Each client sees it when they sign in to Ember with the email you have for them, then chooses what to share with you.</p><button class="btn" data-act="mvCopy">${ic('copy')} Copy a message to send them</button>` : ''}
      ${r.added ? `<p class="small">${r.added} client${r.added === 1 ? ' is' : 's are'} on your list for you to track yourself. Invite them from their page once you have an email.</p>` : ''}
      ${r.failed ? `<p class="small">${r.failed} invitation${r.failed === 1 ? '' : 's'} could not be made. Check your connection and try those again with Add a client.</p>` : ''}</div>
    </div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Done</button><button class="btn" data-act="mvProgs">Next: your programmes</button></div>`;
}
A.mvFrom = ({ id }) => {
  MV.pf = id;
  MV.step = 'hub';
  MV.err = '';
  mvDraw();
  mtLoad();
};
A.mvClients = () => {
  MV.step = 'clients';
  MV.err = '';
  mvDraw();
};
A.mvBack = () => {
  MV.step = MV.step === 'review' ? 'clients' : MV.step === 'hub' ? 'from' : 'hub';
  MV.err = '';
  mvDraw();
};
A.mvPick = async () => {
  const f = await pickFile('.csv,text/csv,.txt,text/plain');
  if (!f) return;
  if (/\.(xlsx?|numbers)$/i.test(f.name)) return mvFail('Save the spreadsheet as CSV first, then choose that file.');
  if (f.size > 5 * 1048576) return mvFail('That file is too big for a client list.');
  let text = '';
  try {
    text = await f.text();
  } catch (e) {
    return mvFail('That file could not be read.');
  }
  mvRead(parseCsv(text), f.name);
};
A.mvPaste = () => {
  const t = ($('#mvT') || {}).value || '';
  if (!t.trim()) return toast('Paste your list first.');
  mvRead(pastedRows(t), '');
};
function mvFail(msg) {
  MV.err = msg;
  mvDraw();
}
/* what else comes in with a client: their phone number, the status the other app gave them, the start of the note */
const mvMoreLine = c => {
  const bits = [
    c.phone ? esc(c.phone) : '',
    c.status ? 'Status: ' + esc(c.status) : '',
    c.notes ? 'Note: ' + esc(c.notes.length > 70 ? c.notes.slice(0, 70).trim() + '…' : c.notes) : '',
  ].filter(Boolean);
  return bits.length ? `<span class="tiny muted mv-more">${bits.join(' · ')}</span>` : '';
};
/* the columns of the file that are not brought in, so nothing goes missing without a word */
const mvLeftHtml = () =>
  MV.left && MV.left.length
    ? `<div class="mv-missed" id="mvLeft"><b class="small">Not brought in</b><span class="tiny muted">Ember keeps the name, email, phone, status and notes. These columns of your file are left where they are:</span>${MV.left
        .map(l => `<span class="tiny muted">${esc(l.h)} (${l.n} row${l.n === 1 ? '' : 's'})</span>`)
        .join('')}</div>`
    : '';
function mvRead(rows, file) {
  const r = readClients(rows);
  if (!r.clients.length)
    return mvFail(
      'No clients found. The list needs a name or an email on each line, or columns headed name (or first and last name) and email.',
    );
  const list = clientList().filter(c => c.kind !== 'me' && c.kind !== 'sample');
  MV.found = alreadyHave(r.clients.slice(0, 300), {
    emails: (CG.clients || []).map(l => l.email || '').concat(list.map(c => (CO.clients[c.id] || {}).email || '')),
    names: list.map(c => c.name),
  });
  MV.skipped = r.skipped + Math.max(0, r.clients.length - 300);
  MV.left = r.left;
  MV.file = file;
  MV.pick = new Set(MV.found.map((c, i) => (!c.have && !c.same && !c.old ? i : -1)).filter(i => i >= 0));
  MV.step = 'review';
  MV.err = '';
  mvDraw();
}
A.mvTick = ({ i }) => {
  const n = +i;
  if (MV.pick.has(n)) MV.pick.delete(n);
  else MV.pick.add(n);
  const go = $('#mvGo');
  if (go) {
    go.textContent = 'Bring ' + MV.pick.size + ' in';
    go.disabled = !MV.pick.size;
  }
};
A.mvAll = ({ on }) => {
  MV.pick = new Set(on ? MV.found.map((c, i) => (c.have ? -1 : i)).filter(i => i >= 0) : []);
  mvDraw();
};
A.mvGo = async () => {
  const go = $('#mvGo');
  if (go) go.disabled = true;
  const pf = platformOf(MV.pf),
    from = pf && !['sheet', 'other'].includes(pf.id) ? pf.n : '';
  MV.res = await addClients(
    [...MV.pick].sort((a, b) => a - b).map(i => MV.found[i]),
    from,
  );
  MV.step = 'done';
  mvDraw();
  render();
  mvMoveTell('clients', (MV.res.invited || 0) + (MV.res.added || 0));
};
A.mvCopy = () =>
  copyText(
    `I'm moving my coaching to Ember. Sign up at ${siteBase()} with this email address and you'll see my invitation. You choose what I can see.`,
    'Copied. Paste it into a message to your clients.',
  );

/* ---------- step 2: programmes, read by Ember AI and checked against the original ----------
   One queue (thread 6, "Import on real exports: the plan", approved 15 December 2026): every file or pasted
   text is a row that is Waiting, Reading, To check, Saved, Skipped or Could not be read. Reading goes on behind
   the list, one at a time, so a programme already read can be checked while the next is read. The rules in
   migrate.js (`queueCounts`, `queueNext`, `QUEUE_MAX`); the check screen and what it refuses are unchanged. */
const mvJob = id => MV.q.find(x => x.id === id) || null;
const mvChecking = () => mvJob(MV.cur);
const mvQWord = {
  wait: 'Waiting',
  read: 'Reading',
  check: 'To check',
  saved: 'Saved',
  skip: 'Skipped',
  fail: 'Could not be read',
};
const mvQPill = { wait: '', read: 'ice', check: 'gold', saved: 'good', skip: '', fail: 'bad' };
function mvQueueHtml() {
  if (!MV.q.length) return '';
  const c = queueCounts(MV.q),
    line = [
      c.check ? c.check + ' to check' : '',
      c.read + c.wait ? c.read + c.wait + ' still to read' : '',
      c.saved ? c.saved + ' saved' : '',
      c.fail ? c.fail + ' could not be read' : '',
      c.skip ? c.skip + ' skipped' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  return `<div class="card stack" id="mvQ"><h2>Your queue</h2><p class="small muted" id="mvQLine">${esc(line)}</p><div class="mv-q">${MV.q
    .map(
      x =>
        `<div class="mv-qr" data-st="${x.st}"><span class="mv-qn"><b class="ell">${esc(x.st === 'saved' && x.as ? x.as : x.name)}</b>${x.err ? `<span class="tiny mv-warn">${esc(x.err)}</span>` : x.st === 'saved' && x.as && x.as !== x.name ? `<span class="tiny muted ell">From ${esc(x.name)}</span>` : ''}</span><span class="pill ${mvQPill[x.st]}">${x.st === 'read' ? '<span class="spinner sm"></span>' : ''}${mvQWord[x.st]}</span>${
          x.st === 'check'
            ? `<button class="btn sm" data-act="mvQOpen" data-id="${x.id}">Check</button>`
            : x.st === 'fail'
              ? `<button class="btn sm ghost" data-act="mvQRetry" data-id="${x.id}">Try again</button>`
              : x.st === 'skip' && x.p
                ? `<button class="btn sm ghost" data-act="mvQOpen" data-id="${x.id}">Check</button>`
                : x.st === 'wait'
                  ? `<button class="link small" data-act="mvQDrop" data-id="${x.id}" aria-label="Take ${esc(x.name)} off the queue">Remove</button>`
                  : '<span></span>'
        }</div>`,
    )
    .join(
      '',
    )}</div>${c.saved + c.skip + c.fail ? `<button class="link small" data-act="mvQClear" style="align-self:flex-start">Clear what is finished</button>` : ''}</div>`;
}
function mvProgsHtml(pf) {
  const ai = !!AI.sample,
    room = QUEUE_MAX - queueCounts(MV.q).open;
  return `${sh('Your programmes from ' + (pf ? pf.n : 'another app'))}<div class="sheet-b">
    ${mvQueueHtml()}
    <details class="card stack mv-how" ${MV.q.length ? '' : 'open'}><summary><h2>Get your programmes out</h2><span class="small muted mv-show">Show</span></summary><ol class="small mv-steps">${(pf
      ? pf.progSteps
      : []
    )
      .map(s => `<li>${esc(s)}</li>`)
      .join('')}</ol>${pf ? `<p class="tiny muted">${esc(pf.progNote)}</p>` : ''}</details>
    ${
      ai
        ? `<div class="card stack" id="mvDrop"><h2>${MV.q.length ? 'Add more' : 'Bring them in'}</h2><button class="btn" data-act="mvProgPick" ${room > 0 ? '' : 'disabled'}>${ic('upload')} Choose PDFs or photos</button>
      <p class="tiny muted">Each PDF is one programme. Photos chosen together, up to four, are the pages of one programme. You can also drop files here. Up to ${QUEUE_MAX} at a time.</p>
      <label class="f">Or paste one programme as text<textarea class="inp" id="mvPT" rows="4" placeholder="Day 1, Lower: back squat 4 x 6-8, rest 2 min. Romanian deadlift 3 x 10..."></textarea></label>
      <button class="btn ghost" data-act="mvProgText" ${room > 0 ? '' : 'disabled'}>Add it to the queue</button>
      <div id="mvOut">${MV.err ? `<div class="banner">${ic('label')}<span>${esc(MV.err)}</span></div>` : ''}</div>
      <p class="tiny muted">Ember AI reads each one exactly as written and adds nothing. Anything it cannot read is marked for you to fill in, and nothing is saved until you have checked it. Each programme read counts toward your Ember AI allowance for today. You can close this: the queue waits here for this visit.</p></div>`
        : `<div class="banner">${ic('label')}<span>Reading a programme needs Ember AI, which is not available here. Write it in Ember with Write a programme instead.</span></div>`
    }
    <button class="link" data-act="mvBack" style="align-self:center">Back</button></div>`;
}
A.mvProgs = () => {
  MV.step = 'progs';
  MV.cur = '';
  MV.err = '';
  if (!MV.pf) MV.pf = 'other';
  if (MV.box && MV.box.isConnected) mvDraw();
  else mvOpenSheet();
};
function mvPickMany(accept) {
  return new Promise(res => {
    const f = document.createElement('input');
    f.type = 'file';
    f.accept = accept;
    f.multiple = true;
    f.id = 'mvFiles';
    f.style.display = 'none';
    f.onchange = () => {
      const files = [...(f.files || [])];
      f.remove();
      res(files);
    };
    $$('#mvFiles').forEach(x => x.remove());
    document.body.appendChild(f);
    f.click();
  });
}
/* files chosen or dropped: each PDF a programme, the photos together the pages of one */
function mvAddFiles(files) {
  const pdfs = files.filter(f => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name)),
    pics = files.filter(f => /^image\/(jpeg|png|webp)/.test(f.type)).slice(0, 4),
    big = pdfs.filter(f => f.size > 6 * 1048576),
    jobs = pdfs.filter(f => f.size <= 6 * 1048576).map(f => ({ kind: 'pdf', name: f.name, files: [f] }));
  if (pics.length)
    jobs.push({ kind: 'img', name: pics.length === 1 ? pics[0].name : pics.length + ' photos', files: pics });
  if (!jobs.length && !big.length) return mvFail('Choose PDFs or photos (JPEG or PNG).');
  mvQueueAdd(
    jobs,
    big.length
      ? (big.length === 1 ? big[0].name + ' is' : big.length + ' PDFs are') +
          ' over 6 MB, which is too big to read. Print just the programme pages.'
      : '',
  );
}
A.mvProgPick = async () => {
  const files = await mvPickMany('application/pdf,.pdf,image/jpeg,image/png,image/webp');
  if (files.length) mvAddFiles(files);
};
A.mvProgText = () => {
  const t = (($('#mvPT') || {}).value || '').trim();
  if (t.length < 20) return toast('Paste the programme first.');
  const n = MV.q.filter(x => x.kind === 'text').length + 1;
  mvQueueAdd([{ kind: 'text', name: 'Pasted text' + (n > 1 ? ' ' + n : ''), text: t.slice(0, 12000) }], '');
};
/* a drop anywhere on the programmes screen is the same as choosing the files */
document.addEventListener('dragover', e => {
  if (
    MV.box &&
    MV.box.isConnected &&
    MV.step === 'progs' &&
    e.dataTransfer &&
    [...e.dataTransfer.types].includes('Files')
  )
    e.preventDefault();
});
document.addEventListener('drop', e => {
  if (!(MV.box && MV.box.isConnected && MV.step === 'progs' && MV.box.contains(e.target))) return;
  const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
  if (!files.length) return;
  e.preventDefault();
  mvAddFiles(files);
});
function mvQueueAdd(jobs, note) {
  const room = Math.max(0, QUEUE_MAX - queueCounts(MV.q).open),
    take = jobs.slice(0, room),
    over = jobs.length - take.length;
  for (const j of take)
    MV.q.push({
      id: 'q' + newId(),
      st: 'wait',
      err: '',
      p: null,
      url: '',
      urls: [],
      text: '',
      files: null,
      as: '',
      ...j,
    });
  MV.err = [
    note,
    over ? over + ' left out: the queue holds ' + QUEUE_MAX + ' at a time. Add them once some are saved.' : '',
  ]
    .filter(Boolean)
    .join(' ');
  MV.step = 'progs';
  mvDraw();
  mvQueueRun();
}
A.mvQOpen = ({ id }) => {
  const x = mvJob(id);
  if (!x || !x.p) return;
  if (x.st === 'skip') x.st = 'check';
  MV.cur = id;
  MV.step = 'check';
  MV.err = '';
  mvDraw();
};
A.mvQRetry = ({ id }) => {
  const x = mvJob(id);
  if (!x || x.st !== 'fail') return;
  x.st = 'wait';
  x.err = '';
  mvQDraw();
  mvQueueRun();
};
A.mvQDrop = ({ id }) => {
  const x = mvJob(id);
  if (!x || x.st !== 'wait') return;
  MV.q = MV.q.filter(y => y !== x);
  mvQDraw();
};
A.mvQClear = () => {
  const gone = MV.q.filter(x => ['saved', 'skip', 'fail'].includes(x.st));
  MV.q = MV.q.filter(x => !gone.includes(x));
  gone.forEach(mvFree);
  mvQDraw();
};
/* the original's copy in memory goes once it is off the screen for good */
const mvFree = x => [x.url, ...(x.urls || [])].filter(Boolean).forEach(u => URL.revokeObjectURL(u));
/* the list is redrawn only while it is the screen: a programme being checked is never redrawn under the coach */
const mvQDraw = () => {
  if (MV.step !== 'progs') return;
  // text being pasted while the reader works is kept, with the place in it
  const t = $('#mvPT'),
    keep = t ? { v: t.value, on: document.activeElement === t, a: t.selectionStart, b: t.selectionEnd } : null;
  mvDraw();
  const n = $('#mvPT');
  if (keep && n && keep.v) {
    n.value = keep.v;
    if (keep.on) {
      n.focus();
      n.setSelectionRange(keep.a, keep.b);
    }
  }
};
/* one reader at a time: it takes the next waiting row until none is left, or today's allowance runs out */
async function mvQueueRun() {
  if (MV.running) return;
  MV.running = true;
  const ids = new Set(Object.keys(EXS));
  try {
    for (;;) {
      const j = queueNext(MV.q);
      if (!j) break;
      j.st = 'read';
      j.err = '';
      mvQDraw();
      try {
        const opts = { cache: false };
        if (j.kind === 'pdf') opts.docs = j.files;
        if (j.kind === 'img') opts.images = await prepImages(j.files);
        const r = await AI.sample.json(
          [
            'read_programme',
            {
              intro: j.kind === 'pdf' ? 'The document is' : j.kind === 'img' ? 'The photos show' : 'Below is',
              catalog: CATALOG(),
              plan: j.kind === 'text' ? '\n\nProgramme:\n"""' + j.text + '"""' : '',
            },
          ],
          opts,
        );
        const p = cleanProgramme(r, ids);
        if (!p) throw { code: 'nothing' };
        j.p = p;
        if (j.files && !j.url) {
          j.url = URL.createObjectURL(j.files[0]);
          j.urls = j.kind === 'img' ? j.files.map(f => URL.createObjectURL(f)) : [];
        }
        j.st = 'check';
      } catch (e) {
        const code = e && e.code;
        j.st = 'fail';
        j.err = code === 'nothing' ? 'No days or exercises could be read from it.' : aiError(e);
        // out of allowance, or Ember AI declined or off: the rest wait rather than each failing in turn
        if (queueStops(code)) {
          for (const w of MV.q) if (w.st === 'wait') Object.assign(w, { st: 'fail', err: 'Not read: ' + j.err });
          break;
        }
      }
      mvQDraw();
    }
  } finally {
    MV.running = false;
  }
  const c = queueCounts(MV.q);
  // one programme on its own, still on the list: it opens to be checked, as it did before there was a queue
  if (MV.q.length === 1 && c.check === 1 && MV.step === 'progs' && MV.box && MV.box.isConnected)
    return A.mvQOpen({ id: MV.q[0].id });
  mvQDraw();
  if (!(MV.box && MV.box.isConnected) && c.check)
    toast(c.check + ' programme' + (c.check === 1 ? '' : 's') + ' read. Open Moving to Ember to check.');
}
const mvItemLine = it =>
  [
    it.sets == null ? '' : it.sets + ' ×',
    it.reps || '',
    it.rest ? '· rest ' + (it.rest >= 120 && it.rest % 60 === 0 ? it.rest / 60 + ' min' : it.rest + ' s') : '',
  ]
    .filter(Boolean)
    .join(' ');
const mvOwnEx = it => !it.ex && !exNamed(it.name);
function mvCheckHtml() {
  const x = mvChecking();
  if (!x || !x.p) return mvProgsHtml(platformOf(MV.pf));
  const p = x.p,
    open = p.days.reduce((n, d) => n + d.items.filter(it => it.sets == null || !it.reps).length, 0);
  const orig =
    x.kind === 'pdf'
      ? `<object class="mv-pdf" data="${x.url}" type="application/pdf" aria-label="The original PDF"><p class="small"><a href="${x.url}" target="_blank" rel="noopener">Open the original PDF</a></p></object>`
      : x.kind === 'img'
        ? x.urls.map(u => `<img class="mv-img" src="${u}" alt="A page of the original">`).join('')
        : `<pre class="mv-txt">${esc(x.text)}</pre>`;
  const days = p.days
    .map(
      (d, di) =>
        `<div class="mv-day"><label class="f" style="margin:0">Day<input class="inp" value="${esc(d.n)}" maxlength="40" data-on="mvDayN" data-d="${di}"></label>${d.items
          .map((it, ii) => {
            const need = it.sets == null || !it.reps,
              flags = [
                mvOwnEx(it) ? 'Not in Ember’s exercise list: kept as you wrote it, as one of your own.' : '',
                it.doubt,
              ]
                .filter(Boolean)
                .map(esc)
                .join(' ');
            return `<div class="mv-it${need ? ' need' : ''}"><b>${esc(it.ex && EXS[it.ex] ? EXS[it.ex].n : it.name)}</b>${it.ex && EXS[it.ex] && EXS[it.ex].n.toLowerCase() !== it.name.toLowerCase() && it.name ? `<span class="tiny muted">Written as “${esc(it.name)}”</span>` : ''}${
              need
                ? `<span class="row mv-fix"><label class="f">Sets<input class="inp" inputmode="numeric" value="${it.sets == null ? '' : it.sets}" data-on="mvSets" data-d="${di}" data-i="${ii}" aria-label="Sets for ${esc(it.name)}"></label><label class="f">Reps<input class="inp" value="${esc(it.reps)}" maxlength="14" data-on="mvReps" data-d="${di}" data-i="${ii}" aria-label="Reps for ${esc(it.name)}"></label></span>`
                : `<span class="small">${esc(mvItemLine(it))}</span>`
            }${it.note ? `<span class="tiny muted">${esc(it.note)}</span>` : ''}${flags ? `<span class="tiny mv-warn">${flags}</span>` : ''}</div>`;
          })
          .join('')}</div>`,
    )
    .join('');
  return `${sh('Check this programme')}<div class="sheet-b">
    <button class="link small" data-act="mvProgs" id="mvToQ" style="align-self:flex-start">Back to the queue</button>
    <p class="small">${mvCheckLeft()}From ${esc(x.name)}. Compare Ember’s reading with the original, fix anything marked, then save.</p>
    <div class="mv-cmp"><details class="card mv-orig" ${innerWidth >= 900 ? 'open' : ''}><summary><h2>The original</h2><span class="small muted mv-show">Show</span></summary>${orig}${x.url ? `<a class="link small" href="${x.url}" target="_blank" rel="noopener">Open it in a new tab</a>` : ''}</details>
    <div class="card stack"><h2>Ember’s reading</h2><label class="f">Programme name<input class="inp" value="${esc(p.n)}" maxlength="50" data-on="mvProgN"></label>${p.weeks ? `<p class="small muted">${p.weeks} weeks</p>` : ''}${days}
    ${p.missed.length ? `<div class="mv-missed"><b class="small">Not brought in</b>${p.missed.map(m => `<span class="tiny muted">${esc(m)}</span>`).join('')}</div>` : ''}</div></div>
    ${MV.err ? `<div class="banner">${ic('label')}<span>${esc(MV.err)}</span></div>` : ''}
    <p class="tiny muted" id="mvNeed">${open ? `Fill in the ${open} marked exercise${open === 1 ? '' : 's'}: the original did not say, or Ember could not read it.` : 'Saved to your programmes, marked as brought over. You can change it there and give it to clients.'}</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="mvSkip">Skip this one</button><button class="btn ember" data-act="mvSaveProg" id="mvSave" ${open ? 'disabled' : ''}>Save</button></div>`;
}
const mvCheckLeft = () => {
  const n = queueCounts(MV.q).check;
  return n > 1 ? n + ' to check. ' : '';
};
const mvCur = () => (mvChecking() ? mvChecking().p : null);
I.mvProgN = el => {
  if (mvCur()) mvCur().n = el.value.slice(0, 50);
};
I.mvDayN = el => {
  const d = mvCur() && mvCur().days[+el.dataset.d];
  if (d) d.n = el.value.slice(0, 40);
};
const mvOpenCount = () =>
  mvCur() ? mvCur().days.reduce((n, d) => n + d.items.filter(it => it.sets == null || !it.reps).length, 0) : 0;
const mvNeedNote = () => {
  const n = mvOpenCount(),
    b = $('#mvSave');
  if (b) b.disabled = !!n;
  const t = $('#mvNeed');
  if (t)
    t.textContent = n
      ? `Fill in the ${n} marked exercise${n === 1 ? '' : 's'}: the original did not say, or Ember could not read it.`
      : 'Ready to save.';
};
I.mvSets = el => {
  const it = mvCur() && mvCur().days[+el.dataset.d].items[+el.dataset.i];
  if (!it) return;
  const n = parseInt(el.value, 10);
  it.sets = n >= 1 && n <= 50 ? n : null;
  mvNeedNote();
};
I.mvReps = el => {
  const it = mvCur() && mvCur().days[+el.dataset.d].items[+el.dataset.i];
  if (!it) return;
  it.reps = el.value.trim().slice(0, 14);
  mvNeedNote();
};
/* this one is settled: on to the next that is read and waiting, else back to the queue */
const mvDone = (st, as = '') => {
  const x = mvChecking();
  if (x) {
    x.st = st;
    x.as = as;
    if (st === 'saved') {
      x.p = null;
      x.files = null;
      setTimeout(() => mvFree(x), 1000);
    }
  }
  const next = MV.q.find(y => y.st === 'check');
  MV.err = '';
  MV.cur = next ? next.id : '';
  MV.step = next ? 'check' : 'progs';
  mvDraw();
};
A.mvSkip = () => mvDone('skip');
A.mvSaveProg = () => {
  const p = mvCur();
  if (!p || mvOpenCount()) return;
  const pf = platformOf(MV.pf);
  const exOf = it => {
    if (it.ex && EXS[it.ex]) return it.ex;
    const name = it.name.toLowerCase(),
      hit = exNamed(it.name);
    if (hit) return hit.id;
    const own = Object.keys(TR.cx).find(k => (TR.cx[k].n || '').toLowerCase() === name);
    if (own) return own;
    const id = 'x' + newId();
    TR.cx[id] = { n: it.name, g: it.g };
    return id;
  };
  const prog = {
    id: newId(),
    n: (p.n || '').trim() || 'Imported programme',
    ...(p.weeks ? { weeks: p.weeks } : {}),
    from: pf && !['sheet', 'other'].includes(pf.id) ? pf.n : 'another app',
    about: 'Brought over from ' + (pf && !['sheet', 'other'].includes(pf.id) ? pf.n : 'another app') + '.',
    days: p.days.map(d => ({
      n: d.n || 'Day',
      focus: '',
      items: d.items.map(it => ({
        ex: exOf(it),
        sets: it.sets,
        reps: it.reps,
        rest: it.rest || 0,
        ...(it.note ? { note: it.note } : {}),
      })),
    })),
  };
  saveProg(prog);
  saveTR();
  MV.saved++;
  toast('Saved: ' + prog.n);
  mvMoveTell('progs');
  mvDone('saved', prog.n);
  render();
};

/* ---------- step 3: each client's nutrition targets, copied exactly and checked ---------- */
const mvTgClients = () => clientList().filter(c => (c.kind === 'live' || c.kind === 'manual') && !coArchived(c));
const mvTgRow = id => MV.tg[id] || (MV.tg[id] = { k: null, p: null, c: null, f: null, pick: '' });
/* the calories that would be sent, once the coach has chosen where the figures disagree */
function mvTgFinal(r) {
  const ck = checkTargets(r),
    grams = ck.says.some(x => /check it is grams/.test(x));
  // the coach's choice: the calories as written ('k'), converted from kilojoules ('kj'), or what the grams make
  let k = ck.kj && r.pick === 'kj' ? ck.kj : r.k;
  if (ck.off != null && r.pick === 'made') k = ck.made;
  const chose = (ck.kj && r.pick === 'kj') || (ck.off != null && r.pick === 'made') || (!ck.kj && r.pick === 'k'),
    needPick = (!!ck.kj || ck.off != null) && !chose;
  const ok = !!k && k >= 1000 && k <= 6000 && !grams && !needPick;
  return { ck, k: ok ? Math.round(k) : null, ok };
}
function mvTgCheck(id) {
  const r = mvTgRow(id);
  if (!r.k && !r.p && !r.c && !r.f) return '';
  const { ck } = mvTgFinal(r);
  const btn = (pick, label) =>
    `<button class="chip-b" data-act="mvTgPick" data-id="${id}" data-p="${pick}" aria-pressed="${r.pick === pick}">${label}</button>`;
  if (!ck.says.length) return `<span class="tiny muted">${ck.made ? 'Adds up.' : 'Copied as you typed it.'}</span>`;
  return `<span class="tiny mv-warn">${ck.says.map(esc).join(' ')}</span>${
    ck.kj || ck.off != null
      ? `<span class="row mv-pick">${ck.kj ? btn('kj', 'Use ' + fmt(ck.kj) + ' kcal') : btn('k', 'Keep ' + fmt(r.k) + ' kcal')}${ck.off != null ? btn('made', 'Use ' + fmt(ck.made) + ' kcal, from the grams') : ''}</span>`
      : ''
  }`;
}
const mvTgReady = () => mvTgClients().filter(c => MV.tg[c.id] && mvTgFinal(MV.tg[c.id]).ok);
function mvTargetsHtml() {
  const list = mvTgClients(),
    n = mvTgReady().length,
    inp = (c, k, label, ph) =>
      `<label class="f">${label}<input class="inp" inputmode="decimal" value="${MV.tg[c.id] && MV.tg[c.id][k] != null ? MV.tg[c.id][k] : ''}" placeholder="${ph}" data-on="mvTg" data-id="${c.id}" data-k="${k}" aria-label="${label} for ${esc(c.name)}"></label>`;
  if (!list.length)
    return `${sh('Nutrition targets')}<div class="sheet-b"><p class="small">Bring your clients over first, then their targets.</p><button class="btn" data-act="mvClients">Bring your clients</button><button class="link" data-act="mvBack" style="align-self:center">Back</button></div>`;
  return `${sh('Nutrition targets')}<div class="sheet-b">
    <p class="small">Type each client's targets as you had them, or bring a spreadsheet. Ember copies the figures exactly and checks that protein, carbohydrate and fat make the calories. Leave a client empty to skip them.</p>
    <div class="card stack"><h2>From a spreadsheet</h2><p class="small muted">One client a row: a name or email, then calories, protein, carbs and fat.</p><button class="btn ghost" data-act="mvTgFile">${ic('upload')} Choose the file</button>${MV.tgNote ? `<p class="small" id="mvTgNote">${esc(MV.tgNote)}</p>` : ''}</div>
    <div class="card mv-list">${list
      .map(
        c =>
          `<div class="mv-tg"><b>${esc(c.name)}</b><span class="mv-tgi">${inp(c, 'k', 'kcal', 'Calories')}${inp(c, 'p', 'Protein g', '')}${inp(c, 'c', 'Carbs g', '')}${inp(c, 'f', 'Fat g', '')}</span><span class="mv-tgc" id="mvTc-${esc(c.id)}">${mvTgCheck(c.id)}</span></div>`,
      )
      .join('')}</div>
    <p class="tiny muted">${coachingOn() ? 'A client with an account is asked before anything changes in their app, and you see their answer. ' : ''}Targets below the lowest daily figure Ember sets by itself carry the same warning the client always sees. General guidance, not medical advice.</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="mvBack">Back</button><button class="btn ember" data-act="mvTgGo" id="mvTgGo" ${n ? '' : 'disabled'}>${mvTgGoLabel(n)}</button></div>`;
}
const mvTgGoLabel = n => (coachingOn() ? 'Send' : 'Save') + (n ? ' ' + n : '');
const mvTgRefresh = id => {
  const box = $('#mvTc-' + CSS.escape(id));
  if (box) box.innerHTML = mvTgCheck(id);
  const go = $('#mvTgGo'),
    n = mvTgReady().length;
  if (go) {
    go.disabled = !n;
    go.textContent = mvTgGoLabel(n);
  }
};
A.mvTargets = () => {
  MV.step = 'targets';
  MV.err = '';
  mvDraw();
};
I.mvTg = el => {
  const r = mvTgRow(el.dataset.id),
    v = parseFloat(String(el.value).replace(/,/g, ''));
  r[el.dataset.k] = isFinite(v) && v > 0 ? v : null;
  r.pick = '';
  mvTgRefresh(el.dataset.id);
};
A.mvTgPick = ({ id, p }) => {
  mvTgRow(id).pick = p;
  mvTgRefresh(id);
};
A.mvTgFile = async () => {
  const f = await pickFile('.csv,text/csv,.txt,text/plain');
  if (!f) return;
  let rows;
  try {
    rows = readTargets(parseCsv(await f.text()));
  } catch (e) {
    rows = null;
  }
  if (!rows) {
    MV.tgNote = 'No targets found. The file needs a name or email column and a calories column.';
    return mvDraw();
  }
  const list = mvTgClients(),
    miss = [];
  let hit = 0;
  for (const row of rows) {
    const c =
      (row.email && list.find(x => ((CO.clients[x.id] || {}).email || (x.link && x.link.email) || '') === row.email)) ||
      list.find(x => x.name.toLowerCase() === row.name.toLowerCase());
    if (!c) {
      miss.push(row.name || row.email);
      continue;
    }
    MV.tg[c.id] = { ...row.t, pick: '' };
    hit++;
  }
  MV.tgNote = `${hit} of ${rows.length} matched to your clients.${miss.length ? ' Not found: ' + miss.slice(0, 6).join(', ') + (miss.length > 6 ? ' and ' + (miss.length - 6) + ' more' : '') + '.' : ''}`;
  mvDraw();
};
A.mvTgGo = async () => {
  const go = $('#mvTgGo');
  if (go) go.disabled = true;
  let done = 0,
    failed = 0;
  for (const c of mvTgReady()) {
    const r = MV.tg[c.id],
      { k } = mvTgFinal(r),
      t = { k };
    for (const key of ['p', 'c', 'f']) if (r[key]) t[key] = Math.round(r[key]);
    if (await setTargets(c, t)) {
      done++;
      delete MV.tg[c.id];
    } else failed++;
  }
  MV.tgNote = '';
  MV.step = 'hub';
  mvDraw();
  render();
  mvMoveTell('targets', done);
  toast((coachingOn() ? done + ' sent' : done + ' saved') + (failed ? ', ' + failed + ' could not be sent' : '') + '.');
};

/* ---------- step 4, the client's side: their own history, brought in by them ----------
   A coach's old app holds the client's weigh-ins and diary, but the data is the client's: under GDPR they can
   ask that app for a copy, and they bring it into their own diary here. The coach then sees it only through
   what the client already shares. The reading is the diary import's (05f-import.js): food diaries, weigh-ins
   and workouts in any spreadsheet, or a zip of them, marked Imported and never counted towards the streak. */
A.histOpen = () => {
  const who = esc((CG.coach && CG.coach.coach_name) || 'your coach');
  const row = (n, t) => `<div class="mv-h"><b class="small">${n}</b><span class="small muted">${t}</span></div>`;
  openSheet(
    `${sh('Bring your history')}<div class="sheet-b">
    <p class="small">If you tracked your food, weight or training in another app, you can bring it into your Ember diary. It stays yours: ${who} sees it only through what you already share.</p>
    <div class="card stack"><h2>Get a copy from the other app</h2>
      ${row('MyFitnessPal, Cronometer, Lose It!', 'Export your diary as a spreadsheet from the app’s settings.')}
      ${row('Kahunas', 'Ask your old coach or Kahunas for a copy of your data. It comes as a zip file by email.')}
      ${row('Trainerize, 1Fit and others', 'Ask the app’s support for a copy of your personal data. Under data protection law (GDPR) they have to give it to you, usually within a month.')}
    </div>
    <div class="card stack"><h2>Bring it in</h2><p class="small muted">Ember reads the spreadsheets (CSV) in what you get: food diaries, weigh-ins and workouts. You see what it found before anything is added. Other files in the copy, such as PDFs or photos, are left out.</p><button class="btn" data-act="importDiary">${ic('upload')} Choose the file</button></div>
    <p class="tiny muted">The file is read on this device. Imported days are marked Imported and do not count towards your streak or XP.</p></div>`,
    true,
  );
};
