// The coach's page drawn inside the app beside its editor (previewDoc in webpage.js): the site's stylesheet and
// the two fonts it names, taken from the same files the app is built with, and where a cover is kept.
import { SUPABASE_URL } from './config.js';
import { previewDoc } from './webpage.js';
import PAGE_CSS from '../../../site/public/_p/page.css?raw';
import FIGTREE from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?url';
import BRICOLAGE from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2?url';

/** A cover picture's address in the public bucket, for the editor and the picture of the page. */
export const coverSrc = path => (path ? `${SUPABASE_URL}/storage/v1/object/public/page-covers/${path}` : '');

/** The whole document for an iframe's srcdoc. */
export const pagePreview = (p, inApp) =>
  previewDoc(p, {
    css: PAGE_CSS,
    fonts: {
      '/fonts/figtree-latin-wght-normal.woff2': new URL(FIGTREE, location.href).href,
      '/fonts/bricolage-grotesque-latin-opsz-normal.woff2': new URL(BRICOLAGE, location.href).href,
    },
    coverBase: coverSrc('x').slice(0, -1),
    inApp,
  });
