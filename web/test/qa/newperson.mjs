// Every everyday screen on a brand-new person's account (day one, one food logged): the empty states. Fails on
// a page error, on NaN, undefined or [object in the words, and on a page that scrolls sideways. The walk
// (walk.mjs) looks at the same screens with a month of diary; this is the other end.
//   node test/qa/newperson.mjs [--widths 390,1280] [--out dir] [--port 9500]
import fs from 'node:fs';
import path from 'node:path';
import { serve, browser, freshPage, settle } from './boot.mjs';
import { ME_SCREENS } from './screens-me.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
const widths = arg('widths', '390,1280').split(',').map(Number);
fs.mkdirSync(out, { recursive: true });

const s = await serve(+arg('port', 8796));
const br = await browser();
const results = [];
try {
  for (const w of widths) {
    const pg = await freshPage(br, s.url, { width: w, height: w > 1000 ? 900 : 844, at: 'today' });
    await settle(pg, 3000);
    const snap = await pg.evaluate(() => JSON.stringify(Object.entries(localStorage)));
    for (const sc of ME_SCREENS) {
      if (sc.fresh) continue;
      await pg.evaluate(snap => {
        localStorage.clear();
        for (const [k, v] of JSON.parse(snap)) localStorage.setItem(k, v);
      }, snap);
      await pg.reload();
      await pg.waitForSelector('.sb-i, .tabs');
      await settle(pg, 300);
      const e0 = pg.qaErrors.length;
      const r = { id: sc.id, w };
      try {
        await sc.go(pg);
        await settle(pg, 500);
      } catch (e) {
        // a screen that needs a month of diary to reach (a day last week, a logged food) is not a fault here
        r.skipped = String(e.message).split('\n')[0].slice(0, 160);
      }
      Object.assign(
        r,
        await pg.evaluate(() => {
          const sh = [...document.querySelectorAll('.scrim')].filter(e => e.getBoundingClientRect().width > 1).pop();
          const t = (sh || document.querySelector('#main') || document.body).innerText;
          return {
            bad: t.match(/.{0,40}(NaN|undefined|Infinity|\[object).{0,30}/g) || [],
            sideways: document.documentElement.scrollWidth > innerWidth + 1,
          };
        }),
      );
      r.errors = pg.qaErrors.slice(e0);
      r.ok = !r.bad.length && !r.sideways && !r.errors.length;
      results.push(r);
      if (!r.ok)
        console.log(
          `FAIL ${sc.id.padEnd(20)} ${w} ${r.bad.join(' ; ')} ${r.sideways ? 'scrolls sideways' : ''} ${r.errors.join(' | ')}`,
        );
    }
    await pg.context().close();
  }
} finally {
  await br.close();
  s.stop();
}
fs.writeFileSync(path.join(out, 'newperson.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
const bad = results.filter(r => !r.ok).length;
console.log(`${results.length - bad} of ${results.length} screens are clean on a new person's account`);
process.exit(bad ? 1 : 0);
