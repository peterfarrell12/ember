// The `mail` server function: the only thing that sends Ember's email (build thread 4; owner's approval,
// 15 December 2026, of "Email sending: the plan": https://claude.ai/artifact/NEkATYV9KazwWiGZ9bm6YK).
//
// It is called four ways:
//   - by the database every minute when something is due (header x-ember-cron, { do: "due" }): it tells the
//     database whether its secrets are in, claims what is due (claimed is sent, so nothing goes twice),
//     lays each email out and hands it to the service, then looks again at coaches' domains that are due
//   - by the email service with a delivery notice (delivered, bounced, complained), checked by its signature
//   - by anyone holding the key in an unsubscribe link or a confirmation link, with no sign-in
//     ({ do: "peek" | "unsub", u } and { do: "confirm", c }; a mail app's one-click POST to ?u=)
//     ({ do: "news_peek" | "news", n } is the link in "confirm you want this coach's email")
//   - by a signed-in coach setting up a domain of their own ({ do: "domain_add" | "domain_check" | "domain_remove" })
//
// With no key it sends nothing and says so. It never decides who may be emailed: the database did that when
// the row was queued (email_add) and again when it was claimed.
import { render } from "../_shared/mail-layouts.js";
import { domainOk } from "../_shared/mail.js";

const out = (status, body) => ({ status, body });
const fail = (status, code, message) => out(status, { error: { code, message } });
const KEY = /^[0-9a-f]{64}$/;

/** the address a coach on the shared domain sends from: theirs alone, and the same every time */
export const sharedLocal = (coachId) => "c" + String(coachId || "").replace(/-/g, "").slice(0, 10);

/**
 * One claimed row as a message for the adapter, or null when it cannot be sent as it stands.
 * @param {any} row a row from email_claim
 * @param {{ from: { name: string, email: string }, shared: string }} mailer
 * @param {{ appUrl: string, fnUrl: string, siteUrl?: string, picBase?: string }} urls
 * @param {any} [body] a campaign's words, for a row that names one (vars.c)
 */
export function messageFor(row, mailer, urls, body) {
  const sender = row.sender || {},
    unsubUrl = row.token ? `${urls.appUrl}/email.html?u=${row.token}` : "",
    m = render(row.kind, row.stream, row.vars, { appUrl: urls.appUrl, sender, unsubUrl, body, siteUrl: urls.siteUrl, picBase: urls.picBase });
  if (!m) return null;
  const base = { to: row.to_email, subject: m.subject, text: m.text, html: m.html, stream: row.stream, key: "ember-mail-" + row.id };
  if (row.stream !== "coach") {
    return {
      ...base,
      from: { name: m.fromName || mailer.from.name || "Ember Train", email: mailer.from.email },
      ...(m.reply && sender.reply_to ? { replyTo: sender.reply_to } : {}),
    };
  }
  const domain = sender.domain || mailer.shared;
  // a coach's email always has somewhere for a reply to go, and a domain to come from
  if (!domain || !sender.reply_to || !sender.from_name) return null;
  return {
    ...base,
    from: { name: sender.from_name, email: (sender.domain ? "hello" : sharedLocal(row.ws)) + "@" + domain },
    replyTo: sender.reply_to,
    // marketing email carries the one-click unsubscribe that Gmail and Yahoo ask of bulk senders (RFC 8058)
    ...(row.token
      ? { headers: { "List-Unsubscribe": `<${urls.fnUrl}/mail?u=${row.token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
      : {}),
  };
}

/**
 * @param {{
 *   db: any, mailer: any, appUrl: string, fnUrl: string,
 *   whoIs: (token: string) => Promise<{ id: string } | null>,
 *   wait?: (ms: number) => Promise<void>, now?: () => number,
 * }} deps
 */
export function createHandler(deps) {
  const { db, mailer } = deps,
    urls = {
      appUrl: String(deps.appUrl || "").replace(/\/+$/, ""),
      fnUrl: String(deps.fnUrl || "").replace(/\/+$/, ""),
      // where coaches' pages live, and where a picture in an email is fetched from
      siteUrl: String(deps.siteUrl || "https://embertrain.com").replace(/\/+$/, ""),
      picBase: String(deps.picBase || "").replace(/\/+$/, ""),
    },
    wait = deps.wait || ((ms) => new Promise((r) => setTimeout(r, ms))),
    now = deps.now || (() => Date.now());

  async function due(cron) {
    if (!(await db.cronOk(cron))) return fail(401, "not_allowed", "Not for you.");
    // the database learns here whether email is switched on, and refuses to queue anything until it is
    // It is on only with the secret that signs delivery notices as well: without it no bounce or complaint
    // would ever reach the never-email list or the pause rule
    const on = !!(mailer.on && mailer.hooks && urls.appUrl);
    await db.ready(on, mailer.provider, mailer.shared);
    if (!on) return out(200, { on: false, sent: 0 });
    const rows = await db.claim(40);
    let sent = 0,
      failed = 0;
    // a campaign's words are read once a run, however many people it is going to
    const bodies = new Map(),
      bodyOf = async (id) => {
        if (!/^[0-9a-f-]{36}$/.test(String(id || "")) || !db.campaignBody) return null;
        if (!bodies.has(id)) bodies.set(id, await db.campaignBody(id).catch(() => null));
        return bodies.get(id);
      };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i],
        cid = row.vars && (row.kind === "campaign" || row.kind === "sequence" || row.kind === "sender_test") ? row.vars.c : null,
        msg = messageFor(row, mailer, urls, cid ? await bodyOf(cid) : null);
      if (!msg) {
        await db.failed(row.id, false);
        failed++;
        continue;
      }
      // the service takes two requests a second
      if (i) await wait(550);
      try {
        let r;
        try {
          r = await mailer.send(msg);
        } catch (e) {
          if (!e || e.status !== 429) throw e;
          await wait(2000);
          r = await mailer.send(msg);
        }
        await db.sent(row.id, r.id);
        sent++;
      } catch (e) {
        await db.failed(row.id, !!(e && e.again));
        failed++;
      }
    }
    // coaches' own domains: a waiting one is looked at hourly, a checked one weekly
    let looked = 0;
    for (const d of await db.domainsDue(5)) {
      try {
        const got = await mailer.domainGet(d.ref);
        await db.domainPut(d.coach_id, d.domain, got.ref || d.ref, got.state, got.records);
      } catch (e) {
        // gone at the service: its records no longer count. Anything else: look again later
        if (e && e.status === 404) await db.domainPut(d.coach_id, d.domain, d.ref, "failed", []);
        else await db.domainSeen(d.coach_id);
      }
      looked++;
    }
    return out(200, { on: true, sent, failed, looked });
  }

  async function notice(headers, raw) {
    const ev = await mailer.event(headers, raw, now());
    if (!ev) return fail(401, "bad_signature", "Not signed.");
    if (ev.what === "other" || !ev.id) return out(200, { ok: true });
    const did = await db.event(ev.id, ev.what, ev.email, !!ev.hard);
    return out(200, { ok: true, did });
  }

  async function domain(token, body) {
    const user = token ? await deps.whoIs(token) : null;
    if (!user) return fail(401, "not_signed_in", "Sign in first.");
    if (!mailer.on) return fail(503, "email_off", "Ember cannot send email yet.");
    const cur = await db.domainOf(user.id);
    if (!cur || !cur.reply_ok) return fail(409, "no_sender", "Set your from name and confirm your reply address first.");
    const shape = (d, got) => out(200, { domain: d, state: got.state, records: got.records });
    try {
      if (body.do === "domain_add") {
        const d = domainOk(body.domain);
        if (!d) return fail(400, "bad_domain", "That is not a domain you can send from. Use one you own, such as mail.yourname.ie.");
        if (cur.ref && cur.domain === d) return shape(d, await mailer.domainGet(cur.ref));
        if (!cur.ref && !(await db.domainRoom())) return fail(409, "no_room", "Your own domain cannot be added just now. Email goes from the shared address meanwhile.");
        if (await db.domainTaken(d, user.id)) return fail(409, "taken", "Another coach already sends from that domain.");
        if (cur.ref) await mailer.domainDrop(cur.ref).catch(() => {});
        const got = await mailer.domainAdd(d);
        await db.domainPut(user.id, d, got.ref, got.state, got.records);
        return shape(d, got);
      }
      if (!cur.ref) return fail(409, "no_domain", "No domain is set up.");
      if (body.do === "domain_check") {
        const got = await mailer.domainCheck(cur.ref);
        await db.domainPut(user.id, cur.domain, cur.ref, got.state, got.records);
        return shape(cur.domain, got);
      }
      // remove
      await mailer.domainDrop(cur.ref).catch((e) => {
        if (!e || e.status !== 404) throw e;
      });
      await db.domainPut(user.id, null, null, "none", []);
      return out(200, { domain: null, state: "none", records: [] });
    } catch (_e) {
      return fail(502, "service", "The email service did not answer. Try again in a minute.");
    }
  }

  return {
    /** @param {{ cron?: string, token?: string, body?: any, raw?: string, headers?: Record<string, string>, query?: Record<string, string> }} req */
    async handle(req) {
      const headers = req.headers || {},
        body = req.body && typeof req.body === "object" ? req.body : {},
        query = req.query || {};
      if (headers["svix-id"] || headers["svix-signature"]) return notice(headers, req.raw || "");
      // a mail app's own Unsubscribe button: a POST to the address in the List-Unsubscribe header
      if (query.u && !body.do) {
        if (!KEY.test(query.u)) return fail(404, "not_found", "That link is not one of ours.");
        return (await db.unsub(query.u)) ? out(200, { done: true }) : fail(404, "not_found", "That link is not one of ours.");
      }
      switch (body.do) {
        case "due":
          return due(req.cron || "");
        case "peek":
        case "unsub": {
          if (!KEY.test(String(body.u || ""))) return fail(404, "not_found", "That link is not one of ours.");
          const r = body.do === "peek" ? await db.unsubPeek(body.u) : await db.unsub(body.u);
          return r ? out(200, { biz: String(r.biz || ""), done: !!r.done }) : fail(404, "not_found", "That link is not one of ours.");
        }
        case "confirm": {
          if (!KEY.test(String(body.c || ""))) return fail(404, "not_found", "That link is not one of ours, or it is more than a day old.");
          return (await db.replyConfirm(body.c))
            ? out(200, { done: true })
            : fail(404, "not_found", "That link is not one of ours, or it is more than a day old.");
        }
        case "news_peek":
        case "news": {
          if (!KEY.test(String(body.n || ""))) return fail(404, "not_found", "That link is not one of ours.");
          const r = body.do === "news_peek" ? await db.newsPeek(body.n) : await db.newsConfirm(body.n);
          return r ? out(200, { biz: String(r.biz || ""), done: !!r.done }) : fail(404, "not_found", "That link is not one of ours.");
        }
        case "domain_add":
        case "domain_check":
        case "domain_remove":
          return domain(req.token || "", body);
        default:
          return fail(400, "bad_request", "What should be done?");
      }
    },
  };
}
