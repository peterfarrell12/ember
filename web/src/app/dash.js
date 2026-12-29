// @ts-check
// The coach's dashboard: its rules, so they can be tested on their own. The screens are in 08vq-dash.js.
//
// Nothing here reads a client's data. It is handed the queue the desk already makes (08r-desk.js) and a few
// plain facts about each client, and says how they are grouped, named and counted.

/** The kinds a waiting thing can be, in the order the filters are shown. */
export const DASH_KINDS = /** @type {const} */ ([
  ['ck', 'Check-ins'],
  ['msg', 'Messages'],
  ['look', 'Needs a look'],
  ['plan', 'Plans'],
  ['biz', 'Business'],
]);

/* a queue item's id starts with what it is ("ck:", "flag:", ...): which filter it belongs under */
const KIND_OF = {
  ck: 'ck', // a check-in to answer
  late: 'ck', // a check-in that has not come in
  msg: 'msg', // unread messages
  rule: 'msg', // a message one of the coach's rules has prepared
  pkm: 'msg', // a package's message step, waiting to be sent or skipped
  flag: 'look', // slipping, with the reason
  hand: 'look', // joined from sales: the hand-over note to read
  newc: 'look', // a new client who has stalled in their first fortnight
  intake: 'look', // very low intake or fast loss
  hbm: 'look', // a habit that has slipped
  pkg: 'look', // behind on a package
  prog: 'plan', // a programme in its last week
  lined: 'plan', // a meal plan or package ending with nothing after it
  brk: 'plan', // a break the coach set, ending soon or just over
  phase: 'plan', // a phase about to end
  race: 'plan', // race day this week, or just gone (08vw-racedesk.js)
  hbn: 'plan', // a habit that has run its course
  no: 'plan', // an offer they turned down
  app: 'biz', // an application from the coach's page
  pay: 'biz', // a payment that did not go through
  lead: 'biz', // a lead to get back to
  sl: 'biz', // Sales: a new lead to answer, a follow-up due, someone to come back to
  mk: 'biz', // Marketing: a post that did not go out, or is the coach's to post now (08vv-calbiz.js)
  tm: 'look', // Team: a coach full or away, a move or hand-over waiting, spot checks
  rev: 'biz', // the coach's own weekly review, from the review day until it is done
  money: 'biz', // Money: a payment that looks missed, a term ending with nothing recorded (08vy-money.js)
};
/* which area of Ember a queue item comes from, named on its row in Needs you */
const AREA_OF = { pay: 'Finance', app: 'Sales', lead: 'Sales', sl: 'Sales', mk: 'Marketing', rev: 'Your week' };
/**
 * The area a queue item comes from: Clients unless it is Sales, Money or the coach's own week.
 * @param {string} id
 */
export const rowArea = id => AREA_OF[String(id).split(':')[0]] || 'Clients';
/**
 * Which filter a queue item belongs under.
 * @param {string} id
 */
export const queueKind = id => KIND_OF[String(id).split(':')[0]] || 'look';

/* A message that is ready to go keeps a row of its own, with its words and Send in full: it is never folded
   into a small button on someone's row, where one tap would send it unread. */
const OWN_ROW = ['rule', 'pkm'];

/**
 * One row for each person: everything waiting about a client is gathered on their row, the most pressing
 * first. Something that is not about a client (a lead, an application) keeps a row of its own, and so does
 * a message waiting to be sent.
 * Rows come back most pressing first; the order of equals is the order they were given in.
 * @template {{ id: string, pri: number, c?: { id: string } | null }} Q
 * @param {Q[]} items
 * @returns {{ key: string, cid: string, pri: number, items: Q[], kinds: string[] }[]}
 */
export function groupQueue(items) {
  /** @type {Map<string, { key: string, cid: string, pri: number, items: Q[], kinds: string[], at: number }>} */
  const rows = new Map();
  items.forEach((q, at) => {
    const cid = q.c && q.c.id ? q.c.id : '',
      own = !cid || OWN_ROW.includes(String(q.id).split(':')[0]),
      key = own ? 'q:' + q.id : 'c:' + cid;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { key, cid, pri: q.pri, items: [], kinds: [], at }));
    r.items.push(q);
    r.pri = Math.max(r.pri, q.pri);
    const k = queueKind(q.id);
    if (!r.kinds.includes(k)) r.kinds.push(k);
  });
  return [...rows.values()]
    .map(r => ({ ...r, items: r.items.slice().sort((a, b) => b.pri - a.pri) }))
    .sort((a, b) => b.pri - a.pri || a.at - b.at)
    .map(({ at, ...r }) => r);
}

/**
 * The rows a filter shows, with the thing the filter is about first on each row.
 * @template {{ id: string, pri: number }} Q
 * @template {{ items: Q[], kinds: string[] }} R
 * @param {R[]} rows
 * @param {string} kind '' or 'all' for everything
 * @returns {R[]}
 */
export function filterRows(rows, kind) {
  if (!kind || kind === 'all') return rows;
  return rows
    .filter(r => r.kinds.includes(kind))
    .map(r => ({
      ...r,
      items: r.items.filter(q => queueKind(q.id) === kind).concat(r.items.filter(q => queueKind(q.id) !== kind)),
    }));
}

/**
 * How many rows each filter would show.
 * @param {{ kinds: string[] }[]} rows
 * @returns {Record<string, number>}
 */
export function kindCounts(rows) {
  /** @type {Record<string, number>} */
  const n = { all: rows.length };
  for (const [k] of DASH_KINDS) n[k] = rows.filter(r => r.kinds.includes(k)).length;
  return n;
}

/** The states a client can be in, in the order they are drawn: the ones that ask for the coach come first. */
export const DASH_STATES = /** @type {const} */ ([
  ['look', 'Needs a look'],
  ['quiet', 'Quiet'],
  ['new', 'New'],
  ['ok', 'On track'],
  ['paused', 'Paused'],
]);

/**
 * Where a client stands, as one word. Paused comes first, because nothing is asked of a paused client.
 * Quiet is a client whose only flag is that nothing has come from them for some days; anything else flagged
 * is "needs a look". New is the first fortnight with the coach.
 * @param {{ paused?: boolean, alerts?: string[], slipping?: boolean, since?: string, today: string }} c
 *   alerts: the coach's flags in words (alertsFor). slipping: engagement is slipping or behind.
 *   since: the day they started with the coach, YYYY-MM-DD. today: YYYY-MM-DD.
 * @returns {'paused' | 'look' | 'quiet' | 'new' | 'ok'}
 */
export function clientState(c) {
  if (c.paused) return 'paused';
  const al = c.alerts || [],
    idle = al.filter(a => /^No activity/.test(a)).length;
  if (al.length > idle || (c.slipping && !idle)) return 'look';
  if (idle) return 'quiet';
  if (c.since && daysBetween(c.since, c.today) < 14) return 'new';
  return 'ok';
}
/** @param {string} a @param {string} b */
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

/**
 * How many clients are in each state.
 * @param {string[]} states
 * @returns {Record<string, number>}
 */
export function stateCounts(states) {
  /** @type {Record<string, number>} */
  const n = {};
  for (const [k] of DASH_STATES) n[k] = 0;
  for (const s of states) if (s in n) n[s]++;
  return n;
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
/** "a, b and c" @param {string[]} xs */
const listWords = xs => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

/**
 * The day in one line, from counts alone: what is waiting, by kind, and what is in the diary today.
 * Written by rules, never by Ember AI, so it is there the moment the page opens and says only what is counted.
 * @param {{ rows: number, n: Record<string, number>, calls?: number, due?: number, none?: boolean }} d
 *   rows: how many rows are waiting. n: rows by kind (kindCounts). calls: calls today. due: check-ins due today.
 * @returns {string}
 */
export function dayLine(d) {
  const n = d.n || {},
    parts = [
      n.ck ? plural(n.ck, 'check-in', 'check-ins') : '',
      n.msg ? plural(n.msg, 'conversation to answer', 'conversations to answer') : '',
      n.look ? plural(n.look, 'client to look at', 'clients to look at') : '',
      n.plan ? plural(n.plan, 'plan to move on', 'plans to move on') : '',
      n.biz ? plural(n.biz, 'thing for the business', 'things for the business') : '',
    ].filter(Boolean),
    diary = [
      d.calls ? plural(d.calls, 'call', 'calls') : '',
      d.due ? plural(d.due, 'check-in due', 'check-ins due') : '',
    ].filter(Boolean),
    first = d.rows
      ? d.rows === 1
        ? 'One person needs you: ' + listWords(parts).replace(/^1 /, 'a ') + '.'
        : d.rows + ' people need you: ' + listWords(parts) + '.'
      : d.none
        ? 'You have no clients on Ember yet. Your next steps are here.'
        : 'Nothing is waiting for you.',
    second = diary.length ? ' Today: ' + listWords(diary) + '.' : '';
  return first + second;
}

/**
 * "Good morning", by the hour on the coach's own clock.
 * @param {number} hour 0 to 23
 */
export const dayGreeting = hour =>
  hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

/** The cards a coach can arrange: id, name, and the column it sits in on a computer (0 the wider, left one). */
export const DASH_CARDS = /** @type {const} */ ([
  ['todo', 'Needs you', 0],
  ['week', 'This week, everyone', 0],
  ['today', 'Today and the fortnight', 1],
  ['wins', 'Wins', 1],
  ['newc', 'New this fortnight', 1],
  ['svc', 'Your service', 1],
  ['biz', 'Your business', 1],
  ['phases', 'Phases', 1],
  ['act', 'Recent activity', 1],
]);

/**
 * The coach's arrangement, made safe: every card once, in their order, with the ones they hid. A card added to
 * Ember after they arranged the page goes where it would have been by default, and shows.
 * @param {{ o?: unknown, off?: unknown } | null | undefined} saved
 * @returns {{ o: string[], off: string[] }}
 */
export function dashLayout(saved) {
  const all = DASH_CARDS.map(c => c[0]),
    was = (saved && Array.isArray(saved.o) ? saved.o : []).filter((k, i, a) => all.includes(k) && a.indexOf(k) === i),
    o = was.slice();
  all.forEach((k, i) => {
    if (o.includes(k)) return;
    // after the nearest card before it in the default order that is already placed
    const before = all
      .slice(0, i)
      .reverse()
      .find(x => o.includes(x));
    o.splice(before ? o.indexOf(before) + 1 : 0, 0, k);
  });
  const off = (saved && Array.isArray(saved.off) ? saved.off : []).filter(
    (k, i, a) => all.includes(k) && a.indexOf(k) === i,
  );
  return { o, off };
}

/**
 * Move a card one place up or down among the cards of its own column, which is how the coach sees them.
 * @param {{ o: string[], off: string[] }} lay
 * @param {string} id
 * @param {number} dir -1 up, 1 down
 * @returns {{ o: string[], off: string[] }}
 */
export function dashMove(lay, id, dir) {
  const col = k => (DASH_CARDS.find(c => c[0] === k) || [])[2],
    mine = lay.o.filter(k => col(k) === col(id)),
    at = mine.indexOf(id),
    swap = mine[at + (dir < 0 ? -1 : 1)];
  if (at < 0 || !swap) return lay;
  const o = lay.o.slice(),
    a = o.indexOf(id),
    b = o.indexOf(swap);
  o[a] = swap;
  o[b] = id;
  return { o, off: lay.off };
}

/**
 * The days a "Later" can put something off by.
 * @type {[number, string][]}
 */
export const LATER = [
  [1, 'Tomorrow'],
  [3, 'In 3 days'],
  [7, 'Next week'],
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Ideas for a message to one client, made by rules from what their row is about, where they stand and the
 * coach's own clock: no Ember AI and no wait. Each idea is a pill's words (`l`) and the message (`t`), which
 * the coach changes before anything is sent. At most four, the row's own first.
 * @param {{
 *   first: string,
 *   kind?: string,
 *   why?: string,
 *   st?: { logged7?: number | null, streak?: number, sess7?: number, plan7?: number } | null,
 *   lastFood?: string | null,
 *   late?: number,
 *   now: Date,
 * }} o kind is the row's first item's kind (the part of its id before the colon, `w` for a win); lastFood is
 *   the last day food was logged (YYYY-MM-DD), only where the client shares food; late is how many days a
 *   check-in is overdue, when it is known
 * @returns {{ l: string, t: string }[]}
 */
export function msgIdeas(o) {
  const n = o.first || 'there',
    st = o.st || {},
    now = o.now,
    wd = now.getDay(),
    hr = now.getHours(),
    out = [];
  const put = (l, t) => {
    if (out.length < 4 && !out.some(x => x.l === l)) out.push({ l, t });
  };
  // what the row is about comes first
  if (o.kind === 'late')
    put(
      o.late && o.late > 0 ? 'Check-in ' + o.late + ' day' + (o.late === 1 ? '' : 's') + ' late' : 'Check-in not in',
      `Hi ${n}, your check-in for this week has not come in yet. Send it over when you get a minute and I will go through it.`,
    );
  if (o.kind === 'hbm')
    put(
      'A habit has slipped',
      `Hi ${n}, I noticed ${o.why ? o.why.split(':')[0].trim().toLowerCase() : 'one of your habits'} has slipped the last few days. What got in the way? We can make it smaller if it is too much right now.`,
    );
  if (o.kind === 'pkg')
    put(
      'Catching up',
      `Hi ${n}, you are a few steps behind on the plan. No stress: pick the one that matters most today and we will take it from there.`,
    );
  if (o.kind === 'prog' || o.kind === 'phase')
    put(
      'What comes next',
      `Hi ${n}, we are coming to the end of this block. How has it felt? Tell me what you enjoyed and what you would change, and I will plan the next one around it.`,
    );
  if (o.kind === 'no')
    put(
      'What did not suit',
      `Hi ${n}, I saw the plan I sent was not right for you. Tell me what did not suit and I will change it.`,
    );
  // where they stand
  if (o.lastFood) {
    const gap = Math.round(
      (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.parse(o.lastFood + 'T00:00:00Z')) / 864e5,
    );
    if (gap >= 2) {
      const since = gap <= 6 ? WEEKDAYS[new Date(o.lastFood + 'T12:00:00Z').getUTCDay()] : gap + ' days';
      put(
        gap <= 6 ? 'No food logged since ' + since : 'No food logged in ' + since,
        `Hi ${n}, I noticed nothing has been logged since ${gap <= 6 ? since : gap + ' days ago'}. No judgement at all: log today's meals when you can and we will pick it up from there.`,
      );
    }
  }
  if (st.logged7 === 7)
    put(
      '7 days of food logged',
      `Hi ${n}, food logged every day this week. That consistency is what makes the rest work. Well done.`,
    );
  else if (st.streak && st.streak >= 7)
    put(st.streak + '-day streak', `Hi ${n}, ${st.streak} days in a row now. Keep that going, it is adding up.`);
  if (st.plan7 && st.sess7 != null && st.sess7 >= st.plan7)
    put('Every session done', `Hi ${n}, every session done this week. Great work. How is the body feeling?`);
  else if (st.plan7 && st.sess7 != null && wd >= 4)
    put(
      st.sess7 + ' of ' + st.plan7 + ' sessions',
      `Hi ${n}, ${st.sess7} of ${st.plan7} sessions done so far this week. Can you fit ${st.plan7 - st.sess7 === 1 ? 'the last one' : 'one more'} in before the week is out?`,
    );
  // the day and the time
  if (wd === 1) put('Start of the week', `Hi ${n}, new week. What is the one thing you want to get right this week?`);
  else if (wd === 5 || wd === 6)
    put(
      'Before the weekend',
      `Hi ${n}, weekends are where most plans slip. What is one thing you will keep to this weekend?`,
    );
  else if (wd === 0) put('Sunday plan', `Hi ${n}, have a think tonight about the week ahead. What needs planning?`);
  if (hr >= 18) put('This evening', `Hi ${n}, how did today go?`);
  else if (hr < 11) put('This morning', `Morning ${n}, what is the plan for today?`);
  put('Just checking in', `Hi ${n}, just checking in. How has the week been going?`);
  return out;
}

/**
 * What Ember AI sent back as ideas for a message, made safe: three at most, each with a short name and words.
 * @param {unknown} r
 * @returns {{ l: string, t: string }[]}
 */
export function aiIdeas(r) {
  const xs =
    r && typeof r === 'object' && Array.isArray(/** @type {any} */ (r).ideas) ? /** @type {any} */ (r).ideas : [];
  return xs
    .filter(x => x && typeof x.text === 'string' && x.text.trim())
    .map(x => ({
      l:
        String(x.label || '')
          .trim()
          .slice(0, 40) || 'An idea',
      t: x.text.trim().slice(0, 600),
    }))
    .slice(0, 3);
}
