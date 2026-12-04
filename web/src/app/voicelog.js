// @ts-check
// Saying what you ate: when listening should end, and the foods a person has logged before.
//
// Listening ends when the person taps to finish or lets go of the microphone. A long quiet only ends it as a
// safety net, and longer still when the words so far stop mid-sentence ("two eggs and"), so a pause to think
// is never taken for the end. What was heard is not sent until listening has ended.
//
// Ember AI is given the person's own foods (their name, brand, portions and usual amount, never when or how
// often) so that "four eggs" can be the egg they always log, and says which one it used by its key (p1, p2...).
// Nothing here goes anywhere by itself.

/** Quiet after the last word that ends listening by itself, in milliseconds. */
export const VOICE_PAUSE = 4000;
/** The same, when the words so far stop mid-sentence. */
export const VOICE_PAUSE_MID = 7000;
/** How many of the person's own foods Ember AI is shown. */
export const PAST_MAX = 40;

// words a sentence does not end on: joining words, articles, amounts with nothing after them, and fillers
const TAIL =
  /(?:^|[\s,])(and|with|plus|or|but|then|also|a|an|the|some|of|on|in|to|for|at|from|my|of the|half|a few|a couple|couple|one|two|three|four|five|six|seven|eight|nine|ten|um+|uh+|erm*|er|like|so)\s*$/i;

/** Do the words so far stop mid-sentence? */
export function midSentence(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  return /,$/.test(t) || TAIL.test(t);
}

/** How long a quiet ends listening by itself, given what has been heard so far. */
export function quietFor(text) {
  return midSentence(text) ? VOICE_PAUSE_MID : VOICE_PAUSE;
}

/**
 * The person's own foods to show Ember AI, most logged first, then the most recent. Recipes and saved meals
 * are left out (a recipe is matched by its own name), and so is a food Ember AI estimated.
 * @param {any[]} rec P.rec: the foods logged lately, newest first
 * @param {number} [max]
 * @returns {{ key: string, food: any }[]}
 */
export function pastFoods(rec, max = PAST_MAX) {
  return (Array.isArray(rec) ? rec : [])
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r && r.n && !(r.id && /^r/.test(r.id)) && r.src !== 'AI' && Number(r.k) >= 0)
    .sort((a, b) => (b.r.ct || 0) - (a.r.ct || 0) || a.i - b.i)
    .slice(0, max)
    .map(({ r }, n) => ({ key: 'p' + (n + 1), food: r }));
}

/** How many of the person's saved meals and recipes Ember AI is shown. */
export const SAVED_MAX = 25;

/**
 * The person's saved meals and recipes, as foods Ember AI can name by key (s1, s2...), so "my protein oats"
 * logs the one they saved. Only the name and figures go.
 * @param {Record<string, any>} recipes S.recipes
 * @param {(r: any) => any} toFood recipeFood
 * @param {number} [max]
 * @returns {{ key: string, food: any, saved: true }[]}
 */
export function savedFoods(recipes, toFood, max = SAVED_MAX) {
  return Object.values(recipes || {})
    .filter(r => r && r.n && Array.isArray(r.items) && r.items.length)
    .slice(0, max)
    .map((r, n) => ({ key: 's' + (n + 1), food: toFood(r), saved: /** @type {true} */ (true) }));
}

/** Words that only take back what was just logged ("scratch that", "undo"), so no Ember AI call is needed. */
const UNDO =
  /^(?:(?:no,?\s*)?(?:undo|undo that|scratch that|cancel that|take that (?:back|off)|take it (?:back|off)|delete that|remove that|forget that|ignore that|that'?s wrong,? (?:undo|take it off)))[.!]?$/i;
/** Are these words only asking to take back the last log? */
export function undoAsked(text) {
  return UNDO.test(String(text || '').trim());
}

/**
 * A day a past meal may be copied from: a date before today, at most 14 days back. Empty when it is not one.
 * @param {string} date YYYY-MM-DD
 * @param {string} today YYYY-MM-DD
 */
export function copyFrom(date, today) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/;
  if (!m.test(String(date || '')) || !m.test(String(today || ''))) return '';
  const back = (Date.parse(today + 'T12:00:00Z') - Date.parse(date + 'T12:00:00Z')) / 864e5;
  return back >= 1 && back <= 14 ? date : '';
}

const NUMS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, 'half a': 0.5 };
const CUPS = { glass: 250, cup: 250, mug: 300, bottle: 500, pint: 568, litre: 1000, liter: 1000, l: 1000, ml: 1 };
const WATER =
  /^(?:(?:add|log|i had|i drank|had|drank|just had)\s+)?(half a|an?|one|two|three|four|five|six|half|\d+(?:\.\d+)?)\s*(glass(?:es)?|cups?|mugs?|bottles?|pints?|lit(?:re|er)s?|l|ml|millilit(?:re|er)s?)\s+(?:of\s+)?(?:still\s+|sparkling\s+|fizzy\s+)?water[.!]?$/i;
/**
 * Millilitres of water when the words are only that ("a pint of water", "500 ml of water", "two glasses of
 * water"), so it is logged at once with no call to Ember AI; 0 for anything else.
 */
export function waterAsked(text) {
  const m = WATER.exec(String(text || '').trim());
  if (!m) return 0;
  const n = NUMS[m[1].toLowerCase()] || Number(m[1]);
  const w = m[2].toLowerCase(),
    u = /^(ml|millilit)/.test(w)
      ? 'ml'
      : /^(l$|lit)/.test(w)
        ? 'litre'
        : w.replace(/(es|s)$/, '').replace(/^bottl$/, 'bottle');
  const ml = Math.round(n * (CUPS[u] || 0));
  return ml > 0 && ml <= 3000 ? ml : 0;
}

const one = x => Math.round(Number(x) || 0);

/**
 * One line for each food, for Ember AI to choose from.
 * @param {{ key: string, food: any, saved?: boolean }[]} list from pastFoods and savedFoods
 * @param {(food: any) => string} [usual] the amount the person usually logs, in words
 */
export function pastLines(list, usual) {
  return list
    .map(({ key, food: f, saved }) => {
      const ports = (f.ports || [])
        .filter(p => Array.isArray(p) && p[0] && Number(p[1]) > 0)
        .slice(0, 3)
        .map(p => String(p[0]) + ' = ' + one(p[1]) + ' g')
        .join(', ');
      const u = usual ? usual(f) : '';
      return (
        key +
        ': ' +
        String(f.n).slice(0, 70) +
        (f.b ? ' (' + String(f.b).slice(0, 30) + ')' : '') +
        (saved ? ' (saved meal or recipe)' : '') +
        ', ' +
        one(f.k) +
        ' kcal per 100 g' +
        (ports ? '; ' + ports : '') +
        (u ? '; usually ' + u : '')
      );
    })
    .join('\n');
}

/**
 * The food an item names by its key, if it is one of the list.
 * @param {any} item a parsed item, with "past" when Ember AI used one of the person's own foods
 * @param {{ key: string, food: any }[]} list
 */
export function pastPick(item, list) {
  const k =
    item &&
    String(item.past || '')
      .trim()
      .toLowerCase();
  if (!k) return null;
  const hit = (list || []).find(x => x.key === k);
  return hit ? hit.food : null;
}
