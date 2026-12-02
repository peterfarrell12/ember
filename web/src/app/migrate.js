// @ts-check
// Moving a coach to Ember from another coaching app: reading the client list they exported there.
//
// Nothing here knows about the screen: rows of cells in, plain data out. The reader goes by the column
// headings, so it copes with Trainerize's client export and with most spreadsheets a coach keeps. It never
// guesses: a name or an email it cannot find is left empty and said so, for the coach to settle.
//
// Ember never asks for a coach's login to another app and never copies from one. Each platform's own help
// pages say what a coach can take out (see the plan "Bring coaches over from Trainerize, Kahunas and 1Fit").

/** @typedef {{ id: string, n: string, steps: string[], note: string }} Platform */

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
  },
  {
    id: '1fit',
    n: '1Fit',
    steps: [
      'Ask 1Fit for your client list as a spreadsheet (CSV), or download it if your plan offers that.',
      'Choose the file below, or paste names and emails from wherever you keep them.',
    ],
    note: 'Ember has not yet seen a 1Fit export, so check the list below carefully before bringing anyone in.',
  },
  {
    id: 'sheet',
    n: 'A spreadsheet',
    steps: [
      'Save your client list as CSV (in Excel or Google Sheets: File, Save as or Download, CSV).',
      'Choose the file below, or copy the rows and paste them.',
    ],
    note: 'Ember looks for columns headed name (or first and last name), email and phone.',
  },
  {
    id: 'other',
    n: 'Another app',
    steps: [
      'Look in that app for an export of your clients, usually under Clients or Settings.',
      'Choose the file below, or paste names and emails.',
    ],
    note: 'Ember reads most client lists that have a name and an email column.',
  },
];

export const platformOf = (/** @type {string} */ id) => PLATFORMS.find(p => p.id === id) || null;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[\d\s()./-]{7,}$/;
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
  status: ['status', 'clientstatus', 'state'],
};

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
 * @typedef {{ name: string, email: string, phone: string, status: string, old: boolean, row: number,
 *   issues: string[] }} Found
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
 * @returns {{ clients: Found[], headed: boolean, skipped: number }}
 */
export function readClients(rows) {
  /** @type {Found[]} */
  const clients = [];
  let skipped = 0;
  let start = 0;
  /** @type {Record<string, number> | null} */
  let at = null;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    at = headingsOf(rows[i]);
    if (at) {
      start = i + 1;
      break;
    }
  }
  const seen = new Set();
  for (let r = start; r < rows.length; r++) {
    const cells = rows[r].map(c => String(c == null ? '' : c).trim());
    let name, email, phone, status;
    if (at) {
      const get = (/** @type {string} */ k) => (at && at[k] !== undefined ? cells[at[k]] || '' : '');
      name = tidyName(get('first') || get('last') ? get('first') + ' ' + get('last') : get('name'));
      if (!name && at.name !== undefined && at.first !== undefined) name = tidyName(get('name'));
      email = get('email');
      phone = get('phone');
      status = get('status');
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
    const old = /deactiv|inactiv|archiv|cancel|former|ended|paused/i.test(status);
    if (old) issues.push('Marked ' + status.toLowerCase() + ' in the file.');
    clients.push({ name, email, phone, status, old, row: r + 1, issues });
  }
  return { clients, headed: !!at, skipped };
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
