// @ts-check
// The check on a form Ember AI drafted lives with the server function, which runs it first; the app runs the
// same check again on what arrives.
export {
  formDraftCheck,
  FORM_Q_KINDS,
  FORM_DRAFT_KINDS,
  FORM_DRAFT_LENGTHS,
  FORM_DRAFT_MAX,
} from '../../../supabase/functions/_shared/form-draft.js';
