// @ts-check
// Putting two versions of the same document together, so that a phone and a computer signed in to one account add to
// each other instead of the later one wiping what the other saved. Pure rules, no network: docsync.js keeps
// the version each device started from and calls mergeDocs() when the account holds something newer.
//
//   base    the version both started from
//   mine    what this device wants to save
//   theirs  what the account holds now
//
// Only what changed counts: a part one side left alone takes the other side's version. Where both changed the same
// thing:
//   - objects are merged part by part, and lists of things that can be told apart (an id, a date) thing by thing
//   - something removed on one side and changed on the other stays, because keeping it can be put right and losing
//     it cannot
//   - a running total (XP, water) takes both additions
//   - anything else is this device's, since it is the later one to be saved
// With no version in common (base undefined) nothing is taken for removed: both sides' things are kept.

const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** The same value, whatever order the keys are in: the database does not keep their order. */
export function sameData(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameData(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  // a key holding undefined is not saved, so it is no difference
  const ka = Object.keys(a).filter(k => a[k] !== undefined),
    kb = Object.keys(b).filter(k => b[k] !== undefined);
  return ka.length === kb.length && ka.every(k => has(b, k) && sameData(a[k], b[k]));
}

/** Running totals, by kind of document: a part of the document, or every part of one ('st.*'). */
export const COUNTERS = {
  profile: ['xp', 'gems', 'lg.xp', 'st.*'],
  days: ['w', 'xp', 'lx', 'wx'],
};

const plain = x => typeof x === 'string' || typeof x === 'number';
/* what tells the things of a list apart, tried in this order. A day alone names a weigh-in, of which a day has one, but
   not a note: two written on the same day are two notes, so the day and the words are taken together */
const KEYS = ['id', 'lid', 'd+t', 'd', 'date', 'at', 't', 'code'];
const val = (x, key) =>
  key === 'd+t' ? (plain(x.d) && typeof x.t === 'string' ? x.d + '\n' + x.t : undefined) : x[key];

/** The key that tells every object of these lists apart, or '' when none does. */
export function keyOf(...lists) {
  const all = lists.filter(Boolean);
  if (!all.every(l => l.every(isObj))) return '';
  return (
    KEYS.find(k =>
      all.every(l => l.every(x => plain(val(x, k))) && new Set(l.map(x => val(x, k))).size === l.length),
    ) || ''
  );
}

function mergeList(base, mine, theirs, path, counts) {
  const old = Array.isArray(base) ? base : [],
    all = [old, mine, theirs];
  const key = all.some(l => l.length) ? keyOf(...all) : '';
  if (key) {
    const by = l => new Map(l.map(x => [val(x, key), x]));
    const b = by(old),
      t = by(theirs),
      m = by(mine),
      out = [];
    for (const x of mine) {
      const k = val(x, key),
        was = b.get(k);
      if (t.has(k)) out.push(mergeAt(was, x, t.get(k), path + '.*', counts));
      else if (!was || !sameData(was, x)) out.push(x); // new here, or changed here and removed there
    }
    // what only the other side has goes in beside the thing it followed there
    let after = -1;
    for (const x of theirs) {
      const k = val(x, key),
        at = out.findIndex(y => val(y, key) === k);
      if (at >= 0) after = at;
      else if (!m.has(k) && (!b.has(k) || !sameData(b.get(k), x))) out.splice(++after, 0, x);
    }
    return out;
  }
  if (all.every(l => l.every(plain)) && all.every(l => new Set(l).size === l.length)) {
    // names, ids, days: each is there or not
    const out = mine.filter(x => theirs.includes(x) || !old.includes(x));
    for (const x of theirs) if (!mine.includes(x) && !old.includes(x)) out.push(x);
    return out;
  }
  // nothing to tell them apart. If both only added to the end of what there was, both additions are kept
  const grew = l => l.length >= old.length && old.every((x, i) => sameData(x, l[i]));
  if (Array.isArray(base) && grew(mine) && grew(theirs))
    return mine.concat(theirs.slice(old.length).filter(x => !mine.slice(old.length).some(y => sameData(x, y))));
  return mine;
}

const counted = (path, counts) =>
  counts.some(
    c => c === path || (c.endsWith('.*') && path.startsWith(c.slice(0, -1)) && !path.slice(c.length - 1).includes('.')),
  );

function mergeAt(base, mine, theirs, path, counts) {
  if (base !== undefined) {
    if (sameData(base, mine)) return theirs;
    if (sameData(base, theirs)) return mine;
  }
  // before "both say the same": 250 ml added on each of two devices is 500 ml
  if (typeof mine === 'number' && typeof theirs === 'number' && counted(path, counts))
    return typeof base === 'number' ? Math.max(0, mine + theirs - base) : Math.max(mine, theirs);
  if (!(isObj(mine) && counts.length) && sameData(mine, theirs)) return mine;
  if (Array.isArray(mine) && Array.isArray(theirs)) return mergeList(base, mine, theirs, path, counts);
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {},
      out = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const p = path ? path + '.' + k : k;
      const inMine = has(mine, k) && mine[k] !== undefined,
        inTheirs = has(theirs, k) && theirs[k] !== undefined;
      if (inMine && inTheirs) out[k] = mergeAt(b[k], mine[k], theirs[k], p, counts);
      else if (inMine && (b[k] === undefined || !sameData(b[k], mine[k]))) out[k] = mine[k];
      else if (inTheirs && (b[k] === undefined || !sameData(b[k], theirs[k]))) out[k] = theirs[k];
    }
    return out;
  }
  return mine;
}

/**
 * One document from two versions of it.
 * @param {string} kind the kind of document, for its running totals
 * @param {any} base what both started from, or undefined when that is not known
 * @param {any} mine
 * @param {any} theirs
 */
export function mergeDocs(kind, base, mine, theirs) {
  return mergeAt(base === null ? undefined : base, mine, theirs, '', COUNTERS[kind] || []);
}
