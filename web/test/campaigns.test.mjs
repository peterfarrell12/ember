// Email campaigns: the rules a coach's Contacts and Campaigns screens go by (campaigns.js) and the one file
// that lays a campaign out for the screen and for the `mail` function alike (_shared/campaign.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CAMP_STARTERS,
  CAMP_FIELDS,
  IMPORT_SAY,
  IMPORT_V,
  NO_TRACK,
  audClean,
  audCount,
  campBlocks,
  campFieldsFor,
  campFill,
  campHtml,
  campLine,
  campaignChecks,
  campaignDraftCheck,
  goodHour,
  nextGoodTime,
  peopleFilter,
  readContacts,
  sayClean,
  sendWhy,
  standing,
  tagClean,
} from '../src/app/campaigns.js';

const fields = first =>
  campFieldsFor({ coach: 'Dara Coach', slug: 'dara', book: '', fallback: 'there' }, first, 'https://embertrain.com');

test('where someone stands is said in words, and an unsubscribe or a dead address reads as a stop', () => {
  assert.deepEqual(standing({ st: 'ok' }), { w: 'Can be emailed', tone: 'good' });
  assert.equal(standing({ st: 'wait' }).w, 'Waiting to confirm');
  assert.equal(standing({ st: 'withdrawn' }).tone, 'stop');
  assert.equal(standing({ st: 'suppressed', why: 'complaint' }).w, 'Marked an email as spam');
  assert.equal(standing({}).w, 'No consent recorded');
});

test('a list is read by its headings: addresses lowered, the same one kept once, the unsubscribed marked', () => {
  const r = readContacts([
    ['Email Address', 'First Name', 'Last Name', 'Tags', 'Status'],
    ['Aoife@Example.ie', 'Aoife', 'Byrne', 'gym; Spring', 'subscribed'],
    ['aoife@example.ie', 'Aoife', 'B', '', 'subscribed'],
    ['cian@example.ie', 'Cian', '', '', 'Unsubscribed'],
    ['dead@example.ie', '', '', '', 'bounced'],
    ['not an address', 'X', '', '', ''],
  ]);
  assert.equal(r.rows.length, 3);
  assert.equal(r.rows[0].email, 'aoife@example.ie');
  assert.deepEqual(r.rows[0].tags, ['gym', 'spring']);
  assert.equal(r.twice, 1);
  assert.equal(r.bad, 1);
  assert.equal(r.marked, 2);
  assert.ok(r.rows[1].unsub && r.rows[2].bounced);
  // with no headings, a line a person
  const p = readContacts([['Aoife Byrne', 'aoife@example.ie'], ['cian@example.ie']]);
  assert.deepEqual(
    p.rows.map(x => [x.first, x.email]),
    [
      ['Aoife', 'aoife@example.ie'],
      ['', 'cian@example.ie'],
    ],
  );
});

test('the coach’s statement needs how, when and the tick, and carries the version of its words', () => {
  assert.ok(sayClean({ how: '', when: 'x', yes: true }).why);
  assert.ok(sayClean({ how: 'site', when: '', yes: true }).why);
  assert.ok(sayClean({ how: 'site', when: '2025', yes: false }).why);
  const ok = sayClean({ how: 'site', when: ' 2025 to 2026 ', note: '', yes: true });
  assert.equal(ok.why, undefined);
  assert.equal(ok.say.v, IMPORT_V);
  assert.equal(ok.say.when, '2025 to 2026');
  assert.match(IMPORT_SAY, /each of these people/);
  assert.equal(tagClean('  Spring   Workshop '), 'spring workshop');
});

test('contacts are found by name, address and tag, and by where they stand', () => {
  const all = [
    { first: 'Aoife', last: 'Byrne', email: 'a@x.ie', tags: ['gym'], st: 'ok', kind: 'lead' },
    { first: 'Cian', last: 'Daly', email: 'c@x.ie', tags: [], st: 'withdrawn', kind: 'own' },
    { first: 'Sean', last: 'M', tags: [], st: 'suppressed', kind: 'client' },
  ];
  assert.equal(peopleFilter(all, { q: 'gym' }).length, 1);
  assert.equal(peopleFilter(all, { q: 'c@x' }).length, 1);
  assert.equal(peopleFilter(all, { st: 'stop' }).length, 2);
  assert.equal(peopleFilter(all, { kind: 'client' }).length, 1);
});

test('a group is cleaned to the fixed choices, and its count says who is left out and why', () => {
  assert.deepEqual(audClean({ who: 'robots', stages: 'x', days: 9 }), {
    who: '',
    stages: [],
    src: [],
    tags: [],
    days: 0,
  });
  const n = audCount({ n: 4, by: { ok: 4, none: 2, wait: 1, withdrawn: 1 }, left: 3, cap: 200 });
  assert.equal(n.n, 4);
  assert.deepEqual(
    n.out.map(o => o.n),
    [2, 1, 1],
  );
  assert.match(n.wait, /3/, 'more people than today’s limit has room for is said');
  assert.equal(audCount({ n: 2, by: { ok: 2 }, left: 200 }).wait, '');
});

test('what a coach types is text: tags are shown, never run, and a field is filled or falls back', () => {
  const html = campHtml(campBlocks([{ t: 'p', x: 'Hi {first_name}, <script>x</script>' }]), fields(''), '');
  assert.match(html, /Hi there, &lt;script&gt;/);
  assert.equal(campFill('{first_name} from {coach_name}', fields('Aoife')), 'Aoife from Dara Coach');
  assert.equal(campFill('{nonsense}', fields('Aoife')), '{nonsense}');
  assert.deepEqual(CAMP_FIELDS, ['first_name', 'coach_name', 'page_link', 'booking_link']);
  // a button goes to http(s) or one of the two links, never anything else
  const b = campBlocks([
    { t: 'btn', x: 'Go', u: 'javascript:alert(1)' },
    { t: 'btn', x: 'Go', u: '{page_link}' },
    { t: 'nope', x: 'x' },
  ]);
  assert.doesNotMatch(campHtml(b, fields('A'), ''), /javascript:/);
  assert.match(campHtml(b, fields('A'), ''), /href="https:\/\/embertrain\.com\/dara"/);
  assert.ok(b.every(x => x.t !== 'nope'));
});

test('the checks stop an empty email, a leftover prompt and a link with nothing behind it', () => {
  const have = { slug: 'dara', book: '' };
  const keys = c =>
    campaignChecks(c, have)
      .filter(x => x.level === 'stop')
      .map(x => x.k);
  assert.ok(keys({ subject: '', blocks: [] }).length >= 1);
  assert.ok(keys({ subject: 'Hi', blocks: [{ t: 'p', x: '[Write your news here]' }] }).includes('todo'));
  assert.ok(
    keys({ subject: 'Hi', blocks: [{ t: 'btn', x: 'Book', u: '{booking_link}' }] }).length >= 1,
    'no booking link set',
  );
  assert.deepEqual(keys({ subject: 'Hi', blocks: [{ t: 'p', x: 'Three places from January.' }] }), []);
  const warn = campaignChecks({ subject: 'Hi', blocks: [{ t: 'p', x: 'You are guaranteed to lose 5 kg.' }] }, have);
  assert.ok(
    warn.some(x => x.level !== 'note'),
    'a promise of a result is pointed out',
  );
});

test('every starter is a shape with prompts, so none can be sent as it comes', () => {
  assert.equal(CAMP_STARTERS.length, 4);
  for (const s of CAMP_STARTERS) {
    const stops = campaignChecks(
      { subject: s.subject, preview: s.preview, blocks: s.blocks },
      { slug: 'dara', book: 'x' },
    );
    assert.ok(
      stops.some(x => x.k === 'todo'),
      s.id,
    );
    assert.doesNotMatch(JSON.stringify(s), /guarantee|lose \d|%/i, s.id + ' promises nothing');
  }
});

test('a draft from Ember AI: a claim is dropped and said, a button goes only to the two links, no picture', () => {
  const got = campaignDraftCheck({
    subject: 'Places',
    blocks: [
      { t: 'p', x: 'Three places open. You are guaranteed to lose 5 kg.' },
      { t: 'btn', x: 'Go', u: 'https://elsewhere.example' },
      { t: 'btn', x: 'Book', u: '{booking_link}' },
      { t: 'img', p: 'x/y.jpg' },
    ],
  });
  assert.equal(got.dropped.length, 1);
  assert.doesNotMatch(JSON.stringify(got.blocks), /guaranteed|elsewhere|img/);
  assert.equal(campaignDraftCheck({ subject: 'x', blocks: [] }), null);
  assert.equal(campaignDraftCheck('nonsense'), null);
});

test('a time to send: eight to eight is suggested, and a campaign’s line says where it stands', () => {
  assert.ok(goodHour(new Date(2026, 11, 15, 10, 0)));
  assert.ok(!goodHour(new Date(2026, 11, 15, 22, 0)));
  const next = nextGoodTime(new Date(2026, 11, 15, 22, 30));
  assert.equal(next.getDate(), 16);
  assert.ok(goodHour(next));
  assert.equal(campLine({ state: 'draft' }).w, 'Draft');
  assert.match(
    campLine({ state: 'sent', sent_at: '2026-12-10T10:00:00Z', n: { gone: 3, delivered: 2, bounced: 1 } }).line,
    /3 people · 2 delivered · 1 bounced/,
  );
  assert.equal(campLine({ state: 'scheduled', send_at: '2026-12-20T10:00:00Z' }).w, 'Scheduled');
  for (const k of ['empty', 'no_test', 'nobody', 'marketing_off', 'no_sender', 'paused', 'locked', 'too_far', ''])
    assert.ok(sendWhy(k).length > 10, k);
});

test('nothing here counts an open or a click, and the screens never ask for a client’s address', () => {
  assert.match(NO_TRACK, /does not count opens or clicks/);
  const src =
    fs.readFileSync(new URL('../src/app/08vn-campaigns.js', import.meta.url), 'utf8') +
    fs.readFileSync(new URL('../../supabase/functions/_shared/campaign.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /pixel|open_rate|click_rate|utm_|track(ing)?[_-]?(id|url)/i);
  assert.doesNotMatch(src, /from\(['"]coach_links|from\(['"]email_/);
});

test('the same address twice: having unsubscribed or bounced stands, whichever row comes first', () => {
  const read = (...st) => readContacts([['Email', 'Status'], ...st.map(x => ['eve@m.ie', x])]);
  for (const st of [
    ['subscribed', 'unsubscribed'],
    ['unsubscribed', 'subscribed'],
    ['pending', 'unsubscribed'],
    ['unsubscribed', 'pending'],
  ]) {
    const r = read(...st);
    assert.equal(r.rows.length, 1);
    assert.equal(r.rows[0].unsub, true, st.join());
    assert.deepEqual([r.marked, r.unsure, r.twice], [1, 0, 1]);
  }
  assert.equal(read('subscribed', 'cleaned').rows[0].bounced, true);
  const joined = read('pending', 'subscribed');
  assert.deepEqual([joined.rows.length, joined.unsure, !!joined.rows[0].unsub], [1, 0, false]);
  assert.deepEqual([read('pending', 'pending').rows.length, read('pending', 'pending').unsure], [0, 1]);
});
