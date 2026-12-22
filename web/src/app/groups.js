// @ts-check
// Groups and journey challenges on Supabase (supabase/migrations/…_coach_groups.sql), and the rules of a
// journey that the app and the database must agree on.
//
// A journey: each habit a member keeps that day earns a way to travel and some kilometres; every habit the
// challenge counts kept that day earns the balloon on top. The database works the kilometres out itself from
// the small number the app sends (which habits were kept), so the two tables below must match
// coach_group_km() there; web/test/groups.test.mjs checks the sums.

import { unsentWhy } from './coaching.js';
import { withTimeout } from './util.js';

/** The habits a challenge can count, as bits of the number a day sends. */
export const HABITS = /** @type {const} */ ([
  { bit: 1, key: 'food', label: 'Food logged', km: 10, way: 'foot', wayLabel: 'On foot' },
  { bit: 2, key: 'habit', label: 'A habit from you ticked', km: 15, way: 'bike', wayLabel: 'Bicycle' },
  { bit: 4, key: 'target', label: 'Step or water target met', km: 15, way: 'horse', wayLabel: 'Horse' },
  { bit: 8, key: 'move', label: 'A session, or 30 minutes of movement', km: 25, way: 'train', wayLabel: 'Train' },
]);
/** Every counted habit kept that day. */
export const ALL_BIT = 16;
export const ALL_KM = 35;
/** The ways to travel, slowest first. A member travels the week as the best way they earned in it. */
export const WAYS = /** @type {const} */ ([
  { bit: 1, key: 'foot', label: 'On foot' },
  { bit: 2, key: 'bike', label: 'Bicycle' },
  { bit: 4, key: 'horse', label: 'Horse' },
  { bit: 8, key: 'train', label: 'Train' },
  { bit: 16, key: 'balloon', label: 'Hot air balloon' },
]);

/**
 * How far a day goes, given which habits were kept and which the challenge counts. Mirrors coach_group_km().
 * @param {number} kept
 * @param {number} counts
 */
export function dayKm(kept, counts) {
  const c = counts & 15,
    k = kept & c;
  let km = 0;
  for (const h of HABITS) if (k & h.bit) km += h.km;
  if (c && k === c) km += ALL_KM;
  return km;
}
/** The most a day can go in a challenge that counts these habits. */
export const dayMax = counts => dayKm(15, counts);
/** What a day sends: the counted habits kept, with the all-kept bit when every one was. */
export function dayKept(kept, counts) {
  const c = counts & 15,
    k = kept & c;
  return c && k === c ? k | ALL_BIT : k;
}
/**
 * The best way to travel in a set of days' `kept` numbers, or null when nothing was kept.
 * @param {number[]} keptList
 */
export function bestWay(keptList) {
  const any = keptList.reduce((a, b) => a | b, 0);
  for (let i = WAYS.length - 1; i >= 0; i--) if (any & WAYS[i].bit) return WAYS[i];
  return null;
}

/**
 * Routes a journey can follow, in Ireland, in Britain and one further afield (the Camino). Each is a list of stops, each a real place with where it
 * is (latitude, longitude), in the order they are travelled. The first stop is the start and the last the finish.
 * A stop sits at its share of the route as the crow flies from stop to stop (`at`, worked out below), so the gaps
 * between stops have the route's own shape; the distance in kilometres is still the journey's own finish, so a
 * route is a picture of progress, not a measured map. The positions only draw Ember's own map of the route
 * (08vl-groups.js) and are never sent anywhere. A route without positions (the climb) has its stops evenly spaced.
 */
/** @typedef {{ name: string, area: 'ie' | 'uk' | 'eu', marks: string[], ll: number[][] | null, at: number[], shape: string }} Route */
/**
 * @param {string} name
 * @param {'ie' | 'uk' | 'eu'} area
 * @param {(string | number)[][]} stops [name, lat, lon], or [name] alone for a route drawn by its shape
 * @param {string} [shape]
 * @returns {Route}
 */
function route(name, area, stops, shape = '') {
  const marks = stops.map(s => String(s[0])),
    ll = stops.every(s => s.length === 3) ? stops.map(s => [Number(s[1]), Number(s[2])]) : null;
  let at = marks.map((_, i) => i / (marks.length - 1));
  if (ll) {
    const leg = ll.slice(1).map((p, i) => crowKm(ll[i], p)),
      total = leg.reduce((a, b) => a + b, 0) || 1;
    let run = 0;
    at = [0, ...leg.map(k => (run += k) / total)];
    at[at.length - 1] = 1;
  }
  return { name, area, marks, ll, at, shape: shape || (ll ? 'map' : 'wave') };
}
/** Kilometres between two [lat, lon] points as the crow flies. */
export function crowKm(a, b) {
  const r = Math.PI / 180,
    dLat = (b[0] - a[0]) * r,
    dLon = (b[1] - a[1]) * r,
    h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** @type {Record<string, Route>} */
export const ROUTES = {
  waw: route('The Wild Atlantic Way', 'ie', [
    ['Old Head of Kinsale', 51.6, -8.53],
    ['Mizen Head', 51.45, -9.82],
    ['Kenmare', 51.88, -9.58],
    ['Slea Head', 52.1, -10.46],
    ['Loop Head', 52.56, -9.93],
    ['Cliffs of Moher', 52.97, -9.43],
    ['Galway', 53.27, -9.05],
    ['Clifden', 53.49, -10.02],
    ['Croagh Patrick', 53.76, -9.66],
    ['Sligo', 54.27, -8.47],
    ['Slieve League', 54.63, -8.68],
    ['Malin Head', 55.38, -7.37],
  ]),
  mizen: route('Mizen Head to Malin Head', 'ie', [
    ['Mizen Head', 51.45, -9.82],
    ['Bantry', 51.68, -9.45],
    ['Mallow', 52.13, -8.65],
    ['Limerick', 52.66, -8.63],
    ['Ennis', 52.84, -8.98],
    ['Tuam', 53.51, -8.85],
    ['Castlerea', 53.77, -8.49],
    ['Boyle', 53.97, -8.3],
    ['Sligo', 54.27, -8.47],
    ['Donegal', 54.65, -8.11],
    ['Letterkenny', 54.95, -7.73],
    ['Malin Head', 55.38, -7.37],
  ]),
  shannon: route('The Shannon', 'ie', [
    ['Loop Head', 52.56, -9.93],
    ['Kilrush', 52.64, -9.48],
    ['Foynes', 52.61, -9.11],
    ['Limerick', 52.66, -8.63],
    ['Killaloe', 52.81, -8.44],
    ['Portumna', 53.09, -8.22],
    ['Banagher', 53.19, -7.99],
    ['Clonmacnoise', 53.33, -7.99],
    ['Athlone', 53.42, -7.94],
    ['Lanesborough', 53.67, -7.99],
    ['Carrick-on-Shannon', 53.95, -8.09],
    ['Shannon Pot', 54.23, -7.92],
  ]),
  coast: route('Dublin to Galway', 'ie', [
    ['Dublin', 53.35, -6.26],
    ['Naas', 53.22, -6.66],
    ['Kildare', 53.16, -6.91],
    ['Tullamore', 53.27, -7.49],
    ['Ballinasloe', 53.33, -8.22],
    ['Athenry', 53.3, -8.74],
    ['Galway', 53.27, -9.05],
  ]),
  kerry: route('The Ring of Kerry', 'ie', [
    ['Killarney', 52.06, -9.51],
    ['Killorglin', 52.1, -9.78],
    ['Glenbeigh', 52.06, -9.94],
    ['Cahersiveen', 51.95, -10.22],
    ['Portmagee', 51.88, -10.36],
    ['Waterville', 51.83, -10.17],
    ['Caherdaniel', 51.76, -10.1],
    ['Sneem', 51.84, -9.9],
    ['Kenmare', 51.88, -9.58],
    ['Back in Killarney', 52.06, -9.51],
  ]),
  causeway: route('The Causeway Coast', 'ie', [
    ['Belfast', 54.6, -5.93],
    ['Carrickfergus', 54.72, -5.81],
    ['Larne', 54.85, -5.82],
    ['Glenarm', 54.97, -5.95],
    ['Cushendall', 55.08, -6.06],
    ['Ballycastle', 55.2, -6.24],
    ['Carrick-a-Rede', 55.24, -6.33],
    ["Giant's Causeway", 55.24, -6.51],
    ['Portrush', 55.2, -6.65],
    ['Limavady', 55.05, -6.95],
    ['Derry', 55.0, -7.31],
  ]),
  wicklow: route('The Wicklow Way', 'ie', [
    ['Marlay Park', 53.27, -6.27],
    ['Knockree', 53.19, -6.23],
    ['Lough Tay', 53.1, -6.27],
    ['Glendalough', 53.01, -6.33],
    ['Glenmalure', 52.96, -6.36],
    ['Tinahely', 52.8, -6.46],
    ['Shillelagh', 52.75, -6.54],
    ['Clonegal', 52.69, -6.65],
  ]),
  climb: route(
    'Carrauntoohil',
    'ie',
    [["Cronin's Yard"], ["the Hag's Glen"], ["the Hag's Teeth"], ["the Devil's Ladder"], ['the ridge'], ['the summit']],
    'climb',
  ),
  lejog: route("Land's End to John o' Groats", 'uk', [
    ["Land's End", 50.07, -5.71],
    ['Truro', 50.26, -5.05],
    ['Exeter', 50.72, -3.53],
    ['Bristol', 51.45, -2.59],
    ['Ludlow', 52.37, -2.72],
    ['Lancaster', 54.05, -2.8],
    ['the Lake District', 54.6, -3.13],
    ['Carlisle', 54.89, -2.93],
    ['Glasgow', 55.86, -4.25],
    ['Fort William', 56.82, -5.11],
    ['Inverness', 57.48, -4.22],
    ["John o' Groats", 58.64, -3.07],
  ]),
  london: route('Across London', 'uk', [
    ['Uxbridge', 51.55, -0.48],
    ['Ealing', 51.51, -0.3],
    ['Notting Hill', 51.51, -0.2],
    ['Hyde Park', 51.507, -0.165],
    ['Westminster', 51.5, -0.127],
    ["St Paul's", 51.514, -0.098],
    ['Tower Bridge', 51.505, -0.075],
    ['Canary Wharf', 51.505, -0.02],
    ['Stratford', 51.54, 0.0],
    ['Romford', 51.58, 0.18],
    ['Upminster', 51.556, 0.25],
  ]),
  thames: route('The Thames Path', 'uk', [
    ['Thames Head', 51.69, -2.03],
    ['Cricklade', 51.64, -1.86],
    ['Lechlade', 51.69, -1.69],
    ['Oxford', 51.75, -1.26],
    ['Abingdon', 51.67, -1.28],
    ['Wallingford', 51.6, -1.12],
    ['Reading', 51.46, -0.97],
    ['Henley', 51.54, -0.9],
    ['Windsor', 51.48, -0.61],
    ['Kingston', 51.41, -0.31],
    ['Westminster', 51.5, -0.127],
    ['the Thames Barrier', 51.497, 0.037],
  ]),
  wall: route("Hadrian's Wall", 'uk', [
    ['Wallsend', 54.99, -1.53],
    ['Newcastle', 54.97, -1.61],
    ['Heddon-on-the-Wall', 54.997, -1.79],
    ['Chollerford', 55.03, -2.12],
    ['Housesteads', 55.01, -2.33],
    ['Once Brewed', 54.995, -2.39],
    ['Gilsland', 54.99, -2.58],
    ['Carlisle', 54.89, -2.93],
    ['Bowness-on-Solway', 54.95, -3.21],
  ]),
  whw: route('The West Highland Way', 'uk', [
    ['Milngavie', 55.94, -4.32],
    ['Drymen', 56.07, -4.45],
    ['Balmaha', 56.08, -4.54],
    ['Rowardennan', 56.15, -4.64],
    ['Inversnaid', 56.24, -4.69],
    ['Inverarnan', 56.33, -4.72],
    ['Tyndrum', 56.44, -4.71],
    ['Bridge of Orchy', 56.52, -4.77],
    ['Kingshouse', 56.65, -4.85],
    ['Kinlochleven', 56.71, -4.96],
    ['Fort William', 56.82, -5.11],
  ]),
  camino: route('The Camino Francés', 'eu', [
    ['Saint-Jean-Pied-de-Port', 43.16, -1.24],
    ['Roncesvalles', 43.01, -1.32],
    ['Pamplona', 42.81, -1.65],
    ['Estella', 42.67, -2.03],
    ['Logroño', 42.47, -2.45],
    ['Burgos', 42.34, -3.7],
    ['León', 42.6, -5.57],
    ['Astorga', 42.46, -6.06],
    ['Ponferrada', 42.55, -6.6],
    ['O Cebreiro', 42.71, -7.04],
    ['Sarria', 42.78, -7.42],
    ['Santiago de Compostela', 42.88, -8.54],
  ]),
};
/** The lists the route picker shows, Ireland first. */
export const ROUTE_AREAS = /** @type {const} */ ([
  ['ie', 'Ireland'],
  ['uk', 'Britain'],
  ['eu', 'Further afield'],
]);
/** A route by its key, the Wild Atlantic Way for one that is not known. */
export const routeOf = key => (Object.prototype.hasOwnProperty.call(ROUTES, key) ? ROUTES[key] : ROUTES.waw);

/**
 * The January template: a 28-day journey on the Wild Atlantic Way from Monday 4 January 2027.
 * @param {string} [start] a Monday, as YYYY-MM-DD
 */
export function januaryTemplate(start = '2027-01-04') {
  return {
    name: 'The Wild Atlantic Way, 28 days',
    route: 'waw',
    start,
    days: 28,
    finish: 1800,
    counts: 15,
    mode: 'own',
  };
}

/**
 * A challenge as the coach saved it, checked: anything odd becomes something sensible. Returns null when
 * there is nothing usable.
 * @param {any} ch
 */
export function cleanChallenge(ch) {
  if (!ch || typeof ch !== 'object') return null;
  const start = /^\d{4}-\d\d-\d\d$/.test(String(ch.start || '')) ? String(ch.start) : '';
  if (!start) return null;
  const days = Math.max(7, Math.min(90, Math.round(Number(ch.days) || 28))),
    counts = (Number(ch.counts) || 0) & 15 || 15,
    finish = Math.max(
      10,
      Math.min(days * dayMax(counts), Math.round(Number(ch.finish) || 0) || Math.round(days * dayMax(counts) * 0.65)),
    );
  return {
    id: String(ch.id || '').slice(0, 40) || 'c' + start.replace(/-/g, ''),
    name:
      String(ch.name || '')
        .trim()
        .slice(0, 60) || 'Journey',
    route: Object.prototype.hasOwnProperty.call(ROUTES, ch.route) ? ch.route : 'waw',
    start,
    days,
    finish,
    counts,
    mode: ch.mode === 'together' ? 'together' : 'own',
  };
}
/** The last day of a challenge, as YYYY-MM-DD. */
export function challengeEnd(ch) {
  const d = new Date(ch.start + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + ch.days - 1);
  return d.toISOString().slice(0, 10);
}
/** Where a challenge stands on a day: 'soon', 'on' or 'over'. */
export function challengeState(ch, day) {
  return day < ch.start ? 'soon' : day > challengeEnd(ch) ? 'over' : 'on';
}
/** The finish for a journey travelled together: the one finish, times the members. */
export const finishFor = (ch, members) => (ch.mode === 'together' ? ch.finish * Math.max(1, members) : ch.finish);
/**
 * The stops of a challenge with the kilometre each sits at: the route's own share of the way, times the finish.
 * @returns {{ name: string, km: number, i: number }[]}
 */
export function landmarks(ch, finish = ch.finish) {
  const r = routeOf(ch.route);
  return r.marks.map((name, i) => ({ name, km: Math.round(finish * r.at[i]), i }));
}
/** The next landmark after a distance, or null past the finish. */
export const nextMark = (ch, km, finish = ch.finish) => landmarks(ch, finish).find(m => m.km > km) || null;
/** The last landmark reached. */
export const lastMark = (ch, km, finish = ch.finish) =>
  landmarks(ch, finish)
    .filter(m => m.km <= km)
    .pop();

/**
 * A member's own days in a challenge, with the streak, the rest days banked and spent, and the total.
 * Seven days in a row bank a rest day, two at most; a missed day uses one, and keeps the streak going.
 * @param {{ d: string, kept: number }[]} days the member's days so far, any order
 * @param {string} today
 */
export function journeyOf(days, counts, today) {
  const by = new Map(days.map(x => [x.d, x.kept]));
  let km = 0;
  for (const k of by.values()) km += dayKm(k, counts);
  // the streak, walked from the start: today only counts once something was kept
  const sorted = [...by.keys()].sort();
  let streak = 0,
    rest = 0,
    run = 0;
  if (sorted.length) {
    const d = new Date(sorted[0] + 'T12:00:00Z');
    for (;;) {
      const iso = d.toISOString().slice(0, 10);
      if (iso > today) break;
      const ok = (by.get(iso) || 0) > 0;
      if (ok) {
        streak++;
        run++;
        if (run % 7 === 0 && rest < 2) rest++;
      } else if (iso !== today) {
        if (rest > 0) rest--;
        else streak = 0;
        run = 0;
      }
      d.setUTCDate(d.getUTCDate() + 1);
    }
  }
  return { km, streak, rest };
}

/**
 * The stamps of a journey: every stop, whether it is reached, and the day it was where the days show it. `gone` is
 * how far the traveller (or, travelled together, the group) has come, which may be the database's figure and run
 * ahead of the days this device knows; `days` are the traveller's own [{ d, km }], in any order, and are left
 * empty for a journey travelled together, whose stops are reached by everyone's days. The start is stamped on the
 * first day anything counts, or on the first day of the journey once it has begun (`started`). Worked out where it is drawn: nothing about a stamp is stored or sent.
 * @param {{ d: string, km: number }[]} [days]
 * @returns {{ name: string, km: number, i: number, got: boolean, d: string }[]}
 */
export function stampsOf(ch, finish, gone, days = [], started = false) {
  const run = days.filter(x => x.km > 0).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)),
    when = [];
  let sum = 0;
  for (const x of run) when.push([(sum += x.km), x.d]);
  return landmarks(ch, finish).map(m => {
    if (!m.i && started) return { ...m, got: true, d: ch.start };
    const got = gone > 0 && gone >= m.km,
      hit = got ? when.find(w => w[0] >= Math.max(1, m.km)) : null;
    return { ...m, got, d: hit ? hit[1] : '' };
  });
}
/**
 * The team total members may see on a journey each travels to their own finish: everyone's distance added up. When
 * someone travels privately only those on the map are added, so a private traveller's distance can never be worked
 * out by taking the map from the total; `left` says how many are not in it. With fewer than TEAM_MIN people in it
 * there is no total, because taking one's own distance from it would leave another person's.
 * @param {{ map?: { km: number }[], private?: number, total?: number } | null | undefined} view
 */
export const TEAM_MIN = 3;
export function teamTotal(view) {
  if (!view) return null;
  const map = view.map || [],
    left = Math.max(0, Number(view.private) || 0),
    onMap = map.reduce((n, p) => n + (Number(p.km) || 0), 0);
  // with fewer than three in it, taking one's own distance from the total would give the other person's
  if (map.length < TEAM_MIN) return null;
  return { km: left ? onMap : Math.max(onMap, Number(view.total) || 0), left, n: map.length };
}

/* ----- a journey of one's own: no coach, no group, worked out on the device ----- */
/** How many of one's own journeys can be under way at once, and how many finished ones are kept. */
export const OWN_MAX = 3;
export const OWN_KEEP = 12;
/** The lengths offered, in days. */
export const OWN_LENGTHS = [14, 28, 42];
/**
 * A journey of one's own as it is kept in the person's profile (`P.jr`), checked. It is a challenge travelled to
 * its own finish, with an id of its own; anything odd is dropped.
 * @param {any} list
 */
export function cleanOwn(list) {
  const out = [],
    seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const ch = cleanChallenge({ ...x, mode: 'own' });
    if (!ch || !/^o[\w-]{1,30}$/.test(String(x.id || '')) || seen.has(x.id)) continue;
    seen.add(x.id);
    out.push({ ...ch, id: String(x.id), stop: x.stop ? 1 : 0 });
  }
  return out.slice(-OWN_KEEP);
}
/**
 * A new journey of one's own: a route, a length, which habits count and a first day. The finish is two thirds of
 * what keeping every counted habit every day would reach, rounded to ten, so days can be missed and still finish.
 */
export function ownJourney(routeKey, days, counts, start, id) {
  const r = routeOf(routeKey),
    c = (Number(counts) || 0) & 15 || 15,
    n = Math.max(7, Math.min(90, Math.round(Number(days) || 28)));
  const ch = cleanChallenge({
    id,
    name: r.name,
    route: routeKey,
    start,
    days: n,
    counts: c,
    finish: Math.max(10, Math.round((n * dayMax(c) * 0.65) / 10) * 10),
    mode: 'own',
  });
  return ch ? { ...ch, id: String(id), stop: 0 } : null;
}

/** The reactions a member can leave on a post: Ember's own five, the same as in a conversation. */
export const REACTS = ['heart', 'up', 'flame', 'tick', 'q'];

/**
 * A post's link, checked: an https address and a short name. Anything else is dropped.
 * @param {any} ref
 */
export function cleanRef(ref) {
  if (!ref || typeof ref !== 'object') return null;
  if (ref.k === 'call') return cleanCall(ref);
  if (ref.k === 'poll') return cleanPoll(ref);
  let url = '';
  try {
    const u = new URL(String(ref.url || ''));
    if (u.protocol === 'https:') url = u.href;
  } catch {
    url = '';
  }
  if (!url) return null;
  const video = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|loom\.com|wistia\.com)$/i.test(new URL(url).hostname);
  return {
    k: ref.k === 'video' || video ? 'video' : 'link',
    url,
    n: String(ref.n || '')
      .trim()
      .slice(0, 80),
  };
}

const httpsOf = (/** @type {any} */ v) => {
  try {
    const u = new URL(String(v || ''));
    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};
const line = (/** @type {any} */ v, n = 80) =>
  String(v || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/**
 * A live call posted in a group: a title, when, how long, and an https link or a place. Ember starts no call:
 * the link is the coach's own (Zoom, Meet, Teams), opened outside Ember, and its picture is never fetched.
 * @param {any} ref
 */
export function cleanCall(ref) {
  if (!ref || typeof ref !== 'object') return null;
  const t = line(ref.t),
    at = new Date(String(ref.at || '')),
    mins = Math.round(Number(ref.mins));
  if (!t || isNaN(at.getTime()) || !(mins >= 5 && mins <= 240)) return null;
  const url = httpsOf(ref.url),
    place = line(ref.place, 120);
  return { k: 'call', t, at: at.toISOString(), mins, ...(url ? { url } : {}), ...(place ? { place } : {}) };
}

/** A poll: two to six options of a few words. The post's words are its question. @param {any} ref */
export function cleanPoll(ref) {
  if (!ref || typeof ref !== 'object' || !Array.isArray(ref.o)) return null;
  const o = ref.o.map((/** @type {any} */ x) => line(x)).filter(Boolean);
  return o.length >= 2 && o.length <= 6 && new Set(o.map(x => x.toLowerCase())).size === o.length
    ? { k: 'poll', o }
    : null;
}

/**
 * Where a call stands for the screen: still to come (and how soon), on now, or over.
 * @param {{ at: string, mins: number }} c
 * @param {number} now
 */
export function callState(c, now) {
  const a = new Date(c.at).getTime(),
    b = a + c.mins * 60000;
  if (now >= b) return 'over';
  if (now >= a) return 'live';
  return a - now <= 15 * 60000 ? 'soon' : 'ahead';
}

/** each option's share of the answers, whole percentages that add to 100 (largest remainder) @param {number[]} n */
export function pollShares(n) {
  const all = n.reduce((a, b) => a + b, 0);
  if (!all) return n.map(() => 0);
  const raw = n.map(x => (x * 100) / all),
    out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  raw
    .map((x, i) => [x - Math.floor(x), i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .forEach(([, i]) => {
      if (left > 0 && n[i] > 0) {
        out[i]++;
        left--;
      }
    });
  return out;
}

/**
 * Hub's Community card for a member: the calls to come and the polls they have not answered, across the group
 * chats they joined, most pressing first (a call on now or within 15 minutes, a poll, then calls further ahead),
 * three at most. Only their own answers are known here; nothing about anyone else's.
 * @param {any[]} asks rows of coach_group_asks_mine()
 * @param {number} now
 */
export function hubAsks(asks, now) {
  const rows = [];
  for (const a of asks || []) {
    if (!a || !a.group || !a.post) continue;
    if (a.k === 'call') {
      const c = cleanCall({ t: a.t, at: a.at, mins: a.mins, url: a.url });
      if (!c) continue;
      const st = callState(c, now);
      if (st === 'over') continue;
      rows.push({
        k: 'call',
        group: a.group,
        post: a.post,
        st,
        at: c.at,
        t: c.t,
        g: String(a.gname || ''),
        mine: a.mine == null ? null : Number(a.mine),
        rank: st === 'live' || st === 'soon' ? 0 : 2,
      });
    } else if (a.k === 'poll' && a.mine == null)
      rows.push({ k: 'poll', group: a.group, post: a.post, t: String(a.t || ''), g: String(a.gname || ''), rank: 1 });
  }
  return rows.sort((x, y) => x.rank - y.rank || String(x.at || '').localeCompare(String(y.at || ''))).slice(0, 3);
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** a weekly post's day and time in words: "Mondays at 09:00" @param {{ wd: number, tm: string }} r */
export const rhythmWhen = r => `${DAY_NAMES[r.wd] || 'Monday'}s at ${String(r.tm || '09:00').slice(0, 5)}`;

/** a weekly post as the coach types it, checked before it is saved; null when it cannot be saved @param {any} r */
export function cleanRhythm(r) {
  if (!r || typeof r !== 'object') return null;
  const wd = Number(r.wd),
    tm = String(r.tm || ''),
    body = String(r.body || '').trim();
  if (!(wd >= 0 && wd <= 6 && Number.isInteger(wd)) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(tm) || !body) return null;
  return { wd, tm, body: body.slice(0, 2000), pin: !!r.pin, on: r.on !== false };
}

const REASONS = [
  'not_found',
  'name',
  'silenced',
  'coach_only',
  'slow',
  'photo',
  'empty',
  'long',
  'closed',
  'ref',
  'kind',
  'past',
  'choice',
  'full',
  'time',
  'day',
];
const groupWhy = error => REASONS.find(r => String((error && error.message) || '').includes(r)) || 'failed';
const fail = error => {
  throw { code: groupWhy(error), message: String((error && error.message) || '') };
};

/**
 * @param {any} client a signed-in Supabase client
 */
export function groupsApi(client) {
  const rpc = async (name, args) => {
    const { data, error } = await client.rpc(name, args);
    if (error) fail(error);
    return data;
  };
  const rows = async q => {
    const { data, error } = await q;
    if (error) fail(error);
    return data;
  };
  return {
    /* ----- the coach ----- */
    /** Their groups, oldest first. */
    groups: () =>
      rows(
        client
          .from('coach_groups')
          .select('id, name, about, colour, to_all, closed, challenge, talk, kind, chat_id, created_at')
          .order('created_at')
          .limit(200),
      ),
    async groupAdd(row) {
      const { data, error } = await client
        .from('coach_groups')
        .insert(row)
        .select('id, name, about, colour, to_all, closed, challenge, talk, kind, chat_id, created_at')
        .single();
      if (error) fail(error);
      return data;
    },
    async groupSet(id, patch) {
      const { error } = await client
        .from('coach_groups')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) fail(error);
    },
    async groupDel(id) {
      const { error } = await client.from('coach_groups').delete().eq('id', id);
      if (error) fail(error);
    },
    /** Everyone asked to any of their groups, and how they answered. */
    members: () =>
      rows(
        client
          .from('coach_group_members')
          .select('group_id, link_id, state, name, private, muted, asked_at, joined_at, silenced_until')
          .limit(5000),
      ),
    /** Ask some of their clients to a group. Someone already asked, or who said no, is left as they are. */
    async ask(groupId, linkIds) {
      if (!linkIds.length) return;
      const { error } = await client.from('coach_group_members').upsert(
        linkIds.map(l => ({ group_id: groupId, link_id: l })),
        { onConflict: 'group_id,link_id', ignoreDuplicates: true },
      );
      if (error) fail(error);
    },
    async remove(groupId, linkId) {
      const { error } = await client.from('coach_group_members').delete().eq('group_id', groupId).eq('link_id', linkId);
      if (error) fail(error);
    },
    /** A group's posts, those for later included, newest first. */
    posts: groupId =>
      rows(
        client
          .from('coach_group_posts')
          .select('id, group_id, body, ref, pinned, at')
          .eq('group_id', groupId)
          .order('at', { ascending: false })
          .limit(300),
      ),
    async post(row) {
      const { data, error } = await client
        .from('coach_group_posts')
        .insert({ ...row, ...(row.ref ? { ref: cleanRef(row.ref) } : {}) })
        .select('id, group_id, body, ref, pinned, at')
        .single();
      if (error) fail(error);
      return data;
    },
    async postSet(id, patch) {
      const { error } = await client.from('coach_group_posts').update(patch).eq('id', id);
      if (error) fail(error);
    },
    async postDel(id) {
      const { error } = await client.from('coach_group_posts').delete().eq('id', id);
      if (error) fail(error);
    },
    /** The reactions on a group's posts, and when each member last opened the group. */
    async seenAndReacts(groupId, postIds) {
      const [seen, rx] = await Promise.all([
        rows(client.from('coach_group_seen').select('link_id, seen_at').eq('group_id', groupId)),
        postIds.length
          ? rows(client.from('coach_group_reacts').select('post_id, link_id, kind').in('post_id', postIds))
          : [],
      ]);
      return { seen, rx };
    },
    /** A challenge's days: [{ link_id, day, kept, km }]. */
    days: (groupId, cid) =>
      rows(
        client
          .from('coach_group_days')
          .select('link_id, day, kept, km')
          .eq('group_id', groupId)
          .eq('cid', cid)
          .limit(10000),
      ),
    /* ----- the chat, for the coach and members alike ----- */
    /**
     * An open group's chat: { talk, closed, silenced, msgs: [{ id, coach, mine, name, l, body, ref, photo, pinned,
     * at, reply, seen, reports }], rx: [[id, kind, mine]], typing: [name], last }. `after` asks only for newer
     * messages; `typing` says the caller is writing now. Opening it marks the group read.
     */
    chat: (groupId, after = 0, typing = false) =>
      rpc('coach_group_chat', { p_group: groupId, p_after: after, p_typing: typing }),
    /**
     * Write in a group. Pinning and a time for later are the coach's. Returns the message's id. `cid` is the id the
     * writer's app made for it: the same one again is the same message, so sending twice is safe.
     */
    async say(
      groupId,
      { body = '', ref = null, photo = null, reply = null, pinned = false, at = null, cid = '' } = {},
    ) {
      const args = {
          p_group: groupId,
          p_body: body,
          p_ref: ref ? cleanRef(ref) : null,
          p_photo: photo,
          p_reply: reply,
          p_pinned: pinned,
          p_at: at,
        },
        ask = async (name, a) => {
          try {
            return await withTimeout(
              client.rpc(name, a).then(x => x),
              20000,
            );
          } catch (e) {
            return { data: null, error: e, status: 0 };
          }
        };
      let { data, error, status } = await (cid
        ? ask('coach_group_say_once', { ...args, p_cid: cid })
        : ask('coach_group_say', args));
      // a database from before a message could carry an id
      if (cid && error && error.code === 'PGRST202') ({ data, error, status } = await ask('coach_group_say', args));
      if (error) {
        const code = unsentWhy(error, status);
        throw { code: code === 'failed' ? groupWhy(error) : code, message: String(error.message || '') };
      }
      return data;
    },
    /** Take a message away (its writer, or the coach). Returns the photo it carried, if any, to remove. */
    unsay: postId => rpc('coach_group_unsay', { p_post: postId }),
    pin: (postId, on) => rpc('coach_group_pin', { p_post: postId, p_on: on }),
    report: (postId, reason = '') => rpc('coach_group_report', { p_post: postId, p_reason: reason }),
    /** Coach: stop a member writing until a time; null lets them write again. */
    silence: (groupId, linkId, until) =>
      rpc('coach_group_silence', { p_group: groupId, p_link: linkId, p_until: until }),
    /** Coach: what members reported in a group: [{ id, post_id, reason, at }]. */
    reports: postIds =>
      postIds.length
        ? rows(client.from('coach_group_reports').select('id, post_id, reason, at').in('post_id', postIds))
        : Promise.resolve([]),
    async reportsClear(postId) {
      const { error } = await client.from('coach_group_reports').delete().eq('post_id', postId);
      if (error) fail(error);
    },
    /** Coach: for each of their groups, { new, reports, last }. */
    unread: () => rpc('coach_groups_unread', {}),
    /** Coach: Community's home, what needs them, the week in four counts and a line a group (community_home). */
    home: () => rpc('community_home', {}),
    rhythms: (groupId = null) => rpc('coach_group_rhythms_mine', { p_group: groupId }),
    rhythmSave: (groupId, r, tz) =>
      rpc('coach_group_rhythm_save', {
        p_group: groupId,
        p_id: r.id || null,
        p_wd: r.wd,
        p_tm: r.tm,
        p_tz: tz,
        p_body: r.body,
        p_pin: !!r.pin,
        p_on: r.on !== false,
      }),
    rhythmDel: id => rpc('coach_group_rhythm_delete', { p_id: id }),
    vote: (postId, choice) => rpc('coach_group_vote', { p_post: postId, p_choice: choice }),
    tallies: groupId => rpc('coach_group_tallies', { p_group: groupId }),
    asksMine: () => rpc('coach_group_asks_mine', {}),
    /** A group's files, uploads and Library items: [{ id, name, mime, size, path, at, item }]. */
    files: groupId => rpc('coach_group_files_for', { p_group: groupId }),
    async fileAdd(row) {
      const { error } = await client.from('coach_group_files').insert(row);
      if (error) fail(error);
    },
    async fileDel(id) {
      const { error } = await client.from('coach_group_files').delete().eq('id', id);
      if (error) fail(error);
    },
    /** Put a photo for a chat in the private group-photos store, under the person's own folder. Returns its path. */
    async photoUp(userId, groupId, blob, path = this.photoPath(userId, groupId)) {
      const { error } = await client.storage
        .from('group-photos')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      const code = error && unsentWhy(error);
      if (code && code !== 'there') throw { code, message: String(error.message || '') };
      return path;
    },
    /** Where a group's photo goes: chosen before it is sent, so a second try goes to the same place. */
    photoPath: (userId, groupId) => userId + '/' + groupId + '/' + crypto.randomUUID() + '.jpg',
    /** Links to photos, as { path: link }, lasting six hours; one the caller may not open is left out. */
    async photoUrls(paths) {
      if (!paths.length) return {};
      const { data, error } = await client.storage.from('group-photos').createSignedUrls(paths, 6 * 3600);
      if (error) fail(error);
      return Object.fromEntries((data || []).filter(r => r.signedUrl).map(r => [r.path, r.signedUrl]));
    },
    async photosDel(paths) {
      if (!paths.length) return;
      const { error } = await client.storage.from('group-photos').remove(paths);
      if (error) fail(error);
    },
    /** Every photo the person posted in any group, removed: used before their account is deleted. */
    async photosRemoveAll(userId) {
      const { data, error } = await client.storage.from('group-photos').list(userId, { limit: 1000 });
      if (error) fail(error);
      for (const d of data || []) {
        for (;;) {
          const r = await client.storage.from('group-photos').list(userId + '/' + d.name, { limit: 100 });
          if (r.error) fail(r.error);
          if (!r.data || !r.data.length) break;
          const gone = await client.storage
            .from('group-photos')
            .remove(r.data.map(f => userId + '/' + d.name + '/' + f.name));
          if (gone.error) fail(gone.error);
        }
      }
    },
    /* ----- the client ----- */
    /** The groups they were asked to or joined: [{ id, name, about, colour, closed, challenge, state, me, private, muted, members, new }]. */
    groupsFor: linkId => rpc('coach_groups_for', { p_link: linkId }),
    /** Join under a name, or change how they are in it; join false turns it down or leaves. */
    answer: (groupId, join, name = '', priv = false, muted = false) =>
      rpc('coach_group_answer', { p_group: groupId, p_join: join, p_name: name, p_private: priv, p_muted: muted }),
    /** What a joined group shows: { posts, map, private, total, streak }. */
    view: groupId => rpc('coach_group_view', { p_group: groupId }),
    react: (postId, kind) => rpc('coach_group_react', { p_post: postId, p_kind: kind || '' }),
    /** Send their own days: [{ d, kept }]. Returns how many were taken. */
    publish: (groupId, days) => rpc('coach_group_publish', { p_group: groupId, p_days: days }),
  };
}
