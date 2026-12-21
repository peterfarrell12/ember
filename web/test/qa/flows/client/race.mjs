// The client pass, a race: the coach sets a race day and division for the client, the client counts down to it with
// their own division's weights, runs part of it with a split at every run and station, and the coach reads the splits.
// Then the client picks a race of their own, which wins, and the coach is told. Run with
//   node test/qa/client.mjs --no-build --no-walk --flows race
const ahead = (pg, n) =>
  pg.evaluate(n => {
    const d = new Date(Date.now() + n * 864e5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, n);
const profile = async ctx => ((await ctx.L.docs(ctx.who.client.id, 'profile'))[0] || {}).data || {};
/* the race sheet, filled in and saved */
async function fillRace(ctx, pg, { f, div, d, goal }) {
  await pg.waitForSelector('#raceEd .rx-f');
  await pg.click(`#raceEd [data-act="raceF"][data-k="${f}"]`);
  await pg.click(`#raceEd [data-act="raceDiv"][data-k="${div}"]`);
  await pg.fill('#raceD', d);
  if (goal) await pg.fill('#raceG', goal);
}
const fitness = async (ctx, pg) => {
  await ctx.act(pg, 'tab', { tab: 'train' });
  await ctx.settle(pg, 600);
};
/* the client's app sends its copy at most once a minute; a reload sends at once */
async function sent(ctx, what, test) {
  await ctx.L.saved(ctx.b);
  await ctx.home(ctx.b);
  await ctx.until(what, async () => !!test(await ctx.shared()), 80000);
}

export default [
  {
    id: 'race-set',
    name: 'a coach sets a race: the client counts down to it, with nothing to accept and nothing in their own record',
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      const d = await ahead(a, 60);
      await ctx.openClient(a, 'train');
      await a.click('#raceDesk [data-act="raceEd"]');
      await fillRace(ctx, a, { f: 't800', div: 'w', d, goal: '1:30:00' });
      await ctx.snap(a, 'race.set', { name: "Coach: a client's race" });
      await a.click('#raceGo');
      await until('the race on the server', async () => ((await ctx.assign()).race || {}).d === d);
      await a.waitForSelector('#raceDesk .rx-top');
      await ctx.home(b);
      await fitness(ctx, b);
      await b.waitForSelector('#raceCard', { timeout: 20000 });
      const t = await ctx.text(b, '#raceCard');
      assert.match(t, /8[\s|]+weeks to go/);
      assert.match(t, /Women/);
      assert.match(t, /1:30:00/);
      await ctx.snap(b, 'race.card', { all: true, name: 'Client: counting down to the race their coach set' });
      await ctx.L.saved(b);
      assert.ok(!(await profile(ctx)).race, 'a race from a coach is not written in as the client’s own');
      await settle(b, 300);
    },
  },
  {
    id: 'race-splits',
    name: 'the client runs half of it: a split at every run and station reaches the coach, with the division’s weights',
    run: async ctx => {
      const { a, b, assert, settle } = ctx;
      await b.click('#raceCard [data-act="raceSim"]');
      await b.click('[data-act="raceGo"][data-k="first"]');
      await b.waitForSelector('.rx-clock');
      const kg = await b.$$eval('.rx-kg input', els => els.map(e => /** @type {HTMLInputElement} */ (e).value));
      assert.equal(kg.length, 3, 'three of the four stations are weighed');
      assert.ok(
        kg.every(x => +x > 0),
        'each at a weight: ' + kg.join(', '),
      );
      await b.click('#wkBody [data-act="wkClockGo"]');
      for (let i = 0; i < 8; i++) {
        await b.waitForSelector('#rcTap:not([disabled])', { timeout: 10000 });
        await b.waitForTimeout(2200);
        await b.click('#rcTap');
      }
      await b.waitForFunction(() => /Finished in/.test(document.querySelector('.rx-clock').textContent));
      await ctx.snap(b, 'race.done', { name: 'Client: half a race, every split' });
      await b.click('[data-act="wkFinish"]');
      await b.waitForSelector('.rx-fin', { timeout: 10000 });
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await ctx.celebrations(b);
      const spl = s => ((((s.view || {}).train || {}).sess || []).find(x => (x.spl || []).length) || {}).spl;
      await sent(ctx, 'the splits in the copy the coach is sent', s => (spl(s) || []).length);
      const got = spl(await ctx.shared())[0];
      assert.equal(got.s.length, 8, 'eight splits');
      assert.ok(
        got.s.every(x => x > 0),
        'each with a time: ' + got.s,
      );
      await ctx.openClient(a, 'train');
      await a.click('#ccBody [data-act="trSess"] >> nth=0');
      await a.waitForSelector('.rx-spl', { timeout: 10000 });
      assert.equal(await a.locator('.rx-spl .rx-tr').count(), 8, 'the coach reads all eight');
      await ctx.snap(a, 'race.coach-splits', { all: true, name: "Coach: the client's splits" });
      await ctx.closeSheets(a);
      await settle(a, 300);
    },
  },
  {
    id: 'race-own',
    name: 'the client picks a race of their own: it wins, the coach is told, and removing the coach’s leaves it',
    run: async ctx => {
      const { a, b, assert, until } = ctx;
      const d = await ahead(b, 90);
      await fitness(ctx, b);
      await b.click('#raceCard [data-act="raceEd"]');
      await fillRace(ctx, b, { f: 't500', div: 'w', d });
      await b.click('#raceGo');
      await b.waitForSelector('#raceCard .rx-co', { timeout: 10000 });
      assert.match(await ctx.text(b, '#raceCard'), /set a different race/);
      await ctx.snap(b, 'race.own', { name: 'Client: a race of their own beside the one from their coach' });
      await sent(ctx, 'their own race in the copy', s => (((s.view || {}).profile || {}).race || {}).d === d);
      await ctx.openClient(a, 'train');
      assert.match(await ctx.text(a, '#raceDesk'), /This is the race \S+ chose/);
      await ctx.snap(a, 'race.coach-own', { name: 'Coach: the race the client chose instead' });
      await a.click('#raceDesk [data-act="raceEd"]');
      await a.click('.sheet [data-act="raceDel"]');
      await until('the coach’s race gone from the server', async () => !((await ctx.assign()).race || {}).d);
      await ctx.home(b);
      await fitness(ctx, b);
      assert.equal((await profile(ctx)).race.d, d, 'their own race stands');
      assert.equal(await b.locator('#raceCard .rx-co').count(), 0, 'and nothing is said of the other');
      await b.click('#raceCard [data-act="raceEd"]');
      await b.click('.sheet [data-act="raceDel"]');
      await b.waitForSelector('#raceCard', { state: 'detached', timeout: 10000 });
      await ctx.act(b, 'tab', { tab: 'today' });
    },
  },
];
