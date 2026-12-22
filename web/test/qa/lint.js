// The QA agent's layout checks, run inside the page (page.evaluate(lint source)). They return findings, each with
// the rule, a priority (P0 broken, P1 workflow or rule, P2 visibly inconsistent, P3 polish), a message, a short
// selector and the box on the screen, so the walker can draw numbered boxes on a copy of the picture.
// Only what a script judges reliably is here; the agent looks at the pictures for the rest.
(() => {
  const vw = innerWidth,
    phone = vw < 700,
    out = [],
    stats = { spacing: {}, fontSizes: {}, offPalette: {} };
  const seen = new Set();
  const vis = el => {
    if (!(el instanceof Element)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false;
    // under a sheet, a dialog or the page of a client: not what the person sees now
    const cx = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1),
      cy = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
    const hit = document.elementFromPoint(cx, cy);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
      // something else sits on top; fine if it is part of the same card (a label over a picture), not if it is another layer
      const layer = x =>
        x.closest('.scrim, .sheet, .menu, .bellp, .cmdk, [role=dialog], .pg, aside, header, nav, .tabs');
      if (layer(hit) !== layer(el)) return false;
    }
    // inside a folded <details>: the browser keeps a box for it but draws nothing
    if (el.checkVisibility && !el.checkVisibility()) return false;
    // inside something folded away or scrolled out of a clipping parent
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (+ps.opacity === 0 || ps.visibility === 'hidden') return false;
      if (p.getAttribute('aria-hidden') === 'true') return false;
    }
    return true;
  };
  const sel = el => {
    const parts = [];
    for (let e = el, i = 0; e && e !== document.body && i < 4; e = e.parentElement, i++) {
      let p = e.tagName.toLowerCase();
      if (e.id) {
        parts.unshift(p + '#' + e.id);
        break;
      }
      const c = [...e.classList].slice(0, 2).join('.');
      if (c) p += '.' + c;
      if (e.dataset && e.dataset.act) p += `[data-act=${e.dataset.act}]`;
      parts.unshift(p);
    }
    return parts.join(' > ');
  };
  const box = el => {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.left + scrollX),
      y: Math.round(r.top + scrollY),
      w: Math.round(r.width),
      h: Math.round(r.height),
    };
  };
  const text = el => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const add = (rule, sev, msg, el, extra) => {
    const key = rule + '|' + (el ? sel(el) : msg);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ rule, sev, msg, sel: el ? sel(el) : '', box: el ? box(el) : null, text: el ? text(el) : '', ...extra });
  };
  const all = [...document.body.querySelectorAll('*')].filter(
    e =>
      !['SCRIPT', 'STYLE', 'svg', 'path', 'NOSCRIPT', 'BR'].includes(e.tagName) &&
      !e.closest('svg') &&
      !e.closest('#qaMarks'),
  );
  const shown = all.filter(vis);
  const scrollsX = el => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true;
    }
    return false;
  };

  /* 1. wider than the screen */
  if (document.documentElement.scrollWidth > vw + 1)
    add(
      'overflow-page',
      'P1',
      `The page is ${document.documentElement.scrollWidth - vw}px wider than the screen and scrolls sideways`,
      null,
    );
  const main = document.querySelector('#main');
  if (main && main.scrollWidth > main.clientWidth + 1)
    add('overflow-page', 'P1', `The main area is ${main.scrollWidth - main.clientWidth}px wider than its frame`, main);
  for (const el of shown) {
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && r.left < vw && !scrollsX(el) && el.children.length === 0 && text(el))
      add('off-screen', 'P1', `Runs ${Math.round(r.right - vw)}px past the right edge of the screen`, el);
  }

  /* 2. text cut off without an ellipsis */
  for (const el of shown) {
    if (!el.childNodes.length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(el);
    if (s.textOverflow === 'ellipsis') continue;
    const clipX = el.scrollWidth > el.clientWidth + 2 && /hidden|clip/.test(s.overflowX);
    const clipY =
      el.scrollHeight > el.clientHeight + 2 && /hidden|clip/.test(s.overflowY) && !/-webkit-box/.test(s.display);
    if (clipX || clipY) add('text-clipped', 'P2', 'Text is cut off inside its box (no ellipsis)', el);
  }
  /* a table wider than the box it scrolls in, without the shared wrapper (.tscroll) that shows there is more */
  for (const t of shown.filter(e => e.tagName === 'TABLE')) {
    const box = t.parentElement;
    if (!box || box.closest('.tscroll, .ctab-w')) continue;
    if (t.scrollWidth > box.clientWidth + 2)
      add('table-cut', 'P1', 'A table is wider than its card and nothing shows it scrolls (use .tscroll)', t);
  }
  /* text spilling out of a fixed-size button or pill */
  for (const el of shown.filter(e => e.matches('button, .pill, .chip, .btn, [data-act]'))) {
    const s = getComputedStyle(el);
    if (s.overflow === 'visible' && el.scrollWidth > el.clientWidth + 3 && el.clientWidth > 0)
      add('text-spill', 'P2', 'Content is wider than its button and spills out', el);
  }

  /* 3. hard against the edge of a phone */
  if (phone)
    for (const el of shown) {
      if (el.children.length || !text(el) || scrollsX(el)) continue;
      const r = el.getBoundingClientRect();
      if ((r.left < 8 && r.right > 0) || (r.right > vw - 8 && r.left < vw)) {
        if (el.closest('.tabs, .tabbar, nav')) continue;
        add(
          'edge',
          'P2',
          `Text sits ${Math.round(Math.min(r.left, vw - r.right))}px from the screen edge (12px or more expected)`,
          el,
        );
      }
    }

  /* 4. small touch targets on a phone */
  if (phone) {
    for (const el of shown.filter(e =>
      e.matches('button, a[href], [data-act], input, select, textarea, [role=button]'),
    )) {
      if (el.parentElement && el.parentElement.closest('button, [data-act]')) continue;
      const box = el.getBoundingClientRect(),
        af = getComputedStyle(el, '::after'),
        // room added round it for a finger (style.css) counts
        more = af.content !== 'none' && af.position === 'absolute' ? Math.max(0, -parseFloat(af.top) || 0) : 0,
        r = { width: box.width + more, height: box.height + more * 2 };
      if (Math.max(r.width, r.height) < 32 || Math.min(r.width, r.height) < 24) {
        // a word that is a link, wide enough to hit, is a small matter; a small button or box is not
        const wordLink = el.matches('.link, a') && r.width >= 40 && r.height >= 16;
        add(
          'tap-small',
          wordLink ? 'P3' : 'P2',
          `Touch target is ${Math.round(r.width)} by ${Math.round(r.height)}px (44px advised)`,
          el,
        );
      }
    }
  }

  /* 5. clickable things on top of each other */
  const visibleBox = el => {
    const r = el.getBoundingClientRect();
    let { left, top, right, bottom } = r;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = p.getBoundingClientRect();
      left = Math.max(left, c.left);
      top = Math.max(top, c.top);
      right = Math.min(right, c.right);
      bottom = Math.min(bottom, c.bottom);
    }
    return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  };
  const clickable = shown.filter(e => e.matches('button, a[href], [data-act], input, select, textarea'));
  for (let i = 0; i < clickable.length; i++)
    for (let j = i + 1; j < clickable.length; j++) {
      const a = clickable[i],
        b = clickable[j];
      if (a.contains(b) || b.contains(a)) continue;
      // each as much of it as its scrolling boxes let show: a button scrolled out of a sheet's body is not under the footer
      const ra = visibleBox(a),
        rb = visibleBox(b);
      const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left),
        iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (ix > 4 && iy > 4 && ix * iy > 0.25 * Math.min(ra.width * ra.height, rb.width * rb.height)) {
        // a fixed button floating over the page, or a sheet's sticky footer over what scrolls under it, is by design;
        // two things in the same flow overlapping are not. So they are compared by the nearest fixed or sticky box
        // each belongs to (a sheet is fixed, its footer sticky inside it)
        const layer = x => {
          for (let p = x; p; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position)) return p;
          return null;
        };
        if (layer(a) !== layer(b)) continue;
        add('overlap', 'P1', `Overlaps another button: "${text(b) || sel(b)}"`, a);
      }
    }

  /* 6. words that should never reach the screen */
  const bad = /\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b(?! ?[a-z])|Invalid Date|\$\{/;
  for (const el of shown) {
    const own = [...el.childNodes]
      .filter(n => n.nodeType === 3)
      .map(n => n.textContent)
      .join(' ');
    if (bad.test(own)) add('bad-text', 'P0', `Shows "${own.match(bad)[0]}" to the person`, el);
  }
  for (const el of shown.filter(e => e.matches('input, textarea')))
    if (bad.test(el.value || '') || bad.test(el.placeholder || ''))
      add('bad-text', 'P0', 'A field holds or suggests "undefined" or "NaN"', el);

  /* 7. emoji (owner's rule: none in the interface) */
  const emo = /(?![©®™←-⇿•–—·✓✕✖×])\p{Extended_Pictographic}/u;
  for (const el of shown) {
    const own = [...el.childNodes]
      .filter(n => n.nodeType === 3)
      .map(n => n.textContent)
      .join(' ');
    if (emo.test(own)) add('emoji', 'P1', `Emoji in the interface: "${own.match(emo)[0]}"`, el);
  }

  /* 8. contrast */
  const rgb = c => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1]
      .split(/[ ,/]+/)
      .filter(Boolean)
      .map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = el => {
    let layers = [];
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.backgroundImage && s.backgroundImage !== 'none') return null; // a picture or gradient: cannot tell
      const c = rgb(s.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    if (!layers.length)
      layers.push(rgb(getComputedStyle(document.documentElement).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 });
    let res = layers.pop();
    while (layers.length) {
      const t = layers.pop();
      res = {
        r: t.r * t.a + res.r * (1 - t.a),
        g: t.g * t.a + res.g * (1 - t.a),
        b: t.b * t.a + res.b * (1 - t.a),
        a: 1,
      };
    }
    return res;
  };
  for (const el of shown) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) continue;
    if (el.closest('[disabled], [aria-disabled=true], .ph, ::placeholder')) continue;
    const s = getComputedStyle(el);
    const fg = rgb(s.color),
      bg = bgOf(el);
    if (!fg || !bg) continue;
    let op = 1;
    for (let p = el; p; p = p.parentElement) op *= +getComputedStyle(p).opacity;
    const a = fg.a * op;
    const mix = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
    const L1 = lum(mix),
      L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(s.fontSize),
      big = size >= 24 || (size >= 18.6 && +s.fontWeight >= 700);
    const need = big ? 3 : 4.5;
    if (ratio < need - 0.05)
      add('contrast', ratio < 3 ? 'P2' : 'P3', `Text contrast ${ratio.toFixed(1)}:1 (${need}:1 needed)`, el, {
        ratio: +ratio.toFixed(2),
      });
  }

  /* 9. palette: colours that are none of Ember's own */
  const root = getComputedStyle(document.documentElement);
  const pal = new Set();
  const probe = document.createElement('i');
  document.body.append(probe);
  for (const v of [
    '--ink',
    '--muted',
    '--bg',
    '--surface',
    '--surface-2',
    '--line',
    '--primary',
    '--primary-edge',
    '--on-primary',
    '--ember',
    '--ember-soft',
    '--ember-ink',
    '--ember-edge',
    '--on-ember',
    '--good',
    '--good-soft',
    '--bad',
    '--gold',
    '--gold-soft',
    '--ice',
    '--ice-soft',
    '--hero',
    '--hero-line',
    '--m-p',
    '--m-c',
    '--m-f',
    '--cyc',
    '--cyc-soft',
  ]) {
    if (!root.getPropertyValue(v).trim()) continue;
    probe.style.color = `var(${v})`;
    const c = rgb(getComputedStyle(probe).color);
    if (c) pal.add(`${c.r},${c.g},${c.b}`);
  }
  probe.remove();
  const near = c =>
    [...pal].some(k => {
      const [r, g, b] = k.split(',').map(Number);
      return Math.abs(r - c.r) + Math.abs(g - c.g) + Math.abs(b - c.b) <= 6;
    });
  for (const el of shown) {
    const s = getComputedStyle(el);
    for (const [prop, val] of [
      ['color', s.color],
      ['background', s.backgroundColor],
    ]) {
      const c = rgb(val);
      if (!c || c.a === 0 || c.a < 1) continue; // a see-through tint of a palette colour is fine
      if ((c.r === 255 && c.g === 255 && c.b === 255) || (c.r === 0 && c.g === 0 && c.b === 0)) continue;
      if (!near(c)) {
        const k = `${prop} rgb(${c.r},${c.g},${c.b})`;
        const o = (stats.offPalette[k] = stats.offPalette[k] || { n: 0, eg: sel(el) });
        o.n++;
      }
    }
  }

  /* 9b. two blocks touching: a card, a list, a button or a field with no space before what comes next.
     A label over its field, and rows inside one list, are meant to sit close */
  const boxy = e => {
    const s = getComputedStyle(e),
      r = e.getBoundingClientRect();
    return (
      parseFloat(s.borderTopLeftRadius) >= 10 &&
      r.height >= 34 &&
      r.width >= 120 &&
      (parseFloat(s.borderTopWidth) > 0 || (rgb(s.backgroundColor) || { a: 0 }).a > 0.5)
    );
  };
  for (const parent of shown) {
    const kids = [...parent.children].filter(e => vis(e) && !/absolute|fixed/.test(getComputedStyle(e).position));
    for (let i = 1; i < kids.length; i++) {
      const [a, b] = [kids[i - 1], kids[i]],
        [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()],
        gap = q.top - p.bottom;
      if (gap < -1 || gap >= 6 || Math.min(p.right, q.right) - Math.max(p.left, q.left) < 100) continue;
      if (!boxy(a) && !(boxy(b) && p.height >= 26)) continue;
      if (/^(LABEL|H1|H2|H3)$/.test(a.tagName) || q.height < 10) continue;
      add('touching', 'P2', `${Math.round(gap)} px between ${sel(a).split(' > ').pop()} and this`, b);
    }
  }

  /* 10. even gaps between items of the same kind */
  const sig = e => e.tagName + '.' + [...e.classList].sort().join('.');
  for (const parent of shown) {
    const kids = [...parent.children].filter(vis);
    if (kids.length < 3) continue;
    const ps = getComputedStyle(parent);
    const row = /flex/.test(ps.display) && !/column/.test(ps.flexDirection);
    for (let i = 0; i + 2 < kids.length; i++) {
      const run = [kids[i]];
      while (i + run.length < kids.length && sig(kids[i + run.length]) === sig(kids[i])) run.push(kids[i + run.length]);
      if (run.length >= 3) {
        const gaps = [];
        for (let k = 1; k < run.length; k++) {
          const a = run[k - 1].getBoundingClientRect(),
            b = run[k].getBoundingClientRect();
          const sameRow = Math.abs(a.top - b.top) < 2,
            sameCol = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 * Math.min(a.width, b.width);
          if (row || sameRow) {
            if (sameRow) gaps.push(Math.round(b.left - a.right));
          } else if (sameCol && b.top >= a.bottom - 1) gaps.push(Math.round(b.top - a.bottom));
        }
        const g = gaps.filter(x => x > -2 && x < 200);
        if (g.length >= 2 && Math.max(...g) - Math.min(...g) > 3)
          add(
            'gap-uneven',
            'P2',
            `Uneven gaps between items of the same kind: ${[...new Set(g)].join(', ')}px`,
            parent,
            { gaps: g },
          );
        for (const x of g) stats.spacing['gap ' + x] = (stats.spacing['gap ' + x] || 0) + 1;
        i += run.length - 1;
      }
    }
  }

  /* 11. the same kind of thing drawn two ways on one screen */
  const groups = {};
  for (const el of shown) {
    if (!el.classList.length) continue;
    if (!el.matches('.card, .btn, button, .pill, .chip, .row, .tile, .st-r, .dh-row, .lb-row, .sheet, h1, h2, h3, h4'))
      continue;
    const k = sig(el);
    (groups[k] = groups[k] || []).push(el);
  }
  for (const [k, els] of Object.entries(groups)) {
    if (els.length < 2) continue;
    for (const prop of ['paddingTop', 'paddingLeft', 'fontSize', 'fontWeight', 'borderRadius', 'height']) {
      const vals = {};
      for (const e of els) {
        if (prop === 'height' && !e.matches('.btn, .pill, .chip, .icon-btn')) continue;
        const s = getComputedStyle(e);
        // a button that wrapped onto two lines is a different problem
        const v = prop === 'height' ? Math.round(e.getBoundingClientRect().height) : s[prop];
        (vals[v] = vals[v] || []).push(e);
      }
      const keys = Object.keys(vals);
      if (keys.length > 1) {
        const tol = prop === 'height' ? keys.map(Number) : null;
        if (tol && Math.max(...tol) - Math.min(...tol) <= 2) continue;
        const odd = keys.sort((a, b) => vals[a].length - vals[b].length)[0];
        add(
          'inconsistent',
          'P3',
          `${els.length} "${k.split('.').slice(1, 3).join('.') || k}" differ in ${prop}: ${keys.map(x => `${x} (${vals[x].length})`).join(', ')}`,
          vals[odd][0],
        );
      }
    }
  }

  /* 12. buttons side by side that do not share a height */
  for (const parent of shown) {
    const btns = [...parent.children].filter(e => vis(e) && e.matches('button, .btn, a.btn'));
    if (btns.length < 2) continue;
    const rows = {};
    for (const b of btns) {
      const r = b.getBoundingClientRect();
      const t = Math.round(r.top / 6);
      (rows[t] = rows[t] || []).push(Math.round(r.height));
    }
    for (const hs of Object.values(rows))
      if (hs.length > 1 && Math.max(...hs) - Math.min(...hs) > 3)
        add('btn-heights', 'P2', `Buttons in one row have different heights: ${[...new Set(hs)].join(', ')}px`, parent);
  }

  /* 13. a list whose left edges almost, but not quite, line up */
  for (const parent of shown) {
    const kids = [...parent.children].filter(vis);
    if (kids.length < 3) continue;
    const ps = getComputedStyle(parent);
    if (/flex|grid/.test(ps.display) && !/column/.test(ps.flexDirection) && ps.display !== 'grid') continue;
    // only a true column: each item below the one before
    const rs = kids.map(k => k.getBoundingClientRect());
    if (rs.some((r, i) => i && r.top < rs[i - 1].bottom - 1)) continue;
    const lefts = rs.map(r => Math.round(r.left));
    const uniq = [...new Set(lefts)];
    if (uniq.length > 1 && Math.max(...uniq) - Math.min(...uniq) <= 6)
      add('misaligned', 'P2', `Items in one column start at ${uniq.join(', ')}px: off by a few pixels`, parent);
  }

  /* 14. cards with nothing in them */
  for (const el of shown.filter(e => e.matches('.card, section.card')))
    if (!text(el) && !el.querySelector('img, svg, canvas, input, video')) add('empty-card', 'P2', 'An empty card', el);

  /* 15. buttons with no name for a screen reader */
  for (const el of shown.filter(e => e.matches('button, [role=button], a[href]')))
    if (!text(el) && !el.getAttribute('aria-label') && !el.getAttribute('title'))
      add('no-name', 'P2', 'A button with no words and no label (screen readers say nothing)', el);

  /* for a screen reader and a keyboard: every field says what it is for, every picture has words or says it is
     only decoration, and what can be pressed can be reached and pressed without a finger */
  const named = el =>
    (el.getAttribute('aria-label') || '').trim() ||
    (el.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .some(id => id && document.getElementById(id) && text(document.getElementById(id))) ||
    (el.getAttribute('title') || '').trim() ||
    [...(el.labels || [])].some(l => text(l));
  for (const el of shown) {
    if (el.matches('input:not([type=hidden]), select, textarea') && !named(el))
      add(
        'field-name',
        'P2',
        `A field with no label${el.placeholder ? ' (only a placeholder, "' + el.placeholder.slice(0, 40) + '")' : ''}`,
        el,
      );
    if (el.matches('img:not([alt])')) add('img-alt', 'P2', 'A picture with no alt text', el);
    if (
      el.matches('[data-act]') &&
      !el.matches('button, a[href], input, select, textarea, label, summary, .scrim') &&
      el.tabIndex < 0
    )
      add('no-keyboard', 'P2', 'Can be tapped but not reached with a keyboard or a screen reader', el);
  }

  /* the same id on two things at once: the second is never found by its id, so a field saved by id reads the
     wrong box (this is how a fee once said Saved and kept the old figure) */
  const ids = {};
  for (const el of document.querySelectorAll('[id]')) if (el.id) (ids[el.id] = ids[el.id] || []).push(el);
  for (const [id, els] of Object.entries(ids))
    if (els.length > 1) {
      const field = els.some(el => /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName));
      add(
        'dup-id',
        field ? 'P1' : 'P2',
        `The id "${id}" is on ${els.length} things on this screen at once`,
        els.find(vis) || els[0],
      );
    }

  /* numbers for the agent: every padding, margin and gap in use, and every font size */
  for (const el of shown) {
    const s = getComputedStyle(el);
    for (const p of ['paddingTop', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
      const v = parseFloat(s[p]);
      if (v > 0)
        stats.spacing[
          p
            .replace(/Top|Left|Bottom/, '')
            .replace('rowGap', 'gap')
            .replace('columnGap', 'gap') +
            ' ' +
            Math.round(v)
        ] =
          (stats.spacing[
            p
              .replace(/Top|Left|Bottom/, '')
              .replace('rowGap', 'gap')
              .replace('columnGap', 'gap') +
              ' ' +
              Math.round(v)
          ] || 0) + 1;
    }
    if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
      stats.fontSizes[s.fontSize] = (stats.fontSizes[s.fontSize] || 0) + 1;
  }
  return { findings: out, stats, vw, phone };
})();
