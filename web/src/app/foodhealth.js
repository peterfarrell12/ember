// @ts-check
// The bridge to food a person logs in another app and that app saves to the phone's health store.
//
// On an iPhone the app's own plugin (ios/App/App/EmberFoodPlugin.swift) reads calories, protein,
// carbohydrate and fat from Apple Health: the health plugin the rest of the app uses can read only calories
// there. On an Android phone that plugin's Health Connect half is used, which gives calories and protein and
// nothing else, so a row from Health Connect says so. It only reads, only these figures, and only once the
// person has switched "Food from another app" on, which is where the phone asks for the permission.
// What comes back is laid into the person's own diary on the phone (devices.js, 05l-devices.js).
import { isNative, nativePlatform } from './native.js';

// A Capacitor plugin is wrapped in an object: returned straight from an async function it is asked for
// `then` by the promise and the call never finishes.
/** @type {{ p: any } | null} */
let held = null;
const g = () => /** @type {any} */ (globalThis);
const iosStub = () => g().__emberFoodHealth; // the browser tests stand in for the iPhone
const hkStub = () => g().EMBER_HEALTH_STUB; // and for the health plugin (an Android phone when `android` is set)
const android = () => (isNative() && nativePlatform() === 'android') || !!(hkStub() && hkStub().android);
const ios = () => !!iosStub() || (isNative() && nativePlatform() === 'ios');

const iosPlugin = async () => {
  if (iosStub()) return { p: iosStub() };
  if (!held) held = { p: (await import('@capacitor/core')).registerPlugin('EmberFood') };
  return held;
};
const hcPlugin = async () => ({ p: hkStub() || (await import('@capgo/capacitor-health')).Health });

/** Is this somewhere food could be read from the health store at all: one of the phone apps. */
export const foodHealthHere = () => ios() || android();
/** The figures this phone can give for a food: all four on an iPhone, calories and protein on Android. */
export const foodHealthKinds = () => (android() && !ios() ? 'kp' : 'kpcf');

const HC_KINDS = /** @type {[string, string][]} */ ([
  ['dietaryEnergyConsumed', 'k'],
  ['dietaryProtein', 'p'],
]);

/** Ask the phone for permission to read food. True once the question has been put. */
export async function foodHealthAsk() {
  if (!foodHealthHere()) return false;
  try {
    if (ios()) {
      const { p } = await iosPlugin();
      const a = await p.available();
      if (!a || !a.ok) return false;
      const r = await p.request();
      return !!(r && r.asked);
    }
    const { p } = await hcPlugin();
    await p.requestAuthorization({ read: HC_KINDS.map(k => k[0]), write: [] });
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Every food figure in the health store between two moments, whoever saved it. Empty when there are none,
 * when reading was not allowed (an iPhone does not say which), or anywhere but the phone apps.
 * @param {string} start ISO time
 * @param {string} end ISO time
 * @returns {Promise<{ start: string, kind: string, v: number, src: string, bid: string, name: string }[]>}
 */
export async function foodHealthRead(start, end) {
  if (!foodHealthHere()) return [];
  const clean = s => ({
    start: String(s.start || ''),
    kind: String(s.kind || ''),
    v: +s.v || 0,
    src: String(s.src || ''),
    bid: String(s.bid || ''),
    name: String(s.name || ''),
  });
  try {
    if (ios()) {
      const { p } = await iosPlugin();
      const r = await p.read({ start, end });
      return (Array.isArray(r && r.samples) ? r.samples : []).filter(Boolean).map(clean);
    }
    const { p } = await hcPlugin();
    const out = [];
    for (const [dataType, kind] of HC_KINDS) {
      let r = null;
      try {
        r = await p.readSamples({ dataType, startDate: start, endDate: end, limit: 2000, ascending: true });
      } catch (e) {
        continue; // a kind the person has not allowed gives nothing
      }
      for (const s of (r && r.samples) || [])
        if (s) out.push(clean({ start: s.startDate, kind, v: s.value, src: s.sourceName, bid: s.sourceId, name: '' }));
    }
    return out;
  } catch (e) {
    return [];
  }
}
