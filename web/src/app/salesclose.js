// @ts-check
/* Sales, round 3: the close, the cash and the hand-over. The rules, with no screen in them.

   A call that happened ends in one of five results; a sale says what was agreed (an offer's name, what it is
   worth over its term, a deposit and instalments) and a payment is typed in against it. Money here is the
   team's own record: Ember takes no payment in Sales. The database's side is
   supabase/migrations/20270124100000_sales_close.sql, and closeLocal below answers as it does for the sample
   pipeline and the browser test: change one, change the other. */

/** What gets in the way, as words to tap during a call: [key, words, a question to ask]. The questions are
 *  examples for the coach to make their own. Keys are what the database keeps (a-z and _, 16 at most). */
export const SL_OBJ = [
  ['price', 'The price', 'What would it need to do for you to be worth that?'],
  ['timing', 'Not the right time', 'What would be different in a month?'],
  ['partner', 'Needs to ask someone', 'What do you think they will ask you?'],
  ['think', 'Wants to think about it', 'What is the part you are unsure of?'],
  ['time', 'No time to train', 'What does a normal week look like for you?'],
  ['tried', 'Tried before, it did not last', 'What made it stop last time?'],
  ['trust', 'Not sure it will work', 'What would you need to see in the first month?'],
  ['alone', 'Wants to do it alone', 'How has doing it alone gone so far?'],
  ['other', 'Something else', ''],
];
export const slObjWords = k => (SL_OBJ.find(x => x[0] === k) || ['', ''])[1];
/** @param {any} list */
export function slObjClean(list) {
  const out = [];
  for (const v of Array.isArray(list) ? list : []) {
    const k = String(v).slice(0, 16);
    if (/^[a-z_]{2,16}$/.test(k) && !out.includes(k) && out.length < 8) out.push(k);
  }
  return out;
}

/** How a call that happened ended: [key, the button, what it does]. */
export const SL_RESULTS = [
  ['won', 'They said yes', 'Moves them to won and opens the sale.'],
  ['offer', 'Offer made', 'They are deciding. Set when you will follow up.'],
  ['follow_up', 'Follow up', 'Not there yet. A follow-up is set.'],
  ['lost', 'They said no', 'Moves them to lost with the reason.'],
  ['not_fit', 'Not a fit', 'Moves them to lost as not a fit.'],
];
export const slResultWords = k => (SL_RESULTS.find(x => x[0] === k) || ['', ''])[1];

/** Ways a payment came in, as the coach records it. Ember moves no money. */
export const SL_PAY_HOW = [
  ['bank', 'Bank transfer'],
  ['card', 'Card'],
  ['cash', 'Cash'],
  ['link', 'Payment link'],
  ['other', 'Other'],
];
export const slHowWords = k => (SL_PAY_HOW.find(x => x[0] === k) || ['', ''])[1];

/** An amount as typed: "1200", "1,200.50", "1200,5". Null when it is not a number the database would keep. */
export function slMoneyNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  let s = String(v == null ? '' : v)
    .trim()
    .replace(/\s/g, '');
  if (/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  return /^-?\d{1,7}(\.\d{1,2})?$/.test(s) ? Number(s) : null;
}
const cents = n => Math.round(Number(n) * 100);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** the same day a number of months on; the 31st becomes the month's last day */
export function slAddMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number),
    first = new Date(Date.UTC(y, m - 1 + n, 1)),
    last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}

/* ---------- offers: what the coach sells, kept in the workspace's settings ---------- */
export const SL_OFFER_MAX = 12;
/** @param {any} o */
export function slOfferClean(o) {
  if (!o || typeof o !== 'object') return null;
  const n = String(o.n || '')
    .trim()
    .slice(0, 60);
  if (!n) return null;
  const value = slMoneyNum(o.value),
    dep = slMoneyNum(o.dep),
    inst = Math.round(Number(o.inst)),
    months = Math.round(Number(o.months));
  return {
    id: /^[a-z0-9]{2,12}$/.test(String(o.id || '')) ? String(o.id) : 'o' + Math.random().toString(36).slice(2, 8),
    // the Stripe price it was brought in as (salesin.js), which tells a lead's payment which offer it was
    ...(/^price_[A-Za-z0-9]{6,60}$/.test(String(o.sp || '')) ? { sp: String(o.sp) } : {}),
    n,
    value: value != null && value >= 0 ? value : null,
    months: months >= 1 && months <= 36 ? months : null,
    inst: inst >= 1 && inst <= 36 ? inst : 1,
    dep: dep != null && dep > 0 && (value == null || dep <= value) ? dep : null,
    pkg: String(o.pkg || '').slice(0, 60),
    prog: String(o.prog || '').slice(0, 60),
    pay: slPayUrl(o.pay),
    // what the client then pays as a fee, for Money: a won sale fills in Add a client with it (A1)
    fee: (f => (f != null && f > 0 ? f : null))(slMoneyNum(o.fee)),
    every: OFFER_EVERY.includes(o.every) ? o.every : 'month',
    // round 2: an invitation made ready for the coach to send once they have paid; never sent by itself
    ...(o.inv ? { inv: true } : {}),
    // the page a lead can open (round 4): off until the owner puts it on one; the price only if they show it
    ...(o.page ? { page: true } : {}),
    ...(o.page && o.price && value != null ? { price: true } : {}),
    ...(String(o.about || '').trim() ? { about: String(o.about).trim().slice(0, 400) } : {}),
    ...(slOfferPoints(o.points).length ? { points: slOfferPoints(o.points) } : {}),
  };
}
/** What a package includes, as a lead reads it: up to six short lines, from a list or one line each. */
export function slOfferPoints(p) {
  const list = Array.isArray(p) ? p : String(p || '').split(/\n/);
  return list
    .filter(x => typeof x === 'string')
    .map(x =>
      x
        .replace(/^\s*[-*•]\s*/, '')
        .trim()
        .slice(0, 120),
    )
    .filter(Boolean)
    .slice(0, 6);
}
/** How often an offer's fee is paid: the keys of TERM_EVERY in terms.js. */
export const OFFER_EVERY = ['week', '4wk', 'month', '3mo', '6mo', '12mo', 'full'];
/**
 * A coach's own payment link (Stripe, PayPal, Revolut or any page of theirs): http or https only, nothing a
 * browser would run, else nothing. Ember opens it for nobody and takes no payment: it is copied and pasted.
 */
export function slPayUrl(u) {
  const s = String(u || '').trim();
  if (!/^https?:\/\/[^\s<>"'`]{4,280}$/i.test(s)) return '';
  try {
    const x = new URL(s);
    return /^https?:$/.test(x.protocol) && x.hostname.includes('.') && !x.username && !x.password ? s : '';
  } catch (e) {
    return '';
  }
}
/** A link to a recording made elsewhere: https only, else nothing. Ember records nothing itself. */
export const slRecUrl = u => {
  const s = String(u || '').trim();
  return /^https:\/\//i.test(s) && s.length <= 258 ? slPayUrl(s) : '';
};
/** The words to paste with the link. No amount is in them: what was agreed was said on the call. */
export const slPayWords = (first, offer, link) =>
  `Hi ${String(first || '').trim() || 'there'}, great to have you on board${offer ? ' for ' + offer : ''}. Here is the link to pay: ${link}`;
/** Where a sale stands, from what was typed in: agreed (no figure yet), awaiting payment, paid in part, paid. */
export const SL_SALE_STATE = { agreed: 'Agreed', await: 'Awaiting payment', part: 'Paid in part', paid: 'Paid' };
export function slSaleState(sale) {
  const value = sale && sale.value != null ? Number(sale.value) : null,
    got = ((sale && sale.pays) || []).reduce((a, p) => a + cents(p.amount), 0);
  if (value == null || !(value > 0)) return got > 0 ? 'part' : 'agreed';
  return got >= cents(value) ? 'paid' : got > 0 ? 'part' : 'await';
}
/** The agreement's two ticks as kept: the day each was ticked, or nothing. */
export const slAgrOf = sale => {
  const a = (sale && sale.agr) || {};
  return { sent: DAY.test(a.sent || '') ? a.sent : '', signed: DAY.test(a.signed || '') ? a.signed : '' };
};

/** @param {any} settings */
export const slOffersOf = settings =>
  (Array.isArray(settings && settings.offers) ? settings.offers : [])
    .map(slOfferClean)
    .filter(Boolean)
    .slice(0, SL_OFFER_MAX);
/** an offer in a line: "12 weeks of coaching · 3 months · 3 payments" (the amount is added by the screen) */
export function slOfferLine(o) {
  return [
    o.months ? o.months + (o.months === 1 ? ' month' : ' months') : '',
    o.inst > 1 ? o.inst + ' payments' : o.value != null ? 'paid in one' : '',
    o.dep ? 'a deposit first' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/* ---------- the plan: a deposit and instalments ---------- */
export const SL_PLAN_EVERY = [
  ['month', 'Every month'],
  ['2week', 'Every two weeks'],
  ['week', 'Every week'],
];
const DAYS_APART = /** @type {Record<string, number>} */ ({ week: 7, '2week': 14, '4wk': 28 }),
  MONTHS_APART = /** @type {Record<string, number>} */ ({ '3mo': 3, '6mo': 6, '12mo': 12 });
/**
 * Lay a total out as a deposit and equal instalments. Whatever does not divide evenly goes on the last one,
 * so the parts always add up to the total.
 * @param {{ value: any, dep?: any, n?: any, first: string, every?: string, depDue?: string }} o
 */
export function slPlanMake(o) {
  const value = slMoneyNum(o.value),
    first = DAY.test(o.first || '') ? o.first : '';
  if (value == null || value <= 0 || !first) return { inst: [] };
  let dep = slMoneyNum(o.dep);
  if (dep == null || dep <= 0 || dep > value) dep = 0;
  const n = Math.max(1, Math.min(36, Math.round(Number(o.n)) || 1)),
    rest = cents(value) - cents(dep),
    each = Math.floor(rest / n),
    step = i =>
      DAYS_APART[o.every]
        ? addDays(first, DAYS_APART[o.every] * i)
        : slAddMonths(first, i * (MONTHS_APART[o.every] || 1));
  const inst = [];
  if (rest > 0)
    for (let i = 0; i < n; i++) {
      const c = i === n - 1 ? rest - each * (n - 1) : each;
      if (c > 0) inst.push({ id: 'i' + (i + 1), due: step(i), amount: c / 100 });
    }
  return dep ? { dep: { amount: dep, due: DAY.test(o.depDue || '') ? o.depDue : first }, inst } : { inst };
}
/** The plan as the database keeps it (sales_plan_clean). @param {any} p */
export function slPlanClean(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return {};
  /** @type {any} */
  const out = { inst: [] },
    seen = [];
  const d = p.dep;
  if (d && typeof d === 'object' && (slMoneyNum(d.amount) || 0) > 0 && DAY.test(d.due || ''))
    out.dep = { amount: slMoneyNum(d.amount), due: d.due };
  for (const x of (Array.isArray(p.inst) ? p.inst : []).slice(0, 36)) {
    const id = String((x && x.id) || '').slice(0, 12),
      amount = slMoneyNum(x && x.amount);
    if (!/^[a-z0-9]{2,12}$/.test(id) || id === 'dep' || seen.includes(id)) continue;
    if (!DAY.test((x && x.due) || '') || amount == null || amount <= 0) continue;
    seen.push(id);
    out.inst.push({ id, due: x.due, amount });
  }
  return out;
}
/**
 * Every part of a sale's plan with what has come in against it. A part is paid by the payments that name it,
 * never by hand. state: paid | part | late | due (within a week) | later.
 * @param {any} sale
 * @param {string} today
 */
export function slPlanParts(sale, today) {
  const plan = (sale && sale.plan) || {},
    pays = (sale && sale.pays) || [],
    inst = Array.isArray(plan.inst) ? plan.inst : [],
    paidBy = ref => pays.filter(p => p.ref === ref).reduce((a, p) => a + cents(p.amount), 0) / 100;
  const part = (ref, label, due, amount) => {
    const paid = paidBy(ref),
      left = Math.max(0, (cents(amount) - cents(paid)) / 100);
    return {
      ref,
      label,
      due,
      amount: Number(amount),
      paid,
      left,
      state: left <= 0 ? 'paid' : due < today ? 'late' : paid > 0 ? 'part' : due <= addDays(today, 7) ? 'due' : 'later',
    };
  };
  return [
    ...(plan.dep ? [part('dep', 'Deposit', plan.dep.due, plan.dep.amount)] : []),
    ...inst.map((x, i) =>
      part(
        x.id,
        inst.length === 1 ? (plan.dep ? 'The rest' : 'Payment') : `Payment ${i + 1} of ${inst.length}`,
        x.due,
        x.amount,
      ),
    ),
  ];
}
/** A sale's sums. A refund is a payment below zero, so it comes off what was collected. */
export function slSaleSums(sale, today) {
  const parts = slPlanParts(sale, today),
    pays = (sale && sale.pays) || [],
    value = sale && sale.value != null ? Number(sale.value) : null,
    collected = pays.reduce((a, p) => a + cents(p.amount), 0) / 100,
    planned = parts.reduce((a, p) => a + cents(p.amount), 0) / 100;
  return {
    value,
    collected,
    planned,
    left: value == null ? null : Math.max(0, (cents(value) - cents(collected)) / 100),
    late: parts.filter(p => p.state === 'late').reduce((a, p) => a + cents(p.left), 0) / 100,
    lateN: parts.filter(p => p.state === 'late').length,
    next: parts.filter(p => p.left > 0).sort((a, b) => a.due.localeCompare(b.due))[0] || null,
    // the plan and the total disagree: said, never corrected
    gap: value != null && parts.length ? (cents(value) - cents(planned)) / 100 : 0,
  };
}
/** The part a new payment most likely pays: the earliest not yet covered. */
export const slPayFor = (sale, today) => {
  const p = slPlanParts(sale, today)
    .filter(x => x.left > 0)
    .sort((a, b) => a.due.localeCompare(b.due))[0];
  return p ? { ref: p.ref, amount: p.left } : { ref: '', amount: null };
};
/** What is owed across a workspace, a person a row: overdue parts first. rows as sales_owed gives them. */
export function slOwedGroups(rows, today) {
  /** @type {Record<string, any>} */
  const by = {};
  for (const r of rows || []) {
    const left = (cents(r.amount) - cents(r.paid || 0)) / 100;
    if (left <= 0) continue;
    const g = (by[r.lead] = by[r.lead] || {
      lead: r.lead,
      name: r.name,
      sale: r.sale,
      late: 0,
      lateN: 0,
      first: '',
      next: null,
    });
    if (r.due < today) {
      g.late += left;
      g.lateN++;
      if (!g.first || r.due < g.first) g.first = r.due;
    } else if (!g.next || r.due < g.next.due) g.next = { due: r.due, left };
  }
  return Object.values(by).map(g => ({ ...g, late: Math.round(g.late * 100) / 100 }));
}
/** @param {any} p */
export function slPayCheck(p, today) {
  const amount = slMoneyNum(p && p.amount);
  if (amount == null || amount === 0) return 'bad_amount';
  if (!DAY.test((p && p.on) || '') || p.on > addDays(today, 1) || p.on < addDays(today, -3660)) return 'bad_day';
  return '';
}

/* ---------- the hand-over ---------- */
export const SL_HAND_MAX = 1200;
/** The same for a coach who works alone and is handing over to nobody. */
export const SL_HAND_SOLO =
  'Why they came, what they want and what you promised, for you to read before their first day. Keep health details for their consultation.';
export const SL_HAND_HINT =
  'What whoever coaches them should know on day one: why they came, what they want, what was promised. Keep health details for their consultation.';
/** What the person who coaches a client is shown from Sales: never an amount, never the sales notes.
 *  @param {any} h what sales_handover gave */
export function slHandRows(h) {
  if (!h) return [];
  const rows = [];
  const qs = Array.isArray(h.qs) ? h.qs : [];
  for (const q of qs) {
    const v = h.qual && h.qual[q.id];
    if (v != null && String(v).trim())
      rows.push({ k: 'qual', q: q.q || q.label || '', a: Array.isArray(v) ? v.join(', ') : String(v) });
  }
  for (const f of Array.isArray(h.forms) ? h.forms : []) {
    for (const sec of (f.form && f.form.secs) || [])
      for (const q of sec.qs || []) {
        const v = f.answers && f.answers[q.id];
        if (v != null && String(v).trim())
          rows.push({
            k: 'form',
            q: q.q || q.label || '',
            a: Array.isArray(v) ? v.join(', ') : String(v),
            from: (f.form && f.form.title) || '',
          });
      }
  }
  return rows;
}

/* ---------- the workspace kept in memory (the sample pipeline and the browser test) ---------- */
/**
 * The round 3 answers for salesLocal. ctx is salesLocal's own inside: its db, its helpers and its api.
 * @param {any} ctx
 */
export function closeLocal(ctx) {
  const { db, me, find, ev, uid, refuse, api } = ctx;
  db.sales = db.sales || [];
  db.pays = db.pays || [];
  const role = () => ctx.role || 'owner',
    money = () => role() === 'owner' || !!db.settings.seatMoney,
    today = () => new Date(ctx.now()).toISOString().slice(0, 10),
    call = id => db.calls.find(c => c.id === id) || refuse('not_found'),
    saleOf = lead =>
      db.sales
        .filter(s => s.lead === lead && !s.void)
        .sort((a, b) => String(b.wonAt).localeCompare(String(a.wonAt)))[0] || null;
  const json = s => {
    if (!s) return null;
    const base = {
      id: s.id,
      lead: s.lead,
      wonAt: s.wonAt,
      offer: s.offer || '',
      call: s.call || null,
      setter: s.setter,
      closer: s.closer,
      note: s.note || '',
      agr: s.agr || {},
    };
    return money()
      ? {
          ...base,
          money: true,
          value: s.value == null ? null : s.value,
          plan: s.plan || {},
          pays: db.pays
            .filter(p => p.sale === s.id)
            .sort((a, b) => a.on.localeCompare(b.on))
            .map(p => ({ ...p })),
        }
      : { ...base, money: false };
  };
  /** a lead moved to won, or out of it: salesLocal calls these from its own salesMove */
  const won = (l, p = {}) => {
    const s = {
      id: uid(),
      lead: l.id,
      wonAt: new Date(ctx.now()).toISOString(),
      offer: String(p.offer || '')
        .trim()
        .slice(0, 60),
      value: l.value == null ? null : Number(l.value),
      setter: l.setter || null,
      closer: l.closer || null,
      call: null,
      note: '',
      plan: {},
      void: false,
    };
    db.sales.push(s);
    return s;
  };
  const unwon = l => {
    for (const s of db.sales) if (s.lead === l.id) s.void = true;
  };
  return {
    won,
    unwon,
    api: {
      salesCallGet: async id => {
        const c = call(id);
        find(c.lead);
        const s = db.sales.find(x => x.call === id && !x.void);
        return {
          ...c,
          name: ctx.leadName(find(c.lead)),
          notes: c.notes || '',
          rec: c.rec || '',
          obj: c.obj || [],
          result: c.result || null,
          sale: s ? s.id : null,
        };
      },
      salesCallNote: async (id, p) => {
        const c = call(id);
        if (c.cancelledAt) refuse('closed');
        c.notes = String((p && p.notes) || '').slice(0, 6000);
        if (p && 'rec' in p) c.rec = slRecUrl(p.rec);
        if (p && /^[a-z0-9-]{1,16}$/.test(p.recok || '')) c.recok = { v: p.recok };
        c.obj = slObjClean(p && p.obj);
      },
      salesCallClose: async (id, p = {}) => {
        const c = call(id),
          l = find(c.lead),
          r = p.result;
        if (c.cancelledAt) refuse('closed');
        if (!SL_RESULTS.some(x => x[0] === r)) refuse('bad_result');
        if (c.outcome === 'no_show') refuse('no_show');
        if (r === 'won' && role() === 'setter') refuse('not_allowed');
        const why = String(p.why || '')
          .trim()
          .slice(0, 24);
        if (r === 'lost' && !why) refuse('no_reason');
        if (!c.outcome) await api.salesCallOutcome(id, 'showed');
        c.result = r;
        ev(l.id, 'call_result', { call: id, n: c.n, result: r, ...(c.obj && c.obj.length ? { obj: c.obj } : {}) });
        const stage = kind => ctx.stages().find(s => s.kind === kind);
        let sale = null;
        if (r === 'won') {
          await api.salesMove(l.id, stage('won').k, { ...(p.value ? { value: p.value } : {}), offer: p.offer || '' });
          const s = saleOf(l.id);
          if (s) {
            Object.assign(s, { call: id, closer: c.closer || s.closer, setter: c.setter || s.setter });
            sale = s.id;
          }
        } else if (r === 'offer') {
          const to = stage('offer');
          if (to) await api.salesMove(l.id, to.k, p.value ? { value: p.value } : {});
          else if ((slMoneyNum(p.value) || -1) >= 0) l.value = slMoneyNum(p.value);
        } else if (r === 'follow_up') {
          db.tasks.push({
            id: uid(),
            lead: l.id,
            what:
              String(p.note || '')
                .trim()
                .slice(0, 200) || 'Follow up after the call',
            due: DAY.test(p.due || '') ? p.due : addDays(today(), 2),
            tm: '',
            who: c.closer || l.closer || l.setter || me,
          });
        } else
          await api.salesMove(l.id, stage('lost').k, {
            why: r === 'not_fit' ? 'fit' : why,
            note: String(p.note || '')
              .trim()
              .slice(0, 200),
          });
        return { sale };
      },
      salesSale: async lead => {
        find(lead);
        return json(saleOf(lead));
      },
      salesSaleSave: async (lead, p = {}) => {
        const l = find(lead);
        if (role() === 'setter') refuse('not_allowed');
        const s = saleOf(lead) || refuse('no_sale');
        if ('note' in p)
          s.note = String(p.note || '')
            .trim()
            .slice(0, SL_HAND_MAX);
        if (money() && 'plan' in p) s.plan = slPlanClean(p.plan);
        if (money() && 'value' in p) {
          const v = slMoneyNum(p.value);
          s.value = v != null && v >= 0 ? v : null;
          l.value = s.value;
        }
        if ('offer' in p)
          s.offer = String(p.offer || '')
            .trim()
            .slice(0, 60);
        if (p.agr && typeof p.agr === 'object') {
          const was = slAgrOf(s);
          s.agr = {
            ...(p.agr.sent === true ? { sent: was.sent || today() } : {}),
            ...(p.agr.signed === true ? { signed: was.signed || today() } : {}),
          };
        }
        ev(lead, 'sale_set', {
          ...('agr' in p ? { agr: s.agr } : {}),
          ...(s.offer ? { offer: s.offer } : {}),
          ...(money() && 'value' in p ? { value: true } : {}),
          ...('plan' in p ? { inst: (s.plan.inst || []).length } : {}),
          ...('note' in p ? { note: true } : {}),
        });
        return json(s);
      },
      salesPayPut: async (sale, p = {}) => {
        const s = db.sales.find(x => x.id === sale && !x.void) || refuse('not_found');
        if (role() === 'setter' || !money()) refuse('not_allowed');
        const bad = slPayCheck(p, today());
        if (bad) refuse(bad);
        let ref = String(p.ref || '').slice(0, 12);
        if (ref && ref !== 'dep' && !((s.plan && s.plan.inst) || []).some(x => x.id === ref)) ref = '';
        const row = {
          on: p.on,
          amount: slMoneyNum(p.amount),
          how: String(p.how || '').slice(0, 16),
          note: String(p.note || '')
            .trim()
            .slice(0, 300),
          ref,
        };
        if (p.id) {
          const old = db.pays.find(x => x.id === p.id && x.sale === sale) || refuse('not_found');
          Object.assign(old, row);
        } else {
          if (db.pays.filter(x => x.sale === sale).length >= 120) refuse('too_many');
          db.pays.push({ id: uid(), sale, cur: db.settings.cur || 'EUR', src: 'typed', ...row });
          ev(s.lead, 'paid', { on: row.on, refund: row.amount < 0 });
        }
        return json(s);
      },
      salesPayDrop: async id => {
        const p = db.pays.find(x => x.id === id) || refuse('not_found'),
          s = db.sales.find(x => x.id === p.sale) || refuse('not_found');
        if (role() === 'setter' || !money()) refuse('not_allowed');
        db.pays = db.pays.filter(x => x.id !== id);
        ev(s.lead, 'unpaid', { on: p.on });
        return json(s);
      },
      salesOwed: async () => {
        if (!money()) return [];
        const out = [];
        for (const s of db.sales.filter(x => !x.void)) {
          const l = db.leads.find(x => x.id === s.lead);
          if (!l) continue;
          for (const part of slPlanParts(json(s), today()))
            if (part.left > 0)
              out.push({
                sale: s.id,
                lead: l.id,
                name: ctx.leadName(l),
                ref: part.ref,
                due: part.due,
                amount: part.amount,
                paid: part.paid,
              });
        }
        return out.sort((a, b) => a.due.localeCompare(b.due));
      },
      salesHandover: async link => {
        const l = db.leads.find(x => x.link && x.link === link);
        if (!l) return null;
        const s = saleOf(l.id);
        return {
          first: l.first,
          wonAt: s ? s.wonAt : null,
          offer: s ? s.offer : '',
          note: s ? s.note : '',
          qs: Array.isArray(db.settings.qual) ? db.settings.qual : [],
          qual: l.qual || {},
          forms: db.forms
            .filter(f => f.lead === l.id && f.answeredAt)
            .map(f => ({ form: f.form, answeredAt: f.answeredAt, answers: f.answers })),
        };
      },
      salesHandOn: async (ws, from, to) => {
        if (role() !== 'owner') refuse('not_allowed');
        if (!from || from === to) refuse('bad_people');
        let n = 0;
        for (const l of db.leads) {
          if (['won', 'lost'].includes(l.kind) || (l.setter !== from && l.closer !== from)) continue;
          const was = { setter: l.setter, closer: l.closer };
          if (l.setter === from) l.setter = to || null;
          if (l.closer === from) l.closer = to || null;
          ev(l.id, 'owner', { setter: l.setter, closer: l.closer, was, handed: true });
          for (const t of db.tasks) if (t.lead === l.id && !t.doneAt && t.who === from) t.who = to || me;
          n++;
        }
        return n;
      },
    },
  };
}
