// A follow-up set drafted by Ember AI (Marketing rethink, round 2, 21 December 2026): up to five emails for one
// of the three fixed sets, in the coach's own voice. The same file runs on the server, before a reply goes back,
// and in the app, before anything is saved. Each email goes through the campaign draft's own check, so a
// sentence that promises a result or makes a health claim is taken out and said, a field outside the four is
// dropped and a button goes only to the coach's page or booking link. Nothing here sends anything: the emails
// are saved as drafts of the set, which cannot switch on until each was tested as it stands.
import { campaignDraftCheck } from "./campaign.js";

export const SET_DRAFT_MAX = 5;
const GAPS = [0, 1, 2, 3, 4, 5, 7, 10, 14, 21, 30];
// the first goes at once; each after it goes a number of days from the list after the one before
const nearGap = (g, first) => {
  if (first) return 0;
  const n = Math.max(1, Math.round(+g || 0));
  return GAPS.filter((x) => x > 0).reduce((a, x) => (Math.abs(x - n) < Math.abs(a - n) ? x : a), 2);
};

/**
 * @param {unknown} raw Ember AI's reply: JSON, or text holding JSON
 * @returns {{ emails: Array<{ subject: string, preview: string, blocks: any[], gap: number }>, dropped: string[] } | null}
 */
export function setDraftCheck(raw) {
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
  const list = j && typeof j === "object" && Array.isArray(/** @type {any} */ (j).emails) ? /** @type {any} */ (j).emails : null;
  if (!list) return null;
  const emails = [],
    dropped = [];
  for (const e of list) {
    if (emails.length >= SET_DRAFT_MAX) break;
    const got = campaignDraftCheck(e);
    // an email the check took everything out of is said, by its subject, never sent on
    if (!got) {
      if (e && typeof e.subject === "string" && e.subject.trim()) dropped.push(e.subject.trim().slice(0, 80));
      continue;
    }
    dropped.push(...got.dropped);
    if (!got.subject) continue;
    emails.push({
      subject: got.subject,
      preview: got.preview,
      blocks: got.blocks,
      gap: nearGap(e && e.gap, emails.length === 0),
    });
  }
  return emails.length ? { emails, dropped: [...new Set(dropped)].slice(0, 5) } : null;
}
