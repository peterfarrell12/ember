// What Hawkeye needs to know about the Sales area to test it in depth: where it lives, which other areas must
// read from it, and every feature the owner approved, with the evidence that would show it exists.
// The features follow "Sales area: the build plan" (approved 15 December 2026) and its scope page, by its groups.
// `later: true` is something the plan itself put after 1 January; `off` is built and switched off until the owner acts.
// When a round adds a feature, add its line here in the same pull request: a feature with no line is not checked.
const f = (group, name, evidence, more = {}) => ({ group, name, evidence, ...more });

export default {
  id: 'sales',
  name: 'Sales',
  plan: 'https://claude.ai/artifact/Vp5odfLwuf5fdM2dN8Lo8u',
  scope: 'https://claude.ai/artifact/R3NnnqVcieBuKdmhPMUKkp',
  // the database's side: functions whose names start with these, and its tables
  sql: ['sales_'],
  tables: ['coach_leads', 'coach_lead_events', 'coach_lead_tasks', 'coach_calls', 'coach_sales', 'coach_sale_payments'],
  // the app's side (file names under web/src, matched from the start)
  files: [
    'app/sales',
    'app/08vz-sales',
    'app/connect',
    'app/08vz-connect',
    'sales.css',
    'salesnew.css',
    'lead.css',
    'lead-page.js',
  ],
  // one area reading another: a word of the source must be in a file that reads it
  seams: [
    {
      name: 'Coach Command reads the Sales figures',
      source: ['sales_figures', 'salesFigures'],
      readers: ['08vr-bizcmd.js', 'bizkpi.js'],
    },
    {
      name: 'Coach Command reads the money collected',
      source: ['money_figures', 'moneyFigures', 'row.collected'],
      readers: ['08vr-bizcmd.js', 'bizkpi.js'],
    },
    {
      name: 'Money shows what Sales took in',
      // the Money page lists Sales' payments through money_pays ("Payments you logged")
      source: [
        'salesOwed',
        'sales_owed',
        'salesFigures',
        'money_figures',
        'moneyFigures',
        'moneyPayList',
        'money_pays',
      ],
      readers: ['08vz-areas.js', '08vx-terms.js', '08vz-money.js'],
    },
    {
      name: 'An invitation made from a lead joins the lead to the client',
      source: ['sales_lead_invited', 'salesInvited'],
      readers: ['08vz-saleslead.js', '08lb-addclient.js', '08l-coaching.js'],
    },
    {
      name: 'The coach’s To do and bell hear from the pipeline',
      source: ['slQueueRows', 'slBellRows'],
      readers: ['08r-desk.js', '08vm-bell.js', '08vq-dash.js', 'dash.js'],
    },
    {
      name: 'Ask Ember AI reads a lead through the server',
      source: ['sales_lead_for_ai'],
      readers: ['index.ts', 'ai-tasks.js', 'ask.js'],
    },
    {
      name: 'The coach’s public page makes a lead',
      source: ['sales_lead_inbound'],
      readers: ['20270114110000_coach_page_web.sql', '20270121100000_coach_page_deeper.sql'],
    },
  ],
  // the checks that already exist for it
  e2e: ['sales', 'salesclose', 'salesround4', 'bizcmd', 'money', 'business'],
  sqlTests: ['test:sales', 'test:salescalls', 'test:salesclose', 'test:salestidy'],
  screens: [
    'sales',
    'sales-board',
    'sales-list',
    'sales-calls',
    'sales-report',
    'sales-call',
    'sales-sale',
    'sales-offers',
    'sales-import',
    'sales-bulk',
    'sales-lead',
    'sales-add',
    'sales-stages',
  ],
  live: 'modules/sales.live.mjs',
  older: ['sales.mjs'],
  features: [
    // the record: one person, one lead
    f('The record', 'A lead added by hand, with where they came from', [
      'src:slAddForm',
      'sql:function public\\.sales_lead_save',
      'test:sales_lead_save',
    ]),
    f('The record', 'The same person is never added twice', [
      'src:sameLead',
      'sql:function public\\.sales_same',
      'test:sales_same|sameLead',
    ]),
    f('The record', 'Old enquiries carried over once', [
      'src:slCarry',
      'sql:function public\\.sales_carry',
      'test:sales_carry|slCarry',
    ]),
    f('The record', 'An application to the coach’s page becomes a lead', [
      'sql:sales_on_application',
      'test:sales_on_application|application',
    ]),
    f('The record', 'A lead from the public page, a download or a form', [
      'sql:function public\\.sales_lead_inbound',
      'test:sales_lead_inbound',
    ]),
    f('The record', 'A timeline of what was said, typed or pasted', [
      'src:slTl',
      'sql:function public\\.sales_lead_log',
      'test:sales_lead_log',
    ]),
    f('The record', 'Delete a lead and their history', [
      'src:slDelete|salesDelete',
      'sql:function public\\.sales_lead_delete',
      'test:sales_lead_delete',
    ]),
    f('The record', 'Bring leads in from a file', [
      'src:salesImport',
      'sql:function public\\.sales_leads_import',
      'test:sales_leads_import',
    ]),
    f('The record', 'Join two records of the same person', [
      'src:salesMerge\\b',
      'sql:function public\\.sales_lead_merge',
      'test:sales_lead_merge',
    ]),
    // the pipeline
    f('The pipeline', 'A board, a column a stage, dragged on a computer', [
      'src:id="slBoard"',
      'sql:function public\\.sales_lead_move',
      'test:slBoard',
    ]),
    f('The pipeline', 'Stages renamed over eight fixed kinds', [
      'src:SL_KINDS',
      'sql:function public\\.sales_stages',
      'test:sales_stages|SL_KINDS|slStages',
    ]),
    f('The pipeline', 'Lost needs a reason, Not now a day, Won what it was worth', [
      'src:moveNeeds',
      'sql:no_reason',
      'test:no_reason',
    ]),
    f('The pipeline', 'A list with search, filters and sorting', ['src:id="slList"', 'test:slList']),
    f('The pipeline', 'Saved views', ['src:slViews|slViewSave|savedViews', 'test:slViews|slViewSave|savedViews']),
    f('The pipeline', 'Change several leads at once', [
      'src:salesBulk',
      'sql:function public\\.sales_leads_bulk',
      'test:sales_leads_bulk',
    ]),
    f('The pipeline', 'A sample pipeline, marked Sample and never counted', [
      'src:sampleLeads',
      'test:sampleLeads|slSample',
    ]),
    // the day
    f('The day', 'Today: who to answer, follow up, going quiet', ['src:todayGroups', 'test:todayGroups|slToday']),
    f('The day', 'Follow-ups with a day, closed when done', [
      'src:slTk',
      'sql:function public\\.sales_task_save',
      'test:sales_task_save',
    ]),
    f('The day', 'Open the other app to reach them; scripts with the first name filled in', [
      'src:openChat',
      'src:scriptFill',
      'test:scriptFill|openChat',
    ]),
    f('The day', 'The pipeline in the coach’s To do and bell', [
      'src:slQueueRows',
      'src:slBellRows',
      'test:slQueueRows|slBellRows|kind.{0,8}sl',
    ]),
    // calls
    f('Calls', 'Call types, hours and a booking made by the coach', [
      'src:slcBk',
      'sql:function public\\.sales_call_book',
      'test:sales_call_book',
    ]),
    f('Calls', 'Move and call off a call', [
      'sql:function public\\.sales_call_move',
      'sql:function public\\.sales_call_cancel',
      'test:sales_call_cancel',
    ]),
    f('Calls', 'Showed or no show, asked once the call is over', [
      'src:salesCallOutcome',
      'sql:function public\\.sales_call_outcome',
      'test:sales_call_outcome',
    ]),
    // on since 16 December 2026 (sales_public true, LEAD_CONSENT 'lead-1')
    f('Calls', 'The lead’s own booking page', ['src:lead-page|ld-card', 'sql:sales_pub', 'test:sales_pub']),
    f('Calls', 'Forms sent to a lead by private link', [
      'src:salesFormSend',
      'sql:function public\\.sales_form_send',
      'test:sales_form_send',
    ]),
    f(
      'Calls',
      'Booking emails and reminders to the lead',
      ["sql:email_add\\([^)]*'call_(booked|reminder|moved|cancelled)'", 'test:call_booked|call_reminder'],
      { off: 'nothing is queued until email is switched on by the owner (the lead’s pages are on)' },
    ),
    f('Calls', 'How much notice and how far ahead a call can be booked', ['src:slcMailNote', 'test:slcMailNote']),
    f('The day', 'A day to come back, asked once a conversation is logged', ['src:id="slnNext"', 'test:slnNext']),
    f('The day', 'A ladder of tries for someone who has not replied', ['src:id="slnLadder"', 'test:slnLadder']),
    f('The day', 'Did they show, asked on Today ten minutes in', ['src:id="slnShow"', 'test:slnShow']),
    f('Calls', 'Round robin, away, and a shared booking page', ['sql:robin|sales_away'], { later: true }),
    // the close
    f('The close', 'A call screen with notes and the result', [
      'src:salesCallNote',
      'sql:function public\\.sales_call_close',
      'test:sales_call_close',
    ]),
    f('The close', 'A sale with what was agreed and what they bought', [
      'src:salesSaleSave',
      'sql:function public\\.sales_sale_save',
      'test:sales_sale',
    ]),
    f('The close', 'Payments, instalments and refunds typed in', [
      'src:salesPayPut',
      'sql:function public\\.sales_pay_put',
      'test:sales_pay_put',
    ]),
    f('The close', 'Who still owes what', ['src:salesOwed', 'sql:function public\\.sales_owed', 'test:sales_owed']),
    f('The close', 'Invite as a client in one step, joined to the lead', [
      'src:slInviteMade',
      'sql:function public\\.sales_lead_invited',
      'test:sales_lead_invited',
    ]),
    f('The close', 'A hand-over the new client’s coach can read', [
      'src:salesHandover',
      'sql:function public\\.sales_handover',
      'test:sales_handover',
    ]),
    // people
    f('Setters and closers', 'A seat sees only their own leads', [
      'sql:function public\\.sales_sees',
      'test:sales_sees|a setter',
    ]),
    f('Setters and closers', 'No money for a seat unless the owner switches it on', [
      'sql:function public\\.sales_money',
      'test:seatMoney|sales_money',
    ]),
    f('Setters and closers', 'Assign a setter and a closer; hand leads on', [
      'src:salesAssign',
      'sql:function public\\.sales_leads_hand_on',
      'test:sales_lead_assign|sales_leads_hand_on',
    ]),
    f('Setters and closers', 'A seat’s own screens', ['src:slSeat|slPool|slTake', 'test:slSeat|slPool|slTake']),
    f('Setters and closers', 'Commission', ['src:commission', 'sql:commission'], { later: true }),
    // figures
    f('Figures', 'Every figure defined once, in sales_figures', [
      'sql:function public\\.sales_figures',
      'test:sales_figures',
    ]),
    f('Figures', 'The Sales report: funnel, three rates, money, by source and person', [
      'src:id="slrFunnel"',
      'src:srRates|srRate',
      'test:slrFunnel|srRate',
    ]),
    f('Figures', 'Coach Command draws leads, calls, show and close rate from Sales', [
      'src:salesMerge',
      'test:salesMerge',
    ]),
    f('Figures', 'Money collected reaches Coach Command and Money', [
      'src:(moneyFigures|rpc\\(.money_figures)',
      'src:row\\.collected|cash: *\\{ *v: *n\\(row',
      'test:money_figures',
    ]),
    f('Figures', 'Targets from Coach Command on the report', ['src:slrTgLine', 'test:slrTgLine|slr-tg']),
    f('Figures', 'Time to first reply, in working hours', [
      'sql:replyMed',
      'src:id="slrReply"',
      'test:slrReply|replyMed',
    ]),
    f('Figures', 'Export the report', ['src:slrExport|srCsv|reportCsv', 'test:slrExport|srCsv|reportCsv']),
    // Ember AI
    f('Ember AI', 'A reply drafted on a press, never sent', [
      'src:lead_replies',
      'fn:lead_replies',
      'test:lead_replies',
    ]),
    f('Ember AI', 'A lead summed up, and call notes tidied', [
      'src:lead_summary',
      'fn:call_notes',
      'test:lead_summary|call_notes',
    ]),
    // on since 16 December 2026 (FEATURES.salesTranscript true, recording wording 'rec-1')
    f('Ember AI', 'Notes from a call recording', ['src:salesTranscript']),
    // telling
    f('Telling', 'A tour chapter on the sample pipeline', ['src:co-sales', 'test:co-sales']),
    f('Telling', 'A push for a new enquiry and for a call booked', [
      'sql:sale_call',
      'src:sale_call',
      'test:sale_call',
    ]),
    f('Telling', "The admin's card of what keeps the lead's side off", ['src:slnAdmRows', 'test:slnAdmRows']),
    f(
      'The record',
      "A lead's other account, country and time zone, on their page, in a file brought in and in the export",
      ['src:SL_TZ_PICK', 'sql:x ->> .handle.', 'test:Mars/Olympus'],
    ),
    f('The day', 'The end of the day in numbers, on Today after working hours', ['src:slnDay', 'test:slnDay']),
    f('The record', 'A pasted chat split into messages on a lead\u2019s page', ['src:slSplitBox', 'test:slSplitBox']),
    f('Calls', 'A link to a call\u2019s recording on the call screen', ['src:slxRec', 'test:slxRec']),
    f('The close', 'From yes to paid on the sale sheet', ['src:slxGetPaid', 'test:slxGetPaid']),
    f('The record', 'A fit mark from up to three qualifying questions, and the list sorted by best fit', [
      'src:slcFitOn',
      'test:slFit',
    ]),
    f('Figures', 'What stood in the way: objections and reasons lost, on the report', [
      'src:slrWhy',
      'sql:sales_why',
      'test:slrWhy',
    ]),
    f('Calls', 'A line and a link shown to the lead after they book', ['src:slcAfter', 'test:ldAfter']),
    f('The record', 'Referred by a client, as the coach\u2019s own note', ['src:slRefBy', 'test:cvRefs']),
    f('Instagram', 'Comments beside the inbox, behind the same switch, answered once each way on a press', [
      'src:slgComDraw',
      'sql:function public\\.ig_comment_claim',
      'fn:instagram_business_manage_comments',
      'test:ig_comment_claim',
    ]),
    f('Telling', 'The tour shows what follows a yes on a won lead', ['src:sales\\.track', 'test:co-sales']),
    f('Telling', 'Sales lines in Stuck? Ask', ['fn:COACH_HELP[\\s\\S]{0,80000}pipeline']),
    f(
      'Connections',
      'New leads and bookings arrive by themselves from the tools a coach uses, each address shown once',
      ['src:cnMake', 'sql:function public\\.coach_connect_take', 'test:cnOnce'],
    ),
    f('Connections', 'Calendly connected with a token used once, and calls already booked brought in', [
      'src:cnCal',
      'sql:connect_booked',
      'test:cnCal',
    ]),
    f('Connections', 'A list read from HubSpot, GoHighLevel or Calendly into the check screen, all of it', [
      'src:cnPull',
      'test:importParts',
    ]),
    f('Connections', 'A call booked in another tool says it is moved there', [
      'src:slcAway',
      'test:Move or call off in',
    ]),
    f('First week', 'After Showed, Today asks how the call ended and opens it at that question', [
      'src:slnEndCard',
      'test:endAsks',
    ]),
    // the simpler Sales (22 December 2026), behind FEATURES.salesNew until the owner has tried it
    f('Simpler Sales', 'Three places: Leads, Calls and Results, behind a switch, with the older Sales one press away', [
      'src:snTurn',
      'test:snTabs',
    ]),
    f('Simpler Sales', 'Leads as a table: sorted by a heading, the stage changed in the row, whoever waits first', [
      'src:snTable',
      'test:snTable',
    ]),
    f('Simpler Sales', 'A board of five columns, whatever the coach named their stages', [
      'src:fiveCols',
      'test:snBoard',
    ]),
    f('Simpler Sales', 'Several leads ticked to move, follow up, email or export', ['src:snMany', 'test:snMany']),
    f('Simpler Sales', 'A lead opens beside the list with the conversation and the next thing to do', [
      'src:snLead',
      'test:snThem',
    ]),
    f('Simpler Sales', 'Said yes in one sheet: the sale and its payments, the first one in, and the invitation', [
      'src:syGo',
      'test:syPaid',
    ]),
    f('Simpler Sales', 'The booking link at the top of Calls', ['src:snCalls', 'test:Calls has the booking link']),
    f('Simpler Sales', 'One Results page: a line in words, where they came from, and everything else folded', [
      'src:snFrom',
      'test:snFrom',
    ]),
  ],
};
