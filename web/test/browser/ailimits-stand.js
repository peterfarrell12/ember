// A stand-in for the database's side of Ember AI's limits (08vm-ailimits.js), loaded before the app in the
// browser test. Honoured only in the device-only mode. Counts only, as the real functions give.
window.__ailStand = {
  admin: false,
  saved: [],
  limits: {
    ceiling: { coach: 30, me: 15 },
    diary: 40,
    desk: { none: 150, starter: 100, pro: 150, unlimited: 250 },
    seat: 40,
    warn: 0.8,
    off: { coach: false, me: false },
  },
  async rpc(name, args) {
    const L = this.limits;
    if (name === 'ai_my_allowance')
      return {
        day: '2026-12-15',
        diary: { used: 3, of: L.diary },
        desk: { used: 138, of: L.desk.none },
        off: L.off,
        month: [
          { kind: 'read', side: 'coach', calls: 212 },
          { kind: 'draft', side: 'coach', calls: 96 },
          { kind: 'builder', side: 'coach', calls: 41 },
          { kind: 'logging', side: 'me', calls: 18 },
        ],
      };
    if (!this.admin) throw new Error('not_admin');
    if (name === 'ai_admin_today')
      return {
        day: '2026-12-15',
        limits: L,
        spend: { coach: 25.4, me: 3.1 },
        people: { coach: 14, me: 120 },
        month: [
          { task: 'client_brief', kind: 'read', side: 'coach', calls: 900, cost: 8.1 },
          { task: 'parse_photo', kind: 'logging', side: 'me', calls: 610, cost: 6.2 },
          { task: 'msg_ideas', kind: 'draft', side: 'coach', calls: 400, cost: 2.75 },
        ],
        warned: ['coach'],
      };
    if (name === 'ai_admin_set') {
      this.saved.push(args.p);
      this.limits = args.p;
      return null;
    }
    throw new Error('unknown ' + name);
  },
};
