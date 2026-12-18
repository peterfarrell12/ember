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

/** A member's roles; a row from before roles is a coach. @param {{ roles?: string[] | null }} m */
export const rolesOf = m => (m && Array.isArray(m.roles) && m.roles.length ? m.roles : ['coach']);
/** Whether a member coaches clients: only those count toward the twenty and hold clients. */
export const isTeamCoach = m => rolesOf(m).includes('coach');

/**
 * The team in figures: coaches who joined, invitations still out (and not run out), people who left or were
 * removed, setters and closers who are not coaches, the coaches' clients and how many agreed.
 * @param {Member[]} members
 * @param {number} [now] ms, for which invitations have run out
 */
export function teamCounts(members, now = Date.now()) {
  const ms = members || [],
    on = ms.filter(m => m.status === 'active'),
    coaches = on.filter(isTeamCoach);
  return {
    coaches: coaches.length,
    invited: ms.filter(m => m.status === 'invited' && !inviteGone(m, now)).length,
    sales: on.length - coaches.length,
    removed: ms.filter(m => m.status === 'removed').length,
    clients: coaches.reduce((n, m) => n + (m.clients || 0), 0),
    agreed: coaches.reduce((n, m) => n + (m.agreed || 0), 0),
  };
}

/* ---------- roles (owner's approval, 15 December 2026, of "Team, deepened: the plan") ---------- */
/**
 * The three roles someone in a team can hold, any mix of them. The owner holds all three. What each can do is
 * said here once and drawn on the Roles screen, the invite sheet and the join screen.
 */
export const TEAM_ROLES = [
  {
    k: 'coach',
    n: 'Coach',
    what: 'Coaches clients of their own. Counts toward the twenty coaches a team can have.',
    can: [
      'Has their own clients, Library, forms and business, as any coach does',
      'Sees how many of their clients agreed to the team, never another coach’s clients',
      'Can ask to move a client to another coach in the team',
    ],
  },
  {
    k: 'setter',
    n: 'Setter',
    what: 'Works the leads in Sales: first replies, follow-ups, booking calls.',
    can: [
      'Sees the team’s leads and calls in Sales, not its clients',
      'Sees money only if the owner switches that on in Sales',
      'Does not count toward the twenty coaches, or toward a plan',
    ],
  },
  {
    k: 'closer',
    n: 'Closer',
    what: 'Takes the sales calls in Sales and records how each went.',
    can: [
      'Sees the calls booked with them and the leads behind them, not the team’s clients',
      'Sees money only if the owner switches that on in Sales',
      'Does not count toward the twenty coaches, or toward a plan',
    ],
  },
];
/** Roles in words: "Coach", "Setter and closer", "Coach, setter and closer". @param {string[]} roles */
export function roleWords(roles) {
  const ns = TEAM_ROLES.filter(r => (roles || []).includes(r.k)).map(r => r.n);
  if (!ns.length) return 'Coach';
  const low = ns.map((n, i) => (i ? n.toLowerCase() : n));
  return low.length === 1 ? low[0] : low.slice(0, -1).join(', ') + ' and ' + low[low.length - 1];
}
/** Roles kept in their usual order and only the three known; empty if none. @param {string[]} roles */
export const rolesClean = roles => TEAM_ROLES.map(r => r.k).filter(k => (roles || []).includes(k));

/** An invitation runs out 14 days after it was made (decision 6 of the plan). */
export const INVITE_DAYS = 14;
/** @param {{ status?: string, expires_at?: string | null }} m @param {number} [now] */
export const inviteGone = (m, now = Date.now()) =>
  !!m && m.status === 'invited' && !!m.expires_at && Date.parse(m.expires_at) <= now;
/** "Runs out in 3 days", "Runs out today", "Ran out". @param {{ expires_at?: string | null }} m @param {number} [now] */
export function inviteLeft(m, now = Date.now()) {
  if (!m || !m.expires_at) return '';
  const ms = Date.parse(m.expires_at) - now;
  if (ms <= 0) return 'Ran out';
  const d = Math.floor(ms / 864e5);
  return d < 1 ? 'Runs out today' : d === 1 ? 'Runs out tomorrow' : 'Runs out in ' + d + ' days';
}
/** An invitation not used five days after it was made is something for the owner to look at. */
export const inviteStale = (m, now = Date.now()) =>
  !!m && m.status === 'invited' && !inviteGone(m, now) && !!m.created_at && now - Date.parse(m.created_at) >= 5 * 864e5;

/* ---------- figures by coach ---------- */
/** The periods the Figures tab offers, in days. */
export const FIG_DAYS = [7, 28, 90];
/**
 * How long a coach takes to answer, in words. @param {number | null | undefined} mins
 * @returns {string} '' when there is no figure
 */
export function replyWords(mins) {
  if (mins == null || !isFinite(mins)) return '';
  if (mins < 60) return Math.max(1, Math.round(mins)) + ' min';
  const h = mins / 60;
  if (h < 24) return (h < 10 ? Math.round(h * 2) / 2 : Math.round(h)) + ' h';
  const d = h / 24;
  return (Math.round(d * 2) / 2).toString().replace('.5', '½') + (d < 1.25 ? ' day' : ' days');
}
/**
 * A coach's row of the figures, in words, for the table and the member's own page. A rate is drawn only where
 * the database gave one (five clients or more); otherwise it says why it is left out.
 * @param {{ clients: number, new: number, moved_in: number, moved_out: number, ended: number, ck_due: number,
 *   ck_on_time?: number | null, ck_late: number, reply_n: number, reply_mins?: number | null, small?: boolean }} f
 */
export function figWords(f) {
  const small = !!f.small;
  return {
    clients: String(f.clients || 0),
    came:
      [f.new ? f.new + ' new' : '', f.moved_in ? f.moved_in + ' moved in' : ''].filter(Boolean).join(', ') || 'None',
    went:
      [f.ended ? f.ended + ' ended' : '', f.moved_out ? f.moved_out + ' moved on' : ''].filter(Boolean).join(', ') ||
      'None',
    ontime: small
      ? 'Under 5 clients'
      : f.ck_due
        ? (f.ck_on_time || 0) + ' of ' + f.ck_due + ' (' + Math.round((100 * (f.ck_on_time || 0)) / f.ck_due) + '%)'
        : 'None due',
    late: String(f.ck_late || 0),
    reply: small ? 'Left out' : f.reply_n ? replyWords(f.reply_mins) || '–' : 'No messages',
  };
}
/** What each figure means, said under the table. Counted, never estimated. */
export const FIG_NOTES = [
  'On time: weekly check-ins answered within 48 hours of coming in.',
  'Reply time: the middle of how long a client waited from their first message to their coach’s next one.',
  'A rate is left out for a coach with fewer than five clients, so it never points at one client.',
];

/** Each heading of the figures, opened: what it counts. */
export const FIG_HELP = {
  came: ['Came', 'Clients who accepted an invitation from this coach in the period, and clients moved to them.'],
  went: ['Went', 'Coaching that ended in the period, and clients moved on to another coach.'],
  ontime: [
    'Check-ins on time',
    'Weekly check-ins that came in during the period, and how many the coach answered within 48 hours. Left out for a coach with fewer than five clients.',
  ],
  late: ['Waiting over 48 h', 'Weekly check-ins that came in and have waited more than 48 hours for an answer.'],
  reply: [
    'Reply time',
    'For each client message that opened a conversation, how long until the coach’s next message; the middle one of those. Left out for a coach with fewer than five clients.',
  ],
};

/* ---------- moving a client to another coach ---------- */
/** Why a client is moved: the database's own list. */
export const MOVE_REASONS = [
  ['fit', 'A better fit'],
  ['capacity', 'Their coach is full'],
  ['leaving', 'Their coach is leaving'],
  ['away', 'Their coach is away'],
  ['asked', 'The client asked'],
  ['other', 'Something else'],
];
export const moveReason = k => (MOVE_REASONS.find(r => r[0] === k) || ['', ''])[1];
/**
 * Where a move stands, in words, for whoever is looking. me: the reader's id.
 * @param {{ state: string, from: string, to: string, asked_by?: string, declined_by?: string | null,
 *   from_name?: string, to_name?: string, day?: string }} v
 * @param {string} me
 */
export function moveState(v, me) {
  const to = v.to === me ? 'you' : v.to_name || 'the new coach';
  switch (v.state) {
    case 'asked':
      return v.to === me ? 'Waiting for you to take them on' : 'Waiting for ' + to + ' to take them on';
    case 'taken':
      return 'Waiting for the client to agree';
    case 'agreed':
      return 'Agreed. Moves on ' + (v.day || 'the day set');
    case 'done':
      return 'Moved';
    case 'declined':
      return v.declined_by === 'client'
        ? 'The client said not now'
        : (v.to === me ? 'You' : to) + ' could not take them on';
    case 'cancelled':
      return 'Taken back';
    default:
      return '';
  }
}
/** A move still under way. */
export const moveOpen = v => !!v && ['asked', 'taken', 'agreed'].includes(v.state);

/**
 * What a client reads when asked to move. Drafted for the owner of Ember to check: it is consent wording.
 * @param {{ from: string, to: string, team: string, owner: string, day: string, by_owner?: boolean }} w
 */
export function moveWords(w) {
  const asker = w.by_owner ? w.owner || 'The team’s owner' : w.from || 'Your coach';
  return {
    title: 'Move to ' + w.to + '?',
    lead:
      asker +
      ' would like ' +
      w.to +
      ', who also coaches in ' +
      (w.team || 'the team') +
      ', to be your coach from ' +
      w.day +
      '.',
    keeps:
      'What you share stays as you set it, and goes to ' +
      w.to +
      ' instead, except a cycle you share, which you can choose again for ' +
      w.to +
      '. Your programme, targets and habits come with you; guides, files, meal plans and packages from ' +
      (w.from || 'your coach') +
      ' do not. ' +
      (w.from || 'Your coach') +
      ' stops seeing anything of yours on that day.',
    note: 'A note for ' + w.to + ' from ' + asker,
    ck: 'Let ' + w.to + ' read my past check-ins',
    ckSub:
      'Off unless you tick it. Your conversation with ' + (w.from || 'your coach') + ' stays where it is either way.',
    no: 'Nothing changes unless you agree. You can say not now, and take back a yes until the day.',
  };
}

/**
 * Needs you, at the top of the Team page: what is waiting on the reader, made by rules from what the page
 * already holds. Owner: moves waiting on them, invitations unused five days, coaches with late check-ins.
 * Coach: moves waiting on them. Each row: { k, t, act, id }.
 * @param {{ role: string, members?: Member[] }} mine
 * @param {any[]} moves
 * @param {any[] | null} figs the coaches' rows from coach_team_figures, if fetched
 * @param {string} me
 * @param {number} [now]
 */
export function teamNeeds(mine, moves, figs, me, now = Date.now()) {
  /** @type {{ k: string, t: string, act: string, id: string }[]} */
  const out = [];
  for (const v of moves || [])
    if (v.state === 'asked' && v.to === me)
      out.push({
        k: 'move',
        t: (v.client || 'A client') + ' · asked to move to you by ' + (v.from_name || 'a coach'),
        act: 'tmMoveTake',
        id: v.id,
      });
  if (mine && mine.role === 'owner') {
    for (const m of mine.members || [])
      if (inviteStale(m, now))
        out.push({
          k: 'inv',
          t: (m.name || 'An invitation') + ' has not used their invitation yet',
          act: 'tmCopy',
          id: m.code || '',
        });
    for (const f of figs || [])
      if (f.ck_late > 0 && !f.owner)
        out.push({
          k: 'late',
          t: f.name + ' has ' + f.ck_late + (f.ck_late === 1 ? ' check-in' : ' check-ins') + ' waiting over 48 hours',
          act: 'tmFigs',
          id: f.coach,
        });
  }
  return out;
}

/**
 * The accept screen's question about the team, when the coach who invited them is in one. Unticked; drafted
 * for the owner of Ember to check, as consent wording. @param {{ coach: string, team: string, owner: string }} w
 */
export function teamAcceptAsk(w) {
  const c = teamConsent(w);
  return { label: c.label, sub: c.sees + ' Off unless you tick it; you can change it later under Your coach.' };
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

/**
 * What someone reads before joining a team, for the roles they were invited to.
 * @param {{ team: string, owner: string, roles?: string[] }} w
 */
export function teamJoinWords(w) {
  const o = w.owner || 'The owner',
    roles = w.roles && w.roles.length ? w.roles : ['coach'];
  const out = [];
  if (roles.includes('coach'))
    out.push(
      'Your clients stay yours. Nothing changes in what you set for them or what they see from you.',
      o +
        ' will see how many clients you have. ' +
        o +
        ' sees a client of yours only after that client switches it on themselves, and can then read what they share with you, their check-ins and your conversation, and write in it.',
      'Your notes, tags, Library and business stay yours and are not shared. You do not see other coaches’ clients.',
    );
  if (roles.includes('setter') || roles.includes('closer'))
    out.push(
      'As a ' +
        roleWords(roles.filter(r => r !== 'coach')).toLowerCase() +
        ' you work in ' +
        (w.team || 'the team') +
        '’s Sales: its leads and calls. You do not see its clients.',
    );
  out.push(
    roles.includes('coach')
      ? 'You can leave the team at any time, and ' + o + ' stops seeing your clients at once.'
      : 'You can leave the team at any time.',
  );
  return out;
}

// Running a team (room, away and cover, the hand-over, spot checks, activity, the sample team) is in its own
// module, and reaches the numbered files through this one so the list of modules stays as it is.
export {
  tmDay,
  ROOM_MAX,
  roomOf,
  roomWords,
  roomClean,
  awayOf,
  awayCheck,
  awayStarter,
  memberState,
  roomOrder,
  handSpread,
  runNeeds,
  SPOT_GOAL,
  SPOT_VERDICTS,
  spotCheck,
  spotLine,
  activityWords,
  ACTIVITY_DAYS,
  sampleTeam,
} from './teamrun.js';
