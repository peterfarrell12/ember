import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import singleScope from './build/single-scope.js';
import foodData from './build/food-data.js';
import preload from './build/preload.js';
import serviceWorker from './build/service-worker.js';

const here = p => fileURLToPath(new URL(p, import.meta.url));

// which build this is, for error reports: the commit it was built from
let version = 'dev';
try {
  version =
    execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim() || version;
} catch {
  // not a git checkout: leave it as 'dev'
}

// whether the Android app has Firebase's file: only then may it ask the phone for a push token (push.js)
const fcm = existsSync(here('./android/app/google-services.json'));

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version), __EMBER_FCM__: JSON.stringify(fcm) },
  base: './', // relative paths, so the build works from any folder and later inside the phone shell
  plugins: [
    singleScope({ dir: here('./src/app') }),
    foodData({ dir: here('../prototype/app'), own: here('./data') }),
    preload(),
    serviceWorker(),
  ],
  // the app, the two plain reading pages beside it, the page a payment link opens, the page a link in an email opens and the page a lead opens
  build: {
    rollupOptions: {
      input: {
        app: here('./index.html'),
        privacy: here('./privacy.html'),
        terms: here('./terms.html'),
        pay: here('./pay.html'),
        email: here('./email.html'),
        lead: here('./lead.html'),
        call: here('./call.html'),
      },
    },
  },
  server: { port: 8765, strictPort: true },
  preview: { port: 8765, strictPort: true },
});
