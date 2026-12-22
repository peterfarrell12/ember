// Connections (src/app/connect.js): every tool says how it comes in and where its steps were read, how a connection
// stands is told from what arrived, and people read from a tool go through the same checks a file does.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/app/connect.js';
import { importRead, importCheck, importRows, importParts } from '../src/app/salestidy.js';
import { readContacts } from '../src/app/campaigns.js';

test('every tool has a way in, and each way names the page its steps came from', () => {
  const groups = C.CONN_GROUPS.map(g => g[0]);
  for (const t of C.CONN_TOOLS) {
    assert.ok(groups.includes(t.g), t.k);
    assert.ok(t.live || t.key || t.file, t.k);
    assert.ok(!(t.key || t.file) || t.to, t.k + ' says where people go');
    for (const w of [t.live, t.key, t.file].filter(Boolean)) {
      assert.match(w.from, /^https:\/\//, t.k);
      assert.ok(w.steps.length, t.k);
    }
  }
  assert.equal(new Set(C.CONN_TOOLS.map(t => t.k)).size, C.CONN_TOOLS.length);
  const words = JSON.stringify([C.CONN_TOOLS, C.CONN_WORDS, C.CONN_SOON]);
  assert.ok(!/[—!→]/.test(words));
});

test('nothing reads as working before something has arrived', () => {
  const w = () => '22 Dec';
  assert.equal(C.connState(null, w).k, 'off');
  assert.equal(C.connState({ n: 0 }, w).k, 'wait');
  assert.equal(C.connState({ n: 0, tested_at: 'x' }, w).k, 'test');
  assert.equal(C.connState({ n: 3, last_at: 'x' }, w).line, '3 brought in, last heard from 22 Dec');
  assert.match(C.connState({ n: 3, last_at: 'x', err: 'no_contact' }, w).line, /no email, phone number or Instagram/);
  assert.equal(C.connWorst([{ last_at: 'x' }, { err: 'unread', id: 2 }]).id, 2);
});

test('leads read from a tool keep their details, and a long list goes in parts', () => {
  const people = Array.from({ length: 1203 }, (_, i) => ({
    first: 'Aoife',
    last: 'B' + i,
    email: `a${i}@example.com`,
    phone: '',
    ig: '',
    note: 'Wants to run a 10k',
    at: '2026-11-02',
    country: 'IE',
    tz: 'Europe/Dublin',
    tags: ['Runner', 'Expo'],
  }));
  const r = importRead(C.salesRows(people), { today: '2026-12-22' });
  importCheck(r.people, []);
  const rows = importRows(r.people, new Set(r.people.map(p => p.row)));
  assert.equal(rows.length, 1203);
  assert.deepEqual(rows[0].tags, ['Runner', 'Expo']);
  assert.equal(rows[0].at, '2026-11-02');
  assert.equal(rows[0].tz, 'Europe/Dublin');
  assert.deepEqual(
    importParts(rows).map(p => p.length),
    [500, 500, 203],
  );
  assert.deepEqual(importParts([]), []);
});

test('a name in one piece is still split, and Kajabi’s phone heading is read', () => {
  assert.equal(importRead(C.salesRows([{ name: 'Cian Daly', email: 'c@example.com' }])).people[0].last, 'Daly');
  assert.equal(
    importRead([
      ['Name', 'Email', 'Phone Number (phone_number)'],
      ['Cian Daly', 'c@example.com', '0871234567'],
    ]).people[0].phone,
    '0871234567',
  );
});

test('an email list keeps who may never be emailed, and leaves out who never confirmed', () => {
  const p = (email, status) => ({ email, status, first: 'A', tags: ['news'] });
  const r = readContacts(
    C.mailRows([
      p('a@example.com', ''),
      p('b@example.com', 'unsubscribed'),
      p('c@example.com', 'bounced'),
      p('d@example.com', 'unconfirmed'),
    ]),
  );
  assert.deepEqual(
    r.rows.map(x => [x.email, !!x.unsub, !!x.bounced]),
    [
      ['a@example.com', false, false],
      ['b@example.com', true, false],
      ['c@example.com', false, true],
    ],
  );
  assert.equal(r.unsure, 1);
  assert.deepEqual(r.rows[0].tags, ['news']);
});

test('the script carries the address, and what to send is real JSON', () => {
  const s = C.formScript('https://x.example/connect/in/abc');
  assert.match(s, /fetch\('https:\/\/x\.example\/connect\/in\/abc'/);
  assert.doesNotThrow(() => new Function(s));
  assert.ok(JSON.parse(C.CHAT_BODY).ig_username && JSON.parse(C.ANY_BODY).email.endsWith('@example.com'));
});
