// Hawkeye's depth check: every feature the approved plan (and the research report) promises, set against the
// code. A module lists its features in modules/<name>.mjs, each with the evidence that would show it exists:
//   src:  a pattern that must be somewhere in web/src (a screen, an action, a rule)
//   sql:  a pattern that must be in a migration (a table, a column, a function)
//   fn:   a pattern that must be in a server function
//   test: a pattern that must be in a test (web/test or supabase/tests), so the feature is not only written but held
// What comes back for each feature is where it stands on paper:
//   no-code    nothing the plan names is in the code                     (reported as Missing)
//   part       some of its evidence is there and some is not             (reported as Thin, with what is absent)
//   untested   it is all there, and no test names it                     (a lead: check it by hand)
//   held       it is there and a test holds it
// This is only the paper check. The agent then opens each feature on the screen and gives the verdict a person
// would: Works, Works with gaps, Thin, Broken, Missing, Off on purpose, or Not tested.
//   node test/qa/depth.mjs --module sales [--out qa-out]     writes depth.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const PLACES = {
  src: [
    ['web/src', /\.(js|mjs|css|html)$/],
    ['web', /^[\w-]+\.html$/],
    ['site/src', /\.(js|mjs)$/],
  ],
  sql: [['supabase/migrations', /\.sql$/]],
  fn: [['supabase/functions', /\.(js|mjs|ts)$/]],
  test: [
    ['web/test', /\.(mjs|js|json)$/],
    ['supabase/tests', /\.(sql|mjs|js)$/],
  ],
};
const walk = (dir, keep, out = [], top = true) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('dist') || e.name === 'qa-out' || e.name === 'golden') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!(top && keep.source.startsWith('^[\\w-]+\\.html'))) walk(p, keep, out, false);
    } else if (keep.test(e.name)) out.push(p);
  }
  return out;
};
const cache = {};
const texts = (kind, root) =>
  (cache[kind + root] =
    cache[kind + root] ||
    PLACES[kind]
      .flatMap(([d, keep]) => walk(path.join(root, d), keep))
      .map(p => ({ p: path.relative(root, p), text: fs.readFileSync(p, 'utf8') })));

export function depth(mod, root = ROOT) {
  const features = (mod.features || []).map(f => {
    const ev = [];
    for (const e of f.evidence || []) {
      const i = e.indexOf(':'),
        kind = e.slice(0, i),
        pat = e.slice(i + 1);
      if (!PLACES[kind]) throw new Error(`${mod.id}: feature "${f.name}" has evidence of an unknown kind: ${e}`);
      const re = new RegExp(pat);
      const hit = texts(kind, root).find(t => re.test(t.text));
      ev.push({ kind, pat, found: !!hit, file: hit ? hit.p : '' });
    }
    const code = ev.filter(e => e.kind !== 'test'),
      tests = ev.filter(e => e.kind === 'test');
    const have = code.filter(e => e.found).length;
    let paper = 'held';
    if (f.later) paper = 'later';
    else if (!code.length && !tests.length) paper = 'unlisted';
    else if (code.length && !have) paper = 'no-code';
    else if (have < code.length) paper = 'part';
    else if (!tests.some(e => e.found)) paper = 'untested';
    return { ...f, evidence: ev, paper, absent: ev.filter(e => !e.found).map(e => `${e.kind}:${e.pat}`) };
  });
  const count = k => features.filter(f => f.paper === k).length;
  return {
    module: mod.id,
    plan: mod.plan || '',
    at: new Date().toISOString(),
    counts: {
      features: features.length,
      held: count('held'),
      untested: count('untested'),
      part: count('part'),
      noCode: count('no-code'),
      later: count('later'),
      unlisted: count('unlisted'),
    },
    features,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const { default: mod } = await import(`./modules/${arg('module', 'sales')}.mjs`);
  const r = depth(mod);
  const out = path.resolve(arg('out', 'qa-out'));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'depth.json'), JSON.stringify(r, null, 1));
  console.log(
    `${r.counts.features} features in the plan for ${mod.id}: ${r.counts.held} there and held by a test, ${r.counts.untested} there with no test, ${r.counts.part} partly there, ${r.counts.noCode} with nothing in the code, ${r.counts.later} for later`,
  );
  for (const f of r.features.filter(x => ['no-code', 'part', 'unlisted'].includes(x.paper)))
    console.log(`  ${f.paper.padEnd(8)} ${f.name}${f.absent.length ? '  :: absent ' + f.absent.join('  ') : ''}`);
}
