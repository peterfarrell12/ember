// @ts-check
// A new coach's set-up, drafted by Ember AI from the coach's own description of their coaching (task coach_setup),
// checked before anyone sees it. The server runs this on Ember AI's reply before sending it back, and the app runs
// it again on what arrives (and keeps only habits that are in Ember's own habit library). Anything that does not
// fit is dropped; a draft with nothing usable is refused (null), and the coach fills the screens in by hand.
//
// Only the coach's own words are sent for it: their description, their name, how many clients they said they
// have and the app they come from. There are no clients yet, so no client's data can be in it.

import { formDraftCheck } from "./form-draft.js";

const clean = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, n);
const line = (s, n) => clean(s, n).replace(/\s*\n\s*/g, " ");
const SIZES = ["none", "few", "some", "many"],
  FROMS = [
    "trainerize",
    "kahunas",
    "1fit",
    "everfit",
    "truecoach",
    "sheet",
    "other",
    "none",
  ];
// the most questions in a form drafted at set-up: short enough to read through on the day
const SETUP_FORM_MAX = 20;
// words that would make a promise or a medical claim on the coach's behalf: a lesson or caption holding one is dropped
export const CLAIMS =
  /\b(guarantee[ds]?|cure[sd]?|diagnos\w*|prescri\w*|lose \d+ ?(kg|lbs?|pounds|stone) in|detox|miracle|clinically proven)\b/i;

/**
 * @param {any} raw what Ember AI sent back
 * @returns {null | {
 *   page: { about: string, offers: string, how: string },
 *   welcome: string, hours: string,
 *   ck: { wd: number, tm: string } | null,
 *   consult: { title: string, qs: any[] } | null,
 *   checkin: { title: string, qs: any[] } | null,
 *   pkg: { title: string, about: string, lessons: { t: string, nt: string, key: string }[], habits: string[] } | null,
 *   captions: string[], size: string, from: string }}
 */
export function coachSetupCheck(raw) {
  if (!raw || typeof raw !== "object") return null;
  const p = raw.page && typeof raw.page === "object" ? raw.page : {};
  const page = {
    about: clean(p.about, 600),
    offers: clean(p.offers, 600),
    how: clean(p.how, 800),
  };
  const welcome = clean(raw.welcome, 600),
    hours = line(raw.hours, 100);
  let ck = null;
  if (raw.ck && typeof raw.ck === "object") {
    const wd = Number(raw.ck.wd),
      tm = String(raw.ck.tm || "");
    if (
      Number.isInteger(wd) &&
      wd >= 0 &&
      wd <= 6 &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(tm)
    )
      ck = { wd, tm };
  }
  // the forms pass the same check as any form Ember AI drafts; a screening is never among them
  const consult = raw.consult ? formDraftCheck(raw.consult, SETUP_FORM_MAX) : null,
    checkin = raw.checkin ? formDraftCheck(raw.checkin, SETUP_FORM_MAX) : null;
  let pkg = null;
  if (raw.pkg && typeof raw.pkg === "object") {
    const lessons = (Array.isArray(raw.pkg.lessons) ? raw.pkg.lessons : [])
      .map((l) => ({
        t: line(l && l.t, 80),
        nt: clean(l && l.nt, 1200),
        key: line(l && l.key, 200),
      }))
      .filter(
        (l) =>
          l.t.length >= 3 &&
          l.nt.length >= 40 &&
          !CLAIMS.test(l.t + " " + l.nt + " " + l.key),
      )
      .slice(0, 4);
    const habits = [
      ...new Set(
        (Array.isArray(raw.pkg.habits) ? raw.pkg.habits : [])
          .map((h) => line(h, 80))
          .filter((h) => h.length >= 3),
      ),
    ].slice(0, 3);
    const title = line(raw.pkg.title, 80);
    if (title && (lessons.length || habits.length))
      pkg = { title, about: clean(raw.pkg.about, 300), lessons, habits };
  }
  const captions = (Array.isArray(raw.captions) ? raw.captions : [])
    .map((c) => clean(c, 500))
    .filter((c) => c.length >= 20 && !CLAIMS.test(c))
    .slice(0, 3);
  const size = SIZES.includes(raw.size) ? raw.size : "",
    from = FROMS.includes(raw.from) ? raw.from : "";
  const any =
    page.about ||
    page.offers ||
    page.how ||
    welcome ||
    consult ||
    checkin ||
    pkg ||
    captions.length;
  return any
    ? { page, welcome, hours, ck, consult, checkin, pkg, captions, size, from }
    : null;
}

/* What "Stuck? Ask" answers from, and nothing else. Short and plain; each note is one thing a new coach asks. */
export const COACH_HELP = `Inviting a client: Clients, Invite a client. Ember makes a link and a code; send the ready message by WhatsApp, a text or an email, or show the QR code. With their email added, the invitation also waits for them when they sign in with that address, and the screen says whether Ember emailed it to them or whether to send it yourself. The client signs up free and chooses what you can see; you see nothing until they accept.
What a new client gets: your welcome message, your consultation form, your check-in and your starting phase arrive the moment they accept, even when Ember is closed on your side. Change them under Settings, New clients.
Your own material: Settings, New clients, Set up from what you already use (also in the command bar; in the first run you add it in the same box where you describe your coaching). Add files (PDF, Word, Excel, CSV, text, photos of pages), pasted text or links to a Google Sheet, Doc or Form shared as Anyone with the link. Ember AI reads them into your own forms, welcome, guides, checklists, links and habits; you check each beside your original before anything is saved. A health screening is never brought in this way, a programme or recipes go to their own readers, and a list of clients goes to Moving to Ember. Ember never signs in to another site.
Sample clients: invented people, each marked Sample, so you can see every screen working. They are not there until you ask: press See it with Sample clients on Coach Command or Clients, or turn them on and off under Settings, Clients and data. The tour shows them while it runs. They never count towards your plan and nothing is sent to them.
A new client's first week: someone who has just joined is new, never late or behind. Their first check-in falls due on its day after they join, not for a day already gone.
Your plan: Starter is for up to 5 clients, Pro up to 50, Unlimited has no limit. The first 14 days are free; your card is taken at the start and nothing is charged before the trial ends. Invitations not yet accepted count as clients; Sample clients never do. Choosing a plan is done on the Ember website, not in the phone apps. Stop any time from Settings.
Taking payment from clients: not in Ember yet. Bill your clients the way you do now.
Check-ins: set under Forms. Choose the form, the day and time, "Send it for me" and "Remind them if it is not in". The server sends it at that time in the client's own time zone, even when Ember is closed. A client who never opens the app is not reached until push notifications exist.
Consultation form: sent once when someone first becomes your client. Ember's starter is ready; change it or write your own under Forms. Ember AI can draft a form from what you describe, but never a health screening.
What a client shares: each client chooses areas (Food, Training, Weight, Recovery and more) and can change them any time. You only ever see what they switch on.
Your page: a short page people reach from a link, for example in your Instagram bio. They read it and apply; applications land in Sales and you choose who to take on.
Marketing: in the side bar, or under More on a phone. Two tabs. Promote is what goes out next and what you are promoting: press Promotion, pick one thing to fill (places, a free download, a package, a challenge), and Ember AI drafts about a week of posts and an email with one link, or you write them by hand. The link counts who came, and a promotion's leads open in Sales. My page is your page, edited where it stands; once it is live, changes wait until you press Publish changes. A figure Ember cannot count is left out, never shown as nought.
Marketing, more: Post adds one post, story or email on its own. A post you copy and put up yourself, or your phone reminds you at its time; Ember posts to Instagram by itself only where that is offered on the screen. Links you made earlier are under All your links and what they brought, and emails under All your emails, both at the foot of Promote. Follow-up emails (after an enquiry, after a download, said not now) are in Sales, Settings, Emails that follow up for you; they go by themselves once email is switched on, stop when someone books, becomes a client or unsubscribes, and each needs a test first. In Sales, Email this group in the menu beside the search hands the people you are looking at to an email.
The calendar: Calendar, in the side bar or under More on a phone, holds your whole week: clients' sessions and check-ins, calls, follow-ups with leads, and posts and emails going out. The chips keep one area. Press something to open it where it is changed. It also shows the hours people can book a call.
Sales: in the side bar, or under More on a phone. Everyone asking about coaching is a lead, from the first message to a yes. It has three tabs. Leads is everyone, as a table or a board of five columns, with Needs you first; press a name to see what was said and the one thing to do next. Calls has your booking link and your calls. Results says what is working. When someone says yes, one sheet takes the package, how they pay and whether the first payment is in, then makes their invitation. Ember sends nothing to a lead by itself: the buttons open WhatsApp, Instagram or email with your own script, and you note what was said. The question mark at the top shows it working with sample people, marked Sample. Settings, the button beside it, holds calls and booking, packages, saved replies, questions, and stages.
Sales calls: set your hours and call types under Sales, Settings, Calls and booking, then book a call from a lead's page. When a call is over, say how it went; a yes opens the sale, with what was agreed and a payment plan you type in yourself. Ember takes no payment in Sales. On the website, an offer can carry a payment link of your own (Sales, Settings, Packages): once someone says yes, their sale has it to copy with words to send, which name no amount. A lead can also book a call themselves, or ask about coaching, on a page with no Ember account: copy your booking link from the top of Sales, Calls, and share it. They tick that they agree before anything is kept.
Sales results: Sales, Results. Leads, calls and who joined come first, then where they came from; Everything else opens the rest. Leads in, answered, booked, showed and said yes for the period you choose, and where they came from. A rate with fewer than five people behind it is shown as a count. Money there is what you typed in, and is shown on the website only.
Connections: Settings, Connections (also from the settings button in Sales). New bookings and leads arrive in Sales by themselves from Calendly, Cal.com, Tally, Typeform, Jotform, Google Forms, GoHighLevel, ManyChat, Zapier and Make. Your list comes over from HubSpot, GoHighLevel and Calendly into Sales and from Mailchimp, MailerLite and Kit into Email with a key you make there, used once and never kept; Acuity, HoneyBook, ActiveCampaign and Kajabi come over from their own export. Each has its steps on its page and says whether anything has arrived. A call booked in Calendly or Cal.com is moved or cancelled there. WhatsApp, Facebook lead ads and Google Calendar busy times are not open yet.
Tidying your leads: Sales, Leads. Bring in a list from a spreadsheet (you check each row first, and the same person is never added twice), tick several people to change them at once, or use the three dots beside the search to sort or narrow it, save a view or export it. Same person twice? is in the menu on a lead's page.
Following up in Sales: after you log a message, Ember offers when to follow up, from your own rhythm (Sales, Settings, Stages and follow-ups). After a few messages with no reply (you choose how many) it offers closing words to copy; nothing is sent for you. Paste a whole chat and it offers to split it into their messages and yours.
Fit in Sales: under Sales, Settings, Questions and forms, mark up to three questions with what a good fit answers. A lead who answered is marked Strong, Possible or Unlikely on their page, with which answers counted. It is counted by rules, the lead never sees it, and nobody is hidden by it.
What stood in the way: Sales, Results, Everything else counts the objections you ticked on calls and the reasons leads were lost, most common first, with notes to copy for a post. The notes hold counts only.
Referred by a client: on a lead whose source is A client, Details lets you say which client. Only you see it; that client's Notes tab says how many people they sent.
Setters and closers: add them from Team with the Setter or Closer role. They see only the leads that are theirs and no amounts unless you switch that on under Sales, Settings, Stages and follow-ups. They never see your clients.
Ember AI in Sales: on a lead's page, "Draft a reply" drafts up to three replies with Ember AI and "Sum up with Ember AI", in the menu, reads a long timeline. Nothing is sent: you copy what you want. Phone numbers, emails and last names are taken out before anything goes to Ember AI. On a call's screen, "Notes from a transcript" drafts notes from the words of a call you recorded elsewhere and paste in: tick that the person agreed to the recording first. The transcript is read once and not kept, and Ember records nothing itself.
Phases (in your Library): a phase of coaching built once from lessons, habits, forms and notes laid out by day, started for each client from a date of their own. A step opens on its day and never before. Describe one in the box at the top of Phases and Ember AI drafts it from your own lessons, workouts and forms; ask it for changes, or change it by hand.
Assigning several things at once: in the Library press Choose several, tick what you want on any shelf, press Assign and choose who and the first day.
Habits: set from the habit library or your own words. Clients tick them on Today; you see which days they did the habits you set, and how many in a row. Their own habits and notes stay with them.
Programmes: Library, Training. Describe one in the box at the top and Ember AI drafts it in the builder, where you can keep asking it for changes (each is marked Changed and can be undone) or change it by hand; or build one in a minute by choosing days and body parts, or read one from a PDF or photos of another app's printout.
Moving from another app: Clients, Moving to Ember. Export your client list and programmes from the other app as files and drop them in; Ember lists everything for you to tick before anyone is added. Ember never asks for your password to another app. A client's own history comes through the client.
Calls: put up open times under Settings, Times for calls. Clients book them in their Coach space; nobody sees who else booked.
Messages: each client has a conversation like a phone's messages. Set when you reply under Settings so clients know when to expect an answer.
Automations: ready-made sets of rules (First fortnight, Weekly rhythm, Keep them going) send your own words at the right moment. With "Ask me first" on, each waits in To do for you. Anything Ember AI writes always waits for you.
Ember AI: drafts replies, forms, check-in readings and programmes; it never sends anything by itself. What is sent goes to an outside AI service in the United States. Steps, sleep and recovery are never sent. Free use is up to 40 requests a day.
Asking Ember AI: the Ember AI page in the side bar (under More on a phone), the spark button in a phone's header, or type a question into the search (Ctrl K) and choose Ask. Ask who matches something among your clients or in your pipeline, ask about the client or lead whose page is open, or ask how to do something in Ember. One question is one request of the day's allowance. Each answer says what it was worked from; nothing is sent, saved or remembered until you press a button under it.
Ember AI's allowance: the Ember AI page shows how many requests are left today, and Settings, Ember AI and automations shows this month by kind. It starts again at midnight. Searching, logging and everything you do by hand are never limited.
What Ember AI knows about you: Settings, Ember AI and automations, What Ember AI knows about you (also on the Ember AI page). How you write, a few facts about your business and words you never use, each typed by you or saved with Remember this. Nothing about a client or a lead is kept there. Delete any line, or Forget everything.
The phone app: the same account on iPhone and Android. The coach view on a phone has Clients, Library, Messages and My view.
Your own diary: "My view" is your own food and training diary, private to you and separate from your clients.
Seeing what a client sees: Add a client, then "Add yourself as a client" at the foot. Your own diary (the Me side) becomes a client of yours, marked You in your lists: you get what every new client gets, and anything you set for yourself arrives in your own app as it would in theirs. It never counts towards your plan. End it from Set up on your own page. "See their app" on a client's page shows a real client's screens, read-only, from what they share.`;
