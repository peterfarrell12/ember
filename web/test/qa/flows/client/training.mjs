// The client pass, training: a programme with a first day, things on the client's days, weigh-ins and photos on
// a schedule, and a rehab plan. The coach does each in the coach view (phone layout); the client's app is checked
// and photographed; the client answers; the coach's side is checked again. Run with
//   node test/qa/client.mjs --no-build --no-walk --flows training
const TODAY = pg =>
  pg.evaluate(() => {
    const d = new Date();
    return (
      d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    );
  });
const addDays = (k, n) => {
  const d = new Date(k + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const main = pg => pg.evaluate(() => document.querySelector('#main').innerText.replace(/\s*\n+\s*/g, ' | '));
const top = pg =>
  pg.evaluate(() => {
    // the calendar is a page of its own now (#calBody in #main), not a sheet
    const s =
      [...document.querySelectorAll('.sheet')].pop() ||
      (document.querySelector('#calBody') && document.querySelector('#main'));
    return s ? s.innerText.replace(/\s*\n+\s*/g, ' | ') : '';
  });
/* the coach's Set up menu on the client's page, then one of its choices */
async function setUp(ctx, act) {
  const { a } = ctx;
  await a.click('[data-act="chSetUp"]');
  await a.waitForSelector(`.menu [data-act="${act}"]`, { timeout: 8000 });
  await a.click(`.menu [data-act="${act}"]`);
  await ctx.settle(a, 400);
}
/* the client's To do today, unfolded */
async function todo(ctx) {
  const { b } = ctx;
  await b.waitForSelector('#todo', { timeout: 15000 });
  if (await b.locator('#todo.min').count()) {
    await b.click('#todoFold');
    await ctx.settle(b, 300);
  }
  for (const sel of ['#todoSelf:not([open]) > summary', '#todo details.todo-done:not([open]) > summary'])
    if (await b.locator(sel).count()) {
      await b.click(sel);
      await ctx.settle(b, 200);
    }
  return ctx.text(b, '#todo');
}
/* one thing put on a day from the client's Calendar section: `fill` sets the editor's fields */
async function calAdd(ctx, kind, fill, { rep, n } = {}) {
  const { a } = ctx;
  await ctx.act(a, 'calAdd', {});
  await a.waitForSelector(`[data-act="calKind"][data-k="${kind}"]`, { timeout: 10000 });
  await a.click(`[data-act="calKind"][data-k="${kind}"]`);
  await a.waitForSelector('#caGo', { timeout: 10000 });
  if (fill) await fill(a);
  if (rep) {
    await a.click(`[data-act="calOne"][data-g="rep"][data-v="${rep}"]`);
    await a.fill('#caN', String(n || 3));
  }
  await a.click('#caGo');
  await a.waitForFunction(() => !document.querySelector('#caGo'), null, { timeout: 15000 });
  await ctx.settle(a, 300);
}

/* the client's app sends its copy at most once a minute; a reload sends at once. Waits until the copy holds `test` */
async function sent(ctx, what, test) {
  await ctx.L.saved(ctx.b);
  await ctx.home(ctx.b);
  await ctx.until(what, async () => !!(await test(await ctx.shared())), 80000);
}
const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* answer every question of a form in the open sheet */
async function fillForm(pg) {
  await pg.evaluate(() => {
    const s = [...document.querySelectorAll('.sheet')].pop();
    for (const o of s.querySelectorAll('.opts[data-many]')) {
      const b = o.querySelector('button');
      if (b && !o.querySelector('[aria-pressed="true"]')) b.click();
    }
  });
  const boxes = pg.locator('.sheet >> nth=-1').locator('textarea:visible, input.inp:visible');
  for (let i = 0; i < (await boxes.count()); i++) {
    const el = boxes.nth(i),
      type = await el.getAttribute('type'),
      mode = await el.getAttribute('inputmode');
    await el.fill(type === 'date' ? '2026-01-01' : mode ? '5' : 'Fine, thanks');
  }
}

/* something the app got wrong that does not stop the flow: gathered, and the last step fails on them */
const bug = (ctx, msg) => {
  (ctx.bugs = ctx.bugs || []).push(msg);
  console.log('      BUG', msg);
};

export default [
  {
    id: 'prog-later',
    name: 'a programme assigned from a later first day waits: nothing reaches the client before it',
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      const tk = await TODAY(a);
      await ctx.openClient(a);
      await setUp(ctx, 'pgmOpen');
      await a.waitForSelector('#pgmBody');
      await ctx.snap(a, 'tr.pgm-sheet', { name: 'Coach: the programme sheet' });
      // a first day three days on, then a quick build
      await a.click('[data-seg="pgmStart"] [data-val="pick"]');
      const later = addDays(tk, 3);
      await a.fill('#pgmDate', later);
      await a.dispatchEvent('#pgmDate', 'change');
      await a.click('[data-act="pgmQuick"]');
      await a.waitForSelector('#pbGo');
      await ctx.snap(a, 'tr.quick-build', { name: 'Coach: quick build' });
      await a.click('#pbGo');
      await a.waitForSelector('#pbGive', { timeout: 15000 });
      await ctx.snap(a, 'tr.quick-look', { name: 'Coach: quick build, look it over' });
      await a.click('#pbGive');
      await until('the programme on the server with its first day', async () => {
        const p = (await ctx.assign()).prog;
        return !!(p && p.p && p.on === later);
      });
      await settle(a, 600);
      ctx.laterSays = await ctx.text(a, '#ccBody');
      await ctx.snap(a, 'tr.coach-later', { name: "Coach: the client's page after assigning from a later day" });
      if (/They have no programme|Programme \| None/.test(ctx.laterSays))
        bug(
          ctx,
          "after assigning a programme from a later day, the coach's Overview still says the client has no programme (Needs you, and Programme: None), with no word of the one waiting",
        );
      // the client: no offer on Today, nothing on Train
      await ctx.home(b);
      await settle(b, 1500);
      assert.equal(
        await b.locator('[data-act="cgOfferYes"][data-k="prog"]').count(),
        0,
        'the offer shows before its day',
      );
      const t = await main(b);
      assert.doesNotMatch(t, /A programme for you/);
      await ctx.snap(b, 'tr.today-before', { name: 'Client: Today, before the first day of a programme' });
      await ctx.act(b, 'tab', { tab: 'train' });
      await settle(b, 600);
      ctx.trainEmpty = await main(b);
      await ctx.snap(b, 'tr.train-empty', { all: true, name: 'Client: Train with no programme yet' });
      const prof = (await ctx.L.docs(ctx.who.client.id, 'profile'))[0];
      assert.ok(!prof || !prof.data.prog || !prof.data.prog.id, 'the client is on a programme they never accepted');
      await ctx.act(b, 'tab', { tab: 'today' });
    },
  },
  {
    id: 'prog-today',
    name: 'a programme from today: offered on Today, accepted, on Train, a session trained, the coach sees it done',
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      await ctx.openClient(a);
      await setUp(ctx, 'pgmOpen');
      await a.waitForSelector('#pgmList [data-act="pgmPeek"]');
      // one of Ember's starters, opened to its days, assigned from today
      await a.click('#pgmList [data-act="pgmPeek"] >> nth=0');
      await a.waitForSelector('#pgmPv [data-act="pgmGive"]');
      ctx.progName = (await a.innerText('#pgmList [data-act="pgmPeek"][aria-expanded="true"] .n')).trim();
      await ctx.snap(a, 'tr.pgm-preview', { name: 'Coach: a starter programme previewed' });
      await a.click('#pgmPv [data-act="pgmGive"]');
      await until('the programme on the server, from today', async () => {
        const p = (await ctx.assign()).prog;
        return !!(p && p.p && p.p.n === ctx.progName && !p.on);
      });
      await ctx.home(b);
      await b.waitForSelector('[data-act="cgOfferYes"][data-k="prog"]', { timeout: 20000 });
      const offer = await main(b);
      assert.match(offer, new RegExp('A programme for you: ' + rx(ctx.progName)));
      await b.locator('[data-act="cgOfferYes"][data-k="prog"]').scrollIntoViewIfNeeded();
      await ctx.snap(b, 'tr.offer', { all: true, name: 'Client: a programme offered on Today' });
      await b.click('[data-act="cgOfferYes"][data-k="prog"]');
      // a programme that starts asks which days it is trained on, unless the days picked already fit
      if (await b.waitForSelector('#fdBody', { timeout: 4000 }).catch(() => null)) {
        await ctx.snap(b, 'tr.days', { name: 'Client: which days the programme is trained on' });
        // "Not now" leaves every day open, so the session can be started whatever weekday this runs on
        await b.click('button[data-act="close"]:has-text("Not now")');
        await b.waitForSelector('#fdBody', { state: 'detached' });
      }
      await settle(b, 600);
      await ctx.celebrations(b);
      await ctx.act(b, 'tab', { tab: 'train' });
      await b.waitForSelector('[data-act="trainStart"]', { timeout: 15000 });
      const tr = await main(b);
      assert.match(tr, new RegExp(ctx.progName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await ctx.snap(b, 'tr.train', { all: true, name: "Client: Train with the coach's programme" });
      // the session: two sets of the first exercise, a note for the coach
      await b.click('[data-act="trainStart"]');
      await b.waitForSelector('#wkBody [data-act="wkTick"]', { timeout: 15000 });
      const w = b.locator('#wkBody input[data-i="0"][data-j="0"][data-f="w"]');
      if (await w.count()) await w.fill('40');
      await b.fill('#wkBody input[data-i="0"][data-j="0"][data-f="r"]', '8');
      await b.click('#wkBody [data-act="wkTick"][data-i="0"][data-j="0"]');
      await settle(b, 300);
      await b.fill('#wkBody input[data-i="0"][data-j="1"][data-f="r"]', '8');
      await b.click('#wkBody [data-act="wkTick"][data-i="0"][data-j="1"]');
      await settle(b, 300);
      await ctx.snap(b, 'tr.session', { all: true, name: 'Client: a session under way, resting' });
      if (await b.locator('.wk-cn').count()) {
        await b.click('.wk-cn summary');
        await b.fill('#wkCn', 'Felt strong today');
      }
      await b.click('[data-act="wkFinish"]');
      // sets still to tick: Ember asks first
      if (await b.locator('#wkSure').count()) await b.click('[data-act="wkFinishGo"]');
      await settle(b, 800);
      await ctx.snap(b, 'tr.finished', { name: 'Client: the session finished' });
      // the finish: a high five, how it felt in five words with nothing picked, and Share
      assert.equal(await b.locator('.cele .em.high5').count(), 1, 'the high five on the finish');
      assert.equal(await b.locator('.cele .fin-chips .chip[aria-pressed="true"]').count(), 0, 'nothing picked first');
      await b.click('.cele .fin-chips .chip:has-text("Hard")');
      await settle(b, 300);
      assert.equal(await b.locator('.cele [data-act="finShare"]').count(), 1, 'Share on the finish');
      await ctx.snap(b, 'tr.finished-felt', { all: true, name: 'Client: the finish, how it felt chosen' });
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await ctx.celebrations(b);
      await ctx.L.saved(b);
      await sent(
        ctx,
        'the session in the copy the coach is sent',
        s => (((s.view || {}).train || {}).sess || []).length > 0,
      );
      await ctx.act(b, 'tab', { tab: 'train' });
      await settle(b, 600);
      await ctx.snap(b, 'tr.train-after', { name: 'Client: Train after the session' });
      await ctx.act(b, 'tab', { tab: 'today' });
      // the coach: planned against done
      await ctx.openClient(a, 'train');
      await settle(a, 800);
      const sec = await ctx.text(a, '#ccBody');
      ctx.coachTrain = sec;
      assert.match(
        sec,
        new RegExp(ctx.progName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
        "the coach's Training section names the programme",
      );
      await ctx.snap(a, 'tr.coach-train', { all: true, name: "Coach: the client's Training section after a session" });
      await a.click('#ccBody [data-act="trSess"] >> nth=0');
      await settle(a, 600);
      ctx.coachSess = (await top(a)) + ' || ' + (await ctx.text(a, '#ccBody'));
      assert.match(ctx.coachSess, /Felt strong today/, "the client's note for the coach shows with the session");
      await ctx.snap(a, 'tr.coach-session', { name: "Coach: one session of the client's, planned against done" });
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'like',
    name: 'the coach likes the session: it reaches the client once on Today and as "Liked by" on the session',
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      await ctx.openClient(a, 'train');
      await settle(a, 600);
      await a.click('#ccBody [data-act="trSess"] >> nth=0');
      await a.waitForSelector('.sheet .lk-btn', { timeout: 10000 });
      await a.click('.sheet .lk-btn');
      await until('the Like on the server', async () => {
        const l = (await ctx.assign()).like;
        return !!(l && Array.isArray(l.ids) && l.ids.length);
      });
      assert.equal(await a.locator('.sheet .lk-btn').getAttribute('aria-pressed'), 'true');
      ctx.likeToast = await a.evaluate(() =>
        [...document.querySelectorAll('.toast')].map(t => t.innerText).join(' | '),
      );
      await ctx.snap(a, 'tr.coach-like', { name: "Coach: a client's session, liked" });
      await ctx.closeSheets(a);
      // the client: one row in the coach's box, which opens the session
      await ctx.home(b);
      await b.waitForSelector('[data-act="likeSeen"]', { timeout: 30000 });
      ctx.likeRow = await ctx.text(b, (await b.locator('#coachToday').count()) ? '#coachToday' : '#coBox');
      assert.match(ctx.likeRow, /liked your (session|record)/);
      await b.locator('[data-act="likeSeen"]').scrollIntoViewIfNeeded();
      await ctx.snap(b, 'tr.like-today', { all: true, name: 'Client: the coach liked a session, on Today' });
      await b.click('[data-act="likeSeen"]');
      await settle(b, 600);
      const s = await top(b);
      ctx.likeSess = s;
      assert.match(s, /Liked by/, 'the session says who liked it');
      assert.match(s, /Felt hard/, 'how it felt, in words');
      await ctx.snap(b, 'tr.like-session', { name: 'Client: a session the coach liked' });
      await ctx.closeSheets(b);
      // said once: put away, it does not come back
      await ctx.home(b);
      assert.equal(await b.locator('[data-act="likeSeen"]').count(), 0, 'the Like is said once');
    },
  },
  {
    id: 'show',
    name: 'the coach turns reps in reserve on for this client and sends the programme again: the client takes the changes, keeps their place, logs RIR, and the coach reads it',
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      const before = ((await ctx.L.docs(ctx.who.client.id, 'profile'))[0] || {}).data || {};
      const was = before.prog || {};
      assert.ok(was.id === 'coach', 'the client is on the programme from prog-today');
      await ctx.openClient(a, 'train');
      await a.waitForSelector('#trsShow', { timeout: 15000 });
      await ctx.snap(a, 'tr.show-coach', { name: 'Coach: tempo and reps in reserve for this client' });
      const rirOn = (await a.getAttribute('#trsShow [data-f="rir"]', 'aria-pressed')) === 'true';
      if (!rirOn) await a.click('#trsShow [data-act="trShow"][data-f="rir"]');
      await settle(a, 400);
      assert.match(await ctx.text(a, '#trsShow'), /for \S+ only|As the programme has it/);
      // the toast offers to send it now
      await a.waitForSelector('[data-act="trShowSend"]', { timeout: 8000 });
      await a.click('[data-act="trShowSend"]');
      await until('the programme sent again, with reps in reserve on', async () => {
        const p = (await ctx.assign()).prog;
        return !!(p && p.p && p.p.show && p.p.show.rir === true);
      });
      // the client: changes to the programme they are on, not a new programme
      await ctx.home(b);
      await b.waitForSelector('[data-act="cgOfferYes"][data-k="prog"]', { timeout: 20000 });
      const offer = await main(b);
      assert.match(offer, /Changes to your programme/, 'said as changes to the programme they are on');
      await b.locator('[data-act="cgOfferYes"][data-k="prog"]').scrollIntoViewIfNeeded();
      await ctx.snap(b, 'tr.show-offer', { all: true, name: 'Client: changes to the programme they are on' });
      await b.click('[data-act="cgOfferYes"][data-k="prog"]');
      await settle(b, 800);
      assert.equal(await b.locator('#fdBody').count(), 0, 'training days are not asked again');
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await ctx.L.saved(b);
      const after = ((await ctx.L.docs(ctx.who.client.id, 'profile'))[0] || {}).data || {};
      assert.equal(after.prog && after.prog.at, was.at, 'their place in the programme is kept');
      assert.equal(after.prog && after.prog.started, was.started, 'and the day it started');
      // the session: a reps in reserve column, filled in
      // today's session is already done (prog-today), so the next one is started as a second session would be
      await ctx.act(b, 'tab', { tab: 'train' });
      await settle(b, 600);
      await ctx.act(b, 'trainStart');
      await b.waitForSelector('#wkBody [data-act="wkTick"]', { timeout: 15000 });
      const rir = b.locator('#wkBody input[data-i="0"][data-j="0"][data-f="rir"]');
      assert.equal(await rir.count(), 1, 'a reps in reserve column on the first lift');
      const w = b.locator('#wkBody input[data-i="0"][data-j="0"][data-f="w"]');
      if (await w.count()) await w.fill('42');
      await b.fill('#wkBody input[data-i="0"][data-j="0"][data-f="r"]', '8');
      await rir.fill('2');
      await b.click('#wkBody [data-act="wkTick"][data-i="0"][data-j="0"]');
      await settle(b, 300);
      await ctx.snap(b, 'tr.show-session', { all: true, name: 'Client: a session with reps in reserve' });
      await b.click('[data-act="wkFinish"]');
      // sets still to tick: Ember asks first
      if (await b.locator('#wkSure').count()) await b.click('[data-act="wkFinishGo"]');
      await settle(b, 800);
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await ctx.celebrations(b);
      await sent(ctx, 'reps in reserve in the sets the coach is sent', s =>
        (((s.view || {}).train || {}).sx || []).some(x =>
          (x.items || []).some(it => (it.sets || []).some(z => z[2] === 2)),
        ),
      );
      await ctx.openClient(a, 'train');
      await settle(a, 800);
      await a.click('#ccBody [data-act="trSess"] >> nth=0');
      await settle(a, 600);
      const t = (await top(a)) + ' || ' + (await ctx.text(a, '#ccBody'));
      assert.match(t, /RIR 2/, "the coach reads the client's reps in reserve");
      await ctx.snap(a, 'tr.show-coach-sess', { name: "Coach: a session with the client's reps in reserve" });
      await ctx.closeSheets(a);
      await ctx.act(b, 'tab', { tab: 'today' });
    },
  },
  {
    id: 'days',
    name: "things on the client's days: on To do today and the calendar, ticked, ticked by a weigh-in, and one they cannot do",
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      const tk = await TODAY(a);
      await ctx.openClient(a, 'cal');
      await a.waitForSelector('#cvCal', { timeout: 15000 });
      await ctx.snap(a, 'tr.coach-cal-empty', { name: "Coach: the client's calendar before anything is set" });
      await ctx.act(a, 'calAdd', {});
      await a.waitForSelector('[data-act="calKind"]');
      await ctx.snap(a, 'tr.cal-kinds', { name: 'Coach: what can go on a day' });
      await ctx.closeSheets(a);
      await calAdd(ctx, 'workout', async pg => {
        await pg.selectOption('#caW', 'w');
        await pg.fill('#caEx', 'Goblet squat 3 x 10\nPress-up 3 x 12\nPlank 3 x 30s');
        await pg.fill('#caT', 'Hotel room circuit');
        await pg.fill('#caNote', 'No kit needed. Keep the rests short.');
      });
      await calAdd(ctx, 'cardio', async pg => {
        await pg.click('[data-g="ty"][data-v="run"]');
        await pg.fill('#caMin', '25');
        await pg.fill('#caTg', 'Easy pace');
      });
      await calAdd(ctx, 'stat');
      await calAdd(ctx, 'stat', async pg => {
        await pg.click('[data-g="st"][data-v="w"]');
        await pg.click('[data-g="st"][data-v="Waist"]');
      });
      await calAdd(ctx, 'photo');
      await calAdd(ctx, 'form');
      await calAdd(ctx, 'cardio', async pg => pg.fill('#caT', 'Evening walk'), { rep: 'day', n: 3 });
      await until('nine items on the server', async () => (((await ctx.assign()).cal || {}).list || []).length === 9);
      const list = (await ctx.assign()).cal.list;
      ctx.cal = Object.fromEntries(
        list
          .filter(x => x.d === tk)
          .map(x => [x.k === 'cardio' ? (x.g ? 'walk' : 'run') : x.k === 'stat' && !x.w ? 'meas' : x.k, x]),
      );
      assert.deepEqual(Object.keys(ctx.cal).sort(), ['form', 'meas', 'photo', 'run', 'stat', 'walk', 'workout']);
      assert.deepEqual(
        list
          .filter(x => x.g)
          .map(x => x.d)
          .sort(),
        [tk, addDays(tk, 1), addDays(tk, 2)],
      );
      await settle(a, 500);
      await ctx.snap(a, 'tr.coach-cal-set', { all: true, name: "Coach: the client's calendar with today's items" });

      // the client: To do today and the calendar
      await ctx.home(b);
      await b.waitForSelector(`#todo [data-act="calGo"][data-id="${ctx.cal.workout.id}"], #todo.min`, {
        timeout: 20000,
        state: 'attached',
      });
      const td = await todo(ctx);
      ctx.todoDays = td;
      for (const t of ['Hotel room circuit', 'Evening walk']) assert.match(td, new RegExp(t), t + ' is on To do today');
      for (const k of ['workout', 'run', 'stat', 'meas', 'photo', 'form', 'walk'])
        assert.equal(
          await b.locator(`#todo [data-act="calGo"][data-id="${ctx.cal[k].id}"]`).count(),
          1,
          k + ' has a row in To do today',
        );
      await b.locator('#todo').scrollIntoViewIfNeeded();
      await ctx.snap(b, 'tr.todo-days', { all: true, name: 'Client: To do today with what the coach put on the day' });
      await b.click('.tabs [data-tab="today"]');
      await b.click('#fvHead [data-act="cal"]');
      await settle(b, 800);
      ctx.calText = await top(b);
      assert.match(ctx.calText, /Hotel room circuit/, 'the workout is on the calendar day');
      assert.match(ctx.calText, /Evening walk/);
      await ctx.snap(b, 'tr.cal', { all: true, name: 'Client: the calendar, today in full' });
      // tomorrow carries the repeating walk
      if (await b.locator(`.cs-d[data-d="${addDays(tk, 1)}"]`).count()) {
        await b.click(`.cs-d[data-d="${addDays(tk, 1)}"]`);
        await settle(b, 500);
        ctx.calTomorrow = await top(b);
        await ctx.snap(b, 'tr.cal-tomorrow', { name: 'Client: the calendar, tomorrow' });
      }
      await ctx.closeSheets(b);
      await ctx.act(b, 'tab', { tab: 'today' });

      // the workout, opened: the coach's note is there. (It may be ticked already: any session trained that day
      // ticks a workout, and the flow before trained one.)
      ctx.workoutAuto = await b.getAttribute(
        `#todo [data-act="calGo"][data-id="${ctx.cal.workout.id}"]`,
        'aria-pressed',
      );
      if (ctx.workoutAuto === 'true')
        bug(
          ctx,
          'a workout the coach put on today ("Hotel room circuit") arrived already ticked, and shows the coach Done, because a different session (Full body A) was trained earlier in the day',
        );
      ctx.statAuto = await b.getAttribute(`#todo [data-act="calGo"][data-id="${ctx.cal.stat.id}"]`, 'aria-pressed');
      await b.click(`#todo [data-act="calGo"][data-id="${ctx.cal.workout.id}"]`);
      await b.waitForSelector('[data-act="calTickMe"]');
      ctx.itemSheet = await top(b);
      assert.match(ctx.itemSheet, /No kit needed/, "the coach's note shows");
      await ctx.snap(b, 'tr.item', { all: true, name: 'Client: one thing from the coach, opened' });
      await ctx.closeSheets(b);
      // the photos: ticked by hand
      await b.click(`#todo [data-act="calGo"][data-id="${ctx.cal.photo.id}"]`);
      await b.waitForSelector('[data-act="calTickMe"]');
      await ctx.snap(b, 'tr.item-photo', { name: 'Client: progress photos from the coach, opened' });
      await b.click('[data-act="calTickMe"]');
      await settle(b, 500);
      await todo(ctx);
      assert.equal(
        await b.getAttribute(`#todo [data-act="calGo"][data-id="${ctx.cal.photo.id}"]`, 'aria-pressed'),
        'true',
        'ticked by hand',
      );
      // the weigh-in: logged, and the item ticks itself
      // (on the day someone joins, the weight they typed at sign-up has already ticked it)
      if (ctx.statAuto !== 'true') {
        await b.click(`#todo [data-act="calGo"][data-id="${ctx.cal.stat.id}"]`);
        await b.waitForSelector('[data-act="calStat"]');
        await b.click('[data-act="calStat"]');
      } else await ctx.act(b, 'addWeight');
      await b.waitForSelector('#wtKg');
      await b.fill('#wtKg', '63.5');
      await b.click('[data-act="saveWeight"]');
      await settle(b, 800);
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await todo(ctx);
      // a measurement: taken from the item, and it ticks itself
      // (a check-in earlier in the run may have given a waist figure today, which rightly ticks it already)
      const measPre = await b.getAttribute(`#todo [data-act="calGo"][data-id="${ctx.cal.meas.id}"]`, 'aria-pressed');
      if (measPre !== 'true') {
        await b.click(`#todo [data-act="calGo"][data-id="${ctx.cal.meas.id}"]`);
        await b.waitForSelector('[data-act="calStat"]');
        await b.click('[data-act="calStat"]');
        await b.waitForSelector('#msWaist');
        await ctx.snap(b, 'tr.meas', { name: 'Client: measurements the coach asked for' });
        await b.fill('#msWaist', '78');
        await b.click('[data-act="measSave"]');
        await settle(b, 800);
        await ctx.celebrations(b);
        await ctx.closeSheets(b);
      }
      // how many times Today must be drawn again before the row is ticked: 0 is right
      const measTick = () => b.getAttribute(`#todo [data-act="calGo"][data-id="${ctx.cal.meas.id}"]`, 'aria-pressed');
      let draws = 0;
      for (; draws < 3 && (await todo(ctx), await measTick()) !== 'true'; draws++) {
        await ctx.act(b, 'tab', { tab: 'today' });
        await settle(b, 400);
      }
      assert.equal(await measTick(), 'true', 'the measurement item ticked itself');
      if (draws)
        bug(
          ctx,
          `a measurement saved from the coach's item leaves its row unticked on Today until the screen is drawn again ${draws} time(s)`,
        );
      assert.equal(
        await b.getAttribute(`#todo [data-act="calGo"][data-id="${ctx.cal.stat.id}"]`, 'aria-pressed'),
        'true',
        'the weigh-in item ticked itself',
      );
      // the run: cannot do it, with a reason
      await b.click(`#todo [data-act="calGo"][data-id="${ctx.cal.run.id}"]`);
      await b.waitForSelector('[data-act="calNo"]');
      await b.click('[data-act="calNo"]');
      await b.waitForSelector('#caWhy');
      await ctx.snap(b, 'tr.cant', { name: 'Client: cannot do it' });
      await b.fill('#caWhy', 'Away with work');
      await b.click('[data-act="calNoGo"]');
      await settle(b, 500);
      // the walk: logged as exercise; the budget must not move
      const left = async () => (await main(b)).match(/([\d,]+) \| kcal \| [\d,]+ eaten/);
      await ctx.act(b, 'tab', { tab: 'today' });
      const before = await left();
      await todo(ctx);
      await b.click(`#todo [data-act="calGo"][data-id="${ctx.cal.walk.id}"]`);
      await b.waitForSelector('[data-act="calLogX"]');
      await b.click('[data-act="calLogX"]');
      await b.waitForSelector('#exK');
      ctx.exSheet = await top(b);
      await ctx.snap(b, 'tr.log-cardio', { name: 'Client: logging the cardio the coach set' });
      // the coach asked for a 30 minute walk: the sheet should open on it
      const opens = await b.evaluate(() => {
        const g = id => (document.querySelector(id) || {}).value;
        return [g('#exAct') || g('#exName'), g('#exMin')].join(', ');
      });
      ctx.exOpens = opens;
      if (!/walk/i.test(opens) || !/30/.test(opens))
        bug(
          ctx,
          `"Log it" on the coach's 30 minute walk opens Add exercise on "${opens}", not on a walk of 30 minutes`,
        );
      if (await b.locator('#exAct').count()) {
        await b.selectOption('#exAct', 'Walking');
        await b.fill('#exMin', '30');
        await b.dispatchEvent('#exMin', 'input');
      } else await b.fill('#exK', '150');
      await b.click('[data-act="saveExercise"]');
      await settle(b, 800);
      await ctx.celebrations(b);
      await ctx.act(b, 'tab', { tab: 'today' }); // saving exercise can leave the person on Nutrition; the figure is Overview's
      const after = await left();
      assert.deepEqual(after && after[1], before && before[1], 'exercise logged must not change the calories left');
      const walkTick = () => b.getAttribute(`#todo [data-act="calGo"][data-id="${ctx.cal.walk.id}"]`, 'aria-pressed');
      let wdraws = 0;
      for (; wdraws < 3 && (await todo(ctx), await walkTick()) !== 'true'; wdraws++) {
        await ctx.act(b, 'tab', { tab: 'today' });
        await settle(b, 400);
      }
      ctx.walkTicked = await walkTick();
      if (wdraws && ctx.walkTicked === 'true')
        bug(
          ctx,
          `a walk logged for the coach's item leaves its row unticked on Today until the screen is drawn again ${wdraws} time(s)`,
        );
      // the form: filled in and sent
      await b.click(`#todo [data-act="calGo"][data-id="${ctx.cal.form.id}"]`);
      await b.waitForSelector('[data-act="calForm"]');
      await b.click('[data-act="calForm"]');
      await b.waitForSelector('#caFGo');
      await ctx.snap(b, 'tr.form', { all: true, name: 'Client: a form from the coach on a day' });
      await fillForm(b);
      await b.click('#caFGo');
      await b.waitForFunction(() => !document.querySelector('#caFGo'), null, { timeout: 15000 });
      await settle(b, 500);
      await ctx.celebrations(b);
      const td2 = await todo(ctx);
      ctx.todoAfter = td2;
      await b.locator('#todo').scrollIntoViewIfNeeded();
      await ctx.snap(b, 'tr.todo-after', {
        all: true,
        name: 'Client: To do today after ticking, logging and one cannot',
      });
      assert.match(td2, /Away with work/, 'the reason shows on the row they cannot do');
      assert.equal(ctx.walkTicked, 'true', 'the walk ticked itself from the exercise logged');

      // the coach sees the ticks and the miss
      await sent(ctx, "the client's answers in the copy the coach is sent", s => {
        const r = s.calr || {};
        return !!(
          r[ctx.cal.photo.id] &&
          r[ctx.cal.photo.id].done &&
          r[ctx.cal.run.id] &&
          r[ctx.cal.run.id].no &&
          r[ctx.cal.stat.id] &&
          r[ctx.cal.stat.id].done
        );
      });
      const { data: cks } = await ctx.admin.from('coach_checkins').select('kind, answers').eq('link_id', ctx.link.id);
      assert.ok(
        (cks || []).some(c => c.kind === 'form'),
        "the day's form reached the coach as a check-in of kind form",
      );
      await ctx.openClient(a, 'cal');
      await a.waitForSelector('#cvCal');
      await settle(a, 800);
      const cal = await ctx.text(a, '#ccBody');
      ctx.coachCal = cal;
      assert.match(cal, /Away with work/, 'the coach sees why the run cannot be done');
      assert.match(cal, /Hotel room circuit/);
      await ctx.snap(a, 'tr.coach-cal-done', {
        all: true,
        name: "Coach: the client's calendar with ticks and a cannot",
      });
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'weigh-photos',
    name: 'weigh-ins and photos on a schedule: habits from the coach that tick themselves, and on the Habits section',
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      await ctx.openClient(a);
      await setUp(ctx, 'wpOpen');
      await a.waitForSelector('#wpBody');
      await a.click('[data-seg="wpW"] [data-val="wk"]');
      await a.click('[data-seg="wpX"] [data-val="3"]');
      await a.click('[data-seg="wpP"] [data-val="2"]');
      assert.match(
        await ctx.text(a, '#wpSays'),
        /Bee is asked to weigh in 3 times a week and take progress photos every 2 weeks, starting today\./,
      );
      await ctx.snap(a, 'tr.wp-sheet', { all: true, name: 'Coach: weigh-ins and photos' });
      await a.click('[data-act="wpSave"]');
      await until('the two habits on the server', async () => {
        const l = ((await ctx.assign()).habits || {}).list || [];
        ctx.wp = { w: l.find(h => h.auto === 'weigh'), p: l.find(h => h.auto === 'photo') };
        return !!(ctx.wp.w && ctx.wp.p);
      });
      assert.equal(ctx.wp.w.k, 'wk');
      assert.equal(ctx.wp.w.x, 3);
      assert.equal(ctx.wp.p.ev, 2);
      await ctx.home(b);
      // a weigh-in today, unless the flow before logged one
      const had = await b.evaluate(() => /Weighed in today/.test(document.querySelector('#main').innerText));
      let td = await todo(ctx);
      ctx.todoWpBefore = td;
      assert.match(td, /Weigh in/);
      assert.match(td, /Take progress photos/);
      await b.locator('#todo').scrollIntoViewIfNeeded();
      await ctx.snap(b, 'tr.todo-wp-before', {
        name: 'Client: the weigh-in habit arriving on a day already weighed in',
      });
      if (
        /Weigh in \| 0 of 3 this week/.test(td) &&
        (await b.locator('#todo .todo-r[aria-pressed="true"]', { hasText: '0 of 3 this week' }).count())
      )
        bug(
          ctx,
          'a weigh-in habit that arrives on a day already weighed in shows ticked but "0 of 3 this week" (and the coach is sent 0 of 3) until something else is logged',
        );
      {
        await ctx.act(b, 'addWeight');
        await b.waitForSelector('#wtKg');
        await b.fill('#wtKg', '63.5');
        await b.click('[data-act="saveWeight"]');
        await settle(b, 800);
        await ctx.celebrations(b);
        await ctx.closeSheets(b);
        td = await todo(ctx);
      }
      ctx.todoWp = td;
      ctx.hadWeight = had;
      await b.locator('#todo').scrollIntoViewIfNeeded();
      await ctx.snap(b, 'tr.todo-wp', { all: true, name: 'Client: weigh-ins and photos as habits from the coach' });
      const row = b.locator('#todo .todo-r', { hasText: 'Weigh in' }).first();
      assert.equal(
        await row.getAttribute('aria-pressed'),
        'true',
        'the weigh-in habit ticked itself from the weight logged',
      );
      assert.match(td, /Weigh in \| 1 of 3 this week/, 'the week counts the weigh-in');
      // the habit's own page
      const pageBtn = b.locator('#todo .todo-w', { hasText: 'Take progress photos' }).locator('.todo-i');
      if (await pageBtn.count()) {
        await pageBtn.first().click();
        await settle(b, 600);
        ctx.photoHabit = (await top(b)) || (await main(b));
        await ctx.snap(b, 'tr.habit-photo', { name: "Client: the progress photos habit's page" });
        await ctx.closeSheets(b);
        await ctx.act(b, 'tab', { tab: 'today' });
      }
      await sent(ctx, 'the week of habits in what the coach is sent', async () => {
        const { data } = await ctx.admin.from('coach_weeks').select('*').eq('link_id', ctx.link.id);
        return JSON.stringify(data || []).includes(ctx.wp.w.id);
      }).catch(e => (ctx.wpWeeks = String(e.message)));
      await ctx.openClient(a, 'habits');
      await settle(a, 800);
      const hb = await ctx.text(a, '#ccBody');
      ctx.coachHabits = hb;
      await ctx.snap(a, 'tr.coach-habits', {
        all: true,
        name: "Coach: the client's Habits section with weigh-ins and photos",
      });
      assert.match(hb, /Weigh in/);
      assert.match(hb, /Take progress photos/);
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'rehab',
    name: "one of Ember's rehab plans assigned from the Library: how it reaches the client, with the general guidance line",
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'library' });
      await a.waitForSelector('[data-act="lbShelf"][data-s="rehab"]', { timeout: 15000 });
      await a.click('[data-act="lbShelf"][data-s="rehab"]');
      await a.waitForSelector('#lbNewRehab');
      await settle(a, 400);
      await ctx.snap(a, 'tr.lib-rehab', { name: 'Coach: the Rehab plans shelf' });
      const row = a.locator('#lbBody [data-act="lbGo"]').first();
      await row.click();
      await a.waitForSelector('#lbAssign');
      ctx.rehabPage = await main(a);
      assert.match(ctx.rehabPage, /General guidance for a common problem, not a diagnosis/);
      await ctx.snap(a, 'tr.lib-rehab-page', { name: "Coach: one of Ember's rehab plans" });
      await a.click('#lbAssign');
      await a.waitForSelector('#lbGiveB');
      await a.click('[data-act="lbGiveOne"] >> text=Bee');
      await ctx.snap(a, 'tr.rehab-assign', { name: 'Coach: assigning a rehab plan' });
      await a.click('#lbGiveGo');
      await until('the rehab plan on the server', async () => {
        const r = (await ctx.assign()).rehab;
        ctx.rehab = r && r.plan;
        return !!ctx.rehab;
      });
      await ctx.home(b);
      await settle(b, 1200);
      ctx.rehabToday = await main(b);
      if (!(await b.locator('[data-act="cgOfferYes"][data-k="rehab"]').count()))
        bug(
          ctx,
          'a rehab plan from the coach is not offered: it is put on the client (replacing any rehab plan they were on) with only a passing "Your coach updated your plan"',
        );
      if (!ctx.rehab.flags)
        bug(
          ctx,
          "Ember's rehab plan given by a coach reaches the client without its warning signs (see a physio or doctor before starting if...) and without the rule for moving on a phase, both of which the person sees when they start the same plan themselves",
        );
      await ctx.snap(b, 'tr.rehab-today', { all: true, name: 'Client: Today after the coach assigned a rehab plan' });
      // it is an offer: nothing is on Train until the person takes it
      if (await b.locator('[data-act="cgOfferYes"][data-k="rehab"]').count()) {
        ctx.rehabOffer = await main(b);
        assert.match(
          ctx.rehabOffer,
          /General guidance, not a diagnosis/,
          'the offer carries the general guidance line',
        );
        await b.click('[data-act="cgOfferYes"][data-k="rehab"]');
        await settle(b, 800);
      }
      await ctx.act(b, 'tab', { tab: 'train' });
      await b.waitForSelector('[data-act="rehabGo"]', { timeout: 15000 });
      const tr = await main(b);
      ctx.rehabTrain = tr;
      assert.match(tr, /General guidance, not a diagnosis/, 'the general guidance line is with the plan on Train');
      assert.match(tr, /From your coach/);
      // at once, without waiting for the row to be still: the page can be drawn again under it as the plan settles
      await b.locator('.btn[data-act="rehabGo"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
      await ctx.snap(b, 'tr.rehab-train', { all: true, name: 'Client: the rehab plan on Train' });
      // today's rehab: one set, a pain score, finished
      // the whole plan, as the person can open it
      ctx.rehabViewOnTrain = await b.locator('[data-act="rehabView"]').count();
      {
        await ctx.act(b, 'rehabView', { id: 'coach' });
        await settle(b, 500);
        ctx.rehabPlanSheet = await top(b);
        await ctx.snap(b, 'tr.rehab-plan', { name: 'Client: the whole rehab plan from the coach' });
        await ctx.closeSheets(b);
      }
      await b.click('.btn[data-act="rehabGo"]');
      await b.waitForSelector('#wkBody [data-act="wkTick"]');
      ctx.rehabSession = await top(b);
      await ctx.snap(b, 'tr.rehab-session', { all: true, name: 'Client: a rehab session' });
      await b.click('#wkBody [data-act="wkTick"] >> nth=0');
      await b.click('[data-act="wkFinish"]');
      // sets still to tick: Ember asks first
      if (await b.locator('#wkSure').count()) await b.click('[data-act="wkFinishGo"]');
      await settle(b, 800);
      await ctx.celebrations(b);
      await ctx.closeSheets(b);
      await ctx.celebrations(b);
      await ctx.act(b, 'tab', { tab: 'today' });
      await ctx.closeSheets(a);
      await ctx.act(a, 'tab', { tab: 'clients' });
    },
  },
  {
    id: 'changes',
    name: "the coach removes one thing and moves another: the client's day follows, and empty states read well",
    run: async ctx => {
      const { a, b, assert, until, settle } = ctx;
      if (!ctx.cal) return;
      const tk = await TODAY(a);
      await ctx.openClient(a, 'cal');
      await a.waitForSelector('#cvCal');
      // the photos come off; tomorrow's walk moves a day on
      const list0 = (await ctx.assign()).cal.list,
        walk1 = list0.find(x => x.g && x.d === addDays(tk, 1));
      await ctx.act(a, 'calIt', { id: ctx.cal.photo.id });
      await a.waitForSelector('.sheet [data-act="calDel"]');
      await ctx.snap(a, 'tr.coach-item', { name: 'Coach: one item on a day, opened' });
      await a.click(`.sheet [data-act="calDel"][data-id="${ctx.cal.photo.id}"]:not([data-all])`);
      await until(
        'the photos off the server',
        async () => !(await ctx.assign()).cal.list.some(x => x.id === ctx.cal.photo.id),
      );
      await ctx.closeSheets(a);
      await ctx.act(a, 'calIt', { id: walk1.id });
      await a.waitForSelector('.sheet [data-act="calPhMove"], .sheet #caMv');
      if (await a.locator('.sheet #caMv').count()) {
        await a.fill('#caMv', addDays(tk, 4));
        await a.click('.sheet [data-act="calMv"]:not([data-copy])');
      } else {
        await a.click('.sheet [data-act="calPhMove"]:not([data-copy])');
        await settle(a, 500);
        await ctx.snap(a, 'tr.coach-move', { name: 'Coach: moving an item on a phone' });
        const to = addDays(tk, 4);
        if (!(await a.locator(`#cvCal .cs-d[data-d="${to}"]`).count())) {
          await a.click('#cvCal .cs-t').catch(() => {});
          await settle(a, 400);
        }
        await a.click(`#cvCal .cs-d[data-d="${to}"]`);
      }
      await until('the walk moved on the server', async () =>
        (await ctx.assign()).cal.list.some(x => x.id === walk1.id && x.d === addDays(tk, 4)),
      );
      await ctx.closeSheets(a);
      // the client had the photos row open when it went
      await ctx.home(b);
      await todo(ctx);
      assert.equal(
        await b.locator(`#todo [data-act="calGo"][data-id="${ctx.cal.photo.id}"]`).count(),
        0,
        'the removed item left To do today',
      );
      await ctx.act(b, 'calGo', { id: ctx.cal.photo.id });
      await settle(b, 300);
      ctx.goneToast = await b.evaluate(() =>
        [...document.querySelectorAll('.toast')].map(t => t.innerText).join(' | '),
      );
      await b.click('.tabs [data-tab="today"]');
      await b.click('#fvHead [data-act="cal"]');
      await settle(b, 800);
      await ctx.snap(b, 'tr.cal-after', {
        all: true,
        name: 'Client: the calendar after the coach removed and moved things',
      });
      const day = async n => {
        const k = addDays(tk, n);
        if (!(await b.locator(`.cs-d[data-d="${k}"]`).count())) return null;
        await b.click(`.cs-d[data-d="${k}"]`);
        await settle(b, 500);
        return top(b);
      };

      const d1 = ((await day(1)) || '').split('| Coming up')[0] || null;
      ctx.calD1 = d1;
      if (d1 != null) {
        assert.doesNotMatch(d1, /Evening walk/, "tomorrow's walk moved away");
        await ctx.snap(b, 'tr.cal-day-empty', { name: 'Client: a calendar day with nothing from the coach' });
      }
      const d4 = await day(4);
      ctx.calD4 = d4;
      if (d4 != null) assert.match(d4, /Evening walk/, 'the walk is on its new day');
      await ctx.closeSheets(b);
      await ctx.act(b, 'tab', { tab: 'today' });
      await ctx.act(a, 'tab', { tab: 'clients' }).catch(() => {});
    },
  },
  {
    id: 'notes',
    name: 'what was read on the way (printed for the report)',
    run: async ctx => {
      for (const k of [
        'laterSays',
        'trainEmpty',
        'coachTrain',
        'todoDays',
        'calText',
        'calTomorrow',
        'itemSheet',
        'exSheet',
        'walkTicked',
        'todoAfter',
        'coachCal',
        'todoWpBefore',
        'todoWp',
        'photoHabit',
        'wpWeeks',
        'coachHabits',
        'rehabPage',
        'rehabToday',
        'rehabTrain',
        'rehabSession',
        'goneToast',
        'calD1',
        'calD4',
        'coachSess',
        'rehabPlanSheet',
        'hadWeight',
        'rehabViewOnTrain',
        'workoutAuto',
        'statAuto',
        'exOpens',
        'likeToast',
        'likeRow',
        'likeSess',
      ])
        if (ctx[k] != null) console.log('      [' + k + ']', String(ctx[k]).slice(0, 1500));
    },
  },
  {
    id: 'bugs',
    name: 'nothing the app got wrong on the way (this step lists what the flows above found)',
    run: async ctx => {
      ctx.assert.deepEqual(ctx.bugs || [], []);
    },
  },
];
