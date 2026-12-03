// A build of the app for the seeding script only (scripts/seed/seed-test-coach.mjs), never deployed.
// It is the normal app with one line added at the end of the joined scope, `window.__ev`, so the script
// can call the app's own functions (portion, setHist, Store.put, saveCO ...) and every document it writes
// has exactly the shape the app writes itself.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { appSource } from '../../build/app-source.js';
import foodData from '../../build/food-data.js';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const ID = 'virtual:ember-app',
  RESOLVED = '\0' + ID;
const seedScope = dir => ({
  name: 'ember-seed-scope',
  resolveId: id => (id === ID ? RESOLVED : undefined),
  load(id) {
    if (id !== RESOLVED) return;
    const { code } = appSource(dir);
    return code.replace(/\n\}\)\(\);\n$/, '\nwindow.__ev = s => eval(s);\n})();\n');
  },
});

export default defineConfig({
  root: here('../..'),
  define: { __APP_VERSION__: JSON.stringify('seed') },
  base: './',
  plugins: [
    seedScope(here('../../src/app')),
    foodData({ dir: here('../../../prototype/app'), own: here('../../data') }),
  ],
  build: {
    outDir: here('../../dist-seed'),
    minify: false,
    emptyOutDir: true,
    rollupOptions: { input: { app: here('../../index.html') } },
  },
  logLevel: 'error',
});
