// Ember AI's draft of a message about a client's renewal (Money wave C, task `renewal_draft`). The coach presses
// for it; it goes into the conversation's box for the coach to change and send, and is never sent by itself.
//
// What Ember AI is told: the client's first name, how many weeks they have been coached, when the term ends, and
// what they share as the brief does (sessions done against planned, check-ins sent, the weight trend's direction
// in words). Never an amount, a price or anything from a watch. The check below runs on the server and again in
// the app: a sentence that names money (a price, a fee, a discount, a currency), promises a result, makes a
// health claim, or carries a number that was not sent is dropped, and the draft says how many were.
import { lineCheck, allowedNumbers } from "./agents.js";

export const RENEW_MAX = { text: 700, sentences: 6 };

/** a sentence about money, which a renewal draft never holds: the coach adds any of that themselves */
export const MONEY_WORDS =
  /[€£$]|\b(?:eur|euros?|gbp|pounds?|dollars?|price|priced|pricing|fees?|cost|costs|costing|discount|cheaper|invoice|payment|pay|paying|paid|card|deal|offer|upgrade|subscription)\b/i;

const parse = (raw) => {
  if (raw && typeof raw === "object") return raw;
  const s = String(raw || "");
  const a = s.indexOf("{"),
    b = s.lastIndexOf("}");
  try {
    return JSON.parse(a >= 0 && b > a ? s.slice(a, b + 1) : s);
  } catch (e) {
    return null;
  }
};

/**
 * @param {unknown} raw Ember AI's reply: {"text": the message}
 * @param {number[]} given every number Ember AI was sent (weeks coached, sessions, check-ins)
 * @returns {{ text: string, left: number } | null}
 */
export function renewalDraftCheck(raw, given) {
  const j = parse(raw);
  if (!j || typeof j !== "object" || typeof j.text !== "string") return null;
  const allowed = allowedNumbers(given || []);
  let left = 0;
  const kept = String(j.text)
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((s) => {
      if (!s) return false;
      if (MONEY_WORDS.test(s) || lineCheck(s, allowed) !== "ok") {
        left++;
        return false;
      }
      return true;
    })
    .slice(0, RENEW_MAX.sentences)
    .join(" ")
    .slice(0, RENEW_MAX.text);
  return kept ? { text: kept, left } : left ? { text: "", left } : null;
}
