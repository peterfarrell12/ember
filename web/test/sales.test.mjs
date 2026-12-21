// The rules of Sales (sales.js): stages and their kinds, cleaning a lead, the same person as one lead, search
// and filters, going quiet, the board, Today, opening a chat, scripts, the timeline's words, carrying over a
// coach's own list, and the workspace kept in memory that the sample pipeline and the browser test use.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SL_KINDS,
  SL_STAGES,
  SL_STAGES_TEAM,
  teamStages,
  SL_SCRIPTS,
  SL_SRC,
  SL_LOST,
  stagesWrong,
  stageKey,
  moveNeeds,
  leadName,
  phoneKey,
  igKey,
  leadClean,
  tagsClean,
  sameLead,
  leadSearch,
  leadFilter,
  filterWords,
  leadQuiet,
  isQuiet,
  boardCols,
  cardFacts,
  todayGroups,
  todayLine,
  waitingCount,
  openChat,
  scriptFill,
  scriptsOf,
  eventWords,
  srcWords,
  moneyWords,
  carryList,
  salesLocal,
  sampleLeads,
  leadDay,
} from '../src/app/sales.js';

const NOW = new Date('2026-12-15T12:00:00').getTime();
const ago = d => new Date(NOW - d * 864e5).toISOString();
const lead = (o = {}) => ({
  id: 'x',
  first: 'Aoife',
  last: 'Byrne',
  kind: 'working',
  stage: 'talk',
  at: ago(5),
  stageAt: ago(5),
  tags: [],
  ...o,
});

test('stages: Ember’s seven and nine are sound, and the database says the same', () => {
  assert.equal(stagesWrong(SL_STAGES), '');
  assert.equal(stagesWrong(SL_STAGES_TEAM), '');
  const sql = fs.readFileSync(new URL('../../supabase/migrations/20270102100000_sales.sql', import.meta.url), 'utf8');
  for (const s of SL_STAGES) assert.ok(sql.includes(`{"k":"${s.k}","n":"${s.n}","kind":"${s.kind}"}`), s.k);
  for (const k of SL_KINDS) assert.ok(sql.includes(`'${k}'`), k);
});
test('stages: what is wrong is said', () => {
  assert.match(stagesWrong([]), /no stages/);
  assert.match(stagesWrong(SL_STAGES.filter(s => s.kind !== 'lost')), /exactly one/);
  assert.match(stagesWrong(SL_STAGES.map(s => (s.k === 'talk' ? { ...s, n: ' ' } : s))), /name/);
  assert.match(stagesWrong([...SL_STAGES, { k: 'won2', n: 'Won again', kind: 'won' }]), /exactly one/);
  const five = [1, 2, 3, 4].map(i => ({ k: 'w' + i, n: 'W' + i, kind: 'working' }));
  assert.match(stagesWrong([...SL_STAGES, ...five]), /four/);
  assert.match(stagesWrong([...SL_STAGES, { k: 'talk', n: 'Again', kind: 'working' }]), /share a key/);
  assert.equal(stageKey(SL_STAGES), 's1');
  assert.equal(stageKey([...SL_STAGES, { k: 's1', n: 'x', kind: 'working' }]), 's2');
});
test('a move says what it needs', () => {
  assert.equal(moveNeeds('lost'), 'why');
  assert.equal(moveNeeds('nurture'), 'back');
  assert.equal(moveNeeds('won'), 'value');
  assert.equal(moveNeeds('working'), '');
});

test('a phone number matches however it is written, and an Instagram name however it is pasted', () => {
  assert.equal(phoneKey('087 123 4567'), '353871234567');
  assert.equal(phoneKey('+353 87 123 4567'), '353871234567');
  assert.equal(phoneKey('00353871234567'), '353871234567');
  assert.equal(phoneKey('12'), '');
  assert.equal(igKey('@Brian.Lifts'), 'brian.lifts');
  assert.equal(igKey('https://www.instagram.com/brian.lifts/?hl=en'), 'brian.lifts');
  assert.equal(igKey('not a name!'), '');
});
test('a lead’s form is cleaned, and says what stops it', () => {
  assert.match(leadClean({ first: ' ' }).why, /first name/);
  assert.match(leadClean({ first: 'A', email: 'nope' }).why, /email/);
  assert.match(leadClean({ first: 'A', ig: 'two words' }).why, /Instagram/);
  assert.match(leadClean({ first: 'A', value: 'lots' }).why, /number/);
  const { lead: l, why } = leadClean({
    first: ' Aoife ',
    email: 'A@B.ie',
    ig: '@Aoife',
    value: '1200',
    src: 'made-up',
    tags: 'Mum, runner, mum',
  });
  assert.equal(why, '');
  assert.deepEqual([l.first, l.email, l.ig, l.value, l.src], ['Aoife', 'a@b.ie', 'aoife', '1200', '']);
  assert.deepEqual(l.tags, ['Mum', 'runner']);
  assert.equal(tagsClean(Array.from({ length: 12 }, (_, i) => 't' + i)).length, 8);
});
test('the same person is one lead: by email, phone or Instagram name', () => {
  const leads = [lead({ id: 'a', email: 'a@b.ie', phone: '+353 87 123 4567', ig: 'aoife' }), lead({ id: 'b' })];
  assert.equal(sameLead(leads, { email: 'A@B.IE' }).id, 'a');
  assert.equal(sameLead(leads, { phone: '087 1234567' }).id, 'a');
  assert.equal(sameLead(leads, { ig: '@Aoife' }).id, 'a');
  assert.equal(sameLead(leads, { email: 'a@b.ie' }, 'a'), null);
  assert.equal(sameLead(leads, {}), null, 'a name alone is never a match');
});

test('search: every word, across what is known of them; a number finds its phone', () => {
  const leads = [
    lead({ id: 'a', email: 'aoife@example.com', phone: '+353 87 123 4567', tags: ['Runner'] }),
    lead({ id: 'b', first: 'Brían', last: 'Ó Sé', lastLine: 'Asked about the 12 weeks' }),
  ];
  assert.deepEqual(
    leadSearch(leads, 'aoife byr').map(l => l.id),
    ['a'],
  );
  assert.deepEqual(
    leadSearch(leads, 'brian').map(l => l.id),
    ['b'],
    'accents are not needed',
  );
  assert.deepEqual(
    leadSearch(leads, '123 4567').map(l => l.id),
    ['a'],
  );
  assert.deepEqual(
    leadSearch([{ id: 'p', first: 'P', phone: '+353 86 000 0104' }], '086 000 0104').map(l => l.id),
    ['p'],
    'typed the home way',
  );
  assert.deepEqual(
    leadSearch(leads, 'runner').map(l => l.id),
    ['a'],
  );
  assert.deepEqual(
    leadSearch(leads, '12 weeks').map(l => l.id),
    ['b'],
  );
  assert.equal(leadSearch(leads, '').length, 2);
});
test('filters: stage, source, whose, the day they came in, going quiet', () => {
  const leads = [
    lead({ id: 'a', src: 'ig', setter: 'u1', at: ago(1) }),
    lead({ id: 'b', src: 'ref', setter: 'u2', closer: 'u1', kind: 'won', stage: 'won', at: ago(10) }),
    lead({ id: 'c', setter: null, kind: 'new', stage: 'new', at: ago(20), stageAt: ago(20) }),
  ];
  const ids = f => leadFilter(leads, f, { now: NOW }).map(l => l.id);
  assert.deepEqual(ids({ stage: 'won' }), ['b']);
  assert.deepEqual(ids({ src: 'ig' }), ['a']);
  assert.deepEqual(ids({ src: 'none' }), ['c']);
  assert.deepEqual(ids({ who: 'u1' }), ['a', 'b']);
  assert.deepEqual(ids({ who: 'none' }), ['c']);
  assert.deepEqual(ids({ from: leadDay(ago(12)), to: leadDay(ago(5)) }), ['b']);
  assert.deepEqual(ids({ open: true }), ['a', 'c']);
  assert.deepEqual(
    ids({ quiet: true }),
    ['a', 'c'].filter(id => id !== 'a' || leadQuiet(leads[0], NOW) >= 3),
  );
  assert.deepEqual(filterWords({ stage: 'won', src: 'ig', who: 'u1' }, { stages: SL_STAGES, names: { u1: 'Sam' } }), [
    'Won',
    'From Instagram',
    'Sam',
  ]);
});

test('going quiet: open, nothing for three days, nothing planned; a booked call is waiting, not quiet', () => {
  assert.equal(isQuiet(lead({ lastAt: ago(4) }), NOW), true);
  assert.equal(isQuiet(lead({ lastAt: ago(1) }), NOW), false);
  assert.equal(
    isQuiet(lead({ lastAt: ago(4), next: { due: leadDay(NOW + 864e5) } }), NOW),
    false,
    'a follow-up is planned',
  );
  assert.equal(
    isQuiet(lead({ lastAt: ago(4), next: { due: leadDay(NOW - 864e5) } }), NOW),
    true,
    'a missed follow-up is not a plan',
  );
  assert.equal(isQuiet(lead({ lastAt: ago(9), kind: 'booked' }), NOW), false);
  assert.equal(isQuiet(lead({ lastAt: ago(9), kind: 'lost' }), NOW), false);
  assert.equal(isQuiet(lead({ lastAt: ago(4) }), NOW, 7), false, 'the owner can set the days');
  assert.equal(leadQuiet(lead({ lastAt: ago(9), stageAt: ago(2) }), NOW), 2, 'a move counts as something happening');
});

test('the board: a column a stage, what is due first, old wins and losses folded away', () => {
  const leads = [
    lead({ id: 'late', next: { due: leadDay(NOW - 864e5) }, lastAt: ago(1), value: 500 }),
    lead({ id: 'them', lastDir: 'them', lastAt: ago(2), value: 250.5 }),
    lead({ id: 'new', lastAt: ago(0) }),
    lead({ id: 'oldwin', kind: 'won', stage: 'won', stageAt: ago(45) }),
    lead({ id: 'win', kind: 'won', stage: 'won', stageAt: ago(3), value: 1200 }),
  ];
  const cols = boardCols(SL_STAGES, leads, { now: NOW });
  assert.deepEqual(
    cols.map(c => c.k),
    SL_STAGES.map(s => s.k),
  );
  const talk = cols.find(c => c.k === 'talk');
  assert.deepEqual(
    talk.rows.map(l => l.id),
    ['late', 'them', 'new'],
  );
  assert.equal(talk.value, 750.5);
  const won = cols.find(c => c.k === 'won');
  assert.deepEqual([won.rows.length, won.more, won.total], [1, 1, 2]);
  assert.equal(cols.find(c => c.k === 'new').rows.length, 0);
  assert.equal(cardFacts(leads[0], NOW).late, true);
});

test('Today: each lead once, in the order to do it', () => {
  const leads = [
    lead({ id: 'fresh', kind: 'new', stage: 'new', at: ago(0) }),
    lead({ id: 'due', firstTouch: ago(3), next: { due: leadDay(NOW), who: 'me' }, lastAt: ago(1), lastDir: 'them' }),
    lead({ id: 'wait', firstTouch: ago(3), lastAt: ago(1), lastDir: 'them' }),
    lead({ id: 'quiet', firstTouch: ago(9), lastAt: ago(6), lastDir: 'us' }),
    lead({ id: 'back', kind: 'nurture', stage: 'later', backOn: leadDay(NOW) }),
    lead({ id: 'later', kind: 'nurture', stage: 'later', backOn: leadDay(NOW + 5 * 864e5) }),
    lead({ id: 'fine', firstTouch: ago(1), lastAt: ago(0), lastDir: 'us' }),
    lead({ id: 'won', kind: 'won', stage: 'won' }),
  ];
  const g = todayGroups(leads, { now: NOW });
  assert.deepEqual(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map(l => l.id)])), {
    fresh: ['fresh'],
    due: ['due'],
    waiting: ['wait'],
    quiet: ['quiet'],
    back: ['back'],
  });
  assert.equal(todayLine(g), '1 new to answer, 1 follow-up due, 1 waiting on you, 1 going quiet, 1 to come back to.');
  assert.match(todayLine(todayGroups([], { now: NOW })), /Nothing is waiting/);
  assert.equal(todayLine(todayGroups([], { now: NOW }), 1), '1 call to say how it went.');
  // someone in a seat counts only their own and the unassigned
  const team = [
    lead({ id: 'a', kind: 'new', stage: 'new', setter: 'me' }),
    lead({ id: 'b', kind: 'new', stage: 'new', setter: 'you' }),
    lead({ id: 'c', kind: 'new', stage: 'new', setter: null }),
  ];
  assert.equal(waitingCount(team, { now: NOW, me: 'me' }), 2);
});

test('opening a chat: a link into the other app, and nothing sent by Ember', () => {
  const l = lead({ ig: 'aoife', phone: '087 123 4567', email: 'a@b.ie' });
  const ways = openChat(l, 'Hi Aoife & co');
  assert.deepEqual(
    ways.map(w => w.ch),
    ['ig', 'wa', 'phone', 'sms', 'email'],
  );
  assert.equal(ways[0].href, 'https://ig.me/m/aoife');
  assert.equal(ways[0].copy, true, 'Instagram takes no words, so they are copied');
  assert.equal(ways[1].href, 'https://wa.me/353871234567?text=Hi%20Aoife%20%26%20co');
  assert.equal(ways[2].href, 'tel:+353871234567');
  assert.deepEqual(openChat(lead({})), []);
  for (const w of ways) assert.match(w.href, /^(https:\/\/(ig\.me|wa\.me)\/|tel:|sms:|mailto:)/);
});
test('scripts: blanks are filled, and one with nothing to fill it leaves no gap', () => {
  assert.equal(
    scriptFill('Hi {first}, it is {coach}.', { first: 'Aoife' }, { coach: 'Cillian' }),
    'Hi Aoife, it is Cillian.',
  );
  assert.equal(scriptFill('Hi {first}, thanks.', {}), 'Hi, thanks.');
  assert.equal(scriptFill('For {name}', { first: 'A', last: 'B' }), 'For A B');
  assert.equal(scriptsOf({}).length, SL_SCRIPTS.length);
  assert.equal(scriptsOf({ scripts: [{ id: '1', n: 'Mine', t: 'Hello' }] }).length, 1);
  assert.equal(scriptsOf({ scripts: [] }).length, 0, 'a coach who removed them all has none');
  for (const s of SL_SCRIPTS) {
    assert.ok(!/guarantee|promise you|lose \d|cure/i.test(s.t), 'no script promises a result: ' + s.n);
    assert.ok(!/\{(?!first\}|name\}|coach\})/.test(s.t), 'only known blanks: ' + s.n);
  }
});

test('the timeline says each thing in words', () => {
  const ctx = { stages: SL_STAGES, names: { u2: 'Sam' }, me: 'u1' };
  assert.equal(eventWords({ kind: 'created', body: { how: 'page', src: 'qr' } }, ctx).head, 'Applied from your page');
  assert.equal(
    eventWords({ kind: 'talk', by: 'u1', body: { t: 'Hi', ch: 'ig', dir: 'us' } }, ctx).head,
    'You said, on Instagram',
  );
  assert.equal(
    eventWords({ kind: 'talk', by: 'u2', body: { t: 'Hi', ch: 'phone', dir: 'them' } }, ctx).head,
    'They said, a phone call',
  );
  assert.equal(
    eventWords({ kind: 'talk', by: 'u1', body: { t: 'Hi', ch: 'person', dir: 'us' } }, ctx).head,
    'You said, in person',
  );
  const mv = eventWords({ kind: 'stage', by: 'u2', body: { to: 'lost', why: 'price' } }, ctx);
  assert.deepEqual([mv.head, mv.text], ['Sam moved them to Lost', 'The price']);
  assert.equal(eventWords({ kind: 'stage', by: null, body: { to: 'talk' } }, ctx).head, 'Moved to Talking');
  assert.equal(
    eventWords({ kind: 'owner', by: 'u1', body: { setter: 'u2', closer: null } }, ctx).text,
    'Setter: Sam. Closer: nobody.',
  );
  assert.equal(eventWords({ kind: 'what' }, ctx).head, 'Something changed');
});
test('lists are whole: every source and reason has words', () => {
  for (const x of [...SL_SRC, ...SL_LOST]) assert.ok(x[0] && x[1]);
  for (const k of ['li', 'email', 'partner', 'client', 'page', 'download'])
    assert.ok(srcWords(k), k + ' is a known source');
  const asked = eventWords({ kind: 'enquiry', body: { t: 'Keen to start', heard: 'A friend', by: 'Sean' } }, {});
  assert.equal(asked.head, 'Asked about coaching');
  assert.match(asked.text, /Keen to start\nHeard about you: A friend\nSent by: Sean/);
  assert.match(eventWords({ kind: 'enquiry', body: { again: true, src: 'tt' } }, {}).text, /This time from TikTok/);
  assert.match(
    eventWords({ kind: 'enquiry', body: { answers: [{ q: 'Your goal?', a: 'A first 10k' }] } }, {}).text,
    /Your goal\?: A first 10k/,
  );
  assert.equal(new Set(SL_SRC.map(x => x[0])).size, SL_SRC.length);
  // every source a coach's page can record is one Sales can say
  for (const k of ['social', 'friend', 'gym', 'search', 'other', 'qr', 'story', 'post', 'bio'])
    assert.ok(
      SL_SRC.some(x => x[0] === k),
      k,
    );
});
test('money in words', () => {
  assert.equal(moneyWords(1200), '€1,200');
  assert.equal(moneyWords(99.5, 'GBP'), '£99.50');
  assert.equal(moneyWords(-100), '-€100');
  assert.equal(moneyWords(null), '');
});

test('a coach’s own enquiries are carried over with their old ids', () => {
  const out = carryList([
    {
      id: 'l1',
      n: 'Eoin Ó Briain',
      contact: 'eoin@example.com',
      note: 'Met at the gym',
      stage: 'talk',
      follow: '2026-12-20',
      src: 'gym',
      at: '2026-11-02',
    },
    { id: 'l2', n: 'Fia', contact: '087 123 4567', stage: 'won' },
    { id: 'l3', n: 'Gus', contact: '@gus on insta', stage: 'lost', app: '9a5bce65-1fc9-4373-957d-762810f7072a' },
    { id: '', n: 'Nobody' },
    { id: 'l5', n: ' ' },
  ]);
  assert.equal(out.length, 3);
  assert.deepEqual(
    [out[0].first, out[0].last, out[0].email, out[0].kind, out[0].follow],
    ['Eoin', 'Ó Briain', 'eoin@example.com', 'working', '2026-12-20'],
  );
  assert.deepEqual([out[1].phone, out[1].kind], ['087 123 4567', 'won']);
  assert.deepEqual([out[2].phone, out[2].contact, out[2].kind, out[2].app.length], ['', '@gus on insta', 'lost', 36]);
});

test('a workspace in memory answers as the database does', async () => {
  let clock = NOW;
  const api = salesLocal({ me: 'me', now: () => clock });
  const refused = async (p, code) =>
    assert.equal(
      await p.then(
        () => '',
        e => e.code,
      ),
      code,
    );
  await refused(api.salesLeadSave('me', null, { first: ' ' }), 'no_name');
  await refused(api.salesLeadSave('me', null, { first: 'A', email: 'x' }), 'bad_email');
  const { id } = await api.salesLeadSave('me', null, {
    first: 'Aoife',
    email: 'a@b.ie',
    src: 'ig',
    note: 'Asked about 12 weeks',
    value: '900',
  });
  assert.deepEqual(await api.salesLeadSave('me', null, { first: 'A', email: 'A@b.ie' }), { id, dup: true });
  assert.equal((await api.salesLeads('me')).length, 1);
  await refused(api.salesMove(id, 'lost'), 'no_reason');
  await refused(api.salesMove(id, 'later'), 'no_day');
  await refused(api.salesMove(id, 'nowhere'), 'no_stage');
  clock += 1000;
  await api.salesLog(id, 'talk', { t: 'Hi Aoife', ch: 'ig', dir: 'us' });
  let one = await api.salesLead(id);
  assert.deepEqual([one.lead.kind, one.lead.stage, one.lead.lastDir], ['working', 'talk', 'us']);
  assert.ok(one.lead.firstTouch);
  const task = await api.salesTaskSave(id, null, { what: 'Ring her', due: '2026-12-16' });
  assert.equal((await api.salesLeads('me'))[0].next.what, 'Ring her');
  await api.salesTaskDone(task, true);
  assert.equal((await api.salesLeads('me'))[0].next, null);
  await api.salesMove(id, 'later', { back: '2026-12-30' });
  one = await api.salesLead(id);
  assert.deepEqual(
    [one.lead.kind, one.lead.backOn, one.lead.next.what],
    ['nurture', '2026-12-30', 'Come back to them'],
  );
  await api.salesMove(id, 'won', { value: '1000' });
  one = await api.salesLead(id);
  assert.equal(one.lead.value, 1000);
  assert.ok(one.events.some(e => e.kind === 'sale'));
  const note = await api.salesLog(id, 'note', { t: 'Prefers mornings' });
  await api.salesPin(id, note);
  assert.equal((await api.salesLead(id)).lead.pin, 'Prefers mornings');
  await refused(
    api.salesSettingsSave({ stages: SL_STAGES.map(s => (s.k === 'won' ? { ...s, k: 'sold' } : s)) }),
    'stage_in_use',
  );
  await api.salesSettingsSave({ stages: SL_STAGES_TEAM });
  assert.equal((await api.salesHome())[0].stages.length, 9);
  await api.salesDelete(id);
  assert.equal((await api.salesLeads('me')).length, 0);
  await refused(api.salesLead(id), 'not_found');
});

test('the sample pipeline: every one marked, something in each of Today’s groups, a lead in most stages', async () => {
  const rows = sampleLeads(NOW);
  assert.ok(rows.length >= 8 && rows.every(l => l.sample && String(l.id).startsWith('sample-')));
  for (const l of rows) {
    assert.ok(!l.email || /@example\.com$/.test(l.email), 'an invented address is an example one');
    assert.ok(!l.ig || /\.sample$/.test(l.ig), 'an invented Instagram name says so');
  }
  const api = salesLocal({ me: 'me', leads: rows, now: () => NOW });
  const leads = await api.salesLeads('me');
  const g = todayGroups(leads, { now: NOW, me: 'me' });
  for (const k of ['fresh', 'due', 'waiting', 'quiet', 'back']) assert.ok(g[k].length, k + ' has someone');
  const cols = boardCols(SL_STAGES, leads, { now: NOW });
  assert.ok(
    cols.every(c => c.rows.length),
    'no empty column in the sample',
  );
  assert.ok((await api.salesLead('sample-3')).events.length >= 3);
});

test('the first setter: the two team stages are added in place, and the owner’s own names and stages stay', () => {
  assert.deepEqual(teamStages(SL_STAGES), SL_STAGES_TEAM);
  const own = SL_STAGES.map(s => (s.k === 'talk' ? { ...s, n: 'In the DMs' } : s));
  const got = teamStages(own);
  assert.deepEqual(
    got.map(s => s.n),
    ['New', 'In the DMs', 'Qualified', 'Call booked', 'Showed', 'Offer made', 'Won', 'Lost', 'Not now'],
  );
  assert.equal(stagesWrong(got), '');
  // nothing to add: already a team's stages, or the owner made their own second stage and an offer stage
  assert.equal(teamStages(SL_STAGES_TEAM), null);
  const two = [...SL_STAGES];
  two.splice(2, 0, { k: 'x1', n: 'Warm', kind: 'working' });
  assert.deepEqual(
    teamStages(two).map(s => s.k),
    ['new', 'talk', 'x1', 'booked', 'showed', 'offer', 'won', 'lost', 'later'],
  );
});
