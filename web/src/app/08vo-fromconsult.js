/* ================= what a client's consultation says, offered into the coach's own record =================
   Plan 11a of the 7 December 2026 walkthrough. A consultation question can be linked to a part of the client's
   profile (formlink.js: their goal, training days, session length, kit, experience, areas to work around, foods
   they do not eat, date of birth). When the client answers, their page shows "From their consultation" with
   each linked answer, and offers to copy them into the training profile, the client's goals and the coach's notes.
   The coach ticks what to copy and presses Copy: nothing is copied by itself, and what is copied stays in the
   coach's own record, as the training profile, goals and notes always have. Nothing is sent to the client or to
   Ember AI. A sample client's consultation is a sample, and copying from it changes only the sample. */
function fcOf(c) {
  return c && c.kind !== 'me' ? consultLinks(ckList(c)) : null;
}
const FC_TO = { tp: 'Training profile', goal: 'Goals', note: 'Your notes' };
/* the linked answers not yet in the coach's record; [] once all are, or the coach put this consultation aside */
function fcTodo(c) {
  const fc = fcOf(c);
  if (!fc) return { fc: null, todo: [] };
  const r = CO.clients[c.id] || {};
  return { fc, todo: r.fcDone === fc.id ? [] : linkChanges(fc.links, r).filter(x => !x.has) };
}
/* a card on the client's Overview while something waits to be copied */
function fcCard(c, D) {
  if (D.me) return '';
  const { fc, todo } = fcTodo(c);
  if (!fc || !todo.length) return '';
  return `<section class="card stack" id="fcCard"><div class="between"><h2>From their consultation</h2>${c.kind === 'sample' ? '<span class="pill">Sample</span>' : ''}</div>
    <div class="fc-rows">${todo
      .map(
        x =>
          `<div class="fc-row"><span class="tiny muted">${esc(FORM_LINKS[x.f].l)}</span><b class="small">${esc(linkWords(x.f, x.v, today()))}</b>${x.now != null && FORM_LINKS[x.f].to === 'tp' ? `<span class="tiny muted">Their profile says ${esc(linkWords(x.f, x.now))}</span>` : ''}</div>`,
      )
      .join('')}</div>
    <p class="tiny muted">${esc(D.first)} answered these in their consultation. Copy them into your own record of ${esc(D.first)}; they are not sent anywhere.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="fcOpen" style="width:auto">Copy into their profile</button><button class="btn sm ghost" data-act="fcHide" style="width:auto">Not now</button></div></section>`;
}
/* one line in the training profile card when the consultation has something for it */
function fcTpLine(c) {
  const { todo } = fcTodo(c),
    tp = todo.filter(x => FORM_LINKS[x.f].to === 'tp');
  return tp.length
    ? `<p class="small fc-tp">${ic('edit')} Their consultation says ${esc(tp.map(x => linkWords(x.f, x.v)).join(', '))}. <button class="link" data-act="fcOpen">Copy</button></p>`
    : '';
}
A.fcOpen = () => {
  const c = getClient(CC);
  if (!c) return;
  closeMenu();
  const { fc, todo } = fcTodo(c),
    all = fc ? linkChanges(fc.links, CO.clients[c.id] || {}) : [];
  if (!fc) return toast('Their consultation has no answers linked to their profile.');
  const first = esc(c.name.split(' ')[0]);
  openSheet(
    `${sh('From ' + c.name.split(' ')[0] + "'s consultation")}<div class="sheet-b">${c.kind === 'sample' ? `<div class="banner">${ic('flag')}<span>A sample consultation. Copying changes only the sample client.</span></div>` : ''}
    <div class="stack" id="fcList" style="gap:8px">${all
      .map(
        (x, i) =>
          `<button class="chk fc-pick" id="fcP${i}" data-act="cgPageOpen" data-i="${i}" aria-pressed="${!x.has && todo.length ? 'true' : 'false'}" ${x.has ? 'disabled' : ''}><span class="tb"></span><span class="grow"><b>${esc(FORM_LINKS[x.f].l)}: ${esc(linkWords(x.f, x.v, today()))}</b><small class="muted">${x.has ? 'Already in your record' : esc('To ' + FC_TO[FORM_LINKS[x.f].to].toLowerCase() + (x.now != null && FORM_LINKS[x.f].to === 'tp' ? ', in place of ' + linkWords(x.f, x.now) : ''))}</small></span></button>`,
      )
      .join('')}</div>
    <p class="tiny muted">What you copy stays with you, in your record of ${first}, and is never sent to them.${all.some(x => x.f === 'limits') ? ' An area to work around only leaves out the movements that most often aggravate it when you build a programme: it is general guidance, not a diagnosis.' : ''}</p></div>
    <div class="sheet-f"><button class="btn" data-act="fcCopy" ${todo.length ? '' : 'disabled'}>Copy</button></div>`,
  );
};
A.fcCopy = () => {
  const c = getClient(CC);
  if (!c) return;
  const fc = fcOf(c);
  if (!fc) return;
  const r = recOf(c.id),
    all = linkChanges(fc.links, r),
    pick = all.filter((x, i) => $('#fcP' + i) && $('#fcP' + i).getAttribute('aria-pressed') === 'true' && !x.has);
  if (!pick.length) return toast('Tick what to copy first.');
  for (const x of pick) {
    const to = FORM_LINKS[x.f].to;
    if (to === 'tp') {
      r.tp = { ...(r.tp || {}), [x.f]: Array.isArray(x.v) ? x.v.slice() : x.v };
      if (x.f === 'limits' && !x.v.length) delete r.tp.limits;
    } else if (to === 'goal')
      r.goals = (r.goals || []).concat([{ id: newId(), t: x.v, by: '', at: today(), src: 'consult' }]).slice(-8);
    else r.notes = [{ d: today(), t: linkNote(x.f, x.v).slice(0, 600) }].concat(r.notes || []).slice(0, 20);
  }
  if (linkChanges(fc.links, r).every(x => x.has)) r.fcDone = fc.id;
  saveCO();
  closeSheet();
  renderClient();
  toast(
    pick.length === 1 ? 'Copied. It stays with you.' : pick.length + ' answers copied. They stay with you.',
    'good',
  );
};
A.fcHide = () => {
  const c = getClient(CC),
    fc = c && fcOf(c);
  if (!fc) return;
  recOf(c.id).fcDone = fc.id;
  saveCO();
  renderClient();
  toast('Put aside. It is still in Set up, under From their consultation.');
};
