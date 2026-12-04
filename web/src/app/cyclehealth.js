// @ts-check
// The bridge to the period days a person keeps in Apple Health: on an iPhone the app's own plugin
// (ios/App/App/EmberCyclePlugin.swift) reads menstrual flow, and nothing else, once the person has switched
// "Read periods from Apple Health" on under cycle tracking. It only reads. In a browser and on Android none
// of this does anything. What comes back is laid into the person's own cycle record on the phone (mergeHealth
// in cycle.js) and goes nowhere else.
import { isNative, nativePlatform } from './native.js';

// The plugin is wrapped in an object: a Capacitor plugin returned straight from an async function is asked
// for `then` by the promise and the call never finishes.
/** @type {{ p: any } | null} */
let held = null;
const stub = () => /** @type {any} */ (globalThis).__emberCycleHealth; // the browser tests stand in for the phone
const plugin = async () => {
  if (stub()) return { p: stub() };
  if (!held) held = { p: (await import('@capacitor/core')).registerPlugin('EmberCycle') };
  return held;
};
/** Is this somewhere periods could be read from Apple Health at all: the iPhone app. */
export const cycleHealthHere = () => !!stub() || (isNative() && nativePlatform() === 'ios');

/** Ask iOS for permission to read period days. True once the question has been put. */
export async function cycleHealthAsk() {
  if (!cycleHealthHere()) return false;
  try {
    const { p } = await plugin();
    const a = await p.available();
    if (!a || !a.ok) return false;
    const r = await p.request();
    return !!(r && r.asked);
  } catch (e) {
    return false;
  }
}

/**
 * The days with bleeding logged in Apple Health since a day. Empty when there are none, when reading was
 * not allowed (iOS does not say which), or anywhere but the iPhone app.
 * @param {string} since yyyy-mm-dd
 * @returns {Promise<{ date: string, flow: number, start: boolean }[]>}
 */
export async function cycleHealthRead(since) {
  if (!cycleHealthHere()) return [];
  try {
    const { p } = await plugin();
    const r = await p.read({ since });
    return (Array.isArray(r && r.days) ? r.days : [])
      .filter(d => d && /^\d{4}-\d\d-\d\d$/.test(d.date))
      .map(d => ({ date: String(d.date), flow: +d.flow || 0, start: !!d.start }));
  } catch (e) {
    return [];
  }
}
