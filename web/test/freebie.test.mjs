// Marketing rethink, round 2: freebies laid out as a PDF (freebie.js, pdfdoc.js), Plan my week and a piece made
// into an email (content.js), and follow-up sets drafted by Ember AI (sets.js, set-draft.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { A4, pdfBytes, textWidth, wrapText, winBytes } from '../src/app/pdfdoc.js';
import {
  FREEBIE_GUIDE,
  FREEBIE_KINDS,
  recipeSection,
  menuSections,
  progSections,
  guideSection,
  freebieLine,
  freebiePages,
  inkOn,
} from '../src/app/freebie.js';
import { weekAsk, weekDays, pieceEmail } from '../src/app/content.js';
import { setDays, setDraftCheck } from '../src/app/sets.js';

const txt = bytes => Buffer.from(bytes).toString('latin1');

test('a PDF is a PDF: header, objects, cross-reference and end', () => {
  const out = txt(pdfBytes([[{ t: 'text', x: 56, y: 56, s: 12, str: 'Hello' }]], { title: 'T', author: 'A' }));
  assert.match(out, /^%PDF-1\.4/);
  assert.match(out, /\/Type \/Catalog/);
  assert.match(out, /xref\n0 \d+/);
  assert.match(out, /startxref\n\d+\n%%EOF\s*$/);
  assert.match(out, /\(Hello\) Tj/);
  // the cross-reference points at each object where it starts
  const start = +out.match(/startxref\n(\d+)/)[1];
  assert.equal(out.slice(start, start + 4), 'xref');
  const offs = [...out.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]);
  offs.forEach((o, i) => assert.equal(out.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`));
});

test('text that PDF would read as syntax is escaped, and curly quotes stay in WinAnsi', () => {
  const out = txt(pdfBytes([[{ t: 'text', x: 0, y: 0, s: 10, str: 'a (b) \\ c’s' }]]));
  assert.match(out, /\(a \\\(b\\\) \\\\ c\x92s\) Tj/);
  assert.equal(winBytes('€')[0], 0x80);
});

test('words wrap to the width, and a long word still fits', () => {
  const lines = wrapText('Seven high protein breakfasts for busy mornings', 12, 120);
  assert.ok(lines.length > 1);
  for (const l of lines) assert.ok(textWidth(l, 12) <= 120 + 1e-6, l);
  assert.ok(wrapText('x'.repeat(200), 10, 100).every(l => textWidth(l, 10) <= 100 + 1e-6));
});

test('a recipe from another site never carries its method; figures say whose they are', () => {
  const site = recipeSection(
    {
      title: 'Chilli',
      body: {
        url: 'https://example.com/chilli',
        from: 'Example Kitchen',
        how: 'Brown the mince.',
        items: [{ n: 'Beef mince', g: 500 }],
      },
    },
    { k: 520, p: 40, c: 30, f: 20, n: 1, of: 1 },
  );
  const all = JSON.stringify(site);
  assert.ok(!all.includes('Brown the mince'));
  assert.match(all, /The method is on Example Kitchen\./);
  assert.match(all, /food data/);
  const own = recipeSection({ title: 'Oats', body: { items: [] } }, { k: 400, p: 30, c: 50, f: 8, hand: true });
  assert.match(JSON.stringify(own), /own figures/);
  assert.equal(recipeSection({ title: 'x', body: {} }, null).blocks.filter(b => b.k === 'figs').length, 0);
});

test('training and food pages carry the general guidance line; a guide keeps its own words', () => {
  const prog = progSections(
    {
      days: [
        { n: 'Day A', items: [{ ex: 'squat', sets: 3, reps: '8', rest: 90 }] },
        { n: 'Rest', items: [] },
      ],
    },
    it => (it.ex === 'squat' ? 'Back squat' : ''),
  );
  assert.equal(prog.length, 1);
  assert.equal(prog[0].guide, true);
  assert.deepEqual(prog[0].blocks[0], { k: 'row', l: 'Back squat', r: '3 × 8 · rest 90 s' });
  const g = guideSection({ title: 'Eating out', body: { text: '# Before\nPlan **ahead**.\n- Pick protein' } });
  assert.deepEqual(
    g.blocks.map(b => b.k),
    ['h', 'p', 'li'],
  );
  assert.equal(g.blocks[1].x, 'Plan ahead.');
  assert.ok(Array.isArray(menuSections({ body: { days: [] } })));
  const pages = freebiePages({ title: 'T', by: 'Coach', sections: prog });
  assert.ok(JSON.stringify(pages).includes(FREEBIE_GUIDE));
});

test('a freebie lays out as a cover and one page a section at least, in A4', () => {
  const rec = recipeSection({ title: 'Oats', body: { items: [{ n: 'Oats', g: 60 }] } }, { k: 300, p: 12, c: 50, f: 6 });
  const pages = freebiePages({
    title: 'Breakfasts',
    line: freebieLine('recipes', 2),
    by: 'Aoife',
    brand: '#ffd400',
    sections: [rec, rec],
  });
  assert.equal(pages.length, 3);
  assert.equal(pages[0][0].w, A4.w);
  // a light colour takes dark words
  assert.equal(inkOn('#ffd400'), '#14201a');
  assert.equal(inkOn('#1d3b2f'), '#ffffff');
  const out = txt(pdfBytes(pages));
  assert.equal((out.match(/\/Type \/Page\b/g) || []).length, 3);
  assert.equal(freebieLine('prog', 1), '1 training day, with sets and reps.');
  assert.equal(FREEBIE_KINDS.length, 5);
});

test('Plan my week sends counts only, and lands five days with Sunday left free', () => {
  const ask = weekAsk({ ck: 4, pb: 1, fresh: 0, clients: 12, recipes: ['Protein oats'], free: ['Seven breakfasts'] });
  assert.match(ask, /4 check-ins answered/);
  assert.match(ask, /1 client hit a new personal best/);
  assert.ok(!/0 new/.test(ask));
  assert.ok(ask.length <= 400);
  assert.match(weekAsk({}), /A quiet week/);
  const days = weekDays('2026-12-19', 5); // a Saturday
  assert.deepEqual(days, ['2026-12-19', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
});

test('a piece becomes an email with the first name and a button to the page', () => {
  const e = pieceEmail({
    title: 'Protein at breakfast',
    hook: 'Most people eat too little protein early.',
    cap: 'Here is what I do. Try it.',
  });
  assert.equal(e.subject, 'Most people eat too little protein early.');
  assert.equal(e.preview, 'Here is what I do.');
  assert.match(e.blocks[0].x, /^Hi \{first_name\},/);
  assert.deepEqual(e.blocks[1], { t: 'btn', x: 'See how I coach', u: '{page_link}' });
});

test('a drafted set is checked: gaps snapped to the fixed list, a promise dropped', () => {
  const got = setDraftCheck({
    emails: [
      { subject: 'Your download', preview: 'p', blocks: [{ t: 'p', x: 'Hi {first_name}, here it is.' }], gap: 3 },
      { subject: 'A tip', preview: 'p', blocks: [{ t: 'p', x: 'One idea to try this week.' }], gap: 6 },
      {
        subject: 'Lose 10 kg',
        preview: 'p',
        blocks: [{ t: 'p', x: 'You will lose 10 kg in a month, guaranteed.' }],
        gap: 2,
      },
    ],
  });
  assert.ok(got);
  assert.equal(got.emails[0].gap, 0); // the first goes at once
  assert.ok([5, 7].includes(got.emails[1].gap));
  assert.equal(got.emails.length, 2);
  assert.ok(got.dropped.length >= 1);
  assert.deepEqual(setDays([{ gap: 0 }, { gap: 2 }, { gap: 3 }]), [0, 2, 5]);
  assert.equal(setDraftCheck(null), null);
});
