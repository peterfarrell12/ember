// @ts-check
// Connections: the tools a coach already uses for sales and marketing, and how each comes into Ember (Peter's request,
// 22 December 2026). The rules and every word; the page is 08vz-connect.js, the server's half is the `connect` function and
// supabase/migrations/20270520100000_connections.sql.
//
// Three ways in, and a tool has whichever it allows:
//   live  the tool sends each new thing to an address of the coach's as it happens
//   pull  Ember reads who is there already, with a key the coach makes in that tool; used once, never kept
//   file  the tool's own export, read on this device
// Every step below was read on the maker's own help page on 22 December 2026; `from` is that page. Do not add or change
// a step from memory. A tool is shown by a letter, never its logo. Nothing here asks for a password to another tool.
// The words are drafts for the owner and Cillian.

/**
 * @typedef {{ steps: string[], from: string, note?: string }} Way
 * @typedef {{ k: string, n: string, g: string, brings: string, live?: Way, key?: Way & { name: string, loc?: string },
 *   to?: 'sales' | 'mail', file?: Way }} Tool
 */

export const CONN_GROUPS = [
  ['book', 'Booking calls'],
  ['forms', 'Forms'],
  ['crm', 'Leads and messages'],
  ['mail', 'Email lists'],
];

/** @type {Tool[]} */
export const CONN_TOOLS = [
  {
    k: 'calendly',
    n: 'Calendly',
    g: 'book',
    brings:
      'Calls people book, move and cancel, with their answers. Each is a lead in Sales with the call on their page. A client of yours who books is not added as a lead.',
    key: {
      name: 'Calendly token',
      steps: [
        'In Calendly, open Integrations and choose API & Webhooks.',
        'Under personal access tokens, choose Generate new token, name it Ember and create it.',
        'If it asks what the token may do, tick reading users, reading scheduled events and writing webhooks.',
        'Copy the token and paste it here.',
      ],
      from: 'https://developer.calendly.com/how-to-authenticate-with-personal-access-tokens',
    },
    to: 'sales',
  },
  {
    k: 'calcom',
    n: 'Cal.com',
    g: 'book',
    brings:
      'Calls people book, move and cancel. Each is a lead in Sales with the call on their page. A client of yours who books is not added as a lead.',
    live: {
      steps: [
        'In Cal.com, open Settings, then Developer, then Webhooks, and choose New.',
        'Paste the address as the Subscriber URL.',
        'Leave booking created, rescheduled and cancelled switched on, and save.',
      ],
      from: 'https://cal.com/help/webhooks.md',
    },
  },
  {
    k: 'acuity',
    n: 'Acuity Scheduling',
    g: 'book',
    brings: 'Your client list, as leads in Sales.',
    to: 'sales',
    file: {
      steps: [
        'In Acuity, open Clients, then Import/export.',
        'Choose Export client list, pick the group, and choose Export clients.',
        'Choose that file here.',
      ],
      from: 'https://help.acuityscheduling.com/hc/articles/16676916553485',
      note: 'For new bookings as they happen, use Zapier or Make below.',
    },
  },
  {
    k: 'tally',
    n: 'Tally',
    g: 'forms',
    brings: 'Each person who fills in your form, with up to five of their answers.',
    live: {
      steps: [
        'In Tally, publish your form and open its Integrations tab.',
        'Next to Webhooks, choose Connect.',
        'Paste the address and save.',
      ],
      from: 'https://tally.so/help/webhooks',
    },
  },
  {
    k: 'typeform',
    n: 'Typeform',
    g: 'forms',
    brings: 'Each person who fills in your form, with up to five of their answers.',
    live: {
      steps: [
        'In Typeform, open your form, then Connect, then Webhooks.',
        'Choose Add a webhook, paste the address and save it.',
        'Switch the webhook on: it starts switched off.',
      ],
      from: 'https://help.typeform.com/hc/en-us/articles/360029573471-Webhooks',
    },
  },
  {
    k: 'jotform',
    n: 'Jotform',
    g: 'forms',
    brings: 'Each person who fills in your form, with up to five of their answers.',
    live: {
      steps: [
        'In Jotform, open your form in the builder, then Settings, then Integrations.',
        'Search for Webhooks and choose it.',
        'Paste the address and complete the integration.',
      ],
      from: 'https://www.jotform.com/help/245-how-to-setup-a-webhook-with-jotform',
    },
  },
  {
    k: 'gforms',
    n: 'Google Forms',
    g: 'forms',
    brings: 'Each person who fills in your form, with up to five of their answers.',
    live: {
      steps: [
        'Open your form for editing, then the three dots at the top, then Apps Script.',
        'Delete what is there, paste the script below and save it.',
        'Open Triggers (the clock on the left) and add one: run sendToEmber, from the form, on form submit.',
        'Google asks you to allow it. It is your own script, on your own form.',
      ],
      from: 'https://developers.google.com/apps-script/guides/triggers/installable',
      note: 'Google Forms has no connection of its own, so this short script does the sending.',
    },
  },
  {
    k: 'ghl',
    n: 'GoHighLevel',
    g: 'crm',
    brings: 'New contacts as they arrive, and the contacts you have now.',
    live: {
      steps: [
        'In GoHighLevel, make a workflow and choose what starts it, such as Contact created.',
        'Add the action Webhook, leave the method as POST and paste the address.',
        'Save and publish the workflow.',
      ],
      from: 'https://help.gohighlevel.com/support/solutions/articles/155000003299-workflow-action-webhook',
    },
    key: {
      name: 'Private integration token',
      loc: 'Location ID',
      steps: [
        'In the sub-account, open Settings, then Private Integrations, and create one named Ember.',
        'Give it one permission, View Contacts, and copy the token.',
        'The location ID is in the address bar after /location/.',
      ],
      from: 'https://help.gohighlevel.com/support/solutions/articles/155000003054-private-integrations',
    },
    to: 'sales',
  },
  {
    k: 'manychat',
    n: 'ManyChat',
    g: 'crm',
    brings: 'People from your Instagram automations, by their Instagram name, as leads in Sales.',
    live: {
      steps: [
        'In your ManyChat automation, add an action and choose External Request, then Add your request.',
        'Choose POST and paste the address as the request URL.',
        'In the body, paste the text below, and swap each part in capitals for ManyChat’s own field.',
        'Pick a test contact, open Response and choose Test Request, then save.',
      ],
      from: 'https://help.manychat.com/en/articles/17742126-dev-tools-external-request',
      note: 'ManyChat has External Request on some of its paid plans.',
    },
  },
  {
    k: 'hubspot',
    n: 'HubSpot',
    g: 'crm',
    brings: 'The contacts you have now, as leads in Sales.',
    key: {
      name: 'Service key',
      steps: [
        'In HubSpot, open Development, then Keys, then Service keys, and create one named Ember.',
        'Give it one scope, crm.objects.contacts.read, and copy the key.',
      ],
      from: 'https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/account-service-keys',
    },
    to: 'sales',
  },
  {
    k: 'honeybook',
    n: 'HoneyBook',
    g: 'crm',
    brings: 'Your contacts, as leads in Sales.',
    to: 'sales',
    file: {
      steps: [
        'In HoneyBook, open Clients, then Contacts.',
        'Choose the three dots, then Download spreadsheet.',
        'Choose that file here. If it is not a CSV, save it as one first.',
      ],
      from: 'https://help.honeybook.com/en/articles/2650752-export-your-honeybook-contacts-list',
    },
  },
  {
    k: 'other',
    n: 'Zapier, Make or another app',
    g: 'crm',
    brings: 'Anyone those apps send: a name with an email, a phone number or an Instagram name.',
    live: {
      steps: [
        'In Zapier, use the action Webhooks by Zapier, then POST. In Make, use HTTP, then Make a request.',
        'Paste the address, and send the fields below as JSON or as a form.',
      ],
      from: 'https://help.zapier.com/hc/en-us/articles/8496326446989',
      note: 'Webhooks in Zapier need one of its paid plans. Make has them on its free plan.',
    },
  },
  {
    k: 'mailchimp',
    n: 'Mailchimp',
    g: 'mail',
    brings: 'Your audience with their tags, into Email. Anyone who unsubscribed or bounced is kept as never to email.',
    key: {
      name: 'API key',
      steps: [
        'In Mailchimp, choose your profile icon, then Profile, then Extras, then API keys.',
        'Choose Create A Key, name it Ember, and copy it.',
      ],
      from: 'https://mailchimp.com/en/help/about-api-keys/',
    },
    to: 'mail',
  },
  {
    k: 'mailerlite',
    n: 'MailerLite',
    g: 'mail',
    brings: 'Your subscribers, into Email. Anyone who unsubscribed or bounced is kept as never to email.',
    key: {
      name: 'API token',
      steps: [
        'In MailerLite, open Integrations, find MailerLite API and choose Use.',
        'Choose Generate new token, name it Ember, allow any address, and copy it.',
      ],
      from: 'https://www.mailerlite.com/help/where-to-find-the-mailerlite-api-key-and-documentation',
    },
    to: 'mail',
  },
  {
    k: 'kit',
    n: 'Kit (ConvertKit)',
    g: 'mail',
    brings:
      'Your subscribers with their tags, into Email. Anyone who unsubscribed or bounced is kept as never to email.',
    key: {
      name: 'V4 API key',
      steps: ['In Kit, open Developer Settings.', 'Under V4 Keys, choose Add a new key, name it Ember, and copy it.'],
      from: 'https://help.kit.com/en/articles/9902901-creating-api-keys',
    },
    to: 'mail',
  },
  {
    k: 'activecampaign',
    n: 'ActiveCampaign',
    g: 'mail',
    brings: 'Your contacts with their tags, into Email.',
    to: 'mail',
    file: {
      steps: [
        'In ActiveCampaign, open Contacts, then the three dots, then Export.',
        'Choose email, name, phone and tags, and export.',
        'Open Contacts, then Exports, and download the file. Choose it here.',
      ],
      from: 'https://help.activecampaign.com/hc/en-us/articles/221393808',
    },
  },
  {
    k: 'kajabi',
    n: 'Kajabi',
    g: 'mail',
    brings: 'Your contacts with their tags, into Email.',
    to: 'mail',
    file: {
      steps: [
        'In Kajabi, open Contacts, then All Contacts, and select them all.',
        'Choose More actions, then Export, then Submit.',
        'Kajabi emails you the file. Choose it here.',
      ],
      from: 'https://help.kajabi.com/articles/contacts/manage-your-contacts/how-to-export-your-contacts',
    },
  },
];
export const connTool = k => CONN_TOOLS.find(t => t.k === k) || null;
/** Whether a call was booked in one of these tools and not in Ember. */
export const bookedElsewhere = type => ['calendly', 'calcom'].includes(type);

/** The tools that wait on something of Ember's own, said as that and never as working. */
export const CONN_SOON = [
  ['Facebook and Instagram lead ads', 'Needs Meta’s approval of Ember'],
  ['WhatsApp', 'Needs Meta’s approval of Ember. For now Open WhatsApp on a lead’s page starts the chat'],
  [
    'Google Calendar busy times',
    'Needs Google’s approval of Ember. For now Ember’s own calendar link shows your calls there',
  ],
];

export const CONN_WORDS = Object.freeze({
  lead: 'Bring in what you have in other tools, and have new leads and bookings arrive in Ember by themselves.',
  once: 'Copy it now. Ember keeps only a scrambled copy, so it cannot be shown again. Make a new one if it is lost.',
  key: 'Used once to read your list, then forgotten. Ember never keeps it and never asks for your password.',
  calKey: 'Used once to connect, then forgotten. Ember never keeps it and never asks for your password.',
  health:
    'An answer to a question that reads as about health, weight, injury or anything medical is left out before anything is saved.',
  told: 'Each arrives in Sales as someone new. You are told, and once Ember’s email is on they get the short note your page’s form sends.',
  book: 'Each arrives in Sales as a booked call. Ember sends them nothing: your booking tool already does. Move or cancel the call there, and it follows here.',
});

/** Why the last thing sent could not be used. */
const ERR = {
  no_contact: 'The last one had no email, phone number or Instagram name, so nobody was added.',
  no_name: 'The last one had no name, so nobody was added.',
  bad_name: 'The last one had a link where the name should be, so nobody was added.',
  unread: 'Ember could not read the last one. Check it is sending what the steps say.',
};
/**
 * How a connection stands: told from what has really arrived, so nothing says it works before it has.
 * @param {any} row one of connect_list() @param {(iso: string) => string} when
 * @returns {{ k: 'off' | 'wait' | 'test' | 'on' | 'err', w: string, line: string }}
 */
export function connState(row, when) {
  if (!row) return { k: 'off', w: '', line: '' };
  if (row.err) return { k: 'err', w: 'Needs a look', line: ERR[row.err] || ERR.unread };
  if (row.last_at) {
    const n = Number(row.n) || 0;
    return { k: 'on', w: 'Receiving', line: `${n} brought in, last heard from ${when(row.last_at)}` };
  }
  if (row.tested_at)
    return { k: 'test', w: 'Test received', line: 'The test arrived. Waiting for the first real one.' };
  return { k: 'wait', w: 'Waiting', line: 'Nothing has arrived yet.' };
}
/** Of several connections of one kind, the one to show: anything wrong first, then anything working. */
export const connWorst = rows =>
  (rows || []).find(r => r.err) ||
  (rows || []).find(r => r.last_at) ||
  (rows || []).find(r => r.tested_at) ||
  (rows || [])[0] ||
  null;

/** What a coach reads when a tool would not answer. */
export function connWhy(code, name) {
  return (
    {
      bad_key: `${name} did not accept that key. Copy it again and check nothing is missing.`,
      no_access: `${name} would not allow that. Check the key’s permissions, and that your ${name} plan includes this.`,
      busy: `${name} is asking for a pause. Try again in a few minutes.`,
      no_location: 'Add the location ID: letters and numbers, from the address bar after /location/.',
      refused: `${name} did not accept that. Check the key${name === 'GoHighLevel' ? ' and the location ID' : ''}.`,
      no_answer: `${name} did not answer. Try again in a moment.`,
      slow_down: 'That is a lot of reading for one hour. Try again later.',
      too_many: 'Five addresses of your own is the most. Remove one to make another.',
      not_signed_in: 'Sign in again, then try once more.',
    }[code] || 'That did not go through. Check your connection and try again.'
  );
}

const cell = v => String(v == null ? '' : v);
/** People read from a tool, laid out as the rows a file would have, for the same check screen a file goes to. */
export const salesRows = people => [
  ['First name', 'Last name', 'Name', 'Email', 'Phone', 'Instagram', 'Notes', 'Date', 'Country', 'Timezone', 'Tags'],
  ...people.map(p =>
    [p.first, p.last, p.name, p.email, p.phone, p.ig, p.note, p.at, p.country, p.tz, (p.tags || []).join(', ')].map(
      cell,
    ),
  ),
];
export const mailRows = people => [
  ['Email', 'First name', 'Last name', 'Name', 'Phone', 'Tags', 'Status'],
  ...people.map(p => [p.email, p.first, p.last, p.name, p.phone, (p.tags || []).join(', '), p.status].map(cell)),
];

/** The script for a Google Form: the coach's own, on their own form. */
export const formScript = url => `function sendToEmber(e) {
  var answers = e.response.getItemResponses().map(function (r) {
    return { q: r.getItem().getTitle(), a: String(r.getResponse()) };
  });
  UrlFetchApp.fetch('${url}', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      ember: 'google-form',
      id: e.response.getId(),
      form: e.source.getTitle(),
      email: e.response.getRespondentEmail(),
      answers: answers
    })
  });
}`;
export const CHAT_BODY = JSON.stringify(
  {
    first_name: 'FIRST NAME',
    last_name: 'LAST NAME',
    ig_username: 'INSTAGRAM USERNAME',
    email: 'EMAIL',
    phone: 'PHONE',
  },
  null,
  2,
);
export const ANY_BODY = JSON.stringify(
  {
    first_name: 'Aoife',
    last_name: 'Byrne',
    email: 'aoife@example.com',
    phone: '+353 87 123 4567',
    instagram: 'aoife.trains',
    answers: [{ q: 'What would you like help with?', a: 'Getting stronger' }],
  },
  null,
  2,
);
