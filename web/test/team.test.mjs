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
  assert.deepEqual(teamCounts(members), { coaches: 2, invited: 1, clients: 8, agreed: 5 });
  assert.deepEqual(teamCounts([]), { coaches: 0, invited: 0, clients: 0, agreed: 0 });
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
