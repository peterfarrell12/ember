// Hawkeye: one command that takes a whole module through every check, deepest first, and ends in one report.
//   npm run hawkeye -- --module sales            everything below, on this branch
//   npm run hawkeye -- --module sales --no-live  without the local Supabase passes
//   npm run hawkeye -- --module sales --only wiring,depth
//   npm run hawkeye -- --seams                   the joins between areas, flow by flow of the integration map
// In order (each writes its own file in the run's folder, and report.mjs draws whichever exist):
//   wiring   is it joined up: database functions reached, calls with a function behind them, the seams with
//            other areas, buttons with actions, ids written twice                              wiring.json
//   depth    every feature the approved plan promises, set against the code and the tests      depth.json
//   tests    the module's own browser tests, and its database tests when a local Supabase is up e2e.json, sql.json
//   live     a seeded account on a LOCAL Supabase: one figure read everywhere it is shown must be
//            the same figure, and what is typed must still be there after a reload             live-<module>.json
//   walk     its screens at 320, 390, 1280 and 1440, light and dark, with the layout checks    walk.json
//   buttons  every button on those screens pressed                                             buttons.json
// The agent (.claude/agents/hawkeye.md) then looks at the pictures, tries what no script can, gives every feature
// its verdict in agent.json and runs report.mjs again. A module is a file in modules/: see modules/sales.mjs.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { WEB } from './boot.mjs';
import { wiring } from './wiring.mjs';
import { depth } from './depth.mjs';

const has = k => process.argv.includes('--' + k);
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
/* --seams: not one module but the joins between them, followed on one seeded world (modules/seams.live.mjs).
   The checklist is the integration map; every check names the flow it proves. Rerun after every merge. */
if (has('seams')) {
  const out = path.resolve(arg('out', path.join(WEB, 'qa-out')));
  const r = spawnSync(
    'node',
    [
      path.join(WEB, 'test/qa/modules/seams.live.mjs'),
      '--out',
      out,
      ...(has('no-build') ? ['--no-build'] : []),
      ...(has('no-screens') ? ['--no-screens'] : []),
    ],
    { cwd: WEB, stdio: 'inherit' },
  );
  process.exit(r.status || 0);
}
const name = arg('module', '');
if (!name || !fs.existsSync(path.join(WEB, 'test/qa/modules', name + '.mjs'))) {
  const all = fs
    .readdirSync(path.join(WEB, 'test/qa/modules'))
    .filter(f => /^[\w-]+\.mjs$/.test(f) && !f.includes('.live.'))
    .map(f => f.replace('.mjs', ''));
  console.error(`Say which module: npm run hawkeye -- --module <${all.join(' | ')}>`);
  process.exit(2);
}
const { default: mod } = await import(`./modules/${name}.mjs`);
const out = path.resolve(arg('out', path.join(WEB, 'qa-out')));
fs.mkdirSync(out, { recursive: true });
const only = arg('only', '').split(',').filter(Boolean);
const want = k => (only.length ? only.includes(k) : !has('no-' + k));
const save = (f, data) => fs.writeFileSync(path.join(out, f), JSON.stringify(data, null, 1));
const node = (file, args, opts = {}) => {
  console.log(`\n== ${file} ${args.join(' ')}`);
  return spawnSync('node', [path.join(WEB, 'test/qa', file), ...args, '--out', out], {
    cwd: WEB,
    stdio: 'inherit',
    ...opts,
  });
};
const SUPA = path.resolve(WEB, '../supabase');
/* is a local Supabase answering? Never the live project: the address must be this machine's */
const localUp = () => {
  const r = spawnSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: SUPA, encoding: 'utf8' });
  const m = /API_URL="?(http:\/\/(?:127\.0\.0\.1|localhost):\d+)/.exec(r.stdout || '');
  return r.status === 0 && !!m;
};

if (want('wiring')) {
  const w = wiring(mod);
  save('wiring.json', w);
  const bad = w.functions.filter(f => f.state !== 'used');
  console.log(
    `Wiring: ${w.functions.length} database functions, ${bad.length} not reached; ${w.seams.filter(s => !s.ok).length} of ${w.seams.length} seams not joined; ${w.missing.length} calls with no function; ${w.deadButtons.length} buttons with no action; ${w.twinIds.length} ids written twice`,
  );
}
if (want('depth')) {
  const d = depth(mod);
  save('depth.json', d);
  const c = d.counts;
  console.log(
    `Depth: ${c.features} features in the plan: ${c.held} there and tested, ${c.untested} there with no test, ${c.part} partly there, ${c.noCode} not in the code, ${c.later} for later`,
  );
}
if (!has('no-build') && ['tests', 'walk', 'buttons'].some(want))
  spawnSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: WEB, stdio: 'inherit' });
if (want('tests')) {
  const e2e = (mod.e2e || []).filter(t => fs.existsSync(path.join(WEB, 'test/browser', t + '.e2e.mjs')));
  if (e2e.length) node('e2e.mjs', ['--tests', e2e.join(',')]);
}
const up = (want('live') || want('tests')) && !has('no-live') && localUp();
if (want('tests') && (mod.sqlTests || []).length) {
  const pkg = JSON.parse(fs.readFileSync(path.join(SUPA, 'package.json'), 'utf8')).scripts || {};
  const results = [];
  for (const t of mod.sqlTests) {
    if (!pkg[t]) results.push({ test: t, state: 'absent', note: 'no such script on this branch' });
    else if (!up)
      results.push({ test: t, state: 'not-run', note: 'no local Supabase is running (cd supabase && npm run start)' });
    else {
      const r = spawnSync('npm', ['run', '-s', t], { cwd: SUPA, encoding: 'utf8', timeout: 10 * 60 * 1000 });
      results.push({
        test: t,
        state: r.status === 0 ? 'passed' : 'failed',
        note: r.status === 0 ? '' : ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-6).join(' | '),
      });
    }
    console.log(`sql  ${results.at(-1).state.padEnd(8)} ${t}`);
  }
  save('sql.json', { at: new Date().toISOString(), results });
}
if (want('live') && mod.live) {
  if (!up) {
    save(`live-${mod.id}.json`, {
      at: new Date().toISOString(),
      notRun: 'No local Supabase is running, so nothing was seeded and no figure was followed across the screens.',
      ledger: [],
      trips: [],
      notes: [],
    });
    console.log('Live pass not run: start a local Supabase first (cd supabase && npm run start).');
  } else node(mod.live, []);
}
if (want('walk') && (mod.screens || []).length)
  node('walk.mjs', [
    '--screens',
    mod.screens.join(','),
    '--widths',
    arg('widths', '320,390,1280,1440'),
    '--themes',
    arg('themes', 'light,dark'),
  ]);
if (want('buttons') && (mod.screens || []).length)
  node('buttons.mjs', ['--screens', mod.screens.join(','), '--widths', '1440,390', '--max', '60']);
save('module.json', {
  id: mod.id,
  name: mod.name || mod.id,
  plan: mod.plan || '',
  scope: mod.scope || '',
  research: mod.research || '',
});
node('report.mjs', []);
console.log(`\nDone. Results in ${out}. Hawkeye now looks at the pictures, tries each feature and writes agent.json.`);
