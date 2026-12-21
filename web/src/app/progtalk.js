// @ts-check
/* Building a programme or a workout by talking to Ember AI: the rules, on their own so they can be tested in
   Node. Nothing here draws, stores or sends anything. (Owner's approval, 6 December 2026, of "Library with
   Ember AI: the plan". The screens are in 08vt-progtalk.js, the prompt and the server's check in
   supabase/functions/_shared.)

   Each turn Ember AI gives the whole programme back. What changed is worked out here by comparing it with the
   one before, never taken from what Ember AI says it did, so the list of changes and the Changed marks are true
   to what is on the screen. */
export {
  programmeTalkCheck,
  TALK_MAX_DAYS,
  TALK_MAX_ITEMS,
} from '../../../supabase/functions/_shared/programme-talk.js';

import { tidyRows, showOf, setType, isClock, cleanMin, cleanRounds, cleanRir, cleanSt, ruleWords } from './progplan.js';

/** How many earlier turns of the conversation go with a request, and how long they may be. */
export const TALK_TURNS = 6;
export const TALK_ASK_MAX = 600;
/** The most lines of "what changed" shown under a reply; the rest are counted. */
export const TALK_LINES = 7;

const low = s => String(s || '').toLowerCase();

/** Which kind of thing the words ask for: one session ('wo') or a programme ('prog'). */
export function talkKind(text) {
  const t = low(text);
  if (/\b(programme|program|plan|split|weeks?|days? (a|per) week|times? (a|per) week|\d\s*-?\s*days?)\b/.test(t))
    return 'prog';
  return /\b(workout|session|circuit|finisher|warm-?up|wod|emom|amrap)\b/.test(t) ? 'wo' : 'prog';
}

/** The draft as Ember AI is given it: what a day asks for and nothing else a coach has put on it. */
export function talkDraft(p) {
  const days = ((p && p.days) || []).filter(d => d && (d.items || []).length);
  if (!days.length) return 'none';
  return JSON.stringify({
    name: p.n || '',
    about: p.about || '',
    weeks: p.weeks || 0,
    ...(p.rule ? { rule: p.rule } : {}),
    days: days.map(d => ({
      name: d.n || '',
      focus: d.focus || '',
      items: d.items.map(it => ({
        ex: it.ex,
        sets: it.sets,
        reps: it.reps,
        rest: it.rest || 0,
        ...(it.note ? { note: it.note } : {}),
        ...(it.ss ? { ss: 1 } : {}),
        ...(cleanSt(it.st) ? { st: it.st } : {}),
        ...(isClock(it.st) ? { min: cleanMin(it.min) } : {}),
        ...(it.rir ? { rir: it.rir } : {}),
        ...(it.tempo ? { tempo: it.tempo } : {}),
      })),
    })),
  });
}

/** The conversation so far, as it is sent: the last few turns, each cut short. */
export function talkHistory(turns, who = 'Coach') {
  return (turns || [])
    .filter(t => t && t.t && !t.err)
    .slice(-TALK_TURNS)
    .map(t => (t.who === 'me' ? who : 'Ember AI') + ': ' + String(t.t).replace(/\s+/g, ' ').slice(0, 240))
    .join('\n');
}

/* ---------- which day of the one before a day of the new one is ---------- */
function pairDays(a, b) {
  const pair = new Array(b.length).fill(-1),
    used = new Set();
  b.forEach((d, i) => {
    const j = a.findIndex((x, k) => !used.has(k) && low(x.n).trim() === low(d.n).trim() && low(d.n).trim());
    if (j >= 0) {
      pair[i] = j;
      used.add(j);
    }
  });
  b.forEach((d, i) => {
    if (pair[i] >= 0) return;
    let best = -1,
      most = 0;
    a.forEach((x, k) => {
      if (used.has(k)) return;
      const ids = new Set((x.items || []).map(it => it.ex)),
        n = (d.items || []).filter(it => ids.has(it.ex)).length;
      if (n > most) {
        most = n;
        best = k;
      }
    });
    if (best >= 0) {
      pair[i] = best;
      used.add(best);
    }
  });
  return { pair, gone: a.map((_, k) => k).filter(k => !used.has(k)) };
}
/* the items of one day paired with the same exercise in another: the first with the first, and so on */
function pairItems(from, to) {
  const left = from.map((it, j) => ({ it, j })),
    out = new Array(to.length).fill(-1);
  to.forEach((it, i) => {
    const k = left.findIndex(x => x.it.ex === it.ex);
    if (k >= 0) out[i] = left.splice(k, 1)[0].j;
  });
  return { same: out, gone: left.map(x => x.j) };
}

/**
 * Ember AI's reply laid over the programme before it. Everything a coach put on an exercise that Ember AI is
 * never shown (tempo, effort, swaps, a demo) stays with that exercise; an exercise that is not in the library
 * is left out and named in `left`.
 * @param {any} before the programme as it stood (days of { n, focus, items })
 * @param {any} reply what programmeTalkCheck let through
 * @param {(ex: string, name: string) => string} find the library's id for an exercise, or ''
 */
export function talkMerge(before, reply, find) {
  const was = (before && before.days) || [],
    left = [],
    uses = { tempo: false, rir: false },
    { pair } = pairDays(
      was,
      reply.days.map(d => ({ n: d.name, items: d.items.map(it => ({ ex: find(it.ex, it.name || '') })) })),
    );
  const days = reply.days
    .map((d, i) => {
      const old = pair[i] >= 0 ? was[pair[i]] : null,
        pool = (old ? old.items : []).slice();
      const items = d.items
        .map(it => {
          const ex = find(it.ex, it.name || '');
          if (!ex) {
            left.push(it.name || it.ex);
            return null;
          }
          let k = pool.findIndex(x => x.ex === ex),
            prev = k >= 0 ? pool.splice(k, 1)[0] : null;
          if (!prev) for (const od of was) if ((prev = od.items.find(x => x.ex === ex))) break;
          const keep = { ...(prev || {}) };
          delete keep.note;
          delete keep.ss;
          const row = {
            ...keep,
            ex,
            sets: it.sets,
            reps: it.reps,
            rest: it.rest,
            ...(it.note ? { note: it.note } : {}),
            ...(it.ss ? { ss: 1 } : {}),
          };
          // a set type, minutes, reps in reserve and a tempo: what the reply names is set or taken off, what it
          // does not name stays as the coach had it
          if ('st' in it) {
            delete row.st;
            delete row.min;
            if (it.st !== 'fortime') delete row.sp; // splits belong to a piece done for time
            if (cleanSt(it.st)) {
              row.st = it.st;
              if (isClock(it.st)) {
                row.min = cleanMin(it.min);
                row.sets = it.st === 'fortime' ? cleanRounds(it.sets) : 1;
                row.rest = 0;
              }
            }
          }
          for (const f of /** @type {('rir' | 'tempo')[]} */ (['rir', 'tempo']))
            if (f in it) {
              const v = f === 'rir' ? cleanRir(it[f]) : String(it[f] || '').slice(0, 16);
              v ? (row[f] = v) : delete row[f];
              if (v) uses[f] = true;
            }
          return row;
        })
        .filter(Boolean);
      tidyRows(items);
      return items.length ? { ...(old || {}), n: d.name, focus: d.focus, items } : null;
    })
    .filter(Boolean);
  return {
    p: {
      ...before,
      n: reply.name || before.n || '',
      about: reply.about || before.about || '',
      ...(reply.weeks || before.weeks ? { weeks: reply.weeks } : {}),
      // only what the reply names changes how it moves on from week to week
      ...(reply.rule ? { rule: { up: 'reps', ...(before.rule || {}), ...reply.rule } } : {}),
      days,
      // a column Ember AI filled in is switched on, so the coach sees it and the client gets it
      ...(uses.tempo || uses.rir
        ? {
            show: {
              tempo: showOf(before).tempo || uses.tempo,
              rir: showOf(before).rir || uses.rir,
            },
          }
        : {}),
    },
    left,
  };
}

const lineOf = it => {
  const t = setType(cleanSt(it.st));
  return (
    (isClock(it.st)
      ? `${t.n} ${cleanMin(it.min)} min${it.st === 'fortime' && it.sets > 1 ? ', ' + it.sets + ' rounds' : ''} · ${it.reps}`
      : `${it.sets} × ${it.reps}${it.rest ? ' · ' + it.rest + 's' : ''}${t && t.k ? ' · ' + t.n : ''}`) +
    (it.rir ? ' · RIR ' + it.rir : '') +
    (it.tempo ? ' · tempo ' + it.tempo : '')
  );
};

/**
 * What changed between two versions of a programme, in plain lines, and which exercises of the new one to mark.
 * @param {any} a the one before
 * @param {any} b the one now
 * @param {(it: any) => string} nameOf an exercise's name
 * @returns {{ lines: string[], more: number, marks: [number, number][] }}
 */
export function talkDiff(a, b, nameOf) {
  const lines = [],
    marks = [],
    ad = (a && a.days) || [],
    bd = (b && b.days) || [];
  if (!ad.some(d => (d.items || []).length)) return { lines: [], more: 0, marks: [] };
  if ((a.n || '') !== (b.n || '') && b.n) lines.push(`Renamed to ${b.n}`);
  if ((a.weeks || 0) !== (b.weeks || 0)) lines.push(b.weeks ? `Now ${b.weeks} weeks` : 'Now ongoing');
  const light = r => (r && +r.deload) || 0,
    moves = r => ruleWords({ up: 'reps', ...(r || {}), deload: 0 });
  if (light(a.rule) !== light(b.rule))
    lines.push(light(b.rule) ? `A lighter week every ${light(b.rule)} weeks, at about 60%` : 'No lighter week now');
  if (moves(a.rule) !== moves(b.rule)) lines.push(`Week to week: ${moves(b.rule)}`);
  const { pair, gone } = pairDays(ad, bd);
  gone.forEach(k => lines.push(`${ad[k].n} removed`));
  bd.forEach((d, i) => {
    const items = d.items || [];
    if (pair[i] < 0) {
      lines.push(`${d.n} added, ${items.length} exercise${items.length === 1 ? '' : 's'}`);
      items.forEach((_, j) => marks.push([i, j]));
      return;
    }
    const old = ad[pair[i]],
      oi = old.items || [],
      { same, gone: out } = pairItems(oi, items),
      fresh = items.map((_, j) => j).filter(j => same[j] < 0);
    if (low(old.n).trim() !== low(d.n).trim()) lines.push(`${old.n} is now ${d.n}`);
    // one out and one in is a swap; what is left over was removed or added
    const swaps = Math.min(out.length, fresh.length);
    for (let k = 0; k < swaps; k++) {
      lines.push(`${nameOf(oi[out[k]])} is now ${nameOf(items[fresh[k]])} on ${d.n}`);
      marks.push([i, fresh[k]]);
    }
    out.slice(swaps).forEach(j => lines.push(`${nameOf(oi[j])} removed from ${d.n}`));
    fresh.slice(swaps).forEach(j => {
      lines.push(`${nameOf(items[j])} added to ${d.n}`);
      marks.push([i, j]);
    });
    let paired = 0,
      unpaired = 0;
    items.forEach((it, j) => {
      if (same[j] < 0) return;
      const was = oi[same[j]];
      if (lineOf(was) !== lineOf(it)) {
        lines.push(`${nameOf(it)} on ${d.n}: ${lineOf(was)} is now ${lineOf(it)}`);
        marks.push([i, j]);
      } else if ((was.note || '') !== (it.note || '')) {
        lines.push(`${nameOf(it)} on ${d.n}: ${it.note ? 'note changed' : 'note removed'}`);
        marks.push([i, j]);
      }
      if (!!was.ss !== !!it.ss) {
        it.ss ? paired++ : unpaired++;
        marks.push([i, j]);
      }
    });
    if (paired)
      lines.push(
        `${paired} exercise${paired === 1 ? '' : 's'} on ${d.n} now run${paired === 1 ? 's' : ''} into the next`,
      );
    if (unpaired) lines.push(`${unpaired} superset${unpaired === 1 ? '' : 's'} on ${d.n} undone`);
    // the same exercises in another order
    const kept = same.filter(j => j >= 0);
    if (kept.some((j, k) => k && j < kept[k - 1])) lines.push(`Order changed on ${d.n}`);
  });
  if (pair.filter(k => k >= 0).some((k, i, l) => i && k < l[i - 1])) lines.push('Days put in a new order');
  const seen = new Set(),
    uniq = marks.filter(m => !seen.has(m.join(':')) && seen.add(m.join(':')));
  return { lines: lines.slice(0, TALK_LINES), more: Math.max(0, lines.length - TALK_LINES), marks: uniq };
}

/* ---------- the part of the exercise list a change is sent with ---------- */
const GROUP_WORDS = {
  legs: /\b(legs?|quads?|hamstrings?|calf|calves|squats?|lunges?|knees?|lower)\b/,
  glutes: /\b(glutes?|hips?|bum|lower)\b/,
  chest: /\b(chest|pecs?|push|bench|upper)\b/,
  back: /\b(back|lats?|pull|rows?|upper)\b/,
  shoulders: /\b(shoulders?|delts?|push|overhead|upper)\b/,
  arms: /\b(arms?|biceps?|triceps?|curls?|upper)\b/,
  core: /\b(core|abs?|abdominals?|planks?|trunk)\b/,
  power: /\b(power|jumps?|plyo\w*|explosive|olympic)\b/,
  cond: /\b(conditioning|cardio|finisher|intervals?|engine|hiit|run|row|bike|sled)\b/,
  mobility: /\b(mobility|stretch\w*|warm-?up|cool-?down)\b/,
  rehab: /\b(rehab|prehab)\b/,
};
/* words that mean the whole programme is being reshaped, so anything in the library might be needed */
const BROAD =
  /\b((\d|one|two|three|four|five|six|seven|a|another|more|fewer|extra) days?|days? (a|per) week|split|whole|everything|all of|full body|programme|program|rewrite|start again|restructure|balance|volume|longer|more exercises|variety|different)\b/;
const KIT_WORDS = {
  bb: /\b(barbells?)\b/,
  db: /\b(dumbbells?)\b/,
  kb: /\b(kettlebells?)\b/,
  machine: /\b(machines?|leg press)\b/,
  cable: /\b(cables?|pulley)\b/,
  band: /\b(bands?)\b/,
  smith: /\b(smith)\b/,
  ez: /\b(ez)\b/,
  trap: /\b(trap bar|hex bar)\b/,
  trx: /\b(trx|suspension|rings)\b/,
  landmine: /\b(landmine)\b/,
  medball: /\b(med(icine)? ?balls?|slam balls?)\b/,
};
/* kit that means a gym: with any of it in the draft, or the word said, every kind of kit is offered */
const GYM_KIT = ['bb', 'machine', 'cable', 'smith'];

/**
 * The exercises a request is sent with. The first draft gets the whole library. A change gets the exercises
 * already in the draft, plus those that could take their place: the body parts the words are about (or all of
 * them, when the words reshape the whole thing), in the kit the draft already uses or the words name.
 * @param {{ id: string, n: string, g: string, eq: string }[]} all
 * @param {any} draft
 * @param {string} ask
 */
export function talkCatalog(all, draft, ask) {
  const t = low(ask),
    by = new Map(all.map(e => [e.id, e])),
    inDraft = new Set(),
    kit = new Set(['bw', 'other']);
  for (const d of (draft && draft.days) || [])
    for (const it of d.items || []) {
      inDraft.add(it.ex);
      const e = by.get(it.ex);
      if (e) kit.add(e.eq);
    }
  if (!inDraft.size) return all;
  for (const [k, re] of Object.entries(KIT_WORDS)) if (re.test(t)) kit.add(k);
  const anyKit = /\b(gym|any kit|more kit)\b/.test(t) || GYM_KIT.some(k => kit.has(k));
  const groups = new Set();
  for (const [g, re] of Object.entries(GROUP_WORDS)) if (re.test(t)) groups.add(g);
  // an exercise of the draft named in the words brings its body part with it
  for (const id of inDraft) {
    const e = by.get(id);
    if (!e) continue;
    const words = low(e.n)
      .split(/[^a-z]+/)
      .filter(w => w.length > 3);
    if (words.length && words.every(w => t.includes(w))) groups.add(e.g);
  }
  const every = !groups.size || BROAD.test(t);
  return all.filter(e => inDraft.has(e.id) || ((anyKit || kit.has(e.eq)) && (every || groups.has(e.g))));
}

/** A request's exercise list as text, a line an exercise. */
export const talkCatalogText = (list, kitName) =>
  list.map(e => `${e.id}: ${e.n} (${e.g}, ${low(kitName(e.eq))})`).join('\n');
