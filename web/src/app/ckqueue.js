// @ts-check
// The coach's Check-ins page (Peter's ask of 10 December 2026, "needs to be massively improved"; plan "Check-ins
// for everyone", part A: https://claude.ai/artifact/XaTWjeRubpNq1RdKFJ1azK). The rules behind it, on their own so
// they can be tested: the week as seven days, the few words on each row that say why to open it, and the order the
// rows go in. Everything is counted from what the app already holds (the check-ins that came in, the rounds the
// server opened, the figures a client shares). Ember AI is never asked and nothing here is sent anywhere.

/** How many flags a row carries at most. */
export const Q_FLAGS = 3;

/**
 * Where one client's check-in stands this week, as a mark on the week: 'done' replied to, 'in' come in and
 * waiting, 'late' its day gone with nothing in, 'out' sent or opened, 'ahead' still to come.
 * @typedef {'done' | 'in' | 'late' | 'out' | 'ahead'} QMark
 */

/**
 * The week as seven days: for each, the check-ins that fall on it and how each stands.
 * @param {{ d: string, st: QMark }[]} items one a client whose check-in falls this week, on its day
 * @param {string[]} days the seven date keys of the week, Monday first
 * @returns {{ d: string, n: number, done: number, in: number, late: number, out: number, ahead: number }[]}
 */
export function qBoard(items, days) {
  return days.map(d => {
    const on = items.filter(x => x.d === d),
      n = (/** @type {QMark} */ k) => on.filter(x => x.st === k).length;
    return { d, n: on.length, done: n('done'), in: n('in'), late: n('late'), out: n('out'), ahead: n('ahead') };
  });
}

/**
 * One day of the board in a few words: "2 replied, 1 waiting", "Goes out 08:00", "Nothing due".
 * @param {{ n: number, done: number, in: number, late: number, out: number, ahead: number }} b
 * @param {string} [tm] the time it goes out, when every one that day is still to come
 */
export function qDaySays(b, tm) {
  if (!b.n) return 'Nothing due';
  if (b.ahead === b.n) return tm ? 'Goes out ' + tm : 'To come';
  const out = [];
  if (b.done) out.push(b.done + ' replied');
  if (b.in) out.push(b.in + ' waiting');
  if (b.late) out.push(b.late + ' late');
  if (b.out) out.push(b.out + ' sent');
  if (b.ahead) out.push(b.ahead + ' to come');
  return out.join(', ');
}

/**
 * The few words on a row that say why to open it, counted from the week the check-in looks back on and from
 * how its scores moved. Worries first, then good news; "On track" when there is nothing to say and the week was
 * shared. Each is { t: the words, k: 'w' a worry, 'ok' good news, '' plain }.
 * @param {{ k?: number | null, p?: number | null, sl?: number | null, planned?: boolean, done?: number, past?: boolean }[]} days
 * @param {{ k?: number, p?: number }} t targets
 * @param {{ food?: boolean, training?: boolean, recovery?: boolean }} shares
 * @param {{ q: string, sc: number | null, was?: any, moved: number }[]} moves the scores answered, with how each moved
 * @param {{ photos?: boolean, pr?: boolean }} [extra]
 * @returns {{ t: string, k: 'w' | 'ok' | '' }[]}
 */
export function qFlags(days, t, shares, moves, extra = {}) {
  /** @type {{ t: string, k: 'w' | 'ok' | '' }[]} */
  const w = [],
    ok = [];
  for (const m of moves || []) {
    if (m.sc == null || !m.moved) continue;
    const name = qShort(m.q);
    if (m.moved <= -2) w.push({ t: `${name} ${m.sc}, was ${m.sc - m.moved}`, k: 'w' });
    else if (m.moved >= 2) ok.push({ t: `${name} ${m.sc}, was ${m.sc - m.moved}`, k: 'ok' });
  }
  if (shares.training) {
    const plan = days.filter(d => d.planned && d.past !== false).length,
      missed = days.filter(d => d.planned && d.past !== false && !d.done).length;
    if (plan && missed >= 2) w.push({ t: `Missed ${missed} of ${plan} sessions`, k: 'w' });
    else if (plan >= 2 && !missed) ok.push({ t: `Every session done`, k: 'ok' });
  }
  if (shares.food) {
    const logged = days.filter(d => d.k);
    if (!logged.length) w.push({ t: 'No food logged', k: 'w' });
    else if (t.k) {
      const on = logged.filter(d => Math.abs((d.k || 0) - (t.k || 0)) <= (t.k || 0) * 0.1).length;
      if (on * 2 < logged.length) w.push({ t: `Calories on target ${on} of ${logged.length} days`, k: 'w' });
      else if (on >= 5) ok.push({ t: `Calories on target ${on} days`, k: 'ok' });
    }
  }
  if (shares.recovery) {
    const short = days.filter(d => d.sl && d.sl <= 6.5).length;
    if (short >= 3) w.push({ t: `${short} short nights`, k: 'w' });
  }
  if (extra.pr) ok.push({ t: 'New best', k: 'ok' });
  if (extra.photos) ok.push({ t: 'Photos added', k: 'ok' });
  const all = w.concat(ok).slice(0, Q_FLAGS);
  if (!all.length && (shares.food || shares.training)) all.push({ t: 'On track', k: 'ok' });
  return all;
}

/**
 * A question cut to a short name: "How was your energy this week, 1 to 5?" to "Energy".
 * @param {string} q
 */
export function qShort(q) {
  let s = String(q || '')
    .replace(/[?.:].*$/s, '')
    .replace(/,.*$/, '')
    .replace(/\b(out of|from) \d+.*$/i, '')
    .replace(
      /^(how (would you rate|did you rate|are you|did you|do you|was|were|is|are)|rate|what was|what were)\s+/i,
      '',
    )
    .replace(/^(your|the)\s+/i, '')
    .replace(/\s+(this|last) week$/i, '')
    .trim();
  if (!s) s = String(q || '').trim();
  if (s.length > 22) s = s.slice(0, 21).replace(/\s+\S*$/, '') || s.slice(0, 21);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The order of the coach's traffic lights, red first. Unset sits after amber. */
const LIGHT_RANK = /** @type {Record<string, number>} */ ({ r: 0, a: 1, '': 2, g: 3 });

/**
 * The rows in the order the coach chose: 'need' (red light first, then worries, then the longest wait),
 * 'old' (the longest wait first) or 'name'.
 * @template {{ name: string, light?: string, worries?: number, at?: string }} R
 * @param {R[]} rows
 * @param {'need' | 'old' | 'name'} by
 * @returns {R[]}
 */
export function qSort(rows, by) {
  const at = (/** @type {R} */ r) => r.at || '9999';
  const out = [...rows];
  if (by === 'name') return out.sort((a, b) => a.name.localeCompare(b.name));
  if (by === 'old') return out.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
  return out.sort(
    (a, b) =>
      (LIGHT_RANK[a.light || ''] ?? 2) - (LIGHT_RANK[b.light || ''] ?? 2) ||
      (b.worries || 0) - (a.worries || 0) ||
      (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0),
  );
}

/**
 * How long something has waited, short: "1 hour", "5 hours", "2 days", for a pill.
 * @param {string} ts
 * @param {number} [now]
 */
export function qWaited(ts, now = Date.now()) {
  const h = Math.max(0, (now - Date.parse(ts)) / 36e5);
  if (h < 1) return 'New';
  if (h < 36) return Math.round(h) + (Math.round(h) === 1 ? ' hour' : ' hours');
  const d = Math.round(h / 24);
  return d + (d === 1 ? ' day' : ' days');
}

/**
 * How urgent a wait is, for the pill's colour: under a day '' (plain), up to two days 'gold', longer 'bad'.
 * @param {string} ts
 * @param {number} [now]
 */
export function qWaitTone(ts, now = Date.now()) {
  const h = (now - Date.parse(ts)) / 36e5;
  return h < 24 ? 'good' : h < 72 ? 'gold' : 'bad';
}

/**
 * A coach's own reminder in place for one client: {name} becomes their first name.
 * @param {string} text
 * @param {string} name the client's full name
 */
export const qRemindText = (text, name) =>
  String(text || '')
    .replace(/\{name\}/gi, String(name || '').split(' ')[0] || 'there')
    .slice(0, 600);

/**
 * How a day's answers to a daily check-in moved against the last day it was answered: the scores only (a whole
 * number from 0 to 99), in the shape qFlags reads, so a drop of two or more is a worry and a rise of two a good
 * sign. Words are not compared.
 * @param {{ q: string, a: any }[]} now
 * @param {{ q: string, a: any }[] | null | undefined} before
 * @returns {{ q: string, sc: number | null, moved: number }[]}
 */
export function qDailyMoves(now, before) {
  const sc = (/** @type {any} */ v) => (/^\d{1,2}$/.test(String(v == null ? '' : v).trim()) ? +v : null);
  return (now || []).map(x => {
    const n = sc(x && x.a),
      p = before ? (before.find(y => y && y.q === x.q) || { a: null }).a : null,
      w = sc(p);
    return { q: String((x && x.q) || ''), sc: n, moved: n != null && w != null ? n - w : 0 };
  });
}

/** How many excused weeks a client's check-in keeps: the newest, enough for a quarter. */
export const EXC_KEEP = 13;

/**
 * The weeks a coach excused a client's check-in, as Monday date keys, oldest first, without repeats and only the
 * newest EXC_KEEP (Clients, B2). The coach keeps a reason with each in their own record; only the weeks travel to
 * the client's app and the server's round, which then ask nothing and remind nobody that week.
 * @param {any} list `{ p }` rows from the coach's record, or plain week keys from the client's offer
 * @returns {string[]}
 */
export function excWeeks(list) {
  const out = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const p = typeof x === 'string' ? x : x && x.p;
    if (typeof p !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(p)) continue;
    const d = new Date(p + 'T12:00:00Z');
    if (isNaN(+d) || d.getUTCDay() !== 1) continue;
    out.add(p);
  }
  return [...out].sort().slice(-EXC_KEEP);
}

/**
 * The newest excused week up to a given week (both Monday keys), or ''. An excused week stands in for a check-in
 * that came in when working out whether one is late or how many have gone by, so a week excused is never "missed".
 * @param {any} list
 * @param {string} upTo
 */
export function excLast(list, upTo) {
  const w = excWeeks(list).filter(p => p <= upTo);
  return w.length ? w[w.length - 1] : '';
}
