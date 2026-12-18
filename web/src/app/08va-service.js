/* Your service (Clients, B3): a coach's own figures on Coach Command, for any coach, in a team or alone: check-ins
   answered within 48 hours, messages answered within a day, the usual time to answer, and days from joining to a
   first check-in (serviceLines in firstdays.js). Counted by the database (coach_service_figures) exactly as a
   team's figures are, so a coach in a team reads the same as the owner does. The coach's own; nobody is named, and
   nothing is compared with anyone else. Drawn only with an account and a real client behind it, and never in the
   phone app's Home with no room for it (it is one of the cards the coach can hide or move). */
const SVC = { days: 28, f: null, at: 0, busy: false, failed: false };
async function svcLoad(force) {
  if (SVC.busy || !guided() || !coachingOn()) return;
  if (!force && SVC.f && Date.now() - SVC.at < 5 * 60e3) return;
  SVC.busy = true;
  try {
    SVC.f = await (await cgApi()).serviceFigures(SVC.days);
    SVC.failed = false;
  } catch (e) {
    SVC.failed = true;
  }
  SVC.at = Date.now();
  SVC.busy = false;
  if ($('#svcCard') || S.tab === 'dash' || S.tab === 'clients') render();
}
function svcCard() {
  if (!guided() || !coachingOn() || !(CG.clients || []).some(l => l.status === 'active' && l.client_id !== l.coach_id))
    return '';
  if (!SVC.f || Date.now() - SVC.at > 5 * 60e3) setTimeout(() => svcLoad(false), 0);
  const lines = serviceLines(SVC.f),
    seg = [7, 28, 90]
      .map(
        d =>
          `<button data-act="svcDays" data-d="${d}" aria-pressed="${SVC.days === d}">${d === 7 ? '7 days' : d === 28 ? '4 weeks' : '90 days'}</button>`,
      )
      .join('');
  const body = lines.length
    ? lines
        .map(
          l =>
            `<div class="svc-r"><span class="grow"><span class="small">${esc(l.label)}</span><span class="tiny muted" style="display:block">${esc(l.sub)}</span></span>${l.value ? `<b class="tn">${esc(l.value)}</b>` : ''}</div>`,
        )
        .join('')
    : `<p class="small muted">${SVC.f ? 'Nothing to count in this period yet.' : SVC.failed ? 'Your figures could not be read just now.' : 'Counting…'}</p>`;
  return `<section class="card svc-card" id="svcCard" data-tour="dash.service"><div class="between"><h2>Your service</h2><div class="seg svc-seg">${seg}</div></div>${body}<p class="tiny muted">Counted by Ember from your own clients, the way a team's figures are. Nobody is compared with anyone.</p></section>`;
}
A.svcDays = ({ d }) => {
  SVC.days = [7, 28, 90].includes(+d) ? +d : 28;
  SVC.f = null;
  svcLoad(true);
  render();
};
