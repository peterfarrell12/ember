// @ts-check
// Keeping a pipeline tidy, the rules (Sales round 4): reading a list of people from a file or a paste, finding
// leads who are the same person, the pipeline as a CSV, and saved views. Only the owner of a workspace brings
// people in, joins two leads, changes several at once or takes a list away; the database refuses anyone else
// (supabase/migrations/20270125100000_sales_tidy.sql). The screens are in 08vz-salestidy.js.
import { emailOk, phoneKey, igKey, leadName, sameLead, srcWords, stageOf, leadDay, tagsClean } from './sales.js';
import { slCsvCell, slTzOk } from './salescalls.js';

/** As many people as go to the database at once; a longer list goes in parts (importParts). */
export const SL_IMPORT_MAX = 500;
/** As many leads as are changed in one go. */
export const SL_BULK_MAX = 200;
export const SL_VIEWS_MAX = 12;

const norm = s =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
const tidy = (s, n) =>
  String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
// headings, after norm(): the first that matches wins, so the more exact ones come first
const HEAD = {
  first: ['firstname', 'first', 'givenname', 'forename'],
  last: ['lastname', 'last', 'surname', 'familyname'],
  name: ['fullname', 'name', 'lead', 'leadname', 'contact', 'contactname', 'client'],
  email: ['email', 'emailaddress', 'mail'],
  phone: [
    'phone',
    'phonenumber',
    'mobile',
    'mobilenumber',
    'cell',
    'whatsapp',
    'telephone',
    'tel',
    'phonenumberphonenumber',
  ],
  ig: ['instagram', 'ig', 'instagramhandle', 'instagramname', 'handle', 'insta'],
  note: ['note', 'notes', 'comment', 'comments', 'message', 'enquiry', 'about'],
  at: ['date', 'created', 'createdat', 'datecreated', 'dateadded', 'added', 'enquired', 'camein', 'submitted'],
  country: ['country'],
  handle: [
    'tiktok',
    'tiktokhandle',
    'otheraccount',
    'otherhandle',
    'secondhandle',
    'linkedin',
    'facebook',
    'twitter',
    'x',
  ],
  tz: ['timezone', 'tz', 'zone'],
  tags: ['tags', 'tag', 'labels'],
};

/**
 * Which column holds what, from a heading row; null when the row does not look like headings.
 * @param {string[]} row @returns {Record<string, number> | null}
 */
export function importHead(row) {
  const keys = (row || []).map(norm);
  /** @type {Record<string, number>} */
  const at = {};
  for (const [k, names] of Object.entries(HEAD))
    for (const n of names) {
      const i = keys.indexOf(n);
      if (i >= 0 && !Object.values(at).includes(i)) {
        at[k] = i;
        break;
      }
    }
  if (at.name === undefined && at.first === undefined) return null;
  // a heading row holds words, not an address
  if ((row || []).some(c => emailOk(c))) return null;
  return at;
}

/**
 * A day as written in a file: 2026-11-02, or the Irish and British 02/11/2026. Anything else, a day to come
 * or a day that does not exist is no day.
 * @param {any} s @param {string} [today]
 */
export function importDay(s, today = new Date().toISOString().slice(0, 10)) {
  const v = String(s || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v),
    y,
    mo,
    d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(v))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else return '';
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 2000) return '';
  const out = dt.toISOString().slice(0, 10);
  return out > today ? '' : out;
}

/**
 * @typedef {{ first: string, last: string, email: string, phone: string, ig: string, note: string, at: string,
 *   country: string, handle: string, tz: string, tags: string[], row: number, issues: string[], same: string, ok: boolean }} Found
 */

/**
 * People from the rows of a spreadsheet or a pasted list. With headings each column is read by its heading;
 * without, each row is a name and maybe an email, a phone number and an Instagram name, in any order.
 * Nothing is guessed: a row with no name or a bad email says so and is not brought in.
 * @param {string[][]} rows @param {{ today?: string }} [o]
 * @returns {{ people: Found[], headed: boolean, skipped: number }}
 */
export function importRead(rows, o = {}) {
  const list = (rows || []).filter(r => Array.isArray(r) && r.some(c => String(c || '').trim()));
  const head = list.length ? importHead(list[0]) : null,
    body = head ? list.slice(1) : list;
  /** @type {Found[]} */
  const people = [];
  let skipped = 0;
  body.forEach((r, i) => {
    const cell = k => (head && head[k] !== undefined ? String(r[head[k]] == null ? '' : r[head[k]]).trim() : '');
    let first, last;
    let email = '',
      phone = '',
      ig = '',
      note = '',
      at = '',
      country = '',
      handle = '',
      tz = '',
      tags = '';
    if (head) {
      first = cell('first');
      last = cell('last');
      if (!first && cell('name')) {
        const parts = cell('name').replace(/\s+/g, ' ').split(' ');
        first = parts[0];
        last = last || parts.slice(1).join(' ');
      }
      email = cell('email').toLowerCase();
      phone = cell('phone');
      ig = cell('ig');
      note = cell('note');
      at = importDay(cell('at'), o.today);
      country = cell('country');
      handle = cell('handle');
      tz = cell('tz');
      tags = cell('tags');
    } else {
      const names = [];
      for (const c of r.map(x => String(x || '').trim()).filter(Boolean)) {
        if (!email && emailOk(c)) email = c.toLowerCase();
        else if (!phone && /^\+?[\d\s()./-]{7,}$/.test(c)) phone = c;
        else if (!ig && /^@[\w.]{2,30}$/.test(c)) ig = c;
        else names.push(c);
      }
      const parts = (names[0] || '').replace(/\s+/g, ' ').split(' ');
      first = parts[0] || '';
      last = names[1] && !/\d/.test(names[1]) ? names[1] : parts.slice(1).join(' ');
    }
    if (!first && !last && !email && !phone && !ig) return void skipped++;
    const issues = [];
    if (!first) issues.push('No name');
    if (email && !emailOk(email)) issues.push('The email does not look right');
    if (ig && !igKey(ig)) ig = '';
    people.push({
      first: tidy(first, 40),
      last: tidy(last, 40),
      email: tidy(email, 120),
      phone: tidy(phone.replace(/[^0-9+ ]/g, ''), 24),
      ig: igKey(ig),
      note: tidy(note, 2000),
      at,
      country: tidy(country, 40),
      handle: tidy(handle, 60),
      tz: slTzOk(tz) ? tz : '',
      tags: tagsClean(tags),
      row: i + (head ? 2 : 1),
      issues,
      same: '',
      ok: !issues.length,
    });
  });
  return { people, headed: !!head, skipped };
}

/**
 * Marks who is already in the pipeline, or earlier in the same file (the same email, phone or Instagram name,
 * never a name alone). They are not brought in again.
 * @param {Found[]} people @param {any[]} leads
 */
export function importCheck(people, leads) {
  const seen = [];
  for (const p of people) {
    p.same = '';
    if (!p.ok) continue;
    const there = sameLead(leads || [], p),
      twice = sameLead(seen, p);
    if (there) p.same = 'Already in your pipeline as ' + leadName(there);
    else if (twice) p.same = 'In this list twice (row ' + twice.row + ')';
    else seen.push({ ...p, id: 'row' + p.row });
  }
  return people;
}
/** A long list goes to the database a part at a time. */
export const importParts = rows =>
  Array.from({ length: Math.ceil(rows.length / SL_IMPORT_MAX) }, (_, i) =>
    rows.slice(i * SL_IMPORT_MAX, (i + 1) * SL_IMPORT_MAX),
  );
/** What is sent for the people ticked: the file's own cells, and the one source and tag chosen for the file. */
export const importRows = (people, picked, more = {}) =>
  people
    .filter(p => p.ok && !p.same && picked.has(p.row))
    .map(p => ({
      first: p.first,
      last: p.last,
      email: p.email,
      phone: p.phone,
      ig: p.ig,
      note: p.note,
      at: p.at,
      country: p.country,
      handle: p.handle,
      tz: p.tz,
      tags: p.tags || [],
      src: more.src || '',
      tag: tidy(more.tag, 40),
    }));

/* ---------- the same person twice ---------- */
/**
 * Leads who look to be the same person, two at a time: the same email, phone or Instagram name, never a name.
 * Each pair says its own reason and is joined by its own press; the older is first, as the one usually kept.
 * @param {any[]} leads @returns {any[][]}
 */
export function dupGroups(leads) {
  const list = (leads || []).filter(l => l && !l.merged).sort((a, b) => String(a.at).localeCompare(String(b.at))),
    out = [],
    used = new Set();
  // a pair at a time, never a chain: two people who each share something with a third are not one person
  for (let j = 1; j < list.length; j++)
    for (let i = 0; i < j; i++) {
      if (used.has(list[i].id) || used.has(list[j].id) || !dupWhy(list[i], list[j])) continue;
      out.push([list[i], list[j]]);
      used.add(list[i].id).add(list[j].id);
      break;
    }
  return out;
}
/** What makes two leads the same person, in words. */
export function dupWhy(a, b) {
  const out = [];
  if (a.email && String(a.email).toLowerCase() === String(b.email || '').toLowerCase()) out.push('the same email');
  if (phoneKey(a.phone) && phoneKey(a.phone) === phoneKey(b.phone)) out.push('the same phone number');
  if (igKey(a.ig) && igKey(a.ig) === igKey(b.ig)) out.push('the same Instagram name');
  return out.join(' and ');
}

/* ---------- the pipeline as a file ---------- */
/**
 * Leads as a CSV, a row a person. An amount is a column only for someone who may see money, and a cell a
 * spreadsheet would run is kept as text.
 * @param {any[]} leads @param {{ stages?: any[], names?: Record<string, string>, money?: boolean, team?: boolean }} [ctx]
 */
export function leadsCsv(leads, ctx = {}) {
  const who = id => (id ? (ctx.names && ctx.names[id]) || '' : ''),
    head = [
      'First name',
      'Last name',
      'Email',
      'Phone',
      'Instagram',
      'Other account',
      'Country',
      'Time zone',
      'Stage',
      'Source',
      'Link tag',
      'Tags',
      'Came in',
      'Last contact',
      'Next step',
      'Next step due',
      ...(ctx.team ? ['Setter', 'Closer'] : []),
      ...(ctx.money ? ['Worth', 'Worth is'] : []),
    ];
  return [
    head,
    ...(leads || []).map(l => [
      l.first,
      l.last,
      l.email,
      l.phone,
      l.ig,
      l.handle || '',
      l.country || '',
      l.tz || '',
      (stageOf(ctx.stages || [], l.stage) || { n: l.stage }).n,
      l.src ? srcWords(l.src) || l.src : '',
      l.tag,
      (l.tags || []).join('; '),
      leadDay(l.at),
      l.lastAt ? leadDay(l.lastAt) : '',
      l.next ? l.next.what : '',
      l.next ? l.next.due : '',
      ...(ctx.team ? [who(l.setter), who(l.closer)] : []),
      ...(ctx.money
        ? [l.value == null ? '' : l.value, l.value == null ? '' : l.kind === 'won' ? 'Typed in' : 'Expected']
        : []),
    ]),
  ]
    .map(r => r.map(slCsvCell).join(','))
    .join('\r\n');
}

/* ---------- saved views ---------- */
const VIEW_KEYS = ['stage', 'kind', 'src', 'who', 'tag', 'from', 'to'];
/**
 * A saved view made clean: a name, the filters and the search, nothing else. It holds choices, never people.
 * @param {any} v
 */
export function viewClean(v) {
  if (!v || typeof v !== 'object') return null;
  const n = tidy(v.n, 30),
    src = v.f && typeof v.f === 'object' ? v.f : {},
    /** @type {Record<string, any>} */
    f = {};
  for (const k of VIEW_KEYS) if (typeof src[k] === 'string' && src[k]) f[k] = src[k].slice(0, 40);
  if (src.quiet) f.quiet = true;
  if (src.open) f.open = true;
  const q = tidy(v.q, 60);
  if (!n || (!Object.keys(f).length && !q)) return null;
  return { id: tidy(v.id, 24) || 'v' + Math.abs(hash(n + JSON.stringify(f) + q)).toString(36), n, f, q };
}
function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
/** @param {any} list */
export const viewsClean = list =>
  (Array.isArray(list) ? list : [])
    .map(viewClean)
    .filter(Boolean)
    .filter((v, i, a) => a.findIndex(x => x.id === v.id) === i)
    .slice(0, SL_VIEWS_MAX);
/** Whether the filters on the screen are a saved view's. */
export const viewIs = (v, f, q) => {
  const a = viewClean({ n: 'x', id: 'x', f, q }),
    b = viewClean({ ...v, n: 'x', id: 'x' });
  return !!a && !!b && JSON.stringify([a.f, a.q]) === JSON.stringify([b.f, b.q]);
};
