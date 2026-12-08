// @ts-check
/* ================= a coach's nutrition in one flow, and supplement stacks: the rules =================
   Cillian's feedback, 8 December 2026 (C10, C11, P8; Peter approved the build). The screens are in
   08vn-nutriflow.js (the coach) and 08wo-supps.js (the client); this file holds what can be tested alone.

   The calculator: Mifflin-St Jeor for the resting burn (BMR), times an activity factor for the daily burn,
   moved by the goal rate a week (7,700 kcal a kg, spread over seven days), never under the floor Ember uses for
   everyone (1,200 kcal for a woman, 1,500 for a man), the same sums as calcTargets in 01-core.js. Protein is
   grams for each kg of body weight, fat a share of the calories, and carbohydrate what is left. BMR and the
   daily burn are estimates and are always shown as such.

   Supplement stacks: a coach's templates (a name, a time of day, and supplements with a dose, when, a brand, a
   buy link, a discount code, a note and tags) are kept in the coach's own record. A client is sent a copy as
   the "supps" part they always had: one flat list, each supplement naming its stack (st), and the stacks' names
   beside it (stacks). An older app reads the flat list as before. */

export const KG_KCAL_DAY = 1100; // 7,700 kcal a kg of body weight, spread over a week
export const kcalFloorOf = sex => (sex === 'f' ? 1200 : 1500);
const r5 = x => Math.round(x / 5) * 5;

/* the goal rates a coach chooses from, kg a week: negative loses, positive gains */
export const FLOW_RATES = [-0.75, -0.5, -0.4, -0.25, 0, 0.25, 0.5];
export const rateWords = r =>
  r === 0 ? 'Maintain' : (r < 0 ? '−' : '+') + String(Math.abs(r)).replace(/^0\./, '0.') + ' kg';

/* the resting burn; null until every figure it needs is there and believable */
export function bmrOf(p) {
  const kg = Number(p.kg),
    cm = Number(p.cm),
    age = Number(p.age);
  if (!(kg >= 30 && kg <= 350 && cm >= 120 && cm <= 230 && age >= 16 && age <= 100)) return null;
  if (p.sex !== 'f' && p.sex !== 'm') return null;
  return Math.round(10 * kg + 6.25 * cm - 5 * age + (p.sex === 'f' ? -161 : 5));
}

/* the whole calculator: { bmr, burn, k, p, c, f, floored } or null while a figure is missing.
   p: { sex, age, cm, kg, act, rate, ppk (protein g per kg), fat (share of calories, 0.2 to 0.4) } */
export function flowTargets(p) {
  const bmr = bmrOf(p);
  if (bmr == null) return null;
  const act = Number(p.act) >= 1.1 && Number(p.act) <= 2.2 ? Number(p.act) : 1.375,
    burn = Math.round((bmr * act) / 10) * 10,
    rate = Number(p.rate) || 0,
    floor = kcalFloorOf(p.sex),
    want = burn + rate * KG_KCAL_DAY,
    k = Math.max(floor, Math.round(want / 10) * 10),
    ppk = Math.min(3, Math.max(0.8, Number(p.ppk) || 1.8)),
    fatShare = Math.min(0.4, Math.max(0.2, Number(p.fat) || 0.27)),
    prot = r5(Number(p.kg) * ppk),
    fat = r5((k * fatShare) / 9),
    carb = Math.max(50, r5((k - prot * 4 - fat * 9) / 4));
  return { bmr, burn, k, p: prot, c: carb, f: fat, floored: want < floor };
}

/* how far a plan's own target is from the one worked out, to list the closest first */
export function plansNear(plans, k) {
  const at = x => (x.tg && x.tg.k) || 0;
  return plans
    .map((x, i) => [x, i])
    .sort((a, b) => {
      const da = at(a[0]) ? Math.abs(at(a[0]) - k) : 1e9,
        db = at(b[0]) ? Math.abs(at(b[0]) - k) : 1e9;
      return da - db || a[1] - b[1];
    })
    .map(x => x[0]);
}
/* "Inside target": the planner's own "On target" band (dayAgainst in mealplan.js), 93% to 107% */
export const insideTarget = (kcal, k) => !!(k && kcal && kcal >= k * 0.93 && kcal <= k * 1.07);

/* ---------- supplement stacks ---------- */
export const STACK_MAX = 8; // stacks for one client, or templates for a coach: a stack each time of day is plenty
export const SUPP_MAX = 12; // supplements in a stack
export const SUPP_TIMES = [
  'Morning',
  'With breakfast',
  'Midday',
  'Before training',
  'After training',
  'Evening',
  'Before bed',
];

export function stackHash(t) {
  let h = 7;
  for (const ch of String(t)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
}
/* a link a client can open: http or https only, anything else is dropped */
export function suppUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  try {
    const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u);
    return (x.protocol === 'https:' || x.protocol === 'http:') && x.hostname.includes('.') ? x.href : '';
  } catch (e) {
    return '';
  }
}
const s = (v, n) =>
  String(v || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
/* one supplement as it is kept and sent; null without a name */
export function cleanSupp(x, sid = '') {
  const n = s(x && x.n, 60);
  if (!n) return null;
  const tags = [
    ...new Set((Array.isArray(x.tags) ? x.tags : String(x.tags || '').split(',')).map(t => s(t, 24)).filter(Boolean)),
  ].slice(0, 5);
  const out = { id: 's' + stackHash((sid || '') + '|' + n.toLowerCase()), n, amt: s(x.amt, 40), when: s(x.when, 60) };
  if (sid) out.st = sid;
  const brand = s(x.brand, 60),
    url = suppUrl(x.url),
    code = s(x.code, 30),
    note = s(x.note, 400);
  if (brand) out.brand = brand;
  if (url) out.url = url;
  if (code) out.code = code;
  if (note) out.note = note;
  if (tags.length) out.tags = tags;
  return out;
}
/* one stack: { sid, n, when, items }; null without a name or a supplement */
export function cleanStack(x) {
  const n = s(x && x.n, 40),
    sid = s(x && x.sid, 20) || 'k' + stackHash(n + Date.now());
  if (!n) return null;
  const seen = new Set(),
    items = (Array.isArray(x.items) ? x.items : [])
      .map(it => cleanSupp(it, sid))
      .filter(it => it && !seen.has(it.id) && seen.add(it.id))
      .slice(0, SUPP_MAX);
  if (!items.length) return null;
  const out = { sid, n, when: s(x.when, 40), items };
  if (x.from) out.from = s(x.from, 20); // the template a client's copy came from
  return out;
}
/* a client's supplements as stacks: what the coach sent, grouped; a plain list from before stacks is one stack */
export function stacksOf(part) {
  const list = (part && Array.isArray(part.list) ? part.list : []).filter(x => x && x.n),
    meta = part && Array.isArray(part.stacks) ? part.stacks : [],
    out = meta.map(m => ({ sid: m.sid, n: m.n, when: m.when || '', from: m.from || '', items: [] })),
    by = Object.fromEntries(out.map(m => [m.sid, m]));
  let loose = null;
  for (const it of list) {
    const m = it.st && by[it.st];
    if (m) m.items.push(it);
    else (loose = loose || { sid: '', n: 'Supplements', when: '', from: '', items: [] }).items.push(it);
  }
  return out.filter(m => m.items.length).concat(loose ? [loose] : []);
}
/* stacks back to the part that is sent: { list, stacks } */
export function partOf(stacks) {
  const clean = stacks
    .map(x => cleanStack(x.sid ? x : { ...x, sid: 'k' + stackHash(x.n || 'Supplements') }))
    .filter(Boolean)
    .slice(0, STACK_MAX);
  return {
    list: clean.flatMap(x => x.items),
    stacks: clean.map(x => ({ sid: x.sid, n: x.n, when: x.when, ...(x.from ? { from: x.from } : {}) })),
  };
}
/* a template given to a client: a copy of its own, named for where it came from, replacing an earlier copy */
export function giveStack(stacks, tpl) {
  const copy = { ...tpl, sid: 'k' + stackHash(tpl.sid + '|c'), from: tpl.sid, items: tpl.items.map(x => ({ ...x })) },
    i = stacks.findIndex(x => x.from === tpl.sid || x.sid === copy.sid);
  const out = stacks.slice();
  if (i >= 0) out[i] = copy;
  else out.push(copy);
  return out;
}
/* an example to start from: the names Cillian drew, with no doses, for the coach to fill in */
export const STACK_EXAMPLES = [
  {
    n: 'Morning stack',
    when: 'Morning',
    items: [{ n: 'Vitamin D3' }, { n: 'Creatine monohydrate' }, { n: 'Omega-3' }],
  },
  { n: 'Evening stack', when: 'Evening', items: [{ n: 'Magnesium glycinate' }] },
];
