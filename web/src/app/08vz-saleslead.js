/* ================= Sales: one lead's page (round 1) =================
   Everything about one person who asked about coaching, on one page: where they stand, how to reach them,
   what is next, the history of what was said and done, and their details. The rules are in sales.js and the
   frame in 08vz-sales.js.

   - "Open the chat" is a link into Instagram, WhatsApp, the phone or email. Ember sends nothing to a lead,
     and what is written on the timeline is the team's own record of a conversation had somewhere else.
   - A script is the coach's own words with the person's first name filled in; picking one copies it or puts
     it into the other app's box. Ember AI is not asked for anything here.
   - Details save as each field is left. A change that makes this person match another lead says so and never
     joins them by itself.
   - The owner alone can delete a person, and everything about them goes with the row. */
const SLO = { tab: 'talk', ch: '', dir: 'us', words: '', busy: false };

async function slOneLoad(id, quiet) {
  try {
    SLS.one[id] = await (await slApi()).salesLead(id, null);
  } catch (e) {
    if (e && e.code === 'not_found') {
      SLS.open = '';
      await slLoad(true);
      toast(SL_WHY.not_found);
      return render();
    }
    if (!SLS.one[id]) SLS.one[id] = { lead: slLead(id), tasks: [], events: [], more: false, failed: true };
  }
  if (!quiet && SLS.open === id) slRedraw();
}
A.slLeadOpen = ({ id }) => {
  if (!slLead(id)) return;
  closeAll();
  SLS.open = id;
  SLO.tab = 'talk';
  SLO.words = '';
  SLA.sum = null;
  slOneLoad(id);
  render();
  window.scrollTo(0, 0);
};
/* after anything changes on the page: the list and this person, read again */
async function slOneFresh(id) {
  await Promise.all([slLoad(true), slOneLoad(id, true)]);
  render();
}

function slOnePage() {
  const l = slLead(SLS.open),
    one = SLS.one[l.id];
  if (!one) slOneLoad(l.id);
  const desk = slDesk(),
    st = slStageOf(l),
    ways = openChat(l),
    // back from another app after a tap on a way to reach them: offer to write down what was said
    went = SLS.went && SLS.went.id === l.id && Date.now() - SLS.went.at < 30 * 6e4 ? SLS.went : null;
  if (went && !SLO.ch) SLO.ch = went.ch;
  const head = `<div class="sl-one-h" id="slOneHead">
      <button class="icon-btn" data-act="slHome" aria-label="Back to Sales">${ic('chev-l')}</button>
      <span class="av lg">${esc(initials(leadName(l)))}</span>
      <div class="sl-one-n"><h1 id="slOneName">${esc(leadName(l))}</h1><p class="small muted">${[l.src ? 'From ' + esc((srcWords(l.src) || l.src).replace(/^(A|An|The|Your) /, m => m.toLowerCase())) + (l.tag ? ' (' + esc(l.tag) + ')' : '') : '', 'came in ' + esc(inDate(leadDay(l.at))), l.link ? 'a client now' : ''].filter(Boolean).join(' · ')}</p></div>
      ${slPill(l)}
      <button class="sl-stbtn k-${esc(l.kind)}" data-act="slMoveMenu" data-id="${esc(l.id)}" id="slOneStage" aria-label="Stage: ${esc(st.n)}. Change it"><i></i>${esc(st.n)}${ic('chev-d')}</button>
    </div>${slSampleNote()}`;
  const reach = `<section class="card stack" id="slReach" data-tour="sales.reach"><h2>Reach them</h2>
      ${
        ways.length
          ? `<div class="sl-ways">${ways
              .map(
                w =>
                  `<a class="btn sm ${w === ways[0] ? '' : 'ghost'}" href="${esc(w.href)}" target="_blank" rel="noopener noreferrer" data-act="slChatWent" data-id="${esc(l.id)}" data-ch="${w.ch}">${esc(w.label)}</a>`,
              )
              .join(
                '',
              )}</div><p class="tiny muted">Each opens the other app. Ember sends nothing: write down what was said below, if you want it kept.</p>`
          : `<p class="small muted">Add their Instagram name, phone or email under Details and the buttons to open a chat appear here.</p>`
      }
      <button class="link" data-act="slScripts" data-id="${esc(l.id)}" style="align-self:flex-start">${ic('pen')} Use a script</button>${slAiReachBtn(l)}</section>`;
  const tasks = (one ? one.tasks : []).filter(t => !t.doneAt),
    done = (one ? one.tasks : []).filter(t => t.doneAt).slice(0, 3);
  const next = `<section class="card stack" id="slNext" data-tour="sales.next"><div class="between"><h2>Next step</h2><button class="btn sm ghost" data-act="slTask" data-lead="${esc(l.id)}">${ic('plus')} Follow-up</button></div>
      ${
        tasks.length
          ? `<div class="sl-tasks">${tasks
              .map(t => {
                const late = t.due < today();
                return `<div class="sl-task ${late ? 'late' : ''}"><button class="sl-tick" data-act="slTaskTick" data-id="${esc(t.id)}" data-lead="${esc(l.id)}" aria-label="Done: ${esc(t.what)}"></button><button class="sl-task-b" data-act="slTask" data-lead="${esc(l.id)}" data-id="${esc(t.id)}"><b>${esc(t.what)}</b><span class="tiny ${late ? '' : 'muted'}">${late ? 'Was ' : ''}${esc(inDate(t.due))}${t.tm ? ' at ' + esc(t.tm) : ''}${slTeam() && t.who && t.who !== slMe() ? ' · ' + esc(slWho(t.who)) : ''}</span></button></div>`;
              })
              .join('')}</div>`
          : `<p class="small muted">${SL_OPEN.includes(l.kind) ? 'Nothing planned. People are won on the follow-up: set the next thing you will do.' : 'Nothing planned.'}</p>`
      }${done.length ? `<p class="tiny muted">Done lately: ${done.map(t => esc(t.what)).join(' · ')}</p>` : ''}</section>`;
  const body = `${slnLadder(l)}${went ? `<div class="banner" id="slWent">${ic('chat')}<span>Back from ${esc(chWords(went.ch) || 'the chat')}? Write down what was said, so the next person to open this page knows. <button class="link" data-act="slWentNo">Not now</button></span></div>` : ''}${slComposer(l)}${slnNextStrip(l)}${slTimeline(l, one)}`;
  const calls = slcLeadCard(l),
    more = slcQualCard(l) + slcFormsCard(l);
  const sale = slxSaleCard(l);
  const side = `${sale}${reach}${calls}${next}${more}${slDetails(l)}${slPeople(l)}${slEnd(l)}`;
  return `${head}<div class="sl-one ${desk ? 'wide' : ''}" id="slOne" data-id="${esc(l.id)}"><div class="sl-one-main">${desk ? body : sale + reach + calls + next + body}</div><div class="sl-one-side">${desk ? side : more + slDetails(l) + slPeople(l) + slEnd(l)}</div></div>`;
}
A.slWentNo = () => {
  SLS.went = null;
  render();
};

/* ---------- writing down a note or a conversation ---------- */
function slComposer(l) {
  const talk = SLO.tab === 'talk',
    ch = SLO.ch || (openChat(l)[0] || { ch: 'other' }).ch;
  return `<section class="card stack sl-comp" id="slComp">
    <div class="seg" role="tablist">${[
      ['talk', 'A conversation'],
      ['note', 'A note'],
    ]
      .map(
        ([k, w]) =>
          `<button type="button" role="tab" data-act="slCompTab" data-k="${k}" aria-pressed="${SLO.tab === k}" aria-selected="${SLO.tab === k}">${w}</button>`,
      )
      .join('')}</div>
    ${
      talk
        ? `<div class="sl-comp-o"><label class="f">Where<select class="inp" id="slCh" data-on="slCh">${SL_CH.map(([k, w]) => `<option value="${k}" ${k === ch ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label>
      <div class="f"><span>Who said it</span>${segHtml(
        'slDir',
        [
          ['us', 'You'],
          ['them', esc(l.first || 'They')],
        ],
        SLO.dir,
      )}</div></div>`
        : ''
    }
    <textarea class="inp" id="slText" rows="${talk ? 3 : 2}" maxlength="${talk ? 4000 : 2000}" data-on="slText" placeholder="${talk ? 'What was said. Paste the messages, or write the gist of a call.' : 'Something worth remembering about them. ' + (slTeam() ? 'Only your team sees notes.' : 'Only you see notes.')}">${esc(SLO.words)}</textarea>
    ${talk ? `<div id="slSplitBox">${slnSplitHtml(l)}</div>` : ''}
    <div class="between"><span class="tiny muted">${talk ? 'Your own record of a conversation had outside Ember.' : 'A note never moves them along the pipeline.'}</span><button class="btn sm ember" data-act="slLogGo" id="slLogGo">${talk ? 'Add to the timeline' : 'Save the note'}</button></div></section>`;
}
I.slText = el => {
  SLO.words = el.value;
  const box = $('#slSplitBox'),
    l = slLead(SLS.open);
  if (box && l) box.innerHTML = slnSplitHtml(l);
};
I.slCh = el => (SLO.ch = el.value);
SEG.slDir = v => (SLO.dir = v);
A.slCompTab = ({ k }) => {
  SLO.tab = k;
  render();
  if ($('#slText')) $('#slText').focus();
};
A.slLogGo = async (d, el) => {
  const id = SLS.open,
    t = (SLO.words || '').trim();
  if (!t) return toast(SL_WHY.empty);
  if (el) el.disabled = true;
  const was = slLead(id);
  try {
    await (
      await slApi()
    ).salesLog(
      id,
      SLO.tab === 'note' ? 'note' : 'talk',
      SLO.tab === 'note'
        ? { t }
        : { t, ch: ($('#slCh') || {}).value || SLO.ch || 'other', dir: SLO.dir, paste: t.includes('\n') },
    );
    SLO.words = '';
    if (SLS.went && SLS.went.id === id) SLS.went = null;
    const talked = SLO.tab !== 'note';
    if (talked) slnAfter(id, 'talk');
    await slOneFresh(id);
    const now = slLead(id);
    toast(
      was && now && was.stage !== now.stage
        ? 'Added. ' + leadName(now) + ' moved to ' + slStageOf(now).n + '.'
        : 'Added to their timeline.',
      'good',
    );
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- the timeline ---------- */
function slTimeline(l, one) {
  if (!one) return `<section class="card" id="slTl"><p class="empty">Opening their history.</p></section>`;
  const ctx = { stages: SLS.stages, names: slNames(), me: slMe(), tz: slcMyTz() },
    day = at => inDate(leadDay(at));
  let last = '';
  const rows = one.events
    .map(e => {
      const w = eventWords(e, ctx),
        d = day(e.at),
        head = d !== last ? `<div class="sl-tl-d">${esc(d.charAt(0).toUpperCase() + d.slice(1))}</div>` : '',
        mine = e.by === slMe() && ['note', 'talk'].includes(e.kind),
        text =
          e.kind === 'sale' && e.body && e.body.value != null && slMoney()
            ? [e.body.offer, 'Worth ' + moneyWords(e.body.value, slCur()) + ', typed in'].filter(Boolean).join(' · ')
            : e.kind === 'sale'
              ? (e.body && e.body.offer) || ''
              : w.text;
      last = d;
      return `${head}<div class="sl-ev ${w.tone} ${e.body && e.body.pin ? 'pinned' : ''}" data-ev="${e.id}"><div class="sl-ev-h"><b>${esc(w.head)}</b><span class="tiny muted">${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${e.body && e.body.ed ? ' · changed' : ''}</span>${e.kind === 'note' ? `<button class="link tiny" data-act="slPin" data-id="${esc(l.id)}" data-ev="${e.body && e.body.pin ? '' : e.id}">${e.body && e.body.pin ? 'Unpin' : 'Pin to their card'}</button>` : ''}${mine ? `<button class="link tiny" data-act="slEvEdit" data-ev="${e.id}">Change</button>` : ''}</div>${text ? `<p class="sl-ev-t">${esc(text)}</p>` : ''}</div>`;
    })
    .join('');
  return `<section class="card stack" id="slTl" data-tour="sales.timeline"><div class="between"><h2>Timeline</h2>${slAiSumBtn(l, one)}</div>${slAiSumHtml(l)}${rows || '<p class="small muted">Nothing yet.</p>'}${one.more ? `<button class="link" data-act="slTlMore" style="align-self:flex-start">Earlier</button>` : ''}${one.failed ? '<p class="tiny muted">Their history could not be read just now.</p>' : ''}</section>`;
}
A.slTlMore = async (d, el) => {
  const id = SLS.open,
    one = SLS.one[id];
  if (!one || !one.events.length) return;
  if (el) el.disabled = true;
  try {
    const more = await (await slApi()).salesLead(id, one.events[one.events.length - 1].at);
    one.events = one.events.concat(more.events.filter(e => !one.events.some(x => x.id === e.id)));
    one.more = more.more;
  } catch (e) {
    toast(slWhy(e));
  }
  render();
};
A.slPin = async ({ id, ev }) => {
  try {
    await (await slApi()).salesPin(id, ev ? Number(ev) : null);
    await slOneFresh(id);
  } catch (e) {
    toast(slWhy(e));
  }
};
A.slEvEdit = ({ ev }) => {
  const one = SLS.one[SLS.open],
    e = one && one.events.find(x => String(x.id) === String(ev));
  if (!e) return;
  openSheet(
    `${sh(e.kind === 'note' ? 'Change the note' : 'Change what was said')}<div class="sheet-b stack"><textarea class="inp" id="slEvText" rows="6" maxlength="${e.kind === 'note' ? 2000 : 4000}">${esc(e.body.t || '')}</textarea><p class="tiny muted">The timeline will say it was changed.</p></div><div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slEvSave" data-ev="${e.id}">Save</button></div>`,
  );
};
A.slEvSave = async ({ ev }, el) => {
  const t = ($('#slEvText').value || '').trim();
  if (!t) return toast(SL_WHY.empty);
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesEventEdit(Number(ev), t);
    closeAll();
    await slOneFresh(SLS.open);
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- follow-ups ---------- */
A.slTask = ({ lead, id }) => {
  const one = SLS.one[lead],
    t = (id && one && one.tasks.find(x => x.id === id)) || null,
    people = [
      [slMe(), 'You'],
      ...SLS.people.filter(p => p.id && p.id !== slMe() && p.status === 'active').map(p => [p.id, p.name]),
    ];
  if (SLS.ws !== slMe() && !people.some(p => p[0] === SLS.ws)) people.push([SLS.ws, 'The owner']);
  SLS.tk = { lead, id: id || '', was: t ? t.due : '' };
  openSheet(
    `${sh(t ? 'Change the follow-up' : 'A follow-up')}<div class="sheet-b stack">
    <label class="f">What you will do<input class="inp" id="slTkWhat" maxlength="200" value="${esc(t ? t.what : '')}" placeholder="Such as: ask what she thought of the plan"></label>
    ${t ? '' : `<div class="sl-picks">${['Message them', 'Ring them', 'Send the details', 'Check in'].map(w => `<button class="sl-pick" data-act="slTkWord" data-w="${w}">${w}</button>`).join('')}</div>`}
    <div class="sl-two"><label class="f">On<input class="inp" type="date" id="slTkDue" value="${t ? t.due : slDayIn(1)}"></label><label class="f">At, if it matters<input class="inp" type="time" id="slTkTm" value="${t ? esc(t.tm || '') : ''}"></label></div>
    <div class="sl-picks">${[
      [0, 'Today'],
      [1, 'Tomorrow'],
      [3, 'In 3 days'],
      [7, 'In a week'],
    ]
      .map(([n, w]) => `<button class="sl-pick" data-act="slTkDay" data-d="${slDayIn(n)}">${w}</button>`)
      .join('')}</div>
    ${people.length > 1 ? `<label class="f">For<select class="inp" id="slTkWho">${people.map(([k, w]) => `<option value="${esc(k)}" ${(t ? t.who : slMe()) === k ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label>` : ''}
    ${t ? `<label class="f">If you are moving the day, why<input class="inp" id="slTkWhy" maxlength="120" placeholder="Optional. It is kept on the timeline."></label>` : ''}</div>
    <div class="sheet-f"><button class="btn ghost" data-act="close">Cancel</button><button class="btn ember" data-act="slTkSave" id="slTkSave">${t ? 'Save' : 'Set it'}</button></div>`,
  );
  setTimeout(() => $('#slTkWhat') && !t && $('#slTkWhat').focus(), 50);
};
A.slTkWord = ({ w }) => {
  $('#slTkWhat').value = w;
};
A.slTkDay = ({ d }) => {
  $('#slTkDue').value = d;
};
A.slTkSave = async (d, el) => {
  const tk = SLS.tk,
    what = ($('#slTkWhat').value || '').trim(),
    due = $('#slTkDue').value;
  if (!what) return toast('Say what you will do.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return toast(SL_WHY.no_day);
  if (el) el.disabled = true;
  try {
    await (
      await slApi()
    ).salesTaskSave(tk.lead, tk.id || null, {
      what,
      due,
      tm: $('#slTkTm').value || '',
      who: $('#slTkWho') ? $('#slTkWho').value : '',
      why: $('#slTkWhy') ? ($('#slTkWhy').value || '').trim() : '',
    });
    closeAll();
    await slOneFresh(tk.lead);
    toast(tk.id ? 'Saved.' : 'Set for ' + inDate(due) + '.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- their details: each saved as it is left ---------- */
function slDetails(l) {
  const f = (k, label, val, more = '') =>
    `<label class="f sl-df">${label}<input class="inp" data-slf="${k}" value="${esc(val == null ? '' : String(val))}" ${more}></label>`;
  return `<section class="card stack" id="slDetails"><div class="between"><h2>Details</h2><span class="tiny muted" id="slSaved" aria-live="polite"></span></div>
    <div class="sl-two">${f('first', 'First name', l.first, 'maxlength="40"')}${f('last', 'Last name', l.last, 'maxlength="40"')}</div>
    ${f('ig', 'Instagram', l.ig ? '@' + l.ig : '', 'maxlength="80" autocapitalize="none" placeholder="@their.name"')}
    ${f('phone', 'Phone', l.phone, 'type="tel" maxlength="24"')}
    ${f('email', 'Email', l.email, 'type="email" maxlength="120" autocapitalize="none"')}
    ${l.contact ? f('contact', 'How to reach them, as you wrote it', l.contact, 'maxlength="80"') : ''}
    ${f('handle', 'Another account, such as TikTok or LinkedIn', l.handle, 'maxlength="60" autocapitalize="none"')}
    <div class="sl-two">${f('country', 'Country', l.country, 'maxlength="40"')}${f('tz', 'Their time zone', l.tz, 'maxlength="40" autocapitalize="none" list="slTzList" placeholder="Such as Europe/London"')}</div>
    <datalist id="slTzList">${SL_TZ_PICK.map(z => `<option value="${z}"></option>`).join('')}</datalist>
    <p class="tiny muted">A call's time is said to them in their own time zone once you add it.</p>
    ${slMoney() ? f('value', (l.kind === 'won' ? 'What it was worth, typed in, in ' : 'What they might be worth (expected), in ') + esc(slCur()), l.value, 'inputmode="decimal" maxlength="10"') : ''}
    ${f('tags', 'Tags, with commas between', (l.tags || []).join(', '), 'maxlength="200" placeholder="Such as: runner, new mum"')}
    <label class="f sl-df">Where they came from<select class="inp" data-slf="src" ${l.src ? 'disabled' : ''}><option value="">Not known</option>${SL_SRC.map(([k, w]) => `<option value="${k}" ${k === l.src ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label>
    ${slnRefField(l)}
    ${l.tag ? `<p class="small" id="slLinkTag">Came in on the link ${slLinkLabel(l.tag) ? `<b>${esc(slLinkLabel(l.tag))}</b> (tagged ${esc(l.tag)})` : `tagged <b>${esc(l.tag)}</b>`}.</p>` : ''}
    ${l.src ? '<p class="tiny muted">Where someone first came from is kept as it was.</p>' : ''}
    ${typeof mkSetLeadRow === 'function' ? mkSetLeadRow(l) : ''}</section>`;
}
document.addEventListener('change', async e => {
  const el = /** @type {HTMLInputElement} */ (e.target),
    k = el.dataset && el.dataset.slf,
    id = SLS.open,
    l = k && slLead(id);
  if (!l) return;
  const patch = {};
  if (k === 'value') {
    const v = el.value.trim().replace(',', '.');
    if (v && !/^\d+(\.\d{1,2})?$/.test(v)) return toast('Write what they might be worth as a number, such as 1200.');
    patch.value = v;
  } else if (k === 'tags') patch.tags = tagsClean(el.value);
  else if (k === 'ig') {
    if (el.value.trim() && !igKey(el.value)) return toast('That Instagram name does not look right.');
    patch.ig = igKey(el.value);
  } else if (k === 'email') {
    if (el.value.trim() && !emailOk(el.value)) return toast(SL_WHY.bad_email);
    patch.email = el.value.trim();
  } else if (k === 'tz') {
    if (el.value.trim() && !slTzOk(el.value.trim()))
      return toast('Choose a time zone from the list, such as Europe/London.');
    patch.tz = el.value.trim();
  } else if (k === 'first' && !el.value.trim()) {
    el.value = l.first;
    return toast(SL_WHY.no_name);
  } else patch[k] = el.value.trim();
  const said = $('#slSaved');
  if (said) said.textContent = 'Saving…';
  try {
    const r = await (await slApi()).salesLeadSave(SLS.ws, id, patch);
    await Promise.all([slLoad(true), slOneLoad(id, true)]);
    // the page is not drawn again while someone is still typing in another field: only what changed is
    const now = slLead(id);
    if ($('#slSaved')) $('#slSaved').textContent = 'Saved';
    if (now && $('#slOneName')) $('#slOneName').textContent = leadName(now);
    if (['ig', 'phone', 'email', 'src'].includes(k) && !document.activeElement.matches('[data-slf]')) render();
    if (r && r.same && slLead(r.same))
      toast('That is the same as ' + leadName(slLead(r.same)) + '. They may be one person.', '', {
        act: 'slLeadOpen',
        label: 'Open',
        data: { id: r.same },
      });
  } catch (err) {
    if (said) said.textContent = '';
    toast(slWhy(err));
  }
});

/* ---------- who looks after them (a team only) ---------- */
function slPeople(l) {
  if (!slTeam()) return '';
  const setters = SLS.people.filter(p => p.id && p.status === 'active' && p.setter),
    closers = SLS.people.filter(p => p.id && p.status === 'active' && p.closer),
    sel = (k, cur, list, can) =>
      `<label class="f sl-df">${k === 'setter' ? 'Setter' : 'Closer'}<select class="inp" data-on="slAssign" data-k="${k}" ${can ? '' : 'disabled'}><option value="">Nobody yet</option><option value="${esc(SLS.ws)}" ${cur === SLS.ws ? 'selected' : ''}>${SLS.ws === slMe() ? 'You' : 'The owner'}</option>${list
        .filter(p => p.id !== SLS.ws)
        .map(
          p =>
            `<option value="${esc(p.id)}" ${cur === p.id ? 'selected' : ''}>${esc(p.id === slMe() ? 'You' : p.name)}</option>`,
        )
        .join('')}</select></label>`;
  return `<section class="card stack" id="slPeople"><div class="between"><h2>Who looks after them</h2>${slTakeBtn(l)}</div><div class="sl-two">${sel('setter', l.setter, setters, slOwner() || !l.setter || l.setter === slMe())}${sel('closer', l.closer, closers, slOwner())}</div></section>`;
}
I.slAssign = async el => {
  const id = SLS.open,
    l = slLead(id);
  if (!l) return;
  const setter = el.dataset.k === 'setter' ? el.value || null : l.setter,
    closer = el.dataset.k === 'closer' ? el.value || null : l.closer;
  try {
    await (await slApi()).salesAssign(id, setter, closer);
    await slOneFresh(id);
    toast('Saved.', 'good');
  } catch (e) {
    toast(slWhy(e));
    render();
  }
};

/* ---------- inviting them, and deleting them ---------- */
function slEnd(l) {
  if (l.sample) return '';
  const canInvite =
    coachingOn() &&
    SLS.ws === Store.uid &&
    !l.link &&
    ['working', 'booked', 'showed', 'offer', 'won', 'new'].includes(l.kind);
  // someone in a seat with nothing to read here gets no empty card
  if (!slOwner() && !l.link && !l.code && !canInvite) return '';
  return `<section class="card stack" id="slEnd">
    ${l.link ? `<p class="small">${ic('check')} They accepted your invitation and are a client.</p>` : l.code ? `<p class="small">Invited, not in yet. <button class="link" data-act="cgInviteCopy" data-code="${esc(l.code)}">Copy their link</button></p>` : canInvite ? `<div class="stack" style="gap:6px"><b class="small">Ready to start?</b><span class="tiny muted">An invitation makes them a client once they accept. They choose what to share with you.</span><button class="btn sm ghost" data-act="slInvite" data-id="${esc(l.id)}" style="align-self:flex-start">${ic('send')} Invite them to Ember</button></div>` : ''}
    ${slOwner() ? `<button class="link sl-del" data-act="slDelAsk" data-id="${esc(l.id)}" style="align-self:flex-start">${ic('trash')} Delete this person</button>` : ''}</section>`;
}
/* An application is accepted, which makes its invitation and tells the lead (the database joins the two). Anyone
   else is invited as from Clients, with their name and email filled in. */
A.slInvite = async ({ id }) => {
  const l = slLead(id);
  if (!l) return;
  const a = l.app && (CG.inbox || []).find(x => x.id === l.app && x.status === 'new');
  if (a) {
    await A.cgAppYes({ id: a.id });
    return slOneFresh(id);
  }
  A.cgInvite();
  // the form remembers who it is for (a sample is on this device only, and is joined to nobody)
  if (CI && !CI.made) CI.lead = l.sample ? '' : id;
  setTimeout(() => ciPrefill(leadName(l), l.email), 60);
};
/* the invitation made from a lead's page: the lead is told its code, which is what joins the two when it is accepted.
   The invitation stands whatever happens here. */
async function slInviteMade(id, code) {
  try {
    await (await slApi()).salesInvited(id, code);
    if (SLS.open === id) await slOneFresh(id);
    else slLoad(true);
  } catch (e) {
    toast('The invitation is made, but it could not be noted on their page in Sales.');
  }
}
A.slDelAsk = ({ id }) => {
  const l = slLead(id);
  if (!l || !slOwner()) return;
  openSheet(
    `${sh('Delete ' + leadName(l) + '?')}<div class="sheet-b"><p>Their details, the timeline, the follow-ups and anything recorded about a call or a sale are deleted for good. This cannot be undone.</p>${l.link ? '<p class="small muted">They stay your client: only this sales record goes.</p>' : ''}</div><div class="sheet-f"><button class="btn ghost" data-act="close">Keep them</button><button class="btn ember" data-act="slDelGo" data-id="${esc(l.id)}">Delete</button></div>`,
  );
};
A.slDelGo = async ({ id }, el) => {
  if (el) el.disabled = true;
  try {
    await (await slApi()).salesDelete(id);
    closeAll();
    SLS.open = '';
    delete SLS.one[id];
    await slLoad(true);
    render();
    toast('Deleted.');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};

/* ---------- scripts: the coach's own words, ready to use ---------- */
A.slScripts = ({ id } = {}) => {
  SLS.sc = { lead: id || (SLS.open && !sheets.length ? SLS.open : ''), ed: null };
  openSheet(`${sh('Scripts')}<div class="sheet-b stack" id="slSc"></div>`);
  slScDraw();
};
function slScDraw() {
  const box = $('#slSc');
  if (!box) return;
  const l = SLS.sc.lead && slLead(SLS.sc.lead),
    own = Array.isArray(SLS.settings.scripts),
    list = scriptsOf(SLS.settings),
    me = { coach: ((CG.page && CG.page.name) || P.coachName || '').split(' ')[0] },
    ed = SLS.sc.ed;
  if (ed) {
    box.innerHTML = `<label class="f">Name<input class="inp" id="slScN" maxlength="40" value="${esc(ed.n || '')}" placeholder="Such as: First reply"></label>
      <label class="f">The words<textarea class="inp" id="slScT" rows="6" maxlength="1200" placeholder="Hi {first}, thanks for getting in touch...">${esc(ed.t || '')}</textarea></label>
      <p class="tiny muted">{first} becomes their first name and {coach} yours. Say what you offer plainly and promise no result.</p>
      <div class="row" style="gap:8px;justify-content:flex-end">${ed.id && own ? `<button class="btn sm ghost" data-act="slScDel" data-id="${esc(ed.id)}">Delete</button>` : ''}<button class="btn sm ghost" data-act="slScBack">Cancel</button><button class="btn sm ember" data-act="slScSave">Save</button></div>`;
    return;
  }
  box.innerHTML = `<p class="small muted">${l ? 'With ' + esc(l.first) + '’s name filled in. Copy one, or open the chat with it ready.' : 'Words you use again and again, with the person’s first name filled in when you use one.'}${own ? '' : ' These are examples to start from: make them yours.'}</p>
    ${
      list
        .map(s => {
          const words = scriptFill(s.t, l || { first: '{first}' }, me),
            ways = l ? openChat(l, words).filter(w => ['ig', 'wa', 'sms', 'email'].includes(w.ch)) : [];
          return `<div class="sl-sc"><div class="between"><b>${esc(s.n)}</b>${slOwner() ? `<button class="link tiny" data-act="slScEdit" data-id="${esc(s.id)}">Change</button>` : ''}</div><p class="sl-sc-t">${esc(words)}</p><div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm ghost" data-act="slScCopy" data-id="${esc(s.id)}">${ic('copy')} Copy</button>${ways
            .map(
              w =>
                `<a class="btn sm ghost" href="${esc(w.href)}" target="_blank" rel="noopener noreferrer" data-act="slScSend" data-sid="${esc(s.id)}" data-id="${esc(l.id)}" data-ch="${w.ch}">${esc(w.label)}</a>`,
            )
            .join('')}</div></div>`;
        })
        .join('') || '<p class="empty">No scripts yet.</p>'
    }
    ${slOwner() && list.length < SL_SCRIPT_MAX ? `<button class="btn sm ghost" data-act="slScEdit" data-id="" style="align-self:flex-start">${ic('plus')} A script of your own</button>` : ''}`;
}
const slScWords = sid => {
  const s = scriptsOf(SLS.settings).find(x => x.id === sid),
    l = SLS.sc.lead && slLead(SLS.sc.lead);
  return s ? scriptFill(s.t, l || {}, { coach: ((CG.page && CG.page.name) || P.coachName || '').split(' ')[0] }) : '';
};
A.slScCopy = ({ id }) => copyText(slScWords(id), 'Copied. Paste it into the chat.');
/* opening a chat with a script: Instagram takes no words in its link, so they are copied first */
A.slScSend = ({ sid, id, ch }) => {
  if (ch === 'ig') copyText(slScWords(sid), 'Copied. Paste it into Instagram.');
  SLS.went = { id, ch, at: Date.now() };
  SLO.ch = ch;
  SLO.dir = 'us';
  SLO.tab = 'talk';
  SLO.words = slScWords(sid);
  closeAll();
  render();
};
A.slScEdit = ({ id }) => {
  const s = scriptsOf(SLS.settings).find(x => x.id === id);
  SLS.sc.ed = s ? { ...s } : { id: '', n: '', t: '' };
  slScDraw();
};
A.slScBack = () => {
  SLS.sc.ed = null;
  slScDraw();
};
async function slScPut(list) {
  await (await slApi()).salesSettingsSave({ ...SLS.settings, scripts: list });
  await slLoad(true);
  SLS.sc.ed = null;
  slScDraw();
}
A.slScSave = async (d, el) => {
  const n = ($('#slScN').value || '').trim(),
    t = ($('#slScT').value || '').trim(),
    ed = SLS.sc.ed;
  if (!n || !t) return toast('Give the script a name and its words.');
  if (el) el.disabled = true;
  // the first change makes Ember's examples the coach's own list
  const list = scriptsOf(SLS.settings).map(s => ({ id: s.id, n: s.n, t: s.t, kind: s.kind || '' }));
  const at = list.findIndex(s => s.id === ed.id);
  if (at >= 0) list[at] = { ...list[at], n, t };
  else list.push({ id: 'c' + Date.now().toString(36), n, t, kind: '' });
  try {
    await slScPut(list.slice(0, SL_SCRIPT_MAX));
    toast('Saved.', 'good');
  } catch (e) {
    if (el) el.disabled = false;
    toast(slWhy(e));
  }
};
A.slScDel = async ({ id }) => {
  try {
    await slScPut(scriptsOf(SLS.settings).filter(s => s.id !== id));
  } catch (e) {
    toast(slWhy(e));
  }
};

/* the coach's own name for a tracked link of their page (Marketing's Links and sources), where the page's list
   has been read on this device; otherwise the tag stands as it is */
// eslint-disable-next-line no-undef
const slLinkLabel = code =>
  ((typeof WEB !== 'undefined' && WEB.links) || []).find(x => x.code === String(code || '').toLowerCase())?.label || '';
