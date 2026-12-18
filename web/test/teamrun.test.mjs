// Running a team (teamrun.js, through team.js): room, one state per person, away, spreading a hand-over by
// room, Needs you, spot checks, the activity's words and the sample team.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
  spotCheck,
  spotLine,
  activityWords,
  sampleTeam,
  tmDay,
} from '../src/app/team.js';

const T = '2026-12-18';

test('room is a warning with plain words', () => {
  assert.equal(roomOf(5, null).k, 'none');
  assert.equal(roomOf(5, 12).k, 'ok');
  assert.equal(roomOf(11, 12).k, 'near');
  assert.equal(roomOf(18, 20).k, 'near');
  assert.equal(roomOf(12, 12).k, 'full');
  assert.equal(roomOf(13, 12).k, 'over');
  assert.equal(roomWords(8, 12), '8 of 12 clients · 4 places left');
  assert.equal(roomWords(11, 12), '11 of 12 clients · 1 place left');
  assert.equal(roomWords(12, 12), '12 of 12 · full');
  assert.equal(roomWords(14, 12), '14 of 12 · 2 over');
  assert.equal(roomWords(1, null), '1 client · no room set');
  assert.equal(roomClean(''), null);
  assert.equal(roomClean('12'), 12);
  assert.ok(Number.isNaN(roomClean('0')));
  assert.ok(Number.isNaN(roomClean('301')));
});

test('away: now, ahead or not, checked as the server checks it', () => {
  assert.equal(awayOf({ away_from: '2026-12-17', away_to: '2026-12-20' }, T).k, 'now');
  assert.equal(awayOf({ away_from: '2026-12-22', away_to: '2026-12-30' }, T).k, 'ahead');
  assert.equal(awayOf({ away_from: '2026-12-01', away_to: '2026-12-10' }, T).k, 'none');
  assert.equal(awayOf({}, T).k, 'none');
  const w = { from: '2026-12-20', to: '2026-12-27', note: '', tell: false };
  assert.equal(awayCheck(w, T), '');
  assert.match(awayCheck({ ...w, from: '2026-12-17' }, T), /past/);
  assert.match(awayCheck({ ...w, to: '2026-12-19' }, T), /after/);
  assert.match(awayCheck({ ...w, to: '2027-03-01' }, T), /60 days/);
  assert.match(awayCheck({ ...w, tell: true }, T), /note/);
  assert.equal(awayCheck({ ...w, tell: true, note: 'Back soon' }, T), '');
  assert.match(awayStarter('2026-12-27', 'Cillian'), /until 27 Dec\. Cillian is looking after/);
  assert.equal(tmDay('2027-01-03'), '3 Jan');
});

test('one state per person, in the order it matters', () => {
  const s = m => memberState(m, { today: T, now: Date.parse(T + 'T12:00:00Z') }).k;
  assert.equal(s({ status: 'invited', expires_at: '2026-12-10T00:00:00Z' }), 'expired');
  assert.equal(s({ status: 'invited', expires_at: '2026-12-28T00:00:00Z' }), 'invited');
  assert.equal(s({ status: 'removed', gone_by: 'self' }), 'left');
  assert.equal(s({ status: 'active', roles: ['coach'], clients: 3 }), 'active');
  assert.equal(s({ status: 'active', roles: ['setter'] }), 'sales');
  assert.equal(s({ status: 'active', roles: ['coach'], clients: 12, cap: 12 }), 'full');
  assert.equal(s({ status: 'active', roles: ['coach'], clients: 11, cap: 12 }), 'near');
  // away beats full, and a hand-over beats both
  assert.equal(
    s({ status: 'active', roles: ['coach'], clients: 12, cap: 12, away_from: T, away_to: '2026-12-20' }),
    'away',
  );
  assert.equal(
    s({
      status: 'active',
      roles: ['coach'],
      hand_asked_at: '2026-12-17T00:00:00Z',
      away_from: T,
      away_to: '2026-12-20',
    }),
    'handing',
  );
  assert.equal(
    s({ status: 'active', roles: ['coach'], clients: 2, away_from: '2026-12-22', away_to: '2026-12-29' }),
    'soon',
  );
  assert.equal(
    memberState({ status: 'active', roles: ['coach'], away_from: T, away_to: '2026-12-20' }, { today: T }).word,
    'Away until 20 Dec',
  );
});

test('a hand-over is spread by room, never to someone away', () => {
  const cs = [
    { coach: 'a', cap: 10, clients: 9 },
    { coach: 'b', cap: 10, clients: 5 },
    { coach: 'c', cap: null, clients: 40, away: true },
  ];
  const out = handSpread(['1', '2', '3', '4', '5'], cs);
  const n = k => Object.values(out).filter(v => v === k).length;
  assert.equal(n('c'), 0);
  assert.equal(n('a') + n('b'), 5);
  assert.ok(n('b') >= 4, 'b had the most room');
  assert.deepEqual(handSpread(['1'], [{ coach: 'c', away: true }]), {});
  assert.deepEqual(
    roomOrder(cs).map(c => c.coach),
    ['b', 'a', 'c'],
  );
});

test('Needs you: full, away with clients to cover, a slow hand-over, spot checks; a coach is asked and told', () => {
  const now = Date.parse(T + 'T12:00:00Z');
  const owner = {
    role: 'owner',
    members: [
      { id: 'm1', coach: 'u1', name: 'Liam', status: 'active', roles: ['coach'], clients: 12, cap: 12 },
      {
        id: 'm2',
        coach: 'u2',
        name: 'Dara',
        status: 'active',
        roles: ['coach'],
        clients: 4,
        agreed: 2,
        away_from: T,
        away_to: '2026-12-22',
      },
      {
        id: 'm3',
        coach: 'u3',
        name: 'Ruth',
        status: 'active',
        roles: ['coach'],
        clients: 4,
        agreed: 0,
        away_from: T,
        away_to: '2026-12-22',
      },
      {
        id: 'm4',
        coach: 'u4',
        name: 'Orla',
        status: 'active',
        roles: ['coach'],
        clients: 2,
        hand_asked_at: '2026-12-01T00:00:00Z',
      },
    ],
  };
  const rows = runNeeds(owner, { today: T, now, spot: { done: 1, goal: 5, pool: 3 } });
  assert.deepEqual(
    rows.map(r => r.k),
    ['full', 'away', 'hand', 'spot'],
  );
  assert.match(rows[1].t, /Dara is away until 22 Dec\. You cover 2 clients who agreed/);
  assert.equal(rows[1].id, 'u2');
  assert.equal(
    runNeeds(owner, { today: T, now, spot: { done: 5, goal: 5, pool: 3 } }).filter(r => r.k === 'spot').length,
    0,
  );
  const coach = { role: 'coach', owner_name: 'Cillian', hand_asked_at: '2026-12-17T00:00:00Z' };
  const c = runNeeds(coach, {
    today: T,
    spots: [
      { verdict: 'word', seen: false },
      { verdict: 'good', seen: false },
    ],
  });
  assert.deepEqual(
    c.map(r => r.t),
    ['Cillian asked you to hand your clients over', 'Cillian left you a note on a check-in reply'],
  );
  assert.deepEqual(runNeeds(null, { today: T }), []);
});

test('spot checks: a note for Worth a word, and the line says where the week stands', () => {
  assert.equal(spotCheck('good', ''), '');
  assert.match(spotCheck('word', ' '), /coach reads it/);
  assert.equal(spotCheck('word', 'Reply sooner'), '');
  assert.match(spotCheck('meh', ''), /Choose/);
  assert.match(spotLine({ done: 0, goal: 5, pool: 0 }), /No answered check-in/);
  assert.match(spotLine({ done: 2, goal: 5, pool: 3 }), /^2 of 5 this week/);
  assert.match(spotLine({ done: 5, goal: 5, pool: 3 }), /All 5 done/);
});

test('activity is said in words and never needs a client', () => {
  assert.equal(
    activityWords({ kind: 'cap', who: 'You', about: 'Liam', detail: { cap: 12 } }),
    'You set Liam’s room to 12 clients',
  );
  assert.equal(
    activityWords({ kind: 'cap', who: 'You', about: 'Liam', detail: { cap: null } }),
    'You took Liam’s room away',
  );
  assert.equal(
    activityWords({
      kind: 'away',
      who: 'Dara',
      about: 'Dara',
      detail: { from: '2026-12-20', until: '2026-12-27', tell: true },
    }),
    'Dara is away 20 Dec to 27 Dec, and told their clients',
  );
  assert.equal(
    activityWords({ kind: 'move_done', about: 'Ruth', to: 'Niamh', detail: {} }),
    'A client moved from Ruth to Niamh',
  );
  assert.equal(
    activityWords({ kind: 'spot', who: 'You', about: 'Niamh', detail: { verdict: 'good' } }),
    'You looked at one of Niamh’s check-in replies: good reply',
  );
  assert.equal(
    activityWords({ kind: 'invited', who: 'You', about: 'Orla', detail: {} }),
    'You invited Orla to the team',
  );
});

test('the sample team is invented, owner-shaped and holds every state worth showing', () => {
  const s = sampleTeam(Date.parse(T + 'T12:00:00Z'));
  assert.equal(s.mine.role, 'owner');
  assert.equal(s.mine.name, 'Sample team');
  const states = s.mine.members.map(m => memberState(m, { today: T, now: Date.parse(T + 'T12:00:00Z') }).k);
  for (const k of ['near', 'away', 'full', 'sales', 'invited']) assert.ok(states.includes(k), k);
  assert.ok(s.clients.every(c => s.mine.members.some(m => m.coach === c.coach)));
  assert.ok(s.spot.rows.length && s.spot.rows.every(r => r.feedback));
  assert.ok(s.activity.every(e => !('client' in e)));
});
