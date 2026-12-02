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
     unticked, since it may be someone else. */
const MV = { step: 'from', pf: '', file: '', found: [], pick: new Set(), res: null, err: '', skipped: 0 };

A.mvOpen = () => {
  Object.assign(MV, { step: 'from', pf: '', file: '', found: [], pick: new Set(), res: null, err: '', skipped: 0 });
  openSheet(mvHtml(), true);
};
const mvDraw = () => {
  const box = topSheet();
  if (box) box.innerHTML = mvHtml();
};
function mvHtml() {
  const pf = platformOf(MV.pf);
  if (MV.step === 'from')
    return `${sh('Moving to Ember')}<div class="sheet-b">
      <p class="small">Bring your clients over from the app you use now. You export what that app lets you, and you check everything here before anyone is added.</p>
      <div class="card stack"><h2>Where are you coming from?</h2><div class="stack" style="gap:8px">${PLATFORMS.map(
        p =>
          `<button class="res" data-act="mvFrom" data-id="${p.id}"><span class="n">${esc(p.n)}</span><span class="k">${ic('chev-r')}</span></button>`,
      ).join('')}</div></div>
      <p class="tiny muted">Ember never asks for your password to another app and never signs in to one for you. Your file is read on this device.</p>
      <p class="tiny muted">This brings your clients. Set each client's programme and targets from their page for now.</p></div>`;
  if (MV.step === 'clients')
    return `${sh('Your clients from ' + (pf ? pf.n : 'another app'))}<div class="sheet-b">
      <div class="card stack"><h2>Get your client list out</h2><ol class="small mv-steps">${(pf ? pf.steps : [])
        .map(s => `<li>${esc(s)}</li>`)
        .join('')}</ol>${pf ? `<p class="tiny muted">${esc(pf.note)}</p>` : ''}</div>
      <div class="card stack"><h2>Bring it in</h2><button class="btn" data-act="mvPick">${ic('upload')} Choose the file</button>
        <label class="f">Or paste: one client a line, a name and an email if you have it<textarea class="inp" id="mvT" rows="5" placeholder="Aoife Brennan, aoife@example.com\nConor Walsh"></textarea></label>
        <button class="btn ghost" data-act="mvPaste">Read the list</button>
        <div id="mvOut">${MV.err ? `<div class="banner">${ic('label')}<span>${esc(MV.err)}</span></div>` : ''}</div></div>
      <button class="link" data-act="mvBack" style="align-self:center">Choose another app</button></div>`;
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
    <p class="tiny muted">Next, give each client their programme and targets from their page.</p></div>
    <div class="sheet-f"><button class="btn" data-act="close">Done</button></div>`;
}
A.mvFrom = ({ id }) => {
  MV.pf = id;
  MV.step = 'clients';
  MV.err = '';
  mvDraw();
};
A.mvBack = () => {
  MV.step = MV.step === 'review' ? 'clients' : 'from';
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
