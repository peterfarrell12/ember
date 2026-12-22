/* ================= Strava =================
   A person's recent Strava activities, shown beside their diary. They sign in on Strava's page; Ember's
   server keeps the connection (strava.js, supabase/functions/strava) and this file is the card, when a sync
   happens, the block on the day, and what happens on disconnecting. It needs a signed-in account, and works
   the same on the website and in the phone apps.

   Strava's rules for apps are the strictest of any source, and strava.js spells them out. In short: the
   activities are shown to the person and nobody else, so they never enter the diary (which is what a coach,
   a squad, the export and Ember AI are all fed from) and never change the budget, the streak or XP; and the
   copy on this device is replaced at every sync and dropped after a week.

   Kept on the profile under P.sv: on, and again (it needs connecting again). Nothing from Strava is kept on
   the profile. The activities are in this device's own storage under ember:strava:<account>. */
let svBusy = false;
const stravaAccess = { ...aiAccess, url: aiAccess.url.replace(/\/ai$/, '/strava') };
const svHere = () => Store.durable && authConfigured();
const svOn = () => svHere() && !!(P && P.sv && P.sv.on);
const svKey = () => 'ember:strava:' + Store.uid;
const SV_WHY = {
  not_set_up: 'Strava is not switched on for Ember yet.',
  not_connected: 'Strava is not connected.',
  reconnect: 'Strava needs you to connect again.',
  strava_busy: 'Strava is busy. Try again in a quarter of an hour.',
  strava_unreachable: 'Strava did not answer. Try again in a minute.',
  session_expired: 'Sign in to Ember again first.',
  unreachable: 'Could not reach Ember. Check your connection and try again.',
};
/* The copy on this device, if there is one that may still be shown. One that has reached a week old is
   removed here, whether or not the app is asked to draw it. */
function svCopy() {
  if (!svHere()) return null;
  const kept = LS.get(svKey());
  if (!kept) return null;
  const copy = stravaFresh(kept, Date.now());
  if (!copy) LS.del(svKey());
  return svOn() ? copy : null;
}
const svDrop = () => LS.keys('ember:strava:').forEach(k => LS.del(k));
/* Fetch the last thirty days again. The new copy replaces the old one whole, so an activity deleted or
   hidden on Strava goes from Ember at the next sync. */
async function svSync() {
  if (!svOn() || svBusy || DEMO) return null;
  svBusy = true;
  try {
    const r = await stravaCall(stravaAccess, 'sync'),
      copy = stravaCopy(r.workouts || [], Date.now());
    LS.set(svKey(), copy);
    return copy.list.length;
  } catch (e) {
    if (e && (e.code === 'reconnect' || e.code === 'not_connected')) {
      // access was withdrawn on Strava's side: what Ember holds goes with it
      svDrop();
      P.sv = { on: false, again: 1 };
      saveProfile();
    }
    throw e;
  } finally {
    svBusy = false;
  }
}
/* On opening the app: finish a connection that has just come back from Strava, or sync if the last one was
   more than three hours ago or on another day. */
async function svAuto() {
  if (!svHere() || !S.ready || !P.onboarded || document.hidden) return;
  const back = LS.get('ember:stravaback');
  if (back) {
    LS.del('ember:stravaback');
    return svBack(back);
  }
  // disconnected, perhaps on another device: nothing from Strava stays on this one
  if (!svOn()) return void (LS.get(svKey()) && (svDrop(), sheets.length || render()));
  const copy = svCopy(),
    last = copy ? copy.at : 0;
  if (Date.now() - last < 3 * 3600e3 && dkey(new Date(last)) === today()) return;
  try {
    await svSync();
    if (!sheets.length) render();
  } catch (e) {
    if (!svOn() && !sheets.length) render();
  }
}
/* back from Strava's sign-in page */
async function svBack(result) {
  if (result !== 'ok')
    return toast(result === 'declined' ? 'Strava was not connected.' : 'Strava did not connect. Try again.');
  P.sv = { on: true };
  saveProfile();
  toast('Strava connected.', 'good');
  try {
    await svSync();
  } catch (e) {}
  render();
  if ($('#svCard')) svRedraw();
}
// the website: Strava sends the browser back to this page with #strava=ok
(() => {
  const r = stravaResult(location.hash);
  if (!r) return;
  LS.set('ember:stravaback', r);
  history.replaceState(null, '', location.pathname + location.search + '#today');
})();
document.addEventListener('visibilitychange', svAuto);
setInterval(svAuto, 60000);
setTimeout(svAuto, 4500);

/* The block on a day: that day's activities, each a link to its page on Strava. */
function svSection(d) {
  const rows = stravaForDay(svCopy(), d.date, d.x);
  if (!rows.length) return '';
  return `<section class="card" id="svDay"><div class="meal-h"><h2>From Strava</h2><span class="k">Only you see this</span></div>${rows
    .map(
      w =>
        `<a class="entry" href="${esc(stravaLink(w.id))}" target="_blank" rel="noopener"><span class="n">${esc(w.t || w.n)}</span><span class="k">${w.min} min</span><span class="s"><span class="ell">${esc([w.t ? w.n : '', w.km ? w.km + ' km' : ''].filter(Boolean).join(' · '))}</span><span class="sv-view">View on Strava</span></span></a>`,
    )
    .join(
      '',
    )}<p class="tiny muted" style="margin-top:10px">Shown beside your diary, not in it: Strava does not let Ember count these towards your budget or pass them on. To count one, add it with Exercise.</p></section>`;
}

function svCard() {
  if (!svHere()) return '';
  const k = P.sv || {};
  if (!svOn())
    return `<div class="card stack"><h2>Strava</h2>
      <p class="small muted">${k.again ? 'Strava needs you to connect again. ' : ''}See your runs, rides and other Strava activities on the days they happened, beside your food diary. Runs from an app that posts to Strava, such as Runna, show too.</p>
      <button class="btn" data-act="svConnect" id="svGo">Connect with Strava</button>
      <p class="tiny muted">You sign in on Strava's own page; Ember never sees your Strava password. Strava's rules for apps mean your activities are for your eyes only: they stay out of your diary and your calorie budget, are never sent to Ember AI, and are never shown to a coach or a squad. Ember keeps them on this device for a week at most.</p><div id="svOut"></div></div>`;
  const copy = svCopy(),
    n = copy ? copy.list.length : 0,
    when = copy ? niceDate(dkey(new Date(copy.at))).toLowerCase() + ' at ' + hm(copy.at) : '';
  return `<div class="card stack"><div class="between"><h2>Strava</h2>${when ? `<span class="pill good">Synced ${when}</span>` : ''}</div>
    <p class="small muted">${copy ? `${n} activit${n === 1 ? 'y' : 'ies'} from the last 30 days, shown on the day${n === 1 ? '' : 's'} they happened.` : 'Connected.'} Ember syncs when you open the app.</p>
    <div class="two"><button class="btn sm" data-act="svSyncNow" id="svGo">${ic('pulse')} Sync now</button><button class="btn sm ghost" data-act="svOff">Disconnect</button></div>
    <p class="tiny muted">For your eyes only: not in your diary or budget, not sent to Ember AI, not shown to a coach. Disconnecting removes them from Ember at once.</p><div id="svOut"></div></div>`;
}
const svRedraw = () => {
  const c = $('#svCard');
  if (c) c.innerHTML = svCard();
};
const svSay = text => {
  const o = $('#svOut');
  if (o) o.innerHTML = text ? `<div class="banner">${ic('label')}<span>${esc(text)}</span></div>` : '';
};
A.svConnect = async () => {
  const go = $('#svGo');
  if (go) go.disabled = true;
  try {
    const r = await stravaCall(stravaAccess, 'start', {
      back: isNative() ? 'app' : location.origin + location.pathname,
    });
    // the phone app hands over to the phone's browser and comes back by its own link; the website goes there itself
    if (isNative()) {
      window.open(r.url, '_blank');
      if (go) go.disabled = false;
      svSay('Finish signing in on the Strava page. Ember carries on when you come back.');
    } else location.href = r.url;
  } catch (e) {
    if (go) go.disabled = false;
    svSay(SV_WHY[e && e.code] || SV_WHY.unreachable);
  }
};
A.svSyncNow = async () => {
  const go = $('#svGo');
  if (go) go.disabled = true;
  svSay('');
  try {
    await svSync();
    render();
    svRedraw();
    toast('Strava synced.', 'good');
  } catch (e) {
    render();
    svRedraw();
    svSay(SV_WHY[e && e.code] || SV_WHY.strava_unreachable);
  }
};
A.svOff = async () => {
  const go = $('#svGo');
  if (go) go.disabled = true;
  try {
    await stravaCall(stravaAccess, 'disconnect');
  } catch (e) {
    svRedraw();
    return svSay('That did not go through, so Strava is still connected. Try again.');
  }
  svDrop();
  P.sv = { on: false };
  saveProfile();
  svRedraw();
  render();
  toast('Strava disconnected.');
};

/* ---------- Garmin ----------
   There is no direct connection: Ember has no agreement with Garmin for one. What Garmin records reaches
   Ember through Apple Health on an iPhone or Health Connect on an Android phone, or as a file from Garmin
   Connect anywhere. Both of those put
   the workouts in the diary like any other, with none of Strava's limits. */
function garminCard() {
  if (!svHere()) return '';
  return `<div class="card stack"><h2>Garmin</h2>
    <p class="small muted">Ember does not connect to Garmin directly yet. Two ways bring your Garmin in today:</p>
    ${
      hkAndroid()
        ? `<p class="small"><b>On this phone.</b> In the Garmin Connect app, switch on Health Connect under Connected Apps, then connect Health Connect above. What Garmin shares with Health Connect comes in with everything else, every time you open Ember.</p>`
        : `<p class="small"><b>On an iPhone.</b> In the Garmin Connect app, switch on Apple Health under Connected Apps${hkHere() ? ', then connect Apple Health above' : ', then connect Apple Health in the Ember iPhone app'}. What Garmin shares with Apple Health comes in with everything else, every time you open Ember.</p>`
    }
    <p class="small"><b>Anywhere.</b> On connect.garmin.com open Activities, choose Export CSV, and bring the file in with CSV file below. Sessions already in your diary are skipped.</p></div>`;
}
