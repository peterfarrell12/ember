// The simpler Sales on one throwaway coach account on a LOCAL Supabase only (never the live app), with its switch on:
// someone added, a stage changed in the table, a reply kept, and Said yes from start to finish: the sale with its
// payments, the first one in, Money showing them at once, the invitation made and joined, and the client's term
// starting after the plan so nothing is owed twice. All of it is read back after a reload. The accounts are deleted.
//   cd supabase && npm ci && npm run start && cd ../web && node test/qa/salesnew.mjs [--no-build] [--port 8797] [--out qa-out]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { act, settle } from './boot.mjs';
import { local, until, closeSheets, text } from './local.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('out', 'qa-out'));
fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const L = await local({ port: +arg('port', 8797), build: !process.argv.includes('--no-build') });
const { admin } = L;
const stamp = Date.now();
const me = { tag: 'coach', email: `qa-salesnew-${stamp}@example.test`, name: 'Cillian McCahey' };
const them = { email: `qa-salesnew-c-${stamp}@example.test` };
const steps = [];
let pg = null;
const shot = name => pg.screenshot({ path: path.join(out, `shots/salesnew.${name}.png`) }).catch(() => {});
const step = async (name, run) => {
  try {
    await run();
    steps.push(true);
    console.log('ok  ', name);
  } catch (e) {
    steps.push(false);
    console.log(
      'FAIL',
      name,
      '\n     ',
      String((e && e.message) || e)
        .split('\n')
        .slice(0, 5)
        .join(' | '),
    );
    if (pg) await shot('fail-' + steps.length);
    if (pg) await closeSheets(pg).catch(() => {});
  }
};
const rows = async (t, col = 'ws') => {
  const r = await admin.from(t).select('*').eq(col, me.id);
  if (r.error) throw r.error;
  return r.data;
};
const lead = async first => (await rows('coach_leads')).find(l => l.first === first);
const sales = async () => {
  await act(pg, 'tab', { tab: 'biz' });
  await pg.waitForSelector('#snTabs', { timeout: 20000 });
  await settle(pg, 400);
};

try {
  for (const p of [me, them]) {
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true });
    if (error) throw error;
    p.id = data.user.id;
  }
  pg = await L.signIn(me, { width: 1440, height: 900 });
  await pg.evaluate(() => localStorage.setItem('ember:salesNew', '1'));
  await L.fresh(pg, true);
  await L.coachView(pg);

  await step('two people are added and the table shows both, whoever waits first at the top', async () => {
    await sales();
    for (const q of ['Darragh Byrne darragh.qa@example.test', 'Niamh Kelly @niamh.qa']) {
      await pg.click('.head-r [data-act="slQuick"], [data-tour="sales.add"]');
      await pg.fill('#slQa', q);
      await pg.click('#slQaGo');
      await until(q, async () => !!(await lead(q.split(' ')[0])));
      await closeSheets(pg);
    }
    await act(pg, 'slHome');
    await pg.waitForSelector('#snTable tbody tr:nth-child(2)');
    assert.match(await text(pg, '#snBar'), /Needs you\s*2/);
    await shot('table-1440');
  });

  await step('a stage changed in the row is kept on the server and after a reload', async () => {
    const d = await lead('Darragh'),
      to = await pg.evaluate(
        id => [...document.querySelector(`#snTable select[data-id="${id}"]`).options].map(o => o.value)[1],
        d.id,
      );
    await pg.selectOption(`#snTable select[data-id="${d.id}"]`, to);
    await until('moved', async () => (await lead('Darragh')).kind === 'working');
    await L.fresh(pg, true);
    await sales();
    assert.equal(await pg.inputValue(`#snTable select[data-id="${d.id}"]`), to);
  });

  await step('what they said and what you said are both on the server', async () => {
    const d = await lead('Darragh');
    await pg.click(`#snTable tr[data-id="${d.id}"] .sn-nm`);
    await pg.waitForSelector('#slText', { timeout: 20000 });
    await pg.fill('#slText', 'How much is the twelve weeks?');
    await pg.click('#snThem');
    await until('theirs', async () => (await lead('Darragh')).last_dir === 'them');
    await pg.waitForFunction(() => document.querySelector('#slText').value === '');
    await pg.fill('#slText', 'It is 180 a month.');
    await pg.click('#snGo');
    await until('mine', async () => (await lead('Darragh')).last_dir === 'us');
  });

  await step(
    'Said yes: the sale, its three payments, the first one in, and the invitation, from one sheet',
    async () => {
      const d = await lead('Darragh');
      // a package of theirs, set as the Packages editor saves it
      await act(pg, 'slOffers');
      await closeSheets(pg);
      const st = (await rows('coach_sales_settings'))[0],
        body = {
          ...((st && st.body) || {}),
          offers: [{ id: 'twelve', n: 'Twelve weeks', fee: 180, every: 'month', months: 3 }],
        },
        w = await admin.from('coach_sales_settings').upsert({ ...(st || {}), ws: me.id, body });
      if (w.error) throw w.error;
      await L.fresh(pg, true);
      await sales();
      await act(pg, 'slOpen', { lead: d.id });
      await pg.waitForSelector('#snYes', { timeout: 20000 });
      await pg.click('#snYes');
      await pg.waitForSelector('#syB .sy-o');
      assert.match(await text(pg, '#syGo'), /make their invite/);
      await pg.click('#syPaid');
      if (await pg.locator('#syMe').count()) await pg.fill('#syMe', 'Cillian'); // a first client: asked for once
      await shot('yes-1440');
      await pg.click('#syGo');
      await until('joined on the server', async () => (await lead('Darragh')).kind === 'won');
      await until('the payment', async () => (await rows('coach_sale_payments')).length === 1);
      const s = (await rows('coach_sales'))[0];
      assert.equal(s.offer, 'Twelve weeks');
      assert.equal(Number(s.value), 540);
      assert.equal(s.body.plan.inst.length, 3);
      assert.equal(Number((await rows('coach_sale_payments'))[0].amount), 180);
      await pg.waitForSelector('#ciOut .sq-code', { timeout: 20000 });
      await shot('invite-1440');
      const code = (await text(pg, '#ciOut .sq-code')).trim();
      await until('the lead has the code', async () => (await lead('Darragh')).invite_code === code);
      await closeSheets(pg);
    },
  );

  await step('Money has them at once, before they have accepted anything', async () => {
    await act(pg, 'tab', { tab: 'money' });
    await pg.waitForFunction(() => /Darragh/.test(document.querySelector('#main').innerText), null, { timeout: 20000 });
    await shot('money-1440');
  });

  await step('they accept: one client, one sale, and nothing owed twice', async () => {
    const d = await lead('Darragh'),
      up = await admin
        .from('coach_links')
        .update({ status: 'active', client_id: them.id, accepted_at: new Date().toISOString() })
        .eq('code', d.invite_code)
        .select();
    if (up.error) throw up.error;
    await until('joined up', async () => (await lead('Darragh')).link_id === up.data[0].id);
    assert.equal((await rows('coach_sales')).length, 1);
    const terms = await rows('client_terms', 'coach_id');
    assert.equal(terms.filter(t => !t.ended_on).length, 1);
    await L.fresh(pg, true);
    await act(pg, 'tab', { tab: 'money' });
    await pg.waitForFunction(() => /Darragh/.test(document.querySelector('#main').innerText), null, { timeout: 20000 });
    await settle(pg, 800);
    await shot('money-after-1440');
    // up to the day before the term ends: the two parts still to come, and nothing from the client's own term beside
    // them (from its end day Money asks for a fee again until a renewal is recorded, as for any term)
    const end = new Date(terms[0].ends_on);
    end.setUTCDate(end.getUTCDate() - 1);
    const owed = await admin.rpc('money_owed_core', { p_ws: me.id, d: end.toISOString().slice(0, 10) });
    if (owed.error) throw owed.error;
    assert.deepEqual(
      owed.data.map(o => [o.k, Number(o.lft)]),
      [
        ['part', 180],
        ['part', 180],
      ],
    );
  });

  await step('Results counts them once, and nothing broke on the way', async () => {
    await sales();
    await pg.click('#snTabs [data-v="report"]');
    await pg.waitForSelector('#snLine', { timeout: 20000 });
    assert.match(await text(pg, '#snLine'), /2 leads, 1 joined, €540 agreed/);
    await shot('results-1440');
  });
} finally {
  for (const p of [me, them]) if (p.id) await admin.auth.admin.deleteUser(p.id).catch(() => {});
  await L.stop();
}
console.log(`\n${steps.filter(Boolean).length} of ${steps.length} passed`);
process.exit(steps.every(Boolean) ? 0 : 1);
