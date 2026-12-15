// @ts-check
// Ember AI's allowances and daily limits: the figures, how they are cleaned and the names of each kind of use.
// They live with the server function that holds to them (supabase/functions/_shared/ai-limits.js); the app uses
// the same file for the coach's allowance row and an Ember admin's screen.
export {
  DEFAULT_LIMITS as AI_LIMITS_DEFAULT,
  cleanLimits as aiLimitsClean,
  KIND_NAMES as AI_KIND_NAMES,
  SIDE_NAMES as AI_SIDE_NAMES,
} from '../../../supabase/functions/_shared/ai-limits.js';
