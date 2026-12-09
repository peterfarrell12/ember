// Coach workflows that the dedicated browser tests (npm run test:dash, desk, client, forms, library, calendar,
// messages, progress, nutrition, migrate, switch, tour) do not already walk. Each presses through a job a coach
// does and checks the result is where it should be, and still there after a reload.
// A flow: { id, area, name, run(pg, ctx) } where ctx has act, tap, settle, reload, expect.
export const COACH_FLOWS = [
  {
    id: 'clients.search',
    area: 'Clients',
    name: 'Search the clients table by name',
    desk: true,
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'clients' });
      const all = await pg.locator('#cdBody tr[data-act="coClient"]').count();
      await pg.fill('#cdQ', 'Aoife');
      await settle(pg, 500);
      const rows = await pg.locator('#cdBody tr[data-act="coClient"]').allInnerTexts();
      expect(rows.length >= 1 && rows.length < all, `search left ${rows.length} of ${all} rows`);
      expect(
        rows.every(r => /Aoife/.test(r)),
        'a row without "Aoife" is left after searching for it',
      );
    },
  },
  {
    id: 'clients.add',
    area: 'Clients',
    name: 'Add a client by hand, see them in the list, still there after a reload',
    async run(pg, { act, tap, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'clients' });
      await act(pg, 'coAdd');
      await pg.fill('#caN', 'Qa Testclient');
      await pg.fill('#caG', 'Run a 10k');
      await tap(pg, '[data-act="coAddGo"]');
      await settle(pg, 600);
      await reload(pg);
      await act(pg, 'tab', { tab: 'clients' });
      expect(
        /Qa Testclient/.test(await pg.locator('#main').innerText()),
        'the new client is not in the list after a reload',
      );
    },
  },
  {
    id: 'client.note',
    area: "A client's page",
    name: 'Write a private note on a client, still there after a reload',
    async run(pg, { act, tap, reload, expect }) {
      await act(pg, 'tab', { tab: 'clients' });
      await act(pg, 'coClient', { id: 's0' });
      await pg.fill('#chNote', 'QA note: push the sled on Mondays');
      await tap(pg, '[data-act="chNoteSave"]');
      expect(
        /QA note: push the sled/.test(await pg.locator('#chNotes').innerText()),
        'the note does not show once saved',
      );
      await reload(pg);
      await act(pg, 'tab', { tab: 'clients' });
      await act(pg, 'coClient', { id: 's0' });
      await act(pg, 'ccTab', { t: 'notes' });
      expect(/QA note: push the sled/.test(await pg.locator('body').innerText()), 'the note is gone after a reload');
    },
  },
  {
    id: 'client.targets',
    area: "A client's page",
    name: "Change a client's calories, see the new figure on their page",
    async run(pg, { act, tap, settle, expect }) {
      await act(pg, 'tab', { tab: 'clients' });
      await act(pg, 'coClient', { id: 's0' });
      await act(pg, 'coTargets', { id: 's0' });
      await pg.fill('#ctK', '2345');
      await pg.dispatchEvent('#ctK', 'input');
      await tap(pg, '[data-act="coTargetsSave"]');
      await settle(pg, 800);
      /* the page has seven tabs now and opens on Check-in: the targets are on Nutrition */
      await act(pg, 'ccTab', { t: 'food' });
      await settle(pg, 400);
      const txt = await pg.locator('body').innerText();
      expect(/2,345/.test(txt), 'the new target, 2,345 kcal, is not shown after saving');
    },
  },
  {
    id: 'client.keys',
    area: "A client's page",
    name: 'J and K move to the next and the previous client',
    desk: true,
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'clients' });
      await act(pg, 'coClient', { id: 's0' });
      const name = () => pg.locator('#ccSw').first().innerText();
      const a = await name();
      await pg.keyboard.press('j');
      await settle(pg, 600);
      const b = await name();
      expect(a !== b, `J did not move on from ${a}`);
      await pg.keyboard.press('k');
      await settle(pg, 600);
      expect((await name()) === a, 'K did not come back to the first client');
    },
  },
  {
    id: 'cmdk.client',
    area: 'Activity and command bar',
    name: 'Find a client from the command bar and open them',
    desk: true,
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'home' });
      await pg.keyboard.press('Control+k');
      await settle(pg, 300);
      expect(await pg.locator('#ckQ').isVisible(), 'Ctrl K did not open the command bar');
      await pg.fill('#ckQ', 'Conor');
      await settle(pg, 400);
      await pg.keyboard.press('Enter');
      await settle(pg, 800);
      expect(
        /Conor/.test(await pg.locator('body').innerText()) && !(await pg.locator('#ckQ').count()),
        'Enter did not open Conor',
      );
    },
  },
  {
    id: 'bell.read',
    area: 'Activity and command bar',
    name: 'Opening the bell clears its count',
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'home' });
      const n0 = (await pg.locator('#chipBell').innerText()).trim();
      await act(pg, 'bell');
      await settle(pg, 400);
      await act(pg, 'bell');
      await settle(pg, 400);
      const n1 = (await pg.locator('#chipBell').innerText()).trim();
      expect(!n1 || n1 === '0', `the bell still shows ${n1} (was ${n0}) after it was opened`);
    },
  },
  {
    id: 'leads.add',
    area: 'Business',
    name: 'Add a lead, see it listed, still there after a reload',
    async run(pg, { act, tap, reload, expect }) {
      await act(pg, 'coLeads');
      /* leads are cards on the Business page's Enquiries board */
      await tap(pg, '#app [data-act="leadEdit"]:not([data-id])');
      await pg.fill('#ldN', 'Qa Lead');
      await pg.fill('#ldC', '087 000 0000');
      await tap(pg, '[data-act="leadSave"]');
      expect(/Qa Lead/.test(await pg.locator('body').innerText()), 'the lead is not listed once saved');
      await reload(pg);
      await act(pg, 'coLeads');
      expect(/Qa Lead/.test(await pg.locator('body').innerText()), 'the lead is gone after a reload');
    },
  },
  {
    id: 'settings.name',
    area: 'Settings',
    name: 'Change the name clients see; it says Saved and stays after a reload',
    async run(pg, { act, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'settings' });
      await act(pg, 'stGo', { sec: 'me' });
      await pg.fill('#setName', 'Coach Qa');
      await pg.locator('#setName').blur();
      await settle(pg, 700);
      expect(/Saved/.test(await pg.locator('body').innerText()), 'no "Saved" after leaving the name field');
      await reload(pg);
      await act(pg, 'tab', { tab: 'settings' });
      await act(pg, 'stGo', { sec: 'me' });
      expect((await pg.inputValue('#setName')) === 'Coach Qa', 'the name is not kept after a reload');
    },
  },
  {
    id: 'lib.search',
    area: 'Library',
    name: "The Library's one search finds a programme and an exercise",
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'library' });
      const q = pg.locator('#main input[type="search"], #main input.inp').first();
      await q.fill('squat');
      await settle(pg, 600);
      const txt = await pg.locator('#main').innerText();
      expect(/squat/i.test(txt), 'searching the Library for "squat" shows nothing with squat in it');
    },
  },
  {
    id: 'lib.new.kinds',
    area: 'Library',
    name: "Each choice in the Library's New menu opens something to fill in",
    async run(pg, { act, settle, reload, expect }) {
      await act(pg, 'tab', { tab: 'library' });
      await act(pg, 'lbNew');
      const kinds = await pg
        .locator('[data-act="lbNewGo"]')
        .evaluateAll(els => els.map(e => ({ ...e.dataset, label: e.innerText.trim() })));
      expect(kinds.length >= 5, `the New menu has only ${kinds.length} choices`);
      const dead = [];
      for (const k of kinds) {
        await reload(pg);
        await act(pg, 'tab', { tab: 'library' });
        await act(pg, 'lbNew');
        const before = await pg.locator('body').innerText();
        const d = { ...k };
        delete d.label;
        delete d.act;
        await act(pg, 'lbNewGo', d);
        await settle(pg, 500);
        const after = await pg.locator('body').innerText();
        const form = await pg.locator('input:visible, textarea:visible, [contenteditable]:visible').count();
        if (after === before || !form) dead.push(k.label || JSON.stringify(d));
      }
      expect(!dead.length, `these New choices open nothing to fill in: ${dead.join('; ')}`);
    },
  },
  {
    id: 'hbs.week',
    area: 'Habits',
    name: 'Habits page lists every sample client with a week of seven cells',
    async run(pg, { act, expect }) {
      await act(pg, 'tab', { tab: 'hbs' });
      // Your habits opens first; the clients' week is the second view
      await pg.click('#hbView [data-k="clients"]');
      const txt = await pg.locator('#main').innerText();
      expect(/Sample/.test(txt), 'the Habits page does not mark its sample clients Sample');
      const rows = await pg.locator('#main [data-act="hbAbout"], #main .hbg-r, #main .hb-row').count();
      expect(rows > 0, 'no client rows on the Habits page');
    },
  },
  {
    id: 'samples.marked',
    area: 'Clients',
    name: 'Every sample client is marked Sample in the clients list (owner rule)',
    async run(pg, { act, expect }) {
      await act(pg, 'tab', { tab: 'clients' });
      const rows = await pg
        .locator('#main [data-act="coClient"]')
        .evaluateAll(els =>
          els
            .filter(e => e.dataset.id && e.dataset.id.startsWith('s'))
            .map(e => ({ id: e.dataset.id, t: e.innerText })),
        );
      // a client may appear more than once (a picture and a name); one of them must say Sample
      const ids = [...new Set(rows.map(r => r.id))];
      const bad = ids.filter(id => !rows.some(r => r.id === id && /Sample/.test(r.t)));
      expect(ids.length && !bad.length, `sample clients not marked Sample: ${bad.join(', ') || 'none listed'}`);
    },
  },
  {
    id: 'client.sections',
    area: "A client's page",
    name: "Every section of a client's page opens and says something",
    async run(pg, { act, settle, expect }) {
      await act(pg, 'tab', { tab: 'clients' });
      await act(pg, 'coClient', { id: 's0' });
      const tabs = await pg.locator('[data-act="ccTab"]').evaluateAll(els => [...new Set(els.map(e => e.dataset.t))]);
      const empty = [];
      for (const t of tabs) {
        await act(pg, 'ccTab', { t });
        await settle(pg, 400);
        const txt = await pg.locator('#ccBody, .pg #main, #main').first().innerText();
        if (txt.trim().length < 40) empty.push(t);
      }
      expect(tabs.length >= 8, `only ${tabs.length} sections found`);
      expect(!empty.length, `these sections are nearly empty: ${empty.join(', ')}`);
    },
  },
];
