// @ts-check
// The bridge to the camera that measures: on an iPhone with a LiDAR sensor the app's own plugin
// (ios/App/App/EmberDepthPlugin.swift) takes one picture together with the distance to each point in it.
// On an iPhone without one it takes the picture together with where the table is (found by moving the phone a
// little), which gives the picture's real size and nothing more.
// In a browser, on Android and on an iPhone with no depth sensor none of this does anything, and a meal
// photo is taken the ordinary way. What comes back is used on the phone (depthmeasure.js) and goes nowhere.
import { isNative, nativePlatform } from './native.js';

// The plugin is wrapped in an object: a Capacitor plugin returned straight from an async function is asked
// for `then` by the promise and the call never finishes.
/** @type {{ p: any } | null} */
let held = null;
const plugin = async () => {
  /* the browser tests stand in for the phone with an object of their own */
  const stub = /** @type {any} */ (globalThis).__emberDepthCam;
  if (stub) return { p: stub };
  if (!held) held = { p: (await import('@capacitor/core')).registerPlugin('EmberDepth') };
  return held;
};
const here = () => !!(/** @type {any} */ (globalThis).__emberDepthCam) || (isNative() && nativePlatform() === 'ios');

/** @type {boolean | null} */
let can = null;
/** @type {'depth' | 'scale' | ''} */
let kind = '';
/**
 * Ask the phone, once, whether its camera can measure. The answer is kept so that a tap can act on it at
 * once (a file chooser only opens straight from a tap).
 */
export async function depthCamReady() {
  if (!here()) return (can = false);
  if (can != null) return can;
  try {
    const { p } = await plugin();
    const a = await p.available();
    kind = a && a.depth ? 'depth' : a && a.scale ? 'scale' : '';
    can = !!kind;
  } catch (e) {
    can = false;
  }
  return can;
}
/** What depthCamReady last found: true only on a phone whose camera can measure, or can tell the picture's size. */
export const depthCamOn = () => can === true;
/** 'depth' on an iPhone with a depth sensor, 'scale' on one that can only find the table and how far off it is. */
export const depthCamKind = () => kind;

/**
 * Open the measuring camera. Resolves when the person has taken the picture or left.
 * @returns {Promise<{ status: 'ok' | 'ordinary' | 'cancelled' | 'denied' | 'unsupported' | 'failed', file?: File, depth?: object }>}
 */
export async function depthCamTake() {
  if (!depthCamOn()) return { status: 'unsupported' };
  try {
    const { p } = await plugin();
    const r = await p.capture();
    if (!r || r.status !== 'ok') {
      const s = r && ['ordinary', 'cancelled', 'denied', 'unsupported'].includes(r.status) ? r.status : 'failed';
      return { status: s };
    }
    const bin = atob(String(r.photo || ''));
    if (bin.length < 100) return { status: 'failed' };
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const depth = { ...r };
    delete depth.photo;
    delete depth.status;
    return { status: 'ok', file: new File([u8], 'photo.jpg', { type: 'image/jpeg' }), depth };
  } catch (e) {
    return { status: 'failed' };
  }
}
