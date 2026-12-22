// What Hawkeye needs to know about Coach Command to test it in depth: where it lives, which other areas it reads,
// and every feature, with the evidence that would show it exists.
// The features follow "Coach Command: research and the feature set" (17 December 2026), by its ids (A1 to A8 are
// round 1; B round 2), after what the earlier approved plans built (Cillian's frame, the dashboard, the Business half).
// `later: true` is something the feature set itself put later; `off` is built and switched off until the owner acts.
// When a round adds a feature, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'command',
  name: 'Coach Command',
  plan: 'https://claude.ai/artifact/5zyRifzshwJLHa97DB81dg',
  scope: 'https://claude.ai/artifact/1ghvXBP3RhegzqPu7hr7UW',
  sql: ['biz_'],
  tables: ['biz_targets', 'biz_settings'],
  files: [
    'app/08vq-dash',
    'app/08vq-command',
    'app/08vr-bizcmd',
    'app/08vr-cmweek',
    'app/command',
    'app/cmweek',
    'app/dash',
    'app/bizkpi',
    'dash.css',
    'command.css',
    'bizcmd.css',
  ],
  seams: [
    {
      name: 'Numbers takes leads, calls, show and close rates from Sales',
      source: ['salesFigures'],
      readers: ['08vr-bizcmd.js'],
    },
    {
      name: 'Numbers takes who stayed from Sales',
      source: ['salesStay'],
      readers: ['08vr-bizcmd.js'],
    },
    {
      name: 'Numbers takes cash and recurring income from Money',
      source: ['moneyFigures'],
      readers: ['08vr-bizcmd.js'],
    },
    {
      name: 'Needs you holds Sales’ waiting leads',
      source: ['slQueueRows'],
      readers: ['08r-desk.js'],
    },
    {
      name: 'Where the figures come from opens Sales’ own Setup',
      source: ['slSetup'],
      readers: ['08vr-cmweek.js'],
    },
    {
      name: 'Where the figures come from reads whether the coach’s page is live',
      source: ['MH.live'],
      readers: ['08vr-cmweek.js'],
    },
    {
      name: 'The Sales report reads Command’s targets',
      source: ['bkTargets', 'bkSet'],
      readers: ['08vz-salesreport.js'],
    },
  ],
  e2e: ['dash', 'bizcmd', 'tour'],
  sqlTests: ['test:biztargets'],
  screens: ['home'],
  features: [
    // ---- round 1 ----
    f('A1 Needs you first', 'Today leads with Needs you, above the board and the day’s numbers', [
      'src:Needs you',
      'test:Today leads with Needs you',
    ]),
    f('A1 Needs you first', 'Each row names its area once the list holds more than one', [
      'src:export const rowArea',
      'src:dh-area',
      'test:rowArea',
    ]),
    f('A2 Three views', 'Today, This week and Numbers on one switch, and T, W and N on a computer', [
      'src:CM_VIEWS',
      'test:three views',
    ]),
    f('A3 This week', 'Last week’s one improvement with Did you do it', [
      'src:REV_DID',
      'src:A.cmRevDid',
      'test:improvement asks Did you do it',
    ]),
    f('A3 This week', 'The coaching week: check-ins answered, the lights against last week', [
      'src:function cmWeekView',
      'src:weekCompare',
      'test:weekCompare|a count against the week before',
    ]),
    f('A3 This week', 'The business week against the week before, only what is counted, no money in the phone apps', [
      'src:function cmWeekBiz',
      'src:isNative',
      'test:the business week is set against the week before',
    ]),
    f('A3 This week', 'One improvement kept in the coach’s own record, twelve weeks; Mark the week reviewed', [
      'src:export function revClean',
      'src:A.cmRevDone',
      'test:the review is in the coach',
    ]),
    f('A3 This week', 'The review day is the coach’s, Friday until chosen', [
      'src:REV_DAY',
      'src:cmRevDay',
      'test:review day',
    ]),
    f('A4 Sources', 'Each area that feeds Command, whether it counts, and its one step', [
      'src:export function cmSources',
      'src:function cmSourcesCard',
      'test:where the figures come from',
    ]),
    f('A4 Sources', '“Not counted yet” under Today at a glance, never a nought', [
      'src:export function notCountedLine',
      'test:names only what is not counted',
    ]),
    f('A5 Who moved', 'Each client’s light kept by week, ids and one letter, eight weeks', [
      'src:export function snapPut',
      'src:CO.cmSnap',
      'test:one letter a client',
    ]),
    f('A5 Who moved', 'Moved this week in the review, and “Was … last week” on a board card', [
      'src:export function movedThisWeek',
      'src:cm-was',
      'test:who moved',
    ]),
    f('A6 Why this colour', 'A dashed card and the light sheet say why Ember suggests its colour', [
      'src:export function lightWhy',
      'src:cmWhy',
      'test:says why Ember suggests',
    ]),
    f(
      'A7 Today at a glance',
      'Check-ins, messages, leads, calls and late payments, each opening its list, drawn only with a source',
      ['src:function cmGlance', 'src:A.cmGlanceGo', 'test:the glance draws only what is counted'],
    ),
    f('A8 The review in Needs you', 'From the review day until the week is marked reviewed', [
      'src:function cmRevQueue',
      'src:export function revDue',
      'test:the review waits',
    ]),
    // ---- round 2 ----
    f('B1 Contact this week', 'How many clients the coach messaged this week, as a count, and who was not', [
      'src:export function contactWeek',
      'src:function cmQuietCard',
      'test:This week, round 2',
    ]),
    f('B2 Renewal radar', 'Terms ending in the next 30 days, from the terms typed in, with no amount', [
      'src:export function renewRadar',
      'src:function cmRenewCard',
      'test:This week, round 2',
    ]),
    f('B3 Months 3 to 6', 'Clients in months 3 to 6, on This week and as a pill on their board card', [
      'src:export function monthOf',
      'src:function cmDropCard',
      'test:This week, round 2',
    ]),
    f('B4 Set up', 'Command’s own rows in Set up: your own lights and the weekly review day, optional', [
      "src:k: 'revday'",
      "src:k: 'lights'",
      'test:the light and the review day are the coach',
    ]),
    f(
      'B5 Review reminder',
      'A phone reminder on the review day, built and switched off',
      ['src:cmRevPush: false', 'src:export function revReminders'],
      { off: true },
    ),
    f('Clients who stay', 'On Numbers: of the leads won, how many still coach three months on, by source', [
      'src:function bkStayCard',
      'src:salesStay',
      'test:bkStay',
    ]),
    f(
      'First week',
      'A new coach opens on Get set up, the next three steps first, with no sample clients unless they ask',
      ['src:function dhStart', 'src:const smpOffer', 'test:setupItems', 'test:no sample clients until they ask'],
    ),
    f('First week', 'Calls to run and how a call ended are counted in Needs you and the glance', [
      'src:cmIsCall',
      'src:export function endAsks',
      'test:endAsks',
    ]),
    f(
      'Coach’s day',
      'Needs you says each thing once, oldest check-in first, and a next programme already sent is not asked for',
      ['src:ATTN_OWN_ROW', 'src:export function progLined', 'test:progLined', 'test:no row says the same thing twice'],
    ),
  ],
};
