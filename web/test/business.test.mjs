// The Business page's rules (business.js): the enquiries board, a page link's marks, where people came from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enquiryBoard, pageHash, srcOk, packLow, appsSince } from '../src/app/business.js';
import { leadSources } from '../src/app/coachstart.js';

const T = '2026-12-10';
const names = col => col.map(c => c.n);

test('each person shows once, in the column where they stand', () => {
  const b = enquiryBoard({
    today: T,
    leads: [
      { id: 'l1', n: 'Aoife', stage: 'new', at: '2026-12-01' },
      { id: 'l2', n: 'Brian', stage: 'talk', follow: '2026-12-12', at: '2026-12-02' },
      { id: 'l3', n: 'Ciara', stage: 'talk', follow: '2026-12-09', at: '2026-12-03' },
      // made from an application, which the coach then accepted
      { id: 'l4', n: 'Dara', stage: 'talk', app: 'a2', at: '2026-12-04' },
      // invited by hand: matched to the invitation of the same name
      { id: 'l5', n: 'Eoin', stage: 'invited', at: '2026-12-04' },
      { id: 'l6', n: 'Fiona', stage: 'lost', at: '2026-12-04' },
    ],
    apps: [
      { id: 'a1', name: 'Gráinne', note: 'Strength', status: 'new', src: 'qr', created_at: '2026-12-08T10:00:00Z' },
      { id: 'a2', name: 'Dara', status: 'accepted', code: 'C2', src: 'friend', created_at: '2026-12-02T10:00:00Z' },
      { id: 'a3', name: 'Hugh', status: 'accepted', code: 'C3', created_at: '2026-12-01T10:00:00Z' },
      { id: 'a4', name: 'Isla', status: 'declined', created_at: '2026-12-01T10:00:00Z' },
    ],
    links: [
      { id: 'k2', status: 'invited', code: 'C2', client_name: 'Dara' },
      { id: 'k3', status: 'active', code: 'C3', client_name: 'Hugh' },
      { id: 'k5', status: 'invited', code: 'C5', client_name: 'eoin ' },
      { id: 'k9', status: 'invited', code: 'C9', client_name: 'Jack', created_at: '2026-12-05T00:00:00Z' },
    ],
  });
  assert.deepEqual(names(b.applied), ['Gráinne', 'Aoife']);
  // the day to get back to Ciara has come, so she leads
  assert.deepEqual(names(b.talk), ['Ciara', 'Brian']);
  assert.deepEqual(names(b.invited).sort(), ['Dara', 'Eoin', 'Jack']);
  assert.deepEqual(names(b.won), ['Hugh']);
  assert.deepEqual(names(b.lost).sort(), ['Fiona', 'Isla']);
  const dara = b.invited.find(c => c.n === 'Dara');
  assert.equal(dara.kind, 'lead');
  assert.equal(dara.code, 'C2');
  assert.equal(dara.src, 'friend', 'the application says where they came from');
  assert.equal(b.invited.find(c => c.n === 'Eoin').code, 'C5');
  assert.equal(b.applied[0].src, 'qr');
});

test('an invitation that was accepted moves its lead to Became a client', () => {
  const b = enquiryBoard({
    today: T,
    leads: [{ id: 'l1', n: 'Dara', stage: 'invited', app: 'a1' }],
    apps: [{ id: 'a1', name: 'Dara', status: 'accepted', code: 'C1', created_at: '2026-12-02T10:00:00Z' }],
    links: [{ id: 'k1', status: 'active', code: 'C1' }],
  });
  assert.deepEqual(names(b.won), ['Dara']);
  assert.equal(b.won[0].follow, '');
});

test('a link to a coach page and its marks', () => {
  assert.deepEqual(pageHash('#c=ann-coach'), { slug: 'ann-coach', by: '', from: '' });
  assert.deepEqual(pageHash('#c=Ann-Coach&from=qr'), { slug: 'ann-coach', by: '', from: 'qr' });
  assert.deepEqual(pageHash('#c=ann&by=Sin%C3%A9ad&from=story'), { slug: 'ann', by: 'Sinéad', from: 'story' });
  assert.equal(pageHash('#c=ann&from=evil').from, '');
  assert.equal(pageHash('#today'), null);
  assert.equal(pageHash('#c=a'), null);
});

test('where they came from is a word from the list, or nothing', () => {
  assert.equal(srcOk('gym'), 'gym');
  assert.equal(srcOk('qr'), 'qr');
  assert.equal(srcOk('<b>'), '');
  assert.equal(srcOk(undefined), '');
  assert.equal(
    leadSources([{ src: 'qr' }, { src: 'friend' }, { src: 'friend' }]),
    '1 from the QR code, 2 from a friend or client',
  );
});

test('packs and applications', () => {
  assert.equal(packLow({ of: 10, used: 9 }), true);
  assert.equal(packLow({ of: 10, used: 8 }), false);
  assert.equal(packLow(undefined), false);
  const now = Date.parse('2026-12-10T00:00:00Z');
  assert.equal(appsSince([{ created_at: '2026-12-01T00:00:00Z' }, { created_at: '2026-10-01T00:00:00Z' }], now), 1);
});
