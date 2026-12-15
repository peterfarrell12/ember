// @ts-check
/* What Ember AI knows about a coach's business: a form the coach fills in, can read and can wipe. It is never
   learned by itself and never holds anything about a client or a lead. Nothing here draws, stores or sends
   anything. (Owner's approval, 15 December 2026, of "Ask Ember AI and the Ember AI page: the plan":
   https://claude.ai/artifact/44mfLFLrfsiUPZNYV8bHGk. The table is coach_ai_memory; the screen is in
   08vz-aimemory.js.) */
import { FACT_HEADS, MEM_MAX } from '../../../supabase/functions/_shared/ask.js';

const tidy = (s, max) =>
  String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const low = s => String(s || '').toLowerCase();

/** The kinds a coach's memory holds. `voice` and `sample` are kept for the content work and not written yet. */
export const MEM_KINDS = ['fact', 'avoid', 'voice', 'sample'];

/**
 * A line ready to save, or why it cannot be.
 * @param {{ kind: string, head?: string, t: string }} line
 * @param {{ rows?: any[], names?: string[] }} [have] what is saved already, and the names of the coach's
 *   clients and leads (first and whole), which a line may not carry
 * @returns {{ ok: true, line: { kind: string, head: string, t: string } } | { ok: false, why: string }}
 */
export function memCheck(line, have = {}) {
  const kind = line && line.kind,
    rows = have.rows || [];
  if (kind !== 'fact' && kind !== 'avoid') return { ok: false, why: 'That cannot be saved here.' };
  const t = tidy(line.t, kind === 'fact' ? MEM_MAX.fact : MEM_MAX.word);
  if (!t) return { ok: false, why: 'There is nothing to save.' };
  const head = kind === 'fact' ? (FACT_HEADS.some(h => h[0] === line.head) ? String(line.head) : 'free') : '';
  const who = memNames(t, have.names || []);
  if (who)
    return {
      ok: false,
      why: `That names ${who}. Ember AI keeps nothing about a client or a lead, so it was not saved. Notes about a person go on their own page.`,
    };
  const same = rows.filter(r => r.kind === kind);
  if (same.some(r => low(r.t) === low(t) && (kind !== 'fact' || r.head === head)))
    return { ok: false, why: 'That is saved already.' };
  // one line under each fixed heading; the free lines share what is left
  const replaces = kind === 'fact' && head !== 'free' && same.some(r => r.head === head);
  if (!replaces && same.length >= (kind === 'fact' ? MEM_MAX.facts : MEM_MAX.avoid))
    return {
      ok: false,
      why:
        kind === 'fact'
          ? `You have ${MEM_MAX.facts} facts saved, which is the most. Delete one first.`
          : `You have ${MEM_MAX.avoid} words saved, which is the most. Delete one first.`,
    };
  return { ok: true, line: { kind, head, t } };
}

/**
 * The first of the coach's people a line names, or ''. A first name counts only as a whole word and only when
 * it is four letters or more, so "Max effort" or "May" does not stop an honest fact; a whole name always counts.
 * @param {string} text
 * @param {string[]} names
 */
export function memNames(text, names) {
  const t = ' ' + low(text).replace(/[^a-z0-9' -]+/g, ' ') + ' ';
  for (const raw of names) {
    const full = low(raw).replace(/\s+/g, ' ').trim();
    if (!full) continue;
    const first = full.split(' ')[0];
    if (full.includes(' ') && t.includes(' ' + full + ' ')) return String(raw).trim();
    if (first.length >= 4 && new RegExp(`(^|[^a-z])${first.replace(/[^a-z]/g, '')}('s)?([^a-z]|$)`).test(t)) {
      // a first name that is also an everyday word is not taken as a person
      if (!EVERYDAY.has(first)) return String(raw).trim().split(' ')[0];
    }
  }
  return '';
}
const EVERYDAY = new Set([
  'grace',
  'faith',
  'hope',
  'will',
  'rose',
  'mark',
  'bill',
  'jack',
  'dawn',
  'summer',
  'april',
  'june',
  'august',
  'holly',
  'ivy',
  'sunny',
  'rich',
  'drew',
  'chase',
  'page',
  'joy',
  'iris',
  'olive',
  'pearl',
  'ruby',
  'amber',
  'ember',
  'coach',
  'penny',
  'frank',
  'earnest',
  'miles',
  'chip',
  'dash',
  'lance',
  'pat',
  'rob',
  'sue',
  'max',
  'may',
]);

/** A summary for the page: "How you write, 6 business facts, 3 words to avoid", or '' with nothing saved. */
export function memSummary(rows, tone) {
  const facts = (rows || []).filter(r => r.kind === 'fact').length,
    avoid = (rows || []).filter(r => r.kind === 'avoid').length,
    parts = [];
  if (tone) parts.push('how you write');
  if (facts) parts.push(facts === 1 ? '1 business fact' : `${facts} business facts`);
  if (avoid) parts.push(avoid === 1 ? '1 word to avoid' : `${avoid} words to avoid`);
  const s = parts.join(', ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

/**
 * What "Remember this" offers to save from some words: a short fact under "Anything else", or, for a line that
 * says what the coach never says, the word itself.
 * @param {string} text
 * @returns {{ kind: 'fact' | 'avoid', head: string, t: string } | null}
 */
export function rememberOffer(text) {
  const t = tidy(text, 600);
  if (!t) return null;
  const never = /\b(?:i )?(?:never|don'?t|do not|wouldn'?t) (?:say|use|write)\s+["'“‘]?([^"'”’.,;]{2,40})["'”’]?/i.exec(
    t,
  );
  if (never) return { kind: 'avoid', head: '', t: tidy(never[1], MEM_MAX.word) };
  return { kind: 'fact', head: 'free', t: tidy(t, MEM_MAX.fact) };
}

/** What Forget everything removes, named before it does. */
export function forgetWords(rows, tone) {
  const s = memSummary(rows, tone);
  return s
    ? `This removes ${s.toLowerCase()}. Ember AI will be told nothing about how you write or your business until you save something again. It cannot be undone.`
    : 'There is nothing saved to forget.';
}
