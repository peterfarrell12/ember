// A coach's public page on embertrain.com (site/src/page.js) and the site's Worker (site/src/worker.js), with
// stand-ins for Cloudflare's static files and Ember's database. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pageHtml,
  stepsOf,
  bookOf,
  formOf,
  thanksHtml,
  sendError,
  sitemapXml,
  isBot,
  slugOf,
  codeOf,
  seoOf,
  inkOn,
  itemHtml,
  itemThanksHtml,
  sectionsOf,
  itemCodeOf,
} from '../../site/src/page.js';
import worker from '../../site/src/worker.js';

const PAGE = {
  slug: 'aoife-fit',
  name: 'Aoife Brennan',
  headline: 'Strength coaching for busy parents',
  sub: 'Online, from Galway.',
  about: 'I coach <b>real</b> people.',
  who: 'Parents who want to get strong.',
  offers: 'Twelve weeks, one call a fortnight.',
  how: '',
  ord: ['about', 'who', 'offers', 'how'],
  open: true,
  brand: '#1f6f50',
  listed: true,
};

test('every word the coach wrote is escaped, and an empty section is not drawn', () => {
  const h = pageHtml(PAGE, {});
  assert.ok(h.includes('I coach &lt;b&gt;real&lt;/b&gt; people.'));
  assert.ok(!h.includes('<b>real</b>'));
  assert.ok(!/How it works/.test(h));
  assert.match(h, /<link rel="canonical" href="https:\/\/embertrain.com\/aoife-fit">/);
  assert.match(h, /index, follow/);
});

test('the form needs no account, carries the consent line and the tracked link, and nothing is pre-ticked', () => {
  const h = pageHtml(PAGE, { code: 'bio', by: 'Ciara' });
  assert.match(h, /action="\/aoife-fit\/enquire"/);
  assert.match(h, /name="s" value="bio"/);
  assert.match(h, /name="by" value="Ciara"/);
  assert.ok(!/checked/.test(h));
  assert.match(h, /may reply to you about your enquiry/);
  assert.match(h, /privacy\.html#enquiries/);
});

test('a page that is not listed asks search engines to leave it, and a preview never sends', () => {
  assert.match(pageHtml({ ...PAGE, listed: false }, {}), /noindex, nofollow/);
  const pv = pageHtml(PAGE, { preview: true });
  assert.match(pv, /noindex/);
  assert.match(pv, /preview/i);
});

test('a closed page says so in place of the form', () => {
  const h = pageHtml({ ...PAGE, open: false }, {});
  assert.ok(!/action="\/aoife-fit\/enquire"/.test(h));
  assert.match(h, /not taking on new clients/);
});

test('addresses, codes, search words, robots and the thank-you', () => {
  assert.equal(slugOf('Aoife-Fit'), 'aoife-fit');
  assert.equal(slugOf('a'), '');
  assert.equal(slugOf('../etc'), '');
  assert.equal(codeOf('Reel-2'), 'reel-2');
  assert.equal(codeOf('a b'), '');
  assert.equal(seoOf(PAGE).title, 'Aoife Brennan · Strength coaching for busy parents');
  assert.ok(seoOf({ ...PAGE, sub: 'x '.repeat(200) }).desc.length <= 160);
  assert.ok(isBot('Googlebot/2.1') && isBot('') && !isBot('Mozilla/5.0 (iPhone)'));
  assert.match(inkOn('#1f6f50'), /^#(fff|111)/);
  assert.match(thanksHtml(PAGE, '<Niamh>'), /Thank you, &lt;Niamh&gt;\./);
  assert.match(thanksHtml(PAGE, 'Niamh'), /Aoife has your message/);
  assert.equal(sendError('too_many').includes('hour'), true);
  assert.equal(sendError('anything'), 'Your message could not be sent just now. Try again in a minute.');
  const xml = sitemapXml([{ slug: 'aoife-fit', updated: '2026-12-16T10:00:00Z' }, { slug: '../x' }]);
  assert.match(xml, /<loc>https:\/\/embertrain.com\/aoife-fit<\/loc><lastmod>2026-12-16<\/lastmod>/);
  assert.ok(!xml.includes('../x'));
});

// ---------- the Worker ----------
function env(rpc = {}) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init = {}) => {
    const url = String(u);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, body, headers: init.headers || {} });
    const name = url.split('/').pop();
    const out = rpc[name] ? rpc[name](body, init) : null;
    return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const e = {
    SUPABASE_URL: 'https://db.example',
    SUPABASE_KEY: 'pub',
    PAGE_KEY: 'worker-key',
    ASSETS: {
      fetch: async () => new Response('<h1>404</h1>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    },
  };
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p) };
  const go = async (path, init) => {
    const r = await worker.fetch(new Request('https://embertrain.com' + path, init), e, ctx);
    await Promise.all(waits);
    return r;
  };
  return { go, calls, done: () => (globalThis.fetch = realFetch) };
}

test('a published page is drawn and counted once; a robot is not counted', async () => {
  const w = env({ coach_page_web: () => PAGE, coach_page_count: () => null });
  try {
    const r = await w.go('/aoife-fit?s=bio', { headers: { 'User-Agent': 'Mozilla/5.0' } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('Content-Security-Policy'), /script-src 'self'/);
    assert.equal(r.headers.get('Set-Cookie'), null);
    assert.match(await r.text(), /Aoife Brennan/);
    const counted = w.calls.filter(c => c.url.endsWith('coach_page_count'));
    assert.deepEqual(counted[0].body, { p_slug: 'aoife-fit', p_code: 'bio' });
    await w.go('/aoife-fit', { headers: { 'User-Agent': 'Googlebot' } });
    assert.equal(w.calls.filter(c => c.url.endsWith('coach_page_count')).length, 1);
  } finally {
    w.done();
  }
});

test('an unknown address is the 404 page, a capital or a slash is sent to the one address, a move is followed', async () => {
  const w = env({ coach_page_web: b => (b.p_slug === 'old-name' ? { moved: 'aoife-fit' } : null) });
  try {
    assert.equal((await w.go('/nobody-here')).status, 404);
    const up = await w.go('/Aoife-Fit/');
    assert.equal(up.status, 301);
    assert.equal(up.headers.get('Location'), 'https://embertrain.com/aoife-fit');
    const mv = await w.go('/old-name?s=bio');
    assert.equal(mv.status, 301);
    assert.equal(mv.headers.get('Location'), 'https://embertrain.com/aoife-fit?s=bio');
  } finally {
    w.done();
  }
});

const form = (o = {}) => {
  const f = new URLSearchParams({ first: 'Niamh', email: 'niamh@example.ie', t0: '1', website: '', ...o });
  return {
    method: 'POST',
    body: f,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '203.0.113.9' },
  };
};

test('an enquiry goes to the server function and ends on the thank-you page', async () => {
  const w = env({ coach_page_web: () => PAGE, page: () => ({ ok: true, first: 'Niamh' }) });
  try {
    const r = await w.go('/aoife-fit/enquire', form({ s: 'bio' }));
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Thank you, Niamh/);
    const sent = w.calls.find(c => c.url.endsWith('/functions/v1/page'));
    assert.equal(sent.body.slug, 'aoife-fit');
    assert.equal(sent.body.s, 'bio');
    assert.equal(sent.headers['X-Ember-Net'], '203.0.113.9');
    assert.equal(sent.headers['X-Ember-Page'], 'worker-key');
  } finally {
    w.done();
  }
});

test('a robot filling the hidden field is thanked and nothing is sent; a refusal is said on the form', async () => {
  const w = env({ coach_page_web: () => PAGE, page: () => ({ error: 'no_email' }) });
  try {
    const bot = await w.go('/aoife-fit/enquire', form({ website: 'http://spam' }));
    assert.equal(bot.status, 200);
    assert.equal(w.calls.filter(c => c.url.endsWith('/functions/v1/page')).length, 0);
    const bad = await w.go('/aoife-fit/enquire', form({ email: 'nope' }));
    assert.equal(bad.status, 422);
    const h = await bad.text();
    assert.match(h, /does not look right/);
    assert.match(h, /value="Niamh"/);
  } finally {
    w.done();
  }
});

test('a send faster than a person types is shown back to check, never thanked and dropped', async () => {
  const w = env({ coach_page_web: () => PAGE, page: () => ({ ok: true, first: 'Niamh' }) });
  try {
    const r = await w.go('/aoife-fit/enquire', form({ t0: String(Date.now()), s: 'bio' }));
    assert.equal(r.status, 422);
    const h = await r.text();
    assert.match(h, /That was quick/);
    assert.match(h, /value="Niamh"/);
    assert.doesNotMatch(h, /Thank you/);
    assert.equal(w.calls.filter(c => c.url.endsWith('/functions/v1/page')).length, 0);
  } finally {
    w.done();
  }
});

test('a preview is not counted, not indexed, and its form does not send', async () => {
  const w = env({ coach_page_web: b => (b.p_key ? { ...PAGE, preview: true } : null) });
  try {
    const r = await w.go('/aoife-fit?preview=abcdefghijkl', { headers: { 'User-Agent': 'Mozilla/5.0' } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('X-Robots-Tag'), 'noindex');
    assert.equal(w.calls.filter(c => c.url.endsWith('coach_page_count')).length, 0);
  } finally {
    w.done();
  }
});

test('robots.txt and the sitemap', async () => {
  const w = env({ coach_page_sitemap: () => [{ slug: 'aoife-fit', updated: '2026-12-16' }] });
  try {
    assert.match(await (await w.go('/robots.txt')).text(), /Sitemap: https:\/\/embertrain.com\/sitemap.xml/);
    assert.match(await (await w.go('/sitemap.xml')).text(), /embertrain.com\/aoife-fit/);
  } finally {
    w.done();
  }
});

// offers, results, FAQs, a team's coaches, lead magnets and forms on their own (build thread 38)
const DEEP = {
  ...PAGE,
  ord: ['about', 'offers', 'results', 'faqs'],
  plans: [
    { n: 'Online coaching', l: 'Weekly check-ins', pts: ['A programme', '<b>Food</b>'], from: 'from €120 a month' },
  ],
  results: [{ words: 'Deadlift up 40 kg in 12 weeks.', who: 'Sean', fig: '+40 kg' }],
  faqs: [{ q: 'Do I need a gym?', a: 'No.' }],
  team: [{ name: 'Tom Ryan', line: 'Running' }],
  magnets: [{ code: 'meal-guide', title: 'The 5-day meal guide', line: 'Simple meals' }],
  forms: [{ code: 'jan-group', title: 'January group' }],
};

test("offers are cards with the coach's own figure, results say who checked them, and FAQs fold", () => {
  const h = pageHtml(DEEP, {});
  assert.match(h, /class="offer"/);
  assert.match(h, /from €120 a month/);
  assert.ok(h.includes('&lt;b&gt;Food&lt;/b&gt;'));
  assert.match(h, /Shared by Aoife Brennan\. Not checked by Ember\./);
  assert.match(h, /\+40 kg/);
  assert.match(h, /<details class="faq"><summary>Do I need a gym\?/);
  assert.ok(!/star|rating|review/i.test(h.replace(/preview/gi, '')));
  // the team's coaches were not placed by the coach, so they come at the end rather than being lost
  assert.deepEqual(
    sectionsOf(DEEP).map(s => s.k),
    ['about', 'offers', 'results', 'faqs', 'team'],
  );
  assert.match(h, /href="\/aoife-fit\/meal-guide"/);
  assert.match(h, /Free download/);
});

test("a magnet's page asks two things apart, nothing ticked, and is never indexed", () => {
  const it = {
    kind: 'magnet',
    page: { slug: 'aoife-fit', name: 'Aoife Brennan', open: true },
    code: 'meal-guide',
    title: 'The 5-day meal guide',
  };
  const h = itemHtml(it, { code: 'bio' });
  assert.match(h, /action="\/aoife-fit\/meal-guide"/);
  assert.match(h, /may send you this download/);
  assert.ok(!/checked/.test(h));
  assert.match(h, /noindex/);
  const done = itemThanksHtml(it, { first: 'Orla', key: 'a'.repeat(36) });
  assert.match(done, /href="\/_d\/a{36}"/);
  assert.match(done, /seven days/);
  assert.ok(!/_d\//.test(itemThanksHtml(it, { first: 'Orla', key: '../x' })));
});

test('a form on its own draws its questions, and says when it is full or closed', () => {
  const it = {
    kind: 'form',
    page: { slug: 'aoife-fit', name: 'Aoife Brennan' },
    code: 'jan-group',
    title: 'January group',
    qs: [
      { q: 'Which days?', k: 'one', opts: ['Weekdays', 'Weekends'] },
      { q: 'Trained before?', k: 'yn' },
      { q: 'Anything else?', k: 'text' },
    ],
  };
  const h = itemHtml(it, {});
  assert.match(h, /name="a0"/);
  assert.match(h, /type="radio" name="a1" value="Yes"/);
  assert.match(h, /<textarea name="a2"/);
  assert.match(itemHtml({ ...it, full: true }, {}), /This is full\./);
  assert.ok(!/<form/.test(itemHtml({ ...it, closed: true }, {})));
  assert.equal(itemCodeOf('enquire'), '');
  assert.equal(itemCodeOf('Jan-Group'), 'jan-group');
});

test("a magnet's send goes to the server function with its code, and the thank-you gives the download", async () => {
  const it = { kind: 'magnet', page: { slug: 'aoife-fit', name: 'Aoife Brennan' }, code: 'meal-guide', title: 'Guide' };
  const w = env({
    coach_page_web: () => PAGE,
    coach_page_item: () => it,
    page: () => ({ ok: true, first: 'Orla', kind: 'magnet', key: 'b'.repeat(36) }),
  });
  try {
    const g = await w.go('/aoife-fit/meal-guide');
    assert.equal(g.status, 200);
    assert.equal(g.headers.get('X-Robots-Tag'), 'noindex');
    const r = await w.go('/aoife-fit/meal-guide', form({ s: 'bio', news: '1' }));
    assert.match(await r.text(), /href="\/_d\/b{36}"/);
    const sent = w.calls.find(c => c.url.endsWith('/functions/v1/page'));
    assert.equal(sent.body.code, 'meal-guide');
    assert.equal(sent.body.news, true);
    assert.equal(sent.body.note, undefined);
  } finally {
    w.done();
  }
});

test('a download key turns into a redirect to the file, and an old key says it has expired', async () => {
  const w = env({
    page: b =>
      b.download === 'c'.repeat(36)
        ? { ok: true, url: 'https://db.example/storage/x?token=t', name: 'G.pdf' }
        : { error: 'gone' },
  });
  try {
    const ok = await w.go('/_d/' + 'c'.repeat(36));
    assert.equal(ok.status, 302);
    assert.equal(ok.headers.get('Location'), 'https://db.example/storage/x?token=t');
    assert.equal(ok.headers.get('Cache-Control'), 'no-store');
    const old = await w.go('/_d/' + 'd'.repeat(36));
    assert.equal(old.status, 410);
    assert.match(await old.text(), /expired/);
    assert.equal((await w.go('/_d/nope')).status, 410);
  } finally {
    w.done();
  }
});

test("a team's page asks which coach, optionally, from the coaches it lists only", () => {
  const h = pageHtml({ ...DEEP, open: true }, {});
  assert.match(
    h,
    /Which coach\? <span class="opt">optional<\/span><select name="which"><option value="">Any of us<\/option><option>Tom Ryan<\/option>/,
  );
  assert.doesNotMatch(pageHtml({ ...DEEP, open: true, team: [] }, {}), /name="which"/);
  const fd = new Map([
    ['first', 'Ann'],
    ['which', 'Tom Ryan'],
  ]);
  assert.equal(formOf({ get: k => fd.get(k) }).which, 'Tom Ryan');
});

test("Book a first call: Ember's own booking when the coach's is open, with the link the visit came through", () => {
  const out = 'https://cal.example.com/aoife';
  // nothing set: no button at all
  assert.deepEqual(bookOf(PAGE, 'bio'), { href: '', own: false });
  assert.doesNotMatch(pageHtml(PAGE, { code: 'bio' }), /Book a free call/);
  assert.doesNotMatch(thanksHtml(PAGE, 'Niamh', 'bio'), /Book a first call/);
  // booking not open: the coach's own outside link, exactly as before
  const off = { ...PAGE, book: out, booking: false };
  assert.deepEqual(bookOf(off, 'bio'), { href: out, own: false });
  assert.match(
    pageHtml(off, { code: 'bio' }),
    /href="https:\/\/cal\.example\.com\/aoife" rel="noopener nofollow">See open times/,
  );
  assert.match(
    thanksHtml(off, 'Niamh', 'bio'),
    /href="https:\/\/cal\.example\.com\/aoife" rel="noopener nofollow">Book a first call/,
  );
  assert.doesNotMatch(pageHtml(off, { code: 'bio' }), /lead\.html/);
  // booking open: Ember's page, the outside link not used, the link's code carried
  const on = { ...PAGE, book: out, booking: true };
  assert.deepEqual(bookOf(on, 'bio'), { href: 'https://app.embertrain.com/lead.html?b=aoife-fit&from=bio', own: true });
  assert.equal(bookOf(on, '').href, 'https://app.embertrain.com/lead.html?b=aoife-fit');
  assert.equal(bookOf(on, '"><script>').href.includes('<'), false);
  const h = pageHtml(on, { code: 'bio' });
  assert.match(
    h,
    /href="https:\/\/app\.embertrain\.com\/lead\.html\?b=aoife-fit&amp;from=bio" data-book>See open times/,
  );
  assert.doesNotMatch(h, /cal\.example\.com/);
  assert.match(thanksHtml(on, 'Niamh', 'bio'), /lead\.html\?b=aoife-fit&amp;from=bio" data-book>Book a first call/);
  // only a real yes opens it: anything else from the database is the outside link
  assert.equal(bookOf({ ...PAGE, book: out, booking: 'true' }, 'bio').own, false);
  // the page still loads no script but Ember's own
  assert.deepEqual(
    [...h.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]).filter(x => !x.startsWith('/_p/')),
    [],
  );
});

test("/_k says whether the form's key is in place on both sides, and never the key", async () => {
  const w = env({
    page: (b, init) => (b.ask === 'key' ? { has: true, match: init.headers['X-Ember-Page'] === 'worker-key' } : null),
  });
  try {
    const r = await w.go('/_k');
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://app.embertrain.com');
    const text = await r.text();
    assert.deepEqual(JSON.parse(text), { worker: true, project: true, match: true });
    assert.ok(!text.includes('worker-key'));
  } finally {
    w.done();
  }
  // the function could not be reached, or is an older one: the project's half is not known, never guessed
  const w2 = env({ page: () => ({ error: 'not_ready' }) });
  try {
    assert.deepEqual(await (await w2.go('/_k')).json(), { worker: true, project: null, match: null });
  } finally {
    w2.done();
  }
});

test("the next open times are on the page, each one tap to Ember's booking page with that time picked", () => {
  const at = ['2027-01-05T09:30:00+00:00', '2027-01-05T10:30:00+00:00'];
  const p = { ...PAGE, booking: true, times: { type: 'tA', n: 'Free intro call', mins: 20, tz: 'Europe/Dublin', at } };
  const h = pageHtml(p, { code: 'bio' });
  assert.match(h, /id="book"/);
  assert.match(h, /Free intro call, 20 minutes/);
  assert.match(h, /lead\.html\?b=aoife-fit&amp;t=tA&amp;at=2027-01-05T09%3A30%3A00%2B00%3A00&amp;from=bio/);
  assert.match(h, /<time datetime="2027-01-05T09:30:00\+00:00">Tue 5 Jan · 09:30<\/time>/);
  assert.match(h, /Times in Irish time/);
  // a bad time is left out, never drawn as Invalid Date
  assert.doesNotMatch(pageHtml({ ...p, times: { ...p.times, at: ['nope'] } }, {}), /Invalid/);
  // times only while Ember's own booking is open
  assert.doesNotMatch(pageHtml({ ...p, booking: false }, {}), /class="times"/);
  // a page closed to new clients offers no time
  assert.doesNotMatch(pageHtml({ ...p, open: false }, {}), /class="times"/);
});

test('how it works a step a line is numbered steps, the first download has room of its own, the app is shown as Example', () => {
  assert.deepEqual(stepsOf('1. Book a call\n2. Get your plan\n3. Check in weekly'), [
    'Book a call',
    'Get your plan',
    'Check in weekly',
  ]);
  assert.equal(stepsOf('One paragraph about how it works.'), null);
  const p = {
    ...PAGE,
    how: '- Book a call\n- Get your plan',
    magnets: [{ code: 'meal-guide', title: 'The 5-day meal guide', line: 'Five days of food' }],
  };
  const h = pageHtml(p, {});
  assert.match(h, /class="card steps"/);
  assert.match(h, /<li>Book a call<\/li><li>Get your plan<\/li>/);
  assert.match(h, /class="card free"[\s\S]*href="\/aoife-fit\/meal-guide">Get it free/);
  const ex = (h.match(/class="ex">Example</g) || []).length;
  assert.equal(ex, 3);
  assert.doesNotMatch(pageHtml({ ...p, peek: false }, {}), /class="card peek"/);
  // the three looks, and anything else is clean
  assert.match(pageHtml({ ...p, look: 'bold' }, {}), /<body class="look-bold/);
  assert.match(pageHtml({ ...p, look: 'neon' }, {}), /<body class="look-clean/);
  // the question box asks three things, the rest folded
  assert.match(h, /<details class="more"><summary>More about you/);
  assert.match(h, /class="bar"/);
});

// ---------- round 3 of the Marketing rethink: a quiz's result, and another app's send ----------
test("a quiz's result is the thank-you page, escaped, with no score", () => {
  const it = {
    kind: 'form',
    page: { slug: 'aoife-fit', name: 'Aoife Brennan' },
    code: 'focus',
    title: 'Quiz',
    thanks: '',
  };
  const h = itemThanksHtml(it, { first: 'Orla', result: { t: 'Start with <food>', x: 'Small changes first.' } });
  assert.match(h, /Orla, your result/);
  assert.match(h, /<h1>Start with &lt;food&gt;<\/h1>/);
  assert.match(h, /Small changes first\./);
  assert.match(h, /Aoife has your answers/);
  assert.ok(!/score|\d+%/.test(h));
  assert.doesNotMatch(itemThanksHtml(it, { first: 'Orla' }), /your result/);
});

test('another app posts to /_in/<key>: JSON or a form, sent on with the Worker key; anything else refused', async () => {
  const key = 'abcdef0123456789abcdef0123456789abcd';
  const w = env({ page: b => (b.hook === key ? { ok: true } : { error: 'gone' }) });
  try {
    const r = await w.go('/_in/' + key, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.9' },
      body: JSON.stringify({
        first_name: 'Aoife',
        email: 'a@example.com',
        answers: [{ q: 'Goal', a: 'Strength' }],
        deep: { x: 1 },
      }),
    });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
    const sent = w.calls.find(c => c.url.endsWith('/functions/v1/page'));
    assert.equal(sent.headers['X-Ember-Page'], 'worker-key');
    assert.equal(sent.headers['X-Ember-Net'], '198.51.100.9');
    assert.deepEqual(sent.body.lead, {
      first_name: 'Aoife',
      email: 'a@example.com',
      answers: [{ q: 'Goal', a: 'Strength' }],
    });
    const form = await w.go('/_in/' + key, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'first_name=Niamh&email=n%40example.com',
    });
    assert.equal(form.status, 200);
    const gone = await w.go('/_in/' + 'f'.repeat(36), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(gone.status, 404);
    assert.equal((await w.go('/_in/' + key)).status, 405);
    assert.equal((await w.go('/_in/not-a-key', { method: 'POST', body: '{}' })).status, 404);
    const text = await w.go('/_in/' + key, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'hi' });
    assert.equal(text.status, 400);
    const big = await w.go('/_in/' + key, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'x'.repeat(20000) }),
    });
    assert.equal(big.status, 400);
  } finally {
    w.done();
  }
});

test('another app is told to try again later while pages are not open, or too many came', async () => {
  const key = 'abcdef0123456789abcdef0123456789abcd';
  for (const [why, status] of [
    ['not_open', 503],
    ['too_many', 429],
    ['no_email', 422],
  ]) {
    const w = env({ page: () => ({ error: why }) });
    try {
      const r = await w.go('/_in/' + key, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"first_name":"A"}',
      });
      assert.equal(r.status, status, why);
    } finally {
      w.done();
    }
  }
});
