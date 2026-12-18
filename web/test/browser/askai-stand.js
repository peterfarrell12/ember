// Stand-ins for the Ask Ember AI browser test (askai.e2e.mjs), loaded before the app: the database's side of a
// coach's memory and of the allowance, a pipeline of invented people, and Ember AI itself, which answers from
// the prompt it is given so the test can read what was sent. Honoured only in the device-only mode.
window.__askPrompts = [];
window.__askStand = {
  rows: [],
  n: 0,
  async rpc(name, args) {
    if (name === 'ai_memory_list') return this.rows.filter(r => r.kind !== 'voice').map(r => ({ ...r }));
    if (name === 'ai_memory_save') {
      const p = args.p,
        same = p.kind === 'fact' && p.head !== 'free' && this.rows.find(r => r.kind === 'fact' && r.head === p.head);
      if (same) return ((same.t = p.t), same.id);
      if (this.rows.filter(r => r.kind === p.kind).length >= (p.kind === 'fact' ? 12 : 20)) throw new Error('full');
      const id = 'm' + ++this.n;
      this.rows.push({ id, kind: p.kind, head: p.head || '', t: p.t, at: '2026-12-15T10:00:00Z' });
      return id;
    }
    if (name === 'ai_memory_delete') return void (this.rows = this.rows.filter(r => r.id !== args.p_id));
    if (name === 'ai_memory_forget') {
      const n = this.rows.length;
      this.rows = [];
      return n;
    }
    throw new Error('unknown ' + name);
  },
};
window.__ailStand = {
  admin: false,
  used: 138,
  async rpc(name) {
    if (name === 'ai_my_allowance')
      return {
        day: '2026-12-15',
        diary: { used: 3, of: 40 },
        desk: { used: this.used, of: 150 },
        off: { coach: false, me: false },
        month: [{ kind: 'read', side: 'coach', calls: 212 }],
      };
    throw new Error('not_admin');
  },
};
window.__salesStand = { leads: 'people' };
{
  const use = window.claude.use;
  window.claude.use = async n => {
    const cap = await use(n);
    if (n !== 'sample' || !cap || cap.__ask) return cap;
    cap.__ask = true;
    const json = cap.json;
    cap.json = async (input, o) => {
      if (typeof input !== 'string') return json(input, o);
      const kind = /^You answer a coach's question about how the app/.test(input)
        ? 'help'
        : /^A coach is asking which of their clients match/.test(input)
          ? 'clients'
          : /^You help a coach think about one of their clients/.test(input)
            ? 'client'
            : /^Someone who sells coaching is asking which of the leads/.test(input)
              ? 'leads'
              : /^You help someone who sells coaching think about one lead/.test(input)
                ? 'lead'
                : /^You help a coach read a client's weekly check-in/.test(input)
                  ? 'checkin'
                  : /^You help a coach write to a client/.test(input)
                    ? 'chat'
                    : /^You help a fitness coach read their business figures/.test(input)
                      ? 'numbers'
                      : /^You are a calm, experienced mentor/.test(input)
                        ? 'month'
                        : /^You help a fitness coach turn a sales call into posts/.test(input)
                          ? 'call'
                          : '';
      if (!kind) return json(input, o);
      window.__askPrompts.push({ kind, input });
      await new Promise(r => setTimeout(r, 120));
      if (/FAILNOW/.test(input)) {
        const e = new Error('x');
        e.code = 'rate_limited';
        throw e;
      }
      // the numbers the app said may be used: the read uses the first, and invents one to be taken out
      const may = ((/Every number you may use: ([^\n]*)/.exec(input) || [])[1] || '').split(',').filter(Boolean);
      if (kind === 'checkin')
        return { summary: 'A steady week.', reply: 'Good week. Keep the evening walks going and log Saturday.' };
      if (kind === 'chat') return { text: 'Thanks for the update. How did the session on Thursday feel?' };
      if (kind === 'numbers')
        return {
          reasons: [
            `The figure of ${may[0] || 'none'} may come from the new link in your bio.`,
            'You likely had 9731 visits from the post.',
          ],
          ask: 'What did you post on the days people enquired?',
        };
      if (kind === 'month')
        return {
          said: `Enquiries held at ${may[0] || 'none'}. You will double your income next month.`,
          items: [
            {
              change: 'Answer new enquiries the same day',
              figure: 'Leads in',
              step: 'Block 15 minutes at 6pm',
              measure: 'Leads in',
            },
            {
              change: 'Book more first calls',
              figure: 'Calls booked',
              step: 'Add the booking link to your bio',
              measure: 'Calls booked',
            },
            {
              change: 'Follow up the quiet ones',
              figure: 'Leads in',
              step: 'Message three people who went quiet',
              measure: 'Replies',
            },
          ],
        };
      if (kind === 'call')
        return {
          ideas: [
            {
              title: 'No time to train',
              platform: 'ig',
              hook: 'Most people think they have no time.',
              caption: 'Three short sessions a week is a real start. Pick the days now.',
              from: 'A worry about time',
            },
            {
              title: 'Aoife and her meals',
              platform: 'ig',
              hook: 'Aoife asked',
              caption: 'Aoife wanted to know about meals.',
              from: '',
            },
          ],
        };
      if (kind === 'help')
        return { answer: 'Go to Forms, choose the form, then set the day and time under Who gets it.', found: true };
      if (kind === 'clients')
        return { field: 'unread', op: 'gt', value: 0, words: 'Clients with messages you have not read' };
      if (kind === 'client')
        return {
          answer: 'Logging held on five of seven days and protein was short at the weekend.',
          reply: 'Good week. One thing for next week: protein on Saturday and Sunday.',
        };
      if (kind === 'leads') return { field: 'quiet', op: 'eq', value: 1, words: 'Leads going quiet' };
      return {
        answer: 'They asked about price and went quiet. A short, direct nudge fits.',
        reply: /CLAIM/.test(input)
          ? 'I guarantee you will lose 10 kg.'
          : 'Still keen to get started? I have a call free on Thursday.',
      };
    };
    return cap;
  };
}
