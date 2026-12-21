# The Ember Train website

`public/` is the whole site: one page (`index.html`), its pictures, the two typefaces and a 404 page. No build step,
no framework, no third-party scripts, fonts or trackers. It is served by its own Cloudflare Worker
(`wrangler.jsonc`, name `embertrain-site`), apart from the app.

- **Where things live:** embertrain.com and embertrain.ie serve this site. The app is at app.embertrain.com (the
  existing `ember` Worker with that custom domain added). Links on the page point there.
- **The waitlist** calls `waitlist_join` in Ember's Supabase project
  (`supabase/migrations/20261212090000_site_waitlist.sql`). Nobody can read the list through the API; the owner reads
  it in the dashboard (`select * from waitlist order by created_at desc`). To remove someone, delete their row.
- **Where people came from.** A link to the site carries a source as `?s=ig&t=bio`: `s` a word from the fixed list
  in `public/tags.js`, `t` a short label of our own. The same two things are a lead's `src` and `src_tag` in Sales
  and a coach's tracked link, so a source means one thing everywhere; the database has the same list (`site_src` in
  `supabase/migrations/20270113100000_site_sources.sql`) and a word outside it counts as "other", never as typed.
  The first tag of a visit is held in the tab's own memory (no cookie) and kept with the sign-up.
  `embertrain.com/links.html` makes tagged links; it is linked from nowhere and kept out of search engines.
- **Counts** are Ember's own, with no pixel and no outside tool: `site_count` adds one to a number for the day and
  the link when the page is opened (once a tab, only on the real site, never for a scripted browser) and when the
  Playbook is downloaded. Nothing about a visitor is kept, so a visit is a time the page was opened, not a person.
  The owner reads them in the dashboard: `select * from pilot.waitlist_sources` (every link, visits to sign-ups),
  `pilot.waitlist_weekly` (sign-ups by week and source) and `pilot.site_daily` (visits and downloads by day).
- **The 30-Client Playbook** is offered to a coach who joins, as a download on the thank-you card. The file is
  Cillian's to write: put it at `public/playbook/30-client-playbook.pdf` and the offer shows by itself; with no file
  there is no offer. `?playbook=test` shows the whole flow with `playbook/PLACEHOLDER.pdf`, which says it is a
  placeholder. The file is a plain file on the site, so someone handed its address can fetch it without joining.
  The page's sentence on what the Playbook covers is a stand-in until it is written, and must claim no result.
- **Tests:** `node site/test/site.e2e.mjs` (the page in a browser with a stand-in for the database; `npm run
  test:site` in `web/`) and `npm run test:site` in `supabase/` (the database's side).
- **Pictures** are real screens of the app on sample clients and a sample diary, labelled Example on the page. To
  take them again, run the app in device-only mode with the prototype's test seed (see `web/test/browser/desk.e2e.mjs`)
  and save light and dark versions as `img/<name>.webp` and `img/<name>-dark.webp`. Command, Business, Clients and
  the two phones (`me-overview`, `workout`) were taken that way at twice the size; Sales, Marketing, Ember AI, Team,
  the check-in review and the challenge are cropped from the browser tests' own pictures (`SHOTS=dir npm run
  test:sales` and the rest) and have a light version only. The eight areas sit in one set of tabs (`#hub`); without
  scripts every area is shown one after another.
- **Wording** is a first draft for Cillian to edit. The consent line beside the waitlist box is the owner's to
  approve; its last sentence ("We also note which link brought you here"), the Playbook's lines and the two
  sentences added to the privacy notice's waitlist section were drafted on 15 December 2026 for him to check.

## Deploying on Cloudflare

1. Workers & Pages, Create, Import a repository: `peterfarrell12/ember`, root directory `site`, deploy command
   `npx wrangler deploy`, production branch `claude/sharp-babbage-2x2bk6` (or `main` once there is one).
2. On the new `embertrain-site` Worker, Settings, Domains & Routes: add `embertrain.com`, `www.embertrain.com`,
   `embertrain.ie` and `www.embertrain.ie` as custom domains (the zones must be on Cloudflare first).
3. On the existing `ember` Worker: add `app.embertrain.com` as a custom domain. The workers.dev address keeps working.

## Coaches' pages

Since 15 December 2026 the site also has a Worker script (`src/worker.js`, `main` in `wrangler.jsonc`). Every file
in `public/` is still served as before without it running; any other path comes to it: `/<address>` is a coach's
page (drawn by `src/page.js` from `coach_page_web`), `/<address>/enquire` its form (sent on to the `page` server
function), `/_c/...` a cover picture, `/sitemap.xml` and `/robots.txt`, and anything else is `404.html` with a 404.
The publishable key in `wrangler.jsonc` is public by design, as in `index.html`. The form also needs `PAGE_KEY`, a long random
secret set twice: on this Worker (Settings, Variables and Secrets, as a Secret, never in `wrangler.jsonc`) and on
the Supabase project (`supabase secrets set PAGE_KEY=...`). The `page` function takes nothing without it, so nobody
can call it around the Worker's robot checks. Pages show only once the owner turns
on public pages (see `CLAUDE.md`). Any new top-level path on the site must be added to `coach_page_reserved` in a
migration, so no coach can take it. Tests: `web/test/sitepage.test.mjs`.

To look at it locally: `cd site/public && python3 -m http.server 8790`.
