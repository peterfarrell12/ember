/* "Getting started", for a new client (rules: startSteps in firstdays.js): one row leading their coach's box for
   their first fortnight, with what their coach sent laid out as a short list. It only points at what the app
   already holds (the welcome, the consultation, an offer of targets or a programme, training days, a watch, the
   day their check-in falls); each step opens the screen that was already there. Nothing is stored but which
   steps were ever seen and whether the list is open, on the device; nothing is sent to the coach or to Ember AI.
   Never for a coach as their own client, someone without a coach, or a paused link. With an account only. */
const GS_KEY = 'ember:gs';
const gsHad = () => {
  const v = LS.get(GS_KEY);
  return v && typeof v === 'object' ? v : {};
};
function gsFacts() {
  if (!guided() || !coached() || cgOwn(CG.coach) || S.date !== today()) return null;
  const day = firstDay({ accepted: String(CG.coach.accepted_at || '').slice(0, 10), today: today() });
  if (!day) return null;
  const co = P.co || {},
    of = P.offer || {},
    had = gsHad(),
    now = {
      welcome: !!(P.coachMsg && P.coachMsg.t),
      targets: !!of.t,
      prog: !!(of.prog && of.prog.p && !(of.prog.on > today())),
    };
  // an offer or a welcome that has been answered is gone from the profile: remember it was there
  let seen = false;
  for (const k of Object.keys(now))
    if (now[k] && !had[k]) {
      had[k] = 1;
      seen = true;
    }
  if (seen) LS.set(GS_KEY, had);
  const due = ckNextDue(),
    f = P.ckForm;
  return {
    day,
    has: {
      welcome: !!had.welcome,
      consult: !!(co.consult && co.consult.form),
      targets: !!had.targets,
      prog: !!had.prog,
      days: !!(P.prog && !now.prog),
      devices: true,
      checkin: !!(f && f.qs && f.qs.length),
    },
    done: {
      welcome: !now.welcome,
      consult: !!(co.consult && P.consultSent === co.consult.v),
      targets: !now.targets,
      prog: !now.prog,
      days: !!(P.plan && P.plan.days && P.plan.days.length),
      devices: !!P.wear || hkOn() || whOn(),
    },
    checkinDay: due ? niceDate(due.date) : '',
  };
}
const GS_ICON = {
  welcome: 'chat',
  consult: 'edit',
  targets: 'fork',
  prog: 'dumbbell',
  days: 'cal',
  devices: 'pulse',
  checkin: 'clock',
};
/* the row in the coach's box */
// eslint-disable-next-line no-unused-vars -- drawn in the coach's box (03b-home.js)
function gsCard() {
  const f = gsFacts();
  if (!f) return '';
  const g = startSteps(f);
  if (!g.next) return '';
  const open = !!LS.get('ember:gsOpen'),
    who = esc(CG.coach.coach_name || 'your coach');
  return `<section class="card stack gs-box" id="gsCard"><div class="between"><div><div class="tiny muted">Your first fortnight with ${who}</div><h2>Getting started</h2></div><button class="link" data-act="gsFlip" aria-expanded="${open}">${g.left} to do · ${open ? 'Hide' : 'See all'}</button></div>
    <button class="gs-next" data-act="gsGo" data-k="${g.next.k}"><span class="gs-i">${ic(GS_ICON[g.next.k] || 'check')}</span><span class="grow" style="min-width:0"><b>${esc(g.next.label)}</b>${g.next.sub ? `<small class="muted" style="display:block">${esc(g.next.sub)}</small>` : ''}</span>${ic('chev-r')}</button>
    ${
      open
        ? `<div class="gs-rest">${g.steps
            .map(s =>
              s.done || s.k === 'checkin'
                ? `<span class="gs-r done">${ic(s.done ? 'check' : 'clock')}<span>${esc(s.label)}${s.k === 'checkin' && s.sub ? ' · ' + esc(s.sub) : ''}</span></span>`
                : `<button class="gs-r" data-act="gsGo" data-k="${s.k}">${ic(GS_ICON[s.k] || 'check')}<span>${esc(s.label)}</span></button>`,
            )
            .join('')}</div>`
        : ''
    }</section>`;
}
A.gsFlip = () => {
  LS.set('ember:gsOpen', LS.get('ember:gsOpen') ? 0 : 1);
  render();
};
A.gsGo = ({ k }) => {
  const at = sel => {
    const el = $(sel);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return !!el;
  };
  if (k === 'welcome') return at('#fromCoach');
  if (k === 'consult') return A.cgCheckin({ kind: 'consult' });
  if (k === 'targets' || k === 'prog')
    return at('#coBox [data-act="cgOfferYes"][data-k="' + (k === 'prog' ? 'prog' : 't') + '"]');
  if (k === 'days') return A.calSet();
  if (k === 'devices') return A.openConnections();
};
