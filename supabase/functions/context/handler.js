// The `context` server function: read the words of a link a coach gave as part of "Bring what you already
// use" (coach onboarding round 2, owner's approval 3 December 2026), so Ember AI can say what is in it.
//
// It reads only what anyone with the link can read. It never signs in anywhere, never sends a cookie or a
// password, and never follows a link to a sign-in page: a Google file that is not shared as "Anyone with the
// link" answers `private`, and the coach is told how to share it or to download it instead.
//
// What it knows how to read:
//   - a Google Sheet (asked for as CSV), a Google Doc (asked for as plain text)
//   - a Google Form (the questions are in the page's own data; they come back as lines of text)
//   - any other public page: its words, with scripts, styles and markup taken out
// Only words come back: no pictures, no markup, at most MAX_TEXT characters.
//
// The same care as the `recipe` function about which addresses are fetched (publicUrl: https, a public DNS
// name, the standard port, every redirect checked, only a few followed), and each read counts as one of the
// person's daily uses. No Claude involved here.

import { publicUrl, plain, AGENT, MAX_BYTES } from "../recipe/handler.js";

export const MAX_TEXT = 60000;
const MAX_HOPS = 5;
const DAILY_USES_FALLBACK = 150; // a coach's desk allowance when the database cannot say (ai-limits.js)
const SIGN_IN = /^(accounts\.google\.com|login\.microsoftonline\.com|www\.dropbox\.com\/login)/;

/**
 * The address to ask for, for the kinds of link that have a plainer form than their page.
 * @param {URL} u
 * @returns {{ url: URL, kind: 'sheet' | 'doc' | 'gform' | 'page' }}
 */
export function linkPlan(u) {
  const host = u.hostname.toLowerCase(),
    m = /^\/(spreadsheets|document|forms)\/(?:u\/\d+\/)?d\/(e\/)?([A-Za-z0-9_-]{10,})/.exec(u.pathname);
  if (host === "docs.google.com" && m) {
    const [, what, pub, id] = m;
    if (what === "spreadsheets") {
      const gid = /[#&?]gid=(\d+)/.exec(u.search + u.hash);
      return {
        kind: "sheet",
        url: new URL(
          `https://docs.google.com/spreadsheets/d/${pub || ""}${id}/${pub ? "pub?output=csv" : "export?format=csv"}${gid ? "&gid=" + gid[1] : ""}`,
        ),
      };
    }
    if (what === "document")
      return {
        kind: "doc",
        url: new URL(
          `https://docs.google.com/document/d/${pub || ""}${id}/${pub ? "pub" : "export?format=txt"}`,
        ),
      };
    return {
      kind: "gform",
      url: new URL(`https://docs.google.com/forms/d/${pub || ""}${id}/viewform`),
    };
  }
  return { kind: host === "forms.gle" ? "gform" : "page", url: u };
}

/** A Google Form's questions as lines of text, from the data the page carries, or '' when it has none. */
export function googleFormText(html) {
  const m = /FB_PUBLIC_LOAD_DATA_\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/.exec(String(html || ""));
  if (!m) return "";
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch (e) {
    return "";
  }
  const info = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : null;
  if (!info || !Array.isArray(info[1])) return "";
  const KIND = {
    0: "short answer",
    1: "long answer",
    2: "choose one",
    3: "choose one",
    4: "choose several",
    5: "scale",
    7: "grid",
    9: "date",
    10: "time",
    18: "rating",
  };
  const out = [];
  const title = plain(info[8] || data[3] || "", 120);
  if (title) out.push("Form: " + title);
  if (info[0]) out.push(plain(info[0], 600));
  let n = 0;
  for (const it of info[1]) {
    if (!Array.isArray(it)) continue;
    const text = plain(it[1] || "", 300),
      type = it[3];
    if (type === 8) {
      if (text) out.push("\n" + text); // a section heading
      continue;
    }
    if (type === 6 || type === 11 || type === 12 || !text) continue; // text blocks, pictures, videos
    const spec = Array.isArray(it[4]) && Array.isArray(it[4][0]) ? it[4][0] : [],
      opts = (Array.isArray(spec[1]) ? spec[1] : [])
        .map((o) => plain(Array.isArray(o) ? o[0] : "", 80))
        .filter(Boolean)
        .slice(0, 12),
      required = spec[2] === 1 || spec[2] === true;
    out.push(
      `${++n}. ${text}${required ? " (required)" : ""} [${KIND[type] || "answer"}${
        type === 5 && opts.length ? " " + opts[0] + " to " + opts[opts.length - 1] : ""
      }]${opts.length && type !== 5 ? "\n   Choices: " + opts.join(" | ") : ""}`,
    );
    if (n >= 80) break;
  }
  return n ? out.join("\n") : "";
}

/** The words of a web page: no scripts, styles or markup; headings, paragraphs and list lines on their own lines. */
export function pageText(html) {
  const s = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ");
  return s
    .split("\n")
    .map((l) => plain(l, 2000))
    .filter(Boolean)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
const titleOf = (html) => plain((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html || "")) || [])[1] || "", 80);

async function readStart(res) {
  if (!res.body || !res.body.getReader) return (await res.text()).slice(0, MAX_BYTES);
  const reader = res.body.getReader(),
    parts = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(size, MAX_BYTES));
  let at = 0;
  for (const p of parts) {
    const take = p.subarray(0, all.length - at);
    all.set(take, at);
    at += take.length;
  }
  return new TextDecoder().decode(all);
}

const fail = (status, code, message) => ({ status, body: { error: { code, message } } });

/**
 * @param {{ whoIs: Function, fetch: typeof fetch, callsToday: Function, record: Function, limit: number | ((userId: string) => Promise<number>), today?: () => string }} deps
 */
export function createHandler({
  whoIs,
  fetch: send,
  callsToday,
  record,
  limit,
  today = () => new Date().toISOString().slice(0, 10),
}) {
  return async function handle({ token, body }) {
    const user = token ? await whoIs(token) : null;
    if (!user) return fail(401, "session_expired", "Sign in again.");
    const asked = publicUrl(body && body.url);
    if (!asked) return fail(400, "not_a_link", "That is not a web address this can read.");
    const day = today();
    const max = typeof limit === "function" ? await Promise.resolve(limit(user.id)).catch(() => DAILY_USES_FALLBACK) : limit;
    if ((await callsToday(user.id, day)) >= max) return fail(429, "personal_limit", "Daily allowance reached.");
    await record(user.id, day); // counted before the page is asked for, whatever comes back
    const plan = linkPlan(asked);
    let url = plan.url,
      res;
    try {
      for (let hop = 0; ; hop++) {
        res = await send(url.href, {
          redirect: "manual",
          headers: { "User-Agent": AGENT, Accept: "text/html,text/plain,text/csv,application/xhtml+xml" },
          signal: AbortSignal.timeout(9000),
        });
        if (res.status < 300 || res.status >= 400) break;
        const next = publicUrl(res.headers.get("location"), url.href);
        if (res.body) res.body.cancel().catch(() => {});
        // a file that is not shared with everyone sends its visitors to a sign-in page: never followed
        if (next && SIGN_IN.test(next.hostname + next.pathname))
          return fail(403, "private", "That link is not open to everyone.");
        if (!next || hop >= MAX_HOPS) return fail(502, "page_unreachable", "That page could not be read.");
        url = next;
      }
    } catch (e) {
      return fail(502, "page_unreachable", "That page could not be reached.");
    }
    if (res.status === 401 || res.status === 403)
      return plan.kind === "page"
        ? fail(502, "page_refused", "That site does not allow its pages to be read this way.")
        : fail(403, "private", "That link is not open to everyone.");
    if (res.status === 429) return fail(502, "page_refused", "That site does not allow its pages to be read this way.");
    if (res.status !== 200) return fail(502, "page_unreachable", "That page could not be read.");
    const type = (res.headers.get("content-type") || "").toLowerCase();
    if (!/html|text\/plain|text\/csv|application\/csv/.test(type))
      return fail(415, "not_text", "That link is not a page of words.");
    const raw = await readStart(res).catch(() => "");
    let text = "",
      title = "";
    if (/html/.test(type)) {
      title = titleOf(raw);
      if (plan.kind === "gform" || /docs\.google\.com$/.test(url.hostname)) text = googleFormText(raw);
      // a Google page that is not the file itself is its sign-in or "you need access" page
      if (!text && plan.kind !== "page" && /ServiceLogin|accounts\.google\.com|You need (access|permission)/i.test(raw))
        return fail(403, "private", "That link is not open to everyone.");
      if (!text) text = pageText(raw);
    } else
      text = raw
        .replace(/^﻿/, "")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
        .trim();
    if (text.replace(/\s+/g, "").length < 40) return fail(422, "empty", "No words could be read from that link.");
    return {
      status: 200,
      body: {
        text: text.slice(0, MAX_TEXT),
        more: text.length > MAX_TEXT,
        title,
        kind: plan.kind,
        site: asked.hostname.replace(/^www\./, ""),
      },
    };
  };
}
