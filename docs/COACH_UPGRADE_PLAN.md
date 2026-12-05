# Coach upgrade plan

Written 1 December 2026 at the owner's request: take the coach side from a first version of everything to the best coaching platform there is. This file is the working copy for build sessions. The full plan, with the audit, the read of competing platforms and the sources, is the document "Ember for coaches: the upgrade plan" (https://claude.ai/artifact/7XbCzDf4m7pzokbQLpuWfC). Where the two differ, the document is the one the owner and Cillian have read and marked.

The Library itself was rethought as one page of shelves on 5 December 2026 ("Plan: one Library, one list": https://claude.ai/artifact/2mqVfucshxNXpVTipKGzMF): one side bar entry, a flat list of shelves, Everything, one search, one New menu, one row, one Assign, and the client's matching list. `CLAUDE.md` has the rules. Not built from that plan: packages keep their gallery of covers and recipes their own table rather than the shared row; choosing several items at once to assign together.

The five tools a coach sets up once for all their clients (Forms, Vault, Recipes and menu, Message everyone, Automations) have a plan of their own, written 2 December 2026 at the owner's request. Round 1 (the Library, sending, the vault and broadcasts) is built; rounds 2 to 5 are not: "Ember for coaches: the five shared tools" (https://claude.ai/artifact/TU1vd5ZytKBUtZ4TURQ3UT). In short: one Library in the workspace with a page each, one "Send to" (a client, a tag, everyone, every new client), a record of who opened and answered, then depth for each, in five rounds; the library is to be kept once on the server rather than copied into each client's `coach_assign`, which is capped in size. Read that document before touching any of the five.

`docs/COACH_BUILD_PLAN.md` says what is built today. What it lists as not built is absorbed into the phases below.

## Where it stands

| Phase | State | Not built yet |
|---|---|---|
| 1 The desk | Built, 1 December 2026 | The fortnight ahead across every client is on the dashboard (calls, check-ins due, phases ending, leads), and the Clients screen has a third view, Fortnight: a row a client, a square a day for the last 14, food against target where it is shared and a dot for a session. Not built: a calendar feed for the coach's own calendar (with booking, phase 5); a notifications bell (with push, phase 2); undo beyond archiving; dragging on the calendar (with the programme calendar, phase 3) |
| 2 Check-ins in three minutes | Built, 1 December 2026 | Messages were rebuilt on 2 December to behave like a phone's (a page of its own, runs, Sent and Seen, reactions, a reply to one message, typing, new messages within about two seconds), with a chat button above the microphone for a client and a Messages tab for a coach on a phone. In a browser the unread count shows in the tab's title and a notification can be switched on for that computer. Not built: push notifications (need Apple and Google keys and a new phone build) and a notifications bell; photos and voice notes in a message (storage); the outline of last time's photo when taking a new one; comments on a weigh-in or a photo; file answers (with uploads, phase 6); a daily email (needs the email sender) |
| 3 Coaching depth | Part, 1 December 2026 | Built: calories for training days; a maintenance estimate; flags for low intake and fast loss; diary patterns; a meal plan line picked from the food list with the day's total, and a shopping list for the client; the training review with lifts ready to go up; sending a changed programme to the clients on it; habits that tick themselves; recovery trends; the progress report; every client's phase on the dashboard; courses (a vault folder named "Course: ..." is lessons done in order, and the coach sees how far along); pausing a programme and starting it again where it was left; suggesting the days of the week to train on, as an offer; a coach being told when a client weighs in; sets a week by muscle group in the training review; a load set as a share of the client's best, worked out in their workout from their own estimated one-rep best; lessons released a day or a week apart (a course whose name ends ", one a day" or ", one a week"). Sessions in the client's own calendar were already there (the calendar's export), and so was the note in the workout that says when a lift is ready to go up. Not built: a weekly calorie budget and ranges (left out on purpose until the safeguarding read: it invites eating very little to make up for a day over); the mode without numbers (needs the safeguarding read first); the programme calendar (reusable blocks, tempo, effort, what an exercise can be swapped for and a superset with the next are built: the coach sets them on an exercise and the client sees them in the workout), the lighter session on a low-recovery day. Comparing two photos side by side was already there |
| 4 Ember AI and automations | Part, 1 December 2026 | Built: a morning brief, a brief on one client, asking a question about the whole list (only the question goes to Ember AI; the app applies the filter that comes back), the coach's own description of how they write followed by drafts, dictating a note or a reply, and automations, rebuilt 2 December 2026 (call feature 7): rules run on the server every fifteen minutes whether or not the coach has Ember open, once per occasion, on eleven kinds of occasion, and can send a message, remind about the check-in, ask for photos, set a form, add a habit or send a library item; ready-made sets, a preview of who a rule applies to today, pause, leaving a client out, and a log. The owner's decision: a rule in the coach's own words may go by itself when the coach turns "Ask me first" off, and anything Ember AI writes always waits for the coach. Ember AI drafts are written in the coach's app with the coach's own allowance (five each time it opens). The client can mute automatic messages and set quiet hours, and sees them marked Scheduled. Sample and hand-added clients are worked out on the device with the same rules and send nothing. Also built 2 December 2026: Ember AI drafts or changes a coach's form from a description, and check-ins send themselves on the server (a ready message and one reminder in the coach's own words, at the coach's time in the client's time zone, from a `pg_cron` clock of their own; the "check-in not in" rule stands down for a check-in that reminds by itself, so nothing goes twice). Not built: Ember AI for the client inside the coach's plan (waits on the consent wording); a separate AI allowance for coaches |
| 5 The business | Part, 1 December 2026 | Built: a leads list with a day to get back to each (it lands in the queue); a coaching agreement in the coach's own words, signed in the app by typing a full name; a health screening asked once, with a yes flagged to the coach in general-guidance wording; a pack of sessions that counts down for both; income month by month with a spreadsheet; an export of the client list and of everything the coach has made; the coach's page says how it works and carries a link to the coach's own booking page; a client can recommend their coach with a link that puts their name in the application; booking inside Ember (the coach puts up times they are free, once or weekly; a client books one from their Coach space, it goes into their calendar and is said in the conversation; a time cannot be taken twice, and a client sees only open times and their own). Not built, each waiting on something outside the code: Stripe switched on (the account and keys), discount codes and what payment unlocks (Stripe, and a decision), invitations by email (the email sender), a calendar feed of booked calls for the coach's own calendar, testimonials on the page, a QR code, and a closing report when coaching ends |
| 6 Scale | Not started | Each part waits on a decision or a cost: storage for uploads, advice on clients seeing each other in groups, several coaches under one business, the next wearable (Android's Health Connect), and a coach directory |

After the six phases (December 2026), at the owner's request: check-ins in action on sample clients with a status for every client; a Settings page; on a client's page a fuller Overview, a Wellness section, a fuller Calendar, charts in Nutrition and every target a coach may set; and for training, a programme laid out from body parts around a client's training profile, with the exercise library as a page. Then built too: supersets and circuits, progression rules with lighter weeks, dragging a planned session to another day, 77 more built-in exercises, a coach's own video uploaded, the day's meals from a menu on the client's Today, and recipes read out of a PDF. Not built: a true alternating player for supersets (the player lists the exercises and holds the rest until the last), per-exercise progression, and reading a scanned PDF. Also: recipes and menus as an area of their own (round 3 of the five-tools plan, brought forward at the owner's request, with uploads): recipes written in Ember, books, menus of up to a week, uploaded files, each sent to everyone, a tag or chosen clients; not built there: recipes pulled out of an uploaded PDF, a menu's meals on the client's Today, and photos taken from a link. Also: a client's Nutrition section in depth, with a sample diary for sample clients so the section can be seen working before a real client shares food (`08vc-nutrition.js`; `docs/CODE_MAP.md` lists the cards). Not built there: the same depth under a person's own Insights, and an average over a period the coach picks.

## What Ember is trying to be best at

1. **One app, not two.** The client logs food, training, weight, steps and sleep in the app the coach works in.
2. **The coach knows which numbers to trust.** Database, label, Recalled and Estimate markers show on the coach's side too.
3. **A check-in reviewed in three minutes.** One screen, in the order coaches review, numbers already there, reply drafted.
4. **Ember AI prepares, the coach decides.** Nothing it writes is sent by itself; nothing it suggests is applied by itself.
5. **The client is in charge of their data.** Shared by area and by photo; they keep the app and their history when coaching ends.
6. **It works every time.** Nothing a client logs is lost. Lost data is the commonest complaint about the other platforms.
7. **Simple to buy, easy to leave.** The price is the owner's decision; export of everything is part of the plan.

Design for a coach with 5 to 50 clients first.

## Phases

Each phase ends with the coach's side and the client's side both working between two real accounts, reachable from the desktop workspace and the phone layout, tests green, and Cillian using it before the next begins.

### 1 The desk (waits on nothing)

- Client page rebuilt with its own sections: Overview, Calendar, Nutrition, Training, Check-ins, Progress, Habits, Messages, Files, Notes, Billing; the conversation one click away
- Overview: the week at a glance, a timeline of everything with filters, week against week for twelve weeks, goals, pinned note
- The food diary for the coach (from the shared copy only): day by day, meal by meal, against target, with the markers
- Client's month as a calendar; change history for targets, programme and plan; "what they share" panel with a request the client can decline
- Clients: tags, chosen columns, saved views, bulk actions, board by stage, pause and archive, import from a spreadsheet
- Dashboard as a work queue: ranked, each row actionable in place, flags with the reason in words, wins, the business strip
- One inbox across clients; command bar, search across everything, keyboard shortcuts, undo and kept drafts
- Coach on a phone: a triage screen (reply, review a check-in, log an in-person session)

### 2 Check-ins in three minutes (push keys set up once by the owner)

- Review mode: a queue; answers beside last time's; the week's data in review order (weight trend, measurements, steps and wearables, photos, training, nutrition, then scores and words) against the last three or four weeks; next with one key
- Check-ins Ember fills in: the form shows the client their week and asks only what Ember cannot know
- Photos inside a check-in, with last time's outline; each still a `coach_photos` row under the same rule
- Scores (hunger, energy, stress, sleep) as trends; conditional questions; file answers; reminders, and "missed" as a state in the queue; optional daily pulse
- Reply with changes: targets, programme or habit carried in the reply as offers
- A recording link played inside a reply (uploads are phase 6)
- Comments and reactions on a meal, a session, a weigh-in or a photo, shown on the item and in the conversation
- Saved replies, scheduled messages, messages to a tag, read receipts, office hours, push notifications
- Notifications bell and optional daily email (email needs the sender, phase 5)

### 3 Coaching depth (waits on: the lower calorie limit; a qualified read of the safeguarding wording)

Nutrition first:

- Diary patterns: weekday against weekend, where calories come from, most and least logged, timing, a twelve-week adherence grid
- Targets: training and rest days, weekly budget, ranges, protein per kilo, diet breaks tied to phases
- A maintenance estimate from intake and weight trend, marked Estimate, shown to the coach, never applied by itself
- Meal plan builder from Ember's food list and recipes, kept at calorie levels, swaps, shopping list; an AI draft the coach edits
- A mode without numbers: photos and comments only
- Flags for very low intake or fast loss

Then training:

- Programme calendar, copy a week, deloads, blocks lined up with phases; pause and resume
- Builder: supersets, circuits, timed work, tempo, effort, percentage loads, alternatives the client may pick, reusable named blocks; usable on a phone
- Progression rules proposed from what was lifted, approved in bulk
- Session review: planned against done, bests, volume per muscle group, estimated bests (Estimate), effort and pain notes
- Master programmes; coach-led sessions; cardio plans ticked off by Apple Health; a session in progress is never lost; sessions in the client's own calendar
- A lighter session offered when shared recovery is low: a fixed rule on the phone, not AI

And:

- Habits that tick themselves from what Ember measures; a library; days of the week; streak and grid for the coach
- Courses: lessons in order, released over time, with who opened what
- One progress page; photo tools; the monthly or end-of-phase progress report; milestones
- Phases: a template applied in one step, all clients on one timeline, a phase ending puts a review in the queue
- Wearable trends and plain flags for the coach, where shared

### 4 Ember AI and automations (waits on: consent wording; a coach's AI allowance)

- Morning and weekly brief; client brief before a call; check-in assistant; diary insights
- Ask anything across clients, answered as a list that can be saved as a view
- Voice for coaches; the coach's tone on a page they can edit
- Automations: when / do, "ask me first" by default, ready-made sets, a log; quiet hours and mute on the client's side
- Ember AI for the client inside the coach's plan, labelled Ember AI, passing anything outside the plan to the coach

### 5 The business (waits on: Stripe account; an email sender; what coaches pay; a check of terms against consumer law)

- Stripe switched on (built already; this part can move earlier the day the account exists)
- Packages, discount codes, what payment unlocks; income over time and a file for the accountant
- Leads list; booking and the coach calendar feed; screening form and agreement signed in the app; onboarding sequences
- The public page as a one-page site; testimonials only from real clients who agreed; referrals; invitations by email; QR code
- Export of a coach's clients, programmes and forms; a closing report when coaching ends

### 6 Scale (waits on: storage cost; advice on clients seeing each other; which wearable is next)

- Uploads: voice notes, video, files, technique videos
- Groups and challenges on squads, opt-in, chosen display names
- Teams: roles, shared templates, a handover the client agrees to
- Logo, branded emails, a custom address for the public page
- Android's Health Connect; coaches found inside Ember

## Decisions that are the owner's

Pricing for coaches; a coach's AI allowance; the wording that tells a client Ember AI may read what they share on their coach's behalf (today it is only in the privacy notice's paragraph for coaches); an email sender; storage; the lower calorie limit and whether a stall suggestion ever goes to a client; who reads the safeguarding wording; cycle tracking; groups; several coaches under one business; the next wearable; stock exercise videos; restaurant chain figures; a coach directory.

Needing advice before coaches beyond Cillian take paying clients: a data protection impact assessment for the coach side; whether a coach is a controller with Ember as processor, and the agreement that follows; consumer law on the terms a coach sells under. "Dietitian" is a protected title in Ireland and the UK: a coach's public page must not use it unless they are registered.

## Rules this plan does not loosen

Every rule in `CLAUDE.md` holds. The ones this plan touches most: a coach sees only what a client's app sends, and no path is added by which a coach reads a client's rows; photos are shared one at a time; WHOOP figures never go to Ember AI; Strava activities are never shown to a coach, sent to AI or stored on the server; Estimate, Recalled, Label and Sample markers stay; nothing fake is presented as real; health content is general guidance; nothing is sold inside the phone apps; what Ember AI writes is sent by a person.
