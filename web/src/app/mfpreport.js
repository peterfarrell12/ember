// @ts-check
// Reading MyFitnessPal's printable diary report.
//
// MyFitnessPal's spreadsheet export is part of its paid plan and holds a total for each meal. Its website also
// makes a report anyone can open, "View Full Report (Printable)" at the foot of the Food page
// (support.myfitnesspal.com/hc/en-us/articles/360032621691, read 22 December 2026), which names every food. A
// person saves that page as a PDF, saves the page itself, or copies it: all three come here as lines of text.
//
// The report is a heading for each day, a table of foods under each meal with a TOTAL row, and a table of
// exercise. The columns are whatever that person tracks, so they are read from the table's own headings. Nothing
// is worked out or filled in: a row that cannot be read is counted as left out, and each day's foods are added up
// and set beside the report's own total, so a day that was read wrongly says so.

import { cellNum, dateReader, mealOf } from './importer.js';

/**
 * @typedef {import('./importer.js').ImportedEntry} ImportedEntry
 * @typedef {{ d: string, n: string, min: number, k: number, km: number }} Workout
 * @typedef {{ d: string, n: string, sets: number, reps: number, w: number }} StrengthRow
 * @typedef {{ kind: 'food', app: string, detail: number, entries: ImportedEntry[], skipped: number, unsure: boolean,
 *   works: Workout[], strength: StrengthRow[], off: string[] }} Report
 */

/* what a heading is called, and the figure it holds; anything else is a column to step over */
/** @type {[RegExp, string][]} */
const COLS = [
  [/^(calories|energy|kcal|cals?)$/i, 'k'],
  [/^(kilojoules|kj)$/i, 'kj'],
  [/^(carb\w*|net carbs)$/i, 'c'],
  [/^(total )?fat$/i, 'f'],
  [/^(protein|prot)$/i, 'p'],
  [/^(sodium)$/i, 'na'],
  [/^sugars?$/i, 'su'],
  [/^fib(er|re)$/i, 'fi'],
  [/^(sat(urated)?\.? fat|saturates)$/i, 'sf'],
];
const colOf = (/** @type {string} */ s) => (COLS.find(([re]) => re.test(s.trim())) || [null, 'x'])[1];
const HEAD_WORD =
  /(sat(?:urated)?\.? fat|(?:poly|mono)\S*\.? fat|trans fat|total fat|net carbs|vit(?:amin)?\.? \w{1,3}\b|\S+)/gi;
/** The columns a table's heading row names, without its first word ("Foods" or "Exercises"), or null. */
function headOf(/** @type {string} */ line) {
  const tabbed = line.includes('\t');
  const cells = tabbed ? line.split('\t').map(c => c.trim()) : line.trim().match(HEAD_WORD) || [];
  const first = /^(foods?|exercises?)$/i.test(cells[0] || '') || (tabbed && !cells[0]) ? cells.shift() : '';
  while (cells.length && !cells[cells.length - 1]) cells.pop();
  const cols = cells.map(colOf);
  if (!cols.includes('k') && !cols.includes('kj')) return null;
  if (cells.some(c => /^min(ute)?s?$/i.test(c)) || /^exercise/i.test(first || ''))
    return { food: false, cols: cells.map(c => c.toLowerCase()) };
  return cols.filter(c => 'cfp'.includes(c)).length >= 2 ? { food: true, cols } : null;
}
const VALUE = /^(-{1,2}|–|—|-?[\d.,]*\d[\d.,]*)(g|mg|mcg|µg|iu|%)?$/i;
/** the figures at the end of a line of words: how many there are, counting back from the last */
const tailOf = (/** @type {string[]} */ words) => {
  let n = 0;
  while (n < words.length && VALUE.test(words[words.length - 1 - n])) n++;
  return n;
};
const MEAL_NAME = /^(breakfast|brunch|lunch|dinner|tea|supper|snacks?|meal \d+|(morning|afternoon|evening|late).*)$/i;
const FULL_DATE = /^(?:[a-z]+,? )?(?:[a-z]{3,9}\.? \d{1,2},? \d{4}|\d{1,2} [a-z]{3,9}\.?,? \d{4}|\d{4}-\d{2}-\d{2})$/i;
const NUM_DATE = /^(?:[a-z]+,? )?(\d{1,2}[/.]\d{1,2}[/.]\d{4})$/i;
/* the foot and head a browser prints on every page */
const FURNITURE =
  /https?:\/\/|myfitnesspal\.com|^page \d+|^\d+ ?\/ ?\d+$|\d{1,2}:\d{2}( ?[ap]m)?\b.*(diary|report|fitness)/i;

/** "Tesco - Semi Skimmed Milk, 200 ml" as a brand, a name and an amount. */
export function splitFood(/** @type {string} */ text) {
  let n = text.replace(/\s+/g, ' ').trim(),
    u = '',
    b = '';
  const at = [...n.matchAll(/, ?(?=[\d.¼½¾⅓⅔]+(?:[ /.\d]|$))/g)].pop();
  if (at && at.index > 0) {
    u = n.slice(at.index + at[0].length).trim();
    n = n.slice(0, at.index).trim();
  }
  const dash = n.indexOf(' - ');
  if (dash > 0 && dash <= 40) {
    b = n.slice(0, dash).trim();
    n = n.slice(dash + 3).trim();
  }
  return { n: n.slice(0, 80), b: b.slice(0, 40), u: u.slice(0, 40) };
}

/** Is this text MyFitnessPal's report? */
export const isReport = (/** @type {string} */ text) => {
  const lines = String(text || '').split(/\r?\n/);
  let date = false,
    head = false;
  for (const l of lines) {
    const t = l.trim();
    if (FULL_DATE.test(t) || NUM_DATE.test(t)) date = true;
    else if (/calories|kilojoules/i.test(l) && (headOf(l) || {}).food) head = true;
    if (date && head) return true;
  }
  return false;
};

/**
 * Read the report from its lines. A line's cells are apart by tabs where the copy kept them (a saved page, or a
 * page copied from a browser) and by spaces where it did not (a PDF).
 * @param {string} text
 * @returns {Report | null}
 */
export function readReport(text) {
  const lines = String(text || '')
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/);
  const nums = dateReader(lines.map(l => (NUM_DATE.exec(l.trim()) || [])[1]).filter(Boolean));
  /** @type {ImportedEntry[]} */
  const entries = [];
  /** @type {Workout[]} */
  const works = [];
  /** @type {StrengthRow[]} */
  const strength = [];
  /** @type {Record<string, number>} */
  const added = {};
  const off = new Set();
  let d = '',
    /** @type {string[]} */ cols = [],
    /** @type {'' | 'food' | 'ex'} */ part = '',
    meal = '',
    label = '',
    skipped = 0,
    seen = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const nd = NUM_DATE.exec(line);
    if (nd || FULL_DATE.test(line)) {
      const day = nums.read(nd ? nd[1] : line);
      if (day) {
        d = day;
        part = '';
        meal = label = '';
        continue;
      }
    }
    if (FURNITURE.test(line)) continue;
    if (/calor|kilojoule|\bkj\b|energy/i.test(line)) {
      const h = headOf(raw.replace(/^ +| +$/g, ''));
      if (h) {
        cols = h.cols;
        part = h.food ? 'food' : 'ex';
        seen = seen || h.food;
        continue;
      }
    }
    if (/^(food|exercise|diary)? ?notes?:?$/i.test(line)) {
      part = '';
      continue;
    }
    if (!d || !part) continue;
    // the row's name and its figures
    let name,
      /** @type {string[]} */ vals = [];
    if (raw.includes('\t')) {
      const cells = raw.split('\t').map(c => c.trim());
      name = cells[0];
      vals = cells.slice(1, 1 + cols.length);
      if (!vals.some(v => VALUE.test(v))) vals = [];
    } else {
      const words = line.split(/\s+/),
        tail = tailOf(words);
      if (part === 'food') {
        if (tail >= cols.length) {
          name = words.slice(0, -cols.length).join(' ');
          vals = words.slice(-cols.length);
        } else name = line;
      } else {
        // a blank cell leaves nothing behind in a PDF: cardio has calories and minutes, strength sets, reps and weight
        const all = tail >= cols.length,
          want = all ? cols.length : /strength/i.test(label) ? 3 : 2;
        if (tail >= want) {
          name = words.slice(0, -want).join(' ');
          vals = all ? words.slice(-want) : want === 3 ? ['', '', ...words.slice(-3)] : words.slice(-2);
        } else name = line;
      }
    }
    if (!vals.length) {
      // a line with no figures names the meal, or the kind of exercise, for the rows under it
      if (part === 'ex' || MEAL_NAME.test(name) || (name.length <= 30 && !/,| - |\d{3}/.test(name))) {
        if (part === 'food') meal = name;
        label = name;
      } else if (part === 'food' && !/^no (foods?|entries)/i.test(name)) skipped++;
      continue;
    }
    const total = /^totals?\b ?:?$/i.test(name);
    if (part === 'food') {
      const at = (/** @type {string} */ c) => {
          const i = cols.indexOf(c);
          return i >= 0 && /\d/.test(vals[i] || '') ? Math.max(0, cellNum(vals[i])) : null;
        },
        k = Math.round(at('k') ?? (at('kj') || 0) / 4.184);
      if (total) {
        // the report's own total beside what was read: a few calories of rounding are let go
        if (Math.abs(k - (added[d] || 0)) > Math.max(10, k * 0.02)) off.add(d);
        continue;
      }
      if (!name || k > 20000 || (!k && !at('p') && !at('c') && !at('f'))) {
        // water, black coffee: nothing to count, as the spreadsheet reader leaves them
        skipped++;
        continue;
      }
      added[d] = (added[d] || 0) + k;
      entries.push({
        d,
        m: mealOf(meal),
        ...splitFood(name),
        k,
        p: at('p') || 0,
        c: at('c') || 0,
        f: at('f') || 0,
        fi: at('fi'),
        su: at('su'),
        sf: at('sf'),
        na: at('na'),
      });
    } else if (!total && name) {
      const at = (/** @type {RegExp} */ re) => {
        const i = cols.findIndex(c => re.test(c));
        return i >= 0 ? Math.abs(cellNum(vals[i])) : 0;
      };
      const sets = at(/^sets/),
        reps = at(/^reps/);
      if (sets && reps)
        strength.push({ d, n: name.slice(0, 60), sets: Math.min(20, Math.round(sets)), reps, w: at(/^weight/) });
      else if (at(/^min/) || at(/^cal/)) works.push({ d, n: name.slice(0, 60), min: at(/^min/), k: at(/^cal/), km: 0 });
    }
  }
  if (!seen || (!entries.length && !works.length && !strength.length)) return null;
  return {
    kind: 'food',
    app: 'MyFitnessPal',
    detail: 2,
    entries,
    skipped,
    unsure: nums.unsure,
    works,
    strength,
    off: [...off].sort(),
  };
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const plain = (/** @type {string} */ s) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
      if (ENT[e.toLowerCase()]) return ENT[e.toLowerCase()];
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : e[0] === '#' ? +e.slice(1) : 0;
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
    })
    .replace(/\s+/g, ' ')
    .trim();
/** A saved web page as lines, each table row one line with a tab between its cells. */
export function linesOfHtml(/** @type {string} */ html) {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->|<(script|style|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<t[dh]\b[^>]*>(.*?)<\/t[dh]>/gi, (_, c) => plain(c) + '\t')
    .replace(/<\/?(tr|h\d|p|div|li|table|thead|tbody|tfoot|section|br)\b[^>]*>/gi, '\n')
    .split('\n')
    .map(l => l.split('\t').map(plain).join('\t').replace(/\t$/, ''))
    .filter(l => l.trim())
    .join('\n');
}

/**
 * The words of a PDF page put back into lines. `h` is the size of the letters; `y` runs up the page. A food whose
 * name takes two lines has its figures level with one of them or between them, so a line that is only words, close
 * enough to be part of the row beside it, joins that row's name.
 * @param {{ s: string, x: number, y: number, h: number }[]} items
 * @returns {string[]}
 */
export function linesOfPage(items) {
  /** @type {{ y: number, h: number, parts: { s: string, x: number }[] }[]} */
  const rows = [];
  for (const i of items.filter(i => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - i.y) <= Math.max(1, i.h * 0.3)) last.parts.push(i);
    else rows.push({ y: i.y, h: i.h || 8, parts: [i] });
  }
  const lines = rows.map(r => {
    const s = r.parts
        .sort((a, b) => a.x - b.x)
        .map(p => p.s.trim())
        .join(' ')
        .replace(/\s+/g, ' '),
      words = s.split(' '),
      tail = tailOf(words);
    // a row: at least three figures in line at its end (every food has more; so has a TOTAL)
    return { y: r.y, h: r.h, s, tail, row: tail >= 3, over: [], under: [] };
  });
  const gaps = lines
    .slice(1)
    .map((l, i) => (l.row && lines[i].row ? lines[i].y - l.y : 0))
    .filter(g => g > 0)
    .sort((a, b) => a - b);
  const pitch = gaps[Math.floor(gaps.length * 0.2)] || Infinity,
    loose = (/** @type {any} */ l) =>
      !l.row && !MEAL_NAME.test(l.s) && !headOf(l.s) && !FULL_DATE.test(l.s) && !FURNITURE.test(l.s);
  const gone = new Set();
  lines.forEach((l, i) => {
    if (!l.row) return;
    const near = Math.min(l.h * 1.35, pitch * 0.85);
    for (const [step, into] of /** @type {[number, string[]][]} */ ([
      [-1, l.over],
      [1, l.under],
    ])) {
      let from = l.y;
      for (let j = i + step; lines[j] && loose(lines[j]) && !gone.has(j); j += step) {
        if (Math.abs(lines[j].y - from) > near) break;
        // between two rows, the nearer one has it
        const other = lines[j + step];
        if (other && other.row && Math.abs(other.y - lines[j].y) < Math.abs(l.y - lines[j].y)) break;
        if (step < 0) into.unshift(lines[j].s);
        else into.push(lines[j].s);
        gone.add(j);
        from = lines[j].y;
      }
    }
  });
  return lines
    .filter((_, i) => !gone.has(i))
    .map(l => {
      if (!l.over.length && !l.under.length) return l.s;
      const w = l.s.split(' ');
      return [...l.over, w.slice(0, -l.tail).join(' '), ...l.under, w.slice(-l.tail).join(' ')]
        .filter(Boolean)
        .join(' ');
    });
}

/** The report's own address for a person's username, for the days asked for: the page they would reach by hand. */
export function reportLink(/** @type {string} */ user, /** @type {string} */ from, /** @type {string} */ to) {
  const u = String(user || '')
    .trim()
    .replace(/^@/, '');
  if (!/^[\w.-]{2,40}$/.test(u)) return '';
  return `https://www.myfitnesspal.com/reports/printable_diary/${encodeURIComponent(u)}?from=${from}&to=${to}`;
}
