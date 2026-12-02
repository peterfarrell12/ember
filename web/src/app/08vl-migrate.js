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
     What was read but waits to be checked is kept for this visit, so the screen can be closed and opened. */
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
  busy: '',
  saved: 0,
};

A.mvOpen = () => {
  const waiting = MV.q.length && !MV.busy;
  Object.assign(MV, { file: '', found: [], pick: new Set(), res: null, err: '', skipped: 0 });
  MV.step = waiting ? 'check' : MV.busy ? 'progs' : 'from';
  mvOpenSheet();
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
      <div class="card stack"><h2>Your clients</h2><p class="small muted">Your client list, from a file or pasted. Each one is checked before they are added.</p><button class="btn" data-act="mvClients">Bring your clients</button></div>
      <div class="card stack"><h2>Your programmes</h2><p class="small muted">Ember AI reads each programme from a PDF, photos or text, and you check it against the original before it is saved.</p>${MV.saved ? `<p class="small">${MV.saved} programme${MV.saved === 1 ? '' : 's'} saved so far.</p>` : ''}<button class="btn" data-act="mvProgs">Bring your programmes</button></div>
      <button class="link" data-act="mvBack" style="align-self:center">Choose another app</button></div>`;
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
      <div class="row" style="gap:14px"><button class="link" data-act="mvAll" data-on="1">Tick all new</button><button class="link" data-act="mvAll">Untick all</button></div>
      <div class="card mv-list">${MV.found
        .map((c, i) => {
          const notes = c.have
            ? ['Already your client, so left out.']
            : (c.same ? ['You already have a client with this name. Tick only if this is someone else.'] : []).concat(
                c.issues,
              );
          return `<label class="mv-r${c.have ? ' have' : ''}"><input type="checkbox" data-act="mvTick" data-i="${i}" ${MV.pick.has(i) ? 'checked' : ''} ${c.have ? 'disabled' : ''} aria-label="Bring ${esc(c.name)}"><span class="mv-c"><b>${esc(c.name)}</b>${c.email ? `<span class="muted small ell">${esc(c.email)}</span>` : ''}${notes.length ? `<span class="tiny ${c.have ? 'muted' : 'mv-warn'}">${notes.map(esc).join(' ')}</span>` : ''}</span></label>`;
        })
        .join('')}</div>
      <p class="tiny muted">${on ? 'With an email, an invitation waits for that person when they sign in to Ember with that address, and they choose what to share with you. Ember does not email them for you yet, so tell them to sign up. Without an email, a client is added for you to track yourself.' : 'Each is added as a client you track yourself.'}</p>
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
};
A.mvCopy = () =>
  copyText(
    `I'm moving my coaching to Ember. Sign up at ${siteBase()} with this email address and you'll see my invitation. You choose what I can see.`,
    'Copied. Paste it into a message to your clients.',
  );

/* ---------- step 2: programmes, read by Ember AI and checked against the original ---------- */
function mvProgsHtml(pf) {
  if (MV.busy)
    return `${sh('Your programmes')}<div class="sheet-b"><div class="busy"><div class="spinner"></div>${esc(MV.busy)}</div><p class="tiny muted">You can close this. What has been read waits here for you to check.</p></div>`;
  const ai = !!AI.sample;
  return `${sh('Your programmes from ' + (pf ? pf.n : 'another app'))}<div class="sheet-b">
    <div class="card stack"><h2>Get your programmes out</h2><ol class="small mv-steps">${(pf ? pf.progSteps : [])
      .map(s => `<li>${esc(s)}</li>`)
      .join('')}</ol>${pf ? `<p class="tiny muted">${esc(pf.progNote)}</p>` : ''}</div>
    ${
      ai
        ? `<div class="card stack"><h2>Bring them in</h2><button class="btn" data-act="mvProgPick">${ic('upload')} Choose PDFs or photos</button>
      <p class="tiny muted">Each PDF is one programme. Photos chosen together, up to four, are the pages of one programme.</p>
      <label class="f">Or paste one programme as text<textarea class="inp" id="mvPT" rows="6" placeholder="Day 1, Lower: back squat 4 x 6-8, rest 2 min. Romanian deadlift 3 x 10..."></textarea></label>
      <button class="btn ghost" data-act="mvProgText">Read it</button>
      <div id="mvOut">${MV.err ? `<div class="banner">${ic('label')}<span>${esc(MV.err)}</span></div>` : ''}</div>
      <p class="tiny muted">Ember AI reads each one exactly as written and adds nothing. Anything it cannot read is marked for you to fill in, and nothing is saved until you have checked it.</p></div>`
        : `<div class="banner">${ic('label')}<span>Reading a programme needs Ember AI, which is not available here. Write it in Ember with Write a programme instead.</span></div>`
    }
    <button class="link" data-act="mvBack" style="align-self:center">Back</button></div>`;
}
A.mvProgs = () => {
  MV.step = MV.q.length && !MV.busy ? 'check' : 'progs';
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
A.mvProgPick = async () => {
  const files = await mvPickMany('application/pdf,.pdf,image/jpeg,image/png,image/webp');
  if (!files.length) return;
  const pdfs = files.filter(f => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name)),
    pics = files.filter(f => /^image\//.test(f.type)).slice(0, 4);
  if (pdfs.some(f => f.size > 6 * 1048576))
    return mvFail('A PDF over 6 MB is too big to read. Print just the programme pages.');
  const jobs = pdfs.slice(0, 12).map(f => ({ kind: 'pdf', name: f.name, files: [f] }));
  if (pics.length)
    jobs.push({ kind: 'img', name: pics.length === 1 ? pics[0].name : pics.length + ' photos', files: pics });
  if (!jobs.length) return mvFail('Choose PDFs or photos (JPEG or PNG).');
  mvReadAll(jobs);
};
A.mvProgText = () => {
  const t = (($('#mvPT') || {}).value || '').trim();
  if (t.length < 20) return toast('Paste the programme first.');
  mvReadAll([{ kind: 'text', name: 'Pasted text', text: t.slice(0, 12000) }]);
};
async function mvReadAll(jobs) {
  MV.err = '';
  const ids = new Set(Object.keys(EXS));
  let failed = 0,
    lastErr = '';
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    MV.busy = `Reading ${jobs.length > 1 ? i + 1 + ' of ' + jobs.length + ': ' : ''}${j.name}`;
    MV.step = 'progs';
    mvDraw();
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
      MV.q.push({
        name: j.name,
        kind: j.kind,
        url: j.files ? URL.createObjectURL(j.files[0]) : '',
        urls: j.kind === 'img' ? j.files.map(f => URL.createObjectURL(f)) : [],
        text: j.text || '',
        p,
      });
    } catch (e) {
      failed++;
      lastErr = e && e.code === 'nothing' ? 'No days or exercises could be read from ' + j.name + '.' : aiError(e);
    }
  }
  MV.busy = '';
  MV.err = failed ? (failed > 1 ? failed + ' could not be read. ' : '') + lastErr : '';
  MV.step = MV.q.length ? 'check' : 'progs';
  if (MV.box && MV.box.isConnected) mvDraw();
  else if (MV.q.length)
    toast(
      MV.q.length + ' programme' + (MV.q.length === 1 ? '' : 's') + ' read. Open Moving from another app to check.',
    );
}
const mvItemLine = it =>
  [
    it.sets == null ? '' : it.sets + ' ×',
    it.reps || '',
    it.rest ? '· rest ' + (it.rest >= 120 && it.rest % 60 === 0 ? it.rest / 60 + ' min' : it.rest + ' s') : '',
  ]
    .filter(Boolean)
    .join(' ');
const mvOwnEx = it => !it.ex && !Object.values(EXS).some(e => e.n.toLowerCase() === it.name.toLowerCase());
function mvCheckHtml() {
  const x = MV.q[0];
  if (!x) return mvProgsHtml(platformOf(MV.pf));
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
    <p class="small">${MV.q.length > 1 ? `1 of ${MV.q.length} read. ` : ''}From ${esc(x.name)}. Compare Ember’s reading with the original, fix anything marked, then save.</p>
    <div class="mv-cmp"><details class="card mv-orig" ${innerWidth >= 900 ? 'open' : ''}><summary><h2>The original</h2><span class="small muted mv-show">Show</span></summary>${orig}${x.url ? `<a class="link small" href="${x.url}" target="_blank" rel="noopener">Open it in a new tab</a>` : ''}</details>
    <div class="card stack"><h2>Ember’s reading</h2><label class="f">Programme name<input class="inp" value="${esc(p.n)}" maxlength="50" data-on="mvProgN"></label>${p.weeks ? `<p class="small muted">${p.weeks} weeks</p>` : ''}${days}
    ${p.missed.length ? `<div class="mv-missed"><b class="small">Not brought in</b>${p.missed.map(m => `<span class="tiny muted">${esc(m)}</span>`).join('')}</div>` : ''}</div></div>
    ${MV.err ? `<div class="banner">${ic('label')}<span>${esc(MV.err)}</span></div>` : ''}
    <p class="tiny muted" id="mvNeed">${open ? `Fill in the ${open} marked exercise${open === 1 ? '' : 's'}: the original did not say, or Ember could not read it.` : 'Saved to your programmes, marked as brought over. You can change it there and give it to clients.'}</p></div>
    <div class="sheet-f"><button class="btn ghost" data-act="mvSkip">Skip this one</button><button class="btn ember" data-act="mvSaveProg" id="mvSave" ${open ? 'disabled' : ''}>Save</button></div>`;
}
const mvCur = () => MV.q[0] && MV.q[0].p;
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
const mvDone = () => {
  const x = MV.q.shift();
  MV.err = '';
  MV.step = MV.q.length ? 'check' : 'hub';
  mvDraw();
  // the original is off the screen now, so its copy in memory can go
  if (x) setTimeout(() => [x.url, ...x.urls].filter(Boolean).forEach(u => URL.revokeObjectURL(u)), 1000);
};
A.mvSkip = () => mvDone();
A.mvSaveProg = () => {
  const p = mvCur();
  if (!p || mvOpenCount()) return;
  const pf = platformOf(MV.pf);
  const exOf = it => {
    if (it.ex && EXS[it.ex]) return it.ex;
    const name = it.name.toLowerCase(),
      hit = Object.values(EXS).find(e => e.n.toLowerCase() === name);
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
  mvDone();
  render();
};
