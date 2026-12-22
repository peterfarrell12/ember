// Every screen's actions share one table (A.name), and the numbered files share one scope, so a second file
// that reuses a name silently replaces the first. That has broken a screen before (the phase editor took
// the progress photos' "add" action). This test fails when a name is defined twice without being listed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../src/app/', import.meta.url);
// later files that replace an earlier action on purpose
const KNOWN = [
  'addExercise',
  'delExercise',
  'lbEdCancel', // 08vy-mybuild.js wraps it: a person's own programme goes back to Fitness
  'lbEdDone', // 08vy-mybuild.js wraps it: the same
  'lbEdSave', // 08vt-progtalk.js wraps it: after a save from a client's page, it offers to assign
  'modeGo',
  'modeMenu',
  'photo',
  'progEdit', // 08vy-mybuild.js wraps it: with an account a person edits in the coach's builder
  'progNew', // 08vy-mybuild.js wraps it: the same
  'progAI', // 08vt-progtalk.js wraps it: the conversation with an account, the older form otherwise
  'rsAgain', // 08vu-libask.js wraps it: a recipe Ember AI is writing is written again, a link is read again
  'saveExercise',
  'saveWeight',
  'tab',
];

test('no action name is defined twice by accident', () => {
  const seen = {};
  for (const f of readdirSync(dir)
    .filter(n => /^0.*\.js$/.test(n))
    .sort())
    for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/^\s*(?:A\.|(I\.))([A-Za-z0-9_]+) = /gm))
      // I holds what a field does as it is typed in: the same table, and the same trap
      (seen[(m[1] || '') + m[2]] = seen[(m[1] || '') + m[2]] || []).push(f);
  const twice = Object.keys(seen)
    .filter(k => seen[k].length > 1)
    .sort();
  assert.deepEqual(
    twice.filter(k => !KNOWN.includes(k)).map(k => k + ': ' + seen[k].join(', ')),
    [],
    'an action is defined in two places; rename the newer one',
  );
});

// A module's export reaches the numbered files as an import; a numbered file that declares the same name at
// its top level hides it from every other numbered file, with no error. (The price form's "how often"
// choices read "undefined" that way: pay.js exported a name the forms file already used.)
test('no numbered file declares a name that a module exports', async () => {
  const { MODULES } = await import('../build/app-source.js');
  const exported = {};
  for (const m of MODULES)
    for (const x of readFileSync(new URL(m, dir), 'utf8').matchAll(
      /^export (?:async )?(?:const|let|function|class) ([A-Za-z0-9_$]+)/gm,
    ))
      exported[x[1]] = m;
  const clashes = [];
  for (const f of readdirSync(dir)
    .filter(n => /^0.*\.js$/.test(n))
    .sort())
    for (const d of readFileSync(new URL(f, dir), 'utf8').matchAll(
      /^(?:const|let|var|async function|function|class) ([A-Za-z0-9_$]+)/gm,
    ))
      if (exported[d[1]]) clashes.push(`${d[1]}: ${f} and ${exported[d[1]]}`);
  assert.deepEqual(clashes, [], 'rename one of them');
});
