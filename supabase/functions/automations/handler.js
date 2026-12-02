// The `automations` server function: runs coaches' own rules on time, whether or not they have Ember open.
//
// It is called two ways:
//   - by the database's schedule every fifteen minutes, with a secret only the schedule holds: every coach
//   - by a coach's app when it opens, signed in as the coach: that coach's rules only, at most once a minute
//
// Each run works out, for every rule and client, whether the rule's occasion has come (../_shared/automations.js),
// writes one record for each new occasion, and then sends what may go by itself. What it reads is only what
// the coach could already see (the shared copy, check-ins and photos the client sent, what the coach set);
// what it does goes through coach_rule_do in the database, the same path the coach's own Send takes.
//
// Nothing here calls Ember AI. A rule that prepares a reply with Ember AI is left "drafting", and the coach's
// own app writes the draft with the coach's own allowance when it next opens, leaving out what the app always
// leaves out. Whatever Ember AI writes waits for the coach.
//
// Everything from outside is passed in, so the tests run it with stand-ins:
//   db.cronOk(secret)       -> true when the schedule's secret is right
//   db.whoIs(token)         -> { id } for a valid session, or null
//   db.touch(coachId)       -> true when the coach's app may ask for a run now (once a minute)
//   db.load(coachId | null) -> { coaches, clients, done, open }, see below
//   db.addRuns(rows)        -> the rows written (new occasions only), each with its id
//   db.auto(id)             -> the state the run ends in, after the database did it
//   db.fail(id)             -> marks a run that could not be done
import { plan, localNow, isQuiet } from "../_shared/automations.js";

const fail = (status, code, message) => ({
  status,
  body: { error: { code, message } },
});

/**
 * @param {{ db: any, now?: () => number }} deps
 */
export function createHandler({ db, now = () => Date.now() }) {
  /**
   * One run. `coachId` null: every coach.
   * load returns:
   *   coaches  [{ id, paused, off: [linkId], rules: [...] }]
   *   clients  { [coachId]: [{ link: { id, status, accepted_at, share, tz, quiet_from, quiet_to }, name, st, wts, assign, cks, lastPhoto }] }
   *   done     Set of "rule:link:occasion" already written
   *   open     [{ id, link_id, coach_id }] runs waiting to go by themselves (queued) from earlier runs
   */
  async function run(coachId) {
    const t = now();
    const data = await db.load(coachId);
    const links = {};
    let rows = [];
    for (const co of data.coaches) {
      const clients = (data.clients[co.id] || []).map((c) => {
        links[c.link.id] = c.link;
        return { ...c, today: localNow(t, c.link.tz).day };
      });
      rows = rows.concat(
        plan({
          rules: co.rules,
          clients,
          done: data.done,
          paused: co.paused,
          off: co.off,
        }).map((r) => ({ ...r, coach_id: co.id })),
      );
    }
    const made = rows.length ? await db.addRuns(rows) : [];
    const queued = (data.open || []).concat(
      made.filter((r) => r.state === "queued"),
    );
    const out = { made: made.length, sent: 0, muted: 0, held: 0, failed: 0 };
    for (const r of queued) {
      const l = links[r.link_id];
      // quiet hours are the client's: what is automatic waits until their morning
      if (
        l &&
        isQuiet(localNow(t, l.tz).hour, l.quiet_from ?? 21, l.quiet_to ?? 8)
      ) {
        out.held++;
        continue;
      }
      try {
        const state = await db.auto(r.id);
        if (state === "sent") out.sent++;
        else if (state === "muted") out.muted++;
      } catch (e) {
        out.failed++;
        await db.fail(r.id).catch(() => {});
      }
    }
    return out;
  }

  /**
   * @param {{ token?: string, cron?: string }} req
   */
  async function handle({ token, cron }) {
    if (cron) {
      if (!(await db.cronOk(cron)))
        return fail(401, "not_allowed", "Not allowed.");
      return { status: 200, body: await run(null) };
    }
    const user = token ? await db.whoIs(token) : null;
    if (!user) return fail(401, "not_signed_in", "Sign in first.");
    if (!(await db.touch(user.id)))
      return { status: 200, body: { recent: true } };
    return { status: 200, body: await run(user.id) };
  }

  return { handle, run };
}
