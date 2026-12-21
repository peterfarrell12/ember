// @ts-check
// Freebies made from a coach's own Library (Marketing rethink, round 2, 21 December 2026): a recipe book, a
// meal plan, a programme or a guide laid out as a branded PDF that sits behind a download on the coach's page.
// This file is the rules and the layout, and nothing else; the screens are 08vz-mkfree.js and the PDF itself
// is written by pdfdoc.js. The rules:
//   - only what the coach made goes in: never a client, a lead or anything either shared
//   - a figure is the recipe's or the plan's own and says whose it is: worked out from Ember's food data, the
//     coach's own figure, or an estimate; nothing is worked out here
//   - a recipe read from another site never carries that site's method: it names the site instead
//   - every page of food or training carries the general guidance line
//   - every sentence here was drafted for the owner and Cillian to check
import { A4, textWidth, wrapText } from './pdfdoc.js';

/** What a freebie can be made from, in the order the picker shows them: [kind, name, a line about it]. */
export const FREEBIE_KINDS = /** @type {const} */ ([
  ['book', 'A recipe book', 'Every recipe in it on its own page, with its figures.'],
  ['recipes', 'A few recipes', 'Pick up to twelve of your recipes.'],
  ['menu', 'A meal plan', 'Each day on a page, with what it comes to.'],
  ['prog', 'A programme', 'Each training day on a page, with sets and reps.'],
  ['guide', 'A guide', 'Your own words, laid out with your name and colour.'],
]);
export const FREEBIE_GUIDE =
  'General guidance only, not medical advice. If you have a health condition, check with your GP first.';
export const FREEBIE_WORDS = {
  lead: 'Pick something you already made. Ember lays it out as a PDF with your name and colour, and puts it behind a download on your page: people leave their name and email to get it, and they land in Sales.',
  none: 'Nothing of this kind in your Library yet.',
  figs: 'Figures worked out from Ember’s food data (UK tables first).',
  own: 'The coach’s own figures, as typed.',
  est: 'Estimate, from Ember’s food data.',
  sample: 'A look at the first pages. The whole file is made when you save it.',
  noClient: 'Only what you made goes in it. Nothing about a client or a lead.',
};
export const FREEBIE_MAX_RECIPES = 12;

const flat = (s, n = 400) =>
  String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const r0 = n => Math.round(+n || 0);
const fmt = n => r0(n).toLocaleString('en-IE');

/**
 * A recipe as a section of the freebie.
 * @param {{ title?: string, body?: any }} it a Library recipe
 * @param {{ k: number, p: number, c: number, f: number, hand?: boolean, n?: number, of?: number } | null} per a serving's figures (ktPer)
 */
export function recipeSection(it, per) {
  const b = (it && it.body) || {},
    blocks = [];
  const meta = [b.sv ? 'Serves ' + b.sv : '', b.mins ? b.mins + ' minutes' : ''].filter(Boolean).join(' · ');
  if (meta) blocks.push({ k: 'note', x: meta });
  if (per && per.k)
    blocks.push({
      k: 'figs',
      items: [
        ['kcal', fmt(per.k)],
        ['protein', r0(per.p) + ' g'],
        ['carbs', r0(per.c) + ' g'],
        ['fat', r0(per.f) + ' g'],
      ],
      note:
        'A serving. ' +
        (per.hand
          ? FREEBIE_WORDS.own
          : FREEBIE_WORDS.figs +
            (per.n && per.of && per.n < per.of ? ` ${per.n} of the ${per.of} ingredients carry figures.` : '')),
    });
  const items = (b.items || []).filter(x => x && x.n);
  if (items.length) {
    blocks.push({ k: 'h', x: 'Ingredients' });
    for (const x of items)
      blocks.push({
        k: 'row',
        l: flat(x.n, 80) + (x.opt ? ' (optional)' : ''),
        r: x.g ? fmt(x.g) + ' g' : flat(x.u, 20),
      });
  }
  // a method read from another site stays on that site: it is named, never copied
  if (b.url) blocks.push({ k: 'note', x: 'The method is on ' + (flat(b.from, 60) || hostOf(b.url)) + '.' });
  else if ((b.steps || []).length) {
    blocks.push({ k: 'h', x: 'Method' });
    b.steps.forEach((s, i) => blocks.push({ k: 'li', n: i + 1, x: flat(s, 600) }));
  }
  if (b.al)
    blocks.push({
      k: 'note',
      x:
        'A note from the coach: ' +
        flat(b.al, 300) +
        ' This is the coach’s own note. Ember has not checked it, so read the labels on what you buy.',
    });
  return { title: flat(it && it.title, 80) || 'A recipe', blocks, guide: true };
}
const hostOf = u =>
  String(u || '')
    .replace(/^https?:\/\//, '')
    .split('/')[0];

/**
 * A meal plan's days, each a section. A slot's figure is the plan's own; e:1 marks one from the food data.
 * @param {{ title?: string, body?: any }} it a Library menu
 */
export function menuSections(it) {
  const b = (it && it.body) || {},
    days = (b.days || []).filter(d => d && (d.meals || []).length);
  return days.slice(0, 28).map((d, i) => {
    const blocks = [];
    let k = 0,
      p = 0,
      est = false,
      any = false;
    const meals = d.meals.filter(x => x && x.n);
    for (const x of meals) {
      const fig = x.k != null && x.k !== '';
      if (fig) {
        k += +x.k || 0;
        p += +x.p || 0;
        any = true;
      }
      if (x.e) est = true;
      blocks.push({
        k: 'row',
        l: (x.m ? flat(x.m, 20) + ': ' : '') + flat(x.n, 80),
        r: fig ? `${fmt(x.k)} kcal${x.p != null ? ' · ' + r0(x.p) + ' g protein' : ''}` : '',
      });
      for (const a of (x.alt || []).filter(a => a && a.n))
        blocks.push({ k: 'row', l: '   or ' + flat(a.n, 80), r: a.k != null ? fmt(a.k) + ' kcal' : '', soft: true });
    }
    if (any)
      blocks.push({
        k: 'figs',
        items: [
          ['kcal', fmt(k)],
          ['protein', r0(p) + ' g'],
        ],
        note: 'The day, as planned. ' + (est ? FREEBIE_WORDS.est : 'Figures as the plan gives them.'),
      });
    return { title: flat(d.n, 40) || 'Day ' + (i + 1), blocks, guide: true };
  });
}

/**
 * A programme's days, each a section. `name` gives an exercise's name from its id.
 * @param {{ n?: string, about?: string, weeks?: number, days?: any[] }} p
 * @param {(it: any) => string} name
 */
export function progSections(p, name) {
  const days = ((p && p.days) || []).filter(d => d && (d.items || []).length);
  return days.slice(0, 14).map((d, i) => {
    const blocks = [];
    if (d.focus) blocks.push({ k: 'note', x: flat(d.focus, 120) });
    for (const it of d.items) {
      const sets = it.sets ? `${it.sets} × ${flat(it.reps, 16) || '–'}` : flat(it.reps, 16);
      blocks.push({
        k: 'row',
        l: flat(name(it), 80) || 'Exercise',
        r: [sets, it.rest ? `rest ${r0(it.rest)} s` : ''].filter(Boolean).join(' · '),
      });
      if (it.note) blocks.push({ k: 'note', x: flat(it.note, 200) });
    }
    return { title: flat(d.n, 40) || 'Day ' + (i + 1), blocks, guide: true };
  });
}

/**
 * A guide's own words, as one section: a line starting # is a heading, - a point; ** marks are dropped.
 * @param {{ title?: string, body?: any }} it
 */
export function guideSection(it) {
  const text = String((it && it.body && it.body.text) || '').replace(/\*\*/g, ''),
    blocks = [];
  let para = [];
  const flush = () => {
    if (para.length) blocks.push({ k: 'p', x: para.join(' ') });
    para = [];
  };
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    if (!l) flush();
    else if (/^#+\s/.test(l)) (flush(), blocks.push({ k: 'h', x: flat(l.replace(/^#+\s*/, ''), 100) }));
    else if (/^[-*]\s/.test(l)) (flush(), blocks.push({ k: 'li', x: flat(l.replace(/^[-*]\s*/, ''), 600) }));
    else para.push(l);
  }
  flush();
  return { title: flat(it && it.title, 80) || 'A guide', blocks, guide: false };
}

/** The line under a freebie's title on its download, made by counting. @param {string} kind @param {number} n */
export function freebieLine(kind, n) {
  if (kind === 'book' || kind === 'recipes')
    return `${n} ${n === 1 ? 'recipe' : 'recipes'}, each with what a serving comes to.`;
  if (kind === 'menu') return `${n} ${n === 1 ? 'day' : 'days'} of meals, laid out.`;
  if (kind === 'prog') return `${n} training ${n === 1 ? 'day' : 'days'}, with sets and reps.`;
  return 'A short guide.';
}

/* ---------- the layout ---------- */
const M = 56,
  INK = '#14201a',
  MUTED = '#5b6a62',
  RULE = '#d9e0dc';
/** light text on a dark colour, dark on a light one */
export function inkOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16),
    l = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return l > 0.6 ? INK : '#ffffff';
}
const colour = c => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : '#1d3b2f');

/**
 * The freebie as pages of marks for pdfBytes.
 * @param {{ title: string, line?: string, by: string, brand?: string, link?: string, photo?: { w: number, h: number } | null, sections: Array<{ title: string, blocks: any[], guide?: boolean }> }} doc
 * @returns {any[][]}
 */
export function freebiePages(doc) {
  const W = A4.w,
    H = A4.h,
    bg = colour(doc.brand),
    ink = inkOn(bg),
    pages = [];
  // the cover: the coach's colour, their photo if they have one, the title and who it is from
  const cover = /** @type {any[]} */ ([{ t: 'rect', x: 0, y: 0, w: W, h: H, c: bg }]);
  let y = 150;
  if (doc.photo && doc.photo.w && doc.photo.h) {
    const s = 120,
      k = Math.min(s / doc.photo.w, s / doc.photo.h);
    cover.push({ t: 'img', x: M, y: 90, w: doc.photo.w * k, h: doc.photo.h * k, i: 0 });
    y = 90 + doc.photo.h * k + 40;
  }
  for (const l of wrapText(doc.title, 34, W - 2 * M, true).slice(0, 4)) {
    cover.push({ t: 'text', x: M, y, s: 34, b: true, c: ink, str: l });
    y += 42;
  }
  y += 8;
  for (const l of wrapText(doc.line || '', 15, W - 2 * M).slice(0, 4)) {
    cover.push({ t: 'text', x: M, y, s: 15, c: ink, str: l });
    y += 21;
  }
  cover.push({ t: 'text', x: M, y: H - 110, s: 13, b: true, c: ink, str: doc.by });
  if (doc.link) cover.push({ t: 'text', x: M, y: H - 90, s: 11, c: ink, str: doc.link });
  pages.push(cover);

  // the sections, each from a new page, flowing on to more pages where it is long
  let page = /** @type {any[] | null} */ (null),
    at = 0,
    n = 1;
  const bottom = H - 80;
  const foot = (p, guide) => {
    p.push({ t: 'line', x: M, y: H - 60, x2: W - M, y2: H - 60, c: RULE, lw: 0.6 });
    const left = guide ? FREEBIE_GUIDE : doc.by;
    p.push({ t: 'text', x: M, y: H - 50, s: 8, c: MUTED, str: left });
    const pg = String(++n);
    p.push({ t: 'text', x: W - M - textWidth(pg, 8), y: H - 50, s: 8, c: MUTED, str: pg });
  };
  let guideNow = false;
  const newPage = guide => {
    if (page) foot(page, guideNow);
    guideNow = !!guide;
    page = /** @type {any[]} */ ([{ t: 'rect', x: 0, y: 0, w: W, h: 8, c: bg }]);
    pages.push(page);
    at = 56;
  };
  const room = h => {
    if (at + h > bottom) {
      newPage(guideNow);
      return true;
    }
    return false;
  };
  const textLines = (str, s, bold, x, max, c) => {
    for (const l of wrapText(str, s, max, bold)) {
      room(s * 1.35);
      page.push({ t: 'text', x, y: at, s, b: bold, c, str: l });
      at += s * 1.35;
    }
  };
  for (const sec of doc.sections || []) {
    newPage(sec.guide);
    textLines(sec.title, 22, true, M, W - 2 * M, INK);
    at += 10;
    for (const b of sec.blocks || []) {
      if (b.k === 'h') {
        room(40);
        at += 10;
        textLines(b.x, 13, true, M, W - 2 * M, INK);
        at += 4;
      } else if (b.k === 'p') {
        textLines(b.x, 11, false, M, W - 2 * M, INK);
        at += 6;
      } else if (b.k === 'note') {
        textLines(b.x, 9.5, false, M, W - 2 * M, MUTED);
        at += 4;
      } else if (b.k === 'li') {
        const lead = b.n ? b.n + '.' : '•';
        room(15);
        page.push({ t: 'text', x: M, y: at, s: 11, b: !!b.n, c: ink === INK ? INK : bg, str: lead });
        textLines(b.x, 11, false, M + 20, W - 2 * M - 20, INK);
        at += 3;
      } else if (b.k === 'row') {
        const rw = b.r ? textWidth(b.r, 10.5) + 12 : 0,
          lines = wrapText(b.l, 10.5, W - 2 * M - rw - 8);
        room(lines.length * 14 + 8);
        lines.forEach((l, i) =>
          page.push({ t: 'text', x: M, y: at + i * 14, s: 10.5, c: b.soft ? MUTED : INK, str: l }),
        );
        if (b.r) page.push({ t: 'text', x: W - M - rw + 12, y: at, s: 10.5, c: MUTED, str: b.r });
        at += lines.length * 14 + 4;
        page.push({ t: 'line', x: M, y: at, x2: W - M, y2: at, c: RULE, lw: 0.4 });
        at += 5;
      } else if (b.k === 'figs') {
        room(78);
        const cw = (W - 2 * M) / Math.max(1, b.items.length);
        page.push({ t: 'rect', x: M, y: at, w: W - 2 * M, h: 54, c: '#f1f4f2' });
        b.items.forEach(([lab, val], i) => {
          page.push({ t: 'text', x: M + 14 + i * cw, y: at + 11, s: 16, b: true, c: INK, str: val });
          page.push({ t: 'text', x: M + 14 + i * cw, y: at + 33, s: 9, c: MUTED, str: lab });
        });
        at += 62;
        if (b.note) textLines(b.note, 8.5, false, M, W - 2 * M, MUTED);
        at += 6;
      }
    }
  }
  if (page) foot(page, guideNow);
  return pages;
}
