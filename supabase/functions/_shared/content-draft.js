// Ideas for a coach's content plan, as Ember AI drafts them (Marketing round 2, B4). The same file runs on the
// server, before a reply goes back, and in the app, before anything is shown. A sentence that promises a
// result or makes a health claim is taken out and said; an idea with nothing left is dropped. Nothing here is
// posted anywhere: an idea opens unsaved, for the coach to keep, change or leave.
import { claimsIn } from "./campaign.js";

/** where a piece is for: a fixed list, so a word Ember AI made up is never kept */
export const CONTENT_PLATFORMS = [
  ["ig", "Instagram"],
  ["tt", "TikTok"],
  ["fb", "Facebook"],
  ["yt", "YouTube"],
  ["li", "LinkedIn"],
  ["email", "Email"],
  ["other", "Somewhere else"],
];
export const CONTENT_MAX = { title: 80, hook: 160, caption: 1200, ideas: 5 };

const flat = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u0008\u000b-\u001f<>]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, n);

/**
 * @param {unknown} raw Ember AI's reply: JSON, or text holding JSON
 * @returns {{ ideas: Array<{ title: string, platform: string, hook: string, caption: string }>, dropped: string[] } | null}
 */
export function contentDraftCheck(raw) {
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
  if (!j || typeof j !== "object" || !Array.isArray(/** @type {any} */ (j).ideas)) return null;
  const dropped = [],
    safe = (s) => {
      // sentence by sentence and line by line, so one promise does not lose the caption
      const keep = [];
      for (const line of String(s || "").split("\n")) {
        const ok = [];
        for (const p of line.split(/(?<=[.!?])\s+/)) {
          const c = claimsIn(p);
          if (c.length) dropped.push(c[0].w);
          else ok.push(p);
        }
        keep.push(ok.join(" ").trim());
      }
      return keep
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    },
    ideas = [];
  for (const x of /** @type {any} */ (j).ideas) {
    if (!x || typeof x !== "object" || ideas.length >= CONTENT_MAX.ideas) continue;
    const title = flat(safe(x.title), CONTENT_MAX.title).replace(/\n/g, " "),
      hook = flat(safe(x.hook), CONTENT_MAX.hook).replace(/\n/g, " "),
      caption = flat(safe(x.caption), CONTENT_MAX.caption),
      platform = CONTENT_PLATFORMS.some((p) => p[0] === x.platform) ? x.platform : "other";
    if (!title || (!hook && !caption)) continue;
    ideas.push({ title, platform, hook, caption });
  }
  return ideas.length || dropped.length ? { ideas, dropped: [...new Set(dropped)].slice(0, 5) } : null;
}
