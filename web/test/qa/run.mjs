// One command for a QA run: build, then the screens, the buttons, the workflows and the browser tests, then the
// report. The agent (.claude/agents/qa.md) runs this, looks at the pictures, writes agent.json and runs report.mjs again.
//   npm run qa                 what this branch changed, against Cabbage, at 390 and 1440, light and dark
//   npm run qa -- --full       every coach screen at 320, 390, 1280 and 1440, light and dark, and every button
//   npm run qa -- --screens dash,clients --no-buttons --no-e2e
//   npm run qa -- --side me    the everyday user's screens and jobs (add --full for all four widths)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { WEB } from './boot.mjs';
import { changed } from './changed.mjs';
import { COACH_E2E, ME_E2E } from './e2e.mjs';

const has = k => process.argv.includes('--' + k);
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', path.join(WEB, 'qa-out')));
fs.mkdirSync(out, { recursive: true });
const run = (file, args) => {
  console.log(`\n== ${file} ${args.join(' ')}`);
  const r = spawnSync('node', [path.join(WEB, 'test/qa', file), ...args, '--out', out], { cwd: WEB, stdio: 'inherit' });
  return r.status === 0;
};

if (!has('no-build')) spawnSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: WEB, stdio: 'inherit' });

const full = has('full');
// --side me: the everyday user's screens (screens-me.mjs, flows/me.mjs) in place of the coach's
const me = arg('side', 'coach') === 'me';
const side = me ? ['--side', 'me'] : [];
let screens = arg('screens', ''),
  e2e = arg('tests', '');
if (!full && !screens && !me) {
  const c = changed(arg('base', undefined));
  fs.writeFileSync(path.join(out, 'changed.json'), JSON.stringify(c, null, 1));
  console.log(
    `Changed against ${c.base}: ${c.files.length} files, ${c.screens.length} screens${c.everything ? ' (a shared file: every screen)' : ''}; tours ${c.tours.check ? 'need a look' : 'not touched'}`,
  );
  // always a few of the main screens too, so a change elsewhere that breaks them is caught
  screens = [...new Set([...c.screens, 'dash', 'clients', 'client.over', 'lib'])].join(',');
  e2e = (c.e2e.length ? c.e2e : ['dash']).concat(c.tours.check ? ['tour'] : []).join(',');
}
const widths = arg('widths', full ? '320,390,1280,1440' : '390,1440');
const scr = screens ? ['--screens', screens] : [];
run('walk.mjs', [...side, ...scr, '--widths', widths, '--themes', arg('themes', 'light,dark')]);
if (!has('no-buttons'))
  run('buttons.mjs', [...side, ...scr, '--widths', arg('button-widths', '1440,390'), '--max', full ? '60' : '40']);
if (!has('no-flows')) run('flows.mjs', [...side, '--widths', '1440,390']);
if (!has('no-e2e')) run('e2e.mjs', ['--tests', e2e || (me ? ME_E2E : COACH_E2E).join(',')]);
run('report.mjs', []);
console.log(`\nDone. Pictures and results in ${out}. The agent now reviews the pictures and writes agent.json.`);
