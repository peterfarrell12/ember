/* ================= Apps and devices =================
   One page for every connection (Cillian's brief, December 2026; with an account it is a page under More,
   and the device-only tests keep the older "Connections and import" sheet). devices.js holds the lists and
   the rules; this file is the page, and food a person logs in another app.

   The page has three groups. Watches and health apps: the phone's health store, WHOOP and Strava are
   connections of Ember's own and keep the cards they always had (hkCard, whCard, svCard), opened in place
   under their row; every other watch says what it needs in its own app before the health store brings it
   in. Food trackers: one switch, "Food from another app", and what each tracker needs. Files: the imports.

   Food from another app (P.hf): on a phone, once switched on, the rows another app saved to the health
   store over the last seven days are laid into the diary at each sync (hfSync), marked SRC.HF, with that
   app's figures exactly as saved. A row the person removes stays removed (`hfx` on the day, written by
   dropEntries). What is kept on the profile, under P.hf:
     on   reading is switched on
     at   when the last sync finished; n how many rows the diary holds from it; by which apps they came from
   Nothing new is sent anywhere: the rows are diary entries, so a coach sees them only where Food is shared. */
const DV = { open: '', seen: false };
const dvPlat = () => (hkHere() ? (hkAndroid() ? 'android' : 'ios') : 'web');
const hfOn = () => foodHealthHere() && !!(P && P.hf && P.hf.on);
/* a day as the diary holds it, without loading it into the open days */
const hfDayOf = async k => {
  if (S.days[k]) return S.days[k];
  try {
    return await Store.get('days', k);
  } catch (e) {
    return null;
  }
};
let hfBusy = false;
const HF_DAYS = 7;

/* Bring in what another app saved over the last week. Returns what the diary now holds from it, or null if
   a sync is already running. */
async function hfSync() {
  if (!hfOn() || hfBusy || DEMO) return null;
  hfBusy = true;
  try {
    const end = today(),
      start = addDays(end, 1 - HF_DAYS),
      samples = await foodHealthRead(pdate(start).toISOString(), new Date().toISOString()),
      items = foodItems(samples, { from: start, to: end }),
      apps = new Set();
    let rows = 0,
      days = 0;
    for (let i = 0; i < HF_DAYS; i++) {
      const k = addDays(start, i),
        mine = items.filter(x => x.date === k);
      // a day with nothing from the other app and nothing logged has nothing to bring in or take out
      if (!mine.length && !(P.hist[k] && P.hist[k].n > 0)) continue;
      const stored = await hfDayOf(k),
        d = S.days[k] || { ...newDay(k), ...(stored || {}) },
        r = foodMerge(d.e, mine, d.hfx, newId);
      for (const e of r.entries)
        if (e.src === 'HF') {
          rows++;
          apps.add(e.b);
        }
      if (!r.changed) continue;
      d.e = r.entries;
      S.days[k] = d;
      setHist(d);
      Store.put('days', k, d);
      days++;
    }
    P.hf = { ...P.hf, on: true, at: new Date().toISOString(), n: rows, by: [...apps].slice(0, 4) };
    saveProfile();
    if (days) {
      lastPub = 0;
      publishStatus();
    }
    return { rows, days };
  } finally {
    hfBusy = false;
  }
}
/* On opening the app and on coming back to it, as the health store itself is synced: quiet. */
async function hfAuto() {
  if (!hfOn() || !S.ready || !P.onboarded || document.hidden) return;
  const last = P.hf.at ? Date.parse(P.hf.at) : 0;
  if (Date.now() - last < 3 * 3600e3 && dkey(new Date(last)) === today()) return;
  try {
    const r = await hfSync();
    if (r && r.days && !sheets.length) render();
  } catch (e) {}
}
document.addEventListener('visibilitychange', hfAuto);
setInterval(hfAuto, 60000);
setTimeout(hfAuto, 6000);

/* ---------- the card: Food from another app ---------- */
const hfKindsNote = () =>
  foodHealthKinds() === 'kp' ? ' Health Connect gives Ember calories and protein, not carbohydrate or fat.' : '';
function hfCard() {
  const k = P.hf || {};
  if (!foodHealthHere())
    return `<div class="card stack"><h2>Food from another app</h2>
      <p class="small muted">If you log your food in MyFitnessPal, Cronometer or MacroFactor, the Ember app on your phone can show it in your diary, with that app’s figures unchanged. Switch it on there, under More, Apps and devices.</p>
      <button class="link" data-act="importDiary" style="align-self:flex-start">Bring your diary in as a file instead</button></div>`;
  if (!hfOn())
    return `<div class="card stack"><h2>Food from another app</h2>
      <p class="small muted">If you log your food in MyFitnessPal, Cronometer or MacroFactor, Ember can show it in your diary: each meal or food as that app saved it to ${hkName()}, with its figures unchanged.${hfKindsNote()}</p>
      <button class="btn" data-act="hfConnect" id="hfGo">Read food from ${hkName()}</button>
      <p class="tiny muted">Your phone asks what Ember may read. It comes into your diary marked Other app, and a coach sees it only if you share Food with them. What you log in Ember itself is never read back.</p><div id="hfOut"></div></div>`;
  const when = k.at ? niceDate(k.at.slice(0, 10)).toLowerCase() + ' at ' + hm(Date.parse(k.at)) : '',
    by = (k.by || []).map(esc).join(', ');
  return `<div class="card stack"><div class="between"><h2>Food from another app</h2>${when ? `<span class="pill good">Synced ${when}</span>` : ''}</div>
    <p class="small muted">${k.at ? (k.n ? `Your diary holds ${k.n} row${k.n === 1 ? '' : 's'} from ${by || 'another app'} for the last ${HF_DAYS} days.` : `Nothing has come in yet. The other app has to be told to share with ${hkName()}: see its row below.`) : 'On.'} Ember syncs when you open the app.${hfKindsNote()}</p>
    <div class="two"><button class="btn sm" data-act="hfSyncNow" id="hfGo">${ic('pulse')} Sync now</button><button class="btn sm ghost" data-act="hfOff">Stop reading</button></div>
    <p class="tiny muted">The figures are the other app’s, shown as it saved them. To change what Ember may read: ${hkWhere()}.</p><div id="hfOut"></div></div>`;
}
const hfRedraw = () => {
  const c = $('#hfCard');
  if (c) c.innerHTML = hfCard();
};
const hfSay = text => {
  const o = $('#hfOut');
  if (o) o.innerHTML = text ? `<div class="banner">${ic('label')}<span>${esc(text)}</span></div>` : '';
};
A.hfConnect = async () => {
  const go = $('#hfGo');
  if (go) go.disabled = true;
  if (DEMO) return toast('Leave the preview first: this would change your own diary.');
  const asked = await foodHealthAsk();
  if (!asked) {
    if (go) go.disabled = false;
    return hfSay(`${hkName()} did not answer. Try again, and allow Ember when your phone asks.`);
  }
  P.hf = { ...(P.hf || {}), on: true };
  saveProfile();
  hfRedraw();
  await A.hfSyncNow();
};
A.hfSyncNow = async () => {
  const go = $('#hfGo');
  if (go) go.disabled = true;
  hfSay('');
  try {
    const r = await hfSync();
    render();
    hfRedraw();
    if (r && !r.rows)
      hfSay(
        `${hkName()} holds no food from another app for the last ${HF_DAYS} days. If you expected some, check that the other app shares with ${hkName()}, and what Ember may read: ${hkWhere()}.`,
      );
    else if (r)
      toast(`${r.rows} row${r.rows === 1 ? '' : 's'} from your other app${r.days ? ', up to date' : ''}.`, 'good');
  } catch (e) {
    if (go) go.disabled = false;
    hfSay('The sync did not finish. Try again in a moment.');
  }
};
A.hfOff = () => {
  P.hf = { ...P.hf, on: false };
  saveProfile();
  hfRedraw();
  toast('Stopped. What was already brought in stays in your diary until you remove it.');
};

/* ---------- the page ---------- */
const dvStore = () =>
  dvPlat() === 'web' ? 'Apple Health on an iPhone, or Health Connect on an Android phone' : hkName();
/* what one watch or food app needs, as steps: in its own app first, then the health store in Ember */
function dvNeedsHtml(id, food) {
  const plat = dvPlat(),
    last = food
      ? foodHealthHere()
        ? hfOn()
          ? 'Food from another app is on: nothing more to do in Ember.'
          : 'Then switch on Food from another app, above.'
        : 'Then switch on Food from another app in the Ember app on that phone.'
      : plat === 'web'
        ? 'Then connect it in the Ember app on that phone, under More, Apps and devices.'
        : hkOn()
          ? `${hkName()} is connected: nothing more to do in Ember.`
          : `Then connect ${hkName()} in Ember. <button class="link" data-act="dvOpen" data-id="hk" data-keep="1">Connect ${hkName()}</button>`,
    one = (n, lead) =>
      n.no
        ? `<p class="small">${lead}${esc(n.no)}</p>`
        : `<ol class="dv-steps">${n.steps.map(s => `<li>${lead}${esc(s)}</li>`).join('')}<li>${last}</li></ol>${n.note ? `<p class="tiny muted">${esc(n.note)}</p>` : ''}`;
  if (plat !== 'web') return one(needsOf(id, plat), '');
  // in a browser: both phones' ways, since the health store is reached from the phone app
  const i = needsOf(id, 'ios'),
    a = needsOf(id, 'android');
  return `<p class="small"><b>On an iPhone.</b> ${i.no ? esc(i.no) : esc(i.steps.join(' '))}</p><p class="small"><b>On an Android phone.</b> ${a.no ? esc(a.no) : esc(a.steps.join(' '))}</p><p class="small">${last}</p>${i.note ? `<p class="tiny muted">${esc(i.note)}</p>` : ''}`;
}
/* the state a row shows at its right: [class, words] */
function dvState(w) {
  if (w.direct === 'hk')
    return hkHere() ? (hkOn() ? ['good', 'Connected'] : ['go', 'Connect']) : ['', 'In the phone app'];
  if (w.direct === 'wh') return whOn() ? ['good', 'Connected'] : ['go', 'Connect'];
  if (w.direct === 'sv') return svOn() ? ['good', 'Connected'] : ['go', 'Connect'];
  const n = needsOf(w.id, dvPlat());
  if (dvPlat() !== 'web' && n.no) return ['', dvPlat() === 'ios' ? 'Android phones' : 'Not yet'];
  return hkOn() ? ['', 'Through ' + hkName()] : ['', 'How to'];
}
function dvPanel(w) {
  if (w.direct === 'hk')
    return hkHere()
      ? `<div id="hkCard">${hkCard()}</div>`
      : `<p class="small">Apple Health and Health Connect are on your phone, so they are connected from the Ember app there: open More, then Apps and devices. What they bring in shows here too.</p>`;
  if (w.direct === 'wh') return `<div id="whCard">${whCard()}</div>`;
  if (w.direct === 'sv') return `<div id="svCard">${svCard()}</div>`;
  return (
    `<p class="small muted">${esc(w.gets)} come in through ${dvStore()}.</p>` +
    dvNeedsHtml(w.id, false) +
    (w.id === 'garmin'
      ? `<p class="small"><b>From a file.</b> On connect.garmin.com open Activities, choose Export CSV, and bring the file in under Files below. Sessions already in your diary are skipped.</p>`
      : '')
  );
}
const dvRow = (id, name, sub, state, open, panel) =>
  `<div class="dv-item${open ? ' open' : ''}" id="dv-${id}"><button class="navrow dv-row" data-act="dvOpen" data-id="${id}" aria-expanded="${open ? 'true' : 'false'}"><span class="ni dv-l" aria-hidden="true">${esc(name[0])}</span><span class="grow"><b>${esc(name)}</b><small>${sub}</small></span>${state[1] ? `<span class="${state[0] === 'good' ? 'pill good' : state[0] === 'go' ? 'dv-go' : 'dv-st'}">${state[1]}</span>` : ''}${ic(open ? 'chev-d' : 'chev-r')}</button>${open ? `<div class="dv-in">${panel()}</div>` : ''}</div>`;
function viewDevices() {
  const wear = WEARS.find(w => w.id === P.wear),
    yours = wear ? wear.dev : '';
  // the first time the page is opened it opens on the person's own watch, or on the health store
  if (!DV.seen) {
    DV.seen = true;
    if (!DV.open) DV.open = yours && yours !== 'hk' && !hkOn() ? yours : hkHere() && !hkOn() ? 'hk' : '';
  }
  const watches = WATCHES.filter(w => (w.direct === 'wh' ? whHere() : w.direct === 'sv' ? svHere() : true)).map(w => {
      const name = w.direct === 'hk' ? (hkHere() ? hkName() : 'Apple Health and Health Connect') : w.n;
      return dvRow(
        w.id,
        name,
        esc(w.gets) + (w.id === yours && w.id !== 'hk' ? ' · yours' : ''),
        dvState(w),
        DV.open === w.id,
        () => dvPanel(w),
      );
    }),
    trackers = TRACKERS.map(t =>
      dvRow(
        t.id,
        t.n,
        t.id === 'nutracheck' ? 'From a diary file' : 'Meals as you logged them',
        ['', (P.hf && P.hf.by ? P.hf.by : []).includes(t.n) && hfOn() ? 'Coming in' : 'How to'],
        DV.open === t.id,
        () =>
          dvNeedsHtml(t.id, true) +
          (t.id === 'nutracheck'
            ? `<button class="link" data-act="importDiary" style="align-self:flex-start">Bring your diary in as a file</button>`
            : ''),
      ),
    );
  return `${nvBackHead('Apps and devices', 'you', 'nvDevices')}
    <p class="dv-lead" id="dvLead">Connect once. Steps, sleep, workouts, heart rate and food come in on their own.</p>
    <div class="mgrp" id="dvWatches"><h3>Watches and health apps</h3><div class="card mlist dv-list">${watches.join('')}</div>
      <p class="tiny muted dv-foot">Another watch or ring comes in the same way if its own app can share with ${dvStore()}. Exercise a device sends is recorded but does not raise your calories: your activity level already counts how much you move.</p></div>
    <div class="mgrp" id="dvFood"><h3>Food trackers</h3><div id="hfCard">${hfCard()}</div><div class="card mlist dv-list">${trackers.join('')}</div></div>
    <div class="mgrp" id="dvFiles"><h3>Files</h3>
      <div class="card stack${AI.mcp ? '' : ' hide'}"><div class="between"><h2>Apple Health, Garmin, WHOOP</h2>${P.ad ? `<span class="pill good">Synced ${niceDate(P.ad.at.slice(0, 10))}</span>` : ''}</div>
        <p class="small muted">Through your athletedata connector. Ember pulls the last 14 days of workouts, weigh-ins, steps and energy burned, and counts a session once even if two devices recorded it.</p>
        <button class="btn" data-act="adSync">${ic('pulse')} Sync devices</button><div id="adOut"></div></div>
      <div class="card stack"><h2>Import a file</h2>
        <p class="small muted">Weight history or workouts from a CSV export: Happy Scale, Garmin Connect, Strava, WHOOP. Or everything from Apple Health in one go.</p>
        <div class="two"><button class="btn sm ghost" data-act="pickCsv">${ic('upload')} CSV file</button><button class="btn sm ghost" data-act="pickHealth">${ic('upload')} Health export</button></div><div id="impOut"></div>
        <p class="tiny muted">Apple Health: open the Health app, tap your picture, then Export All Health Data, save the zip to Files and pick it here. Happy Scale: Settings, then Export Data.</p></div>
      <div class="card mlist"><button class="navrow" data-act="importDiary"><span class="ni">${ic('upload')}</span><span class="grow"><b>Bring your diary from another app</b><small>${P.imp ? fmt(P.imp.days) + ' days brought in' : 'A file from MyFitnessPal, Cronometer, Lose It! and others'}</small></span>${ic('chev-r')}</button></div></div>`;
}
/* open a row in place, or fold it; `keep` only ever opens (the "Connect Apple Health" link inside another row) */
A.dvOpen = ({ id, keep }) => {
  DV.open = DV.open === id && !keep ? '' : id;
  render();
  const el = $('#dv-' + id);
  if (el && DV.open === id && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
};
/* every older way in ("Connections", "Import", the first run's "Other devices and apps") lands on the page:
   A.openConnections in 05-plus.js asks here first. False in the device-only tests, which keep the sheet. */
function dvPage() {
  if (!navNew()) return false;
  if (sheets.length) closeAll();
  DV.seen = false;
  if (S.tab === 'devices') render();
  else A.tab({ tab: 'devices' });
  return true;
}

/* ---------- the first run: what do you wear? (08x-onboard.js draws the sheet) ---------- */
function obWearHtml(id) {
  const w = WEARS.find(x => x.id === id);
  if (!w) return '';
  const plat = hkAndroid() ? 'android' : 'ios',
    store = hkName();
  if (w.id === 'apple')
    return `<p class="small">An Apple Watch already saves to Apple Health. Connect it below and that is all.</p>`;
  if (w.id === 'phone')
    return `<p class="small">Your phone counts your steps by itself. Connect ${store} below and they come in.</p>`;
  if (w.id === 'whoop')
    return `<p class="small">Connect ${store} below for your steps and workouts. For WHOOP’s own recovery and strain, connect WHOOP afterwards under More, Apps and devices.</p>`;
  const n = needsOf(w.dev, plat);
  if (n.no) return `<p class="small">${esc(n.no)}</p>`;
  return `<ol class="dv-steps">${n.steps.map(s => `<li>${esc(s)}</li>`).join('')}<li>Then connect ${store} below.</li></ol>${n.note ? `<p class="tiny muted">${esc(n.note)}</p>` : ''}`;
}
A.obWear = ({ id }) => {
  P.wear = wearOk(id);
  saveProfile();
  for (const b of $$('#obWear .dvc')) b.setAttribute('aria-pressed', b.dataset.id === id ? 'true' : 'false');
  const o = $('#obWearOut');
  if (o) o.innerHTML = obWearHtml(id);
};
