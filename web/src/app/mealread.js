// @ts-check
// A coach's meal plan read from a file, turned into a plan for the planner. The rules and nothing else
// (thread 6, "Import on real exports: the plan", approved 15 December 2026). The screens are in
// 08vl-mealread.js; the check on Ember AI's reply lives with the server (meal-plan-read.js).
//
// The rules it keeps:
//  - Meals, foods and amounts are the file's own. Nothing is added, and nothing is reworded.
//  - A figure the file prints for a meal is kept as the coach's own.
//  - Where the file prints none, a meal is added up from Ember's food data only when every food in it has a
//    weight written in grams or millilitres and every one is found in the food data. That figure is an
//    estimate and is marked so (`e` on the slot). A cup, a spoon or "2 eggs" is never turned into grams here.
//  - Otherwise the meal has no figure, and the reason names the food. The coach types it.
//  - A day's printed total that is more than a tenth away from its meals is said, never corrected.

import { planBlank, PLAN_WEEKS_MAX } from './mealplan.js';

export { mealPlanReadCheck, MPR_DAYS_MAX, MPR_MEALS_MAX } from '../../../supabase/functions/_shared/meal-plan-read.js';

const WDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
/** which weekday a day's name says, Monday 0, or -1 when it names none ("Day 1", "Training day") */
export const readWeekday = (/** @type {string} */ name) => {
  const m = /^\s*(mon|tue|wed|thu|fri|sat|sun)/i.exec(String(name || ''));
  return m ? WDS.indexOf(m[1].toLowerCase()) : -1;
};

/**
 * The weight a written amount states, in grams (a millilitre counts as a gram, as it does on a label), or null
 * when it states none. Only grams, kilograms, millilitres and litres are read: nothing else is a weight.
 * @param {string} amount
 * @returns {number | null}
 */
export function gramsWritten(amount) {
  const s = String(amount || '').replace(/,/g, '');
  const m =
    /(?:^|[^\d.a-z])(\d+(?:\.\d+)?)\s*(kg|kilograms?|kilos?|g|grams?|gms?|ml|millilit(?:re|er)s?|l|lit(?:re|er)s?)(?![a-z])/i.exec(
      ' ' + s,
    );
  if (!m) return null;
  const n = parseFloat(m[1]),
    u = m[2].toLowerCase(),
    g = /^(kg|kilo)/.test(u) || /^(l|lit)/.test(u) ? n * 1000 : n;
  return g > 0 && g <= 5000 ? g : null;
}

/**
 * What a meal's foods come to from the food data, or why they cannot be added up.
 * @param {{ name: string, amount: string }[]} foods
 * @param {(name: string) => ({ k: number, p: number, c: number, f: number } | null)} per100 a food's figures per 100 g from the food data, or null when it is not there
 * @returns {{ k: number, p: number, c: number, f: number } | { why: string }}
 */
export function foodsFigure(foods, per100) {
  if (!foods || !foods.length) return { why: 'The file lists no foods for it and gives no figure.' };
  const noWeight = foods.filter(f => gramsWritten(f.amount) == null);
  if (noWeight.length)
    return {
      why: 'No weight in grams written for ' + namesOf(noWeight) + ', so Ember does not guess one.',
    };
  const t = { k: 0, p: 0, c: 0, f: 0 },
    lost = [];
  for (const f of foods) {
    const hit = per100(f.name),
      g = /** @type {number} */ (gramsWritten(f.amount));
    if (!hit) {
      lost.push(f);
      continue;
    }
    t.k += (hit.k * g) / 100;
    t.p += (hit.p * g) / 100;
    t.c += (hit.c * g) / 100;
    t.f += (hit.f * g) / 100;
  }
  if (lost.length) return { why: namesOf(lost) + (lost.length === 1 ? ' is' : ' are') + ' not in Ember’s food data.' };
  return { k: Math.round(t.k), p: Math.round(t.p), c: Math.round(t.c), f: Math.round(t.f) };
}
const namesOf = (/** @type {{ name: string }[]} */ fs) => {
  const n = fs.slice(0, 3).map(f => f.name);
  return n.join(', ') + (fs.length > 3 ? ' and ' + (fs.length - 3) + ' more' : '');
};

/**
 * Where each day of the file goes: weeks of Monday to Sunday, or, for a short plan that names no weekdays, days
 * that go round in the file's order.
 * @param {{ week: number | null, name: string }[]} days
 * @returns {{ dated: boolean, wk: number, at: number[], over: number, byOrder: boolean }}
 *   `at[i]` is the place of day i (-1 when it did not fit), `over` how many did not fit, `byOrder` whether days
 *   without a weekday were laid out from Monday in the file's order
 */
export function layDays(days) {
  const wds = days.map(d => readWeekday(d.name)),
    named = wds.some(w => w >= 0),
    weeked = days.some(d => d.week);
  if (!named && !weeked && days.length <= 6)
    return { dated: false, wk: 0, at: days.map((_, i) => i), over: 0, byOrder: false };
  /** @type {number[]} */
  const at = [];
  const used = new Set();
  let wk = 0,
    byOrder = false,
    last = -1,
    over = 0;
  // the weeks the file names, in its own order
  const weekIds = [...new Set(days.map(d => d.week).filter(Boolean))];
  days.forEach((d, i) => {
    if (weeked && d.week) wk = weekIds.indexOf(d.week);
    const w = wds[i];
    let pos;
    if (w >= 0) {
      // the same weekday again, or an earlier one than the last placed, starts the next week
      if (!weeked) while (used.has(wk * 7 + w) || wk * 7 + w < last) wk++;
      pos = wk * 7 + w;
    } else {
      byOrder = true;
      pos = wk * 7;
      while (used.has(pos)) pos++;
      if (weeked && Math.floor(pos / 7) !== wk) pos = -1;
      else wk = Math.floor(pos / 7);
    }
    if (pos < 0 || pos >= PLAN_WEEKS_MAX * 7 || used.has(pos)) {
      at.push(-1);
      over++;
      return;
    }
    used.add(pos);
    at.push(pos);
    last = pos;
  });
  const top = Math.max(-1, ...at);
  return { dated: true, wk: Math.max(1, Math.floor(top / 7) + 1), at, over, byOrder };
}

/**
 * A plan for the planner from a checked reading.
 * @param {NonNullable<ReturnType<typeof import('../../../supabase/functions/_shared/meal-plan-read.js').mealPlanReadCheck>>} read
 * @param {(name: string) => ({ k: number, p: number, c: number, f: number } | null)} per100
 * @returns {{ title: string, body: any, slots: { d: number, i: number, src: 'file' | 'est' | 'none', foods: { name: string, amount: string }[], why: string }[], notes: string[], counts: { file: number, est: number, none: number, meals: number } }}
 */
export function planFromRead(read, per100) {
  const lay = layDays(read.days),
    days = lay.dated
      ? planBlank(lay.wk)
      : read.days.map((d, i) => ({ n: d.name || 'Day ' + (i + 1), meals: /** @type {any[]} */ ([]) }));
  /** @type {{ d: number, i: number, src: 'file' | 'est' | 'none', foods: { name: string, amount: string }[], why: string }[]} */
  const slots = [];
  const notes = [],
    counts = { file: 0, est: 0, none: 0, meals: 0 };
  let noProtein = 0;
  const off = [];
  read.days.forEach((d, i) => {
    const pos = lay.at[i];
    if (pos < 0) return;
    const day = days[pos];
    let sum = 0,
      whole = true;
    for (const m of d.meals) {
      /** @type {any} */
      const slot = { m: m.meal, n: m.name };
      /** @type {'file' | 'est' | 'none'} */
      let src = 'none',
        why = '';
      if (m.kcal != null && m.kcal > 0) {
        src = 'file';
        slot.k = Math.round(m.kcal);
        slot.p = m.protein == null ? 0 : Math.round(m.protein);
        if (m.protein == null) noProtein++;
        if (m.carbs != null && m.fat != null) {
          slot.c = Math.round(m.carbs);
          slot.f = Math.round(m.fat);
        }
      } else {
        const fg = foodsFigure(m.foods, per100);
        if ('why' in fg) {
          why = fg.why;
          slot.k = 0;
          slot.p = 0;
        } else {
          src = 'est';
          Object.assign(slot, fg, { e: 1 });
        }
      }
      counts[src]++;
      counts.meals++;
      if (slot.k) sum += slot.k;
      else whole = false;
      day.meals.push(slot);
      slots.push({
        d: pos,
        i: day.meals.length - 1,
        src,
        foods: m.foods.map(f => ({ name: f.name, amount: f.amount })),
        why,
      });
    }
    if (d.kcal && whole && sum && Math.abs(sum - d.kcal) / d.kcal > 0.1)
      off.push(
        `${d.name || 'Day ' + (i + 1)}: the file says ${Math.round(d.kcal)} kcal for the day and its meals come to ${sum}.`,
      );
  });
  if (lay.over)
    notes.push(
      `${lay.over} day${lay.over === 1 ? '' : 's'} of the file did not fit: a plan holds ${PLAN_WEEKS_MAX} weeks. Bring the rest in as a second plan.`,
    );
  if (lay.dated && lay.byOrder)
    notes.push(
      'Days the file does not name by weekday are laid out from Monday in the file’s order. Move any that belong elsewhere.',
    );
  if (noProtein)
    notes.push(
      `${noProtein} meal${noProtein === 1 ? '' : 's'} had calories in the file and no protein, so protein is left at nothing for ${noProtein === 1 ? 'it' : 'them'}.`,
    );
  notes.push(...off.slice(0, 6));
  const tg = read.target;
  return {
    title: read.name || 'Meal plan from your file',
    body: {
      about: '',
      // as the coach wrote it: sizing each day to a client's calories is theirs to switch on
      fit: false,
      days,
      ...(lay.dated ? { wk: lay.wk, rep: false } : {}),
      ...(tg
        ? {
            tg: {
              k: Math.round(tg.kcal),
              p: Math.round(tg.protein || 0),
              c: Math.round(tg.carbs || 0),
              f: Math.round(tg.fat || 0),
            },
          }
        : {}),
    },
    slots,
    notes,
    counts,
  };
}
