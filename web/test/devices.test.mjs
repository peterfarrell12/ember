// Apps and devices: the lists, what each watch needs, and food another app saved to the health store.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  WATCHES,
  TRACKERS,
  NEEDS,
  WEARS,
  wearsFor,
  wearOk,
  needsOf,
  trackerName,
  foodItems,
  foodRowName,
  foodMissing,
  foodMerge,
  foodKcalFrom,
  FOOD_OWN,
} from '../src/app/devices.js';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const at = (h, m = 0, day = 8) => new Date(2026, 11, day, h, m).toISOString();
let n = 0;
const newId = () => 'id' + ++n;

test('every watch that is not a connection of Ember’s own says what it needs on both phones', () => {
  for (const w of WATCHES.filter(x => !x.direct))
    for (const plat of ['ios', 'android']) {
      const need = needsOf(w.id, plat);
      assert.ok(need.steps.length || need.no, w.id + ' on ' + plat);
      assert.ok(!(need.steps.length && need.no), w.id + ' has steps or a reason, not both');
    }
  for (const t of TRACKERS) for (const plat of ['ios', 'android']) assert.ok(NEEDS[t.id][plat], t.id + ' on ' + plat);
});

test('a step names the store of its own phone and never the other one', () => {
  for (const [id, by] of Object.entries(NEEDS)) {
    for (const s of (by.ios || {}).steps || []) assert.doesNotMatch(s, /Health Connect/, id);
    for (const s of (by.android || {}).steps || []) assert.doesNotMatch(s, /Apple Health/, id);
  }
});

test('the first run offers each phone its own watches, and every choice opens a real row', () => {
  assert.ok(wearsFor('ios').some(w => w.id === 'apple'));
  assert.ok(!wearsFor('android').some(w => w.id === 'apple'));
  assert.ok(wearsFor('android').some(w => w.id === 'samsung'));
  assert.ok(!wearsFor('ios').some(w => w.id === 'samsung'));
  for (const w of WEARS)
    assert.ok(
      WATCHES.some(x => x.id === w.dev),
      w.id,
    );
  assert.equal(wearOk('garmin'), 'garmin');
  assert.equal(wearOk('<b>'), '');
});

test('an app is named as a person knows it, and a package name is never shown', () => {
  assert.equal(trackerName('MyFitnessPal', 'com.myfitnesspal.mfp'), 'MyFitnessPal');
  assert.equal(trackerName('com.cronometer.android', 'com.cronometer.android'), 'Cronometer');
  assert.equal(trackerName('com.unknown.tracker', 'com.unknown.tracker'), 'another app');
  assert.equal(trackerName('Foodie <script>', ''), 'Foodie script');
  assert.equal(trackerName('', ''), 'another app');
});

test('a meal’s figures from one app are one row, with that app’s figures and nothing filled in', () => {
  const rows = foodItems([
    { start: at(8), kind: 'k', v: 412.4, src: 'MyFitnessPal', bid: 'com.myfitnesspal.mfp' },
    { start: at(8), kind: 'p', v: 31.26, src: 'MyFitnessPal', bid: 'com.myfitnesspal.mfp' },
    { start: at(8), kind: 'c', v: 40, src: 'MyFitnessPal', bid: 'com.myfitnesspal.mfp' },
    { start: at(8), kind: 'f', v: 12.04, src: 'MyFitnessPal', bid: 'com.myfitnesspal.mfp' },
    { start: at(13), kind: 'k', v: 650, src: 'MyFitnessPal', bid: 'com.myfitnesspal.mfp' },
    { start: at(13, 5), kind: 'k', v: 100, src: 'MyFitnessPal', bid: 'com.myfitnesspal.mfp' },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    { ...rows[0], key: '' },
    { date: '2026-12-08', key: '', by: 'MyFitnessPal', n: '', m: 'b', k: 412, p: 31.3, c: 40, f: 12, has: 'kpcf' },
  );
  assert.equal(rows[1].k, 750, 'two unnamed figures in the same meal are added up');
  assert.equal(rows[1].has, 'k');
  assert.equal(rows[1].p, 0);
  assert.equal(foodRowName(rows[1]), 'MyFitnessPal, lunch');
  assert.equal(foodMissing(rows[1].has), 'Calories only');
  assert.equal(foodMissing('kp'), 'Calories and protein only');
  assert.equal(foodMissing('kpcf'), '');
});

test('a food the app named is a row of its own', () => {
  const rows = foodItems([
    { start: at(19), kind: 'k', v: 300, src: 'Cronometer', bid: 'com.cronometer', name: 'Salmon fillet' },
    { start: at(19), kind: 'p', v: 30, src: 'Cronometer', bid: 'com.cronometer', name: 'Salmon fillet' },
    { start: at(19), kind: 'k', v: 180, src: 'Cronometer', bid: 'com.cronometer', name: 'Basmati rice' },
  ]);
  assert.deepEqual(
    rows.map(r => [r.n, r.k, r.m]),
    [
      ['Salmon fillet', 300, 'd'],
      ['Basmati rice', 180, 'd'],
    ],
  );
});

test('what Ember saved itself is never read back, and days outside the ones asked for are left out', () => {
  const rows = foodItems(
    [
      { start: at(12), kind: 'k', v: 2100, src: 'Ember', bid: FOOD_OWN },
      { start: at(12, 0, 1), kind: 'k', v: 500, src: 'MyFitnessPal', bid: 'x' },
      { start: at(12), kind: 'k', v: 0, src: 'MyFitnessPal', bid: 'x' },
      { start: 'nonsense', kind: 'k', v: 5, src: 'MyFitnessPal', bid: 'x' },
      { start: at(12), kind: 'z', v: 5, src: 'MyFitnessPal', bid: 'x' },
    ],
    { from: '2026-12-02', to: '2026-12-08' },
  );
  assert.deepEqual(rows, []);
});

test('a sync replaces what the last one brought: nothing doubles, a change follows, the rest of the day is left alone', () => {
  const own = { id: 'mine', n: 'Egg', k: 70, src: 'M', m: 'b' };
  const first = foodItems([{ start: at(8), kind: 'k', v: 400, src: 'MyFitnessPal', bid: 'x' }]);
  const a = foodMerge([own], first, [], newId);
  assert.equal(a.changed, true);
  assert.equal(a.entries.length, 2);
  assert.equal(a.entries[0], own);
  const row = a.entries[1];
  assert.deepEqual(
    [row.n, row.b, row.k, row.src, row.m, row.u],
    ['MyFitnessPal, breakfast', 'MyFitnessPal', 400, 'HF', 'b', 'Calories only'],
  );
  // the same again changes nothing
  const b = foodMerge(a.entries, first, [], newId);
  assert.equal(b.changed, false);
  assert.equal(b.entries, a.entries);
  // the other app now says 450: the row follows, keeping its id and the meal the person moved it to
  a.entries[1].m = 'l';
  const c = foodMerge(
    a.entries,
    foodItems([{ start: at(8), kind: 'k', v: 450, src: 'MyFitnessPal', bid: 'x' }]),
    [],
    newId,
  );
  assert.equal(c.changed, true);
  assert.deepEqual([c.entries[1].id, c.entries[1].k, c.entries[1].m], [row.id, 450, 'l']);
  // the other app no longer has it: it goes
  const d = foodMerge(c.entries, [], [], newId);
  assert.deepEqual(d.entries, [own]);
});

test('a row the person removed stays removed', () => {
  const items = foodItems([{ start: at(8), kind: 'k', v: 400, src: 'MyFitnessPal', bid: 'x' }]);
  const r = foodMerge([], items, [items[0].key], newId);
  assert.equal(r.changed, false);
  assert.deepEqual(r.entries, []);
});

test('another app’s calories are told apart from Ember’s own, so they are never saved back', () => {
  assert.equal(
    foodKcalFrom([
      { k: 400, src: 'HF' },
      { k: 70, src: 'M' },
      { k: 50, src: 'HF' },
    ]),
    450,
  );
  assert.match(read('../src/app/05g-health.js'), /Math\.max\(0, h\.k - other\)/);
  assert.match(read('../src/app/05c-caffeine.js'), /d\.hfx = /);
});

test('the iPhone plugin is in the app, reads four figures and writes nothing; no new capability comes with it', () => {
  const swift = read('../ios/App/App/EmberFoodPlugin.swift');
  assert.match(read('../ios/App/App/MainViewController.swift'), /registerPluginInstance\(EmberFoodPlugin\(\)\)/);
  assert.equal((read('../ios/App/App.xcodeproj/project.pbxproj').match(/EmberFoodPlugin\.swift/g) || []).length, 6);
  for (const t of ['dietaryEnergyConsumed', 'dietaryProtein', 'dietaryCarbohydrates', 'dietaryFatTotal'])
    assert.match(swift, new RegExp('\\.' + t + '\\b'));
  assert.match(swift, /requestAuthorization\(toShare: nil, read:/);
  assert.doesNotMatch(swift, /store\.save|HKObjectType\.categoryType/);
  assert.match(read('../src/app/foodhealth.js'), /registerPlugin\('EmberFood'\)/);
  assert.match(read('../ios/App/App/Info.plist'), /food you log in another app/);
});

test('Android may read nutrition again, and nothing else came back with it', () => {
  const m = read('../android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(m, /health\.READ_NUTRITION" tools:node="remove"/);
  assert.match(m, /health\.READ_HYDRATION" tools:node="remove"/);
});
