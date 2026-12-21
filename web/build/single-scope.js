// Vite plugin: serves 'virtual:ember-app', the app's source as one module (see app-source.js).
import fs from 'node:fs';
import path from 'node:path';
import { appSource } from './app-source.js';

const ID = 'virtual:ember-app';
const RESOLVED = ID; // not marked with \0 as virtual modules often are: the bundler leaves those out of its maps

/* a number as a source map writes it (base 64, five bits at a time, the sign last) */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const vlq = n => {
  let v = n < 0 ? (-n << 1) | 1 : n << 1,
    out = '';
  do {
    const d = v & 31;
    v >>>= 5;
    out += B64[v ? d | 32 : d];
  } while (v);
  return out;
};

/** Which file and line each line of the joined source came from, for a build that is asked for a map (where.mjs). */
export function joinedMap(code, files) {
  const text = files.map(f => fs.readFileSync(f, 'utf8'));
  const head = code.split('\n').indexOf('(() => {') + 1;
  let was = [0, 0];
  const lines = [];
  text.forEach((t, i) =>
    t.split('\n').forEach((_, l) => {
      lines.push('A' + vlq(i - was[0]) + vlq(l - was[1]) + 'A');
      was = [i, l];
    }),
  );
  return { version: 3, names: [], sources: files, sourcesContent: text, mappings: ';'.repeat(head) + lines.join(';') };
}

export default function singleScope({ dir }) {
  return {
    name: 'ember-single-scope',
    resolveId(id) {
      if (id === ID) return RESOLVED;
    },
    load(id) {
      if (id !== RESOLVED) return;
      const { code, files } = appSource(dir);
      files.forEach(f => this.addWatchFile(f));
      return { code, map: joinedMap(code, files) };
    },
    handleHotUpdate({ file, server }) {
      if (path.dirname(file) === path.resolve(dir)) {
        const mod = server.moduleGraph.getModuleById(RESOLVED);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
        return [];
      }
    },
  };
}
