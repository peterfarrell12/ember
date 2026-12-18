// @ts-check
// The check on a page Ember AI drafted from a coach's own profile, and on one section it rewrote, lives with the
// server function, which runs it first; the app runs the same check again on what arrives (08vz-mkpage.js).
export {
  pageDraftCheck,
  pageRewriteCheck,
  PAGE_FROM,
  PAGE_PARTS,
  REWRITE_HOW,
} from '../../../supabase/functions/_shared/page-draft.js';
