/* A check-in excused (Clients, B2): the coach says a client need not check in this week (away, ill, a week off
   agreed). The week is kept in the coach's own record with the reason (rec.exc = [{ p, why, at }]), and only the
   week travels with the check-in to the client's app and the server's round (excWeeks in ckqueue.js), which then
   asks nothing and reminds nobody that week. ckStatus reads "Excused", and an excused week is never late, never a
   missed check-in for the one attention rule and never in Command's numbers. Only the coach excuses; the reason is
   never sent to the client or to Ember AI. A sample client's excuse stays on this device. */
const EXC_WHY_MAX = 80;
/* a client with a weekly check-in set, whose week can be excused: a live one with an account, or a sample */
const ckExcCan = c => {
  if (!c || !guided() || (c.kind !== 'live' && c.kind !== 'sample') || (c.kind === 'live' && (!c.link || c.paused)))
    return false;
  const s = ckStatus(c);
  return !!s && s.k !== 'off' && s.k !== 'none' && s.k !== 'wait';
};
/* is this week excused for a client */
const ckExcused = c => !!c && excLast(coMeta(c.id).exc, ckWeek()) === ckWeek();
/* write the weeks to the client's check-in, as ckSetFor sends it, and keep it in the coach's record */
async function ckExcSend(c) {
  const rec = recOf(c.id),
    r = rec.ck;
  if (c.kind !== 'live' || !r || !r.qs || !r.qs.length) return true;
  const send = {};
  for (const k of ['tm', 'auto', 'late']) if (r[k] != null) send[k] = r[k];
  return ckSetFor(c, 'checkin', { title: r.title, qs: r.qs }, r.fid || '', ckSchedOf(r), send);
}
function ckExcuseSheet(c) {
  openSheet(
    `${sh('Excuse ' + c.name.split(' ')[0] + "'s check-in")}<div class="sheet-b">
      <p class="small">They will not be asked for a check-in this week, and no reminder goes. Next time it falls due they are asked as usual.</p>
      <label class="small muted" for="excWhy">Why, for you (optional)</label>
      <input id="excWhy" maxlength="${EXC_WHY_MAX}" placeholder="Away this week" autocomplete="off">
      <p class="tiny muted">Only you see the reason. ${esc(c.name.split(' ')[0])} is not told why.</p>
    </div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="ckExcuseGo" data-id="${c.id}">Excuse this week</button></div>`,
  );
}
A.ckExcuse = ({ id }) => {
  const c = clientList().find(x => x.id === id);
  if (c) ckExcuseSheet(c);
};
async function ckExcSet(c, on, why) {
  const rec = recOf(c.id),
    wk = ckWeek(),
    before = (rec.exc || []).slice();
  rec.exc = (rec.exc || []).filter(x => x && x.p !== wk);
  if (on) rec.exc.push({ p: wk, why: String(why || '').slice(0, EXC_WHY_MAX), at: Date.now() });
  rec.exc = rec.exc.filter(x => excWeeks([x]).length).slice(-EXC_KEEP);
  if (!(await ckExcSend(c))) {
    rec.exc = before;
    return false;
  }
  saveCO();
  return true;
}
A.ckExcuseGo = async ({ id }) => {
  const c = clientList().find(x => x.id === id);
  if (!c) return;
  const why = (($('#excWhy') || {}).value || '').trim();
  if (!(await ckExcSet(c, true, why))) return;
  closeSheet();
  ckExcRedraw();
  toast(c.name.split(' ')[0] + "'s check-in is excused this week.", '', {
    act: 'ckExcuseUndo',
    label: 'Undo',
    data: { id },
  });
};
A.ckExcuseUndo = async ({ id }) => {
  const c = clientList().find(x => x.id === id);
  if (!c || !(await ckExcSet(c, false))) return;
  ckExcRedraw();
};
function ckExcRedraw() {
  if (typeof renderClient === 'function' && $('#ccBody')) renderClient();
  if (typeof render === 'function') render();
}
