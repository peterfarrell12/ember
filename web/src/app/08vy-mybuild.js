/* ================= a person's own programme, in the coach's builder =================
   Peter, 10 December 2026: an everyday user making their own programme should get the builder coaches have
   (groups for supersets and circuits, set types, AMRAP, EMOM and For time, tempo and reps in reserve, finishers,
   blocks), not the older sheet. With an account and outside the coach view, "Make my own", "Change by hand" after
   Ember AI drafts one, and Edit on a programme of their own open the Library's builder (lbBuilder in
   08vn-library.js) as a page under Fitness, tab `pbuild`, with a way back to Fitness.

   The same builder, minus what is a coach's: no folders, tags, demo videos, per-client switches, Assign or
   sending the change to clients, and wording that says "you" where it says "your client" (lbMe()). It saves as
   the person works (08vw-autosave.js, builder `lb`) and Done goes back to Fitness; a new programme saved while
   none is under way is started, which asks for its training days as starting one always does. The programme is
   kept where a person's programmes always were (S.progs, saveProg), and nothing new is stored or sent: Ember AI
   beside it is the same conversation as "Build one for me", one request of the day's allowance a turn.
   The device-only tests keep the older sheet (openEditor in 07-train.js). */

/* the builder is open on a person's own programme */
const lbMe = () => !!(LB.ed && LB.ed.me);
/* the builder's wide layout: the coach's frame on a coach's computer, the everyday app's on a person's */
const lbDesk = () => (lbMe() ? meDesk() : coDesk());
const myBuildOn = () => guided() && !isCoach() && !isGym();

function myBuildStart(p) {
  closeAll();
  LB.ed = { kind: 'prog', me: 1, p };
  LB.fd = 0;
  LB.det = 0;
  pbStart(LB.ed); // a programme in blocks opens on its first
  PE = { kind: 'prog', p: LB.ed.p }; // the exercise sheet, the blocks and the progression card work on PE
  if (asOn()) asStart('lb');
  if (S.tab !== 'pbuild') A.tab({ tab: 'pbuild' });
  else render();
  const m = $('#main');
  if (m) m.scrollTop = 0;
}
/* the page: the builder while one is open, else Fitness (a reload, or Back after it closed) */
function viewMyBuild() {
  if (!lbMe()) {
    S.tab = 'train';
    return viewTrainNew();
  }
  return `<div class="pb-me">${lbBuilder()}</div>`;
}
/* closing it: back to Fitness, and a new programme with nothing under way is started */
function myBuildEnd(id, changed) {
  LB.ed = null;
  PE = null;
  LB.open = '';
  if (changed && id && S.progs[id] && !activeProg()) return A.progUse({ id });
  S.tab = 'train';
  render();
  if (changed && id) asUndoToast('Programme saved.');
}

{
  const pNew = A.progNew,
    pEdit = A.progEdit,
    done = A.lbEdDone,
    save = A.lbEdSave,
    cancel = A.lbEdCancel,
    toTab = A.tab;
  A.progNew = d =>
    myBuildOn() ? myBuildStart({ id: '', n: '', about: '', days: [{ n: 'Day 1', focus: '', items: [] }] }) : pNew(d);
  A.progEdit = d => (myBuildOn() && d && S.progs[d.id] ? myBuildStart(clone(S.progs[d.id])) : pEdit(d));
  A.lbEdDone = async d => {
    if (!lbMe()) return done(d);
    const id0 = LB.ed.p.id,
      r = await asDone();
    myBuildEnd(LB.ed ? LB.ed.p.id || id0 : id0, r.changed);
  };
  A.lbEdSave = d => {
    if (!lbMe()) return save(d);
    if (asFor('lb')) return A.lbEdDone(d);
    // a draft from Ember AI, kept: the coach's save checks and writes it, then this goes back to Fitness
    const ed = LB.ed;
    save(d);
    if (!LB.ed) myBuildEnd(ed.p.id, true);
  };
  A.lbEdCancel = d => {
    if (!lbMe()) return cancel(d);
    LB.ed = null;
    PE = null;
    A.tab({ tab: 'train' });
  };
  /* leaving the page by a tab: what was typed is saved first (08vw-autosave.js), then the builder lets go */
  A.tab = (d, el, e) => {
    const was = S.tab === 'pbuild' && lbMe();
    const out = toTab(d, el, e);
    if (was)
      Promise.resolve(out).then(() => {
        if (S.tab !== 'pbuild' && lbMe()) {
          LB.ed = null;
          PE = null;
        }
      });
    return out;
  };
}
