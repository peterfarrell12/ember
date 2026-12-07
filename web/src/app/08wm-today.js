/* Today with an account: choosing the four quick trackers (the tiles themselves are in 03b-home.js, with the
   rest of Today). What is chosen is kept on the profile as P.tiles; nothing else is stored. */
A.tilesPick = () => {
  const mine = tilesMine();
  openSheet(
    `${sh('Quick trackers')}<div class="sheet-b" id="tilesPick"><p class="small muted">Choose up to four to keep on Today. The rest are still in the app: caffeine and water from the add button, weight under Progress.</p><section class="card" style="padding:4px 14px">${Object.keys(
      TILES,
    )
      .filter(k => k !== 'rec' || tilesBody() || guided())
      .map(
        k =>
          `<button class="chk todo-r" data-act="tilesSet" data-k="${k}" aria-pressed="${mine.includes(k)}"><span class="tb"></span><span class="grow">${TILES[k]}</span></button>`,
      )
      .join('')}</section><button class="btn" data-act="close">Done</button></div>`,
  );
};
A.tilesSet = ({ k }) => {
  const mine = tilesMine(),
    on = mine.includes(k);
  if (on && mine.length === 1) return toast('Keep at least one.');
  if (!on && mine.length >= 4) return toast('Four at most. Take one off first.');
  // kept in the order they are listed, so the tiles do not jump about
  P.tiles = Object.keys(TILES).filter(x => (x === k ? !on : mine.includes(x)));
  saveProfile();
  render();
  for (const b of document.querySelectorAll('#tilesPick [data-k]'))
    b.setAttribute('aria-pressed', String(P.tiles.includes(/** @type {HTMLElement} */ (b).dataset.k)));
};

/* ---------- sleep and steps typed in by hand, for anyone without a watch (Plan 7, 7 December 2026) ----------
   They go on the day's line as a watch's would (st, sl), marked as typed (ty), so the person, and a coach they
   share Recovery with, can tell them from a device's. A figure a device sent is not typed over; when a device
   later sends one for a day typed in by hand, the device's takes its place (applyDeviceDays). Nothing new is
   sent anywhere: the day's line travels to a coach only with Recovery shared, as before. */
let BT = null;
A.bodyType = ({ date } = {}) => {
  const k = /^\d{4}-\d{2}-\d{2}$/.test(date || '') && date <= today() ? date : today(),
    h = P.hist[k] || {},
    typ = Array.isArray(h.ty) ? h.ty : [],
    devSl = h.sl > 0 && !typ.includes('sl'),
    devSt = h.st > 0 && !typ.includes('st'),
    sl = h.sl > 0 ? h.sl : 0;
  BT = { k, devSl, devSt };
  const night = k === today() ? 'Last night' : 'The night before ' + midDate(k);
  openSheet(
    `${sh(k === today() ? 'Sleep and steps today' : 'Sleep and steps, ' + niceDate(k))}<div class="sheet-b" id="btBody">
    <div class="f"><span>${night}, hours asleep</span>${
      devSl
        ? `<p class="small">${sleepTxt(h.sl)}, from ${esc(RD_SRC[rdSrcOf(h)] || 'your watch')}.</p>`
        : `<div class="two"><label class="f">Hours<input class="inp" id="btH" type="number" inputmode="numeric" min="0" max="16" step="1" value="${sl ? Math.floor(sl) : ''}" placeholder="7"></label><label class="f">Minutes<input class="inp" id="btM" type="number" inputmode="numeric" min="0" max="59" step="5" value="${sl ? Math.round((sl % 1) * 60) : ''}" placeholder="30"></label></div>`
    }</div>
    <label class="f">Steps${
      devSt
        ? `<p class="small">${fmt(h.st)}, from ${esc(RD_SRC[rdSrcOf(h)] || 'your watch')}.</p>`
        : `<input class="inp" id="btS" type="number" inputmode="numeric" min="0" max="100000" step="100" value="${h.st > 0 ? r0(h.st) : ''}" placeholder="8000">`
    }</label>
    <p class="tiny muted">Marked as typed by you, so they are never taken for a watch's figures. If a watch or Apple Health later sends a figure for this day, its figure takes the place of yours.${coached() ? ' Your coach sees them only if you share Recovery with them.' : ''}</p></div>
    <div class="sheet-f"><button class="btn" data-act="bodyTypeSave">Save</button></div>`,
  );
};
A.bodyTypeSave = async () => {
  if (!BT) return;
  const { k, devSl, devSt } = BT,
    h = P.hist[k] || (P.hist[k] = { k: 0, p: 0, c: 0, f: 0, n: 0 }),
    typ = new Set(Array.isArray(h.ty) ? h.ty : []),
    val = id => {
      const el = $('#' + id);
      return el && el.value.trim() !== '' ? +el.value : null;
    },
    hh = val('btH'),
    mm = val('btM'),
    st = val('btS');
  if (!devSl) {
    const v = hh == null && mm == null ? null : (hh || 0) + (mm || 0) / 60;
    if (v != null && !(v >= 0 && v <= 16)) return toast('Sleep is between 0 and 16 hours.');
    if (v) {
      h.sl = Math.round(v * 100) / 100;
      typ.add('sl');
    } else if (typ.has('sl')) {
      delete h.sl;
      typ.delete('sl');
    }
  }
  if (!devSt) {
    if (st != null && !(st >= 0 && st <= 100000)) return toast('Steps are between 0 and 100,000.');
    if (st) {
      h.st = Math.round(st);
      typ.add('st');
    } else if (typ.has('st')) {
      delete h.st;
      typ.delete('st');
    }
  }
  if (typ.size) h.ty = [...typ].sort();
  else delete h.ty;
  BT = null;
  closeSheet();
  // the day is committed again, so a habit that ticks itself from steps sees them
  commitDay(await loadDay(k));
  render();
  toast('Saved.');
};
