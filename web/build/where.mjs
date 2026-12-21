// Finds the line of source behind an error report.
//   npm run where -- <version> '<index-abc.js:12:345>' ['<another>' ...]
// The app is served minified, so a report can only say where in the built file it was. This builds that version
// again, in a folder of its own, with the map a normal build leaves out, and prints file:line for each place. A line
// copied whole from a report ("saveEntry index-abc.js:12:345") works as well.
import { execFileSync } from 'node:child_process';
import { SourceMap } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [version, ...places] = process.argv.slice(2);
const spots = places
  .flatMap(p => p.split('\n'))
  .map(p => p.match(/([\w.-]+\.js):(\d+):(\d+)/))
  .filter(Boolean);
if (!/^[0-9a-f]{7,40}$/.test(version || '') || !spots.length) {
  console.error("Usage: npm run where -- <version> '<index-abc.js:12:345>'");
  process.exit(1);
}
const web = fileURLToPath(new URL('..', import.meta.url)),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-where-')),
  tree = path.join(tmp, 'ember'),
  git = (...a) => execFileSync('git', a, { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] }).toString();

try {
  git('worktree', 'add', '--detach', '--quiet', tree, version);
  const at = path.join(tree, 'web');
  fs.symlinkSync(path.join(web, 'node_modules'), path.join(at, 'node_modules'));
  console.log('Building ' + version + ' again, with its map.');
  execFileSync(
    process.execPath,
    [path.join(web, 'node_modules/vite/bin/vite.js'), 'build', '--sourcemap', 'hidden', '--logLevel', 'error'],
    { cwd: at, stdio: 'inherit' },
  );
  // the numbered files are built as one: which file a line of that one came from
  const { appSource } = await import(pathToFileURL(path.join(at, 'build/app-source.js')).href),
    dir = path.join(at, 'src/app'),
    { code, files } = appSource(dir),
    joined = code.split('\n');
  let line = joined.indexOf('(() => {') + 1; // counted from 0: the first line of the first file
  const starts = files.map(f => {
    const s = { f: 'web/src/app/' + path.basename(f), at: line, n: fs.readFileSync(f, 'utf8').split('\n').length };
    line += s.n;
    return s;
  });
  const assets = path.join(at, 'dist/assets');
  for (const [, file, l, c] of spots) {
    const said = file + ':' + l + ':' + c;
    const map = path.join(assets, file + '.map');
    if (!fs.existsSync(map)) {
      console.log(said + '  is not in this build. The version or the installed packages differ from the one that ran.');
      continue;
    }
    const e = new SourceMap(JSON.parse(fs.readFileSync(map, 'utf8'))).findEntry(Number(l) - 1, Number(c) - 1);
    if (!e.originalSource) {
      console.log(said + '  could not be found in the map');
      continue;
    }
    const src = e.originalSource.includes('virtual:ember-app')
      ? starts.find(s => e.originalLine >= s.at && e.originalLine < s.at + s.n)
      : null;
    const where = src
      ? src.f + ':' + (e.originalLine - src.at + 1)
      : e.originalSource.replace(/^(\.\.\/)+/, 'web/') + ':' + (e.originalLine + 1);
    const text = src ? joined[e.originalLine].trim().slice(0, 140) : '';
    console.log(said + '  ' + where + (text ? '\n    ' + text : ''));
  }
} finally {
  try {
    git('worktree', 'remove', '--force', tree);
  } catch (e) {
    console.error('The copy could not be removed: ' + tree);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}
