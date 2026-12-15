// @ts-check
// Moving a coach to Ember from another coaching app: reading the client list they exported there.
//
// Nothing here knows about the screen: rows of cells in, plain data out. The reader goes by the column
// headings, so it copes with Trainerize's client export and with most spreadsheets a coach keeps. It never
// guesses: a name or an email it cannot find is left empty and said so, for the coach to settle.
//
// Ember never asks for a coach's login to another app and never copies from one. Each platform's own help
// pages say what a coach can take out (see the plan "Bring coaches over from Trainerize, Kahunas and 1Fit").

/** @typedef {{ id: string, n: string, steps: string[], note: string, progSteps: string[], progNote: string }} Platform */

/** Where a coach can be coming from, and how they get their client list out. @type {Platform[]} */
export const PLATFORMS = [
  {
    id: 'trainerize',
    n: 'Trainerize',
    steps: [
      'In Trainerize on a computer, open Clients.',
      'Choose Active. Do Pending as well if you have clients who have not started yet.',
      'Tick the clients to bring, then press the export button at the top right.',
      'A spreadsheet (CSV) downloads. Choose it below.',
    ],
    note: 'Trainerize lets a coach export a client list only: names and contact details. Their help pages say workout history, progress and body measurements cannot be exported.',
    progSteps: [
      'In Trainerize on a computer, open a programme from your master programmes.',
      'Choose Print, then Save as PDF.',
      'Do the same for each programme you want, then choose the PDFs below.',
    ],
    progNote: 'Trainerize cannot export a programme in any other way.',
  },
  {
    id: 'kahunas',
    n: 'Kahunas',
    steps: [
      'Kahunas sends a client’s full data to that client, not to you, so start with your list of names and emails.',
      'If you can download your client list from Kahunas, choose that file below.',
      'If not, copy the names and emails from wherever you keep them and paste them below.',
    ],
    note: 'Each client can ask Kahunas for a copy of their own data and bring their history into Ember themselves.',
    progSteps: [
      'Open a workout programme in Kahunas.',
      'Download or print it as a PDF if you can, or take photos of the pages.',
      'Choose the files below, or copy the programme and paste it as text.',
    ],
    progNote: 'Use your own templates rather than a client’s copy, so no client’s details go with it.',
  },
  {
    id: '1fit',
    n: '1Fit',
    steps: [
      'Ask 1Fit for your client list as a spreadsheet (CSV), or download it if your plan offers that.',
      'Choose the file below, or paste names and emails from wherever you keep them.',
    ],
    note: 'Ember has not yet seen a 1Fit export, so check the list below carefully before bringing anyone in.',
    progSteps: [
      'Open a programme in 1Fit.',
      'Print it as a PDF, take photos of it, or copy it as text.',
      'Choose the files below, or paste the text.',
    ],
    progNote: 'Use your own templates rather than a client’s copy, so no client’s details go with it.',
  },
  {
    id: 'everfit',
    n: 'Everfit',
    steps: [
      'Look in Everfit for an export of your client list, usually under Clients or Settings, and download it as a spreadsheet (CSV).',
      'Choose the file below, or paste names and emails from wherever you keep them.',
    ],
    note: 'Ember has not yet seen a Everfit export, so check the list below carefully before bringing anyone in.',
    progSteps: [
      'Open a programme in Everfit.',
      'Print it as a PDF, take photos of it, or copy it as text.',
      'Choose the files below, or paste the text.',
    ],
    progNote: 'Use your own templates rather than a client’s copy, so no client’s details go with it.',
  },
  {
    id: 'truecoach',
    n: 'TrueCoach',
    steps: [
      'Look in TrueCoach for an export of your client list, usually under Clients or Settings, and download it as a spreadsheet (CSV).',
      'Choose the file below, or paste names and emails from wherever you keep them.',
    ],
    note: 'Ember has not yet seen a TrueCoach export, so check the list below carefully before bringing anyone in.',
    progSteps: [
      'Open a programme in TrueCoach.',
      'Print it as a PDF, take photos of it, or copy it as text.',
      'Choose the files below, or paste the text.',
    ],
    progNote: 'Use your own templates rather than a client’s copy, so no client’s details go with it.',
  },
  {
    id: 'sheet',
    n: 'A spreadsheet',
    steps: [
      'Save your client list as CSV (in Excel or Google Sheets: File, Save as or Download, CSV).',
      'Choose the file below, or copy the rows and paste them.',
    ],
    note: 'Ember looks for columns headed name (or first and last name), email, phone, status and notes. Any other column is named and left out.',
    progSteps: [
      'Save each programme as a PDF (File, Download or Print, PDF), or copy it as text.',
      'Choose the PDFs below, or paste the text.',
    ],
    progNote: 'A programme laid out as days, exercises, sets and reps reads best.',
  },
  {
    id: 'other',
    n: 'Another app',
    steps: [
      'Look in that app for an export of your clients, usually under Clients or Settings.',
      'Choose the file below, or paste names and emails.',
    ],
    note: 'Ember reads most client lists that have a name and an email column.',
    progSteps: [
      'Print or save each programme as a PDF, take photos of it, or copy it as text.',
      'Choose the files below, or paste the text.',
    ],
    progNote: 'Use your own templates rather than a client’s copy, so no client’s details go with it.',
  },
];

export const platformOf = (/** @type {string} */ id) => PLATFORMS.find(p => p.id === id) || null;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[\d\s()./-]{7,}$/;
/** the most of a client's note that is brought over */
export const NOTE_MAX = 1000;
const norm = (/** @type {string} */ s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

// headings, after norm(): the first that matches wins, so the more exact ones come first
const HEAD = {
  first: ['firstname', 'first', 'givenname', 'forename'],
  last: ['lastname', 'last', 'surname', 'familyname'],
  name: ['fullname', 'clientname', 'name', 'client', 'athlete', 'athletename'],
  email: ['email', 'emailaddress', 'clientemail', 'mail'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'cell', 'cellphone', 'telephone', 'tel'],
  status: ['status', 'clientstatus', 'state', 'accountstatus'],
  notes: ['notes', 'note', 'clientnotes', 'coachnotes', 'privatenotes', 'comments', 'comment', 'about'],
};

/**
 * What a status written in another app means for the list: who starts ticked, and nothing more. Ember makes
 * no status of its own from it; the coach's record keeps the word as it was written.
 * @param {string} status
 * @returns {'' | 'active' | 'pending' | 'paused' | 'old'}
 */
export function statusKind(status) {
  const s = String(status || '').toLowerCase();
  if (!s.trim()) return '';
  if (/deactiv|inactiv|not active|archiv|cancel|former|ended|expired|deleted|lost/.test(s)) return 'old';
  if (/paus|hold|frozen|suspend/.test(s)) return 'paused';
  if (/pending|invit|not started|notstarted|waiting|lead|trial|new/.test(s)) return 'pending';
  if (/activ|current|live|connected|accepted|client/.test(s)) return 'active';
  return '';
}

/**
 * The columns of a file that Ember does not bring in, each with how many rows had something in it, so
 * nothing is dropped without a word.
 * @param {string[][]} rows
 * @param {Record<string, number>} at
 * @param {number} head the row the headings are on
 * @returns {{ h: string, n: number }[]}
 */
export function columnsLeft(rows, at, head) {
  const used = new Set(Object.values(at)),
    heads = rows[head] || [];
  /** @type {{ h: string, n: number }[]} */
  const out = [];
  let width = heads.length;
  for (let r = head + 1; r < rows.length; r++) width = Math.max(width, rows[r].length);
  for (let i = 0; i < width; i++) {
    if (used.has(i)) continue;
    let n = 0;
    for (let r = head + 1; r < rows.length; r++) if (String(rows[r][i] == null ? '' : rows[r][i]).trim()) n++;
    if (!n) continue;
    const h = String(heads[i] == null ? '' : heads[i])
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    out.push({ h: h || 'Column ' + (i + 1) + ' (no heading)', n });
  }
  return out;
}

/**
 * Which column holds what, from a heading row. Returns null when the row does not look like headings.
 * @param {string[]} row
 */
export function headingsOf(row) {
  const keys = row.map(norm);
  /** @type {Record<string, number>} */
  const at = {};
  for (const [k, names] of Object.entries(HEAD))
    for (const n of names) {
      const i = keys.indexOf(n);
      if (i >= 0 && !Object.values(at).includes(i)) {
        at[k] = i;
        break;
      }
    }
  const hasName = at.name !== undefined || at.first !== undefined;
  if (!hasName && at.email === undefined) return null;
  // a heading row holds words, not an address
  if (row.some(c => EMAIL.test(String(c).trim()))) return null;
  return at;
}

/**
 * @typedef {{ name: string, email: string, phone: string, status: string, notes: string, old: boolean,
 *   sk: '' | 'active' | 'pending' | 'paused' | 'old', row: number, issues: string[] }} Found
 */

const tidyName = (/** @type {string} */ s) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Clients from the rows of a spreadsheet or a pasted list.
 * With headings, each column is read by its heading. Without, each row is a name and maybe an email and a
 * phone number, in any order (what the old "Add several clients" box took).
 * @param {string[][]} rows
 * @returns {{ clients: Found[], headed: boolean, skipped: number, left: { h: string, n: number }[] }}
 */
export function readClients(rows) {
  /** @type {Found[]} */
  const clients = [];
  let skipped = 0;
  let start = 0;
  /** @type {Record<string, number> | null} */
  let at = null,
    head = -1;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    at = headingsOf(rows[i]);
    if (at) {
      head = i;
      start = i + 1;
      break;
    }
  }
  const seen = new Set();
  for (let r = start; r < rows.length; r++) {
    const cells = rows[r].map(c => String(c == null ? '' : c).trim());
    let name, email, phone, status;
    let notes = '';
    if (at) {
      const get = (/** @type {string} */ k) => (at && at[k] !== undefined ? cells[at[k]] || '' : '');
      name = tidyName(get('first') || get('last') ? get('first') + ' ' + get('last') : get('name'));
      if (!name && at.name !== undefined && at.first !== undefined) name = tidyName(get('name'));
      email = get('email');
      phone = get('phone');
      status = get('status');
      notes = get('notes');
    } else {
      email = cells.find(c => EMAIL.test(c)) || '';
      phone = cells.find(c => c !== email && PHONE.test(c) && /\d{6,}/.test(c.replace(/\D/g, ''))) || '';
      name = tidyName(cells.find(c => c && c !== email && c !== phone) || '');
      status = '';
    }
    if (!name && !email) {
      if (cells.some(Boolean)) skipped++;
      continue;
    }
    const issues = [];
    email = email.toLowerCase();
    if (email && !EMAIL.test(email)) {
      issues.push('That email does not look right, so it is left out.');
      email = '';
    }
    if (!email) issues.push('No email: added as a client you track yourself.');
    if (!name) {
      name = email.split('@')[0];
      issues.push('No name in the file: the start of the email is used.');
    }
    if (name.length > 40) {
      name = name.slice(0, 40).trim();
      issues.push('Name shortened to 40 characters.');
    }
    const key = email || 'n:' + name.toLowerCase();
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    // a phone number is kept as it was written, or left out and said: never mended
    phone = phone.replace(/\s+/g, ' ').trim();
    if (phone && !(PHONE.test(phone) && phone.replace(/\D/g, '').length >= 6 && phone.length <= 30)) {
      issues.push('That phone number does not look right, so it is left out.');
      phone = '';
    }
    notes = notes.replace(/[ \t]+/g, ' ').trim();
    if (notes.length > NOTE_MAX) {
      notes = notes.slice(0, NOTE_MAX).trim();
      issues.push('Their note is long: the first ' + NOTE_MAX + ' characters are kept.');
    }
    status = status.replace(/\s+/g, ' ').trim().slice(0, 30);
    const sk = statusKind(status),
      old = sk === 'old' || sk === 'paused';
    if (old) issues.push('Marked ' + status.toLowerCase() + ' in the file.');
    clients.push({ name, email, phone, status, notes, old, sk, row: r + 1, issues });
  }
  return { clients, headed: !!at, skipped, left: at && head >= 0 ? columnsLeft(rows, at, head) : [] };
}

/**
 * Mark those who are already the coach's clients. The same email is the same person (`have`); only the same
 * name might be someone else (`same`), so that is said and left for the coach to decide.
 * @param {Found[]} found
 * @param {{ emails: string[], names: string[] }} have
 */
export function alreadyHave(found, have) {
  const em = new Set(have.emails.map(e => String(e || '').toLowerCase()).filter(Boolean));
  const nm = new Set(have.names.map(n => tidyName(n).toLowerCase()).filter(Boolean));
  return found.map(f => {
    const byMail = !!f.email && em.has(f.email);
    return { ...f, have: byMail, same: !byMail && nm.has(f.name.toLowerCase()) };
  });
}

/**
 * Rows from text pasted into the box: a line a client, and a comma, a tab or a semicolon between the cells
 * (each line on its own, since a paste can mix them).
 * @param {string} text
 */
export const pastedRows = text =>
  String(text || '')
    .split(/\r?\n/)
    .map(l => l.split(/[,\t;]/).map(x => x.trim()))
    .filter(r => r.some(Boolean));

/* ---------- a programme read by Ember AI from the coach's export ---------- */

const GROUP_IDS = ['legs', 'glutes', 'chest', 'back', 'shoulders', 'arms', 'core', 'power', 'cond', 'mobility'];
const str = (/** @type {any} */ x, n = 60) =>
  String(x == null ? '' : x)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const whole = (/** @type {any} */ x, lo = 0, hi = 9999) => {
  const n = typeof x === 'string' ? parseFloat(x) : x;
  return typeof n === 'number' && isFinite(n) && n >= lo && n <= hi ? Math.round(n) : null;
};

/**
 * @typedef {{ ex: string, name: string, g: string, sets: number | null, reps: string, rest: number | null,
 *   note: string, doubt: string }} ReadItem
 * @typedef {{ n: string, weeks: number | null, days: { n: string, items: ReadItem[] }[], missed: string[],
 *   doubts: number }} ReadProgramme
 */

/**
 * Check what Ember AI read from a programme. Nothing is filled in: a missing set count or rep range stays
 * missing and becomes a doubt for the coach to settle; an exercise id that is not in the catalogue is kept
 * as the name it was written under.
 * @param {any} r what the AI replied
 * @param {Set<string>} ids the catalogue's exercise ids
 * @returns {ReadProgramme | null}
 */
export function cleanProgramme(r, ids) {
  if (!r || !Array.isArray(r.days)) return null;
  let doubts = 0;
  const days = r.days
    .slice(0, 14)
    .map((/** @type {any} */ d, /** @type {number} */ i) => {
      const items = (Array.isArray(d && d.items) ? d.items : [])
        .slice(0, 40)
        .map((/** @type {any} */ it) => {
          if (!it) return null;
          const ex = ids.has(String(it.ex || '')) ? String(it.ex) : '';
          const name = str(it.name);
          if (!ex && !name) return null;
          const sets = whole(it.sets, 1, 50),
            reps = str(it.reps, 14),
            rest = whole(it.rest, 0, 900);
          const why = [str(it.doubt, 120)].filter(Boolean);
          if (sets === null) why.push('Sets not given.');
          if (!reps) why.push('Reps not given.');
          if (why.length) doubts++;
          return {
            ex,
            name,
            g: GROUP_IDS.includes(it.group) ? it.group : 'legs',
            sets,
            reps,
            rest,
            note: str(it.note, 90),
            doubt: why.join(' '),
          };
        })
        .filter(Boolean);
      return { n: str(d && d.name, 40) || 'Day ' + (i + 1), items: /** @type {ReadItem[]} */ (items) };
    })
    .filter((/** @type {{ items: ReadItem[] }} */ d) => d.items.length);
  if (!days.length) return null;
  return {
    n: str(r.name, 50) || 'Imported programme',
    weeks: whole(r.weeks, 1, 52),
    days,
    missed: (Array.isArray(r.missed) ? r.missed : [])
      .map((/** @type {any} */ m) => str(m, 160))
      .filter(Boolean)
      .slice(0, 10),
    doubts,
  };
}

/* ---------- nutrition targets: copied exactly, and checked ---------- */

/**
 * @typedef {{ k: number | null, kT?: number | null, p: number | null, c: number | null, f: number | null }} Tg
 * @typedef {{ made: number | null, off: number | null, kj: number | null, ok: boolean, says: string[] }} TgCheck
 */
const num0 = (/** @type {any} */ x) => {
  const n = typeof x === 'number' ? x : parseFloat(String(x == null ? '' : x).replace(/,/g, ''));
  return isFinite(n) && n > 0 ? n : null;
};

/**
 * Check a set of targets as the coach had them. Nothing is changed: what does not add up is said, with the
 * two figures, for the coach to choose. Protein and carbohydrate count 4 kcal a gram and fat 9; within 5% is
 * a match (labels and apps round).
 * @param {Tg} t
 * @returns {TgCheck}
 */
export function checkTargets(t) {
  const says = [];
  const k = num0(t.k),
    p = num0(t.p),
    c = num0(t.c),
    f = num0(t.f);
  let kj = null;
  // a figure in kilojoules: too high for kcal, ordinary once divided by 4.184
  if (k && k > 6000 && k / 4.184 >= 1000 && k / 4.184 <= 6000) {
    kj = Math.round(k / 4.184 / 10) * 10;
    says.push(
      `${Math.round(k).toLocaleString('en-IE')} looks like kilojoules: that is about ${kj.toLocaleString('en-IE')} kcal.`,
    );
  } else if (k && (k < 1000 || k > 6000)) says.push('Calories should be between 1,000 and 6,000 a day.');
  const made = p && c && f ? Math.round(p * 4 + c * 4 + f * 9) : null;
  const base = kj || k;
  let off = null;
  if (made && base && Math.abs(made - base) > base * 0.05) {
    off = made - base;
    says.push(
      `${p} g protein, ${c} g carbohydrate and ${f} g fat make ${made.toLocaleString('en-IE')} kcal, not ${Math.round(base).toLocaleString('en-IE')}.`,
    );
  }
  for (const [v, n] of /** @type {[number | null, string][]} */ ([
    [p, 'Protein'],
    [c, 'Carbohydrate'],
    [f, 'Fat'],
  ]))
    if (v && v > 600) says.push(`${n} of ${v} g a day is more than any target would be: check it is grams.`);
  return { made, off, kj, ok: !!k && !says.length, says };
}

const TG_HEAD = {
  k: ['calories', 'kcal', 'caloriesperday', 'dailycalories', 'calorietarget', 'energy', 'energykcal', 'kcaltarget'],
  kT: ['trainingdaycalories', 'trainingcalories', 'kcaltrainingday', 'trainingdaykcal'],
  p: ['protein', 'proteing', 'proteingrams', 'proteintarget'],
  c: ['carbs', 'carbohydrate', 'carbohydrates', 'carbsg', 'carbohydrateg', 'carbtarget', 'carbstarget'],
  f: ['fat', 'fats', 'fatg', 'fattarget'],
};

/**
 * Targets from a spreadsheet: one client a row, found by email or name, with calories and grams as written.
 * Returns null when the rows have no calories column.
 * @param {string[][]} rows
 */
export function readTargets(rows) {
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const keys = rows[i].map(norm);
    /** @type {Record<string, number>} */
    const at = {};
    for (const [k, names] of Object.entries(TG_HEAD)) {
      const j = keys.findIndex(x => names.includes(x));
      if (j >= 0) at[k] = j;
    }
    const who = headingsOf(rows[i]);
    if (at.k === undefined || !who) continue;
    const out = [];
    for (const row of rows.slice(i + 1)) {
      const cells = row.map(x => String(x == null ? '' : x).trim());
      const get = (/** @type {string} */ k) => (who[k] !== undefined ? cells[who[k]] || '' : '');
      const name = tidyName(get('first') || get('last') ? get('first') + ' ' + get('last') : get('name')),
        email = get('email').toLowerCase();
      if (!name && !email) continue;
      const v = (/** @type {string} */ k) => (at[k] !== undefined ? num0(cells[at[k]]) : null);
      out.push({ name, email, t: { k: v('k'), kT: v('kT'), p: v('p'), c: v('c'), f: v('f') } });
    }
    return out;
  }
  return null;
}

/* ---------- the queue of programmes being read ---------- */

/** How many programmes can be waiting, being read or waiting to be checked at once. */
export const QUEUE_MAX = 30;

/**
 * @typedef {'wait' | 'read' | 'check' | 'saved' | 'skip' | 'fail'} QueueState
 * Waiting to be read, being read, read and waiting for the coach, saved to the Library, put aside by the coach,
 * or could not be read (with the reason, and a way to try again).
 */

/**
 * How the queue stands. `open` is what still takes a place in it.
 * @param {{ st: QueueState }[]} q
 */
export function queueCounts(q) {
  const c = { wait: 0, read: 0, check: 0, saved: 0, skip: 0, fail: 0, open: 0 };
  for (const x of q || []) if (x && c[x.st] !== undefined) c[x.st]++;
  c.open = c.wait + c.read + c.check;
  return c;
}

/**
 * The next to read: the first still waiting, and never a second while one is being read.
 * @template {{ st: QueueState }} T
 * @param {T[]} q
 * @returns {T | null}
 */
export function queueNext(q) {
  if ((q || []).some(x => x.st === 'read')) return null;
  return (q || []).find(x => x.st === 'wait') || null;
}

/**
 * A failure that the next file would only repeat (the day's allowance used up, Ember AI off or declined, signed
 * out), so the reader stops and the rest are left to try again.
 * @param {string | undefined} code
 */
export const queueStops = code =>
  [
    'daily_limit',
    'personal_limit',
    'ai_off',
    'ai_declined',
    'session_expired',
    'not_granted',
    'sampling_disabled',
    'not_declared',
    'capability_disabled',
    'capability_removed',
  ].includes(String(code || ''));

/* ---------- the move tracker: how far a coach has got ---------- */

/**
 * @typedef {object} Move one coach's move, as the database gives it: stages and counts only, never a client
 * @property {string} from the app they are leaving (a platform's id)
 * @property {string} started
 * @property {string} updated
 * @property {number} clients brought in from a list
 * @property {number} progs programmes saved after checking
 * @property {number} plans meal plans saved after checking
 * @property {number} targets sets of targets sent or saved
 * @property {boolean} kit their forms and welcome are set
 * @property {boolean} exports Ember has their export files (an admin's mark)
 * @property {boolean} done
 * @property {number} invited invitations made since the move started
 * @property {number} accepted of those, how many were accepted
 * @property {string} [coach] for an admin only: the coach's id
 * @property {string} [email] for an admin only
 * @property {string} [note] for an admin only
 */

const count = v => Math.max(0, Math.min(5000, Math.round(Number(v) || 0)));

/**
 * A row from the server, made safe to draw. Anything that is not a row is null.
 * @param {any} r
 * @returns {Move | null}
 */
export function moveClean(r) {
  if (!r || typeof r !== 'object' || typeof r.from !== 'string' || !/^[a-z0-9]{2,12}$/.test(r.from)) return null;
  /** @type {Move} */
  const m = {
    from: r.from,
    started: String(r.started || ''),
    updated: String(r.updated || ''),
    clients: count(r.clients),
    progs: count(r.progs),
    plans: count(r.plans),
    targets: count(r.targets),
    kit: r.kit === true,
    exports: r.exports === true,
    done: r.done === true,
    invited: count(r.invited),
    accepted: count(r.accepted),
  };
  m.accepted = Math.min(m.accepted, m.invited);
  if (typeof r.coach === 'string') {
    m.coach = r.coach;
    m.email = String(r.email || '').slice(0, 200);
    m.note = String(r.note || '').slice(0, 280);
  }
  return m;
}

const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);

/**
 * The nine stages of a move, in order, each done or not with a few words. Made by counting: a stage is done when
 * the thing was really brought in, and "Done" only when the coach or Ember said so.
 * @param {Move} m
 * @returns {{ id: string, n: string, done: boolean, line: string }[]}
 */
export function moveStages(m) {
  const any = m.clients + m.progs + m.plans + m.targets > 0;
  return [
    {
      id: 'exports',
      n: 'Exports received',
      done: m.exports || any,
      line: m.exports ? 'Ember has your files' : any ? 'Read on your device' : 'Not yet',
    },
    {
      id: 'clients',
      n: 'Clients in',
      done: m.clients > 0,
      line: m.clients ? many(m.clients, 'client', 'clients') : 'Not yet',
    },
    {
      id: 'progs',
      n: 'Programmes in',
      done: m.progs > 0,
      line: m.progs ? many(m.progs, 'programme', 'programmes') : 'Not yet',
    },
    {
      id: 'plans',
      n: 'Meal plans in',
      done: m.plans > 0,
      line: m.plans ? many(m.plans, 'meal plan', 'meal plans') : 'Not yet',
    },
    {
      id: 'targets',
      n: 'Targets in',
      done: m.targets > 0,
      line: m.targets ? many(m.targets, 'client', 'clients') : 'Not yet',
    },
    { id: 'kit', n: 'Forms and welcome set', done: m.kit, line: m.kit ? 'Set' : 'Not yet' },
    {
      id: 'invited',
      n: 'Clients invited',
      done: m.invited > 0,
      line: m.invited ? many(m.invited, 'invitation', 'invitations') : 'Not yet',
    },
    {
      id: 'accepted',
      n: 'Clients accepted',
      done: m.invited > 0 && m.accepted >= m.invited,
      line: m.invited ? m.accepted + ' of ' + m.invited : 'Not yet',
    },
    { id: 'done', n: 'Done', done: m.done, line: m.done ? 'Finished' : 'Not yet' },
  ];
}

/**
 * The first stage still open that the coach can do something about, or '' when there is none. Meal plans and
 * targets are never "next" by themselves once clients and programmes are in: not every coach has them.
 * @param {Move} m
 */
export function moveNext(m) {
  if (m.done) return '';
  if (!m.clients) return 'clients';
  if (!m.progs) return 'progs';
  if (!m.kit) return 'kit';
  if (m.invited > m.accepted) return 'accepted';
  return '';
}

/**
 * A move in one line, for a list of coaches: how many stages are done and the counts.
 * @param {Move} m
 */
export function moveLine(m) {
  const st = moveStages(m),
    parts = [
      m.clients ? many(m.clients, 'client', 'clients') : '',
      m.progs ? many(m.progs, 'programme', 'programmes') : '',
      m.plans ? many(m.plans, 'meal plan', 'meal plans') : '',
      m.invited ? m.accepted + ' of ' + m.invited + ' accepted' : '',
    ].filter(Boolean);
  return (
    st.filter(x => x.done).length + ' of ' + st.length + ' stages' + (parts.length ? ' · ' + parts.join(' · ') : '')
  );
}
