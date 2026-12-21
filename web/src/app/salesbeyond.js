// @ts-check
// Sales, rebuilt: round 4, beyond the other tools (owner's approval, 17 December 2026, "Approve as recommended", of
// "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp). The rules only; the screens are
// 08vz-salesbeyond.js and the database's half is supabase/migrations/20270502100000_sales_beyond.sql.
//
// - How a lead reads: the fit mark, how fast they answer and what they did of their own accord, each said in words.
//   Never a hidden number, never Ember AI: every line says what it was counted from.
// - Sources by clients who stay: of the people a source brought in as clients, how many were still coaching at
//   three months (sales_stay counts it; stayRows lays it out).
// - Win-back: people put on Not now whose day has come, and former clients a while after they left, each with words
//   ready to copy. Nothing is sent.
// - A setter's morning: their own list and their own reply time, never money.

/** A lead's reply speed counts only replies to something the team said. */
const MIN = 60000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;

/**
 * How long they take to answer the team: the middle of the gaps from a message of the team's to their next one.
 * @param {{ kind: string, at: string, body?: any }[]} events
 * @returns {{ med: number, n: number } | null} minutes, and how many replies it was counted from
 */
export function replySpeed(events) {
  const talk = (events || [])
    .filter(e => e && e.kind === 'talk' && e.body && (e.body.dir === 'us' || e.body.dir === 'them') && e.at)
    .map(e => ({ dir: e.body.dir, t: Date.parse(e.at) }))
    .filter(e => Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t);
  const gaps = [];
  let sent = null;
  for (const e of talk) {
    if (e.dir === 'us') {
      if (sent == null) sent = e.t;
    } else if (sent != null) {
      gaps.push(Math.max(0, Math.round((e.t - sent) / MIN)));
      sent = null;
    }
  }
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  const m = gaps.length >> 1;
  return { med: gaps.length % 2 ? gaps[m] : Math.round((gaps[m - 1] + gaps[m]) / 2), n: gaps.length };
}
/** "within the hour", "in about 5 hours", "in about 2 days" */
export function speedWords(mins) {
  if (mins < 60) return 'within the hour';
  if (mins < 36 * 60)
    return `in about ${Math.max(1, Math.round(mins / 60))} hour${Math.round(mins / 60) === 1 ? '' : 's'}`;
  const d = Math.round(mins / (24 * 60));
  return `in about ${d} day${d === 1 ? '' : 's'}`;
}

/** The three words for how a lead reads, from its lines: never a number. */
export const READ_WORDS = { warm: 'Warm', mixed: 'Some signs', cool: 'Cooling', none: '' };

/**
 * How a lead reads, line by line, each from something counted.
 * @param {any} l the lead as Sales holds it (kind, lastDir, lastAt, noshow)
 * @param {{ kind: string, at: string, body?: any }[]} events their timeline, as far as it was read
 * @param {{ k: string, hit: number, of: number } | null} fit the fit mark (salesnext.js), if rules are set
 * @param {number} [now]
 * @returns {{ k: 'warm' | 'mixed' | 'cool' | 'none', lines: { tone: 'good' | 'meh' | 'low', t: string }[] }}
 */
export function slLeadRead(l, events, fit, now = Date.now()) {
  /** @type {{ tone: 'good' | 'meh' | 'low', t: string }[]} */
  const lines = [];
  const ev = events || [];
  if (fit && fit.of)
    lines.push({
      tone: fit.k === 'strong' ? 'good' : fit.k === 'possible' ? 'meh' : 'low',
      t: `Fits ${fit.hit} of your ${fit.of} rules, from what they answered`,
    });
  const sp = replySpeed(ev);
  if (sp)
    lines.push({
      tone: sp.med <= 6 * 60 ? 'good' : sp.med <= 2 * 24 * 60 ? 'meh' : 'low',
      t: `Usually answers ${speedWords(sp.med)} (${sp.n} ${sp.n === 1 ? 'reply' : 'replies'})`,
    });
  if (l && l.lastDir === 'us' && l.lastAt && l.kind !== 'won' && l.kind !== 'lost') {
    const d = Math.floor((now - Date.parse(l.lastAt)) / DAY);
    if (d >= 3) lines.push({ tone: 'low', t: `No answer to your last message in ${d} days` });
  }
  const self = [];
  const made = ev.find(e => e.kind === 'created');
  const how = made && made.body ? made.body.how : '';
  if (how === 'page' || ev.some(e => e.kind === 'applied')) self.push('applied on your page');
  if (how === 'book' || ev.some(e => e.kind === 'call' && e.body && e.body.by === 'lead')) self.push('booked a call');
  if (how === 'enquire' || ev.some(e => e.kind === 'enquiry')) self.push('asked through your form');
  if (ev.some(e => e.kind === 'form_in')) self.push('answered a form you sent');
  if (ev.some(e => e.kind === 'again')) self.push('came back on their own');
  if (self.length) lines.push({ tone: 'good', t: 'Of their own accord they ' + andList(self) });
  const showed = ev.some(e => e.kind === 'call_went' && e.body && e.body.outcome === 'showed'),
    missed = (l && l.noshow) || ev.some(e => e.kind === 'call_went' && e.body && e.body.outcome === 'no_show');
  if (showed) lines.push({ tone: 'good', t: 'Showed for a call' });
  else if (missed) lines.push({ tone: 'low', t: 'Missed a call' });
  if (!lines.length) return { k: 'none', lines };
  const good = lines.filter(x => x.tone === 'good').length,
    low = lines.filter(x => x.tone === 'low').length;
  return { k: good > low && good >= 2 ? 'warm' : low > good ? 'cool' : 'mixed', lines };
}
/** "a, b and c" */
export function andList(xs) {
  return xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
}

/* ---------- sources by clients who stay ---------- */
/** How long a client must have been coaching to count as staying, in days (the plan's three months). */
export const STAY_DAYS = 90;
/** A rate is said only from this many behind it, as the report's other rates. */
export const STAY_MIN = 5;
/**
 * Rows of sales_stay laid out for the report: biggest source first, the rate only where enough reached three months.
 * @param {{ k: string, joined: number, due: number, stayed: number }[]} rows
 * @param {(k: string) => string} name
 */
export function stayRows(rows, name) {
  return (rows || [])
    .filter(r => r && r.joined > 0)
    .map(r => ({
      k: r.k,
      n: name(r.k) || 'Not set',
      joined: r.joined,
      due: r.due,
      stayed: r.stayed,
      words:
        r.due === 0
          ? 'None at three months yet'
          : r.due < STAY_MIN
            ? `${r.stayed} of ${r.due} still coaching`
            : `${Math.round((100 * r.stayed) / r.due)}% still coaching (${r.stayed} of ${r.due})`,
    }))
    .sort((a, b) => b.joined - a.joined || a.n.localeCompare(b.n));
}
/** One line made by counting: the source whose clients stay best, once at least two have enough behind them. */
export function stayLine(rows) {
  const ok = rows.filter(r => r.due >= STAY_MIN);
  if (ok.length < 2) return '';
  const best = ok.slice().sort((a, b) => b.stayed / b.due - a.stayed / a.due)[0];
  return `Clients from ${best.n} stay best: ${best.stayed} of ${best.due} were still coaching at three months.`;
}

/* ---------- win-back ---------- */
/** Former clients come up this long after they left, and stop coming up after a year. */
export const WB_AFTER = 60;
export const WB_UNTIL = 365;
/**
 * Who to get back in touch with today: Not now leads whose day has come, and former clients between two and twelve
 * months after they left (not one the coach put away, not one already back in the pipeline by name).
 * @param {any[]} leads @param {{ id: string, name: string, ended_at: string, why?: string }[]} former
 * @param {string} today YYYY-MM-DD @param {Record<string, any>} put away, by key ('l:' + id or 'f:' + id)
 */
export function winBack(leads, former, today, put = {}) {
  const t = Date.parse(today + 'T12:00:00Z');
  const names = new Set((leads || []).map(l => ((l.first || '') + ' ' + (l.last || '')).trim().toLowerCase()));
  const back = (leads || [])
    .filter(l => l.kind === 'nurture' && l.backOn && l.backOn <= today && !put['l:' + l.id])
    .sort((a, b) => String(a.backOn).localeCompare(String(b.backOn)));
  const gone = (former || [])
    .map(f => ({ ...f, days: Math.floor((t - Date.parse(f.ended_at)) / DAY) }))
    .filter(
      f =>
        f.days >= WB_AFTER &&
        f.days <= WB_UNTIL &&
        !put['f:' + f.id] &&
        f.why !== 'deleted' &&
        !names.has(
          String(f.name || '')
            .trim()
            .toLowerCase(),
        ),
    )
    .sort((a, b) => a.days - b.days);
  return { back, gone };
}
/** Words to start from, with the first name and the coach's own name filled in. The coach changes them before sending. */
export function winWords(kind, first, coach) {
  const hi = first ? `Hi ${first}` : 'Hi';
  const sign = coach ? `\n${coach}` : '';
  return kind === 'former'
    ? `${hi}, it's been a while! I was thinking about you and wondered how training has been going. If you'd like a hand getting back into it, I'd love to help. No pressure at all.${sign}`
    : `${hi}, you said to come back to you around now, so I'm checking in. Is now a better time to talk about coaching?${sign}`;
}

/* ---------- a setter's morning ---------- */
/**
 * What a setter or closer sees first: how many of their own need them, who has waited longest and their own reply
 * time this week. Never money.
 * @param {{ list: any[], oldest?: any }} work @param {{ replyMed?: number | null, replied?: number } | null} mine
 */
export function morningLines(work, mine) {
  const out = [];
  const n = (work && work.list && work.list.length) || 0;
  out.push(n ? `${n} of yours ${n === 1 ? 'needs' : 'need'} you this morning.` : 'Nobody of yours is waiting on you.');
  if (mine && mine.replied && mine.replyMed != null)
    out.push(
      `This week you answered someone new in ${mine.replyMed < 60 ? mine.replyMed + ' minutes' : Math.round(mine.replyMed / 60) + ' working hours'} (the middle of ${mine.replied}).`,
    );
  return out;
}
