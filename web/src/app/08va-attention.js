/* One rule for who needs the coach (attention.js), read by every screen that judges a client: the states on
   the desk, the board's suggested light, the Clients table, the To do row and the line on a client's page.
   The thresholds are the coach's own, in their record (CO.attn), changed under Settings, Clients and data.
   Other areas add reasons by pushing a function onto ATTN_MORE: fn(c) returns [{ k, words, level }], flags
   with no amount (Money: pay_missed, term_ends). Nothing here is stored about a client, sent to a client, or
   asked of Ember AI, and a cycle is never a reason. */
const ATTN_MORE = [];
const attnCfg = () => attnSet(typeof CO === 'object' && CO ? CO.attn : null);
/* where this period's check-in stands, and how many whole check-ins have gone by */
function attnCk(c) {
  if (typeof ckStatus !== 'function' || c.kind === 'me') return null;
  const ck = ckStatus(c);
  if (!ck) return null;
  const sample = c.kind === 'sample',
    form = sample ? { qs: SAMPLE_CK_QS, every: 1, wd: 6 } : coMeta(c.id).ck,
    set = !!(form && form.qs && form.qs.length),
    last = (
      sample
        ? sampleCheckins(c)
        : (CG.inbox2 || []).concat((CG.ck || {})[c.link] || []).filter(k => k.link_id === c.link || !k.link_id)
    )
      .filter(k => k.kind === 'checkin')
      .sort((a, b) => (a.week < b.week ? 1 : -1))[0],
    every = (form && form.every) || 1,
    xl = excLast(coMeta(c.id).exc, ckWeek()),
    // a week the coach excused counts as one that came in (B2), so it is never a missed check-in
    since = weeksSince(xl && !(last && last.week >= xl) ? xl : last && last.week),
    stand = ckStand({ set, k: ck.k, since, every });
  return { ck, form, set, stand, missed: stand === 'missed' ? Math.max(1, Math.floor((since - 1) / every)) : 0 };
}
/* the day a client started with the coach, YYYY-MM-DD or '' */
function attnSince(c) {
  const l = c.link ? (CG.clients || []).find(x => x.id === c.link) : null;
  return l && l.accepted_at ? dkey(new Date(l.accepted_at)) : coMeta(c.id).since || '';
}
function attnOf(c) {
  if (!c || c.kind === 'me') return { level: 'ok', why: [] };
  // on a break the coach set, nothing about them is a reason (08va-break.js)
  if (brkOnFor(c)) return { level: 'ok', why: [] };
  const st = c.st || {},
    live = c.kind === 'live' && c.link && !c.paused && coachingOn(),
    e = live ? engOf(c) : null,
    ckx = attnCk(c),
    since = attnSince(c),
    more = [];
  if (typeof fdStalledFor === 'function') {
    const s = fdStalledFor(c);
    if (s) more.push({ k: 'stalled', words: s.words, n: s.n, level: 'watch' });
  }
  for (const fn of ATTN_MORE)
    try {
      for (const r of fn(c) || []) more.push(r);
    } catch (err) {}
  // the weakest part of what was asked over four weeks, when the whole is slipping
  const weak =
    e && (e.state === 'Slipping' || e.state === 'Behind')
      ? e.parts.slice().sort((a, b) => a.done / a.of - b.done / b.of)[0]
      : null;
  return attentionOf(
    {
      paused: !!c.paused,
      self: !!c.self,
      st,
      idle: daysAgo(st.upd),
      lastSess: daysAgo(st.lastSess),
      days: since ? daysAgo(since) : null,
      ck: ckx ? { stand: ckx.stand, missed: ckx.missed } : null,
      kept: weak ? { label: weak.label, done: weak.done, of: weak.of } : null,
      more,
      // a linked client past their second day whose app has sent nothing any rule can read
      tells: !(
        live &&
        daysAgo(st.upd) == null &&
        !(ckx && ckx.set) &&
        !(st.plan7 > 0) &&
        st.logged7 == null &&
        since &&
        since <= addDays(today(), -2)
      ),
    },
    attnCfg(),
  );
}
const attnStateOf = c =>
  attnState(attnOf(c), { paused: !!c.paused || brkOnFor(c), since: attnSince(c), today: today() });
/* the reasons in words, for a title or a line under a name */
const attnWhyWords = a => (a.level === 'unknown' ? [ATTN_NAME.unknown] : a.why.map(r => r.words));
/* "Why" as a small list, for a card or a page */
function attnWhyHtml(a, max) {
  const w = attnWhyWords(a);
  if (!w.length) return '';
  const cut = max && w.length > max ? w.slice(0, max).concat('and ' + (w.length - max) + ' more') : w;
  return `<span class="at-why" data-attn="${a.level}">${cut.map(x => `<span>${esc(x)}</span>`).join('')}</span>`;
}

/* ---------- the three thresholds, under Settings, Clients and data ---------- */
function attnSetHtml() {
  const s = attnCfg(),
    unit = { quiet: 'days', missed: 'check-ins', sess: '%' },
    row = k => {
      const [lo, hi, step] = ATTN_RANGE[k];
      return `<div class="at-set"><div class="grow"><b class="small">${ATTN_WORDS[k][0]}</b><span class="tiny muted" style="display:block">${ATTN_WORDS[k][1]}</span></div><div class="stepper at-step" data-k="${k}"><button data-act="attnStep" data-k="${k}" data-d="${-step}" aria-label="Fewer"${s[k] <= lo ? ' disabled' : ''}>−</button><span class="tn" id="attn-${k}">${s[k]}${k === 'sess' ? '%' : ''}</span><button data-act="attnStep" data-k="${k}" data-d="${step}" aria-label="More"${s[k] >= hi ? ' disabled' : ''}>+</button></div><span class="tiny muted at-u">${k === 'sess' ? '' : unit[k]}</span></div>`;
    },
    changed = ['quiet', 'missed', 'sess'].some(k => s[k] !== ATTN_DEF[k]);
  return `<div class="stack" id="attnSet" style="gap:12px"><p class="small muted">One rule decides who needs you, everywhere in Ember: on Coach Command, in Clients and on a client's page. It counts; it never scores. These three figures are yours to set. The light you give a client yourself always stands in its place.</p>${row('quiet')}${row('missed')}${row('sess')}<p class="tiny muted">Someone who shares too little for Ember to tell is said to be so, never shown as on track. Your clients are not told any of this.</p>${changed ? `<button class="link" data-act="attnReset">Back to Ember's own figures</button>` : ''}</div>`;
}
A.attnOpen = () => openSheet(`${sh('Who needs you')}<div class="sheet-b">${attnSetHtml()}</div>`, true);
A.attnStep = ({ k, d }) => {
  if (!ATTN_RANGE[k]) return;
  const s = attnCfg();
  CO.attn = attnSet({ ...s, [k]: s[k] + +d });
  saveCO();
  const box = $('#attnSet');
  if (box) box.outerHTML = attnSetHtml();
  attnRedraw();
};
A.attnReset = () => {
  delete CO.attn;
  saveCO();
  const box = $('#attnSet');
  if (box) box.outerHTML = attnSetHtml();
  attnRedraw();
};
/* the page under the sheet follows a changed threshold at once */
function attnRedraw() {
  if (typeof stRedraw === 'function' && S.tab === 'settings') return;
  render();
}
