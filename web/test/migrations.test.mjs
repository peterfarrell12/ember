// Each database migration needs a version of its own: the hosted database keeps one row per
// version, so two files with the same timestamp means one of them never runs (December 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

const dir = new URL('../../supabase/migrations/', import.meta.url);

test('every migration has a version no other migration uses', () => {
  const seen = new Map();
  for (const f of readdirSync(dir).filter(n => n.endsWith('.sql'))) {
    const v = f.split('_')[0];
    assert.match(v, /^\d{14}$/, `${f} should start with a fourteen-digit timestamp`);
    assert.ok(!seen.has(v), `${f} has the same version as ${seen.get(v)}: give the newer one a later timestamp`);
    seen.set(v, f);
  }
});
