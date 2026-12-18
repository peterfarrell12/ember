// What Hawkeye needs to know about the Team area to test it in depth: where it lives, which other areas
// must read from it, and every feature, with the evidence that would show it exists.
// The features follow "Team: the research and the improved feature set" (18 December 2026), by its ids
// (A: make it a team; B: when people come and go; C: keep standards), after what the approved plans built
// (C1 of Cillian's feedback, "Team, deepened").
// When a round adds a feature, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'team',
  name: 'Team',
  plan: 'https://claude.ai/artifact/Epc6we9Qf2o2zhomFZBnpK',
  scope: 'https://claude.ai/artifact/K6QekaBJcBGW3CZdsfMP7L',
  sql: ['coach_team_', 'team_roles'],
  tables: ['coach_teams', 'coach_team_members', 'coach_team_moves', 'coach_team_events', 'coach_team_spots'],
  files: ['app/team', 'app/teamrun', 'app/08vw-team', 'app/08vw-teamrun', 'team.css'],
  seams: [
    {
      name: 'Coach Command’s Needs you carries the team’s rows',
      source: ['tmQueueRows'],
      readers: ['08r-desk.js'],
    },
    {
      name: 'A team row in the queue is filed under its own kind',
      source: ["tm: 'look'"],
      readers: ['dash.js'],
    },
    {
      name: 'The client is told in the coach’s box while their coach is away',
      source: ['tmAwayLine'],
      readers: ['03b-home.js'],
    },
    {
      name: 'The client learns their coach is away from the team function',
      source: ['away_to'],
      readers: ['20270401100000_team_run.sql'],
    },
    {
      name: 'An away note reaches clients as a message from their own coach',
      source: ['coach_messages'],
      readers: ['20270401100000_team_run.sql'],
    },
    {
      name: 'A hand-over is made of ordinary moves, each waiting for the client',
      source: ['teamMoveAsk'],
      readers: ['08vw-teamrun.js'],
    },
    {
      name: 'Set up’s rows for the team read what Team holds',
      source: ['teamSetup'],
      readers: ['08vz-areahelp.js'],
    },
    {
      name: 'Sales asks Team who does what',
      source: ['team_roles'],
      readers: ['20270120100000_team_deepened.sql'],
    },
  ],
  e2e: ['team', 'tour'],
  sqlTests: ['test:teams'],
  screens: ['team'],
  features: [
    // ---- what was there before 18 December ----
    f('Before', 'A team, coaches invited by a code, roles coach, setter and closer', [
      'sql:function public\\.coach_team_invite',
      'src:TEAM_ROLES',
      'test:invited as a setter',
    ]),
    f('Before', 'The owner sees only clients who agreed; never a cycle or a photo', [
      'sql:team_ok',
      'test:not among the owner',
    ]),
    f('Before', 'Figures by coach, moves agreed by the client', [
      'sql:function public\\.coach_team_figures',
      'sql:function public\\.coach_team_move_ask',
      'test:Figures by coach',
    ]),
    // ---- A: make it a team ----
    f('A1 Sample team', 'A sample team to look round, marked Sample, refusing every change', [
      'src:export function sampleTeam',
      'src:function tmSampleApi',
      'test:sample team can be looked round',
    ]),
    f(
      'A2 One state',
      'One state per person: invited, ran out, coaching, nearly full, full, away, handing over, in Sales',
      ['src:export function memberState', 'test:one state per person'],
    ),
    f('A3 Room', 'Room per coach: a warning, never a block, shown where a coach is chosen', [
      'sql:function public\\.coach_team_cap',
      'src:export function roomWords',
      'src:tmRoomTag',
      'test:room is set for a coach',
    ]),
    f('A4 Command', 'The team’s Needs you rows on Coach Command', [
      'src:function tmQueueRows',
      'test:Coach Command carries the team rows',
    ]),
    // ---- B: when people come and go ----
    f('B1 Away', 'A coach away, set by the owner or themselves; the owner covers clients who agreed', [
      'sql:function public\\.coach_team_away',
      'src:A\\.tmCover',
      'test:a coach marked away',
    ]),
    f('B1 Away', 'The coach’s own note to their clients on the first day, only if ticked', [
      'sql:function public\\.coach_team_away_tick',
      'test:tick sends',
      'test:Your clients get your note',
    ]),
    f('B2 Hand over', 'A leaving coach’s agreed clients spread by room; the rest asked of the coach', [
      'src:export function handSpread',
      'sql:function public\\.coach_team_hand_ask',
      'test:handing over',
    ]),
    // ---- C: keep standards ----
    f('C1 Spot checks', 'Five answered check-ins a week from clients who agreed; Good reply or Worth a word', [
      'sql:function public\\.coach_team_spot_pick',
      'sql:function public\\.coach_team_spot_put',
      'test:spot checks',
    ]),
    f('C1 Spot checks', 'The coach reads the owner’s note on their reply', [
      'sql:function public\\.coach_team_spots',
      'src:tmNotes',
    ]),
    f('C2 Activity', 'What happened in the team, never naming a client', [
      'sql:function public\\.coach_team_activity',
      'src:export function activityWords',
      'test:names no client',
    ]),
    // ---- left for Peter ----
    f('Later', 'A named cover coach (needs new consent wording)', [], { later: true }),
    f('Later', 'A Library the team shares', [], { later: true }),
    f('Later', 'Team pricing and seats', [], { later: true }),
  ],
};
