// Which screens, workflows and browser tests a branch touches, worked out from the files it changes against
// Cabbage (claude/sharp-babbage-2x2bk6), and whether it touches anything a product tour points at.
//   node test/qa/changed.mjs [--base origin/claude/sharp-babbage-2x2bk6]   prints JSON
import { execSync } from 'node:child_process';
import path from 'node:path';
import { COACH_SCREENS } from './screens.mjs';
import { COACH_E2E } from './e2e.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
// files every screen depends on: a change to one of these is a change to everything
const EVERYWHERE = ['style.css', '01-core.js', '03-ui.js', '04-flows.js', 'index.html', 'fonts.css', 'nav.css'];
// which browser test covers which area
const E2E_OF = {
  Dashboard: ['dash'],
  Clients: ['desk', 'migrate'],
  "A client's page": ['client', 'nutrition', 'progress', 'calendar'],
  Messages: ['messages'],
  'Check-ins and Forms': ['forms', 'desk'],
  Library: ['library'],
  Tours: ['tour'],
  Settings: ['switch'],
};

export function changed(base = 'origin/claude/sharp-babbage-2x2bk6') {
  const files = execSync(`git diff --name-only ${base}...HEAD`, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const names = files.map(f => path.basename(f));
  const all = names.some(n => EVERYWHERE.includes(n));
  const screens = COACH_SCREENS.filter(s => all || s.files.some(f => names.includes(f))).map(s => s.id);
  const areas = [...new Set(COACH_SCREENS.filter(s => screens.includes(s.id)).map(s => s.area))];
  const e2e = all ? COACH_E2E : [...new Set(areas.flatMap(a => E2E_OF[a] || []))];
  // tours: a data-tour name added, removed or moved, or a screen with tour names changed
  const diff = execSync(`git diff ${base}...HEAD -- :/web/src`, { encoding: 'utf8', maxBuffer: 64 << 20 });
  const tourLines = diff.split('\n').filter(l => /^[+-][^+-]/.test(l) && /data-tour=/.test(l));
  const tourNames = [...new Set(tourLines.flatMap(l => [...l.matchAll(/data-tour="([^"$]+)"/g)].map(m => m[1])))];
  const tourFiles = files.filter(f => /tours\.js|08zt-tour\.js|tour\.css/.test(f));
  const screensWithTours = execSync(`git grep -l "data-tour=" HEAD -- :/web/src/app`, { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map(l => path.basename(l.split(':').pop()));
  const touchedTourScreens = names.filter(n => screensWithTours.includes(n));
  return {
    base,
    files,
    everything: all,
    screens,
    areas,
    e2e,
    tours: {
      names: tourNames,
      tourFiles,
      touchedTourScreens,
      check: !!(tourNames.length || tourFiles.length || touchedTourScreens.length),
    },
  };
}
if (import.meta.url === `file://${process.argv[1]}`)
  console.log(JSON.stringify(changed(arg('base', undefined)), null, 1));
