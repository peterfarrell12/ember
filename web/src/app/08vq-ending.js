/* How coaching ends, the coach's side (owner's approval, 8 December 2026, of "Ending the coaching: the plan":
   https://claude.ai/artifact/KoMg1h7LZoFJVXcK59AmXa).

   The coach ends the coaching: "End coaching" in a client's Set up menu, after a sheet that says what stops and
   what the client keeps. A client cannot end it; they can stop sharing (the coach is told, in the bell and by a
   notification) or delete their account. Whoever's coaching has ended is kept as a short record, Former clients:
   the name the coach knew them by, two dates, who ended it and the coach's own notes. Nothing of the client's.
   The record is written by the database (coach_former); the notes are the coach's own and never left their
   account. */

/* the coach's own record of a client remembers which link it was, so a former client's notes can be found */
function fmrMark(linked) {
  let any = false;
  for (const l of linked) {
    const r = CO.clients['u:' + l.client_id];
    if (r && r.lk !== l.id) {
      r.lk = l.id;
      any = true;
    }
  }
  if (any) saveCO();
}
const fmrRec = f => Object.values(CO.clients || {}).find(r => r && r.lk === f.link_id) || null;
const fmrWhy = f =>
  f.why === 'coach' ? 'You ended it' : f.why === 'deleted' ? 'They deleted their Ember account' : 'They ended it';
const fmrDay = at =>
  at ? new Date(at).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmrList = () => CG.former || [];

/* ---------- ending it ---------- */
A.coEndAsk = () => {
  const c = getClient(CC);
  if (!c || !cgLinked(c)) return;
  const first = esc(c.name.split(' ')[0]),
    paying = PAY.reqs.some(r => r.link_id === c.link && r.coach_id === Store.uid && stillPaying(r));
  openSheet(
    `${sh('End coaching with ' + first + '?')}<div class="sheet-b" id="coEndBody"><p><b>What stops.</b> You no longer see anything ${first} shares, and can no longer message them or set anything for them. The habits, forms, meal plan and what you sent them leave their app.${paying ? ' What they pay you through Ember stops too: no more payments are taken.' : ''}</p><p><b>What ${first} keeps.</b> A programme, a rehab plan or targets they accepted stay in their app, with everything they logged. They are told on their Today that the coaching has ended.</p><p><b>What you keep.</b> ${first} moves to Former clients with the dates and your own notes, and no longer counts toward your plan.</p><p class="small muted">Anything paid for outside Ember is between you and ${first}. This cannot be undone: to coach them again, send a new invitation.</p>${trmWhyField(c)}</div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="coEndGo" data-id="${esc(c.id)}">End coaching</button></div>`,
  );
};
A.coEndGo = async ({ id }, el) => {
  const c = getClient(id);
  if (!c || !cgLinked(c)) return;
  if (el) el.disabled = true;
  try {
    const api = await cgApi();
    await api.end(c.link);
    payLinkEnded(c.link); // what was paid through Ember for that coaching stops with it
    await trmWhyKeep(c); // why they left, once, on their term (08vy-money.js)
    const r = CO.clients[c.id];
    if (r) {
      r.lk = c.link;
      saveCO();
    }
    closeAll();
    await cgLoad(true);
    render();
    toast(c.name.split(' ')[0] + ' is now under Former clients.');
  } catch (e) {
    if (el) el.disabled = false;
    toast(cgWhy(e));
  }
};

/* ---------- former clients ---------- */
function fmrRow(f) {
  const r = fmrRec(f),
    notes = ((r && r.notes) || []).slice(0, 3),
    from = fmrDay(f.started_at),
    to = fmrDay(f.ended_at);
  return `<div class="card stack fm-r" style="gap:6px" data-fm="${esc(f.id)}"><div class="between"><b>${esc(f.name || 'A client')}</b><button class="link" data-act="fmDrop" data-id="${esc(f.id)}" aria-label="Delete the record of ${esc(f.name || 'this client')}">Delete record</button></div><span class="small muted">${from && from !== to ? 'Coached from ' + esc(from) + ' to ' + esc(to) : 'Coaching ended ' + esc(to)} · ${fmrWhy(f)}</span>${notes.length ? `<div class="stack" style="gap:4px">${notes.map(n => `<span class="small" style="white-space:pre-wrap">${esc(n.t)} <span class="tiny muted">${esc(niceDate(n.d))}</span></span>`).join('')}</div>` : ''}</div>`;
}
const fmrBody = () => {
  const list = fmrList();
  return list.length
    ? `<p class="small muted">People whose coaching with you has ended. Ember keeps their name, the dates and your own notes, and nothing of theirs. To coach someone again, send them a new invitation.</p>${list.map(fmrRow).join('')}`
    : `<p class="empty">Nobody yet. When coaching ends, the person is listed here with the dates and your own notes.</p>`;
};
A.fmOpen = async () => {
  openSheet(`${sh('Former clients')}<div class="sheet-b" id="fmrBody">${fmrBody()}</div>`, true);
  try {
    CG.former = await (await cgApi()).former();
    const b = $('#fmrBody');
    if (b) b.innerHTML = fmrBody();
  } catch (e) {}
};
A.fmDrop = ({ id }) => {
  const f = fmrList().find(x => x.id === id);
  if (!f) return;
  openSheet(
    `${sh('Delete this record?')}<div class="sheet-b"><p>${esc(f.name || 'This client')} is removed from Former clients, with the dates and the notes you kept about them. This cannot be undone.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="fmDropGo" data-id="${esc(id)}">Delete record</button></div>`,
  );
};
A.fmDropGo = async ({ id }) => {
  const f = fmrList().find(x => x.id === id);
  if (!f) return;
  try {
    await (await cgApi()).formerDrop(id);
    const r = fmrRec(f);
    if (r) {
      delete CO.clients[r.id];
      saveCO();
    }
    CG.former = fmrList().filter(x => x.id !== id);
    closeSheet();
    const b = $('#fmrBody');
    if (b) b.innerHTML = fmrBody();
    toast('Record deleted');
  } catch (e) {
    toast(cgWhy(e));
  }
};
/* the way in, under the list of clients: shown once anyone is there */
const fmrLink = () =>
  coachingOn() && fmrList().length
    ? `<button class="link" data-act="fmOpen" id="fmrLink">Former clients (${fmrList().length})</button>`
    : '';

/* ---------- the bell ---------- */
/* a client who stopped sharing, and the people whose coaching ended without the coach ending it */
function fmrBellRows(cs) {
  const out = [];
  for (const l of CG.clients || [])
    if (l.client_id && l.status === 'paused' && l.paused_at) {
      const c = cs.find(x => x.id === 'u:' + l.client_id);
      if (c)
        out.push({
          key: 'left:' + l.id + ':' + l.paused_at,
          at: l.paused_at,
          hot: true,
          icon: 'lock',
          c,
          s: 'Stopped sharing with you',
          go: 'c',
        });
    }
  for (const f of fmrList())
    if (f.why !== 'coach')
      out.push({
        key: 'gone:' + f.link_id,
        at: f.ended_at,
        hot: true,
        icon: 'users',
        who: f.name || 'A client',
        s: f.why === 'deleted' ? 'Deleted their Ember account' : 'Ended their coaching with you',
        go: 'former',
      });
  return out;
}
