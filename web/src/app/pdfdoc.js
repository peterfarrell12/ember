// @ts-check
// A small PDF writer, made on the device for a coach's freebie (Marketing rethink, round 2, 21 December 2026).
// It knows A4 pages, the two standard fonts every PDF reader has (Helvetica and Helvetica-Bold, so no font
// file is fetched or embedded), filled boxes, lines and JPEG pictures. Nothing is sent anywhere from here: the
// bytes go to the coach's own private files only when they save the freebie.
//
// A page is a list of marks, laid out from the top left in points (A4 is 595 by 842):
//   { t: 'rect', x, y, w, h, c }               a filled box, c a colour like '#1d3b2f'
//   { t: 'line', x, y, x2, y2, c, lw }         a line
//   { t: 'text', x, y, s, str, b?, c? }        one line of text, y its top, s its size, b bold
//   { t: 'img', x, y, w, h, i }                picture i of opts.images, each { jpeg: Uint8Array, w, h }

export const A4 = { w: 595.28, h: 841.89 };

// widths of the printable ASCII characters (32 to 126), in thousandths of the size, from Adobe's metrics
// for the two standard fonts
const W_REG = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584,
];
const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611,
  556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389,
  280, 389, 584,
];
// the characters outside ASCII that the fonts' own encoding (WinAnsi) holds where Latin-1 does not
const WIN = {
  '€': 0x80,
  '‚': 0x82,
  '„': 0x84,
  '…': 0x85,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '™': 0x99,
};

/** One character as a byte of the fonts' encoding; anything they cannot draw becomes a plain stand-in. */
function code(ch) {
  if (WIN[ch]) return WIN[ch];
  const n = ch.charCodeAt(0);
  if (n === 9 || n === 10 || n === 13) return 32;
  if (n >= 32 && n <= 126) return n;
  if (n >= 0xa0 && n <= 0xff) return n;
  if (ch === '\u2009' || ch === '\u202f' || ch === '\u00a0') return 32;
  return 63; // '?'
}
/** The text as the fonts' bytes. @param {string} s */
export function winBytes(s) {
  return Array.from(String(s == null ? '' : s), code);
}

/** How wide a line is, in points. @param {string} s @param {number} size @param {boolean} [bold] */
export function textWidth(s, size, bold) {
  const tab = bold ? W_BOLD : W_REG;
  let w = 0;
  for (const b of winBytes(s)) w += b >= 32 && b <= 126 ? tab[b - 32] : b === 0x91 || b === 0x92 ? 222 : 556;
  return (w * size) / 1000;
}

/**
 * Words broken into lines no wider than `max` points. A word longer than a line is cut where it must be.
 * @param {string} s @param {number} size @param {number} max @param {boolean} [bold]
 * @returns {string[]}
 */
export function wrapText(s, size, max, bold) {
  const out = [];
  for (const para of String(s == null ? '' : s).split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (textWidth(word, size, bold) > max) {
        let i = word.length - 1;
        while (i > 1 && textWidth(word.slice(0, i), size, bold) > max) i--;
        if (line) out.push(line);
        out.push(word.slice(0, i));
        line = '';
        word = word.slice(i);
      }
      const next = line ? line + ' ' + word : word;
      if (textWidth(next, size, bold) <= max) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

const num = n => (Math.round(n * 100) / 100).toString();
/** '#rrggbb' as the three figures PDF wants; anything else is black. */
function rgb(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || ''));
  const v = m ? parseInt(m[1], 16) : 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map(x => num(x / 255)).join(' ');
}
/** a text string as PDF writes it: its bytes, with the three characters that would end it escaped */
function lit(s) {
  return (
    '(' +
    winBytes(s)
      .map(b => (b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : String.fromCharCode(b)))
      .join('') +
    ')'
  );
}

/** One page's drawing, in PDF's own words. @param {any[]} marks */
function pageStream(marks) {
  const H = A4.h,
    out = [];
  for (const m of marks || []) {
    if (!m || typeof m !== 'object') continue;
    if (m.t === 'rect') out.push(`${rgb(m.c)} rg ${num(m.x)} ${num(H - m.y - m.h)} ${num(m.w)} ${num(m.h)} re f`);
    else if (m.t === 'line')
      out.push(`${rgb(m.c)} RG ${num(m.lw || 1)} w ${num(m.x)} ${num(H - m.y)} m ${num(m.x2)} ${num(H - m.y2)} l S`);
    else if (m.t === 'text') {
      if (!String(m.str || '').trim()) continue;
      // y is the top of the line; the baseline sits about four fifths of the size below it
      out.push(
        `BT /${m.b ? 'F2' : 'F1'} ${num(m.s)} Tf ${rgb(m.c || '#14201a')} rg ${num(m.x)} ${num(H - m.y - m.s * 0.8)} Td ${lit(m.str)} Tj ET`,
      );
    } else if (m.t === 'img')
      out.push(`q ${num(m.w)} 0 0 ${num(m.h)} ${num(m.x)} ${num(H - m.y - m.h)} cm /Im${m.i | 0} Do Q`);
  }
  return out.join('\n');
}

const latin = s => Uint8Array.from(Array.from(s, ch => ch.charCodeAt(0) & 255));

/**
 * The whole file.
 * @param {any[][]} pages each a list of marks
 * @param {{ title?: string, author?: string, images?: Array<{ jpeg: Uint8Array, w: number, h: number }> }} [opts]
 * @returns {Uint8Array}
 */
export function pdfBytes(pages, opts = {}) {
  const imgs = (opts.images || []).filter(x => x && x.jpeg && x.jpeg.length && x.w > 0 && x.h > 0);
  const list = pages && pages.length ? pages : [[]];
  // objects: 1 catalog, 2 pages, 3 and 4 the fonts, 5 the information, then each picture, then a page and its
  // drawing for each page
  const objs = [];
  const add = body => (objs.push(body), objs.length);
  add(null);
  add(null);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add(`<< /Title ${lit(opts.title || '')} /Author ${lit(opts.author || '')} /Producer (Ember Train) >>`);
  const imgIds = imgs.map(im =>
    add({
      head: `<< /Type /XObject /Subtype /Image /Width ${im.w | 0} /Height ${im.h | 0} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpeg.length} >>`,
      bin: im.jpeg,
    }),
  );
  const xo = imgIds.length ? `/XObject << ${imgIds.map((id, i) => `/Im${i} ${id} 0 R`).join(' ')} >>` : '';
  const kids = [];
  for (const marks of list) {
    const s = latin(pageStream(marks));
    const content = add({ head: `<< /Length ${s.length} >>`, bin: s });
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(A4.w)} ${num(A4.h)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${xo} >> /Contents ${content} 0 R >>`,
      ),
    );
  }
  objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;

  const parts = [latin('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
  let at = parts[0].length;
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(at);
    const bits =
      typeof o === 'string'
        ? [latin(`${i + 1} 0 obj\n${o}\nendobj\n`)]
        : [latin(`${i + 1} 0 obj\n${o.head}\nstream\n`), o.bin, latin('\nendstream\nendobj\n')];
    for (const b of bits) {
      parts.push(b);
      at += b.length;
    }
  });
  const xref =
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${at}\n%%EOF\n`;
  parts.push(latin(xref));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
