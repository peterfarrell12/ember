// A coach's nutrition in one flow (the calculator) and supplement stacks: the rules in nutriflow.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bmrOf,
  flowTargets,
  plansNear,
  insideTarget,
  cleanSupp,
  cleanStack,
  stacksOf,
  partOf,
  giveStack,
  suppUrl,
  rateWords,
  STACK_EXAMPLES,
  SUPP_MAX,
} from '../src/app/nutriflow.js';

const aoife = { sex: 'f', age: 34, cm: 168, kg: 69.5, act: 1.375, rate: -0.4, ppk: 1.8, fat: 0.27 };

test('BMR is Mifflin-St Jeor, and waits for every figure', () => {
  // 10 × 69.5 + 6.25 × 168 − 5 × 34 − 161 = 1,414
  assert.equal(bmrOf(aoife), 1414);
  assert.equal(bmrOf({ ...aoife, sex: 'm' }), 1414 + 166);
  assert.equal(bmrOf({ ...aoife, sex: '' }), null);
  assert.equal(bmrOf({ ...aoife, cm: '' }), null);
  assert.equal(bmrOf({ ...aoife, age: 12 }), null);
});

test('the target is the daily burn moved by the rate, never under the floor', () => {
  const r = flowTargets(aoife);
  assert.equal(r.bmr, 1414);
  assert.equal(r.burn, 1940); // 1,414 × 1.375, to the nearest 10
  assert.equal(r.k, Math.round((1940 - 0.4 * 1100) / 10) * 10);
  assert.equal(r.floored, false);
  assert.equal(r.p, 125); // 69.5 × 1.8 to the nearest 5
  assert.ok(Math.abs(r.p * 4 + r.c * 4 + r.f * 9 - r.k) <= r.k * 0.05);
  const low = flowTargets({ ...aoife, kg: 45, cm: 150, age: 70, act: 1.2, rate: -0.75 });
  assert.equal(low.k, 1200);
  assert.equal(low.floored, true);
  assert.equal(flowTargets({ ...aoife, rate: 0 }).k, 1940);
  assert.equal(flowTargets({ ...aoife, kg: '' }), null);
});

test('goal rates read as the mock-up writes them', () => {
  assert.equal(rateWords(-0.25), '−0.25 kg');
  assert.equal(rateWords(0), 'Maintain');
  assert.equal(rateWords(0.5), '+0.5 kg');
});

test('plans nearest the target come first; a plan with no target goes last', () => {
  const ps = [{ id: 'a', tg: { k: 1800 } }, { id: 'b' }, { id: 'c', tg: { k: 2200 } }, { id: 'd', tg: { k: 2000 } }];
  assert.deepEqual(
    plansNear(ps, 2100).map(x => x.id),
    ['c', 'd', 'a', 'b'],
  );
  assert.ok(insideTarget(1990, 2100));
  assert.ok(!insideTarget(1900, 2100));
  assert.ok(insideTarget(2240, 2100));
  assert.ok(!insideTarget(2260, 2100));
});

test('a supplement keeps only what it should, and a link only when it is a web address', () => {
  const s = cleanSupp(
    {
      n: '  Vitamin D3 ',
      amt: '2,000 IU',
      url: 'shop.example.ie/d3',
      code: 'AOIFE10',
      tags: 'Bones, immunity, bones',
      note: 'x'.repeat(500),
    },
    'k1',
  );
  assert.equal(s.n, 'Vitamin D3');
  assert.equal(s.st, 'k1');
  assert.equal(s.url, 'https://shop.example.ie/d3');
  assert.deepEqual(s.tags, ['Bones', 'immunity', 'bones']);
  assert.equal(s.note.length, 400);
  assert.equal(cleanSupp({ n: '' }), null);
  assert.equal(suppUrl('javascript:alert(1)'), '');
  assert.equal(suppUrl('notaurl'), '');
  assert.equal(cleanSupp({ n: 'Omega-3', url: 'javascript:alert(1)' }).url, undefined);
});

test('a stack needs a name and a supplement; ids stay the same for the same stack and name', () => {
  assert.equal(cleanStack({ n: '', items: [{ n: 'A' }] }), null);
  assert.equal(cleanStack({ n: 'Morning', items: [{ n: '' }] }), null);
  const a = cleanStack({ sid: 'k1', n: 'Morning', items: [{ n: 'Creatine' }, { n: 'creatine' }] });
  assert.equal(a.items.length, 1); // the same supplement twice is one
  const b = cleanStack({ sid: 'k1', n: 'Morning', items: [{ n: 'Creatine', amt: '5 g' }] });
  assert.equal(a.items[0].id, b.items[0].id); // a tick today survives a change of dose
  const many = cleanStack({ sid: 'k2', n: 'Lots', items: Array.from({ length: 20 }, (_, i) => ({ n: 'S' + i })) });
  assert.equal(many.items.length, SUPP_MAX);
});

test('a list from before stacks reads as one stack, and stacks go back as the part an older app reads', () => {
  const old = { list: [{ id: 's1', n: 'Creatine', amt: '5 g', when: 'with breakfast' }] };
  const st = stacksOf(old);
  assert.equal(st.length, 1);
  assert.equal(st[0].n, 'Supplements');
  const part = partOf([
    { sid: 'k1', n: 'Morning stack', when: 'Morning', items: [{ n: 'Vitamin D3', amt: '2,000 IU' }] },
    { sid: 'k2', n: 'Evening stack', when: 'Evening', items: [{ n: 'Magnesium glycinate', amt: '300 mg' }] },
  ]);
  assert.equal(part.list.length, 2); // flat, as an older app reads it
  assert.ok(part.list.every(x => x.n && x.id && x.st));
  const back = stacksOf(part);
  assert.deepEqual(
    back.map(x => [x.n, x.when, x.items.map(i => i.n)]),
    [
      ['Morning stack', 'Morning', ['Vitamin D3']],
      ['Evening stack', 'Evening', ['Magnesium glycinate']],
    ],
  );
  assert.deepEqual(stacksOf(null), []);
});

test('giving a template makes a copy of its own, and giving it again replaces that copy', () => {
  const tpl = cleanStack({ sid: 'kT', n: 'Morning stack', items: [{ n: 'Vitamin D3' }] });
  const one = giveStack([], tpl);
  assert.equal(one.length, 1);
  assert.equal(one[0].from, 'kT');
  assert.notEqual(one[0].sid, 'kT');
  const changed = { ...tpl, items: [{ n: 'Vitamin D3', amt: '1,000 IU' }] };
  const two = giveStack(one, changed);
  assert.equal(two.length, 1);
  assert.equal(two[0].items[0].amt, '1,000 IU');
  const sent = stacksOf(partOf(two));
  assert.equal(sent[0].from, 'kT');
});

test('the examples carry names only: every dose is for the coach to set', () => {
  for (const s of STACK_EXAMPLES) for (const it of s.items) assert.equal(it.amt, undefined);
});
