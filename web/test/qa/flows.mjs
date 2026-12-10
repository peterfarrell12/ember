// Runs the coach workflows in flows/*.mjs at a phone and a computer width, and writes flows.json, with a
// picture of the screen wherever a step fails.
//   node test/qa/flows.mjs [--flows a,b] [--widths 1440,390] [--out dir]
import fs from 'node:fs';
import path from 'node:path';
import { serve, browser, coachPage, mePage, clear, settle, act, tap } from './boot.mjs';
import { COACH_FLOWS } from './flows/coach.mjs';
import { ME_FLOWS } from './flows/me.mjs';
import { WIDTHS } from './screens.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
const widths = arg('widths', '1440,390').split(',').map(Number);
const pick = arg('flows', '');
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const me = arg('side', 'coach') === 'me';
const flows = (me ? ME_FLOWS : COACH_FLOWS).filter(f => !pick || pick.split(',').includes(f.id));
const expect = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
// a reload that keeps what the flow did (clear() would put the device back as it was)
const reload = async pg => {
  await pg.reload();
  await pg.waitForSelector('.sb-i, .tabs');
  await settle(pg, 400);
};

const s = await serve(+arg('port', 8799));
const br = await browser();
const results = [];
try {
  for (const w of widths) {
    const pg = await (me ? mePage : coachPage)(br, s.url, { width: w, height: WIDTHS[w] || 900 });
    for (const f of flows) {
      if (f.desk && w < 1000) continue;
      const r = { id: f.id, area: f.area, name: f.name, w };
      await clear(pg);
      const e0 = pg.qaErrors.length;
      try {
        await f.run(pg, { act, tap, settle, reload, expect });
        r.ok = true;
      } catch (e) {
        r.ok = false;
        r.why = String(e.message).split('\n')[0].slice(0, 300);
        r.shot = `shots/flow-${f.id}@${w}.png`;
        await pg.screenshot({ path: path.join(out, r.shot) }).catch(() => {});
      }
      r.errors = pg.qaErrors.slice(e0);
      if (r.ok && r.errors.length) {
        r.ok = false;
        r.why = 'worked, but the page logged an error: ' + r.errors[0];
      }
      results.push(r);
      console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${f.id.padEnd(16)} ${w} ${r.why || ''}`);
    }
    await pg.context().close();
  }
} finally {
  await br.close();
  s.stop();
}
fs.writeFileSync(path.join(out, 'flows.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(`\n${results.filter(r => r.ok).length} of ${results.length} flows passed`);
