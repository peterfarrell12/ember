// @ts-check
/* The guided tour: what it says and in what order. Nothing here draws anything.

   A tour is chapters, a chapter is steps, and a step points at one thing on the screen by a NAME, never by how
   that screen happens to be built. A screen says where a name is with data-tour="that.name" on the element.
   So a screen that is rebuilt keeps its tour by keeping its names, and a change of wording is a line here.

   A step:
     at     the name of what is lit. Left out, the card sits in the middle of the screen.
     t, s   the card's heading and its one or two sentences. Written by hand; Ember AI is never asked.
     try    true when the person is asked to press what is lit. The tour moves on when they do, or when the
            thing named by `until` shows. "Show me" presses it for them.
     until  with try: the name whose showing means the step is done.
     go     the name of a move the tour makes when what is lit cannot be reached (another page, a sheet open,
            a client's page). The moves themselves are in 08zt-tour.js (TOUR_GO).
     wide   'desk' or 'phone' when a step only makes sense in one of the two frames.

   A step whose name is nowhere on the screen is passed over, never waited for: the coach view has two frames
   and several modes, and a person must never be left behind a dimmed screen.

   A chapter has a version (v). When its screen changes shape, raise it: someone who did the old one is offered
   the new one once. */

/** @typedef {{ at?: string, t: string, s: string, try?: boolean, until?: string, go?: string, wide?: 'desk' | 'phone' }} TourStep */
/** @typedef {{ id: string, v: number, t: string, s: string, mins: number, needs?: 'samples', who?: 'coached', steps: TourStep[] }} TourChapter */
/** @typedef {{ coached?: boolean }} TourWho who is taking it: a chapter marked `who: 'coached'` is only for someone with a coach */
/** @typedef {{ done?: Record<string, number>, at?: { c: string, i: number } | null, off?: number, began?: number, xp?: number }} TourState */

/** @type {Record<string, TourChapter[]>} */
export const TOURS = {
  /* ---------------- a coach, on the Sample clients ---------------- */
  coach: [
    {
      id: 'co-desk',
      v: 2,
      t: 'Your desk',
      s: 'Where a coaching day starts: who needs you, and answering them where you stand.',
      mins: 2,
      needs: 'samples',
      steps: [
        {
          go: 'co.home',
          t: 'Your desk',
          s: 'This is where a coaching day starts. Everyone you will see is a Sample client with made-up figures, so nothing you do in the tour reaches a real person.',
        },
        {
          at: 'dash.line',
          go: 'co.home',
          t: 'The day in one line',
          s: 'Counted from what is waiting: check-ins to answer, clients to look at, calls today. Brief me asks Ember AI for a longer read, only when you ask.',
        },
        {
          at: 'dash.health',
          go: 'co.home',
          t: 'Everyone, by state',
          s: 'Needs a look, quiet, new, on track or paused. Pressing a state opens Clients showing just those people.',
        },
        {
          at: 'dash.todo',
          go: 'co.home',
          t: 'To do, one row a person',
          s: 'Everything waiting about someone sits on their row, the most pressing first. The chips above keep one kind: check-ins, messages, clients to look at.',
        },
        {
          at: 'dash.row.msg',
          go: 'co.home',
          try: true,
          until: 'dash.reply',
          t: 'Answer where you stand',
          s: 'Press the message button on this row.',
        },
        {
          at: 'dash.reply',
          t: 'Written under the row',
          s: 'Your words go only when you press Send. To a Sample client they are kept on this device and sent to nobody.',
        },
        {
          at: 'dash.ideas',
          t: 'Ideas to start from',
          s: 'Each pill puts a message in the box for you to change: ideas from what the row says and the day, your saved replies, and three from Ember AI when you ask.',
        },
        {
          at: 'dash.row.later',
          go: 'co.home',
          try: true,
          until: 'dash.later',
          t: 'Not today',
          s: 'Press the clock to put a row aside.',
        },
        {
          at: 'dash.later',
          t: 'Later, and back by itself',
          s: 'Tomorrow, three days or next week. The row comes back on its day, as a notification too if you turn them on, and Undo puts it back at once.',
        },
        {
          at: 'nav.bell',
          go: 'co.shut',
          t: 'The bell',
          s: 'What has come up since you last opened it: a check-in in, one gone late, an invitation accepted. Messages keep their own count. Settings, Notifications chooses what also reaches your phone.',
        },
        {
          at: 'nav.find',
          wide: 'desk',
          t: 'Search or jump',
          s: 'Ctrl K finds a client, a page or an action from anywhere in the coach view.',
        },
        {
          at: 'dash.arrange',
          go: 'co.home',
          wide: 'desk',
          t: 'Make it yours',
          s: 'Arrange hides the cards you do not use and puts the rest in your order. Get set up is there too, so it can always be brought back. It is kept with your account.',
        },
      ],
    },
    {
      id: 'co-client',
      v: 2,
      t: 'A client’s page',
      s: 'Where one person stands, what changed, and the way round their sections.',
      mins: 2,
      needs: 'samples',
      steps: [
        {
          at: 'client.head',
          go: 'co.client',
          t: 'One client, one page',
          s: 'The line under the name says where they stand: last active, weeks with you, their programme and streak. A Sample client is always marked Sample.',
        },
        {
          at: 'client.pkg',
          go: 'co.client',
          t: 'Their package, at a glance',
          s: 'A package they are on sits under the header: the day they are on, the steps done and the next to come. Press it for the rest.',
        },
        {
          at: 'client.since',
          go: 'co.client',
          t: 'Since you last looked',
          s: 'Sessions, weight and food logged since your last visit to this page. The client is never told when you look.',
        },
        {
          at: 'client.needs',
          go: 'co.client',
          t: 'Needs you',
          s: 'What is waiting for you about this person, each with its button: a check-in to review, an alert to answer.',
        },
        {
          at: 'client.areas',
          go: 'co.client',
          t: 'Where they stand',
          s: 'Nutrition, training, weight, wellness and their check-in, over 7, 14 or 30 days. Each card opens its section, and an area they do not share says so.',
        },
        {
          at: 'client.tabs',
          go: 'co.client',
          t: 'Sections',
          s: 'Each section goes into depth on one thing. A dot means something is waiting there. On a keyboard, 1 to 9 change section.',
        },
        {
          at: 'client.tab.food',
          go: 'co.client',
          try: true,
          until: 'client.food',
          t: 'Open a section',
          s: 'Press Nutrition, the second section along.',
        },
        {
          at: 'client.food',
          t: 'In depth',
          s: 'The fortnight in figures, every day’s diary, where the calories come from and how firm the figures are. All of it is worked out from what the client shares.',
        },
        {
          at: 'client.setup',
          go: 'co.client',
          t: 'Set up',
          s: 'Everything you can set for a client is in this one menu: targets, a programme, habits, weigh-ins and photos on a schedule, their check-in, a meal plan. What you set reaches them as an offer or something to see.',
        },
        {
          at: 'client.msgs',
          go: 'co.client',
          wide: 'desk',
          t: 'The conversation, beside the page',
          s: 'Message this client without leaving what you are reading. It folds away, and stays as you left it.',
        },
        {
          at: 'client.msgs',
          go: 'co.client',
          wide: 'phone',
          t: 'The conversation, on their page',
          s: 'The last few messages and a line to reply, without leaving their Overview. See all opens the whole conversation.',
        },
        {
          at: 'client.step',
          go: 'co.client',
          try: true,
          t: 'On to the next client',
          s: 'Press the arrow. The section you have open stays open, so you can work down your list.',
        },
        {
          at: 'client.name',
          go: 'co.client',
          t: 'Or straight to anyone',
          s: 'Press the name to search your clients. Those who need you come first, with why.',
        },
        {
          at: 'client.notes',
          go: 'co.client',
          t: 'Notes only you see',
          s: 'What you keep about a client, notes, tags and goals, stays in your own account and is never sent to them.',
        },
      ],
    },
    {
      id: 'co-checkin',
      v: 2,
      t: 'A check-in, start to finish',
      s: 'One area at a time, a note for each, and the pile worked down.',
      mins: 2,
      needs: 'samples',
      steps: [
        {
          at: 'ck.areas',
          go: 'co.review',
          t: 'One area at a time',
          s: 'Their answers are sorted into food, training, body, sleep and energy, mood and their own words. Go through them in order, or jump to one. A dot means something stands out.',
        },
        {
          at: 'ck.week',
          go: 'co.review',
          t: 'What they shared',
          s: 'Their week in this area, from what they share, with what stands out said in words.',
        },
        {
          at: 'ck.answers',
          go: 'co.review',
          t: 'What they said',
          s: 'Their answers about this area, each with last time’s under it. A number they give every week is drawn as a line.',
        },
        {
          at: 'ck.reply',
          go: 'co.review',
          t: 'Your note on it',
          s: 'A line or two on this area, or nothing. Ember AI can draft one when you ask; nothing it writes goes out by itself.',
        },
        {
          at: 'ck.saved',
          go: 'co.review',
          t: 'Saved replies',
          s: 'Lines you write often, kept once and dropped in with a press.',
        },
        {
          at: 'ck.overall',
          go: 'co.reviewReply',
          t: 'Your reply, as they get it',
          s: 'What you say overall comes first, then each of your notes under the answer it is about, so they see what you picked up.',
        },
        {
          at: 'ck.targets',
          go: 'co.reviewReply',
          t: 'New targets with the reply',
          s: 'Tick this to send new targets along with it. The client is asked first: nothing changes until they accept.',
        },
        {
          at: 'ck.send',
          go: 'co.reviewReply',
          t: 'Send, and open the next',
          s: 'One press sends this reply and opens the next check-in waiting; J and K move between them. A reply to a Sample client stays on this device.',
        },
        {
          at: 'ck.page',
          go: 'co.inbox',
          wide: 'desk',
          t: 'Every check-in in one place',
          s: 'To answer, late, due this week and answered, each a tab, with a filter by form and by your tags. Each client’s own Check-ins section has theirs week by week.',
        },
        {
          at: 'nav.forms',
          go: 'co.reach',
          t: 'Your forms, and the clock',
          s: 'Forms holds your consultation and check-in questions. A check-in can send itself on your day and time, and remind once if it is not in.',
        },
      ],
    },
    {
      id: 'co-reach',
      v: 2,
      t: 'Reaching your clients',
      s: 'Messages, one message to many, and what can happen by itself.',
      mins: 1,
      needs: 'samples',
      steps: [
        {
          at: 'msgs.list',
          go: 'co.msgs',
          t: 'Every conversation',
          s: 'One list, the unread first. Sent and Seen show under your messages, as on a phone.',
        },
        {
          at: 'msgs.reply',
          go: 'co.msgs',
          wide: 'desk',
          t: 'Reply from here',
          s: 'Saved replies are beside the box, and Ember AI can draft a message for you to change and send.',
        },
        {
          at: 'msgs.details',
          go: 'co.msgs',
          wide: 'desk',
          t: 'Details, and Ask Ember AI',
          s: "The client's details fold away here so the conversation has room. Open them to see their week and ask Ember AI anything about this client, with any reply it suggests going into the box for you to change and send.",
        },
        {
          at: 'msgs.set',
          go: 'co.msgs',
          t: 'Message settings',
          s: 'One button holds notifications, when you reply and your saved replies. Telling clients the hours you answer in saves a message late at night being left wondering.',
        },
        {
          at: 'nav.casts',
          go: 'co.reach',
          t: 'Broadcasts',
          s: 'One message to everyone, to a tag, or to the clients you choose. Each client is told it went to several people.',
        },
        {
          at: 'nav.rules',
          go: 'co.reach',
          t: 'Automations',
          s: 'Rules that send your own words when something happens, such as three days with nothing logged. With Ask me first on, each waits for your yes.',
        },
        {
          at: 'nav.groups',
          go: 'co.reach',
          t: 'Group chats',
          s: 'Conversations with several clients at once, with members and files folded beside the chat. Each client says yes first and chooses the name others see.',
        },
        {
          at: 'nav.journeys',
          go: 'co.reach',
          t: 'Journeys',
          s: 'A route your clients travel by keeping their habits, for chosen clients, a tag or a group chat. Everyone can reach the finish and nobody is ranked.',
        },
      ],
    },
  ],

  /* ---------------- a person's own app, on their own screens: every step only explains ---------------- */
  me: [
    {
      id: 'me-today',
      v: 1,
      t: 'Today',
      s: 'What is left to eat, what there is to do, and the quickest ways to log.',
      mins: 1,
      steps: [
        {
          go: 'me.today',
          t: 'Today',
          s: 'Each day starts here. This is a short walk round the screen: nothing is logged or changed while you look.',
        },
        {
          at: 'today.week',
          go: 'me.today',
          t: 'Your week',
          s: 'A flame for each day you logged something. Press any day to open it, and the count at the top is your days in a row.',
        },
        {
          at: 'today.hero',
          go: 'me.today',
          t: 'What is left today',
          s: 'Calories left against your budget, the zone that counts as on target, and protein, carbohydrate, fat and fibre below.',
        },
        {
          at: 'today.next',
          go: 'me.today',
          t: 'The next step',
          s: 'One line that says what is worth doing now, with the button that does it.',
        },
        {
          at: 'today.todo',
          go: 'me.today',
          t: 'To do today',
          s: 'Your habits and tasks, and anything a coach has set. Some tick themselves from what you log. The arrow folds the list to one line.',
        },
        {
          at: 'today.meals',
          go: 'me.today',
          t: 'Your food',
          s: 'Each meal with what is in it. The plus beside a meal adds straight to that meal, and a food opens to change its amount.',
        },
        {
          at: 'today.add',
          go: 'me.today',
          t: 'Add anything',
          s: 'Search, scan a barcode, take a photo or describe what you ate. Water, exercise and a weigh-in are here too.',
        },
        {
          at: 'today.voice',
          go: 'me.today',
          t: 'Or just say it',
          s: 'Tap and say what you ate. Ember AI logs each food at a usual portion, marked as an estimate for you to check.',
        },
        {
          at: 'today.quick',
          go: 'me.today',
          t: 'Four quick trackers',
          s: 'One press adds to each. You choose which four under Settings, Appearance.',
        },
      ],
    },
    {
      id: 'me-coach',
      v: 1,
      t: 'Your coach',
      s: 'What your coach sees, where their plan for you lives, and how to reach them.',
      mins: 1,
      who: 'coached',
      steps: [
        {
          at: 'coach.share',
          go: 'me.share',
          t: 'What your coach sees',
          s: 'Only the areas switched on here, and you can change them or pause sharing at any time. Progress photos are never included: you choose those one at a time.',
        },
        {
          at: 'coach.sees',
          go: 'me.share',
          t: 'Check it yourself',
          s: 'This shows exactly the copy your app sends your coach, so you never have to wonder.',
        },
        {
          at: 'coach.plan',
          go: 'me.coach',
          t: 'Your plan',
          s: 'Everything your coach has set for you, in one list. Your diary stays your own: a change from your coach arrives as an offer for you to accept.',
        },
        {
          at: 'coach.msgs',
          go: 'me.coach',
          t: 'Messages',
          s: 'Ask your coach anything about your plan. You see Sent and Seen under your messages, as on a phone.',
        },
        {
          at: 'coach.box',
          go: 'me.today',
          t: 'Your coach on Today',
          s: 'Anything new from your coach sits in this one box: a message, a check-in that is due, an offer to accept.',
        },
        {
          at: 'coach.chat',
          go: 'me.today',
          t: 'One press away',
          s: 'This button opens your conversation from anywhere in the app.',
        },
      ],
    },
  ],
};

/* Every way round the app (each side bar entry, each phone tab, each Home shortcut on a coach's phone) is either
   lit by a step of that side's chapters or listed here with the reason it is left out. web/test/tours.test.mjs
   finds the ways round in the screens themselves (coSidebar, coTabs, dhPhone, modeSideHtml for a coach; meSidebar
   and meTabs for a person) and fails on one that is neither, and on a line here that no screen has any more. So a
   new entry in a side bar or a tab bar asks, in the test, whether the tour should show it.
   A way round is named by its data-tour name, else nav. and its tab, else nav. and its action. */
/** @type {Record<string, Record<string, string>>} */
export const TOUR_LEFT_OUT = {
  coach: {
    'nav.home': 'The dashboard is the Your desk chapter; its side bar entry waits for the Your workspace chapter',
    'nav.clients': 'Waits for the Getting around chapter (the phone Home tab, Clients on a computer)',
    'nav.msgs': 'Waits for the Getting around chapter; Reaching your clients opens Messages by its move',
    'nav.inbox': 'The check-in chapter opens one by its move; the side bar entry waits for Your workspace',
    'nav.mode': 'The Coach / Me switch waits for the Getting around chapter',
    'nav.library': 'Waits for the Your Library chapter',
    'nav.hbs': 'Waits for the Forms and habits chapter',
    'nav.coHeat': 'Everyone, day by day across clients waits for The calendar chapter',
    'nav.coAdd': 'Adding a client waits for the Your first real client chapter',
    'nav.cgInvite': 'Inviting a client waits for the Your first real client chapter',
    'nav.cdMany': 'Adding several clients waits for the Your first real client chapter',
    'nav.mvOpen': 'Moving from another app waits for the Your first real client chapter',
    'nav.settings': 'Settings is where the tour is taken again, and its sections name themselves',
    'nav.feed': 'Only in the device-only mode, which has no tour',
    'nav.coProfile': 'Shown in place of Invite only before coaching is on, in the device-only mode, which has no tour',
    'nav.biz':
      'Business needs a real page and real enquiries; Sample clients bring none, so it waits for the Your first real client chapter',
    'nav.coSlots': 'Times for calls is set once, from Get set up or Settings; Sample clients book nothing',
    'nav.coExport': 'Export your work is a one-off download that says what it holds on its own screen',
    'nav.coToneEdit': 'How you write is set in the first run and Settings, and Ember AI uses it quietly',
    'nav.dhArrange':
      'The phone copy of Arrange this page, which the Your desk chapter lights on the desk (dash.arrange)',
  },
  me: {
    'nav.today':
      "The Today chapter walks the page itself; the tab waits for a Getting around chapter of the person's own",
    'nav.train': "Waits for the person's Train chapter, not written yet",
    'nav.nutrition': "Waits for the person's logging chapter, not written yet",
    'nav.progress': "Waits for the person's Progress chapter, not written yet",
    'nav.hbView': "Habits wait for the person's habits chapter, not written yet; Today lights To do today",
    'nav.myInsightsOpen': "Insights wait for the person's Progress chapter, not written yet",
    'nav.quests':
      'Streak and quests open from the flame and explain themselves; Quests is a tab only in the device-only mode',
    'nav.cal': "The calendar waits for the person's Train chapter, not written yet",
    'nav.addWeight': 'Weighing in is one of the things the plus offers, which the Today chapter lights',
    'nav.voice': 'Talking to Ember AI is the microphone, which the Today chapter lights (today.voice)',
    'nav.coachSpace':
      "The Your coach chapter walks the coach's space itself; the side bar entry is the computer's way in",
    'nav.find': "The computer's search; waits for a Getting around chapter of the person's own",
    'nav.you': 'The You page lists the person and their tools, and names itself',
    'nav.settings': 'Settings is where the tour is taken again, and its sections name themselves',
  },
};

/** the places of one side that no chapter lights
 * @param {string} side
 * @param {string[]} places
 * @returns {string[]} */
export function tourUnlit(side, places) {
  const lit = new Set();
  for (const ch of TOURS[side] || []) for (const st of ch.steps) if (st.at) lit.add(st.at);
  return [...new Set(places)].filter(p => !lit.has(p)).sort();
}

/** every name a step points at or waits for, for the test that looks for each in the screens
 * @returns {string[]} */
export function tourNames() {
  const out = new Set();
  for (const side in TOURS)
    for (const ch of TOURS[side])
      for (const st of ch.steps) {
        if (st.at) out.add(st.at);
        if (st.until) out.add(st.until);
      }
  return [...out].sort();
}
/** every move a step asks for
 * @returns {string[]} */
export function tourMoves() {
  const out = new Set();
  for (const side in TOURS) for (const ch of TOURS[side]) for (const st of ch.steps) if (st.go) out.add(st.go);
  return [...out].sort();
}

/** what is kept about a person's tour, with anything odd dropped
 * @param {any} raw
 * @returns {TourState} */
export function tourClean(raw) {
  const r = raw && typeof raw === 'object' ? raw : {},
    /** @type {Record<string, number>} */ done = {};
  if (r.done && typeof r.done === 'object')
    for (const k of Object.keys(r.done).slice(0, 60)) {
      const v = Math.floor(+r.done[k]);
      if (/^[a-z][a-z0-9-]{1,30}$/.test(k) && v > 0) done[k] = v;
    }
  /** @type {TourState} */
  const out = { done };
  if (r.at && typeof r.at.c === 'string' && /^[a-z][a-z0-9-]{1,30}$/.test(r.at.c))
    out.at = { c: r.at.c, i: Math.max(0, Math.floor(+r.at.i) || 0) };
  if (r.off) out.off = 1;
  if (r.began) out.began = 1;
  if (r.xp) out.xp = 1;
  return out;
}
/** the chapters of one side, each with how it stands: done, done in an older form (fresh), or part-way (at)
 * @param {string} side
 * @param {any} state
 * @param {TourWho} [who]
 * @returns {(TourChapter & { done: boolean, fresh: boolean, at: number })[]} */
export function tourList(side, state, who = {}) {
  const st = tourClean(state);
  return (TOURS[side] || [])
    .filter(ch => ch.who !== 'coached' || !!who.coached)
    .map(ch => {
      const v = (st.done || {})[ch.id] || 0;
      return {
        ...ch,
        done: v >= ch.v,
        fresh: v > 0 && v < ch.v,
        at: st.at && st.at.c === ch.id ? Math.min(st.at.i, ch.steps.length - 1) : -1,
      };
    });
}
/** the chapter to offer next: the one left part-way, else the first not done
 * @param {string} side
 * @param {any} state
 * @param {TourWho} [who] */
export function tourNext(side, state, who = {}) {
  const list = tourList(side, state, who);
  return list.find(c => c.at >= 0 && !c.done) || list.find(c => !c.done) || null;
}
/** how far through: chapters done of how many, and the minutes left
 * @param {string} side
 * @param {any} state
 * @param {TourWho} [who] */
export function tourProgress(side, state, who = {}) {
  const list = tourList(side, state, who),
    left = list.filter(c => !c.done);
  return {
    n: list.length,
    done: list.length - left.length,
    mins: left.reduce((n, c) => n + c.mins, 0),
    all: list.length > 0 && !left.length,
    began: list.some(c => c.done || c.fresh || c.at >= 0),
  };
}
/** the state after a chapter is finished
 * @param {string} side
 * @param {any} state
 * @param {string} id
 * @returns {TourState} */
export function tourDone(side, state, id) {
  const st = tourClean(state),
    ch = (TOURS[side] || []).find(c => c.id === id);
  if (!ch) return st;
  st.done = { ...st.done, [id]: ch.v };
  if (st.at && st.at.c === id) delete st.at;
  st.began = 1;
  return st;
}
/** the state with the place kept in a chapter left part-way
 * @param {any} state
 * @param {string} id
 * @param {number} i
 * @returns {TourState} */
export function tourKeep(state, id, i) {
  const st = tourClean(state);
  st.at = { c: id, i: Math.max(0, Math.floor(i) || 0) };
  st.began = 1;
  return st;
}
/** the steps of a chapter that belong in this frame
 * @param {TourChapter} ch
 * @param {boolean} desk */
export function tourSteps(ch, desk) {
  return ch.steps.filter(s => !s.wide || s.wide === (desk ? 'desk' : 'phone'));
}

/**
 * Where the card goes beside what is lit: the side with the most room, kept on the screen.
 * @param {{ x: number, y: number, w: number, h: number } | null} hole what is lit, in the window
 * @param {{ w: number, h: number }} card
 * @param {{ w: number, h: number }} win
 * @returns {{ x: number, y: number, side: 'right' | 'left' | 'below' | 'above' | 'mid' | 'foot' | 'top' }}
 */
export function tourPlace(hole, card, win) {
  const m = 12,
    fitX = (/** @type {number} */ x) => Math.max(m, Math.min(x, win.w - card.w - m)),
    fitY = (/** @type {number} */ y) => Math.max(m, Math.min(y, win.h - card.h - m));
  if (!hole) return { x: fitX((win.w - card.w) / 2), y: fitY((win.h - card.h) / 2), side: 'mid' };
  // a phone: the card is a bar across the foot, or the top when what is lit is low down
  if (win.w < 640) {
    const below = win.h - (hole.y + hole.h),
      above = hole.y;
    // something taller than most of the screen keeps its heading in view: the card goes to the foot
    return below >= card.h + 2 * m || below >= above || hole.h > win.h * 0.6
      ? { x: fitX((win.w - card.w) / 2), y: win.h - card.h - m, side: 'foot' }
      : { x: fitX((win.w - card.w) / 2), y: m, side: 'top' };
  }
  const gap = 14,
    room = {
      right: win.w - (hole.x + hole.w) - gap - m,
      left: hole.x - gap - m,
      below: win.h - (hole.y + hole.h) - gap - m,
      above: hole.y - gap - m,
    };
  if (room.right >= card.w) return { x: hole.x + hole.w + gap, y: fitY(hole.y), side: 'right' };
  if (room.left >= card.w) return { x: hole.x - gap - card.w, y: fitY(hole.y), side: 'left' };
  if (room.below >= card.h) return { x: fitX(hole.x), y: hole.y + hole.h + gap, side: 'below' };
  if (room.above >= card.h) return { x: fitX(hole.x), y: hole.y - gap - card.h, side: 'above' };
  // what is lit fills the screen: the card sits in its lower right corner
  return { x: win.w - card.w - m - 8, y: win.h - card.h - m - 8, side: 'foot' };
}
