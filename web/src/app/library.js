// @ts-check
/* The rules behind the coach's Library and a client's Training section, on their own so they can be tested in
   Node. Nothing here draws or stores anything.

   The Library holds what a coach makes once and gives to many clients, in three areas: Training (programmes,
   workouts, exercises, rehab plans), Nutrition (recipes, books, menus) and Learning (packages and the vault).
   Forms have a page of their own. A programme's row in the Library's table is worked out here from the
   programme itself and from which clients are on it; a client's training is worked out from the copy they
   share: sessions, the sets of their last sessions, and their lifts. */

export const LIB_AREAS = /** @type {const} */ ([
  ['train', 'Training'],
  ['food', 'Nutrition'],
  ['learn', 'Learning'],
]);

/* the goals a coach can tag a programme with; a coach's own words are kept too */
export const PROG_GOALS = ['Muscle', 'Strength', 'Fat loss', 'Fitness', 'Sport', 'Rehab', 'Beginner'];

/** How many sets a programme asks for in a week, and how many exercises it has. */
export function progCounts(p) {
  const days = (p && p.days) || [];
  let sets = 0,
    ex = 0;
  for (const d of days)
    for (const it of d.items || []) {
      ex++;
      sets += Math.max(0, Math.round(Number(it.sets) || 0));
    }
  return { days: days.length, ex, sets };
}

/**
 * A programme as a row of the Library's table.
 * @param {any} p the programme
 * @param {number} on how many clients are on it
 */
export function progRow(p, on = 0) {
  const n = progCounts(p);
  return {
    id: String(p.id),
    n: String(p.n || 'Untitled'),
    about: String(p.about || ''),
    days: n.days,
    weeks: Number(p.weeks) || 0,
    ex: n.ex,
    sets: n.sets,
    tags: Array.isArray(p.tags) ? p.tags.map(String) : p.tag ? [String(p.tag)] : [],
    ed: Number(p.ed) || 0,
    on,
  };
}

/**
 * Search, filter and sort rows of the Library's table.
 * @param {any[]} rows
 * @param {{ q?: string, tag?: string, use?: string, days?: number }} f
 * @param {{ k?: string, up?: boolean }} [s]
 */
export function libRows(rows, f = {}, s = {}) {
  const q = String(f.q || '')
    .trim()
    .toLowerCase();
  const out = rows.filter(
    r =>
      (!q || (r.n + ' ' + r.about + ' ' + (r.tags || []).join(' ')).toLowerCase().includes(q)) &&
      (!f.tag || (r.tags || []).includes(f.tag)) &&
      (!f.days || r.days === f.days) &&
      (f.use === 'on' ? r.on > 0 : f.use === 'off' ? !r.on : true),
  );
  const k = s.k || 'ed';
  const val = r => (k === 'n' ? r.n.toLowerCase() : Number(r[k]) || 0);
  // newest first and most first by default; a name A to Z
  const dir = (k === 'n' ? 1 : -1) * (s.up ? -1 : 1);
  return out.sort((a, b) => (val(a) < val(b) ? -dir : val(a) > val(b) ? dir : a.n.localeCompare(b.n)));
}

/** Every tag used across rows, most used first. */
export function libTags(rows) {
  const n = new Map();
  for (const r of rows) for (const t of r.tags || []) n.set(t, (n.get(t) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(e => e[0]);
}

/**
 * What kind each week of a programme is: an ordinary one, or a lighter one by its rule.
 * @param {number} weeks how long it runs; 0 means it repeats with no end, shown as four weeks
 * @param {{ deload?: number } | undefined} rule
 */
export function weekKinds(weeks, rule) {
  const n = Math.max(1, Math.min(16, Math.round(Number(weeks) || 4)));
  const dl = rule && Number(rule.deload);
  return Array.from({ length: n }, (_, i) => (dl && i + 1 > 1 && (i + 1) % dl === 0 ? 'light' : 'normal'));
}

/** Move an exercise within a programme: from day `fd` place `fi` to day `td` place `ti`. Returns a new list. */
export function moveItem(days, fd, fi, td, ti) {
  const out = days.map(d => ({ ...d, items: (d.items || []).slice() }));
  const from = out[fd],
    to = out[td];
  if (!from || !to || fi < 0 || fi >= from.items.length) return out;
  const [it] = from.items.splice(fi, 1);
  let at = Math.max(0, Math.min(Number(ti), to.items.length));
  to.items.splice(at, 0, it);
  return out;
}

/* ---------- a client's training, from what they share ---------- */

const DAY = 864e5;
const dnum = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / DAY;
const dkeyOf = n => new Date(n * DAY).toISOString().slice(0, 10);
const e1rm = (w, r) => (w > 0 && r > 0 ? w * (1 + r / 30) : 0);

/**
 * Planned training days against sessions done, day by day, for the weeks up to today.
 * @param {string} tk today, YYYY-MM-DD
 * @param {number} weeks how many weeks back, counting this one, Monday first
 * @param {(k: string) => boolean} planned whether a day was a planned training day
 * @param {{ d: string, kind?: string }[]} sess sessions
 */
export function adherenceGrid(tk, weeks, planned, sess) {
  const t = dnum(tk),
    wd = (new Date(t * DAY).getUTCDay() + 6) % 7,
    mon = t - wd - 7 * (weeks - 1);
  const done = new Map();
  for (const s of sess || []) if (s && s.d && s.kind !== 'rehab') done.set(s.d, (done.get(s.d) || 0) + 1);
  const rows = [];
  let plan = 0,
    hit = 0,
    extra = 0;
  for (let w = 0; w < weeks; w++) {
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const n = mon + 7 * w + i,
        k = dkeyOf(n),
        p = planned(k),
        d = done.get(k) || 0;
      const st =
        n > t ? (p ? 'ahead' : 'none') : p ? (d ? 'done' : n === t ? 'today' : 'missed') : d ? 'extra' : 'none';
      if (n <= t && p && st !== 'today') {
        plan++;
        if (d) hit++;
      }
      if (st === 'extra') extra++;
      cells.push({ k, st });
    }
    rows.push({ w: dkeyOf(mon + 7 * w), cells });
  }
  // a planned day missed but trained the day after still counts as done, once: people move a session by a day
  for (let w = 0; w < rows.length; w++)
    for (let i = 0; i < 7; i++) {
      const c = rows[w].cells[i];
      if (c.st !== 'missed') continue;
      const nx = i < 6 ? rows[w].cells[i + 1] : rows[w + 1] && rows[w + 1].cells[0];
      if (nx && nx.st === 'extra') {
        c.st = 'late';
        nx.st = 'none';
        hit++;
        extra--;
      }
    }
  return { rows, plan, hit, extra, pct: plan ? Math.round((hit / plan) * 100) : null };
}

/**
 * The main lifts as a table: the best estimated one-rep now, its change over 4 and 8 weeks, the best set and
 * the last top set. `lifts` is the shared lift history: { [id]: { h: [[date, kg, reps], ...], pr } }.
 * @param {Record<string, any>} lifts
 * @param {string} tk today
 * @param {(id: string) => boolean} isLift
 */
export function liftTable(lifts, tk, isLift) {
  const t = dnum(tk),
    out = [];
  for (const [id, L] of Object.entries(lifts || {})) {
    if (!isLift(id) || !L || !Array.isArray(L.h) || !L.h.length) continue;
    const h = L.h.filter(x => x && x[0] && x[1] > 0).map(x => ({ d: x[0], w: +x[1], r: +x[2], e: e1rm(+x[1], +x[2]) }));
    if (!h.length) continue;
    const best = h.reduce((b, x) => (x.e > b.e ? x : b), h[0]),
      last = h[h.length - 1];
    // the best estimate up to a date
    const upTo = n => {
      const before = h.filter(x => dnum(x.d) <= n);
      return before.length ? Math.max(...before.map(x => x.e)) : 0;
    };
    const cur = upTo(t),
      now = Math.round(cur),
      w4 = upTo(t - 28),
      w8 = upTo(t - 56);
    out.push({
      id,
      now,
      d4: w4 ? Math.round(cur - w4) : null,
      d8: w8 ? Math.round(cur - w8) : null,
      best: { w: best.w, r: best.r, d: best.d },
      last: { w: last.w, r: last.r, d: last.d },
      trend: h.slice(-12).map(x => Math.round(x.e)),
      n: h.length,
    });
  }
  return out.sort((a, b) => b.now - a.now);
}

/**
 * Of the sets a programme asked for, how many were done, exercise by exercise, over the sessions that carry
 * their sets. A session is matched to the programme day of the same name.
 * @param {{ days: { n: string, items: { ex: string, sets: number }[] }[] } | null} prog
 * @param {{ n: string, pd?: number, items?: { ex: string, sets: any[] }[] }[]} sess
 */
export function setsDone(prog, sess) {
  if (!prog || !prog.days) return [];
  const per = new Map();
  for (const s of sess || []) {
    if (!s || !Array.isArray(s.items)) continue;
    const day = prog.days.find(d => d.n === s.n) || (typeof s.pd === 'number' ? prog.days[s.pd] : null);
    if (!day) continue;
    for (const it of day.items || []) {
      const want = Math.max(0, Math.round(Number(it.sets) || 0));
      if (!want) continue;
      const got = s.items.find(x => x && x.ex === it.ex);
      const r = per.get(it.ex) || { ex: it.ex, want: 0, got: 0, n: 0 };
      r.want += want;
      r.got += Math.min(want, got && Array.isArray(got.sets) ? got.sets.length : 0);
      r.n++;
      per.set(it.ex, r);
    }
  }
  return [...per.values()]
    .map(r => ({ ...r, pct: Math.round((r.got / r.want) * 100) }))
    .sort((a, b) => a.pct - b.pct || b.want - a.want);
}

/**
 * Planned against done for one session: each exercise of the programme day with the sets asked for, and what
 * was lifted, plus anything done that the day did not ask for.
 * @param {{ items: any[] } | null} day
 * @param {{ items?: { ex: string, n?: string, sets: any[] }[] }} s
 */
export function plannedVsDone(day, s) {
  const done = (s && s.items) || [];
  const rows = [];
  for (const it of (day && day.items) || [])
    rows.push({ ex: it.ex, plan: it, sets: ((done.find(x => x.ex === it.ex) || {}).sets || []).slice() });
  for (const x of done) if (!rows.some(r => r.ex === x.ex)) rows.push({ ex: x.ex, plan: null, sets: x.sets || [] });
  return rows;
}

/** Push against pull, and upper against lower, from sets a week by muscle group. */
export function balance(mg) {
  const g = k => Number((mg || {})[k]) || 0;
  const push = g('chest') + g('shoulders'),
    pull = g('back'),
    upper = push + pull + g('arms'),
    lower = g('legs') + g('glutes');
  return { push, pull, upper, lower };
}

/** Sets a week for a muscle group against a general range: under, in or over 10 to 20. */
export const SET_RANGE = /** @type {const} */ ([10, 20]);
export const setZone = n => (n < SET_RANGE[0] ? 'under' : n > SET_RANGE[1] ? 'over' : 'in');
