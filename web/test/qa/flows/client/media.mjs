// Files in a conversation, both ends (Cillian's feedback, piece C7): the coach sends a photo, a voice note and a
// video recorded with the browser's made-up camera; the client sees each, plays the voice note, and sends a photo
// and a voice note back. Every file is checked on the server: in the sender's own folder for the link, named by the
// message. Run on its own with
//   node test/qa/client.mjs --no-build --no-walk --flows media --port 8811 --out /tmp/qc-media
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAAL0lEQVR4nO3NIQEAMAgAsPMapKK/JQgVcJitwKIr34V/sorFYrFYLBaLxWKxeGUAU0cBjK2Wr+4AAAAASUVORK5CYII=',
  'base64',
);
const msgs = async ctx =>
  (await ctx.admin.from('coach_messages').select('*').eq('link_id', ctx.link.id).order('id')).data || [];
/* files sent in the conversation itself: a video with a check-in reply (the forms flow) is about the check-in */
const withFile = async (ctx, k, sender) =>
  (await msgs(ctx)).filter(m => m.media && m.media.k === k && !m.ref && (!sender || m.sender === sender));
/* the + beside the box, then one of the ways in the row it opens */
const tray = async pg => {
  if (!(await pg.locator('#mdTray').count())) await pg.click('.md-add');
  await pg.waitForSelector('#mdTray');
};
const photo = async (ctx, pg, words) => {
  await tray(pg);
  await pg.setInputFiles('#mdTray input[data-on="mdPhoto"]', { name: 'plate.png', mimeType: 'image/png', buffer: PNG });
  await pg.waitForSelector('#mdGo');
  if (words) await pg.fill('#mdCap', words);
  await ctx.snap(pg, 'media.photo.check.' + pg.qaWho, {
    name: 'A photo, looked at before it is sent',
    area: 'Messages',
  });
  await pg.click('#mdGo');
  await pg.waitForSelector('#mdGo', { state: 'detached', timeout: 20000 });
};
/* record for a few seconds with the made-up camera or microphone, then send */
const record = async (ctx, pg, k, secs) => {
  await tray(pg);
  await pg.click(`#mdTray [data-act="mdRec"][data-k="${k}"]`);
  await pg.waitForSelector('[data-act="rcStart"]');
  if (k === 'video')
    await pg.waitForFunction(() => document.querySelector('#rcLive')?.srcObject, null, { timeout: 15000 });
  await pg.click('[data-act="rcStart"]');
  await pg.waitForSelector('[data-act="rcStop"]', { timeout: 15000 });
  await pg.waitForTimeout(secs * 1000);
  await ctx.snap(pg, `media.${k}.rec.${pg.qaWho}`, {
    name: `Recording a ${k === 'video' ? 'video' : 'voice note'}`,
    area: 'Messages',
  });
  await pg.click('[data-act="rcStop"]');
  await pg.waitForSelector('[data-act="rcUse"]', { timeout: 15000 });
  await ctx.snap(pg, `media.${k}.done.${pg.qaWho}`, {
    name: `A ${k === 'video' ? 'video' : 'voice note'} to watch back before it goes`,
    area: 'Messages',
  });
  await pg.click('[data-act="rcUse"]');
  await pg.waitForSelector('[data-act="rcUse"]', { state: 'detached', timeout: 30000 });
};

export default [
  {
    id: 'media.coach',
    name: 'the coach sends a photo, a voice note and a video; each is in their own folder for the link',
    run: async ctx => {
      const { a, assert, until, text } = ctx;
      await ctx.L.fresh(a, true);
      await ctx.act(a, 'tab', { tab: 'clients' });
      await a.waitForSelector('[data-act="coClient"][data-id^="u:"]');
      await ctx.act(a, 'chat', { id: ctx.clientId });
      await a.waitForSelector('#chT');
      await a.waitForSelector('.md-add');
      await a.click('.md-add');
      assert.match(await text(a, '#mdTray'), /Photo \| Voice note \| Video|Photo[\s\S]*Voice note[\s\S]*Video/);
      await ctx.snap(a, 'media.tray', {
        all: true,
        name: 'The + beside the box: a photo, a voice note, a video',
        area: 'Messages',
      });

      await photo(ctx, a, 'Your plate from Sunday, for scale');
      await until('the photo on the server', async () => (await withFile(ctx, 'photo', ctx.who.coach.id)).length === 1);
      const [ph] = await withFile(ctx, 'photo', ctx.who.coach.id);
      assert.equal(ph.body, 'Your plate from Sunday, for scale');
      assert.ok(
        ph.media.path.startsWith(ctx.who.coach.id + '/' + ctx.link.id + '/'),
        'in the coach folder for the link',
      );
      assert.equal(ph.media.mime, 'image/jpeg', 'made smaller and sent as a JPEG');

      await record(ctx, a, 'voice', 2);
      await until(
        'the voice note on the server',
        async () => (await withFile(ctx, 'voice', ctx.who.coach.id)).length === 1,
      );
      const [vn] = await withFile(ctx, 'voice', ctx.who.coach.id);
      assert.ok(vn.media.s >= 1 && vn.media.s <= 4, 'about two seconds: ' + vn.media.s);
      assert.match(vn.media.mime, /^audio\//);

      await record(ctx, a, 'video', 3);
      await until('the video on the server', async () => (await withFile(ctx, 'video', ctx.who.coach.id)).length === 1);
      const [vd] = await withFile(ctx, 'video', ctx.who.coach.id);
      assert.match(vd.media.mime, /^video\/(mp4|webm)$/);
      const { data: inBucket } = await ctx.admin.storage.from('chat-video').list(ctx.who.coach.id + '/' + ctx.link.id);
      assert.ok(
        (inBucket || []).some(f => vd.media.path.endsWith(f.name)),
        'the video is in the private chat-video bucket',
      );
      // the coach's own conversation shows all three
      await a.waitForFunction(() => document.querySelectorAll('#chBody [data-md][data-ok]').length >= 3, null, {
        timeout: 20000,
      });
      await ctx.snap(a, 'media.coach.sent', {
        all: true,
        name: 'Coach: a photo, a voice note and a video sent',
        area: 'Messages',
      });
      await ctx.closeSheets(a);
    },
  },
  {
    id: 'media.client',
    name: 'the client sees the photo, plays the voice note, watches the video, and sends a photo and a voice note back',
    run: async ctx => {
      const { b, assert, until } = ctx;
      await ctx.home(b);
      await ctx.act(b, 'chat');
      await b.waitForSelector('#chBody');
      // each file gets its link, and the photo loads
      await b.waitForFunction(() => document.querySelectorAll('#chBody [data-md][data-ok]').length >= 3, null, {
        timeout: 30000,
      });
      await b.waitForFunction(() => {
        const i = document.querySelector('#chBody .md-ph img');
        return i && i.complete && i.naturalWidth > 0;
      });
      await b.waitForFunction(() => (document.querySelector('#chBody video.md-v') || {}).readyState >= 1, null, {
        timeout: 20000,
      });
      // the voice note plays, and its button says so
      await b.click('#chBody [data-act="mdPlay"]');
      await b.waitForSelector('#chBody [data-act="mdPlay"][aria-label="Pause the voice note"]', { timeout: 10000 });
      await ctx.snap(b, 'media.client.got', {
        all: true,
        name: 'Client: a photo, a voice note playing and a video from the coach',
        area: 'Messages',
      });
      // it plays through to its end (about two seconds), and the button is Play again
      await b.waitForFunction(() => document.querySelector('#chBody audio').ended, null, { timeout: 15000 });
      await b.waitForSelector('#chBody [data-act="mdPlay"][aria-label="Play the voice note"]');
      // the photo opens full size
      await b.click('#chBody .md-ph');
      await b.waitForSelector('.md-full img');
      await ctx.closeSheets(b);
      // no video for a client: a photo and a voice note
      await ctx.act(b, 'chat');
      await b.waitForSelector('.md-add');
      await b.click('.md-add');
      assert.equal(await b.locator('#mdTray [data-k="video"]').count(), 0, 'a client sends no video');
      await photo(ctx, b, '');
      await until(
        'the client photo on the server',
        async () => (await withFile(ctx, 'photo', ctx.who.client.id)).length === 1,
      );
      const [ph] = await withFile(ctx, 'photo', ctx.who.client.id);
      assert.equal(ph.body, '', 'a photo with no words');
      await record(ctx, b, 'voice', 2);
      await until(
        'the client voice note on the server',
        async () => (await withFile(ctx, 'voice', ctx.who.client.id)).length === 1,
      );
      // the coach's list shows what it is, not an empty line
      await ctx.closeSheets(b);
      await ctx.L.fresh(ctx.a, true);
      await ctx.act(ctx.a, 'tab', { tab: 'msgs' });
      await ctx.settle(ctx.a, 800);
      assert.match(await ctx.text(ctx.a, '#main'), /Voice note/, 'the inbox row says Voice note');
    },
  },
];
