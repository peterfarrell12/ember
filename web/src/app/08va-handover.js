/* The hand-over from a won sale, where a coach will meet it (the card itself, on Roadmap, is slxHandCard in
   08vz-salesclose.js). For a client's first fortnight the same hand-over leads the Check-in tab, the tab carries a
   dot until it has been read, and the coach's To do says "Joined from sales". What the lead answered to a
   qualifying question linked to a part of their profile (LEAD_LINKS in formlink.js) can be ticked into the
   coach's own record, as a consultation's answers are. The rules: never an amount, a sales note or a line of the
   timeline (sales_handover gives none); only the coach of the link is given it, never a Sales seat; nothing is
   copied by itself; nothing is sent to the client or to Ember AI. Kept in the coach's record: the day it was
   read (hoSeen) and that the answers were put aside (hoDone). With an account only. */
/* other areas add a line to the card: a function of the client that returns HTML, or '' (Money's term prompt) */
const HO_MORE = [];
const hoCan = c => guided() && coachingOn() && c && c.kind === 'live' && c.link && !c.self;
/* the hand-over of a client, asked for once: undefined while it is on its way, null when they were never a lead */
function hoOf(c, then) {
  if (!hoCan(c)) return null;
  if (!(c.link in SLX.ho)) {
    SLX.ho[c.link] = null;
    SLX.hoWait = SLX.hoWait || {};
    SLX.hoWait[c.link] = 1;
    cgApi()
      .then(api => api.salesHandover(c.link))
      .then(h => {
        SLX.ho[c.link] = h || null;
        delete SLX.hoWait[c.link];
        if (h && then) then();
      })
      .catch(() => {
        delete SLX.hoWait[c.link];
      });
    return undefined;
  }
  return SLX.hoWait && SLX.hoWait[c.link] ? undefined : SLX.ho[c.link];
}
const hoSays = h => !!h && !!(h.note || h.offer || slHandRows(h).length);
/* the linked answers not yet in the coach's record */
function hoTodo(c, h) {
  const r = coMeta(c.id);
  return !h || r.hoDone ? [] : linkChanges(handLinks(h), r).filter(x => !x.has);
}
/* not yet read: for the tab's dot and the To do row */
function hoUnread(c) {
  if (!hoCan(c) || !fdNew(c) || coMeta(c.id).hoSeen) return false;
  return hoSays(hoOf(c, () => CC === c.id && renderClient()));
}
let HO_SAVE = 0;
function hoMarkSeen(c) {
  if (coMeta(c.id).hoSeen) return;
  recOf(c.id).hoSeen = today();
  clearTimeout(HO_SAVE);
  HO_SAVE = setTimeout(saveCO, 400);
}
const hoCopyRow = (c, h) =>
  hoTodo(c, h).length
    ? `<div class="row ho-copy" style="gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="hoOpen" style="width:auto">Copy answers into their profile</button><button class="btn sm ghost" data-act="hoHide" style="width:auto">Not now</button></div>`
    : '';
/* first on the Check-in tab, for the first fortnight */
function hoFirst(c, D) {
  if (D.me || !hoCan(c) || !fdNew(c)) return '';
  const h = hoOf(c, () => CC === c.id && renderClient());
  if (!hoSays(h)) return '';
  hoMarkSeen(c);
  const rows = slHandRows(h),
    more = HO_MORE.map(fn => fn(c) || '').join('');
  return `<section class="card stack wide ho-first" id="hoFirst" data-tour="client.hand"><div class="between"><h2>Joined from sales</h2>${h.offer ? `<span class="pill">${esc(h.offer)}</span>` : ''}</div>
    ${h.note ? `<p class="small slx-note"><span class="tiny muted">Left for you when they said yes</span>${esc(h.note)}</p>` : ''}
    ${rows.length ? `<div class="fc-rows">${rows.map(r => `<div class="fc-row"><span class="tiny muted">${esc(r.q)}</span><b class="small">${esc(r.a)}</b></div>`).join('')}</div>` : ''}
    ${hoCopyRow(c, h)}${more}
    <p class="tiny muted">${h.note || rows.length ? `What ${esc(D.first)} said before joining. It` : `${esc(D.first)} came through Sales. Nothing was noted for you before they joined. This`} leads this page for their first fortnight and stays on Roadmap. Nothing of it is sent to ${esc(D.first)}.</p></section>`;
}
/* on Roadmap, under the card that was always there: the answers still to copy */
function hoRoadCopy(c, D) {
  if (D.me || !hoCan(c)) return '';
  const h = hoOf(c);
  return h && hoTodo(c, h).length
    ? `<section class="card stack" id="hoRoad"><p class="small">${esc(D.first)} answered ${hoTodo(c, h).length === 1 ? 'a question' : 'questions'} before joining that can fill in your record of them.</p>${hoCopyRow(c, h)}</section>`
    : '';
}
A.hoOpen = () => {
  const c = getClient(CC),
    h = c && hoOf(c);
  if (!h) return;
  const r = coMeta(c.id),
    all = linkChanges(handLinks(h), r),
    first = esc(c.name.split(' ')[0]);
  if (!all.length) return toast('None of their answers is linked to their profile.');
  openSheet(
    `${sh('From what ' + c.name.split(' ')[0] + ' told you')}<div class="sheet-b">
    <div class="stack" id="hoList" style="gap:8px">${all
      .map(
        (x, i) =>
          `<button class="chk fc-pick" id="hoP${i}" data-act="cgPageOpen" data-i="${i}" aria-pressed="${x.has ? 'false' : 'true'}" ${x.has ? 'disabled' : ''}><span class="tb"></span><span class="grow"><b>${esc(FORM_LINKS[x.f].l)}: ${esc(linkWords(x.f, x.v, today()))}</b><small class="muted">${x.has ? 'Already in your record' : esc(FORM_LINKS[x.f].to === 'goal' ? 'To goals' : 'To training profile' + (x.now != null ? ', in place of ' + linkWords(x.f, x.now) : ''))}</small></span></button>`,
      )
      .join('')}</div>
    <p class="tiny muted">What you copy stays with you, in your record of ${first}, and is never sent to them. Their consultation can change any of it later.</p></div>
    <div class="sheet-f"><button class="btn" data-act="hoCopy" ${all.some(x => !x.has) ? '' : 'disabled'}>Copy</button></div>`,
  );
};
A.hoCopy = () => {
  const c = getClient(CC),
    h = c && hoOf(c);
  if (!h) return;
  const r = recOf(c.id),
    all = linkChanges(handLinks(h), r),
    pick = all.filter((x, i) => $('#hoP' + i) && $('#hoP' + i).getAttribute('aria-pressed') === 'true' && !x.has);
  if (!pick.length) return toast('Tick what to copy first.');
  for (const x of pick) {
    if (FORM_LINKS[x.f].to === 'goal')
      r.goals = (r.goals || []).concat([{ id: newId(), t: x.v, by: '', at: today(), src: 'sales' }]).slice(-8);
    else r.tp = { ...(r.tp || {}), [x.f]: x.v };
  }
  saveCO();
  closeSheet();
  renderClient();
  toast(
    pick.length === 1 ? 'Copied. It stays with you.' : pick.length + ' answers copied. They stay with you.',
    'good',
  );
};
A.hoHide = () => {
  const c = getClient(CC);
  if (!c) return;
  recOf(c.id).hoDone = today();
  saveCO();
  renderClient();
  toast('Put aside. The answers are still on Roadmap, under From sales.');
};
/* the coach's To do: someone new who came through Sales, until their page has been opened */
function hoQueueRows() {
  if (!guided() || !coachingOn()) return [];
  const out = [];
  for (const c of clientList()) {
    if (!hoCan(c) || !fdNew(c) || coMeta(c.id).hoSeen) continue;
    const h = hoOf(c, () => !CC && render());
    if (!hoSays(h)) continue;
    out.push({
      id: 'hand:' + c.id,
      pri: 47,
      c,
      name: c.name,
      tone: 'gold',
      what: 'Joined from sales',
      why: h.note
        ? 'A note was left for you'
        : h.offer
          ? String(h.offer).slice(0, 90)
          : 'Their answers are on their page',
      go: 'Open',
      act: `data-act="coClientAt" data-id="${c.id}" data-t="over"`,
    });
  }
  return out;
}
