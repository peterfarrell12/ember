/* ================= changing a form by talking to Ember AI =================
   Round 3 of "Library with Ember AI: the plan" (approved by the owner 6 December 2026), and with it the one-shot
   sheet the form builder had. The box on the Forms page, or a form asked for in the Library's box, opens the
   builder with a form already drafted; the conversation stays at the top of the builder to ask for changes. What
   changed is listed and marked, with Undo. formtalk.js holds the rules.

   - A form drafted or changed by Ember AI is not saved until the coach saves it, and reaches a client only when it
     is set for them, as before.
   - What is sent: the coach's words, the form's title, questions, kinds and choices, and the coach's writing style.
     Never a client's name or an answer. A question's section, what it fills in the profile and when it is asked
     are not sent, and stay with the question.
   - A health screening is never drafted or changed by Ember AI: its wording is for the coach and their insurer. */

/* kept apart from the form itself, which is saved whole */
const FTALK = new WeakMap();
const feTalk = f => FTALK.get(f) || (FTALK.set(f, talkNew()), FTALK.get(f));
const feAsked = f => f.qs.map(qNorm).filter(q => q.t.trim());

function feTalkHtml() {
  if (!FE || FE.kind === 'screen' || !AI.sample) return '';
  const has = feAsked(FE).length > 0;
  return `<div id="feTalk">${talkCardHtml(feTalk(FE), {
    id: 'feTalk',
    act: 'feTalk',
    sub: has
      ? 'Ask for a change and it is made below, for you to check.'
      : 'Say what the form is for and Ember AI writes the questions.',
    busy: has ? 'Changing the form' : 'Writing the questions',
    hints: has
      ? ['Make it shorter', 'Warmer wording', 'Ask about sleep and stress']
      : ['Hunger, stress and what got in the way', 'Five quick questions', 'Goals, history and what they enjoy'],
    ph: has ? 'Ask about digestion instead of energy' : 'What it is for, and anything it must ask',
    note: 'Sent to Ember AI: your words and this form, with your writing style if you have described it. No client’s details or answers. Nothing is saved until you save the form.',
  })}</div>`;
}
function feTalkDraw() {
  const box = $('#feTalk');
  if (box) box.outerHTML = feTalkHtml();
}
I.feTalkIn = el => {
  if (FE) feTalk(FE).t = el.value;
  talkGrow(el);
};
A.feTalkSend = () => {
  const t = talkWords('#feTalkIn');
  if (t) feSay(t);
};
A.feTalkHint = ({ t }) => feSay(t);
A.feTalkAgain = () => {
  const T = FE && feTalk(FE),
    t = T && T.turns[T.turns.length - 1];
  if (!t || !t.again) return;
  T.turns.splice(-2, 2);
  feSay(t.again, t.n);
};
/* the builder drawn again, with the header's Save or Done as it now stands */
function feRedraw() {
  if (FEH === 'page') return render();
  feDraw();
  const go = $('#feGo');
  if (go) go.textContent = asFor('form') ? 'Done' : 'Save';
}
A.feTalkUndo = () => {
  const T = FE && feTalk(FE),
    t = T && T.turns[T.turns.length - 1];
  if (!t || t.h == null || t.h !== T.hist.length - 1 || t.undone) return;
  const was = T.hist.pop();
  FE.title = was.title;
  FE.qs = was.qs;
  if (was.ai) FE.ai = was.ai;
  else delete FE.ai;
  t.undone = 1;
  FEDOM = null; // what is on the screen is the version being taken back: it must not be read in again
  feRedraw();
};
/* one turn: the form in the builder, drafted or changed. n: about how many questions, for a first draft */
async function feSay(text, n = 0) {
  const f = FE;
  if (!f || !AI.sample) return;
  if (!FORM_DRAFT_KINDS.includes(f.kind))
    return toast('Ember AI does not write a health screening. Start from Ember’s, and check it with your insurer.');
  const T = feTalk(f);
  if (T.busy) return;
  if ($('#feTitle')) feKeep();
  const ask = String(text).trim().slice(0, TALK_ASK_MAX),
    had = feAsked(f),
    first = !had.length;
  T.turns.push({ who: 'me', t: ask });
  T.busy = true;
  T.t = '';
  feTalkDraw();
  try {
    const got = formDraftCheck(
      await AI.sample.json(
        [
          'form_draft',
          {
            kind: FD_KIND_WORDS[f.kind],
            n: String(first ? n || formAsk(ask).n : had.length),
            ask,
            current: first ? 'none' : formOut(f.title, had),
            talk: talkHistory(T.turns.slice(0, -1), 'Coach'),
            tone: coTone() || '',
          },
        ],
        { cache: false },
      ),
      formMax(f.kind),
    );
    if (FE !== f || !$('#feTitle')) return; // they left while it was being written
    if (!got) throw Object.assign(new Error('nothing usable'), { code: 'invalid_json' });
    feKeep();
    if (formOut('', feAsked(f)) !== formOut('', had)) throw Object.assign(new Error('changed'), { code: 'form_moved' });
    const before = { title: f.title, qs: clone(f.qs), ai: f.ai };
    f.qs = formIn(had, got.qs);
    if (!f.title.trim() || (first && !f.id) || formNames(ask)) f.title = got.title;
    f.ai = 1;
    const d = formDiff({ title: before.title, qs: had }, { title: f.title, qs: f.qs }, Q_KINDS);
    T.hist.push(before);
    T.turns.push({
      who: 'ai',
      t: got.say || (first ? 'Here is a first draft.' : 'Done.'),
      lines: first ? [] : d.lines,
      more: first ? 0 : d.more,
      h: T.hist.length - 1,
      first,
      same: !first && !d.lines.length,
    });
  } catch (e) {
    if (FE !== f || !$('#feTitle')) return;
    T.turns.push({
      who: 'ai',
      t:
        e && e.code === 'form_moved'
          ? 'You changed the form while Ember AI was working, so its answer was put aside. Try again.'
          : aiError(e),
      err: 1,
      again: ask,
      n,
    });
  }
  T.busy = false;
  FEDOM = null; // the questions on the screen are from before this turn
  feRedraw();
  if (FEH === 'page' && first) $('#main').scrollTop = 0;
}
/* from a box: the builder opens on the Forms page with the form already being written */
async function feStart(text) {
  const { kind, n } = formAsk(text);
  if (kind === 'screen')
    return toast(
      'Ember AI does not write a health screening. Start from Ember’s, and check it with your insurer.',
      '',
      {
        label: 'Open it',
        act: 'feScreen',
      },
    );
  PTA.t = '';
  closeAll();
  await formsLoad().catch(() => {});
  FMV.id = '';
  if (S.tab !== 'forms') A.tab({ tab: 'forms' });
  FE = { id: '', kind, title: '', qs: [] };
  feOpen();
  feSay(text, n);
}
A.feScreen = () => {
  A.cfForms();
  A.cfNew({ kind: 'screen' });
};
