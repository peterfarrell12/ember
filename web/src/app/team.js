// @ts-check
// A coaching team: its rules, so they can be tested on their own. The screens are in 08vw-team.js and the
// database's side in supabase/migrations/20261226100000_coach_teams.sql.
//
// A team is an owner and the coaches they invited. Each client still belongs to one coach. The owner sees a
// coach's client only once that client has switched it on, sees what the coach sees (never the client's cycle
// or a progress photo), can write into the one conversation, and sets nothing. A coach in a team does not see
// another coach's clients. Nothing here reads anything: it is handed what the coach_team_* functions gave.

/** The most coaches a team can hold, as the database allows. */
export const TEAM_MAX = 20;

/** A link that invites a coach to a team ends with this and the code. */
export const TEAM_HASH = '#team=';
/** @param {string} hash @returns {string} the code in an invitation link, or '' */
export function teamCode(hash) {
  const m = /^#team=([A-Za-z0-9]{8})$/.exec(hash || '');
  return m ? m[1].toUpperCase() : '';
}

/**
 * @typedef {{ id: string, coach?: string | null, name: string, status: string, code?: string | null,
 *   joined_at?: string | null, clients?: number, agreed?: number }} Member
 * @typedef {{ link: string, coach: string, uid: string, name: string, share?: Record<string, unknown>,
 *   since?: string | null, at?: string | null, goal?: string, st?: Record<string, any>, ev?: any[],
 *   ck?: { week: string, at: string, answered: boolean } | null }} TeamClient
 */

/** A coach's name as the owner reads it. @param {Member[]} members @param {string} coachId */
export const coachName = (members, coachId) =>
  ((members || []).find(m => m.coach === coachId) || { name: '' }).name || 'A coach';

/**
 * The team in figures: coaches who joined, invitations still out, their clients and how many agreed.
 * @param {Member[]} members
 */
export function teamCounts(members) {
  const on = (members || []).filter(m => m.status === 'active');
  return {
    coaches: on.length,
    invited: (members || []).length - on.length,
    clients: on.reduce((n, m) => n + (m.clients || 0), 0),
    agreed: on.reduce((n, m) => n + (m.agreed || 0), 0),
  };
}

/**
 * The clients the owner's list shows: one coach's or everyone's, matching what was typed, by name.
 * @param {TeamClient[]} clients
 * @param {{ coach?: string, q?: string }} f coach: a coach's id, or '' for all coaches
 */
export function teamFilter(clients, f = {}) {
  const q = (f.q || '').trim().toLowerCase();
  return (clients || [])
    .filter(c => (!f.coach || c.coach === f.coach) && (!q || c.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * How many of a coach's clients the owner cannot see, said in words; '' when every one agreed.
 * A client who has not agreed is never named to the owner, only counted.
 * @param {Member} m
 */
export function notAgreedWords(m) {
  const n = Math.max(0, (m.clients || 0) - (m.agreed || 0));
  return n ? n + (n === 1 ? ' client has' : ' clients have') + ' not switched this on' : '';
}

/**
 * Who wrote a message on a link, for the two people on it: 'team' is the team's owner, who is neither.
 * @param {{ sender: string }} m
 * @param {{ coach_id: string, client_id?: string | null }} link
 */
export const msgBy = (m, link) =>
  m.sender === link.coach_id ? 'coach' : m.sender === link.client_id ? 'client' : 'team';

/**
 * The owner's view of a conversation, in the shape the chat draws: f is 'o' for the owner's own messages, 'c'
 * for the coach's and 'u' for the client's.
 * @param {{ id: number, body: string, created_at: string, by: string, ref?: any }[]} rows
 */
export function teamThread(rows) {
  return (rows || []).map(m => ({
    id: 'm' + m.id,
    t: m.body,
    ts: Date.parse(m.created_at),
    f: m.by === 'me' || m.by === 'team' ? 'o' : m.by === 'coach' ? 'c' : 'u',
    ...(m.ref ? { ref: m.ref } : {}),
  }));
}

/**
 * What a client reads before switching it on. Drafted for the owner of Ember to check: it is consent wording.
 * @param {{ coach: string, team: string, owner: string }} w
 */
export function teamConsent(w) {
  const c = w.coach || 'Your coach',
    o = w.owner || 'the team’s owner';
  return {
    title: c + ' coaches as part of ' + (w.team || 'a team'),
    lead:
      o +
      ' runs the team and would like to see what you share with ' +
      c +
      ', so that someone can look after you when ' +
      c +
      ' is away.',
    label: 'Let ' + o + ' see it too',
    sees:
      o +
      ' would see what ' +
      c +
      ' sees: the areas you share, your check-ins and your messages with ' +
      c +
      ', and could message you. Never your progress photos, and never your cycle.',
    off: 'It is off until you switch it on, and you can switch it off at any time: ' + o + ' stops seeing it at once.',
    never: 'Nobody else in the team sees anything of yours.',
  };
}

/** What a coach reads before joining a team. @param {{ team: string, owner: string }} w */
export function teamJoinWords(w) {
  const o = w.owner || 'The owner';
  return [
    'Your clients stay yours. Nothing changes in what you set for them or what they see from you.',
    o +
      ' will see how many clients you have. ' +
      o +
      ' sees a client of yours only after that client switches it on themselves, and can then read what they share with you, their check-ins and your conversation, and write in it.',
    'Your notes, tags, Library and business stay yours and are not shared. You do not see other coaches’ clients.',
    'You can leave the team at any time, and ' + o + ' stops seeing your clients at once.',
  ];
}
