// A coach's page drafted by Ember AI from where they already are online (the Marketing rethink, round 1,
// approved by the owner 17 December 2026: "Marketing, rethought: the plan",
// https://claude.ai/artifact/LebR4RnFTfK2BJyNeNRCT3). Two tasks: page_from_profile drafts the whole page from
// screenshots of the coach's profile and posts, the words of a public page they gave (a Linktree, Stan, Beacons
// or website, read first by the `context` function) and anything they typed; page_rewrite rewrites one section.
// The same file runs on the server, before a reply goes back, and in the app, before anything is shown.
//
// The rules that hold:
//   - only the coach's own material is sent, and nothing here is saved or published: the draft opens in the
//     editor, unsaved, for the coach to keep, change or leave
//   - a sentence that promises a result or makes a health claim is taken out and said (claimsIn, as campaigns
//     and the content plan do); a section with nothing left is left empty
//   - no price is ever drafted: an offer's "from" is the coach's own to type, and a figure in a line is dropped
//   - no result, testimonial, client, follower count or qualification is invented: results still need each
//     client's yes, so the draft never holds any
//   - every part says where it came from, from a fixed list, so the editor can say "From your bio"
import { claimsIn } from "./campaign.js";

/** where a part of the draft came from: a fixed list, so a word Ember AI made up is never kept */
export const PAGE_FROM = [
  ["bio", "From your bio"],
  ["post", "From your posts"],
  ["site", "From your link"],
  ["words", "From what you typed"],
  ["ember", "Ember AI’s starter: check it"],
];
/** the most each part may hold, as the page's own fields allow (coach_pages and WP_SECS in webpage.js) */
export const PAGE_MAX = {
  headline: 80,
  sub: 160,
  about: 600,
  who: 400,
  offers: 600,
  how: 800,
  plans: 3,
  planN: 40,
  planL: 120,
  pts: 6,
  pt: 80,
  faqs: 6,
  q: 120,
  a: 400,
};
/** the parts the draft can fill, in the page's order */
export const PAGE_PARTS = ["headline", "sub", "about", "who", "offers", "how", "plans", "faqs"];

// a price, a fee or a sum of money: never drafted
const MONEY_RE = /(?:[€£$]\s?\d|\d\s?(?:euro|eur|gbp|pounds?|quid|dollars?)\b)/i;

const flat = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u0008\u000b-\u001f<>]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, n);

/** the text with every sentence that makes a claim or names a price taken out, and what was taken */
function clean(s, dropped) {
  const keep = [];
  for (const line of String(s || "").split("\n")) {
    const ok = [];
    for (const p of line.split(/(?<=[.!?])\s+/)) {
      const c = claimsIn(p);
      if (c.length) dropped.push(c[0].w);
      else if (MONEY_RE.test(p)) dropped.push("a price");
      else ok.push(p);
    }
    keep.push(ok.join(" ").trim());
  }
  return keep.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
const fromOf = (v) => (PAGE_FROM.some((f) => f[0] === v) ? v : "ember");

function parse(raw) {
  if (raw && typeof raw === "object") return raw;
  const s = String(raw || ""),
    a = s.indexOf("{"),
    b = s.lastIndexOf("}");
  try {
    return JSON.parse(a >= 0 && b > a ? s.slice(a, b + 1) : s);
  } catch (_e) {
    return null;
  }
}

/**
 * The whole page, as Ember AI drafted it, made safe.
 * @param {unknown} raw
 * @returns {{ page: Record<string, any>, from: Record<string, string>, dropped: string[], missed: string[] } | null}
 */
export function pageDraftCheck(raw) {
  const j = /** @type {any} */ (parse(raw));
  if (!j || typeof j !== "object" || typeof j.page !== "object" || !j.page) return null;
  const dropped = [],
    p = j.page,
    page = {},
    from = {};
  const said = j.from && typeof j.from === "object" ? j.from : {};
  for (const k of ["headline", "sub", "about", "who", "offers", "how"]) {
    let v = flat(clean(p[k], dropped), PAGE_MAX[k]);
    if (k === "headline" || k === "sub") v = v.replace(/\n+/g, " ");
    if (v) {
      page[k] = v;
      from[k] = fromOf(said[k]);
    }
  }
  const plans = [];
  for (const o of Array.isArray(p.plans) ? p.plans : []) {
    if (!o || typeof o !== "object" || plans.length >= PAGE_MAX.plans) continue;
    const n = flat(clean(o.n, dropped), PAGE_MAX.planN).replace(/\n/g, " ");
    if (!n) continue;
    plans.push({
      n,
      l: flat(clean(o.l, dropped), PAGE_MAX.planL).replace(/\n/g, " "),
      pts: (Array.isArray(o.pts) ? o.pts : [])
        .map((x) => flat(clean(x, dropped), PAGE_MAX.pt).replace(/\n/g, " "))
        .filter(Boolean)
        .slice(0, PAGE_MAX.pts),
      // the price is the coach's own to type: never drafted
      from: "",
    });
  }
  if (plans.length) {
    page.plans = plans;
    from.plans = fromOf(said.plans);
  }
  const faqs = [];
  for (const f of Array.isArray(p.faqs) ? p.faqs : []) {
    if (!f || typeof f !== "object" || faqs.length >= PAGE_MAX.faqs) continue;
    const q = flat(clean(f.q, dropped), PAGE_MAX.q).replace(/\n/g, " "),
      a = flat(clean(f.a, dropped), PAGE_MAX.a);
    if (q) faqs.push({ q, a });
  }
  if (faqs.length) {
    page.faqs = faqs;
    from.faqs = fromOf(said.faqs);
  }
  if (!Object.keys(page).length && !dropped.length) return null;
  const missed = (Array.isArray(j.missed) ? j.missed : [])
    .map((m) => flat(m, 120).replace(/\n/g, " "))
    .filter(Boolean)
    .slice(0, 4);
  return { page, from, dropped: [...new Set(dropped)].slice(0, 5), missed };
}

/** The ways a section can be rewritten, each a plain instruction. */
export const REWRITE_HOW = [
  ["shorter", "Shorter"],
  ["warmer", "Warmer"],
  ["direct", "More direct"],
];

/**
 * One section rewritten, made safe the same way.
 * @param {unknown} raw
 * @param {number} max the section's own length
 * @returns {{ text: string, dropped: string[] } | null}
 */
export function pageRewriteCheck(raw, max = 800) {
  const j = /** @type {any} */ (parse(raw));
  if (!j || typeof j !== "object" || typeof j.text !== "string") return null;
  const dropped = [],
    text = flat(clean(j.text, dropped), Math.max(40, Math.min(800, Number(max) || 800)));
  if (!text && !dropped.length) return null;
  return { text, dropped: [...new Set(dropped)].slice(0, 5) };
}
