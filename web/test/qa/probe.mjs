// Hawkeye's tools for proving a feature is joined up end to end, used by a module's live pass
// (modules/<name>.live.mjs) on throwaway accounts on a LOCAL Supabase:
//   asUser     a database client signed in as one of the throwaway people, to seed a known world through the
//              app's own functions (so the rules are kept) and to read a figure straight from its function
//   ledger     one figure read in several places must be the same number everywhere: the database's rows, the
//              function that counts it, and every screen that shows it. A disagreement is a finding.
//   roundTrip  a field that says Saved must still hold the new value after a reload, on the screen and in the
//              database. "Saved" on the screen proves nothing by itself.
//   twins      two things on the screen with one id (the second is never read)
// Seed with numbers that cannot agree by accident: different counts at every step and amounts that add up to
// something no other sum makes (3 showed, 1 no-show, 2 with no outcome; never 2, 1 and 1).
import { createClient } from '@supabase/supabase-js';
import { settle } from './boot.mjs';
import { until } from './local.mjs';

/** A client signed in as p (a person made with the admin key), for calling the app's functions as them. */
export async function asUser(L, p) {
  const link = await L.admin.auth.admin.generateLink({ type: 'magiclink', email: p.email });
  if (link.error) throw link.error;
  const c = createClient(L.env.API_URL, L.env.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const got = await c.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'magiclink' });
  if (got.error) throw got.error;
  /** call a function as this person; a refusal is thrown with the database's own word */
  c.call = async (fn, args = {}) => {
    const { data, error } = await c.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  return c;
}

/** The first number in a piece of the screen: "€1,200", "1,200.50", "3 of 4" (3), "75%" (75), "-€50" (-50). */
export function num(text) {
  const m = String(text == null ? '' : text)
    .replace(/[−–]/g, '-')
    .match(/-?\s?[€£$]?\s?(\d[\d,]*(?:\.\d+)?)/);
  if (!m) return null;
  const v = +m[1].replace(/,/g, '');
  return /^-/.test(m[0].trim()) ? -v : v;
}
/** "3 of 4" as [3, 4], or null */
export function nOf(text) {
  const m = String(text || '').match(/(\d+)\s+of\s+(\d+)/);
  return m ? [+m[1], +m[2]] : null;
}
/** the words of something on the page, or null when it is not drawn */
export const words = async (pg, sel) =>
  (await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : null;

/** One list of figures, each read in more than one place. */
export function ledger() {
  const lines = [];
  return {
    lines,
    /**
     * A figure and where it was read. `want` is what the seed makes true (null when only agreement between
     * places is being checked). `places` is { 'the report': 3, 'Coach Command': 3, 'sales_figures': 3 };
     * a place that does not draw the figure is given as undefined and reported as "not shown".
     */
    figure(name, want, places, note = '') {
      const seen = Object.entries(places).map(([where, got]) => ({ where, got }));
      const ref = want != null ? want : (seen.find(s => s.got != null) || {}).got;
      const same = (a, b) => (Array.isArray(a) ? JSON.stringify(a) === JSON.stringify(b) : a === b);
      const wrong = seen.filter(s => s.got != null && !same(s.got, ref));
      const absent = seen.filter(s => s.got == null);
      const line = {
        name,
        want: ref,
        seen,
        ok: !wrong.length && !absent.length,
        state: wrong.length ? 'disagree' : absent.length ? 'not-shown' : 'agree',
        note,
      };
      lines.push(line);
      console.log(
        `${line.state === 'agree' ? 'ok  ' : line.state === 'disagree' ? 'FAIL' : 'gap '} ${name}: expected ${JSON.stringify(ref)}; ` +
          seen.map(s => `${s.where} ${s.got == null ? 'not shown' : JSON.stringify(s.got)}`).join(', '),
      );
      return line;
    },
  };
}

/**
 * A change that says it saved, proved three ways: the screen says so, the database holds it, and after a reload
 * the screen shows it again.
 *   change   makes the change on the page (fill a field and leave it, press a button)
 *   saved    optional: resolves once the page says it saved (a selector, or a function)
 *   stored   optional: async () => the value now in the database (read with the admin key or asUser)
 *   reopen   goes back to where the value shows, after a reload
 *   read     async () => the value on the screen
 */
export async function roundTrip(pg, { name, want, change, saved, stored, reopen, read, reload }) {
  const r = { name, want, ok: false, steps: {} };
  try {
    await change();
    if (typeof saved === 'string') await pg.waitForSelector(saved, { timeout: 8000 });
    else if (saved) await saved();
    r.steps.said = true;
    if (stored) {
      await until(name + ' reaching the database', async () => same(await stored(), want), 8000).catch(() => {});
      r.steps.stored = await stored();
    }
    await (reload ? reload() : pg.reload());
    await settle(pg, 800);
    await reopen();
    r.steps.shown = await read();
    r.ok = (!stored || same(r.steps.stored, want)) && same(r.steps.shown, want);
    if (!r.ok)
      r.why =
        stored && !same(r.steps.stored, want)
          ? `the screen said it saved, and the database holds ${JSON.stringify(r.steps.stored)}`
          : `after a reload the screen shows ${JSON.stringify(r.steps.shown)}`;
  } catch (e) {
    r.why = String((e && e.message) || e)
      .split('\n')[0]
      .slice(0, 240);
  }
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} saved and read back: ${name}${r.ok ? '' : ' :: ' + r.why}`);
  return r;
}
const same = (a, b) => String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim();

/** Ids that more than one thing on the page carries now. */
export const twins = pg =>
  pg.evaluate(() => {
    const n = {};
    for (const el of document.querySelectorAll('[id]')) if (el.id) n[el.id] = (n[el.id] || 0) + 1;
    return Object.entries(n)
      .filter(([, c]) => c > 1)
      .map(([id, c]) => ({ id, n: c }));
  });
