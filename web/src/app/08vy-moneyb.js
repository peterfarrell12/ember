/* Money, wave B (Doctor Strange's feature set, 16 December 2026).
   B1, the client's side: "Your coaching". A coach switches it on for one client at a time from the term card in
   Billing (off until they do, decision 5); the client then has a Your coaching row in Your plan (Hub and the Coach
   space) with when they started and when it runs to. It travels as the part `term` of coach_assign, cut on the
   coach's side by termForClient (terms.js) to dates and, only if the coach also ticks it, the fee. Never what was
   paid, what is owed, a note or why anyone left. Inside the phone apps the client sees dates only. An older app
   ignores the part. A sample client's switch stays on this device. */

/* ---------- the coach's side ---------- */
const trmShowOf = c => (CO.clients[c.id] && CO.clients[c.id].trmShow) || null;
/** the switch on the term card, for a client with their own account or a sample */
function trmShowHtml(c) {
  if (!c || !(cgLinked(c) || c.kind === 'sample')) return '';
  const s = trmShowOf(c) || {},
    first = esc(c.name.split(' ')[0]),
    on = !!s.on;
  return `<div class="trm-show" id="trmShow"><div class="between"><span class="small"><b>Show ${first} in their app</b><span class="tiny muted" style="display:block">${on ? 'They see when they started and when it runs to' + (s.fee ? ', and the fee' : '') + '. Never what is owed or paid.' : 'Off. They see nothing of their term until you switch it on.'}</span></span>${stSwitch('trmShow', on, 'Show ' + c.name.split(' ')[0] + ' their term', `data-c="${esc(c.id)}" data-k="on"`)}</div>${on && trmCash() ? `<div class="between"><span class="small">Include the fee <span class="tiny muted">(only on the web)</span></span>${stSwitch('trmShow', !!s.fee, 'Include the fee', `data-c="${esc(c.id)}" data-k="fee"`)}</div>` : ''}${c.kind === 'sample' ? '<p class="tiny muted">A sample client: kept on this device, sent to nobody.</p>' : ''}</div>`;
}
A.trmShow = async ({ c: id, k }) => {
  const c = getClient(id);
  if (!c) return;
  const r = recOf(c.id),
    s = { ...(r.trmShow || {}) };
  s[k] = s[k] ? 0 : 1;
  if (!s.on) s.fee = 0;
  r.trmShow = s;
  saveCO();
  if (c.kind === 'live') await trmShareOne(c, true);
  trmRedraw();
  if (k === 'on') toast(s.on ? 'They now see their term in their app' : 'Their term is no longer shown to them');
};
/* send the part when what the client would see has changed since it was last sent */
async function trmShareOne(c, loud) {
  if (!c || c.kind !== 'live' || !c.uid || !TRN.at) return;
  const r = recOf(c.id),
    s = r.trmShow;
  if (!s) return; // never switched: nothing is sent, as an older app would have it
  const part = termForClient(termOf(c), s),
    key = JSON.stringify(part);
  if (r.trmSent === key) return;
  const ok = loud ? await pushAssign(c.uid, 'term', part) : await cgAssignQuiet(c.uid, 'term', part);
  if (ok) {
    r.trmSent = key;
    saveCO();
  }
}
/* after the terms are read: anything shown to a client follows a change of dates or fee */
let trmShareBusy = false;
async function trmShareAll() {
  if (trmShareBusy || !coachingOn()) return;
  trmShareBusy = true;
  try {
    for (const c of clientList()) if (c.kind === 'live' && trmShowOf(c)) await trmShareOne(c, false);
  } finally {
    trmShareBusy = false;
  }
}
/* cgAssign without a toast when it fails: tried again at the next read */
async function cgAssignQuiet(uid, part, val) {
  const l = CG.clients.find(x => x.client_id === uid && x.status !== 'invited');
  if (!l) return false;
  try {
    await (await cgApi()).assign(l.id, part, val);
    return true;
  } catch (e) {
    return false;
  }
}

/* ---------- the client's side ---------- */
const myTerm = () => (P.co && P.co.term) || null;
/** a row of Your plan, or '' when the coach has not switched it on or there is no term */
function myTermRow(row) {
  const lines = termLines(myTerm(), today(), trmCash(), trmFmt);
  if (!lines.length) return '';
  const end = lines.find(l => l.k === 'Ends' || l.k === 'Ended' || l.k === 'Runs');
  return row(
    'Your coaching',
    `<b>Since ${esc(lines[0].v)}</b>${end ? ' · ' + esc(end.k === 'Runs' ? 'rolling' : end.k.toLowerCase() + ' ' + end.v) : ''}`,
    'data-act="myTerm" id="myTermRow"',
  );
}
A.myTerm = () => {
  const lines = termLines(myTerm(), today(), trmCash(), trmFmt),
    who = esc(CG.coach.coach_name || 'your coach');
  if (!lines.length) return;
  openSheet(
    `${sh('Your coaching')}<div class="sheet-b stack" id="myTermB"><div class="trm-g">${lines.map(l => `<div class="trm-r"><span class="muted">${esc(l.k)}</span><b>${esc(l.v)}</b></div>`).join('')}</div><p class="small muted">As ${who} set it. Anything about paying is between you and ${who}${trmCash() ? '' : '; amounts are not shown in the app'}.</p><button class="btn ghost" data-act="chat">Message ${who}</button></div>`,
  );
};
