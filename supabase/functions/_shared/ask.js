// @ts-check
// Ask Ember AI: who may use which task, a question about the pipeline turned into a filter, and a question
// about one lead. The server function runs these first; the app runs the same rules again on what arrives
// (web/src/app/ask.js re-exports them).
//
// The owner's approval, 15 December 2026, of "Ask Ember AI and the Ember AI page: the plan"
// (https://claude.ai/artifact/44mfLFLrfsiUPZNYV8bHGk). The rules that must hold:
//  - every task has a scope, and the server refuses a task a person's role should not have;
//  - a question about the pipeline sends the question only: the app applies the filter to the leads it holds;
//  - a question about one lead is answered from what the DATABASE hands the server for that lead (first name,
//    stage, source, what they wrote, the dated notes), never from what an app sends, so a surname, an email
//    or a phone number can never be in it.

/** What a task works on. `own` is help and a person's own diary. */
export const SCOPES = ["client", "lead", "business", "own"];

/** Tasks on the coach side that are not about a client. Every other coach-side task is scope `client`. */
const SCOPE_OF = {
  coach_help: "own",
  lead_find: "lead",
  lead_ask: "lead",
};

/**
 * The scope of a task: its own `scope`, else by name, else `client` on the coach side and `own` elsewhere.
 * @param {string} name
 * @param {{ scope?: string, side?: string, feature?: string } | null | undefined} task
 * @returns {'client' | 'lead' | 'business' | 'own'}
 */
export function scopeOf(name, task) {
  const s = (task && task.scope) || SCOPE_OF[name];
  if (s === "client" || s === "lead" || s === "business" || s === "own")
    return s;
  return task && (task.side === "coach" || task.feature === "coach")
    ? "client"
    : "own";
}

/**
 * May someone in this seat use a task of this scope? `seat` is '' for a coach working their own desk (the
 * owner of their own workspace, or a coach in a team with their own clients) and 'setter', 'closer' or 'both'
 * for someone who only holds a seat in another coach's Sales. A seat gets lead tasks and help, never a client
 * task or the business figures.
 * @param {string} scope
 * @param {string | null | undefined} seat
 */
export function mayUse(scope, seat) {
  if (!seat) return true;
  return scope === "lead" || scope === "own";
}

/* ---------- a question about the pipeline ---------- */

/** The eight kinds of stage, as the Sales area fixes them. */
export const LEAD_KINDS = [
  "new",
  "working",
  "booked",
  "showed",
  "offer",
  "won",
  "lost",
  "nurture",
];

/**
 * The fields a pipeline question can filter on. `t` is 'num' (a number compared), 'flag' (1 or 0) or 'word'
 * (one word matched exactly).
 */
export const LEAD_FIELDS = {
  kind: {
    t: "word",
    says: 'the kind of stage they are in: "new", "working", "booked", "showed", "offer", "won", "lost" or "nurture" (not now)',
  },
  src: {
    t: "word",
    says: 'where they came from, one word in lower case such as "instagram", "referral", "page", "form", "import"',
  },
  tag: { t: "word", says: "one of the coach's own tags on a lead, as a word" },
  mine: {
    t: "flag",
    says: "1 if the lead is assigned to the person asking, otherwise 0",
  },
  touch: {
    t: "num",
    says: "days since anything was last said or noted with them",
  },
  stage: { t: "num", says: "days they have been in their present stage" },
  due: {
    t: "flag",
    says: "1 if a follow-up with them is due today or overdue, otherwise 0",
  },
  booked: { t: "flag", says: "1 if a call is booked with them, otherwise 0" },
  quiet: {
    t: "flag",
    says: "1 if they are going quiet (open, and nothing said for a few days), otherwise 0",
  },
  value: { t: "num", says: "what the sale is worth, as a number" },
};

const str = (v, n) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "";

/**
 * The check on a `lead_find` reply: one filter on one of the fields, or a sentence saying what can be asked.
 * Anything else is no answer.
 * @param {any} r
 * @returns {{ field: string, op?: string, value?: number | string, words: string } | null}
 */
export function leadFindCheck(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const words = str(r.words, 200);
  if (r.field === "none") return words ? { field: "none", words } : null;
  const f = Object.hasOwn(LEAD_FIELDS, r.field) ? LEAD_FIELDS[r.field] : null;
  if (!f || !words) return null;
  if (f.t === "word") {
    const value = str(r.value, 24).toLowerCase();
    if (!value || (r.field === "kind" && !LEAD_KINDS.includes(value)))
      return null;
    return { field: r.field, op: "eq", value, words };
  }
  const n =
    typeof r.value === "string" && r.value.trim() !== ""
      ? Number(r.value)
      : r.value;
  if (typeof n !== "number" || !isFinite(n)) return null;
  if (f.t === "flag")
    return { field: r.field, op: "eq", value: n ? 1 : 0, words };
  if (!["lt", "gt", "eq"].includes(r.op) || n < 0 || n > 9999999) return null;
  return { field: r.field, op: r.op, value: n, words };
}

/* ---------- a question about one lead ---------- */

/** How much of a lead Ember AI is given. */
export const LEAD_ASK = {
  notes: 12,
  note: 400,
  wrote: 1500,
  q: 300,
  answer: 900,
  reply: 600,
};

const day = (v) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "";

/**
 * What the database handed over for one lead, cleaned once more and laid out as the values `lead_ask` takes.
 * Only these keys are read, so nothing else a row carried can travel: no surname, email, phone or Instagram
 * name, no value and no payment.
 * @param {any} row what `sales_lead_for_ai` returned
 * @returns {{ first: string, stage: string, src: string, days: string, wrote: string, notes: string, calls: string } | null}
 */
/** An email address or a phone number someone wrote into a note or an enquiry is taken out before it is sent. */
const noContact = (t) =>
  String(t || "")
    .replace(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d ()./-]{6,}\d/g, "[number]");

export function leadForAsk(row) {
  if (!row || typeof row !== "object") return null;
  const first = str(row.first, 40).split(" ")[0];
  if (!first) return null;
  const list = (v, n, each) =>
    (Array.isArray(v) ? v : []).slice(0, n).map(each).filter(Boolean);
  const notes = list(row.notes, LEAD_ASK.notes, (x) => {
    const t = noContact(str(x && x.t, LEAD_ASK.note));
    return t ? `${day(x.at) || "undated"}: ${t}` : "";
  });
  const calls = list(row.calls, 6, (x) => {
    const o = str(x && x.outcome, 24);
    return o ? `${day(x.at) || "undated"}: ${o}` : "";
  });
  const days = Number(row.days);
  return {
    first,
    stage: str(row.stage, 40) || "not said",
    src: str(row.src, 40) || "not said",
    days: isFinite(days) && days >= 0 ? String(Math.round(days)) : "not known",
    wrote: noContact(str(row.wrote, LEAD_ASK.wrote)) || "nothing",
    notes: notes.length ? notes.join("\n") : "none",
    calls: calls.length ? calls.join("\n") : "none",
  };
}

/** Words a reply about a lead may not carry: a promise of results, or a medical claim. */
const CLAIMS =
  /\b(guarantee[ds]?|guaranteed results|promise you|cure[sd]?|diagnos(e|is|ed)|will definitely|100%)\b/i;

/**
 * The check on a `lead_ask` reply: an answer for the coach and, where it fits, words to copy to the lead. A
 * suggested message that promises a result or makes a medical claim is left out and the reply says so.
 * @param {any} r
 * @returns {{ answer: string, reply: string, cut: boolean } | null}
 */
export function leadAskCheck(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const answer = str(r.answer, LEAD_ASK.answer);
  if (!answer) return null;
  const reply = str(r.reply, LEAD_ASK.reply);
  const cut = !!reply && CLAIMS.test(reply);
  return { answer, reply: cut ? "" : reply, cut };
}

/* ---------- what Ember AI knows about the coach's business ---------- */

/** The headings of a coach's business facts, in the order of the form. `free` may be saved several times. */
export const FACT_HEADS = [
  ["who", "Who you help"],
  ["offer", "Your offer, and how long it runs"],
  ["price", "The price you are content to see in a draft"],
  ["call", "How a first call works"],
  ["link", "Your booking link"],
  ["free", "Anything else worth knowing"],
];
export const MEM_MAX = { facts: 12, fact: 300, avoid: 20, word: 40 };

/**
 * A coach's saved memory as the lines a business task is told. Only facts and words to avoid; never anything
 * about a person.
 * @param {any} rows rows of coach_ai_memory: { kind, head, t }
 */
export function memoryLines(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const head = (k) => (FACT_HEADS.find((h) => h[0] === k) || ["", "Also"])[1];
  const facts = list
    .filter((x) => x && x.kind === "fact" && str(x.t, MEM_MAX.fact))
    .slice(0, MEM_MAX.facts)
    .map((x) => `${head(x.head)}: ${str(x.t, MEM_MAX.fact)}`);
  const avoid = list
    .filter((x) => x && x.kind === "avoid" && str(x.t, MEM_MAX.word))
    .slice(0, MEM_MAX.avoid)
    .map((x) => str(x.t, MEM_MAX.word));
  return {
    facts: facts.length ? facts.join("\n") : "none saved",
    avoid: avoid.length ? avoid.join(", ") : "none",
  };
}
