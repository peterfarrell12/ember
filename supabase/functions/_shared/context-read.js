// @ts-check
// "Bring what you already use" (coach onboarding round 2, owner's approval 3 December 2026). A coach gives
// Ember the material they already coach with: their own forms, welcome pack, guides, links, habits. Ember AI
// reads one source at a time (task context_read) and says what is in it, copying the coach's words; this is
// the check on its reply. The server runs it before sending the reply back and the app runs it again.
//
// The rules it holds to:
//   * only Ember's own kinds of thing come back, each within the limits its screen has
//   * a form keeps Ember's kinds of question (the same check as a drafted form, up to the builder's thirty)
//   * a health screening is never brought in: it is only said to be there, for the coach to add themselves
//   * a programme and recipes are only said to be there: their own readers lay them out, exactly as written
//   * a list of people (clients' names, emails, figures) is only said to be there: it goes to Moving to Ember,
//     which reads it on the device, and never comes back as content
//   * a link is kept only when it is a plain web address

import { formDraftCheck } from './form-draft.js';

/** The kinds of thing a source can hold. */
export const CONTEXT_KINDS = [
  'consult',
  'checkin',
  'form',
  'welcome',
  'about',
  'guide',
  'list',
  'link',
  'habit',
  'screening',
  'programme',
  'recipes',
  'people',
];
export const CONTEXT_MAX_PIECES = 40;
/** The most questions a form read from the coach's own material keeps: the builder's limit. */
export const CONTEXT_FORM_MAX = 30;

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, n);
const line = (s, n) => clean(s, n).replace(/\s*\n\s*/g, ' ');
/** A plain web address, or ''. */
export const contextUrl = u => {
  try {
    const x = new URL(String(u || '').trim());
    return (x.protocol === 'https:' || x.protocol === 'http:') && !x.username && !x.password && x.hostname.includes('.')
      ? x.href.slice(0, 500)
      : '';
  } catch (e) {
    return '';
  }
};

/**
 * @param {any} raw what Ember AI sent back: { pieces: [{ kind, ... }], missed: [string] }
 * @returns {null | { pieces: any[], missed: string[] }}
 */
export function contextReadCheck(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pieces)) return null;
  const pieces = [],
    seen = new Set();
  const add = (/** @type {any} */ p) => {
    const key =
      p.kind +
      ':' +
      String(p.title || p.name || p.url || p.text || '')
        .toLowerCase()
        .slice(0, 80);
    if (seen.has(key) || pieces.length >= CONTEXT_MAX_PIECES) return;
    seen.add(key);
    pieces.push(p);
  };
  for (const x of raw.pieces) {
    if (!x || typeof x !== 'object' || !CONTEXT_KINDS.includes(x.kind)) continue;
    const k = x.kind;
    if (k === 'consult' || k === 'checkin' || k === 'form') {
      const f = formDraftCheck(x, CONTEXT_FORM_MAX);
      if (f) {
        const total = Array.isArray(x.qs) ? x.qs.length : Array.isArray(x.questions) ? x.questions.length : 0;
        add({
          kind: k,
          title: f.title,
          qs: f.qs,
          ...(total > f.qs.length ? { left: total - f.qs.length } : {}),
        });
      }
    } else if (k === 'welcome') {
      const text = clean(x.text, 600);
      if (text.length >= 20) add({ kind: k, text });
    } else if (k === 'about') {
      const p = {
        kind: k,
        about: clean(x.about, 600),
        offers: clean(x.offers, 600),
        how: clean(x.how, 800),
      };
      if (p.about || p.offers || p.how) add(p);
    } else if (k === 'guide') {
      const title = line(x.title, 80),
        text = clean(x.text, 12000);
      if (title.length >= 3 && text.length >= 40) add({ kind: k, title, text });
    } else if (k === 'list') {
      const title = line(x.title, 80),
        lines = (Array.isArray(x.lines) ? x.lines : Array.isArray(x.items) ? x.items : [])
          .map(l => line(l, 120))
          .filter(Boolean)
          .slice(0, 30);
      if (title.length >= 3 && lines.length) add({ kind: k, title, lines });
    } else if (k === 'link') {
      const url = contextUrl(x.url);
      if (url)
        add({
          kind: k,
          title: line(x.title, 80) || url.replace(/^https?:\/\//, '').slice(0, 80),
          url,
          note: line(x.note, 160),
        });
    } else if (k === 'habit') {
      const name = line(x.name, 80);
      if (name.length >= 3) add({ kind: k, name });
    } else {
      // screening, programme, recipes, people: only that it is there, and what it is called
      add({
        kind: k,
        title: line(x.title, 80),
        ...(Number.isInteger(x.n) && x.n > 0 ? { n: Math.min(x.n, 999) } : {}),
      });
    }
  }
  const missed = (Array.isArray(raw.missed) ? raw.missed : [])
    .map(m => line(m, 160))
    .filter(Boolean)
    .slice(0, 8);
  return { pieces, missed };
}
