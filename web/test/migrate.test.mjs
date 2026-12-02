// Reading a coach's client list exported from another coaching app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/app/importer.js';
import { readClients, headingsOf, alreadyHave, PLATFORMS, platformOf, pastedRows } from '../src/app/migrate.js';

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
