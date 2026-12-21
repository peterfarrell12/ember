# Ember Call

Video calls held inside Ember, between a coach and a lead (a Sales call) or a coach and a client (a time the
client booked), with the words written down only when both sides agree. Built 21 December 2026 at Peter's word
("everything built"), with no plan stop; every sentence on the screens is a draft for Peter and Cillian.

## What was chosen, and why

| Part | Chosen | Cost | Rejected |
| --- | --- | --- | --- |
| The call | WebRTC straight between the two browsers | Free | Daily.co (10,000 free participant-minutes, then $0.004 a minute) and other hosted rooms: a cost a minute for something two browsers do themselves |
| Finding each other (signalling) | Messages left in the database (`ember_call_signals`), read once a second | Free (a few hundred small rows a call, deleted within six hours) | A socket server: Ember has none, and Supabase Realtime is switched off locally and not used anywhere |
| Getting through networks | Cloudflare's free STUN (`stun:stun.cloudflare.com:3478`) always; Cloudflare's TURN relay once its keys are added | STUN free; TURN $0.05 a GB after the first 1,000 GB a month free | Hosting a TURN server: a server to run and patch |
| The words | Deepgram, EU endpoint (`api.eu.deepgram.com`), model nova-3, `mip_opt_out=true` | $0.0043 a minute of sound ($200 free credit to start); each side is recorded apart, so a 30 minute call is about 60 minutes of sound, about $0.26 | Transcribing in the browser (poor and slow on a phone); US-only services (health-adjacent data stays in the EU) |

Sources read on 21 December 2026: developers.cloudflare.com/realtime/turn/faq and .../turn/generate-credentials,
developers.deepgram.com/reference/regional-endpoints, deepgram.com/pricing, daily.co/pricing/video-sdk.

Without TURN about one call in ten or fifteen (strict company or mobile networks) may not connect. The screen
then says it is trying again; adding the TURN keys fixes it.

## What Peter must add (Supabase project secrets, never in git)

| Secret | What it opens | Where to get it |
| --- | --- | --- |
| `DEEPGRAM_API_KEY` | Writing down the words. Until it is set, every call works but the words are "not open yet" on both sides | console.deepgram.com, a project in the EU region, API key with the Member role |
| `CF_TURN_KEY_ID` and `CF_TURN_KEY_TOKEN` | Calls through strict networks | Cloudflare dashboard, Realtime, TURN Server, Create (the key id and its API token) |

`supabase secrets set DEEPGRAM_API_KEY=... CF_TURN_KEY_ID=... CF_TURN_KEY_TOKEN=...`, then nothing else: the
`call` function reads them on its next request.

## How it works

- `supabase/migrations/20270410100000_ember_calls.sql`: `ember_calls` (one room a Sales call or booked time),
  `ember_call_signals`, `ember_call_words` (only what a coach kept). Nobody reads them: everything is an
  `ember_call_*` function. The team opens a Sales call by its id (`sales_sees` decides who), a lead by the key of
  their own call page (only while `sales_public` is on), a client's booked time by the coach or the client signed
  in, on an active link and never one's own. A room opens from half an hour before the start until an hour after
  it was due to end.
- `supabase/functions/call`: the network addresses (`{ ask: 'ice' }`) and the words (a form of sound pieces, only
  from the coach's side of the room, only while both yeses stand); it keeps nothing.
- `web/src/app/callroom.js` the rules, `callui.js` the engine and screen, `08vz-callroom.js` the app's buttons, layer
  and the end of a call, `web/call.html` and `src/call-page.js` the lead's page (from their own call page,
  `lead.html?c=`).
- The words: only the coach's browser records, its own microphone and the other side's sound apart, so the words
  know who spoke. A yes taken back throws away what was recorded. After the call the coach sees the words once,
  can ask Ember AI for notes and a message (task `call_recap` for a client; Sales' own `call_notes` for a lead), and
  keeps them only by ticking Keep. A client sees kept words in their Coach space and can remove them.

## Not built

A call started at once with no booking, group calls, screen sharing, recording the picture, a push when the
other side is waiting, and booking a call from the client's page into an Ember call by default. None of it is
proved on a real phone yet.
