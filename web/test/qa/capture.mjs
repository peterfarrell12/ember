// What the walker does with one screen once it is open: how it is told apart from home, the picture made as tall
// as what scrolls, the layout checks, and a second picture marking what they found. Shared by walk.mjs (the
// device-only walk on Sample clients) and accounts.mjs (the two-account pass on a local Supabase).
import fs from 'node:fs';
import path from 'node:path';
import { settle } from './boot.mjs';

export const LINT = fs.readFileSync(new URL('./lint.js', import.meta.url), 'utf8');

export const sigOf = pg =>
  pg.evaluate(() => {
    const top = [...document.querySelectorAll('.scrim, .menu, .bellp, .cmdk, .tour, .vo, [role=dialog]')].pop();
    const el = top || document.querySelector('#main') || document.body;
    return (
      location.hash +
      '|' +
      (top ? 'sheet:' : '') +
      (el.innerText || '').replace(/\s+/g, ' ').slice(0, 240)
    ).trim();
  });

/* make the window as tall as what scrolls, so one picture holds the whole screen */
export async function tall(pg, w, h) {
  const extra = await pg.evaluate(() => {
    let m = 0;
    // with a sheet or dialog open only it counts: the page underneath is not what is being looked at
    const top = [...document.querySelectorAll('.scrim, .bellp, .cmdk, [role=dialog]')]
      .filter(e => e.getBoundingClientRect().width > 1)
      .pop();
    if (top) {
      for (const el of [top, ...top.querySelectorAll('*')]) {
        const s = getComputedStyle(el);
        if (/(auto|scroll)/.test(s.overflowY) && el.clientHeight > 100)
          m = Math.max(m, el.scrollHeight - el.clientHeight);
      }
      return m;
    }
    for (const el of document.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowY) && el.clientHeight > 100)
        m = Math.max(m, el.scrollHeight - el.clientHeight);
    }
    return Math.max(m, document.documentElement.scrollHeight - innerHeight);
  });
  const hh = Math.min(h + extra, 6000);
  if (hh > h) {
    await pg.setViewportSize({ width: w, height: hh });
    await settle(pg, 350);
  }
}

export async function marks(pg, findings, file) {
  const boxes = findings.filter(f => f.box && f.sev !== 'P3').slice(0, 40);
  if (!boxes.length) return null;
  await pg.evaluate(bs => {
    const d = document.createElement('div');
    d.id = 'qaMarks';
    d.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:2147483647';
    bs.forEach((b, i) => {
      const c = b.sev === 'P0' ? '#d0021b' : b.sev === 'P1' ? '#f5a623' : '#4a90e2';
      d.insertAdjacentHTML(
        'beforeend',
        `<div style="position:absolute;left:${b.box.x - 2}px;top:${b.box.y - 2}px;width:${b.box.w + 4}px;height:${b.box.h + 4}px;border:2px solid ${c};box-sizing:border-box"></div><div style="position:absolute;left:${b.box.x - 2}px;top:${Math.max(0, b.box.y - 16)}px;background:${c};color:#fff;font:600 11px/14px system-ui;padding:0 4px">${i + 1}</div>`,
      );
    });
    document.body.append(d);
  }, boxes);
  await pg.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 72 });
  await pg.evaluate(() => document.getElementById('qaMarks').remove());
  return boxes.map((b, i) => ({ n: i + 1, sel: b.sel, rule: b.rule }));
}

/** Lint and photograph the screen that is open now; fills r (findings, stats, shot, marks). */
export async function capture(pg, r, { out, w, h, base }) {
  await tall(pg, w, h);
  const lint = await pg.evaluate(LINT);
  r.findings = lint.findings;
  r.stats = lint.stats;
  r.shot = `shots/${base}.jpg`;
  await pg.screenshot({ path: path.join(out, r.shot), fullPage: true, type: 'jpeg', quality: 72 });
  const m = await marks(pg, r.findings, path.join(out, `shots/${base}-marks.jpg`));
  if (m) {
    r.marks = `shots/${base}-marks.jpg`;
    r.markList = m;
  }
  return r;
}

export const line = r => {
  const nP = sev => (r.findings || []).filter(f => f.sev === sev).length;
  return `${r.error ? 'ERR ' : r.opened ? 'ok  ' : 'SAME'} ${r.id.padEnd(18)} ${r.w} ${r.theme.padEnd(5)} P0:${nP('P0')} P1:${nP('P1')} P2:${nP('P2')} P3:${nP('P3')}${r.errors && r.errors.length ? ' console:' + r.errors.length : ''}${r.error ? ' ' + r.error : ''}`;
};
