// @ts-check
// "Bring what you already use": the rules for a coach's own material (coach onboarding round 2, owner's approval
// 3 December 2026). The screens are in 08xc-context.js; what Ember AI may send back is checked in
// supabase/functions/_shared/context-read.js.
//
// Everything is read on the device first. What goes to Ember AI is the words of a source, or the pages of a
// scan; a source that is plainly a list of people (clients' names and emails) is never sent: it is offered to
// Moving to Ember, which reads it on the device. Originals stay on the coach's computer.

export const CTX_MAX_SOURCES = 20;
export const CTX_MAX_BYTES = 25 * 1048576; // all files together
export const CTX_SCAN_MAX = 6 * 1048576; // a PDF sent as pages (a scan): the AI function's limit for a file
export const CTX_PART = 14000; // characters of one source read in one request
export const CTX_PARTS_MAX = 3; // parts of one source read; a longer one says so
export const CTX_LINKS_MAX = 6;

/**
 * What kind of file this is, from its name and type: how it will be read.
 * @param {string} name @param {string} [mime]
 * @returns {'pdf' | 'image' | 'docx' | 'xlsx' | 'csv' | 'text' | ''}
 */
export function ctxType(name, mime = '') {
  const n = String(name || '').toLowerCase(),
    m = String(mime || '').toLowerCase();
  if (m === 'application/pdf' || /\.pdf$/.test(n)) return 'pdf';
  if (/^image\/(jpeg|png|webp)$/.test(m) || /\.(jpe?g|png|webp)$/.test(n)) return 'image';
  if (/\.docx$/.test(n) || m.includes('wordprocessingml')) return 'docx';
  if (/\.xlsx$/.test(n) || m.includes('spreadsheetml')) return 'xlsx';
  if (/\.(csv|tsv)$/.test(n) || m === 'text/csv') return 'csv';
  if (/\.(txt|md|markdown|rtf)$/.test(n) || /^text\//.test(m)) return 'text';
  return '';
}

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
/**
 * True when text is plainly a list of people: several different email addresses, or a table headed with a name
 * and an email column. A form that asks for "Email" once is not one. Such a source is never sent to Ember AI.
 * @param {string} text
 */
export function peopleLike(text) {
  const t = String(text || '');
  const emails = new Set((t.match(EMAIL) || []).map(e => e.toLowerCase()));
  if (emails.size >= 3) return true;
  const head = (t.split(/\r?\n/).find(l => l.trim()) || '').toLowerCase(),
    cells = head.split(/[,;\t|]/).map(c => c.trim().replace(/^"|"$/g, ''));
  const has = (/** @type {RegExp} */ re) => cells.some(c => re.test(c));
  return (
    cells.length >= 2 &&
    has(/^(e-?mail|email address)$/) &&
    has(/^(name|first ?name|full ?name|client|client name|surname|last ?name)$/)
  );
}

/**
 * A source's words in parts no longer than one request takes, split at blank lines where it can.
 * @param {string} text
 * @returns {{ parts: string[], more: boolean }} `more` when the source was longer than what is read
 */
export function ctxParts(text, size = CTX_PART, max = CTX_PARTS_MAX) {
  const t = String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const parts = [];
  let at = 0;
  while (at < t.length && parts.length < max) {
    let end = Math.min(t.length, at + size);
    if (end < t.length) {
      const cut = t.lastIndexOf('\n\n', end);
      if (cut > at + size / 2) end = cut;
      else {
        const nl = t.lastIndexOf('\n', end);
        if (nl > at + size / 2) end = nl;
      }
    }
    parts.push(t.slice(at, end).trim());
    at = end;
  }
  return { parts: parts.filter(Boolean), more: at < t.length };
}

/**
 * Is what was pasted a document (a form, a guide, a welcome pack) and not a few lines about someone's coaching?
 * Long, and laid out over several lines. The first run then keeps it as something added, beside the box.
 * @param {string} text
 */
export function pastedDoc(text) {
  const t = String(text || '').trim();
  return t.length >= 400 && t.split(/\n/).filter(l => l.trim()).length >= 5;
}

/**
 * Web addresses typed or pasted, one a line or separated by spaces: only plain https addresses, each once.
 * @param {string} text
 */
export function ctxLinks(text) {
  const out = [];
  for (const raw of String(text || '').split(/[\s,]+/)) {
    let s = raw.trim().replace(/[)>.,;]+$/, '');
    if (!s) continue;
    if (!/^https?:\/\//i.test(s) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(s)) s = 'https://' + s;
    try {
      const u = new URL(s);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
      if (u.username || u.password || !u.hostname.includes('.')) continue;
      u.protocol = 'https:';
      if (!out.includes(u.href)) out.push(u.href);
    } catch (e) {
      /* not an address */
    }
    if (out.length >= CTX_LINKS_MAX) break;
  }
  return out;
}

/**
 * The words of a link, read by Ember's server (the `context` function): only what anyone with the link can
 * open. Rejects with { code }: not_a_link, private, page_refused, page_unreachable, not_text, empty,
 * personal_limit, session_expired or unreachable.
 * @param {{ url: string, key: string, token: () => Promise<string | undefined>, fetch?: typeof fetch }} access
 * @param {string} link
 * @returns {Promise<{ text: string, more: boolean, title: string, kind: string, site: string }>}
 */
export async function readContextLink(access, link) {
  const send = access.fetch || ((...a) => fetch(...a));
  let res, out;
  try {
    const token = await access.token();
    if (!token) throw 0;
    res = await send(access.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, apikey: access.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: link }),
    });
    out = await res.json().catch(() => null);
  } catch (e) {
    throw { code: 'unreachable' };
  }
  if (res.ok && out && typeof out.text === 'string' && out.text) return out;
  throw { code: (out && out.error && out.error.code) || 'unreachable' };
}

/* ---------- Word and Excel files, read on the device ----------
   Both are zip files of XML. Only the words are wanted, so this reads the zip's own list of files, inflates
   the one or two that hold the text with the browser's own DecompressionStream, and takes the words out. No
   library, and nothing leaves the device. */
const u16 = (/** @type {DataView} */ v, /** @type {number} */ o) => v.getUint16(o, true),
  u32 = (/** @type {DataView} */ v, /** @type {number} */ o) => v.getUint32(o, true);
/**
 * @param {ArrayBuffer} buf
 * @param {(name: string) => boolean} want
 * @returns {Promise<Record<string, string>>} the wanted files' text, by name
 */
export async function zipTexts(buf, want) {
  const v = new DataView(buf),
    bytes = new Uint8Array(buf),
    out = /** @type {Record<string, string>} */ ({});
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--)
    if (u32(v, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('not_zip');
  const count = u16(v, eocd + 10);
  let at = u32(v, eocd + 16),
    total = 0;
  const dec = new TextDecoder();
  for (let n = 0; n < count && at + 46 <= bytes.length; n++) {
    if (u32(v, at) !== 0x02014b50) break;
    const method = u16(v, at + 10),
      csize = u32(v, at + 20),
      usize = u32(v, at + 24),
      nlen = u16(v, at + 28),
      xlen = u16(v, at + 30),
      clen = u16(v, at + 32),
      local = u32(v, at + 42),
      name = dec.decode(bytes.subarray(at + 46, at + 46 + nlen));
    at += 46 + nlen + xlen + clen;
    if (!want(name) || usize > 20 * 1048576) continue;
    total += usize;
    if (total > 40 * 1048576) break; // a file that unpacks to far more than a document holds is not read
    const start = local + 30 + u16(v, local + 26) + u16(v, local + 28),
      data = bytes.subarray(start, start + csize);
    if (method === 0) out[name] = dec.decode(data);
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out[name] = await new Response(stream).text();
    }
  }
  return out;
}
const unxml = (/** @type {string} */ s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
/** The words of a Word document's main text, a paragraph a line. */
export function docxWords(/** @type {string} */ xml) {
  return String(xml || '')
    .split(/<\/w:p>/)
    .map(p =>
      unxml(
        p
          .replace(/<w:tab\b[^>]*\/>/g, '\t')
          .replace(/<w:br\b[^>]*\/>/g, '\n')
          .replace(/<\/w:tc>/g, '\t')
          .replace(/<w:t\b[^>]*>([^<]*)<\/w:t>|<[^>]+>/g, (_, t) => t || ''),
      ).replace(/[ \t]+$/g, ''),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
/** @param {ArrayBuffer} buf */
export async function docxText(buf) {
  const f = await zipTexts(buf, n => n === 'word/document.xml');
  if (!f['word/document.xml']) throw new Error('not_docx');
  return docxWords(f['word/document.xml']);
}
/** The rows of an Excel workbook's sheets as lines of comma-separated cells, the first three sheets. */
export async function xlsxText(/** @type {ArrayBuffer} */ buf) {
  const f = await zipTexts(buf, n => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = (f['xl/sharedStrings.xml'] || '')
    .split(/<\/si>/)
    .map(si =>
      unxml(si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<t\b[^>]*>([^<]*)<\/t>|<[^>]+>/g, (_, t) => t || '')),
    );
  const sheets = Object.keys(f)
    .filter(n => n.startsWith('xl/worksheets/'))
    .sort((a, b) => +a.replace(/\D/g, '') - +b.replace(/\D/g, ''))
    .slice(0, 3);
  if (!sheets.length) throw new Error('not_xlsx');
  const cell = (/** @type {string} */ s) => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  return sheets
    .map(n =>
      f[n]
        .split(/<\/row>/)
        .map(row =>
          [...row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)]
            .map(m => {
              const type = (/\bt="([^"]+)"/.exec(m[1]) || [])[1] || '',
                inner = m[2] || '',
                val = (/<v>([^<]*)<\/v>/.exec(inner) || [])[1] || '';
              if (type === 's') return shared[+val] || '';
              if (type === 'inlineStr')
                return unxml(inner.replace(/<t\b[^>]*>([^<]*)<\/t>|<[^>]+>/g, (_, t) => t || ''));
              return unxml(val);
            })
            .map(cell)
            .join(',')
            .replace(/,+$/, ''),
        )
        .filter(Boolean)
        .slice(0, 2000)
        .join('\n'),
    )
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Everything read from every source, as one list to show: one consultation and one check-in (a second of
 * either is kept as an ordinary form), habits and links each once, and the first welcome and about.
 * @param {{ src: string, pieces: any[] }[]} reads
 * @returns {any[]} pieces, each with `src` (which source it came from) and `id`
 */
export function ctxMerge(reads) {
  const out = [],
    seen = new Set();
  let n = 0;
  for (const r of reads)
    for (const p0 of r.pieces || []) {
      const p = { ...p0, src: r.src };
      if ((p.kind === 'consult' || p.kind === 'checkin') && out.some(x => x.kind === p.kind)) p.kind = 'form';
      if ((p.kind === 'welcome' || p.kind === 'about') && out.some(x => x.kind === p.kind)) continue;
      const key =
        p.kind +
        ':' +
        String(p.url || p.name || p.title || '')
          .toLowerCase()
          .trim();
      if (['habit', 'link', 'guide', 'list', 'form', 'programme', 'recipes'].includes(p.kind) && seen.has(key))
        continue;
      if (['screening', 'people'].includes(p.kind) && out.some(x => x.kind === p.kind && x.src === p.src)) continue;
      seen.add(key);
      p.id = 'p' + ++n;
      out.push(p);
    }
  return out;
}

/** The groups the pieces are shown in, in order, with the words for each. */
export const CTX_GROUPS = [
  { k: 'forms', t: 'Forms', kinds: ['consult', 'checkin', 'form'] },
  { k: 'hello', t: 'Your welcome and your page', kinds: ['welcome', 'about'] },
  { k: 'lib', t: 'For your Library', kinds: ['guide', 'list', 'link'] },
  { k: 'habits', t: 'Habits', kinds: ['habit'] },
  { k: 'other', t: 'Read by their own reader', kinds: ['programme', 'recipes'] },
  { k: 'left', t: 'Left out', kinds: ['screening', 'people'] },
];
/** One line saying what was found: "1 check-in form (12 questions), 3 guides and 2 links". */
export function ctxSummary(/** @type {any[]} */ pieces) {
  const c = (/** @type {string} */ k) => pieces.filter(p => p.kind === k),
    bits = [],
    n = (/** @type {number} */ x, /** @type {string} */ one, many = one + 's') => x + ' ' + (x === 1 ? one : many);
  for (const [k, word] of /** @type {const} */ ([
    ['consult', 'consultation form'],
    ['checkin', 'check-in form'],
  ]))
    for (const f of c(k)) bits.push(`1 ${word} (${n(f.qs.length, 'question')})`);
  if (c('form').length) bits.push(n(c('form').length, 'other form'));
  if (c('welcome').length) bits.push('your welcome');
  if (c('about').length) bits.push('words for your page');
  if (c('guide').length) bits.push(n(c('guide').length, 'guide'));
  if (c('list').length) bits.push(n(c('list').length, 'checklist'));
  if (c('link').length) bits.push(n(c('link').length, 'link'));
  if (c('habit').length) bits.push(n(c('habit').length, 'habit'));
  if (c('programme').length) bits.push(n(c('programme').length, 'programme'));
  if (c('recipes').length) bits.push('recipes');
  if (!bits.length) return '';
  return bits.length === 1 ? bits[0] : bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1];
}
