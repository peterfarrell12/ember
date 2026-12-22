// The Add sheet's shortcuts and the seasons calendar: the rules in src/app/shortcuts.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  easter,
  seasonKey,
  seasonAt,
  allShortcutGroups,
  shortcutRef,
  SHORTCUTS,
  COMMON,
  IN_SEASON,
} from '../src/app/shortcuts.js';

const core = JSON.parse(fs.readFileSync(new URL('../data/foods-core.json', import.meta.url), 'utf8'));

test('every food a shortcut lists is a core food, in a form it has', () => {
  const byName = new Map(core.map(c => [c[0], c]));
  for (const [group, list] of allShortcutGroups())
    for (const item of list) {
      const { name, form } = shortcutRef(item),
        c = byName.get(name);
      assert.ok(c, `"${name}" (${group}) is not in core-foods.txt`);
      if (form)
        assert.ok(
          c[3].some(f => f[0] === form),
          `"${name}" has no form "${form}" (${group})`,
        );
    }
});

test('a portion named for a common food is one the food has', () => {
  for (const x of Object.values(COMMON).flat()) {
    const [item, port] = x.split('#'),
      { name, form } = shortcutRef(item);
    if (!port) continue;
    const forms = core.find(c => c[0] === name)[3];
    assert.ok(
      (form ? forms.find(f => f[0] === form) : forms[0])[12].some(p => p[0] === port),
      x,
    );
  }
});

test('no list names a food twice', () => {
  for (const [group, list] of allShortcutGroups()) assert.equal(new Set(list).size, list.length, group);
});

test('Easter Sunday, by the Gregorian reckoning', () => {
  assert.equal(easter(2026), '2026-04-05');
  assert.equal(easter(2027), '2027-03-28');
  assert.equal(easter(2028), '2028-04-16');
  assert.equal(easter(2008), '2008-03-23');
});

test('the seasonal shortcut follows the calendar', () => {
  const at = d => seasonKey(d);
  assert.equal(at('2026-12-01'), 'xmas');
  assert.equal(at('2026-12-25'), 'xmas');
  assert.equal(at('2027-01-06'), 'xmas');
  assert.equal(at('2027-01-07'), 'season');
  // Pancake Tuesday 2027 is 9 February: the week that ends on it
  assert.equal(at('2027-02-02'), 'season');
  assert.equal(at('2027-02-03'), 'pancake');
  assert.equal(at('2027-02-09'), 'pancake');
  assert.equal(at('2027-02-10'), 'season');
  assert.equal(at('2027-03-09'), 'season');
  assert.equal(at('2027-03-10'), 'paddy');
  assert.equal(at('2027-03-17'), 'paddy');
  // Easter 2027 is 28 March: from the Monday before to Easter Monday
  assert.equal(at('2027-03-21'), 'season');
  assert.equal(at('2027-03-22'), 'easter');
  assert.equal(at('2027-03-29'), 'easter');
  assert.equal(at('2027-03-30'), 'season');
  assert.equal(at('2027-06-01'), 'summer');
  assert.equal(at('2027-08-31'), 'summer');
  assert.equal(at('2027-09-01'), 'season');
  assert.equal(at('2027-10-23'), 'season');
  assert.equal(at('2027-10-24'), 'halloween');
  assert.equal(at('2027-10-31'), 'halloween');
  assert.equal(at('2027-11-01'), 'season');
  assert.equal(at('nonsense'), 'season');
});

test('a season names itself and ends with what is in season that month', () => {
  const x = seasonAt('2026-12-05');
  assert.equal(x.name, 'Christmas');
  assert.deepEqual(
    x.groups.map(g => g[0]),
    ['The dinner', 'Sweet things', 'Drinks', 'In season'],
  );
  assert.equal(x.groups[3][1], IN_SEASON[11]);
  const nov = seasonAt('2027-11-12');
  assert.equal(nov.name, 'In season');
  assert.deepEqual(
    nov.groups.map(g => g[0]),
    ['In season', 'Soups and stews'],
  );
  assert.deepEqual(
    seasonAt('2027-05-12').groups.map(g => g[0]),
    ['In season', 'Salads'],
  );
});

test('four shortcuts beside the seasonal one, each with something in it', () => {
  assert.deepEqual(
    SHORTCUTS.map(s => s.name),
    ['Alcohol', 'Hot drinks', 'Takeaway', 'Snacks'],
  );
  for (const s of SHORTCUTS) assert.ok(s.groups.every(g => g[1].length > 0));
});
