// @ts-check
// Broadcasts on the server (build thread 18; the owner's approval, 15 December 2026, of "Broadcasts on the
// server: the plan", https://claude.ai/artifact/EuEDWy23XSJwCZXvo1yPFS). The rules the coach's screens use, on
// their own so they can be tested. The database sends (coach_cast_tick in
// supabase/migrations/20270118100000_broadcasts.sql); the app only says who a broadcast is for, because tags
// and archived clients live in the coach's own record and never reach the server.
//
// Nothing here goes to Ember AI. The starter templates and the sentences in CAST_WORDS were drafted for the
// owner to check.

/** A coach's templates kept, at most. */
export const TPL_MAX = 30;

/**
 * Ember's starters: plain words with no claims, each the coach's to change before it goes.
 * @type {{ id: string, n: string, text: string }[]}
 */
export const CAST_STARTERS = [
  {
    id: 's:sched',
    n: 'A change to the schedule',
    text: 'Hi {name}, a quick note: there are no sessions on [day]. Everything is back as normal on [day]. Shout if that changes your plans.',
  },
  {
    id: 's:ck',
    n: 'Check-in reminder',
    text: 'Morning {name}. Your check-in is due today. Five minutes is plenty, and it helps me plan your next week.',
  },
  {
    id: 's:wkend',
    n: 'Weekend nudge',
    text: 'Happy Friday {name}. Have a good weekend. Log what you can, enjoy the rest, and we go again on Monday.',
  },
  {
    id: 's:lib',
    n: 'Something new in your library',
    text: 'Hi {name}, I have added something new for you in Ember. Have a look when you get a minute and tell me what you think.',
  },
];

/** The few sentences the page says about where a broadcast goes and when. Drafted for the owner to check. */
export const CAST_WORDS = {
  week: 'It goes at that time where each client is, on Ember’s own clock, whether or not you open Ember. Anyone whose quiet hours cover that time gets it when they end.',
  mailOff: 'Email is not switched on yet. When it is, a copy can go to clients who agreed to email from you.',
  mailSetup: 'Set up your Email sender in Settings to send a copy by email.',
  mailLine: 'Also email a copy to those who agreed',
  foot: 'Each client sees it in their own conversation with you. When it goes to more than one, it says “Sent to several clients”. Nobody sees who else received it.',
};

/** Monday-first weekday of a Date (0 Monday ... 6 Sunday), in the device's own time. */
const wdOfDate = (/** @type {Date} */ d) => (d.getDay() + 6) % 7;
const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
const keyOf = (/** @type {Date} */ d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The date of the next time a weekly broadcast falls, on the coach's own clock: today if its time is still to
 * come, otherwise the next such weekday. Used to name the week Skip skips. Each client's own day is the same
 * date, since the broadcast goes at their local time on that weekday.
 * @param {number} wd Monday is 0
 * @param {string} tm 'HH:MM'
 * @param {Date} [now]
 * @returns {string} 'YYYY-MM-DD'
 */
export function castNextDate(wd, tm, now = new Date()) {
  const [h, m] = String(tm || '07:00')
      .split(':')
      .map(Number),
    d = new Date(now.getTime());
  d.setHours(h || 0, m || 0, 0, 0);
  for (let i = 0; i < 8; i++) {
    if (wdOfDate(d) === wd && d.getTime() > now.getTime()) return keyOf(d);
    d.setDate(d.getDate() + 1);
  }
  return keyOf(d);
}

/**
 * Who a broadcast is for, as the server keeps it. For everyone: the clients to leave out (archived ones), so a
 * new client is reached without the coach opening Ember. Otherwise: the clients themselves. With the first name
 * each is greeted by.
 * @param {{ all?: boolean, tags?: string[], ids?: string[] }} aud
 * @param {{ link: string, name: string, tags?: string[], arch?: boolean }[]} clients every client with an account
 * @returns {{ everyone: boolean, links: string[], names: Record<string, string> }}
 */
export function castResolve(aud, clients) {
  const a = aud || {},
    live = clients.filter(c => c.link),
    names = /** @type {Record<string, string>} */ ({});
  for (const c of live) {
    const f = String(c.name || '')
      .trim()
      .split(/\s+/)[0];
    if (f) names[c.link] = f.slice(0, 40);
  }
  if (a.all)
    return {
      everyone: true,
      links: live
        .filter(c => c.arch)
        .map(c => c.link)
        .sort(),
      names,
    };
  const ids = a.ids || [],
    tags = a.tags || [];
  return {
    everyone: false,
    links: live
      .filter(c => !c.arch && (ids.includes(c.link) || (c.tags || []).some(t => tags.includes(t))))
      .map(c => c.link)
      .sort(),
    names,
  };
}

/** Whether what the server holds for a broadcast is already what the coach's record says. */
export function castSame(
  /** @type {{ everyone?: boolean, links?: string[], names?: Record<string, string> }} */ a,
  /** @type {{ everyone?: boolean, links?: string[], names?: Record<string, string> }} */ b,
) {
  const n = (/** @type {Record<string, string> | undefined} */ x) => JSON.stringify(Object.entries(x || {}).sort());
  return (
    !!a.everyone === !!b.everyone &&
    JSON.stringify([...(a.links || [])].sort()) === JSON.stringify([...(b.links || [])].sort()) &&
    n(a.names) === n(b.names)
  );
}

/**
 * What the coach's record kept before broadcasts moved to the server, as coach_cast_import takes it.
 * @param {{ id: string, at: number, text: string, to: string[], n?: string, rep?: number }[]} log CO.casts
 * @param {{ id: string, text: string, aud: any, wd: number, tm: string, item?: string, q?: string }[]} rep CO.castRepeat
 * @param {(aud: any) => { everyone: boolean, links: string[], names: Record<string, string> }} resolve
 */
export function castLegacy(log, rep, resolve) {
  const out = [];
  for (const b of log || [])
    if (b && b.id && b.text)
      out.push({
        legacy: String(b.id).slice(0, 40),
        body: String(b.text).slice(0, 2000),
        at: new Date(b.at || Date.now()).toISOString(),
        to: (b.to || []).slice(0, 1000),
        ...(b.n ? { n: String(b.n).slice(0, 80) } : {}),
      });
  for (const r of rep || [])
    if (r && r.id && r.text)
      out.push({
        legacy: 'w:' + String(r.id).slice(0, 38),
        body: String(r.text).slice(0, 2000),
        week: { wd: r.wd, tm: r.tm, q: r.q || '' },
        item: r.item || '',
        aud: r.aud || { all: true },
        ...resolve(r.aud),
      });
  return out;
}

/** Why an email copy did not go, in a few words, from the reason the server gave. */
export function castMailWhy(/** @type {string | null | undefined} */ why) {
  return (
    {
      no_consent: 'not agreed to email',
      suppressed: 'unsubscribed',
      email_off: 'email not switched on',
      marketing_off: 'email not switched on',
      no_sender: 'sender not set up',
      paused: 'your email is paused',
      self: 'you',
      bad_address: 'no address',
    }[String(why || '')] || ''
  );
}

/**
 * The few words that sum up who was emailed: "Emailed 3 · 9 not agreed to email". Empty when no copy was asked for.
 * @param {(string | null)[]} reasons one a client: 'q' queued, a reason, or null when no copy was asked for
 */
export function castMailSum(reasons) {
  const asked = reasons.filter(r => r != null);
  if (!asked.length) return '';
  const q = asked.filter(r => r === 'q').length,
    by = /** @type {Record<string, number>} */ ({});
  for (const r of asked)
    if (r !== 'q') by[castMailWhy(r) || 'not emailed'] = (by[castMailWhy(r) || 'not emailed'] || 0) + 1;
  return ['Emailed ' + q]
    .concat(
      Object.entries(by)
        .sort((x, y) => y[1] - x[1])
        .map(([w, n]) => n + ' ' + w),
    )
    .join(' · ');
}

/**
 * A template the coach saves: a name from the first words, and what goes with it.
 * @param {string} text
 * @param {string} [item]
 * @param {boolean} [email]
 * @param {string} [id]
 */
export function castTpl(text, item = '', email = false, id = '') {
  const t = String(text || '').trim(),
    n = t
      .replace(/\s*\{name\}[,.]?/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .slice(0, 6)
      .join(' ');
  return {
    id: id || 't' + Date.now().toString(36),
    n: (n.length > 40 ? n.slice(0, 40) : n) || 'Template',
    text: t.slice(0, 2000),
    ...(item ? { item } : {}),
    ...(email ? { email: true } : {}),
  };
}
