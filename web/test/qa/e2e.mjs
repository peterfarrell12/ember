// Runs the existing browser tests that cover the coach side (or the ones named), against one build, and keeps
// each test's pass and fail lines in e2e.json. They are the deep checks of each area; QA does not rewrite them.
//   node test/qa/e2e.mjs [--tests dash,desk] [--out dir]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { WEB } from './boot.mjs';

export const COACH_E2E = [
  'switch',
  'dash',
  'desk',
  'client',
  'messages',
  'forms',
  'library',
  'calendar',
  'progress',
  'nutrition',
  'migrate',
  'coachstart',
  'context',
  'tour',
];
/* the browser tests of the everyday user's side */
export const ME_E2E = [
  'onboarding',
  'add',
  'nav',
  'voice',
  'photo',
  'share',
  'cycle',
  'calendar',
  'mine',
  'progress',
  'scanner',
  'health',
  'tour',
];
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
if (import.meta.url === `file://${process.argv[1]}`) {
  const out = path.resolve(arg('out', 'qa-out'));
  fs.mkdirSync(out, { recursive: true });
  const tests = arg('tests', COACH_E2E.join(',')).split(',').filter(Boolean);
  const results = [];
  for (const t of tests) {
    const file = path.join(WEB, 'test/browser', t + '.e2e.mjs');
    if (!fs.existsSync(file)) continue;
    const t0 = Date.now();
    const r = spawnSync('node', [file], { cwd: WEB, encoding: 'utf8', timeout: 15 * 60 * 1000 });
    const text = (r.stdout || '') + (r.stderr || '');
    const fails = text
      .split('\n')
      .filter(l => /^\s*FAIL/.test(l) || /^\s{6}\S/.test(l))
      .slice(0, 30);
    const oks = text.split('\n').filter(l => /^\s*ok\b/.test(l)).length;
    results.push({
      test: t,
      ok: r.status === 0,
      passed: oks,
      fails,
      secs: Math.round((Date.now() - t0) / 1000),
      tail: r.status === 0 ? '' : text.split('\n').slice(-15).join('\n'),
    });
    console.log(
      `${r.status === 0 ? 'ok  ' : 'FAIL'} test:${t} (${oks} steps passed${fails.length ? ', ' + fails.filter(l => /FAIL/.test(l)).length + ' failed' : ''})`,
    );
  }
  fs.writeFileSync(path.join(out, 'e2e.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
}
