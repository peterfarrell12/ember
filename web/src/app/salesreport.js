// @ts-check
/* The Sales report's rules. Every figure is defined once, in the database's sales_figures: this file only
   lays its rows out (a funnel, three rates, the money, a table by source or by person) and says them in
   words. A rate with fewer than five behind it is shown as "3 of 4" and never as a percentage (RATE_MIN,
   the same line Coach Command holds to). Nothing here names a lead.

   figuresLocal is sales_figures for the in-memory workspace behind the sample pipeline and the browser
   tests; it must count the way the database does, and web/test/salesreport.test.mjs holds it to the same
   cases as supabase/tests/sales.sql. */
import { RATE_MIN, PERIODS, periodRange, prevRange } from './bizkpi.js';
import { workMins, minsWords, replySet } from './salescalls.js';

/** The periods the report offers: Coach Command's own, so a week means the same on both pages. */
export const SR_PERIODS = PERIODS.filter(([k]) => ['tw', 'lw', 'tm', 'lm', 'tq', '12w'].includes(k));

/** The period and the one before it. @param {string} p @param {string} today */
export function srRanges(p, today) {
  const r = periodRange(SR_PERIODS.some(([k]) => k === p) ? p : 'tm', today);
  return { r, prev: prevRange(r) };
}

const COUNT = [
  'leads',
  'contacted',
  'booked',
  'due',
  'showed',
  'noout',
  'noshow',
  'replied',
  'showedLeads',
  'wonOfShowed',
  'won',
];
const MONEY = ['contracted', 'collected', 'refunds', 'pipeline'];
const num = (/** @type {unknown} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * One row for the whole workspace out of a set of rows (the rows by source add up to it). Money keys are
 * there only when the rows carried them, so someone who may not see money is given none.
 * @param {any[]} rows
 */
export function srTotal(rows) {
  const list = Array.isArray(rows) ? rows : [],
    out = /** @type {Record<string, any>} */ ({ k: '' });
  for (const k of COUNT) out[k] = list.reduce((n, x) => n + num(x[k]), 0);
  if (list.some(x => 'contracted' in x)) for (const k of MONEY) out[k] = list.reduce((n, x) => n + num(x[k]), 0);
  // a median cannot be added up: one row carries its own, several rows have none for the whole
  if (list.length === 1 && list[0].replyMed != null) out.replyMed = num(list[0].replyMed);
  return out;
}

/**
 * A rate, said honestly: a percentage only with five or more behind it.
 * @param {number} n @param {number} of
 * @returns {{ n: number, of: number, pct: number | null, words: string }}
 */
export function srRate(n, of) {
  const a = num(n),
    b = num(of);
  if (!b) return { n: a, of: 0, pct: null, words: 'Nothing to count yet' };
  if (b < RATE_MIN) return { n: a, of: b, pct: null, words: `${a} of ${b}` };
  const pct = Math.round((a / b) * 100);
  return { n: a, of: b, pct, words: pct + '%' };
}

/** The three rates of a row, each with what it is counted from. @param {any} row */
export function srRates(row) {
  const x = row || {};
  return [
    {
      k: 'contact',
      label: 'Answered',
      ...srRate(x.contacted, x.leads),
      how: 'Of the people who came in, those you have written to, spoken to or booked a call for.',
    },
    {
      k: 'show',
      label: 'Showed up',
      ...srRate(x.showed, num(x.showed) + num(x.noshow)),
      how: 'Of the calls that were due and have an answer, those who showed. A call still to come is not counted.',
    },
    {
      k: 'close',
      label: 'Said yes',
      ...srRate(x.wonOfShowed, x.showedLeads),
      how: 'Of the people whose first call they showed for fell in this period, those who became a sale.',
    },
  ];
}

/**
 * Time to first reply: the median working time from someone coming in to the first thing the team did for
 * them. With fewer than five answered it is a count, never a time.
 * @param {any} row
 * @returns {{ n: number, med: number | null, words: string, sub: string } | null}
 */
export function srReply(row) {
  const x = row || {},
    n = num(x.replied);
  if (!n) return null;
  if (n < RATE_MIN || x.replyMed == null)
    return { n, med: null, words: n + ' answered', sub: n < RATE_MIN ? 'Too few to call a usual time' : '' };
  return { n, med: num(x.replyMed), words: minsWords(x.replyMed), sub: 'The middle of ' + n + ' first replies' };
}

/** The funnel, widest first; each step's share of the first. @param {any} row */
export function srFunnel(row) {
  const x = row || {},
    steps = [
      ['leads', 'Came in'],
      ['contacted', 'Answered'],
      ['booked', 'Calls booked'],
      ['showed', 'Showed up'],
      ['won', 'Said yes'],
    ].map(([k, label]) => ({ k, label, n: num(x[k]) })),
    top = Math.max(1, ...steps.map(s => s.n));
  return steps.map(s => ({ ...s, w: Math.round((s.n / top) * 100) }));
}

/**
 * How a count moved against the period before, in words. Nothing is said when both are nought.
 * @param {number} now @param {number} was
 */
export function srMoved(now, was) {
  const a = num(now),
    b = num(was);
  if (!a && !b) return '';
  if (a === b) return 'the same as before';
  return `${Math.abs(a - b)} ${a > b ? 'more' : 'fewer'} than before`;
}

/**
 * The rows of a breakdown, named and in order: most people first, an unnamed key last.
 * @param {any[]} rows @param {'src' | 'setter' | 'closer'} by @param {(k: string) => string} name
 */
export function srBreak(rows, by, name) {
  return (Array.isArray(rows) ? rows : [])
    .filter(x => COUNT.some(k => num(x[k])) || MONEY.some(k => num(x[k])))
    .map(x => ({
      ...x,
      label: x.k ? name(String(x.k)) : by === 'src' ? 'Not said' : 'Nobody yet',
      rates: srRates(x),
    }))
    .sort((a, b) => (!a.k ? 1 : 0) - (!b.k ? 1 : 0) || num(b.leads) - num(a.leads) || num(b.won) - num(a.won));
}

/** One sentence on the period, made by counting. @param {any} row @param {any} prev @param {string} label */
export function srLine(row, prev, label) {
  const x = row || {};
  if (!COUNT.some(k => num(x[k]))) return `Nothing in the pipeline moved in ${lower(label)}.`;
  const parts = [
    `${num(x.leads)} ${num(x.leads) === 1 ? 'person' : 'people'} came in`,
    `${num(x.booked)} ${num(x.booked) === 1 ? 'call' : 'calls'} booked`,
    `${num(x.won)} said yes`,
  ];
  const moved = prev ? srMoved(x.won, prev.won) : '';
  return `${label}: ${parts.join(', ')}${moved && moved !== 'the same as before' ? ' (' + moved + ')' : ''}.`;
}
/** a label inside a sentence: its first letter small, unless it is a month's name */
export const srLower = (/** @type {string} */ s) =>
  /^(January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(String(s))
    ? String(s)
    : String(s).charAt(0).toLowerCase() + String(s).slice(1);
const lower = srLower;

const cell = (/** @type {unknown} */ v) => {
  const s = String(v == null ? '' : v);
  return /[",\n]/.test(s) || /^[=+\-@]/.test(s)
    ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"'
    : s;
};
/**
 * The report as a CSV: the whole period, then each row of the breakdown. It names sources and the team,
 * never a lead. Money columns are there only when the rows carry money.
 * @param {{ label: string, from: string, to: string }} r @param {any} total @param {any[]} rows
 * @param {string} byWord
 */
export function srCsv(r, total, rows, byWord) {
  const money = total && 'contracted' in total,
    cols = [
      ['leads', 'Came in'],
      ['contacted', 'Answered'],
      ['booked', 'Calls booked'],
      ['due', 'Calls due'],
      ['showed', 'Showed up'],
      ['noout', 'No answer yet'],
      ['noshow', 'No show'],
      ['replied', 'Answered, timed'],
      ['replyMed', 'First reply, working minutes (median)'],
      ['won', 'Said yes'],
      ...(money
        ? [
            ['contracted', 'Agreed'],
            ['collected', 'Collected'],
            ['refunds', 'Refunds'],
          ]
        : []),
    ],
    line = (/** @type {string} */ name, /** @type {any} */ x) =>
      [name, ...cols.map(([k]) => (k === 'replyMed' && (x[k] == null || num(x.replied) < RATE_MIN) ? '' : num(x[k])))]
        .map(cell)
        .join(',');
  return [
    ['Sales report', r.label, r.from, r.to].map(cell).join(','),
    [byWord, ...cols.map(c => c[1])].map(cell).join(','),
    line('Everyone', total || {}),
    ...(rows || []).map(x => line(x.label, x)),
  ].join('\n');
}

/**
 * sales_figures for the in-memory workspace. Days are read in the device's own time zone.
 * @param {{ leads: any[], calls: any[], sales?: any[], pays?: any[] }} db
 * @param {{ from: string, to: string, by?: string, role?: string, me?: string, money?: boolean, now?: number, settings?: any }} o
 */
export function figuresLocal(db, o) {
  const by = o.by || '',
    t0 = new Date(o.from + 'T00:00:00').getTime(),
    t1 = new Date(o.to + 'T00:00:00').getTime() + 864e5,
    now = o.now || Date.now(),
    inT = (/** @type {any} */ at) => {
      const t = at ? new Date(at).getTime() : NaN;
      return t >= t0 && t < t1;
    },
    mine = (/** @type {any} */ x) => o.role === 'owner' || !o.role || [x.setter, x.closer].includes(o.me),
    leadOf = (/** @type {string} */ id) => db.leads.find(l => l.id === id),
    keyOf = (/** @type {any} */ x, /** @type {any} */ l) =>
      by === 'src' ? (l && l.src) || '' : by === 'setter' ? x.setter || '' : by === 'closer' ? x.closer || '' : '',
    ld = db.leads.filter(mine).map(l => ({ ...l, k: keyOf(l, l) })),
    cl = db.calls.filter(c => leadOf(c.lead) && mine(c)).map(c => ({ ...c, k: keyOf(c, leadOf(c.lead)) })),
    sl = (db.sales || [])
      .filter(s => !s.void && leadOf(s.lead) && mine(s))
      .map(s => ({ ...s, k: keyOf(s, leadOf(s.lead)) })),
    first = /** @type {Record<string, any>} */ ({});
  for (const c of cl.filter(c => c.outcome === 'showed').sort((a, b) => String(a.at).localeCompare(String(b.at))))
    if (!first[c.lead]) first[c.lead] = c;
  const shows = Object.values(first),
    keys = [...new Set([...ld, ...cl, ...sl].map(x => x.k))],
    due = (/** @type {any} */ c) => inT(c.at) && !c.cancelledAt,
    rset = replySet(o.settings || {}),
    median = (/** @type {number[]} */ a) => {
      const s = a.slice().sort((p, q) => p - q),
        m = s.length >> 1;
      return !s.length ? null : Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
    },
    rows = keys.map(k => {
      const L = ld.filter(x => x.k === k),
        C = cl.filter(x => x.k === k),
        S = sl.filter(x => x.k === k),
        F = shows.filter(x => x.k === k && inT(x.at)),
        R = L.filter(l => inT(l.at) && l.firstTouch && !l.imported && !l.old),
        P = (db.pays || []).filter(p => S.some(s => s.id === p.sale) && p.on >= o.from && p.on <= o.to),
        row = /** @type {Record<string, any>} */ ({
          k,
          leads: L.filter(l => inT(l.at)).length,
          contacted: L.filter(l => inT(l.at) && l.firstTouch).length,
          booked: C.filter(c => inT(c.bookedAt)).length,
          due: C.filter(due).length,
          showed: C.filter(c => due(c) && c.outcome === 'showed').length,
          noout: C.filter(c => due(c) && !c.outcome && new Date(c.at).getTime() < now).length,
          noshow: C.filter(c => due(c) && c.outcome === 'no_show').length,
          replied: R.length,
          replyMed: median(R.map(l => workMins(l.at, l.firstTouch, rset))),
          showedLeads: F.length,
          wonOfShowed: F.filter(f => sl.some(s => s.lead === f.lead)).length,
          won: S.filter(s => inT(s.wonAt)).length,
        });
      if (o.money !== false) {
        row.contracted = S.filter(s => inT(s.wonAt)).reduce((n, s) => n + num(s.value), 0);
        row.collected = P.reduce((n, p) => n + num(p.amount), 0);
        row.refunds = P.filter(p => p.amount < 0).reduce((n, p) => n + num(p.amount), 0);
        row.pipeline = L.filter(l => ['booked', 'showed', 'offer'].includes(l.kind)).reduce(
          (n, l) => n + num(l.value),
          0,
        );
      }
      return row;
    });
  rows.sort((a, b) => b.leads - a.leads || String(a.k).localeCompare(String(b.k)));
  return { from: o.from, to: o.to, by, tz: '', rows };
}

/* ---------- what stood in the way: lost reasons and objections, counted ---------- */
/**
 * The rows of one list of sales_why, most common first, in the coach's words. A key with no words (a list
 * that has since changed) is left out rather than shown as a code.
 * @param {any} list @param {(k: string) => string} words
 * @returns {{ k: string, n: number, w: string }[]}
 */
export function whyRows(list, words) {
  return (Array.isArray(list) ? list : [])
    .map(x => ({ k: String((x && x.k) || ''), n: Math.max(0, Math.round(Number(x && x.n) || 0)), w: '' }))
    .map(x => ({ ...x, w: words(x.k) || '' }))
    .filter(x => x.w && x.n > 0)
    .sort((a, b) => b.n - a.n || a.w.localeCompare(b.w))
    .slice(0, 8);
}
/**
 * The same counts as plain words to write a post or an email from. It holds counts and the fixed words only:
 * never a lead's name, a note or anything a lead said.
 * @param {{ w: string, n: number }[]} obj @param {{ w: string, n: number }[]} lost @param {string} label the period, "this month"
 */
export function whyBrief(obj, lost, label) {
  const line = (/** @type {{ w: string, n: number }[]} */ rows) =>
    rows
      .slice(0, 4)
      .map(r => `${r.w.toLowerCase()} (${r.n})`)
      .join(', ');
  return [
    obj.length ? `What people raised on calls ${label}: ${line(obj)}.` : '',
    lost.length ? `Why people did not go ahead ${label}: ${line(lost)}.` : '',
    obj.length || lost.length
      ? `Write something that answers "${(obj[0] || lost[0]).w.toLowerCase()}" honestly, with no promise of a result.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
