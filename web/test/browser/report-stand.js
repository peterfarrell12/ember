// A stand-in for the database's side of problem reports (08wr-report.js), loaded before the app in the browser
// test. Honoured only in the device-only mode.
window.__rpStand = {
  admin: false,
  fail: '',
  sent: [],
  faults: [],
  set: [],
  marks: [],
  pics: 0,
  mine: [],
  reps: [
    {
      id: 'r1',
      created_at: '2026-12-21T19:42:00Z',
      kind: 'problem',
      body: 'I pressed Send on a check-in reply and nothing happened. I pressed it four times, then closed the page and it had gone twice.',
      role: 'coach',
      screen: 'inbox',
      platform: 'web',
      version: 'abc1234',
      state: 'new',
      reply: '',
      photo: 'x/1.jpg',
      email: 'coach@example.ie',
      who: 'a1b2',
      detail: {
        acts: ['tab', 'ckOpen', 'cgCkReply'],
        w: 1440,
        h: 900,
        dark: false,
        online: true,
        agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0 Safari/537.36',
        errs: [{ n: 'TypeError', m: "Cannot read properties of null (reading '…')", s: 'rvSend app-abc.js:12:345' }],
      },
    },
    {
      id: 'r2',
      created_at: '2026-12-20T09:05:00Z',
      kind: 'idea',
      body: 'Let me copy a workout to next week.',
      role: 'client',
      screen: 'train',
      platform: 'ios',
      version: 'abc1234',
      state: 'fixed',
      reply: '',
      photo: '',
      email: '',
      who: 'c3d4',
      detail: {},
    },
  ],
  errs: [
    {
      key: 'a'.repeat(32),
      name: 'TypeError',
      message: "Cannot read properties of null (reading '…')",
      act: 'cgCkReply',
      n: 7,
      people: 3,
      first: '2026-12-20T09:00:00Z',
      last: '2026-12-21T19:42:00Z',
      version: 'abc1234',
      screens: ['inbox'],
      agents: ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0 Safari/537.36'],
      stack: 'rvSend app-abc.js:12:345',
      state: 'open',
    },
  ],
  async rpc(name, args) {
    if (this.fail) throw new Error(this.fail);
    if (name === 'report_send') return void this.sent.push(args.p);
    if (name === 'report_mine') return this.mine;
    if (name === 'report_seen') return void (this.mine = this.mine.map(r => ({ ...r, reply_new: false })));
    if (!this.admin) throw new Error('not_allowed');
    if (name === 'report_admin_waiting') return { reports: 1, last: '2026-12-21T19:42:00Z', errors: 1 };
    if (name === 'report_admin_list') return this.reps;
    if (name === 'error_admin_list') return this.errs;
    if (name === 'report_admin_set') return void this.set.push(args);
    if (name === 'error_admin_mark') return void this.marks.push(args);
    throw new Error('unknown ' + name);
  },
  async up() {
    this.pics++;
    return 'me/1.jpg';
  },
  async fault(row) {
    this.faults.push(row);
  },
  pic: () =>
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="300"><rect width="390" height="300" fill="#9ab"/></svg>',
    ),
};
