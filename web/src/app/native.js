// @ts-check
// The few things that differ when Ember runs inside its phone app (Capacitor) rather than a browser.
// In a browser none of this does anything.

/** True inside the phone app. */
export const isNative = () => {
  const c = /** @type {any} */ (globalThis).Capacitor;
  return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform());
};

/** The website's own address, for pages that are opened outside the app (a payment page sent to a client). */
export const SITE_URL = 'https://ember.peterfarrell2712.workers.dev/';
/**
 * The folder the website is served from. In a browser that is where this page came from; inside the phone
 * app the page's address is the app's own, which nobody else can open, so the website's is given.
 */
export const siteBase = () => (isNative() ? SITE_URL : location.origin + location.pathname.replace(/[^/]*$/, ''));

/** 'ios', 'android' or 'web'. */
export const nativePlatform = () => {
  const c = /** @type {any} */ (globalThis).Capacitor;
  return isNative() && typeof c.getPlatform === 'function' ? String(c.getPlatform()) : 'web';
};

/** Where an emailed sign-in link should land so that it opens the app instead of a browser tab. */
export const NATIVE_SIGNIN_URL = 'ie.ember.app://signin';

/**
 * The session tokens carried by a sign-in link that opened the app, or the error it reports.
 * Supabase puts them after the '#': ie.ember.app://signin#access_token=…&refresh_token=…
 * @param {string} url
 * @returns {{ access_token: string, refresh_token: string } | { error: string } | null} null if the link is not a sign-in link
 */
export function tokensFrom(url) {
  if (typeof url !== 'string' || !url.startsWith(NATIVE_SIGNIN_URL)) return null;
  const rest = url.slice(NATIVE_SIGNIN_URL.length).replace(/^[/?#]+/, '');
  const p = new URLSearchParams(rest.replace(/[?#]/g, '&'));
  const access_token = p.get('access_token'),
    refresh_token = p.get('refresh_token');
  if (access_token && refresh_token) return { access_token, refresh_token };
  return { error: p.get('error_description') || p.get('error') || 'missing' };
}

/**
 * Wire up the phone app: the Android back button, and links that open the app.
 * @param {{ onBack: () => boolean, onLink: (url: string) => void }} handlers onBack returns true if it used the press
 */
export async function nativeStart({ onBack, onLink }) {
  if (!isNative()) return;
  const { App } = await import('@capacitor/app');
  // back closes whatever is open; with nothing open it leaves the app, as people expect on Android
  App.addListener('backButton', () => {
    if (!onBack()) App.minimizeApp();
  });
  App.addListener('appUrlOpen', ({ url }) => onLink(url));
}

// The plugin is wrapped in an object: a Capacitor plugin returned straight from an async function is asked
// for `then` by the promise and the call never finishes.
let shareHeld = null;
/**
 * What was shared to Ember from another app since it was last asked (a link, some words, and from Safari on
 * an iPhone the page's own recipe data), or null. The phone forgets it once it is taken.
 * @returns {Promise<{ url?: string, text?: string, title?: string, ld?: string } | null>}
 */
export async function sharedTake() {
  if (!isNative()) return null;
  try {
    if (!shareHeld) shareHeld = { p: (await import('@capacitor/core')).registerPlugin('EmberShare') };
    const got = await /** @type {any} */ (shareHeld.p).take();
    return got && (got.url || got.text) ? { url: got.url, text: got.text, title: got.title, ld: got.ld } : null;
  } catch (e) {
    return null; // an older build of the phone app without the plugin
  }
}
