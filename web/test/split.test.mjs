// The app's two parts (build/split.js): between them they are the whole of it, each thing once, and the first one is
// small enough to be worth it. That they run is what every browser test checks, since all of them use the build.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';
import * as eslintScope from 'eslint-scope';
import { appSource } from '../build/app-source.js';
import { ACTS, DOES, VIEWS, splitSource } from '../build/split.js';
import { later, laterAct, laterDo, laterHas, laterIn, laterIs, laterSoon, laterView } from '../src/app/later.js';

const dir = fileURLToPath(new URL('../src/app', import.meta.url));
const { first, rest } = splitSource(dir);
const lineAt = (part, n) =>
  part.from[n] && fs.readFileSync(part.files[part.from[n][0]], 'utf8').split('\n')[part.from[n][1]];

test('every action and function is in one part, and only one', () => {
  const names = code =>
    code.match(/^(?:async )?function \w+|^(?:const|let) [\w$]+|^[AI]\.\w+(?= = )/gm).filter(n => !n.endsWith('$first'));
  const whole = names(appSource(dir).code);
  const stood = new Set([...VIEWS, ...DOES].map(n => 'const ' + n).concat(ACTS));
  const ones = names(first.code);
  // a stand-in has the name of the real one, which is in the second part
  for (const n of stood) assert.ok(ones.includes(n), n);
  const both = [...ones.filter(n => !stood.has(n)), ...names(rest.code)];
  assert.deepEqual(both.sort(), whole.sort());
});

test('neither part uses a name that is not there', () => {
  const missing = code => {
    const ast = espree.parse(code, { ecmaVersion: 2024, sourceType: 'module', range: true });
    const { globalScope } = eslintScope.analyze(ast, { ecmaVersion: 2024, sourceType: 'module' });
    return new Set(globalScope.through.map(r => r.identifier.name));
  };
  const browser = missing(appSource(dir).code); // the browser's own: document, fetch
  for (const part of [first, rest])
    assert.deepEqual(
      [...missing(part.code)].filter(n => !browser.has(n)),
      [],
    );
});

test('the first part answers a tap and a letter', () => {
  for (const [ev, fn] of [
    ['click', 'onTap'],
    ['input', 'onInput'],
  ])
    assert.ok(first.code.includes(`\ndocument.addEventListener('${ev}', ${fn});\n`), ev);
});

test('the first part stays small', () => {
  // 0.7 MB of 4.7 when this was written. Over the line, something the first screen draws has begun to use a large
  // part of the app: find it (a coach's page is the usual one) and add where the trail should stop to split.js
  assert.ok(first.code.length < 900_000, 'the first part is ' + first.code.length);
});

test('a line of either part is traced to its file', () => {
  for (const [part, words] of [
    [first, 'async function boot() {'],
    [rest, 'function viewProgress() {'],
  ]) {
    const n = part.code.split('\n').indexOf(words);
    assert.equal(lineAt(part, n), words);
  }
});

test('what is asked for before the rest is in is done once it is', async () => {
  const log = [];
  let draws = 0;
  assert.ok(laterIn(), 'a build that is not split has everything');
  let tries = 0;
  laterIs(
    async () => {
      if (++tries === 1) throw new Error('no signal');
      laterHas({ page: n => 'page ' + n, open: (...a) => log.push(a) });
    },
    () => draws++,
  );
  assert.ok(!laterIn());
  const page = laterView('page'),
    open = laterDo('open'),
    act = laterAct(() => n => log.push(['act', n]));
  assert.match(page(1), /Opening/);
  open('a');
  open('b');
  const acted = act(3);
  laterSoon();
  await later();
  await acted;
  assert.equal(tries, 2, 'asked for again after a failure, and once however many wait for it');
  assert.deepEqual(log, [['b'], ['act', 3]], 'the last ask of each');
  assert.equal(draws, 1);
  assert.equal(page(2), 'page 2');
  open('c');
  assert.deepEqual(log.at(-1), ['c']);
});
