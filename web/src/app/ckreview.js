// @ts-check
// A check-in reviewed on one screen: the rules behind the week at a glance, the weight line and the changes a
// coach makes with a reply. Plain functions on figures the app already holds (the day lines a client shares, the
// targets the coach set), so the coach's screen and the client's Feedback page count the same way and the rules
// can be tested on their own. Nothing here goes anywhere, and Ember AI is never asked: what stands out is counted.

/** How far calories may sit from target and still be on it. */
export const RV_NEAR = 0.1;
/** A night at or under this many hours is shaded. General guidance, not a diagnosis. */
export const RV_SLEEP = 6.5;

/**
 * How one figure of one day stands: 'ok' on target, 'off' a miss to shade, 'plain' a figure with nothing to hold
 * it against, 'none' nothing logged.
 * @param {'k' | 'p' | 'st' | 'sl'} kind calories, protein, steps or hours asleep
 * @param {number | null | undefined} v
 * @param {number} [target]
 */
export function rvCell(kind, v, target) {
  if (!v || v <= 0) return 'none';
  if (kind === 'sl') return v <= RV_SLEEP ? 'off' : 'ok';
  if (!target) return 'plain';
  if (kind === 'k') return Math.abs(v - target) <= target * RV_NEAR ? 'ok' : 'off';
  if (kind === 'p') return v >= target * (1 - RV_NEAR) ? 'ok' : 'off';
  return v >= target ? 'ok' : 'off';
}

/**
 * A session cell: 'done', 'missed' (planned, a day gone by, nothing trained), 'rest' or 'ahead'.
 * @param {boolean} planned
 * @param {number} done sessions trained that day
 * @param {boolean} past the day is over
 */
export const rvSession = (planned, done, past) => (done ? 'done' : planned ? (past ? 'missed' : 'ahead') : 'rest');

const WDL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const num = (/** @type {number} */ n) => Math.round(n).toLocaleString('en-IE');
const avg = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * What stands out in a week, said in words by counting. Each day is { wd, k, p, st, sl, planned, done, past }
 * with null for a figure not logged or not shared. A day from before they joined (`before`) is not counted, so a
 * new client is never told of a week they were not here for.
 * @param {{ wd: number, k?: number | null, p?: number | null, st?: number | null, sl?: number | null, planned?: boolean, done?: number, past?: boolean, before?: boolean }[]} all
 * @param {{ k?: number, p?: number, st?: number }} t the targets: calories, protein, steps
 * @param {{ food?: boolean, training?: boolean, recovery?: boolean }} shares
 * @returns {string[]}
 */
export function weekSays(all, t, shares) {
  const out = [],
    days = all.filter(d => !d.before);
  if (all.length && !days.length) return out;
  if (shares.food) {
    const logged = days.filter(d => d.k);
    if (!logged.length) out.push('No food logged this week.');
    else {
      if (t.k) {
        const on = logged.filter(d => rvCell('k', d.k, t.k) === 'ok').length,
          worst = [...logged].sort((a, b) => Math.abs((b.k || 0) - (t.k || 0)) - Math.abs((a.k || 0) - (t.k || 0)))[0];
        out.push(
          `On target ${on} of ${logged.length} day${logged.length === 1 ? '' : 's'} logged.` +
            (on < logged.length && worst ? ` ${WDL[worst.wd]} was ${num(worst.k || 0)} kcal.` : ''),
        );
      }
      if (logged.length <= 4 && (days.length === all.length || logged.length < days.length))
        out.push(`Food logged on ${logged.length} of ${days.length < all.length ? days.length : 7} days.`);
      if (t.p) {
        const low = logged.filter(d => rvCell('p', d.p, t.p) === 'off').length;
        if (low >= 2) out.push(`Protein under ${t.p} g on ${low} days.`);
      }
    }
  }
  if (shares.training) {
    const plan = days.filter(d => d.planned && d.past !== false).length,
      hit = days.filter(d => d.planned && d.done).length,
      trained = days.reduce((n, d) => n + (d.done || 0), 0);
    if (plan) out.push(`${hit} of ${plan} planned session${plan === 1 ? '' : 's'} done.`);
    else if (trained) out.push(`${trained} session${trained === 1 ? '' : 's'} trained.`);
  }
  if (shares.recovery) {
    const st = days.map(d => d.st || 0).filter(Boolean);
    if (st.length) {
      const under = t.st ? st.filter(v => v < (t.st || 0)).length : 0;
      out.push(
        `Steps averaged ${num(avg(st))}` +
          (t.st && under ? `, under the ${num(t.st)} goal on ${under} day${under === 1 ? '' : 's'}.` : '.'),
      );
    }
    const short = days.filter(d => rvCell('sl', d.sl) === 'off').length;
    if (short) out.push(`${short} night${short === 1 ? '' : 's'} of six and a half hours' sleep or less.`);
  }
  return out;
}

/**
 * The 7-day average of weigh-ins on each of a run of days: the mean of the weigh-ins in the seven days ending on
 * that day, or null when there were none.
 * @param {{ d: string, kg: number }[]} wts weigh-ins
 * @param {string[]} days date keys, in order
 * @param {(k: string, n: number) => string} addDays
 */
export function rollAvg(wts, days, addDays) {
  const by = new Map();
  for (const w of wts || []) if (w && w.d && w.kg > 0) by.set(w.d, w.kg);
  return days.map(d => {
    const got = [];
    for (let i = 0; i < 7; i++) {
      const v = by.get(addDays(d, -i));
      if (v) got.push(v);
    }
    return got.length ? Math.round(avg(got) * 10) / 10 : null;
  });
}

/**
 * The changes a coach made with a reply, in plain words, by rules. Each change is [from, to]; one that ends where
 * it began is no change. Calories and protein are said together, so a client reads the whole of it: "Calories stay
 * at 2,100. Protein up to 140 g."
 * @param {{ k?: [number, number], p?: [number, number], st?: [number, number] }} chg
 * @param {{ k?: number, p?: number }} [now] the targets as they stand
 * @returns {string[]}
 */
export function changeLines(chg, now = {}) {
  const moved = (/** @type {[number, number] | undefined} */ x) => !!x && x[0] !== x[1] && x[1] > 0,
    say = (
      /** @type {string} */ what,
      /** @type {[number, number] | undefined} */ x,
      /** @type {number | undefined} */ cur,
      unit = '',
    ) => {
      if (moved(x)) {
        const [from, to] = /** @type {[number, number]} */ (x);
        return `${what} ${!from ? 'set to' : to > from ? 'up to' : 'down to'} ${num(to)}${unit}.`;
      }
      return cur ? `${what} stay${what === 'Protein' ? 's' : ''} at ${num(cur)}${unit}.` : '';
    },
    out = [];
  if (moved(chg.k) || moved(chg.p))
    out.push([say('Calories', chg.k, now.k), say('Protein', chg.p, now.p, ' g')].filter(Boolean).join(' '));
  if (moved(chg.st)) out.push(`Aim for ${num(/** @type {[number, number]} */ (chg.st)[1])} steps a day.`);
  return out;
}

/**
 * One more change laid over the ones already made in this review: the first "from" is kept, so going from 2,200 to
 * 2,150 and then 2,100 is one change from 2,200 to 2,100, and going back to 2,200 is none.
 * @param {Record<string, [number, number]>} chg
 * @param {string} key
 * @param {number} from
 * @param {number} to
 */
export function changeAdd(chg, key, from, to) {
  const out = { ...chg },
    first = out[key] ? out[key][0] : from;
  if (first === to) delete out[key];
  else out[key] = /** @type {[number, number]} */ ([first, to]);
  return out;
}

/**
 * The averages a weekly check-in fills in for the person: calories on the days food was logged, steps and sleep on
 * the days there is a figure, and sessions done against planned. Null where there is nothing to average.
 * @param {{ k?: number, n?: number, st?: number, sl?: number }[]} lines the seven day lines
 * @param {number} sess sessions trained
 * @param {number} plan sessions planned
 */
export function pulledIn(lines, sess, plan) {
  const pick = (/** @type {(l: any) => number} */ f) => lines.map(f).filter(v => v > 0),
    k = pick(l => (l && l.n ? l.k || 0 : 0)),
    st = pick(l => (l && l.st) || 0),
    sl = pick(l => (l && l.sl) || 0);
  return {
    kcal: k.length ? Math.round(avg(k)) : null,
    steps: st.length ? Math.round(avg(st)) : null,
    sleep: sl.length ? Math.round(avg(sl) * 60) / 60 : null,
    sess,
    plan,
  };
}
