// Keeping a pipeline tidy, the rules on their own: a list read from a file, the same person twice, the list as
// a CSV, saved views, and the stand-in doing what the database does. Run with `npm run test:unit`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  importHead,
  importDay,
  importRead,
  importCheck,
  importRows,
  dupGroups,
  dupWhy,
  leadsCsv,
  viewClean,
  viewsClean,
  viewIs,
  SL_VIEWS_MAX,
} from '../src/app/salestidy.js';
import { salesLocal, eventWords } from '../src/app/sales.js';
import { parseCsv } from '../src/app/importer.js';

test('headings are found by their words, and a row with an address in it is not headings', () => {
  assert.deepEqual(importHead(['First Name', 'Surname', 'E-mail', 'Mobile', 'Instagram', 'Notes', 'Date added']), {
    first: 0,
    last: 1,
    email: 2,
    phone: 3,
    ig: 4,
    note: 5,
    at: 6,
  });
  assert.equal(importHead(['Aoife', 'aoife@example.com']), null);
  assert.equal(importHead(['Colour', 'Size']), null);
});

test('a day is read the Irish way, and a day to come or one that does not exist is no day', () => {
  assert.equal(importDay('2026-11-02', '2026-12-15'), '2026-11-02');
  assert.equal(importDay('02/11/2026', '2026-12-15'), '2026-11-02');
  assert.equal(importDay('2.11.2026 14:30', '2026-12-15'), '2026-11-02');
  assert.equal(importDay('31/02/2026', '2026-12-15'), '');
  assert.equal(importDay('2027-01-01', '2026-12-15'), '');
  assert.equal(importDay('last week'), '');
});

test('a file with headings: each column by its heading, nothing guessed, and what is wrong is said', () => {
  const csv =
    'Name,Email,Phone,Instagram,Notes,Created\r\n' +
    'Aoife Byrne,AOIFE@example.com,087 123 4567,@aoife.lifts,"Wants strength, twice a week",02/11/2026\r\n' +
    ',noname@example.com,,,,\r\n' +
    'Gary,not an email,,,,\r\n' +
    ',,,,,\r\n';
  const r = importRead(parseCsv(csv), { today: '2026-12-15' });
  assert.equal(r.headed, true);
  assert.equal(r.people.length, 3);
  assert.deepEqual(
    { ...r.people[0], issues: undefined },
    {
      first: 'Aoife',
      last: 'Byrne',
      email: 'aoife@example.com',
      phone: '087 123 4567',
      ig: 'aoife.lifts',
      note: 'Wants strength, twice a week',
      at: '2026-11-02',
      country: '',
      handle: '',
      tz: '',
      tags: [],
      row: 2,
      issues: undefined,
      same: '',
      ok: true,
    },
  );
  assert.deepEqual(r.people[1].issues, ['No name']);
  assert.deepEqual(r.people[2].issues, ['The email does not look right']);
});

test('a pasted list with no headings: a name and how to reach them, in any order', () => {
  const r = importRead(parseCsv('Brian Daly, brian@example.com, +353 86 111 2222\n@ciara.runs, Ciara\n'));
  assert.equal(r.headed, false);
  assert.deepEqual(
    r.people.map(p => [p.first, p.last, p.email, p.phone, p.ig]),
    [
      ['Brian', 'Daly', 'brian@example.com', '+353 86 111 2222', ''],
      ['Ciara', '', '', '', 'ciara.runs'],
    ],
  );
});

test('someone already in the pipeline, or twice in the file, is not brought in again', () => {
  const r = importRead(
    parseCsv('Name,Email,Phone\nAoife,aoife@example.com,\nBrian,,086 111 2222\nBrian D,,+353861112222\nCiara,,\n'),
  );
  importCheck(r.people, [{ id: 'x', first: 'Aoife', last: 'B', email: 'AOIFE@example.com' }]);
  assert.match(r.people[0].same, /Already in your pipeline as Aoife B/);
  assert.equal(r.people[1].same, '');
  assert.match(r.people[2].same, /In this list twice \(row 3\)/);
  const rows = importRows(r.people, new Set([2, 3, 4, 5]), { src: 'event', tag: ' Expo ' });
  assert.deepEqual(
    rows.map(x => [x.first, x.src, x.tag]),
    [
      ['Brian', 'event', 'Expo'],
      ['Ciara', 'event', 'Expo'],
    ],
  );
  assert.deepEqual(importRows(r.people, new Set(), {}), []);
});

test('the same person twice is found by how they are reached, never by name, and the oldest comes first', () => {
  const leads = [
    { id: 'a', first: 'Aoife', email: 'a@example.com', at: '2026-12-03' },
    { id: 'b', first: 'Aoife', phone: '087 123 4567', at: '2026-12-01' },
    { id: 'c', first: 'A', email: 'A@example.com', phone: '+353871234567', at: '2026-12-02' },
    { id: 'd', first: 'Aoife', at: '2026-12-01' },
    { id: 'e', first: 'Eoin', ig: '@eoin', at: '2026-12-01' },
  ];
  const g = dupGroups(leads);
  // a pair at a time: a shares an email with c, and is offered once b and c are settled
  assert.deepEqual(
    g.map(p => p.map(l => l.id)),
    [['b', 'c']],
  );
  // two people who each share something with a third are never put in one group
  const chain = dupGroups([
    { id: 'x', first: 'Aoife', email: 'a@example.com', at: '2026-12-01' },
    { id: 'y', first: 'Aoife B', email: 'a@example.com', phone: '0871234567', at: '2026-12-02' },
    { id: 'z', first: 'Maeve', phone: '0871234567', at: '2026-12-03' },
  ]);
  assert.deepEqual(
    chain.map(p => p.map(l => l.id)),
    [['x', 'y']],
  );
  assert.equal(dupWhy(leads[1], leads[2]), 'the same phone number');
  assert.deepEqual(dupGroups([]), []);
});

test('the list as a file: an amount only for someone who may see it, and a cell that would run kept as text', () => {
  const leads = [
    {
      first: '=cmd()',
      last: 'Byrne',
      email: 'a@example.com',
      stage: 'new',
      src: 'ig',
      tags: ['mum', 'runner'],
      at: '2026-12-01T10:00:00Z',
      value: 1200,
      setter: 's1',
    },
  ];
  const plain = leadsCsv(leads, { stages: [{ k: 'new', n: 'New' }] });
  assert.doesNotMatch(plain, /1200|Worth|Setter/);
  assert.match(plain.split('\r\n')[1], /^'=cmd\(\),Byrne,a@example\.com,,,,,,New,Instagram,,mum; runner,2026-12-01/);
  const full = leadsCsv(leads, { money: true, team: true, names: { s1: 'Sam' } });
  assert.match(full.split('\r\n')[0], /Setter,Closer,Worth,Worth is$/);
  assert.match(full.split('\r\n')[1], /Sam,,1200,Expected$/);
});

test('a saved view holds choices and a name, never people, and knows when it is the one on the screen', () => {
  const v = viewClean({ n: '  Instagram, quiet ', f: { src: 'ig', quiet: 1, leads: ['x'], who: '' }, q: '' });
  assert.deepEqual({ n: v.n, f: v.f, q: v.q }, { n: 'Instagram, quiet', f: { src: 'ig', quiet: true }, q: '' });
  assert.equal(viewClean({ n: 'Empty', f: {} }), null);
  assert.equal(viewClean({ n: '', f: { src: 'ig' } }), null);
  assert.equal(viewIs(v, { src: 'ig', quiet: true }, ''), true);
  assert.equal(viewIs(v, { src: 'ig' }, ''), false);
  assert.equal(viewIs(v, {}, ''), false);
  const many = Array.from({ length: 20 }, (x, i) => ({ n: 'View ' + i, f: { tag: 't' + i } }));
  assert.equal(viewsClean([...many, many[0], 'x']).length, SL_VIEWS_MAX);
});

test('the stand-in brings people in, joins two and changes several as the database does', async () => {
  const api = salesLocal({
    me: 'me',
    leads: [{ id: 'a', first: 'Aoife', email: 'aoife@example.com', tags: ['runner'] }],
  });
  const r = await api.salesImport('me', [
    {
      first: 'Fiona',
      email: 'fiona@example.com',
      src: 'event',
      tag: 'expo',
      note: 'Met at the expo',
      at: '2026-11-02',
    },
    { first: '' },
    { first: 'Aoife again', email: 'AOIFE@example.com' },
    { first: 'Fiona D', email: 'fiona@example.com' },
  ]);
  assert.deepEqual(r, { added: 1, same: [2, 3], bad: [1] });
  let leads = await api.salesLeads('me');
  const f = leads.find(l => l.first === 'Fiona');
  assert.equal(f.imported, true);
  assert.equal(f.at.slice(0, 10), '2026-11-02');
  const c = (
    await api.salesLeadSave('me', null, { first: 'Aoife', last: 'Byrne', phone: '085 111 2222', tags: ['mum'] })
  ).id;
  await api.salesTaskSave(c, null, { what: 'Ring her', due: '2026-12-20' });
  await assert.rejects(api.salesMerge('a', 'a'), { code: 'not_found' });
  await api.salesMerge('a', c);
  leads = await api.salesLeads('me');
  const a = leads.find(l => l.id === 'a');
  assert.equal(
    leads.some(l => l.id === c),
    false,
  );
  assert.deepEqual([a.last, a.phone, a.tags], ['Byrne', '085 111 2222', ['runner', 'mum']]);
  const one = await api.salesLead('a');
  assert.equal(one.tasks.length, 1);
  const merged = one.events.find(e => e.kind === 'merged');
  assert.match(eventWords(merged, { me: 'me' }).text, /Aoife Byrne/);
  assert.equal(await api.salesBulk('me', ['a', f.id, 'nobody'], { do: 'tag', tag: 'january' }), 2);
  assert.equal(await api.salesBulk('me', ['a'], { do: 'tag', tag: 'january' }), 0);
  const lost = (await api.salesHome())[0].stages.find(s => s.kind === 'lost').k;
  assert.equal(await api.salesBulk('me', ['a', f.id], { do: 'stage', to: lost }), 0, 'lost needs a reason');
  assert.equal(await api.salesBulk('me', ['a', f.id], { do: 'stage', to: lost, why: 'price' }), 2);
  // someone who said yes is never moved with a group
  const wonK = (await api.salesHome())[0].stages.find(s => s.kind === 'won').k,
    talk = (await api.salesHome())[0].stages.find(s => s.kind === 'working').k;
  await api.salesMove('a', talk, {});
  await api.salesMove('a', wonK, { value: 100 });
  assert.equal(await api.salesBulk('me', ['a'], { do: 'stage', to: lost, why: 'price' }), 0);
  assert.equal((await api.salesLeads('me')).find(l => l.id === 'a').kind, 'won');
  assert.equal(await api.salesBulk('me', [f.id], { do: 'delete' }), 1);
  assert.equal((await api.salesLeads('me')).length, 1);
  await assert.rejects(api.salesBulk('me', ['a'], { do: 'burn' }), { code: 'bad_do' });
  const seat = salesLocal({ me: 'me', role: 'setter', leads: [{ id: 'a', first: 'A' }] });
  await assert.rejects(seat.salesImport('me', [{ first: 'X' }]), { code: 'not_allowed' });
  await assert.rejects(seat.salesBulk('me', ['a'], { do: 'delete' }), { code: 'not_allowed' });
  await assert.rejects(seat.salesMerge('a', 'b'), { code: 'not_found' });
});

test('a file brings in a second account, a country and a time zone, and the export carries them', () => {
  const r = importRead(
    parseCsv(
      'First name,Email,TikTok,Country,Time zone\nNiamh,niamh@example.com,@niamh.tt,Spain,Europe/Madrid\nOwen,owen@example.com,,,Mars/Olympus\n',
    ),
  );
  assert.deepEqual(
    r.people.map(p => [p.handle, p.country, p.tz]),
    [
      ['@niamh.tt', 'Spain', 'Europe/Madrid'],
      ['', '', ''],
    ],
  );
  const out = leadsCsv([
    {
      first: 'Niamh',
      handle: '@niamh.tt',
      country: 'Spain',
      tz: 'Europe/Madrid',
      stage: 'new',
      at: '2026-12-01T10:00:00Z',
    },
  ]);
  assert.match(out.split('\r\n')[0], /Instagram,Other account,Country,Time zone,Stage/);
  assert.match(out.split('\r\n')[1], /^Niamh,,,,,'@niamh\.tt,Spain,Europe\/Madrid,/);
});
