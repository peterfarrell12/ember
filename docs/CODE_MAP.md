# Code map of the prototype

Everything in `prototype/` is the app as last published inside Claude on 18 November 2026.

## The web app (`web/`)

`web/` is the product. It began as a copy of `prototype/src` and is built with Vite. `prototype/` stays as a frozen reference; the rest of this document describes the code in both.

- `web/index.html` is the prototype's `shell.html`. `web/src/style.css` and `web/src/fonts.css` are the styles and the two self-hosted typefaces.
- `web/src/app/` holds the app code in two forms:
  - **Real ES modules**: `util.js` (helpers with no dependencies), `features.js` (the coach and gym switches) and `traindata.js` (exercise library, templates, rehab protocols). They import only from each other.
  - **The numbered files**, which still share one scope exactly as in the prototype. `web/build/app-source.js` joins them in name order inside one function and gives them the modules' exports as imports.
- A numbered file becomes a module by moving its code to a named file, adding `export`, and adding the file to `MODULES` in `web/build/app-source.js`. `node web/build/deps.js` shows what each numbered file uses from the others. Most still use names from ten or more files, in both directions, and seven shared variables (`P`, `TR`, `SV`, `CO`, `lastPub`, `lastLog`, `celeOpen`) are reassigned from other files, which imports do not allow. Untangling that means deciding where shared state lives; it is a design step, not a mechanical one, and has not been done.
- **Accounts and storage.** `Store` (in `01-core.js`) keeps the write queue and hands reads and writes to a backend: this device (`localBackend`), the signed-in person's rows in Supabase (`backend-supabase.js`), or the Claude page store the prototype used, which only the browser tests and the switched-off coach and gym code still reach. `auth.js` signs people in with an email and a password or an emailed link, and sets or resets a password; `config.js` holds the project URL and publishable key; `08y-account.js` has the sign-in sheet, sign-out and the offer to move a device's diary into a new account.
- **Database.** `supabase/migrations/` is the schema. `supabase/tests/policy.test.mjs` proves a second account gets nothing, and `supabase/tests/account.e2e.mjs` drives sign-in and sync in a real browser. Both run against a local Supabase (`cd supabase && npm ci && npm run start`), never the hosted project.
- **Claude and product lookups.** `ai-server.js` and `product-server.js` are the app's side of two of the three server functions in `supabase/functions/` (`ai`: named Claude tasks with a daily spending ceiling; `product`: barcode lookup against saved products, then Open Food Facts). `dictation.js` wraps the browser's speech recognition and `scanner.js` the live barcode camera.
- **Offline and install.** `build/service-worker.js` writes `sw.js`, which keeps the app and the food lists on the device. Signed in, `Store` also keeps a copy of what it last read (`ember:kept:<user>:…`) and a queue of unsent writes (`ember:outbox:<user>`). `public/` holds the manifest and icons; `build/make-icons.mjs` regenerates the icons.
- **Error reports.** `errors.js` sends unexpected errors to the project's own `client_errors` table after removing quoted text and numbers; nothing goes to an outside service.
- **Added after the port (November 2026).** Each is the owner's request, free for everyone, and has its own tests.
  - `05e-extras.js`: take a break (holds the streak), fasting timer, last week in review, CSV export, sharing cards, reminders screen, the week's meal plan and the daily note (two Claude tasks, `meal_plan` and `daily_note`).
  - Logging helpers added in December 2026: `aroundNow` and `whenWords` in `02-foods.js` (what was had around this time of day on earlier days, shown first in the Add sheet's Recent list and on Today's rail with when it was had; the last four log times are kept on each `P.rec` item as `ts`); `lastMulti`, `A.mealFromLast` and the assistant's `save_meal` action (several foods logged together can be kept as a saved meal, offered straight after the log and by saying "create a meal out of this"); and an optional `time` on the assistant's food, caffeine and exercise actions (`asAt` in `08g-assistant.js`).
  - `05f-import.js` with `importer.js`: a food diary exported from another calorie app, read by its column headings from a CSV or a zip. Imported entries carry source `IM` (shown as Imported), are never treated as verified, and an imported day earns nothing: `hasDay` in `01-core.js` leaves a day whose history line has `im` out of the streak.
  - `04c-recipelink.js` with `recipe-server.js` and the `recipe` server function: read a recipe's name, servings and ingredients from a web page; the ingredients then go through the usual describe-and-check step. The function fetches public https addresses only and each read counts against the daily allowance (`supabase/functions/recipe/handler.js`).
  - Apple Health (iPhone app): `health.js` reads steps, active energy, sleep, weight, heart rate and workouts through `@capgo/capacitor-health` and saves calories, water and weigh-ins; `05g-health.js` is the card under You, the offer on Today, the sync on opening the app and the save-once rule. What comes in is merged by the same code as a device sync or a file import (`applyDeviceDays`, `addWeights`, `addWorkouts` in `05-plus.js`). Tests: `web/test/health.test.mjs` and `npm run test:health` (a browser test against a stand-in phone, `EMBER_HEALTH_STUB`). In the first run the same connection is offered once, after the first log (`obHealth` in `08x-onboard.js`; the answer is kept as `hk` on the onboarding record), and then the card on Today is not shown as well.
  - WHOOP: `supabase/functions/whoop/handler.js` (the sign-in hand-off with a one-use eight-character state, keeping and refreshing tokens, and turning WHOOP's cycles, recoveries, sleeps and workouts into days), `whoop.js` (the app's calls) and `05h-whoop.js` (the card, the return from WHOOP, the sync on opening, removal on disconnect). Tests: `supabase/tests/whoop-handler.test.mjs` against a stand-in WHOOP, a policy check that the token tables are sealed, and a step in `supabase/tests/account.e2e.mjs`. Workouts and the Body card: `addWorkouts`, `xRow` and `A.xOpen` in `05-plus.js` (merging one session from several sources, the row and the detail sheet with heart-rate zones), `bodyCard` and `bodyToday` in `08i-user.js` (the rings on Today, and the night in stages, the morning's readings and the day's heart in the Body sheet). The day's extra device figures live on `P.hist` under `da dx ox tc sq sp se rr ss` (`HIST_DEVICE` in `01-core.js`).
  - Strava: `supabase/functions/strava/handler.js` (the sign-in hand-off, keeping and refreshing tokens, the last thirty days of activities, and Strava's notice that someone has withdrawn access, which arrives at an address ending in a key worked out from the client secret), `strava.js` (the rules: the copy kept, its seven-day life, what a day shows) and `05i-strava.js` (the card, the block on the day, the sync on opening, removal on disconnect). Strava's API Policy (June 2026) allows a person's activities to be shown to that person only and kept no longer than seven days, so they are **never** written to the diary, the profile or the server: they live in `localStorage` under `ember:strava:<account>` and are laid beside the day when it is drawn. Do not add them to `d.x`, `P.hist` or anything a coach, a squad, the export or Ember AI is fed from, and do not count them in the budget. Tests: `supabase/tests/strava-handler.test.mjs`, `web/test/strava.test.mjs`, a policy check that the token tables are sealed, and a step in `supabase/tests/account.e2e.mjs`.
  - Garmin: no direct connection (Garmin's developer programme was not taking new applications in December 2026). `garminCard` in `05i-strava.js` says how Garmin data gets in today: through Apple Health on an iPhone, or as Garmin Connect's CSV export through the file import (`readCsv` in `05-plus.js`, covered by `t5`). Runna has no public interface; its runs arrive by the same two routes or through Strava.
  - Payments (Stripe): `supabase/functions/pay/handler.js` (a coach's connected Stripe account, payment requests, the hand-over to Stripe's payment page as a direct charge on the coach's account, Stripe's signed notices, stopping, and Ember's own subscriptions), `db.js` (its tables, shared with the browser test) and `index.ts` (the entry point and its secrets). `pay.js` is the app's words and sums (`money`, `termsWords`, `offerProblem`, `income`) and its reads of the `pay_` tables; `08o-pay.js` is the screens: Library, Payments for a coach; the Payment card on a client's Plan; the client's Coach space and You, Payments. `web/pay.html` with `src/pay-page.js` is the public page a payment link opens. Tables and rules: `supabase/migrations/20261202100000_payments.sql`. Tests: `supabase/tests/pay-handler.test.mjs` (a stand-in Stripe), `web/test/pay.test.mjs`, a policy check that nobody can mark themselves paid, and `supabase/tests/pay.e2e.mjs` (`npm run test:pay`), which runs the real handler against the local database with the test playing Stripe. Nothing has run against real Stripe yet.
  - Coaching between two real accounts: `08l-coaching.js` (links, invitations, what is shared, offers, the coach's page), `08m-forms.js` (each coach's own forms; setting them for a client; the client filling them in; the coach reading and replying), `08n-coachkit.js` (weekly summaries, messages, measurements, engagement, the check-ins inbox, phases, habits, supplements, steps, the vault, recipes and the menu of the week, and the client's Coach space), with `coaching.js` for the calls and the pure functions (`sharedCopy`, `weekSummary`, `engagement`, `stall`). `docs/COACH_BUILD_PLAN.md` opens with what is built. The two-browser test is `supabase/tests/coach.e2e.mjs`; run it with `SHOTS=<folder>` to save pictures of each screen at phone and desk widths, light and dark. The coach's frame on a computer is `08p-codesk.js` (`coDesk`, `coSidebar`, `coDashboard`, `coClientsDesk`, and the `body.cow` rules in `style.css`); `renderChrome` and `viewCoach` in `08-coach.js` choose between it and the phone layout.
  - Your own insights (the everyday user, December 2026): `08w-mine.js`. What a coach is shown about a client, turned on a person's own diary: `meClient()` is the person as a client of kind `me`, and the coach's cards (`cvWeekTiles`, `cvWeeks`, `cvPatterns`, `cvGrid`, `cvTrainReview`, `cvRecovery`) are drawn from it under Progress, Insights (`viewInsights`), worded for the person where `D.me` is true. The estimate of what holds their weight level is the figure the Weight view and the weekly review already show (`measuredTdee` in `05-plus.js`), so a person sees one number, marked Estimate, and it never changes a target by itself. Also here: goals of their own (`P.goals`), habits of their own on Today that can tick themselves (`P.habits`, ids start with `m` so they are never counted in what a coach sees), the daily pulse switched on by the person (`P.pulseSelf`; `pulseOn` in `08s-review.js` accepts either), calories for training days (`P.t.kT`), a report over 4, 8 or 12 finished weeks with a sharing card, and one line on Today (`insightStrip`). All of it is worked out on the device and nothing is sent to Ember AI. It shows for accounts (`mineOn`), so the device-only baselines keep the prototype's screens. On a computer the everyday app has a side bar, columns and a search (`meDesk`, `meSidebar`, `ckFindMe`, `body.mew` in the stylesheet): the same cards at the width they were drawn for, never inside the phone app. Sets a week by muscle group (`cvMuscles` in `08t-depth.js`) reads the count each session already keeps (`mg`) and shows for coach and person alike. Test: `web/test/browser/mine.e2e.mjs` (`npm run test:mine`).
  - Booking a call (December 2026): `coach_slots` (`supabase/migrations/20261204100000_coach_slots.sql`) holds the times a coach puts up; only the coach reads the table. A client's app asks `coach_slots_for(link)` for the open times of their own coach and the ones they hold, books with `coach_slot_book` (one statement, so a time is taken once; four to come at most) and gives one back with `coach_slot_free`. In the app: `A.coSlots` and `coSlotsHtml` (the coach's list, once or weekly), `cgSlotsBlock` in the client's Coach space, `A.slotBook` (adds the call to the client's own calendar as `sl<id>` and says so in the conversation), and booked calls in `coAgenda` and on the client's Calendar section (`slotsOfClient`). All at the end of `08v-business.js`. Times are stored as instants and shown in each person's own time zone.
  - Two small things in the programme and the vault (December 2026): an exercise can carry `pct`, a load as a share of the client's best, which `coachCues(t, ex)` in `07-train.js` turns into a weight in the client's workout from their own `TR.lifts[ex].pr` (an estimated one-rep best, and said to be); and a course whose folder name ends ", one a day" or ", one a week" (`COURSE_PACE`, `coursePace`, `courseName` in `08t-depth.js`) opens each lesson that long after the one before was marked done.
  - The fortnight (`cdHeat` in `08p-codesk.js`, `A.coHeat` on a phone): every client's last 14 days from what is already loaded, with "Not shared" and "By hand" said in words.
  - The business side (upgrade plan, phase 5): `08v-business.js`. Leads are the coach's own list (`CO.leads`), with a day to get back to each that puts it in the queue (`leadsDue`). An agreement is the coach's own text sent as `agree`; the client signs by typing a full name (`A.agreeSign`), which is stored as a form answer of kind `agree` and needs no reply (`ckWaits`). A health screening is a form of kind `screen`, asked once like the consultation (`FORM_ONCE`); the starter's questions are Ember's own plain ones and the review says how many were answered yes, in general-guidance wording. A pack of sessions (`pack`) counts down for coach and client. Income by month reads twelve months of receipts and saves a spreadsheet; `A.coExport` saves the client list and the coach's programmes, forms, saved replies and rules. Nothing here offers a price or a way to pay.
  - Ember AI for the coach, and automations (upgrade plan, phase 4): `08u-assist.js`, with three tasks in `supabase/functions/_shared/ai-tasks.js`. `coach_brief` (the day in a few lines) and `client_brief` (before a call) are told only figures Ember itself recorded, the coach's notes and check-in answers: `aiClientLine` and `aiWeek` leave out steps, sleep and recovery, which may be a watch's. `coach_find` is given the coach's question and nothing else and answers with a filter; `findFilter` checks it and `findMatch` (both in `coaching.js`) applies it to `findRows`, so no client data is sent to answer a question. `coTone` adds the coach's own description of how they write to the two draft prompts. Automations are `CO.rules`: `ruleHit` says whether a rule applies to a client and for which occasion, `rulesPending` is what is ready, the queue shows it to send, change or skip, and `rulesRun` sends for rules with "Ask me first" off; the words are the coach's and nothing is added.
  - Coaching depth (upgrade plan, phase 3): `08t-depth.js`. For the coach, from the shared copy and weekly summaries only: what holds a client's weight level (`maintenance` in `coaching.js`, marked Estimate), low intake or fast loss (`intakeFlags`, general-guidance wording, also in the queue), patterns in the diary (`cvPatterns`), eight weeks of training with the lifts ready to go up (`cvTrainReview`, `cvReady`: a suggestion, never applied), recovery over four weeks (`cvRecovery`), every client's phase (`coPhasesCard`) and a progress report of the client's own figures with the coach's words (`A.coReport`, sent as `report`, shown by `reportCard`). A meal plan line can be picked from the food list (`A.cmFood`, the Add sheet's own search) and the client gets a shopping list. A habit whose wording matches `HABIT_AUTO` ticks itself from the diary (`habitDone`). A coach can set calories for training days (`kT` on the targets; `dayKcal` in `01-core.js` uses it on a day with a session planned or trained). A library programme remembers which clients it was sent to (`progId`) so a change can be sent on (`progChanged`).
  - Check-ins in review and the conversation around them (upgrade plan, phase 2): `08s-review.js`. A check-in opens through `rvOpen` on one screen: the answers (`rvAnswers`, with a score's history drawn as a line), the client's week from the shared copy in the order a coach reviews it (`rvWeek`), and the reply, which can carry a recording link and new targets as an offer; the ones waiting are a queue (`rvQueue`) and the next opens after a reply. A message can name what it is about (`ref` on `coach_messages`, cut by `msgRef`): the coach comments on a meal, a session or a day (`A.cmtOn`) and the client finds it under that thing (`cmtNotes`) and in the conversation. Saved replies are the coach's own (`CO.snips`). A message written for later waits in `coach_outbox`, which only its coach can read, and is delivered by `coach_outbox_flush()` when either person's app next looks for messages; `coach_reads` holds when each last read the conversation ("Seen"). A form can ask a question only when an earlier one was answered a certain way (`q.if`, `qIfAt`) and can ask for progress photos (`photo`: each goes through the usual photo sheet and is shared only by its own button). The daily pulse (`pulseCard`, `cgPulseCard`) is three taps kept on the day (`pu`) and on the history line (`pm`, `pe`, `ph`), sent with Recovery.
  - The coach's desk (upgrade plan, phase 1): `08q-clientpage.js` is a client's page and its sections (Overview with the week at a glance, goals, week against week and a timeline; Nutrition with the food diary as the client shares it, each entry keeping its source badge, and eight weeks against target; Training; Calendar; Check-ins; Progress; Habits; Files; Notes with the coach's record of what they changed and why; Billing). `cvData` gives one shape for every kind of client and never reads more than the shared copy. `08r-desk.js` holds the queue (`coQueue`, drawn by `coQueueCard` on the dashboard and at the top of Clients on a phone), wins, tags and archiving, things done to several clients at once, asking a client to share more (`ask` in `coach_assign`, answered by the client in `cgAskCard`), the inbox page (`coMessagesDesk`, the conversation drawn by `chatInner`), and the command bar and keys. `08p-codesk.js` has the table's columns (`CD_COLS`), saved views and the board. What a coach keeps about a client (tags, goals, a pinned note, the change record, archived) lives in the coach's own `cl` documents and is never sent to the client.
  - `08j-squads.js` with `squads.js`: invite-only weekly boards. `08k-roadmap.js` with `roadmap.js`: voting on what to build next and a suggestion box. Both need a signed-in account; their rules are in `supabase/migrations/` and proved in `supabase/tests/policy.test.mjs`.
  - `reminders.js` (local notifications) and `native-dictation.js` (the phone's own speech recogniser) only do anything inside the phone app. Neither has been run on a phone yet.
  - Signed out, the only screen is the sign-in screen (`signInGate` in `08y-account.js`). A first visit is asked "How will you use Ember?" before any form: For myself, With my coach, I am a coach (`A.gateRole`; the last two set `ember:askcoach` and `ember:ascoach`, which the first run in `08x-onboard.js` acts on), or I already have an account. A coach's invite link, the coach link or a squad link skips the question. Above it a full-width panel rotates through headlines, each with a small moving picture labelled Example (`GATE_SCENES`, `GD`, `gateShow`): one set for people on their own, one for someone with a coach, one for coaches. The pictures stand still for anyone who has asked for less motion. On a wide screen the panel takes the left half. Someone who has used the device before gets "Welcome back" and, on a phone, no picture. The health-information and age screens share `.gate-wrap` and `.gate-card`; the sign-in screen's own rules are under `.gate-wrap.si`.
  - The first run (`08x-onboard.js`, rules in `onboarding.js`, requirements in the onboarding PRD, phase 1a): sign-in has no consent tick; health information has its own screen with a date of birth (18 and over, `consentGate`, called from `boot`); the targets sheet takes the age from it, leads with the goal, labels the result Estimate and holds the calorie and weight floors; saving opens the Add sheet as "What have you eaten today?"; the first food brings "Day 1", then a reminder time in the phone app. Ember AI asks the first time it is used (`withAiConsent` around `AI.sample`) and can be switched off under You, Your data, beside an unticked choice about emails. Train with no programme starts with three questions (`A.trainSetup`). The consent is the `meta/consent` document (`health`, `ai`, `mkt`; a record with no flags is the old single tick and counts as health and AI); the furthest step reached is `meta/onboarding`. A coach's client who arrives by an invitation chooses what the coach may see before the set-up (`obStart`, `A.cgJoin` with `first`), and on day one Today points at the Coach space. A coach arriving by the link for coaches (`#coach-start`) skips their own targets (`P.tgSkip`, offered later on Today) and lands in the coach view, where the first visit offers one set-up sheet (`A.coachSetup`: their name and what each new client is sent). The browser tests' device-only mode keeps the older first run; `localStorage` key `ember:guided` asks for the new one there (`web/test/browser/onboarding.e2e.mjs`, `npm run test:onboarding`).
- `web/src/types.d.ts` describes the main data shapes. `01-core.js` and `04-flows.js` are type-checked (`// @ts-check`).
- The food lists are served from `prototype/app/` by `web/build/food-data.js`; there is one copy in the repo.
- fflate and ZXing are npm dependencies, loaded on demand. Nothing is fetched from another site at runtime.

## How it is built

`scripts/build.py` joins `src/shell.html`, `src/style.css` and every `src/0*.js` file, in name order, into one page: `app/index.html`. All the JavaScript sits inside a single function, so **every file shares one scope** and a file can only use what an earlier file declared at load time. The three food data files sit beside the page and are fetched on demand.

The code is dense: long lines, short names, no modules, no types. It works and it is tested, but Phase 0 of the build plan formats it and gives it module boundaries before anything else is added.

## Files

| File | Size | What it holds |
|---|---|---|
| `shell.html` | 10 KB | page skeleton, header chips, tab bar, icon sprite, hidden file inputs |
| `style.css` | 58 KB | all styling; colour and type tokens as CSS variables; light and dark |
| `01-core.js` | 18 KB | helpers, `LS` (localStorage), `Store` (cloud or local persistence, write queue), default profile `P`, day shape, targets maths |
| `02-foods.js` | 34 KB | food database loading and search, branded matching (`brandFind`, `matchItem`, `matchAll`), `AI` wrapper, photo and text parsing prompts, label reading, recents (`remember`, `lastUse`) |
| `03-ui.js` | 15 KB | `render()`, sheets (`openSheet`, `closeSheet`), toasts, menus, celebrations, icons |
| `03b-home.js` | 16 KB | Today screen: calorie gauge, next-up card, one-tap usuals, meals, trackers, quests |
| `04-flows.js` | 63 KB | actions and inputs (`A`, `I`, `SEG`), amounts and units, food sheet, entry editor, describe-by-voice, review sheet, recipes, custom foods, targets, boot |
| `04b-add.js` | 12 KB | the Add sheet: search, tabs, quick add, footer |
| `05-plus.js` | 68 KB | exercise logging, weight and progress, imports, wearable sync, barcode, photo logging, "what can I eat" chef ideas, AI coach |
| `05c-caffeine.js` | 20 KB | drinks, milks, caffeine tracking linked to diary entries |
| `06-traindata.js` | 29 KB | exercise library, program templates, rehab protocols |
| `07-train.js` | 48 KB | programs, live workout, sets and rest timer, personal records, rehab sessions, readiness check-in |
| `07b-trainplus.js` | 11 KB | warm-up and interval timers, extras |
| `07c-trainview.js` | 12 KB | Train tab layout, week strip, hero states |
| `07d-calendar.js` | 24 KB | plan and month calendar, training days, moving and skipping sessions, events |
| `08-coach.js` | 29 KB | header and navigation for athlete, coach and gym views; coach home; publishing a client's status |
| `08b-community.js` | 16 KB | squad and reviews |
| `08c-demo.js` | 15 KB | sample coach catalogue, labelled as sample |
| `08d-clients.js` | 24 KB | coach's client workspace |
| `08e-chat.js` | 10 KB | coach and client messaging |
| `08f-photos.js` | 13 KB | progress photos, compare slider, sharing with a coach |
| `08g-assistant.js` | 24 KB | voice assistant: conversation, confirmations, the actions it can take |
| `08h-gym.js` | 39 KB | gym prototype: sample gym, classes, bookings, register, members |
| `08i-user.js` | 15 KB | body card (recovery, strain, sleep), sample-data preview, rest-day guidance, You page |
| `09-boot.js` | 0.1 KB | calls `boot()` |

## Patterns to know

- **Events:** one delegated listener. `data-act="name"` calls `A.name(dataset)`. `data-on="name"` calls `I.name(element)` on input. Segmented controls come from `segHtml(name, options, value)` and call `SEG.name(value)`.
- **Sheets:** bottom sheets stack. `openSheet(html)`, `closeSheet(n)`, `closeAll()`, `sh(title)` for the header.
- **Rendering:** `render()` rebuilds the current tab from state as an HTML string. No virtual DOM. Sheets update the parts they own.
- **State:** `P` is the profile. `S` holds the session: `S.date`, `S.days[date]`, `S.foods`, `S.recipes`, `S.progs`. `TR` is training data. `G` is the gym. Each sheet keeps a small module-level object while open (`FD` food sheet, `REV` review, `ADD` add sheet, `CAL` calendar, and so on).
- **Saving:** `commitDay(day)` and `saveProfile()` call `Store.put(kind, id, data)`. Writes are queued per document, last write wins.
- **Sample preview:** `A.preview` swaps `P`, `S.days` and `TR` for clones filled with sample data and sets `DEMO`; while `DEMO` is set `Store.put` and `Store.del` do nothing.

## Food data

Three JSON files, each one array of rows:

- `foods-generic.json`: about 13,000 USDA foods. Row: `[name, kcal, protein, carbs, fat, fibre, sugars, saturates, sodium_mg, portions, source]`, all per 100 g. `portions` is `[[label, grams], ...]`. Some portion labels are US-centric or wrong; `unitsFor` in `04-flows.js` filters them.
- `web/data/foods-uk.json` (web app only): about 2,650 foods from the UK government's food tables, McCance and Widdowson's Composition of Foods Integrated Dataset 2021. Same row shape with source `M` and the dataset's food code as a twelfth field. A thirteenth field holds thirteen vitamins and minerals per 100 g (potassium to vitamin C, in the order of `MICROS` in `02-foods.js`), null where the dataset gives none; a logged entry carries them scaled as `mi`. Made by `web/scripts/build-uk-foods.py` from the published spreadsheet, which is not kept in git. The dataset has no portion sizes, so that script adds everyday ones by name (a rasher, a slice, a bowl, a pint comes from the app's drink sizes). The app loads it with the generic list and treats the two as one list, UK rows ranked first; a UK food's id is `u` plus its code. `STAPLE_UK` in `02-foods.js` points everyday words (rashers, chips, a pint of stout) at UK rows. Licence: Open Government Licence v3.0; the attribution line is on the Data and sources sheet and must stay.
- `foods-brands.json` (about 42,000) and `foods-brands-more.json` (about 72,000): labelled products from Open Food Facts, weighted to Ireland and the UK. Row: `[name, brand, kcal, protein, carbs, fat, fibre, sugars, saturates, salt_g, serving_g, pack_g, barcode, popularity]`. Negative means unknown. Drinks are per 100 ml.

The scripts that made these are in `prototype/data-pipeline/` for reference. They have hard-coded paths and the raw downloads are not in the repo.

**Matching a described or photographed product** (`02-foods.js`): Claude names the brand and the product words. `brandFind` takes every row for that brand, weights each product word by how rare it is within the brand, penalises candidates carrying variant words the description lacks (zero, light, diet), and returns a sure match, a shortlist, or nothing. `matchAll` sends shortlists to Claude in one quick call. With no match, Claude's own figures are used and labelled Estimate or Recalled. `test/b1.py` prints the outcome for 38 real products.

**Amounts** (`04-flows.js`): `unitsFor(food)` builds the unit list: g or ml, the food's portions, drink sizes, spoonfuls, weighed-raw conversions, and convert-from units. An amount is serving size × unit × number of servings. Entries store `q`, `us`, `sv` and the display label `u`.

## Claude calls

**In `web/` (Phase 2):** every call names a task and passes its values, `AI.sample(['parse_text', { text }], options)`. The prompts live in one file, `supabase/functions/_shared/ai-tasks.js`, moved from the prototype unchanged; the server function builds the prompt from the task name, so the app cannot send a prompt of its own. The browser tests record every prompt sent (`prototype/test/out/<test>.prompts`), which is how the move was checked to be word-for-word.

| Task | Model | Photos | Reply | Behind flag |
|---|---|---|---|---|
| `read_barcode` | small | 1 | text |  |
| `coach_ask` | mid |  | text, streamed |  |
| `parse_text` | mid |  | JSON |  |
| `parse_photo` | mid | 4 | JSON |  |
| `read_label` | mid | 1 | JSON |  |
| `pick_product` | small |  | JSON |  |
| `wearable_convert` | mid |  | JSON |  |
| `coach_review` | mid |  | JSON |  |
| `chef_ideas` | mid |  | text, streamed |  |
| `menu_ideas` | mid | 4 | text, streamed |  |
| `chef_method` | mid |  | text, streamed |  |
| `fix_items` | mid |  | JSON |  |
| `build_program` | mid |  | JSON |  |
| `read_rehab_plan` | mid | 4 | JSON |  |
| `coach_draft` | mid |  | JSON | coach |
| `chat_draft` | mid |  | JSON | coach |
| `assistant_turn` | mid |  | JSON |  |

The rest of this section describes the prototype.


All go through `AI.sample(prompt, opts)` (text back) or `AI.sample.json(prompt, opts)` (parsed JSON back). Options used: `images` (photos as blobs), `onText` (streaming), `modelTier` (`quick` or `default`), `cache`. References by file (calls and availability checks): `02-foods.js` 9, `04-flows.js` 5, `05-plus.js` 14, `07-train.js` 5, `08-coach.js` 2, `08e-chat.js` 2, `08g-assistant.js` 3. Prompts are built in the client today.

Errors arrive as `{code, message}`; `AI_MSG` in `02-foods.js` maps codes to wording.

## Tests

`prototype/test/` holds Python Playwright scripts. Each opens the built page against `python3 -m http.server 8765`, with three injected scripts:

- `mock.js` fakes `window.claude`: a `db` backed by `localStorage` key `mockdb`, a `user`, and a scripted `sample` whose answers depend on words in the prompt
- `seed.js` and `seed3.js` create a month of history, recents and yesterday's diary
- `ff/` and `zx/` hold local copies of the two libraries the app loads from unpkg at runtime (fflate for Apple Health exports, ZXing for barcodes on browsers without a built-in detector), so tests run offline. Bundle both properly in Phase 0

The tests print what they see. `run-tests.sh` compares each test's printed output with a stored baseline in `test/golden/<name>.txt`, so a run passes only when it finishes with no traceback and prints exactly what it printed before. When a change is meant to alter what a test prints, run `prototype/run-tests.sh --update <name>`, read the diff of the baseline file, and commit it with the change.

To make the output repeatable, `test/harness.py` gives every browser context a fixed start time (Thursday 19 November 2026, 09:42; time then runs at normal speed) and a seeded `Math.random`. `test/normalise.py` masks the few values that still vary: timings, the clock-derived tail of ids, seconds in saved timestamps, and the sample gym's attendance figures.

| Test | Covers |
|---|---|
| `t1`, `t2` | logging by search, voice text, photo; recipes; barcode; custom food from a label; editing an entry |
| `t4` | barcode decoding from an image |
| `t5` | weight, progress, wearable setup and sync against a fake connector |
| `t6` | live workout, rest timer, hold, resume and draft restore, progression tip, AI and custom programs, rehab, routines, tasks. Moves the clock on a day twice, because the Train tab has no link to the program once today's session is done |
| `t8`, `t9` | coach view, clients, squad, catalogue, reviews |
| `t7` | older coach walkthrough; stops at a step written for an older layout. **Stale** |
| `t10`, `t13` | caffeine and drinks, linked calories |
| `t11` | Today usuals and undo (needs a morning clock, which the fixed test time provides) |
| `t14`, `t26` | calendar, training days, rest-day view on Train |
| `t15` | messaging and progress photos |
| `t16` | voice assistant |
| `t17`, `t22` | photo logging, label reading, branded matching |
| `t18` | gym view |
| `t19`, `t20`, `t21` | targets with revert, chef ideas, calorie fit |
| `t23`, `t25` | top bar, You page, sample preview, body card, light and dark |
| `t24`, `t27` | units, serving size and number of servings, entry editor |
| `b1` | prints branded matching results for 38 products |

`t3`, `t6b` and `t12` are older layout checks kept for reference.

The core set that `run-tests.sh` runs by default is every test in the table except `t7`, 25 in all. `t7` is still stale and belongs to the coach phase. `t1` reports two blocked font requests, which is the test blocking Google Fonts on purpose.

## Known gaps in the prototype

- Only ever tested in simulated Chrome with a scripted Claude. Real Claude answers, real photo uploads, real wearable sync and spoken replies on a phone are untested.
- `P` (the profile) also carries history summaries, weights and recents, so it grows without limit.
- Coach and gym features rely on shared documents that only work between members of one Claude organisation. They need a real multi-user backend.
- No reminders, no payments, no offline handling beyond the write queue.
- No live internet lookup for products missing from the lists.
