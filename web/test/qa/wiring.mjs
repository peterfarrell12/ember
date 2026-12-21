// Hawkeye's wiring check: is what was built joined up, read from the code without running anything.
// It answers the questions a screen walk cannot: is a database function called by anything, does every call the
// app makes have a function behind it, does every button have an action and every action a button, and does the
// page that should read another area's figures really read them (the "seams" a module names).
//   node test/qa/wiring.mjs --module sales [--out qa-out]     writes wiring.json
// A finding here is a lead, like the layout checks: the agent opens the file and confirms it before reporting it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const read = f => fs.readFileSync(f, 'utf8');
const walk = (dir, keep, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('dist') || e.name === 'qa-out') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, keep, out);
    else if (keep.test(e.name)) out.push(p);
  }
  return out;
};
const rel = f => path.relative(ROOT, f);
const lineOf = (text, i) => text.slice(0, i).split('\n').length;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* every function the migrations leave standing, with where it was last written, who may call it and whether a
   trigger or the schedule runs it */
export function sqlFunctions(root = ROOT) {
  const dir = path.join(root, 'supabase/migrations');
  const files = fs
    .readdirSync(dir)
    .filter(f => f.endsWith('.sql'))
    .sort();
  const fns = {};
  const bodies = [];
  for (const f of files) {
    const text = read(path.join(dir, f));
    bodies.push({ f, text });
    for (const m of text.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)"?\s*\(/gi)) {
      const tail = text.slice(m.index, m.index + 1500);
      fns[m[1]] = {
        name: m[1],
        file: f,
        line: lineOf(text, m.index),
        trigger: /returns\s+trigger/i.test(tail.split(/\bas\s+\$/i)[0] || ''),
        grants: (fns[m[1]] && fns[m[1]].grants) || new Set(),
      };
    }
    for (const m of text.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?(?:public\.)?"?(\w+)"?/gi)) {
      // dropped and written again in the same file is a change of shape, not a removal
      const again = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?"?${m[1]}"?\\s*\\(`, 'i');
      if (!again.test(text.slice(m.index))) delete fns[m[1]];
    }
    for (const m of text.matchAll(/grant\s+execute\s+on\s+function\s+(?:public\.)?"?(\w+)"?[^;]*?\bto\s+([^;]+);/gi))
      if (fns[m[1]]) for (const r of m[2].split(',')) fns[m[1]].grants.add(r.trim());
    for (const m of text.matchAll(
      /revoke\s+(?:all|execute)[^;]*?on\s+function\s+(?:public\.)?"?(\w+)"?[^;]*?\bfrom\s+([^;]+);/gi,
    ))
      if (fns[m[1]]) for (const r of m[2].split(',')) fns[m[1]].grants.delete(r.trim());
  }
  return { fns, bodies };
}

/* where each database function is called from: the app, the server functions, the website, other SQL, tests */
function callers(root, names) {
  const app = walk(path.join(root, 'web/src'), /\.(js|mjs|ts)$/).concat(walk(path.join(root, 'web'), /^[\w-]+\.html$/));
  const server = walk(path.join(root, 'supabase/functions'), /\.(js|mjs|ts)$/);
  const site = walk(path.join(root, 'site/src'), /\.(js|mjs|ts)$/).concat(
    walk(path.join(root, 'site/public'), /\.js$/),
  );
  const tests = walk(path.join(root, 'supabase/tests'), /\.(sql|mjs|js)$/).concat(
    walk(path.join(root, 'web/test'), /\.(mjs|js)$/),
  );
  const use = Object.fromEntries(names.map(n => [n, { app: [], server: [], site: [], sql: [], tests: [] }]));
  const scan = (files, key, quoted) => {
    for (const f of files) {
      const text = read(f);
      for (const n of names) {
        if (!text.includes(n)) continue;
        // in code a function is named as a string ('sales_home'); in a test any mention counts
        const re = quoted ? new RegExp(`['"\`/]${esc(n)}['"\`?]`) : new RegExp(`\\b${esc(n)}\\b`);
        if (re.test(text)) use[n][key].push(rel(f));
      }
    }
  };
  scan(app, 'app', true);
  scan(server, 'server', true);
  scan(site, 'site', true);
  scan(tests, 'tests', false);
  return use;
}

/* a function used inside other SQL: a call in another function's body, a trigger, the schedule, a policy */
function sqlUses(bodies, names) {
  const use = Object.fromEntries(names.map(n => [n, []]));
  const own =
    /^\s*(create\s+(or\s+replace\s+)?function|grant\b|revoke\b|drop\s+function|comment\s+on\s+function|alter\s+function)/i;
  for (const { f, text } of bodies) {
    const lines = text.split('\n');
    for (const n of names) {
      if (!text.includes(n)) continue;
      const re = new RegExp(`\\b${esc(n)}\\s*\\(`);
      if (lines.some(l => !own.test(l) && !/^\s*--/.test(l) && re.test(l))) use[n].push(f);
    }
  }
  return use;
}

/* the app's own doors to the database (coaching.js: `salesHome: () => rpc('sales_home', {})`) and whether any
   screen walks through them */
function wrappers(root) {
  const f = path.join(root, 'web/src/app/coaching.js');
  if (!fs.existsSync(f)) return [];
  const text = read(f);
  const src = walk(path.join(root, 'web/src'), /\.(js|mjs)$/).map(p => ({ p, text: read(p) }));
  const out = [];
  for (const m of text.matchAll(/\brpc\(\s*['"](\w+)['"]/g)) {
    const before = text.slice(0, m.index);
    const keys = [...before.matchAll(/\n {2,6}(?:async\s+)?(\w+)\s*(?::|\()/g)];
    const key = keys.length ? keys[keys.length - 1][1] : '';
    if (!key || ['if', 'for', 'while', 'return', 'const', 'let', 'await', 'catch', 'try', 'rpc'].includes(key))
      continue;
    const re = new RegExp(`\\.${esc(key)}\\b`);
    const users = src.filter(s => re.test(s.text) && !(s.p === f && !new RegExp(`\\.${esc(key)}\\(`).test(s.text)));
    out.push({
      key,
      fn: m[1],
      line: lineOf(text, m.index),
      used: users.map(u => rel(u.p)).filter(p => !p.endsWith('coaching.js')),
    });
  }
  return out;
}

/* buttons and the actions behind them */
function actions(root, files) {
  const dir = path.join(root, 'web/src');
  const all = walk(dir, /\.(js|mjs)$/)
    .concat(walk(path.join(root, 'web'), /^[\w-]+\.html$/))
    .map(p => ({ p, text: read(p) }));
  const defined = new Map();
  for (const s of all)
    for (const m of s.text.matchAll(/\b(?:A|I)\.(\w+)\s*=(?!=)/g))
      if (!defined.has(m[1])) defined.set(m[1], { file: rel(s.p), line: lineOf(s.text, m.index) });
  // actions declared together: Object.assign(A, { name() {}, other: () => {} })
  for (const s of all)
    for (const m of s.text.matchAll(/Object\.assign\(\s*(?:A|I)\s*,\s*\{([\s\S]*?)\n\}\s*\)/g))
      for (const k of m[1].matchAll(/\n\s{1,4}(?:async\s+)?(\w+)\s*(?::|\()/g))
        if (!defined.has(k[1])) defined.set(k[1], { file: rel(s.p), line: lineOf(s.text, m.index) });
  const mine = all.filter(s => !files || files.includes(path.basename(s.p)));
  const dead = [],
    idle = [];
  for (const s of mine) {
    for (const m of s.text.matchAll(/data-act="(\w+)"/g))
      if (!defined.has(m[1])) dead.push({ act: m[1], file: rel(s.p), line: lineOf(s.text, m.index) });
    for (const m of s.text.matchAll(/\bA\.(\w+)\s*=(?!=)/g)) {
      const name = m[1];
      const re = new RegExp(
        `(data-act=["']?${esc(name)}\\b|\\bA\\.${esc(name)}\\b(?!\\s*=[^=])|['"\`]${esc(name)}['"\`])`,
      );
      const usedBy = all.some(o => {
        const t = o.p === s.p ? o.text.slice(0, m.index) + o.text.slice(m.index + m[0].length) : o.text;
        return re.test(t);
      });
      if (!usedBy) idle.push({ act: name, file: rel(s.p), line: lineOf(s.text, m.index) });
    }
  }
  const key = x => x.act + x.file;
  const uniq = l => [...new Map(l.map(x => [key(x), x])).values()];
  return { dead: uniq(dead), idle: uniq(idle) };
}

/* the same id written twice in one screen's files: two fields with one id means the second is never read
   (the fee that said Saved and kept the old figure was this) */
function twinIds(root, files) {
  const dir = path.join(root, 'web/src/app');
  const seen = {};
  for (const f of files || []) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p) || !f.endsWith('.js')) continue;
    const text = read(p);
    for (const m of text.matchAll(/\bid="([A-Za-z][\w-]*)"/g))
      (seen[m[1]] = seen[m[1]] || []).push({ file: 'web/src/app/' + f, line: lineOf(text, m.index) });
  }
  return Object.entries(seen)
    .filter(([, at]) => at.length > 1)
    .map(([id, at]) => ({ id, at }));
}

/** Everything above for one module (see modules/<name>.mjs for the shape). */
export function wiring(mod, root = ROOT) {
  const { fns, bodies } = sqlFunctions(root);
  const mine = Object.values(fns).filter(f => (mod.sql || []).some(p => f.name.startsWith(p)));
  const names = mine.map(f => f.name);
  const use = callers(root, names);
  const inSql = sqlUses(bodies, names);
  const wraps = wrappers(root);
  const functions = mine.map(f => {
    const u = use[f.name];
    const w = wraps.filter(x => x.fn === f.name);
    const reached = u.server.length || u.site.length || inSql[f.name].length || f.trigger;
    const appCalls = u.app.length;
    const wrappedOnly =
      appCalls && w.length && w.every(x => !x.used.length) && u.app.every(a => a.endsWith('coaching.js'));
    let state = 'used';
    if (!appCalls && !reached) state = u.tests.length ? 'tests-only' : 'orphan';
    else if (wrappedOnly && !reached) state = 'never-called';
    return {
      name: f.name,
      file: f.file,
      line: f.line,
      grants: [...f.grants],
      state,
      app: u.app,
      server: u.server.concat(u.site),
      sql: inSql[f.name],
      tests: u.tests.length,
      wrapper: w.map(x => x.key),
    };
  });

  // calls the app makes to a function no migration leaves standing
  const src = walk(path.join(root, 'web/src'), /\.(js|mjs)$/).concat(
    walk(path.join(root, 'supabase/functions'), /\.(js|mjs|ts)$/),
  );
  const missing = [];
  for (const p of src) {
    const text = read(p);
    for (const m of text.matchAll(/\brpc\(\s*['"](\w+)['"]/g))
      if (!fns[m[1]] && (mod.sql || []).some(pre => m[1].startsWith(pre)))
        missing.push({ fn: m[1], file: rel(p), line: lineOf(text, m.index) });
  }

  const seams = (mod.seams || []).map(s => {
    const where = s.readers.map(r => {
      const hit = walk(path.join(root, 'web/src'), /\.(js|mjs)$/)
        .concat(walk(path.join(root, 'supabase'), /\.(js|mjs|ts|sql)$/))
        // the website's Worker reads some seams too (the page's booking button, the form's key)
        .concat(walk(path.join(root, 'site/src'), /\.(js|mjs|ts)$/))
        .filter(p => path.basename(p) === r);
      // a word in a comment is not a read: "Cash collected is Money's" once passed for Command reading the money
      const code = p =>
        read(p)
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
          .replace(/^\s*--.*$/gm, '');
      return {
        reader: r,
        found: hit.length > 0,
        reads: hit.some(p =>
          s.source.some(w =>
            new RegExp(`${/^\w/.test(w) ? '\\b' : ''}${esc(w)}${/\w$/.test(w) ? '\\b' : ''}`).test(code(p)),
          ),
        ),
      };
    });
    return { ...s, where, ok: where.some(w => w.reads) };
  });

  // a module names its files by how they start under web/src ("app/08vz-sales"), so a file added later is counted
  const files = !mod.files
    ? null
    : walk(path.join(root, 'web/src'), /\.(js|mjs)$/)
        .filter(p => mod.files.some(pre => path.relative(path.join(root, 'web/src'), p).startsWith(pre)))
        .map(p => path.basename(p));
  const acts = actions(root, files);
  const out = {
    module: mod.id,
    at: new Date().toISOString(),
    functions,
    counts: {
      functions: functions.length,
      orphan: functions.filter(f => f.state === 'orphan').length,
      testsOnly: functions.filter(f => f.state === 'tests-only').length,
      neverCalled: functions.filter(f => f.state === 'never-called').length,
    },
    missing,
    seams,
    deadButtons: acts.dead,
    idleActions: acts.idle,
    files: files || [],
    twinIds: twinIds(root, files),
  };
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k, d) => {
    const i = process.argv.indexOf('--' + k);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const { default: mod } = await import(`./modules/${arg('module', 'sales')}.mjs`);
  const r = wiring(mod);
  const out = path.resolve(arg('out', 'qa-out'));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'wiring.json'), JSON.stringify(r, null, 1));
  const bad = r.functions.filter(f => f.state !== 'used');
  console.log(
    `${r.counts.functions} database functions for ${mod.id}: ${bad.length} not reached by the app or the server`,
  );
  for (const f of bad) console.log(`  ${f.state.padEnd(12)} ${f.name}  (${f.file}:${f.line})`);
  for (const m of r.missing)
    console.log(`  MISSING      ${m.fn} is called at ${m.file}:${m.line} and no migration defines it`);
  for (const s of r.seams) console.log(`  ${s.ok ? 'joined ' : 'NOT JOINED'}   ${s.name}`);
  for (const d of r.deadButtons) console.log(`  dead button  ${d.act}  (${d.file}:${d.line})`);
  console.log(
    `  ${r.idleActions.length} actions nothing presses, ${r.twinIds.length} ids written more than once (see wiring.json)`,
  );
}
