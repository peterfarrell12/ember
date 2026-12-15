// The section keys the site draws (site/src/page.js), read from its source so the app and the site agree.
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../../site/src/page.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('SECTION_TITLES = {'), src.indexOf('};', src.indexOf('SECTION_TITLES = {')));
export const SECTION_KEYS_FOR_TEST = [...block.matchAll(/^\s*(\w+):/gm)].map(m => m[1]);
