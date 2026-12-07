/* ================= Brief me: one client before a call or a check-in =================
   A panel over the client's page: the last 7, 14 or 30 days (seven until the coach chooses, kept on this
   computer) as four small charts counted by Ember (calories against target, the weight trend, sessions done
   against planned, habits done), each with a line on what stands out, then Ember AI's read of the same days.
   The charts and their lines are counted here from the copy the client shares (cvData, hbFor), by the rules in
   brief.js: Ember AI writes none of them. An area the client does not share is left out and says so. Ember AI is
   told what it was told before (the weekly figures, the coach's notes, the last check-in), cut to the days
   chosen, with a line a day of what Ember itself recorded; steps, sleep and recovery are never sent. Asking
   again for another span is the coach's press, since each read counts toward the day's allowance. */
const BR = { cid: '', n: 7, reads: {}, busy: 0 };
const brN = () => briefSpan(LS.get('ember:brDays'));
SEG.brDays = v => {
  LS.set('ember:brDays', +v);
  BR.n = briefSpan(v);
  brDraw();
};
A.coClientBrief = () => {
  const c = getClient(CC);
  if (!c || !AI.sample) return toast('This needs Ember AI, which is not available in this view.');
  if (BR.cid !== c.id) Object.assign(BR, { cid: c.id, reads: {}, busy: 0 });
  BR.n = brN();
  const box = openSheet(
    `${sh('Before you talk to ' + c.name.split(' ')[0])}<div class="sheet-b br" id="brBody"></div>`,
    true,
  );
  box.parentElement.classList.add('br-dlg');
  brDraw();
  if (!BR.reads[BR.n]) brAsk();
};
A.brAsk = () => brAsk();

/* what the four charts show, counted from what the client shares */
function brFacts(c) {
  const D = cvData(c),
    tk = today(),
    days = briefDays(tk, BR.n),
    f = hbFor(c),
    marksOf = k => {
      if (!f.set.length) return null;
      const wk = weekStart(k),
        i = wdOf(k),
        ms = f.set.map(h => (hbMarksAt(f, h, wk) || '')[i] || '');
      return ms.some(Boolean) ? ms : null;
    };
  return {
    D,
    days,
    food: D.shares('food') && D.diary ? briefFood(days, D.hist, (D.t || {}).k || 0) : null,
    weight: D.shares('weight') ? briefWeight(days, D.wts) : null,
    train: D.shares('training') ? briefTrain(days, tk, D.sess, calPlanDays(c, D), wdOf) : null,
    habits: f.set.length ? briefHabits(days, tk, marksOf) : null,
    hbSet: f.set.length,
    sample: c.kind === 'sample',
  };
}

function brCard(id, title, big, chart, line, off) {
  return `<section class="br-c" id="${id}"><div class="between"><b>${title}</b>${off ? '<span class="pill">Not shared</span>' : ''}</div>${
    off
      ? `<p class="small muted">${off}</p>`
      : `<div class="br-big">${big}</div>${chart ? chBox(chart, 'br-ch') : ''}<p class="small br-l">${esc(line)}</p>`
  }</section>`;
}

function brCharts(c, x) {
  const { D, days } = x,
    first = esc(D.first),
    N = days.length,
    labels = chDayLabels(days),
    tg = (D.t || {}).k || 0,
    out = [];
  // calories against target
  if (!D.shares('food')) out.push(brCard('brFood', 'Calories', '', '', '', `${first} does not share food with you.`));
  else if (!x.food)
    out.push(brCard('brFood', 'Calories', '', '', '', 'A food diary shows for clients with their own Ember account.'));
  else
    out.push(
      brCard(
        'brFood',
        'Calories',
        x.food.logged ? `${fmt(x.food.avg)}<small> kcal a day${tg ? ' of ' + fmt(tg) : ''}</small>` : '–',
        chBars(
          days.map((k, i) => ({
            v: x.food.vals[i],
            tone: x.food.vals[i] == null ? '' : { in: 'good', under: 'ice', over: 'gold' }[cvNear(x.food.vals[i], tg)],
            tip: shortDate(k) + ': ' + (x.food.vals[i] == null ? 'nothing logged' : fmt(x.food.vals[i]) + ' kcal'),
          })),
          {
            guide: tg,
            guideLabel: tg ? fmt(tg) : '',
            h: 96,
            labels,
            say: 'Calories each day for the last ' + N + ' days',
          },
        ),
        x.food.line,
      ),
    );
  // the weight trend
  if (!x.weight) out.push(brCard('brWeight', 'Weight', '', '', '', `${first} does not share weight with you.`));
  else
    out.push(
      brCard(
        'brWeight',
        'Weight',
        x.weight.n
          ? `${x.weight.vals.filter(v => v != null).pop()}<small> kg${x.weight.change ? ', ' + (x.weight.change > 0 ? '+' : '−') + Math.abs(x.weight.change) + ' kg' : ''}</small>`
          : '–',
        x.weight.n >= 2
          ? chLine(x.weight.vals, { h: 96, dots: true, labels, say: 'Weigh-ins over the last ' + N + ' days' })
          : (ws =>
              // too few in these days for a line: the last six weigh-ins, said as such
              ws.length >= 2
                ? chLine(
                    ws.map(w => w.kg),
                    {
                      h: 96,
                      dots: true,
                      labels: [shortDate(ws[0].d), 'Last ' + ws.length + ' weigh-ins', shortDate(ws[ws.length - 1].d)],
                      say: 'The last ' + ws.length + ' weigh-ins',
                    },
                  )
                : '')(
              D.wts
                .filter(w => w.d <= days[days.length - 1])
                .slice()
                .sort((a, b) => (a.d < b.d ? -1 : 1))
                .slice(-6),
            ),
        x.weight.line,
      ),
    );
  // sessions done against planned
  if (!x.train) out.push(brCard('brTrain', 'Training', '', '', '', `${first} does not share training with you.`));
  else
    out.push(
      brCard(
        'brTrain',
        'Training',
        x.train.planned
          ? `${x.train.hit}<small> of ${x.train.planned} planned</small>`
          : `${x.train.done}<small> session${x.train.done === 1 ? '' : 's'}</small>`,
        chBars(
          x.train.per.map((d, i) => {
            const late = !!x.train.late[i - 1];
            return {
              v: d.n || null,
              tone: d.plan || late ? 'good' : 'ember',
              tip:
                shortDate(d.k) +
                ': ' +
                (d.n
                  ? d.n +
                    ' session' +
                    (d.n === 1 ? '' : 's') +
                    (d.plan ? '' : late ? ', the day after a planned one' : ', an extra day')
                  : d.plan
                    ? x.train.late[i]
                      ? 'planned, done the next day'
                      : d.past
                        ? 'planned, nothing logged'
                        : 'planned'
                    : 'no session'),
            };
          }),
          { h: 96, max: 1, labels, say: 'Sessions each day for the last ' + N + ' days' },
        ),
        x.train.line,
      ),
    );
  // habits done
  if (!x.hbSet)
    out.push(
      brCard('brHabits', 'Habits', '–', '', `You have not set ${first} any habits. Set one from Set up, Habits.`),
    );
  else if (!x.habits)
    out.push(
      brCard(
        'brHabits',
        'Habits',
        '–',
        '',
        `Which days ${first} did their habits arrives with their app's weekly summary. Nothing has come back for these days yet.`,
      ),
    );
  else
    out.push(
      brCard(
        'brHabits',
        'Habits',
        x.habits.of ? `${Math.round((x.habits.done / x.habits.of) * 100)}%<small> done</small>` : '–',
        chBars(
          x.habits.per.map(d => ({
            v: d.none || !d.of ? null : Math.max(4, Math.round((d.done / d.of) * 100)),
            tone: d.of && d.done === d.of ? 'good' : 'gold',
            tip:
              shortDate(d.k) +
              ': ' +
              (d.none ? 'nothing back' : d.of ? d.done + ' of ' + d.of + ' done' : 'nothing asked'),
          })),
          { h: 96, max: 100, labels, say: 'Habits done each day for the last ' + N + ' days' },
        ),
        x.habits.line,
      ),
    );
  return out.join('');
}

function brRead(c) {
  const r = BR.reads[BR.n],
    first = esc(c.name.split(' ')[0]);
  if (BR.busy === BR.n)
    return `<div class="busy"><div class="spinner"></div>Ember AI is reading the last ${BR.n} days</div>`;
  if (!r)
    return `<p class="small muted">Ember AI has not read these ${BR.n} days yet.</p><button class="btn sm ghost" data-act="brAsk" id="brAskGo" style="align-self:flex-start">${ic('spark')} Ask Ember AI about the last ${BR.n} days</button>`;
  if (r.err)
    return `<div class="banner">${ic('spark')}<span>${esc(r.err)} <button class="link" data-act="brAsk">Try again</button></span></div>`;
  const list = (title, cls, xs) =>
    Array.isArray(xs) && xs.length
      ? `<div class="br-ls ${cls}"><b class="small">${title}</b><ul>${xs
          .slice(0, 3)
          .map(v => `<li class="small">${esc(String(v))}</li>`)
          .join('')}</ul></div>`
      : '';
  return `<p class="br-sum">${esc(String(r.summary || ''))}</p><div class="br-three">${list('Went well', 'good', r.wins)}${list('Not moving', 'gold', r.stuck)}${list('Worth asking', '', r.ask)}</div><p class="tiny muted">Written by Ember AI from the figures ${first} shares that Ember itself recorded, your notes and their last check-in. It can be wrong: it is a prompt for your own reading, not a replacement for it.</p>`;
}

function brDraw() {
  const b = $('#brBody'),
    c = getClient(BR.cid);
  if (!b || !c) return;
  const x = brFacts(c);
  b.innerHTML = `<div class="between br-top"><p class="small muted">${x.sample ? '<span class="pill">Sample</span> ' : ''}${esc(longDate(x.days[0]))} to today</p>${segHtml(
    'brDays',
    BRIEF_SPANS.map(n => [String(n), n + ' days']),
    String(BR.n),
  )}</div>
    <div class="br-g">${brCharts(c, x)}</div>
    <p class="tiny muted">The charts and the line under each are counted by Ember from what ${esc(x.D.first)} shares. Steps, sleep and recovery are left out here and from what Ember AI is told.</p>
    <section class="br-ai" id="brAi"><div class="between"><h2>Ember AI's read</h2><span class="src e">Ember AI</span></div>${brRead(c)}</section>`;
}

async function brAsk() {
  const c = getClient(BR.cid);
  if (!c || !AI.sample || BR.busy) return;
  const n = BR.n,
    x = brFacts(c),
    D = x.D,
    weeks = (cvWeeksRows(c, D) || []).slice(-(Math.ceil(n / 7) + 1)),
    ck = D.cks.find(k => k.kind === 'checkin');
  BR.busy = n;
  delete BR.reads[n];
  brDraw();
  let r;
  try {
    r = await AI.sample.json(
      [
        'client_brief',
        {
          name: c.name.split(' ')[0],
          goal: c.goal || 'not stated',
          weeks: weeks.map(aiWeek).join('\n') || 'none shared yet',
          notes:
            (c.notes || [])
              .slice(0, 6)
              .map(m => m.d + ': ' + m.t)
              .join('\n') || 'none',
          last: ck
            ? ck.answers
                .filter(a => a.a)
                .map(a => a.q + '\n' + a.a)
                .join('\n\n')
                .slice(0, 2500)
            : 'none yet',
          span: String(n),
          days:
            briefDayLines({
              days: x.days,
              hist: D.hist,
              sess: D.shares('training') ? D.sess : [],
              wts: D.shares('weight') ? D.wts : [],
              habits: x.habits,
              shares: a => D.shares(a) && (a !== 'food' || D.diary),
              today: today(),
            }) || 'nothing recorded',
        },
      ],
      { cache: false },
    );
  } catch (e) {
    r = { err: aiError(e) };
  }
  BR.reads[n] = r && typeof r === 'object' ? r : { err: 'Ember AI did not answer. Try again in a moment.' };
  BR.busy = 0;
  if (BR.cid === c.id) brDraw();
}
