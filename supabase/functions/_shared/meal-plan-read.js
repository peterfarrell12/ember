// @ts-check
// A coach's own meal plan, read from a file they gave (a PDF, photos of the pages, or its words), checked
// before anyone sees it. The server runs this on Ember AI's reply before sending it back, and the app runs it
// again on what arrives. Thread 6, "Import on real exports: the plan" (approved 15 December 2026).
//
// What it keeps: days, each day's meals as written, each meal's foods with the amount written, and a figure
// (calories, protein, carbohydrate, fat) only where the reply gives one, which the prompt allows only where
// the file prints it. Nothing here works a figure out or fills one in: a figure that is missing stays null.
// A reply with no meal in it is refused (null).

export const MPR_DAYS_MAX = 28;
export const MPR_MEALS_MAX = 12;
export const MPR_FOODS_MAX = 20;
export const MPR_MISSED_MAX = 12;

const clean = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

/** a figure as written: a number from nothing to `max`, or null when it is not given */
const fig = (v, max) => {
  if (v == null || v === "" || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= max
    ? Math.round(n * 10) / 10
    : null;
};

const MEAL = {
  b: "b",
  breakfast: "b",
  brekkie: "b",
  morning: "b",
  l: "l",
  lunch: "l",
  midday: "l",
  d: "d",
  dinner: "d",
  tea: "d",
  supper: "d",
  evening: "d",
  s: "s",
  snack: "s",
  snacks: "s",
};
const mealOf = (v) => MEAL[clean(v, 20).toLowerCase()] || "s";

function foodOf(f) {
  if (typeof f === "string") f = { name: f };
  if (!f || typeof f !== "object") return null;
  const name = clean(f.name ?? f.food ?? f.item, 80);
  if (!name) return null;
  return {
    name,
    amount: clean(f.amount ?? f.qty ?? f.quantity, 40),
    grams: fig(f.grams ?? f.g, 5000),
  };
}

function mealOfDay(m) {
  if (!m || typeof m !== "object") return null;
  const foods = (
    Array.isArray(m.foods) ? m.foods : Array.isArray(m.items) ? m.items : []
  )
    .map(foodOf)
    .filter(Boolean)
    .slice(0, MPR_FOODS_MAX);
  const name =
    clean(m.name ?? m.title, 80) ||
    foods
      .map((f) => f.name)
      .join(", ")
      .slice(0, 80);
  if (!name) return null;
  return {
    meal: mealOf(m.meal ?? m.m ?? m.slot),
    name,
    foods,
    kcal: fig(m.kcal ?? m.calories ?? m.k, 5000),
    protein: fig(m.protein ?? m.p, 400),
    carbs: fig(m.carbs ?? m.carbohydrate ?? m.c, 900),
    fat: fig(m.fat ?? m.f, 400),
  };
}

/**
 * Ember AI's reading of a meal plan, cleaned. Returns null when there is no meal in it.
 * @param {any} r
 */
export function mealPlanReadCheck(r) {
  if (!r || typeof r !== "object") return null;
  const days = (Array.isArray(r.days) ? r.days : [])
    .slice(0, MPR_DAYS_MAX)
    .map((d) => {
      if (!d || typeof d !== "object") return null;
      const meals = (Array.isArray(d.meals) ? d.meals : [])
        .map(mealOfDay)
        .filter(Boolean)
        .slice(0, MPR_MEALS_MAX);
      const week = fig(d.week, 52);
      return {
        week: week && week >= 1 ? Math.round(week) : null,
        name: clean(d.name ?? d.day, 30),
        meals,
        kcal: fig(d.kcal ?? d.calories ?? d.total, 12000),
      };
    })
    .filter((d) => d && d.meals.length);
  if (!days.length) return null;
  const t = r.target && typeof r.target === "object" ? r.target : null,
    kcal = t ? fig(t.kcal ?? t.calories, 8000) : null;
  return {
    name: clean(r.name ?? r.title, 80),
    days,
    target: kcal
      ? {
          kcal,
          protein: fig(t.protein, 500),
          carbs: fig(t.carbs, 1200),
          fat: fig(t.fat, 500),
        }
      : null,
    missed: (Array.isArray(r.missed) ? r.missed : [])
      .map((x) => clean(x, 160))
      .filter(Boolean)
      .slice(0, MPR_MISSED_MAX),
  };
}
