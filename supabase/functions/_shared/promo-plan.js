// A promotion planned by Ember AI (the simpler Marketing): a few posts and, where the coach's email is on, one
// email. The same file runs on the server, before a reply goes back, and in the app, before anything is kept. A
// sentence that promises a result or makes a health claim is taken out and said. Nothing here goes out: each
// piece lands on the coach's calendar as a draft for them to check.
import { claimsIn } from "./campaign.js";

export const PROMO_MAX = { posts: 4, title: 80, words: 900, subject: 60, preview: 120, email: 1500 };

const flat = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u0008\u000b-\u001f<>]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, n);

/**
 * @param {unknown} raw Ember AI's reply: JSON, or text holding JSON
 * @returns {{ posts: Array<{ k: 'post' | 'story', title: string, words: string }>, email: { subject: string, preview: string, words: string } | null, dropped: string[] } | null}
 */
export function promoPlanCheck(raw) {
  /** @type {any} */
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
  if (!j || typeof j !== "object" || !Array.isArray(j.posts)) return null;
  const dropped = [],
    safe = (s) =>
      String(s || "")
        .split("\n")
        .map((line) =>
          line
            .split(/(?<=[.!?])\s+/)
            .filter((p) => {
              const c = claimsIn(p);
              if (c.length) dropped.push(c[0].w);
              return !c.length;
            })
            .join(" ")
            .trim(),
        )
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    posts = [];
  for (const x of j.posts) {
    if (!x || typeof x !== "object" || posts.length >= PROMO_MAX.posts) continue;
    const words = flat(safe(x.words), PROMO_MAX.words),
      title = flat(safe(x.title), PROMO_MAX.title).replace(/\n/g, " ") || words.split(/[.!?\n]/)[0].slice(0, 60);
    if (!title || !words) continue;
    posts.push({ k: x.k === "story" ? "story" : "post", title, words });
  }
  const e = j.email && typeof j.email === "object" ? j.email : null,
    email = e
      ? {
          subject: flat(safe(e.subject), PROMO_MAX.subject).replace(/\n/g, " "),
          preview: flat(safe(e.preview), PROMO_MAX.preview).replace(/\n/g, " "),
          words: flat(safe(e.words), PROMO_MAX.email),
        }
      : null;
  if (!posts.length) return dropped.length ? { posts, email: null, dropped: [...new Set(dropped)].slice(0, 5) } : null;
  return { posts, email: email && email.subject && email.words ? email : null, dropped: [...new Set(dropped)].slice(0, 5) };
}
