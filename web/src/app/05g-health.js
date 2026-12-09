/* ================= Apple Health and Health Connect (the phone apps only) =================
   Reads steps, active energy, sleep, weight, heart rate and workouts from the phone's health store into the
   diary, and, if the person switches it on, saves what they log back to it: Apple Health on the iPhone,
   Health Connect on an Android phone. health.js talks to the phone; this file is the screens, when a sync
   happens, and the rules about saving. Every word that names the store comes from hkName(), and every way to
   change a permission from hkWhere(), so the two phones never need a sentence each.

   What is kept on the profile, under P.hk:
     on      reading is switched on
     write   saving is switched on, and `since` is the day it was: nothing from before that day is saved
     at      when the last sync finished; nx, nw, nd what it brought in
     w       the days already saved to the store (a day is saved once: a saved figure cannot be taken back)
     wr      the days whose weigh-in came FROM the store, so it is never saved back to it
   A day read from Health Connect with heart-rate variability is marked `hm: 'r'`: its figure is RMSSD, where
   Apple Health's is SDNN, and a coach's chart says which. Workouts from Health Connect are source 'hc'. */
let HKAPI = null,
  hkBusy = false;
/* an Android phone (the browser test sets `android` on its stand-in to be one) */
const hkAndroid = () =>
  (isNative() && nativePlatform() === 'android') || !!(window.EMBER_HEALTH_STUB && window.EMBER_HEALTH_STUB.android);
const hkHere = () =>
  (isNative() && (nativePlatform() === 'ios' || nativePlatform() === 'android')) || !!window.EMBER_HEALTH_STUB;
/* the store's own name, as the phone calls it */
const hkName = () => (hkAndroid() ? 'Health Connect' : 'Apple Health');
/* where on this phone the person changes what Ember may read or save */
const hkWhere = () =>
  hkAndroid() ? 'Health Connect, App permissions, Ember' : 'the Health app, your picture, Apps, Ember';
const hkApi = () => HKAPI || (HKAPI = appleHealth());
const hkOn = () => hkHere() && !!(P && P.hk && P.hk.on);

/* Bring in the last fortnight. Returns what was added, or null if a sync is already running. */
async function hkSync() {
  if (!hkOn() || hkBusy || DEMO) return null;
  hkBusy = true;
  try {
    // a phone connected before Ember read heart rate during workouts is asked about that once, by its own sheet
    if ((P.hk.rv || 1) < HEALTH_READ_V) {
      try {
        await hkApi().connect(!!P.hk.write);
      } catch (e) {
        /* carries on with what it may already read */
      }
      P.hk.rv = HEALTH_READ_V;
    }
    const end = today(),
      start = addDays(end, -13),
      r = await hkApi().read(start, end),
      nd = applyDeviceDays(r.days, end),
      had = new Set(P.wts.map(w => w.d)),
      weighed = r.days.filter(d => d.weightKg > 0),
      nw = addWeights(weighed.map(d => ({ d: d.date, kg: d.weightKg })));
    hkMeasure(r.days);
    // a weigh-in that came from the store must never be saved back to it
    P.hk.wr = [...new Set((P.hk.wr || []).concat(weighed.filter(d => !had.has(d.date)).map(d => d.date)))].slice(-120);
    const nx = await addWorkouts(
      r.workouts.map(w => ({
        d: w.date,
        n: w.name,
        min: w.minutes,
        k: w.kcal,
        km: w.km,
        at: w.start,
        hr: w.avgHr,
        hx: w.maxHr,
        via: w.by,
        sid: w.id,
      })),
      hkAndroid() ? 'hc' : 'ah',
    );
    Object.assign(P.hk, { at: new Date().toISOString(), nx, nw, nd, missing: r.missing });
    checkMilestones();
    checkAch();
    saveProfile();
    lastPub = 0;
    publishStatus();
    return { nd, nw, nx, missing: r.missing };
  } finally {
    hkBusy = false;
  }
}
/* How each day's heart-rate variability was measured: RMSSD from Health Connect is marked on the day, and a
   figure from Apple Health (SDNN) clears the mark. Returns how many days were marked. */
function hkMeasure(days) {
  let n = 0;
  for (const d of days || []) {
    const h = d && d.hrvMs > 0 ? P.hist[d.date] : null;
    if (!h) continue;
    if (d.hrvRmssd) {
      h.hm = 'r';
      n++;
    } else delete h.hm;
  }
  return n;
}
/* Save finished days to the store: each of the last seven days before today, once. The day's calories
   and water, and its weigh-in unless that came from the store in the first place. */
async function hkSaveDays() {
  if (!hkOn() || !P.hk.write || DEMO) return 0;
  const done = (P.hk.w = P.hk.w || {}),
    fromHealth = new Set(P.hk.wr || []),
    since = P.hk.since || today();
  let saved = 0;
  for (let i = 7; i >= 1; i--) {
    const d = addDays(today(), -i);
    if (d < since || done[d]) continue;
    const h = P.hist[d],
      // food another app saved there is already in the store: only what was logged in Ember is passed on
      other = P.hf && h && h.n > 0 ? foodKcalFrom(((await hfDayOf(d)) || {}).e) : 0,
      kcal = h && h.n > 0 && !h.im ? Math.max(0, h.k - other) : 0, // a diary brought in from another app is not Ember's to pass on
      waterMl = (h && h.w) || 0,
      wt = fromHealth.has(d) ? null : P.wts.find(w => w.d === d);
    if (!kcal && !waterMl && !wt) continue;
    try {
      await hkApi().saveDay(d, { kcal, waterMl });
      if (wt) await hkApi().saveWeight(wt.kg, pdate(d).getTime() + 8 * 3600e3);
      done[d] = 1;
      saved++;
    } catch (e) {
      break; // not allowed, or the phone is busy: try again next time
    }
  }
  const old = addDays(today(), -40);
  for (const k of Object.keys(done)) if (k < old) delete done[k];
  if (saved) saveProfile();
  return saved;
}
/* On opening the app and on coming back to it: sync if the last one was more than three hours ago or on
   another day, then save any finished days. Quiet: the screen just fills in. */
async function hkAuto() {
  if (!hkOn() || !S.ready || !P.onboarded || document.hidden) return;
  const last = P.hk.at ? Date.parse(P.hk.at) : 0;
  if (Date.now() - last < 3 * 3600e3 && dkey(new Date(last)) === today()) return;
  try {
    const r = await hkSync();
    await hkSaveDays();
    if (r && (r.nd || r.nw || r.nx) && !sheets.length) render();
    flushCele();
  } catch (e) {}
}
document.addEventListener('visibilitychange', hkAuto);
setInterval(hkAuto, 60000);
setTimeout(hkAuto, 5000);

/* ---------- the card under You, Connections and imports ---------- */
const hkWriteNote = () =>
  `A day’s calories, water and weigh-in are saved once, the morning after, and cannot be changed in ${hkName()} afterwards. Protein, carbohydrate and fat are not saved.`;
/* the devices that reach Ember this way, as the person would know them */
const hkDevices = () =>
  hkAndroid()
    ? 'A Garmin, WHOOP, Samsung, Pixel Watch, Oura or Fitbit that writes to Health Connect comes in the same way.'
    : 'A Garmin, WHOOP, Oura or Apple Watch that writes to Apple Health comes in the same way.';
function hkCard() {
  const k = P.hk || {},
    tick = (act, on, text) =>
      `<button class="chk" id="hkW" data-act="${act}" aria-pressed="${on ? 'true' : 'false'}"><span class="tb"></span><span>${text}</span></button>`;
  if (!hkOn())
    return `<div class="card stack"><h2>${hkName()}</h2>
      <p class="small muted">Fill in your day from ${hkName()}: steps, workouts, weigh-ins, sleep and heart rate. ${hkDevices()}</p>
      ${tick('hkTick', false, `Also save what I log in Ember to ${hkName()}: calories, water and weigh-ins`)}
      <button class="btn" data-act="hkConnect" id="hkGo">Connect ${hkName()}</button>
      <p class="tiny muted">Your phone asks what Ember may read. What comes in is kept with your diary. A coach sees it only through the areas you have switched on for them.</p><div id="hkOut"></div></div>`;
  const when = k.at ? niceDate(k.at.slice(0, 10)).toLowerCase() + ' at ' + hm(Date.parse(k.at)) : '';
  return `<div class="card stack"><div class="between"><h2>${hkName()}</h2>${when ? `<span class="pill good">Synced ${when}</span>` : ''}</div>
    <p class="small muted">${k.at ? `Last time: ${k.nx} workout${k.nx === 1 ? '' : 's'}, ${k.nw} weigh-in${k.nw === 1 ? '' : 's'}, and steps, energy or sleep for ${k.nd} day${k.nd === 1 ? '' : 's'}.` : 'Connected.'} Ember syncs when you open the app.</p>
    <div class="two"><button class="btn sm" data-act="hkSyncNow" id="hkGo">${ic('pulse')} Sync now</button><button class="btn sm ghost" data-act="hkOff">Stop syncing</button></div>
    ${tick('hkWrite', k.write, `Save what I log to ${hkName()}`)}
    <p class="tiny muted">${hkWriteNote()}</p>
    <p class="tiny muted">To change what Ember may read or save: ${hkWhere()}.${hkAndroid() ? ` <button class="link" data-act="hkSettings">Open Health Connect</button>` : ''}</p><div id="hkOut"></div></div>`;
}
const hkRedraw = () => {
  const c = $('#hkCard');
  if (c) c.innerHTML = hkCard();
};
const hkSay = (text, more = '') => {
  const o = $('#hkOut');
  if (o) o.innerHTML = text ? `<div class="banner">${ic('label')}<span>${esc(text)}${more}</span></div>` : '';
};
/* Health Connect's own settings: what Ember may read, or, where it is missing, the Play Store to install it */
A.hkSettings = async () => {
  try {
    await hkApi().openSettings();
  } catch (e) {
    toast('Open Settings on your phone, then Health Connect.');
  }
};
const HK_INSTALL = 'Health Connect needs installing or updating first. It is free from Google, in the Play Store.',
  HK_INSTALL_GO = ` <button class="link" data-act="hkSettings">Get Health Connect</button>`;
A.hkTick = (d, el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
/* Ask the phone, then switch reading on (and saving, if asked for and allowed). False if this device has no
   health store, 'install' if Health Connect must be installed or updated first; throws if the phone will not
   have it. Used by the card and by the first run. */
async function hkTurnOn(write) {
  const st = await hkApi().status();
  if (st === 'install') return 'install';
  if (st !== 'ok') return false;
  const r = await hkApi().connect(write);
  P.hk = {
    ...(P.hk || {}),
    on: true,
    rv: HEALTH_READ_V,
    write: write && r.canWrite.length > 0,
    since: today(),
    w: (P.hk && P.hk.w) || {},
    wr: (P.hk && P.hk.wr) || [],
  };
  P.hkNo = 1;
  saveProfile();
  return true;
}
const hkNotHere = () => `${hkName()} is not available on this device.`,
  hkRefused = () => `${hkName()} did not connect. Try again, and allow Ember when your phone asks.`;
A.hkConnect = async () => {
  const write = !!$('#hkW') && $('#hkW').getAttribute('aria-pressed') === 'true',
    go = $('#hkGo');
  if (go) go.disabled = true;
  try {
    const on = await hkTurnOn(write);
    if (on !== true) {
      if (go) go.disabled = false;
      return on === 'install' ? hkSay(HK_INSTALL, HK_INSTALL_GO) : hkSay(hkNotHere());
    }
    hkRedraw();
    await A.hkSyncNow();
  } catch (e) {
    if (go) go.disabled = false;
    hkSay(hkRefused());
  }
};
A.hkSyncNow = async () => {
  const go = $('#hkGo');
  if (go) go.disabled = true;
  hkSay('');
  try {
    const r = await hkSync();
    await hkSaveDays();
    render();
    flushCele();
    hkRedraw();
    if (r && !r.nd && !r.nw && !r.nx)
      hkSay(`${hkName()} sent nothing new. If you expected more, check what Ember may read: ${hkWhere()}.`);
    else if (r) toast(`${hkName()} synced.`, 'good');
  } catch (e) {
    if (go) go.disabled = false;
    hkSay('The sync did not finish. Try again in a moment.');
  }
};
A.hkWrite = async (d, el) => {
  const on = el.getAttribute('aria-pressed') !== 'true';
  try {
    if (on) {
      const r = await hkApi().connect(true); // the phone asks about saving, which was not asked for before
      if (!r.canWrite.length)
        return hkSay(`Your phone did not allow Ember to save to ${hkName()}. Change it in ${hkWhere()}.`);
      Object.assign(P.hk, { write: true, since: today() });
    } else P.hk.write = false;
    saveProfile();
    hkRedraw();
    toast(
      on
        ? `From tomorrow, each finished day is saved to ${hkName()}.`
        : `Ember no longer saves to ${hkName()}. What is already there stays.`,
    );
  } catch (e) {
    hkSay('That did not change. Try again.');
  }
};
A.hkOff = () => {
  P.hk = { ...P.hk, on: false, write: false };
  saveProfile();
  hkRedraw();
  render();
  toast('Stopped. What was already brought in stays in your diary.');
};
/* ---------- once, on Today: someone on a phone is told its health store can fill in their day ---------- */
function hkNudge() {
  if (!hkHere() || (P.hk && P.hk.on) || P.hkNo || DEMO || !P.onboarded) return '';
  return `<section class="card stack"><div><h2>Fill in your day from ${hkName()}</h2><p class="small muted" style="margin-top:4px">Steps, workouts, weigh-ins and sleep from your phone, watch or ring, without typing.</p></div><div class="two"><button class="btn sm" data-act="openConnections">Set it up</button><button class="btn sm ghost" data-act="hkLater">Not now</button></div></section>`;
}
A.hkLater = () => {
  P.hkNo = 1;
  saveProfile();
  render();
};
