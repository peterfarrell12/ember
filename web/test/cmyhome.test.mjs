// Community's home (src/app/cmyhome.js): the same answer as community_home() for the same groups
// (supabase/tests/community-home.sql holds the database to these cases), the rows in words and the group lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { homeFrom, needRows, groupLine, welcomeWords, communityFacts, agoWords } from '../src/app/cmyhome.js';

const NOW = Date.parse('2027-03-12T12:00:00Z'),
  TODAY = '2027-03-12',
  ago = h => new Date(NOW - h * 3600e3).toISOString(),
  days = d => ago(d * 24);
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/* the groups the SQL test makes */
function groups() {
  return [
    {
      id: 'chat',
      kind: 'chat',
      name: 'January group',
      created: days(20),
      members: [
        { link: 'l1', state: 'joined', name: 'Aoife', joined_at: days(15), asked_at: days(16) },
        { link: 'l2', state: 'joined', name: 'Conor B', joined_at: days(2), asked_at: days(3) },
        { link: 'l3', state: 'asked', name: '', joined_at: null, asked_at: days(9) },
      ],
      posts: [
        { id: 1, link: null, body: 'Welcome all, read this first.', pinned: true, at: days(10) },
        { id: 2, link: 'l1', body: 'Is it fine to swap Thursday to Saturday?', at: ago(5) },
        { id: 3, link: 'l2', body: 'Too early for this one?', at: ago(1) },
      ],
      reacts: [],
      reports: [],
    },
    {
      id: 'quiet',
      kind: 'chat',
      name: 'Run club',
      created: days(30),
      members: [{ link: 'l1', state: 'joined', name: 'Aoife', joined_at: days(29) }],
      posts: [
        { id: 4, link: null, body: 'Sunday 10k?', at: days(9) },
        { id: 5, link: null, body: 'Scheduled for next week', at: new Date(NOW + 3 * 864e5).toISOString() },
      ],
    },
    {
      id: 'jr',
      kind: 'journey',
      name: 'Wild Atlantic',
      created: days(6),
      start: plus(TODAY, -5),
      days: 28,
      members: [
        { link: 'l1', state: 'joined', name: 'Aoife', joined_at: days(6) },
        { link: 'l2', state: 'joined', name: 'Conor B', joined_at: days(6) },
      ],
      kept: [
        { link: 'l1', day: plus(TODAY, -1) },
        { link: 'l2', day: plus(TODAY, -5) },
      ],
    },
  ];
}
const of = (h, k) => h.needs.filter(n => n.k === k);

test('the same needs as the database: a question, a welcome, an invitation, two quiet chats, a quiet traveller', () => {
  const h = homeFrom(groups(), NOW, TODAY);
  assert.deepEqual(
    of(h, 'question').map(q => [q.post, q.name]),
    [[2, 'Aoife']],
  );
  assert.deepEqual(
    of(h, 'welcome').map(w => [w.link, w.name]),
    [['l2', 'Conor B']],
  );
  assert.deepEqual(
    of(h, 'asked').map(a => a.n),
    [1],
  );
  assert.equal(of(h, 'quiet').length, 2);
  assert.deepEqual(
    of(h, 'travel').map(a => a.n),
    [1],
  );
  assert.deepEqual(h.week, { members: 2, active: 2, posts: 0, travellers: 2 });
  assert.deepEqual(h.setup, { chats: 2, joined: 2, pinned: 1, journeys: 1 });
});

test('an answer from the coach clears the question and the welcome, and counts as a post this week', () => {
  const gs = groups();
  gs[0].posts.push({ id: 9, link: null, body: 'Welcome Conor! And yes Aoife.', at: new Date(NOW).toISOString() });
  const h = homeFrom(gs, NOW, TODAY);
  assert.equal(of(h, 'question').length, 0);
  assert.equal(of(h, 'welcome').length, 0);
  assert.equal(of(h, 'quiet').length, 1);
  assert.equal(h.week.posts, 1);
});

test('a reported question is a report, not a question; a closed chat asks for nothing', () => {
  const gs = groups();
  gs[0].reports = [2];
  let h = homeFrom(gs, NOW, TODAY);
  assert.deepEqual(
    of(h, 'report').map(r => r.n),
    [1],
  );
  assert.equal(of(h, 'question').length, 0);
  gs[0].closed = true;
  gs[1].closed = true;
  h = homeFrom(gs, NOW, TODAY);
  assert.equal(of(h, 'welcome').length + of(h, 'quiet').length + of(h, 'asked').length, 0);
});

test('a journey not yet three days in, or finished, has no quiet travellers to chase', () => {
  const gs = groups();
  gs[2].start = plus(TODAY, -2);
  assert.equal(of(homeFrom(gs, NOW, TODAY), 'travel').length, 0);
  gs[2].start = plus(TODAY, -40);
  assert.equal(of(homeFrom(gs, NOW, TODAY), 'travel').length, 0);
});

test('rows: what someone is waiting on comes first, and a member is named only by their chosen name', () => {
  const h = homeFrom(groups(), NOW, TODAY),
    rows = needRows(h, NOW);
  assert.deepEqual(
    rows.map(r => r.k),
    ['question', 'welcome', 'travel', 'quiet', 'quiet', 'asked'],
  );
  assert.match(rows[0].t, /^Aoife asked a question in January group/);
  assert.equal(rows[1].act, 'cmhWelcome');
  assert.equal(rows[1].data.name, 'Conor B');
  assert.ok(rows.every(r => r.act && r.go && r.t && r.s));
});

test('group lines are counted, and a welcome is only a start for the coach to finish', () => {
  const h = homeFrom(groups(), NOW, TODAY),
    chat = h.groups.find(g => g.id === 'chat'),
    jr = h.groups.find(g => g.id === 'jr');
  assert.equal(
    groupLine(chat, NOW, TODAY),
    '2 members, 1 still asked, 2 took part this week. You last posted 10 days ago.',
  );
  assert.equal(groupLine(jr, NOW, TODAY), '2 travellers, 1 quiet for 3 days.');
  assert.equal(welcomeWords('Conor B'), 'Welcome, Conor B! ');
  assert.equal(welcomeWords(''), 'Welcome! ');
  assert.equal(agoWords(ago(30), NOW), 'yesterday');
  assert.deepEqual(communityFacts(h), { chats: 2, joined: 2, pinned: 1, journeys: 1, everyone: 0, rhythm: 0 });
  assert.deepEqual(communityFacts(null), { chats: 0, joined: 0, pinned: 0, journeys: 0, everyone: 0, rhythm: 0 });
});
