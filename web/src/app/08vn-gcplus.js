/* =========================================================================
   Community, round 2: in a group chat, a live call, a poll and the coach's weekly posts
   ("Community: the research and the improved feature set", 17 December 2026).
   - A live call is a post with a title, a time, a length and the coach's own link or a place. Ember starts no
     call: the link opens outside Ember. Members answer Going or Not going until it starts.
   - A poll is a post whose words are the question, with two to six options. One answer each, changed freely;
     a member sees the counts once they have answered; nobody, the coach included, is told who answered what.
   - A weekly post is the coach's own words, posted by the server on a day and time each week
     (coach_group_rhythm_tick). It is never written by Ember AI.
   Nothing here goes to Ember AI. The rules are in groups.js (cleanCall, cleanPoll, callState, pollShares,
   cleanRhythm, rhythmWhen) and supabase/migrations/20270311100000_community_rhythm.sql.
   ========================================================================= */

/* ---------- the counts ---------- */
/** ask for the counts of a chat's calls and polls, only when it has any */
async function gcTallyLoad(id) {
  const d = gcD(id);
  if (id === 'sample' || !(d.msgs || []).some(m => m.ref && (m.ref.k === 'call' || m.ref.k === 'poll'))) return;
  let v;
  try {
    v = await (await grApi()).tallies(id);
  } catch {
    return;
  }
  const t = {};
  for (const x of v || []) t[x.post] = { n: x.n || [], mine: x.mine, shown: !!x.shown };
  const was = JSON.stringify(d.tally || {});
  d.tally = t;
  if (GQ.id === id && JSON.stringify(t) !== was) gcDraw();
}

/** a call or a poll drawn inside its bubble @param {any} m @param {any} ref @param {any} d */
function gcAskCard(m, ref, d) {
  const coach = GQ.side === 'coach',
    t = (d.tally || {})[m.id] || { n: [], mine: null, shown: coach },
    later = new Date(m.at).getTime() > Date.now() + 30000;
  if (ref.k === 'call') {
    const st = callState(ref, Date.now()),
      at = new Date(ref.at),
      when = `${niceDate(dkey(at))}, ${hm(at.getTime())} · ${ref.mins} min`,
      going = (t.n && t.n[0]) || 0,
      no = (t.n && t.n[1]) || 0,
      open =
        ref.url && st !== 'over'
          ? `<a class="btn sm ${st === 'ahead' ? 'ghost' : 'ember'}" href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">${ic('play')} ${st === 'live' ? 'Join now' : 'Open the link'}</a>`
          : '',
      ans =
        !coach && st === 'ahead' && !later
          ? `<span class="seg sm gc-ans" role="group" aria-label="Are you going?"><button data-act="gcVote" data-id="${m.id}" data-c="0" aria-pressed="${t.mine === 0}">Going</button><button data-act="gcVote" data-id="${m.id}" data-c="1" aria-pressed="${t.mine === 1}">Not going</button></span>`
          : '';
    return `<div class="gc-ask gc-call" data-k="call" data-st="${st}"><div class="row" style="gap:8px"><span class="cmh-ic">${ic('cal')}</span><span class="grow" style="min-width:0"><b class="small" style="display:block">${esc(ref.t)}</b><small class="muted">${esc(when)}${ref.place ? ' · ' + esc(ref.place) : ''}</small></span></div><small class="gc-tally">${st === 'over' ? 'This call has ended.' : st === 'live' ? 'On now.' : ''} ${going ? `${going} going` : st === 'over' ? '' : 'Nobody has said yet'}${coach && no ? `, ${no} not going` : ''}</small><div class="row" style="gap:6px;flex-wrap:wrap">${ans}${open}</div></div>`;
  }
  const n = t.n && t.n.length ? t.n : ref.o.map(() => 0),
    shares = pollShares(n),
    all = n.reduce((a, b) => a + b, 0),
    shown = t.shown,
    can = !coach && !later;
  const opts = ref.o
    .map((o, i) => {
      const mine = t.mine === i,
        bar = shown ? `<i class="gc-bar" style="width:${shares[i]}%"></i>` : '';
      const inner = `${bar}<span class="grow">${esc(o)}</span>${shown ? `<b class="tn">${shares[i]}%</b>` : ''}${mine ? ic('check') : ''}`;
      return can
        ? `<button class="gc-opt${mine ? ' on' : ''}" data-act="gcVote" data-id="${m.id}" data-c="${i}" aria-pressed="${mine}">${inner}</button>`
        : `<div class="gc-opt">${inner}</div>`;
    })
    .join('');
  const foot = shown
    ? `${all} ${all === 1 ? 'answer' : 'answers'}. Nobody sees who chose what.${can && t.mine != null ? ' Tap your answer again to take it back.' : ''}`
    : 'Answer to see how everyone answered. Nobody sees who chose what.';
  return `<div class="gc-ask gc-poll" data-k="poll"><div class="gc-opts-l">${opts}</div><small class="gc-tally">${foot}</small></div>`;
}

A.gcVote = async ({ id, c }) => {
  id = Number(id);
  const choice = Number(c),
    d = gcD(GQ.id),
    t = ((d.tally = d.tally || {})[id] = d.tally[id] || { n: [], mine: null, shown: false }),
    again = t.mine === choice,
    m = (d.msgs || []).find(x => x.id === id);
  if (GQ.id === 'sample' || (m && m.sample)) {
    // a sample keeps the answer on the screen only
    const len = m && m.ref && m.ref.k === 'poll' ? m.ref.o.length : 2,
      n = t.n.length ? t.n.slice() : Array(len).fill(0);
    if (t.mine != null) n[t.mine] = Math.max(0, n[t.mine] - 1);
    if (!again) n[choice] = (n[choice] || 0) + 1;
    Object.assign(t, {
      n,
      mine: again ? null : choice,
      shown: GQ.side === 'coach' || (m && m.ref.k === 'call') || !again,
    });
    gcDraw();
    return toast('A sample group: your answer is not kept.');
  }
  try {
    const v = await (await grApi()).vote(id, again ? null : choice);
    if (v) d.tally[id] = { n: v.n || [], mine: v.mine, shown: !!v.shown };
    for (const a of CG.grAsks || []) if (a.post === id) a.mine = v ? v.mine : null; // Hub's card follows at once
    gcDraw();
  } catch (e) {
    toast(
      { past: 'That call has already started.', closed: 'This group is closed.', not_found: 'That is no longer here.' }[
        e && e.code
      ] || 'That did not go through. Try again.',
    );
  }
};

/* ---------- the coach posts a call or a poll ---------- */
A.gcCall = () => {
  const t = addDays(today(), 2) + 'T19:00';
  openSheet(
    `${sh('A live call')}<div class="sheet-b stack"><label class="f">What it is<input class="inp" id="gqCt" maxlength="80" placeholder="Live Q and A: your first fortnight"></label><div class="row" style="gap:8px;flex-wrap:wrap"><label class="f grow">When<input class="inp" id="gqCa" type="datetime-local" min="${today()}T00:00" value="${t}"></label><label class="f" style="width:120px">Minutes<input class="inp" id="gqCm" type="number" min="5" max="240" step="5" value="30" inputmode="numeric"></label></div><label class="f">Your link to join, optional<input class="inp" id="gqCu" type="url" inputmode="url" placeholder="https://zoom.us/j/…"></label><label class="f">Or a place, optional<input class="inp" id="gqCp" maxlength="120" placeholder="The park gates, Castlerea"></label><p class="tiny muted">Members say Going or Not going. The call runs on your own Zoom, Meet or Teams: Ember opens the link and starts nothing. Everyone sees how many are going, never who.</p></div><div class="sheet-f"><button class="btn ember" data-act="gcCallGo">Post the call</button></div>`,
  );
};
A.gcCallGo = async () => {
  const at = new Date(/** @type {HTMLInputElement} */ ($('#gqCa')).value),
    url = /** @type {HTMLInputElement} */ ($('#gqCu')).value.trim();
  if (isNaN(at.getTime()) || at.getTime() < Date.now() + 5 * 60000) return toast('Choose a time from now on');
  if (url && !/^https:\/\//i.test(url)) return toast('Use a full link that starts with https://');
  const ref = cleanCall({
    k: 'call',
    t: /** @type {HTMLInputElement} */ ($('#gqCt')).value,
    at: at.toISOString(),
    mins: /** @type {HTMLInputElement} */ ($('#gqCm')).value,
    url,
    place: /** @type {HTMLInputElement} */ ($('#gqCp')).value,
  });
  if (!ref) return toast('Give it a name, a time and between 5 and 240 minutes');
  await gcPostAsk('', ref);
};
A.gcPoll = () =>
  openSheet(
    `${sh('A poll')}<div class="sheet-b stack"><label class="f">The question<input class="inp" id="gqPq" maxlength="300" placeholder="Which day suits for the long walk?"></label><div class="stack" id="gqPo" style="gap:6px">${[
      0, 1, 2,
    ]
      .map(
        i =>
          `<input class="inp gq-po" maxlength="80" placeholder="${['Saturday', 'Sunday', 'Either is fine'][i]}" aria-label="Option ${i + 1}">`,
      )
      .join(
        '',
      )}</div><button class="link" data-act="gcPollMore" style="align-self:flex-start">${ic('plus')} Another option</button><p class="tiny muted">Two to six options. Each member answers once and can change it. They see the counts once they have answered, and nobody, you included, sees who chose what.</p></div><div class="sheet-f"><button class="btn ember" data-act="gcPollGo">Post the poll</button></div>`,
  );
A.gcPollMore = () => {
  const box = $('#gqPo');
  if (!box || box.children.length >= 6) return toast('Six options at most');
  box.insertAdjacentHTML(
    'beforeend',
    `<input class="inp gq-po" maxlength="80" aria-label="Option ${box.children.length + 1}">`,
  );
};
A.gcPollGo = async () => {
  const q = /** @type {HTMLInputElement} */ ($('#gqPq')).value.trim(),
    o = [...document.querySelectorAll('.gq-po')].map(x => /** @type {HTMLInputElement} */ (x).value.trim()),
    ref = cleanPoll({ k: 'poll', o: o.filter(Boolean) });
  if (!q) return toast('Write the question');
  if (!ref) return toast('Two to six different options');
  await gcPostAsk(q, ref);
};
/* the id a poll or a call was sent under is kept until it has gone, so trying again never posts it twice */
const ASKED = { k: '', cid: '' };
async function gcPostAsk(body, ref) {
  if (GQ.id === 'sample') {
    closeSheet();
    return toast('A sample group: nothing is sent.');
  }
  const k = JSON.stringify([GQ.id, body, ref]);
  if (ASKED.k !== k) Object.assign(ASKED, { k, cid: crypto.randomUUID() });
  try {
    await (
      await grApi()
    ).say(GQ.id, { body, ref, pinned: GQ.pin, at: GQ.later ? new Date(GQ.later).toISOString() : null, cid: ASKED.cid });
    ASKED.k = '';
    Object.assign(GQ, { pin: false, later: '' });
    closeSheet();
    gcFootDraw();
    await gcFetch(false);
    gcTallyLoad(GQ.id);
    const b = $('#gcBody');
    if (b) b.scrollTop = b.scrollHeight;
  } catch (e) {
    toast(GC_WHY[e && e.code] || 'That did not send. Check your connection and try again.');
  }
}

/* ---------- the coach's weekly posts ---------- */
const RHY = { list: {}, busy: false };
async function gcRhythmLoad(id, force = false) {
  if (id === 'sample' || (!force && RHY.list[id])) return;
  try {
    RHY.list[id] = (await (await grApi()).rhythms(id)) || [];
  } catch {
    RHY.list[id] = RHY.list[id] || [];
  }
  const el = $('#gcRhythm');
  if (el && GQ.id === id) {
    const g = grFind(id);
    if (g) el.outerHTML = gcRhythmHtml(g);
  }
}
function gcRhythmHtml(g) {
  if (g.sample)
    return `<section class="card stack" id="gcRhythm"><h2>Weekly posts</h2><p class="small muted">A real chat can have up to three: your own words, posted by themselves on a day and time each week. "One win from last week?" on a Monday morning, say.</p></section>`;
  if (!RHY.list[g.id]) gcRhythmLoad(g.id);
  const rs = RHY.list[g.id];
  return `<section class="card stack" id="gcRhythm"><div class="between"><h2>Weekly posts</h2>${!g.closed && (rs || []).length < 3 ? `<button class="btn sm ghost" data-act="gcRhythmEd" data-g="${g.id}">${ic('plus')} Add</button>` : ''}</div>${
    !rs
      ? '<p class="empty">Loading.</p>'
      : rs.length
        ? rs
            .map(
              r =>
                `<button class="crow gc-rhy" data-act="gcRhythmEd" data-g="${g.id}" data-id="${r.id}"><span class="av">${ic('clock')}</span><span class="grow" style="min-width:0"><b style="display:block">${esc(rhythmWhen(r))}${r.on ? '' : ' · Paused'}</b><small class="muted ell" style="display:block">${esc(r.body)}</small></span>${ic('chev-r')}</button>`,
            )
            .join('')
        : '<p class="small muted">Your own words, posted by themselves on a day and time each week, so the chat has a rhythm even on a busy week.</p>'
  }<p class="tiny muted">They go in your words only, never written for you, and not into a closed chat.</p></section>`;
}
A.gcRhythmEd = ({ g, id }) => {
  const r = (RHY.list[g] || []).find(x => x.id === id) || { wd: 1, tm: '09:00', body: '', pin: false, on: true },
    days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  openSheet(
    `${sh(id ? 'A weekly post' : 'New weekly post')}<div class="sheet-b stack"><div class="row" style="gap:8px;flex-wrap:wrap"><label class="f grow">Every<select class="inp" id="gqRd">${days.map((d, i) => `<option value="${(i + 1) % 7}" ${(i + 1) % 7 === r.wd ? 'selected' : ''}>${d}</option>`).join('')}</select></label><label class="f" style="width:130px">At<input class="inp" id="gqRt" type="time" value="${esc(r.tm)}"></label></div><label class="f">What it says<textarea class="inp" id="gqRb" rows="4" maxlength="2000" placeholder="Monday check-in: one win from last week, and one thing you will do this week.">${esc(r.body)}</textarea></label><label class="row" style="gap:8px"><input type="checkbox" id="gqRp" ${r.pin ? 'checked' : ''}> Pin it to the top while it is the latest</label>${id ? `<label class="row" style="gap:8px"><input type="checkbox" id="gqRo" ${r.on ? 'checked' : ''}> On</label>` : ''}<p class="tiny muted">Posted as you, in your time zone (${esc(gcZone())}), once a week. If you set it after this week's time has passed, it starts next week.</p></div><div class="sheet-f">${id ? `<button class="btn ghost" data-act="gcRhythmDel" data-g="${g}" data-id="${id}">${ic('trash')} Delete</button>` : ''}<button class="btn ember" data-act="gcRhythmSave" data-g="${g}" data-id="${id || ''}">Save</button></div>`,
  );
};
const gcZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Dublin';
  } catch {
    return 'Europe/Dublin';
  }
};
A.gcRhythmSave = async ({ g, id }) => {
  const on = $('#gqRo'),
    r = cleanRhythm({
      wd: Number(/** @type {HTMLSelectElement} */ ($('#gqRd')).value),
      tm: /** @type {HTMLInputElement} */ ($('#gqRt')).value,
      body: /** @type {HTMLTextAreaElement} */ ($('#gqRb')).value,
      pin: /** @type {HTMLInputElement} */ ($('#gqRp')).checked,
      on: on ? /** @type {HTMLInputElement} */ (on).checked : true,
    });
  if (!r) return toast('Choose a day and a time, and write what it says');
  try {
    await (await grApi()).rhythmSave(g, { ...r, id: id || null }, gcZone());
    closeSheet();
    toast('Saved. It goes ' + rhythmWhen(r).replace(/s at/, 's at') + '.');
    await gcRhythmLoad(g, true);
    cmhLoad(true);
  } catch (e) {
    toast(
      { full: 'Three weekly posts a chat at most.', closed: 'This chat is closed.' }[e && e.code] ||
        'That was not saved. Try again.',
    );
  }
};
A.gcRhythmDel = async ({ g, id }) => {
  try {
    await (await grApi()).rhythmDel(id);
    closeSheet();
    toast('Deleted. Nothing more goes from it.');
    await gcRhythmLoad(g, true);
    cmhLoad(true);
  } catch {
    toast('That did not go through. Try again.');
  }
};
/** Set up's "A weekly post": the first open chat of their own, its details open at the weekly posts */
A.cmhRhythm = () => {
  const g = (GR.list || []).find(x => !grIsJ(x) && !x.closed && !x.sample);
  closeAll();
  if (!g) return A.grNew();
  A.gcRhythmEd({ g: g.id, id: '' });
};

/* ---------- Hub: the member's Community card ---------- */
/** the calls to come and polls not yet answered in the chats they joined; nothing is drawn with nothing in it */
function hubCmy() {
  const rows = hubAsks(CG.grAsks || [], Date.now());
  if (!rows.length) return '';
  const row = r => {
    const at = r.at ? new Date(r.at) : null,
      when = at ? `${niceDate(dkey(at))}, ${hm(at.getTime())}` : '';
    const sub =
      r.k === 'poll'
        ? `${esc(r.g)} · ${esc(r.t)}`
        : `${esc(r.g)} · ${r.st === 'live' ? 'On now' : esc(when)} · ${r.mine === 0 ? 'You are going' : r.mine === 1 ? 'You said not going' : 'Are you going?'}`;
    return `<button class="pstrip ${r.mine == null || r.st === 'live' ? 'hot' : ''}" data-act="grClient" data-id="${esc(r.group)}" data-k="${r.k}">${ic(r.k === 'poll' ? 'chart' : 'cal')}<span class="grow" style="min-width:0"><b>${r.k === 'poll' ? 'A poll to answer' : 'Live call: ' + esc(r.t)}</b><small class="ell" style="display:block">${sub}</small></span>${ic('chev-r')}</button>`;
  };
  return `<section class="card stack" id="hubCmy"><h2>In your groups</h2>${rows.map(row).join('')}<p class="tiny muted">Others see how many answered, never who.</p></section>`;
}
