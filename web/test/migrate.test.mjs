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

/* ---------- thread 6: phone, status and notes, what is left out, the queue, the tracker ---------- */
import {
  statusKind,
  columnsLeft,
  NOTE_MAX,
  QUEUE_MAX,
  queueCounts,
  queueNext,
  queueStops,
  moveClean,
  moveStages,
  moveNext,
  moveLine,
} from '../src/app/migrate.js';

test('phone, status and notes come in as written; a column Ember does not bring in is named', () => {
  const r = readClients(
    parseCsv(
      'First Name,Last Name,Email,Mobile,Account Status,Notes,Tags,Last Signed In\n' +
        'Aoife,Brennan,aoife@example.com,+353 87 123 4567,Active,Prefers mornings,"fat loss, online",2026-12-01\n' +
        'Conor,Walsh,conor@example.com,call the gym,Pending,,,\n' +
        'Niamh,Ryan,niamh@example.com,,Paused,Back in January,,\n' +
        'Sean,Burke,sean@example.com,,Not active,,,\n',
    ),
  );
  const [a, c, n, s] = r.clients;
  assert.equal(a.phone, '+353 87 123 4567');
  assert.equal(a.notes, 'Prefers mornings');
  assert.equal(a.sk, 'active');
  assert.equal(a.old, false);
  // a phone that is not a number is left out, and said
  assert.equal(c.phone, '');
  assert.ok(
    c.issues.some(x => /phone/i.test(x)),
    c.issues.join(' | '),
  );
  assert.equal(c.sk, 'pending');
  assert.equal(c.old, false);
  // paused and no longer active are not ticked by themselves
  assert.equal(n.sk, 'paused');
  assert.equal(n.old, true);
  assert.equal(s.sk, 'old');
  assert.equal(s.old, true);
  assert.deepEqual(
    r.left.map(x => [x.h, x.n]),
    [
      ['Tags', 1],
      ['Last Signed In', 1],
    ],
  );
});

test('a note longer than the limit is cut to it, never dropped', () => {
  const r = readClients(parseCsv('Name,Email,Notes\nAoife Brennan,a@example.com,' + 'x'.repeat(NOTE_MAX + 50) + '\n'));
  assert.equal(r.clients[0].notes.length, NOTE_MAX);
});

test('a status is read by what it says, and one Ember does not know is left alone', () => {
  assert.equal(statusKind('Active'), 'active');
  assert.equal(statusKind('Deactivated'), 'old');
  assert.equal(statusKind('inactive'), 'old');
  assert.equal(statusKind('Not active'), 'old');
  assert.equal(statusKind('On hold'), 'paused');
  assert.equal(statusKind('Invite pending'), 'pending');
  assert.equal(statusKind(''), '');
  assert.equal(statusKind('Gold tier'), '');
});

test('columns left out: only those with something in them, by their own heading', () => {
  const rows = [
    ['Name', 'Email', 'Goal', '', 'Empty'],
    ['A', 'a@x.ie', 'Fat loss', 'stray', ''],
    ['B', 'b@x.ie', '', '', ''],
  ];
  const left = columnsLeft(rows, { name: 0, email: 1 }, 0);
  assert.deepEqual(
    left.map(x => x.n),
    [1, 1],
  );
  assert.equal(left[0].h, 'Goal');
});

test('the queue: counts by state, one read at a time, and what stops it', () => {
  const q = [{ st: 'saved' }, { st: 'check' }, { st: 'wait' }, { st: 'wait' }, { st: 'fail' }, { st: 'skip' }];
  const c = queueCounts(q);
  assert.deepEqual([c.saved, c.check, c.wait, c.fail, c.skip, c.open], [1, 1, 2, 1, 1, 3]);
  assert.equal(queueNext(q), q[2]);
  q[2].st = 'read';
  assert.equal(queueNext(q), null, 'never a second while one is being read');
  q[2].st = 'check';
  assert.equal(queueNext(q), q[3]);
  assert.equal(queueNext([]), null);
  assert.ok(QUEUE_MAX >= 12);
  assert.equal(queueStops('daily_limit'), true);
  assert.equal(queueStops('personal_limit'), true);
  assert.equal(queueStops('failed'), false);
  assert.equal(queueStops(undefined), false);
});

const MOVE = {
  from: 'trainerize',
  started: '2026-12-15T10:00:00Z',
  updated: '2026-12-15T11:00:00Z',
  clients: 0,
  progs: 0,
  plans: 0,
  targets: 0,
  kit: false,
  exports: false,
  done: false,
  invited: 0,
  accepted: 0,
};

test('the tracker: a row is cleaned, and anything that is not a row is nothing', () => {
  assert.equal(moveClean(null), null);
  assert.equal(moveClean({ from: 'Not An App!' }), null);
  const m = moveClean({ ...MOVE, clients: '12', invited: 3, accepted: 9, name: 'Aoife Brennan', email: 'x@y.ie' });
  assert.equal(m.clients, 12);
  assert.equal(m.accepted, 3, 'never more accepted than invited');
  // nothing but stages and counts is kept for a coach; an email only on an admin's row, which names the coach
  assert.equal('name' in m, false);
  assert.equal('email' in m, false);
  const a = moveClean({ ...MOVE, coach: 'c1', email: 'coach@example.com', note: 'Call Friday' });
  assert.deepEqual([a.coach, a.email, a.note], ['c1', 'coach@example.com', 'Call Friday']);
});

test('the tracker: nine stages in order, each done only when the thing came in', () => {
  const fresh = moveStages(MOVE);
  assert.deepEqual(
    fresh.map(s => s.id),
    ['exports', 'clients', 'progs', 'plans', 'targets', 'kit', 'invited', 'accepted', 'done'],
  );
  assert.equal(fresh.filter(s => s.done).length, 0);
  assert.equal(moveNext(MOVE), 'clients');

  const mid = { ...MOVE, clients: 14, progs: 3, invited: 10, accepted: 4 };
  const st = Object.fromEntries(moveStages(mid).map(s => [s.id, s]));
  assert.equal(st.exports.done, true);
  assert.equal(st.clients.line, '14 clients');
  assert.equal(st.progs.line, '3 programmes');
  assert.equal(st.plans.done, false);
  assert.equal(st.invited.done, true);
  assert.equal(st.accepted.done, false);
  assert.equal(st.accepted.line, '4 of 10');
  assert.equal(st.done.done, false);
  assert.equal(moveNext(mid), 'kit');
  assert.equal(moveNext({ ...mid, kit: true }), 'accepted');
  assert.equal(moveNext({ ...mid, kit: true, accepted: 10 }), '');
  assert.equal(moveNext({ ...MOVE, clients: 2 }), 'progs');
  assert.equal(moveNext({ ...mid, done: true }), '');
  assert.match(moveLine(mid), /^4 of 9 stages · 14 clients · 3 programmes · 4 of 10 accepted$/);
  // Ember holding the files is a stage by itself
  assert.equal(moveStages({ ...MOVE, exports: true })[0].done, true);
  // one of anything reads in the singular
  assert.equal(moveStages({ ...MOVE, clients: 1 })[1].line, '1 client');
});
