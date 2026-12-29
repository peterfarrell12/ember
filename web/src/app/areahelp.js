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
    s: 'Your day in one place: who needs you, what is due and how the business is doing. Today, This week and Numbers are at the top. Everything on it is counted from what Ember already holds.',
    flow: ['Your day in a line', 'Who needs you', 'The board', 'The business'],
    ch: 'co-desk',
    ready: true,
  },
  clients: {
    n: 'Clients',
    tab: 'clients',
    s: 'Everyone you coach. You invite them, they choose what to share, and you check in, reply and adjust their plan from their page. The tabs over the list sort them by where they are, from invited to archived, and show who is waiting on you.',
    flow: ['Invite', 'They share', 'Weekly check-in', 'You adjust'],
    ch: 'co-list',
    ready: true,
  },
  sales: {
    n: 'Sales',
    tab: 'biz',
    s: 'Everyone who asks about coaching, from the first message to a yes. You talk, book a call and note how it went, and a yes becomes a client. Ember sends nothing to a lead by itself.',
    flow: ['Someone asks', 'You talk', 'A call', 'A yes', 'A client'],
    ch: 'co-sales',
    ready: true,
  },
  marketing: {
    n: 'Marketing',
    tab: 'mkt',
    s: 'How people find you: your page, a tracked link for each place you post, what to post each week, and email to people who said yes to it. Ember posts nothing for you.',
    flow: ['You post', 'They visit', 'They enquire', 'Sales'],
    ch: 'co-mkt',
    ready: true,
  },
  money: {
    n: 'Finance',
    tab: 'money',
    s: 'What each client pays you and when: their term and fee, what is owed and who renews soon. Every amount is your own typing unless a client pays through Ember.',
    flow: ['Give each client a fee', 'Tick off who has paid', 'Renew before a term ends', 'See how it is going'],
    ch: 'co-money',
    ready: true,
  },
  ai: {
    n: 'Ember AI',
    tab: 'ai',
    s: 'Ember AI drafts and you decide. Ask it anything, have replies drafted, and get a read of your week from the figures Ember counted. It never sends anything by itself, and you can see and wipe what it knows.',
    flow: ['Your day', 'It drafts', 'You check', 'You send'],
    ch: 'co-ai',
    ready: true,
  },
  community: {
    n: 'Community',
    tab: 'community',
    s: 'Bring clients together: group chats they join by choice under a name they pick, and challenges where keeping their habits takes everyone further along a route. The Overview says who is waiting on you. Nobody is ranked, and nothing in a group goes to Ember AI.',
    flow: ['A group chat', 'They join by choice', 'You welcome and answer', 'A challenge together'],
    ch: 'co-community',
    ready: true,
  },
  team: {
    n: 'Team',
    tab: 'team',
    s: 'Coaches, setters and closers working with you. Each coach keeps their own clients; you see their figures, and a client only if they agreed.',
    flow: ['Invite', 'They coach', 'You see the figures', 'You help'],
    ch: 'co-team',
    ready: true,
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
      go: 'Add a package',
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
    ...(f && f.money ? [{ k: 'money', t: 'Finance', s: 'Payments you log land here.', tab: 'money' }] : []),
    { k: 'command', t: 'Coach Command', s: 'Targets for calls and sales, and how you are doing.', tab: 'home' },
  ];
}

/**
 * What Marketing needs, read from what is saved: the page, its links, the email sender and what follows.
 * `links` counts the tracked links that have brought a visit or an enquiry: every page starts with four.
 * @param {{ page?: any, links?: number, mail?: boolean, email?: string, content?: number, sets?: number }} f
 * @returns {SetupRow[]}
 */
export function marketingSetup(f) {
  const p = (f && f.page) || null,
    has = !!(p && p.slug);
  /** @type {SetupRow[]} */
  const rows = [
    {
      k: 'page',
      part: 'work',
      t: 'Your page',
      s: 'A short page about you and your coaching, with your photo, that people reach from your bio.',
      done: has && !!p.about && !!p.photo,
      go: 'Write it',
      act: 'mhGo',
      data: { v: 'page' },
    },
    {
      k: 'publish',
      part: 'work',
      t: 'Publish it',
      s: 'Until it is published it is a draft that only you can see.',
      done: has && p.state === 'published',
      go: 'Open',
      act: 'mhGo',
      data: { v: 'page' },
    },
    {
      k: 'links',
      part: 'work',
      t: 'Put your link where you post',
      s: 'Your bio, stories and posts each have a link of their own, so you can see which one brings people.',
      done: (f.links || 0) > 0,
      go: 'Links',
      act: 'mhGo',
      data: { v: 'links' },
    },
  ];
  if (f.mail)
    rows.push({
      k: 'email',
      part: 'work',
      t: 'Your email sender',
      s: 'The name and reply address your emails come from. Nothing is sent from it until you send.',
      done: !!f.email && f.email !== 'none',
      go: 'Set it',
      act: 'mkSender',
    });
  rows.push(
    {
      k: 'offers',
      part: 'yours',
      t: 'Offers and questions on your page',
      s: 'What you offer and the questions people ask before they enquire, in your own words.',
      done: has && ((Array.isArray(p.plans) && p.plans.length > 0) || (Array.isArray(p.faqs) && p.faqs.length > 0)),
      go: 'Add them',
      act: 'webOpen',
    },
    {
      k: 'content',
      part: 'yours',
      t: 'What to post, week by week',
      s: 'Ideas and pieces by week, each with its caption and link ready to copy. Ember posts nothing for you.',
      done: (f.content || 0) > 0,
      go: 'Plan',
      act: 'mhGo',
      data: { v: 'content' },
    },
  );
  if (f.mail)
    rows.push({
      k: 'sets',
      part: 'yours',
      t: 'Follow-up emails',
      s: 'A few emails after someone enquires or downloads, to people who said yes to your emails.',
      done: (f.sets || 0) > 0,
      go: 'Follow-ups',
      act: 'mkOpen',
      data: { sub: 'sets' },
    });
  return rows;
}
/** @returns {SetupLink[]} */
export const marketingLinks = () => [
  { k: 'sales', t: 'Sales', s: 'Everyone who enquires or books lands in your pipeline.', tab: 'biz' },
  { k: 'command', t: 'Coach Command', s: 'Where people came from, beside your other figures.', tab: 'home' },
];

/**
 * What Clients needs: what each new client gets, and the first one.
 * @param {{ starter?: any, people?: number, moving?: boolean, forms?: number, snips?: number, progs?: number, habits?: number, attn?: boolean }} f
 * @returns {SetupRow[]}
 */
export function clientsSetup(f) {
  const st = (f && f.starter) || {};
  return [
    {
      k: 'consult',
      part: 'work',
      t: 'A consultation form',
      s: 'What a new client answers once when they join: goals, training, food and what to work around.',
      done: !!st.consult,
      go: 'Set it',
      act: 'stOpen',
      data: { sec: 'new' },
    },
    {
      k: 'checkin',
      part: 'work',
      t: 'A weekly check-in',
      s: 'The day and time it goes out, and whether Ember sends it and reminds them for you.',
      done: !!st.ck,
      go: 'Set it',
      act: 'stOpen',
      data: { sec: 'new' },
    },
    {
      k: 'welcome',
      part: 'work',
      t: 'A welcome message',
      s: 'The first thing a new client reads from you, the moment they accept.',
      done: !!st.msg,
      go: 'Write it',
      act: 'stOpen',
      data: { sec: 'new' },
    },
    f.moving
      ? {
          k: 'first',
          part: 'work',
          t: 'Bring your clients over',
          s: 'Your client list, programmes and targets, from the files your old app lets you export.',
          done: (f.people || 0) > 0,
          go: 'Bring them',
          act: 'csBring',
        }
      : {
          k: 'first',
          part: 'work',
          t: 'Invite your first client',
          s: 'By email, a link or a QR code. They choose what to share with you.',
          done: (f.people || 0) > 0,
          go: 'Invite',
          act: 'cgInvite',
        },
    {
      k: 'forms',
      part: 'yours',
      t: 'Forms in your own words',
      s: "Your own consultation and check-in questions in place of Ember's starters.",
      done: (f.forms || 0) > 0,
      go: 'Forms',
      act: 'cfForms',
    },
    {
      k: 'pkg',
      part: 'yours',
      t: 'A phase every new client starts',
      s: 'Lessons, habits and forms laid out by day, started for each client the day they join.',
      done: !!st.pkg,
      go: 'Choose one',
      act: 'stOpen',
      data: { sec: 'new' },
    },
    {
      k: 'prog',
      part: 'yours',
      t: 'A programme to give them',
      s: 'Build one in a minute, or read one from a PDF.',
      done: (f.progs || 0) > 0,
      go: 'Programmes',
      act: 'csProg',
    },
    {
      k: 'habits',
      part: 'yours',
      t: 'Your habits',
      s: 'The habits you set most, saved once and given to one client or many.',
      done: (f.habits || 0) > 0,
      go: 'Habits',
      act: 'tab',
      data: { tab: 'hbs' },
    },
    {
      k: 'attn',
      part: 'yours',
      t: 'Who needs you',
      s: 'How many days quiet, check-ins missed and sessions done before Ember says a client needs a look.',
      done: !!f.attn,
      go: 'Set it',
      act: 'attnOpen',
    },
    {
      k: 'snips',
      part: 'yours',
      t: 'Saved replies',
      s: 'The things you say often, one tap away when you reply.',
      done: (f.snips || 0) > 0,
      go: 'Add some',
      act: 'stOpen',
      data: { sec: 'msg' },
    },
  ];
}
/** @returns {SetupLink[]} */
export const clientsLinks = () => [
  { k: 'sales', t: 'Sales', s: 'A yes in your pipeline becomes a client here.', tab: 'biz' },
  { k: 'forms', t: 'Forms', s: 'The consultation and check-ins they answer.', tab: 'forms' },
  { k: 'lib', t: 'Library', s: 'Programmes, meal plans and guides you give them.', tab: 'library' },
  { k: 'command', t: 'Coach Command', s: 'Who needs you today, across every client.', tab: 'home' },
];

/**
 * What Coach Command needs: Ember with you, told when something needs you, and what you aim for.
 * @param {{ app?: boolean, push?: boolean, canPush?: boolean, targets?: number, biz?: boolean, dash?: boolean, lights?: number, revDay?: boolean, feed?: boolean, canFeed?: boolean, tour?: { all: boolean, done: number, n: number } }} f
 * @returns {SetupRow[]}
 */
export function commandSetup(f) {
  /** @type {SetupRow[]} */
  const rows = [
    {
      k: 'app',
      part: 'work',
      t: 'Ember on your phone',
      s: 'Your day, messages and check-ins wherever you are.',
      done: !!f.app,
      go: 'Get it',
      act: 'csApp',
    },
  ];
  if (f.canPush)
    rows.push({
      k: 'push',
      part: 'work',
      t: 'Notifications on this device',
      s: 'Told when a check-in comes in, a message arrives or a call is near. You choose which.',
      done: !!f.push,
      go: 'Turn on',
      act: 'stOpen',
      data: { sec: 'notif' },
    });
  if (f.biz)
    rows.push({
      k: 'targets',
      part: 'work',
      t: 'Targets for the business',
      s: 'What you aim for each week or month, so the Business half can say On target, Close or Behind.',
      done: (f.targets || 0) > 0,
      go: 'Set them',
      act: 'bkTargets',
    });
  rows.push({
    k: 'lights',
    part: 'yours',
    t: 'Your own lights',
    s: 'Drag a card on the board to give a client the colour you think. Until then it is Ember’s suggestion, dashed.',
    done: (f.lights || 0) > 0,
    go: 'The board',
    act: 'cmHalf',
    data: { h: 'c' },
  });
  if (f.biz)
    rows.push({
      k: 'revday',
      part: 'yours',
      t: 'Your weekly review',
      s: 'The day This week asks you to look back and pick one thing to improve. Friday until you choose.',
      done: !!f.revDay,
      go: 'Choose the day',
      act: 'cmHalf',
      data: { h: 'w' },
    });
  rows.push({
    k: 'arrange',
    part: 'yours',
    t: 'Arrange your Command',
    s: 'Show the cards you use, hide the rest, and put them in your order.',
    done: !!f.dash,
    go: 'Arrange',
    act: 'dhArrange',
  });
  if (f.canFeed)
    rows.push({
      k: 'feed',
      part: 'yours',
      t: 'Ember in your own calendar',
      s: 'Calls, check-ins due and follow-ups in Google, Apple or Outlook, from one private link.',
      done: !!f.feed,
      go: 'Add it',
      act: 'calFeed',
    });
  if (f.tour)
    rows.push({
      k: 'tour',
      part: 'yours',
      t: 'The tour',
      s: f.tour.all
        ? 'Every chapter done.'
        : 'A walk round the coach view on your Sample clients, a chapter at a time.',
      done: !!f.tour.all,
      go: f.tour.done ? 'Carry on' : 'Start',
      act: 'tuOpen',
    });
  return rows;
}
/** @param {{ money?: boolean }} f @returns {SetupLink[]} */
export const commandLinks = f => [
  { k: 'clients', t: 'Clients', s: 'Everyone on the board, and their check-ins.', tab: 'clients' },
  { k: 'sales', t: 'Sales', s: 'Calls, show rate and sales on the Business half.', tab: 'biz' },
  ...(f && f.money ? [{ k: 'money', t: 'Finance', s: 'What came in and what is owed.', tab: 'money' }] : []),
  { k: 'mkt', t: 'Marketing', s: 'Where people are finding you.', tab: 'mkt' },
];

/**
 * What Money needs: a fee for each client and the payments you log; taking cards where Ember offers it.
 * Every amount here is the coach's own typing, and Money is never drawn inside the phone apps.
 * @param {{ terms?: number, pays?: number, connect?: boolean, cards?: boolean, card?: string, offers?: number, clients?: number, shown?: number, how?: boolean }} f
 * @returns {SetupRow[]}
 */
export function moneySetup(f) {
  /** @type {SetupRow[]} */
  const rows = [
    {
      k: 'terms',
      part: 'work',
      t: 'A fee and a term for each client',
      s: 'What each client pays, how often, and for how long, so Ember can say what is owed and who renews soon.',
      done: (f.terms || 0) > 0,
      go: 'Add one',
      act: 'trmEditAny',
    },
    {
      k: 'pays',
      part: 'work',
      t: 'Log a payment',
      s: 'A fee, a pack or something else a client paid you, typed in. Coach Command counts the same.',
      done: (f.pays || 0) > 0,
      go: 'Log one',
      act: 'trmPayAny',
    },
    {
      k: 'how',
      part: 'yours',
      t: 'Your payment details',
      s: 'How clients pay you (an IBAN, a Revolut name, a link of your own), added to a reminder when you send one.',
      done: !!f.how,
      go: 'Add them',
      act: 'mnHow',
    },
  ];
  rows.push({
    k: 'shown',
    part: 'yours',
    t: 'Clients who see their term',
    s: 'When they started, when it runs to and when the next payment is due. Off for each client until you switch it on.',
    done: (f.shown || 0) > 0,
    go: 'Choose',
    act: 'mnShown',
  });
  rows.push(
    f.connect
      ? {
          k: 'cards',
          part: 'yours',
          t: 'Card payments in Ember',
          s: 'Connect a Stripe account of your own. Clients pay you directly and Ember never holds the money.',
          done: !!f.cards || f.card === 'Live',
          go: f.card === 'Finish in Stripe' ? f.card : 'Connect',
          act: f.cards || f.card === 'Live' ? 'mnCards' : 'payConnect',
        }
      : {
          k: 'cards',
          part: 'yours',
          t: 'Card payments in Ember',
          s: 'Not switched on yet. Clients pay you the way they do today, and you log it here.',
          done: false,
          go: 'Not open yet',
          act: 'mnCards',
        },
  );
  if (f.connect)
    rows.push({
      k: 'offers',
      part: 'yours',
      t: 'What clients can pay for',
      s: 'Your coaching as something a client pays for by card, once or every month.',
      done: (f.offers || 0) > 0,
      go: 'Add one',
      act: 'payOfferNew',
    });
  return rows;
}
/** @returns {SetupLink[]} */
export const moneyLinks = () => [
  { k: 'clients', t: 'Clients', s: 'Each client’s fee and term is on their Notes tab, under Billing.', tab: 'clients' },
  { k: 'sales', t: 'Sales', s: 'A sale’s payment plan and what is owed land here.', tab: 'biz' },
  { k: 'command', t: 'Coach Command', s: 'What came in, beside your other figures.', tab: 'home' },
];

/**
 * What Ember AI needs: how you write and a few lines about your business, both yours to read and wipe.
 * @param {{ tone?: boolean, facts?: number, avoid?: number, targets?: number, plan?: boolean }} f
 * @returns {SetupRow[]}
 */
export function aiSetup(f) {
  return [
    {
      k: 'tone',
      part: 'work',
      t: 'How you write',
      s: 'A line or two on your style, so a draft sounds like you before you change a word.',
      done: !!f.tone,
      go: 'Describe it',
      act: 'coToneEdit',
    },
    {
      k: 'facts',
      part: 'work',
      t: 'Your business, in a few lines',
      s: 'Who you coach, what you offer, how you work. Never anything about a client or a lead.',
      done: (f.facts || 0) > 0,
      go: 'Add them',
      act: 'memOpen',
    },
    {
      k: 'avoid',
      part: 'yours',
      t: 'Words you never use',
      s: 'Words Ember AI leaves out of every draft it writes for you.',
      done: (f.avoid || 0) > 0,
      go: 'Add some',
      act: 'memOpen',
    },
    {
      k: 'targets',
      part: 'yours',
      t: 'Targets for your week',
      s: 'Set on Coach Command, so the read of your week says what is on target and what is behind.',
      done: (f.targets || 0) > 0,
      go: 'Set them',
      act: 'bkTargets',
    },
    {
      k: 'plan',
      part: 'yours',
      t: 'A plan for this month',
      s: 'Review last month with Ember AI and keep up to three changes. Their first steps join Your day.',
      done: !!f.plan,
      go: 'Review the month',
      act: 'adMonth',
    },
  ];
}
/** @returns {SetupLink[]} */
export const aiLinks = () => [
  { k: 'clients', t: 'Clients', s: 'Brief me and Ask on a client’s page.', tab: 'clients' },
  { k: 'sales', t: 'Sales', s: 'Replies and call notes for a lead, on a press.', tab: 'biz' },
  { k: 'mkt', t: 'Marketing', s: 'Ideas for what to post, and campaign drafts.', tab: 'mkt' },
];

/**
 * What a team needs: the team itself, a coach in it, and anyone who works your leads.
 * @param {{ team?: boolean, coaches?: number, sales?: number }} f
 * @returns {SetupRow[]}
 */
export function teamSetup(f) {
  const go = f.team ? 'tmInvite' : 'tab',
    data = f.team ? undefined : { tab: 'team' };
  return [
    {
      k: 'make',
      part: 'work',
      t: 'Start your team',
      s: 'A name, and yours as coaches and clients will read it.',
      done: !!f.team,
      go: 'Start it',
      act: 'tab',
      data: { tab: 'team' },
    },
    {
      k: 'coach',
      part: 'work',
      t: 'Invite a coach',
      s: 'They keep their own clients. Each client chooses whether you may see what they share.',
      done: (f.coaches || 0) > 0,
      go: 'Invite',
      act: go,
      ...(data ? { data } : {}),
    },
    {
      k: 'sales',
      part: 'yours',
      t: 'A setter or closer',
      s: 'Someone who works your leads in Sales, with no clients of their own.',
      done: (f.sales || 0) > 0,
      go: 'Invite',
      act: go,
      ...(data ? { data } : {}),
    },
  ];
}
/** @returns {SetupLink[]} */
export const teamLinks = () => [
  { k: 'sales', t: 'Sales', s: 'Setters and closers see the leads that are theirs.', tab: 'biz' },
  { k: 'clients', t: 'Clients', s: 'Add a client for one of your coaches.', tab: 'clients' },
];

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
      t: 'A challenge together',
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
    { k: 'habits', t: 'Habits', s: 'A challenge counts the habits you set, done on their own days.', tab: 'hbs' },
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
