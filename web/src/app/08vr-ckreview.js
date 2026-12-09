/* ================= the Check-ins page as a queue =================
   Peter's walkthrough of 7 December 2026 and Plan 5 of "Coach walkthrough, 7 Dec: the plans". With an account
   only: the device-only tests keep the older page (coInboxDesk). To answer, Late, Due this week and Answered,
   filtered by form and by the coach's tags. A check-in opens on its client's page, in the Check-in tab
   (08vw-review.js), which took the place of the page by area on 8 December 2026. */

/* ---------- the Check-ins page: a queue ---------- */
const CKQ = { f: 'wait', form: '', tag: '' };
const CKQ_TABS = [
  ['wait', 'To answer'],
  ['late', 'Late'],
  ['due', 'Due this week'],
  ['done', 'Answered'],
];
function ckqRows() {
  const ago = ts => {
      const h = (Date.now() - Date.parse(ts)) / 36e5;
      return h < 1
        ? 'under an hour'
        : h < 36
          ? Math.round(h) + ' hour' + (Math.round(h) === 1 ? '' : 's')
          : Math.round(h / 24) + ' days';
    },
    inbox = ckInbox(),
    clients = clientList().filter(c => c.kind !== 'me' && !coArchived(c)),
    st = new Map(clients.map(c => [c.id, ckStatus(c)]));
  const wait = rvQueue().map(k => ({ k, c: ckClient(k.link_id), sub: 'Waiting ' + ago(k.created_at) })),
    late = clients
      .filter(c => (st.get(c.id) || {}).k === 'late')
      .map(c => ({ k: null, c, sub: (st.get(c.id) || {}).sub || '' })),
    due = clients
      .filter(c => ['due', 'sent'].includes((st.get(c.id) || {}).k))
      .map(c => ({ k: null, c, sub: (st.get(c.id) || {}).sub || (st.get(c.id) || {}).label })),
    done = inbox
      .filter(
        k => k.feedback && k.feedback_at && ckClient(k.link_id) && Date.now() - Date.parse(k.feedback_at) < 28 * 864e5,
      )
      .sort((a, b) => (a.feedback_at < b.feedback_at ? 1 : -1))
      .slice(0, 40)
      .map(k => ({ k, c: ckClient(k.link_id), sub: 'You replied ' + inDate(dkey(new Date(k.feedback_at))) }));
  return { wait, late, due, done };
}
function coInboxQueue() {
  const all = ckqRows(),
    tags = [...new Set(clientList().flatMap(c => (c.kind === 'me' ? [] : coTagsOf(c))))].sort(),
    kinds = [...new Set(ckInbox().map(k => k.kind))].filter(x => x !== 'self' && x !== 'agree'),
    keep = r => (!CKQ.tag || coTagsOf(r.c).includes(CKQ.tag)) && (!CKQ.form || (r.k && r.k.kind === CKQ.form)),
    rows = (all[CKQ.f] || []).filter(keep),
    rh = ckReplyHours(ckInbox().filter(k => k.feedback_at && !ckSample(k))),
    first = all.wait.filter(keep)[0];
  if (CKQ.tag && !tags.includes(CKQ.tag)) CKQ.tag = '';
  const kindName = kd =>
    kd === 'checkin'
      ? 'Weekly check-in'
      : ckLabel({ kind: kd, created_at: new Date().toISOString() }).replace(/,.*/, '');
  return `${cdHead(
    'Check-ins',
    all.wait.length
      ? `${all.wait.length} to answer${rh != null ? ' · you usually reply ' + (ckHoursWords(rh) === 'within the hour' ? 'within the hour' : 'in ' + ckHoursWords(rh)) : ''}`
      : 'Nothing waiting for an answer',
    first
      ? `<button class="btn ember" data-act="cgInboxOpen" data-link="${esc(first.k.link_id)}" data-id="${esc(first.k.id)}">Review the oldest first</button>`
      : '',
  )}
  <div class="ckq" data-tour="ck.page">
  <div class="ckq-bar"><div class="seg" role="tablist">${CKQ_TABS.map(([k, l]) => `<button role="tab" data-act="ckqTab" data-k="${k}" aria-pressed="${CKQ.f === k}">${l} <span class="tn">${all[k].length}</span></button>`).join('')}</div>
  ${
    kinds.length > 1 && (CKQ.f === 'wait' || CKQ.f === 'done')
      ? `<label class="ckq-sel"><span class="sr">Form</span><select class="inp" data-on="ckqForm"><option value="">Every form</option>${kinds.map(kd => `<option value="${esc(kd)}" ${CKQ.form === kd ? 'selected' : ''}>${esc(kindName(kd))}</option>`).join('')}</select></label>`
      : ''
  }
  ${tags.length ? `<div class="chips">${tags.map(t => `<button class="chip-b" data-act="ckqTag" data-t="${esc(t)}" aria-pressed="${CKQ.tag === t}">${esc(t)}</button>`).join('')}</div>` : ''}</div>
  <section class="card ckq-list">${
    rows.length
      ? rows
          .map(
            r =>
              `<button class="entry" data-act="${r.k ? 'cgInboxOpen' : 'coClient'}" ${r.k ? `data-link="${esc(r.k.link_id)}" data-id="${esc(r.k.id)}"` : `data-id="${esc(r.c.id)}"`}><span class="n">${esc(r.c.name)}${r.c.kind === 'sample' ? ' <span class="pill">Sample</span>' : ''}${tagPills(r.c)}</span><span class="k">${r.k ? '' : ckPill(r.c)}${r.k && CKQ.f === 'wait' ? '<span class="pill gold">To answer</span>' : ''}</span><span class="s">${r.k ? esc(ckLabel(r.k)) + ' · ' : ''}${esc(r.sub)}</span></button>`,
          )
          .join('')
      : `<p class="empty">${CKQ.f === 'wait' ? 'Nothing waiting for an answer.' : CKQ.f === 'late' ? 'Nobody is late.' : CKQ.f === 'due' ? 'Nothing due this week.' : 'No replies in the last four weeks.'}${CKQ.tag || CKQ.form ? ' <button class="link" data-act="ckqClear">Show everyone</button>' : ''}</p>`
  }</section>
  <p class="tiny muted">Each client's form, its day and time are under Forms. ${CKQ.f === 'wait' ? 'Finishing one opens the next.' : ''} <button class="link" data-act="cfForms">Your forms</button></p>
  </div>`;
}
A.ckqTab = ({ k }) => {
  CKQ.f = k;
  render();
};
A.ckqTag = ({ t }) => {
  CKQ.tag = CKQ.tag === t ? '' : t;
  render();
};
I.ckqForm = el => {
  CKQ.form = el.value;
  render();
};
A.ckqClear = () => {
  CKQ.tag = CKQ.form = '';
  render();
};
