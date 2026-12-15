// The `page` server function: an enquiry sent from a coach's public page at embertrain.com/<address>.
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

export function createHandler({ enquire, secret, pageKey, now = () => Date.now() }) {
  return async function handle({ method, body, net, key: sent }) {
    if (method === "OPTIONS") return { status: 204, body: null };
    if (method !== "POST") return { status: 405, body: { error: "method" } };
    // only the Worker may call this: it holds the robot checks and gives the visitor's network. Without the key
    // set on both sides nothing is taken, so the form says it could not send
    if (!keyOk(sent, pageKey)) return { status: 403, body: { error: "not_ready" } };
    const b = body && typeof body === "object" ? body : null;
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
    if (!b.s && (utm.source || utm.campaign)) {
      p.utm = {
        source: str(utm.source, 40),
        campaign: str(utm.campaign, 40),
        src: utmSrc(utm.source),
      };
    }
    const day = new Date(now()).toISOString().slice(0, 10);
    const key = await netKey(str(net, 64), secret || "", day);
    try {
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
