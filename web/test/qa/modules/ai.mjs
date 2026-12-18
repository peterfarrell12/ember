// What Hawkeye needs to know about the Ember AI area to test it in depth: where it lives, which other areas it
// reads from, and every feature, with the evidence that would show it exists.
// The features follow "Ember AI: the research and the improved feature set" (18 December 2026), by its rounds
// (A Your day, B Your numbers, C posts from a call and the rest), after what the approved plans built (Ask Ember
// AI and the Ember AI page, the allowances and limits).
// When a round adds a feature, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'ai',
  name: 'Ember AI',
  plan: 'https://claude.ai/artifact/CJ9cW9JFWXtZKD9eStSqq5',
  scope: 'https://claude.ai/artifact/BgUgu4z4ezvJeoKrx9z3EG',
  // the database's side: Ember AI keeps no new table here (drafts, reads and the plan are in the coach's own record)
  sql: ['ai_'],
  tables: ['ai_usage', 'ai_usage_kinds', 'coach_ai_memory'],
  // the app's side (file names under web/src, matched from the start)
  files: ['app/aiday', 'app/08vz-askday', 'app/08vz-askai', 'app/ask', 'app/aitrust', 'app/aimemory', 'askai.css'],
  seams: [
    {
      name: 'Your day is the To do itself, worked in a day’s order',
      source: ['coQueue'],
      readers: ['08vz-askday.js'],
    },
    {
      name: 'A lead’s draft is the same request Sales makes on a press',
      source: ['lead_replies', 'slAiVars'],
      readers: ['08vz-askday.js'],
    },
    {
      name: 'Your numbers reads Coach Command’s own count, never a figure of its own',
      source: ['bkModel'],
      readers: ['08vz-askday.js'],
    },
    {
      name: 'An idea from a call is kept in Marketing’s content plan',
      source: ['contentFromIdea', 'mcSave'],
      readers: ['08vz-askday.js'],
    },
    {
      name: 'The server checks every number in a read against the ones the app sent',
      source: ['numbersReadCheck', 'monthReviewCheck'],
      readers: ['ai-tasks.js', 'aiday.js'],
    },
    {
      name: 'Set up asks for targets on Command and a month plan',
      source: ['bkTargets', 'adMonth'],
      readers: ['areahelp.js'],
    },
  ],
  e2e: ['askai', 'tour', 'areahelp'],
  sqlTests: ['test:askai', 'test:ailimits'],
  screens: ['ai'],
  features: [
    // ---- Round A: Your day ----
    f('A Your day', 'The day’s jobs from the To do: check-ins, then messages, then leads, each once', [
      'src:export function dayJobs',
      'src:function adDayHtml',
      'test:the day is worked check-ins first',
    ]),
    f('A Your day', 'A draft for one job on a press, kept in the coach’s own record until the job is done', [
      'src:A.adDraft',
      'src:export function keepDrafts',
      'test:kept and opened in the box unsent',
    ]),
    f('A Your day', 'Draft the lot says how many and what it uses before it writes, ten at most', [
      'src:export function lotPlan',
      'src:A.adLotGo',
      'test:Draft the lot says how many',
    ]),
    f('A Your day', 'A draft opens where it belongs, in the box, unsent', ['src:A.adUse', 'test:not sent']),
    f('A Your day', 'Since you were last here, counted by rules', [
      'src:export function sinceLine',
      'test:Since you were last here',
    ]),
    f('A Your day', 'Drafts wait under Waiting for you', ['src:AI_TRAY.push', 'test:waits under Waiting for you']),
    // ---- Round B: Your numbers ----
    f('B Your numbers', 'Last week as Command counts it, and what moved by rules', [
      'src:export function figRows',
      'src:export function movedMost',
      'test:what moved',
    ]),
    f('B Your numbers', 'A read whose every number is one Ember counted; a line with any other is taken out and said', [
      'fn:numbers_read',
      'fn:numbersReadCheck',
      'test:a figure Ember did not count is taken out',
    ]),
    f('B Your numbers', 'The month with a mentor: three changes, each kept or left, a promise taken out', [
      'fn:month_review',
      'src:A.adMonth',
      'test:three changes to keep or leave',
    ]),
    f('B Your numbers', 'The plan’s first steps join Your day; next month’s review is told which were done', [
      'src:export function monthPlanSteps',
      'src:export function monthPlanLast',
      'test:its open steps join the day',
    ]),
    f('B Your numbers', 'A week of noughts offers no read and no month review', [
      'src:export const allNought',
      'test:a week of noughts, targets or not, has nothing for Ember AI to read',
    ]),
    f('B Your numbers', 'A read or a month of the sample business is never kept', ['test:a sample read is not kept']),
    // ---- Round C ----
    f('C Posts from a call', 'A transcript with the recording tick, names, emails and numbers out on the device', [
      'fn:call_content',
      'src:export function callReady',
      'test:names, emails and numbers are taken out on the device',
    ]),
    f('C Posts from a call', 'An idea that names someone is dropped; the words are not kept', [
      'fn:callContentCheck',
      'test:an idea that names someone is dropped',
    ]),
    f('C Client side', 'Your coach sheet says how the coach uses Ember AI', [
      'src:clientLine',
      'src:cgAiLine',
      'test:every sentence a client reads about it says the coach sends every word',
    ]),
    f('C Set up', 'Set up asks for targets and a month plan, as ways to make it yours', [
      "src:k: 'targets'",
      "src:k: 'plan'",
      'test:targets and a month plan',
    ]),
    f('C Tour', 'The Ember AI chapter walks Your day, Your numbers and Posts from a call', [
      "src:at: 'ai.day'",
      "src:at: 'ai.numbers'",
      "src:at: 'ai.call'",
      'test:lights each step in turn and ends on what comes next',
    ]),
  ],
};
