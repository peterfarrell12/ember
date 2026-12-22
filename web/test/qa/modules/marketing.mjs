// What Hawkeye needs to know about the Marketing area to test it in depth: where it lives, which other areas
// must read from it, and every feature, with the evidence that would show it exists.
// The features follow "Marketing: the research and the improved feature set" (16 December 2026), by its ids
// (A1 to A6 are Wave A; B and C follow), after what the earlier approved plans built (the coach's page on the
// web, its deeper round, email campaigns, the email sender).
// `later: true` is something the feature set itself put later; `off` is built and switched off until the owner acts.
// When a round adds a feature, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'marketing',
  // Hawkeye's seeded pass on a local database (the file lives with the agent)
  live: 'modules/marketing.live.mjs',
  name: 'Marketing',
  plan: 'https://claude.ai/artifact/UevdTFhRDz1WmtVJyPcZsU',
  scope: 'https://claude.ai/artifact/Y4mqADTuWiZeYuxaKWjrYh',
  // the database's side: functions whose names start with these, and its tables
  sql: ['mkt_', 'coach_page_', 'email_'],
  tables: [
    'coach_pages',
    'coach_page_links',
    'coach_page_visits',
    'coach_page_results',
    'coach_page_magnets',
    'coach_page_forms',
    'email_contacts',
    'email_campaigns',
    'email_sends',
    'email_consents',
  ],
  // the app's side (file names under web/src, matched from the start)
  files: [
    'app/marketing',
    'app/08vz-mkhome',
    'app/campaigns',
    'app/08vn-campaigns',
    'app/webpage',
    'app/08vu-web',
    'app/08vu-business',
    'app/sitepreview',
    'marketing.css',
    'campaigns.css',
    'app/08vz-mktnew',
    'app/08vz-mktpage',
    'app/promos',
    'app/08vv-calbiz',
    'marketingnew.css',
  ],
  // one area reading another: a word of the source must be in a file that reads it
  seams: [
    {
      name: 'The sources report takes its lead counts from Sales, split by link',
      source: ['sales_figures'],
      readers: ['20270213100000_marketing_home.sql'],
    },
    {
      name: 'A row of the sources report opens Sales on those people',
      source: ['slOpen'],
      readers: ['08vz-mkhome.js'],
    },
    {
      name: 'Sales filters its list by the link a lead came in on',
      source: ['f.link'],
      readers: ['sales.js'],
    },
    {
      name: 'The public page books a first call through Sales’ booking page',
      source: ['lead.html?b='],
      readers: ['page.js'],
    },
    {
      name: 'The public page learns whether Sales’ booking is open',
      source: ['mkt_page_booking', 'sales_pub_on'],
      readers: ['20270213100000_marketing_home.sql'],
    },
    {
      name: 'A booking made through a tracked link keeps the link',
      source: ['coach_page_links'],
      readers: ['20270213100000_marketing_home.sql'],
    },
    {
      name: 'The coach’s public page makes a lead in Sales',
      source: ['sales_lead_inbound'],
      readers: ['20270114110000_coach_page_web.sql', '20270121100000_coach_page_deeper.sql'],
    },
    {
      name: 'A campaign leaves only through the email area',
      source: ['email_add'],
      readers: ['20270116100000_email_campaigns.sql'],
    },
    {
      name: 'Email’s contacts read Sales’ leads and the coach’s clients',
      source: ['coach_leads', 'coach_links'],
      readers: ['20270116100000_email_campaigns.sql'],
    },
    {
      name: 'Home says how many enquiries wait in Sales',
      source: ['salesWaiting'],
      readers: ['08vz-mkpage.js'],
    },
    {
      name: 'The site says whether the form’s key is in place, for the admin’s list',
      source: ['ask === "key"', "ask: 'key'", 'ask: "key"'],
      readers: ['worker.js', 'handler.js'],
    },
  ],
  // the checks that already exist for it
  e2e: ['marketing', 'campaigns', 'business', 'mail', 'tour'],
  sqlTests: ['test:marketing', 'test:page', 'test:campaigns', 'test:email'],
  // the walker's coach has not agreed to the coach terms, so it pictures Your page; the Overview, the table and
  // Email are pictured by their own browser tests at every width (marketing.e2e.mjs, campaigns.e2e.mjs)
  screens: ['mkt'],
  features: [
    // ---- Wave A: make what is built count ----
    f('A1 What is live', 'The coach’s strip: Your page, Enquiry form, Booking and Email, each in a word', [
      'src:function mhStrip',
      'src:export function mkLive',
      'sql:function public\\.mkt_live',
      'test:mkt_live',
      'test:Not open yet',
    ]),
    f('A1 What is live', 'The strip never names a setting or a person at Ember', [
      'src:MKT_NOT_OPEN',
      'test:names no setting|never a setting',
    ]),
    f('A1 What is live', 'An Ember admin’s list of every lock, what it stops and who opens it', [
      'src:mktAdminChecks',
      'src:mhAdminRow',
      'sql:function public\\.mkt_admin_state',
      'test:mkt_admin_state',
    ]),
    f('A1 What is live', 'The form’s key answered as yes or no from both sides, never the key', [
      'src:/_k',
      'fn:ask === "key"',
      'test:never the key',
    ]),
    f('A2 Sources', 'sales_figures split by link (p_by tag)', ["sql:p_by = 'tag'|'tag'", 'test:sales_figures']),
    f('A2 Sources', 'One sources report: visit, enquiry, call booked, showed, client, cash', [
      'sql:function public\\.mkt_sources',
      'src:function mhLinks',
      'test:mkt_sources',
    ]),
    f('A2 Sources', 'A lead that came with utm words and no link is counted under its channel', ['test:utm']),
    f('A2 Sources', 'Totals equal Sales’ own for the same dates', ['test:sales_figures\\(ws_']),
    f('A2 Sources', 'A setter gets their own leads, no cash and no visits', ['test:setter', 'sql:sales_money']),
    f('A2 Sources', 'A rate needs five behind it; a row with no visits has none', ['src:MKT_RATE_MIN', 'test:mktRate']),
    f('A2 Sources', 'A line in words made by counting', ['src:mktSourcesLine', 'test:mktSourcesLine']),
    f('A2 Sources', 'A retired link keeps its past rows', ['test:gone|Retired']),
    f('A2 Sources', 'The table is a card a row on a phone', ['src:@container mhs', 'test:a card a row']),
    f('A2 Sources', 'Export of the report, naming no person', ['src:mktSourcesCsv', 'test:mktSourcesCsv']),
    f('A2 Sources', 'Coach Command’s "Where clients came from" card', ['src:mkt_sources.*BK_CARDS|bkSources'], {
      later: true,
    }),
    f('A3 Marketing home', 'Marketing opens on Overview with five chips; older ways in still land', [
      'src:MKT_VIEWS',
      'src:mktView',
      'test:older ways in still land',
    ]),
    f('A3 Marketing home', 'Four figures drawn only where counted; a new coach never sees four noughts', [
      'src:mktFigures',
      'test:never four noughts',
    ]),
    f('A3 Marketing home', 'What brought them: the top three sources', ['src:mhTop', 'test:mhTop']),
    f('A3 Marketing home', 'Your page and Email cards on the Overview', [
      'src:function mhPageCard',
      'src:function mhMailCard',
    ]),
    f('A3 Marketing home', 'Next steps made by rules', ['src:export function mkNext', 'test:mkNext']),
    f('A3 Marketing home', 'A sample on ask, marked Sample', ['src:sampleMarketing', 'test:marked Sample']),
    f('A3 Marketing home', 'The search finds "sources"', ['src:mhSources', 'test:mhSources']),
    f('A4 One door to a call', 'The public page books through Ember when the coach’s booking is open', [
      'src:export function bookOf',
      'sql:mkt_page_booking',
      'test:bookOf',
    ]),
    f('A4 One door to a call', 'The outside link is unchanged when booking is not open', ['test:exactly as before']),
    f('A4 One door to a call', 'The booking carries the link the visit came through', [
      'src:data-book',
      'test:booked\\|ig\\|bio',
    ]),
    f('A4 One door to a call', 'Someone who enquired and then books is one lead', ['test:one person, one lead']),
    f('A4 One door to a call', 'The editor’s booking row says which is in use', ['src:wpBookLine']),
    f('A5 Source in Sales', 'A lead’s page names the link they came in on', ['src:slLinkLabel']),
    f('A5 Source in Sales', 'A source’s row opens Sales on those people for the same dates', [
      'src:srcRowOpen',
      'test:Through the link',
    ]),
    f('A6 Enquiry email', 'Exactly one enquiry confirmation, account stream, none when email is off', [
      "test:kind = 'enquiry'",
    ]),

    // ---- what the earlier approved plans built ----
    f('Your page', 'A page on the web, a draft until published', [
      'sql:function public\\.coach_page_web',
      'src:wpCard',
    ]),
    f('Your page', 'Everything public waits on Ember', ['sql:pages_public'], {
      off: 'pages_public is false until the owner approves the form’s wording and the privacy paragraph',
    }),
    f('Your page', 'Tracked links, a QR code each', ['sql:coach_page_links', 'src:wpLinkNew']),
    f('Your page', 'Offers, questions, results a client agreed to', [
      'sql:coach_page_results',
      'src:08vu-webdeep|wrAskCard',
    ]),
    f('Your page', 'Downloads and forms of the coach’s own', ['sql:coach_page_magnets', 'sql:coach_page_forms']),
    f('Email', 'Contacts as one list, a client by name only', ['sql:function public\\.mkt_people', 'src:mkPeople']),
    f('Email', 'A campaign written, tested, sent and scheduled', [
      'sql:function public\\.mkt_campaign_send',
      'src:mkEdOpen',
    ]),
    f('Email', 'Nothing in a coach’s own words goes until Ember opens marketing email', ['sql:email_marketing'], {
      off: 'email_marketing is false until a solicitor has read the wording',
    }),
    f('Email', 'No open or click is counted', ['src:NO_TRACK']),

    // ---- Wave B and C: not built yet ----
    f(
      'B1 Groups from Sales',
      'Four ready-made groups from what happened in Sales',
      ['src:AUD_READY', 'sql:notnow|nobook', 'test:ready'],
      {
        off: 'email_marketing is false: a group can be built and counted, nothing is sent',
      },
    ),
    f('B1 Groups from Sales', '"Email this group" from a filtered list in Sales', [
      'src:slMailGroup',
      'src:filterAud',
      'test:filterAud',
    ]),
    f(
      'B2 Follow-up sets',
      'Three fixed follow-up sets, each up to five emails with a gap, weekdays and a time',
      ['sql:mkt_set_tick', 'src:SET_STARTERS', 'test:follow-up set'],
      {
        off: 'email_marketing is false: a set can be written, tested and switched on, and nothing is sent',
      },
    ),
    f(
      'B2 Follow-up sets',
      'A run stops for good on a call, a stage change, a client, an unsubscribe, a bounce or Stop',
      ['sql:mkt_set_stop_why', 'test:each way a run stops|stops'],
    ),
    f('B2 Follow-up sets', 'A lead’s page in Sales says which set they are on, with Stop', [
      'src:mkSetLeadRow',
      'test:msLeadRow',
    ]),
    f(
      'B3 Referrals',
      'A client’s referral link in Hub, counted for them, "Sent by" for the coach',
      ['src:hubRefer', 'sql:coach_ref_on', 'test:referLink'],
      {
        off: 'FEATURES.referLink is false: the link, its wording and any reward are the owner’s decisions',
      },
    ),
    f('B4 Content', 'A piece in the plan by week, copied with its link and marked posted; Ember posts nothing', [
      'src:contentWeeks',
      'src:mkContent',
      'test:content plan',
    ]),
    f(
      'B4 Content',
      'Ideas from Ember AI only on a press, from the coach’s words and page, a promise or claim left out and said',
      ['fn:content_draft', 'src:contentDraftCheck', 'test:promise left out'],
    ),
    f('B5 Copy for a message', 'Copy for a message, and the dm channel', ["sql:'dm'", 'src:msgLink', 'test:msgLink']),
    f('B5 Copy for a message', 'Get in touch is on a phone’s first screen of the public page', ['test:first screen']),
    f('B6 Page editor', 'The page editor is cards in the page’s order, each a line until opened in place', [
      'src:wpEdCards',
      'src:wpCardSum',
    ]),
    f(
      'B6 Page editor',
      'A draft page saves as typed; a published page keeps a draft of the coach’s own until Publish changes',
      ['src:wpWrite', 'src:draftWords', 'test:survives a reload'],
    ),
    f(
      'B7 Consent',
      'A lead who agreed to email and becomes a client is one contact: not emailed twice, not dropped, their switch as they left it',
      ['test:B7: a lead who became a client'],
    ),
    f('B7 Consent', 'Broadcasts and Campaigns each say what the other is for', ['src:castElse', 'src:mkElse']),
    f(
      'Simpler Marketing',
      'Two tabs, Promote and My page, and nothing drawn with nothing behind it',
      ['src:mqPage', 'src:mqPromote', 'test:two tabs'],
      { off: 'FEATURES.marketingNew is false until the owner has tried it (?try=marketing)' },
    ),
    f(
      'Simpler Marketing',
      'A promotion: a goal, posts, an email and one link, planned by Ember AI from the coach’s words or laid out to write by hand',
      ['fn:promo_plan', 'src:promoPlanCheck', 'src:planPieces', 'test:a promotion is planned'],
      { off: 'FEATURES.marketingNew is false until the owner has tried it (?try=marketing)' },
    ),
    f(
      'Simpler Marketing',
      'Its leads, calls and places filled are Sales’ own figures by its link, and open Sales on those people',
      ['src:promoFigs', 'src:mqLeadsOf', 'test:a promotion’s link brings a lead'],
      { off: 'FEATURES.marketingNew is false until the owner has tried it (?try=marketing)' },
    ),
    f(
      'Simpler Marketing',
      'My page: one list of blocks edited where they stand, the page beside them, hidden, moved and added from one button',
      ['src:mqMine', 'src:mqAddTo', 'test:blocks are added from one button'],
      { off: 'FEATURES.marketingNew is false until the owner has tried it (?try=marketing)' },
    ),
    f(
      'Simpler Marketing',
      'A change to a live page waits for Publish changes',
      ['src:mqBar', 'test:waits for Publish changes'],
      { off: 'FEATURES.marketingNew is false until the owner has tried it (?try=marketing)' },
    ),
    f(
      'Simpler Marketing',
      'A post goes to Instagram by itself at its time, once, or the phone reminds the coach',
      ['sql:coach_post_put', 'src:mqClock', 'test:scheduled; it is on the server'],
      { off: 'Needs the owner’s Meta app and its approval for publishing' },
    ),
    f(
      'Joined up',
      'One calendar: follow-ups, sales calls, posts and emails beside clients, with who each belongs to, one area at a time, and the hours people can book',
      [
        'src:cclFollows',
        'src:cclOut',
        'src:cclFilters',
        'src:dayHours',
        'test:a post is opened and moved from the calendar',
      ],
      { off: 'Shown only while the simpler Sales or Marketing is switched on (?try=sales, ?try=marketing)' },
    ),
    f(
      'Joined up',
      'Results says what each promotion brought, and its leads open in Sales',
      ['src:snByPromo', 'test:Results says what each promotion brought'],
      { off: 'Shown only while the simpler Sales or Marketing is switched on (?try=sales, ?try=marketing)' },
    ),
    f(
      'Joined up',
      'A post Ember could not send, or one only the coach can post, is in Needs you on Coach Command',
      ['src:mqQueueRows', 'test:is on Coach Command'],
      { off: 'Shown only while the simpler Sales or Marketing is switched on (?try=sales, ?try=marketing)' },
    ),
    f(
      'Joined up',
      'Business sits under Clients in the side bar and in More',
      ['src:jnOn', 'test:Business is under Clients'],
      { off: 'Shown only while the simpler Sales or Marketing is switched on (?try=sales, ?try=marketing)' },
    ),
  ],
};
