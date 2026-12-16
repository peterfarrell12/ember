// @ts-check
// Ember AI in Sales, the rules: what a press sends about one lead, and how a reply is made safe before it is
// shown. Ember AI is asked only on a press, prepares and never sends, and is given a first name, the stage,
// where they came from and the timeline with every email address, phone number, account name and link taken
// out. No amount of money goes, and nothing from a client's side of Ember. Nothing it writes is kept unless
// the person saves it. The screens are in 08vz-salesai.js and the tasks in ai-tasks.js (lead_replies,
// lead_summary, call_notes).
import { eventWords, srcWords } from './sales.js';
import { SL_OBJ } from './salesclose.js';

/** How much of a timeline is sent: the newest lines that fit. */
export const AI_TL_MAX = 6000;
/** The longest transcript that is read; anything past it is cut from the middle, and the screen says so. */
export const AI_TR_MAX = 24000;
export const AI_TR_MIN = 200;
/** The events of a timeline that say something about the person. Money events and plain edits are left out. */
const AI_KINDS = new Set([
  'created',
  'applied',
  'again',
  'enquiry',
  'note',
  'talk',
  'stage',
  'task',
  'task_done',
  'call',
  'call_moved',
  'call_off',
  'call_went',
  'invited',
]);

/**
 * Text with what could name or reach a person taken out: email addresses, links, account names and phone
 * numbers, and the lead's own last name. What is left is still the coach's words.
 * @param {any} text @param {{ last?: string }} [lead]
 */
export function aiScrub(text, lead = {}) {
  let t = String(text == null ? '' : text)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/(^|[\s(,;:])@[\w.]{2,}/g, '$1[account]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, m => (m.replace(/\D/g, '').length >= 7 ? '[number]' : m));
  const last = String(lead.last || '').trim();
  if (last.length >= 3)
    t = t.replace(new RegExp('\\s?\\b' + last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi'), '');
  return t.replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * A lead's timeline as lines for Ember AI, oldest first, the newest kept when it is long.
 * @param {any[]} events newest first, as the page holds them
 * @param {any} lead @param {any} [ctx] what eventWords needs: stages, names, me
 * @param {number} [max]
 */
export function aiTimeline(events, lead, ctx = {}, max = AI_TL_MAX) {
  const lines = [];
  let room = max;
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || !AI_KINDS.has(e.kind)) continue;
    const w = eventWords(e, { ...ctx, names: {} }),
      text = aiScrub(w.text, lead)
        .replace(/\s*\n\s*/g, ' ')
        .slice(0, 500),
      line = String(e.at || '').slice(0, 10) + ' · ' + aiScrub(w.head, lead) + (text ? ': ' + text : '');
    if (line.length + 1 > room) break;
    room -= line.length + 1;
    lines.push(line);
  }
  return lines.reverse().join('\n');
}

/**
 * The few facts sent beside the timeline. Never an email, a phone number, an amount or a last name.
 * @param {any} lead @param {{ stage?: string, today?: string, answers?: { q: string, a: string }[] }} [o]
 */
export function aiFacts(lead, o = {}) {
  const l = lead || {},
    days = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5)),
    now = o.today || new Date().toISOString(),
    src = l.src ? (srcWords(l.src) || '').replace(/^(A|An|The|Your) /, m => m.toLowerCase()) : '',
    ans = (o.answers || [])
      .filter(x => x && x.q && x.a)
      .slice(0, 8)
      .map(x => aiScrub(x.q, l).slice(0, 120) + ' ' + aiScrub(x.a, l).slice(0, 240));
  return [
    o.stage ? 'Stage: ' + o.stage : '',
    src ? 'Came from: ' + src : '',
    l.at ? 'Came in ' + days(l.at, now) + ' days ago' : '',
    l.lastTouch ? 'Last spoken to ' + days(l.lastTouch, now) + ' days ago' : l.firstTouch ? '' : 'Not answered yet',
    ans.length ? 'What they answered: ' + ans.join(' | ') : '',
  ]
    .filter(Boolean)
    .join('. ')
    .slice(0, 1600);
}

/* a sentence that promises a result or reads as a health claim is not shown as a draft to send to a lead */
const AI_NO = /\b(guarantee[ds]?|promise[ds]?|cure[ds]?|diagnos\w+|medication|risk[- ]free|100\s?%)\b/i;
const line = (x, n) =>
  String(x == null ? '' : x)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/**
 * Reply drafts made safe: up to three, each with a short name, none with a promise or a health claim.
 * @param {any} r @returns {{ l: string, t: string }[]}
 */
export function aiReplies(r) {
  const xs = r && typeof r === 'object' && Array.isArray(r.replies) ? r.replies : [];
  return xs
    .filter(x => x && typeof x.text === 'string' && x.text.trim() && !AI_NO.test(x.text))
    .map(x => ({ l: line(x.label, 40) || 'A reply', t: String(x.text).trim().slice(0, 700) }))
    .slice(0, 3);
}

/**
 * A summary made safe: up to five short lines and one next step, or null when there is nothing to show.
 * @param {any} r @returns {{ lines: string[], next: string } | null}
 */
export function aiSummary(r) {
  if (!r || typeof r !== 'object') return null;
  const lines = (Array.isArray(r.lines) ? r.lines : [])
    .filter(x => typeof x === 'string' && x.trim())
    .map(x => line(x, 220))
    .slice(0, 5);
  return lines.length ? { lines, next: line(typeof r.next === 'string' ? r.next : '', 220) } : null;
}

/**
 * A transcript as it is sent: trimmed, and when too long the middle is left out. `cut` says whether it was.
 * @param {any} text @returns {{ t: string, cut: boolean, ok: boolean }}
 */
export function transcriptCut(text) {
  const t = String(text == null ? '' : text)
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (t.length <= AI_TR_MAX) return { t, cut: false, ok: t.length >= AI_TR_MIN };
  const half = AI_TR_MAX / 2 - 20;
  return { t: t.slice(0, half) + '\n[...]\n' + t.slice(-half), cut: true, ok: true };
}

/**
 * Notes from a transcript made safe: plain lines for the notes box, and objections only from Ember's own list.
 * @param {any} r @param {{ last?: string }} [lead]
 * @returns {{ notes: string, obj: string[] } | null}
 */
export function aiCallNotes(r, lead = {}) {
  if (!r || typeof r !== 'object') return null;
  const notes = (Array.isArray(r.notes) ? r.notes : typeof r.notes === 'string' ? r.notes.split('\n') : [])
      .filter(x => typeof x === 'string' && x.trim())
      .map(x => aiScrub(line(x.replace(/^[-*•]\s*/, ''), 300), lead))
      .filter(Boolean)
      .slice(0, 12),
    keys = SL_OBJ.map(x => x[0]),
    obj = [...new Set((Array.isArray(r.objections) ? r.objections : []).filter(k => keys.includes(k)))].slice(0, 8);
  return notes.length ? { notes: notes.join('\n'), obj } : null;
}

/** The sentences on these screens, drafted for the owner and Cillian to check. */
export const SL_AI_WORDS = {
  replies: 'Ember AI drafted these from their timeline. Nothing is sent: copy one, change it, and send it yourself.',
  summary: 'Made by Ember AI from the timeline below, just now. It is not kept.',
  told: 'Ember AI is given their first name, their stage and the timeline with emails, numbers and links taken out. No amount goes.',
  dropped: 'A draft that promised a result was left out.',
  short: 'There is not enough on their timeline yet for a summary.',
  // written for the owner at his word (16 December 2026): his and Cillian's to adjust. The version is kept
  // on the call with the day it was ticked (sales_call_note, recok)
  rec: 'I told them this call was being recorded and that Ember AI would help make notes from it, and they agreed.',
  recV: 'rec-1',
  paste:
    'Paste the transcript of this call. It is read once to draft notes and is not kept: only the notes you save stay. Ember records nothing itself.',
  cut: 'This transcript is long, so the middle was left out of what Ember AI read.',
  notes: 'Drafted by Ember AI from the transcript. Check them against what was said before you rely on them.',
};
