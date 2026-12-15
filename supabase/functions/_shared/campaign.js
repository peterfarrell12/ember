// A campaign's words, laid out. One file for the two places that draw one: the `mail` server function, which
// makes the email, and the coach's app, which shows the same thing beside the editor before anything is sent.
//
// A campaign is a short list of blocks, never HTML:
//   { t: 'h', x }             a heading
//   { t: 'p', x }             text; a blank line starts a new paragraph, an https address becomes a link
//   { t: 'btn', x, u }        a button: its words and where it goes (an https address, or a link field)
//   { t: 'img', p, alt }      a picture the coach uploaded for an email (its path in the `mail-pictures` bucket)
//   { t: 'hr' }               a line between two parts
// Every word is escaped here, so nothing a coach types, and nothing a person's name holds, can become markup.
//
// Four fields are filled in for each person, and no other:
//   {first_name}    the person's first name, or the coach's fallback word ("there")
//   {coach_name}    the coach's from name
//   {page_link}     the coach's page on embertrain.com, once it has an address
//   {booking_link}  the coach's booking link, once they have set one
// A field is a name and two links: never a weight, a food, a training figure or anything about health.
//
// The sentences in CHECK_SAY were drafted for the owner and a solicitor to check.

export const FIELDS = ["first_name", "coach_name", "page_link", "booking_link"];
export const FIELD_NAMES = {
  first_name: "First name",
  coach_name: "Your name",
  page_link: "Your page",
  booking_link: "Booking link",
};
export const LINK_FIELDS = ["page_link", "booking_link"];
export const BLOCK_KINDS = ["h", "p", "btn", "img", "hr"];
export const MAX_BLOCKS = 40;
export const MAX = {
  h: 120,
  p: 3000,
  btn: 40,
  u: 300,
  alt: 120,
  subject: 90,
  preview: 120,
  fallback: 30,
};
/** a picture's path: the coach's own folder, then a plain file name */
export const PIC_PATH =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]{1,80}\.(?:jpe?g|png)$/;
const HTTPS = /^https:\/\/[^\s<>"'{}]+$/;
const FIELD = /\{([a-z_]{1,20})\}/g;

const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const flat = (s, max) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
const words = (s, max) =>
  String(s == null ? "" : s)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .slice(0, max);

/**
 * Blocks as this file will draw them: known kinds only, each within its length, nothing else kept.
 * @param {unknown} blocks
 * @returns {Array<{ t: string, x?: string, u?: string, p?: string, alt?: string }>}
 */
export function cleanBlocks(blocks) {
  const out = [];
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || typeof b !== "object" || out.length >= MAX_BLOCKS) continue;
    if (b.t === "h") out.push({ t: "h", x: flat(b.x, MAX.h) });
    else if (b.t === "p") out.push({ t: "p", x: words(b.x, MAX.p) });
    else if (b.t === "btn")
      out.push({ t: "btn", x: flat(b.x, MAX.btn), u: flat(b.u, MAX.u) });
    else if (b.t === "img")
      out.push({
        t: "img",
        p: PIC_PATH.test(String(b.p || "")) ? String(b.p) : "",
        alt: flat(b.alt, MAX.alt),
      });
    else if (b.t === "hr") out.push({ t: "hr" });
  }
  return out;
}

/**
 * What the four fields hold for one person.
 * @param {{ coach?: string, slug?: string | null, book?: string | null, fallback?: string }} body
 * @param {string} first the person's first name, '' when it is not known
 * @param {string} siteUrl where coaches' pages live, such as https://embertrain.com
 */
export function fieldsFor(body, first, siteUrl) {
  const b = body || {},
    slug = /^[a-z0-9][a-z0-9-]{1,60}$/.test(String(b.slug || ""))
      ? String(b.slug)
      : "",
    book = HTTPS.test(String(b.book || "")) ? String(b.book) : "";
  return {
    first_name: flat(first, 40) || flat(b.fallback, MAX.fallback) || "there",
    coach_name: flat(b.coach, 60),
    page_link:
      slug && siteUrl ? String(siteUrl).replace(/\/+$/, "") + "/" + slug : "",
    booking_link: book,
  };
}

/** the fields in a piece of text, filled in; a name in braces that is not a field is left as typed */
export function fill(text, f) {
  return String(text == null ? "" : text).replace(FIELD, (m, k) =>
    FIELDS.includes(k) ? String((f && f[k]) || "") : m,
  );
}
/** every name in braces a piece of text uses */
export function fieldsIn(text) {
  const out = [];
  for (const m of String(text || "").matchAll(FIELD))
    if (!out.includes(m[1])) out.push(m[1]);
  return out;
}
/** where a button goes for this person: an https address, or '' when it has nowhere to go */
export function buttonUrl(u, f) {
  const raw = String(u || "").trim(),
    m = /^\{([a-z_]+)\}$/.exec(raw),
    url = m
      ? LINK_FIELDS.includes(m[1])
        ? String((f && f[m[1]]) || "")
        : ""
      : raw;
  return HTTPS.test(url) ? url : "";
}

const P = 'style="margin:0 0 12px;font-size:15px;line-height:1.5"';
const para = (x, f) =>
  words(fill(x, f), 6000)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
const linked = (escaped) =>
  escaped.replace(
    /https:\/\/[^\s<]+[^\s<.,;:!?)]/g,
    (u) => `<a href="${u}" style="color:#c2410c">${u}</a>`,
  );

/**
 * The card of the email: the blocks as HTML for one person.
 * @param {unknown} blocks
 * @param {Record<string, string>} f from fieldsFor
 * @param {string} picBase the public address of the `mail-pictures` bucket, no slash at the end
 */
export function blocksHtml(blocks, f, picBase) {
  return cleanBlocks(blocks)
    .map((b) => {
      if (b.t === "h") {
        const x = flat(fill(b.x, f), 200);
        return x
          ? `<h2 style="margin:0 0 12px;font-size:20px;line-height:1.3;font-weight:700">${esc(x)}</h2>`
          : "";
      }
      if (b.t === "p")
        return para(b.x, f)
          .map((p) => `<p ${P}>${linked(esc(p).replace(/\n/g, "<br>"))}</p>`)
          .join("");
      if (b.t === "btn") {
        const url = buttonUrl(b.u, f),
          x = flat(fill(b.x, f), 80);
        return url && x
          ? `<p style="margin:8px 0 20px"><a href="${esc(url)}" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:12px">${esc(x)}</a></p>`
          : "";
      }
      if (b.t === "img")
        return b.p && picBase
          ? `<p style="margin:0 0 16px"><img src="${esc(picBase + "/" + b.p)}" alt="${esc(b.alt)}" width="432" style="display:block;width:100%;max-width:432px;height:auto;border:0;border-radius:12px"></p>`
          : "";
      return '<hr style="border:0;border-top:1px solid #e4dfd3;margin:16px 0">';
    })
    .join("");
}

/** the same email for a mail app that shows no HTML */
export function blocksText(blocks, f) {
  return cleanBlocks(blocks)
    .map((b) => {
      if (b.t === "h") return flat(fill(b.x, f), 200).toUpperCase();
      if (b.t === "p") return para(b.x, f).join("\n\n");
      if (b.t === "btn") {
        const url = buttonUrl(b.u, f),
          x = flat(fill(b.x, f), 80);
        return url && x ? `${x}: ${url}` : "";
      }
      if (b.t === "img") return b.p && b.alt ? `[Picture: ${b.alt}]` : "";
      return "----";
    })
    .filter(Boolean)
    .join("\n\n");
}

/**
 * One person's email from a campaign: what a coach-stream layout returns (the server adds the footer).
 * @param {{ subject?: string, preview?: string, blocks?: unknown, fallback?: string, coach?: string, slug?: string | null, book?: string | null, brand?: string | null }} body
 * @param {string} first
 * @param {{ siteUrl?: string, picBase?: string, head?: string }} ctx
 * @returns {{ subject: string, head: string, text: string, card: string } | null}
 */
export function campaignMail(body, first, ctx) {
  if (!body || typeof body !== "object") return null;
  const c = ctx || {},
    f = fieldsFor(body, first, c.siteUrl || ""),
    subject = flat(fill(body.subject, f), 150),
    preview = flat(fill(body.preview, f), 200),
    card = blocksHtml(body.blocks, f, c.picBase || ""),
    text = blocksText(body.blocks, f);
  if (!subject || !card) return null;
  // the line a mail app shows beside the subject: in the email, not on the page
  const pre = preview
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#ffffff">${esc(preview)}</div>`
    : "";
  return { subject, head: c.head || f.coach_name, text, card: pre + card };
}

// ---------- the checks before Send ----------
// `stop` cannot be sent as it stands; `warn` is for the coach to read and decide.
export const CHECK_SAY = {
  no_subject: "Give it a subject line.",
  empty: "There is nothing in it yet. Add some text.",
  long_subject: "The subject is long. Many phones show about 40 characters.",
  shout: "The subject is all capitals, which spam filters mark down.",
  bad_field: (n) =>
    `{${n}} is not something Ember can fill in. It would be sent exactly as typed.`,
  no_page:
    "{page_link} is used, but your page has no web address yet. That link would be left out.",
  no_book:
    "{booking_link} is used, but you have not set a booking link on your page. That link would be left out.",
  btn_nowhere: (x) =>
    `The button "${x || "with no words"}" has nowhere to go. Give it a link that starts with https://.`,
  btn_blank: "A button has no words on it.",
  http: "A link starts with http://. Use https://, or mail apps may warn people off it.",
  no_alt:
    "A picture has no description. People whose mail app hides pictures, or who use a screen reader, would get nothing.",
  only_pictures:
    "It is all pictures and no text. Spam filters mark that down, and some people will see nothing.",
  no_first:
    "It never uses the person's first name. That is fine; it is only a note.",
  todo: (w) =>
    `There is still a prompt in square brackets: ${w}. Put your own words in its place.`,
  claim_result: (w) =>
    `"${w}" reads as a promise of a result. Say what you offer, not what someone will lose or gain.`,
  claim_medical: (w) =>
    `"${w}" reads as a medical claim. A coach's email should not say it treats, cures or prevents anything.`,
  claim_urgent: (w) => `"${w}" is the kind of phrase spam filters mark down.`,
};

/** phrases that promise a result, make a medical claim, or trip spam filters: each a pattern and the kind */
const CLAIMS = [
  [/\b(?:guaranteed?|guarantee you)\b/i, "claim_result"],
  [/\blose\s+\d+\s*(?:kg|kilos?|lbs?|pounds?|stone)\b/i, "claim_result"],
  [
    /\b(?:drop|shed)\s+\d+\s*(?:kg|kilos?|lbs?|pounds?|stone|dress sizes?)\b/i,
    "claim_result",
  ],
  [
    /\b\d+\s*(?:kg|kilos?|lbs?|pounds?|stone)\s+in\s+\d+\s+(?:days?|weeks?)\b/i,
    "claim_result",
  ],
  [/\bresults?\s+(?:guaranteed|or your money back)\b/i, "claim_result"],
  [
    /\b(?:cures?|cured|heals?|reverses?|treats?)\s+(?:your\s+)?(?:diabetes|depression|anxiety|arthritis|pcos|ibs|cancer|thyroid|back pain|injur\w+|disease|condition)\b/i,
    "claim_medical",
  ],
  [
    /\b(?:detox|burns? fat fast|melts? fat|boosts? (?:your )?immun\w+|balances? (?:your )?hormones)\b/i,
    "claim_medical",
  ],
  [
    /\b(?:act now|100% free|risk[- ]free|once in a lifetime|click here now)\b/i,
    "claim_urgent",
  ],
  [/!{3,}/, "claim_urgent"],
];
/** the phrases in a piece of text that the claims check picks out: [{ k, w }] */
export function claimsIn(text) {
  const out = [],
    s = String(text || "");
  for (const [re, k] of CLAIMS) {
    const m = re.exec(s);
    if (m && !out.some((o) => o.w.toLowerCase() === m[0].toLowerCase()))
      out.push({ k, w: m[0] });
  }
  return out;
}

/**
 * Everything worth saying about a campaign before it goes.
 * @param {{ subject?: string, preview?: string, blocks?: unknown }} c
 * @param {{ slug?: string | null, book?: string | null }} [have] what the coach's page gives the link fields
 * @returns {Array<{ k: string, level: 'stop' | 'warn' | 'note', say: string }>}
 */
export function campaignChecks(c, have) {
  const out = [],
    add = (k, level, ...a) => {
      if (out.some((o) => o.k === k)) return;
      const s = CHECK_SAY[k];
      out.push({ k, level, say: typeof s === "function" ? s(...a) : s });
    },
    blocks = cleanBlocks(c && c.blocks),
    subject = flat(c && c.subject, 200),
    h = have || {},
    all = [subject, flat(c && c.preview, 200)];
  if (!subject) add("no_subject", "stop");
  const hasText = blocks.some(
    (b) => (b.t === "p" || b.t === "h") && String(b.x || "").trim(),
  );
  if (
    !blocks.some((b) =>
      b.t === "img" ? b.p : b.t !== "hr" && String(b.x || "").trim(),
    )
  )
    add("empty", "stop");
  else if (!hasText) add("only_pictures", "warn");
  if (subject.length > 60) add("long_subject", "warn");
  if (
    subject.length >= 8 &&
    /[A-Z]/.test(subject) &&
    subject === subject.toUpperCase()
  )
    add("shout", "warn");
  for (const b of blocks) {
    if (b.t === "p" || b.t === "h") all.push(b.x || "");
    if (b.t === "btn") {
      all.push(b.x || "");
      const u = String(b.u || "").trim();
      if (!String(b.x || "").trim()) add("btn_blank", "stop");
      if (/^http:\/\//i.test(u)) add("http", "stop");
      else if (!/^\{(?:page_link|booking_link)\}$/.test(u) && !HTTPS.test(u))
        out.push({
          k: "btn_nowhere",
          level: "stop",
          say: CHECK_SAY.btn_nowhere(b.x),
        });
      else if (/^\{/.test(u)) all.push(u);
    }
    if (b.t === "img" && b.p && !b.alt) add("no_alt", "warn");
    if (b.t === "p" && /(^|\s)http:\/\//i.test(b.x || "")) add("http", "warn");
  }
  const text = all.join("\n"),
    used = fieldsIn(text);
  for (const n of used)
    if (!FIELDS.includes(n))
      out.push({ k: "bad_field", level: "warn", say: CHECK_SAY.bad_field(n) });
  if (used.includes("page_link") && !h.slug) add("no_page", "stop");
  if (used.includes("booking_link") && !h.book) add("no_book", "stop");
  // a starter's prompts ("[What is new this month]") are for the coach to write over, never to send
  const todo = /\[[^\]\n]{3,80}\]/.exec(text);
  if (todo)
    out.push({ k: "todo", level: "stop", say: CHECK_SAY.todo(todo[0]) });
  for (const m of claimsIn(text))
    out.push({ k: m.k, level: "warn", say: CHECK_SAY[m.k](m.w) });
  if (hasText && !used.includes("first_name")) add("no_first", "note");
  return out;
}

// ---------- a draft from Ember AI ----------
/**
 * What Ember AI sent back for a campaign, made safe: a subject, a preview line and blocks of the kinds above,
 * with any sentence the claims check picks out taken out of it (and named in `dropped`). A button keeps only a
 * link field: Ember AI never chooses where a link goes. No picture.
 * @param {unknown} raw
 * @returns {{ subject: string, preview: string, blocks: any[], dropped: string[] } | null}
 */
export function campaignDraftCheck(raw) {
  let j = raw;
  if (typeof raw === "string") {
    const a = raw.indexOf("{"),
      b = raw.lastIndexOf("}");
    try {
      j = JSON.parse(a >= 0 && b > a ? raw.slice(a, b + 1) : raw);
    } catch (_e) {
      return null;
    }
  }
  if (!j || typeof j !== "object") return null;
  const dropped = [],
    safe = (s) => {
      // sentence by sentence, so one promise does not lose the paragraph
      const parts = String(s || "").split(/(?<=[.!?])\s+|\n/),
        keep = [];
      for (const p of parts) {
        const c = claimsIn(p);
        if (c.length) dropped.push(c[0].w);
        else keep.push(p);
      }
      return keep.join(" ").trim();
    },
    tidy = (s) =>
      String(s || "").replace(
        /\{(?!(?:first_name|coach_name|page_link|booking_link)\})[^}]*\}/g,
        "",
      );
  const blocks = [];
  for (const b of cleanBlocks(j.blocks)) {
    if (b.t === "img") continue;
    if (b.t === "h") {
      const x = safe(tidy(b.x));
      if (x) blocks.push({ t: "h", x });
    } else if (b.t === "p") {
      const x = String(b.x || "")
        .split(/\n{2,}/)
        .map((p) => safe(tidy(p)))
        .filter(Boolean)
        .join("\n\n");
      if (x) blocks.push({ t: "p", x });
    } else if (b.t === "btn") {
      const x = safe(tidy(b.x)),
        u = /^\{(?:page_link|booking_link)\}$/.test(String(b.u || "").trim())
          ? String(b.u).trim()
          : "{page_link}";
      if (x) blocks.push({ t: "btn", x, u });
    } else blocks.push(b);
  }
  const subject = flat(safe(tidy(j.subject)), MAX.subject);
  if (!blocks.some((b) => b.t === "p")) return null;
  return {
    subject,
    preview: flat(safe(tidy(j.preview)), MAX.preview),
    blocks: blocks.slice(0, 12),
    dropped,
  };
}
