/* ================= Ember AI: allowances and daily limits =================
   Owner's approval, 15 December 2026, of "Ember AI allowances and limits: the plan"
   (https://claude.ai/artifact/Wz5UwAM8vZad1vHDifH41R), all ten figures as recommended. The server holds to every
   figure (supabase/functions/ai/handler.js, supabase/functions/_shared/ai-limits.js); this file only shows them:
   a coach's allowance row in Settings, a quiet "left today" when few are left, the question asked once before the
   first task that reads business data, and an Ember admin's screen with today's spend, the figures and two off
   switches. Only counts of use are kept and shown, never what was asked. Nothing here names a price or a plan. */
const AIL = { mine: null, at: 0, busy: false, said: { coach: -1, me: -1 }, adm: null, admBusy: false };
/* the browser test stands in for the server with window.__ailStand, honoured only in the device-only mode */
const ailStand = () => !Store.durable && guided() && !!window.__ailStand;
const ailOn = () => (ailStand() || (Store.durable && authConfigured())) && guided() && !DEMO && !LENS;
const ailAdmin = () => (ailStand() ? !!window.__ailStand.admin : !!EC.admin);
const ailRpc = async (name, args) => {
  if (ailStand()) return window.__ailStand.rpc(name, args);
  const { data, error } = await (await supabaseClient()).rpc(name, args);
  if (error) throw error;
  return data;
};
/* today's allowance for the side in view: the coach's desk for their clients, else the diary's */
const aiDaily = () =>
  isCoach() ? (AIL.mine ? AIL.mine.desk.of : AI_LIMITS_DEFAULT.desk.none) : AIL.mine ? AIL.mine.diary.of : AI_DAILY;

async function aiMineLoad(force) {
  if (!ailOn() || AIL.busy || (!force && Date.now() - AIL.at < 60000)) return;
  AIL.busy = true;
  try {
    const m = await ailRpc('ai_my_allowance');
    const n = v => Math.max(0, Math.round(Number(v) || 0));
    AIL.mine = {
      diary: { used: n(m && m.diary && m.diary.used), of: n(m && m.diary && m.diary.of) || AI_DAILY },
      desk: {
        used: n(m && m.desk && m.desk.used),
        of: n(m && m.desk && m.desk.of) || AI_LIMITS_DEFAULT.desk.none,
      },
      off: { coach: !!(m && m.off && m.off.coach), me: !!(m && m.off && m.off.me) },
      month: (Array.isArray(m && m.month) ? m.month : [])
        .map(x => ({ kind: String(x.kind || 'other'), side: x.side === 'coach' ? 'coach' : 'me', n: n(x.calls) }))
        .filter(x => x.n),
    };
    AIL.at = Date.now();
    if (S.tab === 'settings') render();
    else if (S.tab === 'ai' && $('#aiPage') && !$('#aiMeter b')) render();
  } catch (e) {
    AIL.at = Date.now();
  } finally {
    AIL.busy = false;
  }
}

/* the server says how many are left after each answer: a word only once few are left, and not after every one */
function aiLeftSeen(left) {
  if (!left || typeof left.n !== 'number') return;
  const side = left.side === 'coach' ? 'coach' : 'me',
    n = Math.max(0, Math.round(left.n));
  if (AIL.mine) {
    const b = side === 'coach' ? AIL.mine.desk : AIL.mine.diary;
    b.of = Math.round(Number(left.of)) || b.of;
    b.used = Math.max(0, b.of - n);
  }
  const under = side === 'coach' ? 20 : 10;
  if (n >= under) return void (AIL.said[side] = -1);
  const due = AIL.said[side] < 0 || n === 10 || n === 5 || n <= 2;
  if (!due || AIL.said[side] === n) return;
  AIL.said[side] = n;
  toast(
    n === 0
      ? side === 'coach'
        ? 'That was the last of today’s Ember AI for your clients. It starts again at midnight.'
        : 'That was the last of today’s Ember AI. It starts again at midnight.'
      : n +
          (n === 1 ? ' Ember AI request' : ' Ember AI requests') +
          ' left today' +
          (side === 'coach' ? ' for your clients' : ''),
  );
}

/* ---------- asked once, before the first task that reads a coach's business data ----------
   A task marked `business: true` in ai-tasks.js (the Sales and Command work adds them). The sentence is the
   owner's draft of 15 December 2026, his to change. */
const AI_BIZ_WORDS =
  'Ember AI can also read your leads’ enquiries and notes, the transcripts you paste and your business figures to prepare summaries, drafts and reviews. A lead’s email and phone number are never sent, and a pasted transcript is not kept.';
function aiBizConsent(input) {
  const name = Array.isArray(input) ? input[0] : '',
    task = typeof name === 'string' && name ? TASKS[name] : null;
  if (!task || !task.business || !guided() || (CONSENT && CONSENT.aiBiz === true)) return Promise.resolve();
  return new Promise((res, rej) => {
    let done = false;
    const end = yes => {
      if (done) return;
      done = true;
      if (yes) {
        saveConsent({ aiBiz: true, aiBizAt: nowIso() });
        res(undefined);
      } else rej({ code: 'ai_declined' });
    };
    A.aiBizYes = () => {
      end(true);
      closeSheet();
    };
    openSheet(
      `${sh('Ember AI and your business')}<div class="sheet-b"><p>${AI_BIZ_WORDS}</p>
      <p class="small">As before, what you send is processed by an outside AI service in the United States, and nothing it writes reaches anyone until you send it.</p>
      <p class="tiny muted">You can switch Ember AI off at any time under ${setAt('data')}. <a class="link" href="./privacy.html" target="_blank" rel="noopener">Privacy notice</a></p></div>
      <div class="sheet-f stack"><button class="btn ember" data-act="aiBizYes" id="aiBizYes">Allow and continue</button><button class="btn ghost" data-act="close">Not now</button></div>`,
    );
    sheets[sheets.length - 1]._onClose = () => end(false);
  });
}

/* ---------- a coach's own allowance, in Settings, Ember AI and automations ---------- */
function aiAllowanceRows() {
  if (!ailOn()) return [stRowHtml('Requests a day', 'Your daily allowance', `<span class="st-v">${AI_DAILY}</span>`)];
  aiMineLoad();
  const m = AIL.mine;
  if (!m)
    return [stRowHtml('Today', 'Ember AI for your clients and for your own diary', '<span class="st-v">…</span>')];
  const left = b => Math.max(0, b.of - b.used);
  const month = m.month.slice(0, 6);
  return [
    `<div class="st-r" id="aiMine"><div class="st-k"><b>Today</b><small>${fmt(left(m.desk))} of ${fmt(m.desk.of)} left for your clients, ${fmt(left(m.diary))} of ${fmt(m.diary.of)} for your own diary. It starts again at midnight.</small></div></div>`,
    m.off.coach || m.off.me
      ? stRowHtml(
          'Paused',
          m.off.coach ? 'Ember AI is paused for coaches for now' : 'Ember AI is paused for everyday use for now',
          '',
        )
      : '',
    month.length
      ? `<div class="st-r ail-mr" id="aiMonth"><div class="st-k"><b>This month</b><small>How often each kind was used. What was asked is never kept.</small></div><div class="ail-m">${month
          .map(
            x =>
              `<span><b>${fmt(x.n)}</b><small>${esc(AI_KIND_NAMES[x.kind] || AI_KIND_NAMES.other)}${x.side === 'me' ? ' · own diary' : ''}</small></span>`,
          )
          .join('')}</div></div>`
      : '',
  ];
}

/* ---------- an Ember admin: today's spend, the figures, the off switches ---------- */
const aiAdminRow = () =>
  ailOn() && ailAdmin()
    ? stLink('aiAdmin', 'Ember AI limits', 'Today’s spend, the allowances and the off switches', 'Admin')
    : '';
function aiBellRows() {
  if (!ailOn() || !ailAdmin()) return [];
  if (!AIL.adm) aiAdmLoad(true);
  const w = (AIL.adm && AIL.adm.warned) || [];
  return w.map(side => ({
    key: 'aiw:' + AIL.adm.day + ':' + side,
    at: new Date(AIL.adm.at || Date.now()).toISOString(),
    hot: true,
    icon: 'spark',
    who: 'Ember AI',
    s:
      (side === 'coach' ? 'Coaches have' : 'Everyday use has') +
      ' used ' +
      Math.round(AIL.adm.limits.warn * 100) +
      '% of today’s limit',
    go: 'aiadm',
  }));
}
async function aiAdmLoad(quiet) {
  if (!ailOn() || AIL.admBusy || (quiet && AIL.adm && Date.now() - AIL.adm.at < 300000)) return;
  AIL.admBusy = true;
  try {
    const r = (await ailRpc('ai_admin_today')) || {};
    AIL.adm = {
      at: Date.now(),
      day: String(r.day || today()),
      limits: aiLimitsClean(r.limits),
      // the plans as the database has them: a plan added or renamed gets a row with no release
      tiers: (Array.isArray(r.tiers) ? r.tiers : [])
        .filter(x => x && /^[a-z][a-z0-9]{1,23}$/.test(x.tier) && x.tier !== 'none')
        .map(x => ({ tier: String(x.tier), name: String(x.name || x.tier), sale: x.on_sale !== false })),
      spend: { coach: Number(r.spend && r.spend.coach) || 0, me: Number(r.spend && r.spend.me) || 0 },
      people: { coach: Number(r.people && r.people.coach) || 0, me: Number(r.people && r.people.me) || 0 },
      month: (Array.isArray(r.month) ? r.month : []).map(x => ({
        task: String(x.task || ''),
        kind: String(x.kind || 'other'),
        side: x.side === 'coach' ? 'coach' : 'me',
        n: Number(x.calls) || 0,
        cost: Number(x.cost) || 0,
      })),
      warned: (Array.isArray(r.warned) ? r.warned : []).filter(s => s === 'coach' || s === 'me'),
    };
  } catch (e) {
    if (!quiet) toast('Could not read today’s figures. Try again in a moment.', 'bad');
  } finally {
    AIL.admBusy = false;
  }
  const b = document.getElementById('ailAdmB');
  if (b) b.innerHTML = aiAdmHtml();
}
A.aiAdmin = () => {
  if (!ailAdmin()) return;
  openSheet(`${sh('Ember AI limits')}<div class="sheet-b stack" id="ailAdmB">${aiAdmHtml()}</div>`, true);
  aiAdmLoad();
};
/* a row for each plan: the database's list, else Ember's own three */
const aiAdmTiers = a =>
  a.tiers && a.tiers.length
    ? a.tiers
    : ['starter', 'pro', 'unlimited'].map(t => ({ tier: t, name: t[0].toUpperCase() + t.slice(1), sale: true }));
const usd = v => '$' + (Number(v) || 0).toFixed(2);
function aiAdmHtml() {
  const a = AIL.adm;
  if (!a) return '<p class="empty">Loading today’s figures.</p>';
  const L = a.limits;
  const bar = side => {
    const of = L.ceiling[side],
      p = of ? Math.min(100, Math.round((a.spend[side] / of) * 100)) : 0;
    return `<div class="ail-s" data-side="${side}"><div class="between"><b>${AI_SIDE_NAMES[side]}</b><span class="small">${usd(a.spend[side])} of ${usd(of)}${L.off[side] ? ' · <span class="pill bad">Off</span>' : ''}</span></div><div class="ail-bar" role="img" aria-label="${p}% of today’s limit"><i style="width:${p}%"${p >= L.warn * 100 ? ' class="hot"' : ''}></i></div><small class="muted">${fmt(a.people[side])} ${a.people[side] === 1 ? 'person' : 'people'} today</small></div>`;
  };
  const num = (id, label, sub, v, min, max, step = 1) =>
    stRowHtml(
      label,
      sub,
      `<input class="inp ail-n" type="number" inputmode="decimal" id="${id}" value="${v}" min="${min}" max="${max}" step="${step}" data-save="aiLim" aria-label="${esc(label)}">`,
      id + 'R',
    );
  const month = a.month.slice(0, 20);
  return `<p class="small muted">The day runs midnight to midnight, UTC. Every figure here changes Ember AI for everyone at once, without a release. Only counts and costs are kept, never what was asked.</p>
  <section class="card stack" id="ailToday"><b>Today</b>${bar('coach')}${bar('me')}</section>
  ${stGroup(
    'Switch Ember AI off',
    [
      stRowHtml(
        'For coaches',
        'Every coach’s Ember AI pauses until switched back on',
        stSwitch('aiOff', L.off.coach, 'Ember AI for coaches off', 'data-side="coach"'),
      ),
      stRowHtml(
        'For everyday use',
        'Photos, voice and everything else on a person’s own diary',
        stSwitch('aiOff', L.off.me, 'Ember AI for everyday use off', 'data-side="me"'),
      ),
    ],
    'Each person’s own switch under Settings stays as it is.',
  )}
  ${stGroup('Daily limits, in US dollars', [
    num('ailCC', 'Coaches', 'What Ember spends on coaches’ requests in a day', L.ceiling.coach, 1, 500, 1),
    num('ailCM', 'Everyday use', 'What Ember spends on everyone’s own diary in a day', L.ceiling.me, 1, 500, 1),
    num('ailW', 'Tell admins at', 'Per cent of a limit', Math.round(L.warn * 100), 50, 99, 1),
  ])}
  ${stGroup(
    'Requests a day, for each person',
    [
      num('ailD', 'Own diary', 'Everyone, coach or not', L.diary, 0, 2000),
      num('ailK0', 'A coach’s clients', 'While coach plans are not switched on', L.desk.none, 0, 2000),
      ...aiAdmTiers(a).map(t =>
        num(
          'ailK-' + t.tier,
          'On ' + t.name,
          t.sale ? '' : 'Not on sale',
          t.tier in L.desk ? L.desk[t.tier] : L.desk.none,
          0,
          2000,
        ),
      ),
      num('ailS', 'A setter or closer', 'Once sales seats exist', L.seat, 0, 2000),
    ],
    'A coach’s clients and their own diary are counted apart.',
  )}
  <section class="card stack" id="ailMonth"><b>This month by task</b>${
    month.length
      ? `<div class="ail-t">${month
          .map(
            x =>
              `<div class="between"><span class="grow ell">${esc(x.task)}<small class="muted"> · ${esc(AI_KIND_NAMES[x.kind] || AI_KIND_NAMES.other)} · ${x.side === 'coach' ? 'coach' : 'everyday'}</small></span><span class="small">${fmt(x.n)} · ${usd(x.cost)}</span></div>`,
          )
          .join('')}</div>`
      : '<p class="small muted">Nothing used yet this month.</p>'
  }</section>`;
}
/* the figures go cleaned, and the server cleans them again; a figure out of range falls back to Ember's own */
async function aiAdmSave(patch) {
  if (!AIL.adm) return;
  const L = aiLimitsClean({
    ...AIL.adm.limits,
    ...patch,
    ceiling: { ...AIL.adm.limits.ceiling, ...(patch.ceiling || {}) },
    desk: { ...AIL.adm.limits.desk, ...(patch.desk || {}) },
    off: { ...AIL.adm.limits.off, ...(patch.off || {}) },
  });
  try {
    await ailRpc('ai_admin_set', { p: L });
    AIL.adm.limits = L;
    toast('Saved. Ember AI follows it within a minute.');
  } catch (e) {
    toast('Could not save. Try again in a moment.', 'bad');
  }
  const b = document.getElementById('ailAdmB');
  if (b) b.innerHTML = aiAdmHtml();
}
STV.aiLim = el => {
  const v = Number(el.value);
  const lo = Number(el.getAttribute('min')),
    hi = Number(el.getAttribute('max'));
  if (!Number.isFinite(v) || el.value === '' || v < lo || v > hi) {
    // never saved, and never quietly put back as if it had been
    toast(`Not saved: it has to be between ${fmt(lo)} and ${fmt(hi)}.`, 'bad');
    const b = document.getElementById('ailAdmB');
    if (b && AIL.adm) b.innerHTML = aiAdmHtml();
    return;
  }
  const p =
    {
      ailCC: { ceiling: { coach: v } },
      ailCM: { ceiling: { me: v } },
      ailW: { warn: v / 100 },
      ailD: { diary: v },
      ailK0: { desk: { none: v } },
      ailS: { seat: v },
    }[el.id] || (el.id.startsWith('ailK-') ? { desk: { [el.id.slice(5)]: v } } : null);
  if (p) aiAdmSave(p);
};
A.aiOff = ({ side }) => {
  if (!AIL.adm || (side !== 'coach' && side !== 'me')) return;
  aiAdmSave({ off: { [side]: !AIL.adm.limits.off[side] } });
};
