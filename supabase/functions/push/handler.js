// The `push` server function: sends what is due in the push queue to each person's devices.
//
// It is called only by the database (push_kick and the minute's push_tick in the migration
// 20261222100000_push.sql), with the header x-ember-cron carrying the secret the schedule keeps in its vault.
// A person's app calls it only to ask whether the phone services have their keys ({ ask: "phones" }, two
// yes-or-no answers); what to send, to whom and when is decided in the database, which also drops
// what the person turned off and holds what falls in their quiet hours.
//
// Each row is claimed before it is sent (push_claim marks it sent in the same step), so two runs at once never
// send it twice. A device that answers it is gone is removed; a row no device took for a passing reason is
// tried again in five minutes, three times in all.
//
// Web push needs no secret from anyone: the first run makes Ember's own key and keeps it in the database
// (push_keys, which nobody reads through the API); the app is given its public half. The phone apps need the
// project's secrets (Edge Functions, Secrets), and a service without them is left out quietly:
//   APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID           the iPhone app (APNS_KEY is the whole .p8 file)
//   FCM_SERVICE_ACCOUNT                           the Android app (the whole service account JSON file)
import { apnsKey, newVapid, sendApns, sendFcm, sendWeb, vapidKey } from "./send.js";

export const CONTACT = "mailto:hello@embertrain.com";
export const TOPIC = "ie.ember.app";

/**
 * One function that sends one message to one device, from the project's secrets.
 * @param {Record<string, string | undefined>} env
 * @param {{ fetch: typeof fetch, now: () => number, vapid?: () => Promise<{ pub: string, d: string } | null> }} io
 */
export function makeSend(env, io) {
  let vapid = null,
    webKey = null,
    apns = null,
    sa = null;
  if (env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID) {
    apns = { team: env.APNS_TEAM_ID, keyId: env.APNS_KEY_ID, pem: env.APNS_KEY, key: null, cache: {} };
  }
  if (env.FCM_SERVICE_ACCOUNT) {
    try {
      sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
      if (!sa.project_id || !sa.client_email || !sa.private_key) sa = null;
    } catch (_) {
      sa = null;
    }
  }
  const fcmCache = {};
  /**
   * @param {{ kind: string, token: string, p256dh?: string, auth?: string }} sub
   * @param {{ title: string, body: string, url: string, tag: string }} msg
   * @returns {Promise<{ ok: boolean, gone?: boolean, skip?: boolean, status?: number }>}
   */
  async function send(sub, msg) {
    const now = io.now();
    if (sub.kind === "web") {
      vapid = vapid || (io.vapid ? await io.vapid() : null);
      if (!vapid) return { ok: false, skip: true };
      webKey = webKey || (await vapidKey(vapid));
      return sendWeb(
        { endpoint: sub.token, p256dh: sub.p256dh || "", auth: sub.auth || "" },
        { t: msg.title, b: msg.body, u: msg.url, g: msg.tag },
        { vapid, key: webKey, contact: CONTACT, fetch: io.fetch, now },
      );
    }
    if (sub.kind === "apns") {
      if (!apns) return { ok: false, skip: true };
      apns.key = apns.key || (await apnsKey(apns.pem));
      const o = { team: apns.team, keyId: apns.keyId, key: apns.key, topic: TOPIC, fetch: io.fetch, now, cache: apns.cache };
      const r = await sendApns(sub, msg, o);
      // a build signed for development (run from Xcode) has a token for Apple's test service
      return r.wrongEnv ? sendApns(sub, msg, { ...o, sandbox: true }) : r;
    }
    if (sub.kind === "fcm") {
      if (!sa) return { ok: false, skip: true };
      return sendFcm(sub, msg, { sa, fetch: io.fetch, now, cache: fcmCache });
    }
    return { ok: false, skip: true };
  }
  // which phone services have their keys, so the app does not offer a switch that would bring nothing
  send.ready = { apns: !!apns, fcm: !!sa };
  return send;
}

const fail = (status, code, message) => ({ status, body: { error: { code, message } } });

/**
 * @param {{ db: any, send: (sub: any, msg: any) => Promise<any>, batch?: number }} deps
 *   db.cronOk(secret) -> true when the schedule's secret is right
 *   db.vapid(pub?, d?) -> Ember's web push key { pub, d } or null; given both halves, keeps them first
 *   db.claim(n)       -> up to n due rows, each { id, title, body, url, tag, subs: [{ id, kind, token, p256dh, auth }] }
 *   db.gone(subIds)   -> removes devices that are gone
 *   db.retry(rowIds)  -> puts rows back to be tried again later
 */
export function createHandler({ db, send, batch = 200 }) {
  async function one(row) {
    const msg = { title: row.title, body: row.body, url: row.url || "", tag: row.tag || "" };
    const res = await Promise.all(
      (row.subs || []).map(async (s) => {
        try {
          return { s, r: await send(s, msg) };
        } catch (e) {
          console.error("push send", s.kind, e && e.message);
          return { s, r: { ok: false } };
        }
      }),
    );
    return {
      ok: res.some((x) => x.r.ok),
      gone: res.filter((x) => x.r.gone).map((x) => x.s.id),
      // tried somewhere that may take it later: not delivered, not gone, not a service without keys
      again: !res.some((x) => x.r.ok) && res.some((x) => !x.r.ok && !x.r.gone && !x.r.skip),
    };
  }
  return {
    /** @param {{ cron: string, ask?: string }} req */
    async handle({ cron, ask }) {
      // the app (or anyone: the function takes no sign-in) may ask only whether the phone services are set up: two yes-or-no answers, nothing else
      if (ask === "phones") {
        const r = /** @type {any} */ (send).ready || {};
        return { status: 200, body: { apns: !!r.apns, fcm: !!r.fcm } };
      }
      if (!cron || !(await db.cronOk(cron))) return fail(401, "not_allowed", "Only the schedule calls this.");
      // the first run makes Ember's web push key; the first one kept wins if two runs race
      if (!(await db.vapid())) {
        const k = await newVapid();
        await db.vapid(k.pub, k.d);
      }
      const out = { sent: 0, gone: 0, again: 0, none: 0 };
      for (let round = 0; round < 5; round++) {
        const rows = await db.claim(batch);
        const gone = [],
          again = [];
        for (let i = 0; i < rows.length; i += 20) {
          for (const [k, r] of (await Promise.all(rows.slice(i, i + 20).map(one))).entries()) {
            const row = rows[i + k];
            gone.push(...r.gone);
            if (r.ok) out.sent++;
            else if (r.again) again.push(row.id);
            else out.none++;
          }
        }
        if (gone.length) await db.gone(gone);
        if (again.length) await db.retry(again);
        out.gone += gone.length;
        out.again += again.length;
        if (rows.length < batch) break;
      }
      return { status: 200, body: out };
    },
  };
}
