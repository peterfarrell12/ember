/* ================= building a phase by talking to Ember AI =================
   Round 3 of "Library with Ember AI: the plan" (https://claude.ai/artifact/GnQVWE3mwbimAa9gZXyqhR), approved by
   the owner on 6 December 2026. The Library's box and the Phases shelf open the phase editor (08vl-packages.js)
   with a phase already drafted, and the conversation stays at the top of the editor to ask for changes: what
   changed is listed and marked on the board, with Undo. phasetalk.js holds the rules.

   - Ember AI prepares and the coach decides: a new phase drafted here is not saved until the coach presses Save,
     and nobody is on it until it is assigned. A saved phase is changed as any change by hand is: a phase clients
     are on keeps the change as the coach's draft until Update for clients.
   - What is sent: the coach's words, the phase as it stands, and the titles of the coach's own lessons, workouts,
     forms and meal plans, with clients' names taken out of them (phaseLibrary). Nothing about any client.
   - It uses what the coach has by its number in that list, and writes a lesson, a habit, a note or a message in
     words the coach reads first. It never writes a form.
   - Each turn is one request against the day's allowance. */

/* ---------- the card a conversation lives in: phases here, forms in 08vu-formtalk.js ---------- */
const talkNew = () => ({ turns: [], hist: [], busy: false, t: '' });
/**
 * @param {any} T the conversation
 * @param {{ id: string, act: string, sub: string, busy: string, hints: string[], ph: string, note: string }} o
 *   act: the start of its actions' names (actSend, actHint, actAgain, actUndo)
 */
function talkCardHtml(T, o) {
  const t = T.turns[T.turns.length - 1],
    can = t && t.h != null && t.h === T.hist.length - 1 && !t.undone,
    said = T.busy
      ? `<div class="pt-ai busy" role="status"><span class="spinner"></span>${o.busy}</div>`
      : t
        ? `<div class="pt-ai ${t.err ? 'err' : ''} ${t.undone ? 'undone' : ''}" id="${o.id}Last" role="status">${esc(t.t)}${
            t.lines && t.lines.length
              ? `<ul>${t.lines.map(l => `<li>${esc(l)}</li>`).join('')}${t.more ? `<li>and ${t.more} more</li>` : ''}</ul>`
              : ''
          }${t.same ? '<p class="tiny muted">Nothing in it changed.</p>' : ''}${t.left ? `<p class="tiny muted">${esc(t.left)}</p>` : ''}${
            t.undone
              ? '<p class="tiny muted">Undone.</p>'
              : can || t.again
                ? `<div class="pt-acts">${can ? `<button class="link" data-act="${o.act}Undo">${t.first ? 'Undo the draft' : 'Undo'}</button>` : ''}${t.again ? `<button class="link" data-act="${o.act}Again">Try again</button>` : ''}</div>`
                : ''
          }</div>`
        : '',
    off = T.busy ? 'disabled' : '';
  return `<section class="card mp-talk"><div class="mp-talkh">${ic('spark')}<b>Ember AI</b><span class="tiny muted">${o.sub}</span></div>${said}
    <div class="chips pt-hints">${o.hints.map(s => `<button class="chip-b" data-act="${o.act}Hint" data-t="${esc(s)}" ${off}>${esc(s)}</button>`).join('')}</div>
    <div class="pt-box"><textarea class="inp" id="${o.id}In" rows="1" placeholder="${esc(o.ph)}" data-on="${o.act}In" aria-label="Ask Ember AI for a change" autocomplete="off" maxlength="${TALK_ASK_MAX}" ${off}>${esc(T.t)}</textarea>${ptMic('#' + o.id + 'In')}<button class="icon-btn solid pt-go" data-act="${o.act}Send" aria-label="Send to Ember AI" ${off}>${ic('send')}</button></div>
    <p class="tiny muted">${o.note}</p></section>`;
}
const talkGrow = el => {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
};
/* the words in a card's box, or '' with the box in focus when there are none */
function talkWords(id) {
  const el = /** @type {HTMLTextAreaElement} */ ($(id)),
    text = el ? el.value.trim() : '';
  if (text.length < 3) {
    if (el) el.focus();
    return '';
  }
  if (AI.dict) AI.dict.stop().catch(() => {});
  return text;
}

/* ---------- the phase's own ---------- */
const phTalk = ed => ed.talk || (ed.talk = { ...talkNew(), marks: new Set() });
const phMarked = id => !!(PKG.ed && PKG.ed.talk && PKG.ed.talk.marks.has(id));
/* what the coach has that a phase can use, in the order it is numbered for Ember AI */
function phHave() {
  const its = LIB.items || [],
    day = (t, name, items) => ({ t, name, its: items.map(x => ({ ...x, name: exn(x) })) });
  return {
    lessons: its
      .filter(pkgCanLesson)
      .slice(0, 80)
      .map(x => ({ id: x.id, t: x.title })),
    menus: its
      .filter(x => x.kind === 'menu')
      .slice(0, 30)
      .map(x => ({ id: x.id, t: x.title })),
    wos: Object.values(S.progs || {})
      .filter(p => p && p.days)
      .flatMap(p => p.days.filter(d => d.items.length).map(d => day(p.n + ': ' + d.n, d.n, d.items)))
      .concat(lbWos().map(w => day(w.n, w.n, w.items || [])))
      .filter(w => w.its.length)
      .slice(0, 60),
    // a health screening is not laid into a phase by Ember AI: it is the coach's to set
    forms: (FORMS || [])
      .filter(f => !f.arch && f.kind !== 'screen' && (f.qs || []).length)
      .map(f => ({ id: f.id, t: f.title || 'Form', qs: f.qs }))
      .concat(
        Object.entries(FORM_STARTERS)
          .filter(([k, f]) => k !== 'screen' && k !== 'daily' && f && (f.qs || []).length)
          .map(([k, f]) => ({ id: 'starter:' + k, t: f.title + " (Ember's starter)", qs: f.qs })),
      )
      .slice(0, 30)
      .map(f => ({ ...f, qs: clone(f.qs.slice(0, 30)) })),
  };
}
/* a workout written out, a line an exercise: the library's own where the name is one */
function phLine(s) {
  const x = calExLine(s),
    hit = x && exNamed(x.name);
  return hit ? { ...x, ex: hit.id, name: hit.n } : x;
}
function phTalkHtml() {
  const ed = PKG.ed;
  if (!ed || !ptOn()) return '';
  const has = ed.steps.length > 0;
  return `<div id="pkTalk" class="pk-talk">${talkCardHtml(phTalk(ed), {
    id: 'pkTalk',
    act: 'pkTalk',
    sub: has
      ? 'Ask for a change and it is made below, for you to check.'
      : 'Say what the phase is for and Ember AI lays it out below, for you to check.',
    busy: has ? 'Changing the phase' : 'Laying out the phase',
    hints: has
      ? ['A weigh-in every Monday', 'Add a check-in message each week', 'Make it two weeks longer']
      : [
          'A four-week start for new clients',
          'Six weeks back into training',
          'Four weeks of habits, light on training',
        ],
    ph: has ? 'Move the photos to the last day' : 'Four weeks for someone new: a lesson every second day',
    note: `Sent to Ember AI: your words, this phase, and the titles of your lessons, workouts, forms and meal plans. Nothing about any client.${ed.id ? '' : ' Nothing is saved until you save the phase.'}`,
  })}</div>`;
}
/* the card on its own, while Ember AI is working: what is being typed below is left alone */
function phTalkDraw() {
  const box = $('#pkTalk');
  if (box) box.outerHTML = phTalkHtml();
}
I.pkTalkIn = el => {
  if (PKG.ed) phTalk(PKG.ed).t = el.value;
  talkGrow(el);
};
A.pkTalkSend = () => {
  const t = talkWords('#pkTalkIn');
  if (t) phSay(t);
};
A.pkTalkHint = ({ t }) => phSay(t);
A.pkTalkAgain = () => {
  const T = PKG.ed && phTalk(PKG.ed),
    t = T && T.turns[T.turns.length - 1];
  if (!t || !t.again) return;
  T.turns.splice(-2, 2);
  phSay(t.again);
};
A.pkTalkUndo = () => {
  const ed = PKG.ed,
    T = ed && phTalk(ed),
    t = T && T.turns[T.turns.length - 1];
  if (!t || t.h == null || t.h !== T.hist.length - 1 || t.undone) return;
  Object.assign(ed, T.hist.pop());
  t.undone = 1;
  T.marks = new Set();
  if (t.first) ed.ai = 0;
  pkgDraw();
  pkgFoot();
};
/* one turn: the phase in the editor, drafted or changed */
async function phSay(text) {
  const ed = PKG.ed;
  if (!ed || !ptOn()) return;
  const T = phTalk(ed);
  if (T.busy) return;
  pkgKeep();
  const ask = String(text).trim().slice(0, TALK_ASK_MAX);
  T.turns.push({ who: 'me', t: ask });
  T.busy = true;
  T.t = '';
  phTalkDraw();
  try {
    await formsLoad().catch(() => {});
    const have = phHave(),
      first = !ed.steps.length,
      sent = phaseKeep(ed),
      r = phaseTalkCheck(
        await AI.sample.json(
          [
            'phase_talk',
            {
              ask,
              talk: talkHistory(T.turns.slice(0, -1), 'Coach'),
              phase: first ? 'none' : phaseOut(sent, pkgTitleOf),
              library: phaseLibrary(
                have,
                clientList()
                  .filter(c => c.kind !== 'sample')
                  .map(c => c.name),
              ),
              tone: coTone() || '',
            },
          ],
          { cache: false, modelTier: 'default' },
        ),
      );
    if (PKG.ed !== ed || !$('#pkB')) return; // the editor was closed while it was being written
    if (!r) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
    if ('q' in r) T.turns.push({ who: 'ai', t: r.q });
    else {
      pkgKeep(); // the name and the promise may have been typed meanwhile
      const before = phaseKeep(ed);
      // Ember AI's numbers are the steps it was sent: one changed by hand meanwhile would be put back
      if (JSON.stringify(before.steps) !== JSON.stringify(sent.steps))
        throw Object.assign(new Error('changed'), { code: 'phase_moved' });
      const next = phaseIn(r, before, have, { ask, line: phLine });
      if (!next.steps.length) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
      const { left, ...now } = next,
        d = phaseDiff(before, now, pkgTitleOf);
      Object.assign(ed, now);
      if (first && !ed.id) ed.ai = 1;
      T.hist.push(before);
      T.marks = new Set(first ? [] : d.marks);
      PKG.at = null;
      const big = JSON.stringify(pkgBodyOf(ed)).length > PKG_BODY_MAX;
      T.turns.push({
        who: 'ai',
        t: r.say || (first ? 'Here is a first draft of the phase.' : 'Done.'),
        lines: first ? [] : d.lines,
        more: first ? 0 : d.more,
        left: [phaseLeft(left), big ? 'It is now too much for one phase to hold. Undo, or take some of it out.' : '']
          .filter(Boolean)
          .join(' '),
        h: T.hist.length - 1,
        first,
        same: !first && !d.lines.length,
      });
    }
  } catch (e) {
    if (PKG.ed !== ed || !$('#pkB')) return;
    T.turns.push({
      who: 'ai',
      t:
        e && e.code === 'phase_moved'
          ? 'You changed the phase while Ember AI was working, so its answer was put aside. Try again.'
          : aiError(e),
      err: 1,
      again: ask,
    });
  }
  T.busy = false;
  pkgDraw();
  pkgFoot();
  asPoke();
}
/* from the Library's box: the editor opens with the phase already being laid out */
function phStart(text) {
  closeAll();
  pkgEditor({ id: '', title: '', body: { about: '', every: 2, steps: [] } });
  phSay(text);
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !(e.target instanceof HTMLElement)) return;
  const act = { pkTalkIn: 'pkTalkSend', feTalkIn: 'feTalkSend' }[e.target.id];
  if (!act) return;
  e.preventDefault();
  A[act]();
});
