// @ts-check
// Picking one contact from the phone, for a lead in Sales (owner's decision 4 of "Sales, rebuilt: the plan",
// 17 December 2026: "phone only, asked only when the coach taps it").
//
// Inside the phone apps it is Ember's own plugin: on an iPhone the system's contact picker
// (ios/App/App/EmberContactsPlugin.swift, CNContactPickerViewController), on Android the system's picker of a
// phone number (android/.../EmberContactsPlugin.java, ACTION_PICK). Both run outside Ember and hand back only
// the one contact the person chose, so neither asks for permission to read the address book, and nothing else
// in it is read. In a browser that has the Contact Picker API (Chrome on Android) the same picker is the
// browser's own. Anywhere else there is no button. Nothing picked is kept here or sent anywhere: it fills the
// lead's form, which the person then saves or not.
import { isNative } from './native.js';

/** @type {{ p: any } | null} */
let held = null;
const stub = () => /** @type {any} */ (globalThis).__emberContacts; // the browser tests stand in for the phone
// wrapped in an object: a Capacitor plugin returned straight from an async function never answers
const plugin = async () => {
  if (stub()) return { p: stub() };
  if (!held) held = { p: (await import('@capacitor/core')).registerPlugin('EmberContacts') };
  return held;
};
const webPicker = () => {
  const n = /** @type {any} */ (globalThis.navigator);
  return n && n.contacts && typeof n.contacts.select === 'function' ? n.contacts : null;
};

/** Can a contact be picked here at all: the phone apps, or a browser with the Contact Picker. */
export const contactsHere = () => !!stub() || isNative() || !!webPicker();

/**
 * Open the phone's own picker and give back the one contact chosen, or null when nothing was chosen.
 * @returns {Promise<{ name: string, given: string, family: string, phones: string[], emails: string[] } | null>}
 */
export async function pickContact() {
  const clean = c =>
    c
      ? {
          name: String(c.name || '').slice(0, 120),
          given: String(c.given || '').slice(0, 60),
          family: String(c.family || '').slice(0, 60),
          phones: (Array.isArray(c.phones) ? c.phones : []).slice(0, 5).map(p => String(p).slice(0, 40)),
          emails: (Array.isArray(c.emails) ? c.emails : []).slice(0, 5).map(e => String(e).slice(0, 120)),
        }
      : null;
  try {
    if (stub() || isNative()) {
      const { p } = await plugin();
      const r = await p.pick();
      return r && (r.name || r.given || r.family) ? clean(r) : null;
    }
    const w = webPicker();
    if (!w) return null;
    const got = await w.select(['name', 'tel', 'email'], { multiple: false });
    const c = Array.isArray(got) ? got[0] : null;
    return c ? clean({ name: (c.name || [])[0] || '', phones: c.tel || [], emails: c.email || [] }) : null;
  } catch (e) {
    return null;
  }
}
