/* ================= the phone calendar's shared parts =================
   A person's own calendar (07d-calendar.js) and a coach's calendar of one client on a phone (08vj-calendar.js)
   are one shape: a strip of the week to swipe, the chosen day in full under it, and the month one pull away.
   This file draws what the two share: the header, the strip and the month, a day's three marks, the key, and
   the one set of touch listeners that turn a swipe into a step. The rules are in calview.js.

   Each calendar hands in the days to draw and, for a day, its mark:
     { st, n, done, more, food, cls, say }
   st, n, done and more come from dayMark; food is '' or the class of the bar under the date; cls is anything else
   the day's tile carries (a period day, an expected one); say is the day read aloud. */

/* the ring round a date: an outline for something planned, an arc for part done, filled when all is done,
   broken and red when something was missed */
function csRing(m) {
  if (!m.st) return '';
  const C = 94.25, // the ring's length at radius 15
    arc = m.st === 'part' ? Math.max(0.12, m.done / m.n) * C : 0;
  return `<svg class="cs-r ${m.st}" viewBox="0 0 36 36" aria-hidden="true"><circle class="t" cx="18" cy="18" r="15"/>${arc ? `<circle class="a" cx="18" cy="18" r="15" stroke-dasharray="${arc.toFixed(1)} ${C}" transform="rotate(-90 18 18)"/>` : ''}</svg>`;
}
const CS_SAY = {
  plan: 'planned',
  part: 'partly done',
  done: 'done',
  miss: 'something missed',
};
/* one day's tile, in the strip or the month */
function csTile(k, o) {
  const m = o.mark(k),
    tk = today(),
    can = o.can ? o.can.has(k) : null,
    count = m.n + m.more;
  return `<button class="cs-d ${k === tk ? 'now' : ''} ${k === o.sel ? 'sel' : ''} ${o.month && k.slice(0, 7) !== o.month ? 'out' : ''} ${m.st ? 'r-' + m.st : ''} ${can === true ? 'can' : can === false ? 'cant' : ''} ${m.cls || ''}" data-act="${o.act}" data-date="${k}" data-d="${k}"${o.drop ? ` data-drop="${k}"` : ''} aria-pressed="${k === o.sel}" aria-label="${esc(longDate(k) + (m.st ? ', ' + CS_SAY[m.st] : '') + (m.say ? ': ' + m.say : ''))}">${o.month ? '' : `<small>${WD[wdOf(k)]}</small>`}<span class="cs-n">${csRing(m)}<b class="tn">${pdate(k).getDate()}</b>${count > 1 && !o.month ? `<em class="tn">${count > 9 ? '9+' : count}</em>` : ''}</span><u class="cs-f ${m.food || ''}"></u>${o.names ? csNames(o.names(k)) : ''}</button>`;
}
/* on a computer's month, what is on a day written by name under the date: three at most, then how many more */
function csNames(list) {
  if (!list || !list.length) return '';
  const shown = list.length > 3 ? list.slice(0, 2) : list;
  return `<span class="cs-ns">${shown
    .map(
      x =>
        `<span class="cs-nm ${x.cls || ''}${x.done ? ' done' : x.missed ? ' miss' : ''}"><i></i><span class="ell">${esc(x.t)}</span></span>`,
    )
    .join(
      '',
    )}${list.length > shown.length ? `<span class="cs-nm more">${list.length - shown.length} more</span>` : ''}</span>`;
}
/**
 * The strip of one week, or the whole month when it is open.
 * o: { sel, open, month ('YYYY-MM', when open), mark, act, can (the days something can move to, or null),
 *      swipe (the name its swipes are handed to), dir (which way it last stepped, for the slide), drop }
 */
function csDays(o) {
  const keys = o.open ? monthKeys(o.month) : weekKeys(o.sel),
    tiles = keys.map(k => csTile(k, { ...o, month: o.open ? o.month : '', names: o.open ? o.names : null })).join('');
  return `<div class="cs ${o.open ? 'open' : ''} ${o.open && o.names ? 'named' : ''} ${o.can ? 'moving' : ''} ${o.dir ? (o.dir > 0 ? 'in-r' : 'in-l') : ''}" data-swipe="${o.swipe}">${o.open ? `<div class="calhd">${WD.map(w => `<span>${w}</span>`).join('')}</div>` : ''}<div class="cs-g">${tiles}</div><button class="cs-grip" data-act="${o.tog}" aria-label="${o.open ? 'Show one week' : 'Show the whole month'}" aria-expanded="${!!o.open}"><i></i></button></div>`;
}
/* the line above it: the month, which opens and folds the month, with Today and the two arrows */
function csHead(o) {
  return `<div class="cs-h"><button class="cs-t" data-act="${o.tog}" aria-expanded="${!!o.open}"><span>${esc(o.title)}</span>${ic('chev-d')}</button><div class="row" style="gap:6px">${o.away ? `<button class="btn sm ghost" data-act="${o.today}">Today</button>` : ''}<button class="icon-btn solid" data-act="${o.nav}" data-n="-1" aria-label="${o.open ? 'The month before' : 'The week before'}">${ic('chev-l')}</button><button class="icon-btn solid" data-act="${o.nav}" data-n="1" aria-label="${o.open ? 'The month after' : 'The week after'}">${ic('chev-r')}</button></div></div>`;
}
/* while something is being moved: what it is, and the way out */
const csMoving = (text, cancel) =>
  `<div class="cs-mv" role="status"><span class="grow">${esc(text)}</span><button class="btn sm ghost" data-act="${cancel}">Cancel</button></div>`;
/* what the marks mean, folded to a line */
function csKey(o = {}) {
  const tile = (st, extra = '') =>
    `<span class="cs-n">${csRing({ st, n: 2, done: 1 })}<b class="tn">${extra}</b></span>`;
  return `<details class="cs-key"><summary>What the marks mean</summary><div class="cs-kl">
    <span>${tile('plan')}Something is planned</span>
    <span>${tile('part')}Part of it is done</span>
    <span>${tile('done')}${esc(o.done || 'All of it is done')}</span>
    <span>${tile('miss')}${esc(o.miss || 'Something was missed')}</span>
    <span><span class="cs-n"><u class="cs-f ${o.food || 'lg'}"></u></span>Food was logged</span>
    <span><span class="cs-n"><em class="tn">3</em></span>In the week, how many things are on the day</span>${o.more || ''}</div>${o.note ? `<p class="tiny muted">${o.note}</p>` : ''}</details>`;
}
/* one of the day's figures, to tap where it leads somewhere */
const csFig = (icon, text, act = '') =>
  act ? `<button class="cs-fig" ${act}>${icon}${text}</button>` : `<span class="cs-fig">${icon}${text}</span>`;

/* ---------- swipes ----------
   One set of listeners for both calendars. Anything marked data-swipe="name" hands a swipe to CS_SWIPE[name]:
   across is a step (x: 1 the next, -1 the one before), and down or up (y) opens or folds, where the handler
   listens for it. A swipe that began on something to type into is left alone. */
const CS_SWIPE = {};
let csAt = null;
document.addEventListener(
  'touchstart',
  e => {
    const t = e.target instanceof Element ? e.target : null,
      el = t && t.closest('[data-swipe]');
    csAt =
      el && e.touches.length === 1 && !t.closest('input, textarea, select')
        ? { el, x: e.touches[0].clientX, y: e.touches[0].clientY }
        : null;
  },
  { passive: true },
);
document.addEventListener(
  'touchend',
  e => {
    const at = csAt,
      p = e.changedTouches[0];
    csAt = null;
    if (!at || !p || !document.contains(at.el)) return;
    const s = swipeOf(p.clientX - at.x, p.clientY - at.y),
      fn = CS_SWIPE[/** @type {HTMLElement} */ (at.el).dataset.swipe];
    if (fn && (s.x || s.y)) fn(s);
  },
  { passive: true },
);
document.addEventListener('touchcancel', () => (csAt = null), { passive: true });
