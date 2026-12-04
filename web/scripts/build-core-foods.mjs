#!/usr/bin/env node
/* Builds web/data/foods-core.json from web/data/core-foods.txt.

   The core list is the foods people cook with, under plain names, with raw and cooked joined as one food.
   Every figure is copied from the row the list names: the UK government's food tables first
   (web/data/foods-uk.json), then USDA FoodData Central (prototype/app/foods-generic.json). Nothing is typed in
   or worked out here, and a name that matches no row stops the build.

       node web/scripts/build-core-foods.mjs          writes the file
       node web/scripts/build-core-foods.mjs --check  fails if the file is not what the list would build

   Each food: [name, group, other words, forms]. Each form: [label, opens first (1 or 0), the source row's name,
   source letter, kcal, protein, carbohydrate, fat, fibre, sugars, saturates, sodium mg, portions, vitamins and
   minerals or null], per 100 g, the same figures and order as the lists they came from. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '../data/core-foods.txt');
const OUT = path.join(here, '../data/foods-core.json');
export const GROUPS = {
  meat: 'Meat and poultry',
  fish: 'Fish',
  egg: 'Eggs and dairy',
  veg: 'Vegetables and herbs',
  potato: 'Potatoes',
  grain: 'Rice and grains',
  pasta: 'Pasta and noodles',
  bread: 'Bread and flour',
  pulse: 'Beans and pulses',
  fruit: 'Fruit',
  nut: 'Nuts and seeds',
  oil: 'Oils and basics',
  snack: 'Snacks and drinks',
  out: 'Takeaway and deli',
};

/* "1 egg:50, 2 eggs, scrambled:120": a label may hold a comma, so a portion ends at its weight. */
const ports = s => {
  const out = [];
  let rest = s.trim();
  while (rest) {
    const m = rest.match(/^(.+?):\s*([\d.]+)\s*(?:,\s*|$)/);
    if (!m || !(Number(m[2]) > 0)) throw new Error('bad portion "' + rest + '"');
    out.push([m[1].trim(), Number(m[2])]);
    rest = rest.slice(m[0].length);
  }
  return out;
};

export function build(text, uk, usda) {
  const rows = new Map();
  // the UK tables first; among USDA rows the lab-analysed ones (N), then the survey list (F), then the older reference (S)
  for (const letter of ['S', 'F', 'N']) for (const r of usda) if (r[10] === letter) rows.set(r[0], r);
  for (const r of uk) rows.set(r[0], r);
  const out = [],
    errors = [],
    names = new Set();
  text.split('\n').forEach((line, n) => {
    if (!line.trim() || line.startsWith('#')) return;
    const at = 'line ' + (n + 1) + ': ';
    const cells = line.split('|').map(x => x.trim());
    if (cells.length < 4) return errors.push(at + 'needs group | name | other words | forms');
    const [group, name, also, forms, general = ''] = cells;
    if (!GROUPS[group]) errors.push(at + 'unknown group "' + group + '"');
    if (names.has(name)) errors.push(at + 'a second "' + name + '"');
    names.add(name);
    let shared = [];
    try {
      shared = general ? ports(general) : [];
    } catch (e) {
      errors.push(at + e.message);
    }
    const fs_ = forms.split(' ; ').map(f => {
      let own = null;
      const m = f.match(/\{([^}]*)\}\s*$/);
      if (m) {
        try {
          own = ports(m[1]);
        } catch (e) {
          errors.push(at + e.message);
        }
        f = f.slice(0, m.index).trim();
      }
      const eq = f.indexOf('=');
      let label = f.slice(0, eq).trim();
      const first = label.startsWith('*');
      if (first) label = label.slice(1);
      const from = f.slice(eq + 1).trim();
      const r = rows.get(from);
      if (!r) {
        errors.push(at + 'no row named "' + from + '"');
        return null;
      }
      return [
        label,
        first ? 1 : 0,
        r[0],
        r[10],
        r[1],
        r[2],
        r[3],
        r[4],
        r[5],
        r[6],
        r[7],
        r[8],
        own || shared,
        r[12] || null,
      ];
    });
    if (fs_.some(f => !f)) return;
    if (fs_.filter(f => f[1]).length !== 1) errors.push(at + '"' + name + '" needs exactly one form marked *');
    if (fs_.length > 1 && fs_.some(f => !f[0])) errors.push(at + '"' + name + '" has a form with no label');
    out.push([
      name,
      group,
      also
        .split(',')
        .map(x => x.trim().toLowerCase())
        .filter(Boolean),
      fs_,
    ]);
  });
  if (errors.length) throw new Error('core-foods.txt:\n  ' + errors.join('\n  '));
  return out;
}

const read = p => JSON.parse(fs.readFileSync(path.join(here, p), 'utf8'));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const made =
    JSON.stringify(
      build(
        fs.readFileSync(SRC, 'utf8'),
        read('../data/foods-uk.json'),
        read('../../prototype/app/foods-generic.json'),
      ),
    ) + '\n';
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== made) {
      console.error('foods-core.json is out of date: run node web/scripts/build-core-foods.mjs');
      process.exit(1);
    }
    console.log('foods-core.json is up to date');
  } else {
    fs.writeFileSync(OUT, made);
    const list = JSON.parse(made);
    console.log(
      `${list.length} core foods, ${list.reduce((s, f) => s + f[3].length, 0)} forms, ${Math.round(made.length / 1024)} KB -> ${OUT}`,
    );
  }
}
