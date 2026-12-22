// @ts-check
// Community's home (thread "Research, build and test Community", 17 December 2026, built overnight at Peter's word
// from the report "Community: the research and the improved feature set": https://claude.ai/artifact/2BnRvF7MFvtoYgdRj1E41J).
// The screens are in 08vz-cmyhome.js; the database's answer is community_home()
// (supabase/migrations/20270310100000_community_home.sql). This file holds the rules:
//   - homeFrom: the same answer worked out on the device, for the sample groups (and held to the same cases as the
//     SQL by web/test/cmyhome.test.mjs and supabase/tests/community-home.sql)
//   - needRows: what needs the coach, as rows in words, most pressing first
//   - groupLine: one sentence a group, made by counting, never by Ember AI
//   - welcomeWords: the start of a welcome the coach finishes and sends themselves
// The rules that hold: behaviours only (posts, reactions, days kept), never a figure about a member's body or food;
// a member is named only by the name they chose in that group, and only where the coach is asked to do something
// about them; nothing is ranked; nothing here sends anything.

export const CMH_QUESTION_AFTER = 3 * 3600e3; // a question waits three hours before it needs the coach
export const CMH_QUESTION_UNTIL = 7 * 864e5; // and stops being asked about after a week
export const CMH_WELCOME_DAYS = 14; // someone new is welcomed within a fortnight of joining
export const CMH_ASKED_DAYS = 7; // an invitation nobody answered in a week
export const CMH_QUIET_DAYS = 7; // a chat the coach has not posted in for a week
export const CMH_TRAVEL_DAYS = 3; // a traveller who kept nothing for three days

const DAY = 864e5;
const t = (/** @type {string | number | null | undefined} */ x) =>
  x == null ? NaN : typeof x === 'number' ? x : Date.parse(x);

/**
 * @typedef {{ link: string, state: string, name?: string, joined_at?: string | null, asked_at?: string | null }} HomeMember
 * @typedef {{ id: string | number, link: string | null, body?: string, at: string, pinned?: boolean }} HomePost
 * @typedef {{ id: string, kind: 'chat' | 'journey', name: string, closed?: boolean, to_all?: boolean, created?: string,
 *   start?: string | null, days?: number | null, members?: HomeMember[], posts?: HomePost[],
 *   reacts?: { post: string | number, link: string, at: string }[], reports?: (string | number)[],
 *   kept?: { link: string, day: string }[] }} HomeGroup
 * @typedef {{ k: string, g: string, n?: number, post?: string | number, name?: string, at?: string, body?: string,
 *   link?: string, since?: string | null }} HomeNeed
 */

/** a date as YYYY-MM-DD plus some days @param {string} d @param {number} n */
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
/** the last day of a journey @param {string} start @param {number | null | undefined} days */
export const journeyEnd = (start, days) => plus(start, Math.max(1, Math.min(Number(days) || 28, 90)) - 1);

/**
 * The home worked out on the device, as community_home() answers it.
 * @param {HomeGroup[]} groups
 * @param {number} now ms
 * @param {string} today YYYY-MM-DD
 */
export function homeFrom(groups, now, today) {
  /** @type {HomeNeed[]} */
  const needs = [];
  const week = now - 7 * DAY;
  const live = (/** @type {HomePost} */ p) => t(p.at) <= now;
  const lines = groups.map(g => {
    const ms = g.members || [],
      joined = ms.filter(m => m.state === 'joined'),
      posts = (g.posts || []).filter(live),
      coachPosts = posts.filter(p => !p.link),
      active = new Set([
        ...posts.filter(p => p.link && t(p.at) > week).map(p => p.link),
        ...(g.reacts || []).filter(r => r.link && t(r.at) > week).map(r => r.link),
      ]),
      last = (/** @type {HomePost[]} */ ps) =>
        ps.reduce((a, p) => (!a || t(p.at) > t(a) ? p.at : a), /** @type {string | null} */ (null)),
      quiet =
        g.kind === 'journey'
          ? joined.filter(m => !(g.kept || []).some(d => d.link === m.link && d.day > plus(today, -CMH_TRAVEL_DAYS)))
              .length
          : 0;
    return {
      id: g.id,
      kind: g.kind,
      name: g.name,
      closed: !!g.closed,
      to_all: !!g.to_all,
      members: joined.length,
      asked: ms.filter(m => m.state === 'asked').length,
      active: active.size,
      coach_last: last(coachPosts),
      last: last(posts),
      pinned: (g.posts || []).some(p => !p.link && p.pinned),
      start: g.start || null,
      days: g.days == null ? null : g.days,
      quiet,
      created: g.created || null,
    };
  });

  for (const g of groups) {
    const reported = new Set((g.reports || []).map(String));
    if (reported.size) needs.push({ k: 'report', g: g.id, n: reported.size });
  }
  // a member's question nobody answered: three hours to a week old, with no post from the coach since (newest five)
  /** @type {HomeNeed[]} */
  const qs = [];
  for (const g of groups) {
    if (g.kind !== 'chat' || g.closed) continue;
    const reported = new Set((g.reports || []).map(String));
    for (const p of g.posts || []) {
      const at = t(p.at);
      if (!p.link || !(p.body || '').includes('?') || at > now - CMH_QUESTION_AFTER || at <= now - CMH_QUESTION_UNTIL)
        continue;
      if (reported.has(String(p.id))) continue;
      if ((g.posts || []).some(q => !q.link && t(q.at) > at && t(q.at) <= now)) continue;
      const m = (g.members || []).find(x => x.link === p.link);
      qs.push({
        k: 'question',
        g: g.id,
        post: p.id,
        name: (m && m.name) || 'A member',
        at: p.at,
        body: (p.body || '').slice(0, 120),
      });
    }
  }
  needs.push(...qs.sort((a, b) => t(b.at) - t(a.at)).slice(0, 5));
  // someone new to welcome
  /** @type {HomeNeed[]} */
  const ws = [];
  for (const g of groups) {
    if (g.kind !== 'chat' || g.closed) continue;
    for (const m of g.members || []) {
      const at = t(m.joined_at);
      if (m.state !== 'joined' || !(at > now - CMH_WELCOME_DAYS * DAY)) continue;
      if ((g.posts || []).some(q => !q.link && t(q.at) > at && t(q.at) <= now)) continue;
      ws.push({ k: 'welcome', g: g.id, link: m.link, name: m.name || '', at: m.joined_at || '' });
    }
  }
  needs.push(...ws.sort((a, b) => t(b.at) - t(a.at)).slice(0, 8));
  for (const g of groups) {
    if (g.closed) continue;
    const n = (g.members || []).filter(m => m.state === 'asked' && t(m.asked_at) < now - CMH_ASKED_DAYS * DAY).length;
    if (n) needs.push({ k: 'asked', g: g.id, n });
  }
  for (const l of lines)
    if (
      l.kind === 'chat' &&
      !l.closed &&
      l.members > 0 &&
      t(l.created) < now - CMH_QUIET_DAYS * DAY &&
      !(t(l.coach_last) >= now - CMH_QUIET_DAYS * DAY)
    )
      needs.push({ k: 'quiet', g: l.id, since: l.coach_last });
  for (const l of lines)
    if (
      l.kind === 'journey' &&
      !l.closed &&
      l.quiet > 0 &&
      l.start &&
      l.start <= plus(today, -CMH_TRAVEL_DAYS) &&
      journeyEnd(l.start, l.days) >= today
    )
      needs.push({ k: 'travel', g: l.id, n: l.quiet });

  const chats = groups.filter(g => g.kind === 'chat'),
    under = groups.filter(
      g => g.kind === 'journey' && !g.closed && g.start && g.start <= today && journeyEnd(g.start, g.days) >= today,
    ),
    linksOf = (/** @type {HomeGroup[]} */ gs) =>
      new Set(gs.flatMap(g => (g.members || []).filter(m => m.state === 'joined').map(m => m.link)));
  const activeAll = new Set(
    groups.flatMap(g => [
      ...(g.posts || []).filter(p => p.link && t(p.at) > week && t(p.at) <= now).map(p => p.link),
      ...(g.reacts || []).filter(r => r.link && t(r.at) > week).map(r => r.link),
    ]),
  );
  return {
    groups: lines,
    needs,
    week: {
      members: linksOf(chats).size,
      active: activeAll.size,
      posts: groups.reduce(
        (n, g) => n + (g.posts || []).filter(p => !p.link && t(p.at) > week && t(p.at) <= now).length,
        0,
      ),
      travellers: linksOf(under).size,
    },
    setup: {
      chats: chats.length,
      joined: lines.filter(l => l.kind === 'chat' && (l.members > 0 || l.to_all)).length,
      pinned: lines.filter(l => l.kind === 'chat' && l.pinned).length,
      journeys: lines.filter(l => l.kind === 'journey').length,
    },
  };
}

/** how long ago, in plain words @param {string | null | undefined} at @param {number} now */
export function agoWords(at, now) {
  const ms = now - t(at);
  if (!(ms >= 0)) return '';
  const h = Math.floor(ms / 3600e3);
  if (h < 1) return 'just now';
  if (h < 24) return h === 1 ? 'an hour ago' : h + ' hours ago';
  const d = Math.floor(ms / DAY);
  return d === 1 ? 'yesterday' : d + ' days ago';
}
const nWord = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) =>
  `${n} ${n === 1 ? one : many}`;

/** the order a need is shown in: what someone is waiting on first */
const NEED_ORDER = ['report', 'question', 'welcome', 'travel', 'quiet', 'asked'];

/**
 * What needs the coach, as rows: a title, a line, the button and the action it opens.
 * @param {{ needs: HomeNeed[], groups: { id: string, name: string }[] }} home
 * @param {number} now
 */
export function needRows(home, now) {
  const nameOf = (/** @type {string} */ g) =>
    (home.groups.find(x => String(x.id) === String(g)) || { name: 'a group' }).name;
  return (home.needs || [])
    .slice()
    .sort((a, b) => NEED_ORDER.indexOf(a.k) - NEED_ORDER.indexOf(b.k))
    .map(x => {
      const g = String(x.g),
        gn = nameOf(g);
      switch (x.k) {
        case 'report':
          return {
            k: x.k,
            g,
            t: `${nWord(x.n || 0, 'message', 'messages')} reported in ${gn}`,
            s: 'Keep it or remove it. Whoever wrote it is not told who reported it.',
            go: 'Look',
            act: 'gcReports',
            data: { id: g },
          };
        case 'question':
          return {
            k: x.k,
            g,
            t: `${x.name} asked a question in ${gn}`,
            s: `"${x.body}" · ${agoWords(x.at, now)}, no reply from you yet`,
            go: 'Reply',
            act: 'cmhReply',
            data: { id: g, name: x.name || '' },
          };
        case 'welcome':
          return {
            k: x.k,
            g,
            t: `Welcome ${x.name} to ${gn}`,
            s: `Joined ${agoWords(x.at, now)}. A word from you is the best start.`,
            go: 'Welcome',
            act: 'cmhWelcome',
            data: { id: g, name: x.name || '' },
          };
        case 'travel':
          return {
            k: x.k,
            g,
            t: `${nWord(x.n || 0, 'traveller has', 'travellers have')} gone quiet on ${gn}`,
            s: `Nothing kept for ${CMH_TRAVEL_DAYS} days or more. The challenge's page says who, for you alone.`,
            go: 'See who',
            act: 'jrOpen',
            data: { id: g },
          };
        case 'quiet':
          return {
            k: x.k,
            g,
            t: `${gn} has not heard from you this week`,
            s: x.since ? `Your last post was ${agoWords(x.since, now)}.` : 'You have not posted in it yet.',
            go: 'Write',
            act: 'grOpen',
            data: { id: g },
          };
        default:
          return {
            k: x.k,
            g,
            t: `${nWord(x.n || 0, 'invitation', 'invitations')} to ${gn} not answered in a week`,
            s: 'They are still asked. You can ask again or leave it with them.',
            go: 'Open',
            act: 'grOpen',
            data: { id: g },
          };
      }
    });
}

/**
 * One sentence about a group, made by counting.
 * @param {{ kind: string, members: number, asked: number, active: number, coach_last: string | null, last: string | null,
 *   start?: string | null, days?: number | null, quiet: number, closed?: boolean }} l
 * @param {number} now
 * @param {string} today
 */
export function groupLine(l, now, today) {
  if (l.closed) return 'Closed: members read it, nothing new is written.';
  if (l.kind === 'journey') {
    if (!l.start) return `${nWord(l.members, 'traveller', 'travellers')}.`;
    if (l.start > today) return `${nWord(l.members, 'traveller', 'travellers')} so far. Starts ${l.start}.`;
    if (journeyEnd(l.start, l.days) < today) return `Finished. ${nWord(l.members, 'traveller', 'travellers')}.`;
    return `${nWord(l.members, 'traveller', 'travellers')}${l.quiet ? `, ${l.quiet} quiet for ${CMH_TRAVEL_DAYS} days` : ', all moving'}.`;
  }
  const parts = [nWord(l.members, 'member', 'members')];
  if (l.asked) parts.push(`${l.asked} still asked`);
  parts.push(l.active ? `${l.active} took part this week` : 'nobody took part this week');
  const you = l.coach_last ? `You last posted ${agoWords(l.coach_last, now)}.` : 'You have not posted yet.';
  return `${parts.join(', ')}. ${you}`;
}

/** the start of a welcome: the coach finishes it and presses Send themselves @param {string} name */
export const welcomeWords = name =>
  `Welcome, ${String(name || '').trim() || 'and welcome'}! `.replace('Welcome, and welcome! ', 'Welcome! ');

/** the counts the Set up page reads, from the home's own answer @param {{ setup?: any, groups?: any[], rhythms?: any[] } | null | undefined} home */
export function communityFacts(home) {
  const s = (home && home.setup) || {},
    everyone = ((home && home.groups) || []).filter(l => l.kind === 'chat' && l.to_all && !l.closed).length;
  const rhythm = ((home && home.rhythms) || []).filter((/** @type {any} */ r) => r.on).length;
  return {
    chats: s.chats || 0,
    joined: s.joined || 0,
    pinned: s.pinned || 0,
    journeys: s.journeys || 0,
    everyone,
    rhythm,
  };
}
