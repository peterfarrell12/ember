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
} from '../src/app/webpage.js';
import { SECTION_KEYS_FOR_TEST } from './webpage-site-keys.mjs';

test('the sections keep the coach order, each once, and move one place at a time', () => {
  assert.deepEqual(wpOrder(), ['about', 'who', 'offers', 'how']);
  assert.deepEqual(wpOrder(['how', 'nope', 'how', 'about']), ['how', 'about', 'who', 'offers']);
  assert.deepEqual(wpMove(['about', 'who', 'offers', 'how'], 'offers', -1), ['about', 'offers', 'who', 'how']);
  assert.deepEqual(wpMove(['about', 'who', 'offers', 'how'], 'about', -1), ['about', 'who', 'offers', 'how']);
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
    'other',
  ];
  for (const [k] of WP_CH) assert.ok(db.includes(k), k);
  for (const [, , ch] of WP_STARTERS) assert.ok(db.includes(ch), ch);
  assert.equal(wpChWords('ig'), 'Instagram');
  assert.equal(wpChWords('zz'), '');
});
