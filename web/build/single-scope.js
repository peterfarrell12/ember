// Vite plugin: serves 'virtual:ember-app', the app's source as one module (see app-source.js). In a build it is two:
// what the first screen needs, and 'virtual:ember-rest', which follows it (see split.js).
import fs from 'node:fs';
import path from 'node:path';
import { appSource } from './app-source.js';
import { splitSource } from './split.js';

const ID = 'virtual:ember-app',
  REST = 'virtual:ember-rest';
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

/** A map for a build that is asked for one (where.mjs). `from` says where each line of the joined source came from:
    the file's place in `files` and the line in it, or nothing for a line that is in no file. */
export function joinedMap(files, from) {
  let was = [0, 0];
  const lines = from.map(at => {
    if (!at) return '';
    const s = 'A' + vlq(at[0] - was[0]) + vlq(at[1] - was[1]) + 'A';
    was = at;
    return s;
  });
  return {
    version: 3,
    names: [],
    sources: files,
    sourcesContent: files.map(f => fs.readFileSync(f, 'utf8')),
    mappings: lines.join(';'),
  };
}

export default function singleScope({ dir }) {
  let build = false;
  /** @type {ReturnType<typeof splitSource> | null} */
  let parts = null;
  return {
    name: 'ember-single-scope',
    configResolved(config) {
      build = config.command === 'build';
    },
    buildStart() {
      parts = build ? splitSource(dir) : null;
    },
    resolveId(id) {
      if (id === ID || id === REST) return id;
    },
    load(id) {
      if (id !== RESOLVED && id !== REST) return;
      const { code, files, from } = parts ? (id === REST ? parts.rest : parts.first) : appSource(dir);
      files.forEach(f => this.addWatchFile(f));
      return { code, map: joinedMap(files, from) };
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
