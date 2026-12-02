# Ember

Ember is a calorie, training and coaching app with game mechanics (streaks, XP, quests). Owner: Peter Farrell, Castlerea, Ireland. First users are Irish and UK.

This repo starts from a working prototype that ran as a single HTML page inside Claude. The job now is to turn it into a real product: real accounts, a real database, Claude called from a server, and App Store and Play Store builds.

Read these before changing anything:

- `docs/BUILD_PLAN.md`: the phases, in order, with checks for each
- `docs/CODE_MAP.md`: how the prototype is put together
- `docs/DATA_MODEL.md`: what is stored today and where it goes

## What matters most

1. **Port, do not redesign.** The interface and behaviour in `prototype/` were tuned over many rounds with the owner. Keep screens, wording and flows as they are unless a phase says otherwise. No framework migration in the MVP.
2. **Everyday user first.** The free, single-user app (food, training, calendar, assistant) is the MVP. Coach and gym screens exist in the prototype but stay behind a flag until their phase.
3. **Keep the tests green.** `prototype/run-tests.sh` runs the browser tests. Run it before and after each change to food matching, amounts, the calendar or the Train tab.
4. **Small steps.** One phase at a time. Each phase ends with the app working end to end.

## Rules the owner has set

- **Nothing fake presented as real.** Sample data is labelled as sample. No invented reviews. A figure Claude estimated is labelled Estimate; one recalled from memory is labelled Recalled; only database or label figures look verified.
- **Rehab and health content is general guidance**, never diagnosis.
- **Progress photos are private by default.** Sharing with a coach is opt-in per photo. Between real accounts a shared photo is one row in `coach_photos` naming the file; the storage rule lets the coach open that file only while the row exists and the link is active.
- **Design:** premium and restrained. No emoji in the interface, no decorative gradients, nothing that looks machine-generated. The floating voice button stays bottom right above the tab bar.
- **Check every screen at 320 px and 390 px wide, in light and dark.**
- **Locale:** metric, kcal, pints for beer, Irish and UK products and portion sizes.

## Commands

```bash
python3 prototype/scripts/build.py     # joins prototype/src into prototype/app/index.html
cd prototype/app && python3 -m http.server 8765   # then open http://localhost:8765
prototype/run-tests.sh                 # build, serve, run the core browser tests
prototype/run-tests.sh t22 t27         # run named tests
prototype/run-tests.sh --update t22    # rewrite a test's baseline after an intended change; read the diff
```

Tests need Python 3, Node, `pip install playwright pillow` and Google Chrome.

The product is built in `web/`. It starts from a copy of the prototype's source and is built with Vite:

```bash
cd web && npm ci
npm run dev          # serves the app on http://localhost:8765 with live reload
npm test             # builds, then runs the same browser tests against the build
npm run lint         # ESLint
npm run typecheck    # TypeScript over the files that opt in with // @ts-check
npm run format       # Prettier
npm run test:voice   # the voice panel in a browser, with scripted speech
npm run test:scanner # the live barcode scanner with a simulated camera
npm run test:onboarding # the first run: health information, targets, first log, reminder, Ember AI
npm run test:mine    # a person's own insights, habits and goals, and the layout on a computer
npm run test:nutrition # a client's Nutrition section in the coach view, on a sample client's sample diary
npm run test:desk    # the coach's workspace on sample clients: check-ins in action and their status
npm run test:unit    # the modules on their own, in Node
npm run check        # format, lint, types and unit tests in one go: what CI runs first. Run it before every commit
```

The phone apps are the web build inside a Capacitor shell (`web/android`, `web/ios`, app id `ie.ember.app`). `npm run native:sync` in `web/` rebuilds and copies the web app in; `web/src/app/native.js` holds what differs inside the app. The "Android test build" workflow produces an installable debug app. iPhone builds need a Mac with Xcode, or Xcode Cloud, which archives on every push (`web/ios/App/ci_scripts/ci_post_clone.sh`). Xcode Cloud will not resolve Swift packages itself, so `Package.resolved` is kept in the repository by hand: one entry, `capacitor-swift-pm` at the version `CapApp-SPM/Package.swift` names and the commit its tag points at. When Capacitor is upgraded, update both together (`web/test/ios-packages.test.mjs` fails until they match).

Apple Health is the first live integration (owner's decision, December 2026, reading and saving): `web/src/app/health.js` talks to the phone and `05g-health.js` holds the screens and the rules. It is iPhone only; the health plugin is left out of the Android build in `capacitor.config.ts`. It also reads heart rate, but only across the minutes of each workout, and says which app or device recorded a workout (`recordedBy`); when the list of what is read grows, `HEALTH_READ_V` goes up and a phone already connected is asked once about the new kind. A finished day's calories, water and weigh-in are saved to Apple Health once, the morning after, because the plugin cannot take a saved figure back; a weigh-in that came from Apple Health is never saved back to it. Never return a Capacitor plugin from an `async` function: the promise asks it for `then` and the call never finishes (this broke reminders and then voice).

WHOOP is the second (owner's decision, December 2026). The person signs in on WHOOP's page; the `whoop` server function (`supabase/functions/whoop`) keeps their tokens in `whoop_links`, which nobody can read through the API, and fetches a fortnight on request; `web/src/app/whoop.js` and `05h-whoop.js` are the app's side. The WHOOP client secret is a secret of the Supabase project, never in the app or in git. WHOOP's terms set three rules that must hold: WHOOP figures are not sent to Ember AI or any third party (a day WHOOP filled is marked `ws` and left out of AI requests), a coach sees them only through the areas a person shares, and disconnecting removes them. No WHOOP data is stored on the server, only tokens. A workout WHOOP sent keeps its detail on the day (`at`, `hr`, `hx`, `sn`, `up`, `z`, `sid`); the minutes and calories of WHOOP's own workouts are also kept apart on the day's line (`wm`, `wk`) so that what Ember AI is told about exercise leaves them out.

One session can arrive more than once, because WHOOP and Garmin also write into Apple Health, usually with less to say (often a bare "Workout"). `addWorkouts` in `05-plus.js` settles it: the same record from the same source is brought up to date, a richer account replaces a poorer one in place (WHOOP's own over the Apple Health copy, either over a file), nothing the person logged by hand or trained in Ember is ever overwritten, and a session the person removed stays removed (`xr` on the day). A workout with that detail gets its own row and a sheet with everything in it (`xRow`, `A.xOpen`). With an account, a tap on any workout only ever opens it (owner's request, December 2026, after one was removed by a tap): taking it off the day is a button in the sheet, the toast offers Undo (`A.xUndo`), and a day that remembers removed sessions offers to bring them back (`A.xRestore` forgets `xr` and asks the devices again). The device-only tests keep the prototype's "tap to remove" row for one logged by hand.

Strava is the third (owner's request, December 2026), and its rules are the strictest. The `strava` server function (`supabase/functions/strava`) keeps tokens in `strava_links` and fetches thirty days of activities on request; `web/src/app/strava.js` holds the rules and `05i-strava.js` the screens. Strava's API Policy (June 2026) says a person's Strava data may be shown only to that person, may not be passed to anyone else even with their consent, may not be used with AI in any form, and may not be kept longer than seven days. So Strava activities are never part of the diary: they are not written to a day, the profile or the server, not counted in the budget, streak or XP, not sent to Ember AI, not shown to a coach or a squad, and not in the export. They sit in the device's own storage, replaced at each sync and dropped after a week, and are laid beside the day when it is drawn. Do not "improve" this by merging them into the diary. The Strava client secret is a secret of the Supabase project.

Garmin has no direct connection: its developer programme was not taking new applications in December 2026. Garmin data arrives through Apple Health on an iPhone or as a CSV export through the file import, and the Garmin card under Connections says so. Runna has no public interface.

Payments go through Stripe (owner's decision, December 2026: a client pays their coach, a coach pays Ember, and a paid tier for everyday users, with no cut taken by Ember for now). The `pay` server function (`supabase/functions/pay`: `handler.js` the logic, `db.js` the tables) is the only thing that talks to Stripe; `web/src/app/pay.js` holds the words and sums, `08o-pay.js` the screens, and `web/pay.html` is the page a payment link opens. The rules that must hold:

- **A client pays their coach directly.** The coach connects a Stripe account of their own and every payment is a direct charge on it: the coach is the seller, Ember never holds the money, and Ember takes no cut unless `EMBER_FEE_PERCENT` is set (the owner's decision).
- **Only Stripe's signed notice marks anything as paid.** The app cannot write the `pay_` tables or `entitlements`; coming back from Stripe's page proves nothing. A notice is treated as a nudge to ask Stripe for the current state.
- **Nothing is sold inside the iPhone or Android app.** There an unpaid request is not shown to the person asked to pay, no price is offered and no link leads to a payment page (`payCanBuy`). What is already being paid is shown, with the way to stop it. This is what keeps the app clear of Apple's in-app purchase rule; do not add a pay button or a link to a payment page to the phone apps.
- **Stopping is as easy as starting**, and stopping payment and ending the coaching each say what they do not do. Ending the coaching, or deleting an account, stops the payments.
- **No card or bank detail is stored or passes through Ember.** The Stripe secret key and the two webhook signing secrets are secrets of the Supabase project.
- What Ember itself sells is on sale only when the server has a Stripe price for it (`STRIPE_COACH_PRICE`, `STRIPE_PLUS_PRICE`). What a paid plan includes and costs is the owner's decision and nothing is gated on it yet. A paid tier for everyday users bought inside the phone apps must use Apple's and Google's own purchase systems, which are not built.

`prototype/` is now a frozen reference: do not change its source. Where the web app is meant to behave differently from the prototype, the difference is recorded as a test baseline in `prototype/test/golden/web/`.

Everyone signs in before using the web app (owner's decision): signed out, the only screen is the sign-in screen. A first visit is asked how the person will use Ember (for myself, with my coach, I am a coach) before any form, and the panel above shows feature pictures for that audience, each labelled Example (owner's request, December 2026). People sign in with an email and a password, or with an emailed link; a password can be set, changed or reset by email (owner's decision, November 2026). The browser tests ask for the old device-only mode with the `localStorage` key `ember:device-only`; accounts are tested in `supabase/tests/`.

Exercise calories are not eaten back (owner's decision, December 2026: "it should never even be an option"). Exercise a person logs or a device sends is recorded but never raises the day's budget, because the activity level already counts how much they move. There is no switch for an everyday user. Only a coach can turn it on, for one client, in the targets they send (`t.ex`, accepted as an offer like the rest; the client's profile then has `exAdd` and `exBy: 'coach'`), and it goes off when the coaching ends. A profile that had it on by itself is switched off in `fixProfile`, and with an account the person is told once on Today (`exNote`). Do not bring the switch back.

The first run follows the onboarding requirements (phase 1a, November 2026): sign in, then health information on its own screen with a date of birth (18 and over), then targets, then one thing logged straight away. Nothing is pre-ticked. On an iPhone, once that first thing is logged (and after the reminder question), a sheet offers Apple Health with "Not now" beside it (owner's decision, December 2026); it is the only connection offered in the first run, because WHOOP and Strava send the person to another site, and it is never asked before the first log. `web/src/app/08x-onboard.js` holds the screens and `onboarding.js` the rules. The device-only tests keep the older first run unless they set `ember:guided`.

In the interface the AI is called "Ember AI", never Claude or Anthropic (owner's decision, 26 November 2026). The provider is named only in the privacy notice. Ember AI asks before its first use and says that what is sent goes to an outside AI service in the United States; that wording is consent wording, so it is the owner's to change.

The web app has moved on from the prototype in places the owner asked for (the audit and "make it 10x better", November 2026): the talk button opens a voice panel over the current screen instead of the chat; the everyday food list leads with the UK government's food tables (`web/data/foods-uk.json`, see `web/data/README.md`; the Open Government Licence line on the Data and sources sheet must stay); American measures are not offered. Each such difference is a reviewed baseline in `prototype/test/golden/web/`.

Free features added after the port, all on by default: a break that holds the streak, a fasting timer, a weekly review, CSV export, sharing cards, vitamins and minerals for UK foods, reminders (phone app), a week's meal plan and a daily note (Claude), squads (invite-only weekly boards), importing a diary from another app, a recipe from a link, and voting on what to build next. `docs/CODE_MAP.md` says where each lives. Free use of Claude is capped at 40 requests per person per day on the server; searching, scanning and logging by hand are never limited (owner's decision, November 2026).

What was built for coaches is turned on a person's own diary too (owner's request, December 2026: "ensure the client / reg user side has all the features that were built"). `web/src/app/08w-mine.js` holds it: Insights under Progress (the week, an estimate of what holds their weight level, week against week, patterns, eight weeks against target, the training review with sets by muscle group and lifts ready to go up, recovery), goals, habits of their own that can tick themselves, a daily note of how they feel, calories for training days, and a report of their own to share as a picture. It reuses the coach's cards with `meClient()`, so a card must read well for both: use `D.me` for the wording. Everything is worked out on the device; none of it goes to Ember AI or a coach beyond what the person already shares. On a computer the everyday app also has a side bar, cards in columns and a search (`meDesk()`, `body.mew`), never inside the phone app; check everyday screens at 1280 and 1440 wide as well as 320 and 390. A weekly calorie budget was left out on purpose: it invites eating very little to make up for a day over, and waits on the safeguarding read.

On a computer the coach view is a web application, not the phone layout made wider (owner's request, December 2026): `web/src/app/08p-codesk.js` draws a side bar with every section, a dashboard, a table of clients with search and filters, and a client's own page beside the side bar; dialogs open in the middle. `coDesk()` decides it from the window's width and is never true inside the phone app, where the coach view stays the phone layout with the tab bar. The two frames share every action and all data, so a feature added to one must be reachable from the other. Check coach screens at 1280 and 1440 wide as well as 390.

The coach side was taken well past its first version in December 2026 (owner's request: "upgrade every element"). `docs/COACH_UPGRADE_PLAN.md` opens with what is built in each of six phases and what is not, with the reason; read it before adding to the coach side. The files: `08q-clientpage.js` (a client's page and its sections), `08r-desk.js` (the queue, tags, bulk actions, the inbox, the command bar), `08s-review.js` (a check-in in review, comments on a meal, saved replies, send later, seen, the daily pulse), `08t-depth.js` (the maintenance estimate, diary patterns, the training review, habits that tick themselves, courses, the progress report, pausing a programme, reusable blocks, training days), `08u-assist.js` (Ember AI for the coach, and automations) and `08v-business.js` (leads, the agreement, session packs, income, export, the fortnight ahead). The rules that hold through all of it: everything a coach sees is worked out from the copy a client shares (`cvData`); what a coach keeps about a client (tags, goals, notes, the change record) lives in the coach's own documents and is never sent to the client; anything a coach sets reaches the client as an offer or as something to see, never as a change to their diary; Ember AI prepares and the coach sends (nothing it writes goes out by itself, and steps, sleep and recovery are left out of what it is told, since they may be a watch's); a rule (automation) sends only the coach's own words, and is marked done before its message goes. Shared tests `t10` and `t15` accept either the prototype's client tab names or the new section names.

A client's Nutrition section goes into depth (owner's request, December 2026: "way more in depth"; `08vc-nutrition.js`): the fortnight in eight figures, a table of the fourteen days that opens each day's diary, the day's bars and every entry in full, where the calories come from by macro and by meal, when it is eaten, the foods behind it, how firm the figures are by source, fibre, sugars, saturates and salt, vitamins and minerals, water and caffeine, and eight weekly averages. All of it is worked out from the copy the client shares (`cvData`), none of it is sent to Ember AI, and each card says what it cannot know: timing is when an entry was logged, vitamins count only foods from the UK tables, health lines are general guidance. A sample client has a sample diary (`sampleDiary`), invented on the device and never stored or sent; the section says so in a banner at the top (`#nuSample`), which must stay. A client added by hand has no diary.

Messages between a coach and a client behave like a phone's messages (owner's request, December 2026: "like iMessage"): a page of its own, messages in runs, Sent and Seen, reactions, a reply to one message, typing, and anything new within about two seconds (`08e-chat.js`, `chTick`; it polls, there is no live socket). Reactions are five icons of Ember's own, never emoji. Someone with a coach has a chat button above the microphone (`msgFab`), smaller than it, showing the coach's own photo once they have added one to their page (owner's request; a small picture kept as text with the page, checked by `photoOk`, never a link or SVG), which tucks away while a page is scrolled down; the microphone stays where it is. In a browser the unread count shows in the tab's title, and a bell in the conversation switches on a notification for that computer, made by the browser itself with no push service. A coach on a phone has a Messages tab where Feed was. Photos and voice notes in a conversation wait on the storage decision, and a message does not reach a closed app until push notifications are set up.

The five tools a coach sets up once for all clients (Forms, Vault, Recipes and menu, Message everyone, Automations) are being rebuilt as a Library, to the plan "Ember for coaches: the five shared tools" (linked from `docs/COACH_UPGRADE_PLAN.md`). Round 1 is built (December 2026, `08vb-library.js`): the vault is kept once on the server (`coach_items`, `coach_item_sends`) with links, guides written in Ember and checklists, sent to everyone, a tag or chosen clients; broadcasts replace Message everyone. The rules: a client's app is given only what was sent to them or to everyone and never reads those tables; what comes back to the coach is opened and finished, nothing else (the owner agreed to this when approving the plan; the sentence in the privacy notice is his to change); tags stay in the coach's own documents; a message to several clients says so to the client. A link's picture is not fetched or shown, because loading it from the other site would tell that site who opened it.

Recipes and menus are an area of the Library (owner's request, December 2026: "I can upload recipe books, share them with people"; `08vd-recipes.js`, `supabase/migrations/20261207100000_coach_recipes_files.sql`). A coach writes recipes there (typed, from the food list, from a link, or brought in from their own book; it no longer depends on their personal recipe book), groups them into books, lays out menus of up to a week, and uploads files. Each is a library item (`coach_items` kinds `recipe`, `book`, `menu`, `file`), sent and tracked like any other; for a recipe, "finished" means the client logged a serving. The rules: a figure worked out from Ember's food data is shown as such, and a figure the coach typed is shown as the coach's own and logs as entered by hand; allergen notes are the coach's words and say Ember has not checked them; a menu sized to a client's calories is marked Estimate; a recipe read from a link keeps its method on the site. Uploaded files live in the private `coach-files` bucket (PDFs and plain pictures, 25 MB each, 300 a coach): only the coach, and a client something naming the file was sent to, can make a link to one (`coach_file_ok`), and the links last six hours. Do not make the bucket public or give clients a policy on the folder. The owner asked for uploads; storage beyond what the Supabase plan includes would cost money, which is his to decide.

A client's page has a Wellness section (owner's request, December 2026; `08vh-wellness.js`, with the small charts in `08vg-charts.js`): sleep, steps, the recovery score, resting heart rate, heart rate variability and the daily pulse over four weeks, with what stands out said as an observation, never a diagnosis. It shows only where the client shares Recovery, reads only the shared copy, and sends nothing to Ember AI. Sample clients have sample figures (`sampleWellness`), marked as such. The section shows with an account (`guided()`), so the device-only baselines keep the prototype's sections.

With an account, a client's Overview and Calendar are fuller ones (owner's request, December 2026). The Overview (`08vi-overview.js`) opens with what needs the coach, then five cards for where the client stands (nutrition, training, weight, wellness, their check-in), each with a small chart and each opening its section, then who they are. The Calendar (`08vj-calendar.js`) has a month with what is on each day, a week laid out in full, and what is coming up; planned sessions carry the name of the programme's day and the day a check-in is due is marked. Both read only what the client shares, and an area that is not shared says so. The device-only tests keep the prototype's Overview and calendar (`cvOverview`, `cvCalendar`), so a change to either must be made in both places only if the prototype's should change too.

Check-ins can be seen in action before a real client answers one (owner's request, December 2026; `08ve-checkins.js`). Sample clients come with sample check-ins and a consultation, invented on the device and marked Sample: they show in the To do list (always after anything real), on the Check-ins page and in the review screen, and a reply to one is kept on the device and sent to nobody. Everything that reads check-ins goes through `ckLink`, `ckList`, `ckInbox` and `ckWeeks`, so a sample and a real client are drawn by the same code: use them rather than `CG.ck` or `CG.inbox2` when adding to the check-in screens. `ckStatus(c)` says where a client stands (to answer, late, answered, due, not set) and is the Check-in column of the clients table, on by default.

A coach has a Settings page (owner's request, December 2026; `08vf-settings.js`, tab `settings`, in the side bar on a computer and from the Clients screen on a phone). It gathers what was scattered: name and photo (changed there), their page, what each new client is sent, forms and saved replies, how they write for Ember AI, automations, times for calls, notifications, payments, the library and files, sample clients, export, and the account. It stores nothing of its own: each card reads what its feature already keeps and opens that feature's screen. A new thing a coach sets up should get a card there.

A client can book a call with their coach inside Ember (December 2026): the coach puts up times (`coach_slots`), and only the coach reads that table. A client's app is given the open times of their own coach and the ones they hold, never who else has booked; booking is one statement on the server so a time cannot be taken twice. Keep it that way: do not give clients a policy to read `coach_slots`.

The coach side is on (owner's decision, November 2026). Signed in, a coach and a client are two accounts joined by a link the client accepts, choosing what to share; `web/src/app/08l-coaching.js` (links, sharing, offers), `08m-forms.js` (each coach's own forms and check-ins), `08n-coachkit.js` (phases, habits, supplements, vault, menu, engagement, and the client's Coach space) and `coaching.js` hold it, the rules are in `supabase/migrations/`, and `docs/COACH_BUILD_PLAN.md` opens with what is and is not built (`docs/COACH_PLAN.md` has the history); `docs/COACH_UPGRADE_PLAN.md` is the order of work from December 2026 (six phases, the desk first). Every coach feature has a client side: what a coach sets travels in `coach_assign` and shows in the client's Coach space, opened from the coach's name in the header. Forms belong to the coach who made them; Ember's are only starters. A coach only ever sees what a client's app sends: the copy (`sharedCopy`), the weekly summaries (`weekSummary`) and the answers to forms. Do not add any path by which a coach reads a client's rows. Anything worked out for a coach from a client's figures (the engagement score, the stall estimate) leaves out what is not shared, and an estimate is marked Estimate and never applied by itself. The prototype's sample coach catalogue and reviews (`community`) and the gym view are behind `FEATURES` in `web/src/app/features.js`, off by default. With a flag off, the entry points are hidden, the actions do nothing and the shared documents are neither read nor written. `web/src/app/08z-features.js` lists the gated actions.

The prototype runs without Claude: with no `window.claude` it stores everything in `localStorage` and hides the AI features. That makes it a usable reference at every stage.

## The platform seams

Everything the prototype got from the Claude page runtime comes through `window.claude.use(name)`. These seven are the whole porting surface:

| Prototype | Used for | Replace with |
|---|---|---|
| `db` + `user` | per-user documents, shared coach and gym data, who is signed in | Supabase Auth and Postgres with row-level security |
| `sample` | every Claude call, text and photo (referenced in about 40 places) | a server function that calls the Anthropic API; key never in the client |
| `dictation` | speech to text for logging and the assistant | Web Speech API on the web, a native speech plugin under Capacitor |
| `tts` | spoken assistant replies | `speechSynthesis` (already the fallback) or a native plugin |
| `assets` | progress photo upload | Supabase Storage, private bucket, signed URLs |
| `mcp` (athletedata) | wearable sync | direct WHOOP and Garmin integrations, Apple Health on device |

Storage already goes through one object, `Store` in `prototype/src/01-core.js`. Claude calls already go through `AI.sample` in `prototype/src/02-foods.js`. Swap those two and most of the app follows.

## Do not

- put an API key, service-role key or any secret in client code or in git
- ship an open Claude proxy to the public: see Phase 2 in the build plan
- remove the Estimate, Recalled, Label and Sample markers
- change food matching (`brandFind`, `matchItem`, `matchAll`) without running `b1.py`, `t22` and `t17`
- add analytics or third-party trackers without asking the owner
- store health data outside the EU region without asking the owner

## Decisions that are the owner's, not yours

Ask before settling any of these: pricing and free AI limits, sign-in methods, the privacy policy and consent wording, which wearables come first, app name and store listing, anything that costs money each month.
