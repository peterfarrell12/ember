// Coach Command's Business half: periods, the figures counted from what Ember holds, targets, grades and words.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  funnelOf,
  BIZ_FIGS,
  BIZ_SET0,
  figOf,
  bzPlus,
  bzMonday,
  bzDayIn,
  periodRange,
  prevRange,
  seriesRanges,
  countFigures,
  targetsClean,
  targetAt,
  targetFor,
  paceShare,
  gradeOf,
  onPace,
  figText,
  bizLine,
  figuresCsv,
  sampleFigures,
  setClean,
} from '../src/app/bizkpi.js';

const T = '2026-12-16'; // a Wednesday

test('every figure says how it is counted, where it comes from and which way is good', () => {
  const keys = new Set();
  for (const f of BIZ_FIGS) {
    assert.ok(f.k && !keys.has(f.k), 'unique key ' + f.k);
    keys.add(f.k);
    assert.ok(f.n && f.how && f.how.length > 20, f.k + ' has a name and a definition');
    assert.ok(['count', 'rate', 'money'].includes(f.kind), f.k + ' kind');
    assert.ok(f.dir === 1 || f.dir === -1, f.k + ' direction');
    assert.ok(['Counted', 'Tapped', 'Typed'].includes(f.by), f.k + ' by');
  }
  for (const k of ['leads', 'newc', 'active', 'churn', 'reply']) assert.equal(figOf(k)?.live, true, k + ' is live now');
  for (const k of ['calls', 'show', 'close', 'cash', 'mrr'])
    assert.ok(!figOf(k)?.live, k + ' waits for Sales or Money');
  assert.equal(figOf('churn')?.dir, -1);
});

test('dates: Monday, days on, and a moment read in the business time zone', () => {
  assert.equal(bzMonday(T), '2026-12-14');
  assert.equal(bzMonday('2026-12-20'), '2026-12-14');
  assert.equal(bzPlus('2026-12-31', 1), '2027-01-01');
  // 23:30 UTC on 31 March is already 1 April in Dublin (summer time)
  assert.equal(bzDayIn('2026-03-31T23:30:00Z', 'Europe/Dublin'), '2026-04-01');
  assert.equal(bzDayIn('2026-12-15T23:30:00Z', 'Europe/Dublin'), '2026-12-15');
});

test('periods: weeks run Monday to Sunday, months by the calendar, the one before is the same length', () => {
  const lw = periodRange('lw', T);
  assert.deepEqual([lw.from, lw.to, lw.unit, lw.run], ['2026-12-07', '2026-12-13', 'w', false]);
  const tw = periodRange('tw', T);
  assert.deepEqual([tw.from, tw.to, tw.run], ['2026-12-14', '2026-12-20', true]);
  const tm = periodRange('tm', T);
  assert.deepEqual([tm.from, tm.to, tm.unit], ['2026-12-01', '2026-12-31', 'm']);
  const lm = periodRange('lm', T);
  assert.deepEqual([lm.from, lm.to], ['2026-11-01', '2026-11-30']);
  assert.deepEqual([prevRange(lm).from, prevRange(lm).to], ['2026-10-01', '2026-10-31']);
  assert.deepEqual([prevRange(lw).from, prevRange(lw).to], ['2026-11-30', '2026-12-06']);
  const tq = periodRange('tq', T);
  assert.deepEqual([tq.from, tq.to], ['2026-10-01', '2026-12-31']);
  const x = periodRange('x:2026-12-10:2026-12-01', T);
  assert.deepEqual([x.from, x.to], ['2026-12-01', '2026-12-10']);
  const s = seriesRanges('w', T);
  assert.equal(s.length, 12);
  assert.equal(s[s.length - 1].from, '2026-12-14');
  assert.ok(
    s.every((r, i) => !i || r.from > s[i - 1].to),
    'oldest first, no overlap',
  );
});

const input = {
  tz: 'Europe/Dublin',
  apps: [
    { id: 1, name: 'Aoife', created_at: '2026-12-08T10:00:00Z', src: 'instagram' },
    { id: 2, name: 'Brian', created_at: '2026-12-09T10:00:00Z', src: 'instagram' },
    { id: 3, name: 'Ciara', created_at: '2026-11-20T10:00:00Z', src: 'referral' },
  ],
  leads: [
    { id: 'l1', n: 'Dara', at: '2026-12-10', src: 'gym' },
    { id: 'l2', n: 'Aoife', at: '2026-12-08', src: 'instagram', app: 1 },
  ],
  links: [
    { id: 'a', status: 'active', accepted_at: '2026-10-01T09:00:00Z' },
    { id: 'b', status: 'active', accepted_at: '2026-12-09T09:00:00Z' },
    { id: 'c', status: 'paused', accepted_at: '2026-11-01T09:00:00Z' },
    { id: 's', status: 'active', accepted_at: '2026-12-09T09:00:00Z', self: true },
  ],
  former: [
    { id: 'f1', name: 'Eoin', started_at: '2026-09-01T09:00:00Z', ended_at: '2026-12-11T09:00:00Z', why: 'client' },
  ],
  hand: [{ id: 'h1', name: 'Fiona', since: '2026-12-12' }],
  checkins: [
    { created_at: '2026-12-08T08:00:00Z', feedback: 'ok', feedback_at: '2026-12-08T20:00:00Z', kind: 'week' },
    { created_at: '2026-12-08T08:00:00Z', feedback: 'ok', feedback_at: '2026-12-10T20:00:00Z', kind: 'week' },
    { created_at: '2026-12-09T08:00:00Z', feedback: null, feedback_at: null, kind: 'week' },
  ],
};

test('counted from what Ember holds: leads, new clients, active, churn and replies', () => {
  const v = countFigures(/** @type {any} */ (input), periodRange('lw', T));
  assert.equal(v.leads.v, 3, 'two applications and one lead of their own; the lead made from an application once');
  assert.deepEqual(v.leads.src, { instagram: 2, gym: 1 });
  assert.equal(v.newc.v, 2, 'one invited, one kept by hand; never the coach themselves');
  // on Sunday 13th: a, b, c and Fiona; Eoin ended on the 11th
  assert.equal(v.active.v, 4);
  // active on Sunday 6th: a, c, Eoin = 3; one ended in the week
  assert.equal(v.churn.n, 1);
  assert.equal(v.churn.of, 3);
  assert.ok(Math.abs(/** @type {number} */ (v.churn.v) - 1 / 3) < 1e-9);
  assert.deepEqual([v.reply.n, v.reply.of], [1, 3]);
});

test('nothing held, nothing drawn', () => {
  const v = countFigures(/** @type {any} */ ({ tz: 'Europe/Dublin' }), periodRange('lw', T));
  assert.deepEqual(Object.keys(v), []);
});

test('targets: a change counts from its date, a month is shared to a week by working days', () => {
  const tg = targetsClean([
    { k: 'newc', per: 'm', v: 8, from: '2026-12-01' },
    { k: 'newc', per: 'm', v: 12, from: '2027-01-01' },
    { k: 'leads', per: 'w', v: 10, from: '2026-12-07' },
    { k: 'nope', per: 'w', v: 3, from: '2026-12-01' },
    { k: 'leads', per: 'x', v: 3, from: '2026-12-01' },
  ]);
  assert.equal(tg.length, 3, 'unknown figures and periods are dropped');
  assert.equal(targetAt(tg, 'newc', 'm', '2026-12-31'), 8);
  assert.equal(targetAt(tg, 'newc', 'm', '2027-01-05'), 12);
  assert.equal(targetAt(tg, 'leads', 'w', '2026-11-30'), null, 'not before it was set');
  const lw = periodRange('lw', T),
    set = BIZ_SET0;
  // December has 23 working days Monday to Friday; 7 to 13 December has 5
  assert.equal(targetFor(tg, /** @type {any} */ (figOf('newc')), lw, set), Math.round((8 * 5) / 23));
  assert.equal(targetFor(tg, /** @type {any} */ (figOf('leads')), lw, set), 10);
  assert.equal(targetFor(tg, /** @type {any} */ (figOf('leads')), periodRange('lm', T), set), null);
});

test('grades: On target, Close, Behind; a figure that should stay low the other way round; too few, no grade', () => {
  const leads = /** @type {any} */ (figOf('leads')),
    churn = /** @type {any} */ (figOf('churn')),
    reply = /** @type {any} */ (figOf('reply'));
  assert.equal(gradeOf(leads, { v: 10 }, 10), 'ok');
  assert.equal(gradeOf(leads, { v: 8 }, 10), 'mid');
  assert.equal(gradeOf(leads, { v: 7 }, 10), 'low');
  assert.equal(gradeOf(leads, { v: 5 }, 10, { share: 0.5 }), 'ok', 'half way through, half the target is on pace');
  assert.equal(gradeOf(leads, { v: 5 }, null), null);
  assert.equal(gradeOf(churn, { v: 0.04, n: 1, of: 25 }, 5), 'ok');
  assert.equal(gradeOf(churn, { v: 0.1, n: 2, of: 20 }, 5), 'low');
  assert.equal(gradeOf(reply, { v: 1, n: 3, of: 3 }, 90), null, 'three behind a rate is too few to grade');
  assert.equal(gradeOf(leads, { v: 8 }, 10, { set: setClean({ ...BIZ_SET0, close: 90 }) }), 'low');
  assert.equal(onPace(leads, { v: 4 }, 0.5), 8);
  assert.equal(onPace(leads, { v: 4 }, 1), null);
});

test('pace: a period that has ended is all gone; today counts as half', () => {
  const set = BIZ_SET0;
  assert.equal(paceShare(periodRange('lw', T), T, set), 1);
  // this week, Wednesday: Monday and Tuesday gone, Wednesday half, of five
  assert.equal(paceShare(periodRange('tw', T), T, set), 2.5 / 5);
});

test('words: tiles, the line made by rules, and a rate with too few behind it', () => {
  const reply = /** @type {any} */ (figOf('reply'));
  assert.equal(figText(reply, { v: 1, n: 3, of: 3 }), '3 of 3');
  assert.equal(figText(reply, { v: 0.5, n: 5, of: 10 }), '50%');
  const v = countFigures(/** @type {any} */ (input), periodRange('lw', T));
  const line = bizLine(v, { leads: 'low' }, { run: false });
  assert.match(line, /^3 leads in, 2 new clients, 1 client left\. 4 active clients\. Behind target on leads in\.$/i);
  assert.equal(bizLine({}, {}), 'Nothing to count yet for this period.');
});

test('the CSV has each definition at the top, a row a period and no names', () => {
  const rs = seriesRanges('w', T, 3);
  const vals = rs.map(r => countFigures(/** @type {any} */ (input), r));
  const csv = figuresCsv(rs, vals);
  assert.match(csv, /From,To,/);
  assert.equal(
    csv
      .trim()
      .split('\n')
      .filter(l => /^\d{4}-/.test(l)).length,
    3,
  );
  for (const name of ['Aoife', 'Brian', 'Dara', 'Eoin', 'Fiona'])
    assert.ok(!csv.includes(name), name + ' not in the export');
  assert.match(figuresCsv(rs, vals, { sample: true }), /^"?Sample figures/);
});

test('sample figures are the same for the same period and fill every tile', () => {
  const r = periodRange('lw', T);
  assert.deepEqual(sampleFigures(r), sampleFigures(r));
  const s = sampleFigures(r);
  for (const f of BIZ_FIGS.filter(f => !f.ahead)) assert.ok(s[f.k], 'sample has ' + f.k);
});

test('a target is corrected in place until it has graded a period; a later change waits for the next', async () => {
  const { targetPut, targetAt, targetLatest } = await import('../src/app/bizkpi.js');
  let tg = targetPut([], 'leads', 'w', 200, '2026-12-14', '2026-12-21');
  assert.deepEqual(tg, [{ k: 'leads', per: 'w', v: 200, from: '2026-12-14' }]);
  tg = targetPut(tg, 'leads', 'w', 20, '2026-12-14', '2026-12-21');
  assert.equal(targetAt(tg, 'leads', 'w', '2026-12-14'), 20, 'a mistyped first target is put right for this week');
  assert.equal(tg.length, 1);
  tg = targetPut(tg, 'leads', 'w', 40, '2026-12-21', '2026-12-28');
  assert.equal(targetAt(tg, 'leads', 'w', '2026-12-21'), 20, 'a graded week keeps its target');
  assert.equal(targetAt(tg, 'leads', 'w', '2026-12-28'), 40);
  assert.equal(targetLatest(tg, 'leads', 'w').v, 40, 'the box shows the change that waits');
  tg = targetPut(tg, 'leads', 'w', 35, '2026-12-21', '2026-12-28');
  assert.equal(tg.length, 2, 'a change still waiting is corrected, not stacked');
  assert.equal(targetAt(tg, 'leads', 'w', '2026-12-28'), 35);
});

test('settings: Close is held under On target, and a made-up time zone is refused', async () => {
  const { setClean, tzOk } = await import('../src/app/bizkpi.js');
  assert.deepEqual([setClean({ on: 50, close: 90 }).on, setClean({ on: 50, close: 90 }).close], [50, 49]);
  assert.equal(setClean({ on: 50 }).close, 49);
  assert.equal(tzOk('Europe/Dublin'), true);
  assert.equal(tzOk('Mars/Phobos'), false);
  assert.equal(setClean({ tz: 'Mars/Phobos' }).tz, 'Europe/Dublin');
});

test("the Sales area's figures: leads from Sales, show rate with only no-shows against it, no cash", async () => {
  const { salesMerge, bizLine, bzAmount, figOf } = await import('../src/app/bizkpi.js');
  const v = salesMerge(
    { leads: { v: 2 }, newc: { v: 1 } },
    {
      leads: 9,
      booked: 6,
      due: 7,
      showed: 4,
      noout: 2,
      noshow: 1,
      showedLeads: 4,
      wonOfShowed: 1,
      contracted: 1200,
      collected: 900,
    },
    [
      { k: 'ig', leads: 6 },
      { k: '', leads: 3 },
    ],
  );
  assert.equal(v.leads.v, 9);
  assert.deepEqual(v.leads.src, { ig: 6, unknown: 3 });
  assert.equal(v.calls.v, 6);
  assert.deepEqual([v.show.n, v.show.of], [4, 5]);
  assert.deepEqual([v.close.n, v.close.of], [1, 4]);
  assert.equal(v.contracted.v, 1200);
  assert.equal(v.cash, undefined, 'cash collected is Money’s alone');
  assert.equal(v.newc.v, 1);
  const seat = salesMerge({}, { leads: 3, booked: 1, showed: 0, noout: 0, noshow: 0 });
  assert.equal(seat.contracted, undefined, 'a seat without money gets no amount');
  assert.equal(seat.show, undefined);
  assert.match(bizLine({ leads: { v: 1159 } }, {}), /^1,159 leads in\./);
  assert.equal(bzAmount(figOf('cash'), 18860), '€18,860');
});

test("Money's figures: cash collected from every payment, in the business's currency, nothing converted", async () => {
  const { moneyMerge } = await import('../src/app/bizkpi.js');
  const rows = [
    { key: 'cash_collected', currency: 'EUR', bucket: '2026-10-01', value: 1100, n: 5, prev: null, left_out: null },
    { key: 'cash_collected', currency: 'GBP', bucket: '2026-10-01', value: 300, n: 1, prev: null, left_out: null },
    { key: 'mrr', currency: 'EUR', bucket: '2026-10-01', value: 2400, n: 12, prev: null, left_out: null },
    { key: 'renewals_due_30', currency: '', bucket: '2026-10-01', value: 3, n: 3, prev: null, left_out: null },
    {
      key: 'avg_client_value',
      currency: 'EUR',
      bucket: '2026-10-01',
      value: 180,
      n: 4,
      prev: null,
      left_out: 'estimate',
    },
  ];
  const v = moneyMerge({ leads: { v: 11 } }, rows, 'EUR');
  assert.equal(v.cash.v, 1100, 'the euro payments, Sales’ among them');
  assert.equal(v.mrr.v, 2400);
  assert.equal(v.renew.v, 3);
  assert.deepEqual([v.acv.v, v.acv.est], [180, 1]);
  assert.equal(v.leads.v, 11, 'what was there stays');
  assert.equal(moneyMerge({}, rows, 'GBP').cash.v, 300);
  assert.equal(moneyMerge({}, rows, 'USD').cash, undefined, 'another currency is not converted');
  assert.deepEqual(moneyMerge({ a: 1 }, null), { a: 1 });
});

test('from lead to client: Sales counts as steps, a share only where it can be one', () => {
  assert.equal(funnelOf(null), null);
  assert.equal(funnelOf({ leads: 0, contacted: 0, booked: 0, showed: 0, won: 0 }), null, 'nothing behind it');
  const f = funnelOf({ leads: 20, contacted: 15, booked: 8, showed: 6, won: 2 });
  assert.deepEqual(
    f.map(x => [x.k, x.v]),
    [
      ['leads', 20],
      ['contacted', 15],
      ['booked', 8],
      ['showed', 6],
      ['won', 2],
    ],
  );
  assert.equal(f[0].pct, null);
  assert.equal(f[1].pct, 0.75);
  assert.equal(f[4].pct, 2 / 6);
  // calls showed this week for leads from last week: more than booked, so no share is made up
  const g = funnelOf({ leads: 3, contacted: 3, booked: 2, showed: 4, won: 1 });
  assert.equal(g[1].pct, null, 'under five: counts only');
  assert.equal(g[3].pct, null, 'a step larger than the one before');
  // a key Sales did not send is left out, never shown as nought
  assert.deepEqual(
    funnelOf({ leads: 9, booked: 4 }).map(x => x.k),
    ['leads', 'booked'],
  );
  assert.equal(funnelOf({ leads: 9, booked: 4 })[1].pct, null, 'no share across a missing step');
});
