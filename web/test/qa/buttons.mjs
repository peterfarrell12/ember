// The QA agent's button check: on each screen, press every distinct button once, from a fresh copy of the
// screen, and note what happened: an error, a browser dialog, or nothing visible at all. "Nothing changed" is a
// lead for the agent to look at, not a verdict (a button that copies text or opens a file picker changes nothing
// on the screen). The device's data is put back before every press, so nothing pressed can spoil the next.
//   node test/qa/buttons.mjs [--screens a,b] [--area X] [--widths 1440,390] [--workers 4] [--out dir]
import fs from 'node:fs';
import path from 'node:path';
import { serve, browser, coachPage, mePage, clear, settle } from './boot.mjs';
import { COACH_SCREENS, WIDTHS } from './screens.mjs';
import { ME_SCREENS } from './screens-me.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
const widths = arg('widths', '1440,390').split(',').map(Number);
const pick = arg('screens', '');
const area = arg('area', '');
const workers = +arg('workers', 4);
const max = +arg('max', 40);
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const me = arg('side', 'coach') === 'me';
const screens = (me ? ME_SCREENS.filter(s => !s.fresh) : COACH_SCREENS).filter(
  s => (!pick || pick.split(',').includes(s.id)) && (!area || s.area === area),
);
// moving between sections is checked by the walker; leaving the coach view ends the test
const SKIP = new Set(['tab', 'modeGo', 'modeBack', 'close', 'stBack', 'signOut', 'acctDelete']);

/* every distinct button on the screen, as a selector that finds it again */
const listButtons = pg =>
  pg.evaluate(() => {
    const top = [...document.querySelectorAll('.scrim, .menu, .bellp, .cmdk, [role=dialog]')].pop();
    const root = top || document;
    const seen = new Set(),
      res = [];
    for (const el of root.querySelectorAll('[data-act]')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || el.disabled) continue;
      const d = { ...el.dataset };
      delete d.tour;
      const key = JSON.stringify(d);
      if (seen.has(key)) continue;
      seen.add(key);
      const sel =
        '[data-act="' +
        d.act +
        '"]' +
        Object.entries(d)
          .filter(([k]) => k !== 'act')
          .map(
            ([k, v]) => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${String(v).replace(/"/g, '\\"')}"]`,
          )
          .join('');
      res.push({
        sel,
        act: d.act,
        label: (el.innerText || el.getAttribute('aria-label') || el.title || '')
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 50),
      });
    }
    return res;
  });
const stateOf = pg =>
  pg.evaluate(() => {
    const h = s => {
      let x = 0;
      for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0;
      return x;
    };
    return h(document.body.innerHTML) + ':' + location.hash + ':' + h(JSON.stringify(Object.entries(localStorage)));
  });

const s = await serve(+arg('port', 8798));
const br = await browser();
const results = [];
try {
  for (const w of widths) {
    const h = WIDTHS[w] || 900;
    const desk = w >= 1000;
    const list = screens.filter(x => !(x.desk && !desk));
    const pages = [];
    for (let i = 0; i < Math.min(workers, list.length); i++)
      pages.push(await (me ? mePage : coachPage)(br, s.url, { width: w, height: h }));
    let next = 0;
    await Promise.all(
      pages.map(async pg => {
        while (next < list.length) {
          const sc = list[next++];
          try {
            await clear(pg);
            await sc.go(pg);
            await settle(pg, 500);
          } catch (e) {
            results.push({ screen: sc.id, w, act: '(open)', status: 'error', note: String(e.message).split('\n')[0] });
            continue;
          }
          const btns = (await listButtons(pg)).filter(b => !SKIP.has(b.act)).slice(0, max);
          for (const b of btns) {
            const r = { screen: sc.id, area: sc.area, w, act: b.act, sel: b.sel, label: b.label };
            try {
              await clear(pg);
              await sc.go(pg);
              await settle(pg, 400);
              const e0 = pg.qaErrors.length,
                d0 = (pg.qaDialogs || []).length;
              const before = await stateOf(pg);
              const found = await pg.evaluate(sel => {
                const el = [...document.querySelectorAll(sel)].find(e => e.getBoundingClientRect().width > 1);
                if (!el) return false;
                // a bar in a chart is SVG, which has no click() of its own
                el.click ? el.click() : el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                return true;
              }, b.sel);
              if (!found) {
                r.status = 'gone';
                results.push(r);
                continue;
              }
              await settle(pg, 700);
              const after = await stateOf(pg);
              const errs = pg.qaErrors.slice(e0),
                dlg = (pg.qaDialogs || []).slice(d0);
              r.status = errs.length ? 'error' : dlg.length ? 'dialog' : before === after ? 'no-change' : 'ok';
              if (errs.length) r.note = errs.join(' | ');
              if (dlg.length) r.note = dlg.join(' | ');
              if (r.status === 'error' || r.status === 'dialog') {
                r.shot = `shots/btn-${sc.id}-${b.act}@${w}.png`;
                await pg.screenshot({ path: path.join(out, r.shot) }).catch(() => {});
              }
            } catch (e) {
              r.status = 'error';
              r.note = String(e.message).split('\n')[0].slice(0, 200);
            }
            results.push(r);
          }
          // kept as it goes, so a long run stopped part-way still has what it found
          fs.writeFileSync(
            path.join(out, 'buttons.json'),
            JSON.stringify({ at: new Date().toISOString(), partial: true, results }, null, 1),
          );
          const mine = results.filter(x => x.screen === sc.id && x.w === w);
          console.log(
            `${sc.id.padEnd(18)} ${w} buttons:${mine.length} error:${mine.filter(x => x.status === 'error').length} dialog:${mine.filter(x => x.status === 'dialog').length} no-change:${mine.filter(x => x.status === 'no-change').length}`,
          );
        }
      }),
    );
    for (const pg of pages) await pg.context().close();
  }
} finally {
  await br.close();
  s.stop();
}
fs.writeFileSync(path.join(out, 'buttons.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(`\n${results.length} presses written to ${out}/buttons.json`);
