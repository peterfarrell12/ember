// A coach's page on the web (webpage.js): section order, tracked links, the state, what stops publishing, and the
// figures by link.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  wpOrder,
  wpMove,
  linkCode,
  codeOk,
  webLink,
  wpState,
  wpMissing,
  wpSeo,
  figsByLink,
  wpChWords,
  WP_CH,
  WP_STARTERS,
  cleanPlans,
  cleanFaqs,
  planInApp,
  faqInApp,
  resultWhy,
  resultState,
  itemCode,
  itemCodeOk,
  cleanQs,
  HEALTH_RE,
  itemState,
  wrapWords,
} from '../src/app/webpage.js';
import { SECTION_KEYS_FOR_TEST } from './webpage-site-keys.mjs';

test('the sections keep the coach order, each once, and move one place at a time', () => {
  assert.deepEqual(wpOrder(), ['about', 'who', 'offers', 'how', 'results', 'faqs', 'team']);
  assert.deepEqual(wpOrder(['how', 'nope', 'how', 'faqs', 'about']), [
    'how',
    'faqs',
    'about',
    'who',
    'offers',
    'results',
    'team',
  ]);
  assert.deepEqual(wpMove(['about', 'who', 'offers', 'how'], 'offers', -1), [
    'about',
    'offers',
    'who',
    'how',
    'results',
    'faqs',
    'team',
  ]);
  assert.deepEqual(wpMove(['about', 'who', 'offers', 'how'], 'about', -1), wpOrder());
  assert.deepEqual(wpOrder(), SECTION_KEYS_FOR_TEST);
});

test('a link code is made from its name, kept to what the database allows, and never repeated', () => {
  assert.equal(linkCode('Reel, 2 December'), 'reel-2-december');
  assert.equal(linkCode('Ciarán’s gym poster!!'), 'ciaran-s-gym-poster');
  assert.equal(linkCode('bio', ['bio', 'bio-2']), 'bio-3');
  assert.equal(linkCode('***'), 'link');
  for (const l of ['A very long name for a link that goes on', 'Éire', '2 Dec']) assert.ok(codeOk(linkCode(l)), l);
});

test('the web address carries the link and who referred them', () => {
  assert.equal(webLink('aoife-fit'), 'https://embertrain.com/aoife-fit');
  assert.equal(webLink('aoife-fit', 'qr'), 'https://embertrain.com/aoife-fit?s=qr');
  assert.equal(webLink('aoife-fit', 'bio', 'Ciara M'), 'https://embertrain.com/aoife-fit?s=bio&by=Ciara%20M');
  assert.equal(webLink(''), '');
});

test('the state says draft, waiting, closed or live', () => {
  assert.equal(wpState(null, true).k, 'none');
  assert.equal(wpState({ slug: 'a-b', state: 'draft' }, true).k, 'draft');
  assert.equal(wpState({ slug: 'a-b', state: 'published' }, false).k, 'waiting');
  assert.equal(wpState({ slug: 'a-b', state: 'published', open: false }, true).k, 'closed');
  assert.equal(wpState({ slug: 'a-b', state: 'published', open: true }, true).k, 'live');
});

test('a page needs a name, an address, a headline and one section before it is published', () => {
  assert.deepEqual(wpMissing({}), ['your name', 'an address', 'a headline', 'at least one section']);
  assert.deepEqual(wpMissing({ name: 'Aoife', slug: 'aoife-fit', headline: 'Strength', who: 'Parents' }), []);
});

test('search words fall back to the page and are cut at a word', () => {
  assert.equal(wpSeo({ name: 'Aoife', headline: 'Strength' }).title, 'Aoife · Strength');
  const d = wpSeo({ name: 'A', sub: 'word '.repeat(60) }).desc;
  assert.ok(d.length <= 160 && d.endsWith('...'));
});

test('figures by link: each link, the plain address, retired links only with something, and the rate', () => {
  const links = [
    { code: 'bio', label: 'Link in bio', ch: 'bio' },
    { code: 'old', label: 'Old poster', ch: 'qr', gone: true },
    { code: 'dead', label: 'Dead', ch: 'qr', gone: true },
  ];
  const { rows, total } = figsByLink(links, [
    { code: 'bio', visits: 40, leads: 2 },
    { code: 'old', visits: 3, leads: 0 },
    { code: '', visits: 10, leads: 1 },
  ]);
  assert.deepEqual(
    rows.map(r => [r.code, r.v, r.l, r.rate]),
    [
      ['bio', 40, 2, 5],
      ['old', 3, 0, 0],
      ['', 10, 1, 10],
    ],
  );
  assert.deepEqual(total, { v: 53, l: 3 });
});

test('every channel is one of the database list, and the starters are channels too', () => {
  const db = [
    'ig',
    'tt',
    'fb',
    'yt',
    'wa',
    'li',
    'email',
    'partner',
    'client',
    'ref',
    'friend',
    'gym',
    'search',
    'social',
    'event',
    'ad',
    'qr',
    'story',
    'post',
    'bio',
    'dm',
    'other',
  ];
  for (const [k] of WP_CH) assert.ok(db.includes(k), k);
  for (const [, , ch] of WP_STARTERS) assert.ok(db.includes(ch), ch);
  assert.equal(wpChWords('ig'), 'Instagram');
  assert.equal(wpChWords('zz'), '');
});

/* ---------- the page, deepened (build thread 38) ---------- */
test('offers are cut to their limits, three at most, and the phone apps never draw the from figure', () => {
  const long = 'x'.repeat(200);
  const plans = cleanPlans([
    { n: ' 12 weeks ', l: long, pts: ['a', '', 'b', 'c', 'd', 'e', 'f', 'g'], from: '€149 a month' },
    { n: '' },
    { n: 'Two' },
    { n: 'Three' },
    { n: 'Four' },
  ]);
  assert.equal(plans.length, 3);
  assert.equal(plans[0].n, '12 weeks');
  assert.equal(plans[0].l.length, 120);
  assert.deepEqual(plans[0].pts, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.equal(planInApp(plans[0]).from, '');
  assert.equal(faqInApp({ q: 'What does it cost?', a: '€100' }).a, '');
  assert.equal(faqInApp({ q: 'Do I need a gym?', a: 'No.' }).a, 'No.');
});

test('questions keep the unanswered for the coach, ten at most', () => {
  const f = cleanFaqs([
    { q: 'One?', a: '' },
    { q: '', a: 'lost' },
    ...Array.from({ length: 12 }, (_, i) => ({ q: 'Q' + i, a: 'A' })),
  ]);
  assert.equal(f.length, 10);
  assert.deepEqual(f[0], { q: 'One?', a: '' });
});

test('a result needs its words, no link, and a no reads as still waiting', () => {
  assert.match(resultWhy({ words: '' }), /Write/);
  assert.match(resultWhy({ words: 'See www.example.com' }), /link/);
  assert.match(resultWhy({ words: 'Ran 5 km', who: 'me@x.ie' }), /link/);
  assert.equal(resultWhy({ words: 'Ran 5 km after 8 weeks', who: 'Aoife, Galway' }), '');
  assert.equal(resultState('no').k, 'asked');
  assert.equal(resultState('asked').k, 'asked');
  assert.equal(resultState('yes').k, 'yes');
  assert.equal(resultState('back').k, 'back');
});

test('a download or form address is made from its title and never a word the page itself uses', () => {
  assert.equal(itemCode('Seven High-Protein Breakfasts'), 'seven-high-protein-breakfasts');
  assert.equal(itemCode('Enquire'), 'enquire-2');
  assert.equal(itemCode('guide', ['guide']), 'guide-2');
  assert.ok(itemCodeOk(itemCode('A')));
  assert.equal(itemCodeOk('download'), false);
  assert.equal(itemCodeOk('Has Caps'), false);
  assert.equal(itemCodeOk('x'), false);
});

test('a form keeps five questions, a choice needs two options, and health questions are caught', () => {
  const qs = cleanQs([
    { q: 'Goal?', k: 'one', opts: ['Lose', 'Gain', 'Lose', ''] },
    { q: 'Only one?', k: 'one', opts: ['A'] },
    { q: 'Ready?', k: 'yn' },
    { q: 'Anything else?', k: 'nope' },
    { q: 'a', k: 'text' },
    { q: 'b', k: 'text' },
    { q: 'c', k: 'text' },
  ]);
  assert.equal(qs.length, 5);
  assert.deepEqual(qs[0], { q: 'Goal?', k: 'one', opts: ['Lose', 'Gain'] });
  assert.equal(qs[2].k, 'text');
  for (const q of ['Any injuries?', 'Do you take medication?', 'Are you pregnant?', 'Any health conditions?'])
    assert.ok(HEALTH_RE.test(q), q);
  assert.equal(HEALTH_RE.test('What would you most like help with?'), false);
});

test('a form is closed after its date and full at its cap; a draft is a draft', () => {
  assert.equal(itemState({ live: false }, '2027-01-01').k, 'draft');
  assert.equal(itemState({ live: true, kind: 'form', closes: '2026-12-31' }, '2027-01-01').k, 'closed');
  assert.equal(itemState({ live: true, kind: 'form', cap: 2, sent: 2 }, '2027-01-01').k, 'full');
  assert.equal(itemState({ live: true, kind: 'magnet', cap: 2, sent: 9 }, '2027-01-01').k, 'live');
});

test('words wrap between words and the last line ends with dots when cut', () => {
  assert.deepEqual(wrapWords('Strength coaching for busy parents', 18, 3), ['Strength coaching', 'for busy parents']);
  const cut = wrapWords('one two three four five six seven', 9, 2);
  assert.equal(cut.length, 2);
  assert.ok(cut[1].endsWith('...'));
});

test('the page beside the editor: the Worker drawing, styles written in, cover from storage, nothing to press, no script', async () => {
  const { previewDoc } = await import('../src/app/webpage.js');
  const p = {
    slug: 'aoife-fit',
    name: 'Aoife Brennan',
    headline: 'Strength for busy parents',
    about: 'I coach online.',
    cover: '0b8c2a3e-1f4d-4c55-9a77-0123456789ab/abcdefgh12.jpg',
    open: true,
    plans: [{ n: 'Twelve weeks', l: 'One to one', pts: ['A plan'], from: 'from €120 a month' }],
    faqs: [
      { q: 'Where?', a: 'Online.' },
      { q: 'Not answered yet', a: '' },
      { q: 'How much?', a: 'It is €120 a month.' },
    ],
  };
  const css = 'body{font:url(/fonts/figtree-latin-wght-normal.woff2)}';
  const doc = previewDoc(p, {
    css,
    fonts: { '/fonts/figtree-latin-wght-normal.woff2': 'https://app.test/f.woff2' },
    coverBase: 'https://db.test/page-covers/',
  });
  assert.match(doc, /Strength for busy parents/);
  assert.match(doc, /<style>body\{font:url\(https:\/\/app\.test\/f\.woff2\)\}<\/style>/);
  assert.doesNotMatch(doc, /<script|href="\/_p\/|rel="preload"/);
  assert.match(doc, /src="https:\/\/db\.test\/page-covers\/0b8c2a3e/);
  assert.match(doc, /pointer-events:none/);
  assert.match(doc, /from €120 a month/);
  assert.doesNotMatch(doc, /Not answered yet/);
  // inside the phone apps an offer's "from" and a priced answer are left out
  const app = previewDoc(p, { inApp: true });
  assert.doesNotMatch(app, /€120/);
  assert.match(app, /Where\?/);
});

test('a link for a message is the address alone, and DMs is one of the links a page starts with', async () => {
  const { msgLink, WP_STARTERS: st, wpChWords: words } = await import('../src/app/webpage.js');
  assert.equal(msgLink('dara', 'dm'), 'embertrain.com/dara?s=dm');
  assert.equal(msgLink('dara'), 'embertrain.com/dara');
  assert.ok(st.some(x => x[0] === 'dm' && x[2] === 'dm'));
  assert.equal(words('dm'), 'Direct messages');
});
