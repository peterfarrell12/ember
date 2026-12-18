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
  name: 'Money',
  plan: 'https://claude.ai/artifact/QaoRmwX7ct1tzNnmMi5iJQ',
  scope: 'https://claude.ai/artifact/Y7T4fR4eto2bEjiqYKtjYc',
  // the database's side: functions whose names start with these, and its tables
  sql: ['money_', 'client_term'],
  tables: ['client_terms', 'coach_sale_payments', 'pay_requests', 'pay_receipts'],
  // the app's side (file names under web/src, matched from the start)
  files: ['app/terms', 'app/08vx-terms', 'app/08vy-money', 'client.css'],
  // one area reading another: a word of the source must be in a file that reads it
  seams: [
    {
      name: 'A won sale names the client’s term',
      source: ['coach_sales'],
      readers: ['20270218100000_money_seams.sql'],
    },
    {
      name: 'Add a client from a sale is given the offer’s fee and how often',
      source: ['saleTerm'],
      readers: ['08vz-salesclose.js'],
    },
    {
      name: 'A fee logged on a sale’s term pays the sale’s plan the way Sales logs it',
      source: ['sales_pay_put', 'sales_pay_drop'],
      readers: ['20270218100000_money_seams.sql'],
    },
    {
      name: 'A payment Stripe took comes off the client’s term',
      source: ['pay_receipts'],
      readers: ['20270218100000_money_seams.sql'],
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
      name: 'Money’s rows in the coach’s To do and bell',
      source: ['mnQueueRows', 'mnBellRows'],
      readers: ['08r-desk.js', '08vm-bell.js'],
    },
  ],
  // the checks that already exist for it
  e2e: ['money', 'sales', 'bizcmd'],
  sqlTests: ['test:terms', 'test:money'],
  screens: ['money'],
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
    f('A4 Money page', 'Never drawn inside the phone apps', ['src:trmCash']),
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
    // ---- Wave B and C (later in the feature set) ----
    f('B Client side', 'A client’s Your coaching card, behind a per-client switch', ['src:mnClientCard'], {
      later: true,
    }),
    f('B Packs', 'Packs with a price and an expiry', ['src:mnPack'], { later: true }),
    f('B Import', 'Past payments from a CSV', ['src:mnImport'], { later: true }),
    f('C Connect', 'Clients paying through Ember for testers', ['src:connect_testers'], { later: true }),
  ],
};
