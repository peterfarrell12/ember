/* ================= small charts for the coach's pages =================
   Two shapes, drawn as SVG so they scale with the card: bars for a figure a day or a week, and a line for
   something that moves slowly. Each takes plain numbers (null where there is none), says what it shows to a
   screen reader, and uses the app's own colours so it reads in light and dark. Nothing here knows about
   clients: the sections that use them say what the figures are and where they came from. */
const CH_TONE = {
  good: 'var(--good)',
  ice: 'var(--ice)',
  gold: 'var(--gold)',
  ember: 'var(--ember)',
  muted: 'var(--line)',
};
/* a line: vals are numbers (null where there is none). opts: tone, guide (with guideLabel), band, spans, dots, h,
   labels, min, max, and alt: a second run of the same length drawn dashed behind it (an expected line) */
/* bars: items are { v, tone, tip }. opts: max, guide (a line across, with guideLabel), h, labels (a few along the foot) */
function chBars(items, opts = {}) {
  const W = 600,
    H = opts.h || 130,
    foot = opts.labels ? 16 : 2,
    top = 14,
    n = items.length || 1,
    max = Math.max(opts.max || 0, opts.guide || 0, ...items.map(x => x.v || 0)) * 1.06 || 1,
    slot = W / n,
    bw = Math.max(2, Math.min(26, slot * 0.72)),
    y = v => top + (1 - v / max) * (H - top - foot),
    said =
      opts.say ||
      items
        .filter(x => x.v != null)
        .map(x => x.tip || '')
        .filter(Boolean)
        .join(', ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(said)}" preserveAspectRatio="none">
    ${items
      .map((x, i) => {
        const cx = i * slot + slot / 2;
        if (x.v == null || x.v <= 0)
          return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${H - foot - 2}" width="${bw.toFixed(1)}" height="2" rx="1" fill="var(--line)"><title>${esc(x.tip || '')}</title></rect>`;
        const yy = y(x.v);
        return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - foot - yy).toFixed(1)}" rx="${Math.min(4, bw / 2).toFixed(1)}" fill="${CH_TONE[x.tone] || 'var(--primary)'}"><title>${esc(x.tip || '')}</title></rect>`;
      })
      .join('')}
    ${opts.guide ? `<line x1="0" x2="${W}" y1="${y(opts.guide).toFixed(1)}" y2="${y(opts.guide).toFixed(1)}" class="ch-g"/>` : ''}
    </svg>${opts.guide && opts.guideLabel ? `<span class="ch-gl" style="bottom:${(((H - y(opts.guide)) / H) * 100).toFixed(1)}%">${esc(opts.guideLabel)}</span>` : ''}${
      opts.labels ? `<div class="ch-x">${opts.labels.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : ''
    }`;
}
/* a line: vals are numbers or null. opts: min, max, guide, guideLabel, h, tone, labels, band [lo, hi] shaded */
function chLine(vals, opts = {}) {
  const W = 600,
    H = opts.h || 130,
    pad = 10,
    got = vals.filter(v => v != null),
    alt = (opts.alt || []).filter(v => v != null);
  if (got.length < 2) return `<p class="small muted">Not enough yet to draw.</p>`;
  const lo = opts.min != null ? opts.min : Math.min(...got, ...alt, opts.guide != null ? opts.guide : Infinity),
    hi = opts.max != null ? opts.max : Math.max(...got, ...alt, opts.guide != null ? opts.guide : -Infinity),
    span = hi - lo || 1,
    x = i => pad + (i / (vals.length - 1)) * (W - pad * 2),
    y = v => pad + (1 - (v - lo) / span) * (H - pad * 2),
    pts = vals.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean),
    path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' '),
    altPath = (opts.alt || [])
      .map((v, i) => (v == null ? null : [x(i), y(v)]))
      .filter(Boolean)
      .map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1))
      .join(' '),
    tone = CH_TONE[opts.tone] || 'var(--primary)',
    last = pts[pts.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.say || '')}" preserveAspectRatio="none">
    ${(opts.spans || [])
      .map(([a, b, k]) => {
        // a stretch of the run shaded behind the line, from half a step before its first point to half a step after its last
        const half = (W - pad * 2) / (vals.length - 1) / 2,
          x0 = Math.max(0, x(a) - half),
          x1 = Math.min(W, x(b) + half);
        return `<rect class="cy-band ${k}" x="${x0.toFixed(1)}" y="0" width="${(x1 - x0).toFixed(1)}" height="${H}"/>`;
      })
      .join('')}
    ${opts.band ? `<rect x="0" width="${W}" y="${y(opts.band[1]).toFixed(1)}" height="${Math.max(0, y(opts.band[0]) - y(opts.band[1])).toFixed(1)}" class="ch-band"/>` : ''}
    ${opts.guide != null ? `<line x1="0" x2="${W}" y1="${y(opts.guide).toFixed(1)}" y2="${y(opts.guide).toFixed(1)}" class="ch-g"/>` : ''}
    ${altPath ? `<path d="${altPath}" class="ch-alt" fill="none"/>` : ''}
    <path d="${path}" fill="none" stroke="${tone}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${opts.dots ? pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="${tone}"/>`).join('') : `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4" fill="${tone}"/>`}
    </svg>${opts.guide != null && opts.guideLabel ? `<span class="ch-gl" style="bottom:${(((H - y(opts.guide)) / H) * 100).toFixed(1)}%">${esc(opts.guideLabel)}</span>` : ''}${
      opts.labels ? `<div class="ch-x">${opts.labels.map(l => `<span>${esc(l)}</span>`).join('')}</div>` : ''
    }`;
}
/* a chart with its frame: the drawing sits in a box of its own so a label can be placed against it */
const chBox = (inner, cls = '') => `<div class="ch-box ${cls}">${inner}</div>`;
/* the dates under a run of days: the first, the middle and the last */
const chDayLabels = days => [
  shortDate(days[0]),
  shortDate(days[Math.floor(days.length / 2)]),
  shortDate(days[days.length - 1]),
];
/* this week against the week before, as a few words */
const chDelta = (now, was, unit = '', dp = 0) => {
  if (now == null || was == null || !was) return '';
  const d = Math.round((now - was) * 10 ** dp) / 10 ** dp;
  return d
    ? `${d > 0 ? 'up' : 'down'} ${dp ? Math.abs(d).toFixed(dp) : fmt(Math.abs(d))}${unit} on the week before`
    : 'the same as the week before';
};
