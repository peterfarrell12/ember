/* ---------- Ember on Apple Watch: what the app tells the watch, and what comes back ----------
   The rules and the bridge are in watch.js; the watch app itself is Swift (web/ios/App/EmberWatch). This file
   gathers what the app knows (wtInput), hands it over whenever the session changes or the screen is redrawn
   (wtSync), and lays what the watch sent into the session and the diary (wtTake). In a browser, on Android
   and in the device-only tests none of it runs.

   The watch is given today's session, the one under way and the day's quick logging (water, the habits that
   can be ticked, the fast, the last weigh-in, and for its face calories against the budget and the streak:
   wtDay), nothing else. A session run for a client is the
   coach's screen and is not sent. Nothing here reads Strava or WHOOP, and nothing goes to Ember AI. */
const wtHere = () => watchOn() && !DEMO && !LENS && S.ready && P && P.onboarded && guided();

/* an exercise of the session as the watch shows it */
function wtItem(it) {
  const rp = parseReps(it.t.reps),
    g = exg(it.ex);
  return {
    ex: it.ex,
    n: exn(it.ex),
    reps: it.t.reps,
    rest: it.t.rest,
    ss: it.t.ss,
    tip: it.tip,
    hi: rp.hi,
    u: rp.u,
    wt: (!['cond', 'mobility'].includes(g) && rp.u === 'reps') || it.sets.some(s => s.w !== '' && s.w != null),
    sets: it.sets,
  };
}

/* what the watch has sent that the app has taken in, and the sessions from it already written */
const wtMem = () => LS.get('ember:wt') || { start: 0, ack: 0, done: [] };

/* the day's quick logging: what a widget's To do row can tick is what the watch can tick */
function wtDay() {
  const tk = today(),
    d = S.days[tk] || newDay(tk),
    m = wtMem(),
    f = P.fast || {},
    lw = P.wts.length ? P.wts[P.wts.length - 1] : null;
  let rows = [],
    st = { count: 0, todayDone: false };
  try {
    rows = wgTodo(tk).rows.filter(r => r.id && r.k !== 'open');
  } catch (e) {}
  try {
    st = streak();
  } catch (e) {}
  return {
    d: tk,
    eaten: totals(d).k,
    target: budget(d), // the figure Today shows: exercise raises it only where a coach has set that
    streak: st.count,
    kept: !!st.todayDone,
    water: d.w,
    waterT: P.t.w,
    habits: rows,
    fast: { on: !!(f.on && f.start), start: f.start || 0, goal: f.goal || 16 },
    kg: lw ? lw.kg : P.kg || 0,
    ack: m.q ? m.q.n : 0,
    ackAt: m.q ? m.q.at : 0,
  };
}

/* a weigh-in from the wrist, written as the weigh-in sheet writes it (A.saveWeight) */
async function wtWeigh(d, kg) {
  if (d > today()) return;
  const had = P.wts.some(w => w.d === d);
  P.wts = P.wts
    .filter(w => w.d !== d)
    .concat([{ d, kg }])
    .sort((a, b) => (a.d < b.d ? -1 : 1))
    .slice(-1500);
  P.kg = P.wts[P.wts.length - 1].kg;
  if (!had) {
    P.st.weigh++;
    grant(10, 0, d === today() ? await loadDay(d) : null, 'Weigh-in');
  }
  checkMilestones();
  commitDay(await loadDay(today()));
}
let wtWas = 0, // the session last shown to the watch, so that its ending can be said
  wtEnded = null;

function wtInput() {
  const m = wtMem();
  if (WK && !WK.client) {
    wtWas = WK.start;
    wtEnded = null;
    return {
      on: true,
      live: {
        start: WK.start,
        name: WK.name,
        kind: WK.kind,
        progId: WK.progId,
        pd: WK.pd,
        timer: WK.timer,
        items: WK.items.map(wtItem),
        ack: m.start === WK.start ? m.ack : 0,
      },
      day: wtDay(),
    };
  }
  if (wtWas) {
    // it ended on the phone: finished and written, or discarded
    wtEnded = { start: wtWas, kept: !(wkGone && wkGone.start === wtWas) };
    wtWas = 0;
  }
  const p = WK ? null : activeProg(),
    at = p ? P.prog.at % p.days.length : -1,
    d = p ? p.days[at] : null;
  return {
    on: true,
    plan: d && d.items.length ? { name: d.n, progId: p.id, pd: at, items: d.items.map(mkItem).map(wtItem) } : null,
    ended: wtEnded,
    day: wtDay(),
  };
}

/* what the watch sent joins the session the app holds, or the diary when the session was the watch's own */
let wtBusy = false,
  wtAgain = false;
async function wtTake() {
  if (!wtHere()) return;
  if (wtBusy) return void (wtAgain = true);
  wtBusy = true;
  try {
    const evs = await watchDrain();
    let m = wtMem(),
      touched = false;
    for (const ev of evs) {
      if (QUICK.includes(ev.k)) {
        // logged on the wrist outside a session: it joins the diary as a tap on a widget does
        if (!quickFresh(m.q, ev)) continue;
        if (ev.k === 'weigh') await wtWeigh(ev.d, ev.kg);
        else await wgApply([quickAction(ev)]);
        m = { ...wtMem(), q: { n: ev.n, at: ev.at } };
        LS.set('ember:wt', m);
        touched = true;
        continue;
      }
      // an event the app has taken in already, sent twice by the phone, is passed over
      if (m.start === ev.start && ev.n <= m.ack) continue;
      const here = WK && !WK.client && WK.start === ev.start;
      if (ev.k === 'start' && !WK) {
        // started on the wrist: the app takes up the same session, so either can carry on with it
        const p = activeProg(),
          d = p && p.id === ev.progId ? p.days[ev.pd] : null;
        if (d && d.items.length) {
          WK = {
            name: d.n,
            start: ev.start,
            kind: 'train',
            progId: p.id,
            pd: ev.pd,
            client: '',
            items: d.items.map(mkItem),
            pain: 0,
            rpe: 7,
            timer: null,
          };
          touched = true;
        }
      } else if (ev.k === 'set' && here) {
        if (applySet(WK, ev)) touched = true;
      } else if (ev.k === 'rest' && here) {
        WK.timer = applyRest(ev);
        touched = true;
      } else if (ev.k === 'discard' && here) {
        wkGone = WK;
        WK = null;
        touched = true;
      } else if (ev.k === 'done') {
        const once = doneOnce(m.done, ev.start);
        if (once.fresh) {
          m.done = once.list;
          const wk = fromWatch(ev, id => !!(EXS[id] || TR.cx[id]));
          if (wk) {
            // the phone's own copy of it carries what was typed there (a note for the coach, how hard it was)
            if (here) {
              WK.items = wk.items;
              if (wk.hurt) WK.hurt = 1;
            }
            LS.set('ember:wt', { ...m, start: ev.start, ack: ev.n });
            const when = finishedAt(ev, ms => dkey(new Date(ms)));
            await A.wkFinish({ wt: { wk: here ? WK : wk, date: when.date, dur: when.dur, hr: when.hr, hx: when.hx } });
            m = wtMem();
            touched = true;
          }
        }
      }
      m = { ...m, start: ev.start, ack: ev.n };
      LS.set('ember:wt', m);
    }
    if (touched) {
      saveDraft();
      if (WK && $('#wkBody')) {
        renderPlayer();
        wkClock();
      } else render();
    }
  } catch (e) {}
  wtBusy = false;
  if (wtAgain) {
    wtAgain = false;
    wtTake();
  }
}

let wtDue = true, // collect before the first hand-over, and again each time the app comes back to the front
  wtTimer = 0;
function wtSync() {
  if (!wtHere()) return;
  clearTimeout(wtTimer);
  wtTimer = setTimeout(async () => {
    if (!wtHere()) return;
    try {
      watchListen(wtTake);
      if (wtDue) {
        wtDue = false;
        await wtTake();
      }
      await watchPut(watchPayload(wtInput()));
    } catch (e) {}
  }, 150);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  wtDue = true;
  wtSync();
});
