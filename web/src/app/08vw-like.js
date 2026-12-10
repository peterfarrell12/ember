/* ================= a coach's Like on what a client did, and the finish of a workout =================
   Cillian's feedback of 8 December 2026 (C4 and P10), built at Peter's word.

   The Like. A coach taps Like on a row of a client's activity (the dashboard's Recent activity, the phone's
   Feed, a session in the client's Training section): a session, a record, a weigh-in, or a day the client did
   every habit the coach set. It travels as the part `like` of coach_assign, like "Reviewed by" (`trv`), so the
   lapsed-plan rule holds and nothing new is stored on the server. The coach's record keeps which things they
   liked (`likes`, by key) and is the only copy on their side. The client sees "Cillian liked your session" once,
   as a row in their coach's box on Today, and "Liked by Cillian" on the session. A Like on a sample client is
   kept on the coach's device and sent to nobody. A Like sends no notification. A comment is a message about
   that thing, offered straight after a Like.

   The finish. With an account, a person's own training session ends on a card with a high five, "How did it
   feel?" in five plain words (in place of the 1 to 10 slider in the player), and Share. The device-only tests
   keep the older card and the slider. */

const LIKE_MAX = 60; // the newest kept in the coach's record for one client
const LIKE_SEND = 40; // the newest sent to the client
/** the key of an activity line: its own id, or its day and kind for a line from an older app or a sample */
const likeKey = e => String(e.id || (e.d || '') + ':' + (e.k || '')).slice(0, 40);
/** what can be liked: what a client did, never an alert */
const likeable = e => !!(e && e.d && e.k && e.k !== 'alert');
/** what a line is, in the client's words and for a comment's subject */
const LIKE_WHAT = { dumbbell: 'session', pulse: 'session', trophy: 'record', scale: 'weigh-in', check: 'habits' };

/* ---------- the coach's side ---------- */
const likesOf = c => (CO.clients[c.id] && CO.clients[c.id].likes) || {};
/** whether the coach can like this client's activity: a client with their own account, or a sample */
const likeFor = c => guided() && !!c && (cgLinked(c) || c.kind === 'sample');
/** the Like button for one line of a client's activity, or nothing */
function likeBtn(c, e) {
  if (!likeFor(c) || !likeable(e)) return '';
  const k = likeKey(e),
    on = !!likesOf(c)[k],
    first = c.name.split(' ')[0];
  return `<button class="lk-btn${on ? ' on' : ''}" data-act="coLike" data-id="${esc(c.id)}" data-k="${esc(k)}" data-d="${esc(e.d)}" data-ek="${esc(e.k)}" data-sid="${esc(e.id || '')}" aria-pressed="${on}" aria-label="${on ? 'Liked' : 'Like'}: ${esc(first)}, ${esc(e.s || '')}">${ic('heart', on ? 'fill' : '')}<span>${on ? 'Liked' : 'Like'}</span></button>`;
}
/** a session of a client's, as the activity line it came from (for the button in its sheet) */
const likeOfSess = s => ({ id: s.id, d: s.d, k: s.prs ? 'trophy' : s.kind === 'rehab' ? 'pulse' : 'dumbbell', s: s.n });

A.coLike = async ({ id, k, d, ek, sid }, el) => {
  const c = getClient(id);
  if (!c || !k || !likeFor(c)) return;
  const r = recOf(c.id),
    was = { ...(r.likes || {}) },
    on = !was[k];
  r.likes = { ...was };
  if (on) r.likes[k] = Date.now();
  else delete r.likes[k];
  r.likes = Object.fromEntries(
    Object.entries(r.likes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, LIKE_MAX),
  );
  saveCO();
  likeDraw(id, k, on);
  if (el) el.disabled = true;
  // a sample is worked on the device only: nothing is sent
  if (c.kind === 'live' && c.uid) {
    const ok = await pushAssign(c.uid, 'like', { ids: Object.entries(r.likes).slice(0, LIKE_SEND) });
    if (!ok) {
      r.likes = was;
      saveCO();
      likeDraw(id, k, !on);
      if (el) el.disabled = false;
      return;
    }
  }
  if (el) el.disabled = false;
  if (!on) return toast('Like taken back');
  if (c.kind === 'sample') return toast('Liked. A sample client: kept here and sent to nobody');
  toast(c.name.split(' ')[0] + ' will see you liked it', '', {
    act: 'coLikeCmt',
    label: 'Comment',
    data: { id, d: d || '', ek: ek || '', sid: sid || '' },
  });
};
/** every Like button for that line, drawn again where it stands (the page is not redrawn, so nothing moves) */
function likeDraw(id, k, on) {
  for (const b of $$('.lk-btn')) {
    if (b.dataset.id !== id || b.dataset.k !== k) continue;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', (on ? 'Liked' : 'Like') + (b.getAttribute('aria-label') || '').replace(/^Liked?/, ''));
    b.innerHTML = `${ic('heart', on ? 'fill' : '')}<span>${on ? 'Liked' : 'Like'}</span>`;
  }
}
/* a comment after a Like: the conversation, with what it is about attached, for the coach to write and send */
A.coLikeCmt = ({ id, d, ek, sid }) => {
  const c = getClient(id);
  if (!c) return;
  if (!cgLinked(c)) return toast('Comments are for clients with their own Ember account.');
  const about =
    sid && (ek === 'dumbbell' || ek === 'trophy' || ek === 'pulse')
      ? { k: 'sess', d: d || '', id: sid, n: '' }
      : ek === 'scale'
        ? { k: 'wt', d: d || '', id: '', n: '' }
        : { k: 'day', d: d || '', id: '', n: '' };
  A.chat({ id });
  setTimeout(() => {
    if (!CH || CH.cid !== id) return;
    CH.about = about;
    CH.reply = null;
    chReplyDraw();
    const t = $('#chT');
    if (t) t.focus();
  }, 60);
};

/* ---------- the client's side ---------- */
const likeCoach = () => ((CG.coach && CG.coach.coach_name) || 'Your coach').split(' ')[0];
/** what the coach liked, newest first: [{ k, at }] */
function myLikes() {
  const v = coached() && P.co && P.co.like;
  if (!v || !Array.isArray(v.ids)) return [];
  return v.ids
    .filter(x => Array.isArray(x) && typeof x[0] === 'string')
    .map(x => ({ k: x[0].slice(0, 40), at: Number(x[1]) || 0 }))
    .sort((a, b) => b.at - a.at);
}
/** the coach's first name, when they liked this session */
const likedSess = id => (id && myLikes().some(x => x.k === id) ? likeCoach() : '');
/** Likes not yet seen, from the last week, each matched to what it was about */
function likesNew() {
  const seen = new Set(P.lkSeen || []),
    ev = myEvents(),
    week = Date.now() - 7 * 864e5;
  return myLikes()
    .filter(x => x.at > week && !seen.has(x.k))
    .map(x => ({ ...x, e: ev.find(e => likeKey(e) === x.k) }))
    .filter(x => x.e);
}
/** the rows for the coach's box on Today: the newest two, each said once */
function likeLines(line) {
  const who = esc(likeCoach());
  for (const x of likesNew().slice(0, 2)) {
    const what = LIKE_WHAT[x.e.k] || 'session',
      s = what === 'session' || what === 'record' ? TR.sess.find(y => y.id === x.e.id) : null,
      tail =
        what === 'habits'
          ? ' on ' + esc(niceDate(x.e.d).toLowerCase())
          : what === 'weigh-in'
            ? ', ' + esc(niceDate(x.e.d).toLowerCase())
            : s
              ? ': ' + esc(s.n)
              : '';
    line(
      `<b>${who} liked your ${what}</b>${tail}`,
      `data-act="likeSeen" data-k="${esc(x.k)}"${s ? ` data-sid="${esc(s.id)}"` : ''}`,
      s ? 'See it' : 'Got it',
    );
  }
}
/** the same rows as lines of their own, for the coach's box on Overview in the five-tab frame, where the coach's
   card (coachTodayCard) moved to Hub and the box holds only what needs an answer */
function likeRows() {
  const out = [];
  likeLines((text, act, go) =>
    out.push(
      `<div class="cy-w lk-row"><i class="ov-dot gold"></i><span class="grow small">${text}</span><button class="btn sm ghost" ${act}>${go}</button></div>`,
    ),
  );
  return out.join('');
}
A.likeSeen = ({ k, sid }) => {
  P.lkSeen = [k, ...(P.lkSeen || []).filter(x => x !== k)].slice(0, 80);
  saveProfile();
  const s = sid ? TR.sess.find(y => y.id === sid) : null;
  render();
  if (s) sessSheet(s);
};

/* ---------- the finish of a workout ---------- */
/** how it felt, in plain words, and the effort out of ten each is kept as (for the training load) */
const FEEL = [
  ['Easy', 3],
  ['Steady', 5],
  ['Hard', 7],
  ['Very hard', 9],
  ['All out', 10],
];
const feelWord = n => (FEEL.find(f => f[1] === n) || [])[0] || '';
/** whether a finished session gets the new card: a person's own training session, with an account */
const finNew = () => guided();
let FIN = null;
/** the extra part of the finish card: the session's own id, kept until the card is put away */
function finBlock(c) {
  if (!c.fin) return '';
  FIN = c.fin;
  return `<div class="fin-feel" role="group" aria-labelledby="finFeelH"><p class="small" id="finFeelH"><b>How did it feel?</b></p><div class="fin-chips">${FEEL.map(
    ([w, n]) => `<button class="chip" data-act="finFeel" data-n="${n}" aria-pressed="false">${w}</button>`,
  ).join('')}</div></div>`;
}
A.finFeel = async ({ n }, el) => {
  const s = FIN && TR.sess.find(x => x.id === FIN.id);
  if (!s) return;
  const v = Number(n) || 7;
  s.rpe = v;
  s.load = v * (s.dur || 0);
  s.rf = 1; // chosen on the finish card, so it is said in words
  for (const b of $$('.fin-chips .chip')) b.setAttribute('aria-pressed', String(b === el));
  saveTR();
  try {
    const full = await Store.get('sessions', s.id);
    if (full) await Store.put('sessions', s.id, { ...full, rpe: v, load: s.load, rf: 1 });
  } catch (e) {}
};
A.finShare = async () => {
  const s = FIN && TR.sess.find(x => x.id === FIN.id);
  if (!s) return;
  let items = [];
  try {
    const full = await Store.get('sessions', s.id);
    items = (full && full.items) || [];
  } catch (e) {}
  SV = { ...s, items };
  A.shareSession();
};
