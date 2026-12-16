// Vite plugin: serve and ship the food lists. The everyday list (USDA) comes from prototype/app. The rest are
// the web app's own, under web/data: the UK list (foods-uk.json, made by web/scripts/build-uk-foods.py from
// the UK government's food composition dataset), the core ingredients list (foods-core.json, made by
// web/scripts/build-core-foods.mjs from core-foods.txt) and the two branded lists (foods-brands.json and
// foods-brands-more.json, made by web/scripts/build-brand-foods.mjs from Open Food Facts: products sold in
// Ireland and the UK first). The prototype keeps its own older branded lists.
//
// In a build each list is written with a fingerprint of its contents in its name
// (foods-generic.3fa9c1d2.json), so a browser can be told to keep it for a year: the name only
// changes when the list does. The app learns the names through __FOOD_FILES__. The _headers file
// tells the host (Cloudflare) to send those long-cache instructions.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const LISTS = {
  gen: 'foods-generic.json',
  br: 'foods-brands.json',
  more: 'foods-brands-more.json',
  uk: 'foods-uk.json',
  core: 'foods-core.json',
};
const HEADERS = `/sw.js
  Cache-Control: no-cache
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/foods-*.json
  Cache-Control: public, max-age=31536000, immutable
`;

export default function foodData({ dir, own }) {
  const where = name => path.join(name === LISTS.gen ? dir : own, name);
  const read = name => fs.readFileSync(where(name));
  const stamped = name =>
    name.replace(/\.json$/, '.' + crypto.createHash('sha256').update(read(name)).digest('hex').slice(0, 8) + '.json');
  let names = LISTS; // while developing: the plain names, served straight from prototype/app
  return {
    name: 'ember-food-data',
    config(_, { command }) {
      if (command === 'build') names = Object.fromEntries(Object.entries(LISTS).map(([k, n]) => [k, stamped(n)]));
      return { define: { __FOOD_FILES__: JSON.stringify(names) } };
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url || '').split('?')[0].replace(/^\//, '');
        if (!Object.values(LISTS).includes(name)) return next();
        res.setHeader('Content-Type', 'application/json');
        fs.createReadStream(where(name)).pipe(res);
      });
    },
    generateBundle() {
      for (const [k, name] of Object.entries(LISTS))
        this.emitFile({ type: 'asset', fileName: names[k], source: read(name) });
      this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS });
    },
  };
}
