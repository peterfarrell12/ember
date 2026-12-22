/* ================= Bring your history =================
   One page for leaving another app (Peter's ask, December 2026), for anyone with an account and with or without a
   coach. A person picks a file, whatever app it came from, and Ember works out what is in it: a food diary, lifting
   sessions set by set, weigh-ins and measurements, or workouts. Under that, each app has the few steps that get its
   file out. A.importDiary opens it; the device-only tests keep the older sheet (05f-import.js).

   The reading is in importer.js, mfpreport.js (MyFitnessPal's free report) and liftimport.js (Hevy, Strong, Fitbod
   and FitNotes); this file is the screens and the writing. Everything 05f-import.js says about food still holds.
   The rules for training:
   - sessions come in under the other app's name (`im` on the session), and earn no XP and no records of their own;
   - a day already trained in Ember is left alone, and nothing trained in Ember is ever pushed off the list;
   - the best lifts in the file become what the next record has to beat, and the last sets what a session suggests;
   - it can all be taken out again (liftUndo).
   Ember never asks for a password to another app and never signs in to one. A MyFitnessPal username is used once,
   to open the person's own report on MyFitnessPal's site, and is not kept.

   The steps below were read from each maker's own pages in December 2026 unless a note says otherwise. Do not add or
   change one from memory. */
const BH_APPS = [
  {
    id: 'mfp',
    n: 'MyFitnessPal',
    grp: 'Food',
    gets: 'Every food, exercise and strength work',
    // support.myfitnesspal.com/hc/en-us/articles/360032621691, "How to print your diary"
    own: () => bhMfp(),
  },
  {
    id: 'cronometer',
    n: 'Cronometer',
    grp: 'Food',
    gets: 'Every food, weigh-ins and exercise',
    // support.cronometer.com, "Data Export": the website only, free
    steps: [
      'Sign in at cronometer.com in a browser. The phone app cannot export.',
      'Open your account settings, choose Export Data, and pick the dates.',
      'Export the servings, and the biometrics too if you want your weigh-ins.',
    ],
  },
  {
    id: 'loseit',
    n: 'Lose It!',
    grp: 'Food',
    gets: 'Every food, weigh-ins and exercise',
    // help.loseit.com: exporting is on the website
    steps: [
      'Sign in at loseit.com in a browser.',
      'Open the export page below. The file arrives as a zip: leave it as it is.',
    ],
    link: ['https://www.loseit.com/export/data', 'Open Lose It!’s export page'],
  },
  {
    id: 'macrofactor',
    n: 'MacroFactor',
    grp: 'Food',
    gets: 'Every food and your weigh-ins',
    // help.macrofactorapp.com, "Exporting your data"
    steps: [
      'In MacroFactor open More, then Data Management, then Data Export.',
      'Export your food log and save the file.',
    ],
  },
  {
    id: 'nutracheck',
    n: 'Nutracheck',
    grp: 'Food',
    gets: 'Through Apple Health on an iPhone',
    // nutracheck.com member support: no export; Apple Health is under More in the iPhone app
    steps: ['Nutracheck has no export, so there is no file to bring.'],
    then: 'devices',
  },
  {
    id: 'hevy',
    n: 'Hevy',
    grp: 'Lifting',
    gets: 'Every session, set by set',
    // help.hevyapp.com/hc/en-us/articles/38001424401943
    steps: [
      'In Hevy open Profile, then Settings, then Export & Import Data.',
      'Tap Export Data, then Export Workouts, and save the file.',
    ],
  },
  {
    id: 'strong',
    n: 'Strong',
    grp: 'Lifting',
    gets: 'Every session, set by set',
    // help.strongapp.io, "Export data"
    steps: ['In Strong open Settings.', 'Tap Export Strong Data (Export Data on Android) and save the file.'],
  },
  {
    id: 'fitbod',
    n: 'Fitbod',
    grp: 'Lifting',
    gets: 'Every session, set by set',
    // fitbod.zendesk.com, "Exporting your workout data"
    steps: ['In Fitbod open the Log tab and tap the gear.', 'Tap Export Workout Data and save the file.'],
  },
  {
    id: 'fitnotes',
    n: 'FitNotes',
    grp: 'Lifting',
    gets: 'Every session, set by set',
    // fitnotesapp.com: Settings, on Android
    steps: ['In FitNotes open Settings, then Spreadsheet Export.', 'Save the file.'],
  },
  {
    id: 'health',
    n: 'Apple Health',
    grp: 'Health, watches and the rest',
    gets: 'Weigh-ins and the last 120 days of workouts',
    steps: [
      'In the Health app tap your picture, then Export All Health Data.',
      'Save the zip to Files and pick it here. A big one takes a minute.',
    ],
  },
  {
    id: 'garmin',
    n: 'Garmin Connect',
    grp: 'Health, watches and the rest',
    gets: 'The last 120 days of workouts',
    steps: ['On connect.garmin.com open Activities.', 'Choose Export CSV.'],
  },
  {
    id: 'other',
    n: 'Another app or a spreadsheet',
    grp: 'Health, watches and the rest',
    gets: 'A file with a date on each row',
    steps: [
      'Food needs a date and calories, with protein, carbs or fat beside them. Lifting needs a date, an exercise and reps. Weigh-ins need a date and a weight.',
      'If the app has no export, ask its support for a copy of your personal data. Under data protection law (GDPR) they have to give you one, usually within a month.',
    ],
  },
];
let BH = null;
const bhEl = () => $('#bhBody');
const bhNum = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many || one + 's');
const bhSpan = (a, b) => niceDate(a) + (b !== a ? ' to ' + niceDate(b) : '');
const bhLiftDays = () => TR.sess.filter(s => s.im).length;

function bhOpen() {
  BH = { open: '', months: 12, user: '' };
  openSheet(`${sh('Bring your history')}<div class="sheet-b" id="bhBody"></div>`, true);
  bhPick();
}
const bhRow = (a, open) =>
  `<div class="dv-item${open ? ' open' : ''}" id="bh-${a.id}"><button class="navrow dv-row" data-act="bhApp" data-id="${a.id}" aria-expanded="${open ? 'true' : 'false'}"><span class="ni dv-l" aria-hidden="true">${esc(a.n[0])}</span><span class="grow"><b>${esc(a.n)}</b><small>${esc(a.gets)}</small></span>${ic(open ? 'chev-d' : 'chev-r')}</button>${open ? `<div class="dv-in">${a.own ? a.own() : bhSteps(a)}</div>` : ''}</div>`;
const bhChoose = (cls = '') =>
  `<button class="btn ${cls}" data-act="bhChoose">${ic('upload')} Choose the file</button>`;
const bhSteps = a =>
  `<ol class="dv-steps">${a.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>${a.link ? `<a class="btn sm ghost" href="${a.link[0]}" target="_blank" rel="noopener noreferrer">${ic('link')} ${esc(a.link[1])}</a>` : ''}${
    a.then === 'devices'
      ? `<p class="small">On an iPhone it can share what you log from now on through Apple Health: Apps and devices has the steps.</p><button class="btn sm ghost" data-act="bhDevices">Open Apps and devices</button>`
      : bhChoose('sm')
  }`;
/* MyFitnessPal: the free report, opened for them. It names every food; the spreadsheet is paid and only has totals. */
function bhMfp() {
  return `<p class="small">MyFitnessPal has a free report of your diary that names every food. Type your username and Ember opens yours on their site.</p>
    <label class="f">Your MyFitnessPal username<input class="inp" id="bhUser" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(BH.user)}"></label>
    <div class="seg" id="bhMonths" role="group" aria-label="How far back">${[
      [3, '3 months'],
      [6, '6 months'],
      [12, 'A year'],
    ]
      .map(
        ([n, l]) =>
          `<button type="button" data-act="bhMonths" data-n="${n}" aria-pressed="${BH.months === n}">${l}</button>`,
      )
      .join('')}</div>
    <button class="btn sm" data-act="bhReport">${ic('link')} Open my report</button>
    <ol class="dv-steps"><li>Sign in there if it asks you to. Ember never sees your password.</li><li>Print the page and save it as a PDF, then choose that PDF here. Or select all of it, copy, and paste it here.</li></ol>
    <div class="two">${bhChoose('sm')}<button class="btn sm ghost" data-act="bhPaste">Paste it</button></div><div id="bhPasteBox"></div>
    <p class="tiny muted">If the report does not open: on myfitnesspal.com go to Food, and at the foot of the page choose View Full Report (Printable). A long report can be slow, so try fewer months. If you pay for Premium, the file from their Export page works here too, with a total for each meal in place of each food. Your username is not kept.</p>`;
}
function bhPick() {
  const el = bhEl();
  if (!el) return;
  const days = importedDays().length,
    sess = bhLiftDays(),
    groups = [...new Set(BH_APPS.map(a => a.grp))];
  el.innerHTML = `<div class="card stack"><h2>Have your file already?</h2>
      <p class="small muted">Choose it, whichever app it came from. Ember works out what is in it and shows you before anything is added.</p>
      ${bhChoose()}<div id="bhOut"></div></div>
    ${groups
      .map(
        g =>
          `<div class="mgrp"><h3>${g}</h3><div class="card mlist dv-list">${BH_APPS.filter(a => a.grp === g)
            .map(a => bhRow(a, BH.open === a.id))
            .join('')}</div></div>`,
      )
      .join('')}
    ${
      days || sess
        ? `<div class="card stack" id="bhHad"><h2>Already brought in</h2>${days ? `<p class="small">${bhNum(days, 'day')} of food in your diary.</p><button class="btn sm ghost" data-act="diaryUnimport">Take the food out</button>` : ''}${sess ? `<p class="small">${bhNum(sess, 'session')} in your training.</p><button class="btn sm ghost" data-act="bhUnlift" id="bhUnlift">Take the training out</button>` : ''}</div>`
        : ''
    }
    <p class="tiny muted">Files are read on this device and are not sent anywhere. What comes in is marked with where it came from, and does not count towards your streak or XP.${coached() ? ' Your coach sees it only where you already share that part with them.' : ''}</p>`;
}
A.bhApp = ({ id }) => {
  bhKeep();
  BH.open = BH.open === id ? '' : id;
  bhPick();
  const el = $('#bh-' + id);
  if (el && BH.open && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
};
const bhKeep = () => {
  const u = $('#bhUser');
  if (u && BH) BH.user = u.value.trim();
};
A.bhMonths = ({ n }) => {
  BH.months = +n;
  for (const b of $$('#bhMonths button')) b.setAttribute('aria-pressed', String(+b.dataset.n === BH.months));
};
A.bhReport = () => {
  bhKeep();
  const url = reportLink(BH.user, addDays(today(), -Math.round(BH.months * 30.4)), today());
  if (!url) return toast('Type your MyFitnessPal username first. It is not your email address.');
  window.open(url, '_blank', 'noopener,noreferrer');
};
A.bhDevices = () => {
  closeAll();
  A.openConnections();
};
A.bhPaste = () => {
  const o = $('#bhPasteBox');
  if (!o) return;
  o.innerHTML = `<label class="f">Paste the report<textarea class="inp" id="bhText" rows="5"></textarea></label><button class="btn sm" data-act="bhPasteGo" style="margin-top:8px">Read it</button>`;
  $('#bhText').focus();
};
A.bhPasteGo = () => {
  const t = $('#bhText').value;
  if (!t.trim()) return toast('Paste the report first.');
  bhRead(() => [{ name: 'what you pasted', text: t }]);
};
A.bhChoose = () => $('#fileDiary').click();
A.bhAgain = () => {
  BH.r = null;
  bhPick();
};

/* ---------- reading ---------- */
const bhSay = t => {
  const o = $('#bhOut');
  if (!o) return;
  o.innerHTML = `<div class="banner">${ic('label')}<span>${t}</span></div>`;
  o.scrollIntoView({ block: 'center' });
};
const bhBusy = (t, bar) => {
  const el = bhEl();
  if (el)
    el.innerHTML = bar
      ? `<div class="card stack"><span class="small muted" id="bhMsg" role="status">${esc(t)}</span><div class="prog"><i id="bhBar" style="width:0"></i></div></div>`
      : `<div class="busy" role="status"><div class="spinner"></div>${esc(t)}</div>`;
};
const bhProg = f => {
  const b = $('#bhBar');
  if (b) b.style.width = Math.round(f * 100) + '%';
};
/* a PDF's words, page by page, put back into the lines they were printed in */
async function bhPdf(buf) {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc)
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const doc = await pdfjs.getDocument({ data: buf }).promise,
    out = [];
  for (let n = 1; n <= Math.min(doc.numPages, 1500); n++) {
    const page = await doc.getPage(n),
      tc = await page.getTextContent();
    out.push(
      ...linesOfPage(
        tc.items
          .filter(i => i.str && i.str.trim())
          .map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], h: i.height || Math.abs(i.transform[3]) })),
      ),
    );
    page.cleanup();
    bhProg(n / doc.numPages);
  }
  return out.join('\n');
}
const bhCsv = rows => rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
/* Everything the files hold: `foods` readings, `lifts` readings, weigh-ins, measurements and workouts */
async function bhGather(files, get) {
  const R = { foods: [], lifts: [], bodies: [], wts: [], works: [], off: [], bad: [], pdf: 0 },
    rowsIn = (rows, name) => {
      if (rows.length < 2) return false;
      const lf = readLifts(rows);
      if (lf) return R.lifts.push(lf);
      const food = readDiary(rows);
      if (food.kind === 'food') return R.foods.push(food);
      if (food.kind === 'empty') return false;
      // a file with calories or a length of time in it is workouts; otherwise it may be a record of the body
      if (!rows[0].some(h => /calor|kcal|duration|minutes|elapsed|moving/i.test(h)) && readBody(rows))
        return R.bodies.push(rows);
      const r = readCsv(bhCsv(rows));
      if (r.wts && r.wts.length) return R.wts.push(...r.wts);
      if (r.works && r.works.length) return R.works.push(...r.works);
      R.bad.push(name);
      return false;
    },
    textIn = (text, name) => {
      const web = /<(html|table|body)\b/i.test(text.slice(0, 5000)),
        t = web ? linesOfHtml(text) : text;
      if (isReport(t)) {
        const r = readReport(t);
        if (!r) return false;
        if (r.entries.length) R.foods.push(r);
        R.works.push(...r.works);
        R.off.push(...r.off);
        const st = liftsOfReport(r.strength);
        if (st) R.lifts.push(st);
        return true;
      }
      return !web && rowsIn(parseCsv(t), name);
    };
  if (get) {
    for (const f of get()) textIn(f.text, f.name);
    return R;
  }
  for (const f of files) {
    const type = f.type || '';
    if (/\.pdf$/i.test(f.name) || /pdf/.test(type)) {
      bhBusy('Reading ' + f.name, true);
      const t = await bhPdf(new Uint8Array(await f.arrayBuffer()));
      if (!t.trim()) R.pdf = 2;
      else if (!textIn(t, f.name)) R.pdf = R.pdf || 1;
    } else if (/\.xlsx$/i.test(f.name) || /spreadsheetml/.test(type)) {
      for (const rows of await xlsxSheets(await f.arrayBuffer())) rowsIn(rows, f.name);
    } else if (/\.(zip|xml)$/i.test(f.name) || /zip/.test(type)) {
      // Apple Health's export can be far too big to open whole: its name is in the last part of the zip
      const zip = !/\.xml$/i.test(f.name),
        peek = await (zip ? f.slice(Math.max(0, f.size - 200000)) : f.slice(0, 4000)).text();
      if (/apple_health_export|HealthData/.test(peek)) {
        bhBusy('Reading your Apple Health export. A large one takes a minute.', true);
        const r = await parseHealth(f, bhProg);
        R.wts.push(...r.wts);
        R.works.push(...r.works);
      } else if (zip) for (const t of await csvFilesInZip(await f.arrayBuffer())) textIn(t.text, t.name);
    } else textIn(await f.text(), f.name);
  }
  return R;
}
/* called by the file input (05f-import.js) while this page is open */
async function bhRead(get, files) {
  if (!BH || !bhEl()) return;
  bhKeep();
  bhBusy(files ? 'Reading ' + (files.length === 1 ? files[0].name : files.length + ' files') : 'Reading it');
  let R = null,
    why = '';
  try {
    R = await bhGather(files || [], get);
  } catch (e) {
    why =
      e && e.code === 'not_zip'
        ? 'That zip or workbook could not be opened.'
        : e && e.name === 'PasswordException'
          ? 'That PDF is locked with a password. Save a copy without one and choose that.'
          : 'That file could not be read.';
  }
  if (!BH || !bhEl()) return; // closed while it was reading
  if (R && !R.foods.length && !R.lifts.length && !R.bodies.length && !R.wts.length && !R.works.length)
    why = R.pdf
      ? R.pdf === 2
        ? 'There are no words in that PDF, only pictures of them. Save the report as a PDF from the print window, or paste it.'
        : 'That PDF is not MyFitnessPal’s diary report. For another app, use the spreadsheet it exports.'
      : 'Ember found no food diary, lifting, weigh-ins or workouts in that. It needs a date on each row, and the steps below say what each app gives you.';
  if (why) {
    bhPick();
    return bhSay(esc(why));
  }
  BH.r = R;
  BH.unit = '';
  BH.m = R.foods.length ? mergeDiaries(R.foods, { today: today(), maxDays: 365 }) : null;
  bhPreview();
}

/* ---------- what was found ---------- */
const bhPlans = unit => {
  // several files are planned one after another, so a second one builds on the first
  let tr = { sess: TR.sess, lifts: lifts(), cx: TR.cx };
  return BH.r.lifts.map(rd => {
    const p = liftPlan(rd, { today: today(), unit: unit || 'kg', ...tr, newId });
    tr = { sess: p.sess, lifts: { ...tr.lifts, ...p.lifts }, cx: { ...tr.cx, ...p.cx } };
    return p;
  });
};
const bhBody = unit => {
  const wts = BH.r.wts.slice(),
    meas = [];
  let ask = false;
  for (const rows of BH.r.bodies) {
    const b = readBody(rows, unit);
    if (!b) continue;
    wts.push(...b.wts);
    meas.push(...b.meas);
    ask = ask || b.ask;
  }
  return { wts, meas, ask };
};
function bhPreview() {
  const el = bhEl(),
    { m, r, unit } = BH,
    plans = bhPlans(unit),
    body = bhBody(unit),
    ask = r.lifts.some(x => x.ask) || r.bodies.some(rows => (readBody(rows) || {}).ask),
    cards = [],
    p = t => `<p class="small">${t}</p>`,
    q = t => `<p class="small muted">${t}</p>`;
  let any = false;
  if (m) {
    const own = m.days.filter(d => ownFood(d.date)).length,
      off = [...new Set(r.off)].filter(d => m.days.some(x => x.date === d));
    any = m.days.length > own;
    cards.push(
      `<h2>Food${m.app === 'another app' ? '' : ' from ' + esc(m.app)}</h2>` +
        (m.days.length
          ? p(
              `<b>${bhNum(m.days.length, 'day')}</b>, ${bhSpan(m.from, m.to)}. ${m.totalsOnly ? bhNum(m.entries, 'total') : bhNum(m.entries, 'food')}.`,
            )
          : p('Every day in it is still to come.')) +
        (m.totalsOnly
          ? q(
              'This file has totals and not each food, so a meal or a day comes in as one line with its calories and macros.',
            )
          : '') +
        (own
          ? q(
              `${bhNum(own, 'day')} already ${own === 1 ? 'has' : 'have'} food logged in Ember and will be left as ${own === 1 ? 'it is' : 'they are'}.`,
            )
          : '') +
        (m.older
          ? q(
              `Ember brings in the newest year. ${bhNum(m.older, 'older day')} ${m.older === 1 ? 'is' : 'are'} left out.`,
            )
          : '') +
        (off.length
          ? q(
              `On ${bhNum(off.length, 'day')} the foods Ember read do not add up to the report’s own total: ${off
                .slice(0, 6)
                .map(d => niceDate(d))
                .join(
                  ', ',
                )}${off.length > 6 ? ' and others' : ''}. Look at ${off.length === 1 ? 'it' : 'those'} afterwards.`,
            )
          : '') +
        (m.skipped
          ? q(`${bhNum(m.skipped, 'row')} had nothing to count (water, or a line that could not be read).`)
          : ''),
    );
  }
  r.lifts.forEach((rd, i) => {
    const x = plans[i],
      lines = Object.values(x.lifts).filter(l => l.h.some(h => h[3])).length;
    any = any || x.all > 0;
    cards.push(
      `<h2>Training${rd.app === 'another app' ? '' : ' from ' + esc(rd.app)}</h2>` +
        (x.all
          ? p(`<b>${bhNum(x.all, 'session')}</b>, ${bhSpan(x.from, x.to)}. ${bhNum(rd.sets, 'set')}.`) +
            (lines
              ? p(
                  `Your best and recent sets for ${bhNum(lines, 'lift')}: Ember suggests weights from them, and your next record has to beat them.`,
                )
              : '')
          : p('No new sessions in it.')) +
        (x.mine.length
          ? `<details class="small"><summary>${bhNum(x.mine.length, 'exercise')} kept under ${x.mine.length === 1 ? 'its' : 'their'} own name</summary><p class="small muted">Ember could not be sure which of its own ${x.mine.length === 1 ? 'this is' : 'these are'}, so ${x.mine.length === 1 ? 'it is' : 'they are'} added as yours: ${x.mine.map(esc).join(', ')}.</p></details>`
          : '') +
        (rd.warm ? q(`${bhNum(rd.warm, 'warm-up set')} left out.`) : '') +
        (x.left
          ? q(
              `${bhNum(x.left, 'session')} left out: you trained in Ember ${x.left === 1 ? 'that day' : 'on those days'}.`,
            )
          : '') +
        (x.older
          ? q(
              `The newest ${fmt(x.save.length)} can be opened set by set. The older ${fmt(x.older)} count towards your bests.`,
            )
          : ''),
    );
  });
  // workouts are kept for the last 120 days (addWorkouts): only those are counted here
  const recent = r.works.filter(w => w.d >= addDays(today(), -120)).length,
    old = r.works.length - recent;
  const extra = [
    r.bodies.length || r.wts.length
      ? body.wts.length || body.ask
        ? body.wts.length
          ? bhNum(body.wts.length, 'weigh-in')
          : 'weigh-ins'
        : ''
      : '',
    body.meas.length ? 'measurements on ' + bhNum(body.meas.length, 'day') : '',
    recent ? bhNum(recent, 'workout') : '',
  ].filter(Boolean);
  if (extra.length) {
    any = true;
    cards.push(
      `<h2>${m || r.lifts.length ? 'Also in it' : 'What is in it'}</h2>${p(extra.join(', ').replace(/^./, c => c.toUpperCase()) + '.')}${recent ? q('Workouts do not raise your calories.') : ''}`,
    );
  }
  const unsure = r.foods.concat(r.lifts).some(x => x.unsure);
  el.innerHTML = `<p class="small muted" id="bhLead">Nothing has been added yet. This is what Ember found.</p>
    ${cards.map(c => `<section class="card stack bh-found">${c}</section>`).join('')}
    ${old ? q(`${bhNum(old, 'workout')} older than 120 days left out.`) : ''}
    ${r.bad.length ? q(`Left out, because Ember could not tell what it was: ${r.bad.slice(0, 4).map(esc).join(', ')}.`) : ''}
    ${unsure ? `<div class="banner">${ic('label')}<span>The dates in this file can be read two ways (3/4 as 3 April or as 4 March). Ember read the day first. If the dates above look wrong, do not bring it in.</span></div>` : ''}
    ${
      ask && any
        ? `<section class="card stack" id="bhUnit"><h2>Are the weights in kilograms or pounds?</h2><p class="small muted">The file does not say.</p><div class="seg" role="group" aria-label="Unit of weight">${[
            ['kg', 'Kilograms'],
            ['lb', 'Pounds'],
          ]
            .map(
              ([v, l]) =>
                `<button type="button" data-act="bhUnit" data-v="${v}" aria-pressed="${unit === v}">${l}</button>`,
            )
            .join('')}</div></section>`
        : ''
    }
    ${any ? `<button class="btn ember" data-act="bhGo" id="bhGo"${ask && !unit ? ' disabled' : ''}>${ic('check')} Bring it in</button>` : q('There is nothing new to bring in.')}
    <button class="link" data-act="bhAgain" style="align-self:center">Choose a different file</button>`;
  el.scrollTop = 0;
}
A.bhUnit = ({ v }) => {
  BH.unit = v === 'lb' ? 'lb' : 'kg';
  bhPreview();
  const g = $('#bhGo');
  if (g) g.scrollIntoView({ block: 'nearest' });
};

/* ---------- bringing it in ---------- */
/* measurements for the days they were taken: the person's own figure for a day always stands */
function bhMeas(list) {
  const by = Object.fromEntries((P.meas || []).map(m => [m.d, m]));
  let n = 0;
  for (const { d, v } of list) {
    if (d > today()) continue;
    const was = by[d];
    if (was && Object.keys(v).every(k => was.v[k] != null)) continue;
    by[d] = { ...(was || {}), d, v: { ...v, ...(was || {}).v } };
    n++;
  }
  if (n)
    P.meas = Object.values(by)
      .sort((a, b) => (a.d < b.d ? -1 : 1))
      .slice(-200);
  return n;
}
A.bhGo = async () => {
  if (!BH || !BH.r) return;
  if (DEMO) return toast('Leave the preview first: this would change your own diary.');
  const { m, r, unit } = BH,
    plans = bhPlans(unit),
    body = bhBody(unit),
    got = [];
  BH.r = null;
  bhBusy('Bringing it in', true);
  let days = 0,
    entries = 0;
  try {
    if (m && m.days.length)
      await dyPut(m, (done, all, n) => {
        days = done;
        entries = n;
        bhProg((done / all) * 0.8);
      });
    if (days) got.push(['Food', `${bhNum(days, 'day')}, ${bhNum(entries, m.totalsOnly ? 'total' : 'food')}`]);
    let sess = 0;
    for (const p of plans) {
      if (!p.all) continue;
      for (const s of p.save) {
        Store.put('sessions', s.id, s);
        if (++sess % 6 === 0) await dyBreathe();
      }
      TR.sess = p.sess;
      TR.lifts = { ...TR.lifts, ...p.lifts };
      TR.cx = { ...TR.cx, ...p.cx };
      got.push(['Training', `${bhNum(p.all, 'session')}, ${bhNum(Object.keys(p.lifts).length, 'exercise')}`]);
    }
    if (sess) {
      TR.imp = { at: today(), app: plans[0].app, n: sess };
      saveTR();
    }
    bhProg(0.95);
    const nm = bhMeas(body.meas),
      { nw, nx } = await applyImport({ wts: body.wts, works: r.works }, 'csv'); // saves the profile and redraws
    if (nw) got.push(['Weigh-ins', fmt(nw)]);
    if (nm) got.push(['Measurements', bhNum(nm, 'day')]);
    if (nx) got.push(['Workouts', fmt(nx)]);
    lastPub = 0;
    publishStatus();
    const el = bhEl();
    if (!el) return;
    el.innerHTML = `<section class="card stack" id="bhDone"><h2>${got.length ? 'Your history is in' : 'Nothing new was found'}</h2>
      ${got.length ? `<div class="list">${got.map(([a, b]) => `<div class="between small" style="padding:6px 0"><span>${a}</span><b>${b}</b></div>`).join('')}</div>` : `<p class="small muted">What was in the file is already in Ember.</p>`}
      ${days ? `<p class="small muted">The food is in your diary on its own days, and in your charts.</p><button class="btn sm ghost" data-act="bhSee" data-to="food">See it in your diary</button>` : ''}
      ${sess ? `<p class="small muted">Your sessions are under History in Fitness. The next time you do one of those lifts, Ember starts from your last sets.</p><button class="btn sm ghost" data-act="bhSee" data-to="train">See your training</button>` : ''}</section>
      <button class="btn" data-act="close">Done</button><button class="link" data-act="bhAgain" style="align-self:center">Bring in another file</button>`;
    BH.last = m && m.to;
  } catch (e) {
    saveProfile();
    saveTR();
    bhPick();
    bhSay(
      `It stopped part way${days ? ' after ' + bhNum(days, 'day') : ''}. Check your connection and choose the file again: what is already in is not doubled.`,
    );
  }
};
A.bhSee = ({ to }) => {
  const last = BH && BH.last;
  closeAll();
  if (to === 'train') return A.trHistory ? A.trHistory() : A.tab({ tab: 'train' });
  A.goDate({ date: last || today() });
};
A.bhUnlift = (_, el) => {
  if (DEMO) return;
  if (el.dataset.sure !== '1') {
    el.dataset.sure = '1';
    el.textContent = 'Tap again to take it out';
    return;
  }
  const u = liftUndo(TR),
    progs = JSON.stringify(S.progs || {});
  for (const id of u.gone) Store.del('sessions', id);
  TR.sess = u.sess;
  TR.lifts = u.lifts;
  // an exercise that came with it goes too, unless it is in use
  TR.cx = Object.fromEntries(
    Object.entries(TR.cx).filter(([id, x]) => !x.im || TR.lifts[id] || progs.includes(`"${id}"`)),
  );
  delete TR.imp;
  saveTR();
  lastPub = 0;
  publishStatus();
  render();
  bhPick();
  toast(`${bhNum(u.gone.length, 'session')} taken out.`);
};
