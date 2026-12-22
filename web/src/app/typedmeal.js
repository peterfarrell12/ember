/* A meal typed in the Add sheet's search ("2 eggs and toast", "chicken, rice and peas") taken apart by rules, so
   a plain list of foods can be logged at once without asking Ember AI and without a connection.

   Nothing here knows any food: it gives back the parts, each with the words to look up and the amount written in
   front of it, and the screen shows them only when every part is a food in the lists. Anything that does not read
   as a plain list gives null, and Ember AI is offered as before: a wrong guess is worse than no guess. */

/** One food of the meal: the words to look up, how many (or grams and millilitres), and whether that was weighed.
 * @typedef {{ q: string, n: number, weighed: boolean, said: boolean }} MealPart */

export const MEAL_MAX = 6;

const COUNT = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
/* one of these is one of the food's own everyday portion: "2 slices of toast", "a bowl of porridge" */
const PIECE = /^(?:slices?|pieces?|rashers?|bowls?|mugs?|pints?|glass(?:es)?|portions?|bottles?|cans?)\s+(?:of\s+)?/;
/* a spoon, a cup or a handful is not a portion Ember can count, so the meal is left to Ember AI */
const LOOSE = /\b(?:cups?|tbsps?|tsps?|tablespoons?|teaspoons?|spoons?|spoonfuls?|handfuls?|half|quarter|oz|ounces?)\b/;
/* a dish whose name can hold an "and" ("cheese and onion crisps", "steak and kidney pie") */
const DISH =
  /\b(?:sandwich|toastie|pie|curry|soup|stew|roll|wrap|pizza|salad|omelette|lasagne|bake|stir ?fry|pudding|cake|crisps|sauce|dressing|pasty|quiche|burger|kebab|casserole|risotto|smoothie|shake|bar|biscuits?|dip|stuffing|chow mein|noodles)$/;

/**
 * The foods in a typed meal, or null when it is one food or does not read as a plain list.
 * @param {string} text
 * @returns {MealPart[] | null}
 */
export function splitMeal(text) {
  const s = String(text || '')
    .toLowerCase()
    .replace(/[.!]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  // the joining words are kept, because an "and" inside a dish's name is not a join
  const bits = s.split(/\s*(,\s*and\b|,|;|&|\+|\band\b|\bwith\b|\bplus\b|\bon\b)\s*/);
  if (bits.length < 3) return null;
  /** @type {MealPart[]} */
  const out = [];
  for (let i = 0; i < bits.length; i += 2) {
    const join = i ? bits[i - 1] : '',
      raw = bits[i].trim();
    if (!raw) return null;
    if (LOOSE.test(raw)) return null;
    const m = raw.match(
        /^(?:(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)?|(an?|one|two|three|four|five|six)|some)\s+(?:of\s+)?(.+)$/,
      ),
      said = !!(m && (m[1] || m[3])),
      unit = (m && m[2]) || '';
    let n = m && m[1] ? Number(m[1].replace(',', '.')) : m && m[3] ? COUNT[m[3]] : 1,
      q = (m ? m[4] : raw).trim();
    if (!unit) q = q.replace(PIECE, '');
    if (!(n > 0) || (unit ? n > 5000 : n > 20)) return null;
    if (unit === 'kg' || unit === 'l') n *= 1000;
    if (q.length < 3 || /\d/.test(q)) return null;
    // "ham and cheese sandwich" is one food; "soup and a sandwich" is two
    if (/and|&/.test(join) && !m && DISH.test(q)) return null;
    // the milk in a tea or on a cereal is a splash, not the glass a portion of milk is: only a written amount will do
    if (/\bmilk$/.test(q) && !said) return null;
    out.push({ q, n, weighed: !!unit, said });
  }
  return out.length >= 2 && out.length <= MEAL_MAX ? out : null;
}
