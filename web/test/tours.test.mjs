// The guided tour's list of steps (src/app/tours.js): that every step points at something a screen really
// carries, that every move it asks for exists, and the plain rules of what is kept and where the card goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  TOURS,
  tourNames,
  tourMoves,
  tourClean,
  tourList,
  tourNext,
  tourProgress,
  tourDone,
  tourKeep,
  tourSteps,
  tourPlace,
  TOUR_LEFT_OUT,
  tourUnlit,
} from '../src/app/tours.js';

const dir = new URL('../src/app/', import.meta.url);
const src =
  readdirSync(dir)
    .filter(n => /\.js$/.test(n) && n !== 'tours.js')
    .map(n => readFileSync(new URL(n, dir), 'utf8'))
    .join('\n') + readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('every name a step points at is carried by a screen', () => {
  // a screen writes data-tour="a.name", or builds one from a list (data-tour="nav.${tab}"), or hands the name
  // to the function that draws the button ('nav.rules')
  const tags = [...src.matchAll(/data-tour="([^"]+)"/g)].map(m => m[1]);
  const exact = new Set(tags.filter(t => !t.includes('${')));
  const made = tags
    .filter(t => t.includes('${') && !t.startsWith('${'))
    .map(t => new RegExp('^' + t.replace(/[.]/g, '\\.').replace(/\$\{[^}]+\}/g, '[a-z0-9]+') + '$'));
  const missing = tourNames().filter(n => !exact.has(n) && !made.some(r => r.test(n)) && !src.includes(`'${n}'`));
  assert.deepEqual(
    missing,
    [],
    'a step points at a name no screen has: keep the data-tour tag when a screen is rebuilt',
  );
});

test('every move a step asks for is one the tour can make', () => {
  const tour = readFileSync(new URL('08zt-tour.js', dir), 'utf8');
  for (const go of tourMoves()) assert.ok(tour.includes(`'${go}': `), go + ' is not in TOUR_GO');
});

test('chapters and steps are well formed, and the words keep the house rules', () => {
  const ids = new Set();
  for (const side in TOURS)
    for (const ch of TOURS[side]) {
      assert.match(ch.id, /^[a-z][a-z0-9-]{1,30}$/);
      assert.ok(!ids.has(ch.id), ch.id + ' is used twice');
      ids.add(ch.id);
      assert.ok(ch.v >= 1 && ch.mins >= 1 && ch.t && ch.s);
      for (const desk of [true, false]) {
        const n = tourSteps(ch, desk).length;
        // a chapter is short: eight steps at most in either frame (owner's approval, 7 December 2026)
        assert.ok(n >= 4 && n <= 8, `${ch.id} has ${n} steps ${desk ? 'on a computer' : 'on a phone'}`);
      }
      for (const st of ch.steps) {
        assert.ok(st.t && st.t.length <= 40, 'a heading fits one line: ' + st.t);
        assert.ok(st.s.length >= 20 && st.s.length <= 220, 'one or two sentences: ' + st.t);
        if (st.try) assert.ok(st.at, 'a step that asks for a press points at something: ' + st.t);
        if (st.until) assert.ok(st.try, st.t);
        const words = st.t + ' ' + st.s;
        // the AI has one name in the interface, no price is named, and there is no emoji
        assert.doesNotMatch(words, /Claude|Anthropic|\bAI\b(?<!Ember AI)/, words);
        assert.doesNotMatch(words, /€|\$|per month|a month|free trial/i, words);
        assert.doesNotMatch(words, /\p{Extended_Pictographic}/u, words);
        assert.doesNotMatch(words, /—/, 'no long dashes: ' + words);
      }
    }
  // a coach's tour is walked on the Sample clients, or on the sample pipeline for Sales: never on real people
  for (const ch of TOURS.coach) assert.ok(ch.needs === 'samples' || ch.needs === 'pipeline', ch.id);
});

test('what is kept: chapters done, the place in one left part-way, and nothing odd', () => {
  assert.deepEqual(tourClean(null), { done: {} });
  assert.deepEqual(
    tourClean({ done: { 'co-desk': 1, 'BAD KEY': 3, x: 'no' }, at: { c: 'co-client', i: 2.7 }, off: true, junk: 1 }),
    {
      done: { 'co-desk': 1 },
      at: { c: 'co-client', i: 2 },
      off: 1,
    },
  );
  let st = {};
  assert.equal(tourNext('coach', st).id, 'co-around', 'the tour starts with the way round');
  assert.deepEqual((({ done, n, all, began }) => ({ done, n, all, began }))(tourProgress('coach', st)), {
    done: 0,
    n: TOURS.coach.filter(c => !c.area).length,
    all: false,
    began: false,
  });
  // a chapter about an area of the business is offered only where that area's page is drawn
  const ALL = { areas: ['mkt', 'money', 'ai', 'team'] };
  assert.equal(tourProgress('coach', st, ALL).n, TOURS.coach.length);
  assert.ok(!tourList('coach', st, { areas: ['mkt'] }).some(c => c.id === 'co-money' || c.id === 'co-team'));
  st = tourKeep(st, 'co-client', 3);
  assert.equal(tourNext('coach', st).id, 'co-client', 'the one left part-way is offered first');
  assert.equal(tourList('coach', st).find(c => c.id === 'co-client').at, 3);
  assert.equal(tourProgress('coach', st).began, true);
  st = tourDone('coach', st, 'co-client');
  assert.equal(st.at, undefined);
  assert.equal(tourNext('coach', st).id, 'co-around');
  // a chapter done in an older form is offered again, and Settings marks it Updated
  const old = tourList('coach', { done: { 'co-desk': 1 } }).find(c => c.id === 'co-desk');
  assert.equal(old.done, false);
  assert.equal(old.fresh, true);
  for (const ch of TOURS.coach) st = tourDone('coach', st, ch.id);
  assert.equal(tourProgress('coach', st).all, true);
  assert.equal(tourProgress('coach', st, ALL).all, true);
  assert.equal(tourNext('coach', st), null);
  assert.equal(tourProgress('coach', st).mins, 0);
});

test('a chapter about a coach is only for someone who has one', () => {
  assert.deepEqual(
    tourList('me', {}).map(c => c.id),
    ['me-today'],
  );
  assert.deepEqual(
    tourList('me', {}, { coached: true }).map(c => c.id),
    ['me-today', 'me-coach'],
  );
  // with no coach, Today alone is the whole tour
  const st = tourDone('me', {}, 'me-today');
  assert.equal(tourProgress('me', st).all, true);
  assert.equal(tourProgress('me', st, { coached: true }).all, false);
  assert.equal(tourNext('me', st, { coached: true }).id, 'me-coach');
  // a person's own tour only explains: no step asks for a press, so nothing is logged by it
  for (const ch of TOURS.me) for (const s of ch.steps) assert.ok(!s.try, s.t);
});

test('each frame has its own steps', () => {
  const ch = TOURS.coach.find(c => c.id === 'co-client'),
    desk = tourSteps(ch, true),
    phone = tourSteps(ch, false);
  assert.ok(desk.every(s => s.wide !== 'phone') && phone.every(s => s.wide !== 'desk'));
  assert.equal(desk.filter(s => s.at === 'client.msgs').length, 1);
  assert.equal(phone.filter(s => s.at === 'client.msgs').length, 1);
});

test('a page being rebuilt behind a switch has its own words for the same steps', () => {
  const ch = TOURS.coach.find(c => c.id === 'co-sales'),
    now = tourSteps(ch, true),
    then = tourSteps(ch, true, true);
  assert.equal(now.length, then.length);
  assert.match(then[0].s, /leads, your calls and your results/);
  assert.equal(then[0], tourSteps(ch, true, true)[0], 'the same step each time, so its place is kept');
  const src = ['08vz-salesnew.js', '08vz-saleslead.js', '08vz-salesafter.js']
    .map(n => readFileSync(new URL('../src/app/' + n, import.meta.url), 'utf8'))
    .join('');
  for (const s of then) assert.ok(src.includes(`data-tour="${s.at}"`), s.at);
  const mkt = tourSteps(
      TOURS.coach.find(c => c.id === 'co-mkt'),
      true,
      true,
    ),
    page = ['08vz-mktnew.js', '08vz-mktpage.js']
      .map(n => readFileSync(new URL('../src/app/' + n, import.meta.url), 'utf8'))
      .join('');
  for (const s of mkt) assert.ok(page.includes(`data-tour="${s.at}"`), s.at);
});

test('the card sits beside what is lit, on the screen, and never under it where there is room', () => {
  const win = { w: 1440, h: 900 },
    card = { w: 340, h: 180 };
  const over = (a, hole) =>
    !(a.x + card.w <= hole.x || a.x >= hole.x + hole.w || a.y + card.h <= hole.y || a.y >= hole.y + hole.h);
  for (const hole of [
    { x: 260, y: 80, w: 1150, h: 90 },
    { x: 10, y: 60, w: 220, h: 50 },
    { x: 1280, y: 6, w: 48, h: 48 },
    { x: 260, y: 500, w: 600, h: 380 },
    { x: 1040, y: 120, w: 390, h: 770 },
  ]) {
    const a = tourPlace(hole, card, win);
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + card.w <= win.w && a.y + card.h <= win.h, JSON.stringify(a));
    assert.ok(!over(a, hole), 'the card covers what is lit: ' + JSON.stringify([hole, a]));
  }
  assert.equal(tourPlace(null, card, win).side, 'mid');
  // a phone: the foot, or the top when what is lit is low down
  const ph = { w: 390, h: 844 },
    pc = { w: 366, h: 190 };
  assert.equal(tourPlace({ x: 10, y: 60, w: 370, h: 100 }, pc, ph).side, 'foot');
  assert.equal(tourPlace({ x: 10, y: 600, w: 370, h: 100 }, pc, ph).side, 'top');
  assert.equal(tourPlace({ x: 10, y: 100, w: 370, h: 740 }, pc, ph).side, 'foot');
  // something tall is lit only down to the card, so the card never covers what it lights
  for (const hole of [
    { x: 10, y: 100, w: 370, h: 740 },
    { x: 10, y: 400, w: 370, h: 380 },
    { x: 10, y: 60, w: 370, h: 100 },
  ]) {
    const a = tourPlace(hole, pc, ph);
    if (a.side === 'foot') assert.ok(a.cut <= a.y && a.cut > 0, JSON.stringify(a));
    else assert.ok(a.y + pc.h <= hole.y, JSON.stringify(a));
  }
});

/* every way round the app, read from the screens that draw it. A way round is named by its data-tour name, else
   nav. and its tab, else nav. and its action (see TOUR_LEFT_OUT in tours.js) */
const fnBody = name => {
  const at = src.search(new RegExp(`(?:function ${name}\\(|const ${name} = )`));
  assert.ok(at >= 0, `the tour's coverage test could not find ${name}: tell it where that screen is drawn now`);
  const end = src.indexOf('\n}', at),
    arrow = src.indexOf('\nA.', at);
  return src.slice(at, src.startsWith('const', at) && arrow > 0 ? arrow : end);
};
const attr = (tag, a) => (m => (m && !m[1].includes('${') ? m[1] : ''))(tag.match(new RegExp(`${a}="([^"]*)"`)));
function placesIn(text) {
  const out = [];
  for (const m of text.matchAll(/\b(?:item|tab)\('(\w+)'/g)) out.push('nav.' + m[1]);
  for (const m of text.matchAll(/\btool\('(\w+)'([^\n]*)/g)) {
    const named = m[2].match(/'([a-z]+\.[\w.]+)'/);
    out.push(named ? named[1] : 'nav.' + m[1]);
  }
  for (const m of text.matchAll(/\btile\('(\w+)', '[^']*', '[^']*'(?:, '([^']*)')?/g)) {
    const a = m[2] || '';
    out.push(attr(a, 'data-tour') || 'nav.' + (attr(a, 'data-tab') || m[1]));
  }
  for (const m of text.matchAll(/<button\b[^>]*>/g)) {
    const tag = m[0],
      act = attr(tag, 'data-act');
    if (!act || !/class="(?:sb-i|sb-find|sb-mode|sb-log|sb-add|tab|fab|dh-sc)\b/.test(tag)) continue;
    if (act === 'tab' && !attr(tag, 'data-tab')) continue; // the function that draws an entry, not an entry
    out.push(attr(tag, 'data-tour') || 'nav.' + (attr(tag, 'data-tab') || act));
  }
  return [...new Set(out)];
}
const PLACES = {
  coach: ['coSidebar', 'sbFrame', 'rpSide', 'coTabs', 'cmMore', 'modeSideHtml'].flatMap(f => placesIn(fnBody(f))),
  me: ['meSidebar', 'sbFrame', 'rpSide', 'meTabs', 'fiveTabs'].flatMap(f => placesIn(fnBody(f))),
};

test('every way round the app is in the tour, or left out with a reason', () => {
  for (const side of ['coach', 'me']) {
    const places = [...new Set(PLACES[side])];
    assert.ok(places.length > 8, side + ': the coverage test found too few ways round to be reading the screens');
    const left = TOUR_LEFT_OUT[side],
      unlit = tourUnlit(side, places);
    assert.deepEqual(
      unlit.filter(p => !left[p]),
      [],
      `${side}: a side bar entry, tab or Home shortcut that no chapter shows. Add a step that lights it, or list it in TOUR_LEFT_OUT (tours.js) with the reason`,
    );
    assert.deepEqual(
      Object.keys(left).filter(p => !unlit.includes(p)),
      [],
      `${side}: TOUR_LEFT_OUT lists a way round that a chapter now shows, or that no screen has any more`,
    );
    for (const p in left) assert.ok(left[p].length >= 12, `${side}: say why ${p} is left out`);
  }
});
