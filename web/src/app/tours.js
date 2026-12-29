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

/** @typedef {{ at?: string, t: string, s: string, try?: boolean, until?: string, go?: string, wide?: 'desk' | 'phone', nw?: TourStep }} TourStep */
/** @typedef {{ id: string, v: number, t: string, s: string, mins: number, needs?: 'samples' | 'pipeline', who?: 'coached', area?: string, steps: TourStep[] }} TourChapter */
/** @typedef {{ coached?: boolean, areas?: string[] }} TourWho who is taking it: a chapter marked `who: 'coached'` is only for someone with a coach, and one marked with an `area` only where that area's page is drawn for them */
/** @typedef {{ done?: Record<string, number>, at?: { c: string, i: number } | null, off?: number, began?: number, xp?: number }} TourState */

/** @type {Record<string, TourChapter[]>} */
export const TOURS = {
  /* ---------------- a coach, on the Sample clients ---------------- */
  coach: [
    {
      id: 'co-around',
      v: 6,
      t: 'Getting around',
      s: 'Where everything is, and the few buttons you will use every day.',
      mins: 1,
      needs: 'samples',
      steps: [
        {
          go: 'co.home',
          t: 'A short walk round',
          s: 'Everyone you will see is a Sample client with made-up figures, so nothing you press in the tour reaches a real person.',
        },
        {
          at: 'nav.home',
          go: 'co.home',
          t: 'Coach Command',
          s: 'Where a coaching day starts: the day’s check-ins, who needs you, and a light you set for every client.',
        },
        {
          at: 'nav.clients',
          go: 'co.home',
          t: 'Clients',
          s: 'Everyone in one list you can search, filter and sort on a computer. A row opens that client’s page.',
        },
        {
          at: 'nav.more',
          go: 'co.home',
          wide: 'phone',
          t: 'More',
          s: 'Every other page, in the side bar’s groups: Clients, Library, Community and Business, then adding clients and Settings. A heading folds its group away.',
          nw: {
            at: 'nav.more',
            go: 'co.home',
            wide: 'phone',
            t: 'More',
            s: 'Every other page, in the side bar’s groups: Clients, Business, Library and Community, then adding clients and Settings. A heading folds its group away.',
          },
        },
        {
          at: 'nav.msgs',
          go: 'co.home',
          try: true,
          until: 'msgs.list',
          t: 'Messages',
          s: 'Press Messages to open every conversation.',
        },
        {
          at: 'msgs.list',
          t: 'Every conversation',
          s: 'One list, the unread first, with Sent and Seen as on a phone. On a computer the client’s details fold away beside it, with Ask Ember AI about them.',
        },
        {
          at: 'nav.find',
          go: 'co.shut',
          wide: 'desk',
          t: 'Search, jump or ask',
          s: 'Ctrl K finds a client, a page or an action from anywhere in the coach view. Type a question instead and it goes to Ember AI, which answers from your clients, your pipeline or Ember’s own notes.',
        },
        {
          at: 'nav.bell',
          go: 'co.shut',
          t: 'The bell',
          s: 'What has come up since you last opened it: a check-in in, one gone late, an invitation accepted. Messages keep their own count. Settings, Notifications chooses what also reaches your phone.',
        },
        {
          at: 'nav.mode',
          go: 'co.shut',
          t: 'Coach and Me',
          s: 'Your own diary is one press away, and each view comes back to where you left it. Ember opens in the coach view.',
        },
      ],
    },
    {
      id: 'co-desk',
      v: 7,
      t: 'Your desk',
      s: 'Who needs you today, at a glance.',
      mins: 1,
      needs: 'samples',
      steps: [
        {
          at: 'dash.line',
          go: 'co.home',
          t: 'The day in one line',
          s: 'Counted from what is waiting: check-ins to answer, clients to look at, calls today.',
        },
        {
          at: 'dash.nums',
          go: 'co.home',
          t: 'The day’s check-ins',
          s: 'How many are due, done, overdue and missed. Each one opens the list it counts. On a computer the tabs above the board choose a check-in day.',
        },
        {
          at: 'dash.board',
          go: 'co.home',
          t: 'A light for every client',
          s: 'On track, Check in or Book a call. Change a light from the button on a card, or by dragging the card on a computer, and leave yourself a note for next week. A dashed card is Ember’s suggestion. Only you see any of it.',
        },
        {
          at: 'dash.todo',
          go: 'co.home',
          t: 'Needs you, first on the page',
          s: 'Everything waiting about someone sits on their row, the most pressing first, with Sales and money beside your clients. The chips above keep one kind.',
          nw: {
            at: 'dash.todo',
            go: 'co.home',
            t: 'Needs you, first on the page',
            s: 'Everything waiting on you, the most pressing first: clients, leads, money, and a post that did not go out or is yours to put up. The chips above keep one kind.',
          },
        },
        {
          at: 'dash.brief',
          go: 'co.home',
          t: 'In brief',
          s: 'A few lines counted from the board. Ember AI writes a longer read only when you ask for it.',
        },
        {
          at: 'dash.arrange',
          go: 'co.home',
          wide: 'desk',
          t: 'Make it yours',
          s: 'Arrange hides the cards you do not use and puts the rest in your order, Get set up included, so it can always be brought back. It is kept with your account.',
        },
        {
          at: 'dash.switch',
          go: 'co.home',
          t: 'Today, This week and Numbers',
          s: 'This week is your weekly review: who moved, how the business went, and one thing to do better. Numbers is every figure against your targets. T, W and N switch on a computer.',
        },
      ],
    },
    {
      id: 'co-list',
      v: 1,
      t: 'Working the list',
      s: 'Answering someone where you stand, and putting a row aside for later.',
      mins: 1,
      needs: 'samples',
      steps: [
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
      ],
    },
    {
      id: 'co-client',
      v: 5,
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
          t: 'Their phase, at a glance',
          s: 'A phase they are on sits under the header: the day they are on, the steps done and the next to come. Press it for the rest.',
        },
        {
          at: 'client.areas',
          go: 'co.client',
          t: 'This week, on one screen',
          s: 'Their page opens on the Check-in tab: their latest check-in, the week at a glance, their weight and quick changes. Under it, what changed since you last looked. An area they do not share says so.',
        },
        {
          at: 'client.tab.food',
          go: 'co.client',
          try: true,
          until: 'client.food',
          t: 'Open a section',
          s: 'Seven tabs: Check-in, Calendar, Roadmap, Training, Nutrition, Progress and Notes. A dot means something waits there. Press Nutrition.',
        },
        {
          at: 'client.food',
          t: 'In depth',
          s: 'One day at the top, with protein, carbs, fat and fibre against their targets and the fortnight a bar a day to pick from. Below it the fortnight in figures and every entry, all worked out from what the client shares.',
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
          s: 'Message this client without leaving what you are reading. It folds away, stays as you left it, and starts folded on the Check-in tab.',
        },
        {
          at: 'client.msgs',
          go: 'co.client',
          wide: 'phone',
          t: 'The conversation, on their page',
          s: 'The last few messages and a line to reply, without leaving their page. See all opens the whole conversation.',
        },
        {
          at: 'client.step',
          go: 'co.client',
          try: true,
          t: 'On to the next client',
          s: 'Press the arrow. The section you have open stays open, and pressing the name searches every client.',
        },
      ],
    },
    {
      id: 'co-checkin',
      v: 5,
      t: 'A check-in, start to finish',
      s: 'One screen for the whole check-in, a note for each area, and the pile worked down.',
      mins: 2,
      needs: 'samples',
      steps: [
        {
          at: 'ck.answers',
          go: 'co.review',
          t: 'What they said',
          s: 'Their answers, sorted by area, each with last time’s beside it. Note writes a line about an area, and Minimise folds the panel to a bar that follows you round their page.',
        },
        {
          at: 'ck.week',
          go: 'co.review',
          t: 'The week at a glance',
          s: 'The seven days the check-in looks back on, a square a day: sessions, calories, protein, steps and sleep, from what they share. A shaded square is a day that was off.',
        },
        {
          at: 'ck.areas',
          go: 'co.review',
          t: 'What stands out',
          s: 'Counted by Ember from those days, in plain words. Ember AI reads it only when you ask, and nothing it writes goes out by itself.',
        },
        {
          at: 'ck.targets',
          go: 'co.review',
          t: 'Quick changes',
          s: 'Calories, protein and steps, saved as you change them. The client’s app updates straight away and tells them, unless they asked to be asked first, and your reply says the change in plain words.',
        },
        {
          at: 'ck.reply',
          go: 'co.reviewReply',
          t: 'Your reply',
          s: 'What you say overall. Each of your notes goes under the answers it is about, so they see what you picked up. Saved replies drop in with a press.',
        },
        {
          at: 'ck.overall',
          go: 'co.reviewReply',
          t: 'Green, amber or red',
          s: 'How they are doing, for your eyes only, with a note to yourself for next week. The client never sees the colour or the note.',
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
          s: 'The week a day at a time, then each check-in with its figures and what stands out, so you see who needs you first. Late ones have Remind in your own words, and Schedules shows every client’s day and time.',
        },
      ],
    },
    {
      id: 'co-reach',
      v: 7,
      t: 'Reaching your clients',
      s: 'One message to many, and what can happen by itself.',
      mins: 1,
      needs: 'samples',
      steps: [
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
          at: 'nav.community',
          go: 'co.reach',
          t: 'Group chats and challenges',
          s: 'Under Community: group chats with several clients at once, and beside them Challenges, a route your clients travel by keeping their habits. Each client says yes first, and nobody is ranked.',
        },
        {
          at: 'nav.biz',
          go: 'co.reach',
          t: 'Sales',
          s: 'Everyone asking about coaching, from the first message to becoming a client. You choose who becomes a client.',
        },
        {
          at: 'nav.mkt',
          go: 'co.reach',
          t: 'Marketing',
          s: 'Your page, which Ember AI can write from your Instagram, every way people find you, and a free call they book in Ember. Your link and QR code appear once the page is live. What people send lands in Sales.',
        },
        {
          at: 'nav.rules',
          go: 'co.reach',
          try: true,
          until: 'rules.body',
          t: 'Automations',
          s: 'Press Automations to see what can happen by itself.',
        },
        {
          at: 'rules.body',
          go: 'co.rules',
          t: 'Your words, sent for you',
          s: 'A rule sends your own words when something happens, such as three days with nothing logged. With Ask me first on, each waits for your yes.',
        },
      ],
    },
    {
      id: 'co-library',
      v: 3,
      t: 'Your Library',
      s: 'Make something once, with Ember AI or by hand, and give it to anyone.',
      mins: 1,
      needs: 'samples',
      steps: [
        {
          at: 'nav.ltrain',
          go: 'co.shut',
          wide: 'desk',
          try: true,
          until: 'lib.shelves',
          t: 'Your Library',
          s: 'Press Programmes. Programmes, Nutrition and Vault each open your Library, where what you make once lives.',
        },
        {
          at: 'nav.more',
          go: 'co.shut',
          wide: 'phone',
          t: 'Your Library',
          s: 'Programmes, Nutrition and Vault are under More. Each opens your Library, where what you make once lives.',
        },
        {
          at: 'lib.ask',
          go: 'co.library',
          t: 'Say what you want',
          s: 'Describe a programme, a meal plan, a phase or a form in your own words. Ember AI drafts it, and you change it by talking or by hand.',
        },
        {
          at: 'lib.new',
          go: 'co.library',
          t: 'Everything else',
          s: 'Recipes, meal plans, phases of lessons, guides and files, each made from its own form.',
        },
        {
          at: 'lib.find',
          go: 'co.library',
          t: 'One search',
          s: 'Finds anything you have made, of every kind, and the exercises too.',
        },
        {
          at: 'lib.shelves',
          go: 'co.library',
          t: 'Shelves',
          s: 'Each kind on its own shelf, with who has each thing. Assign gives it to a client, and Choose several gives a few things at once. Nothing reaches anyone until you do.',
        },
      ],
    },
    {
      id: 'co-forms',
      v: 2,
      t: 'Forms and habits',
      s: 'The questions you ask clients, and the habits you build with them.',
      mins: 2,
      needs: 'samples',
      steps: [
        {
          at: 'nav.forms',
          go: 'co.reach',
          try: true,
          until: 'forms.page',
          t: 'Forms',
          s: 'Press Forms to see the questions you ask clients.',
        },
        {
          at: 'forms.page',
          go: 'co.forms',
          t: 'Your questions',
          s: 'Your consultation and weekly check-in, and any other form. A check-in can send itself on your day and time, and remind once if it is not in.',
        },
        {
          at: 'forms.ask',
          go: 'co.forms',
          t: 'Or say what to ask',
          s: 'Describe a form, or open one and ask for a change. Ember AI drafts the questions, what changed is marked, and nothing is kept until you save it.',
        },
        {
          at: 'forms.start',
          go: 'co.forms',
          t: 'Start from Ember’s, or from nothing',
          s: 'A starter becomes yours as soon as you change it. When you change a form clients already have, Ember asks before sending the new questions.',
        },
        {
          at: 'nav.hbs',
          go: 'co.reach',
          try: true,
          until: 'hbs.mine',
          t: 'Habits',
          s: 'Press Habits, where your own habits and every client’s week are kept.',
        },
        {
          at: 'hbs.mine',
          go: 'co.hbs',
          t: 'Your habits, then your clients',
          s: 'Habits you save once and give to one client or many, each client with a copy and a run of days of their own. Clients shows how everyone is getting on.',
        },
        {
          at: 'hbs.nudge',
          go: 'co.hbsClients',
          t: 'Needs a word, worth a cheer',
          s: 'Who is slipping and who has reached a milestone this week. Each row opens a message with words to start from, and nothing is sent by itself.',
        },
        {
          at: 'hbs.table',
          go: 'co.hbsClients',
          t: 'Every client’s week',
          s: 'A row each, a square a day. Open a row for each habit, or turn the table round to see a habit across everyone who has it.',
        },
      ],
    },
    {
      id: 'co-cal',
      v: 3,
      t: 'The calendar',
      s: 'Every client’s days in one calendar, then what is on each of one client’s days, and putting something there.',
      mins: 1,
      needs: 'samples',
      steps: [
        {
          at: 'nav.ccal',
          go: 'co.ccalNav',
          t: 'Everyone’s calendar',
          s: 'Calendar puts every client’s days in one month or week: sessions planned and done, check-ins due, calls and what you set.',
          nw: {
            at: 'nav.ccal',
            go: 'co.ccalNav',
            t: 'One calendar for everything',
            s: 'Your clients’ days, your calls and follow-ups, and what you are posting, in one month or week.',
          },
        },
        {
          at: 'ccal.view',
          go: 'co.ccal',
          t: 'One month for everyone',
          s: 'Filter it by sessions, check-ins or calls. Pick a day to see it in full, and open a row to go to that client’s own calendar on that day.',
          nw: {
            at: 'ccal.view',
            go: 'co.ccal',
            t: 'Your whole week in one place',
            s: 'Clients, Sales and Marketing each have a colour: sessions and check-ins, calls and follow-ups, posts and emails. Show one at a time, or press anything to go to it.',
          },
        },
        {
          at: 'client.tab.cal',
          go: 'co.client',
          try: true,
          until: 'cal.view',
          t: 'A client’s calendar',
          s: 'Press Calendar, near the end of the sections.',
        },
        {
          at: 'cal.view',
          go: 'co.cal',
          t: 'Their month',
          s: 'Sessions planned and done, food logged, check-ins due and anything you set. A ring fills as a day is done, and turns red for something missed.',
        },
        {
          at: 'cal.day',
          go: 'co.cal',
          t: 'One day in full',
          s: 'Pick a day to see everything on it. Add puts a workout, cardio, a form or a lesson on the day, once or every week.',
        },
        {
          at: 'cal.stats',
          go: 'co.cal',
          t: 'The month in figures',
          s: 'Sessions done against planned, days with food logged and weigh-ins, from what the client shares.',
        },
      ],
    },
    {
      /* on the sample pipeline, which the first move switches on and the end of the chapter puts away again:
         invented people, marked Sample, kept in memory only. No step presses anything. */
      id: 'co-sales',
      v: 6,
      t: 'Your sales pipeline',
      s: 'Everyone asking about coaching, from the first message to a yes.',
      mins: 2,
      needs: 'pipeline',
      steps: [
        {
          at: 'sales.views',
          go: 'co.sales',
          t: 'Sales, three ways',
          s: 'Today, the pipeline and your numbers. The people you are looking at are a sample pipeline: invented and marked Sample. Nothing here is saved, sent or counted.',
          nw: {
            at: 'sales.views',
            go: 'co.sales',
            t: 'Sales in three tabs',
            s: 'Your leads, your calls and your results. The people you are looking at are sample people: invented and marked Sample. Nothing here is saved, sent or counted.',
          },
        },
        {
          at: 'sales.work',
          go: 'co.sales',
          t: 'Work my list',
          s: 'Everyone waiting on you, new first, one after another. Each opens with the one thing to do, and Next takes you to the following person.',
          nw: {
            at: 'sales.work',
            go: 'co.sales',
            t: 'Who needs you',
            s: 'Everyone waiting on you, longest first, each with the reason beside their name. Tick several to follow up, move or email them together.',
          },
        },
        {
          at: 'sales.board',
          go: 'co.salesBoard',
          t: 'The pipeline',
          s: 'Every stage, from new to a yes, with who is in it. A no asks for the reason, not now asks for a day to come back, and a yes asks what was agreed.',
          nw: {
            at: 'sales.board',
            go: 'co.salesBoard',
            t: 'The same people as a board',
            s: 'Five columns, from new to joined. Each card says why they are there, what was said last and the one thing to do. Drag a card, or use its arrows, to move someone.',
          },
        },
        {
          at: 'sales.add',
          go: 'co.salesBoard',
          t: 'Adding someone in one line',
          s: 'Type or paste what you know: a name, their Instagram, a number, where they saw you. Ember sorts it into fields for you to check. Someone who applies from your page arrives by themselves.',
        },
        {
          at: 'sales.journey',
          go: 'co.salesLead',
          t: 'Where they are, and what is next',
          s: 'Every stage they have been through and how long each took; tap a stage ahead to move them. Under it is the one thing to do now, worked out by rules. Ember sends nothing to a lead by itself.',
          nw: {
            at: 'sales.move',
            go: 'co.salesLead',
            t: 'What to do next',
            s: 'The one thing to do for this person now, worked out by rules. Ember sends nothing to a lead by itself.',
          },
        },
        {
          at: 'sales.timeline',
          go: 'co.salesLead',
          t: 'One conversation',
          s: 'What you and they said reads down like a chat, with calls and moves between. It is your own record and the lead never sees it.',
        },
        {
          at: 'sales.track',
          go: 'co.salesWon',
          t: 'After a yes',
          s: 'Someone who said yes has a track: their package, paid, invited, accepted, handed over and their first fortnight. The next step has its button, and Ember sends nothing until you press it.',
        },
        {
          at: 'area.setup',
          go: 'co.sales',
          t: 'Set up, always here',
          s: 'Your booking, your packages, your stages, scripts and questions in one place, each ticked once it is saved. Set up stays at the top of Sales, and How this works beside it brings this tour back.',
          nw: {
            at: 'area.setup',
            go: 'co.sales',
            t: 'One settings button',
            s: 'Your booking, packages, saved replies, questions and stages are behind this one button. The question mark beside it brings this tour back.',
          },
        },
      ],
    },
    /* one chapter an area of the business, each ending on How this works and Set up (plan "How-to and Setup for
       every coach area", approved 17 December 2026); a chapter with an area is offered only where its page is drawn */
    {
      id: 'co-mkt',
      v: 2,
      t: 'Marketing',
      s: 'Your page, where people find you, and what you post.',
      mins: 2,
      needs: 'samples',
      area: 'mkt',
      steps: [
        {
          at: 'mkt.live',
          go: 'co.mkt',
          t: 'What is live',
          s: 'Your page, its form, booking and email, each in a word: not set up, a draft, closed or live. It is worked out from the same switches a visitor meets.',
          nw: {
            at: 'mkt.live',
            go: 'co.mktNew',
            t: 'What it brings',
            s: 'On a sample, so nothing here is saved. What is planned for the next nine days, the leads that came from it, and how many places are filled.',
          },
        },
        {
          at: 'mkt.tabs',
          go: 'co.mkt',
          t: 'Four parts',
          s: 'Home, your page, every way people find you, and Grow, where your content plan and email are. Ember posts nothing for you: you copy, post and mark it done.',
          nw: {
            at: 'mkt.next',
            go: 'co.mktNew',
            t: 'Going out next',
            s: 'Every post, story and email on its day. Open one to check it. Ember posts to Instagram for you once that is connected; anything else is one press to copy.',
          },
        },
        {
          at: 'biz.web',
          go: 'co.mktPage',
          t: 'Your page',
          s: 'One clear state, from not built yet to live, and one step to publish. Someone who asks about coaching there lands in Sales by themselves.',
          nw: {
            at: 'biz.web',
            go: 'co.mktMine',
            t: 'My page',
            s: 'The one page you share. Open a block, change it where it stands, and press Publish when it is ready. Whoever asks or books there lands in Sales.',
          },
        },
        {
          at: 'mkt.sources',
          go: 'co.mktCapture',
          t: 'Where people come from',
          s: 'Every link you put out, with the visits, enquiries, calls and yeses it brought. Counted from Sales, never guessed.',
          nw: {
            at: 'mkt.what',
            go: 'co.mktNew',
            t: 'What you are promoting',
            s: 'Pick one thing to fill and it gets its own posts, email and link. The people who come through that link open in Sales with one press.',
          },
        },
        {
          at: 'area.how',
          go: 'co.mkt',
          t: 'How this works and Set up',
          s: 'How this works brings this back at any time. Set up beside it lists what gets Marketing working, each ticked once it is saved.',
          nw: {
            at: 'area.how',
            go: 'co.mktNew',
            t: 'Help, whenever you want it',
            s: 'This button brings the tour back, shows the sample again, or says how Marketing works.',
          },
        },
      ],
    },
    {
      id: 'co-money',
      v: 3,
      t: 'Finance',
      s: 'What each client pays, what came in, and who renews soon.',
      mins: 2,
      needs: 'samples',
      area: 'money',
      steps: [
        {
          at: 'money.tabs',
          go: 'co.money',
          t: 'Three questions, three tabs',
          s: 'Who has paid, who is ending and how it is going. These are sample figures, made up and never counted.',
        },
        {
          at: 'money.month',
          go: 'co.money',
          t: 'Tick off who has paid',
          s: 'Everything owed this month in one list, late ones marked. Press Paid when the money is in and it is logged for you.',
        },
        {
          at: 'money.renew',
          go: 'co.moneyRenew',
          t: 'Renew before it ends',
          s: 'Every term with an end, soonest first. Renew, extend, come back to it later or note that they are not carrying on.',
        },
        {
          at: 'money.figs',
          go: 'co.moneyResults',
          t: 'How it is going',
          s: 'What came in and what recurs, then by client, by package and every payment, with an export for your accountant.',
        },
        {
          at: 'client.term',
          go: 'co.term',
          t: 'A term and fee for each client',
          s: 'On a client’s Billing: when they started, for how long and what they pay. This is a Sample client, so nothing here is saved anywhere but this device.',
        },
        {
          at: 'area.how',
          go: 'co.money',
          t: 'How this works and Set up',
          s: 'How this works brings this back at any time. Set up beside it holds what you do once: fees, your payment details, card payments and past payments from a file.',
        },
      ],
    },
    {
      id: 'co-ai',
      v: 2,
      t: 'Ember AI',
      s: 'Ask it about your coaching; it prepares and you send.',
      mins: 2,
      needs: 'samples',
      area: 'ai',
      steps: [
        {
          at: 'ai.ask',
          go: 'co.ai',
          t: 'Ask anything',
          s: 'About a client, your list, the pipeline or how Ember works. Each answer says what it was worked from, and nothing is sent or saved until you press.',
        },
        {
          at: 'ai.day',
          go: 'co.ai',
          t: 'Your day',
          s: 'What needs you today, check-ins first, then messages, then leads. Draft one, or Draft the lot: it says how many first, and every draft waits for you, unsent.',
        },
        {
          at: 'ai.numbers',
          go: 'co.ai',
          t: 'Your numbers',
          s: 'Last week as Coach Command counts it, and what moved. Ember AI’s read may only use those figures, and Review the month leaves you three changes to keep or leave.',
        },
        {
          at: 'ai.call',
          go: 'co.ai',
          t: 'Posts from a call',
          s: 'Paste a sales call you recorded elsewhere. Names come out on your device first, and the ideas are about the topic, never the person.',
        },
        {
          at: 'ai.meter',
          go: 'co.ai',
          t: 'Today’s allowance',
          s: 'How many requests are left today for your clients and for your own diary. Searching and logging by hand are never counted.',
        },
        {
          at: 'ai.where',
          go: 'co.ai',
          t: 'Where it works',
          s: 'Brief me on a client, replies in Messages, drafts in the Library and Marketing. Each is a button you press: it never writes to anyone by itself.',
        },
        {
          at: 'ai.knows',
          go: 'co.ai',
          t: 'What it knows about you',
          s: 'How you write and a few facts about your business, which you can see, change and wipe. Never anything about a client or a lead.',
        },
        {
          at: 'area.how',
          go: 'co.ai',
          t: 'How this works and Set up',
          s: 'How this works brings this back at any time. Set up beside it asks how you write and what your business is, so drafts sound like you.',
        },
      ],
    },
    {
      id: 'co-team',
      v: 2,
      t: 'Team',
      s: 'More than one coach, or someone working your leads.',
      mins: 2,
      needs: 'samples',
      area: 'team',
      steps: [
        {
          at: 'team.start',
          go: 'co.team',
          t: 'Start a team',
          s: 'A name, and yours as your coaches and clients will read it. Each coach keeps their own clients, and you invite them with a code.',
        },
        {
          at: 'team.tabs',
          go: 'co.team',
          t: 'Running the team',
          s: 'Who is in the team and where each stands, the clients who chose to share with you, each coach’s figures, clients moving between coaches, a few check-in replies to look at each week, and what happened lately.',
        },
        {
          at: 'team.coaches',
          go: 'co.team',
          t: 'Roles, room and away',
          s: 'A coach holds clients; a setter or closer works your leads in Sales. Manage beside each person sets their room, marks them away and hands their clients over.',
        },
        {
          at: 'area.how',
          go: 'co.team',
          t: 'How this works and Set up',
          s: 'How this works brings this back at any time. Set up beside it starts the team and invites your first coach, ticking each once it is done.',
        },
      ],
    },
    {
      /* Community's Overview, on the sample chat and journey: while this chapter runs the Overview counts the samples
         even for a coach with groups of their own (cmhData), so no member's chosen name is on the screen under a
         card. No step presses anything. */
      id: 'co-community',
      v: 1,
      t: 'Your community',
      s: 'Group chats and challenges, and who in them is waiting on you.',
      mins: 1,
      needs: 'samples',
      steps: [
        {
          at: 'cmy.home',
          go: 'co.cmy',
          t: 'Community in one place',
          s: 'The Overview first, then your group chats and your challenges. What you are looking at is a sample chat and challenge of your Sample clients: invented, and never sent.',
        },
        {
          at: 'cmy.needs',
          go: 'co.cmy',
          t: 'Needs you',
          s: 'A question unanswered after three hours, someone new to welcome, a report, travellers gone quiet. Welcome and Reply open the chat with the words started; you press Send.',
        },
        {
          at: 'cmy.week',
          go: 'co.cmy',
          t: 'This week',
          s: 'Four counts: who is in your chats, who wrote or reacted, your own posts and who is on a challenge now. Counted from what people did, never from what they shared with you alone.',
        },
        {
          at: 'cmy.groups',
          go: 'co.cmy',
          t: 'Your groups',
          s: 'A line a chat and a challenge, counted by Ember: how many took part and when you last posted. Tap one to open it.',
        },
        {
          at: 'cmy.chats',
          go: 'co.cmy',
          t: 'Group chats',
          s: 'Each client says yes first and picks the name the others see. Everyone writes, or only you write and they react. You can remove anything.',
        },
        {
          at: 'cmy.journeys',
          go: 'co.cmy',
          t: 'Challenges',
          s: 'A route your clients travel by keeping the habits you set, to a finish everyone can reach. Nobody is ranked.',
        },
        {
          at: 'area.setup',
          go: 'co.cmy',
          t: 'Set up, always here',
          s: 'A chat, clients asked in and a pinned welcome get it working, each ticked once it is saved. How this works beside it brings this tour back.',
        },
      ],
    },
    {
      id: 'co-first',
      v: 2,
      t: 'Your first real client',
      s: 'Inviting someone, or bringing your clients over from another app.',
      mins: 1,
      needs: 'samples',
      steps: [
        {
          at: 'nav.coAdd',
          go: 'co.home',
          try: true,
          t: 'Add a client',
          s: 'Press Add a client. Nothing is sent from here.',
        },
        {
          at: 'add.form',
          go: 'co.add',
          t: 'One screen, on the call',
          s: 'Their name and email, the day their check-in is due, and a programme, a phase and start photos if you know them. They get a link that names you and choose what you can see.',
        },
        {
          at: 'add.next',
          go: 'co.add',
          t: 'What happens next',
          s: 'Read from what every new client gets and from your automations, so it is what will really happen once they accept. Change either from the two links under it.',
        },
        {
          at: 'add.pick',
          go: 'co.add',
          t: 'The other two ways',
          s: 'Bring several over from a spreadsheet or another coaching app, or keep a record by hand for someone who will not use the app.',
        },
        {
          at: 'setup.card',
          go: 'co.shut',
          t: 'Get set up',
          s: 'Your next steps, three at a time, from your first invitation to your first client’s term. The rest are one press away.',
        },
      ],
    },
  ],

  /* ---------------- a person's own app, on their own screens: every step only explains ---------------- */
  me: [
    {
      id: 'me-today',
      v: 6,
      t: 'Overview',
      s: 'What today needs, how you are trending, and the quickest ways to add something.',
      mins: 1,
      steps: [
        {
          go: 'me.today',
          t: 'Overview',
          s: 'Each day starts here, and one look says what today needs. This is a short walk round the screen: nothing is logged or changed while you look.',
        },
        {
          at: 'today.hero',
          go: 'me.today',
          t: 'Your targets for today',
          s: 'Calories, protein, steps and your session, whichever are set. With a coach, these are the ones they set for you. The tile under them is food so far against those targets, and your diary is one press away, in Nutrition.',
        },
        {
          at: 'today.todo',
          go: 'me.today',
          t: 'To do today',
          s: 'Your habits and tasks, and anything a coach has set. Targets like steps and water show how far along you are and tick themselves. The arrow folds the list to one line.',
        },
        {
          at: 'today.progress',
          go: 'me.today',
          t: 'Your progress',
          s: 'How far you are from your goal, how this week is going, and your strength, steps, sleep and photos once there is something to show. See all progress opens the rest.',
        },
        {
          at: 'today.add',
          go: 'me.today',
          t: 'Add anything',
          s: 'The plus is on every screen: a workout, a meal, water, photos, body stats, sleep or a habit.',
        },
        {
          at: 'today.voice',
          go: 'me.today',
          t: 'Or just say it',
          s: 'Tap and say what you ate. Ember AI logs each food at a usual portion, marked as an estimate for you to check.',
        },
        {
          at: 'nav.hub',
          go: 'me.today',
          t: 'Hub and More',
          s: 'Check-ins, messages, group chats and journeys are in Hub. The calendar, the exercise library, your devices and settings are in More.',
        },
        {
          at: 'hub.challenge',
          go: 'me.hub',
          t: 'An Ember challenge',
          s: 'A journey along a real route that Ember runs and anyone can join. Logging food, a habit, a target and movement each take you further, every stop earns a stamp, and nobody is ranked. Nothing is joined by looking.',
        },
      ],
    },
    {
      id: 'me-coach',
      v: 3,
      t: 'Your coach',
      s: 'What your coach sees, where their plan for you lives, and how to reach them.',
      mins: 1,
      who: 'coached',
      steps: [
        {
          at: 'coach.share',
          go: 'me.share',
          t: 'What your coach sees',
          s: 'Only the areas switched on here, and you can change them or stop sharing at any time. Progress photos are never included: you choose those one at a time.',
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
          s: 'Everything your coach has set for you, in one list. A new programme arrives as an offer you accept; a change to your calorie, protein or steps target applies straight away unless you ask to be asked first.',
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
          t: 'Your coach on Overview',
          s: 'Anything from your coach that needs an answer sits in this one box: an offer to accept, a request, a message to read. A call booked for today has a line of its own at the top, with Join.',
        },
        {
          at: 'hub.tiles',
          go: 'me.hub',
          t: 'Everything else is in Hub',
          s: 'Your messages, group chats, journeys and what your coach sent you. A number on the Hub tab says something is waiting.',
        },
      ],
    },
  ],
};

/* Every way round the app (each side bar entry, each phone tab, each Home shortcut on a coach's phone) is either
   lit by a step of that side's chapters or listed here with the reason it is left out. web/test/tours.test.mjs
   finds the ways round in the screens themselves (coSidebar, coTabs, cmMore, modeSideHtml for a coach; meSidebar
   and meTabs for a person) and fails on one that is neither, and on a line here that no screen has any more. So a
   new entry in a side bar or a tab bar asks, in the test, whether the tour should show it.
   A way round is named by its data-tour name, else nav. and its tab, else nav. and its action. */
/** @type {Record<string, Record<string, string>>} */
export const TOUR_LEFT_OUT = {
  coach: {
    'nav.feedback': 'Report a problem says what it does on its own line, and its sheet explains the rest',
    'nav.inbox': 'A check-in, start to finish opens Check-ins by its move and lights the page itself',
    'nav.cgInvite': 'The Your first real client chapter shows inviting through Add a client, which every frame has',
    'nav.cdMany': 'Adding several at once is one of the three ways in that Your first real client shows',
    'nav.mvOpen': 'Moving from another app is one of the three ways in that Your first real client shows',
    'nav.settings': 'Settings is where the tour is taken again, and its sections name themselves',
    'nav.feed': 'Only in the device-only mode, which has no tour',
    'nav.library':
      'The Library with everything in it: the Your Library chapter goes there by its own move; a tab only in the device-only mode',
    'nav.recipes': 'Nutrition opens the same Library as Programmes, which the Your Library chapter lights',
    'nav.vault': 'Vault opens the same Library as Programmes, which the Your Library chapter lights',
    'nav.coHeat': 'Day by day is one of the pages under More, which Getting around lights on a phone',
    'nav.coProfile': 'Shown in place of Invite only before coaching is on, in the device-only mode, which has no tour',
    'nav.coSlots': 'Times for calls is set once, from Get set up or Settings; Sample clients book nothing',
    'nav.coExport': 'Export your work is a one-off download that says what it holds on its own screen',
    'nav.coToneEdit': 'How you write is set in the first run and Settings, and Ember AI uses it quietly',
    'nav.team': 'The Team chapter opens the page by its own move, and the page names itself',
    'nav.cmyhome': "Community's own chapter, Your community, opens the Overview by its move and lights the page itself",
    'nav.groups': 'With an account group chats are part of Community, which the Reaching your clients chapter lights',
    'nav.journeys':
      'Challenges sits beside Group chats under Community, and the Reaching your clients chapter names it on that step',
    'nav.money': 'The Finance chapter opens the page by its own move; never inside the phone apps',
    'nav.ai': 'The Ember AI chapter opens the page by its own move and lights each of its parts',
    'nav.dhArrange':
      'The phone copy of Arrange, under More, which the Your desk chapter lights on the desk (dash.arrange)',
  },
  me: {
    'nav.feedback': 'Report a problem says what it does on its own line, and its sheet explains the rest',
    'nav.today': 'The Overview chapter walks the page itself, and it is the screen the app opens on',
    'nav.train': "Fitness waits for the person's training chapter, not written yet",
    'nav.nutrition': "Waits for the person's logging chapter, not written yet",
    'nav.progress': "Waits for the person's Progress chapter, not written yet",
    'nav.hbView': "Habits wait for the person's habits chapter, not written yet; Overview lights To do today",
    'nav.myInsightsOpen': "Insights wait for the person's Progress chapter, not written yet",
    'nav.quests': 'Streak and quests open from the flame and explain themselves',
    'nav.myck':
      "A person's own check-ins explain themselves on their page and wait for the person's Progress chapter, not written yet",
    'nav.cal':
      "The calendar opens from Overview's date and from More; it waits for the person's Fitness chapter, not written yet",
    'nav.addWeight': 'Weighing in is one of the things the plus offers, which the Overview chapter lights',
    'nav.voice': 'Talking to Ember AI is the microphone, which the Overview chapter lights (today.voice)',
    'nav.find': "The computer's search; waits for a Getting around chapter of the person's own",
    'nav.you': 'More is named on the last step of the Overview chapter, and its rows name themselves',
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
    .filter(ch => !ch.area || (who.areas || []).includes(ch.area))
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
/** the steps of a chapter that belong in this frame; a step with other words for a page that is being rebuilt
 * behind a switch (nw) gives those while the switch is on
 * @param {TourChapter} ch
 * @param {boolean} desk
 * @param {boolean} [rebuilt] the page's newer version is the one on the screen */
export function tourSteps(ch, desk, rebuilt = false) {
  return ch.steps.filter(s => !s.wide || s.wide === (desk ? 'desk' : 'phone')).map(s => (rebuilt && s.nw ? s.nw : s));
}

/**
 * Where the card goes beside what is lit: the side with the most room, kept on the screen.
 * @param {{ x: number, y: number, w: number, h: number } | null} hole what is lit, in the window
 * @param {{ w: number, h: number }} card
 * @param {{ w: number, h: number }} win
 * @returns {{ x: number, y: number, side: 'right' | 'left' | 'below' | 'above' | 'mid' | 'foot' | 'top', cut?: number }}
 */
export function tourPlace(hole, card, win) {
  const m = 12,
    fitX = (/** @type {number} */ x) => Math.max(m, Math.min(x, win.w - card.w - m)),
    fitY = (/** @type {number} */ y) => Math.max(m, Math.min(y, win.h - card.h - m));
  if (!hole) return { x: fitX((win.w - card.w) / 2), y: fitY((win.h - card.h) / 2), side: 'mid' };
  // a phone: the card is a bar across the foot, or the top when what is lit is low down. At the foot it says
  // where it starts (cut), so that what is lit is never drawn under it: something taller is lit down to it
  if (win.w < 640) {
    const foot = win.h - card.h - m,
      below = win.h - (hole.y + hole.h),
      above = hole.y;
    if (below < card.h + 2 * m && above >= card.h + 2 * m && hole.h <= foot - card.h - 2 * m)
      return { x: fitX((win.w - card.w) / 2), y: m, side: 'top' };
    return { x: fitX((win.w - card.w) / 2), y: foot, side: 'foot', cut: foot - m };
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
