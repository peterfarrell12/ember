// @ts-check
/* Choosing several things in the Library and assigning them together: the rules, with no screens (08vs-several.js).

   Every kind still goes out the way it always did. What is decided here is only what can be chosen together, which
   of the chosen things a client can be given, and the words that say so. */

/** @typedef {'prog'|'rehab'|'pkg'|'menu'|'item'|'habit'|'stack'} SevKind */

/**
 * What a row of the Library is, for assigning: null when it is not assigned from here.
 * @param {string} key the row's key: 'p:', 't:' a programme, 'r:' rehab, 'h:' a habit, 'k:' a stack, 'i:' anything kept with the account
 * @param {{ pkg?: boolean, dated?: boolean }} [it] for 'i:', whether it is a phase, or a meal plan with weeks
 * @returns {SevKind | null}
 */
export function severalKind(key, it = {}) {
  const k = String(key)[0];
  if (k === 'p' || k === 't') return 'prog';
  if (k === 'r') return 'rehab';
  if (k === 'h') return 'habit';
  if (k === 'k') return 'stack';
  if (k === 'i') return it.pkg ? 'pkg' : it.dated ? 'menu' : 'item';
  return null;
}

const ONE = {
  prog: 'A client follows one programme at a time, so choose one.',
  rehab: 'A client follows one rehab plan at a time, so choose one.',
  menu: 'A client follows one meal plan at a time, so choose one.',
};
/** Why a thing cannot join what is already chosen, or ''. @param {(SevKind|null)[]} chosen @param {SevKind|null} kind */
export const severalClash = (chosen, kind) => (kind && ONE[kind] && chosen.includes(kind) ? ONE[kind] : '');

/** Whether any of them starts on a day. @param {(SevKind|null)[]} kinds */
export const severalDated = kinds => kinds.some(k => k === 'prog' || k === 'pkg' || k === 'menu' || k === 'habit');

/**
 * Whether this client can be given this kind. A programme or a rehab plan goes to anyone; what is kept with the
 * account goes only to someone with an account of their own; a habit and a stack also to a Sample client, on this
 * device only.
 * @param {{ kind: string, linked: boolean }} c
 * @param {SevKind | null} kind
 */
export const severalCan = (c, kind) =>
  kind === 'prog' || kind === 'rehab'
    ? true
    : kind === 'habit' || kind === 'stack'
      ? c.linked || c.kind === 'sample'
      : !!kind && c.linked;

/** What is under a client's name in the list: '' when they can have all of it. @param {number} can @param {number} of */
export const severalNote = (can, of) =>
  can === of
    ? ''
    : can
      ? `Gets ${can} of the ${of}: the rest needs their own Ember account`
      : 'Needs their own Ember account';

/**
 * What to say once it is done.
 * @param {number} things how many things were chosen
 * @param {number} people how many clients were given something
 * @param {string[]} missed the names of the things that did not all go
 */
export function severalDone(things, people, missed) {
  const who = `${people} client${people === 1 ? '' : 's'}`,
    ok = things - missed.length;
  if (!people || !ok) return 'Nothing was assigned. Check your connection and try again.';
  const what = things === 1 ? 'It' : `${ok} thing${ok === 1 ? '' : 's'}`;
  return missed.length
    ? `${what} went to ${who}. Not all of it did: check ${missed.slice(0, 3).join(', ')}${missed.length > 3 ? ' and others' : ''}.`
    : `${things === 1 ? 'Assigned' : what + ' assigned'} to ${who}.`;
}
