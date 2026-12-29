// @ts-check
// Coach Command's Business half: its rules, so they can be tested on their own. The screens are in 08vr-bizcmd.js.
//
// Every figure here has one definition (BIZ_FIGS, the words shown under it on its page and at the top of an
// export), is counted by rules and never by Ember AI, and is graded only against a target the coach typed. A rate
// with fewer than five in its bottom line is said as a count ("3 of 4") and not graded; a figure with nothing
// behind it is not drawn. Nothing here reads a client's diary: it is handed the coach's own links, the record of
// former clients, applications, the coach's own leads, clients kept by hand and check-in rows, as the coach's app
// already holds them. Samples and the coach's own "You" client are never counted.
//
// The figures that need Sales (calls, show and close rate, cash) and Money (fees, recurring income, renewals)
// are defined here already, so their words exist in one place, and are drawn only once there is something
// behind them: `live` says which can be counted today.

/** @typedef {'count' | 'rate' | 'money'} FigKind */
/**
 * @typedef {{ k: string, n: string, kind: FigKind, dir: 1 | -1, how: string, by: 'Counted' | 'Tapped' | 'Typed',
 *   from: string, live: boolean, state?: boolean, ahead?: boolean, unit?: string }} Fig
 */

/** The figures, in the order their tiles are drawn. `dir` -1 is "at most" (churn). `state` is a level on a day. */
export const BIZ_FIGS = /** @type {Fig[]} */ ([
  {
    k: 'leads',
    n: 'Leads in',
    kind: 'count',
    dir: 1,
    by: 'Counted',
    from: 'Sales',
    live: true,
    how: 'People who enquired in the period: an application to your page or a lead you added. A lead made from an application counts once.',
  },
  {
    k: 'calls',
    n: 'Calls booked',
    kind: 'count',
    dir: 1,
    by: 'Counted',
    from: 'Sales',
    live: false,
    how: 'First sales calls booked in the period, dated by the day of booking. A call moved or rebooked by the same lead is one booking.',
  },
  {
    k: 'show',
    n: 'Show rate',
    kind: 'rate',
    dir: 1,
    by: 'Tapped',
    from: 'Sales',
    live: false,
    how: 'Showed out of showed and no-shows, over calls whose time fell in the period. A call cancelled or moved before it started is left out.',
  },
  {
    k: 'close',
    n: 'Close rate',
    kind: 'rate',
    dir: 1,
    by: 'Tapped',
    from: 'Sales',
    live: false,
    how: 'Leads won out of leads whose first call showed. A lead counts once however many calls it took.',
  },
  {
    k: 'cash',
    n: 'Cash collected',
    kind: 'money',
    dir: 1,
    by: 'Typed',
    from: 'Sales and Finance',
    live: false,
    how: 'Payments entered with a date in the period, less refunds dated in it, as typed. Ember adds or takes off no VAT.',
  },
  {
    k: 'contracted',
    n: 'Cash contracted',
    kind: 'money',
    dir: 1,
    by: 'Typed',
    from: 'Sales',
    live: false,
    how: 'The whole amount agreed on each sale won in the period, as the closer typed it.',
  },
  {
    k: 'newc',
    n: 'New clients',
    kind: 'count',
    dir: 1,
    by: 'Counted',
    from: 'Clients',
    live: true,
    how: 'Clients whose coaching started in the period: an invitation accepted, or a client you keep by hand was added. Sample clients and You never count.',
  },
  {
    k: 'active',
    n: 'Active clients',
    kind: 'count',
    dir: 1,
    by: 'Counted',
    from: 'Clients',
    live: true,
    state: true,
    how: 'Clients on the last day of the period whose coaching had not ended. Someone who stopped sharing counts until you end it; an invitation not yet accepted does not.',
  },
  {
    k: 'mrr',
    n: 'Recurring income',
    kind: 'money',
    dir: 1,
    by: 'Typed',
    from: 'Finance',
    live: false,
    state: true,
    how: "Each active client's fee as a monthly amount, added up on the last day of the period. A client with no fee entered is left out, and the figure says how many.",
  },
  {
    k: 'renew',
    n: 'Renewals due',
    kind: 'count',
    dir: 1,
    by: 'Typed',
    from: 'Finance',
    live: false,
    ahead: true,
    how: 'Active clients whose renewal date falls in the next 30 days. A look ahead: it does not follow the period.',
  },
  {
    k: 'churn',
    n: 'Churn',
    kind: 'rate',
    dir: -1,
    by: 'Counted',
    from: 'Clients',
    live: true,
    how: 'Clients whose coaching ended in the period, out of active clients on its first day. Stopping sharing is not churn.',
  },
  {
    k: 'acv',
    n: 'Average client value',
    kind: 'money',
    dir: 1,
    by: 'Typed',
    from: 'Finance',
    live: false,
    state: true,
    how: 'Recurring income divided by active clients with a fee: the average monthly fee. Not a lifetime value.',
  },
  {
    k: 'reply',
    n: 'Replies within a day',
    kind: 'rate',
    dir: 1,
    by: 'Counted',
    from: 'Clients',
    live: true,
    how: 'Check-ins and forms that came in during the period and had your reply within 24 hours, out of all that came in.',
  },
]);
export const figOf = (/** @type {string} */ k) => BIZ_FIGS.find(f => f.k === k) || null;

/** The fewest in a rate's bottom line before it is shown as a percentage and graded. */
export const RATE_MIN = 5;

/* ---------- dates: plain YYYY-MM-DD keys, Monday to Sunday ---------- */
const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
const key = (/** @type {Date} */ d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const dt = (/** @type {string} */ k) => new Date(k + 'T00:00:00Z');
export const bzPlus = (/** @type {string} */ k, /** @type {number} */ n) => key(new Date(dt(k).getTime() + n * 864e5));
const wd = (/** @type {string} */ k) => (dt(k).getUTCDay() + 6) % 7; // 0 Monday … 6 Sunday
export const bzMonday = (/** @type {string} */ k) => bzPlus(k, -wd(k));
const monthStart = (/** @type {string} */ k) => k.slice(0, 8) + '01';
const monthEnd = (/** @type {string} */ k) => {
  const d = dt(monthStart(k));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return bzPlus(key(d), -1);
};
const addMonths = (/** @type {string} */ k, /** @type {number} */ n) => {
  const d = dt(monthStart(k));
  d.setUTCMonth(d.getUTCMonth() + n);
  return key(d);
};
const daysIn = (/** @type {string} */ a, /** @type {string} */ b) =>
  Math.round((dt(b).getTime() - dt(a).getTime()) / 864e5) + 1;
/** Days from a to b, both kept. */
export const bzDays = daysIn;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const short = (/** @type {string} */ k) => +k.slice(8) + ' ' + MON[+k.slice(5, 7) - 1];

/* Making a formatter is far slower than using one, and a coach's page works out hundreds of days each time it is
   drawn, so one is kept for each time zone. */
const DAY_FMT = /** @type {Record<string, Intl.DateTimeFormat>} */ ({});
const dayFmt = (/** @type {string} */ tz) =>
  (DAY_FMT[tz] ||= new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }));

/**
 * The day an instant fell on in the business's own time zone (Europe/Dublin until the owner sets one).
 * @param {string | null | undefined} iso
 * @param {string} [tz]
 */
export function bzDayIn(iso, tz = 'Europe/Dublin') {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const t = Date.parse(iso);
  if (!isFinite(t)) return '';
  try {
    const p = dayFmt(tz).format(new Date(t));
    if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
  } catch (e) {}
  return new Date(t).toISOString().slice(0, 10);
}

/** The periods a coach can choose, in the order the picker lists them. */
export const PERIODS = /** @type {const} */ ([
  ['tw', 'This week'],
  ['lw', 'Last week'],
  ['tm', 'This month'],
  ['lm', 'Last month'],
  ['tq', 'This quarter'],
  ['12w', 'Last 12 weeks'],
  ['12m', 'Last 12 months'],
]);

/**
 * @typedef {{ p: string, from: string, to: string, unit: 'w' | 'm' | 'q' | 'x', label: string, run: boolean }} Range
 */

/**
 * The stretch of days a period covers, from today. A period still running says so (`run`) and is graded by pace.
 * @param {string} p one of PERIODS, or 'x:FROM:TO' for two dates
 * @param {string} t today
 * @returns {Range}
 */
export function periodRange(p, t) {
  if (p.startsWith('x:')) {
    const [, a, b] = p.split(':');
    const from = a <= b ? a : b,
      to = a <= b ? b : a;
    return { p, from, to, unit: 'x', label: short(from) + ' to ' + short(to), run: to >= t && from <= t };
  }
  const m = bzMonday(t);
  if (p === 'lw') {
    const from = bzPlus(m, -7);
    return {
      p,
      from,
      to: bzPlus(from, 6),
      unit: 'w',
      label: 'Last week, ' + short(from) + ' to ' + short(bzPlus(from, 6)),
      run: false,
    };
  }
  if (p === 'tm')
    return {
      p,
      from: monthStart(t),
      to: monthEnd(t),
      unit: 'm',
      label: MONTH[+t.slice(5, 7) - 1] + ' so far',
      run: true,
    };
  if (p === 'lm') {
    const from = addMonths(t, -1);
    return { p, from, to: monthEnd(from), unit: 'm', label: MONTH[+from.slice(5, 7) - 1], run: false };
  }
  if (p === 'tq') {
    const q = Math.floor((+t.slice(5, 7) - 1) / 3),
      from = t.slice(0, 5) + pad(q * 3 + 1) + '-01';
    return { p, from, to: monthEnd(addMonths(from, 2)), unit: 'q', label: 'This quarter so far', run: true };
  }
  if (p === '12w')
    return { p, from: bzPlus(m, -77), to: bzPlus(m, 6), unit: 'x', label: 'The last 12 weeks', run: true };
  if (p === '12m')
    return { p, from: addMonths(t, -11), to: monthEnd(t), unit: 'x', label: 'The last 12 months', run: true };
  return { p: 'tw', from: m, to: bzPlus(m, 6), unit: 'w', label: 'This week so far', run: true };
}

/**
 * The same length of time just before a period: the week before, the month before, the quarter before.
 * @param {Range} r
 * @returns {Range}
 */
export function prevRange(r) {
  if (r.unit === 'm') {
    const from = addMonths(r.from, -1);
    return { p: 'prev', from, to: monthEnd(from), unit: 'm', label: MONTH[+from.slice(5, 7) - 1], run: false };
  }
  if (r.unit === 'q') {
    const from = addMonths(r.from, -3);
    return { p: 'prev', from, to: monthEnd(addMonths(from, 2)), unit: 'q', label: 'The quarter before', run: false };
  }
  const n = daysIn(r.from, r.to),
    to = bzPlus(r.from, -1),
    from = bzPlus(to, -(n - 1));
  return {
    p: 'prev',
    from,
    to,
    unit: r.unit,
    label: r.unit === 'w' ? 'The week before' : 'The ' + n + ' days before',
    run: false,
  };
}

/**
 * Twelve weeks or twelve months ending with the one today is in, oldest first: the bars on a figure's page.
 * @param {'w' | 'm'} unit
 * @param {string} t
 * @param {number} [n]
 * @returns {Range[]}
 */
export function seriesRanges(unit, t, n = 12) {
  /** @type {Range[]} */
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    if (unit === 'm') {
      const from = addMonths(t, -i);
      out.push({ p: 's', from, to: monthEnd(from), unit: 'm', label: MON[+from.slice(5, 7) - 1], run: i === 0 });
    } else {
      const from = bzPlus(bzMonday(t), -7 * i);
      out.push({ p: 's', from, to: bzPlus(from, 6), unit: 'w', label: short(from), run: i === 0 });
    }
  }
  return out;
}

/* ---------- counting ---------- */

/**
 * @typedef {{ id: string, status?: string, accepted_at?: string | null, created_at?: string, self?: boolean }} BizLink
 * @typedef {{ id: string, link_id?: string, name?: string, started_at?: string | null, ended_at: string, why?: string }} BizFormer
 * @typedef {{ id: string, name?: string, created_at: string, src?: string }} BizApp
 * @typedef {{ id: string, n?: string, at?: string, src?: string, app?: string }} BizLead
 * @typedef {{ id: string, name?: string, since?: string }} BizHand
 * @typedef {{ id?: string, kind?: string, created_at: string, feedback?: string, feedback_at?: string | null }} BizCk
 * @typedef {{ links?: BizLink[], former?: BizFormer[], apps?: BizApp[], leads?: BizLead[], hand?: BizHand[],
 *   checkins?: BizCk[], tz?: string }} BizInput
 * @typedef {{ v: number | null, of?: number, n?: number, rows?: { id: string, n: string, d: string, src?: string }[], src?: Record<string, number>, sales?: number, est?: number }} Val
 */

const inR = (/** @type {string} */ d, /** @type {{ from: string, to: string }} */ r) => !!d && d >= r.from && d <= r.to;

/** Who was a client on a day: links accepted by then, former clients whose coaching covered it, clients kept by hand. */
function activeOn(/** @type {BizInput} */ x, /** @type {string} */ d) {
  const tz = x.tz;
  /** @type {{ id: string, n: string, d: string }[]} */
  const out = [];
  for (const l of x.links || []) {
    if (l.self || (l.status !== 'active' && l.status !== 'paused')) continue;
    const s = bzDayIn(l.accepted_at, tz);
    if (s && s <= d) out.push({ id: 'l:' + l.id, n: '', d: s });
  }
  for (const f of x.former || []) {
    const s = bzDayIn(f.started_at, tz),
      e = bzDayIn(f.ended_at, tz);
    if (s && s <= d && e > d) out.push({ id: 'f:' + f.id, n: f.name || '', d: s });
  }
  for (const h of x.hand || []) if (h.since && h.since <= d) out.push({ id: 'h:' + h.id, n: h.name || '', d: h.since });
  return out;
}

/**
 * Every figure that can be counted from what Ember holds, for one stretch of days. Figures Sales and Money will
 * count are left out (not zero), so they are not drawn.
 * @param {BizInput} x
 * @param {{ from: string, to: string }} r
 * @returns {Record<string, Val>}
 */
export function countFigures(x, r) {
  const tz = x.tz;
  /** @type {Record<string, Val>} */
  const out = {};

  // leads in: applications, and the coach's own leads not made from one
  const lr = [
    ...(x.apps || []).map(a => ({ id: 'a:' + a.id, n: a.name || '', d: bzDayIn(a.created_at, tz), src: a.src || '' })),
    ...(x.leads || [])
      .filter(l => !l.app)
      .map(l => ({ id: 'd:' + l.id, n: l.n || '', d: l.at || '', src: l.src || '' })),
  ].filter(e => inR(e.d, r));
  /** @type {Record<string, number>} */
  const src = {};
  for (const e of lr) src[e.src || 'unknown'] = (src[e.src || 'unknown'] || 0) + 1;
  if ((x.apps || []).length || (x.leads || []).length) out.leads = { v: lr.length, rows: lr, src };

  // new clients: coaching that started in the period, whether it is still running or has ended since
  const started = [
    ...(x.links || [])
      .filter(l => !l.self && (l.status === 'active' || l.status === 'paused'))
      .map(l => ({ id: 'l:' + l.id, n: '', d: bzDayIn(l.accepted_at, tz) })),
    ...(x.former || []).map(f => ({ id: 'f:' + f.id, n: f.name || '', d: bzDayIn(f.started_at, tz) })),
    ...(x.hand || []).map(h => ({ id: 'h:' + h.id, n: h.name || '', d: h.since || '' })),
  ];
  const everClient = started.some(e => e.d);
  if (everClient) out.newc = { v: started.filter(e => inR(e.d, r)).length, rows: started.filter(e => inR(e.d, r)) };

  // active clients on the last day of the period (today, while it runs)
  if (everClient) {
    const a = activeOn(x, r.to);
    out.active = { v: a.length, rows: a };
  }

  // churn: ended in the period, out of active on its first day
  const ended = (x.former || [])
    .filter(f => f.why !== 'self')
    .map(f => ({ id: 'f:' + f.id, n: f.name || '', d: bzDayIn(f.ended_at, tz) }))
    .filter(e => inR(e.d, r));
  if (everClient) {
    const base = activeOn(x, bzPlus(r.from, -1)).length;
    if (base || ended.length)
      out.churn = { v: base ? ended.length / base : null, n: ended.length, of: base, rows: ended };
  }

  // replies within a day: check-ins and forms that came in during the period
  const ck = (x.checkins || []).filter(
    k => k.kind !== 'self' && k.kind !== 'agree' && inR(bzDayIn(k.created_at, tz), r),
  );
  if (ck.length) {
    const fast = ck.filter(
      k => k.feedback && k.feedback_at && Date.parse(k.feedback_at) - Date.parse(k.created_at) <= 864e5,
    ).length;
    out.reply = { v: fast / ck.length, n: fast, of: ck.length };
  }
  return out;
}

/* ---------- targets and grading ---------- */

/**
 * @typedef {{ k: string, per: 'w' | 'm', v: number, from: string }} Target
 * @typedef {{ on: number, close: number, days: number[], tz: string, cur: string }} BizSet
 */

/** Until the owner changes them: On target at 100%, Close from 80%, Monday to Friday, Dublin, euro. */
export const BIZ_SET0 = /** @type {BizSet} */ ({
  on: 100,
  close: 80,
  days: [0, 1, 2, 3, 4],
  tz: 'Europe/Dublin',
  cur: 'EUR',
});

/** A time zone the browser itself knows ("Europe/Dublin"), never a made-up one. */
export function tzOk(/** @type {unknown} */ tz) {
  if (typeof tz !== 'string' || tz.length > 40 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Settings as kept, cleaned: thresholds between 1 and 200 with Close under On target, working days 0-6. */
export function setClean(/** @type {any} */ s) {
  const o = { ...BIZ_SET0 };
  if (!s || typeof s !== 'object') return o;
  const on = Math.round(+s.on),
    cl = Math.round(+s.close);
  if (on >= 1 && on <= 200) o.on = on;
  // Close always sits under On target: a Close at or above it is held just under, never thrown away
  if (cl >= 1) o.close = Math.min(cl, o.on - 1);
  else if (o.close >= o.on) o.close = Math.max(1, o.on - 1);
  o.close = Math.max(1, o.close);
  if (Array.isArray(s.days)) {
    const d = [...new Set(s.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
    if (d.length) o.days = d;
  }
  if (tzOk(s.tz)) o.tz = s.tz;
  if (typeof s.cur === 'string' && /^[A-Z]{3}$/.test(s.cur)) o.cur = s.cur;
  return o;
}

/**
 * Targets as kept, cleaned: known figures, a week or a month, a number of 0 or more, a start day. A rate's target
 * is a percentage (0 to 100). The newest 200 are kept.
 * @param {any} list
 * @returns {Target[]}
 */
export function targetsClean(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      t =>
        t &&
        figOf(t.k) &&
        (t.per === 'w' || t.per === 'm') &&
        isFinite(+t.v) &&
        +t.v >= 0 &&
        /^\d{4}-\d{2}-\d{2}$/.test(t.from),
    )
    .map(t => ({ k: t.k, per: t.per, v: figOf(t.k)?.kind === 'rate' ? Math.min(100, +t.v) : +t.v, from: t.from }))
    .slice(-200);
}

/**
 * The target that held for a figure and a kind of period on a day: the newest one that had started by then.
 * @param {Target[]} tg
 * @param {string} k
 * @param {'w' | 'm'} per
 * @param {string} d
 */
export function targetAt(tg, k, per, d) {
  let best = /** @type {Target | null} */ (null);
  for (const t of tg) if (t.k === k && t.per === per && t.from <= d && (!best || t.from >= best.from)) best = t;
  return best && best.v > 0 ? best.v : best && best.v === 0 && figOf(k)?.dir === -1 ? 0 : null;
}

/** The newest target set for a figure and a kind of period, whether it has started or not. */
export function targetLatest(/** @type {Target[]} */ tg, /** @type {string} */ k, /** @type {'w' | 'm'} */ per) {
  let best = /** @type {Target | null} */ (null);
  for (const t of tg) if (t.k === k && t.per === per && (!best || t.from >= best.from)) best = t;
  return best;
}

/**
 * A target typed in. The first counts from this period. A change to one that has already graded a whole period
 * counts from the next, so that period keeps its grade; a target that has not yet seen a period end (set this
 * period, or waiting for the next) is simply corrected in place.
 * @param {Target[]} tg
 * @param {string} k
 * @param {'w' | 'm'} per
 * @param {number} v
 * @param {string} now the first day of the period running
 * @param {string} next the first day of the next one
 * @returns {Target[]}
 */
export function targetPut(tg, k, per, v, now, next) {
  const last = targetLatest(tg, k, per);
  if (last && last.v === v) return tg;
  if (!last) return v ? tg.concat([{ k, per, v, from: now }]) : tg;
  if (last.from >= now) return tg.map(t => (t === last ? { ...t, v } : t));
  return tg.concat([{ k, per, v, from: next }]);
}

/** Working days from a to b, both kept, by the business's working days (0 Monday). */
function workDays(/** @type {string} */ a, /** @type {string} */ b, /** @type {number[]} */ days) {
  let n = 0;
  for (let d = a; d <= b; d = bzPlus(d, 1)) if (days.includes(wd(d))) n++;
  return n;
}

/**
 * What a period is aimed at. A week or month uses its own target; a month's target is shared across a week by its
 * working days, and a week's is added up over the weeks of a month or longer stretch. A rate's target is the same
 * whatever the period. Null when there is none for this stretch.
 * @param {Target[]} tg
 * @param {Fig} f
 * @param {Range} r
 * @param {BizSet} set
 */
export function targetFor(tg, f, r, set) {
  if (f.ahead) return null;
  const w = targetAt(tg, f.k, 'w', r.from),
    m = targetAt(tg, f.k, 'm', r.from);
  if (f.kind === 'rate' || f.state) {
    const v = r.unit === 'w' ? (w ?? m) : (m ?? w);
    return v == null ? null : v;
  }
  if (r.unit === 'w') {
    if (w != null) return w;
    if (m == null) return null;
    const all = workDays(monthStart(r.from), monthEnd(r.from), set.days);
    return all ? Math.round((m * workDays(r.from, r.to, set.days)) / all) : null;
  }
  if (r.unit === 'm' && m != null) return m;
  if (r.unit === 'q' && m != null) return m * 3;
  if (w != null) return Math.round((w * daysIn(r.from, r.to)) / 7);
  if (m != null) return Math.round((m * daysIn(r.from, r.to)) / 30.44);
  return null;
}

/**
 * The share of a running period's working days that have passed, today counted as half gone. 1 for a period that
 * has ended.
 * @param {Range} r
 * @param {string} t
 * @param {BizSet} set
 */
export function paceShare(r, t, set) {
  if (!r.run || t > r.to) return 1;
  const all = workDays(r.from, r.to, set.days);
  if (!all) return 1;
  const gone = workDays(r.from, bzPlus(t, -1), set.days) + (set.days.includes(wd(t)) ? 0.5 : 0);
  return Math.max(0.05, Math.min(1, gone / all));
}

/** @typedef {'ok' | 'mid' | 'low'} Grade */
export const GRADE_WORD = { ok: 'On target', mid: 'Close', low: 'Behind' };

/**
 * On target at the owner's first threshold or better, Close from the second, Behind under it; the other way round
 * for a figure that should stay low. A rate under RATE_MIN in its bottom line, a figure with no target, and a
 * state on a day are graded as they stand; a count or money in a running period against its target scaled by pace.
 * @param {Fig} f
 * @param {Val | undefined} val
 * @param {number | null} target
 * @param {{ share?: number, set?: BizSet }} [o]
 * @returns {Grade | null}
 */
export function gradeOf(f, val, target, o = {}) {
  if (!val || val.v == null || target == null) return null;
  if (f.kind === 'rate' && (val.of || 0) < RATE_MIN) return null;
  const set = o.set || BIZ_SET0;
  const v = f.kind === 'rate' ? val.v * 100 : val.v,
    aim = f.kind === 'rate' || f.state ? target : target * (o.share ?? 1);
  let pct;
  if (f.dir === 1) pct = aim > 0 ? (v / aim) * 100 : 100;
  else pct = v <= aim ? 100 : aim > 0 ? (aim / v) * 100 : 0;
  return pct >= set.on ? 'ok' : pct >= set.close ? 'mid' : 'low';
}

/**
 * Where a count is heading by the end of a running period, from its pace so far. Null once it is over, for a rate
 * and for a state.
 * @param {Fig} f
 * @param {Val | undefined} val
 * @param {number} share
 */
export function onPace(f, val, share) {
  if (!val || val.v == null || f.kind === 'rate' || f.state || share >= 1) return null;
  return Math.round(val.v / share);
}

/* ---------- words ---------- */

/**
 * A figure as it is shown on its tile: a count, a sum of money, a percentage, or "3 of 4" for a rate with too few
 * behind it.
 * @param {Fig} f
 * @param {Val | undefined} val
 * @param {string} [cur]
 */
export function figText(f, val, cur = 'EUR') {
  if (!val || val.v == null) return val && val.of != null ? val.n + ' of ' + val.of : '';
  if (f.kind === 'rate') return (val.of || 0) < RATE_MIN ? val.n + ' of ' + val.of : Math.round(val.v * 100) + '%';
  if (f.kind === 'money') return bkMoney(val.v, cur);
  return val.v.toLocaleString('en-IE');
}
/** @param {number} v @param {string} [cur] */
export function bkMoney(v, cur = 'EUR') {
  const sym = { EUR: '€', GBP: '£', USD: '$', AED: 'AED ' }[cur] || cur + ' ';
  return (v < 0 ? '-' : '') + sym + Math.round(Math.abs(v)).toLocaleString('en-IE');
}
/** What is behind a figure, under it on the tile: "7 of 9", or nothing. */
export function figSub(/** @type {Fig} */ f, /** @type {Val | undefined} */ val) {
  if (!val) return '';
  if (f.kind === 'rate' && val.of != null)
    return (val.of || 0) < RATE_MIN ? 'Too few for a rate' : val.n + ' of ' + val.of;
  return '';
}

/**
 * The figure against the period before, under its tile: "from 8". Nothing when there was nothing before; no
 * percentage, since a change in a small number says little.
 * @param {Fig} f
 * @param {Val | undefined} now
 * @param {Val | undefined} was
 * @param {string} [cur]
 */
export function vsText(f, now, was, cur) {
  if (!was || was.v == null || !now || now.v == null) return '';
  if (f.kind === 'rate' && ((was.of || 0) < RATE_MIN || (now.of || 0) < RATE_MIN)) return '';
  return 'from ' + figText(f, was, cur);
}

const plural = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) =>
  n.toLocaleString('en-IE') + ' ' + (n === 1 ? one : many);

/** A target or a pace written as the figure is: "€18,860", "1,159", "40%". */
export function bzAmount(/** @type {Fig} */ f, /** @type {number} */ v, cur = 'EUR') {
  if (f.kind === 'rate') return Math.round(v) + '%';
  if (f.kind === 'money') return bkMoney(v, cur);
  return v.toLocaleString('en-IE');
}

/**
 * The Sales area's figures (one row of sales_figures, and its rows by source) laid over what the device counted.
 * Leads come from Sales alone once it is in use, since Sales carries the coach's older list in. Show rate counts
 * only no-shows against it (decision 3); close rate is leads won of leads whose first call showed. Money keys a
 * setter's seat cannot see are absent, and an absent figure is not drawn. Cash collected is Money's, never Sales'.
 * @param {Record<string, Val>} v
 * @param {any} row
 * @param {any[]} [bySrc]
 * @returns {Record<string, Val>}
 */
export function salesMerge(v, row, bySrc = []) {
  if (!row || typeof row !== 'object') return v;
  const out = { ...v };
  const n = (/** @type {unknown} */ x) =>
    x == null || !isFinite(+(/** @type {any} */ (x))) ? null : +(/** @type {any} */ (x));
  /** @type {Record<string, number>} */
  const src = {};
  for (const r of bySrc || [])
    if (r && n(r.leads)) src[r.k || 'unknown'] = (src[r.k || 'unknown'] || 0) + (n(r.leads) || 0);
  if (n(row.leads) != null) out.leads = { v: n(row.leads), src, sales: 1 };
  if (n(row.booked) != null) out.calls = { v: n(row.booked) };
  // showed out of showed and no shows, as the Sales report says it: a call with no answer yet, or still to
  // come, is in neither
  const sh = n(row.showed),
    no = n(row.noshow);
  if (sh != null && no != null && sh + no > 0) out.show = { v: sh / (sh + no), n: sh, of: sh + no };
  const wn = n(row.wonOfShowed),
    of = n(row.showedLeads);
  if (wn != null && of) out.close = { v: wn / of, n: wn, of };
  if (n(row.contracted) != null) out.contracted = { v: n(row.contracted) };
  return out;
}

/**
 * From lead to client, as the Sales area counted the period (sales_figures' row): leads in, contacted, calls booked,
 * calls showed, won. Each step is what happened in the period, not only to the leads who came in it, so a step can
 * be larger than the one before; a share of the step before is given only where it is not, and only from
 * RATE_MIN up. Null when Sales has nothing for the period.
 * @param {any} row
 * @returns {{ k: string, n: string, v: number, pct: number | null }[] | null}
 */
export function funnelOf(row) {
  if (!row || typeof row !== 'object') return null;
  const steps = [
    ['leads', 'Leads in'],
    ['contacted', 'Contacted'],
    ['booked', 'Calls booked'],
    ['showed', 'Calls showed'],
    ['won', 'Won'],
  ];
  /** @type {{ k: string, n: string, v: number, pct: number | null }[]} */
  const out = [];
  let prev = /** @type {number | null} */ (null);
  for (const [k, n] of steps) {
    const x = row[k];
    if (x == null || !isFinite(+x) || +x < 0) {
      prev = null;
      continue;
    }
    const v = Math.round(+x);
    out.push({ k, n, v, pct: prev != null && prev >= RATE_MIN && v <= prev ? v / prev : null });
    prev = v;
  }
  return out.length && out.some(s => s.v > 0) ? out : null;
}

/**
 * The period in one line, made by rules from the counts in a fixed order: enquiries, clients, then what slipped
 * against a target. Only what was counted is said.
 * @param {Record<string, Val>} v
 * @param {Record<string, Grade | null>} g
 * @param {{ cur?: string, run?: boolean }} [o]
 */
export function bizLine(v, g, o = {}) {
  const parts = [];
  const so = o.run ? ' so far' : '';
  if (v.leads) parts.push(plural(v.leads.v || 0, 'lead', 'leads') + ' in' + so);
  if (v.calls && v.calls.v != null) parts.push(plural(v.calls.v, 'call', 'calls') + ' booked');
  if (v.newc && v.newc.v) parts.push(plural(v.newc.v, 'new client', 'new clients'));
  if (v.cash && v.cash.v != null) parts.push(bkMoney(v.cash.v, o.cur) + ' collected');
  if (v.churn && v.churn.n) parts.push(plural(v.churn.n, 'client', 'clients') + ' left');
  let s = parts.length ? parts.join(', ').replace(/^./, c => c.toUpperCase()) + '.' : '';
  if (v.active && v.active.v != null) s += (s ? ' ' : '') + plural(v.active.v, 'active client', 'active clients') + '.';
  const low = BIZ_FIGS.filter(f => g[f.k] === 'low').map(f => f.n.toLowerCase());
  if (low.length)
    s +=
      ' Behind target on ' +
      (low.length < 2 ? low[0] : low.slice(0, -1).join(', ') + ' and ' + low[low.length - 1]) +
      '.';
  else if (Object.values(g).some(x => x)) {
    const ok = Object.values(g).filter(x => x === 'ok').length;
    if (ok && !Object.values(g).some(x => x === 'mid')) s += ' On target on everything with a target.';
  }
  return s.trim() || 'Nothing to count yet for this period.';
}

/* ---------- export ---------- */
const cell = (/** @type {unknown} */ x) => {
  const s = String(x ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
/**
 * The figures as a CSV: each figure's definition at the top, then a row a period. No person's name is in it.
 * @param {Range[]} ranges
 * @param {Record<string, Val>[]} vals one for each range
 * @param {{ cur?: string, sample?: boolean }} [o]
 */
export function figuresCsv(ranges, vals, o = {}) {
  const figs = BIZ_FIGS.filter(f => vals.some(v => v[f.k]));
  const lines = [];
  if (o.sample) lines.push(cell('Sample figures, made up to show the layout. Not your business.'));
  for (const f of figs) lines.push(cell(f.n + ': ' + f.how + ' (' + f.by + ')'));
  lines.push('');
  lines.push(['From', 'To', ...figs.map(f => f.n)].map(cell).join(','));
  ranges.forEach((r, i) => {
    const row = figs.map(f => {
      const v = vals[i][f.k];
      if (!v || v.v == null) return '';
      if (f.kind === 'rate') return (v.of || 0) < RATE_MIN ? v.n + ' of ' + v.of : Math.round(v.v * 1000) / 10 + '%';
      return f.kind === 'money' ? Math.round(v.v) : v.v;
    });
    lines.push([r.from, r.to, ...row].map(cell).join(','));
  });
  return lines.join('\n') + '\n';
}
/**
 * Leads by where they came from, as a CSV.
 * @param {Record<string, number>} src
 * @param {(k: string) => string} name
 */
export function sourcesCsv(src, name) {
  return (
    ['Source', 'Leads'].join(',') +
    '\n' +
    Object.entries(src)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => [cell(name(k)), n].join(','))
      .join('\n') +
    '\n'
  );
}

/* ---------- a sample business, to see the half working before there is anything real ---------- */

/**
 * Made-up figures for every tile, the same for the same day, so a coach can see the layout. Marked Sample
 * wherever it is drawn; never stored, sent or mixed with a real figure.
 * @param {{ from: string, to: string, unit: string }} r
 * @returns {Record<string, Val>}
 */
export function sampleFigures(r) {
  let seed = 0;
  for (const ch of r.from + r.to) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return (seed >>> 8) / 16777216;
  };
  const weeks = Math.max(1, daysIn(r.from, r.to) / 7);
  const n = (/** @type {number} */ base) => Math.max(0, Math.round(base * weeks * (0.75 + rnd() * 0.5)));
  const leads = n(18),
    calls = Math.min(leads, n(11)),
    due = Math.max(1, Math.round(calls * 0.85)),
    showed = Math.round(due * (0.7 + rnd() * 0.2)),
    won = Math.round(showed * (0.3 + rnd() * 0.2)),
    active = 40 + Math.round(rnd() * 10),
    base = active - 1;
  const left = Math.round(rnd() * 2 * Math.min(4, weeks / 2));
  const src = { social: Math.round(leads * 0.5), friend: Math.round(leads * 0.22), bio: Math.round(leads * 0.16) };
  // @ts-ignore
  src.search = leads - src.social - src.friend - src.bio;
  return {
    leads: { v: leads, src },
    calls: { v: calls },
    show: { v: showed / due, n: showed, of: due },
    close: { v: showed ? won / showed : 0, n: won, of: showed },
    cash: { v: won * 1050 + n(400) },
    contracted: { v: won * 1500 },
    newc: { v: won },
    active: { v: active },
    mrr: { v: active * 149 },
    renew: { v: 5 },
    churn: { v: base ? left / base : 0, n: left, of: base },
    acv: { v: 149 },
    reply: { v: 0.86, n: 31, of: 36 },
  };
}

/* ---------- the Money area's figures ---------- */

/**
 * Money's figures (the rows of money_figures for one stretch of days, asked for with no grouping, so every row
 * carries the period's first day as its bucket) laid over the rest. Cash collected is every
 * payment dated in the period less refunds, whoever typed it: Sales' payments, Money's own and Stripe's, so it is
 * the one figure for money in on every screen. Only amounts in the business's own currency are used; an amount
 * kept in another currency is not converted, and is not drawn. A figure Money left out (nothing behind it) is not
 * drawn either. Average client value under five paying clients is marked as an estimate.
 * @param {Record<string, Val>} v
 * @param {any[]} rows
 * @param {string} [cur]
 * @returns {Record<string, Val>}
 */
export function moneyMerge(v, rows, cur = 'EUR') {
  if (!Array.isArray(rows) || !rows.length) return v;
  const out = { ...v };
  const one = (/** @type {string} */ key, /** @type {boolean} */ money) =>
    rows.find(
      r =>
        r &&
        r.key === key &&
        (!money || String(r.currency || '').toUpperCase() === cur) &&
        r.value != null &&
        isFinite(+r.value),
    );
  const cash = one('cash_collected', true);
  if (cash) out.cash = { v: +cash.value, n: cash.n ?? undefined };
  const mrr = one('mrr', true);
  if (mrr) out.mrr = { v: +mrr.value, n: mrr.n ?? undefined };
  const due = one('renewals_due_30', false);
  if (due) out.renew = { v: +due.value };
  const acv = one('avg_client_value', true);
  if (acv) out.acv = { v: +acv.value, n: acv.n ?? undefined, est: acv.left_out === 'estimate' ? 1 : undefined };
  return out;
}
