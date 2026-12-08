// @ts-check
// A coach's rules: the occasions, what a rule does, the ready-made sets and the sums that decide when a rule
// applies. They live with the server function that runs them (supabase/functions/_shared/automations.js); the
// app uses the same file for its screens and for the clients only the device can reach.
export {
  KINDS as AUTO_KINDS,
  ACTS as AUTO_ACTS,
  SETS as AUTO_SETS,
  START_TEXT as AUTO_START,
  COACH_TEXT as AUTO_COACH,
  RUN_WORDS as AUTO_RUN_WORDS,
  occasion as autoOccasion,
  plan as autoPlan,
  isQuiet as autoIsQuiet,
} from '../../../supabase/functions/_shared/automations.js';
