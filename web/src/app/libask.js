// @ts-check
/* The Library's "Make something with Ember AI" box, for what is not training: which kind of thing the words ask
   for, the target a meal plan is built to, and a week of a meal plan sent to Ember AI and read back, with what
   changed worked out by comparing. Nothing here draws, stores or sends anything. (Owner's approval, 7 December
   2026, of Plan 12 of "Coach walkthrough part two, 7 Dec: the plans", which is round 2 of "Library with Ember AI:
   the plan" with the guide part of round 3. The screens are in 08vu-libask.js.) */
import { talkKind } from './progtalk.js';

const low = s => String(s || '').toLowerCase();
const MEAL_KEYS = ['b', 'l', 'd', 's'];

/** Which kind of thing the words ask for: 'form', 'pkg' (a phase), 'guide', 'habit', 'menu' (a meal plan), 'recipe', or the training
 *  kinds talkKind gives ('wo', 'prog'). Words that name none of them are taken as a programme, as before. */
export function askKind(text) {
  const t = low(text);
  // a form and a phase are named by their own words, whatever else is in them ("a phase with a lesson every day")
  if (
    /\b(forms?|questionnaires?|check-?ins? (questions?|form)|(daily|weekly|monthly|self|new|short|quick|\d+ question) check-?ins?)\b/.test(
      t,
    ) &&
    !/\b(phases?|packages?|good form|(squat|lifting|running|correct|proper) form|guides?)\b/.test(t)
  )
    return 'form';
  if (
    /\b(phases?|packages?)\b/.test(t) &&
    !/\b(programmes?|programs?|workouts?|meal ?plans?|recipes?|guides?)\b/.test(
      t.split(/\b(phases?|packages?)\b/)[0],
    ) &&
    // "a four-day strength phase" is training to be laid out, not coaching by day
    (!/\b(strength|hypertrophy|upper|lower|push|pull|full body|barbells?|dumbbells?|full gym|sets?|reps?)\b/.test(t) ||
      /\b(lessons?|habits?|check-?ins?|messages?|coaching|mindset|onboarding)\b/.test(t))
  )
    return 'pkg';
  if (/\b(guides?|handouts?|cheat ?sheets?|articles?|lessons?|explainers?|faqs?|leaflets?|info ?sheets?)\b/.test(t))
    return 'guide';
  if (/\bhabits?\b/.test(t)) return 'habit';
  if (
    /\b(meal ?plans?|menus?|meal prep plan|diet plan|nutrition plan|(days?|weeks?) of (meals|eating|food))\b/.test(t) ||
    (/\b(\d[\d,.]*\s*k?cals?|\d[\d,.]*\s*calories|kcal)\b/.test(t) &&
      /\b(week|weeks|day|days|plan)\b/.test(t) &&
      !/\brecipes?\b/.test(t))
  )
    return 'menu';
  if (
    /\b(recipes?|how to (make|cook)|dish|dinners?|lunch(es)?|breakfasts?|snacks?)\b/.test(t) ||
    /\b(curry|chilli|chili|bolognese|stir[- ]?fry|porridge|overnight oats|salad|soup|stew|casserole|traybake|tray bake|lasagne|pasta bake|omelette|frittata|pancakes?|smoothie|wrap|burrito|burgers?|fajitas?|risotto|noodles|protein balls?|energy balls?|muffins?|granola|bowl)\b/.test(
      t,
    )
  )
    return /\b(workout|session|programme|program|circuit|sets?|reps?)\b/.test(t) ? talkKind(text) : 'recipe';
  return talkKind(text);
}

const WORD_N = { one: 1, two: 2, three: 3, four: 4, a: 1 };
/** What a meal plan's day is built to and how long it is, read from the coach's own words: {k, p, wk}, each 0
 *  where the words do not say. A figure that cannot be a day's calories or protein is not taken. */
export function askTarget(text) {
  const t = low(text).replace(/(\d),(\d{3})\b/g, '$1$2');
  let k = 0,
    p = 0,
    wk = 0;
  const km = /(\d+(?:\.\d+)?)\s*(k\b)?\s*(?:kcals?|cals?|calories)\b/.exec(t);
  if (km) k = Math.round(+km[1] * (km[2] || +km[1] < 10 ? 1000 : 1));
  if (!(k >= 800 && k <= 6000)) k = 0;
  const pm = /(\d{2,3})\s*g(?:rams?)?\s*(?:of\s*)?protein\b/.exec(t) || /\bprotein\D{0,12}(\d{2,3})\s*g\b/.exec(t);
  if (pm) p = +pm[1];
  if (!(p >= 30 && p <= 400)) p = 0;
  const wm = /\b(\d|one|two|three|four|a)[- ]weeks?\b/.exec(t);
  const n = wm ? +wm[1] || WORD_N[wm[1]] : 0;
  if (n >= 1 && n <= 4) wk = n;
  return { k, p, wk };
}

/** A week of a meal plan as Ember AI is given it: each meal a recipe's number in the list it was sent (from 1),
 *  or, for a meal the coach typed in, its name as words. `rids` is the recipes' ids in the order of that list. */
export function weekOut(days, rids) {
  return JSON.stringify(
    (days || []).map(d => {
      const o = {};
      for (const m of MEAL_KEYS) {
        const here = ((d && d.meals) || []).filter(x => x && x.m === m);
        if (!here.length) continue;
        o[m] = here.map(x => {
          const i = x.rid ? rids.indexOf(x.rid) : -1;
          return i >= 0 ? i + 1 : String(x.n || '').slice(0, 60);
        });
      }
      return o;
    }),
  );
}

/** Ember AI's week read back. Only numbers in the list count, each made into its recipe by `asMeal(i)` (an index
 *  into the list, or null); a name in words counts only where it is a meal the coach typed in that week. A meal
 *  that stands where it stood before is that same meal, swaps and all. Returns seven days of meals, or null when
 *  nothing usable came back. */
export function weekIn(reply, before, asMeal, max = 3) {
  const got = Array.isArray(reply && reply.days) ? reply.days.slice(0, 7) : [];
  if (!got.length) return null;
  const was = before || [],
    typed = was.flatMap(d => (d.meals || []).filter(x => x && !x.rid));
  const out = Array.from({ length: 7 }, (_, i) => {
    const old = (was[i] && was[i].meals) || [],
      used = new Set();
    const meals = MEAL_KEYS.flatMap(m =>
      (Array.isArray((got[i] || {})[m]) ? got[i][m] : [])
        .map(v => {
          let x = null;
          if (typeof v === 'number' && Number.isInteger(v) && v >= 1) x = asMeal(v - 1);
          else if (typeof v === 'string' && v.trim()) {
            const n = v.trim().toLowerCase();
            x = typed.find(t => String(t.n || '').toLowerCase() === n) || null;
          }
          if (!x) return null;
          // the same meal where it was: keep it as it was, so its swaps stay and it is not marked changed
          const same = old.find(o => !used.has(o) && o.m === m && (x.rid ? o.rid === x.rid : !o.rid && o.n === x.n));
          if (same) {
            used.add(same);
            return same;
          }
          return { ...x, m };
        })
        .filter(Boolean)
        .slice(0, max),
    );
    return { ...(was[i] || {}), meals };
  });
  return out.some(d => d.meals.length) ? out : null;
}

const MEAL_W = { b: 'breakfast', l: 'lunch', d: 'dinner', s: 'snack' };
/** What changed between two weeks, in lines ("Tuesday dinner: Beef chilli in place of Chicken curry"), and the
 *  meals that are new, to be marked. Worked out by comparing, never taken from what Ember AI says it did. */
export function weekDiff(before, after, dayNames, max = 7) {
  const lines = [],
    marks = [];
  for (let i = 0; i < 7; i++) {
    const a = ((before || [])[i] || {}).meals || [],
      b = ((after || [])[i] || {}).meals || [];
    for (const m of MEAL_KEYS) {
      const was = a.filter(x => x.m === m),
        now = b.filter(x => x.m === m),
        gone = was.filter(x => !now.includes(x)),
        came = now.filter(x => !was.includes(x));
      marks.push(...came);
      if (!gone.length && !came.length) continue;
      const at = `${dayNames[i] || 'Day ' + (i + 1)} ${MEAL_W[m]}`;
      if (gone.length && came.length)
        lines.push(`${at}: ${came.map(x => x.n).join(' and ')} in place of ${gone.map(x => x.n).join(' and ')}`);
      else if (came.length) lines.push(`${at}: added ${came.map(x => x.n).join(' and ')}`);
      else lines.push(`${at}: took off ${gone.map(x => x.n).join(' and ')}`);
    }
  }
  return { lines: lines.slice(0, max), more: Math.max(0, lines.length - max), marks };
}

/** A guide drafted from the coach's words, cleaned: a title of at most 80 characters and words of at most 12,000. */
export function guideIn(reply, title) {
  const text = String((reply && reply.text) || '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, 12000);
  if (text.length < 40) return null;
  const t =
    String(title || (reply && reply.title) || '')
      .replace(/^#+\s*/, '')
      .trim()
      .slice(0, 80) || 'A guide';
  return { title: t, text };
}

/** A recipe drafted from the coach's words, cleaned to what the reading screen takes, or null. */
export function recipeIn(reply) {
  if (!reply || reply.found === false) return null;
  const lines = (Array.isArray(reply.ingredients) ? reply.ingredients : [])
    .map(x => String(x || '').trim())
    .filter(Boolean)
    .slice(0, 40)
    .map(x => x.slice(0, 200));
  if (lines.length < 2) return null;
  const n = v => (typeof v === 'number' ? v : parseFloat(String(v || '')));
  const sv = n(reply.servings),
    mins = n(reply.minutes);
  return {
    name: String(reply.name || '')
      .trim()
      .slice(0, 60),
    servings: sv >= 1 && sv <= 24 ? Math.round(sv) : 0,
    mins: mins >= 1 && mins <= 720 ? Math.round(mins) : 0,
    ingredients: lines,
    steps: (Array.isArray(reply.steps) ? reply.steps : [])
      .map(x => String(x || '').trim())
      .filter(Boolean)
      .slice(0, 20)
      .map(x => x.replace(/^(step\s*)?\d+[.):]\s*/i, '').slice(0, 400)),
  };
}
