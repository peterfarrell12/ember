/* ================= Coach Command, Business half =================
   The switch at the top of Command (Coaching, Business), and the Business half: the period, the business in one
   line made by rules, the figures as tiles graded only against the coach's own targets, a figure's page (twelve
   periods, how it is counted, the rows behind it), targets and settings, the trend, where leads came from, who
   left, a sample business, the strip on the Coaching half and the export. The rules are in bizkpi.js; figures
   that Sales and Money will count are defined there and drawn only once something is behind them.
   Nothing here reads a client's diary or is sent to Ember AI, a client, a widget or a notification. What the coach
   sets (the strip's four, the cards' order, why someone left) is kept in their own record as CO.biz, and targets
   and settings by the server too (biz_targets, with CO.biz as the copy on the device); which half is open, the period and the sample switch are kept on the device. */

const BK = { half: '', p: '', cmp: null, sample: null, fig: '', stay: null, unit: 'w', lastKey: '', lastAt: 0 };
const bkLocal = (k, d) => {
  try {
    const v = localStorage.getItem('ember:' + k);
    return v == null ? d : v;
  } catch (e) {
    return d;
  }
};
const bkKeep = (k, v) => {
  try {
    localStorage.setItem('ember:' + k, String(v));
  } catch (e) {}
};
/* which view is open: Today (c), This week (w) or Numbers (b), the one last used on this device; Today the first
   time. The keys stay 'c' and 'b' from when the views were Coaching and Business, so a kept choice still lands. */
const CM_VIEWS = /** @type {const} */ ([
  ['c', 'Today'],
  ['w', 'This week'],
  ['b', 'Numbers'],
]);
const cmView = h => (h === 'b' || h === 'w' ? h : 'c');
const cmHalf = () => BK.half || (BK.half = cmView(bkLocal('cmHalf', 'c')));
/* the business switch is for whoever runs the business: a coach on their own Command (setters and closers come
   with the Sales roles; a coach in someone else's team keeps the Coaching half until My numbers) */
const bkOn = () => !DEMO && isCoach();
A.cmHalf = ({ h }) => {
  BK.half = cmView(h);
  bkKeep('cmHalf', BK.half);
  if (S.tab !== 'home') A.tab({ tab: 'home' });
  else render();
};
function cmSwitchHtml(phone = false) {
  if (!bkOn()) return '';
  const h = cmHalf(),
    b = (k, l) =>
      `<button role="tab" aria-selected="${h === k}" class="${h === k ? 'on' : ''}" data-act="cmHalf" data-h="${k}">${l}</button>`;
  return `<div class="cm-sw${phone ? ' ph' : ''}" id="cmSwitch" role="tablist" aria-label="Coach Command" data-tour="dash.switch">${CM_VIEWS.map(([k, l]) => b(k, l)).join('')}</div>`;
}
/* T (or C), W and N (or B) on a computer, when nothing is being typed and nothing is open over the page ("g" then
   "c" is Clients) */
document.addEventListener('keydown', e => {
  const k = (e.key || '').toLowerCase(),
    prev = BK.lastKey,
    soon = Date.now() - BK.lastAt < 1300;
  BK.lastKey = k;
  BK.lastAt = Date.now();
  const el = /** @type {HTMLElement} */ (e.target),
    typing = el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  if (typing || e.metaKey || e.ctrlKey || e.altKey || (prev === 'g' && soon)) return;
  const h = { c: 'c', t: 'c', w: 'w', n: 'b', b: 'b' }[k];
  if (!h || !bkOn() || !coDesk() || S.tab !== 'home' || sheets.length) return;
  A.cmHalf({ h });
});

/* ---------- the business's own settings and targets ----------
   Kept by the server (biz_targets_get, biz_targets_put), which also holds that a graded week or month keeps its
   target; the coach's record (CO.biz) is the copy the page draws from, so it opens at once and works offline. The
   first time the server has nothing, what the record held is carried over. A save the server has not taken yet is
   marked (tgOwed) and sent again at the next look. */
const bkRec = () => (CO.biz && typeof CO.biz === 'object' ? CO.biz : (CO.biz = {}));
const bkSet = () => setClean(bkRec().set);
const bkTargets = () => targetsClean(bkRec().tg);
const bkSave = () => {
  saveCO();
};
const BK_TG_KEEP = 10 * 60e3;
/* lay what the server answered into the record; true when it changed what is drawn */
function bkTgTake(/** @type {any} */ got) {
  if (!got || typeof got !== 'object') return false;
  const rec = bkRec(),
    was = JSON.stringify([rec.tg || [], rec.set || null]);
  rec.tg = targetsClean(got.tg);
  if (got.set) rec.set = setClean(got.set);
  delete rec.tgOwed;
  BK.tgAt = Date.now();
  bkSave();
  return JSON.stringify([rec.tg, rec.set || null]) !== was;
}
async function bkTgSync(force = false) {
  if (DEMO || !coachingOn() || BK.tgBusy || (!force && Date.now() - (BK.tgAt || 0) < BK_TG_KEEP)) return;
  BK.tgBusy = 1;
  try {
    const api = await cgApi();
    if (!api || typeof api.bizTargets !== 'function') return;
    const rec = bkRec();
    let got = await api.bizTargets(null);
    const empty = got && !got.set && !(got.tg || []).length,
      held = rec.set || (rec.tg || []).length;
    // carried over once, or a save that did not reach the server: send what the record holds
    if ((empty && held) || rec.tgOwed) got = await api.bizTargetsPut(rec.set ? bkSet() : null, bkTargets());
    if (bkTgTake(got) && bkOn() && cmHalf() === 'b' && S.tab === 'home') render();
  } catch (e) {
    // a list the server would not take (a graded week changed elsewhere): its own copy stands
    if (/past_target|bad_targets/.test(String((e && e.message) || e))) {
      delete bkRec().tgOwed;
      BK.tgAt = 0;
    }
  } finally {
    BK.tgBusy = 0;
  }
}
/* send a save; until the server takes it the record's copy stands and is marked owed */
async function bkTgSend() {
  const rec = bkRec();
  if (DEMO || !coachingOn()) return true;
  rec.tgOwed = 1;
  bkSave();
  try {
    const api = await cgApi();
    if (!api || typeof api.bizTargetsPut !== 'function') return true;
    bkTgTake(await api.bizTargetsPut(bkSet(), bkTargets()));
    return true;
  } catch (e) {
    const m = String((e && e.message) || e);
    if (/past_target/.test(m)) {
      delete rec.tgOwed;
      await bkTgSync(true);
      toast('A target that has already graded a week or month cannot change. Ember has put back what it holds.');
      render();
      return false;
    }
    if (/bad_time_zone/.test(m)) {
      delete rec.tgOwed;
      toast('Ember does not know that time zone. Pick one from the list, such as Europe/Dublin.');
      return false;
    }
    // offline: kept on the device and sent at the next look
    return true;
  }
}

/* ---------- what is counted: what the coach's app already holds ---------- */
function bkInput() {
  const on = coachingOn(),
    set = bkSet();
  return {
    tz: set.tz,
    links: on ? (CG.clients || []).map(l => ({ ...l, self: cgOwn(l) })) : [],
    former: on ? CG.former || [] : [],
    apps: on ? CG.inbox || [] : [],
    leads: CO.leads || [],
    hand: Object.values(CO.clients || {})
      .filter(c => c.kind === 'manual')
      .map(c => ({ id: c.id, name: c.name, since: c.since || '' })),
    checkins: on ? CG.inbox2 || [] : [],
  };
}
/* the sample business: on when the coach asks, and off by itself once there is something real to count */
/* ten real enquiries (a real sale, once Sales counts them) and the sample has done its job */
const bkReal = input => (input.apps || []).length + (input.leads || []).filter(l => !l.app).length >= 10;
function bkSample() {
  if (BK.sample == null) BK.sample = bkLocal('bzSample', '') === '1';
  return BK.sample;
}
A.bkSample = () => {
  BK.sample = !bkSample();
  bkKeep('bzSample', BK.sample ? '1' : '');
  render();
};
/* the period last chosen; the first time, last week if it had anything in it, else this week, so a coach who adds
   their first enquiries today sees them */
const bkPeriod = () => {
  if (BK.p) return BK.p;
  const kept = bkLocal('bzP', '');
  if (kept) return (BK.p = kept);
  const lw = bkCount(bkInput(), periodRange('lw', today()), false);
  return (BK.p = Object.values(lw).some(x => x && (x.v || x.n || x.of)) ? 'lw' : 'tw');
};
const bkCmp = () => (BK.cmp == null ? (BK.cmp = bkLocal('bzCmp', '1') === '1') : BK.cmp);
const bkCount = (input, r, sample) => (sample ? sampleFigures(r) : bkSales(countFigures(input, r), r));

/* ---------- the Sales and Money areas' figures, from their own functions (sales_figures, money_figures) ----------
   Asked for once a stretch of days and kept for five minutes; the page is drawn again when they come. Until then,
   or without Sales, what the device counted stands. */
const BK_SF_KEEP = 5 * 60e3;
function bkSales(v, r) {
  if (DEMO || !coachingOn()) return v;
  const key = r.from + '|' + r.to,
    got = (BK.sf || (BK.sf = {}))[key];
  if (!got || Date.now() - got.at > BK_SF_KEEP) bkSalesAsk(key, r);
  const withSales = got && got.row ? salesMerge(v, got.row, got.src) : v;
  return got && got.money ? moneyMerge(withSales, got.money, bkSet().cur) : withSales;
}
async function bkSalesAsk(key, r) {
  if (!BK.sf) BK.sf = {};
  if (BK.sf[key] && BK.sf[key].busy) return;
  const was = BK.sf[key];
  BK.sf[key] = { ...(was || {}), busy: 1, at: (was && was.at) || 0 };
  let row = null,
    src = [],
    money = null;
  let api = null;
  try {
    api = await cgApi();
  } catch {
    // signed out or offline: the device's own count stands
  }
  // Sales and Money are asked apart, so one that cannot be read leaves the other's figures standing
  await Promise.all([
    (async () => {
      try {
        if (!api || typeof api.salesFigures !== 'function') return;
        const [a, b] = await Promise.all([
          api.salesFigures(Store.uid, r.from, r.to, ''),
          api.salesFigures(Store.uid, r.from, r.to, 'src'),
        ]);
        row = (a && a.rows && a.rows[0]) || null;
        src = (b && b.rows) || [];
      } catch {
        // no Sales area yet, or it could not be read
      }
    })(),
    (async () => {
      try {
        if (!api || typeof api.moneyFigures !== 'function') return;
        money = (await api.moneyFigures(r.from, r.to, null)) || null;
      } catch {
        // no Money area yet, or it could not be read
      }
    })(),
  ]);
  const changed =
    JSON.stringify([row, src, money]) !== JSON.stringify([was && was.row, was && was.src, was && was.money]);
  BK.sf[key] = { row, src, money, at: Date.now() };
  // Numbers draws the figures; This week and Today's glance say where they come from
  if (changed && bkOn() && S.tab === 'home') drawSoon(() => S.tab === 'home');
}

/* everything a screen needs for one period: the values, the period before, targets, grades */
function bkModel(p = bkPeriod()) {
  const t = today(),
    set = bkSet(),
    tg = bkTargets(),
    r = periodRange(p, t),
    pr = prevRange(r),
    input = bkInput(),
    real = bkCount(input, r, false),
    sample = bkSample(),
    v = sample ? sampleFigures(r) : real,
    was = bkCount(input, pr, sample),
    share = paceShare(r, t, set),
    // inside the phone apps the half shows counts only, never an amount of money (decision 8, until Peter rules)
    figs = BIZ_FIGS.filter(
      f => v[f.k] && (v[f.k].v != null || v[f.k].of != null) && !(f.kind === 'money' && isNative()),
    ),
    tgt = {},
    g = {};
  for (const f of figs) {
    tgt[f.k] = targetFor(tg, f, r, set);
    g[f.k] = gradeOf(f, v[f.k], tgt[f.k], { share, set });
  }
  return { t, set, tg, r, pr, v, was, share, figs, tgt, g, sample, real, input };
}

/* ---------- a tile ---------- */
const bkGradePill = g => (g ? `<span class="bk-g ${g}">${GRADE_WORD[g]}</span>` : '');
function bkTile(m, f) {
  const val = m.v[f.k],
    tgt = m.tgt[f.k],
    g = m.g[f.k],
    pace = m.r.run && tgt != null ? onPace(f, val, m.share) : null,
    sub = [
      figSub(f, val),
      f.by === 'Typed' ? 'Typed in' : '',
      f.ahead ? 'Next 30 days' : '',
      val && val.est ? 'Estimate, under 5 paying' : '',
      tgt != null ? 'Target ' + bzAmount(f, tgt, m.set.cur) : '',
      pace != null ? 'On pace for ' + bzAmount(f, pace, m.set.cur) : '',
    ].filter(Boolean),
    vs = bkCmp() ? vsText(f, val, m.was[f.k], m.set.cur) : '';
  return `<button class="bk-t" data-act="bkFig" data-k="${f.k}" data-tour="${f.k === m.figs[0].k ? 'biz.tile' : ''}"><span class="bk-tl">${esc(f.n)}</span><b class="tn">${esc(figText(f, val, m.set.cur))}</b>${
    sub.length ? `<span class="bk-ts tiny muted">${esc(sub.join(' · '))}</span>` : ''
  }${vs ? `<span class="bk-tv tiny muted">${esc(vs)}</span>` : ''}${bkGradePill(g)}</button>`;
}

/* ---------- the half itself ---------- */
function bkBar(m, phone) {
  const own = m.r.p.startsWith('x:'),
    opts =
      PERIODS.map(([k, l]) => `<option value="${k}" ${m.r.p === k ? 'selected' : ''}>${l}</option>`).join('') +
      (own ? `<option value="${esc(m.r.p)}" selected>${esc(m.r.label)}</option>` : '') +
      `<option value="x">${own ? 'Other dates…' : 'Two dates…'}</option>`;
  return `<div class="bk-bar" id="bkBar"><label class="bk-per"><span class="sr">Period</span><select class="inp sm" id="bkP" aria-label="Period">${opts}</select></label>${
    phone
      ? ''
      : `<button class="chip" data-act="bkCmp" aria-pressed="${bkCmp()}">Against ${m.r.unit === 'm' ? 'the month' : m.r.unit === 'q' ? 'the quarter' : m.r.unit === 'x' ? 'the ' + bzDays(m.r.from, m.r.to) + ' days' : 'the week'} before</button>`
  }<span class="grow"></span><button class="btn sm ghost" data-act="bkTargets" data-tour="biz.targets" aria-label="Targets">${ic('target')}<span class="bk-bl"> Targets</span></button><button class="btn sm ghost" data-act="bkExport" aria-label="Export">${ic('upload')}<span class="bk-bl"> Export</span></button>${
    phone ? '' : `<button class="btn sm ghost" data-act="bkArrange">${ic('sliders')} Arrange</button>`
  }</div>`;
}
A.bkCmp = () => {
  BK.cmp = !bkCmp();
  bkKeep('bzCmp', BK.cmp ? '1' : '0');
  render();
};
document.addEventListener('change', e => {
  const el = /** @type {HTMLSelectElement} */ (e.target);
  if (!el) return;
  if (el.id === 'bkP') {
    if (el.value === 'x') {
      el.value = bkPeriod();
      return A.bkDates();
    }
    BK.p = el.value;
    bkKeep('bzP', BK.p);
    render();
  } else if (el.id === 'bkTrendK') {
    bkRec().trend = el.value;
    bkSave();
    render();
  }
});

/* two dates of the coach's own: up to two years apart, and never past today */
const BK_SPAN_MAX = 731;
A.bkDates = () => {
  const r = periodRange(bkPeriod(), today()),
    t = today();
  openSheet(
    `${sh('Two dates')}<div class="sheet-b"><p class="small muted">Every figure is counted from the first day to the second, both kept. A stretch that runs to today is graded by how much of it has gone.</p><div class="row" style="gap:var(--s3);flex-wrap:wrap"><label class="f grow">From<input class="inp" type="date" id="bkDa" value="${r.from}" max="${t}"></label><label class="f grow">To<input class="inp" type="date" id="bkDb" value="${r.to > t ? t : r.to}" max="${t}"></label></div></div><div class="sheet-f"><button class="btn" data-act="bkDatesSave">Show these dates</button></div>`,
    true,
  );
};
A.bkDatesSave = () => {
  const a = $('#bkDa').value,
    b = $('#bkDb').value,
    t = today(),
    ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!ok(a) || !ok(b)) return toast('Choose both dates.');
  const from = a <= b ? a : b,
    to = a <= b ? b : a;
  if (to > t) return toast('The second date cannot be after today.');
  if (bzDays(from, to) > BK_SPAN_MAX) return toast('Two years apart at most.');
  BK.p = 'x:' + from + ':' + to;
  bkKeep('bzP', BK.p);
  closeSheet();
  render();
};

const BK_CARDS = /** @type {const} */ ([
  ['funnel', 'From lead to client'],
  ['trend', 'Trend of one figure'],
  ['src', 'Where leads came from'],
  ['stay', 'Clients who stay'],
  ['left', 'Who left'],
  ['soon', 'Figures still to come'],
]);
function bkLay() {
  const l = bkRec().lay || {},
    all = BK_CARDS.map(c => c[0]),
    o = (Array.isArray(l.o) ? l.o.filter(k => all.includes(k)) : []).concat(all.filter(k => !(l.o || []).includes(k)));
  return { o, off: Array.isArray(l.off) ? l.off.filter(k => all.includes(k)) : [] };
}

function bkTrendCard(m) {
  const pick = bkRec().trend && m.figs.some(f => f.k === bkRec().trend) ? bkRec().trend : (m.figs[0] || {}).k;
  const f = figOf(pick);
  if (!f) return '';
  const s = bkSeries(f, 'w', m);
  return `<section class="card bk-c" id="bkTrend"><div class="between"><h3>Trend</h3><select class="inp sm" id="bkTrendK" aria-label="Figure">${m.figs
    .filter(x => !x.ahead)
    .map(x => `<option value="${x.k}" ${x.k === f.k ? 'selected' : ''}>${esc(x.n)}</option>`)
    .join(
      '',
    )}</select></div>${bkBarsHtml(f, s, m)}<p class="tiny muted">Twelve weeks${m.sample ? ', sample figures' : ''}. A week before Ember held anything is left blank.</p></section>`;
}
/* From lead to client, as Sales counted the period; drawn only once Sales has something, never for the sample */
function bkFunnelCard(m) {
  if (m.sample) return '';
  const got = (BK.sf || {})[m.r.from + '|' + m.r.to],
    steps = funnelOf(got && got.row);
  if (!steps) return '';
  const max = Math.max(...steps.map(x => x.v), 1);
  return `<section class="card bk-c" id="bkFunnel"><div class="between"><h3>From lead to client</h3><span class="tiny muted">${esc(m.r.label)}</span></div><div class="bk-src">${steps
    .map(
      x =>
        `<div class="bk-sr"><span>${esc(x.n)}</span><span class="bar"><i style="width:${Math.round((x.v / max) * 100)}%"></i></span><b class="tn">${x.v}</b><span class="tiny muted bk-fp">${x.pct == null ? '' : Math.round(x.pct * 100) + '%'}</span></div>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">Counted by Sales. Each step is what happened in this period, not only to the leads who came in it; a share of the step before is shown from five up.</p>${A.slOpen ? `<button class="link" data-act="bkToSales" data-from="${m.r.from}" data-to="${m.r.to}">See these leads in Sales</button>` : ''}</section>`;
}
function bkSrcCard(m) {
  const v = m.v.leads;
  if (!v || !v.src || !Object.keys(v.src).length) return '';
  const rows = Object.entries(v.src).sort((a, b) => b[1] - a[1]),
    max = Math.max(...rows.map(r => r[1]), 1);
  return `<section class="card bk-c" id="bkSrc"><div class="between"><h3>Where leads came from</h3><span class="tiny muted">${esc(m.r.label)}</span></div><div class="bk-src">${rows
    .map(
      ([k, n]) =>
        `<div class="bk-sr"><span>${esc(bkSrcName(k))}</span><span class="bar"><i style="width:${Math.round((n / max) * 100)}%"></i></span><b class="tn">${n}</b></div>`,
    )
    .join('')}</div>${v.v < RATE_MIN ? '<p class="tiny muted">Fewer than five leads: counts only.</p>' : ''}</section>`;
}
const bkSrcName = k =>
  k === 'unknown'
    ? 'Not known'
    : ((LEAD_FROM.find(x => x[0] === k) || [])[1] || srcWords(k) || k).replace(/^./, c => c.toUpperCase());
/* Clients who stay: of the people who became clients from Sales over the last twelve months, how many were still
   coaching three months after they started, by where they came from. Counted by sales_stay and laid out as on Sales'
   Numbers (stayRows). It keeps its own stretch, said on the card, whatever period the page shows: nobody who joined
   this week can have reached three months. Never drawn for the sample, or with nobody to count. */
async function bkStayAsk(r) {
  if (BK.stay && BK.stay.busy) return;
  const was = BK.stay;
  BK.stay = { rows: (was && was.rows) || [], at: (was && was.at) || 0, busy: 1 };
  let rows = [];
  try {
    const api = slStand() ? slStandApi() : await cgApi();
    if (api && typeof api.salesStay === 'function')
      rows = (await api.salesStay(slStand() ? 'me' : Store.uid, r.from, r.to, 'src')).rows || [];
  } catch {
    // no Sales area yet, or it could not be read: what was counted before stands
    rows = (was && was.rows) || [];
  }
  const changed = JSON.stringify(rows) !== JSON.stringify((was && was.rows) || []);
  BK.stay = { rows, at: Date.now() };
  if (changed && S.tab === 'home' && cmHalf() === 'b') render();
}
function bkStayCard(m) {
  if (m.sample || !slOn()) return '';
  if (!BK.stay || Date.now() - BK.stay.at > BK_SF_KEEP) bkStayAsk({ from: addDays(m.t, -364), to: m.t });
  const rows = stayRows(BK.stay.rows, k => (k ? bkSrcName(k) : 'Not set')),
    line = stayLine(rows);
  if (!rows.length) return '';
  return `<section class="card bk-c" id="bkStay"><div class="between"><h3>Clients who stay</h3><span class="tiny muted">Last 12 months</span></div>${
    line ? `<p class="small" id="bkStayLine">${esc(line)}</p>` : ''
  }<div class="slb-stay">${rows
    .map(
      x =>
        `<div class="slb-sr" data-k="${esc(x.k)}"><b class="small">${esc(x.n)}</b><span class="tiny muted">${x.joined} became ${x.joined === 1 ? 'a client' : 'clients'}</span><span class="small">${esc(x.words)}</span></div>`,
    )
    .join(
      '',
    )}</div><p class="tiny muted">People who became clients from Sales, and how many were still coaching three months after they started. A share is shown from five up.</p><button class="link" data-act="slOpen" data-view="report" data-rest="1">Open the report in Sales</button></section>`;
}
const BK_WHY = [
  ['done', 'Reached their goal'],
  ['money', 'Finance'],
  ['time', 'No time'],
  ['fit', 'Not the right fit'],
  ['other', 'Another coach or app'],
  ['quiet', 'Went quiet'],
];
function bkLeftCard(m) {
  if (m.sample) return '';
  const c = m.v.churn;
  if (!c || !c.rows || !c.rows.length) return '';
  const why = bkRec().why || {};
  return `<section class="card bk-c" id="bkLeft"><div class="between"><h3>Who left</h3><span class="tiny muted">${esc(m.r.label)}</span></div>${c.rows
    .map(x => {
      const f = (CG.former || []).find(y => 'f:' + y.id === x.id) || {},
        long = f.started_at
          ? Math.max(0, Math.round((Date.parse(f.ended_at) - Date.parse(f.started_at)) / 6048e5))
          : null;
      return `<div class="bk-lr"><span class="grow"><b>${esc(x.n || 'A former client')}</b><span class="tiny muted" style="display:block">${esc(
        [
          long != null ? (long === 1 ? '1 week' : long + ' weeks') + ' with you' : '',
          f.why === 'coach' ? 'You ended it' : f.why === 'deleted' ? 'Deleted their account' : 'They ended it',
        ]
          .filter(Boolean)
          .join(' · '),
      )}</span></span><select class="inp sm" data-bkwhy="${esc(f.id || '')}" aria-label="Why they left"><option value="">Why, if you know</option>${BK_WHY.map(
        ([k, l]) => `<option value="${k}" ${why[f.id] === k ? 'selected' : ''}>${l}</option>`,
      ).join('')}</select></div>`;
    })
    .join(
      '',
    )}<p class="tiny muted">Why they left is your own note, kept with your record; it is never guessed.</p></section>`;
}
document.addEventListener('change', e => {
  const el = /** @type {HTMLSelectElement} */ (e.target);
  if (!el || !el.dataset || el.dataset.bkwhy == null || !el.dataset.bkwhy) return;
  const w = { ...(bkRec().why || {}) };
  if (el.value && BK_WHY.some(x => x[0] === el.value)) w[el.dataset.bkwhy] = el.value;
  else delete w[el.dataset.bkwhy];
  bkRec().why = w;
  bkSave();
  toast('Saved');
});
function bkSoonCard(m) {
  if (m.sample) return '';
  // a figure Sales or Money already gave is drawn above, so it is no longer "to come"
  const soon = BIZ_FIGS.filter(f => !f.live && !(m.v[f.k] && (m.v[f.k].v != null || m.v[f.k].of != null)));
  if (!soon.length) return '';
  return `<section class="card bk-c" id="bkSoon"><h3>Figures still to come</h3><p class="small muted">${esc(
    soon.map(f => f.n).join(', '),
  )} are counted from Sales and Finance once you log calls, sales and what each client pays. Until then they are not drawn, so nothing reads zero for something you have not logged.</p></section>`;
}

/* the first time: what to do to make the half yours */
function bkStartCard(m) {
  if (m.tg.length || bkRec().started) return '';
  return `<section class="card bk-start" id="bkStart"><h3>Make it yours</h3><ol class="small"><li><button class="link" data-act="bkTargets">Set your first targets</button>, so each figure says whether it is on target</li>${m.real.leads && m.real.leads.v ? '' : `<li><button class="link" data-act="tab" data-tab="biz">Add your enquiries</button>, so leads and where they came from are counted</li>`}<li>Enter what each client pays, once Finance is ready, for recurring income and renewals</li></ol><div class="row" style="gap:var(--s2)"><button class="btn sm ghost" data-act="bkSample">${m.sample ? 'Hide the sample figures' : 'See it with sample figures'}</button><button class="link" data-act="bkStartHide">Not now</button></div></section>`;
}
A.bkStartHide = () => {
  bkRec().started = 1;
  bkSave();
  render();
};

function bkHalf(phone) {
  bkTgSync();
  const m = bkModel();
  // the sample goes off by itself once the business has something real
  if (m.sample && bkReal(m.input)) {
    BK.sample = false;
    bkKeep('bzSample', '');
    return bkHalf(phone);
  }
  const lay = bkLay(),
    card = {
      funnel: bkFunnelCard,
      trend: bkTrendCard,
      src: bkSrcCard,
      stay: bkStayCard,
      left: bkLeftCard,
      soon: bkSoonCard,
    },
    cards = lay.o
      .filter(k => !lay.off.includes(k))
      .map(k => card[k](m))
      .join(''),
    tiles = m.figs.map(f => bkTile(m, f)).join('');
  return `<div class="bk ${phone ? 'ph' : ''}" id="bkHalf">${bkBar(m, phone)}${
    m.sample
      ? `<div class="bk-sample" id="bkSample"><span class="pill">Sample</span><span class="grow small">Every figure here is made up to show the layout. None of it is your business.</span><button class="link" data-act="bkSample">Hide</button></div>`
      : ''
  }<p class="bk-line" id="bkLine">${esc(m.r.label)}: ${esc(bizLine(m.v, m.g, { cur: m.set.cur }))}</p>${bkStartCard(m)}${
    tiles
      ? `<div class="bk-tiles" id="bkTiles" data-tour="biz.tiles">${tiles}</div>`
      : `<section class="card" id="bkNone"><p class="small muted">Nothing to count for this period yet. Clients, enquiries and check-ins are counted as soon as there are some.</p>${
          bkStartCard(m) ? '' : '<button class="link" data-act="bkSample">See it with sample figures</button>'
        }</section>`
  }<div class="bk-cols">${cards}</div>${
    phone
      ? `<div class="bk-foot"><button class="chip" data-act="bkCmp" aria-pressed="${bkCmp()}">Against ${m.r.unit === 'm' ? 'the month' : m.r.unit === 'q' ? 'the quarter' : m.r.unit === 'x' ? 'the ' + bzDays(m.r.from, m.r.to) + ' days' : 'the week'} before</button><button class="btn sm ghost" data-act="bkArrange">${ic('sliders')} Arrange</button></div>`
      : ''
  }</div>`;
}

/* ---------- a figure's page ---------- */
function bkSeries(f, unit, m) {
  return seriesRanges(unit, m.t).map(r => {
    const v = bkCount(m.input, r, m.sample)[f.k];
    return { r, v, tgt: targetFor(m.tg, f, r, m.set) };
  });
}
function bkBarsHtml(f, s, m) {
  const pt = x =>
      x.v == null || x.v.v == null
        ? null
        : f.kind === 'rate'
          ? x.v.of >= RATE_MIN
            ? Math.round(x.v.v * 100)
            : null
          : x.v.v,
    tgts = s.map(x => x.tgt).filter(x => x != null),
    guide = tgts.length ? tgts[tgts.length - 1] : 0;
  return chBox(
    chBars(
      s.map(x => ({
        v: pt(x),
        tone: x.r.run ? 'ember' : '',
        tip: x.r.label + ': ' + (x.v ? figText(f, x.v, m.set.cur) : 'nothing'),
      })),
      {
        h: 120,
        guide,
        guideLabel: guide ? 'Target' : '',
        labels: s.map((x, i) => (i % 3 === 2 || i === s.length - 1 ? x.r.label : '')),
      },
    ),
    'bk-ch',
  );
}
function bkRowOpen(id) {
  const [kind, x] = [id.slice(0, 1), id.slice(2)];
  if (kind === 'l') {
    const c = clientList().find(c => c.link === x);
    return c ? `data-act="coClient" data-id="${esc(c.id)}"` : '';
  }
  if (kind === 'h') return `data-act="coClient" data-id="${esc(x)}"`;
  if (kind === 'd') return `data-act="leadEdit" data-id="${esc(x)}"`;
  if (kind === 'a') return 'data-act="tab" data-tab="biz"';
  if (kind === 'f') return 'data-act="fmOpen"';
  return '';
}
function bkRowName(row) {
  if (row.n) return row.n;
  if (row.id.startsWith('l:')) {
    const c = clientList().find(c => c.link === row.id.slice(2));
    return c ? c.name : 'A client';
  }
  return 'Someone';
}
function bkFigHtml(k) {
  const m = bkModel(),
    f = figOf(k);
  if (!f) return '';
  const val = m.v[k],
    tgt = m.tgt[k],
    g = m.g[k],
    s = bkSeries(f, BK.unit, m),
    rows = !m.sample && val && val.rows ? val.rows.slice().sort((a, b) => (a.d < b.d ? 1 : -1)) : [],
    gaps = [];
  if (k === 'leads' && val && val.rows && val.rows.some(x => !x.src))
    gaps.push(
      val.rows.filter(x => !x.src).length + ' with no source: add one on the lead to see where people come from.',
    );
  return `<div class="bk-fig" id="bkFig">${m.sample ? '<div class="bk-sample"><span class="pill">Sample</span><span class="grow small">Made-up figures, to show the layout.</span></div>' : ''}<div class="bk-fh"><b class="tn bk-fv">${esc(figText(f, val, m.set.cur) || 'Nothing yet')}</b>${bkGradePill(g)}</div><p class="small">${esc(m.r.label)}${
    tgt != null ? ' · target ' + bzAmount(f, tgt, m.set.cur) : ' · no target set'
  }${bkCmp() && vsText(f, val, m.was[k], m.set.cur) ? ' · ' + vsText(f, val, m.was[k], m.set.cur) + ' ' + m.pr.label.toLowerCase() : ''}</p><div class="bk-how"><b>How it is counted</b><p class="small">${esc(f.how)}</p><span class="pill">${f.by}</span></div><div class="between"><h3>Over time</h3><div class="seg sm">${[
    ['w', 'Weeks'],
    ['m', 'Months'],
  ]
    .map(
      ([u, l]) => `<button aria-pressed="${BK.unit === u}" data-act="bkUnit" data-u="${u}" data-k="${k}">${l}</button>`,
    )
    .join('')}</div></div>${bkBarsHtml(f, s, m)}${
    gaps.length
      ? `<div class="bk-miss"><b>What is missing</b>${gaps.map(x => `<p class="small">${esc(x)}</p>`).join('')}</div>`
      : ''
  }${
    val && val.sales && !m.sample && A.slOpen
      ? `<button class="btn ghost" data-act="bkToSales" data-from="${m.r.from}" data-to="${m.r.to}">See these leads in Sales</button>`
      : ''
  }${
    rows.length
      ? `<h3>Behind this figure</h3><div class="bk-rows">${rows
          .slice(0, 50)
          .map(x => {
            const act = bkRowOpen(x.id);
            return `<${act ? `button ${act}` : 'div'} class="bk-r"><span class="grow">${esc(bkRowName(x))}${x.src ? `<span class="tiny muted"> · ${esc(bkSrcName(x.src))}</span>` : ''}</span><span class="tiny muted">${esc(x.d ? shortDate(x.d) : '')}</span></${act ? 'button' : 'div'}>`;
          })
          .join('')}</div>`
      : ''
  }</div>`;
}
A.bkToSales = ({ from, to }) => {
  closeSheet();
  if (A.slOpen) A.slOpen({ from, to });
};
A.bkFig = ({ k }) => {
  BK.fig = k;
  const f = figOf(k);
  if (!f) return;
  openSheet(`${sh(f.n)}<div class="sheet-b" id="bkFigB">${bkFigHtml(k)}</div>`, true);
};
A.bkUnit = ({ u, k }) => {
  BK.unit = u === 'm' ? 'm' : 'w';
  const b = $('#bkFigB');
  if (b) b.innerHTML = bkFigHtml(k);
};

/* ---------- targets and settings ---------- */
function bkTargetsHtml() {
  const tg = bkTargets(),
    set = bkSet(),
    t = today(),
    now = { w: bzMonday(t), m: t.slice(0, 8) + '01' },
    latest = (k, per) => targetLatest(tg, k, per),
    shown = (k, per) => {
      const l = latest(k, per);
      return l && l.v > 0 ? l.v : null;
    },
    // a change waiting for the next week or month says so, with what this one keeps
    waits = (f, per) => {
      const l = latest(f.k, per);
      if (!l || l.from <= now[per]) return '';
      const was = targetAt(tg, f.k, per, now[per]);
      return `<span class="tiny bk-tgw">${esc((l.v ? bzAmount(f, l.v, set.cur) : 'None') + ' from ' + shortDate(l.from) + (was != null ? '; this ' + (per === 'w' ? 'week' : 'month') + ' keeps ' + bzAmount(f, was, set.cur) : ''))}</span>`;
    },
    unit = f =>
      f.kind === 'rate' ? '%' : f.kind === 'money' ? { EUR: '€', GBP: '£', USD: '$' }[set.cur] || set.cur : '',
    days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return `<p class="small muted">Type the number you are aiming at, for a week, a month or neither. Nothing is filled in for you and no figure is compared with anyone else's. A target counts from this week or month, and can be corrected until that period ends. A change to one that has already graded a week or month counts from the next, so what was graded keeps its target, and the box says when it starts.</p><div class="bk-tg">${BIZ_FIGS.filter(
    f => !f.ahead,
  )
    .map(f => {
      const w = shown(f.k, 'w'),
        mo = shown(f.k, 'm'),
        note = waits(f, 'w') + waits(f, 'm');
      return `<div class="bk-tgr"><span class="grow"><b>${esc(f.n)}</b><span class="tiny muted" style="display:block">${f.dir === -1 ? 'At most' : 'At least'}${f.live ? '' : ' · counted once ' + f.from + ' is in use'}</span></span><label class="bk-tgi"><span class="tiny muted">A week</span><input class="inp sm" inputmode="decimal" data-tg="${f.k}" data-per="w" value="${w ?? ''}" placeholder="None" aria-label="${esc(f.n)}, a week"><i class="tiny muted">${unit(f)}</i></label><label class="bk-tgi"><span class="tiny muted">A month</span><input class="inp sm" inputmode="decimal" data-tg="${f.k}" data-per="m" value="${mo ?? ''}" placeholder="None" aria-label="${esc(f.n)}, a month"><i class="tiny muted">${unit(f)}</i></label>${note ? `<span class="bk-tgn">${note}</span>` : ''}</div>`;
    })
    .join(
      '',
    )}</div><h3 style="margin-top:var(--s5)">How figures are graded</h3><div class="bk-tgr"><span class="grow"><b>On target</b><span class="tiny muted" style="display:block">At this share of the target or better</span></span><label class="bk-tgi"><input class="inp sm" id="bkOn" inputmode="numeric" value="${set.on}"><i class="tiny muted">%</i></label></div><div class="bk-tgr"><span class="grow"><b>Close</b><span class="tiny muted" style="display:block">From this share; under it is Behind</span></span><label class="bk-tgi"><input class="inp sm" id="bkClose" inputmode="numeric" value="${set.close}"><i class="tiny muted">%</i></label></div><div class="f"><span class="small">Working days, for pace while a week or month runs</span><div class="row" style="gap:var(--s1);flex-wrap:wrap">${days
    .map(
      (d, i) =>
        `<button class="chip ${set.days.includes(i) ? 'on' : ''}" data-act="bkDay" data-i="${i}" aria-pressed="${set.days.includes(i)}">${d}</button>`,
    )
    .join(
      '',
    )}</div></div><div class="row" style="gap:var(--s3);flex-wrap:wrap"><label class="f grow">Currency<select class="inp" id="bkCur">${[
    'EUR',
    'GBP',
    'USD',
    'AED',
  ]
    .map(c => `<option ${set.cur === c ? 'selected' : ''}>${c}</option>`)
    .join(
      '',
    )}</select></label><label class="f grow">Time zone<input class="inp" id="bkTz" value="${esc(set.tz)}" maxlength="40" autocomplete="off" list="bkTzL"></label><datalist id="bkTzL">${bkZones()
    .map(z => `<option value="${esc(z)}">`)
    .join('')}</datalist></div><p class="tiny muted">Weeks run Monday to Sunday in this time zone.</p>`;
}
/* the time zones this browser knows, for the list under the box */
function bkZones() {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['Europe/Dublin', 'Europe/London', 'Asia/Dubai'];
  }
}
A.bkTargets = () => {
  bkTgSync(true);
  BK.days = bkSet().days.slice();
  openSheet(
    `${sh('Targets')}<div class="sheet-b" id="bkTgB">${bkTargetsHtml()}</div><div class="sheet-f"><button class="btn" data-act="bkTargetsSave">Save</button></div>`,
    true,
  );
};
A.bkDay = ({ i }, el) => {
  const n = +i,
    d = BK.days || [];
  BK.days = d.includes(n) ? d.filter(x => x !== n) : d.concat([n]).sort();
  el.classList.toggle('on', BK.days.includes(n));
  el.setAttribute('aria-pressed', String(BK.days.includes(n)));
};
A.bkTargetsSave = () => {
  const t = today();
  let tg = bkTargets();
  const next = { w: bzPlus(bzMonday(t), 7), m: bzPlus(periodRange('tm', t).to, 1) },
    now = { w: bzMonday(t), m: t.slice(0, 8) + '01' };
  for (const el of document.querySelectorAll('#bkTgB [data-tg]')) {
    const k = el.dataset.tg,
      per = el.dataset.per,
      raw = String(el.value || '')
        .replace(/[€£$,\s%]/g, '')
        .trim(),
      v = raw === '' ? 0 : Number(raw),
      l = targetLatest(tg, k, per);
    if (!isFinite(v) || v < 0) return toast('A target is a number, 0 or more.');
    if ((l && l.v > 0 ? l.v : 0) === v) continue;
    tg = targetPut(tg, k, per, v, now[per], next[per]);
  }
  const tz = ($('#bkTz').value || '').trim();
  if (!tzOk(tz)) return toast('Ember does not know that time zone. Pick one from the list, such as Europe/Dublin.');
  const set = setClean({
    on: num($('#bkOn').value),
    close: num($('#bkClose').value),
    days: BK.days,
    cur: $('#bkCur').value,
    tz,
  });
  bkRec().tg = targetsClean(tg);
  bkRec().set = set;
  bkSave();
  closeSheet();
  render();
  bkTgSend().then(ok => ok && toast('Targets saved'));
};

/* ---------- arrange the cards ---------- */
function bkArrHtml() {
  const lay = bkLay();
  return `<p class="small muted">The tiles stay in one order so each figure is always in the same place. The cards under them are yours to order and hide.</p><div class="dh-arl">${lay.o
    .map((k, i) => {
      const name = BK_CARDS.find(c => c[0] === k)[1],
        on = !lay.off.includes(k);
      return `<div class="dh-ar"><span class="grow">${name}</span><button class="btn sm ghost ic-only" data-act="bkMove" data-k="${k}" data-d="-1" aria-label="Move ${name} up" ${i ? '' : 'disabled'}>${ic('chev-u')}</button><button class="btn sm ghost ic-only" data-act="bkMove" data-k="${k}" data-d="1" aria-label="Move ${name} down" ${i < lay.o.length - 1 ? '' : 'disabled'}>${ic('chev-d')}</button>${stSwitch('bkFlip', on, 'Show ' + name, `data-k="${k}"`)}</div>`;
    })
    .join(
      '',
    )}</div>${bkRec().lay ? '<button class="link" data-act="bkLayReset">Put it back as it was</button>' : ''}${bkStripPickHtml()}`;
}
/* the four figures on the Coaching half's Business card, the coach's choice; this month's */
function bkStripPickHtml() {
  const pick = bkStripKeys(),
    figs = BIZ_FIGS.filter(f => !f.ahead && !(f.kind === 'money' && isNative()));
  return `<h3 style="margin-top:var(--s5)">On the Coaching half</h3><p class="small muted">Up to ${BK_STRIP_MAX} figures for this month on the Business card. One with nothing behind it yet is left off until it has.</p><div class="row" style="gap:var(--s1);flex-wrap:wrap" id="bkStripPick">${figs
    .map(f => {
      const on = pick.includes(f.k);
      return `<button class="chip ${on ? 'on' : ''}" data-act="bkStripFlip" data-k="${f.k}" aria-pressed="${on}" ${!on && pick.length >= BK_STRIP_MAX ? 'disabled' : ''}>${esc(f.n)}</button>`;
    })
    .join(
      '',
    )}</div>${Array.isArray(bkRec().strip) ? '<button class="link" data-act="bkStripReset">Back to the usual four</button>' : ''}`;
}
A.bkStripFlip = ({ k }) => {
  const pick = bkStripKeys();
  const next = pick.includes(k) ? pick.filter(x => x !== k) : pick.length < BK_STRIP_MAX ? pick.concat([k]) : pick;
  bkRec().strip = next;
  bkSave();
  const b = $('#bkArr');
  if (b) b.innerHTML = bkArrHtml();
};
A.bkStripReset = () => {
  delete bkRec().strip;
  bkSave();
  const b = $('#bkArr');
  if (b) b.innerHTML = bkArrHtml();
};
A.bkArrange = () =>
  openSheet(
    `${sh('Arrange the Business half')}<div class="sheet-b" id="bkArr">${bkArrHtml()}</div><div class="sheet-f"><button class="btn" data-act="close">Done</button></div>`,
    true,
  );
const bkLaySave = lay => {
  bkRec().lay = lay;
  if (!lay) delete bkRec().lay;
  bkSave();
  const b = $('#bkArr');
  if (b) b.innerHTML = bkArrHtml();
  render();
};
A.bkMove = ({ k, d }) => {
  const lay = bkLay(),
    i = lay.o.indexOf(k),
    j = i + +d;
  if (i < 0 || j < 0 || j >= lay.o.length) return;
  [lay.o[i], lay.o[j]] = [lay.o[j], lay.o[i]];
  bkLaySave(lay);
};
A.bkFlip = ({ k }) => {
  const lay = bkLay();
  lay.off = lay.off.includes(k) ? lay.off.filter(x => x !== k) : lay.off.concat([k]);
  bkLaySave(lay);
};
A.bkLayReset = () => bkLaySave(null);

/* ---------- export ---------- */
A.bkExport = () =>
  openSheet(
    `${sh('Export figures')}<div class="sheet-b"><p class="small muted">A spreadsheet of your figures, with how each is counted at the top. No client's or lead's name is in it.${bkSample() ? ' These are the sample figures, and the file says so.' : ''}</p><button class="crow" data-act="bkCsv" data-u="w"><span class="grow"><b>The last 12 weeks</b><span class="small muted" style="display:block">A row a week</span></span>${ic('upload')}</button><button class="crow" data-act="bkCsv" data-u="m"><span class="grow"><b>The last 12 months</b><span class="small muted" style="display:block">A row a month</span></span>${ic('upload')}</button><button class="crow" data-act="bkCsvSrc"><span class="grow"><b>Where leads came from</b><span class="small muted" style="display:block">${esc(periodRange(bkPeriod(), today()).label)}</span></span>${ic('upload')}</button></div>`,
    true,
  );
A.bkCsv = ({ u }) => {
  const m = bkModel(),
    rs = seriesRanges(u === 'm' ? 'm' : 'w', m.t),
    vals = rs.map(r => bkCount(m.input, r, m.sample));
  saveFile(
    'ember-figures-' + (u === 'm' ? 'months' : 'weeks') + '.csv',
    figuresCsv(rs, vals, { cur: m.set.cur, sample: m.sample }),
    'text/csv',
  );
};
A.bkCsvSrc = () => {
  const m = bkModel();
  saveFile('ember-lead-sources.csv', sourcesCsv((m.v.leads && m.v.leads.src) || {}, bkSrcName), 'text/csv');
};

/* ---------- the strip on the Coaching half: four figures the coach picks ---------- */
const BK_STRIP0 = ['leads', 'newc', 'active', 'reply'],
  BK_STRIP_MAX = 4;
/* the strip's figures as chosen, known ones only */
function bkStripKeys() {
  return (Array.isArray(bkRec().strip) ? bkRec().strip : BK_STRIP0).filter(k => figOf(k)).slice(0, BK_STRIP_MAX);
}
function bkStrip() {
  if (!bkOn()) return '';
  const m = bkModel('tm'),
    figs = bkStripKeys()
      .map(figOf)
      .filter(f => m.v[f.k] && (m.v[f.k].v != null || m.v[f.k].of != null) && !(f.kind === 'money' && isNative()));
  // the sample lives on the Business half only, never beside the Coaching half's real counts
  if (!figs.length || m.sample) return '';
  return `<div class="bk-strip" id="bkStrip">${figs
    .map(
      f =>
        `<button class="bk-st" data-act="cmHalf" data-h="b"><span class="tiny muted">${esc(f.n)}</span><b class="tn">${esc(figText(f, m.v[f.k], m.set.cur))}</b>${bkGradePill(m.g[f.k])}</button>`,
    )
    .join('')}</div><p class="tiny muted bk-stn">${esc(m.r.label)}</p>`;
}
