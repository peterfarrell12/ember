// @ts-check
/* The rules of the phone calendar, kept apart from the screens so they can be tested on their own
   (web/test/calview.test.mjs). Two calendars are drawn with them: a person's own (07d-calendar.js) and a coach's
   calendar of one client (08vj-calendar.js); the strip, the month and the marks they share are in 07ca-calstrip.js.

   A day carries three marks at most, each with one meaning:
     - a ring round the date: something planned (outline), part of it done (an arc), all of it done (filled),
       something missed (broken, in red);
     - a small bar under the date: food was logged;
     - a number in the corner: how many other things are on the day.
   Nothing here reads a diary or a client: each calendar hands in the things on a day, already worked out. */
import { addDays, dkey, pdate, weekStart, WD, MONTHS } from './util.js';

/**
 * What a day's ring says. `counted` are the things the ring is about (sessions, what a coach set), each
 * `{ done, missed }`; `other` is how many other things the day holds.
 * @param {{ done?: any, missed?: any }[]} counted
 * @param {number} [other]
 * @returns {{ st: '' | 'plan' | 'part' | 'done' | 'miss', n: number, done: number, more: number }}
 */
export function dayMark(counted, other = 0) {
  const list = (counted || []).filter(Boolean),
    n = list.length,
    done = list.filter(x => x.done).length,
    miss = list.some(x => x.missed && !x.done);
  return {
    st: !n ? '' : miss ? 'miss' : done === n ? 'done' : done ? 'part' : 'plan',
    n,
    done,
    more: Math.max(0, Math.round(other) || 0),
  };
}

/** The seven days of the week a day is in, Monday first. @param {string} k */
export const weekKeys = k => {
  const w = weekStart(k);
  return Array.from({ length: 7 }, (_, i) => addDays(w, i));
};

/** Every day drawn for a month ('YYYY-MM'): whole weeks, so the days before the 1st and after the last are in it. @param {string} ym */
export function monthKeys(ym) {
  const y = +ym.slice(0, 4),
    m = +ym.slice(5) - 1,
    first = new Date(y, m, 1, 12),
    lead = (first.getDay() + 6) % 7,
    dim = new Date(y, m + 1, 0).getDate(),
    start = addDays(dkey(first), -lead);
  return Array.from({ length: Math.ceil((lead + dim) / 7) * 7 }, (_, i) => addDays(start, i));
}

/** The month so many months before or after one. @param {string} ym @param {number} n */
export const monthShift = (ym, n) => dkey(new Date(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1, 12)).slice(0, 7);

/** "December 2026" for a month, and for a week the month most of it falls in. @param {string} ym */
export const monthTitle = ym => MONTHS[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);
/** The month a week is filed under: the one its Thursday is in. @param {string} k */
export const weekMonth = k => addDays(weekStart(k), 3).slice(0, 7);

/**
 * What a movement of a finger means: across by more than it went up or down is a step to the next (1) or the one
 * before (-1); down or up, where that is listened for, opens (1) or folds (-1). Anything shorter is a tap.
 * @param {number} dx @param {number} dy
 * @returns {{ x: -1 | 0 | 1, y: -1 | 0 | 1 }}
 */
export function swipeOf(dx, dy) {
  const ax = Math.abs(dx),
    ay = Math.abs(dy);
  if (ax >= 44 && ax > ay * 1.4) return { x: dx < 0 ? 1 : -1, y: 0 };
  if (ay >= 36 && ay > ax * 1.4) return { x: 0, y: dy > 0 ? 1 : -1 };
  return { x: 0, y: 0 };
}

/**
 * The things on a day put into named groups, in the order given; a group with nothing in it is left out, and
 * anything no group claims goes in the last one.
 * @template T
 * @param {T[]} items
 * @param {[string, (it: T) => boolean][]} groups
 * @returns {{ name: string, items: T[] }[]}
 */
export function groupDay(items, groups) {
  const left = (items || []).slice(),
    out = [];
  groups.forEach(([name, is], i) => {
    const mine = i === groups.length - 1 ? left.splice(0) : [];
    if (i < groups.length - 1)
      for (let j = 0; j < left.length;) {
        if (is(left[j])) mine.push(left.splice(j, 1)[0]);
        else j++;
      }
    if (mine.length) out.push({ name, items: mine });
  });
  return out;
}

/**
 * A day in a few words for the week at a glance: the first two things by name, then how many more.
 * @param {string[]} names
 */
export function dayBrief(names) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return '';
  const more = list.length - 2;
  return list.slice(0, 2).join(', ') + (more > 0 ? ' and ' + more + ' more' : '');
}

/** "Sat 5" for the strip's spoken name and the week rows. @param {string} k */
export const shortDay = k => WD[(pdate(k).getDay() + 6) % 7] + ' ' + pdate(k).getDate();

/**
 * The days a thing can be moved to that are in view: used to light the strip while something is being moved.
 * @param {string[]} keys the days drawn
 * @param {(k: string) => boolean} can
 */
export const moveTargets = (keys, can) => new Set((keys || []).filter(k => can(k)));
