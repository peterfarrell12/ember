/* A client's referral link: "Share your coach" in Hub (Marketing B3; rules and words in refer.js, the database
   in supabase/migrations/20270215100000_marketing_refer.sql). With an account and a coach only, and only while
   FEATURES.referLink is on, which it is not: the owner decides whether clients are offered this, and how it
   is worded.

   The tile is drawn only once the server says there is something to share (the coach has a published page and
   is not the person themselves). Nothing is made until the client presses "Make my link"; the link carries a
   random token, never a name; they are told a count, never who; switching it off kills the link. No push, no
   reminder, nothing to Ember AI, no usage count. */
const RF = { r: undefined, at: 0, busy: false };
const rfOn = () =>
  !!FEATURES.referLink &&
  hasCoach() &&
  !cgOwn(CG.coach) &&
  CG.coach.status === 'active' &&
  !!(Store.durable && Store.uid);
async function rfLoad() {
  if (RF.busy) return;
  RF.busy = true;
  try {
    const api = await cgApi();
    RF.r = referState(await api.refMine());
  } catch (e) {
    RF.r = RF.r === undefined ? null : RF.r;
  }
  RF.at = Date.now();
  RF.busy = false;
  if (S.tab === 'hub') render();
  const b = $('#rfBody');
  if (b) b.innerHTML = rfBody();
}
/** the Hub tile: nothing until there is a page to share */
function hubRefer(tile) {
  if (!rfOn()) return [];
  if (RF.r === undefined || Date.now() - RF.at > 60000) setTimeout(rfLoad, 0);
  const r = RF.r;
  if (!r) return [];
  return [
    tile(
      'rfOpen',
      'id="hubRefer"',
      'users',
      REFER_WORDS.title,
      esc(r.on ? referCount(r.n) || REFER_WORDS.tileOn : REFER_WORDS.tileOff),
    ),
  ];
}
function rfBody() {
  const r = RF.r,
    who = esc(fvCoachFirst());
  if (!r) return `<p class="empty">There is nothing to share just now.</p>`;
  const link = referLink(r.slug, r.token),
    n = referCount(r.n);
  return `<p class="small">${esc(REFER_WORDS.about(fvCoachFirst()))}</p>
    ${r.line ? `<div class="banner" id="rfLine">${ic('chat')}<span><b>${who}:</b> ${esc(r.line)}</span></div>` : ''}
    ${
      r.on
        ? `<div class="card stack" id="rfLink"><span class="tiny muted">Your link</span><b class="small" style="overflow-wrap:anywhere">${esc(link.replace(/^https:\/\//, ''))}</b>
        <div class="row" style="gap:var(--s2);flex-wrap:wrap"><button class="btn" data-act="rfCopy" id="rfCopy">${ic('copy')} Copy</button>${navigator.share ? `<button class="btn ghost" data-act="rfShare" id="rfShare">${ic('out')} Share</button>` : ''}</div></div>
        ${n ? `<p class="small" id="rfCount"><b>${esc(n)}.</b></p>` : ''}`
        : `<button class="btn" data-act="rfMake" id="rfMake">${esc(REFER_WORDS.make)}</button>`
    }
    <p class="tiny muted">${esc(REFER_WORDS.told)} ${esc(REFER_WORDS.ember(fvCoachFirst()))}</p>
    ${r.on ? `<div class="stack" style="gap:var(--s1)"><button class="link" data-act="rfOff" id="rfOff" style="align-self:flex-start;min-height:44px">${esc(REFER_WORDS.off)}</button><span class="tiny muted">${esc(REFER_WORDS.offSay)}</span></div>` : ''}`;
}
A.rfOpen = () => {
  if (!rfOn()) return;
  openSheet(`${sh(REFER_WORDS.title)}<div class="sheet-b stack" id="rfBody">${rfBody()}</div>`);
  rfLoad();
};
A.rfMake = async () => {
  if (!rfOn()) return;
  try {
    const api = await cgApi();
    RF.r = referState(await api.refOn());
  } catch (e) {
    return toast('Your link could not be made just now. Check your connection and try again.');
  }
  if (S.tab === 'hub') render();
  const b = $('#rfBody');
  if (b) b.innerHTML = rfBody();
};
A.rfCopy = () => RF.r && RF.r.on && copyText(referLink(RF.r.slug, RF.r.token), 'Link copied.');
A.rfShare = async () => {
  if (!RF.r || !RF.r.on || !navigator.share) return;
  try {
    await navigator.share({ text: REFER_WORDS.shareText(fvCoachFirst()), url: referLink(RF.r.slug, RF.r.token) });
  } catch (e) {}
};
A.rfOff = async () => {
  if (!rfOn()) return;
  try {
    const api = await cgApi();
    await api.refOff();
  } catch (e) {
    return toast('That could not be done just now. Check your connection and try again.');
  }
  toast('Your link is switched off.');
  await rfLoad();
};
