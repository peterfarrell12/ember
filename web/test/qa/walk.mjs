// The QA walker: opens every screen in screens.mjs at each width and theme, runs the layout checks (lint.js),
// and keeps a picture of each, with a second picture marking what the checks found.
//   node test/qa/walk.mjs [--screens dash,clients] [--area Library] [--widths 390,1440] [--themes light,dark] [--out dir]
// Writes <out>/walk.json and the pictures. npm run qa builds first.
import fs from 'node:fs';
import path from 'node:path';
import { serve, browser, coachPage, mePage, freshPage, clear, settle, act } from './boot.mjs';
import { sigOf, capture, line } from './capture.mjs';
import { COACH_SCREENS, WIDTHS } from './screens.mjs';
import { ME_SCREENS } from './screens-me.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
const widths = arg('widths', '320,390,1280,1440').split(',').map(Number);
const themes = arg('themes', 'light,dark').split(',');
const pick = arg('screens', '');
const area = arg('area', '');
const me = arg('side', 'coach') === 'me';
const HOME = me ? 'today' : 'home';
let screens = (me ? ME_SCREENS : COACH_SCREENS).filter(
  s => (!pick || pick.split(',').includes(s.id)) && (!area || s.area === area),
);
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });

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
      const pg = await (me ? mePage : coachPage)(br, s.url, { width: w, height: h, theme });
      await act(pg, 'tab', { tab: HOME });
      const home = await sigOf(pg);
      for (const sc of list) {
        if (sc.fresh) {
          // the first run: its own new person each time
          const r = { id: sc.id, area: sc.area, name: sc.name, w, theme, files: sc.files };
          let fp;
          try {
            fp = await freshPage(br, s.url, { width: w, height: h, theme, at: sc.fresh });
            r.sig = await sigOf(fp);
            r.opened = true;
            await capture(fp, r, { out, w, h, base: `${sc.id}@${w}-${theme}` });
          } catch (e) {
            r.error = String(e.message || e)
              .split('\n')[0]
              .slice(0, 300);
          }
          r.errors = fp ? fp.qaErrors : [];
          if (fp) await fp.context().close();
          results.push(r);
          console.log(line(r));
          continue;
        }
        const r = { id: sc.id, area: sc.area, name: sc.name, w, theme, files: sc.files, acct: !!sc.acct };
        const before = pg.qaErrors.length;
        try {
          await pg.setViewportSize({ width: w, height: h });
          await clear(pg);
          await act(pg, 'tab', { tab: HOME });
          await sc.go(pg);
          await settle(pg, 600);
          r.sig = await sigOf(pg);
          r.opened = sc.id === 'dash' || sc.id === 'today' || r.sig !== home;
          await capture(pg, r, { out, w, h, base: `${sc.id}@${w}-${theme}` });
        } catch (e) {
          r.error = String(e.message || e)
            .split('\n')[0]
            .slice(0, 300);
        }
        r.errors = pg.qaErrors.slice(before);
        results.push(r);
        console.log(line(r));
      }
      await pg.context().close();
    }
} finally {
  await br.close();
  s.stop();
}
fs.writeFileSync(
  path.join(out, arg('json', 'walk.json')),
  JSON.stringify({ at: new Date().toISOString(), results }, null, 1),
);
console.log(`\n${results.length} screen views written to ${out}/walk.json`);
