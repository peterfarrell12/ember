// Builds the source of the app as one module.
//
// Two kinds of file live in src/app:
//  - real ES modules (the names in MODULES). They import only from each other.
//  - the numbered files, which still share one scope, exactly as in the prototype: they are joined
//    in name order inside a single function, so every file can use what any other declares.
// The joined code gets the modules' exports as ordinary imports. A numbered file leaves the join by
// becoming a module and being added to MODULES; when no numbered files are left, this file goes away.
import fs from 'node:fs';
import path from 'node:path';
import * as espree from 'espree';

export const MODULES = [
  'util.js',
  'features.js',
  'traindata.js',
  'exercises.js',
  'merge.js',
  'docsync.js',
  'outgoing.js',
  'backend-supabase.js',
  'auth.js',
  'ai-tasks.js',
  'ai-server.js',
  'dictation.js',
  'scanner.js',
  'product-server.js',
  'errors.js',
  'report.js',
  'native.js',
  'reminders.js',
  'squads.js',
  'importer.js',
  'roadmap.js',
  'recipe-server.js',
  'native-dictation.js',
  'voicelog.js',
  'coaching.js',
  'onboarding.js',
  'health.js',
  'whoop.js',
  'strava.js',
  'pay.js',
  'plans.js',
  'formdraft.js',
  'formtalk.js',
  'progtalk.js',
  'libask.js',
  'usage.js',
  'bell.js',
  'command.js',
  'attention.js',
  'firstdays.js',
  'clientlife.js',
  'migrate.js',
  'habits.js',
  'habittalk.js',
  'automations.js',
  'ai-limits.js',
  'ask.js',
  'aitrust.js',
  'aimemory.js',
  'addclient.js',
  'terms.js',
  'moneyday.js',
  'moneycards.js',
  'payimport.js',
  'packages.js',
  'phasetalk.js',
  'groups.js',
  'challenges.js',
  'calplan.js',
  'calview.js',
  'nutriflow.js',
  'library.js',
  'several.js',
  'mealplan.js',
  'mealread.js',
  'ckweeks.js',
  'ckreview.js',
  'ckqueue.js',
  'cksched.js',
  'myck.js',
  'ckareas.js',
  'recovery.js',
  'coachstart.js',
  'coachsetup.js',
  'widgets.js',
  'contextread.js',
  'context.js',
  'callroom.js',
  'callui.js',
  'share.js',
  'photoread.js',
  'depthmeasure.js',
  'tours.js',
  'depthcam.js',
  'density.js',
  'cycle.js',
  'cyclehealth.js',
  'shortcuts.js',
  'typedmeal.js',
  'business.js',
  'push.js',
  'mailsender.js',
  'casts.js',
  'campaigns.js',
  'marketing.js',
  'refer.js',
  'sets.js',
  'content.js',
  'promos.js',
  'brief.js',
  'formlink.js',
  'links.js',
  'autosave.js',
  'cookbook.js',
  'airecipe.js',
  'devices.js',
  'foodhealth.js',
  'roadplan.js',
  'progplan.js',
  'workout.js',
  'race.js',
  'raceplan.js',
  'team.js',
  'salescalls.js',
  'salesclose.js',
  'salesreport.js',
  'salesai.js',
  'salestidy.js',
  'salesnext.js',
  'salesone.js',
  'salesnew.js',
  'salesin.js',
  'salesbeyond.js',
  'salesafter.js',
  'contacts.js',
  'areahelp.js',
  'cmyhome.js',
  'sales.js',
  'calfeed.js',
  'myprogress.js',
  'bizkpi.js',
  'webpage.js',
  'pagedraft.js',
  'sitepreview.js',
  'pdfdoc.js',
  'freebie.js',
  'capture.js',
  'connect.js',
  'later.js',
  'mfpreport.js',
  'liftimport.js',
];

export const numbered = dir =>
  fs
    .readdirSync(dir)
    .filter(f => /^0.*\.js$/.test(f))
    .sort();

/** The names a module file exports. */
export function exportsOf(file) {
  const ast = espree.parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 2023, sourceType: 'module' });
  const names = [];
  for (const node of ast.body) {
    if (node.type !== 'ExportNamedDeclaration') continue;
    const d = node.declaration;
    if (d && d.declarations) for (const v of d.declarations) names.push(v.id.name);
    else if (d && d.id) names.push(d.id.name);
    for (const s of node.specifiers || []) names.push(s.exported.name);
  }
  return names;
}

/** Where each line of the files joined one after another came from: which file, and the line in it. */
export const linesOf = paths =>
  paths.flatMap((f, i) =>
    fs
      .readFileSync(f, 'utf8')
      .split('\n')
      .map((_, l) => [i, l]),
  );

/** Whether the code uses a name (`x.name` is somebody else's, `...name` is it). */
export const uses = (code, name) =>
  new RegExp('(?<![\\w$]|(?<!\\.\\.)\\.)' + name.replace(/\$/g, '\\$') + '(?![\\w$])').test(code);

/**
 * @param {string} dir src/app
 * @param {{ banners?: boolean, importPath?: (file: string) => string }} [opts]
 */
export function appSource(dir, opts = {}) {
  const files = numbered(dir);
  const body = files
    .map(f => (opts.banners ? `/* ==== ${f} ==== */\n` : '') + fs.readFileSync(path.join(dir, f), 'utf8'))
    .join('\n');
  const imports = MODULES.map(m => {
    const file = path.join(dir, m);
    // only the names the joined code uses, so the lint pass does not report the rest as unused
    const names = exportsOf(file).filter(n => uses(body, n));
    return `import { ${names.join(', ')} } from ${JSON.stringify(opts.importPath ? opts.importPath(file) : file)};`;
  }).join('\n');
  const head = imports + '\n(() => {\n',
    paths = files.map(f => path.join(dir, f));
  return {
    code: head + body + '\n})();\n',
    files: paths,
    from: [
      ...head
        .split('\n')
        .slice(1)
        .map(() => null),
      ...linesOf(paths),
    ],
  };
}
