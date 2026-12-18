/* A break the coach sets for a client (Clients round two, E): from a first day to a last, thirteen weeks at most,
   with a reason kept for the coach alone. While it runs:
    - the check-ins that fall due inside it are excused, as the coach excuses one week (08va-excuse.js), so the
      client is not asked and the server's round sends nothing those weeks;
    - their programme holds (progHeld on the client's side), so nothing is planned or counted as missed;
    - Ember does not count them as quiet or behind (attnOf), the light is not drawn, and the coach's rules leave
      them alone (occasion in automations.js reads the same dates);
    - it ends by itself on its last day: nothing has to be switched back.
   The client is sent the two dates only (coach_assign part 'brk') and reads one line in their coach's box;
   the reason and the note never leave the coach's record (rec.brk = { from, to, why, note, at, wks }).
   A sample client's break stays on this device. */
const BRK_NOTE_MAX = 120;

/* the break the coach set, if any, as it stands today */
const brkOf = c => (c && coMeta(c.id).brk) || null;
const brkOnFor = c => !!c && c.kind !== 'me' && breakNow(brkOf(c), today()) === 'on';
/* who can be given one: a client of the coach's, not the coach themselves, not archived, and with an account
   still sharing (a break sent to someone who stopped sharing would sit unread) or a sample */
const brkCan = c =>
  !!c &&
  guided() &&
  c.kind !== 'me' &&
  !c.self &&
  !coArchived(c) &&
  (c.kind === 'sample' || c.kind === 'manual' || (c.kind === 'live' && !!c.link && !c.paused));

/* ---------- the sheet ---------- */
const BRK = { id: '', why: 'away' };
A.brkOpen = ({ id }) => {
  const c = clientList().find(x => x.id === (id || CC));
  if (!c) return;
  const b = brkOf(c),
    now = b ? breakNow(b, today()) : '',
    first = esc(c.name.split(' ')[0]);
  BRK.id = c.id;
  BRK.why = (b && b.why) || 'away';
  const from = b && now !== 'over' ? b.from : today(),
    to = b && now !== 'over' ? b.to : addDays(today(), 6);
  openSheet(
    `${sh(b && now !== 'over' ? 'Their break' : 'A break for ' + c.name.split(' ')[0])}<div class="sheet-b stack" id="brkSheet">
      ${b && now !== 'over' ? `<div class="banner" id="brkNow">${ic('clock')}<span>${now === 'on' ? first + ' is on a break until ' + esc(lifeDay(b.to)) : 'A break from ' + esc(lifeDay(b.from)) + ' to ' + esc(lifeDay(b.to))}.</span></div>` : ''}
      <div class="grid2 brk-dates"><label class="f">First day<input class="inp" id="brkFrom" type="date" value="${from}" min="${today()}" max="${addDays(today(), BREAK_AHEAD_DAYS)}" data-on="brkDates"></label><label class="f">Last day<input class="inp" id="brkTo" type="date" value="${to}" min="${today()}" data-on="brkDates"></label></div>
      <div class="stack" style="gap:6px"><span class="small muted">Why, for you</span><div class="chips" id="cbrWhy">${Object.entries(
        CO_BREAK_WHY,
      )
        .map(
          ([k, l]) =>
            `<button class="chip-b" data-act="brkWhy" data-k="${k}" aria-pressed="${BRK.why === k}">${esc(l)}</button>`,
        )
        .join('')}</div></div>
      <label class="f">A note for you (optional)<input class="inp" id="brkNote" maxlength="${BRK_NOTE_MAX}" value="${esc((b && b.note) || '')}" placeholder="Back from Lanzarote on the 3rd" autocomplete="off"></label>
      <div class="card stack brk-what" id="brkWhat" style="gap:6px">${brkWhatHtml(c, from, to)}</div>
      <p class="tiny muted">${first} sees the two dates and nothing else: never the reason or your note.${typeof termOf === 'function' && termOf(c) ? ' Their fee is not changed: change it under Term and fee if you agreed to.' : ''}</p>
    </div>
    <div class="sheet-f">${b && now === 'on' ? `<button class="btn ghost" data-act="brkEnd" data-id="${c.id}">End it today</button>` : b && now === 'soon' ? `<button class="btn ghost" data-act="brkEnd" data-id="${c.id}">Take it back</button>` : '<button class="btn ghost" data-act="close">Cancel</button>'}<button class="btn ember" data-act="brkGo" data-id="${c.id}">${b && now !== 'over' ? 'Save the change' : 'Set the break'}</button></div>`,
  );
};
/* what happens, in plain words, for the dates chosen */
function brkWhatHtml(c, from, to) {
  const err = breakCheck({ from, to }, today());
  if (err) return `<p class="small" id="brkErr" style="color:var(--bad)">${esc(err)}</p>`;
  const wks = brkWeeksFor(c, from, to),
    n = daysBetweenKeys(from, to) + 1;
  return `<b class="small">${n} day${n === 1 ? '' : 's'}, ${esc(lifeDay(from))} to ${esc(lifeDay(to))}</b>
    <span class="small">${wks.length ? wks.length + ' check-in' + (wks.length === 1 ? ' is' : 's are') + ' not asked for' : 'No check-in falls in it'}. Their programme holds where it is.</span>
    <span class="small">You are not told they have gone quiet, and your rules leave them alone. Habits you set carry on as usual, so pause one yourself if it should stop too. It ends by itself after ${esc(lifeDay(to))}, and your To do reminds you two days before.</span>`;
}
const daysBetweenKeys = (a, b) => Math.round((pdate(b).getTime() - pdate(a).getTime()) / 864e5);
/* the weeks whose check-in falls inside the dates: only for a weekly check-in the coach set */
function brkWeeksFor(c, from, to) {
  // a sample client checks in on Sundays (chCkDay); a real one by the check-in the coach set
  const r = c.kind === 'sample' ? { wd: 6, every: 1, qs: [1] } : coMeta(c.id).ck;
  if (!r || !r.qs || !r.qs.length || Array.isArray(r.days)) return [];
  return breakWeeks(dueDays(schedOf(ckSchedOf(r)), from, to));
}
I.brkDates = () => {
  const c = clientList().find(x => x.id === BRK.id),
    w = $('#brkWhat');
  if (c && w) w.innerHTML = brkWhatHtml(c, $('#brkFrom').value, $('#brkTo').value);
};
A.brkWhy = ({ k }) => {
  BRK.why = k;
  document
    .querySelectorAll('#cbrWhy [data-act="brkWhy"]')
    .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
};
/* the excused weeks: the ones this break made are marked, so ending it takes back only those */
function brkExcPut(rec, wks, why) {
  const mine = new Set(((rec.brk && rec.brk.wks) || []).filter(p => p >= ckWeek()));
  rec.exc = (rec.exc || []).filter(x => x && !mine.has(x.p));
  for (const p of wks)
    if (!rec.exc.some(x => x.p === p)) rec.exc.push({ p, why: ('Break: ' + why).slice(0, 80), at: Date.now() });
  rec.exc = rec.exc.filter(x => excWeeks([x]).length).slice(-EXC_KEEP);
}
async function brkSave(c, b) {
  const rec = recOf(c.id),
    before = { brk: rec.brk ? { ...rec.brk } : null, exc: (rec.exc || []).slice() },
    back = () => {
      rec.brk = before.brk;
      rec.exc = before.exc;
    };
  if (b) {
    const wks = brkWeeksFor(c, b.from, b.to);
    brkExcPut(rec, wks, CO_BREAK_WHY[b.why] || '');
    rec.brk = { ...b, wks, at: Date.now() };
  } else {
    brkExcPut(rec, [], '');
    rec.brk = null;
  }
  if (c.kind === 'live') {
    if (!(await ckExcSend(c))) return (back(), false);
    if (!(await pushAssign(c.uid, 'brk', b ? { from: b.from, to: b.to } : { from: '', to: '' })))
      return (back(), false);
  }
  if (!rec.brk) delete rec.brk;
  saveCO();
  return true;
}
A.brkGo = async ({ id }, el) => {
  const c = clientList().find(x => x.id === id);
  if (!c) return;
  const from = $('#brkFrom').value,
    to = $('#brkTo').value,
    err = breakCheck({ from, to }, today());
  if (err) return toast(err);
  if (el) el.disabled = true;
  const ok = await brkSave(c, {
    from,
    to,
    why: CO_BREAK_WHY[BRK.why] ? BRK.why : 'other',
    note: (($('#brkNote') || {}).value || '').trim().slice(0, BRK_NOTE_MAX),
  });
  if (el) el.disabled = false;
  if (!ok) return;
  closeSheet();
  brkRedraw();
  toast(
    c.name.split(' ')[0] +
      (from <= today() ? ' is on a break until ' : "'s break is set, to ") +
      lifeDay(to) +
      (c.kind === 'sample' ? '. Sample: kept on this device.' : '.'),
  );
};
A.brkEnd = async ({ id }) => {
  const c = clientList().find(x => x.id === id);
  if (!c) return;
  const b = brkOf(c),
    now = b && breakNow(b, today());
  if (!b) return;
  // a break under way ends yesterday, so today they are back; one not started yet goes
  const ok =
    now === 'on'
      ? b.from >= today()
        ? await brkSave(c, null)
        : await brkSave(c, { from: b.from, to: addDays(today(), -1), why: b.why, note: b.note })
      : await brkSave(c, null);
  if (!ok) return;
  closeSheet();
  brkRedraw();
  toast(
    c.name.split(' ')[0] + (now === 'on' ? "'s break is over. Check-ins pick up again." : "'s break is taken back."),
  );
};
function brkRedraw() {
  if (typeof renderClient === 'function' && $('#ccBody')) renderClient();
  if (typeof render === 'function') render();
}

/* ---------- the coach's To do: two days before it ends, and once they are back ---------- */
function brkQueueRows(c) {
  const b = brkOf(c),
    e = b ? breakEnding(b, today()) : '';
  if (!e || coArchived(c)) return [];
  const first = c.name.split(' ')[0];
  return [
    {
      id: 'brk:' + c.id + ':' + e + ':' + b.to,
      pri: e === 'back' ? 31 : 27,
      c,
      tone: 'gold',
      what: e === 'back' ? first + ' is back from their break' : 'Break ends ' + inDate(b.to),
      why:
        e === 'back'
          ? 'A word to welcome them back, and what this week looks like'
          : 'A good moment to agree what their first week back looks like',
      go: e === 'back' ? 'Message' : 'Open',
      act: e === 'back' ? `data-act="chat" data-id="${c.id}"` : `data-act="brkOpen" data-id="${c.id}"`,
    },
  ];
}

/* ---------- the client's side: one line in their coach's box ---------- */
const myBreak = () => (P.co && P.co.brk && P.co.brk.from && P.co.brk.to ? P.co.brk : null);
const myBreakOn = () => !!myBreak() && breakNow(myBreak(), today()) === 'on';
function myBreakStrip() {
  const b = myBreak(),
    who = (CG.coach && CG.coach.coach_name) || 'Your coach';
  return `<div class="banner" id="brkStrip">${ic('clock')}<span>On a break until ${esc(lifeDay(b.to))}, agreed with ${esc(who)}. Your check-ins pick up after it, and your programme carries on where you left off.</span></div>`;
}
