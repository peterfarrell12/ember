/* ================= WHOOP =================
   Recovery, strain, sleep and workouts straight from WHOOP. The person signs in on WHOOP's page; Ember's
   server keeps the connection (whoop.js, supabase/functions/whoop) and this file is the card, when a sync
   happens, and what happens on disconnecting. It needs a signed-in account, and works the same on the
   website and in the phone apps.

   Three rules come from WHOOP's terms for developers:
   - WHOOP figures are not passed to anyone else. A day WHOOP filled in is marked (ws on its line) and the
     parts WHOOP supplied are left out of what Ember AI is sent.
   - A coach sees them only if the person shares recovery or training with that coach, as with any figure.
   - Disconnecting removes the recovery and strain figures WHOOP supplied from the diary.

   Kept on the profile under P.wh: on, at (last sync), nd and nx (what it brought in). */
let whBusy = false;
const whoopAccess = { ...aiAccess, url: aiAccess.url.replace(/\/ai$/, '/whoop') };
const whHere = () => Store.durable && authConfigured();
const whOn = () => whHere() && !!(P && P.wh && P.wh.on);
const WH_WHY = {
  not_set_up: 'WHOOP is not switched on for Ember yet.',
  not_connected: 'WHOOP is not connected.',
  reconnect: 'WHOOP needs you to connect again.',
  whoop_busy: 'WHOOP is busy. Try again in a minute.',
  whoop_unreachable: 'WHOOP did not answer. Try again in a minute.',
  session_expired: 'Sign in to Ember again first.',
  unreachable: 'Could not reach Ember. Check your connection and try again.',
};
/* Bring in the last fortnight from WHOOP. */
async function whSync() {
  if (!whOn() || whBusy || DEMO) return null;
  whBusy = true;
  try {
    const r = await whoopCall(whoopAccess, 'sync'),
      end = today(),
      days = (r.days || []).filter(d => d && d.date <= end),
      nd = applyDeviceDays(days, end);
    for (const d of days) if (P.hist[d.date]) P.hist[d.date].ws = 1; // WHOOP supplied part of this day
    const nx = await addWorkouts(
      (r.workouts || []).map(w => ({
        d: w.date,
        n: w.name,
        min: w.minutes,
        k: w.kcal,
        km: w.km,
        at: w.start,
        hr: w.avgHr,
        hx: w.maxHr,
        sn: w.strain,
        up: w.climbM,
        z: w.zones,
        sid: w.id,
      })),
      'wh',
    );
    Object.assign(P.wh, { at: new Date().toISOString(), nd, nx });
    checkMilestones();
    checkAch();
    saveProfile();
    lastPub = 0;
    publishStatus();
    return { nd, nx };
  } catch (e) {
    if (e && (e.code === 'reconnect' || e.code === 'not_connected')) {
      P.wh = { ...P.wh, on: false, again: 1 };
      saveProfile();
    }
    throw e;
  } finally {
    whBusy = false;
  }
}
/* On opening the app: finish a connection that has just come back from WHOOP, or sync if the last one was
   more than three hours ago or on another day. */
async function whAuto() {
  if (!whHere() || !S.ready || !P.onboarded || document.hidden) return;
  const back = LS.get('ember:whoop');
  if (back) {
    LS.del('ember:whoop');
    return whBack(back);
  }
  if (!whOn()) return;
  const last = P.wh.at ? Date.parse(P.wh.at) : 0;
  if (Date.now() - last < 3 * 3600e3 && dkey(new Date(last)) === today()) return;
  try {
    const r = await whSync();
    if (r && (r.nd || r.nx) && !sheets.length) render();
    flushCele();
  } catch (e) {}
}
/* back from WHOOP's sign-in page */
async function whBack(result) {
  if (result !== 'ok')
    return toast(result === 'declined' ? 'WHOOP was not connected.' : 'WHOOP did not connect. Try again.');
  P.wh = { on: true };
  saveProfile();
  toast('WHOOP connected.', 'good');
  try {
    await whSync();
  } catch (e) {}
  render();
  flushCele();
  if ($('#whCard')) whRedraw();
}
// the website: WHOOP sends the browser back to this page with #whoop=ok
(() => {
  const r = whoopResult(location.hash);
  if (!r) return;
  LS.set('ember:whoop', r);
  history.replaceState(null, '', location.pathname + location.search + '#today');
})();
document.addEventListener('visibilitychange', whAuto);
setInterval(whAuto, 60000);
setTimeout(whAuto, 4000);

function whCard() {
  if (!whHere()) return '';
  const k = P.wh || {};
  if (!whOn())
    return `<div class="card stack"><h2>WHOOP</h2>
      <p class="small muted">${k.again ? 'WHOOP needs you to connect again. ' : ''}Recovery, strain, sleep and workouts straight from your WHOOP.</p>
      <button class="btn" data-act="whConnect" id="whGo">Connect WHOOP</button>
      <p class="tiny muted">You sign in on WHOOP's own page; Ember never sees your WHOOP password. Your WHOOP figures are kept with your diary, are not sent to Ember AI, and a coach sees them only through the areas you share.</p><div id="whOut"></div></div>`;
  const when = k.at ? niceDate(k.at.slice(0, 10)).toLowerCase() + ' at ' + hm(Date.parse(k.at)) : '';
  return `<div class="card stack"><div class="between"><h2>WHOOP</h2>${when ? `<span class="pill good">Synced ${when}</span>` : ''}</div>
    <p class="small muted">${k.at ? `Last time: ${k.nx} workout${k.nx === 1 ? '' : 's'}, and recovery, strain or sleep for ${k.nd} day${k.nd === 1 ? '' : 's'}.` : 'Connected.'} Ember syncs when you open the app.</p>
    <div class="two"><button class="btn sm" data-act="whSyncNow" id="whGo">${ic('pulse')} Sync now</button><button class="btn sm ghost" data-act="whOff">Disconnect</button></div>
    <p class="tiny muted">Disconnecting removes the recovery and strain figures WHOOP supplied. Workouts already in your diary stay.</p><div id="whOut"></div></div>`;
}
const whRedraw = () => {
  const c = $('#whCard');
  if (c) c.innerHTML = whCard();
};
const whSay = text => {
  const o = $('#whOut');
  if (o) o.innerHTML = text ? `<div class="banner">${ic('label')}<span>${esc(text)}</span></div>` : '';
};
A.whConnect = async () => {
  const go = $('#whGo');
  if (go) go.disabled = true;
  try {
    const r = await whoopCall(whoopAccess, 'start', { back: isNative() ? 'app' : location.origin + location.pathname });
    // the phone app hands over to the phone's browser and comes back by its own link; the website goes there itself
    if (isNative()) {
      window.open(r.url, '_blank');
      if (go) go.disabled = false;
      whSay('Finish signing in on the WHOOP page. Ember carries on when you come back.');
    } else location.href = r.url;
  } catch (e) {
    if (go) go.disabled = false;
    whSay(WH_WHY[e && e.code] || WH_WHY.unreachable);
  }
};
A.whSyncNow = async () => {
  const go = $('#whGo');
  if (go) go.disabled = true;
  whSay('');
  try {
    await whSync();
    render();
    flushCele();
    whRedraw();
    toast('WHOOP synced.', 'good');
  } catch (e) {
    whRedraw();
    whSay(WH_WHY[e && e.code] || WH_WHY.whoop_unreachable);
  }
};
/* WHOOP's own figures leave the diary with the connection. Recovery and strain only ever come from WHOOP;
   the day's mark goes too, so Ember AI is given the rest of the day again. */
function whForget() {
  for (const h of Object.values(P.hist)) {
    if (!h || !h.ws) continue;
    for (const f of ['rd', 'sn', 'ws', 'da', 'dx', 'ox', 'tc', 'sq', 'sp', 'se', 'rr', 'ss']) delete h[f];
  }
}
A.whOff = async () => {
  const go = $('#whGo');
  if (go) go.disabled = true;
  try {
    await whoopCall(whoopAccess, 'disconnect');
  } catch (e) {
    whRedraw();
    return whSay('That did not go through, so WHOOP is still connected. Try again.');
  }
  whForget();
  P.wh = { on: false };
  saveProfile();
  lastPub = 0;
  publishStatus();
  whRedraw();
  render();
  toast('WHOOP disconnected.');
};
