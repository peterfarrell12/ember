// @ts-check
// The recovery check-in and what a watch or phone brings to it. Plain functions on a day's history line
// (P.hist[day]) and the check-ins kept on the device (TR.ready), so they can be tested on their own.
//
// The rules:
// - A device fills in what it can measure (hours slept, and sleep quality from stages, efficiency or WHOOP's
//   sleep performance). How sore, how full of energy and how stressed a person is stays theirs to say.
// - Each slider a device filled is marked with where it came from (src), until the person moves it.
// - Heart rate variability and resting heart rate, against the person's own normal over the weeks before,
//   can move the score by up to RD_NUDGE either way, and only once there are RD_BASE_MIN days to compare with.
// - Anything WHOOP supplied marks the check-in ws, so it is left out of Ember AI and widgets, as WHOOP's terms ask.
// Nothing here goes anywhere.

/** The most a device's heart figures can move the check-in's score, either way. */
export const RD_NUDGE = 10;
/** Days of heart figures needed, in the four weeks before, before they move the score. */
export const RD_BASE_MIN = 14;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Where a device's figures came from, as words. */
export const RD_SRC = /** @type {Record<string, string>} */ ({
  wh: 'WHOOP',
  hk: 'Apple Health',
  hc: 'Health Connect',
  dv: 'your watch',
  ty: 'your own entry',
});

/**
 * Sleep quality from 1 (awful) to 5 (great), from what the device said about the night, or null when it said
 * nothing about quality. WHOOP's sleep performance first, then the stages, then sleep efficiency.
 * @param {{ sp?: number, se?: number, ss?: number[], sl?: number }} h
 */
export function sleepQuality(h) {
  if (!h) return null;
  const band = (v, cuts) => 1 + cuts.filter(c => v >= c).length;
  if (h.sp > 0) return band(h.sp, [40, 55, 70, 85]);
  if (Array.isArray(h.ss) && h.ss.length === 4) {
    const [light, deep, rem, awake] = h.ss.map(m => Math.max(0, +m || 0)),
      asleep = light + deep + rem;
    if (asleep >= 120) {
      const q = band((deep + rem) / asleep, [0.22, 0.3, 0.38, 0.45]) - (awake >= 60 ? 1 : 0);
      return clamp(q, 1, 5);
    }
  }
  if (h.se > 0) return band(h.se, [70, 78, 85, 92]);
  return null;
}

/**
 * How far this morning's heart figures sit from the person's own normal, as points on the check-in's score
 * (up to RD_NUDGE either way), or null when there is nothing to compare. The normal is the average of the
 * four weeks before the day, and needs RD_BASE_MIN days with a figure.
 * HRV 10% over the normal is worth 3 points (up to 6); each beat a minute of resting heart rate under it is
 * worth 1 (up to 4).
 * @param {Record<string, any>} hist
 * @param {string} day
 * @param {(day: string, n: number) => string} addDays
 */
export function heartNudge(hist, day, addDays) {
  const h = (hist || {})[day] || {},
    prev = Array.from({ length: 28 }, (_, i) => (hist || {})[addDays(day, -28 + i)] || {}),
    base = f => {
      const xs = prev.map(p => p[f]).filter(v => v > 0);
      return xs.length >= RD_BASE_MIN ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    },
    bh = h.hv > 0 ? base('hv') : null,
    br = h.rh > 0 ? base('rh') : null;
  if (bh == null && br == null) return null;
  const nh = bh == null ? 0 : clamp(Math.round(((h.hv - bh) / bh) * 30), -6, 6),
    nr = br == null ? 0 : clamp(Math.round(br - h.rh), -4, 4);
  return {
    n: clamp(nh + nr, -RD_NUDGE, RD_NUDGE),
    hv: bh == null ? null : { now: Math.round(h.hv), base: Math.round(bh) },
    rh: br == null ? null : { now: Math.round(h.rh), base: Math.round(br) },
  };
}

/**
 * What a device fills in on a new check-in: the values and where each came from.
 * @param {{ sl?: number, sp?: number, se?: number, ss?: number[] }} h the day's history line
 * @param {string} src 'wh', 'hk', 'hc' or 'dv'
 */
export function readyFill(h, src) {
  /** @type {Record<string, number>} */
  const v = {};
  /** @type {Record<string, string>} */
  const from = {};
  if (h && h.sl > 0) {
    v.h = clamp(Math.round(h.sl * 2) / 2, 3, 10);
    from.h = src;
  }
  const q = sleepQuality(h);
  if (q) {
    v.q = q;
    from.q = src;
  }
  return { v, src: from };
}

/**
 * Today's recovery, from the check-in when there is one, otherwise from a device's own recovery score.
 * What a widget, the coach's status and the Train tab read. ws is true when any of it came from WHOOP,
 * and then it is not given to Ember AI or a widget.
 * @param {{ score: number, ws?: number, src?: Record<string, string> } | null | undefined} ck the day's check-in
 * @param {{ rd?: number, sl?: number, ws?: number } | null | undefined} h the day's history line
 * @returns {{ score: number, k: 'ck' | 'dev', of: 100, low: boolean, band: 'good' | 'ok' | 'easy' | 'rest', ws: boolean, sl: number | null } | null}
 */
export function recoveryNow(ck, h) {
  const sl = h && h.sl > 0 ? h.sl : null;
  if (ck && ck.score != null) {
    const s = ck.score;
    return {
      score: s,
      k: 'ck',
      of: 100,
      low: s < 40,
      band: s >= 75 ? 'good' : s >= 55 ? 'ok' : s >= 40 ? 'easy' : 'rest',
      ws: !!ck.ws,
      sl,
    };
  }
  if (h && h.rd > 0) {
    const s = Math.round(h.rd);
    return {
      score: s,
      k: 'dev',
      of: 100,
      low: s < 34,
      band: s >= 67 ? 'good' : s >= 34 ? 'ok' : 'rest',
      ws: !!h.ws,
      sl,
    };
  }
  return null;
}

/**
 * Recovery today in words for a coach, from a client's status: "Check-in 68", "WHOOP 72%", or null.
 * @param {{ ready?: number | null, readyK?: string }} st
 */
export function readyWords(st) {
  if (!st || st.ready == null) return null;
  if (st.readyK && st.readyK !== 'ck')
    return (RD_SRC[st.readyK] || 'Watch').replace(/^your w/, 'W') + ' ' + st.ready + '%';
  return 'Check-in ' + st.ready;
}

/**
 * Is a client's recovery today low enough to flag to their coach? A check-in under 40, or a device's own
 * recovery score in its red band (under 34).
 * @param {{ ready?: number | null, readyK?: string }} st
 */
export function readyLow(st) {
  if (!st || st.ready == null) return false;
  return st.readyK && st.readyK !== 'ck' ? st.ready < 34 : st.ready < 40;
}
