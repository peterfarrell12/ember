// MyFitnessPal's printable diary report: the free way out of it, which names every food.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isReport, linesOfHtml, linesOfPage, readReport, reportLink, splitFood } from '../src/app/mfpreport.js';
import { reportHtml } from './mfp-report.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test('a food line is a brand, a name and an amount', () => {
  assert.deepEqual(splitFood('Tesco - Semi Skimmed Milk, 200 ml'), { n: 'Semi Skimmed Milk', b: 'Tesco', u: '200 ml' });
  assert.deepEqual(splitFood('Banana, 1 medium (7" to 7-7/8" long)'), {
    n: 'Banana',
    b: '',
    u: '1 medium (7" to 7-7/8" long)',
  });
  assert.deepEqual(splitFood('Beans, red, tinned, 0.5 cup'), { n: 'Beans, red, tinned', b: '', u: '0.5 cup' });
  assert.deepEqual(splitFood('Coffee'), { n: 'Coffee', b: '', u: '' });
});

test('a saved page: every food in its meal, exercise apart, strength apart', () => {
  const t = linesOfHtml(reportHtml());
  assert.ok(isReport(t));
  const r = readReport(t);
  assert.equal(r.kind, 'food');
  assert.equal(r.app, 'MyFitnessPal');
  assert.equal(r.entries.length, 6);
  assert.deepEqual(r.off, []);
  const [oats, milk, sandwich] = r.entries;
  assert.equal(oats.d, '2026-11-02');
  assert.equal(oats.m, 'b');
  assert.equal(oats.n, 'Porridge Oats');
  assert.equal(oats.b, 'Flahavans');
  assert.equal(oats.k, 148);
  near(oats.c, 24);
  assert.equal(oats.na, 5);
  assert.equal(milk.u, '200 ml');
  assert.equal(sandwich.m, 'l');
  assert.equal(r.entries[3].m, 'd');
  assert.equal(r.entries[4].m, 's');
  assert.equal(r.entries[5].d, '2026-11-03');
  assert.deepEqual(r.works, [{ d: '2026-11-02', n: 'Running (jogging), 8 kph', min: 30, k: 310, km: 0 }]);
  assert.deepEqual(r.strength, [{ d: '2026-11-02', n: 'Bench Press, Barbell', sets: 3, reps: 8, w: 60 }]);
});

test('a page copied and pasted reads the same as the page saved', () => {
  const a = readReport(linesOfHtml(reportHtml())),
    b = readReport(linesOfHtml(reportHtml()).replace(/\n/g, '\r\n'));
  assert.deepEqual(a, b);
});

test('a day whose foods do not add up to the report’s own total says so', () => {
  const r = readReport(linesOfHtml(reportHtml({ total: 2600 })));
  assert.deepEqual(r.off, ['2026-11-02']);
});

test('a PDF’s words go back into their lines, with a name that took two lines put together', () => {
  const at = (s, x, y) => ({ s, x, y, h: 8 });
  const lines = linesOfPage([
    at('November 2, 2026', 20, 700),
    ...['Foods', 'Calories', 'Carbs', 'Fat', 'Protein'].map((s, i) => at(s, 20 + i * 90, 680)),
    at('Breakfast', 20, 664),
    at('Tesco - Finest Sourdough Bread With', 20, 648),
    at('Seeds And A Very Long Name, 2 slices', 20, 638),
    ...['230', '40g', '3g', '9g'].map((s, i) => at(s, 200 + i * 60, 643)),
    at('Egg, 2 large', 20, 620),
    ...['140', '1g', '10g', '12g'].map((s, i) => at(s, 200 + i * 60, 620)),
    at('TOTAL:', 20, 604),
    ...['370', '41g', '13g', '21g'].map((s, i) => at(s, 200 + i * 60, 604)),
  ]);
  const r = readReport(lines.join('\n'));
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[0].n, 'Finest Sourdough Bread With Seeds And A Very Long Name');
  assert.equal(r.entries[0].k, 230);
  assert.equal(r.entries[1].n, 'Egg');
  assert.equal(r.entries[1].p, 12);
  assert.deepEqual(r.off, []);
});

test('other words are not a report', () => {
  assert.equal(isReport('Date,Meal,Calories\n2026-01-01,Lunch,300'), false);
  assert.equal(readReport('hello\nworld'), null);
});

test('the report’s address holds a username and two dates, and nothing that is not a username', () => {
  assert.equal(
    reportLink(' @sam_b ', '2026-01-01', '2026-02-01'),
    'https://www.myfitnesspal.com/reports/printable_diary/sam_b?from=2026-01-01&to=2026-02-01',
  );
  assert.equal(reportLink('sam@example.com', 'a', 'b'), '');
  assert.equal(reportLink('../x', 'a', 'b'), '');
  assert.equal(reportLink('', 'a', 'b'), '');
});
