/* ================= Daily targets: to-dos linked to steps, water, movement, sleep and food =================
   Owner's request, 7 December 2026 ("link it to steps, water, moving, make it really functional"); plan:
   https://claude.ai/artifact/B1LZdfVWVtsCH5u3zpzgHo. The rules are in links.js.

   One sheet of switches and numbers. For a person it is their own (from To do today and from Settings); for a
   coach it is one client's (from Set up on the client's page). Each row that is on is a habit linked to a figure
   Ember already holds (auto, v), so it has a ring on To do today, ticks itself, builds a run, is covered by a
   streak freeze and shows on the coach's Habits page like any other habit. Nothing new is stored or sent: a
   person's own stay on their account, and a coach's travel with the client's other habits in coach_assign and
   come back as the days each was done, never the figure. Nothing here goes to Ember AI. A sample client's are
   kept on the device and sent to nobody. */
let TGT = null;
/* the habits a coach has set for a client (the same list the habit sheet and Weigh-ins and photos read) */
const tgHabits = c => ((CO.clients[c.id] || {}).habits || []).map(cleanHabit).filter(Boolean);
const tgMine = () => (P.habits || []).map(h => cleanHabit({ ...h, src: 'me' })).filter(Boolean);
/* for a client with an account, and for a sample client */
const tgCan = c => !!c && (cgLinked(c) || c.kind === 'sample');
/* a row's number as it is typed: water in litres, the rest in the link's own unit */
const tgShown = (k, v) => (k === 'water' ? Math.round((v / 1000) * 10) / 10 : v);
const TGT_UNIT = {
  steps: 'steps a day',
  water: 'litres a day',
  move: 'minutes a day',
  sleep: 'hours a night',
  protein: 'g a day',
  fibre: 'g a day',
  train: 'times a week',
};
const TGT_NAME = {
  steps: 'Steps',
  water: 'Water',
  move: 'Active minutes',
  sleep: 'Sleep',
  protein: 'Protein',
  fibre: 'Fibre',
  train: 'Workouts',
};
const TGT_ICON = {
  steps: 'pulse',
  water: 'drop',
  move: 'timer',
  sleep: 'moon',
  protein: 'fork',
  fibre: 'fork',
  train: 'dumbbell',
};
/* what is set, in a line: "8,000 steps, 2 litres of water, 3 workouts a week"; '' when nothing is */
function tgSaysOf(list) {
  const now = targetsNow(list, today());
  return TARGET_ROWS.filter(k => now[k].on)
    .map(k =>
      k === 'train'
        ? now[k].x + (now[k].x === 1 ? ' workout a week' : ' workouts a week')
        : k === 'water'
          ? targetText(k, now[k].v) + ' of water'
          : k === 'move'
            ? targetText(k, now[k].v) + ' active'
            : k === 'sleep'
              ? targetText(k, now[k].v) + ' of sleep'
              : k === 'protein'
                ? now[k].v > 0
                  ? targetText(k, now[k].v) + ' of protein'
                  : 'their protein target'
                : k === 'fibre'
                  ? targetText(k, now[k].v) + ' of fibre'
                  : targetText(k, now[k].v),
    )
    .join(', ');
}
// eslint-disable-next-line no-unused-vars -- a line on the client's page (08vq-clienthub.js)
const tgSays = c => (tgCan(c) ? tgSaysOf(tgHabits(c)) : '');

/** Open Daily targets: who 'c' for the client a coach has open, anything else for the person's own. */
A.tgOpen = ({ who } = {}) => {
  if (!guided()) return;
  const coach = who === 'c',
    c = coach ? getClient(CC) : null;
  if (coach && !tgCan(c)) return;
  const rows = targetsNow(coach ? tgHabits(c) : tgMine(), today());
  // the person's own water target is where their water starts, when they have one
  if (!coach && !rows.water.on && P.t.w > 0) rows.water.v = cleanTarget('water', P.t.w);
  TGT = { cid: coach ? c.id : '', rows };
  openSheet(
    `${sh(coach ? 'Daily targets for ' + c.name : 'Daily targets')}<div class="sheet-b" id="tgBody"></div><div class="sheet-f"><button class="btn" data-act="tgSave" id="tgSave">${coach ? 'Save and send' : 'Save'}</button></div>`,
    true,
  );
  tgDraw();
};
function tgDraw() {
  const b = $('#tgBody');
  if (!b || !TGT) return;
  const c = TGT.cid ? getClient(TGT.cid) : null,
    first = c ? esc(c.name.split(' ')[0]) : '',
    n = TARGET_ROWS.filter(k => TGT.rows[k].on).length;
  b.innerHTML = `<p class="small muted">${
    c
      ? `Each one is a to-do on ${first}'s To do today that ticks itself when Ember sees they got there.`
      : 'Each one is a to-do that ticks itself when Ember sees you got there: from your watch or phone, from what you log, or from what you type in.'
  }</p><div class="tg-l" id="tgRows">${TARGET_ROWS.map(k => {
    const r = TGT.rows[k],
      val = k === 'train' ? r.x : k === 'protein' && !(r.v > 0) ? '' : tgShown(k, r.v);
    return `<div class="tg-r${r.on ? ' on' : ''}" data-k="${k}"><button class="chk tg-s" data-act="tgFlip" data-k="${k}" role="switch" aria-checked="${r.on}" aria-pressed="${r.on}"><span class="tb"></span><span class="tg-i">${ic(TGT_ICON[k])}</span><span class="grow"><b>${TGT_NAME[k]}</b><small class="muted">${esc(tgRowSays(k, r, !!c))}</small></span></button>${
      r.on
        ? `<div class="tg-n"><div class="stp"><button data-act="tgStep" data-k="${k}" data-d="-1" aria-label="Less">${ic('minus')}</button><input class="inp" id="tgV-${k}" data-on="tgVal" data-k="${k}" inputmode="decimal" autocomplete="off" value="${esc(val)}" placeholder="${k === 'protein' ? 'Target' : ''}" aria-label="${TGT_NAME[k]}, ${TGT_UNIT[k]}"><button data-act="tgStep" data-k="${k}" data-d="1" aria-label="More">${ic('plus')}</button></div><small class="muted">${TGT_UNIT[k]}</small></div>`
        : ''
    }</div>`;
  }).join('')}</div>
  <p class="tiny muted" id="tgNote">${
    c
      ? `You see which days each was reached, and the run, on your Habits page. You are not sent the figure: steps and sleep reach you only if ${first} shares Recovery. ${c.kind === 'sample' ? first + ' is a sample client, so this is kept here and sent to nobody. ' : ''}`
      : (coached() ? 'These are your own: your coach is not told about them. ' : '') +
        'Steps and sleep come from a watch or phone you connect, or you can type them in. '
  }The usual figures are a starting point, not advice for a condition.</p>${n > 4 ? `<p class="tiny muted">Most people do best with two or three targets at a time.</p>` : ''}`;
}
/* the line under a row's name: what it is set to, or what switching it on would ask */
function tgRowSays(k, r, coach) {
  const how = {
    steps: 'From a watch or phone, or typed in',
    water: 'From the water ' + (coach ? 'they log' : 'you log'),
    move: 'Exercise logged, sessions and watch workouts',
    sleep: 'From a watch, or typed in',
    protein: 'From the food ' + (coach ? 'they log' : 'you log'),
    fibre: 'From the food ' + (coach ? 'they log' : 'you log'),
    train: 'A session, exercise logged or a watch workout',
  }[k];
  if (!r.on) return how;
  return k === 'train'
    ? r.x + (r.x === 1 ? ' time a week, on whichever days suit' : ' times a week, on whichever days suit')
    : k === 'protein' && !(r.v > 0)
      ? (coach ? 'Their' : 'Your') + ' protein target, every day'
      : targetText(k, r.v) + (k === 'sleep' ? ' a night' : ' a day');
}
A.tgFlip = ({ k }) => {
  if (!TGT || !TGT.rows[k]) return;
  TGT.rows[k].on = !TGT.rows[k].on;
  tgDraw();
};
A.tgStep = ({ k, d }) => {
  if (!TGT || !TGT.rows[k]) return;
  const r = TGT.rows[k],
    l = linkOf(k);
  if (k === 'train') r.x = Math.min(7, Math.max(1, (r.x || 3) + +d));
  else if (k === 'protein' && !(r.v > 0))
    r.v = cleanTarget(k, (P.t.p > 0 && !TGT.cid ? Math.round(P.t.p / 5) * 5 : 120) + +d * l.step);
  else r.v = cleanTarget(k, Math.max(l.min, (r.v || l.def) + +d * l.step));
  tgDraw();
};
I.tgVal = el => {
  const k = el.dataset.k;
  if (!TGT || !TGT.rows[k]) return;
  const v = num(el.value);
  if (k === 'train') TGT.rows[k].x = Math.min(7, Math.max(1, Math.round(v) || 1));
  else TGT.rows[k].v = k === 'protein' && !(v > 0) ? 0 : v > 0 ? v * (k === 'water' ? 1000 : 1) : TGT.rows[k].v;
  const s = el.closest('.tg-r') && el.closest('.tg-r').querySelector('.tg-s small');
  if (s)
    s.textContent = tgRowSays(
      k,
      { ...TGT.rows[k], v: k === 'train' ? 0 : cleanTarget(k, TGT.rows[k].v) || TGT.rows[k].v },
      !!TGT.cid,
    );
};
A.tgSave = async () => {
  if (!TGT) return;
  const t = today(),
    y = addDays(t, -1),
    on = TARGET_ROWS.filter(k => TGT.rows[k].on).length;
  if (!TGT.cid) {
    // the person's own: a target switched off simply goes, since nobody else counts its days
    P.habits = targetsMerge(tgMine(), TGT.rows, 'me', t, y)
      .map(h => cleanHabit({ ...h, src: 'me' }))
      .filter(h => h && !(TARGET_ROWS.includes(h.auto) && h.to && h.to < t))
      .slice(0, 14);
    TGT = null;
    saveProfile();
    closeSheet();
    // today is saved again, so a target already met is ticked at once, with its XP
    commitDay(await loadDay(t));
    render();
    return toast(!on ? 'Switched off.' : on === 1 ? 'Saved. It is on To do today.' : 'Saved. They are on To do today.');
  }
  const c = getClient(TGT.cid);
  if (!c) return;
  const list = targetsMerge(tgHabits(c), TGT.rows, 'coach', t, y).map(cleanHabit).filter(Boolean).slice(-20),
    sample = c.kind === 'sample';
  if (!sample && !(await pushAssign(c.uid, 'habits', { list }))) return;
  recOf(c.id).habits = list;
  saveCO();
  TGT = null;
  closeSheet();
  renderClient();
  toast(
    sample
      ? 'Saved. ' + c.name.split(' ')[0] + ' is a sample client, so it is kept here and sent to nobody.'
      : on
        ? 'Sent. They are on their To do today.'
        : 'Switched off.',
  );
};
