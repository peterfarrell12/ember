// @ts-check
/* The app arrives in two parts (build/split.js): what the first screen needs, then the rest straight after it.
   This is the only file that knows. A build that is not split (npm run dev) never calls `laterIs`, and everything
   here says the rest is in. */

/** @type {null | (() => Promise<unknown>)} */
let bring = null;
let draw = () => {};
let here = true;
/** @type {Promise<void> | null} */
let held = null;
/** @type {Record<string, (...args: any[]) => any>} what the second part hands over by name */
let real = {};
/** @type {Map<string, any[]>} what was asked for before it was in, the last ask of each */
const asked = new Map();
let redraw = false;

/** Said once by a split build, before the app opens: how the rest is fetched, and how the page is drawn.
 * @param {() => Promise<unknown>} load @param {() => void} render */
export const laterIs = (load, render) => {
  bring = load;
  draw = render;
  here = false;
};
/** Said by the second part once it has run. @param {typeof real} fns */
export const laterHas = fns => {
  real = fns;
  here = true;
};
/** Whether the whole app is in. */
export const laterIn = () => here;

const wait = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
const AGAIN = 'ember:laterAgain';
/* A file that will not come is asked for again. A browser may remember that a file failed and not ask twice, and a
   new release takes the last one's files away, so when it still will not come the page is opened afresh, once. */
async function fetchRest() {
  const load = /** @type {() => Promise<unknown>} */ (bring);
  for (let n = 1; ; n++) {
    try {
      await load();
      try {
        sessionStorage.removeItem(AGAIN);
      } catch (e) {}
      return;
    } catch (e) {
      if (n < 4) {
        await wait(700 * n);
        continue;
      }
      if (!navigator.onLine) await new Promise(r => addEventListener('online', r, { once: true }));
      let before = '1';
      try {
        before = sessionStorage.getItem(AGAIN) || '';
        sessionStorage.setItem(AGAIN, '1');
      } catch (err) {}
      if (!before) location.reload();
      throw e;
    }
  }
}
/** The rest of the app: at once if it is in. Asked for twice, it is fetched once. @returns {Promise<void>} */
export const later = () => {
  if (here) return Promise.resolve();
  held ||= fetchRest().then(
    () => {
      for (const [name, args] of asked) real[name](...args);
      asked.clear();
      if (redraw) draw();
      redraw = false;
    },
    e => {
      held = null;
      throw e;
    },
  );
  return held;
};
/** Fetch it now, with nobody waiting on it. */
export const laterSoon = () => void later().catch(() => {});

/** A page that is in the second part: "Opening" until it is in, then the page is drawn again. @param {string} name */
export const laterView =
  name =>
  (/** @type {any[]} */ ...args) => {
    if (here) return real[name](...args);
    redraw = true;
    laterSoon();
    return '<div class="boot"><div class="busy"><div class="spinner"></div>Opening</div></div>';
  };
/** Something to do that is in the second part: done as soon as it is in. @param {string} name */
export const laterDo =
  name =>
  (/** @type {any[]} */ ...args) => {
    if (here) return real[name](...args);
    asked.set(name, args);
    laterSoon();
  };
/** An action in the second part that the first one calls by name. The real one takes this one's place.
 * @param {() => (...args: any[]) => any} get */
export const laterAct =
  get =>
  (/** @type {any[]} */ ...args) =>
    later().then(() => get()(...args));
