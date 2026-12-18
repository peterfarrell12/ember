// @ts-check
// A coach's forms doing work once they are answered, and being quicker to write (plan 11a of the 7 December 2026
// walkthrough). Plain rules, tested on their own (test/formlink.test.mjs):
//  - FORM_LINKS: the parts of a client's profile a consultation question can be linked to. A linked question is
//    asked with Ember's own choices, so an answer reads back exactly; the coach still words the question.
//  - linkValue / linkWords: an answer read back as that part of the profile, and said in words.
//  - consultLinks / linkChanges: what a client's newest consultation says for each linked part, and what copying
//    it would change. Nothing is copied by itself: the coach ticks what to copy and presses Copy.
//  - FORM_BANK: common questions by kind, for a coach to tap into a form.
// Nothing here goes anywhere: Ember AI is not asked, and what is copied stays in the coach's own record.

/**
 * @typedef {{ l: string, k: string, o?: string[], to: 'tp' | 'goal' | 'note', t: string, u?: string }} FormLink
 * l: what the profile part is called; k: the kind of answer it is asked as; o: the choices, when fixed;
 * to: where copying puts it (the training profile, the client's goals, or the coach's notes); t: a usual wording.
 */

/** the kit choices, in the training profile's own words and keys (TP_KIT in 08vk-training.js) */
export const LINK_KIT = /** @type {[string, string][]} */ ([
  ['gym', 'Full gym'],
  ['db', 'Dumbbells and a bench'],
  ['band', 'Bands and bodyweight'],
  ['bw', 'Bodyweight only'],
]);
/** experience, as TP_LVL */
export const LINK_LVL = /** @type {[string, string][]} */ ([
  ['new', 'New to lifting'],
  ['mid', 'A year or more'],
  ['adv', 'Several years'],
]);
/** areas to work around, as TP_LIMITS */
export const LINK_LIMITS = /** @type {[string, string][]} */ ([
  ['knee', 'Knee'],
  ['back', 'Lower back'],
  ['shoulder', 'Shoulder'],
  ['hamstring', 'Hamstring'],
  ['wrist', 'Wrist or elbow'],
  ['ankle', 'Ankle'],
  ['hip', 'Hip'],
]);
export const LINK_NONE = 'None of these';
const LENS = [30, 45, 60, 75];

export const FORM_LINKS = /** @type {Record<string, FormLink>} */ ({
  goal: { l: 'Their goal', k: 'long', to: 'goal', t: 'What do you want to achieve, and by when?' },
  days: {
    l: 'Days a week they can train',
    k: 'one',
    o: ['1', '2', '3', '4', '5', '6 or more'],
    to: 'tp',
    t: 'How many days a week can you train?',
  },
  len: {
    l: 'How long a session can be',
    k: 'one',
    o: ['30 minutes', '45 minutes', '60 minutes', '75 minutes or more'],
    to: 'tp',
    t: 'How long can a session be?',
  },
  kit: { l: 'Kit they have', k: 'one', o: LINK_KIT.map(x => x[1]), to: 'tp', t: 'What kit do you have to train with?' },
  lvl: {
    l: 'Experience',
    k: 'one',
    o: LINK_LVL.map(x => x[1]),
    to: 'tp',
    t: 'How long have you been lifting weights?',
  },
  limits: {
    l: 'Areas to work around',
    k: 'many',
    o: LINK_LIMITS.map(x => x[1]).concat(LINK_NONE),
    to: 'tp',
    t: 'Is there anywhere that gets sore or injured when you train?',
  },
  foods: { l: 'Foods they do not eat', k: 'text', to: 'note', t: 'Foods you do not eat or cannot eat' },
  dob: { l: 'Date of birth', k: 'date', to: 'note', t: 'Your date of birth' },
});

/** The parts a Sales qualifying question can be linked to: what a lead says before they join. Never a date of
 *  birth, areas to work around or foods, which are for the consultation. */
export const LEAD_LINKS = Object.freeze(['goal', 'days', 'len', 'kit', 'lvl']);
/**
 * What a won lead's qualifying answers say for each linked part of the profile (sales_handover's qs and qual).
 * @param {any} h
 * @returns {{ f: string, q: string, a: string, v: any }[]}
 */
export function handLinks(h) {
  const out = [],
    seen = new Set();
  for (const q of Array.isArray(h && h.qs) ? h.qs : []) {
    if (!q || !LEAD_LINKS.includes(q.f) || seen.has(q.f)) continue;
    const a = h.qual && h.qual[q.id];
    const v = linkValue(q.f, Array.isArray(a) ? a.join(', ') : a);
    if (v == null) continue;
    seen.add(q.f);
    out.push({ f: q.f, q: String(q.q || ''), a: String(a), v });
  }
  return out;
}

const low = s =>
  String(s == null ? '' : s)
    .trim()
    .toLowerCase();
const byLabel = (list, a) => {
  const x = list.find(([, l]) => low(l) === low(a));
  return x ? x[0] : null;
};

/**
 * An answer read back as its part of the profile, or null when it says nothing usable. Choices are matched
 * exactly (the question was asked with them); a few plain words are understood for a form written before the
 * link was made.
 * @param {string} key
 * @param {unknown} answer
 * @returns {any}
 */
export function linkValue(key, answer) {
  const a = String(answer == null ? '' : answer).trim();
  if (!a) return null;
  if (key === 'goal' || key === 'foods') return a.slice(0, key === 'goal' ? 80 : 300);
  if (key === 'days') {
    const m = /\d+/.exec(a);
    return m ? Math.min(7, Math.max(1, +m[0])) : null;
  }
  if (key === 'len') {
    const m = /\d+/.exec(a);
    if (!m) return null;
    const n = +m[0];
    return n >= 15 && n <= 240 ? LENS.reduce((b, x) => (Math.abs(x - n) < Math.abs(b - n) ? x : b), LENS[0]) : null;
  }
  if (key === 'kit') {
    const k = byLabel(LINK_KIT, a);
    if (k) return k;
    const s = low(a);
    return /gym/.test(s)
      ? 'gym'
      : /dumbbell|weights|bench/.test(s)
        ? 'db'
        : /band/.test(s)
          ? 'band'
          : /no kit|bodyweight|body weight|nothing/.test(s)
            ? 'bw'
            : null;
  }
  if (key === 'lvl') return byLabel(LINK_LVL, a);
  if (key === 'limits') {
    const parts = a.split(/\s*,\s*/).filter(Boolean);
    if (parts.some(p => low(p) === low(LINK_NONE))) return [];
    const ks = parts.map(p => byLabel(LINK_LIMITS, p)).filter(Boolean);
    return ks.length ? ks : null;
  }
  if (key === 'dob') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a)) return null;
    const d = new Date(a + 'T00:00:00Z');
    return isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== a ? null : a;
  }
  return null;
}

/** age in whole years on a day, from a date of birth (both YYYY-MM-DD) */
export function linkAge(dob, day) {
  const [y, m, d] = dob.split('-').map(Number),
    [Y, M, D] = day.split('-').map(Number);
  return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
}

/**
 * A value said in words.
 * @param {string} key
 * @param {any} v
 * @param {string} [day] today, for an age
 */
export function linkWords(key, v, day) {
  if (v == null) return '';
  if (key === 'days') return v + (v === 1 ? ' day' : ' days') + ' a week';
  if (key === 'len') return v + ' minutes';
  if (key === 'kit') return (LINK_KIT.find(x => x[0] === v) || [])[1] || '';
  if (key === 'lvl') return (LINK_LVL.find(x => x[0] === v) || [])[1] || '';
  if (key === 'limits')
    return v.length ? v.map(k => (LINK_LIMITS.find(x => x[0] === k) || [])[1]).join(', ') : 'Nothing to work around';
  if (key === 'dob') {
    const [y, m, d] = v.split('-');
    const nice = `${+d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]} ${y}`;
    return day ? `${nice}, ${linkAge(v, day)}` : nice;
  }
  return String(v);
}

/**
 * What a client's newest answered consultation says for each linked part of the profile.
 * @param {{ kind?: string, id?: string, week?: string, created_at?: string, answers?: { q: string, a: string, f?: string }[] }[]} checkins
 * @returns {{ id: string, at: string, links: { f: string, q: string, a: string, v: any }[] } | null}
 */
export function consultLinks(checkins) {
  const cs = (checkins || [])
    .filter(k => k && k.kind === 'consult' && Array.isArray(k.answers))
    .sort((a, b) => String(b.created_at || b.week || '').localeCompare(String(a.created_at || a.week || '')));
  for (const k of cs) {
    const seen = new Set(),
      links = [];
    for (const x of k.answers || []) {
      if (!x || !x.f || !FORM_LINKS[x.f] || seen.has(x.f)) continue;
      const v = linkValue(x.f, x.a);
      if (v == null) continue;
      seen.add(x.f);
      links.push({ f: x.f, q: String(x.q || ''), a: String(x.a), v });
    }
    if (links.length) return { id: String(k.id || ''), at: String(k.created_at || k.week || ''), links };
  }
  return null;
}

const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
const sorted = v => (Array.isArray(v) ? v.slice().sort() : v);

/**
 * For each linked answer, what the coach's record holds now and whether copying would change it.
 * @param {{ f: string, v: any }[]} links
 * @param {{ tp?: Record<string, any>, goals?: { t: string, done?: string }[], notes?: { t: string }[] }} rec
 */
export function linkChanges(links, rec) {
  const tp = (rec && rec.tp) || {},
    goals = (rec && rec.goals) || [],
    notes = (rec && rec.notes) || [];
  return links.map(x => {
    const to = FORM_LINKS[x.f].to;
    let now = null,
      has;
    if (to === 'tp') {
      now = tp[x.f] == null ? null : tp[x.f];
      has = same(sorted(now), sorted(x.v)) || (x.f === 'limits' && !x.v.length && !(now || []).length);
    } else if (to === 'goal') has = goals.some(g => low(g.t) === low(x.v));
    else has = notes.some(n => n.t === linkNote(x.f, x.v));
    return { ...x, now, has };
  });
}

/** the note a linked answer becomes in the coach's notes */
export function linkNote(key, v) {
  return `${FORM_LINKS[key].l}: ${linkWords(key, v)}. From their consultation.`;
}

/**
 * The question a link asks, kept in the coach's wording where they have one, with the link's kind and choices.
 * @param {string} key
 * @param {{ t?: string, r?: number }} [q]
 */
export function linkQuestion(key, q = {}) {
  const L = FORM_LINKS[key];
  return { t: (q.t || '').trim() || L.t, k: L.k, ...(L.o ? { o: L.o.slice() } : {}), f: key, ...(q.r ? { r: 1 } : {}) };
}

/**
 * Questions a coach can tap into a form, by what they are about. An entry with `f` is linked when it goes into a
 * consultation (and that part is not linked yet); anywhere else it goes in as a plain question.
 */
export const FORM_BANK =
  /** @type {{ g: string, qs: { t: string, k: string, o?: string[], u?: string, f?: string }[] }[]} */ ([
    {
      g: 'Goals',
      qs: [
        { t: 'What do you want to achieve, and by when?', k: 'long', f: 'goal' },
        { t: 'Why does this matter to you now?', k: 'long' },
        { t: 'What would make the next twelve weeks a success?', k: 'long' },
        { t: 'How will you know you are getting there, other than the scales?', k: 'long' },
        { t: 'How ready are you to make changes, from 1 to 10?', k: 'scale' },
        { t: 'What has got in the way before?', k: 'long' },
      ],
    },
    {
      g: 'Training',
      qs: [
        { t: 'How many days a week can you train?', k: 'one', f: 'days', o: FORM_LINKS.days.o },
        { t: 'How long can a session be?', k: 'one', f: 'len', o: FORM_LINKS.len.o },
        { t: 'What kit do you have to train with?', k: 'one', f: 'kit', o: FORM_LINKS.kit.o },
        { t: 'How long have you been lifting weights?', k: 'one', f: 'lvl', o: FORM_LINKS.lvl.o },
        { t: 'What training do you do at the moment?', k: 'long' },
        {
          t: 'What kind of training do you enjoy?',
          k: 'many',
          o: ['Weights', 'Running', 'Classes', 'Sport', 'Walking', 'Cycling', 'Swimming'],
        },
        { t: 'Which days of the week suit you best?', k: 'many', o: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
        { t: 'Is there an event or a date you are training for?', k: 'text' },
      ],
    },
    {
      g: 'Food',
      qs: [
        { t: 'Foods you do not eat or cannot eat', k: 'text', f: 'foods' },
        { t: 'What do you usually eat on a normal day?', k: 'long' },
        { t: 'How many meals and snacks do you have a day?', k: 'num', u: 'a day' },
        {
          t: 'Do you follow a way of eating?',
          k: 'one',
          o: ['No', 'Vegetarian', 'Vegan', 'Pescatarian', 'Halal', 'Kosher', 'Other'],
        },
        { t: 'Who does the cooking at home?', k: 'one', o: ['Me', 'Someone else', 'We share it', 'Mostly eating out'] },
        { t: 'How many glasses of water do you drink a day?', k: 'num', u: 'glasses' },
        { t: 'How many alcoholic drinks do you have in a typical week?', k: 'num', u: 'drinks' },
        { t: 'Have you tracked your food before?', k: 'one', o: ['Never', 'A little', 'Yes, for a long time'] },
      ],
    },
    {
      g: 'Lifestyle',
      qs: [
        { t: 'What is your job, and how active is it?', k: 'text' },
        { t: 'How many hours do you sleep on a typical night?', k: 'num', u: 'hours' },
        { t: 'How would you rate your stress at the moment?', k: 'scale' },
        { t: 'How many steps do you walk on a typical day?', k: 'num', u: 'steps' },
        { t: 'What does a typical week look like for you?', k: 'long' },
        { t: 'Who around you will support you with this?', k: 'text' },
        {
          t: 'How do you like to hear from me?',
          k: 'one',
          o: ['Messages in Ember', 'A call', 'Short and to the point', 'All the detail'],
        },
        {
          t: 'When is the best time of day to reach you?',
          k: 'one',
          o: ['Morning', 'Lunchtime', 'Afternoon', 'Evening'],
        },
      ],
    },
    {
      g: 'Injuries and health',
      qs: [
        {
          t: 'Is there anywhere that gets sore or injured when you train?',
          k: 'many',
          f: 'limits',
          o: FORM_LINKS.limits.o,
        },
        { t: 'Any injuries, pain or conditions I should know about?', k: 'long' },
        { t: 'Are you working with a physio, doctor or other professional at the moment?', k: 'yn' },
        { t: 'Do you take any supplements or medication I should know about?', k: 'text' },
        { t: 'Your date of birth', k: 'date', f: 'dob' },
      ],
    },
    {
      g: 'Check-in numbers',
      qs: [
        { t: 'How did the week go overall?', k: 'scale' },
        { t: 'How was your energy?', k: 'scale5' },
        { t: 'How was your sleep?', k: 'scale5' },
        { t: 'How was your hunger?', k: 'scale5' },
        { t: 'How was your stress?', k: 'scale5' },
        { t: 'How was your digestion?', k: 'scale5' },
        { t: 'How many sessions did you get done?', k: 'num', u: 'sessions' },
        { t: 'Your waist, measured at the belly button', k: 'meas' },
        { t: 'One win from this week', k: 'text' },
        { t: 'What will you focus on next week?', k: 'long' },
      ],
    },
  ]);

/**
 * A bank question as it goes into a form: linked only in a consultation whose form does not link that part yet.
 * @param {{ t: string, k: string, o?: string[], u?: string, f?: string }} b
 * @param {string} kind the form's kind
 * @param {{ f?: string }[]} qs the form's questions now
 */
export function bankQuestion(b, kind, qs) {
  const { f, ...q } = b,
    out = { ...q, ...(q.o ? { o: q.o.slice() } : {}) };
  return f && kind === 'consult' && !qs.some(x => x && x.f === f) ? { ...out, f } : out;
}

/**
 * Whether a form is filled in one question a screen: on a phone, for a form of four questions or more.
 * @param {number} n questions
 * @param {boolean} phone
 */
export const stepForm = (n, phone) => phone && n >= 4;
