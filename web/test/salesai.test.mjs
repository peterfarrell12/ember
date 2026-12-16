// Ember AI in Sales, the rules on their own: what is taken out before anything is sent about a lead, how a
// timeline is cut, and how a reply is made safe. Run with `npm run test:unit`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aiScrub,
  aiTimeline,
  aiFacts,
  aiReplies,
  aiSummary,
  aiCallNotes,
  transcriptCut,
  AI_TR_MAX,
  SL_AI_WORDS,
} from '../src/app/salesai.js';
import { TASKS } from '../../supabase/functions/_shared/ai-tasks.js';
import { FEATURES } from '../src/app/features.js';

const lead = { id: 'a', first: 'Aoife', last: 'Brennan', src: 'ig', at: '2026-12-01T10:00:00Z' };

test('an email, a number, an account name, a link and the last name never go', () => {
  const t = aiScrub(
    'Aoife Brennan said mail aoife.b@example.com or ring +353 87 123 4567, she is @aoife.lifts, see https://insta.example/aoife. Wants 3 sessions, 12 weeks.',
    lead,
  );
  assert.doesNotMatch(t, /example\.com|353|4567|@aoife|https|Brennan/);
  assert.match(t, /Aoife said mail \[email\]/);
  assert.match(t, /3 sessions, 12 weeks/, 'small figures are the coach’s words and stay');
  assert.equal(aiScrub(null), '');
});

test('a timeline goes oldest first, with money events and edits left out, and the newest kept when long', () => {
  const ev = (id, kind, at, body) => ({ id, kind, at, by: 'me', body });
  const events = [
    ev(5, 'paid', '2026-12-10T10:00:00Z', {}),
    ev(4, 'sale', '2026-12-09T10:00:00Z', { value: 1800, offer: '12 weeks' }),
    ev(3, 'talk', '2026-12-05T10:00:00Z', {
      t: 'Rang her on 087 123 4567. She wants to start in January.',
      ch: 'call',
      dir: 'us',
    }),
    ev(2, 'note', '2026-12-03T10:00:00Z', { t: 'Prefers mornings' }),
    ev(1, 'applied', '2026-12-01T10:00:00Z', { t: 'I want to get strong again' }),
  ];
  const t = aiTimeline(events, lead, { me: 'me', stages: [] });
  const lines = t.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^2026-12-01 · What they wrote: I want to get strong again/);
  assert.match(lines[2], /January/);
  assert.doesNotMatch(t, /1800|12 weeks|087/);
  const many = Array.from({ length: 80 }, (x, i) =>
    ev(100 - i, 'note', '2026-11-' + String(28 - (i % 20)).padStart(2, '0') + 'T10:00:00Z', {
      t: 'line ' + (100 - i) + ' ' + 'x'.repeat(200),
    }),
  );
  const cut = aiTimeline(many, lead, {}, 2000);
  assert.ok(cut.length <= 2000);
  assert.match(cut, /line 100 /, 'the newest is kept');
  assert.doesNotMatch(cut, /line 30 /);
  assert.equal(aiTimeline(null, lead), '');
});

test('the facts beside it name a stage and a source, never a way to reach them or an amount', () => {
  const f = aiFacts(
    { ...lead, email: 'a@b.ie', phone: '0871234567', value: 900, lastTouch: '2026-12-10T10:00:00Z' },
    { stage: 'Talking', today: '2026-12-15T10:00:00Z', answers: [{ q: 'Your goal?', a: 'Run 10k, mail me a@b.ie' }] },
  );
  assert.match(f, /Stage: Talking/);
  assert.match(f, /Came in 14 days ago/);
  assert.match(f, /Last spoken to 5 days ago/);
  assert.match(f, /Run 10k/);
  assert.doesNotMatch(f, /a@b\.ie|0871234567|900|Brennan/);
});

test('reply drafts: three at most, and one that promises a result is left out', () => {
  const list = aiReplies({
    replies: [
      { label: 'Ask', text: 'Hi Aoife, what would you most like to change by spring?' },
      { label: 'Promise', text: 'Hi Aoife, I guarantee you will lose a stone.' },
      { label: '', text: 'Would a short call suit this week?' },
      { text: '' },
      { label: 'Four', text: 'A fourth.' },
      { label: 'Five', text: 'A fifth.' },
    ],
  });
  assert.equal(list.length, 3);
  assert.deepEqual(
    list.map(x => x.l),
    ['Ask', 'A reply', 'Four'],
  );
  assert.deepEqual(aiReplies(null), []);
  assert.deepEqual(aiReplies({ replies: 'no' }), []);
});

test('a summary is short lines and one next step, or nothing', () => {
  const s = aiSummary({ lines: ['Wants strength', '', 4, 'Quiet for a week', 'a', 'b', 'c', 'd'], next: 'Ring her' });
  assert.equal(s.lines.length, 5);
  assert.equal(s.next, 'Ring her');
  assert.equal(aiSummary({ lines: [] }), null);
  assert.equal(aiSummary('x'), null);
});

test('a transcript: too short is refused, a long one loses its middle and says so', () => {
  assert.equal(transcriptCut('hello').ok, false);
  const ok = transcriptCut('a'.repeat(500));
  assert.deepEqual([ok.ok, ok.cut], [true, false]);
  const long = transcriptCut('START' + 'm'.repeat(AI_TR_MAX * 2) + 'END');
  assert.equal(long.cut, true);
  assert.ok(long.t.length <= AI_TR_MAX);
  assert.match(long.t, /^START/);
  assert.match(long.t, /END$/);
});

test('notes from a transcript: plain lines, a number taken out, objections only from Ember’s list', () => {
  const n = aiCallNotes(
    {
      notes: ['- Wants to run a 10k', 'Ring 087 123 4567 on Friday', ''],
      objections: ['price', 'made-up', 'price', 'timing'],
    },
    lead,
  );
  assert.equal(n.notes, 'Wants to run a 10k\nRing [number] on Friday');
  assert.deepEqual(n.obj, ['price', 'timing']);
  assert.equal(aiCallNotes({ notes: [] }), null);
  assert.equal(aiCallNotes(null), null);
});

test('the three tasks are the coach side, marked business, and told what never to write', () => {
  for (const name of ['lead_replies', 'lead_summary', 'call_notes']) {
    const t = TASKS[name];
    assert.equal(t.feature, 'coach', name);
    assert.equal(t.business, true, name + ' asks once before the first use');
    const p = t.build(Object.fromEntries(t.vars.map(v => [v, 'value-of-' + v])));
    for (const v of t.vars) assert.ok(p.includes('value-of-' + v), name + ' uses ' + v);
    assert.match(p, /health/);
    assert.match(p, /Reply with only JSON/);
  }
  assert.match(TASKS.lead_replies.build({}), /Never promise or guarantee a result, never name a price/);
  assert.match(TASKS.call_notes.build({}), /Leave out any price or amount/);
});

test('notes from a transcript are on, behind a tick whose wording has a version', () => {
  assert.equal(FEATURES.salesTranscript, true);
  assert.equal(SL_AI_WORDS.recV, 'rec-1');
  assert.match(SL_AI_WORDS.rec, /recorded/);
  assert.match(SL_AI_WORDS.rec, /agreed/);
});
