// Reading a coach's client list exported from another coaching app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/app/importer.js';
import {
  readClients,
  headingsOf,
  alreadyHave,
  PLATFORMS,
  platformOf,
  pastedRows,
  cleanProgramme,
  checkTargets,
  readTargets,
} from '../src/app/migrate.js';

test('a Trainerize-style export: first and last name, email, phone, trainer', () => {
  const r = readClients(
    parseCsv(
      'First Name,Last Name,Email,Phone,Trainer Name\nAoife,Brennan,Aoife@Example.com,087 123 4567,Cillian\nConor,Walsh,,,Cillian\n',
    ),
  );
  assert.equal(r.headed, true);
  assert.equal(r.clients.length, 2);
  assert.deepEqual(
    r.clients.map(c => [c.name, c.email, c.phone]),
    [
      ['Aoife Brennan', 'aoife@example.com', '087 123 4567'],
      ['Conor Walsh', '', ''],
    ],
  );
  assert.equal(r.clients[0].issues.length, 0);
  assert.match(r.clients[1].issues[0], /No email/);
});

test('one name column, headings in any case, semicolons, a title row above the headings', () => {
  const r = readClients(
    parseCsv('My clients;;\nClient name;E-mail;Status\nNiamh Ryan;niamh@x.ie;Active\nSeán Óg;sean@x.ie;Deactivated\n'),
  );
  assert.deepEqual(
    r.clients.map(c => [c.name, c.email, c.old]),
    [
      ['Niamh Ryan', 'niamh@x.ie', false],
      ['Seán Óg', 'sean@x.ie', true],
    ],
  );
});

test('no headings: a pasted list of names with emails in either order', () => {
  const r = readClients(pastedRows('Aoife Brennan, aoife@example.com\nconor@example.com\tConor Walsh\nMáire\n'));
  assert.equal(r.headed, false);
  assert.deepEqual(
    r.clients.map(c => [c.name, c.email]),
    [
      ['Aoife Brennan', 'aoife@example.com'],
      ['Conor Walsh', 'conor@example.com'],
      ['Máire', ''],
    ],
  );
});

test('never guesses: a bad email is dropped and said so, a missing name uses the email, repeats are skipped', () => {
  const r = readClients(parseCsv('Name,Email\nJo,jo@@x\n,pat@x.ie\nPat Two,pat@x.ie\n,\n'));
  assert.equal(r.clients.length, 2);
  assert.equal(r.clients[0].email, '');
  assert.match(r.clients[0].issues[0], /does not look right/);
  assert.equal(r.clients[1].name, 'pat');
  assert.match(r.clients[1].issues.join(' '), /No name/);
  assert.equal(r.skipped, 1);
});

test('a row of addresses is not taken for headings', () => {
  assert.equal(headingsOf(['Name', 'a@b.ie']), null);
  assert.deepEqual(headingsOf(['Surname', 'Forename', 'Mobile']), { last: 0, first: 1, phone: 2 });
});

test('already a client: the same email is the same person; the same name is only said', () => {
  const r = readClients(parseCsv('Name,Email\nAoife,AOIFE@x.ie\nConor,\nNew,new@x.ie\n'));
  const m = alreadyHave(r.clients, { emails: ['aoife@x.ie'], names: ['conor'] });
  assert.deepEqual(
    m.map(c => [c.have, c.same]),
    [
      [true, false],
      [false, true],
      [false, false],
    ],
  );
});

test('every platform has steps and a note', () => {
  for (const p of PLATFORMS) {
    assert.ok(p.steps.length >= 2, p.id);
    assert.ok(p.note, p.id);
  }
  assert.equal(platformOf('trainerize')?.n, 'Trainerize');
  assert.equal(platformOf('nope'), null);
});

test('a programme read by Ember AI: nothing filled in, doubts counted, unknown ids kept as names', () => {
  const ids = new Set(['squat', 'rdl']);
  const p = cleanProgramme(
    {
      name: 'Hypertrophy block A',
      weeks: 6,
      days: [
        {
          name: 'Lower',
          items: [
            { ex: 'squat', name: 'Back squat', sets: 4, reps: '6-8', rest: 150, note: '3-1-1 tempo', doubt: '' },
            { ex: 'made-up', name: 'Hack squat', group: 'legs', sets: null, reps: '10-12', rest: null, doubt: '' },
            { ex: '', name: 'Reverse hyper', group: 'glutes', sets: 3, reps: '', rest: 60, doubt: 'Reps cut off.' },
          ],
        },
        { name: 'Empty', items: [] },
      ],
      missed: ['Warm-up: 5 minutes on the bike'],
    },
    ids,
  );
  assert.ok(p);
  assert.equal(p.n, 'Hypertrophy block A');
  assert.equal(p.weeks, 6);
  assert.equal(p.days.length, 1);
  const [a, b, c] = p.days[0].items;
  assert.deepEqual([a.ex, a.sets, a.reps, a.rest, a.note, a.doubt], ['squat', 4, '6-8', 150, '3-1-1 tempo', '']);
  assert.deepEqual([b.ex, b.name, b.sets, b.doubt], ['', 'Hack squat', null, 'Sets not given.']);
  assert.deepEqual([c.g, c.doubt], ['glutes', 'Reps cut off. Reps not given.']);
  assert.equal(p.doubts, 2);
  assert.deepEqual(p.missed, ['Warm-up: 5 minutes on the bike']);
  assert.equal(cleanProgramme({ days: [] }, ids), null);
  assert.equal(cleanProgramme(null, ids), null);
});

test('targets are checked, never changed: the sums, kilojoules, and grams that cannot be grams', () => {
  // 180 x 4 + 200 x 4 + 70 x 9 = 2,150
  assert.deepEqual(checkTargets({ k: 2150, p: 180, c: 200, f: 70 }), {
    made: 2150,
    off: null,
    kj: null,
    ok: true,
    says: [],
  });
  const off = checkTargets({ k: 2400, p: 180, c: 200, f: 70 });
  assert.equal(off.ok, false);
  assert.equal(off.off, -250);
  assert.match(off.says[0], /make 2,150 kcal, not 2,400/);
  // within 5% is a match
  assert.equal(checkTargets({ k: 2200, p: 180, c: 200, f: 70 }).ok, true);
  const kj = checkTargets({ k: 9000, p: 150 });
  assert.equal(kj.kj, 2150);
  assert.match(kj.says[0], /kilojoules/);
  assert.match(checkTargets({ k: 2000, p: 1500 }).says[0], /check it is grams/);
  assert.equal(checkTargets({ k: null, p: 150, c: null, f: null }).ok, false);
});

test('targets from a spreadsheet, by email or name', () => {
  const r = readTargets(
    parseCsv(
      'Client Name,Email,Calories,Protein (g),Carbs,Fat\nAoife Brennan,aoife@x.ie,"2,150",180,200,70\nConor Walsh,,2400,160,,\n',
    ),
  );
  assert.deepEqual(r, [
    { name: 'Aoife Brennan', email: 'aoife@x.ie', t: { k: 2150, kT: null, p: 180, c: 200, f: 70 } },
    { name: 'Conor Walsh', email: '', t: { k: 2400, kT: null, p: 160, c: null, f: null } },
  ]);
  assert.equal(readTargets(parseCsv('Name,Email\nA,a@x.ie\n')), null);
});
