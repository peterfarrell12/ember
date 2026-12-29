// What Hawkeye needs to know about the Money area to test it in depth: where it lives, which other areas must read
// from it, and every feature, with the evidence that would show it exists.
// The features follow "Money: the research and the improved feature set" (Doctor Strange, 16 December 2026,
// /mnt/project-files/money/research/feature-set-16-dec.md), by its ids (A1 to A8 are Wave A; B and C follow),
// after what the earlier approved plan built (client fees, terms and renewals, round 1).
// `later: true` is something the feature set itself put later; `off` is built and switched off until the owner acts.
// When a round adds a feature, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'money',
  name: 'Finance (Money in the code)',
  plan: 'https://claude.ai/artifact/QaoRmwX7ct1tzNnmMi5iJQ',
  scope: 'https://claude.ai/artifact/Y7T4fR4eto2bEjiqYKtjYc',
  // the database's side: functions whose names start with these, and its tables
  sql: ['money_', 'client_term'],
  tables: ['client_terms', 'coach_sale_payments', 'pay_requests', 'pay_receipts'],
  // the app's side (file names under web/src, matched from the start)
  files: [
    'app/terms',
    'app/08vx-terms',
    'app/08vy-money',
    'app/payimport',
    'app/08vy-moneyb',
    'app/08vy-moneyimp',
    'app/moneyday',
    'app/08vy-moneyc',
    'app/moneycards',
    'app/08vy-moneyd',
    'money.css',
    'app/business',
    'app/08v-business',
    'client.css',
  ],
  // one area reading another: a word of the source must be in a file that reads it
  seams: [
    {
      name: 'A won sale names the client’s term',
      source: ['coach_sales'],
      readers: ['20270415100000_money_seams.sql'],
    },
    {
      name: 'Add a client from a sale is given the offer’s fee and how often',
      source: ['saleTerm'],
      readers: ['08vz-salesclose.js'],
    },
    {
      name: 'A fee logged on a sale’s term pays the sale’s plan the way Sales logs it',
      source: ['sales_pay_put', 'sales_pay_drop'],
      readers: ['20270415100000_money_seams.sql'],
    },
    {
      name: 'A payment Stripe took comes off the client’s term',
      source: ['pay_receipts'],
      readers: ['20270415100000_money_seams.sql'],
    },
    {
      name: 'Coach Command’s cash, recurring income and renewals come from money_figures',
      source: ['money_figures'],
      readers: ['bizkpi.js', 'coaching.js'],
    },
    {
      name: 'A client’s attention line hears a missed fee or a term ending (Clients’ ATTN_MORE)',
      source: ['ATTN_MORE'],
      readers: ['08vy-money.js'],
    },
    {
      name: 'The hand-over card from Sales offers to set the term (Clients’ HO_MORE)',
      source: ['HO_MORE', 'trmHandRow'],
      readers: ['08vy-money.js'],
    },
    {
      name: 'Ending the coaching asks why, onto the closed term',
      source: ['trmWhyField', 'trmWhyKeep'],
      readers: ['08vq-ending.js'],
    },
    {
      name: 'A client who stops sharing is offered a pause of the fee (the link’s paused state)',
      source: ['c.paused'],
      readers: ['08vy-moneyb.js'],
    },
    {
      name: 'Offers are Sales’ list: a term names one by its id',
      source: ['coach_sales_settings'],
      readers: ['20270416100000_money_offers.sql'],
    },
    {
      name: 'What a client is shown travels in the coach’s offers to them (coach_assign part term)',
      source: ["'term'"],
      readers: ['08m-forms.js', '08vy-moneyb.js'],
    },
    {
      name: 'Money’s rows in the coach’s To do and bell',
      source: ['mnQueueRows', 'mnBellRows'],
      readers: ['08r-desk.js', '08vm-bell.js'],
    },
  ],
  // the checks that already exist for it
  e2e: ['money', 'sales', 'bizcmd'],
  sqlTests: ['test:terms', 'test:money'],
  screens: ['money', 'money-month', 'money-renew', 'money-results'],
  features: [
    // ---- Wave A ----
    f('A1 Won sale to fee', 'An offer carries a fee and how often', ['src:OFFER_EVERY', 'test:every']),
    f('A1 Won sale to fee', 'Invite as a client prefills the term from the sale; the coach confirms', [
      'src:export function saleTerm',
      'src:CI.sale',
      'test:saleTerm',
    ]),
    f('A1 Won sale to fee', 'The term names its sale; another coach cannot name it', [
      'sql:client_terms add column sale_id|sale_id uuid',
      'test:another coach named a sale',
    ]),
    f('A2 One schedule', 'What is owed is one list: a sale’s plan parts, then fee periods after the plan', [
      'sql:function public\\.money_owed_core',
      'src:export function owedRows',
      'test:three rows owed',
    ]),
    f('A2 One schedule', 'Outstanding and missed are counted once in money_figures and trmFigures', [
      'test:outstanding is i1',
      'test:figures once|counted once',
    ]),
    f('A3 One ledger', 'Typed payments and Stripe receipts in one ledger', [
      'sql:function public\\.money_ledger',
      'test:the ledger lists Stripe',
    ]),
    f('A3 One ledger', 'A request names the client’s open term by itself', [
      'sql:money_request_term',
      'test:a request names the client',
    ]),
    f('A3 One ledger', 'A sale’s payment names its lead until they are a client', ['test:names the lead']),
    f('A4 Money page', 'Where it stands: collected, a month now, paying, owed, missed, renewal rate', [
      'src:function mnTiles',
      'test:the tiles count it once',
    ]),
    f('A4 Money page', 'Needs a look, renewals by 30, 60, 90 days, payments with search and filter, by client', [
      'src:function mnNeeds',
      'src:function mnRenewals',
      'src:function mnPaysCard',
      'src:function mnByClient',
      'test:a payment filter and a search narrow the ledger',
      'test:by client on the sample',
    ]),
    f('A4 Money page', 'A payment with no client says whose it is (H13)', ['src:p.who', 'test:Orla Kane']),
    f('A4 Money page', 'Empty says so; the sample is asked for and marked Sample', [
      'src:mnSampleOn',
      'test:marked Sample everywhere',
    ]),
    f('A4 Money page', 'Export of payments and terms, cells a spreadsheet would run kept as text', [
      'src:export function ledgerCsv',
      'test:ledgerCsv|CSV',
    ]),
    f('A4 Money page', 'Never drawn inside the phone apps', [
      'src:trmCash',
      'test:inside the phone apps Money is never drawn',
    ]),
    f('A5 Renewals', 'Renewed, extended, talking about it, not renewing; renewed starts the next term', [
      'sql:function public\\.client_term_outcome',
      'src:export function applyOutcome',
      'test:renewed:',
    ]),
    f('A5 Renewals', 'An outcome can be taken back unless the next term has payments', [
      'sql:client_term_outcome_undo',
      'test:the next term went with the undo',
    ]),
    f('A5 Renewals', 'Renewal rate, from five settled', ['sql:renewal_rate', 'test:no rate under five']),
    f('A5 Why left', 'Why a client left, from a fixed list, onto the closed term', [
      'sql:function public\\.client_term_left',
      'src:LEFT_WHY',
      'test:a reason outside the list',
    ]),
    f('A6 Alerts', 'A missed payment and a term ending in To do, the bell and a push, with no amount', [
      'sql:function public\\.money_tick',
      'src:mnQueueRows',
      'src:mnBellRows',
      'test:a money push said a figure',
      'test:alerts no amount|no amount',
    ]),
    f('A6 Alerts', 'Each alert is told once', ['test:each alert is told once']),
    f('A7 Stripe', 'An admin’s card of what is live for payments: counts and switches only', [
      'sql:function public\\.money_admin_state',
      'src:mnAdminRow',
      'test:a coach read the admin card',
    ]),
    f('A7 Stripe', 'A run of payments on Stripe’s test keys', ['test:stripe test run'], {
      off: 'waits on the owner’s Stripe test key in the project’s secrets',
    }),
    f('A8 Tests', 'The same cases in SQL and in the app', ['test:money.sql', 'test:money.test']),
    // ---- Wave B ----
    f(
      'B1 Client side',
      'A client sees their term only once the coach switches it on for them; the fee is a second switch',
      [
        'src:export function termForClient',
        'src:A.trmShow',
        'src:myTermRow',
        'test:B1: a client is sent dates only',
        'test:B1: showing a sample client',
      ],
    ),
    f('B1 Client side', 'What the client is sent never holds what is owed or the coach’s note', [
      'test:never the note',
      'test:no fee unless shown',
    ]),
    f('B3 Packs', 'A pack has a price (web only), a last day and dated uses; used up or past its date offers Renew', [
      'src:export function packState',
      'src:A.coPackRenew',
      'test:B3: a pack counts down',
      'test:B3: a pack with a price',
    ]),
    f('B3 Packs', 'The client sees sessions left and the last day, never the price', [
      'src:export function packForClient',
      'test:the client never gets the price',
    ]),
    f('B3 Packs', 'Low, running out and used-up packs join Needs a look', [
      'src:function mnPackRows',
      'test:a pack used up joins Needs a look',
    ]),
    f('B4 Offers', 'A term names Sales’ offer by its id; a new fee or a renewal carries it', [
      'sql:client_terms_offer_in',
      'sql:function public\\.money_offers',
      'test:carried on a renewal',
    ]),
    f('B4 Offers', 'By offer on the Money page adds up to the whole, with No offer for the rest', [
      'src:export function byOffer',
      'src:function mnByOffer',
      'test:B4: by offer',
    ]),
    f('B5 Import', 'Past payments from a bank or Stripe CSV, matched by email or exact full name only', [
      'src:export function readPays',
      'src:export function matchPays',
      'test:matched by email or exact full name only',
    ]),
    f('B5 Import', 'The same file brought in twice adds nothing', [
      'sql:coach_sale_payments_import',
      'test:the same file again adds nothing',
      'test:twice adds nothing',
    ]),
    f('A6 Alerts', 'A missed payment shows in To do on a fresh open, before the Money page was opened (Hawkeye)', [
      'src:read them, and draw again then',
      'test:money.fresh',
    ]),
    f(
      'B6 Agreements',
      'Up to five templates; {name}, {start}, {end} and {fee} filled; a field with nothing to fill it named',
      ['src:export function agrFill', 'src:AGR_TPL_MAX = 5', 'test:B6: an agreement template fills its fields'],
    ),
    f(
      'B2 Renewal talk',
      'Behind a switch: near the end the client says carry on or talk, one message about their coaching, no price',
      [
        'src:renewTalk: false',
        'src:export function renewAsk',
        'test:B2: the renewal words are offered',
        'test:money.renew',
      ],
    ),
    f(
      'B2 Renewal talk',
      'The coach sees what it is about and it opens their term; the renewal row offers the outcome',
      ["src:k === 'term' \\? 'bill'", 'test:On their coaching'],
    ),
    f('B6 Agreements', 'Signed as sent and never changed; its end offers to set the term; not legal advice', [
      'src:function agrTermLine',
      'src:not legal advice',
      'test:money.agree',
      'test:what was signed is what was sent',
    ]),
    f('B7 Pause', 'A pause closes the fee today as paused; never counted as lost or new; paid in full never paused', [
      'sql:function public\\.client_term_pause',
      'src:export function termPause',
      'test:a pause is not lost',
      'test:B7: a pause closes the fee today',
    ]),
    f('B7 Pause', 'Starting again opens the next term from today, moving a fixed end by the days away if ticked', [
      'sql:function public\\.client_term_resume',
      'src:export function termResume',
      'test:money.pause',
      'test:moved by ten',
    ]),
    f('B7 Pause', 'Coaching ended while the fee is paused counts the client as left', [
      'test:paused then ended is left',
    ]),
    // round two (18 December 2026, "Money: research, round two"): say what is on, the monthly job, the client's side
    f(
      'R1 What is on',
      'Set up says what is switched on; card payments read Live only on Stripe’s word, no date promised',
      [
        'src:export function moneyLive',
        'src:function mnSetMore',
        'test:card payments wait without a date',
        'test:only on Stripe',
      ],
    ),
    f('R1 Empty page', 'An empty Money page is one card with three ways to start and no empty lines', [
      'src:function mnEmptyHtml',
      'test:three ways to start',
    ]),
    // three tabs (29 December 2026, the Finance section of the flow analysis)
    f('T1 Three tabs', 'This month, Renewals and Results, each with one main button; nothing behind a switch', [
      'src:const MN_TABS',
      'src:function mnTabsHtml',
      'src:function mnMainBtn',
    ]),
    f('T1 Three tabs', 'Set up is one button: bring in, payment details, who sees their term, card payments, Stripe', [
      'src:function mnSetMore',
      'src:export function moneySetup',
    ]),
    f('T1 Three tabs', 'Who has paid this month is listed under who has not; a name opens that client’s term', [
      'src:function mnPaidCard',
      'src:function mnName',
    ]),
    f('T1 Three tabs', 'Renew starts from any client with an end to their term', ['src:A.mnRenewPick']),
    f('R2 This month', 'Everything owed before the month ends, each ticked off with one press, with Undo', [
      'sql:function public\\.money_owed_ahead',
      'src:export function monthRows',
      'src:export function tickPlan',
      'test:ticked off with one press',
      'test:one period a tick',
    ]),
    f('R2 Coming in', 'The next 30 days by week, marked Expected, paid-ahead taken off, a sale plan counted once', [
      'src:export function comingIn',
      'test:Coming in: the next 30 days',
      'test:a sale plan not counted twice',
    ]),
    f(
      'R2 Payment details',
      'The coach’s own payment details (https link only) go under a reminder’s words, no amount',
      ['src:export function remindWords', 'src:A.mnHowSave', 'test:an http link is refused', 'test:never an amount'],
    ),
    f(
      'R3 Client side',
      'A client shown their term sees the next payment date (no amount) and the details only if ticked',
      [
        'src:export function nextDueOf',
        'src:function myPayHtml',
        'test:never its amount, and the details only where the coach ticked them',
      ],
    ),
    f(
      'R3 Client side',
      '“I’ve paid” is one message about their coaching; the coach sees Says they’ve paid until something is logged',
      ['src:export function saysPaid', 'src:function mnSaidRows', 'test:the coach is told until something is logged'],
    ),
    // wave C (21 December 2026): card payments through Ember, behind the owner's client_pay switch, testers first
    f(
      'C1 Testers',
      'Clients pay coaches by card only where client_pay lets the coach in (testers first); else Not open yet',
      [
        'sql:function public\\.client_pay_for',
        'sql:ember_pay_testers',
        'fn:const connectFor',
        'src:export const cardsLive',
        'test:card payments from clients are for the owner.s testers',
        'test:without Stripe',
      ],
    ),
    f(
      'C2 Ask to pay',
      'Ask to pay from a term: Stripe charges the term’s fee as often as the term says, the same link twice',
      [
        'sql:function public\\.pay_ask_facts',
        'fn:export const TERM_STRIPE',
        'src:function trmAskBtn',
        'test:asking again gives the same link',
        'test:asked for by card from This month',
      ],
    ),
    f(
      'C3 Plan parts',
      'One part of a sale’s plan asked for by card; Stripe’s payment pays that part, the ledger names it',
      [
        'sql:part_ref',
        'src:A.mndAskPart',
        'test:Ask to pay one part of a sale.s plan',
        'test:nothing owed on the deposit',
      ],
    ),
    f('C4 Failed payment', 'Stripe retries; coach and client told on the web; nothing in Ember is switched off', [
      'src:Stripe tries again over the next days',
      'test:invoice.payment_failed',
    ]),
    f(
      'C5 Give back',
      'A payment Stripe took is given back in whole or part from Ember; the ledger changes on Stripe’s notice',
      [
        'fn:action === "refund"',
        'src:export function giveBackCents',
        'test:given back in part',
        'test:a refund from Ember',
      ],
    ),
    f('C5 Payouts', 'Payouts, balance and disputes read from Stripe on a press, never kept', [
      'fn:action === "stripe_money"',
      'src:function mndStripeCard',
      'test:Stripe is read on a press',
    ]),
    f(
      'C6 At risk',
      'At risk by rules (missed payment, term ending with check-ins slipping, a red light), counted, never Ember AI',
      [
        'src:export function atRisk',
        'src:function mndRiskCard',
        'test:who is at risk is counted by rules',
        'test:a client at risk is counted',
      ],
    ),
    f('C7 Renewal draft', 'Ember AI drafts a renewal message on a press, no amount, into the box, never sent', [
      'src:renewal_draft',
      'fn:export function renewalDraftCheck',
      'src:A.mndDraft',
      'test:the renewal check drops money',
    ]),
    f('C9 Receipts', 'A receipt PDF for a typed payment, made on the device, not a VAT invoice', [
      'src:export function receiptPdf',
      'test:a receipt is a one-page PDF',
      'test:a typed one has a receipt',
    ]),
    f('$2 Seam', 'A won sale starts the client’s term when they accept, if the coach set none', [
      'sql:function public\\.terms_from_sale_on_link',
      'test:the sale started Brian.s term',
    ]),
    f('$2 Seam', 'A package with no fee on it starts the term with its dates and no fee, for the coach to add', [
      'sql:The package has no fee on it',
      'test:no fee',
    ]),
  ],
};
