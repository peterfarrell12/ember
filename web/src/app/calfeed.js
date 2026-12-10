// @ts-check
// A coach's calendar link: what it may show and the calendar file. They live with the server function that
// serves it (supabase/functions/_shared/calfeed.js); the app uses the same rules to list what is coming up.
export {
  FEED_BACK,
  FEED_AHEAD,
  FEED_MAX,
  FEED_KINDS,
  LATER_WHAT,
  feedClean,
  feedName,
  feedTitle,
} from '../../../supabase/functions/_shared/calfeed.js';
