// A coaching team's rules (team.js): the invitation link, the team in figures, the owner's list by coach, who
// wrote a message, and the words a client and a coach read before saying yes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TEAM_MAX,
  teamCode,
  coachName,
  teamCounts,
  teamFilter,
  notAgreedWords,
  msgBy,
  teamThread,
  teamConsent,
  teamJoinWords,
  roleWords,
  rolesClean,
  isTeamCoach,
  inviteGone,
  inviteLeft,
  inviteStale,
  replyWords,
  figWords,
  moveState,
  moveOpen,
  moveWords,
  teamNeeds,
  teamAcceptAsk,
} from '../src/app/team.js';

const members = [
  { id: 'm1', coach: 'j', name: 'Johnny', status: 'active', clients: 5, agreed: 2 },
  { id: 'm2', coach: 'l', name: 'Liam', status: 'active', clients: 3, agreed: 3 },
  { id: 'm3', coach: null, name: 'Stephen', status: 'invited', code: 'ABCD2345' },
];
const clients = [
  { link: 'l2', coach: 'j', uid: 'c2', name: 'Brian Kelly' },
  { link: 'l1', coach: 'j', uid: 'c1', name: 'Aoife Byrne' },
  { link: 'l3', coach: 'l', uid: 'c3', name: 'Ciara Walsh' },
];

test('an invitation link carries an eight-character code and nothing else', () => {
  assert.equal(teamCode('#team=abcd2345'), 'ABCD2345');
  assert.equal(teamCode('#team=ABCD234'), '');
  assert.equal(teamCode('#coach=ABCD2345'), '');
  assert.equal(teamCode('#team=ABCD2345&x=1'), '');
});

test('the team in figures counts only coaches who joined', () => {
  assert.deepEqual(teamCounts(members), { coaches: 2, invited: 1, sales: 0, removed: 0, clients: 8, agreed: 5 });
  assert.deepEqual(teamCounts([]), { coaches: 0, invited: 0, sales: 0, removed: 0, clients: 0, agreed: 0 });
});

test('the list is everyone by name, one coach, or what was typed', () => {
  assert.deepEqual(
    teamFilter(clients).map(c => c.name),
    ['Aoife Byrne', 'Brian Kelly', 'Ciara Walsh'],
  );
  assert.deepEqual(
    teamFilter(clients, { coach: 'l' }).map(c => c.link),
    ['l3'],
  );
  assert.deepEqual(
    teamFilter(clients, { coach: 'j', q: 'bri' }).map(c => c.link),
    ['l2'],
  );
  assert.deepEqual(teamFilter(clients, { coach: 'l', q: 'aoife' }), []);
});

test('a client who has not agreed is counted and never named', () => {
  assert.equal(notAgreedWords(members[0]), '3 clients have not switched this on');
  assert.equal(notAgreedWords(members[1]), '');
  assert.equal(notAgreedWords({ ...members[0], agreed: 4 }), '1 client has not switched this on');
  assert.equal(coachName(members, 'l'), 'Liam');
  assert.equal(coachName(members, 'nobody'), 'A coach');
});

test("a message from neither person on the link is the team owner's", () => {
  const link = { coach_id: 'j', client_id: 'c1' };
  assert.equal(msgBy({ sender: 'j' }, link), 'coach');
  assert.equal(msgBy({ sender: 'c1' }, link), 'client');
  assert.equal(msgBy({ sender: 'owner' }, link), 'team');
});

test("the owner's view of a conversation keeps who wrote each message", () => {
  const th = teamThread([
    { id: 1, body: 'Morning', created_at: '2026-12-08T09:00:00Z', by: 'coach' },
    { id: 2, body: 'Hi', created_at: '2026-12-08T09:01:00Z', by: 'client' },
    { id: 3, body: 'Well done', created_at: '2026-12-08T09:02:00Z', by: 'me' },
  ]);
  assert.deepEqual(
    th.map(m => m.f),
    ['c', 'u', 'o'],
  );
  assert.equal(th[2].id, 'm3');
  assert.deepEqual(teamThread(null), []);
});

test('what a client reads names the three people and what is never seen', () => {
  const w = teamConsent({ coach: 'Johnny', team: 'McCahey Coaching', owner: 'Cillian' });
  assert.match(w.title, /Johnny coaches as part of McCahey Coaching/);
  assert.match(w.label, /^Let Cillian see it too$/);
  assert.match(w.sees, /check-ins and your messages with Johnny/);
  assert.match(w.sees, /Never your progress photos, and never your cycle/);
  assert.match(w.off, /off until you switch it on/);
  // every sentence is whole even when a name is missing
  for (const s of Object.values(teamConsent({ coach: '', team: '', owner: '' })))
    assert.doesNotMatch(s, /undefined|  /);
});

test('what a coach reads before joining says their clients stay theirs', () => {
  const w = teamJoinWords({ team: 'McCahey Coaching', owner: 'Cillian' }).join(' ');
  assert.match(w, /Your clients stay yours/);
  assert.match(w, /only after that client switches it on themselves/);
  assert.match(w, /You do not see other coaches’ clients/);
});

test('the most coaches in a team is the figure the database holds', () => {
  const sql = fs.readFileSync(
    new URL('../../supabase/migrations/20261226100000_coach_teams.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, new RegExp('>= ' + TEAM_MAX + " then\\s+raise exception 'too_many'"));
});

test('a team client never joins the owner’s own clients, and the cycle never reaches the owner', () => {
  const src = fs.readFileSync(new URL('../src/app/08-coach.js', import.meta.url), 'utf8');
  const list = src.slice(src.indexOf('function clientList()'), src.indexOf('const getClient'));
  assert.doesNotMatch(list, /TM\.|tmClient/);
  const sql = fs.readFileSync(
    new URL('../../supabase/migrations/20261226100000_coach_teams.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /- 'cy'/);
  assert.match(sql, /l\.share - 'cycle'/);
  assert.doesNotMatch(sql, /coach_photos/);
});

const NOW = Date.parse('2026-12-20T12:00:00Z'),
  at = d => new Date(NOW + d * 864e5).toISOString();

test('a setter or closer who is not a coach does not count toward the coaches, and an expired invitation is not out', () => {
  const ms = [
    { id: 'a', coach: 'j', name: 'Johnny', status: 'active', roles: ['coach', 'closer'], clients: 4, agreed: 1 },
    { id: 'b', coach: 's', name: 'Orla', status: 'active', roles: ['setter'], clients: 0, agreed: 0 },
    { id: 'c', name: 'Pat', status: 'invited', roles: ['coach'], expires_at: at(3) },
    { id: 'd', name: 'Old', status: 'invited', roles: ['coach'], expires_at: at(-1) },
    { id: 'e', coach: 'x', name: 'Gone', status: 'removed', roles: ['coach'], removed_at: at(-2) },
  ];
  assert.deepEqual(teamCounts(ms, NOW), { coaches: 1, invited: 1, sales: 1, removed: 1, clients: 4, agreed: 1 });
  assert.equal(isTeamCoach({}), true, 'a row from before roles is a coach');
  assert.equal(isTeamCoach({ roles: ['setter'] }), false);
});

test('roles read in words and in their usual order', () => {
  assert.equal(roleWords(['coach']), 'Coach');
  assert.equal(roleWords(['closer', 'setter']), 'Setter and closer');
  assert.equal(roleWords(['setter', 'coach', 'closer']), 'Coach, setter and closer');
  assert.deepEqual(rolesClean(['closer', 'boss', 'coach']), ['coach', 'closer']);
});

test('an invitation runs out after its day, says how long is left, and is stale after five days unused', () => {
  assert.equal(inviteGone({ status: 'invited', expires_at: at(-0.1) }, NOW), true);
  assert.equal(inviteGone({ status: 'active', expires_at: at(-1) }, NOW), false);
  assert.equal(inviteLeft({ expires_at: at(3.5) }, NOW), 'Runs out in 3 days');
  assert.equal(inviteLeft({ expires_at: at(1.2) }, NOW), 'Runs out tomorrow');
  assert.equal(inviteLeft({ expires_at: at(0.2) }, NOW), 'Runs out today');
  assert.equal(inviteLeft({ expires_at: at(-1) }, NOW), 'Ran out');
  assert.equal(inviteStale({ status: 'invited', created_at: at(-6), expires_at: at(8) }, NOW), true);
  assert.equal(inviteStale({ status: 'invited', created_at: at(-2), expires_at: at(12) }, NOW), false);
  assert.equal(inviteStale({ status: 'invited', created_at: at(-15), expires_at: at(-1) }, NOW), false);
});

test('figures: reply time in words, and a rate left out under five clients', () => {
  assert.equal(replyWords(null), '');
  assert.equal(replyWords(25), '25 min');
  assert.equal(replyWords(95), '1.5 h');
  assert.equal(replyWords(60 * 30), '1½ days');
  const base = {
    clients: 6,
    new: 2,
    moved_in: 1,
    moved_out: 0,
    ended: 1,
    ck_due: 10,
    ck_on_time: 8,
    ck_late: 1,
    reply_n: 3,
    reply_mins: 40,
  };
  assert.deepEqual(figWords(base), {
    clients: '6',
    came: '2 new, 1 moved in',
    went: '1 ended',
    ontime: '8 of 10 (80%)',
    late: '1',
    reply: '40 min',
  });
  const small = figWords({ ...base, clients: 3, small: true, ck_on_time: null, reply_mins: null });
  assert.equal(small.ontime, 'Under 5 clients');
  assert.equal(small.reply, 'Left out');
  assert.equal(figWords({ ...base, ck_due: 0, reply_n: 0 }).ontime, 'None due');
});

test('a move says where it stands for whoever reads it', () => {
  const v = { state: 'asked', from: 'j', to: 'l', from_name: 'Johnny', to_name: 'Liam' };
  assert.equal(moveState(v, 'l'), 'Waiting for you to take them on');
  assert.equal(moveState(v, 'o'), 'Waiting for Liam to take them on');
  assert.equal(moveState({ ...v, state: 'declined', declined_by: 'client' }, 'o'), 'The client said not now');
  assert.equal(moveState({ ...v, state: 'declined', declined_by: 'coach' }, 'o'), 'Liam could not take them on');
  assert.equal(moveOpen({ state: 'agreed' }), true);
  assert.equal(moveOpen({ state: 'done' }), false);
});

test('the client is told who asks, who takes them on, what comes with them, and the tick is about check-ins only', () => {
  const w = moveWords({
    from: 'Johnny',
    to: 'Liam',
    team: 'McCahey Coaching',
    owner: 'Cillian',
    day: '4 Jan',
    by_owner: true,
  });
  assert.match(w.lead, /^Cillian would like Liam, who also coaches in McCahey Coaching, to be your coach from 4 Jan\./);
  assert.match(w.keeps, /Johnny stops seeing anything of yours on that day/);
  assert.equal(w.ck, 'Let Liam read my past check-ins');
  assert.match(w.ckSub, /Off unless you tick it/);
  // a cycle is never passed on, and Library items from the old coach are not said to come along
  assert.match(w.keeps, /except a cycle you share/);
  assert.match(w.keeps, /guides, files, meal plans and packages from Johnny do not/);
  assert.equal(w.note, 'A note for Liam from Cillian');
  assert.match(w.no, /take back a yes until the day/);
  assert.match(
    moveWords({ from: 'Johnny', to: 'Liam', team: 'T', owner: 'C', day: 'today' }).lead,
    /^Johnny would like/,
  );
});

test("Needs you: a move waiting on me, an invitation unused, late check-ins; never the owner's own row", () => {
  const mine = {
    role: 'owner',
    members: [{ id: 'm', name: 'Pat', status: 'invited', code: 'ABCD2345', created_at: at(-6), expires_at: at(8) }],
  };
  const rows = teamNeeds(
    mine,
    [
      { id: 'v1', state: 'asked', to: 'o', client: 'Aoife', from_name: 'Johnny' },
      { id: 'v2', state: 'asked', to: 'l' },
    ],
    [
      { coach: 'o', name: 'Cillian', owner: true, ck_late: 2 },
      { coach: 'l', name: 'Liam', ck_late: 1 },
    ],
    'o',
    NOW,
  );
  assert.deepEqual(
    rows.map(r => r.k + ':' + r.id),
    ['move:v1', 'inv:ABCD2345', 'late:l'],
  );
  assert.match(rows[2].t, /Liam has 1 check-in waiting over 48 hours/);
  // a coach sees only the moves waiting on them
  assert.equal(teamNeeds({ role: 'coach' }, [{ id: 'v', state: 'asked', to: 'l' }], null, 'l', NOW).length, 1);
});

test('join words follow the roles: a setter is told about Sales and not about clients', () => {
  const w = teamJoinWords({ team: 'T', owner: 'Cillian', roles: ['setter'] }).join(' ');
  assert.match(w, /As a setter you work in T’s Sales/);
  assert.doesNotMatch(w, /Your clients stay yours/);
  assert.match(teamJoinWords({ team: 'T', owner: 'Cillian' }).join(' '), /Your clients stay yours/);
  assert.match(teamAcceptAsk({ coach: 'Johnny', team: 'T', owner: 'Cillian' }).sub, /Off unless you tick it/);
});
