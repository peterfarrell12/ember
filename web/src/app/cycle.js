// @ts-check
/* Cycle tracking: the rules, worked out on the device from the dates a person logs.

   The record is one document of its own (Store 'meta', 'cycle'), apart from the profile and the days, so that
   nothing which reads those (what a coach is sent, what Ember AI is told, the phone's widgets, usage counts)
   can pick it up by accident:
     on    tracking is switched on
     at    when the person agreed to Ember keeping it; cv the version of the wording they agreed to
     kind  'reg' regular, 'irr' irregular, 'hc' on hormonal contraception, 'none' no periods at the moment.
           Only 'reg' gets predictions and named parts of the cycle.
     len   the cycle length the person gave at set-up, 0 for "not sure"
     ps    the periods, each { s, e, x }: first day, last day ('' while it is still going), x when the last
           day was assumed by Ember and not given by the person
     d     what was logged on a day: { f: flow 1 to 3, s: [symptom keys], n: a note }
     ask   the day "Not yet" was last answered, so the question is not asked twice in a day
     rem   the time of day ('09:00') of a reminder the day before a period is expected, '' for none
     hk    periods are also read from Apple Health (the phone app, with its own permission); a period that
           came from there carries h, and hx holds the first days of periods the person removed while it was
           on, so that the next read does not bring them back
     sat   when the person agreed to share it with their coach; sv the version of that wording. How much is
           shared is not kept here: it is the link's own (share.cycle, 1 or 2), so a new coach starts with nothing

   Everything here is an estimate from a calendar, general guidance and never a diagnosis. It names no fertile
   window and no ovulation day: it is not for contraception or for planning a pregnancy. */

const KEY = /^\d{4}-\d{2}-\d{2}$/;
const utc = key => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
/** A date key moved by n days. @param {string} key @param {number} n */
export const cyAdd = (key, n) => new Date(utc(key) + n * 864e5).toISOString().slice(0, 10);
/** Days from a to b. @param {string} a @param {string} b */
export const cyDiff = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);

export const CY_CONSENT_V = 1;
export const CY_KINDS = /** @type {const} */ ([
  ['reg', 'Regular'],
  ['irr', 'Irregular'],
  ['hc', 'On hormonal contraception'],
  ['none', 'No periods at the moment'],
]);
export const CY_FLOWS = /** @type {const} */ ([
  [1, 'Light'],
  [2, 'Medium'],
  [3, 'Heavy'],
]);
export const CY_SYMPTOMS = /** @type {const} */ ([
  ['cr', 'Cramps'],
  ['bl', 'Bloating'],
  ['hd', 'Headache'],
  ['tb', 'Tender breasts'],
  ['le', 'Low energy'],
  ['cv', 'Cravings'],
  ['ps', 'Poor sleep'],
  ['lm', 'Low mood'],
]);
/** The parts of a cycle: the plain name, then the medical one for the small print. */
export const CY_PARTS = {
  period: ['Period', 'Menstrual phase'],
  after: ['After your period', 'Follicular phase'],
  mid: ['Mid-cycle', 'Ovulatory phase'],
  before: ['Before your period', 'Luteal phase'],
  due: ['Period expected', ''],
};
/** A cycle shorter or longer than this is taken as a gap in the logging, and left out of the sums. */
export const CY_MIN = 15;
export const CY_MAX = 60;
/** A period still going is shown as going for this many days at most; after that Ember assumes it ended. */
export const CY_OPEN_MAX = 10;
const DEF_LEN = 28;
const DEF_PLEN = 5;
/** How many days before a period are shaded on the weight chart. */
export const CY_PRE = 5;

const SYM = new Set(CY_SYMPTOMS.map(s => s[0]));
const isKey = k => typeof k === 'string' && KEY.test(k) && !Number.isNaN(utc(k));
const median = xs => {
  const s = xs.slice().sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/** A record with nothing in it, switched off. */
export const emptyCycle = () => ({
  v: 1,
  on: false,
  at: '',
  cv: 0,
  kind: 'reg',
  len: 0,
  ps: [],
  d: {},
  ask: '',
  sat: '',
  sv: 0,
  rem: '',
  hk: false,
  hx: /** @type {string[]} */ ([]),
});

/**
 * A record made safe to use: only the known fields, dates that are dates, periods in order and not overlapping.
 * @param {any} c
 */
export function cleanCycle(c) {
  const o = emptyCycle();
  if (!c || typeof c !== 'object') return o;
  o.on = !!c.on;
  o.at = typeof c.at === 'string' ? c.at.slice(0, 30) : '';
  o.cv = +c.cv || 0;
  o.kind = CY_KINDS.some(k => k[0] === c.kind) ? c.kind : 'reg';
  const len = Math.round(+c.len || 0);
  o.len = len >= 21 && len <= 45 ? len : 0;
  o.ask = isKey(c.ask) ? c.ask : '';
  o.sat = typeof c.sat === 'string' ? c.sat.slice(0, 30) : '';
  o.sv = +c.sv || 0;
  o.rem = typeof c.rem === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(c.rem) ? c.rem : '';
  o.hk = !!c.hk;
  o.hx = [...new Set((Array.isArray(c.hx) ? c.hx : []).filter(isKey))].sort().slice(-24);
  const ps = (Array.isArray(c.ps) ? c.ps : [])
    .filter(p => p && isKey(p.s))
    .map(p => {
      const e = isKey(p.e) && p.e >= p.s ? (cyDiff(p.s, p.e) > 13 ? cyAdd(p.s, 13) : p.e) : '';
      return /** @type {{ s: string, e: string, x?: number, h?: number }} */ ({
        s: p.s,
        e,
        ...(e && p.x ? { x: 1 } : {}),
        ...(p.h ? { h: 1 } : {}), // it came from Apple Health, and is kept up to date from there
      });
    })
    .sort((a, b) => (a.s < b.s ? -1 : 1));
  for (const p of ps) {
    const last = o.ps[o.ps.length - 1];
    // a period that starts inside the one before, or the day after it, is the same period
    const same = last && (last.e === '' ? cyDiff(last.s, p.s) < CY_OPEN_MAX : p.s <= cyAdd(last.e, 1));
    if (same) {
      if (last.e === '' || p.e === '') {
        last.e = '';
        delete last.x;
      } else if (p.e > last.e) {
        last.e = p.e;
        if (p.x) last.x = 1;
        else delete last.x;
      }
      continue;
    }
    o.ps.push(p);
  }
  // only the newest period can be still going
  o.ps.forEach((p, i) => {
    if (p.e === '' && i < o.ps.length - 1) {
      p.e = cyAdd(p.s, Math.min(DEF_PLEN - 1, Math.max(0, cyDiff(p.s, o.ps[i + 1].s) - 2)));
      p.x = 1;
    }
  });
  if (c.d && typeof c.d === 'object')
    for (const [k, v] of Object.entries(c.d)) {
      if (!isKey(k) || !v || typeof v !== 'object') continue;
      const day = cleanDay(v);
      if (day) o.d[k] = day;
    }
  return o;
}
/** One day's log, or null when there is nothing in it. @param {any} v */
function cleanDay(v) {
  /** @type {{ f?: number, s?: string[], n?: string }} */
  const day = {};
  const f = Math.round(+v.f || 0);
  if (f >= 1 && f <= 3) day.f = f;
  const s = [...new Set((Array.isArray(v.s) ? v.s : []).filter(x => SYM.has(x)))];
  if (s.length) day.s = s;
  const n = typeof v.n === 'string' ? v.n.trim().slice(0, 200) : '';
  if (n) day.n = n;
  return day.f || day.s || day.n ? day : null;
}

/** How long her periods usually last: the middle of those she gave both ends of, else five days. @param {any} c */
export function periodLen(c) {
  const ls = (c.ps || []).filter(p => p.e && !p.x).map(p => cyDiff(p.s, p.e) + 1);
  return ls.length ? median(ls.slice(-6)) : DEF_PLEN;
}

/**
 * The periods with each one's last day settled: one still going runs to today for up to CY_OPEN_MAX days,
 * and past that is taken to have lasted the usual length.
 * @param {any} c @param {string} today
 * @returns {{ s: string, e: string, open: boolean, x: boolean }[]}
 */
export function periods(c, today) {
  const plen = periodLen(c);
  return (c.ps || [])
    .filter(p => p.s <= today)
    .map(p => {
      if (p.e) return { s: p.s, e: p.e, open: false, x: !!p.x };
      const going = cyDiff(p.s, today) < CY_OPEN_MAX;
      return { s: p.s, e: going ? today : cyAdd(p.s, plen - 1), open: going, x: !going };
    });
}

/** The lengths of the cycles between one period's first day and the next, oldest first, gaps left out. @param {any} c */
export function cycleLens(c) {
  const ps = c.ps || [],
    out = [];
  for (let i = 1; i < ps.length; i++) {
    const n = cyDiff(ps[i - 1].s, ps[i].s);
    if (n >= CY_MIN && n <= CY_MAX) out.push(n);
  }
  return out;
}

/**
 * What her cycle is usually like, from the last six cycles logged: typ the middle length, lo and hi the
 * shortest and longest of them, n how many cycles that is based on. With none logged yet it is what she said
 * at set-up, or 28 days.
 * @param {any} c
 */
export function cycleStats(c) {
  const ls = cycleLens(c).slice(-6);
  if (!ls.length) {
    const typ = c.len || DEF_LEN;
    return { n: 0, typ, lo: typ, hi: typ, plen: periodLen(c) };
  }
  return { n: ls.length, typ: median(ls), lo: Math.min(...ls), hi: Math.max(...ls), plen: periodLen(c) };
}

/**
 * When the next period is expected, for regular cycles only: on the likeliest day, from and to the span when
 * her cycles vary (the same day as `on` until two cycles are logged), late the days past the end of the span.
 * @param {any} c @param {string} today
 * @returns {{ on: string, from: string, to: string, n: number, late: number } | null}
 */
export function nextPeriod(c, today) {
  if (!c || c.kind !== 'reg') return null;
  const ps = periods(c, today);
  if (!ps.length) return null;
  const last = ps[ps.length - 1],
    st = cycleStats(c);
  if (cyDiff(last.s, today) > CY_MAX) return null; // too long ago to say anything from
  const on = cyAdd(last.s, st.typ),
    vary = st.n >= 2 && st.hi - st.lo >= 2,
    from = vary ? cyAdd(last.s, st.lo) : on,
    to = vary ? cyAdd(last.s, st.hi) : on;
  return { on, from, to, n: st.n, late: Math.max(0, cyDiff(to, today)) };
}

/**
 * The days ahead a period is expected on, for the calendar: the next three cycles, each the usual length of
 * a period. Nothing once the next one is late, because the days after it cannot be placed.
 * @param {any} c @param {string} today
 * @returns {Set<string>}
 */
export function expectedDays(c, today) {
  const out = new Set(),
    np = nextPeriod(c, today);
  if (!np || np.late > 0) return out;
  const st = cycleStats(c),
    ps = periods(c, today),
    last = ps[ps.length - 1].s;
  for (let k = 1; k <= 3; k++)
    for (let i = 0; i < st.plen; i++) {
      const day = cyAdd(last, k * st.typ + i);
      if (day > today) out.add(day);
    }
  return out;
}

/**
 * Where a day (today or earlier) falls:
 *   p     a period day, pd which day of the period
 *   cd    the day of the cycle, counted from the first day of the last period
 *   part  for regular cycles, the part of the cycle: 'period', 'after', 'mid', 'before', or 'due' once the
 *         expected length has passed with no period logged
 *   est   the part rests on an estimate (the cycle is not over yet, so its length is the usual one)
 * @param {any} c @param {string} date @param {string} today
 * @returns {{ p: boolean, pd: number, cd: number, part: string, est: boolean }}
 */
export function dayInfo(c, date, today) {
  const none = { p: false, pd: 0, cd: 0, part: '', est: false };
  if (!c || date > today) return none;
  const ps = periods(c, today);
  let i = -1;
  for (let j = 0; j < ps.length; j++) if (ps[j].s <= date) i = j;
  if (i < 0) return none;
  const cur = ps[i],
    cd = cyDiff(cur.s, date) + 1,
    p = date <= cur.e,
    pd = p ? cd : 0;
  if (cd > CY_MAX) return none;
  if (c.kind !== 'reg') return { p, pd, cd, part: p ? 'period' : '', est: false };
  const next = ps[i + 1],
    real = next ? cyDiff(cur.s, next.s) : 0,
    known = real >= CY_MIN && real <= CY_MAX,
    len = known ? real : cycleStats(c).typ;
  let part;
  if (p) part = 'period';
  else if (cd > len) part = 'due';
  else {
    const mid = len - 14; // the middle of the cycle sits about two weeks before the next period
    part = cd < mid - 2 ? 'after' : cd <= mid + 2 ? 'mid' : 'before';
  }
  return { p, pd, cd, part, est: !known && !p };
}

/**
 * The few words beside the date: "Period, day 2", "Day 22 · Before your period", "Period expected".
 * Empty when there is nothing to say (no period logged yet, or a kind with no predictions outside a period).
 * @param {any} c @param {string} date @param {string} today
 */
export function cycleWords(c, date, today) {
  if (!c) return '';
  if (date > today) return expectedDays(c, today).has(date) ? 'Period expected' : '';
  const d = dayInfo(c, date, today);
  if (d.p) return 'Period, day ' + d.pd;
  if (!d.cd) return '';
  if (c.kind === 'reg') return 'Day ' + d.cd + ' · ' + CY_PARTS[d.part][0];
  return c.kind === 'irr' ? 'Cycle day ' + d.cd : '';
}

/**
 * What to ask today, if anything: 'start' on the days a period is expected (regular cycles, from the first
 * day of the span to a week past its end), 'end' once a period still going has passed its usual length.
 * Not asked again on a day she answered "Not yet".
 * @param {any} c @param {string} today
 * @returns {'start' | 'end' | ''}
 */
export function dueAsk(c, today) {
  if (!c || !c.on || c.ask === today) return '';
  const ps = periods(c, today),
    last = ps[ps.length - 1];
  if (last && last.open) return cyDiff(last.s, today) + 1 > periodLen(c) ? 'end' : '';
  const np = nextPeriod(c, today);
  return np && today >= np.from && np.late <= 7 ? 'start' : '';
}

/**
 * A period started on a day. A day inside or beside a period already there changes nothing or moves its first
 * day; a start today or in the last few days is still going; an older one is given the usual length.
 * @param {any} c @param {string} date @param {string} today
 */
export function startPeriod(c, date, today) {
  if (!isKey(date) || date > today) return c;
  const plen = periodLen(c),
    ps = (c.ps || []).map(p => ({ ...p }));
  if (ps.some(p => p.s <= date && (p.e === '' ? cyDiff(p.s, date) < CY_OPEN_MAX : date <= p.e))) return c;
  // the one still going is settled first, so two are never open
  for (const p of ps)
    if (p.e === '' && p.s < date) {
      p.e = cyAdd(p.s, Math.max(0, Math.min(plen - 1, cyDiff(p.s, date) - 2)));
      p.x = 1;
    }
  const soon = ps.find(p => p.s > date && cyDiff(date, p.s) <= CY_OPEN_MAX);
  if (soon)
    soon.s = date; // it began earlier than was logged
  else if (cyDiff(date, today) < CY_OPEN_MAX) ps.push({ s: date, e: '' });
  else ps.push({ s: date, e: cyAdd(date, plen - 1), x: 1 });
  return cleanCycle({ ...c, ps, ask: '' });
}
/** The period still going ended on a day. @param {any} c @param {string} date @param {string} today */
export function endPeriod(c, date, today) {
  const ps = (c.ps || []).map(p => ({ ...p })),
    open = ps.find(p => p.e === '');
  if (!open || !isKey(date) || date > today || date < open.s) return c;
  open.e = date;
  delete open.x;
  return cleanCycle({ ...c, ps, ask: '' });
}
/** Change a period's dates (found by its first day), or take it out with no dates. @param {any} c @param {string} was @param {string} [s] @param {string} [e] */
export function setPeriod(c, was, s, e) {
  const ps = (c.ps || []).filter(p => p.s !== was).map(p => ({ ...p }));
  if (s && isKey(s)) ps.push(e && isKey(e) && e >= s ? { s, e } : { s, e: '' });
  return cleanCycle({ ...c, ps });
}

/** Set part of a day's log; a day left with nothing in it is dropped. @param {any} c @param {string} date @param {any} patch */
export function setDay(c, date, patch) {
  if (!isKey(date)) return c;
  const d = { ...(c.d || {}) },
    day = cleanDay({ ...(d[date] || {}), ...patch });
  if (day) d[date] = day;
  else delete d[date];
  return { ...c, d };
}

/**
 * The stretches to shade on a weight chart between two days: 'period' days, and 'pre' the days before each
 * period (CY_PRE of them), when water weight is commonest. The days before a period that has not come yet are
 * shaded up to today, marked est.
 * @param {any} c @param {string} from @param {string} to @param {string} today
 * @returns {{ a: string, b: string, k: 'period' | 'pre', est?: boolean }[]}
 */
export function shadeBands(c, from, to, today) {
  /** @type {{ a: string, b: string, k: 'period' | 'pre', est?: boolean }[]} */
  const out = [];
  if (!c) return out;
  const ps = periods(c, today);
  const push = (a, b, k, est) => {
    if (a < from) a = from;
    if (b > to) b = to;
    if (a <= b) out.push(est ? { a, b, k, est: true } : { a, b, k });
  };
  ps.forEach((p, i) => {
    const prev = ps[i - 1];
    let a = cyAdd(p.s, -CY_PRE);
    if (prev && a <= prev.e) a = cyAdd(prev.e, 1);
    push(a, cyAdd(p.s, -1), 'pre');
    push(p.s, p.e, 'period');
  });
  const np = nextPeriod(c, today),
    last = ps[ps.length - 1];
  if (np && last && !last.open && np.late <= 7) {
    const a = cyAdd(np.on, -CY_PRE);
    if (a <= today && a > last.e) push(a, today, 'pre', true);
  }
  return out;
}

/**
 * The cycles for the list on the Cycle view, newest first: each period's first day, how long the period
 * lasted, and how long the cycle was (0 for the one under way, or where the gap is too long to be one cycle).
 * @param {any} c @param {string} today
 */
export function cycleList(c, today) {
  const ps = periods(c, today);
  return ps
    .map((p, i) => {
      const next = ps[i + 1],
        n = next ? cyDiff(p.s, next.s) : 0;
      return {
        s: p.s,
        e: p.e,
        open: p.open,
        x: p.x,
        plen: cyDiff(p.s, p.e) + 1,
        len: n >= CY_MIN && n <= CY_MAX ? n : 0,
        now: !next,
      };
    })
    .reverse();
}

/**
 * How many days each symptom was logged on since a date, commonest first.
 * @param {any} c @param {string} since
 * @returns {[string, string, number][]} key, label, days
 */
export function symptomCounts(c, since) {
  const n = {};
  for (const [k, v] of Object.entries((c && c.d) || {}))
    if (k >= since) for (const s of v.s || []) n[s] = (n[s] || 0) + 1;
  return CY_SYMPTOMS.filter(s => n[s[0]])
    .map(s => /** @type {[string, string, number]} */ ([s[0], s[1], n[s[0]]]))
    .sort((a, b) => b[2] - a[2]);
}

/** Everything logged, a row a day, for the person's own export. @param {any} c @param {string} today */
export function cycleRows(c, today) {
  const days = new Set(Object.keys((c && c.d) || {}));
  for (const p of periods(c || {}, today)) for (let k = p.s; k <= p.e; k = cyAdd(k, 1)) days.add(k);
  const flow = Object.fromEntries(CY_FLOWS.map(f => [f[0], f[1]])),
    sym = Object.fromEntries(CY_SYMPTOMS.map(s => [s[0], s[1]]));
  return [['Date', 'Period day', 'Flow', 'Symptoms', 'Note']].concat(
    [...days].sort().map(k => {
      const d = (c.d || {})[k] || {},
        info = dayInfo(c, k, today);
      return [
        k,
        info.p ? String(info.pd) : '',
        d.f ? flow[d.f] : '',
        (d.s || []).map(s => sym[s]).join('; '),
        d.n || '',
      ];
    }),
  );
}

/* ---------- sharing with a coach, and what a coach is sent ---------- */

/** The version of the wording a person agrees to before any of it is shared with a coach. */
export const CY_SHARE_V = 1;
/** How much is shared: nothing, where she is and her period days, or those and flow and symptoms. A note never. */
export const CY_LEVELS = /** @type {const} */ ([
  [0, 'Not shared', 'Your coach sees nothing about your cycle, and cannot tell whether you track it'],
  [
    1,
    'Where you are and period days',
    'Which part of your cycle you are in, your period days and the next one expected',
  ],
  [2, 'Also flow and symptoms', 'The same, with the flow and symptoms you log. Never your notes'],
]);
/** A sharing level made safe: 1 or 2, anything else is 0. @param {unknown} v */
export const cyLevel = v => (v === 1 || v === 2 ? v : 0);
/** How far back a coach is sent: about six cycles of periods, and ninety days of symptoms. */
const COACH_BACK = 200;
const COACH_DAYS = 90;

/**
 * What is sent to a coach, cut to the level the person chose. Null when tracking is off or nothing is shared,
 * so a coach's copy looks the same for someone who does not track as for someone who does not share.
 * The reason no estimate is made (irregular, contraception, no periods) is not sent: the coach is told only
 * whether Ember estimates or not. A note is never sent.
 * @param {any} c @param {unknown} level @param {string} today
 */
export function cycleForCoach(c, level, today) {
  const lv = cyLevel(level);
  if (!c || !c.on || !lv || !isKey(today)) return null;
  const rec = cleanCycle(c),
    from = cyAdd(today, -COACH_BACK);
  /** @type {{ lv: number, est: number, len: number, ps: { s: string, e: string, x?: number }[], d?: Record<string, { f?: number, s?: string[] }> }} */
  const out = {
    lv,
    est: rec.kind === 'reg' ? 1 : 0,
    len: rec.kind === 'reg' ? rec.len : 0,
    // first and last day only: where a period came from (Apple Health) is not the coach's to know
    ps: rec.ps
      .filter(p => p.s >= from && p.s <= today)
      .slice(-8)
      .map(p => ({ s: p.s, e: p.e, ...(p.x ? { x: 1 } : {}) })),
  };
  if (lv === 2) {
    const since = cyAdd(today, -COACH_DAYS);
    out.d = {};
    for (const [k, v] of Object.entries(rec.d)) {
      if (k < since || k > today || !(v.f || v.s)) continue;
      out.d[k] = { ...(v.f ? { f: v.f } : {}), ...(v.s ? { s: v.s } : {}) };
    }
  }
  return out;
}

/**
 * The coach's side: what arrived, made into a record the rules above can read. Null when nothing was shared.
 * @param {any} cy
 * @returns {{ lv: number, rec: ReturnType<typeof emptyCycle> } | null}
 */
export function cycleFromCoach(cy) {
  if (!cy || typeof cy !== 'object' || !cyLevel(cy.lv)) return null;
  const rec = cleanCycle({
    on: true,
    kind: cy.est ? 'reg' : 'irr',
    len: cy.len,
    ps: cy.ps,
    d: cy.lv === 2 ? cy.d : {},
  });
  for (const v of Object.values(rec.d)) delete v.n;
  return { lv: cy.lv, rec };
}

/** After this many days with no period logged, the person (and only the person) is told it may be worth a word with a GP. */
export const CY_GAP = 90;
/**
 * Has it been a long time since a period was logged, for someone who expects periods? Never for someone who
 * said they are on hormonal contraception or have no periods at the moment.
 * @param {any} c @param {string} today
 * @returns {number} the days since the last period started, or 0
 */
export function longGap(c, today) {
  if (!c || !c.on || (c.kind !== 'reg' && c.kind !== 'irr')) return 0;
  const ps = periods(c, today),
    last = ps[ps.length - 1];
  if (!last) return 0;
  const n = cyDiff(last.s, today);
  return n > CY_GAP ? n : 0;
}

/**
 * A sample cycle for a sample client, invented from a seed: six cycles of about four weeks, and at level 2 a
 * few symptoms around each period. Marked Sample wherever it is shown.
 * @param {number} seed @param {string} today @param {number} level
 */
export function sampleCycle(seed, today, level) {
  let x = (Math.abs(Math.round(seed)) % 2147483646) + 1;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647,
    len = 27 + Math.floor(rnd() * 4),
    ps = [],
    /** @type {Record<string, any>} */ d = {};
  let s = cyAdd(today, -(3 + Math.floor(rnd() * (len - 6))));
  for (let i = 0; i < 6; i++) {
    const plen = 4 + Math.floor(rnd() * 2);
    ps.unshift({ s, e: cyAdd(s, plen - 1) });
    if (level === 2) {
      d[s] = { f: 3, s: ['cr'] };
      d[cyAdd(s, 1)] = { f: 2, s: rnd() < 0.5 ? ['cr', 'le'] : ['le'] };
      d[cyAdd(s, -2)] = { s: rnd() < 0.5 ? ['bl', 'cv'] : ['lm'] };
    }
    s = cyAdd(s, -(len + Math.floor(rnd() * 3) - 1));
  }
  return cycleForCoach({ on: true, kind: 'reg', len: 0, ps, d }, level, today);
}

/* ---------- her own patterns, and a reminder ---------- */

/**
 * In which part of the cycle each symptom tends to fall, for regular cycles with at least two cycles logged:
 * only symptoms noted on three days or more, commonest first. `top` is the part most of those days fell in
 * (at least three in five of them), '' when they are spread.
 * @param {any} c @param {string} today
 * @returns {{ k: string, label: string, n: number, by: Record<string, number>, top: string }[]}
 */
export function symptomParts(c, today) {
  if (!c || c.kind !== 'reg' || cycleStats(c).n < 2) return [];
  /** @type {Record<string, Record<string, number>>} */
  const by = {};
  for (const [k, v] of Object.entries(c.d || {})) {
    if (k > today || !v.s || !v.s.length) continue;
    const part = dayInfo(c, k, today).part;
    if (!part || part === 'due') continue;
    for (const s of v.s) {
      by[s] = by[s] || { period: 0, after: 0, mid: 0, before: 0 };
      by[s][part]++;
    }
  }
  return CY_SYMPTOMS.filter(s => by[s[0]])
    .map(s => {
      const b = by[s[0]],
        n = b.period + b.after + b.mid + b.before,
        best = Object.keys(b).sort((x, y) => b[y] - b[x])[0];
      return { k: s[0], label: s[1], n, by: b, top: b[best] / n >= 0.6 ? best : '' };
    })
    .filter(r => r.n >= 3)
    .sort((a, b) => b.n - a.n);
}

/**
 * Her weight now against the same point of her last cycle, which is a fairer comparison than last week:
 * the newest weigh-in of this cycle (within three days of today) and the weigh-in of the cycle before that
 * fell closest to the same cycle day, no more than two days off. Null when either is missing.
 * @param {any} c @param {{ d: string, kg: number }[]} wts @param {string} today
 * @returns {{ cd: number, now: { d: string, kg: number }, was: { d: string, kg: number }, diff: number } | null}
 */
export function weightMatch(c, wts, today) {
  if (!c || c.kind !== 'reg') return null;
  const ps = periods(c, today);
  if (ps.length < 2) return null;
  const cur = ps[ps.length - 1],
    prev = ps[ps.length - 2],
    len = cyDiff(prev.s, cur.s);
  if (len < CY_MIN || len > CY_MAX || cyDiff(cur.s, today) > CY_MAX) return null;
  const ok = (wts || []).filter(w => w && isKey(w.d) && w.kg > 0).sort((a, b) => (a.d < b.d ? -1 : 1)),
    now = ok.filter(w => w.d >= cur.s && w.d <= today && cyDiff(w.d, today) <= 3).pop();
  if (!now) return null;
  const cd = cyDiff(cur.s, now.d) + 1,
    was = ok
      .filter(w => w.d >= prev.s && w.d < cur.s && Math.abs(cyDiff(prev.s, w.d) + 1 - cd) <= 2)
      .sort((a, b) => Math.abs(cyDiff(prev.s, a.d) + 1 - cd) - Math.abs(cyDiff(prev.s, b.d) + 1 - cd))[0];
  if (!was) return null;
  return {
    cd,
    now: { d: now.d, kg: now.kg },
    was: { d: was.d, kg: was.kg },
    diff: Math.round((now.kg - was.kg) * 10) / 10,
  };
}

/**
 * The reminder to schedule, if she asked for one: the day before the first day a period is expected, at the
 * time she chose. Nothing for cycles Ember does not predict, once the period is late, or when that day has gone.
 * @param {any} c @param {string} today
 * @returns {{ date: string, time: string } | null}
 */
export function cycleReminder(c, today) {
  if (!c || !c.on || !c.rem) return null;
  const np = nextPeriod(c, today);
  if (!np || np.late > 0) return null;
  const date = cyAdd(np.from, -1);
  return date >= today ? { date, time: c.rem } : null;
}

/* ---------- periods read from Apple Health (the phone app; cyclehealth.js is the bridge) ---------- */

/**
 * The days Apple Health holds, as periods: days with bleeding that follow one another, or with one day
 * between them, are one period. `f` is the flow on each day that had one (1 to 3).
 * @param {{ date: string, flow?: number, start?: boolean }[]} days
 * @returns {{ s: string, e: string, f: Record<string, number> }[]}
 */
export function periodsFromHealth(days) {
  const ds = [
    ...new Map((Array.isArray(days) ? days : []).filter(d => d && isKey(d.date)).map(d => [d.date, d])).values(),
  ].sort((a, b) => (a.date < b.date ? -1 : 1));
  const out = [];
  for (const d of ds) {
    const last = out[out.length - 1];
    if (last && !d.start && cyDiff(last.e, d.date) <= 2 && cyDiff(last.s, d.date) <= 13) last.e = d.date;
    else out.push({ s: d.date, e: d.date, f: {} });
    const f = Math.round(+d.flow || 0);
    if (f >= 1 && f <= 3) out[out.length - 1].f[d.date] = f;
  }
  return out;
}

/**
 * Lay what Apple Health holds into her record. What she logged in Ember always wins: a period from Apple
 * Health that touches one of hers is left out, one that Ember took from Apple Health before is brought up
 * to date, one she removed stays removed, and a day's flow is filled in only where she gave none.
 * @param {any} c @param {{ date: string, flow?: number, start?: boolean }[]} days @param {string} today
 * @returns {number} how many periods were added or changed
 */
export function mergeHealth(c, days, today) {
  if (!c || !c.on) return 0;
  let n = 0;
  for (const hp of periodsFromHealth(days)) {
    if (hp.s > today) continue;
    if ((c.hx || []).some(x => x >= cyAdd(hp.s, -1) && x <= cyAdd(hp.e, 1))) continue;
    const hit = c.ps.find(p => p.s <= cyAdd(hp.e, 1) && (p.e || today) >= cyAdd(hp.s, -1));
    if (hit && !hit.h) continue;
    if (hit) {
      if (hit.s !== hp.s || hit.e !== hp.e) {
        hit.s = hp.s;
        hit.e = hp.e;
        n++;
      }
    } else {
      c.ps.push({ s: hp.s, e: hp.e, h: 1 });
      n++;
    }
    for (const [k, f] of Object.entries(hp.f)) if (!(c.d[k] && c.d[k].f)) c.d[k] = { ...(c.d[k] || {}), f };
  }
  if (n) Object.assign(c, cleanCycle(c));
  return n;
}
