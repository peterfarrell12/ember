// @ts-check
// How each coach area is learnt and set up (Peter's request of 17 December 2026, plan "How-to and Setup for every
// coach area": https://claude.ai/artifact/SS3NeJRoXcYe3jd9S7mE5S, approved as recommended). The screens are in
// 08vz-areahelp.js.
//
// Every area has the same two buttons in its header: How this works (the welcome card again, the area's tour
// chapter, Ask Ember AI) and Set up (a checklist in three parts: Get it working, Make it yours, Connected to). The
// rules that hold:
//   - every word here is written by hand and drafted for Peter and Cillian to check; Ember AI writes none of it
//   - a row is done because of what is saved, never because it was pressed, so a row cannot say done falsely
//   - Set up only gathers editors that already exist: it sends nothing, switches nothing public on by itself and
//     shows no price or payment link inside the phone apps
//   - a new area is an entry in AREA_HELP; a new setting in an area is a row in its rows function

/** @typedef {{ k: string, part: 'work' | 'yours', t: string, s: string, done: boolean, go: string, act: string, data?: Record<string, string> }} SetupRow */
/** @typedef {{ k: string, t: string, s: string, tab: string }} SetupLink */

/**
 * Each area: its name, the welcome card's words, the flow drawn under them, its tour chapter (if written) and the
 * tab it lives on. `ready` is true once its Setup page is built; the areas still to come show How this works only.
 * @type {Record<string, { n: string, tab: string, s: string, flow: string[], ch: string, ready: boolean }>}
 */
export const AREA_HELP = {
  command: {
    n: 'Coach Command',
    tab: 'home',
    s: 'Your day in one place: who needs you, what is due and how the business is doing. Switch between Coaching and Business at the top. Everything on it is counted from what Ember already holds.',
    flow: ['Your day in a line', 'Who needs you', 'The board', 'The business'],
    ch: 'co-desk',
    ready: false,
  },
  clients: {
    n: 'Clients',
    tab: 'clients',
    s: 'Everyone you coach. You invite them, they choose what to share, and you check in, reply and adjust their plan from their page.',
    flow: ['Invite', 'They share', 'Weekly check-in', 'You adjust'],
    ch: 'co-list',
    ready: false,
  },
  sales: {
    n: 'Sales',
    tab: 'biz',
    s: 'Everyone who asks about coaching, from the first message to a yes. People arrive from your page, your booking link or a message; you talk, book a call and note how it went. A yes becomes a client with the package they bought. Ember sends nothing to a lead by itself.',
    flow: ['Someone asks', 'You talk', 'A call', 'A yes', 'A client'],
    ch: 'co-sales',
    ready: true,
  },
  marketing: {
    n: 'Marketing',
    tab: 'mkt',
    s: 'How people find you: your page, a tracked link for each place you post, a plan for what to post, and email to people who said yes to it. Ember posts nothing for you.',
    flow: ['You post', 'They visit', 'They enquire', 'Sales'],
    ch: '',
    ready: false,
  },
  money: {
    n: 'Money',
    tab: 'money',
    s: 'What each client pays you and when: their term and fee, what is owed and who renews soon. Every amount is your own typing unless a client pays through Ember.',
    flow: ['Agree a fee', 'Log or take payment', 'See what is owed', 'Renewals'],
    ch: '',
    ready: false,
  },
  ai: {
    n: 'Ember AI',
    tab: 'ai',
    s: 'Ember AI drafts and you decide. Ask it about a client, a lead or your week; it never sends anything by itself, and you can see and wipe what it knows about your business.',
    flow: ['You ask', 'It drafts', 'You check', 'You send'],
    ch: '',
    ready: false,
  },
  community: {
    n: 'Community',
    tab: 'community',
    s: 'Bring clients together: group chats they join by choice under a name they pick, and journeys where keeping their habits takes everyone further along a route. The Overview says who is waiting on you. Nobody is ranked, and nothing in a group goes to Ember AI.',
    flow: ['A group chat', 'They join by choice', 'You welcome and answer', 'A journey together'],
    ch: 'co-community',
    ready: true,
  },
  team: {
    n: 'Team',
    tab: 'team',
    s: 'Coaches, setters and closers working with you. Each coach keeps their own clients; you see their figures, and a client only if they agreed.',
    flow: ['Invite', 'They coach', 'You see the figures', 'You help'],
    ch: '',
    ready: false,
  },
};

/** the area a tab belongs to, or '' @param {string} tab */
export const areaOfTab = tab => Object.keys(AREA_HELP).find(a => AREA_HELP[a].tab === tab) || '';

/**
 * What Sales needs, read from what the workspace has saved.
 * @param {{ settings?: any, offers?: number, leads?: number, team?: boolean, seats?: number, sample?: boolean }} f
 * @returns {SetupRow[]}
 */
export function salesSetup(f) {
  const s = (f && f.settings) || {},
    c = s.calls || {},
    types = Array.isArray(c.types) ? c.types.filter(t => t && t.on !== false) : [],
    week = c.week || {},
    hours = Object.keys(week).some(d => Array.isArray(week[d]) && week[d].length),
    pub = s.pub || {},
    qual = Array.isArray(s.qual) ? s.qual : [],
    forms = Array.isArray(s.forms) ? s.forms : [];
  /** @type {SetupRow[]} */
  const rows = [
    {
      k: 'stages',
      part: 'work',
      t: 'Your stages',
      s: 'The steps someone goes through, from asking to a yes, in your own names.',
      done: Array.isArray(s.stages) && s.stages.length > 0,
      go: 'Check them',
      act: 'slStages',
    },
    {
      k: 'calls',
      part: 'work',
      t: 'A kind of call and your hours',
      s: 'What a lead can book, how long it is, and when you are free.',
      done: types.length > 0 && hours,
      go: 'Set it',
      act: 'slCallsEd',
      data: { tab: types.length ? 'hours' : 'types' },
    },
    {
      k: 'offers',
      part: 'work',
      t: 'What you sell',
      s: 'Your packages and what each is worth, so a yes records what was agreed and who they start on.',
      done: (f.offers || 0) > 0,
      go: 'Add an offer',
      act: 'slOffers',
    },
    {
      k: 'reach',
      part: 'work',
      t: 'How people reach you',
      s: 'Your booking page and enquiry form, where people arrive in your pipeline by themselves. Off until you switch them on.',
      done: pub.on === true || pub.form === true,
      go: 'Switch on',
      act: 'slCallsEd',
      data: { tab: 'pages' },
    },
    {
      k: 'leads',
      part: 'yours',
      t: 'Bring in the leads you have',
      s: 'From a spreadsheet or a pasted list, or one at a time.',
      done: (f.leads || 0) > 0,
      go: 'Bring in a list',
      act: 'slImport',
    },
    {
      k: 'scripts',
      part: 'yours',
      t: 'Scripts in your own words',
      s: 'A first reply, a follow-up and a last try, ready to copy with their first name in.',
      done: Array.isArray(s.scripts),
      go: 'Scripts',
      act: 'slScripts',
    },
    {
      k: 'follow',
      part: 'yours',
      t: 'Follow-up rhythm and reply time',
      s: 'When someone counts as going quiet, the days between follow-ups and how fast you aim to answer.',
      done: !!(s.follow || s.reply),
      go: 'Open',
      act: 'slStages',
    },
    {
      k: 'qual',
      part: 'yours',
      t: 'Qualifying questions',
      s: 'What you ask before a call, and which answers make someone a strong fit.',
      done: qual.length > 0,
      go: 'Questions',
      act: 'slCallsEd',
      data: { tab: 'qs' },
    },
    {
      k: 'forms',
      part: 'yours',
      t: 'Forms for leads',
      s: 'A short form to send someone before a call, answered without an account.',
      done: forms.length > 0,
      go: 'Forms',
      act: 'slCallsEd',
      data: { tab: 'forms' },
    },
  ];
  if (f.team)
    rows.push({
      k: 'seats',
      part: 'yours',
      t: 'Setters and closers',
      s: 'Who works your leads with you, and whether they see money.',
      done: (f.seats || 0) > 0,
      go: 'Team',
      act: 'tab',
      data: { tab: 'team' },
    });
  return rows;
}

/**
 * Where Sales' people come from and where they go next, each a door to that area.
 * @param {{ money?: boolean }} f
 * @returns {SetupLink[]}
 */
export function salesLinks(f) {
  return [
    { k: 'mkt', t: 'Marketing', s: 'Your page and tracked links bring people in.', tab: 'mkt' },
    { k: 'clients', t: 'Clients', s: 'A yes becomes a client, with the package they bought.', tab: 'clients' },
    ...(f && f.money ? [{ k: 'money', t: 'Money', s: 'Payments you log land here.', tab: 'money' }] : []),
    { k: 'command', t: 'Coach Command', s: 'Targets for calls and sales, and how you are doing.', tab: 'home' },
  ];
}

/**
 * What Community needs, read from the home's own answer (community_home, or the sample worked out on the device).
 * @param {{ chats?: number, joined?: number, pinned?: number, journeys?: number, everyone?: number, rhythm?: number }} f
 * @returns {SetupRow[]}
 */
export function communitySetup(f) {
  const n = (/** @type {number | undefined} */ x) => x || 0;
  return [
    {
      k: 'chat',
      part: 'work',
      t: 'A group chat',
      s: 'A conversation for a set of your clients: a programme, a month, or everyone.',
      done: n(f.chats) > 0,
      go: 'Start one',
      act: 'grNew',
    },
    {
      k: 'people',
      part: 'work',
      t: 'Clients asked in',
      s: 'Each client says yes first and picks the name the others see. A chat for everyone asks new clients by itself.',
      done: n(f.joined) > 0,
      go: 'Ask clients',
      act: 'cmhAsk',
    },
    {
      k: 'pin',
      part: 'work',
      t: 'A pinned welcome',
      s: 'What the chat is for and how it works, at the top for everyone who joins.',
      done: n(f.pinned) > 0,
      go: 'Write it',
      act: 'cmhPin',
    },
    {
      k: 'rhythm',
      part: 'yours',
      t: 'A weekly post',
      s: 'Your own words, posted by itself on a day and time each week: a Monday question, a Friday photo. Nothing is written for you.',
      done: n(f.rhythm) > 0,
      go: 'Set one',
      act: 'cmhRhythm',
    },
    {
      k: 'journey',
      part: 'yours',
      t: 'A journey together',
      s: 'Keeping their habits takes everyone along a route to a finish anyone can reach. Nobody is ranked.',
      done: n(f.journeys) > 0,
      go: 'Start one',
      act: 'jrNew',
    },
    {
      k: 'everyone',
      part: 'yours',
      t: 'A chat every client is asked to',
      s: 'New clients are asked as they join you, so nobody has to be added by hand.',
      done: n(f.everyone) > 0,
      go: 'Set it',
      act: 'grNew',
    },
  ];
}

/**
 * What Community connects to, each a door to that area.
 * @param {{ casts?: boolean }} f
 * @returns {SetupLink[]}
 */
export function communityLinks(f) {
  return [
    { k: 'clients', t: 'Clients', s: 'Who can be asked into a group: the clients you coach.', tab: 'clients' },
    { k: 'habits', t: 'Habits', s: 'A journey counts the habits you set, done on their own days.', tab: 'hbs' },
    ...(f && f.casts
      ? [{ k: 'casts', t: 'Broadcasts', s: 'One message to many, each read on their own.', tab: 'casts' }]
      : []),
    { k: 'library', t: 'Library', s: 'Guides and files you can share into a chat.', tab: 'library' },
  ];
}

/**
 * How far an area's setup has got: only "Get it working" counts, since the rest is optional.
 * @param {SetupRow[]} rows
 */
export function setupCount(rows) {
  const work = rows.filter(r => r.part === 'work');
  return { done: work.filter(r => r.done).length, n: work.length, all: work.every(r => r.done) };
}

/** the line under Set up's title @param {{ done: number, n: number, all: boolean }} c */
export const setupLine = c =>
  c.all
    ? 'Everything it needs is in place. Change anything here at any time.'
    : `${c.done} of ${c.n} to get it working. Everything here can be changed later.`;
