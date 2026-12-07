// The QA walker: opens every screen in screens.mjs at each width and theme, runs the layout checks (lint.js),
// and keeps a picture of each, with a second picture marking what the checks found.
//   node test/qa/walk.mjs [--screens dash,clients] [--area Library] [--widths 390,1440] [--themes light,dark] [--out dir]
// Writes <out>/walk.json and the pictures. npm run qa builds first.
import fs from 'node:fs';
import path from 'node:path';
import { serve, browser, coachPage, clear, settle, act } from './boot.mjs';
import { COACH_SCREENS, WIDTHS } from './screens.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
const widths = arg('widths', '320,390,1280,1440').split(',').map(Number);
const themes = arg('themes', 'light,dark').split(',');
const pick = arg('screens', '');
const area = arg('area', '');
let screens = COACH_SCREENS.filter(s => (!pick || pick.split(',').includes(s.id)) && (!area || s.area === area));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const LINT = fs.readFileSync(new URL('./lint.js', import.meta.url), 'utf8');

const sigOf = pg =>
  pg.evaluate(() => {
    const top = [...document.querySelectorAll('.scrim, .menu, .bellp, .cmdk, .tour, [role=dialog]')].pop();
    const el = top || document.querySelector('#main') || document.body;
    return (
      location.hash +
      '|' +
      (top ? 'sheet:' : '') +
      (el.innerText || '').replace(/\s+/g, ' ').slice(0, 240)
    ).trim();
  });

/* make the window as tall as what scrolls, so one picture holds the whole screen */
async function tall(pg, w, h) {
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

async function marks(pg, findings, file) {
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

const s = await serve(+arg('port', 8797));
const br = await browser();
const results = [];
try {
  for (const w of widths)
    for (const theme of themes) {
      const h = WIDTHS[w] || 900;
      const desk = w >= 1000;
      const list = screens.filter(x => !(x.desk && !desk) && !(x.phone && desk));
      if (!list.length) continue;
      const pg = await coachPage(br, s.url, { width: w, height: h, theme });
      await act(pg, 'tab', { tab: 'home' });
      const home = await sigOf(pg);
      for (const sc of list) {
        const r = { id: sc.id, area: sc.area, name: sc.name, w, theme, files: sc.files, acct: !!sc.acct };
        const before = pg.qaErrors.length;
        try {
          await pg.setViewportSize({ width: w, height: h });
          await clear(pg);
          await act(pg, 'tab', { tab: 'home' });
          await sc.go(pg);
          await settle(pg, 600);
          r.sig = await sigOf(pg);
          r.opened = sc.id === 'dash' || r.sig !== home;
          await tall(pg, w, h);
          const lint = await pg.evaluate(LINT);
          r.findings = lint.findings;
          r.stats = lint.stats;
          const base = `${sc.id}@${w}-${theme}`;
          r.shot = `shots/${base}.jpg`;
          await pg.screenshot({ path: path.join(out, r.shot), fullPage: true, type: 'jpeg', quality: 72 });
          const m = await marks(pg, r.findings, path.join(out, `shots/${base}-marks.jpg`));
          if (m) {
            r.marks = `shots/${base}-marks.jpg`;
            r.markList = m;
          }
        } catch (e) {
          r.error = String(e.message || e)
            .split('\n')[0]
            .slice(0, 300);
        }
        r.errors = pg.qaErrors.slice(before);
        results.push(r);
        const nP = sev => (r.findings || []).filter(f => f.sev === sev).length;
        console.log(
          `${r.error ? 'ERR ' : r.opened ? 'ok  ' : 'SAME'} ${sc.id.padEnd(18)} ${w} ${theme.padEnd(5)} P0:${nP('P0')} P1:${nP('P1')} P2:${nP('P2')} P3:${nP('P3')}${r.errors.length ? ' console:' + r.errors.length : ''}${r.error ? ' ' + r.error : ''}`,
        );
      }
      await pg.context().close();
    }
} finally {
  await br.close();
  s.stop();
}
fs.writeFileSync(path.join(out, 'walk.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(`\n${results.length} screen views written to ${out}/walk.json`);
