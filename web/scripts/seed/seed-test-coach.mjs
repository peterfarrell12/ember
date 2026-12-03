// Fills a throwaway test coach account with ten made-up clients who have real accounts, linked to the coach,
// with eight weeks of history behind them: diaries, weigh-ins, sessions, habits, check-ins, messages, a group
// chat, programmes, recipes, a meal plan, a package and automations. It is for showing the coach side to a
// coach (December 2026: Cillian's test account), never for a real person's account.
//
// How it works: every write goes through the app itself where the app decides the shape (a special build of
// the app, scripts/seed/vite.seed.config.js, lets this script call the app's own functions in a headless
// browser, signed in as each person), and through the database functions where the app would call them.
// Only dates are moved back afterwards with the service key, so eight weeks of history look like eight weeks.
//
// Run it from web/ (needs Node and `npm ci`; Playwright is not one of the app's packages, so add it for the run with
// `npm i --no-save playwright && npx playwright install chromium`):
//   SB_URL=https://<ref>.supabase.co SB_ANON=<publishable key> SB_SERVICE=<service role key> \
//   COACH_EMAIL=<the coach's sign-in email> node scripts/seed/seed-test-coach.mjs
// The service role key is the owner's; it is read from the environment and never written anywhere.
// Running it again removes the made-up clients it made before (by their example.com emails) and starts over.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CLIENTS, WEEKS } from './personas.mjs';
import {
  PROGRAMMES,
  MEALS,
  FORMS,
  HABITS,
  LIBRARY,
  CHECKIN_WORDS,
  MESSAGES,
  GROUP_CHAT,
  RULES,
  REPLIES,
  COACH_NOTES,
} from './content.mjs';
import { dayKm, dayKept } from '../../src/app/groups.js';

const require = createRequire(import.meta.url);
const { createClient } = require('@supabase/supabase-js');
const { chromium } = require('playwright');

const env = k => {
  const v = process.env[k];
  if (!v) throw new Error('Set ' + k + ' (see the top of this file).');
  return v;
};
const SB_URL = env('SB_URL'),
  SB_ANON = env('SB_ANON'),
  SB_SERVICE = env('SB_SERVICE'),
  COACH_EMAIL = env('COACH_EMAIL').toLowerCase(),
  COACH_NAME = process.env.COACH_NAME || 'Cillian',
  WEB = fileURLToPath(new URL('../..', import.meta.url)),
  PORT = +(process.env.SEED_PORT || 8766),
  APP = `http://127.0.0.1:${PORT}/index.html`,
  ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null; // a few clients only, when trying it out

const admin = createClient(SB_URL, SB_SERVICE, {
  auth: { persistSession: false },
});
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ---------- dates, the way the app counts them (local days, weeks from Monday) ---------- */
const pad = n => String(n).padStart(2, '0');
const dkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (k, n) => {
  const d = new Date(k + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return dkey(d);
};
const TODAY = dkey(new Date());
const weekday = k => (new Date(k + 'T12:00:00').getDay() + 6) % 7; // Monday 0
const monday = k => addDays(k, -weekday(k));
const START = addDays(TODAY, -WEEKS * 7); // the day each client started with the coach
const at = (k, hh, mm = 0) => new Date(`${k}T${pad(hh)}:${pad(mm)}:00`).toISOString();

/* a seeded random number, so a second run tells the same stories */
function rng(seed) {
  let s = 0;
  for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- accounts ---------- */
async function findUser(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find(x => (x.email || '').toLowerCase() === email);
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}
/** A signed-in session for an email, made with the service key (no email is sent, no password is set). */
async function sessionFor(email, create) {
  let u = await findUser(email);
  if (!u) {
    if (!create) throw new Error('No account for ' + email + '. Sign up in the app first.');
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    u = data.user;
  }
  const l = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (l.error) throw l.error;
  const anon = createClient(SB_URL, SB_ANON, { auth: { persistSession: false } });
  const { data, error } = await anon.auth.verifyOtp({ token_hash: l.data.properties.hashed_token, type: 'magiclink' });
  if (error) throw error;
  const db = createClient(SB_URL, SB_ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: 'Bearer ' + data.session.access_token } },
  });
  return { uid: u.id, email, session: data.session, db };
}
async function rpc(who, fn, args) {
  const { data, error } = await who.db.rpc(fn, args);
  if (error) throw new Error(fn + ': ' + error.message);
  return data;
}

/* ---------- the app, in a headless browser, signed in as one person ---------- */
let browser;
async function openApp(who, { width = 390, height = 844 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    serviceWorkers: 'block',
    timezoneId: 'Europe/Dublin',
  });
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('ember:usage:asked', '1');
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => log('  page error (' + who.email + '):', String(e).slice(0, 200)));
  const s = who.session;
  await pg.goto(
    `${APP}#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`,
  );
  await pg.waitForFunction(
    () =>
      window.__ev &&
      window.__ev(
        'typeof P !== "undefined" && !!P && Store.mode === "cloud" && (!!S.ready || !!document.querySelector("#hcGo"))',
      ),
    null,
    {
      timeout: 30000,
    },
  );
  who.pg = pg;
  return pg;
}
/** Run a function inside the app's own scope: it can use P, CO, Store, saveCO, portion ... */
const ev = (pg, fn, arg) =>
  pg.evaluate(([src, a]) => window.__ev('(' + src + ')')(a), [fn.toString(), arg === undefined ? null : arg]);
const settle = async pg => {
  // the app saves through a queue; wait until it is empty
  await pg
    .waitForFunction(() => window.__ev('Store.busy === 0'), null, { timeout: 60000 })
    .catch(() => log('  still saving after a minute'));
  await pg.waitForTimeout(800);
};
const closeSheets = async pg => {
  for (let i = 0; i < 8 && (await pg.locator('.sheet').count()); i++) {
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(250);
  }
};
const clearCele = async pg => {
  for (let i = 0; i < 8; i++) {
    await pg.waitForTimeout(250);
    if (await pg.locator('[data-act="celeNext"]').count()) await pg.click('[data-act="celeNext"]');
    else break;
  }
};

/** First run in the app, as a person would: date of birth, then body and targets. */
async function onboard(pg, p) {
  const fresh = (await pg.locator('#hcGo').count()) > 0 || !(await ev(pg, () => P.onboarded));
  if (!fresh) return;
  await pg.waitForSelector('#hcGo', { timeout: 30000 });
  const [y, m, d] = p.born.split('-');
  await pg.fill('#hcD', d);
  await pg.fill('#hcM', m);
  await pg.fill('#hcY', y);
  await pg.click('#hcGo');
  await pg.waitForFunction(
    () => !!document.querySelector('#tgBody') || window.__ev('!!S.ready && !!P.onboarded'),
    null,
    { timeout: 30000 },
  );
  if (!(await pg.locator('#tgBody').count())) return settle(pg); // an account that had done this before
  await pg.click(`#tgBody button:has-text("${p.sex}")`);
  await pg.fill('#tgBody [data-k="cm"]', String(p.cm));
  await pg.fill('#tgBody [data-k="kg"]', String(p.kg0));
  await pg.click('[data-act="saveTargets"]');
  await pg.waitForSelector('#obLinks', { timeout: 30000 }).catch(() => {});
  if (await pg.locator('#obLinks [data-act="close"]').count()) await pg.click('#obLinks [data-act="close"]');
  await pg.waitForFunction(() => window.__ev('!!S.ready && !!TR'), null, { timeout: 30000 });
  await clearCele(pg);
  await closeSheets(pg);
  await ev(pg, () => {
    // past the first run for good: no reminder question, no first-log sheet, no Apple Health sheet
    P.ob = 'done';
    P.obDay = P.obDay || today();
    saveProfile();
  });
  await settle(pg);
}

/* ---------- each client's eight weeks, worked out here and written by their own app ---------- */
const SLOT_TIME = { b: [7, 30], l: [13, 0], d: [19, 0], s: [16, 0], treat: [21, 0] };
function planDays(p) {
  const r = rng(p.key),
    scale = p.kcal / 1650, // the meals below come to about 1,650 kcal a day as written
    out = [];
  const pick = list => list[Math.floor(r() * list.length)];
  for (let i = WEEKS * 7; i >= 0; i--) {
    const date = addDays(TODAY, -i),
      wd = weekday(date),
      wk = Math.floor((WEEKS * 7 - i) / 7), // 0 the first week
      frac = (WEEKS * 7 - i) / (WEEKS * 7),
      quiet = p.quiet && i <= p.quiet,
      weekend = wd >= 4; // Friday to Sunday
    const day = { date, i, wd, wk, meals: [], w: 0 };
    // what a watch says (Recovery), on every day, quiet or not: the watch keeps counting
    const tired = (p.story === 'quiet' && i <= 10) || (p.story === 'plateau' && weekend);
    day.sl = Math.round((p.sleep + (r() - 0.5) * 1.4 - (tired ? 0.6 : 0)) * 10) / 10;
    day.steps = Math.round(p.steps * (0.7 + r() * 0.6) * (quiet ? 0.7 : 1));
    day.rh = Math.round(p.rhr + (r() - 0.5) * 4 + (tired ? 2 : 0));
    day.hv = Math.round(p.hrv * (0.85 + r() * 0.3) - (tired ? 6 : 0));
    day.rd = Math.max(18, Math.min(98, Math.round(30 + (day.hv / p.hrv) * 40 + (day.sl - 6.5) * 8 + (r() - 0.5) * 14)));
    // weight: a straight line from kg0 to kg1 with water noise, weighed on most mornings
    const trend = p.kg0 + (p.kg1 - p.kg0) * frac;
    if (!quiet && r() < (p.story === 'plateau' ? 0.45 : 0.72) && i > 0)
      day.kg =
        Math.round((trend + (r() - 0.5) * 2 * p.wobble + (weekend && p.story === 'plateau' ? 0.4 : 0)) * 10) / 10;
    if (i === 0 && !quiet && r() < 0.8) day.kg = Math.round((trend + (r() - 0.5) * p.wobble) * 10) / 10;
    // food
    const logged = !quiet && (r() < p.logP || i <= 1) && !(i === 0 && false);
    if (logged) {
      let mult = p.eat * (0.9 + r() * 0.2);
      if (p.story === 'plateau' && weekend) mult *= 1.25;
      const slots = ['b', 'l', 'd', 's'];
      if (r() < 0.35) slots.push('s');
      if (weekend && (p.story === 'plateau' || r() < 0.25)) slots.push('treat');
      for (const s of slots) {
        if (i === 0 && s !== 'b' && s !== 's') continue; // today: only the morning so far
        const meal = pick(MEALS[s]),
          [hh, mm] = SLOT_TIME[s];
        const minute = Math.max(0, mm + Math.floor((r() - 0.5) * 60));
        const m = s === 'treat' ? (r() < 0.5 ? 'd' : 's') : s;
        for (const [q, g, label] of meal) {
          const grams = s === 'treat' || /pint/.test(label) ? g : Math.round(g * scale * mult);
          day.meals.push([m, q, grams, grams === g ? label : grams + ' g', hh + Math.floor(minute / 60), minute % 60]);
        }
      }
      day.w = Math.round((1500 + r() * 1300) / 250) * 250;
    }
    // training: a programme day on each planned weekday, or a missed one
    if (p.days.includes(wd) && !quiet && i > 0 && r() < p.sessP * (p.story === 'plateau' && wk >= 5 ? 0.7 : 1)) {
      const hurt = (p.hurtWeeks || []).includes(wk) && wd === p.days[0];
      day.sess = { rpe: 6 + Math.floor(r() * 3), dur: 45 + Math.floor(r() * 25), prog: wk / WEEKS, hurt };
    }
    // cardio
    if (p.key === 'tom' && [1, 2, 5, 6].includes(wd) && !quiet && i > 0)
      day.cardio =
        wd === 6
          ? { n: 'Long run', km: 16 + wk * 2, min: Math.round((16 + wk * 2) * 5.3) }
          : { n: 'Easy run', km: 8, min: 46 };
    if (p.key === 'orla' && [2, 4].includes(wd) && i > 0) day.cardio = { n: 'Run intervals', km: 7, min: 40 };
    if (p.key === 'ciaran' && [2, 5, 6].includes(wd) && i > 0) day.cardio = { n: 'Padel', km: 0, min: 90 };
    if (p.key === 'fionn' && [2, 6].includes(wd) && i > 0)
      day.cardio = { n: wd === 6 ? 'Match' : 'Pitch session', km: 0, min: wd === 6 ? 70 : 80 };
    // the manual habits kept that day, worked out by the app from the chance in HABITS
    day.hr = r();
    out.push(day);
  }
  return out;
}

/* Runs inside a client's app: writes their days, weigh-ins, sessions and habit ticks, as the app would. */
const writeHistory = async ({ days, str, manual, tz }) => {
  await loadDB('more');
  const cache = {},
    food = q => {
      if (cache[q]) return cache[q];
      const r = searchAll(q, 6),
        f = (r.gen[0] || r.mine[0] || r.br[0] || {}).food;
      if (!f) throw new Error('no food for ' + q);
      return (cache[q] = f);
    };
  const BASE = {
    squat: 70,
    fsquat: 55,
    bench: 60,
    deadlift: 100,
    trapdl: 95,
    rdl: 70,
    ohp: 40,
    dbohp: 18,
    row: 55,
    dbrow: 24,
    chestrow: 22,
    latpull: 50,
    cablerow: 50,
    incline: 20,
    split: 14,
    hipthrust: 80,
    legpress: 120,
    legcurl: 35,
    legext: 40,
    calf: 60,
    seatcalf: 40,
    latraise: 7,
    tricep: 22,
    dbcurl: 12,
    facepull: 20,
    farmer: 24,
    goblet: 20,
    dbbench: 22,
    lunge: 12,
    stepup: 12,
    kbswing: 20,
    sled: 60,
    pallof: 12,
    gobletsquat: 20,
  };
  const prog = activeProg();
  const tkey = today();
  let n = 0;
  // the weight typed at sign-up is not a weigh-in of these eight weeks
  P.wts = (P.wts || []).filter(w => w.d < days[0].date);
  TR.sess = TR.sess || [];
  const LS2 = lifts();
  for (const day of days) {
    const d = { ...newDay(day.date), ...((await Store.get('days', day.date)) || {}) };
    d.e = [];
    d.x = (d.x || []).filter(x => x.src !== 'm');
    for (const [m, q, g, u, hh, mi] of day.meals) {
      const f = food(q);
      d.e.push({
        ...portion(f, g),
        m,
        u,
        q: g,
        us: 'g',
        sv: 1,
        id: newId(),
        t: new Date(`${day.date}T${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00`).getTime(),
      });
    }
    d.w = day.w || 0;
    // what a watch said: kept on the day's line, as a device sync keeps it
    P.hist[day.date] = { ...(P.hist[day.date] || {}), sl: day.sl, st: day.steps, rh: day.rh, hv: day.hv, rd: day.rd };
    if (day.kg) {
      P.wts = P.wts.filter(w => w.d !== day.date).concat([{ d: day.date, kg: day.kg }]);
    }
    if (day.sess && prog) {
      const pd = n % prog.days.length,
        pday = prog.days[pd];
      n++;
      let vol = 0,
        nsets = 0;
      const mg = {},
        prs = [],
        items = [];
      for (const it of pday.items) {
        const rp = parseReps(it.reps),
          reps = rp.u === 'reps' ? Math.round(rp.hi - (rp.hi - rp.lo) * 0.4) : rp.lo,
          base = BASE[it.ex],
          w = base && rp.u === 'reps' ? Math.round((base * str * (0.86 + 0.18 * day.sess.prog)) / 2.5) * 2.5 : 0,
          sets = Array.from({ length: it.sets || 3 }, (_, k) => [
            w,
            Math.max(1, reps - (k === (it.sets || 3) - 1 ? 1 : 0)),
          ]);
        mg[exg(it.ex)] = (mg[exg(it.ex)] || 0) + sets.length;
        const L = LS2[it.ex] || (LS2[it.ex] = { h: [], pr: 0 });
        let best = 0,
          top = null;
        for (const [sw, sr] of sets) {
          nsets++;
          if (sw > 0 && sr > 0) {
            vol += sw * sr;
            const e1 = sw * (1 + sr / 30);
            if (e1 > best) {
              best = e1;
              top = [sw, sr];
            }
          }
        }
        if (isLift(it.ex) && top) {
          if (best > (L.pr || 0) * 1.001) {
            if (L.pr) prs.push(exn(it.ex) + ', ' + top[0] + ' kg × ' + top[1]);
            L.pr = Math.round(best * 10) / 10;
          }
          L.h = (L.h || []).concat([[day.date, top[0], top[1]]]).slice(-24);
        }
        L.last = sets;
        items.push({ ex: it.ex, n: exn(it.ex), sets });
      }
      const id = day.date + '-' + newId(),
        sum = {
          id,
          d: day.date,
          n: pday.n,
          dur: day.sess.dur,
          vol: Math.round(vol),
          sets: nsets,
          prs: prs.length,
          kind: 'train',
          rpe: day.sess.rpe,
          load: day.sess.rpe * day.sess.dur,
          mg,
          pd,
          ...(day.sess.hurt ? { hurt: 1, cn: 'Lower back tight on the second set of deadlifts, stopped there' } : {}),
        };
      await Store.put('sessions', id, { ...sum, items });
      TR.sess = [sum].concat(TR.sess.filter(s => s.id !== id));
      d.x.push({ id: newId(), n: pday.n, k: xk(5, 1, sum.dur), min: sum.dur, src: 'm', tr: 'train' });
      P.st.work = (P.st.work || 0) + 1;
      P.st.sess = (P.st.sess || 0) + 1;
      P.st.prs = (P.st.prs || 0) + prs.length;
      P.prog.at = (P.prog.at || 0) + 1;
      P.prog.n = (P.prog.n || 0) + 1;
    }
    if (day.cardio) {
      const met = /run/i.test(day.cardio.n) ? 9 : 7;
      d.x.push({
        id: newId(),
        n: day.cardio.n,
        k: xk(met, 1, day.cardio.min),
        min: day.cardio.min,
        src: 'm',
        ...(day.cardio.km ? { km: day.cardio.km } : {}),
      });
    }
    // habits the person ticks by hand
    d.hb = {};
    for (const h of allHabits())
      if (manual[h.n] != null && day.hr < manual[h.n] && (d.e.length || day.date === tkey)) d.hb[h.id] = 1;
    if (d.e.length) {
      d.xp = 10 * new Set(d.e.map(e => e.m)).size;
      P.xp = (P.xp || 0) + d.xp;
    }
    setHist(d);
    checkHabits(d);
    S.days[d.date] = d;
    Store.put('days', d.date, d);
  }
  P.wts.sort((a, b) => (a.d < b.d ? -1 : 1));
  if (P.wts.length) P.kg = P.wts[P.wts.length - 1].kg;
  TR.sess.sort((a, b) => (a.d < b.d ? 1 : -1));
  TR.sess = TR.sess.slice(0, 80);
  P.st.logs = (P.st.logs || 0) + days.reduce((s, x) => s + x.meals.length, 0);
  if (tz) P.tz = tz;
  saveTR();
  saveProfile();
  CG.recent = null;
  return { sess: TR.sess.length, wts: P.wts.length };
};

/* Runs inside a client's app: the weekly summaries for every week since they started, as their app sends
   the last two each time it opens. */
const sendWeeks = async ({ from }) => {
  const l = CG.coach,
    api = await cgApi(),
    p = activeProg(),
    hs = coachHabits();
  const all = {};
  for (const d of await Store.list('days')) if (d && d.date) all[d.date] = d;
  let n = 0;
  for (let week = weekStart(from); week <= weekStart(today()); week = addDays(week, 7)) {
    const dates = Array.from({ length: 7 }, (x, i) => addDays(week, i)).filter(d => d <= today());
    const habits = {
      done: dates.reduce((s, d) => s + hs.filter(h => isDue(h, d) && habitDone(h, all[d])).length, 0),
      of: dates.reduce((s, d) => s + hs.filter(h => isDue(h, d)).length, 0),
      per: perHabit(hs, week, P.hbd || {}, today(), hbHeld),
    };
    const data = weekSummary(
      { week, hist: P.hist, wts: P.wts, sess: TR.sess, planned: p ? p.days.length : 0, habits },
      l.share,
    );
    await api.weekPut(week, data);
    n++;
  }
  return n;
};
/* Runs inside a client's app: send the shared copy now. */
const publishNow = async () => {
  CG.recent = null;
  lastPub = 0;
  await cgPublish();
  return !!CG.coach;
};

/* ---------- the run ---------- */
async function buildApp() {
  log('Building the app for seeding');
  execFileSync('npx', ['vite', 'build', '-c', 'scripts/seed/vite.seed.config.js'], {
    cwd: WEB,
    stdio: 'inherit',
    env: { ...process.env, VITE_SUPABASE_URL: SB_URL, VITE_SUPABASE_KEY: SB_ANON },
  });
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
    cwd: WEB + 'dist-seed',
    stdio: 'ignore',
  });
  await new Promise(r => setTimeout(r, 1200));
  return server;
}

async function removeOldClients() {
  for (const p of CLIENTS) {
    const u = await findUser(p.email);
    if (u) {
      await admin.auth.admin.deleteUser(u.id);
      log('  removed the earlier', p.email);
    }
  }
}
async function resetCoach(coach) {
  // what an earlier run of this script made for the coach; the coach's account itself stays
  for (const t of ['coach_items', 'coach_groups', 'coach_rules', 'coach_slots'])
    await admin.from(t).delete().eq('coach_id', coach.uid);
  await admin.from('coach_links').delete().eq('coach_id', coach.uid);
  await admin.from('user_docs').delete().eq('user_id', coach.uid).in('kind', ['programs', 'forms', 'meta']);
}

async function main() {
  const server = await buildApp();
  browser = await chromium.launch();
  try {
    log('Removing what an earlier run made');
    await removeOldClients();
    const coach = await sessionFor(COACH_EMAIL, true);
    if (process.env.RESET !== '0') await resetCoach(coach);
    await seedCoach(coach);
    const people = [];
    for (const p of CLIENTS.filter(x => !ONLY || ONLY.includes(x.key))) {
      log('Client', p.name);
      const who = await sessionFor(p.email, true);
      who.p = p;
      people.push(who);
      await seedClient(coach, who);
    }
    await seedAfter(coach, people);
    log('Done.');
  } finally {
    await browser.close();
    server.kill();
  }
}

/* ---------- the coach ---------- */
async function seedCoach(coach) {
  log('Coach', COACH_EMAIL);
  const pg = await openApp(coach, { width: 1280, height: 860 });
  await onboard(pg, { born: '1990-07-19', sex: 'Male', cm: 181, kg0: 84 });
  await ev(
    pg,
    async ({ name, forms, progs, starter }) => {
      P.coachName = name;
      P.coachSetup = true;
      P.mode = 'coach';
      Object.keys(CO.clients).forEach(k => {
        if (CO.clients[k].kind === 'sample') delete CO.clients[k];
      });
      CO.demo = false;
      CO.seeded = true;
      CO.seedV = 99;
      CO.starter = starter;
      CO.newForm = { consult: forms[0].id, checkin: forms[1].id };
      CO.ckSend = {
        tm: '18:00',
        auto: {
          on: true,
          text: 'Hi {name}, check-in time. Five minutes, and be honest: the hard weeks are the useful ones.',
        },
        late: {
          on: true,
          n: 1,
          text: 'Hi {name}, your check-in hasn’t come in yet. Send it when you get a minute and I’ll go through it tonight.',
        },
      };
      CO.tone = 'Short and warm. First names. Irish English. No exclamation marks unless something big happened.';
      for (const f of forms) await Store.put('forms', f.id, { ...f, at: today() });
      FORMS = null;
      for (const [key, pr] of progs) {
        const t = TEMPLATES.find(x => x.id === pr.tpl);
        saveProg({ id: 'cp-' + key, n: pr.n, about: pr.about, weeks: pr.weeks, days: clone(t.days) });
      }
      saveCO();
      saveProfile();
    },
    {
      name: COACH_NAME,
      forms: [FORMS.consult, FORMS.checkin],
      progs: Object.entries(PROGRAMMES),
      starter: {
        msg: 'Welcome! Really glad to have you. Fill in the getting started form today and I’ll have your plan in the app within 48 hours.',
        ck: true,
        consult: true,
      },
    },
  );
  await settle(pg);
  await pg.reload();
  await pg
    .waitForFunction(
      () => window.__ev && window.__ev('typeof P !== "undefined" && !!P && !!TR && !!S.ready && P.mode === "coach"'),
      null,
      { timeout: 30000 },
    )
    .catch(async e => {
      log(
        await pg.evaluate(
          () =>
            window.__ev &&
            window.__ev('JSON.stringify({p: !!P, tr: !!TR, ready: S.ready, mode: P && P.mode, ob: P && P.onboarded})'),
        ),
      );
      log((await pg.innerText('body')).slice(0, 300));
      throw e;
    });
}

/* what a client answers on a form, from the questions as the coach asked them */
function answersFor(form, p, wk, r, kind) {
  const mood = p.mood[Math.min(wk, p.mood.length - 1)],
    W = CHECKIN_WORDS,
    pick = list => list[Math.floor(r() * list.length)],
    waist = Math.round((p.sex === 'Male' ? 96 : 84) + (p.kg0 - p.kg1) * -0.9 * (wk / WEEKS) + (p.kg0 - 70) * 0.35);
  return form.qs.map(q => {
    let a = '';
    if (kind === 'consult') {
      a =
        {
          'What do you want to achieve in the next 12 weeks?': p.goal,
          'Why does that matter to you now?': {
            steady: 'I want to feel good in photos and have more energy for the kids.',
            gain: 'Always been the skinny one. I want to look like I lift.',
            back: 'My back has stopped me doing things with my kids. I want that back.',
            perform: 'I have a race booked and I want to do it properly, not just survive it.',
            sport: 'Championship season. Want to be the fittest on the panel.',
            plateau: 'I keep starting and stopping. I want someone to keep me honest.',
            quiet: 'Turning 35 next year and want to be in the best shape of my life.',
          }[p.story],
          'What has got in the way when you tried before?':
            p.story === 'plateau'
              ? 'Weekends. I do well Monday to Thursday and then it all goes.'
              : 'Work gets busy and the first thing to go is training.',
          'How many days a week can you train?':
            String(Math.min(5, p.days.length)) === '5' ? '5 or more' : String(p.days.length),
          'Where will you train?':
            p.tpl === 'home' ? 'At home with weights' : p.key === 'tom' ? 'A gym, Outdoors' : 'A gym',
          'Injuries, pain or conditions I should know about':
            p.story === 'back'
              ? 'Lower back, disc bulge in 2019. Physio cleared me to train. Flares up if I sit too long.'
              : p.key === 'grainne'
                ? 'Perimenopause, on HRT since the summer. Knees a bit creaky.'
                : p.key === 'fionn'
                  ? 'Tore my hamstring two seasons ago.'
                  : 'Nothing major.',
          'A normal day of eating, roughly':
            'Porridge or toast in the morning, a sandwich or soup for lunch, dinner with the family. Snacks in the afternoon.',
          'How many hours do you sleep on a typical night?': String(Math.round(p.sleep)) + ' hours',
          'Stress at the moment': String(p.story === 'plateau' || p.story === 'quiet' ? 7 : 5),
          'Anything else?': p.story === 'sport' ? 'Fixtures are on the club website, I will send them on.' : '',
        }[q.t] || '';
    } else {
      a =
        q.k === 'scale'
          ? String(mood)
          : q.k === 'scale5'
            ? String(Math.max(1, Math.min(5, Math.round(mood / 2 + (r() - 0.5)))))
            : q.k === 'meas'
              ? waist + ' cm'
              : /win/i.test(q.t)
                ? pick(W.win[p.story])
                : /got in the way/i.test(q.t)
                  ? pick(W.block[p.story])
                  : /next week/i.test(q.t)
                    ? pick(W.next[p.story])
                    : '';
    }
    return { q: q.t, a, ...(q.k === 'meas' && a ? { cm: parseInt(a, 10) } : {}) };
  });
}

/* ---------- one client, from sign-up to eight weeks of history ---------- */
async function seedClient(coach, who) {
  const p = who.p,
    first = p.name.split(' ')[0];
  const pg = await openApp(who);
  await onboard(pg, p);
  // the coach invites, the client accepts and shares every area
  const inv = await rpc(coach, 'coach_invite', { p_coach_name: COACH_NAME, p_client_name: p.name, p_email: p.email });
  const code = (Array.isArray(inv) ? inv[0] : inv).code;
  await rpc(who, 'coach_accept', {
    p_code: code,
    p_name: p.name,
    p_share: { food: true, training: true, weight: true, recovery: true },
  });
  await ev(
    pg,
    async ({ goal, kg1 }) => {
      P.coachName = P.coachName || '';
      P.goal = /lose|drop|under|get stronger through/i.test(goal) ? 'lose' : /build|up 3/i.test(goal) ? 'gain' : 'keep';
      saveProfile();
      await cgLoad(true);
      return !!CG.coach;
    },
    { goal: p.goal, kg1: p.kg1 },
  );
  // the coach's side: the welcome (forms, message), then targets, programme, habits and training days
  const cid = 'u:' + who.uid;
  const r = rng(p.key + ':habits');
  const habits = HABITS[p.key].map(([n, chance], i) => ({
    n,
    chance,
    id: 'h' + p.key.slice(0, 3) + i + Math.floor(r() * 1e6),
  }));
  const sent = await ev(
    coach.pg,
    async ({ cid, t, prog, habits, start, days }) => {
      await cgLoad(true);
      const c = getClient(cid);
      if (!c) return 'no client';
      await setTargets(c, t);
      await assignItem(cid, 'prog', prog);
      const list = habits
        .map(h => cleanHabit({ id: h.id, n: h.n, days: [], from: start, to: '', ...habitKind(h.n) }))
        .filter(Boolean);
      await pushAssign(c.uid, 'habits', { list });
      recOf(cid).habits = list;
      await pushAssign(c.uid, 'days', { days });
      saveCO();
      return 'ok';
    },
    {
      cid,
      t: { k: p.kcal, p: p.prot, f: Math.round((p.kcal * 0.28) / 9), fi: 30, w: 2500 },
      prog: 'cp-' + p.tpl,
      habits,
      start: START,
      days: p.days,
    },
  );
  if (sent !== 'ok') throw new Error('coach could not set up ' + p.name + ': ' + sent);
  // the client takes the offers, then their eight weeks are written by their own app
  await ev(pg, async () => {
    await cgLoad(true);
    for (const k of ['t', 'prog', 'days']) if (P.offer && P.offer[k]) await cgAnswer(k, true);
    saveProfile();
  });
  await closeSheets(pg);
  const days = planDays(p);
  const manual = Object.fromEntries(HABITS[p.key].filter(h => h[1] != null).map(h => [h[0], h[1]]));
  const str =
    p.sex === 'Male' ? (p.story === 'back' ? 0.85 : p.story === 'gain' ? 1.05 : 1) : p.key === 'niamh' ? 0.75 : 0.55;
  const res = await ev(pg, writeHistory, { days, str, manual, tz: 'Europe/Dublin' });
  log(
    '  diary written:',
    days.filter(d => d.meals.length).length,
    'days logged,',
    res.sess,
    'sessions,',
    res.wts,
    'weigh-ins',
  );
  await ev(
    pg,
    async ({ start }) => {
      P.prog.started = start;
      // the offers were taken when the coaching began, not today
      for (const k of Object.keys(P.offerResp || {})) P.offerResp[k].d = start;
      saveProfile();
    },
    { start: START },
  );
  await settle(pg);
  who.days = days;
  await seedCheckins(who);
  const weeks = await ev(pg, sendWeeks, { from: START });
  await ev(pg, publishNow);
  await settle(pg);
  log('  weekly summaries:', weeks);
}

/* Runs inside a client's app: send the consultation and past weekly check-ins, each week's figures worked
   out from that week of the diary in the same words the app uses. */
const sendCheckins = async ({ list }) => {
  const api = await cgApi(),
    out = [];
  for (const k of list) {
    let figs = {};
    if (k.kind === 'checkin') {
      const dates = Array.from({ length: 7 }, (x, i) => addDays(k.week, i)),
        logged = dates.filter(d => (P.hist[d] || {}).n > 0),
        avg = f =>
          logged.length ? Math.round(logged.reduce((s, d) => s + (P.hist[d][f] || 0), 0) / logged.length) : 0,
        sess = TR.sess.filter(s => s.d >= dates[0] && s.d <= dates[6] && s.kind === 'train').length,
        wts = P.wts.filter(w => w.d >= dates[0] && w.d <= dates[6]),
        kg = wts.length ? Math.round((wts.reduce((s, w) => s + w.kg, 0) / wts.length) * 10) / 10 : null;
      figs = {
        'Food logged': logged.length + ' of 7 days',
        ...(logged.length
          ? {
              Calories: fmt(avg('k')) + ' a day against ' + fmt(P.t.k),
              Protein: avg('p') + ' g a day against ' + P.t.p + ' g',
            }
          : {}),
        Sessions: sess + ' of ' + (activeProg() ? activeProg().days.length : 0) + ' planned',
        ...(kg ? { Weight: kg + ' kg, average of ' + wts.length + ' weigh-ins' } : {}),
      };
    }
    const id = await api.checkinSend(k.week, k.answers, figs, k.kind, k.title);
    out.push({ id, week: k.week, kind: k.kind });
  }
  if (P.co.consult) P.consultSent = P.co.consult.v;
  const ck = list
    .filter(x => x.kind === 'checkin')
    .map(x => x.week)
    .sort();
  if (ck.length) P.ckSent = ck[ck.length - 1];
  saveProfile();
  return out;
};

async function seedCheckins(who) {
  const p = who.p,
    pg = who.pg,
    r = rng(p.key + ':ck');
  const forms = await ev(pg, () => ({
    consult: P.co && P.co.consult && P.co.consult.form,
    checkin: P.ckForm,
    keys: Object.keys(P.co || {}),
  }));
  if (!forms.consult || !forms.checkin) throw new Error('forms did not reach ' + p.name + ': ' + forms.keys.join(','));
  const list = [
    {
      week: '1970-01-01',
      kind: 'consult',
      title: forms.consult.title,
      answers: answersFor(forms.consult, p, 0, r, 'consult'),
    },
  ];
  const last = addDays(monday(TODAY), -7);
  for (let wk = 0, week = monday(START); week <= last; wk++, week = addDays(week, 7)) {
    const ago = Math.round((new Date(last) - new Date(week)) / 864e5 / 7); // 0 = last week
    if (p.key === 'aisling' && ago === 0) continue; // late
    if (p.key === 'ciaran' && ago <= 1) continue; // gone quiet
    if (p.key === 'fionn' && ago === 3) continue; // missed one in the busy part of the season
    list.push({
      week,
      kind: 'checkin',
      title: forms.checkin.title,
      answers: answersFor(forms.checkin, p, wk, r, 'checkin'),
    });
  }
  who.cks = await ev(pg, sendCheckins, { list });
  log('  check-ins sent:', who.cks.length);
}

/* ---------- after every client is in: the coach's side of eight weeks ---------- */
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] || '');
const daysAgoIso = (n, hh, mm = 0) => at(addDays(TODAY, -n), hh, mm);

/* Runs inside the coach's app: the Library (guides, links, checklists, recipes, a book, a meal plan, a package). */
const buildLibrary = async ({ L, links }) => {
  await loadDB('more');
  const api = await cgApi();
  await libRefresh();
  const food = q => {
    const r = searchAll(q, 6);
    return (r.gen[0] || r.mine[0] || r.br[0]).food;
  };
  let pos = 1;
  const rows = [];
  for (const g of L.guides)
    rows.push({
      kind: 'guide',
      title: g.title,
      body: { text: g.text },
      folder: g.folder,
      pos: pos++,
      to_all: true,
      pinned: g.folder === 'Start here',
    });
  for (const l of L.links)
    rows.push({
      kind: 'link',
      title: l.title,
      body: { url: l.url, note: l.note },
      folder: l.folder,
      pos: pos++,
      to_all: true,
      pinned: false,
    });
  for (const l of L.lists)
    rows.push({
      kind: 'list',
      title: l.title,
      body: { lines: l.items },
      folder: l.folder,
      pos: pos++,
      to_all: true,
      pinned: l.folder === 'Start here',
    });
  for (const r of L.recipes)
    rows.push({
      kind: 'recipe',
      title: r.title,
      body: {
        sv: r.sv,
        mins: r.mins,
        tags: r.tags,
        items: r.items.map(([q, g]) => ktIng(portion(food(q), g))),
        steps: r.steps,
      },
      folder: '',
      pos: pos++,
      to_all: true,
      pinned: false,
    });
  const made = await api.itemsAdd(rows);
  const recipes = made.filter(x => x.kind === 'recipe');
  // per serving, as a recipe's own figures
  const per = it => {
    const t = { k: 0, p: 0, c: 0, f: 0 };
    for (const x of it.body.items) for (const f of ['k', 'p', 'c', 'f']) t[f] += x[f] || 0;
    const sv = it.body.sv || 1;
    return { k: Math.round(t.k / sv), p: Math.round(t.p / sv), c: Math.round(t.c / sv), f: Math.round(t.f / sv) };
  };
  const byTitle = n => recipes.find(x => x.title === n);
  const slot = (m, n) => {
    const r = byTitle(n);
    return { m, n, ...per(r), rid: r.id };
  };
  const own = (m, n, k, p, c, f) => ({ m, n, k, p, c, f }); // the coach's own figures
  const [book] = await api.itemsAdd([
    {
      kind: 'book',
      title: L.book.title,
      body: { about: L.book.about, ids: recipes.map(r => r.id) },
      folder: '',
      pos: pos++,
      to_all: true,
      pinned: false,
    },
  ]);
  const B = ['Overnight protein oats', 'Egg and spinach wrap'],
    D = ['Turkey chilli, big batch', 'Salmon traybake'],
    WDL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const days = WDL.map((n, i) => ({
    n,
    meals: [
      { ...slot('b', B[i % 2]), alt: [{ ...slot('b', B[(i + 1) % 2]) }].map(({ m, ...x }) => x) },
      i % 2
        ? slot('l', 'Chicken and rice bowls, four lunches')
        : own('l', 'Lentil soup and brown bread', 420, 22, 58, 9),
      slot('d', D[i % 2]),
      i < 5 ? slot('s', 'Greek yoghurt bark') : own('s', 'Apple and a handful of almonds', 240, 7, 20, 15),
    ],
  }));
  const body = planClean({ about: L.plan.about, fit: true, wk: 1, rep: true, tg: L.plan.tg, days });
  const [plan] = await api.itemsAdd([
    { kind: 'menu', title: L.plan.title, body, folder: '', pos: pos++, to_all: false, pinned: false },
  ]);
  const lesson = (id, d, t, nt, key, q) => ({ id, d, k: 'lesson', t, nt, key, q });
  const guide = t => made.find(x => x.title === t).id;
  const pkgBody = pkgClean({
    about: L.pkg.about,
    every: 3,
    cover: 'forest',
    order: 'day',
    stages: [
      { d: 0, n: 'Foundations' },
      { d: 14, n: 'Momentum' },
    ],
    steps: [
      {
        id: 's1',
        d: 0,
        k: 'note',
        t: 'Welcome to your first four weeks. One small thing at a time. Tick each step when it is done.',
      },
      { id: 's2', d: 0, k: 'lesson', iid: guide('How I set your calories') },
      {
        id: 's3',
        d: 1,
        k: 'habit',
        t: 'Log breakfast, lunch and dinner',
        len: 28,
        why: 'Everything else builds on an honest diary.',
      },
      { id: 's4', d: 3, k: 'lesson', iid: guide('Weighing in: how and why') },
      lesson(
        's5',
        6,
        'Protein at every meal',
        'Protein keeps you full and keeps your muscle while you lose fat. Aim for a palm-sized portion at each meal: eggs, yoghurt, chicken, fish, beans.',
        'A protein at every meal, before you add anything else.',
        'Which meal is hardest to get protein into for you?',
      ),
      { id: 's6', d: 7, k: 'stat', t: 'Weigh-in', w: 1 },
      { id: 's7', d: 8, k: 'habit', t: '8,000 steps', len: 21 },
      { id: 's8', d: 10, k: 'lesson', iid: guide('Eating out without undoing the week') },
      lesson(
        's9',
        13,
        'The weekend plan',
        'Most weeks are won or lost between Friday evening and Sunday night. Decide two things on Thursday: one meal out that you will enjoy, and what the other dinners are.',
        'Plan the weekend before it arrives.',
        'What usually happens on your Saturdays?',
      ),
      { id: 's10', d: 14, k: 'menu', iid: plan.id },
      { id: 's11', d: 15, k: 'lesson', iid: guide('Sleep: the cheapest performance upgrade') },
      { id: 's12', d: 17, k: 'habit', t: 'In bed by 11pm', len: 14 },
      { id: 's13', d: 21, k: 'photo', t: 'Progress photos', p: ['front', 'side', 'back'] },
      lesson(
        's14',
        24,
        'What happens after week four',
        'You have the habits. From here we add one thing at a time: a little more training volume, a tighter week of food, or simply more of the same if it is working.',
        'More of what works, one change at a time.',
        'Which habit felt easiest to keep?',
      ),
      {
        id: 's15',
        d: 27,
        k: 'message',
        t: 'Four weeks done. Look back at where you started: the diary, the weigh-ins, the sessions. Book a call this week and we will plan the next block.',
      },
    ],
  });
  const [pkg] = await api.itemsAdd([
    { kind: 'package', title: L.pkg.title, body: pkgBody, folder: '', pos: pos++, to_all: false, pinned: false },
  ]);
  await libRefresh();
  return {
    plan: plan.id,
    pkg: pkg.id,
    book: book.id,
    steps: pkgBody.steps.map(s => [s.id, s.d, s.k]),
    recipes: recipes.map(r => r.id),
    guides: made.filter(x => x.kind !== 'recipe').map(x => x.id),
  };
};

async function seedAfter(coach, people) {
  const { data: links } = await admin.from('coach_links').select('id, client_id').eq('coach_id', coach.uid);
  const linkOf = who => links.find(l => l.client_id === who.uid).id;
  for (const who of people) who.link = linkOf(who);

  log('Dates: when each client joined');
  for (const [i, who] of people.entries()) {
    const joined = addDays(START, -1 - (i % 3));
    await admin
      .from('coach_links')
      .update({ created_at: at(addDays(joined, -2), 10, 15), accepted_at: at(joined, 20, 5 + i), tz: 'Europe/Dublin' })
      .eq('id', who.link);
  }

  log('Check-ins: the coach’s replies, and their dates');
  for (const who of people) {
    const p = who.p,
      first = p.name.split(' ')[0],
      r = rng(p.key + ':reply'),
      cks = who.cks.filter(k => k.kind === 'checkin').sort((a, b) => (a.week < b.week ? -1 : 1));
    const consult = who.cks.find(k => k.kind === 'consult');
    if (consult) {
      await rpc(coach, 'coach_checkin_reply', { p_id: consult.id, p_feedback: fill(REPLIES.consult, { name: first }) });
      await admin
        .from('coach_checkins')
        .update({ created_at: at(addDays(START, -1), 21, 12), feedback_at: at(START, 9, 40) })
        .eq('id', consult.id);
    }
    for (const [j, k] of cks.entries()) {
      const sent = addDays(k.week, 4), // the Friday evening it is due
        latest = j === cks.length - 1,
        wk = Math.round((new Date(k.week) - new Date(monday(START))) / 6048e5),
        mood = p.mood[Math.min(wk, p.mood.length - 1)];
      await admin
        .from('coach_checkins')
        .update({ created_at: at(sent, 18 + Math.floor(r() * 3), Math.floor(r() * 59)) })
        .eq('id', k.id);
      // the latest check-in of most clients is still waiting for the coach
      if (latest && ['saoirse', 'orla', 'grainne', 'tom', 'niamh', 'declan'].includes(p.key)) continue;
      const focus = CHECKIN_WORDS.next[p.story][Math.floor(r() * CHECKIN_WORDS.next[p.story].length)].toLowerCase();
      const list = mood >= 8 ? REPLIES.good : mood >= 6 ? REPLIES.ok : REPLIES.hard;
      await rpc(coach, 'coach_checkin_reply', {
        p_id: k.id,
        p_feedback: fill(list[Math.floor(r() * list.length)], { name: first, focus }),
      });
      await admin
        .from('coach_checkins')
        .update({ feedback_at: at(addDays(sent, 1), 8 + Math.floor(r() * 4), Math.floor(r() * 59)) })
        .eq('id', k.id);
    }
  }

  log('Messages');
  for (const who of people) {
    const convo = MESSAGES[who.p.key] || [];
    let prev = '';
    for (const [j, [ago, from, body]] of convo.entries()) {
      const k = addDays(TODAY, -ago),
        hh = from === 'c' ? 8 + ((j * 3) % 11) : 12 + ((j * 5) % 9),
        when = at(k, hh, (j * 17) % 60);
      const t = when <= prev ? new Date(new Date(prev).getTime() + 4 * 60000).toISOString() : when;
      prev = t;
      const { error } = await admin
        .from('coach_messages')
        .insert({ link_id: who.link, sender: from === 'c' ? coach.uid : who.uid, body, created_at: t });
      if (error) throw error;
    }
    // the client has read everything; the coach has read all but the newest from two clients
    await rpc(who, 'coach_read', { p_link: who.link });
    if (!['saoirse', 'niamh'].includes(who.p.key)) await rpc(coach, 'coach_read', { p_link: who.link });
  }

  log('The Library');
  const lib = await ev(coach.pg, buildLibrary, { L: LIBRARY });
  // the meal plan for three clients, the package for the four who joined last, from their own start dates
  const api = { send: (item, ls) => rpc(coach, 'coach_item_send', { p_item: item, p_links: ls }) };
  const byKey = k => people.find(w => w.p.key === k);
  const planFor = ['saoirse', 'grainne', 'aisling'].map(byKey).filter(Boolean);
  if (planFor.length) {
    await api.send(
      lib.plan,
      planFor.map(w => w.link),
    );
    for (const w of planFor)
      await admin
        .from('coach_item_sends')
        .update({ start_on: addDays(monday(TODAY), -14), sent_at: at(addDays(monday(TODAY), -15), 19, 30) })
        .eq('item_id', lib.plan)
        .eq('link_id', w.link);
  }
  const pkgFor = ['aisling', 'ciaran', 'niamh', 'grainne'].map(byKey).filter(Boolean);
  const pkgStart = addDays(monday(TODAY), -21);
  if (pkgFor.length) {
    await rpc(coach, 'coach_package_start', { p_item: lib.pkg, p_links: pkgFor.map(w => w.link), p_start: pkgStart });
    await admin
      .from('coach_item_sends')
      .update({ sent_at: at(addDays(pkgStart, -1), 20, 0) })
      .eq('item_id', lib.pkg);
  }
  // what clients opened and finished in the Library
  const { data: items } = await admin.from('coach_items').select('id, kind, title').eq('coach_id', coach.uid);
  for (const who of people) {
    const r = rng(who.p.key + ':lib');
    for (const it of items.filter(x => ['guide', 'list', 'link', 'recipe'].includes(x.kind))) {
      if (r() < 0.65)
        await rpc(who, 'coach_item_mark', {
          p_item: it.id,
          p_link: who.link,
          p_done: it.kind !== 'link' && r() < 0.6 ? true : null,
        }).catch(() => {});
    }
  }

  log('Package progress');
  for (const w of pkgFor) {
    const r = rng(w.p.key + ':pkg'),
      keep = w.p.key === 'aisling' ? 0.55 : w.p.key === 'ciaran' ? 0.45 : 0.92;
    const done = {};
    for (const [id, d, k] of lib.steps) {
      const day = addDays(pkgStart, d);
      if (day >= TODAY || k === 'message') continue;
      if (w.p.key === 'ciaran' && day > addDays(TODAY, -8)) continue;
      if (r() < keep) done[id] = addDays(day, r() < 0.7 ? 0 : 1);
    }
    await ev(
      w.pg,
      async ({ pkg, done }) => {
        await cgLibLoad();
        P.pkgDone = { ...(P.pkgDone || {}), [pkg]: done };
        saveProfile();
      },
      { pkg: lib.pkg, done },
    );
  }

  log('A group, its chat and its journey');
  const g = GROUP_CHAT;
  const ch = {
    id: 'c' + START.replace(/-/g, ''),
    name: 'The Wild Atlantic Way, 6 weeks',
    route: 'waw',
    start: addDays(monday(TODAY), -28),
    days: 42,
    finish: 2400,
    counts: 15,
    mode: 'own',
  };
  const { data: grp, error: ge } = await coach.db
    .from('coach_groups')
    .insert({ name: g.name, about: g.about, colour: 'ember', talk: 'all', challenge: ch })
    .select('id')
    .single();
  if (ge) throw ge;
  const inGroup = Object.keys(g.members).map(byKey).filter(Boolean);
  const asked = people.filter(w => !inGroup.includes(w) && ['ruairi', 'orla'].includes(w.p.key));
  await coach.db
    .from('coach_group_members')
    .insert(inGroup.concat(asked).map(w => ({ group_id: grp.id, link_id: w.link })));
  for (const w of inGroup)
    await rpc(w, 'coach_group_answer', {
      p_group: grp.id,
      p_join: true,
      p_name: g.members[w.p.key],
      p_private: false,
      p_muted: false,
    });
  if (byKey('ruairi'))
    await rpc(byKey('ruairi'), 'coach_group_answer', {
      p_group: grp.id,
      p_join: false,
      p_name: '',
      p_private: false,
      p_muted: false,
    });
  await admin
    .from('coach_group_members')
    .update({ asked_at: at(addDays(TODAY, -28), 9, 0) })
    .eq('group_id', grp.id);
  for (const w of inGroup)
    await admin
      .from('coach_group_members')
      .update({ joined_at: at(addDays(TODAY, -27), 12, 0) })
      .eq('group_id', grp.id)
      .eq('link_id', w.link);
  await admin
    .from('coach_groups')
    .update({ created_at: at(addDays(TODAY, -28), 8, 30) })
    .eq('id', grp.id);
  let prev = '';
  const posted = [];
  for (const [j, [ago, from, body]] of g.posts.entries()) {
    const who = from === 'coach' ? coach : byKey(from);
    if (!who) continue;
    const id = await rpc(who, 'coach_group_say', {
      p_group: grp.id,
      p_body: body,
      p_ref: null,
      p_photo: null,
      p_reply: null,
      p_pinned: from === 'coach' && j === g.pinned,
      p_at: null,
    });
    let t = at(addDays(TODAY, -ago), 8 + ((j * 7) % 13), (j * 13) % 60);
    if (t <= prev) t = new Date(new Date(prev).getTime() + 6 * 60000).toISOString();
    prev = t;
    await admin.from('coach_group_posts').update({ at: t, created_at: t }).eq('id', id);
    posted.push({ id, from, ago, t });
  }
  // reactions on the wins
  for (const pst of posted.filter(x => x.from !== 'coach' && [13, 10, 4].includes(x.ago))) {
    for (const w of inGroup)
      if (w.p.key !== pst.from && rng(w.p.key + ':' + pst.id)() < 0.7)
        await rpc(w, 'coach_group_react', { p_post: pst.id, p_kind: ['flame', 'heart', 'up'][pst.id % 3] }).catch(
          () => {},
        );
  }
  // who has read how far: members are a post or two behind, the coach one
  const readTo = n => (posted[Math.max(0, posted.length - n)] || {}).t;
  for (const w of inGroup) {
    const { error } = await admin
      .from('coach_group_seen')
      .upsert(
        { group_id: grp.id, link_id: w.link, seen_at: readTo(w.p.key === 'ciaran' ? 6 : 2) },
        { onConflict: 'group_id,link_id' },
      );
    if (error) throw error;
  }
  await admin
    .from('coach_groups')
    .update({ coach_seen_at: readTo(1) })
    .eq('id', grp.id);
  // the journey: each member's kept habits for every day since it started
  for (const w of inGroup) {
    const kept = await ev(
      w.pg,
      ({ from }) => {
        const out = [];
        for (let k = from; k < today(); k = addDays(k, 1)) out.push({ d: k, kept: grKept(k) });
        return out;
      },
      { from: ch.start },
    );
    const rows = kept
      .map(x => ({
        group_id: grp.id,
        link_id: w.link,
        cid: ch.id,
        day: x.d,
        kept: dayKept(x.kept, ch.counts),
        km: dayKm(x.kept, ch.counts),
      }))
      .filter(x => x.kept > 0);
    if (rows.length) {
      const { error } = await admin.from('coach_group_days').upsert(rows, { onConflict: 'group_id,link_id,cid,day' });
      if (error) throw error;
    }
  }

  log('Automations');
  const { error: re } = await coach.db
    .from('coach_rules')
    .insert(RULES.map((x, i) => ({ ...x, arg: {}, enabled: true, pos: i })));
  if (re) throw re;

  log('The coach’s own notes and tags');
  await ev(
    coach.pg,
    async ({ notes, ids }) => {
      await cgLoad(true);
      await cgMsgs();
      for (const [key, n] of Object.entries(notes)) {
        const id = ids[key];
        if (!id) continue;
        const rec = recOf(id);
        rec.tags = n.tags;
        // what the coach has read: everything, except the newest from two clients
        const th = (getClient(id) && threadOf(getClient(id))) || [];
        const last =
          th
            .filter(m => m.f === 'u')
            .map(m => m.ts)
            .sort((a, b) => b - a)[0] || 0;
        rec.seen = ['saoirse', 'niamh'].includes(key) ? last - 60000 : Date.now();
        rec.notes = n.notes.map(([ago, t]) => ({ d: addDays(today(), -ago), t }));
      }
      CO.tags = [...new Set(Object.values(notes).flatMap(n => n.tags))];
      saveCO();
    },
    { notes: COACH_NOTES, ids: Object.fromEntries(people.map(w => ['' + w.p.key, 'u:' + w.uid])) },
  );
  await settle(coach.pg);

  log('Each client’s app sends its copy once more');
  for (const w of people) {
    await ev(w.pg, async () => {
      await cgLoad(true);
      await cgLibLoad();
      P.seenC = Date.now(); // they have read their coach's messages
      saveProfile();
    });
    await ev(w.pg, publishNow);
    await settle(w.pg);
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
