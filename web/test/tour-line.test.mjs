// The "Tour line" pull request check (.github/scripts/tour-line.mjs): which changes need the line, and what
// counts as an answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { changedScreens, tourLine, answered } from '../../.github/scripts/tour-line.mjs';

test('a change to a screen needs the line; docs, tests and the server do not', () => {
  assert.deepEqual(
    changedScreens([
      'web/src/app/08vq-dash.js',
      'web/src/app/tours.js',
      'web/src/tour.css',
      'web/index.html',
      'web/src/app/module-globals.d.ts',
      'web/test/tours.test.mjs',
      'supabase/functions/pay/handler.js',
      'CLAUDE.md',
    ]),
    ['web/src/app/08vq-dash.js', 'web/src/app/tours.js', 'web/src/tour.css', 'web/index.html'],
  );
});

test('the template as it comes is not an answer; a sentence after Tour: is', () => {
  const tpl = readFileSync(new URL('../../.github/pull_request_template.md', import.meta.url), 'utf8');
  assert.equal(tourLine(tpl), '');
  assert.equal(answered(tourLine(tpl)), false);
  const filled = tpl.replace(/^Tour:$/m, 'Tour: No change needed. Only the server changed.');
  assert.equal(tourLine(filled), 'No change needed. Only the server changed.');
  assert.ok(answered(tourLine(filled)));
  assert.equal(tourLine('**Tour:** Updated, co-desk v2'), 'Updated, co-desk v2');
  assert.ok(answered('Updated, co-desk v2'));
  assert.equal(answered('n/a'), false);
  assert.equal(answered('TBC'), false);
  assert.equal(tourLine(null), '');
});
