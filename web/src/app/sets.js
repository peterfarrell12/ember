// @ts-check
// Marketing's follow-up sets (round 2, B2): the names, the starters, the words and the small rules. A set is
// up to five emails a coach wrote, sent one after another to one person after one thing happened. There is no
// builder and no branch: the database's mkt_set_tick does the sending, through email_add, so every lock of
// the email area holds. The screens are 08vn-sets.js.
// Every sentence here, and every starter, is a draft for the owner and Cillian to check.

import { setDraftCheck } from '../../../supabase/functions/_shared/set-draft.js';
export { setDraftCheck };

export const SET_MAX = 5;
/** the three sets, in the order they are shown: [key, name, what starts it, who it reaches] */
export const SETS = /** @type {const} */ ([
  [
    'download',
    'After a download',
    'Starts when someone takes a download from your page.',
    'Only people who agreed to your email.',
  ],
  [
    'enquiry',
    'After an enquiry',
    'Starts when someone asks about coaching through your page.',
    'Only people who ticked the box for your email and confirmed it.',
  ],
  [
    'notnow',
    'After “not now”',
    'Starts on the day someone marked Not now in Sales said to come back.',
    'Only people who agreed to your email.',
  ],
]);
export const setName = (/** @type {string} */ k) => (SETS.find(s => s[0] === k) || ['', 'A follow-up set'])[1];
export const SET_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const SET_GAPS = [0, 1, 2, 3, 4, 5, 7, 10, 14, 21, 30];

export const SET_WORDS = {
  head: 'Follow-ups',
  lead: 'A few emails you write once, sent one after another to each person who starts. Nothing is sent until you switch a set on, and it stops by itself the moment someone books a call, moves on in Sales, becomes a client or unsubscribes.',
  rule: 'One set a person at a time. No email is sent because someone opened or did not open another: Ember does not count opens.',
  offSay:
    'Switching a set off stops everyone part-way through it for good. To change an email, switch the set off first.',
  locked: 'Switch the set off to change its emails. People part-way through it stop.',
  add: 'Add an email',
  full: 'A set holds five emails at most.',
  who: 'Who is on it',
  none: 'Nobody has started this set yet.',
  testNote:
    'An email of a set goes only by the set’s own clock. Send yourself a test of it, then switch the set on from Follow-ups.',
};

/** why a set would not switch on, in words. @param {{ no?: string, step?: number } | null} r */
export function setOnWhy(r) {
  const n = r && r.step ? 'Email ' + r.step : 'An email',
    no = r && r.no;
  if (no === 'empty')
    return r && r.step ? n + ' has no subject or nothing in it yet.' : 'Add an email to this set first.';
  if (no === 'prompt')
    return n + ' still has a prompt in square brackets. Put your own words in its place, then send yourself a test.';
  if (no === 'no_test') return n + ' has not been tested as it stands. Open it and send yourself a test.';
  return 'It could not be switched on. Check your connection and try again.';
}

/** the gap before an email, in words. @param {number} gap @param {number} i its place, from 0 */
export function setGapWords(gap, i) {
  const g = Math.max(0, Math.round(+gap || 0));
  if (!i) return g ? `${g} ${g === 1 ? 'day' : 'days'} after they start` : 'The next sending time after they start';
  return `${Math.max(1, g)} ${Math.max(1, g) === 1 ? 'day' : 'days'} after the one before`;
}

/** where one email of a set stands. @param {{ subject?: string, tested?: boolean, prompt?: boolean }} e */
export function setEmailState(e) {
  if (!String((e && e.subject) || '').trim()) return { w: 'Not written', tone: 'none' };
  if (e.prompt) return { w: 'Prompts left', tone: 'wait' };
  if (!e.tested) return { w: 'Needs a test', tone: 'wait' };
  return { w: 'Ready', tone: 'good' };
}

/** the weekdays and time, in words. @param {{ days?: number[], tm?: string }} s */
export function setWhenWords(s) {
  const d = [...new Set((s && s.days) || [])].filter(x => x >= 0 && x <= 6).sort((a, b) => a - b),
    tm = (s && s.tm) || '09:00';
  const days =
    d.length === 7
      ? 'Every day'
      : d.join() === '0,1,2,3,4'
        ? 'Monday to Friday'
        : d.map(x => SET_DAYS[x]).join(', ') || 'No days chosen';
  return `${days}, at ${tm}`;
}

/** a set's one line. @param {{ on?: boolean, emails?: any[], n?: { on?: number, done?: number, stopped?: number } }} s */
export function setLine(s) {
  const n = (s && s.n) || {},
    m = ((s && s.emails) || []).length;
  if (!m) return 'No emails yet';
  const e = `${m} ${m === 1 ? 'email' : 'emails'}`;
  if (!s.on) return `${e} · off`;
  const on = +(n.on || 0),
    done = +(n.done || 0);
  return `${e} · ${on} ${on === 1 ? 'person' : 'people'} on it now${done ? `, ${done} finished` : ''}`;
}

const RUN_WHY = {
  booked: 'Booked a call',
  stage: 'Moved on in Sales',
  client: 'Became a client',
  unsub: 'Unsubscribed',
  bounced: 'Could not be emailed',
  off: 'You switched the set off',
  coach: 'You stopped it',
  gone: 'No longer in your pipeline',
};
/** where one person's run stands. @param {{ st?: string, why?: string, sent?: number }} r @param {number} of */
export function runLine(r, of) {
  const sent = +((r && r.sent) || 0);
  if (r.st === 'done') return { w: 'Finished', tone: 'good', line: `All ${sent} sent` };
  if (r.st === 'stopped')
    return { w: 'Stopped', tone: 'none', line: `${RUN_WHY[r.why] || 'Stopped'} · ${sent} of ${of} sent` };
  return { w: 'On it', tone: 'wait', line: `Email ${Math.min(sent + 1, of)} of ${of} is next` };
}

/** the line on a lead's page in Sales. @param {{ k?: string, sent?: number, of?: number } | null} x */
export function setLeadLine(x) {
  if (!x || !x.k) return '';
  const of = Math.max(1, +(x.of || 1));
  return `On: ${setName(x.k)}, email ${Math.min(+(x.sent || 0) + 1, of)} of ${of} is next`;
}

// A starter is a shape with prompts in square brackets for the coach to write over. It says nothing as fact:
// no price, date, result or offer is written for them, and a set cannot go on while a prompt is left.
const p = (/** @type {string} */ x) => ({ t: 'p', x });
export const SET_STARTERS = {
  download: [
    {
      n: 'Did it help?',
      gap: 2,
      subject: '[A question about the download, such as: did the plan make sense?]',
      blocks: [
        p('Hi {first_name},\n\n[One line asking how they got on with what they downloaded.]'),
        p('[The one thing most people miss in it, in two or three sentences.]'),
        p('Reply to this email if you have a question. I read every one.\n\n{coach_name}'),
      ],
    },
    {
      n: 'One step further',
      gap: 4,
      subject: '[The next thing to try after the download]',
      blocks: [
        p('Hi {first_name},\n\n[A tip that builds on the download, in three or four sentences.]'),
        p('[How you work with people on this, in one or two lines. No promise of a result.]'),
        { t: 'btn', x: 'See how I work', u: '{page_link}' },
        p('{coach_name}'),
      ],
    },
    {
      n: 'An open door',
      gap: 7,
      subject: '[An invitation to talk, in your own words]',
      blocks: [
        p('Hi {first_name},\n\n[Say who you help and what a first conversation with you is like.]'),
        { t: 'btn', x: 'Book a first call', u: '{booking_link}' },
        p('If now is not the time, no need to reply.\n\n{coach_name}'),
      ],
    },
  ],
  enquiry: [
    {
      n: 'Thanks for asking',
      gap: 0,
      subject: '[Thanks for getting in touch, in your own words]',
      blocks: [
        p('Hi {first_name},\n\n[Thank them, and say when and how you will be in touch.]'),
        p('[What happens on a first call with you, in two or three lines.]'),
        { t: 'btn', x: 'Book a first call', u: '{booking_link}' },
        p('{coach_name}'),
      ],
    },
    {
      n: 'How I work',
      gap: 3,
      subject: '[How your coaching works, in a few words]',
      blocks: [
        p(
          'Hi {first_name},\n\n[What a week of working with you looks like. Keep it to what you do, not what they will get.]',
        ),
        p('[One question people often ask you before starting, and your answer.]'),
        p('{coach_name}'),
      ],
    },
    {
      n: 'Still thinking?',
      gap: 5,
      subject: '[A gentle last note]',
      blocks: [
        p('Hi {first_name},\n\n[Say the door is open, and that there is no rush.]'),
        { t: 'btn', x: 'Book a first call', u: '{booking_link}' },
        p('This is the last note from me about it.\n\n{coach_name}'),
      ],
    },
  ],
  notnow: [
    {
      n: 'Is now better?',
      gap: 0,
      subject: '[You asked me to come back to you]',
      blocks: [
        p('Hi {first_name},\n\n[Remind them, kindly, that they asked you to get back in touch around now.]'),
        p('[What is new with you since you last spoke, in one or two lines.]'),
        { t: 'btn', x: 'Book a call', u: '{booking_link}' },
        p('{coach_name}'),
      ],
    },
    {
      n: 'One more try',
      gap: 7,
      subject: '[A second, shorter note]',
      blocks: [
        p('Hi {first_name},\n\n[One line: you are here when they are ready.]'),
        p(
          'If the time is still not right, reply with a month that suits and I will leave it until then.\n\n{coach_name}',
        ),
      ],
    },
  ],
};

/** a prompt left in square brackets, as the database looks for one. @param {{ subject?: string, preview?: string, blocks?: any[] }} c */
export function setPromptLeft(c) {
  const re = /\[[^\][]{2,}\]/;
  return (
    re.test(`${(c && c.subject) || ''} ${(c && c.preview) || ''}`) ||
    ((c && c.blocks) || []).some(b => re.test(String((b && b.x) || '')))
  );
}

/** What Ember AI is told a set is for. @param {string} k */
export function setDraftAbout(k) {
  if (k === 'download') return "after someone takes a free download from the coach's page";
  if (k === 'enquiry') return "after someone asks about coaching through the coach's page";
  return 'for someone who said "not now" to coaching and asked to hear again later';
}
/** the day each email of a set goes, counted from the day someone starts. @param {Array<{ gap?: number }>} emails */
export function setDays(emails) {
  let d = 0;
  return (emails || []).map(
    (e, i) => (d += i ? Math.max(1, Math.round(+e.gap || 0)) : Math.max(0, Math.round(+e.gap || 0))),
  );
}
