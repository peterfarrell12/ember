// The email adapter: the one place that knows which email service Ember uses (build thread 4; owner's
// approval, 15 December 2026, of "Email sending: the plan", with Resend as the service).
//
// Everything else speaks to `makeMailer(env, { fetch })` in Ember's own terms: a message, a domain with the
// DNS records it needs, a delivery notice. A second service is a second entry in DRIVERS and nothing else
// changes. The service's key and the webhook's signing secret are secrets of the Supabase project, never in
// the app or in git:
//   MAIL_PROVIDER        which driver ("resend"; the default when RESEND_API_KEY is set)
//   RESEND_API_KEY       the service's key
//   EMAIL_FROM           the account stream's sender, e.g. "Ember Train <hello@mail.embertrain.com>"
//   EMAIL_COACH_DOMAIN   the domain coaches on the shared address send from, e.g. "coach.embertrain.ie"
//   MAIL_WEBHOOK_SECRET  the signing secret of the service's delivery notices
//
// Rules the adapter keeps whatever the driver: opens and clicks are never tracked (a tracker is the owner's
// to ask for), a coach's domain is created in the EU region, and nothing is sent with a key missing.

const enc = new TextEncoder();
const b64 = (buf) => {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** compare two strings without stopping at the first difference */
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** "Name <a@b.ie>" or "a@b.ie" as its two parts */
export function parseFrom(s) {
  const m = /^\s*(.*?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/.exec(String(s || ""));
  if (m) return { name: m[1].replace(/^"|"$/g, ""), email: m[2].toLowerCase() };
  const e = String(s || "").trim().toLowerCase();
  return /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(e) ? { name: "", email: e } : null;
}
/** a display name as it may sit in a From header: one line, no quotes or angle brackets */
export const fromName = (s) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f<>"\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
const addr = (a) => (a.name ? `"${fromName(a.name)}" <${a.email}>` : a.email);

/** a hostname a coach may send from: their own, with at least one dot, not Ember's and not a free mailbox's */
const FREE = /^(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|aol|proton|protonmail|gmx|eircom)\.[a-z.]+$/;
export function domainOk(s) {
  const d = String(s || "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
  if (d.length > 120 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d)) return null;
  if (/(^|\.)embertrain\.(com|ie)$/.test(d) || FREE.test(d)) return null;
  return d;
}

// ---------- Resend ----------
// Read from Resend's own API reference on 15 December 2026: POST /emails, POST /domains (region, open and
// click tracking), GET /domains/{id}, POST /domains/{id}/verify, DELETE /domains/{id}; webhooks signed as
// Svix signs them (svix-id, svix-timestamp, svix-signature).
const RESEND = "https://api.resend.com";
const RESEND_STATE = { verified: "ok", failed: "failed", temporary_failure: "failed" };
function resendDomain(d) {
  return {
    ref: String(d.id || ""),
    state: RESEND_STATE[d.status] || "waiting",
    records: (Array.isArray(d.records) ? d.records : []).slice(0, 12).map((r) => ({
      what: String(r.record || ""),
      type: String(r.type || ""),
      name: String(r.name || ""),
      value: String(r.value || ""),
      priority: r.priority == null ? null : Number(r.priority),
      ok: r.status === "verified",
    })),
  };
}
function resend(env, deps) {
  const key = env.RESEND_API_KEY || "";
  async function call(method, path, body, headers) {
    const r = await deps.fetch(RESEND + path, {
      method,
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", ...(headers || {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let j = null;
    try {
      j = await r.json();
    } catch (_e) {
      j = null;
    }
    if (!r.ok) {
      const e = new Error("mail " + r.status);
      // a passing failure (the service is busy or down) is worth one more try; anything else is not
      e.again = r.status === 429 || r.status >= 500;
      e.status = r.status;
      throw e;
    }
    return j || {};
  }
  return {
    on: !!key,
    async send(m) {
      const j = await call(
        "POST",
        "/emails",
        {
          from: addr(m.from),
          to: [m.to],
          subject: m.subject,
          text: m.text,
          html: m.html,
          ...(m.replyTo ? { reply_to: m.replyTo } : {}),
          ...(m.headers && Object.keys(m.headers).length ? { headers: m.headers } : {}),
          tags: [{ name: "stream", value: m.stream === "coach" ? "coach" : "account" }],
        },
        m.key ? { "Idempotency-Key": String(m.key).slice(0, 200) } : null,
      );
      return { id: String(j.id || "") };
    },
    async domainAdd(name) {
      // Ireland, and no tracking of opens or clicks
      return resendDomain(await call("POST", "/domains", { name, region: "eu-west-1", open_tracking: false, click_tracking: false }));
    },
    async domainGet(ref) {
      return resendDomain(await call("GET", "/domains/" + encodeURIComponent(ref)));
    },
    async domainCheck(ref) {
      await call("POST", "/domains/" + encodeURIComponent(ref) + "/verify");
      return resendDomain(await call("GET", "/domains/" + encodeURIComponent(ref)));
    },
    async domainDrop(ref) {
      await call("DELETE", "/domains/" + encodeURIComponent(ref));
    },
    /** a delivery notice, checked against its signature. Null when it is not genuine or not one we use */
    async event(headers, raw, now) {
      const secret = String(env.MAIL_WEBHOOK_SECRET || "");
      const id = headers["svix-id"],
        ts = headers["svix-timestamp"],
        sigs = String(headers["svix-signature"] || "");
      if (!secret || !id || !ts || !sigs) return null;
      if (!(Math.abs(now / 1000 - Number(ts)) <= 300)) return null;
      let k;
      try {
        k = await crypto.subtle.importKey("raw", unb64(secret.replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      } catch (_e) {
        return null;
      }
      const want = b64(await crypto.subtle.sign("HMAC", k, enc.encode(`${id}.${ts}.${raw}`)));
      const ok = sigs.split(" ").some((s) => {
        const [v, sig] = s.split(",");
        return v === "v1" && !!sig && same(sig, want);
      });
      if (!ok) return null;
      let j;
      try {
        j = JSON.parse(raw);
      } catch (_e) {
        return null;
      }
      const d = (j && j.data) || {},
        what = { "email.delivered": "delivered", "email.bounced": "bounced", "email.complained": "complained" }[j && j.type];
      if (!what) return { what: "other" };
      return {
        what,
        id: String(d.email_id || ""),
        email: Array.isArray(d.to) ? String(d.to[0] || "") : String(d.to || ""),
        // only a bounce the service calls permanent means the address does not exist
        hard: what === "bounced" && !!d.bounce && d.bounce.type === "Permanent",
      };
    },
  };
}

const DRIVERS = { resend };

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ fetch: typeof fetch }} deps
 */
export function makeMailer(env, deps) {
  const name = String(env.MAIL_PROVIDER || (env.RESEND_API_KEY ? "resend" : "")).toLowerCase(),
    make = DRIVERS[name],
    driver = make ? make(env, deps) : null,
    from = parseFrom(env.EMAIL_FROM),
    shared = domainOkOwn(env.EMAIL_COACH_DOMAIN),
    on = !!(driver && driver.on && from);
  const off = async () => {
    throw new Error("email_off");
  };
  return {
    /** the key and the account sender are both in */
    on,
    provider: on ? name : "",
    /** the account stream's sender */
    from,
    /** the domain of the shared address coaches send from; "" until it is set */
    shared: on ? shared : "",
    hooks: !!(on && env.MAIL_WEBHOOK_SECRET),
    send: on ? (m) => driver.send(m) : off,
    domainAdd: on ? (n) => driver.domainAdd(n) : off,
    domainGet: on ? (r) => driver.domainGet(r) : off,
    domainCheck: on ? (r) => driver.domainCheck(r) : off,
    domainDrop: on ? (r) => driver.domainDrop(r) : off,
    event: on ? (h, raw, now) => driver.event(h, raw, now) : async () => null,
  };
}
/** Ember's own shared domain: any real hostname (domainOk refuses Ember's, which is right for a coach only) */
function domainOkOwn(s) {
  const d = String(s || "")
    .trim()
    .toLowerCase();
  return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d) && d.length <= 120 ? d : "";
}
