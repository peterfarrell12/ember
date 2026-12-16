// @ts-check
// Adding a client in one screen (Cillian's feedback, 8 December 2026, piece C8): the rules behind the sheet.
//
// The sheet's right-hand side, "What happens next, automatically", is worked out here from what the coach
// has really set (the starter kit every new client gets, the choices made for this one person, and the coach's
// own rules), so it can never say something will happen that will not. Nothing here sends or stores anything.

/** The words a request for start photos and measurements starts with: the coach's to change. */
export const START_WHY =
  'Before we start: a first set of photos and measurements, so we have something to look back on.';

/** What a start request asks for, in the order the client's card names them. */
export const START_WHAT = ['photo', 'meas'];

/**
 * A client's name from the two boxes, as an invitation keeps it (40 characters at most).
 * @param {string} first
 * @param {string} last
 */
export const fullName = (first, last) =>
  [first, last]
    .map(s => String(s || '').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 40);

const clip = (s, n) => {
  const t = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};
const firstOf = name =>
  String(name || '')
    .trim()
    .split(/\s+/)[0] || 'them';

/**
 * Every line of "What happens next", in the order it happens.
 * @param {{
 *   name?: string,
 *   email?: boolean,
 *   consult?: string,
 *   msg?: string,
 *   photos?: boolean,
 *   ck?: { title: string, day: string } | null,
 *   prog?: string,
 *   pkg?: { name: string, mon?: boolean } | null,
 *   rules?: { kind: string, n?: number, act: string, body?: string, enabled?: boolean }[],
 *   acts?: Record<string, { name: string }>,
 *   fill?: (text: string, name: string) => string
 * }} p
 * @returns {{ when: string, t: string, k: string }[]}
 */
export function nextSteps(p) {
  const who = firstOf(p.name),
    fill = p.fill || ((t, n) => String(t || '').replace(/\{name\}/gi, firstOf(n))),
    out = [];
  out.push({
    k: 'invite',
    when: 'Now',
    t: p.email
      ? 'An invitation to ' +
        who +
        ': waiting for them when they sign in to Ember with that email, and a link and code for you to send as well'
      : 'An invitation: a link and a code for you to send them, by WhatsApp, a text or an email',
  });
  const on = 'When they accept';
  if (p.consult)
    out.push({
      k: 'consult',
      when: on,
      t: 'Your consultation form, ' + clip(p.consult, 60) + '. Their answers land on their page',
    });
  if (p.msg) out.push({ k: 'msg', when: on, t: 'Your welcome message: "' + clip(fill(p.msg, p.name || ''), 90) + '"' });
  if (p.photos)
    out.push({
      k: 'photos',
      when: on,
      t: 'A request for start photos and measurements on their Today. Photos stay private until they choose to share one',
    });
  if (p.ck)
    out.push({ k: 'ck', when: on, t: 'Your weekly check-in, ' + clip(p.ck.title, 50) + ', due each ' + p.ck.day });
  if (p.prog) out.push({ k: 'prog', when: on, t: clip(p.prog, 60) + ', offered to them to accept' });
  if (p.pkg)
    out.push({
      k: 'pkg',
      when: p.pkg.mon ? 'The Monday after' : on,
      t: clip(p.pkg.name, 60) + (p.pkg.mon ? ' starts' : ' starts that day'),
    });
  const rules = (p.rules || []).filter(r => r.enabled !== false),
    joined = rules.filter(r => r.kind === 'joined').sort((a, b) => (a.n || 0) - (b.n || 0)),
    acts = p.acts || {};
  for (const r of joined) {
    const n = r.n || 0,
      when = n ? 'Day ' + n : on,
      body = clip(fill(r.body || '', p.name || ''), 80),
      t =
        r.act === 'coach'
          ? 'A reminder for you' + (body ? ': ' + body : '')
          : r.act === 'msg'
            ? body
              ? 'Your message: "' + body + '"'
              : 'Your message'
            : r.act === 'draft'
              ? 'Ember AI prepares a message for you to check'
              : (acts[r.act] ? acts[r.act].name : 'A rule') + (body ? ': "' + body + '"' : '');
    out.push({ k: 'rule', when, t });
  }
  const more = rules.length - joined.length;
  if (more > 0)
    out.push({
      k: 'more',
      when: 'Along the way',
      t: more + ' more rule' + (more === 1 ? '' : 's') + ' for moments like a check-in, a streak or a birthday',
    });
  return out;
}

/** How far ahead the timeline of a new client's start reads: their first fortnight. */
export const START_DAYS = 14;

/**
 * "What happens next" laid on one timeline, day by day through the first fortnight (Clients C1): the lines of
 * nextSteps, the first steps of the package they start and the day their first check-in falls due. Day 0 is the
 * day they accept; a package's steps count from the day it starts. Read only from what is set, as nextSteps is.
 * @param {{ when: string, t: string, k: string }[]} steps what nextSteps gave
 * @param {{
 *   pkgStart?: number,
 *   pkgSteps?: { d: number, k: string, t: string }[],
 *   ckFirst?: number | null,
 *   names?: Record<string, string>
 * }} [x]
 * @returns {{ d: number, when: string, items: { k: string, t: string }[] }[]}
 */
export function firstTimeline(steps, x = {}) {
  const days = new Map(),
    put = (d, when, k, t) => {
      if (!days.has(d)) days.set(d, { d, when, items: [] });
      days.get(d).items.push({ k, t });
    },
    dayWord = d => (d === 0 ? 'When they accept' : 'Day ' + d),
    start = Math.max(0, Math.round(x.pkgStart || 0));
  for (const s of steps || []) {
    const m = /^Day (\d+)$/.exec(s.when),
      d =
        s.when === 'Now'
          ? -1
          : m
            ? +m[1]
            : s.when === 'The Monday after'
              ? start
              : s.when === 'Along the way'
                ? 999
                : 0;
    if (d > START_DAYS && d !== 999) continue;
    put(d, d === start && s.when === 'The Monday after' ? dayWord(d) : s.when, s.k, s.t);
  }
  const names = x.names || {};
  for (const s of x.pkgSteps || []) {
    const d = start + Math.max(0, Math.round(s.d || 0));
    if (d > START_DAYS || !String(s.t || '').trim()) continue;
    put(d, dayWord(d), 'pkg:' + s.k, (names[s.k] || 'Step') + ': ' + clip(s.t, 60));
  }
  if (x.ckFirst != null && x.ckFirst >= 0 && x.ckFirst <= START_DAYS)
    put(x.ckFirst, dayWord(x.ckFirst), 'ckdue', 'Their first check-in falls due');
  return [...days.values()].sort((a, b) => a.d - b.d);
}
