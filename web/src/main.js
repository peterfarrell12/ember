// Entry point. The app itself is the numbered files in ./app, joined in name order (see build/single-scope.js).
import 'virtual:ember-app';

// Let the app open with no connection (build/service-worker.js). Only in a real build, and not in the
// browser tests' device-only mode, where a second layer between the page and the test server only gets in the way.
let testMode = false;
try {
  testMode = !!localStorage.getItem('ember:device-only');
} catch (e) {}
// Nor inside the phone app, whose files are already on the device.
const inPhoneApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if (import.meta.env.PROD && 'serviceWorker' in navigator && !testMode && !inPhoneApp)
  // It fetches every file of the app, then the food lists (some megabytes the first time), so it starts once the
  // person's own diary has had the connection to itself.
  window.addEventListener('load', () =>
    setTimeout(() => navigator.serviceWorker.register('./sw.js').catch(() => {}), 5000),
  );
