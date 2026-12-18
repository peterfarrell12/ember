// @ts-check
/* Running a team, not only listing it (research and build of 18 December 2026, "Team: the research and the
   improved feature set": https://claude.ai/artifact/Epc6we9Qf2o2zhomFZBnpK). The rules and every sentence
   of the sample team, each person's one state, room per coach, away and cover, the hand-over of a leaving
   coach's clients, the weekly spot checks and the team's activity. The screens are 08vw-teamrun.js and the
   database's side supabase/migrations/20270401100000_team_run.sql. This module reaches the numbered files
   through team.js, which re-exports it.

   The rules that hold here: room is a warning and never a block; a client who did not agree to the team is
   counted and never named, so the owner covers and hands over only the clients who agreed, and asks the
   coach to hand over the rest; every move still waits for the client's yes; a spot check reads only an
   answered check-in of a client who agreed, and the coach reads what the owner wrote about it; the sample
   is invented on the device, marked Sample, kept in memory and never sent; nothing goes to Ember AI. */

const DAY = 864e5;

/** A day as YYYY-MM-DD, in the device's own time. @param {Date} d */
const dk = d => {
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
};
/** @param {string} key @param {number} n */
const addD = (key, n) => {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return dk(d);
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "3 Jan". @param {string} key */
export const tmDay = key => {
  if (!key) return '';
  const d = new Date(String(key).slice(0, 10) + 'T12:00:00');
  return d.getDate() + ' ' + MONTHS[d.getMonth()];
};

/* ---------- room: how many clients a coach has room for ---------- */
export const ROOM_MAX = 300;
/** Near full from nine tenths, and always at one place left. */
export const ROOM_NEAR = 0.9;

/**
 * Where a coach stands against the room the owner set: none, ok, near, full or over.
 * @param {number} clients @param {number | null | undefined} cap
 */
export function roomOf(clients, cap) {
  const n = +clients || 0;
  if (!cap) return { k: 'none', n, cap: 0, left: null };
  const left = cap - n;
  const k = left < 0 ? 'over' : left === 0 ? 'full' : n >= cap * ROOM_NEAR || left === 1 ? 'near' : 'ok';
  return { k, n, cap, left };
}
/** "8 of 12 clients", or "8 clients · no room set". @param {number} clients @param {number | null | undefined} cap */
export function roomWords(clients, cap) {
  const r = roomOf(clients, cap),
    c = r.n === 1 ? 'client' : 'clients';
  if (r.k === 'none') return r.n + ' ' + c + ' · no room set';
  if (r.k === 'over') return r.n + ' of ' + r.cap + ' · ' + -(r.left || 0) + ' over';
  if (r.k === 'full') return r.n + ' of ' + r.cap + ' · full';
  return r.n + ' of ' + r.cap + ' ' + c + ' · ' + r.left + ' ' + (r.left === 1 ? 'place' : 'places') + ' left';
}
/** A room typed by the owner: a whole number from 1 to 300, or null for none. @param {string | number | null} v */
export function roomClean(v) {
  if (v === '' || v == null) return null;
  const n = Math.round(+v);
  return Number.isFinite(n) && n >= 1 && n <= ROOM_MAX ? n : NaN;
}

/* ---------- away ---------- */
/** Away now, away ahead, or not. Dates are YYYY-MM-DD. @param {{ away_from?: string|null, away_to?: string|null }} m @param {string} today */
export function awayOf(m, today) {
  const from = m && m.away_from ? String(m.away_from).slice(0, 10) : '',
    to = m && m.away_to ? String(m.away_to).slice(0, 10) : '';
  if (!from || !to || to < today) return { k: 'none', from: '', to: '' };
  return { k: from <= today ? 'now' : 'ahead', from, to };
}
/** The away a coach or the owner is setting: the problem with it, or ''. Mirrors coach_team_away. */
export function awayCheck(/** @type {{ from: string, to: string, note: string, tell: boolean }} */ w, today) {
  if (!w.from || !w.to) return 'Choose the first and last day away.';
  if (w.from < today) return 'The first day cannot be in the past.';
  if (w.to < w.from) return 'The last day comes after the first.';
  if (w.to > addD(today, 60)) return 'Up to 60 days ahead for now.';
  if (w.tell && !String(w.note || '').trim()) return 'Write the note your clients will read, or untick it.';
  if (String(w.note || '').length > 600) return 'Keep the note under 600 characters.';
  return '';
}
/** The note a coach can start from; theirs to change, and sent only if they tick it. @param {string} to @param {string} owner */
export const awayStarter = (to, owner) =>
  `I am away until ${tmDay(to)}. ${owner ? owner + ' is looking after things while I am off, and ' : 'I '}will reply when I am back. Keep logging as you are.`;

/* ---------- one state per person ---------- */
/**
 * The one word for where someone in the team stands, its tone, and the next thing to do about it. Owner's
 * view; the order is the order it matters in.
 * @param {any} m a member row of coach_team_mine
 * @param {{ today: string, now?: number }} o
 */
export function memberState(m, o) {
  const now = o.now == null ? Date.now() : o.now;
  if (!m) return { k: 'none', word: '', tone: '', next: '' };
  if (m.status === 'removed') return { k: 'left', word: m.gone_by === 'self' ? 'Left' : 'Removed', tone: '', next: '' };
  if (m.status === 'invited') {
    const gone = m.expires_at && new Date(m.expires_at).getTime() < now;
    if (gone) return { k: 'expired', word: 'Invitation ran out', tone: 'bad', next: 'Invite them again' };
    return { k: 'invited', word: 'Invited', tone: 'ice', next: 'Waiting for them to join' };
  }
  const coach = !Array.isArray(m.roles) || !m.roles.length || m.roles.includes('coach');
  const a = awayOf(m, o.today);
  if (m.hand_asked_at)
    return { k: 'handing', word: 'Handing over', tone: 'gold', next: 'Moving their clients to other coaches' };
  if (a.k === 'now')
    return { k: 'away', word: 'Away until ' + tmDay(a.to), tone: 'gold', next: 'You cover their clients who agreed' };
  if (!coach) return { k: 'sales', word: 'In Sales', tone: '', next: '' };
  const r = roomOf(m.clients, m.cap);
  if (r.k === 'over' || r.k === 'full')
    return {
      k: 'full',
      word: r.k === 'over' ? 'Over their room' : 'Full',
      tone: 'bad',
      next: 'Raise their room or send new clients elsewhere',
    };
  if (a.k === 'ahead') return { k: 'soon', word: 'Away from ' + tmDay(a.from), tone: 'ice', next: '' };
  if (r.k === 'near') return { k: 'near', word: 'Nearly full', tone: 'gold', next: '' };
  return { k: 'active', word: 'Coaching', tone: 'good', next: '' };
}

/** Who has room for one more, most room first; the owner last. @param {{ coach: string, name: string, cap?: number|null, clients?: number, away?: boolean }[]} coaches */
export function roomOrder(coaches) {
  const left = c => (c.cap ? c.cap - (c.clients || 0) : 1e6 - (c.clients || 0));
  return [...(coaches || [])].sort((a, b) => +!!a.away - +!!b.away || left(b) - left(a));
}
/**
 * Spread clients across coaches by the room each has, so nobody is pushed past it if it can be helped:
 * each client goes to whoever has the most room left at that moment. Away coaches take none.
 * @param {string[]} links @param {{ coach: string, cap?: number|null, clients?: number, away?: boolean }[]} coaches
 * @returns {Record<string, string>} link -> coach
 */
export function handSpread(links, coaches) {
  const pool = (coaches || []).filter(c => !c.away).map(c => ({ ...c, n: c.clients || 0 }));
  /** @type {Record<string, string>} */
  const out = {};
  if (!pool.length) return out;
  for (const l of links) {
    pool.sort((a, b) => (b.cap ? b.cap - b.n : 1e6 - b.n) - (a.cap ? a.cap - a.n : 1e6 - a.n));
    out[l] = pool[0].coach;
    pool[0].n++;
  }
  return out;
}

/* ---------- what needs the owner, or the coach ---------- */
/**
 * Rows for the team's Needs you, made by rules: a coach full, a coach away whose clients you cover, a
 * hand-over waiting a week, this week's spot checks; and for a coach, the owner's ask to hand over and a new
 * note on a reply. @param {any} mine @param {{ today: string, now?: number, spot?: any, spots?: any[] }} o
 */
export function runNeeds(mine, o) {
  const now = o.now == null ? Date.now() : o.now;
  /** @type {{ k: string, t: string, act: string, id: string }[]} */
  const out = [];
  if (!mine) return out;
  if (mine.role === 'owner') {
    for (const m of mine.members || []) {
      if (m.status !== 'active') continue;
      const s = memberState(m, { today: o.today, now });
      if (s.k === 'full')
        out.push({
          k: 'full',
          t:
            (m.name || 'A coach') +
            ' is ' +
            (s.word === 'Full' ? 'full' : 'over their room') +
            ': ' +
            (m.clients || 0) +
            ' of ' +
            m.cap +
            ' clients',
          act: 'tmMan',
          id: m.id,
        });
      if (s.k === 'away' && m.agreed)
        out.push({
          k: 'away',
          t:
            (m.name || 'A coach') +
            ' is away until ' +
            tmDay(m.away_to) +
            '. You cover ' +
            m.agreed +
            (m.agreed === 1 ? ' client' : ' clients') +
            ' who agreed',
          act: 'tmCover',
          id: m.coach || '',
        });
      if (m.hand_asked_at && now - new Date(m.hand_asked_at).getTime() > 7 * DAY)
        out.push({
          k: 'hand',
          t: (m.name || 'A coach') + ' has not finished handing over their clients',
          act: 'tmMan',
          id: m.id,
        });
    }
    const sp = o.spot;
    if (sp && sp.pool > 0 && sp.done < sp.goal)
      out.push({
        k: 'spot',
        t: 'Spot checks: ' + sp.done + ' of ' + sp.goal + ' looked at this week',
        act: 'tmTab',
        id: 'spots',
      });
  } else {
    if (mine.hand_asked_at)
      out.push({
        k: 'hand',
        t: (mine.owner_name || 'The owner') + ' asked you to hand your clients over',
        act: 'tmHandMine',
        id: '',
      });
    const fresh = (o.spots || []).filter(s => !s.seen && s.verdict === 'word').length;
    if (fresh)
      out.push({
        k: 'spot',
        t:
          (mine.owner_name || 'The owner') +
          ' left you ' +
          (fresh === 1 ? 'a note' : fresh + ' notes') +
          ' on a check-in reply',
        act: 'tmNotes',
        id: '',
      });
  }
  return out;
}

/* ---------- spot checks ---------- */
export const SPOT_GOAL = 5;
export const SPOT_VERDICTS = [
  { k: 'good', n: 'Good reply', tone: 'good' },
  { k: 'word', n: 'Worth a word', tone: 'gold' },
];
/** The problem with a spot check, or ''. Mirrors coach_team_spot_put. @param {string} v @param {string} note */
export function spotCheck(v, note) {
  if (!SPOT_VERDICTS.some(x => x.k === v)) return 'Choose Good reply or Worth a word.';
  if (v === 'word' && !String(note || '').trim()) return 'Say what is worth a word; the coach reads it.';
  if (String(note || '').length > 1000) return 'Keep the note under 1,000 characters.';
  return '';
}
/** The line on a spot check card's heading. @param {{ done: number, goal: number, pool: number }} p */
export function spotLine(p) {
  if (!p) return '';
  if (!p.pool && !p.done) return 'No answered check-in from a client who agreed in the last 14 days yet.';
  if (p.done >= p.goal) return 'All ' + p.goal + ' done this week. New ones come on Monday.';
  return p.done + ' of ' + p.goal + ' this week, chosen at random from answered check-ins of clients who agreed.';
}

/* ---------- the team's activity ---------- */
/** One line for an event of coach_team_activity. Never names a client: the server does not give one. @param {any} e */
export function activityWords(e) {
  const who = e.who || 'Someone',
    about = e.about || 'someone',
    d = e.detail || {};
  switch (e.kind) {
    case 'invited':
      return who + ' invited ' + (about || 'someone') + ' to the team';
    case 'joined':
      return about + ' joined the team';
    case 'left':
      return about + ' left the team';
    case 'removed':
      return who + ' removed ' + about + ' from the team';
    case 'roles':
      return who + ' changed what ' + about + ' does';
    case 'cap':
      return d.cap
        ? who + ' set ' + possess(about) + ' room to ' + d.cap + (d.cap === 1 ? ' client' : ' clients')
        : who + ' took ' + possess(about) + ' room away';
    case 'away':
      return d.from
        ? about + ' is away ' + tmDay(d.from) + ' to ' + tmDay(d.until) + (d.tell ? ', and told their clients' : '')
        : about + ' is no longer away';
    case 'back':
      return about + ' is back';
    case 'hand_ask':
      return who + ' asked ' + about + ' to hand their clients over';
    case 'hand_done':
      return about + ' finished handing over';
    case 'move_asked':
      return who + ' asked to move a client from ' + about + ' to ' + (e.to || 'another coach');
    case 'move_done':
      return 'A client moved from ' + about + ' to ' + (e.to || 'another coach');
    case 'move_declined':
      return 'A move from ' + about + ' was ' + (d.by === 'client' ? 'turned down by the client' : 'not taken on');
    case 'spot':
      return (
        who +
        ' looked at one of ' +
        possess(about) +
        ' check-in replies' +
        (d.verdict === 'good' ? ': good reply' : ': worth a word')
      );
    default:
      return who + ' · ' + e.kind;
  }
}
/** "Liam's", "your". @param {string} n */
const possess = n => (n === 'You' ? 'your' : n === 'someone' ? 'someone’s' : n + '’s');
export const ACTIVITY_DAYS = [7, 28, 90];

/* ---------- the sample team ---------- */
/**
 * A team to look round before inviting anyone: three invented coaches and five invented clients, marked
 * Sample wherever they are drawn. Made on the device, kept in memory and never sent.
 * @param {number} [now]
 */
export function sampleTeam(now = Date.now()) {
  const today = dk(new Date(now)),
    iso = (/** @type {number} */ n) => new Date(now - n * DAY).toISOString(),
    day = (/** @type {number} */ n) => addD(today, -n);
  const members = [
    {
      id: 'sm1',
      coach: 'sx-niamh',
      name: 'Niamh',
      status: 'active',
      roles: ['coach'],
      joined_at: iso(120),
      clients: 18,
      agreed: 3,
      cap: 20,
    },
    {
      id: 'sm2',
      coach: 'sx-dara',
      name: 'Dara',
      status: 'active',
      roles: ['coach'],
      joined_at: iso(60),
      clients: 11,
      agreed: 2,
      cap: 15,
      away_from: day(1),
      away_to: addD(today, 5),
      away_tell: true,
    },
    {
      id: 'sm3',
      coach: 'sx-ruth',
      name: 'Ruth',
      status: 'active',
      roles: ['coach'],
      joined_at: iso(20),
      clients: 12,
      agreed: 0,
      cap: 12,
    },
    {
      id: 'sm4',
      coach: 'sx-sean',
      name: 'Seán',
      status: 'active',
      roles: ['setter'],
      joined_at: iso(30),
      clients: 0,
      agreed: 0,
    },
    {
      id: 'sm5',
      coach: null,
      name: 'Orla',
      status: 'invited',
      roles: ['coach'],
      created_at: iso(3),
      expires_at: new Date(now + 11 * DAY).toISOString(),
    },
  ];
  const st = (/** @type {number} */ logged, /** @type {number} */ sess, /** @type {number} */ last) => ({
    upd: day(last),
    logged7: logged,
    kcalAvg: 1850,
    kcalT: 1900,
    sess7: sess,
    plan7: 3,
    lastSess: day(last + 1),
  });
  const clients = [
    {
      link: 'sl1',
      coach: 'sx-niamh',
      uid: 'sc1',
      name: 'Aisling Moran',
      share: { food: true, training: true },
      since: iso(90),
      st: st(6, 3, 0),
    },
    {
      link: 'sl2',
      coach: 'sx-niamh',
      uid: 'sc2',
      name: 'Conor Healy',
      share: { food: true },
      since: iso(30),
      st: st(2, 0, 5),
    },
    {
      link: 'sl3',
      coach: 'sx-niamh',
      uid: 'sc3',
      name: 'Gráinne Duffy',
      share: { training: true },
      since: iso(12),
      st: st(5, 2, 1),
    },
    {
      link: 'sl4',
      coach: 'sx-dara',
      uid: 'sc4',
      name: 'Eoin Brady',
      share: { food: true, training: true },
      since: iso(45),
      st: st(7, 3, 0),
    },
    {
      link: 'sl5',
      coach: 'sx-dara',
      uid: 'sc5',
      name: 'Fiona Nolan',
      share: { food: true },
      since: iso(70),
      st: st(4, 1, 2),
    },
  ].map(c => ({ ...c, at: iso(0), goal: '', ev: [], ck: { week: day(6), at: iso(1), answered: c.link !== 'sl2' } }));
  const fig = (/** @type {any} */ m, /** @type {any} */ x) => ({
    coach: m.coach,
    name: m.name,
    status: 'active',
    owner: false,
    clients: m.clients,
    new: 1,
    moved_in: 0,
    moved_out: 0,
    ended: 0,
    ck_due: m.clients,
    ck_on_time: m.clients - 2,
    ck_late: 0,
    reply_n: 6,
    reply_mins: 140,
    small: m.clients < 5,
    ...x,
  });
  const figs = {
    days: 28,
    owner: true,
    coaches: [
      fig({ coach: 'sx-owner', name: 'You', clients: 6 }, { owner: true, ck_on_time: 6 }),
      fig(members[0], { reply_mins: 95 }),
      fig(members[1], {}),
      fig(members[2], { ck_on_time: 8, ck_late: 2, reply_mins: 410 }),
    ],
  };
  const spot = {
    week: day(0),
    done: 2,
    goal: SPOT_GOAL,
    pool: 4,
    rows: [
      {
        id: 'sk1',
        link: 'sl1',
        client: 'Aisling Moran',
        coach: 'sx-niamh',
        coach_name: 'Niamh',
        week: day(6),
        title: 'Weekly check-in',
        answers: [
          { q: 'How was the week, out of 10?', a: '7' },
          { q: 'What went well?', a: 'Got all three sessions in and meal prepped on Sunday.' },
          { q: 'What got in the way?', a: 'Late nights at work on Thursday and Friday.' },
        ],
        feedback: 'Brilliant week. Keep the Sunday prep going, and on late nights have the freezer meal ready.',
        created_at: iso(2),
        feedback_at: iso(1),
      },
      {
        id: 'sk2',
        link: 'sl4',
        client: 'Eoin Brady',
        coach: 'sx-dara',
        coach_name: 'Dara',
        week: day(6),
        title: 'Weekly check-in',
        answers: [
          { q: 'How was the week, out of 10?', a: '5' },
          { q: 'What got in the way?', a: 'Knee was sore after the long run.' },
        ],
        feedback: 'Thanks.',
        created_at: iso(3),
        feedback_at: iso(1),
      },
    ],
  };
  const spots = [
    {
      id: 'ss1',
      coach: 'sx-ruth',
      coach_name: 'Ruth',
      client: null,
      week: day(9),
      verdict: 'word',
      note: 'Answered four days late. Aim for within two.',
      at: iso(3),
      seen: false,
    },
    {
      id: 'ss2',
      coach: 'sx-niamh',
      coach_name: 'Niamh',
      client: 'Gráinne Duffy',
      week: day(9),
      verdict: 'good',
      note: '',
      at: iso(4),
      seen: true,
    },
  ];
  const activity = [
    { id: 1, at: iso(0.2), kind: 'spot', who: 'You', about: 'Niamh', detail: { verdict: 'good' } },
    {
      id: 2,
      at: iso(1),
      kind: 'away',
      who: 'Dara',
      about: 'Dara',
      detail: { from: day(1), until: addD(today, 5), tell: true },
    },
    { id: 3, at: iso(3), kind: 'invited', who: 'You', about: 'Orla', detail: { roles: ['coach'] } },
    { id: 4, at: iso(8), kind: 'move_done', who: null, about: 'Ruth', to: 'Niamh', detail: { reason: 'capacity' } },
    { id: 5, at: iso(20), kind: 'joined', who: 'Ruth', about: 'Ruth', detail: {} },
    { id: 6, at: iso(20), kind: 'cap', who: 'You', about: 'Ruth', detail: { cap: 12 } },
  ];
  return {
    mine: { role: 'owner', id: 'sample', name: 'Sample team', owner_name: 'You', max: 20, members },
    clients,
    figs,
    spot,
    spots,
    activity,
    moves: [],
  };
}
