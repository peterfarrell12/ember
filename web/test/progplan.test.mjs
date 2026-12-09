import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SET_TYPES,
  ST_PICK,
  RIR_HELP,
  cleanSt,
  cleanRir,
  cleanRirSet,
  cleanMin,
  stOf,
  minOf,
  stLabel,
  restWords,
  parseRest,
  progBlocks,
  hasBlocks,
  progWeeks,
  blockAt,
  blockWords,
  folderList,
  cleanFolder,
  videoEmbed,
  rowExtras,
  rowLetters,
  blocksOut,
  setOut,
  isClock,
  repsUnit,
  roundsOf,
  groupsOf,
  tidyRows,
  groupJoin,
  groupShift,
  groupCopy,
  groupDrop,
  showOf,
  showApply,
  cleanShowOver,
} from '../src/app/progplan.js';
import { sessSets } from '../src/app/coaching.js';
import {
  moveRow,
  takeRow,
  placeRow,
  groupOf,
  groupSet,
  groupSplit,
  finisherRows,
  FINISHER_PICKS,
} from '../src/app/progplan.js';
import { EXS } from '../src/app/traindata.js';

test('every set type is explained in plain words, with a picture and a reason', () => {
  for (const t of SET_TYPES.concat([{ k: 'rir', ...RIR_HELP }])) {
    assert.ok(t.n, 'a name');
    const sentences = t.how.split(/(?<=[.!?])\s+/).filter(Boolean).length;
    assert.ok(sentences >= 2 && sentences <= 3, t.n + ': two or three sentences, has ' + sentences);
    assert.ok(t.why && !/[.]\s+\w/.test(t.why), t.n + ': one line of why');
    assert.ok(t.pic.length >= 3 && t.pic.length <= 7, t.n + ': a picture');
    assert.doesNotMatch(t.how + t.why, /failure|hypertrophy|metabolic|intensity technique/i, t.n + ': no jargon');
  }
  assert.equal(new Set(SET_TYPES.map(t => t.k)).size, SET_TYPES.length);
  assert.ok(!ST_PICK.some(t => t.k === 'ss' || t.k === 'circuit'), 'pairing is not picked as a type');
});

test('a set type, minutes and reps in reserve are kept only when they make sense', () => {
  assert.equal(cleanSt('drop'), 'drop');
  assert.equal(cleanSt('ss'), '');
  assert.equal(cleanSt('<b>'), '');
  assert.equal(cleanRir('2'), '2');
  assert.equal(cleanRir(' 1 - 2 '), '1-2');
  assert.equal(cleanRir('1–2'), '1-2');
  assert.equal(cleanRir('3-1'), '1-3');
  assert.equal(cleanRir('0'), '0');
  assert.equal(cleanRir('12'), '');
  assert.equal(cleanRir('two'), '');
  assert.equal(cleanRir(''), '');
  assert.equal(cleanRirSet('2'), 2);
  assert.equal(cleanRirSet(0), 0);
  assert.equal(cleanRirSet(''), '');
  assert.equal(cleanRirSet(14), '');
  assert.equal(cleanMin(12), 12);
  assert.equal(cleanMin('x'), 10);
  assert.deepEqual(rowExtras({ st: 'emom', min: 12, rir: '1-2' }), { st: 'emom', min: 12, rir: '1-2' });
  assert.deepEqual(rowExtras({ st: 'drop', min: 12 }), { st: 'drop' });
  assert.deepEqual(rowExtras({ st: 'nope', rir: 'x' }), {});
});

test('how a row is done follows its own type and what it is paired with', () => {
  const items = [
    { ex: 'a' },
    { ex: 'b', st: 'drop' },
    { ex: 'c', ss: 1 },
    { ex: 'd' },
    { ex: 'e', ss: 1 },
    { ex: 'f', ss: 1 },
    { ex: 'g' },
    { ex: 'h', ss: 1, st: 'emom', min: 10 },
    { ex: 'i' },
    { ex: 'j', st: 'amrap', min: 8 },
  ];
  assert.equal(stOf(items, 0), '');
  assert.equal(stLabel(items, 0), 'Straight');
  assert.equal(stLabel(items, 1), 'Drop set');
  assert.equal(stOf(items, 2), 'ss');
  assert.equal(stOf(items, 3), 'ss');
  assert.equal(stOf(items, 4), 'circuit');
  assert.equal(stOf(items, 6), 'circuit');
  assert.equal(stLabel(items, 7), 'EMOM 10 min');
  assert.equal(stLabel(items, 8), 'EMOM 10 min', 'the clock holds for the whole run');
  assert.equal(minOf(items, 8), 10);
  assert.equal(stLabel(items, 9), 'AMRAP 8 min');
  assert.equal(minOf(items, 0), 0);
  assert.deepEqual(rowLetters(items), ['A', 'B', 'C1', 'C2', 'D1', 'D2', 'D3', 'E1', 'E2', 'F']);
  assert.deepEqual(rowLetters([]), []);
});

test('rest reads and writes the way a coach types it', () => {
  assert.equal(restWords(90), '90 s');
  assert.equal(restWords(120), '2 min');
  assert.equal(restWords(0), '');
  assert.equal(parseRest('90'), 90);
  assert.equal(parseRest('90 s'), 90);
  assert.equal(parseRest('2 min'), 120);
  assert.equal(parseRest('1.5 min'), 90);
  assert.equal(parseRest('1:30'), 90);
  assert.equal(parseRest('—'), 0);
  assert.equal(parseRest('9999'), 900);
});

test('a programme without blocks is one block; with blocks they are counted by date', () => {
  const one = { weeks: 6, days: [{ n: 'A', items: [] }] };
  assert.equal(progBlocks(one).length, 1);
  assert.equal(hasBlocks(one), false);
  assert.equal(blocksOut(one), null);
  assert.equal(blockWords(blockAt(one, '2026-12-07', '2026-12-22')), 'Week 3 of 6');
  assert.equal(blockAt(one, '2026-12-07', '2026-12-22').next, null);

  const p = {
    blocks: [
      { n: 'Block 1', weeks: 4, days: [{ n: 'A', items: [] }] },
      { n: 'Block 2', weeks: 6, days: [{ n: 'B', items: [] }] },
      { n: 'Block 3', weeks: 0, days: [{ n: 'C', items: [] }] },
    ],
  };
  assert.equal(hasBlocks(p), true);
  assert.equal(progWeeks(p), 0, 'open-ended when a block is');
  const d0 = blockAt(p, '2026-11-09', '2026-11-09');
  assert.deepEqual([d0.i, d0.wk, d0.weeks], [0, 1, 4]);
  assert.deepEqual(d0.next, { on: '2026-12-07', n: 'Block 2' });
  const d1 = blockAt(p, '2026-11-09', '2026-12-22'); // 43 days in: block 2 started on day 28, so its third week
  assert.deepEqual([d1.i, d1.wk, d1.weeks, d1.from], [1, 3, 6, '2026-12-07']);
  assert.equal(blockWords(d1), 'Block 2, week 3 of 6');
  assert.deepEqual(d1.next, { on: '2027-01-18', n: 'Block 3' });
  const d2 = blockAt(p, '2026-11-09', '2027-03-01');
  assert.equal(d2.i, 2);
  assert.equal(d2.next, null, 'nothing follows a block with no end');
  assert.equal(d2.done, false);

  const two = { blocks: [p.blocks[0], p.blocks[1]] };
  assert.equal(progWeeks(two), 10);
  const end = blockAt(two, '2026-11-09', '2027-06-01');
  assert.deepEqual([end.i, end.done, end.wk], [1, true, 6], 'the last block stays in front of them');
  assert.equal(blockWords(end), 'Block 2, complete');
  assert.equal(blockAt(two, '2026-11-09', '2026-11-01').i, 0, 'a start in the future is the first block');
});

test('folders: the ones a coach made and the ones in use, counted', () => {
  const progs = [{ folder: '3-day full body' }, { folder: '3-day  full body ' }, { folder: 'Runners' }, {}];
  assert.deepEqual(folderList(progs, ['Home and travel', 'runners']), [
    { n: 'Home and travel', count: 0 },
    { n: 'runners', count: 1 },
    { n: '3-day full body', count: 2 },
  ]);
  assert.equal(cleanFolder('  a   b '), 'a b');
  assert.equal(cleanFolder(null), '');
});

test('a video link plays in place only from YouTube or Vimeo, through the players that set no cookies', () => {
  const y = videoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3');
  assert.equal(y.kind, 'yt');
  assert.match(y.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
  assert.equal(videoEmbed('https://youtu.be/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(videoEmbed('https://m.youtube.com/shorts/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.match(videoEmbed('https://vimeo.com/123456789').src, /player\.vimeo\.com\/video\/123456789\?autoplay=1&dnt=1/);
  assert.equal(videoEmbed('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(videoEmbed('javascript:alert(1)'), null);
  assert.equal(videoEmbed('https://youtube.com/watch?v="><script>'), null);
  assert.equal(videoEmbed(''), null);
});

test('reps in reserve travel with a set only when they were logged', () => {
  assert.deepEqual(setOut({ w: '26', r: '10', rir: '2' }), [26, 10, 2]);
  assert.deepEqual(setOut({ w: '26', r: '10', rir: '' }), [26, 10]);
  assert.deepEqual(setOut({ w: '', r: '12' }), [0, 12]);
  const sx = sessSets([
    {
      id: 's1',
      items: [
        {
          ex: 'bench',
          sets: [
            [26, 10, 2],
            [26, 9],
            [26, 9, 99],
            [26, 8, 0],
          ],
        },
      ],
    },
  ]);
  assert.deepEqual(sx[0].items[0].sets, [
    [26, 10, 2],
    [26, 9],
    [26, 9],
    [26, 8, 0],
  ]);
});

test('a row dragged out of a group leaves the group sound', () => {
  const day = () => [{ items: [{ ex: 'a' }, { ex: 'b', ss: 1 }, { ex: 'c', ss: 1 }, { ex: 'd' }, { ex: 'e' }] }];
  const ids = d => d[0].items.map(x => x.ex + (x.ss ? '+' : '')).join(' ');
  // the last of the group goes to the top: the one before it stops running into what followed
  assert.equal(ids(moveRow(day(), 0, 3, 0, 0)), 'd a b+ c e');
  // the middle one goes to the end: the group closes up, and the row stands alone
  assert.equal(ids(moveRow(day(), 0, 2, 0, 5)), 'a b+ d e c');
  // the first goes: the rest are still together
  assert.equal(ids(moveRow(day(), 0, 1, 0, 5)), 'a c+ d e b');
  // dropped between two rows done together, a row joins them
  assert.equal(ids(moveRow(day(), 0, 4, 0, 2)), 'a b+ e+ c+ d');
  // dropped after the group's last row with join, it is added to the end of the group
  assert.equal(ids(moveRow(day(), 0, 0, 0, 4, true)), 'b+ c+ d+ a e');
  // without join it lands after the group, on its own
  assert.equal(ids(moveRow(day(), 0, 0, 0, 4)), 'b+ c+ d a e');
  // dropped where it was, nothing changes
  assert.equal(ids(moveRow(day(), 0, 2, 0, 2)), ids(day()));
  // the original is never changed
  const d0 = day();
  moveRow(d0, 0, 3, 0, 0);
  assert.equal(ids(d0), 'a b+ c+ d e');
});

test('a clock stays with its group when the row that carried it is moved', () => {
  const items = [
    { ex: 'a', ss: 1, st: 'amrap', min: 20, sets: 1 },
    { ex: 'b', ss: 1, sets: 3 },
    { ex: 'c' },
    { ex: 'd' },
  ];
  const out = moveRow([{ items }], 0, 0, 0, 4)[0].items;
  assert.deepEqual(
    out.map(x => x.ex),
    ['b', 'c', 'd', 'a'],
  );
  assert.equal(out[0].st, 'amrap');
  assert.equal(out[0].min, 20);
  assert.equal(out[3].st, undefined, 'the row that left stands alone, as straight sets');
  // a timed row dropped into a timed group gives up its own clock
  const two = [{ ex: 'a', ss: 1, st: 'emom', min: 10 }, { ex: 'b' }, { ex: 'c', st: 'amrap', min: 5 }];
  const joined = moveRow([{ items: two }], 0, 2, 0, 1)[0].items;
  assert.deepEqual(
    joined.map(x => [x.ex, x.st || '']),
    [
      ['a', 'emom'],
      ['c', ''],
      ['b', ''],
    ],
  );
  const it = takeRow([{ ex: 'x' }], 0);
  assert.deepEqual(it, { ex: 'x' });
  assert.equal(takeRow([], 3), null);
});

test('a group is set to a clock, back to a superset, and split', () => {
  const items = [{ ex: 'a' }, { ex: 'b', ss: 1, sets: 3, rest: 60 }, { ex: 'c', ss: 1 }, { ex: 'd' }];
  assert.deepEqual(groupOf(items, 2), { from: 1, to: 3 });
  assert.equal(groupOf(items, 0), null);
  groupSet(items, 2, 'amrap', 15);
  assert.equal(stLabel(items, 3), 'AMRAP 15 min');
  assert.equal(items[1].sets, 1);
  groupSet(items, 1, 'emom');
  assert.equal(stLabel(items, 1), 'EMOM 15 min', 'the minutes are kept from one clock to the other');
  groupSet(items, 1, '');
  assert.equal(stOf(items, 1), 'circuit');
  assert.equal(items[1].min, undefined);
  groupSplit(items, 2);
  assert.equal(groupOf(items, 1), null);
  const at = placeRow(items, 99, { ex: 'z', ss: 1 });
  assert.equal(at, 4);
  assert.equal(items[4].ss, undefined, 'a row placed at the end pairs with nothing');
});

test('a finisher is rows done together, and every station is a real exercise', () => {
  const rows = finisherRows({ kind: 'amrap', min: 20, ex: FINISHER_PICKS.slice(0, 4) });
  assert.equal(rows.length, 4);
  assert.equal(stLabel(rows, 0), 'AMRAP 20 min');
  assert.equal(stLabel(rows, 3), 'AMRAP 20 min');
  assert.deepEqual(rowLetters(rows), ['A1', 'A2', 'A3', 'A4']);
  const circuit = finisherRows({ kind: 'circuit', rounds: 4, ex: FINISHER_PICKS.slice(0, 3) });
  assert.equal(stOf(circuit, 0), 'circuit');
  assert.equal(circuit[0].sets, 4);
  assert.equal(circuit[2].rest, 60);
  assert.equal(finisherRows({ kind: 'emom', ex: [] }).length, 0);
  for (const f of FINISHER_PICKS) assert.ok(EXS[f.id], f.id + ' is in the exercise library');
});

test('reps can be counted in calories, and a block can be done for time', () => {
  assert.deepEqual(repsUnit('15 cal'), { lo: 15, hi: 15, u: 'cal' });
  assert.deepEqual(repsUnit('12-15 cals'), { lo: 12, hi: 15, u: 'cal' });
  assert.deepEqual(repsUnit('400 m'), { lo: 400, hi: 400, u: 'm' });
  assert.deepEqual(repsUnit('30s'), { lo: 30, hi: 30, u: 's' });
  assert.deepEqual(repsUnit('8-12'), { lo: 8, hi: 12, u: 'reps' });
  assert.equal(isClock('fortime'), true);
  assert.equal(isClock('drop'), false);
  const rows = finisherRows({
    kind: 'fortime',
    min: 12,
    rounds: 3,
    ex: [
      { id: 'skierg', reps: '15 cal' },
      { id: 'wallball', reps: '15' },
      { id: 'burpee', reps: '10' },
    ],
  });
  assert.equal(stLabel(rows, 2), '3 rounds for time, 12 min cap');
  assert.equal(roundsOf(rows, 1), 3);
  assert.deepEqual(groupsOf(rows), [{ from: 0, to: 2, k: 'fortime', min: 12, rounds: 3, letter: 'A' }]);
  groupSet(rows, 1, 'fortime', 15, 1);
  assert.equal(stLabel(rows, 0), 'For time, 15 min cap');
  assert.deepEqual(rowExtras(rows[0]), { st: 'fortime', min: 15 });
  // the head leaves: the clock and the rounds stay with the block
  groupSet(rows, 0, 'fortime', 15, 4);
  const out = takeRow(rows, 0);
  assert.equal(out.st, undefined);
  assert.equal(out.sets, 3, 'out from under a clock it has sets of its own again');
  assert.equal(stLabel(rows, 0), '4 rounds for time, 15 min cap');
});

test('one Group control: rows join, a block moves, copies and goes as one', () => {
  const r = (ex, x = {}) => ({ ex, sets: 3, reps: '10', rest: 60, ...x });
  const items = [r('a'), r('b'), r('c'), r('d', { st: 'emom', min: 8, sets: 1, rest: 0 }), r('e')];
  assert.equal(groupJoin(items, 0), true);
  assert.deepEqual(groupOf(items, 1), { from: 0, to: 1 });
  assert.equal(groupJoin(items, 4), false, 'nothing after the last row');
  // a row that runs into a row on a clock joins its block, and the clock moves to the head
  groupJoin(items, 2);
  assert.equal(stLabel(items, 2), 'EMOM 8 min');
  assert.equal(items[3].st, undefined, 'one clock a block, carried by its first row');
  assert.deepEqual(
    groupsOf(items).map(g => [g.from, g.to, g.k, g.letter]),
    [
      [0, 1, 'ss', 'A'],
      [2, 3, 'emom', 'B'],
    ],
  );
  // a single row against a clock is a block of one
  groupSet(items, 4, 'amrap', 6);
  assert.deepEqual(groupsOf(items)[2], { from: 4, to: 4, k: 'amrap', min: 6, rounds: 0, letter: 'C' });
  groupSet(items, 4, '');
  assert.equal(items[4].st, undefined);
  assert.equal(groupShift(items, 3, -1), true);
  assert.deepEqual(
    items.map(x => x.ex),
    ['c', 'd', 'a', 'b', 'e'],
  );
  assert.equal(groupShift(items, 0, -1), false, 'already first');
  groupCopy(items, 2);
  assert.deepEqual(
    items.map(x => x.ex),
    ['c', 'd', 'a', 'b', 'a', 'b', 'e'],
  );
  assert.deepEqual(groupOf(items, 4), { from: 4, to: 5 });
  assert.deepEqual(
    groupDrop(items, 5).map(x => x.ex),
    ['a', 'b'],
  );
  // a row placed into a block on a clock has no sets or rest of its own
  placeRow(items, 2, r('z'), true);
  assert.deepEqual([items[2].sets, items[2].rest, stLabel(items, 2)], [1, 0, 'EMOM 8 min']);
  const loose = [r('a', { ss: 1 })];
  tidyRows(loose);
  assert.equal(loose[0].ss, undefined, 'the last row runs into nothing');
});

test("tempo and reps in reserve are switches on a programme, with a client's own choice over them", () => {
  const p = {
    days: [
      {
        items: [
          { ex: 'a', tempo: '3-1-1' },
          { ex: 'b', rir: '2' },
        ],
      },
    ],
  };
  assert.deepEqual(showOf({ days: [{ items: [{ ex: 'a' }] }] }), { tempo: false, rir: false });
  assert.deepEqual(showOf(p), { tempo: true, rir: true }, 'never said: on for what a row already carries');
  assert.deepEqual(showOf({ ...p, show: { tempo: false, rir: true } }), { tempo: false, rir: true });
  assert.deepEqual(showOf({ ...p, show: { tempo: false, rir: true } }, { rir: false }), { tempo: false, rir: false });
  assert.equal(cleanShowOver({}), null);
  assert.deepEqual(cleanShowOver({ tempo: true, rir: 'yes', x: 1 }), { tempo: true });
  const days = JSON.parse(JSON.stringify(p.days));
  showApply(days, { tempo: false, rir: true });
  assert.deepEqual(days[0].items, [{ ex: 'a' }, { ex: 'b', rir: '2' }], 'switched off, no row carries it');
  assert.equal(p.days[0].items[0].tempo, '3-1-1', 'the coach keeps what they typed');
});
