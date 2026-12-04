// Writes src/app/density-data.js from data/densities.txt and USDA's household measures in
// prototype/app/foods-generic.json. See data/densities.txt for what is listed and why.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CUP_ML = 236.588; // one US cup, the measure USDA's figures are for

export function densityRows() {
  const foods = JSON.parse(fs.readFileSync(path.join(here, '../../prototype/app/foods-generic.json'), 'utf8'));
  const byName = new Map(foods.map(r => [r[0], r]));
  const out = [];
  for (const line of fs.readFileSync(path.join(here, '../data/densities.txt'), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const cut = line.lastIndexOf('|'),
      cut0 = line.lastIndexOf('|', cut - 1);
    const pattern = line.slice(0, cut0),
      name = line.slice(cut0 + 1, cut),
      measure = line.slice(cut + 1);
    new RegExp(pattern); // a bad pattern stops the build
    const row = byName.get(name);
    if (!row) throw new Error('densities.txt: no USDA row named "' + name + '"');
    const m = (row[9] || []).find(p => p[0] === measure);
    if (!m || !(m[1] > 0)) throw new Error('densities.txt: "' + name + '" has no measure "' + measure + '"');
    out.push([pattern, Math.round((m[1] / CUP_ML) * 1000) / 1000, name, measure, m[1]]);
  }
  return out;
}

export function densitySource() {
  return (
    '// @ts-check\n// Written by build/densities.mjs from data/densities.txt. Do not edit: change the list and run it again.\n' +
    '// Each line: the pattern a food name must match, grams per millilitre, and where the figure is from: the USDA\n' +
    '// row, its cup measure and the grams USDA gives for it.\n/** @type {[string, number, string, string, number][]} */\nexport const DENSITY_ROWS = [\n' +
    densityRows()
      .map(r => '  ' + JSON.stringify(r) + ',')
      .join('\n') +
    '\n];\n'
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(path.join(here, '../src/app/density-data.js'), densitySource());
  console.log('wrote src/app/density-data.js');
}
