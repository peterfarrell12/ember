// @ts-check
// Two more ways in from the Marketing rethink's round 3 (owner's approval, 17 December 2026, "Build as written,
// three rounds", of https://claude.ai/artifact/LebR4RnFTfK2BJyNeNRCT3): a quiz, which is one of the coach's forms
// on their own with results, and an address another app (Zapier, Make, a form builder) sends a lead to. Both land
// in Sales as someone new through sales_lead_inbound. These are the rules and every word; 08vz-mkcapture.js draws
// them. The database counts a quiz's result (coach_page_quiz_result) the same way quizResultOf does here.

/** The most results a quiz has, and the fewest. */
export const QUIZ_MAX = 4;
export const QUIZ_MIN = 2;

/**
 * Ember's starter, "What should I focus on?": three questions of one choice, each choice pointing at one of
 * three results. Every word is a draft for the owner and Cillian, and the coach changes any of it. Nothing in it
 * asks about health.
 */
export const QUIZ_STARTER = Object.freeze({
  title: 'What should I focus on?',
  code: 'focus',
  line: 'Three quick questions. You get an answer straight away.',
  thanks: 'I have your answers and will be in touch with what I would do first.',
  qs: [
    {
      q: 'What would you most like to change?',
      k: 'one',
      opts: ['Lose some body fat', 'Get stronger', 'Have more energy', 'Be more consistent'],
      r: [0, 1, 2, 2],
    },
    {
      q: 'Which sounds most like you?',
      k: 'one',
      opts: [
        'I train, but my eating is a mess',
        'I eat fairly well, but I hardly train',
        'I start well, then fall off',
      ],
      r: [0, 1, 2],
    },
    {
      q: 'What gets in the way most?',
      k: 'one',
      opts: ['Snacking and takeaways', 'Not knowing what to do in the gym', 'Time and tiredness'],
      r: [0, 1, 2],
    },
  ],
  quiz: {
    results: [
      {
        t: 'Start with your food',
        x: 'Small changes to what you eat each day will move things fastest for you. A clear daily target and meals you enjoy come first.',
      },
      {
        t: 'Start with your training',
        x: 'A simple plan you can follow three or four days a week, with lifts that go up over time, is where your progress starts.',
      },
      {
        t: 'Start with your habits',
        x: 'Sleep, steps and a routine you can keep make everything else easier. Pick two habits and build from there.',
      },
    ],
  },
});

/**
 * A quiz's results as the database keeps them: two to four, each a title (60) and a few words (400), or null
 * when there are fewer than two with a title.
 * @param {any} quiz
 */
export function quizResultsClean(quiz) {
  const list = (quiz && Array.isArray(quiz.results) ? quiz.results : [])
    .map(r => ({
      t: String((r && r.t) || '')
        .trim()
        .slice(0, 60),
      x: String((r && r.x) || '')
        .trim()
        .slice(0, 400),
    }))
    .filter(r => r.t)
    .slice(0, QUIZ_MAX);
  return list.length >= QUIZ_MIN ? { results: list } : null;
}

/**
 * A quiz's questions after cleanQs: each one-choice question keeps `r`, one result a choice, only where every
 * choice points at a result that is there. `raw` is the questions as typed, `clean` what cleanQs made of them
 * (the same questions, in order, with empty ones gone), `n` how many results.
 * @param {any[]} raw
 * @param {any[]} clean
 * @param {number} n
 */
export function quizQs(raw, clean, n) {
  const typed = (Array.isArray(raw) ? raw : []).filter(x => String((x && x.q) || '').trim());
  return clean.map((q, i) => {
    const src = typed.find(x => String(x.q).trim().slice(0, 120) === q.q) || typed[i] || {};
    if (q.k !== 'one' || !Array.isArray(src.r)) return q;
    // the pointers follow the choices as typed, matched by their words, since cleanQs drops empty or repeated ones
    const opts = (Array.isArray(src.opts) ? src.opts : []).map(o =>
      String(o || '')
        .trim()
        .slice(0, 40),
    );
    const r = q.opts.map(o => {
      const at = opts.indexOf(o);
      const v = at >= 0 ? Number(src.r[at]) : NaN;
      return Number.isInteger(v) && v >= 0 && v < n ? v : -1;
    });
    // a question with no choice pointed does not count toward the result; one pointed only in part keeps its
    // gaps (-1), which quizWhy refuses, so a choice is never left out without the coach being told
    if (r.every(v => v < 0)) return q;
    return { ...q, r };
  });
}

/**
 * Why a quiz cannot be saved, in words, or '' when it can.
 * @param {any[]} qs cleaned questions, with `r`
 * @param {any} quiz quizResultsClean's answer
 * @param {any[]} [typedResults] the results as typed, before cleaning: one with no title is refused, so the
 *   pointers (which name a result by its place) never shift onto another
 */
export function quizWhy(qs, quiz, typedResults) {
  if (Array.isArray(typedResults) && typedResults.some(r => !String((r && r.t) || '').trim()))
    return 'Give every result a title, or remove it.';
  if (!quiz) return 'A quiz needs at least two results, each with a title.';
  const part = qs.findIndex(q => Array.isArray(q.r) && q.r.some(v => v < 0));
  if (part >= 0) return `Question ${part + 1}: choose a result for every choice.`;
  if (!qs.some(q => Array.isArray(q.r)))
    return 'Point every choice of at least one question at a result, so the quiz has an answer to give.';
  return '';
}

/**
 * The result a set of answers chooses: the one most chosen, the first of those tied, or null. The same count as
 * the database's coach_page_quiz_result, which is what the visitor is shown.
 * @param {any[]} qs
 * @param {any} quiz
 * @param {string[]} answers one a question, in order
 */
export function quizResultOf(qs, quiz, answers) {
  const res = (quiz && quiz.results) || [];
  const tally = res.map(() => 0);
  (qs || []).forEach((q, i) => {
    if (!Array.isArray(q.r)) return;
    const at = (q.opts || []).indexOf(String((answers || [])[i] || '').trim());
    const k = at >= 0 ? q.r[at] : -1;
    if (k >= 0 && k < tally.length) tally[k] += 1;
  });
  let best = -1,
    n = 0;
  tally.forEach((c, k) => {
    if (c > n) {
      best = k;
      n = c;
    }
  });
  return best < 0 ? null : res[best];
}

/* ---------- an address for other apps ---------- */

/** The most addresses a coach keeps; the database holds the same (mkt_hook_make). */
export const HOOK_MAX = 5;

/** The address another app posts to. The key is shown once, when it is made. */
export const hookUrl = (site, key) => `${site}/_in/${key}`;

/**
 * Words for the Other apps sheet. Drafts for the owner and Cillian.
 */
export const HOOK_WORDS = Object.freeze({
  intro:
    'Another app you use can put someone straight into Sales as new, through Zapier or Make, or any app that lets you choose the fields it sends. Make an address, paste it into that app, and send a name and email with each one.',
  once: 'Copy this address now. Ember keeps only a scrambled copy of it, so it cannot be shown again. If it is lost, remove it and make another.',
  health:
    'Ember leaves out an answer to a question that reads as about health, weight, injury or anything medical before anything is saved. Keep such questions out of the other app anyway.',
  mail: 'They are treated as an enquiry: you are told at once, and once Ember sends email they get the same short note your page’s form sends.',
  limit: 'Each address takes up to 60 an hour.',
  off: 'Nothing sent here is kept until Ember opens coaches’ pages to the public. Until then the other app is told to try again later.',
});

/**
 * What to send, as an example a coach pastes into the other app: JSON with the fields Ember reads.
 */
export const HOOK_EXAMPLE = JSON.stringify(
  {
    first_name: 'Aoife',
    last_name: 'Byrne',
    email: 'aoife@example.com',
    phone: '+353 87 123 4567',
    instagram: 'aoife.trains',
    answers: [{ q: 'What would you like help with?', a: 'Getting stronger' }],
  },
  null,
  2,
);

/**
 * A line saying how an address has been used.
 * @param {{ n?: number, last_at?: string|null }} h
 * @param {(iso: string) => string} [when] how a date reads
 */
export function hookLine(h, when) {
  const n = Number(h && h.n) || 0;
  if (!n) return 'Nothing sent yet';
  const at = h.last_at && when ? `, last ${when(h.last_at)}` : '';
  return `${n} sent${at}`;
}
