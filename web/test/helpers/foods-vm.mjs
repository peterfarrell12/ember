// Loads the app's food search (src/app/02-foods.js) in Node, with the real food lists, so a test can ask it
// what a search finds. The file shares one scope with the rest of the app in a browser; here the few names
// it needs from elsewhere are stood in for.
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const at = p => fileURLToPath(new URL(p, import.meta.url));
const json = p => JSON.parse(fs.readFileSync(at(p), 'utf8'));

export function loadSearch({ core = true, foods = {}, recipes = {} } = {}) {
  const src =
    fs.readFileSync(at('../../src/app/02-foods.js'), 'utf8').replace('__FOOD_FILES__', '{}') +
    '\n;globalThis.__x = { DB, norm, searchAll, respell, setCore, coreFood, coreForms, matchItem, CORE_GROUPS, sharedKeep, sharedDrop, sharedCode };';
  const store = {};
  const ctx = {
    console,
    S: { foods, recipes },
    P: { rec: [] },
    LS: { get: k => store[k] ?? null, set: (k, v) => (store[k] = v) },
    MEALS: { b: 'Breakfast', l: 'Lunch', d: 'Dinner', s: 'Snacks' },
    document: { dispatchEvent() {}, addEventListener() {} },
    window: {},
    r0: Math.round,
    r1: x => Math.round(x * 10) / 10,
    num: (x, d = 0) => (Number.isFinite(+x) ? +x : d),
    clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
    esc: x => x,
    fetch: () => Promise.reject(new Error('no network in tests')),
    CustomEvent: class {},
    setTimeout,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const X = ctx.__x;
  X.DB.gen = json('../../../prototype/app/foods-generic.json').concat(json('../../data/foods-uk.json'));
  X.DB.L.gen = X.DB.gen.map(r => X.norm(r[0]));
  const list = json('../../data/foods-core.json');
  if (core) X.setCore(list);
  return { ...X, coreList: list, store };
}
