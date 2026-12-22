// Cuts the joined source (app-source.js) in two, so that a phone downloads what the first screen needs and draws it,
// and the rest of the app follows straight after (src/app/later.js).
//
// Nobody lists what goes where. The first part is everything that opening the app and drawing a person's five tabs
// can reach, followed name by name through the source; the second part is what is left. A name the first part uses is
// therefore always in the first part, except the few in VIEWS, DOES and ACTS: there the trail is cut on purpose, and the
// first part gets a stand-in that brings the second part in. What a tap or a typed letter does (A.x and I.x) may be
// in the second part too: 04-flows.js brings it in when it is not here yet.
//
// To move more into the second part, add a function to VIEWS (it gives back a page or a card as HTML), to DOES
// (nobody uses what it gives back) or to ACTS (an action). Nothing has to be done for a new file or a new function.
import fs from 'node:fs';
import path from 'node:path';
import * as espree from 'espree';
import * as eslintScope from 'eslint-scope';
import { MODULES, exportsOf, linesOf, numbered, uses } from './app-source.js';

export const VIEWS = [
  'cdMain',
  'coSidebar',
  'mnPageBody',
  'viewCal',
  'viewCoach',
  'viewCookbook',
  'viewDevices',
  'viewEmberAi',
  'viewGym',
  'viewMore', // this one, viewQuests, viewToday and viewTrain: the screens without an account, and the streak's page
  'viewMyBuild',
  'viewMyCk',
  'viewMySettings',
  'viewProgress',
  'viewQuests',
  'viewSeat',
  'viewShop',
  'viewToday',
  'viewTrain',
];
export const DOES = [
  'asSend',
  'bellChip',
  'calfSync',
  'cdRedrawRows',
  'coachSetupOffer',
  'coachSpaceRedraw',
  'ecRedraw',
  'openPlayer',
  'payBack',
  'pushGo',
  'renderAddList',
  'renderCal',
  'renderClient',
  'renderPlayer',
  'rsDrain',
  'rsStart',
  'rvOpen',
  'rvRedraw',
  'trmRedraw',
  'wgGo',
  'wgSync',
  'whBack',
];
/* the same for an action the first part calls by name: A.x(...) there waits for the second part */
export const ACTS = [
  'A.cgJoin',
  'A.ckFb',
  'A.coachSpace',
  'A.ecOpen',
  'A.grClient',
  'A.mpMine',
  'A.mpOpen',
  'A.payHome',
];
const ROOTS = ['boot', 'render', 'onTap', 'onInput']; // what opens the app, draws it, and answers a tap or a letter
const LIGHT = 2000; // characters: what is small enough for a button of the first screen to bring with it
const HARMLESS = ['A.tab']; // wrapped by the coach's builders, to put away what is open: nothing is, that early
const LAST = 'boot();'; // the line that opens the app: the first part's last word

/* Calls that only wait for something to happen, or hang a thing on a list: they go with whatever they use. Any other
   statement that runs by itself (reading an invitation out of the address, say) stays in the first part. */
const follows = src =>
  /^(document|window|self|matchMedia\([^)]*\)|\$\('#\w+'\))\.addEventListener\(/.test(src) ||
  /^(addEventListener|setInterval|setTimeout)\(/.test(src) ||
  /^(for \(const ev of|\[)[\s\S]*?addEventListener\(/.test(src) ||
  /^new MutationObserver/.test(src) ||
  /^Object\.assign\(/.test(src) ||
  /^[A-Za-z_$][\w$]*(\.\w+)+ = /.test(src) ||
  /^(if \(typeof \w+ !== 'undefined'\) )?[A-Z_]+\.push\(/.test(src) ||
  /^(\{|for \(const \[)/.test(src);

function walk(node, fn, parent) {
  fn(node, parent);
  for (const k of Object.keys(node)) {
    const c = node[k];
    if (Array.isArray(c)) {
      for (const x of c) if (x && x.type) walk(x, fn, node);
    } else if (c && c.type) walk(c, fn, node);
  }
}

/** The joined source as statements, each with the names it gives, uses and changes. */
function statements(body) {
  const ast = espree.parse(body, { ecmaVersion: 2024, sourceType: 'module', range: true, loc: true });
  const scope = eslintScope.analyze(ast, { ecmaVersion: 2024, sourceType: 'module' }).globalScope.childScopes[0];
  const units = ast.body.map(node => ({
    node,
    at: node.range[0],
    end: node.range[1],
    names: [],
    uses: new Set(),
    acts: new Set(),
    gives: '',
  }));
  const unitAt = pos => {
    let a = 0,
      b = units.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (units[m].at <= pos) a = m;
      else b = m - 1;
    }
    return units[a];
  };
  const home = new Map(); // a name to the statement that declares it
  for (const v of scope.variables)
    for (const d of v.defs) {
      const u = unitAt(d.name.range[0]);
      u.names.push(v.name);
      home.set(v.name, u);
    }
  const refs = []; // every use of a top-level name: which, where, and whether it is changed there
  for (const v of scope.variables)
    for (const r of v.references) {
      const u = unitAt(r.identifier.range[0]);
      u.uses.add(v.name);
      refs.push({ name: v.name, u, id: r.identifier, write: r.isWrite() && !r.init });
    }
  const table = new Set(refs.filter(r => /^[AI]$/.test(r.name)).map(r => r.id.range[0])); // A and I themselves, not a local
  const isAct = n =>
    n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && table.has(n.object.range[0]);
  const actName = n => n.object.name + '.' + n.property.name;
  const givers = new Map(); // A.x to the statements that set it
  for (const u of units) {
    const e = u.node.type === 'ExpressionStatement' && u.node.expression;
    if (!e || e.type !== 'AssignmentExpression' || !isAct(e.left)) continue;
    u.gives = actName(e.left);
    givers.set(u.gives, [...(givers.get(u.gives) || []), u]);
  }
  const shorthand = new Set(); // { X } has to be written { X: ... } when X is reached another way
  const inside = new Map(); // A.x set inside a function or a block, to the statements that do it
  for (const u of units)
    walk(u.node, n => {
      if (n.type === 'AssignmentExpression' && isAct(n.left) && actName(n.left) !== u.gives)
        inside.set(actName(n.left), [...(inside.get(actName(n.left)) || []), u]);
      if (isAct(n) && actName(n) !== u.gives) u.acts.add(actName(n));
      if (n.type === 'Property' && n.shorthand) shorthand.add(n.value.range[0]);
    });
  return { units, home, givers, inside, refs, shorthand };
}

/** @param {string} dir src/app */
export function splitSource(dir, importPath = f => f) {
  const files = numbered(dir);
  const body = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  const { units, home, givers, inside, refs, shorthand } = statements(body);
  const text = u => body.slice(u.at, u.end);
  const cut = new Set([...VIEWS, ...DOES]);
  for (const n of [...cut, ...ROOTS, ...ACTS])
    if (!home.has(n) && !givers.has(n)) throw new Error('split: there is no ' + n + ' any more');

  const first = new Set();
  /* what the first part would gain with this statement in it: the statement, and all it can reach */
  const reached = from => {
    const got = new Set(),
      todo = [from];
    while (todo.length) {
      const u = todo.pop();
      if (first.has(u) || got.has(u)) continue;
      got.add(u);
      for (const n of u.uses) if (!cut.has(n)) todo.push(home.get(n));
      for (const a of u.acts) if (!ACTS.includes(a)) todo.push(...(givers.get(a) || []));
    }
    return got;
  };
  const reach = from => reached(from).forEach(u => first.add(u));
  ROOTS.forEach(n => reach(home.get(n)));
  const plain = units.filter(
    u => !u.gives && !/^(Function|Variable|Class)Declaration$/.test(u.node.type) && text(u) !== LAST,
  );
  plain.filter(u => !follows(text(u))).forEach(reach);
  // a button or a field the first part draws works at once where what it does is small
  for (let more = true; more;) {
    more = false;
    for (const u of [...first])
      for (const [, kind, name] of text(u).matchAll(/data-(act|on)="(\w+)"/g)) {
        const id = (kind === 'act' ? 'A.' : 'I.') + name;
        if (ACTS.includes(id) || inside.has(id)) continue;
        for (const g of givers.get(id) || []) {
          const gain = reached(g);
          if (!gain.size || [...gain].reduce((n, x) => n + x.end - x.at, 0) > LIGHT) continue;
          gain.forEach(x => first.add(x));
          more = true;
        }
      }
  }
  // whatever a waiting call uses is already here: so is the call. Actions are asked after too, but not brought in.
  const all = u =>
    [...u.uses].every(n => !cut.has(n) && first.has(home.get(n))) &&
    [...u.acts].every(a => (givers.get(a) || []).every(g => first.has(g)));
  for (const u of plain) if (follows(text(u)) && all(u)) first.add(u);
  for (const n of [...cut, ...ACTS])
    if ((givers.get(n) || [home.get(n)]).some(u => first.has(u)))
      throw new Error('split: ' + n + ' is still reached another way');

  // an action set in some other way than A.x = ... (two at once, say) would go missing without a word
  const lost = [...first]
    .flatMap(u => [...u.acts])
    .filter(a => !givers.has(a) && (inside.get(a) || []).some(u => !first.has(u)));
  if (lost.length) throw new Error('split: nothing sets ' + [...new Set(lost)].join(', '));

  // an action in the first part that the second one wraps would do one thing before it is in and another after
  for (const [a, by] of inside)
    if (!HARMLESS.includes(a) && (givers.get(a) || []).some(u => first.has(u)) && by.some(u => !first.has(u)))
      throw new Error('split: ' + a + ' is in the first part and wrapped in the second');

  const open = units.filter(u => text(u) === LAST);
  if (open.length !== 1) throw new Error('split: the line that opens the app was not found');
  open.forEach(u => first.delete(u));
  const rest = units.filter(u => !first.has(u) && !open.includes(u));

  // what the second part takes from the first, and what it changes there: an imported name cannot be assigned to
  const taken = new Set(),
    changed = new Set();
  for (const r of refs)
    if (!first.has(r.u) && first.has(home.get(r.name))) {
      taken.add(r.name);
      if (r.write) changed.add(r.name);
    }
  const edits = refs
    .filter(r => r.write && changed.has(r.name) && !first.has(r.u) && !open.includes(r.u))
    .sort((a, b) => a.id.range[0] - b.id.range[0]);
  let restCode = '',
    e = 0;
  for (const u of rest) {
    let pos = u.at;
    while (e < edits.length && edits[e].id.range[0] < u.at) e++;
    for (; e < edits.length && edits[e].id.range[0] < u.end; e++) {
      const { name, id } = edits[e];
      restCode += body.slice(pos, id.range[0]) + (shorthand.has(id.range[0]) ? name + ': ' : '') + '$first.' + name;
      pos = id.range[1];
    }
    restCode += body.slice(pos, u.end) + '\n';
  }

  const importsFor = code =>
    MODULES.map(m => {
      const file = path.join(dir, m);
      const names = exportsOf(file).filter(n => uses(code, n));
      return names.length ? `import { ${names.join(', ')} } from ${JSON.stringify(importPath(file))};\n` : '';
    }).join('');
  const later = JSON.stringify(importPath(path.join(dir, 'later.js')));
  const standIns = [
    ...VIEWS.map(n => `const ${n} = $view(${JSON.stringify(n)});\n`),
    ...DOES.map(n => `const ${n} = $do(${JSON.stringify(n)});\n`),
  ].join('');
  const picked = units.filter(u => first.has(u));
  const firstCode = picked.map(u => text(u) + '\n').join('');
  const keep = [...taken].filter(n => !cut.has(n));
  const paths = files.map(f => path.join(dir, f)),
    lines = linesOf(paths);
  /* one part whole, with where each of its lines came from (for where.mjs) */
  const part = (head, list, code, tail) => ({
    code: head + code + tail,
    files: paths,
    from: [
      ...head
        .split('\n')
        .slice(1)
        .map(() => null),
      ...list.flatMap(u => lines.slice(u.node.loc.start.line - 1, u.node.loc.end.line)),
    ],
  });
  return {
    first: part(
      importsFor(firstCode) +
        `import { laterIs as $is, laterView as $view, laterDo as $do, laterAct as $act } from ${later};\n` +
        standIns,
      picked,
      firstCode,
      ACTS.map(a => `${a} = $act(() => ${a});\n`).join('') +
        `export { ${keep.join(', ')} };\n` +
        `export const $first = { ${[...changed].map(n => `get ${n}() { return ${n}; }, set ${n}(v) { ${n} = v; }`).join(', ')} };\n` +
        `$is(() => import('virtual:ember-rest'), () => S.ready && render());\n${LAST}\n`,
    ),
    rest: part(
      importsFor(restCode) +
        `import { laterHas as $has } from ${later};\n` +
        `import { $first${keep.map(n => ', ' + n).join('')} } from 'virtual:ember-app';\n`,
      rest,
      restCode,
      `$has({ ${[...cut].join(', ')} });\n`,
    ),
  };
}
