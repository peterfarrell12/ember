/* ================= supplements from a coach: the client's side =================
   Cillian's feedback, 8 December 2026 (P8; Peter approved the build). The coach sends stacks (08vn-nutriflow.js)
   through the "supps" part they always used; the rules for reading it are in nutriflow.js (stacksOf), so a list a
   coach typed before stacks reads as one stack. Here: the Supplements page (A.suppPage), from Nutrition's
   kitchen and the Coach space, with each stack and its doses, and a supplement's own page (A.suppItem): its
   tags, the dose, when to take it, the brand, the coach's buy link and discount code (copied with one tap) and
   the coach's note. The ticks are the ones To do today always had (d.sp), so nothing new is stored or sent.
   A link opens the shop's own page: Ember sells nothing here, shows no price and takes no share. */
const SUPP_GUIDE =
  'General guidance from your coach, not medical advice. Check with a doctor or pharmacist first if you take medication, are pregnant or have a condition.';
const suppStacks = () => (coached() ? stacksOf((P.co || {}).supps) : []);
/* every supplement with the time it is taken: its own, else its stack's */
const suppFlat = () => suppStacks().flatMap(s => s.items.map(it => ({ ...it, when: it.when || s.when || '' })));
const suppCoach = () => esc((CG.coach && CG.coach.coach_name) || 'your coach');
function suppListHtml(sp, opts = {}) {
  const stacks = suppStacks();
  return stacks
    .map(
      s =>
        `<div class="grp sp-g">${esc(s.n)}${s.when ? `<small class="muted"> · ${esc(s.when)}</small>` : ''}</div><section class="card sp-card">${s.items
          .map(
            it =>
              `<div class="sp-row"><button class="chk" data-act="suppTick" data-id="${esc(it.id)}" aria-pressed="${sp[it.id] ? 'true' : 'false'}" aria-label="${esc(it.n)}, taken today"><span class="tb"></span></button><button class="sp-open" data-act="suppItem" data-id="${esc(it.id)}"><span class="grow" style="min-width:0"><b class="ell" style="display:block">${esc(it.n)}</b><small class="muted">${esc([it.amt, it.when].filter(Boolean).join(' · ') || (opts.coach ? '' : 'Tap for the details'))}</small></span>${it.code ? '<span class="pill">Code</span>' : ''}${ic('chev-r')}</button></div>`,
          )
          .join('')}</section>`,
    )
    .join('');
}
A.suppPage = () => {
  if (!suppStacks().length) return toast('Your coach has not set any supplements.');
  openSheet(`${sh('Supplements')}<div class="sheet-b" id="suppBody"></div>`, true);
  suppDraw();
};
function suppDraw() {
  const b = $('#suppBody');
  if (!b) return;
  const sp = (S.date === today() ? day() : S.days[today()] || {}).sp || {};
  b.innerHTML = `<p class="small muted">From ${suppCoach()}. Tick each one when you take it today; they are on To do today too. Tap one for the dose, the brand, a link and any code.</p>${suppListHtml(sp)}<p class="tiny muted">${SUPP_GUIDE}</p>`;
}
const suppOf = id => suppFlat().find(x => x.id === id);
A.suppItem = ({ id }) => {
  const it = suppOf(id);
  if (!it) return;
  const host = it.url
      ? (() => {
          try {
            return new URL(it.url).hostname.replace(/^www\./, '');
          } catch (e) {
            return '';
          }
        })()
      : '',
    row = (l, v) => (v ? `<div class="sp-kv"><span class="muted">${l}</span><b>${esc(v)}</b></div>` : '');
  openSheet(
    `${sh(it.n)}<div class="sheet-b sp-item" id="spItem">
      ${it.tags && it.tags.length ? `<div class="row" style="gap:6px;flex-wrap:wrap">${it.tags.map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>` : ''}
      <section class="card stack" style="gap:2px">${row('Dose', it.amt || 'Not set')}${row('When', it.when)}${row('Brand', it.brand)}</section>
      ${it.code ? `<section class="card stack sp-code" id="spCode"><span class="tiny muted">Discount code from ${suppCoach()}</span><div class="between"><b class="tn">${esc(it.code)}</b><button class="btn sm ghost" data-act="suppCode" data-id="${esc(it.id)}" style="width:auto">${ic('copy')} Copy</button></div></section>` : ''}
      ${it.url ? `<a class="btn ghost" id="spBuy" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${ic('link')} Open ${esc(host || 'the shop')}</a><p class="tiny muted">The link your coach added. It opens the shop's own page; Ember sells nothing here.</p>` : ''}
      ${it.note ? `<section class="card stack" style="gap:4px"><span class="tiny muted">From ${suppCoach()}</span><p class="small">${esc(it.note)}</p></section>` : ''}
      <p class="tiny muted">${SUPP_GUIDE}</p></div>`,
  );
};
A.suppCode = ({ id }) => {
  const it = suppOf(id);
  if (it && it.code) copyText(it.code, 'Code copied.');
};
