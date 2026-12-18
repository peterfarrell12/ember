// The Ember AI page's agents (build of 18 December 2026, "Ember AI: the research and the improved feature set",
// https://claude.ai/artifact/CJ9cW9JFWXtZKD9eStSqq5): the week's read of the business figures, the month with the
// mentor, and posts from a sales call. The same file runs on the server, before a reply goes back, and in the app,
// before anything is shown.
//
// The rule that matters most: every number in a read must be one Ember counted. A line that carries a number
// that was not sent is taken out, and the read says one was.
// A sentence that promises a result or makes a health claim is taken out too. Nothing here is sent anywhere.
import { claimsIn } from "./campaign.js";

const flat = (s, n) =>
  String(s == null ? "" : s)
    .replace(/[\u0000-\u0008\u000b-\u001f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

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
 * The numbers written in a piece of text, as numbers: "1,200", "€4,200", "58%", "3.5". A number that is part of a
 * word ("Q3", "4th") is left alone; so are the small counting words a sentence needs ("one", "two" are words, not
 * digits).
 * @param {string} text
 * @returns {number[]}
 */
export function numbersIn(text) {
  const out = [],
    re = /(^|[^\w.])(-?\d[\d,]*(?:\.\d+)?)(?![\w])/g;
  let m;
  while ((m = re.exec(String(text || "")))) {
    const v = Number(m[2].replace(/,/g, ""));
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

/**
 * Every number a read may use: exactly the ones sent. The app sends each figure now and before, its target, and
 * the change between the two (as it stands and as a percentage), so "up 3 on last week" passes and an invented
 * "40 enquiries" does not. Nothing is worked out here from pairs of figures, which would let too much through.
 * @param {number[]} given
 */
export function allowedNumbers(given) {
  return new Set(
    given
      .filter((v) => Number.isFinite(v))
      .map((v) => Math.round(Math.abs(v) * 100) / 100),
  );
}
/** a promise about the business ("you will double your income", "this will get you 10 clients") */
export const BIZ_PROMISE =
  /\b(?:you(?:'ll| will)|this will|that will|will (?:surely|definitely))\s+(?:\w+\s+){0,2}(?:double|triple|make|earn|hit|reach|get|guarantee|bring in|land|sign)\b/i;
const near = (allowed, v) => {
  for (const a of allowed)
    if (Math.abs(a - v) <= Math.max(0.5, Math.abs(a) * 0.01)) return true;
  return false;
};
/** a time to set aside in a step ("15 minutes", "twice a week", "at 6pm"): advice, not a figure of the business */
const STEP_TIME =
  /\b\d+(?:[.:]\d+)?\s*(?:min(?:ute)?s?|hours?|hrs?|am|pm|times? a (?:day|week))\b/gi;
/**
 * A line is kept when every number in it is one Ember sent, and nothing in it
 * promises a result or makes a health claim.
 * @param {string} line
 * @param {Set<number>} allowed
 * @param {boolean} [step] a first step, which may say how long or when ("15 minutes at 6pm")
 * @returns {'ok' | 'number' | 'claim'}
 */
export function lineCheck(line, allowed, step = false) {
  if (claimsIn(line).length || BIZ_PROMISE.test(line)) return "claim";
  const nums = step ? String(line || "").replace(STEP_TIME, "") : line;
  for (const v of numbersIn(nums))
    if (!near(allowed, Math.abs(v))) return "number";
  return "ok";
}

export const NUM_MAX = { reasons: 4, line: 240, ask: 200 };

/**
 * Ember AI's read of a week: up to four possible reasons and one question. `given` is every number that was sent.
 * @param {unknown} raw
 * @param {number[]} given
 * @returns {{ reasons: string[], ask: string, left: number } | null}
 */
export function numbersReadCheck(raw, given) {
  const j = parse(raw);
  if (!j || typeof j !== "object" || !Array.isArray(j.reasons)) return null;
  const allowed = allowedNumbers(given || []),
    reasons = [];
  let left = 0;
  for (const r of j.reasons.slice(0, 8)) {
    const t = flat(r, NUM_MAX.line);
    if (!t) continue;
    if (lineCheck(t, allowed) !== "ok") {
      left++;
      continue;
    }
    if (reasons.length < NUM_MAX.reasons) reasons.push(t);
  }
  let ask = flat(j.ask, NUM_MAX.ask);
  if (ask && lineCheck(ask, allowed) !== "ok") {
    left++;
    ask = "";
  }
  return reasons.length || ask || left ? { reasons, ask, left } : null;
}

export const MONTH_MAX = {
  items: 3,
  change: 160,
  figure: 200,
  step: 200,
  measure: 160,
  said: 400,
};

/**
 * The month with the mentor: a few sentences on the month and exactly three things to change, each with the
 * figure behind it, a first step and how to measure it. A part that fails the check is left out and counted.
 * @param {unknown} raw
 * @param {number[]} given
 * @returns {{ said: string, items: Array<{ change: string, figure: string, step: string, measure: string }>, left: number } | null}
 */
export function monthReviewCheck(raw, given) {
  const j = parse(raw);
  if (!j || typeof j !== "object" || !Array.isArray(j.items)) return null;
  const allowed = allowedNumbers(given || []),
    items = [];
  let left = 0;
  // the month in a few sentences, sentence by sentence so one bad number does not lose the rest
  const said = String(j.said || "")
    .split(/(?<=[.!?])\s+/)
    .map((s) => flat(s, 240))
    .filter((s) => {
      if (!s) return false;
      if (lineCheck(s, allowed) === "ok") return true;
      left++;
      return false;
    })
    .join(" ")
    .slice(0, MONTH_MAX.said);
  for (const x of j.items.slice(0, 6)) {
    if (!x || typeof x !== "object" || items.length >= MONTH_MAX.items)
      continue;
    const it = {
      change: flat(x.change, MONTH_MAX.change),
      figure: flat(x.figure, MONTH_MAX.figure),
      step: flat(x.step, MONTH_MAX.step),
      measure: flat(x.measure, MONTH_MAX.measure),
    };
    if (!it.change || !it.step) continue;
    if (
      Object.entries(it).some(
        ([k, t]) => lineCheck(t, allowed, k === "step") !== "ok",
      )
    ) {
      left++;
      continue;
    }
    items.push(it);
  }
  return items.length || said || left ? { said, items, left } : null;
}

export const CALL_MAX = {
  ideas: 6,
  title: 80,
  hook: 160,
  caption: 1200,
  from: 200,
};
const PLATFORMS = ["ig", "tt", "fb", "yt", "li", "email", "other"];

/**
 * Posts from a sales call: up to six ideas, each with the moment in the call it came from. A sentence that
 * promises a result or makes a health claim is taken out; an idea that names anyone in `names` is dropped whole.
 * @param {unknown} raw
 * @param {string[]} [names] names the coach listed to leave out, already replaced in what was sent
 * @returns {{ ideas: Array<{ title: string, platform: string, hook: string, caption: string, from: string }>, dropped: string[] } | null}
 */
export function callContentCheck(raw, names = []) {
  const j = parse(raw);
  if (!j || typeof j !== "object" || !Array.isArray(j.ideas)) return null;
  const dropped = [],
    bad = names
      .map((n) => String(n || "").trim())
      .filter((n) => n.length > 1)
      .map(
        (n) =>
          new RegExp(
            "\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b",
            "i",
          ),
      ),
    safe = (s, n) => {
      const keep = [];
      for (const p of String(s || "").split(/(?<=[.!?])\s+/)) {
        const c = claimsIn(p);
        if (c.length) dropped.push(c[0].w);
        else keep.push(p);
      }
      return flat(keep.join(" "), n);
    },
    ideas = [];
  for (const x of j.ideas) {
    if (!x || typeof x !== "object" || ideas.length >= CALL_MAX.ideas) continue;
    const it = {
      title: safe(x.title, CALL_MAX.title),
      platform: PLATFORMS.includes(x.platform) ? x.platform : "other",
      hook: safe(x.hook, CALL_MAX.hook),
      caption: safe(x.caption, CALL_MAX.caption),
      from: flat(x.from, CALL_MAX.from),
    };
    if (!it.title || (!it.hook && !it.caption)) continue;
    if (
      bad.some((re) =>
        re.test([it.title, it.hook, it.caption, it.from].join(" ")),
      )
    ) {
      dropped.push("a name");
      continue;
    }
    ideas.push(it);
  }
  return ideas.length || dropped.length
    ? { ideas, dropped: [...new Set(dropped)].slice(0, 5) }
    : null;
}

/**
 * Names taken out of a transcript before it is sent: each name the coach listed (and the first name of a lead
 * who is picked) becomes "[name]". Done on the device.
 * @param {string} text
 * @param {string[]} names
 */
export function scrubNames(text, names) {
  // an email address or a phone number is never sent either (taken out first, so a name inside one goes with it)
  let s = String(text || "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\+?\d[\d ()-]{7,}\d/g, "[number]");
  for (const n of names) {
    const w = String(n || "").trim();
    if (w.length < 2) continue;
    s = s.replace(
      new RegExp(
        "\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b",
        "gi",
      ),
      "[name]",
    );
  }
  return s;
}
