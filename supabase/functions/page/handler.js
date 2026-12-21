// The `page` server function: an enquiry sent from a coach's public page at embertrain.com/<address>, a send
// from one of the coach's lead magnets or forms on their own (embertrain.com/<address>/<code>), and a download
// by the seven-day key a magnet gives (embertrain.com/_d/<key>).
// The site's Worker posts the form here, with a key only it holds (PAGE_KEY); this checks it, scrambles the network address for the hourly limit and
// asks the database (coach_page_enquire, server only), which makes the lead through the Sales area's function,
// records consent through the email area's and queues one confirmation. Nothing about the visitor is kept here.

// where a visitor came from, by the name another site puts in utm_source, as one of Sales' source keys
const UTM = [
  ["ig", /^(ig|insta|instagram)/],
  ["tt", /^(tt|tiktok)/],
  ["fb", /^(fb|facebook|meta)/],
  ["yt", /^(yt|youtube)/],
  ["wa", /^(wa|whatsapp)/],
  ["li", /^(li|linkedin)/],
  ["email", /^(email|newsletter|mail)/],
  ["search", /^(google|bing|duckduckgo|search)/],
  ["qr", /^qr/],
];
export function utmSrc(source) {
  const s = String(source || "")
    .trim()
    .toLowerCase();
  if (!s) return "";
  const hit = UTM.find(([, re]) => re.test(s));
  return hit ? hit[0] : "other";
}

const KNOWN = new Set([
  "not_found",
  "closed",
  "no_name",
  "bad_name",
  "no_email",
  "too_many",
  "sales_off",
  "gone",
  "not_open",
]);
const str = (v, n) =>
  String(v ?? "")
    .trim()
    .slice(0, n);

// one key a day, from a secret the visitor never sees: the same network gives the same scramble for the day,
// and nothing can turn it back into the address
export async function netKey(net, secret, day) {
  if (!net) return "";
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`${secret}|${day}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(net)),
  );
  return [...sig.slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// the key the Worker sends (PAGE_KEY, a secret of the project and of the Worker): compared in full whatever matches
export function keyOk(sent, want) {
  const a = String(sent || "");
  const b = String(want || "");
  if (!b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// a form's answers: one per question, in its order, each cut to 400 (the database checks them against the form)
export function answersOf(v) {
  if (!Array.isArray(v)) return undefined;
  return v.slice(0, 5).map((a) => str(typeof a === "string" ? a : "", 400));
}

// what another app sends to a coach's address: a name and email, a phone, an Instagram name and up to five
// question-and-answer pairs. Field names are read the way Zapier, Make and form builders tend to write them.
const pick = (b, names) => {
  for (const n of names) if (b[n] != null && b[n] !== "") return b[n];
  return "";
};
export function hookLead(b) {
  const name = str(pick(b, ["name", "full_name", "fullName"]), 80);
  let first = str(pick(b, ["first", "first_name", "firstName", "given_name"]), 40);
  let last = str(pick(b, ["last", "last_name", "lastName", "family_name", "surname"]), 40);
  if (!first && name) {
    const parts = name.split(/\s+/);
    first = str(parts.shift(), 40);
    if (!last) last = str(parts.join(" "), 40);
  }
  const p = {
    first,
    last,
    email: str(pick(b, ["email", "email_address", "emailAddress", "Email"]), 120),
    phone: str(pick(b, ["phone", "phone_number", "phoneNumber", "mobile"]), 24),
    ig: str(pick(b, ["ig", "instagram", "instagram_handle"]), 40).replace(/^@/, ""),
  };
  // answers: a list of {q, a} (or {question, answer}); anything else is left out
  const raw = Array.isArray(b.answers) ? b.answers : [];
  const answers = [];
  for (const x of raw.slice(0, 10)) {
    if (!x || typeof x !== "object") continue;
    const q = str(x.q ?? x.question, 120);
    const a = str(x.a ?? x.answer, 400);
    if (q && a && answers.length < 5) answers.push({ q, a });
  }
  if (answers.length) p.answers = answers;
  return p;
}

export function createHandler({
  enquire,
  take,
  download,
  hook,
  quiz,
  secret,
  pageKey,
  now = () => Date.now(),
}) {
  return async function handle({ method, body, net, key: sent }) {
    if (method === "OPTIONS") return { status: 204, body: null };
    if (method !== "POST") return { status: 405, body: { error: "method" } };
    // only the Worker may call this: it holds the robot checks and gives the visitor's network. Without the key
    // set on both sides nothing is taken, so the form says it could not send
    const b = body && typeof body === "object" ? body : null;
    // "is the key in place?" (the admin's switch-on list asks through the Worker): two yes-or-no answers, never
    // the key, and nothing else is done for this request
    if (b && b.ask === "key")
      return { status: 200, body: { has: !!pageKey, match: keyOk(sent, pageKey) } };
    if (!keyOk(sent, pageKey)) return { status: 403, body: { error: "not_ready" } };
    // a download: the key is all there is; the answer is a short-lived link to the file, or gone
    if (b && typeof b.download === "string") {
      const k = b.download.trim().toLowerCase();
      if (!/^[0-9a-f]{36}$/.test(k) || !download)
        return { status: 404, body: { error: "gone" } };
      try {
        const out = await download(k);
        return out && out.url
          ? { status: 200, body: { ok: true, url: out.url, name: out.name } }
          : { status: 404, body: { error: "gone" } };
      } catch (e) {
        console.error("page: download failed", String(e?.message || ""));
        return { status: 500, body: { error: "failed" } };
      }
    }
    // another app's send to a coach's address (embertrain.com/_in/<key>): the key is the coach's, 36 characters
    if (b && typeof b.hook === "string") {
      const k = b.hook.trim().toLowerCase();
      if (!/^[0-9a-f]{36}$/.test(k) || !hook)
        return { status: 404, body: { error: "gone" } };
      const lead = hookLead(b.lead && typeof b.lead === "object" ? b.lead : {});
      const day = new Date(now()).toISOString().slice(0, 10);
      const nk = await netKey(str(net, 64), secret || "", day);
      try {
        await hook(k, lead, nk);
        return { status: 200, body: { ok: true } };
      } catch (e) {
        const m = String(e?.message || "");
        const code = [...KNOWN].find((x) => m.includes(x));
        if (!code) console.error("page: hook failed", m);
        // a status another app's retry rules read: gone stops, too many and not open yet are tried again later
        return {
          status:
            code === "gone" ? 404 : code === "too_many" ? 429 : code === "not_open" ? 503 : code ? 422 : 500,
          body: { error: code || "failed" },
        };
      }
    }
    const slug = str(b?.slug, 40).toLowerCase();
    if (!b || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug))
      return { status: 400, body: { error: "bad_request" } };
    const utm = b.utm && typeof b.utm === "object" ? b.utm : {};
    const p = {
      first: str(b.first, 40),
      last: str(b.last, 40),
      email: str(b.email, 120),
      phone: str(b.phone, 24),
      note: str(b.note, 800),
      heard: str(b.heard, 12),
      news: b.news === true,
      s: str(b.s, 24).toLowerCase(),
      by: str(b.by, 40),
      tz: str(b.tz, 40),
    };
    // a team's page: which of its coaches (the database keeps it only when it names one the page lists)
    const which = str(b.which, 40);
    if (which) p.which = which;
    if (!b.s && (utm.source || utm.campaign)) {
      p.utm = {
        source: str(utm.source, 40),
        campaign: str(utm.campaign, 40),
        src: utmSrc(utm.source),
      };
    }
    const code = str(b.code, 40).toLowerCase();
    if (code && !/^[a-z0-9][a-z0-9-]{1,39}$/.test(code))
      return { status: 400, body: { error: "bad_request" } };
    if (code) {
      // a magnet's or a form's send: no note and no "how did you hear", answers for a form
      delete p.note;
      delete p.heard;
      delete p.by;
      delete p.which;
      const a = answersOf(b.answers);
      if (a) p.answers = a;
    }
    const day = new Date(now()).toISOString().slice(0, 10);
    const key = await netKey(str(net, 64), secret || "", day);
    try {
      if (code) {
        const out = await take(slug, code, p, key);
        const res = {
          ok: true,
          first: out?.first || p.first,
          kind: out?.kind === "magnet" ? "magnet" : "form",
        };
        if (out?.key) res.key = String(out.key);
        // a quiz's result, counted by the database from the answers; a quiz that cannot say gives none
        if (res.kind === "form" && quiz && p.answers) {
          try {
            const r = await quiz(slug, code, p.answers);
            if (r && r.t) res.result = { t: str(r.t, 60), x: str(r.x, 400) };
          } catch (e) {
            console.error("page: quiz result failed", String(e?.message || ""));
          }
        }
        return { status: 200, body: res };
      }
      const out = await enquire(slug, p, key);
      return { status: 200, body: { ok: true, first: out?.first || p.first } };
    } catch (e) {
      const m = String(e?.message || "");
      const code = [...KNOWN].find((k) => m.includes(k));
      if (!code) console.error("page: enquire failed", m);
      return {
        status: code === "not_found" ? 404 : code ? 422 : 500,
        body: { error: code || "failed" },
      };
    }
  };
}
