# The Ember Train website

`public/` is the whole site: one page (`index.html`), its pictures, the two typefaces and a 404 page. No build step,
no framework, no third-party scripts, fonts or trackers. It is served by its own Cloudflare Worker
(`wrangler.jsonc`, name `embertrain-site`), apart from the app.

- **Where things live:** embertrain.com and embertrain.ie serve this site. The app is at app.embertrain.com (the
  existing `ember` Worker with that custom domain added). Links on the page point there.
- **The waitlist** calls `waitlist_join` in Ember's Supabase project
  (`supabase/migrations/20261212090000_site_waitlist.sql`). Nobody can read the list through the API; the owner reads
  it in the dashboard (`select * from waitlist order by created_at desc`). To remove someone, delete their row.
- **Pictures** are real screens of the app on sample clients and a sample diary, labelled Example on the page. To
  take them again, run the app in device-only mode with the prototype's test seed (see `web/test/browser/desk.e2e.mjs`)
  and save light and dark versions as `img/<name>.webp` and `img/<name>-dark.webp`.
- **Wording** is a first draft for Cillian to edit. The consent line beside the waitlist box is the owner's to approve.

## Deploying on Cloudflare

1. Workers & Pages, Create, Import a repository: `peterfarrell12/ember`, root directory `site`, deploy command
   `npx wrangler deploy`, production branch `claude/sharp-babbage-2x2bk6` (or `main` once there is one).
2. On the new `embertrain-site` Worker, Settings, Domains & Routes: add `embertrain.com`, `www.embertrain.com`,
   `embertrain.ie` and `www.embertrain.ie` as custom domains (the zones must be on Cloudflare first).
3. On the existing `ember` Worker: add `app.embertrain.com` as a custom domain. The workers.dev address keeps working.

To look at it locally: `cd site/public && python3 -m http.server 8790`.
