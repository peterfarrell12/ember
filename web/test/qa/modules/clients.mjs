// What Hawkeye needs to know about the Clients area to test it in depth: where it lives, which other areas
// must read from it, and every feature, with the evidence that would show it exists.
// The features follow "Clients: the research and the improved feature set" (Doctor Strange, 16 December 2026),
// by its ids (A1 to A5 are Wave A; B and C follow as they are built).
// `off` is built and switched off until the owner acts.
// When a round adds a feature, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'clients',
  name: 'Clients',
  plan: 'https://claude.ai/artifact/5uMB8YD7h1oe89fNg6KvU9',
  scope: 'https://claude.ai/artifact/4aWWANzAbTbt3wx7Z2XY7Q',
  // the database's side: functions whose names start with these, and its tables
  sql: ['client_mail_', 'coach_client_mail_', 'coach_ck_excused', 'coach_service_figures'],
  tables: ['email_queue', 'email_kind_list'],
  // the app's side (file names under web/src, matched from the start)
  files: [
    'app/attention',
    'app/08va-attention',
    'app/firstdays',
    'app/08va-firstdays',
    'app/08va-handover',
    'app/08va-started',
    'app/08va-excuse',
    'app/08va-lineup',
    'app/08va-service',
    'app/ckqueue',
    'app/ckweeks',
    'app/formlink',
    'clients.css',
  ],
  // one area reading another: a word of the source must be in a file that reads it
  seams: [
    {
      name: 'Every place that judges a client reads the one attention rule',
      source: ['attnStateOf', 'attnOf'],
      readers: ['08vq-dash.js', '08vq-command.js', '08r-desk.js', '08p-codesk.js', '08vq-clienthub.js'],
    },
    {
      name: 'Money adds its reasons (a payment missed, a term ending) to the same rule, with no amount',
      source: ['ATTN_MORE'],
      readers: ['08va-attention.js'],
    },
    {
      name: 'Money adds its line to the hand-over card from Sales',
      source: ['HO_MORE'],
      readers: ['08va-handover.js'],
    },
    {
      name: 'The hand-over reads what Sales kept for the new client, never an amount or the timeline',
      source: ['sales_handover', 'salesHandover'],
      readers: ['08va-handover.js'],
    },
    {
      name: 'A Sales qualifying question can be linked to a part of the client profile',
      source: ['LEAD_LINKS'],
      readers: ['08vz-salescalls.js'],
    },
    {
      name: 'A client email goes through the one email door and its locks',
      source: ['email_add'],
      readers: ['20270223100000_client_mail.sql'],
    },
  ],
  // the checks that already exist for it
  e2e: ['dash', 'desk', 'client', 'forms', 'sales', 'mail', 'tour'],
  sqlTests: ['test:clientmail', 'test:email', 'test:ckexcused', 'test:servicefigs', 'test:checkins'],
  screens: ['dash', 'clients'],
  features: [
    // ---- A5: one attention rule ----
    f('A5 One rule', 'One rule gives every client counted reasons, at three thresholds the coach sets; no score', [
      'src:export function attentionOf',
      'src:ATTN_DEF',
      'src:ATTN_RANGE',
      'test:reasons come in one order',
    ]),
    f('A5 One rule', 'Dashboard state, alerts, the suggested light and the client header all read it', [
      'src:attnStateOf',
      'src:attnLight',
      'test:at the default thresholds',
    ]),
    f('A5 One rule', 'The coach sees why, in words, and can change the three numbers or reset them', [
      'src:attnWhyHtml',
      'src:A.attnOpen',
      'src:A.attnReset',
      'test:who needs the coach is one rule',
    ]),
    f('A5 One rule', 'A cycle is never a reason; paused and the coach as their own client are left out', [
      'test:a cycle is never a reason',
      'test:paused, a coach as their own client',
    ]),
    // ---- A1: the hand-over from Sales ----
    f(
      'A1 Hand-over',
      'From sales leads a new client’s Check-in tab for their first fortnight, with a dot until read and a To do row',
      ['src:function hoFirst', 'src:hoQueueRows', 'src:data-tour="client.hand"', 'test:Joined from sales'],
    ),
    f('A1 Hand-over', 'Qualifying answers linked to the profile can be ticked into the coach’s record', [
      'src:LEAD_LINKS',
      'src:A.hoCopy',
      'test:hoCopy',
    ]),
    // ---- A2: the first fortnight for the coach ----
    f('A2 First fortnight', 'Day of 14 and the first marks on a new client’s page', [
      'src:function fdStrip',
      'src:firstMarks',
      'src:data-tour="client.first"',
      'test:the first fortnight runs from the day they accepted',
    ]),
    f('A2 First fortnight', 'Stalled by rules at 3, 2, 5 and 3 days; a part not shared is left out, never "not done"', [
      'src:firstStalled',
      'test:stalled: each rule at its day count',
      'test:a mark for an area not shared',
    ]),
    f('A2 First fortnight', 'New this fortnight on the dashboard, with invitations waiting and words to send again', [
      'src:function fdCard',
      'src:data-tour="dash.first"',
      'src:inviteNudge',
      'test:the words to send again',
    ]),
    // ---- A3: Getting started for the client ----
    f('A3 Getting started', 'The client’s list holds only what the coach sent, the next first, and goes when done', [
      'src:function gsCard',
      'src:startSteps',
      'test:Getting started lists only what the coach sent',
    ]),
    // ---- A4: three account emails to a client (off) ----
    f(
      'A4 Client emails',
      'Check-in ready, coach replied and a message waiting, in fixed words, queued only once switched on',
      [
        "sql:'checkin_ready'",
        "sql:'coach_replied'",
        "sql:'msg_waiting'",
        'sql:function public\\.client_mail_on',
        'test:coach_client_mail_set',
      ],
      { off: true },
    ),
    // ---- B2: a check-in excused ----
    f('B2 Excused', 'A week excused by the coach is never late or missed, opens no round and sends no reminder', [
      'src:A.ckExcuse',
      'src:excWeeks',
      'sql:function public\\.coach_ck_excused',
      'test:an excused week',
    ]),
    // ---- B1: daily answers in the weekly review ----
    f('B1 Daily in weekly', 'The week at a glance in a check-in review has a row a daily question', [
      'src:function rvwDailyRows',
      'test:with a daily check-in, its answers follow',
    ]),
    // ---- B5: nothing lined up ----
    f(
      'B5 Nothing lined up',
      'A meal plan, package or programme ending with nothing after it is a reason and a To do row',
      ['src:lineupGaps', 'src:lineupQueueRows', 'test:nothing lined up'],
    ),
    // ---- B3: a solo coach's service figures ----
    f(
      'B3 Your service',
      'Your service on Command: check-ins on time, reply time, first check-in, counted as a team is',
      ['src:function svcCard', 'sql:function public\\.coach_service_figures', 'test:service figures'],
    ),
    // ---- B4: forms with sections and their answers as a file ----
    f('B4 Forms', 'A form in sections, as the coach writes it and as a client fills it on a phone', [
      'src:A.feSec',
      'src:fq-sec',
      'test:a form in two sections',
    ]),
    f('B4 Forms', 'A form’s answers as a CSV, cell-safe, on the web only', [
      'src:ckAnswersCsv',
      'src:A.fmAnsCsv',
      'test:a row an answer',
    ]),
    // ---- C1: what a new client gets, on one timeline ----
    f(
      'C1 Timeline',
      'Add a client lays what happens next day by day through the first fortnight, the package and first check-in on their days',
      ['src:export function firstTimeline', 'src:id="ciDays"', 'test:one timeline through the first fortnight'],
    ),
    // ---- C2: a win offered as a result (off) ----
    f(
      'C2 Win to share',
      'Ask to share this on a client’s win opens the coach page’s results ask, unchanged',
      ['src:A.chWinShare', 'src:chWinAskable', 'src:winAsk', 'test:with it on it opens the results ask'],
      { off: true },
    ),
    // ---- C3: the client page on a phone as a page ----
    f('C3 Phone page', 'On a phone a client’s page is the whole screen with a way back, not a sheet over the list', [
      'src:phPage',
      'src:cc-ph',
      'test:on a phone the header is short',
    ]),
    // ---- training for a hybrid race ----
    f('Race day', 'A client’s race with its division, countdown and goal, set by them or their coach', [
      'src:function raceDeskCard',
      'src:function raceToClient',
      'src:function raceCard',
      'test:the coach changes the race',
    ]),
    f('Race splits', 'A time for every run and station, read back by the person and, with Training shared, the coach', [
      'src:A.wkLeg',
      'src:export function cleanSpl',
      'test:one tap at the end of each run and station times it',
    ]),
    f('Race weights', 'A row marked race weight takes the weight of whoever trains it', [
      'src:function rcWeigh',
      'src:A.pbRace',
      'test:the weights are the rulebooks',
    ]),
    f('Race programme', 'A programme in blocks whose last week ends on race day, started or assigned', [
      'src:export function racePlanMake',
      'src:export function progStart',
      'test:the last week ends on race day',
    ]),
    f(
      'First week',
      'Someone who joined this week is new, never late or behind, and their first check-in is its day after they join',
      ['src:export const firstCkDue', 'src:ATTN_NEW', 'sql:accepted_at, coalesce', 'test:firstCkDue'],
    ),
    f('First week', 'After Add a client, the invitation to send is the one thing on the screen', [
      'src:ci-made',
      'src:id="ciWa"',
    ]),
    f('Coach’s day', 'From a list a client opens and the way back names it and keeps the place in it', [
      'src:S.ccFrom',
      'test:the way back names the page and keeps the place',
    ]),
    f('Coach’s day', 'Reviewing follows the Check-ins page’s order and runs through to the last', [
      'src:function ckqOrder',
      'test:in the order it lists them',
    ]),
    f('Coach’s day', 'On a phone: a search and the ready views over the list, the week before the reply', [
      'src:function cmFindHtml',
      'src:ckr-mid',
      'test:a name typed finds them',
    ]),
  ],
};
