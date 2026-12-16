/* ---------- features and their switches ----------
   coach      on. Coach view, clients, programmes set for a client, messages. Between real accounts it runs on
              the coaching tables (08l-coaching.js); the prototype's shared documents are only used by the
              browser tests' stand-in for the Claude page.
   community  off. The prototype's coach catalogue, reviews and its older squad feed. They show sample coaches
              and unverified checks, so they stay off until there are real ones.
   gym        off. Classes, bookings, members. See docs/BUILD_PLAN.md, Phase 8.
   squads     on. Invite-only weekly boards for signed-in people.
   recipeMethod  on. A recipe a person shares into Ember keeps the method from the page, in their own recipe
              book only (04d-share.js). Off, the method always stays on the site. A coach's Library never takes it.
   salesTranscript  off. Notes from a pasted transcript on a sales call's screen (08vz-salesai.js). It stays
              off until the owner approves the wording a closer ticks about the recording.
   salesPayLink  off. A coach's own payment link on an offer, copied from a sale to paste to the person
              (08vz-salesclose.js). It stays off until the owner says a coach's link belongs in Sales.
   referLink  off. A client's own link to their coach's page, "Share your coach" in Hub (08wo-refer.js), and
              the coach's thank-you line beside it. It stays off until the owner decides whether clients are
              offered it and approves the wording.
   With a switch off, the entry points are hidden, the actions do nothing (08z-features.js) and nothing is read
   from or written to the documents the feature relies on. A browser can override the switches with the
   localStorage key below, which is how the tests pin the set of features each was written for. */
export const FEATURES = {
  coach: true,
  gym: false,
  squads: true,
  community: false,
  recipeMethod: true,
  salesTranscript: false,
  salesPayLink: false,
  referLink: false,
};
try {
  Object.assign(FEATURES, JSON.parse(localStorage.getItem('ember:features') || '{}'));
} catch (e) {}
