// @ts-check
// Sales, rebuilt: round 2, after a win (owner's approval, 17 December 2026, "Approve as recommended", of
// "Sales, rebuilt: the plan": https://claude.ai/artifact/Tz1icb82zw2t6CNXqP98Tp). The rules, on their own so Node
// can test them; the screens are 08vz-salesafter.js.
//
// A won lead walks one track from "yes" to their first fortnight. Each step is done by the area that owns it
// (Sales, Money, Clients); this only says where they are, worked out from what is already kept: the lead's own
// fields (kind, the invitation's code, the link once they accept), the sale (its package, what was paid, the
// agreement's ticks) and the client's first day. Nothing here sends, invites or starts anything by itself.

/** The steps, in order. `opt` steps (an agreement) are passed over when the coach does not use them. */
export const WON_STEPS = Object.freeze([
  { k: 'yes', n: 'Said yes', by: 'Sales' },
  { k: 'pkg', n: 'Package', by: 'Sales' },
  { k: 'paid', n: 'Paid', by: 'Finance' },
  { k: 'agr', n: 'Agreement', by: 'Finance', opt: true },
  { k: 'inv', n: 'Invited', by: 'Sales' },
  { k: 'in', n: 'Accepted', by: 'Clients' },
  { k: 'hand', n: 'Handed over', by: 'Clients' },
  { k: 'first', n: 'First fortnight', by: 'Clients' },
]);

/** How long a paid lead may wait to accept before Today says so (the plan's three days). */
export const PAID_WAIT_DAYS = 3;
/** How long a lead who said yes may wait for an invitation before Today says so. */
export const YES_WAIT_DAYS = 2;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const gap = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const dayOf = at => (at ? String(at).slice(0, 10) : '');

/**
 * Where a won lead stands on the track.
 * @param {{ kind: string, code?: string, link?: string, stageAt?: string, at?: string }} l the lead
 * @param {any} sale their sale, as Sales keeps it ({ offer, value, pays, agr }), or null
 * @param {{ today: string, paidState?: string, accepted?: string, firstDay?: number, agrUsed?: boolean, invPaid?: boolean }} f
 *   paidState is slSaleState(sale) ('paid', 'part', 'await', 'agreed'); accepted the day they accepted;
 *   firstDay the day of their first fortnight (0 once it is over); agrUsed whether the coach uses agreements;
 *   invPaid the package says "Invite when paid": once paid with no invitation they are stuck at once
 * @returns {{ steps: { k: string, n: string, by: string, st: 'done' | 'now' | 'todo' | 'part' }[], next: string, stuck: string, days: number }}
 */
export function wonTrack(l, sale, f) {
  if (!l || l.kind !== 'won') return { steps: [], next: '', stuck: '', days: 0 };
  const today = f.today,
    since = dayOf(l.stageAt || l.at),
    days = DAY.test(since) && DAY.test(today) ? Math.max(0, gap(since, today)) : 0,
    agr = (sale && sale.agr) || {},
    agrUsed = !!(f.agrUsed || agr.sent || agr.signed),
    paid = f.paidState || '',
    done = {
      yes: true,
      pkg: !!(sale && String(sale.offer || '').trim()),
      // a sale with no amount agreed counts as settled: there is nothing to pay through Ember's record
      // (only once there is a package or a value: no sale at all is not "paid")
      paid:
        paid === 'paid' ||
        (paid === 'agreed' && !!(sale && (String(sale.offer || '').trim() || Number(sale.value) > 0))),
      agr: !!agr.signed,
      inv: !!(l.code || l.link),
      in: !!l.link,
      hand: !!l.link,
      first: !!l.link && !!f.accepted && !(f.firstDay && f.firstDay > 0),
    };
  const steps = WON_STEPS.filter(s => !s.opt || agrUsed).map(s => ({
    k: s.k,
    n: s.n,
    by: s.by,
    st: /** @type {'done' | 'now' | 'todo' | 'part'} */ (
      done[s.k] ? 'done' : s.k === 'paid' && paid === 'part' ? 'part' : 'todo'
    ),
  }));
  // the step to do now: the first not done, except that paying and the agreement never hold up the invitation
  // (a coach may invite before the money is in), so once invited the next is acceptance
  const open = steps.filter(s => s.st !== 'done');
  // the same rule as the lead's next move (nextMove): until they are invited, inviting them is next
  let now = !done.inv ? steps.find(s => s.k === 'inv') : open[0];
  if (now && (now.k === 'paid' || now.k === 'agr' || now.k === 'pkg') && done.inv)
    now = open.find(s => !['pkg', 'paid', 'agr'].includes(s.k)) || now;
  if (now) now.st = now.st === 'part' ? 'part' : 'now';
  if (now && now.k === 'first' && f.firstDay) now.st = 'now';
  // stuck: said yes and not invited after a while, or paid (or invited) and not in after three days
  let stuck = '';
  if (!done.inv && f.invPaid && done.paid) stuck = 'paid';
  else if (!done.inv && days >= YES_WAIT_DAYS) stuck = 'inv';
  else if (done.inv && !done.in && days >= PAID_WAIT_DAYS && (done.paid || paid === 'part')) stuck = 'in';
  else if (done.inv && !done.in && days >= PAID_WAIT_DAYS + 4) stuck = 'in';
  return { steps, next: now ? now.k : '', stuck, days };
}

/** The words for a stuck lead, for Today: a first name and the step, never an amount. */
export function stuckWords(k, first, days) {
  const d = days === 1 ? '1 day' : days + ' days';
  if (k === 'inv') return { head: `Invite ${first}`, why: `Said yes ${d} ago and has no invitation yet.` };
  if (k === 'paid')
    return {
      head: `Invite ${first}`,
      why: `Paid in full. Their package says to invite them once paid: the invitation is ready for you to send.`,
    };
  if (k === 'in') return { head: `${first} has not joined`, why: `Said yes ${d} ago. Invited, not in yet.` };
  return { head: first, why: '' };
}

/**
 * The board's Won column split into the columns after it: Paying (said yes, not invited), Invited (not in yet)
 * and Coaching (accepted). Each keeps the Won stage as where a card dropped on it goes, so a move is the same move.
 * @param {any[]} cols boardCols's columns
 */
export function wonSplit(cols) {
  const out = [];
  for (const c of cols || []) {
    if (c.kind !== 'won') {
      out.push(c);
      continue;
    }
    const part = (k, n, keep, more) => {
      const rows = c.rows.filter(keep);
      return {
        ...c,
        k: c.k + ':' + k,
        drop: c.k,
        n,
        sub: k,
        rows,
        more,
        value: rows.reduce((a, l) => a + (Number(l.value) || 0), 0),
        total: rows.length + more,
      };
    };
    out.push(
      part('pay', 'Paying', l => !l.code && !l.link, 0),
      part('inv', 'Invited', l => !!l.code && !l.link, 0),
      part('coach', 'Coaching', l => !!l.link, c.more || 0),
    );
  }
  return out;
}

/** The words under each column after Won. */
export const AFTER_WORDS = Object.freeze({
  pay: 'Said yes, to invite',
  inv: 'Invited, not in yet',
  coach: 'Clients now',
});

/**
 * What a package starts, in a line, from the offer as Sales keeps it: the Library phase, the programme and the
 * fee Money starts. No amount (the screen adds it on the web only).
 * @param {any} o
 * @param {{ pkgName?: (id: string) => string, progName?: (id: string) => string }} [names]
 */
export function startsWords(o, names = {}) {
  if (!o) return '';
  const nm = (fn, id) => (id ? (fn && fn(id)) || '' : '');
  const parts = [
    o.pkg ? 'the phase ' + (nm(names.pkgName, o.pkg) || 'you chose') : '',
    o.prog ? 'the programme ' + (nm(names.progName, o.prog) || 'you chose') : '',
    o.fee ? 'their fee in Finance' : '',
  ].filter(Boolean);
  const inv = o.inv ? 'Their invitation is ready for you to send once it is paid.' : '';
  if (!parts.length) return inv;
  return (
    'Starts ' +
    (parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]) +
    '.' +
    (inv ? ' ' + inv : '')
  );
}
