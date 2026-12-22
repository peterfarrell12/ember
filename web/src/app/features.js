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
   salesTranscript  on (owner's word, 16 December 2026). Notes from a pasted transcript on a sales call's
              screen (08vz-salesai.js). The closer ticks that the person agreed to the recording first.
   salesPayLink  on (owner's word, 16 December 2026). A coach's own payment link on an offer, copied from a
              sale to paste to the person (08vz-salesclose.js). Never inside the phone apps.
   referLink  off. A client's own link to their coach's page, "Share your coach" in Hub (08wo-refer.js), and
              the coach's thank-you line beside it. It stays off until the owner decides whether clients are
              offered it and approves the wording.
   winAsk     off. "Ask to share this" on a client's win (Clients C2, 08vq-clienthub.js): it opens the results ask
              of the coach's page (A.wpResOpen) for that client, unchanged. Off until the owner decides whether a
              coach is prompted to ask (decision 10 of the Clients report).
   cmRevPush  off. A reminder on the phone on the coach's review day, "Your weekly review is ready" (Coach
              Command, 08vr-cmweek.js), scheduled with the other reminders. Off until the owner decides whether
              coaches are reminded, and approves the words.
   renewTalk  off. The renewal conversation (Money B2, 08vy-moneyb.js): from 30 days before their term ends a client
              who is shown their term has "I'd like to carry on" and "Talk to my coach", each one message to the
              coach about their coaching. It stays off until the owner approves the wording.
   salesNew   off. The simpler Sales (08vz-salesnew.js, approved by the owner 22 December 2026): Leads, Calls and
              Results. Off until the owner has tried it; one device can turn it on for itself with ?try=sales and
              off again with ?try=off, or from its own settings menu.
   marketingNew  off. The simpler Marketing (08vz-mktnew.js and 08vz-mktpage.js, the same approval): Promote and My
              page. Off until the owner has tried it; ?try=marketing turns it on for one device, ?try=off turns it off.
   With a switch off, the entry points are hidden, the actions do nothing (08z-features.js) and nothing is read
   from or written to the documents the feature relies on. A browser can override the switches with the
   localStorage key below, which is how the tests pin the set of features each was written for. */
export const FEATURES = {
  coach: true,
  gym: false,
  squads: true,
  community: false,
  recipeMethod: true,
  salesTranscript: true,
  salesPayLink: true,
  referLink: false,
  winAsk: false,
  cmRevPush: false,
  renewTalk: false,
  salesNew: false,
  marketingNew: false,
};
try {
  Object.assign(FEATURES, JSON.parse(localStorage.getItem('ember:features') || '{}'));
} catch (e) {}
