/* Nothing lined up (Clients, B5): a programme in its last week, a meal plan or a package whose last day comes
   within a week with nothing set after it (lineupGaps in attention.js). Each is a reason for the one attention
   rule, a flag to watch ('lined'), and a meal plan or package ending is a To do row with the way to set the next
   (a programme's last week already has its own row, "Plan next"). Read from what the coach's app already holds:
   the client's status (where training is shared), the coach's own Library and what it sent. Nothing is stored,
   sent to the client or asked of Ember AI. A sample client has nothing dated, so is never said to have a gap. */
/* the programme after this one is already set or sent (progLined in attention.js) */
function progLinedFor(c) {
  const r = (c && CO.clients[c.id]) || {},
    p = S.progs[r.progId] || TEMPLATES.find(t => t.id === r.progId),
    no = (c.resp || {}).prog;
  return progLined(
    {
      now: (c.st || {}).progN,
      next: p ? p.n : '',
      on: r.progOn,
      sent: r.progGave,
      no: no && no.yes === false ? no.d : '',
    },
    today(),
  );
}
function lineupOf(c) {
  if (!c || c.kind !== 'live' || !c.link || c.paused || c.self || !guided()) return [];
  const st = c.st || {},
    tk = today(),
    plans = typeof mpQueueOf === 'function' ? mpQueueOf(c) || [] : [],
    pkgs =
      typeof pkgRunsFor === 'function'
        ? pkgRunsFor(c).map(r => ({
            title: r.title,
            start: r.start,
            len: pkgLength(r.body, r.mods),
            next: !!(r.body && pkgClean(r.body).next),
            paused: !!r.paused,
          }))
        : [];
  return lineupGaps(
    {
      prog: st.progN && !progLinedFor(c) ? { n: st.progN, wk: st.progWk, weeks: st.progWeeks } : null,
      plans: plans.map(m => ({ title: m.title, from: m.from, to: m.to, state: m.state })),
      pkgs,
    },
    tk,
  );
}
const LINEUP_WORDS = { prog: 'Programme', plan: 'Meal plan', pkg: 'Phase' };
const lineupWords = g => LINEUP_WORDS[g.k] + ' ends ' + (g.ends ? inDate(g.ends) : 'this week') + ', nothing after it';
ATTN_MORE.push(c =>
  lineupOf(c).map(g => ({ k: 'lined', words: lineupWords(g), n: 1, level: /** @type {'watch'} */ ('watch') })),
);
/* the rows for the coach's To do: a meal plan or a package (a programme has its own row already) */
function lineupQueueRows(c) {
  return lineupOf(c)
    .filter(g => g.k !== 'prog')
    .map(g => ({
      id: 'lined:' + c.id + ':' + g.k + ':' + g.ends,
      pri: 29,
      c,
      tone: 'gold',
      what: LINEUP_WORDS[g.k] + ' ends ' + inDate(g.ends) + ' with nothing after it',
      why: g.name,
      go: g.k === 'plan' ? 'Line up the next' : 'Start the next',
      act:
        g.k === 'plan'
          ? `data-act="mpStartFor" data-c="${c.id}"`
          : `data-act="pkgStartFor" data-c="${c.id}" data-date="${addDays(g.ends, 1)}"`,
    }));
}
