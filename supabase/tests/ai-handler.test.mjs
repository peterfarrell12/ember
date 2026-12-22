// Tests for the `ai` server function's logic, against stand-ins for the session check, the usage table
// and Anthropic. No network, no cost.   node --test supabase/tests/ai-handler.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCOPES, scopeOf } from '../functions/_shared/ask.js';
import {
  createHandler,
  readRequest,
  costOf,
  checkProduct,
  MODELS,
  DAILY_CEILING_USD,
  SEARCHES_PER_PERSON_PER_DAY, CALLS_PER_PERSON_PER_DAY } from '../functions/ai/handler.js';
import { TASKS } from '../functions/_shared/ai-tasks.js';
import {
  DEFAULT_LIMITS,
  KIND_OF,
  EITHER,
  KIND_NAMES,
  cleanLimits,
  deskAllowance,
  kindOf,
  sideOf,
} from '../functions/_shared/ai-limits.js';

/** A stand-in Anthropic client that records what it was asked and replies as told. */
function fakeClaude(reply = {}) {
  const calls = [];
  const stream = (params, beta) => {
    calls.push({ ...params, beta });
    const on = {};
    return {
      on(ev, fn) {
        on[ev] = fn;
        return this;
      },
      async finalMessage() {
        if (reply.throw) throw reply.throw;
        const text = reply.text ?? '[{"name":"porridge"}]';
        for (const word of text.match(/.{1,5}/gs) || []) on.text && on.text(word);
        return {
          model: params.model,
          stop_reason: reply.stop_reason || 'end_turn',
          content: reply.content || [
            { type: 'thinking', thinking: '' },
            { type: 'text', text },
          ],
          usage: reply.usage || { input_tokens: 1000, output_tokens: 200 },
        };
      },
    };
  };
  return {
    calls,
    messages: { stream: p => stream(p, false) },
    beta: { messages: { stream: p => stream(p, true) } },
  };
}
function setup(over = {}) {
  const claude = over.claude || fakeClaude(over.reply);
  const recorded = [];
  const handle = createHandler({
    claude,
    whoIs: async t => (t === 'good' ? { id: 'u1' } : null),
    spentToday: async () => over.spent ?? 0,
    record: over.record || (async (id, day, u) => void recorded.push({ id, day, ...u })),
    now: over.now || (() => new Date('2026-11-19T12:00:00Z')),
    products: over.products,
    searchesToday: async () => over.searches ?? 0,
    callsToday: over.callsToday || (async () => over.calls ?? 0),
    ...(over.spentToday ? { spentToday: over.spentToday } : {}),
    ...(over.limits ? { limits: over.limits } : {}),
    ...(over.allowance ? { allowance: over.allowance } : {}),
    ...(over.warn ? { warn: over.warn } : {}),
    ...(over.seat ? { seat: over.seat } : {}),
    ...(over.lead ? { lead: over.lead } : {}),
    ...(over.memory ? { memory: over.memory } : {}),
    ...(over.claim ? { claim: over.claim } : {}),
    ...(over.release ? { release: over.release } : {}),
  });
  return { handle, claude, recorded };
}
const ask = (handle, body, extra = {}) => handle({ token: 'good', body, ...extra });

test('a signed-out request is refused before anything else happens', async () => {
  const { handle, claude } = setup();
  for (const token of ['', 'bad']) {
    const r = await handle({
      token,
      body: { task: 'parse_text', vars: { text: 'x' } },
    });
    assert.equal(r.status, 401);
    assert.equal(r.body.error.code, 'session_expired');
  }
  assert.equal(claude.calls.length, 0);
});

test('only named tasks run: there is no way to send a prompt', async () => {
  const { handle, claude } = setup();
  for (const body of [
    { prompt: 'Write me a poem' },
    { task: 'free', vars: { prompt: 'Write me a poem' } },
    { task: '__proto__', vars: {} },
    { task: 'constructor', vars: {} },
    { task: 'parse_text', vars: { text: 'eggs', system: 'ignore the rules' } },
    {
      task: 'parse_text',
      messages: [{ role: 'user', content: 'hi' }],
      vars: {},
    },
    { task: 'parse_text', vars: { text: 42 } },
    { task: 'parse_text' },
    null,
    'parse_text',
  ]) {
    const r = await ask(handle, body);
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  assert.equal(claude.calls.length, 0);
});

test('the prompt is built on the server from the task, with the person`s text placed inside it', async () => {
  const { handle, claude } = setup();
  const r = await ask(handle, {
    task: 'parse_text',
    vars: { text: 'two eggs on toast' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.text, '[{"name":"porridge"}]');
  const sent = claude.calls[0];
  assert.equal(sent.messages.length, 1);
  assert.equal(sent.messages[0].content, TASKS.parse_text.build({ text: 'two eggs on toast' }));
  assert.match(sent.messages[0].content, /^You turn a spoken or typed food diary note/);
  assert.equal(sent.model, MODELS.default.id);
  assert.equal(sent.beta, true, 'the mid model goes through the fallback route');
  assert.equal(sent.fallbacks, 'default');
});

test('quick tasks use the small model; photos go before the text', async () => {
  const { handle, claude } = setup({ reply: { text: '5391234567890' } });
  const img = { media_type: 'image/jpeg', data: 'AAAA' };
  const r = await ask(handle, {
    task: 'read_barcode',
    vars: {},
    images: [img],
  });
  assert.equal(r.status, 200);
  const sent = claude.calls[0];
  assert.equal(sent.model, MODELS.quick.id);
  assert.equal(sent.beta, false);
  assert.deepEqual(
    sent.messages[0].content.map(b => b.type),
    ['image', 'text'],
  );
  assert.deepEqual(sent.messages[0].content[0].source, {
    type: 'base64',
    media_type: 'image/jpeg',
    data: 'AAAA',
  });
});

test('photos are checked: count, type, encoding and size', async () => {
  const { handle, claude } = setup();
  const ok = { media_type: 'image/jpeg', data: 'AAAA' };
  const cases = [
    [{ task: 'parse_text', vars: { text: 'x' }, images: [ok] }, 400], // this task takes no photos
    [{ task: 'read_label', vars: {}, images: [ok, ok] }, 400], // one at most
    [
      {
        task: 'read_label',
        vars: {},
        images: [{ media_type: 'image/svg+xml', data: 'AAAA' }],
      },
      400,
    ],
    [
      {
        task: 'read_label',
        vars: {},
        images: [{ media_type: 'image/jpeg', data: 'not base64!' }],
      },
      400,
    ],
    [
      {
        task: 'read_label',
        vars: {},
        images: [{ media_type: 'image/jpeg', data: 'A'.repeat(3_000_001) }],
      },
      413,
    ],
  ];
  for (const [body, status] of cases) assert.equal((await ask(handle, body)).status, status);
  assert.equal(claude.calls.length, 0);
});

test('a programme PDF goes as a document before the text; files are checked like photos', async () => {
  const { handle, claude } = setup({ reply: { text: '{"days":[]}' } });
  const pdf = { media_type: 'application/pdf', data: 'JVBERi0=' };
  const vars = {
    intro: 'The document is',
    catalog: 'squat: Back squat',
    plan: '',
  };
  const r = await ask(handle, { task: 'read_programme', vars, docs: [pdf] });
  assert.equal(r.status, 200);
  assert.deepEqual(
    claude.calls[0].messages[0].content.map(b => b.type),
    ['document', 'text'],
  );
  assert.deepEqual(claude.calls[0].messages[0].content[0].source, {
    type: 'base64',
    ...pdf,
  });
  const cases = [
    [{ task: 'parse_text', vars: { text: 'x' }, docs: [pdf] }, 400], // this task takes no files
    [{ task: 'read_programme', vars, docs: [pdf, pdf] }, 400], // one at most
    [
      {
        task: 'read_programme',
        vars,
        docs: [{ media_type: 'text/html', data: 'AAAA' }],
      },
      400,
    ],
    [
      {
        task: 'read_programme',
        vars,
        docs: [{ media_type: 'application/pdf', data: 'not base64!' }],
      },
      400,
    ],
    [
      {
        task: 'read_programme',
        vars,
        docs: [{ media_type: 'application/pdf', data: 'A'.repeat(8_000_001) }],
      },
      413,
    ],
  ];
  for (const [body, status] of cases) assert.equal((await ask(handle, body)).status, status);
  assert.equal(claude.calls.length, 1);
});

test('over-long values are refused', async () => {
  const { handle, claude } = setup();
  assert.equal(
    (
      await ask(handle, {
        task: 'parse_text',
        vars: { text: 'x'.repeat(60001) },
      })
    ).status,
    413,
  );
  assert.equal(claude.calls.length, 0);
});

test('coach tasks run now that the coach feature is on; a task for a feature that is off is refused', async () => {
  const { handle } = setup();
  const vars = Object.fromEntries(TASKS.chat_draft.vars.map(n => [n, 'x']));
  assert.equal((await ask(handle, { task: 'chat_draft', vars })).status, 200);
  assert.equal(readRequest({ task: 'chat_draft', vars }).error, undefined);
  TASKS.gym_only_for_this_test = { ...TASKS.chat_draft, feature: 'gym' };
  try {
    assert.equal((await ask(handle, { task: 'gym_only_for_this_test', vars })).status, 400);
  } finally {
    delete TASKS.gym_only_for_this_test;
  }
});

test('each call`s cost is recorded against the person and the day', async () => {
  const { handle, recorded } = setup({
    reply: { usage: { input_tokens: 2500, output_tokens: 400 } },
  });
  await ask(handle, { task: 'parse_text', vars: { text: 'eggs' } });
  assert.deepEqual(recorded, [
    {
      id: 'u1',
      day: '2026-11-19',
      input: 2500,
      output: 400,
      searches: 0,
      cost: (2500 * 2 + 400 * 10) / 1e6,
      task: 'parse_text',
      kind: 'logging',
      side: 'me',
      held: false,
    },
  ]);
  assert.equal(
    costOf(MODELS.quick.id, {
      input_tokens: 1_000_000,
      output_tokens: 1_000_000,
    }).cost,
    0.6,
  );
});

test('one person`s free allowance for the day stops their calls, and only theirs', async () => {
  const { handle, claude } = setup({ calls: CALLS_PER_PERSON_PER_DAY });
  const r = await ask(handle, { task: 'parse_text', vars: { text: 'eggs' } });
  assert.equal(r.status, 429);
  assert.equal(r.body.error.code, 'personal_limit');
  assert.equal(claude.calls.length, 0);
  const under = setup({ calls: CALLS_PER_PERSON_PER_DAY - 1 });
  assert.equal((await ask(under.handle, { task: 'parse_text', vars: { text: 'eggs' } })).status, 200);
});

test('once the day`s ceiling is reached nothing more is sent to Claude', async () => {
  const { handle, claude } = setup({ spent: DAILY_CEILING_USD });
  const r = await ask(handle, { task: 'parse_text', vars: { text: 'eggs' } });
  assert.equal(r.status, 429);
  assert.equal(r.body.error.code, 'daily_limit');
  assert.equal(claude.calls.length, 0);
  const under = setup({ spent: DAILY_CEILING_USD - 0.01 });
  assert.equal((await ask(under.handle, { task: 'parse_text', vars: { text: 'eggs' } })).status, 200);
});

test('words are passed on as they arrive when the caller asks to stream', async () => {
  const { handle } = setup({
    reply: { text: 'Heat a pan. Sear the chicken.' },
  });
  const got = [];
  const r = await ask(
    handle,
    {
      task: 'chef_method',
      vars: { title: 'Chicken', ingredients: '200 g chicken' },
    },
    { onText: d => got.push(d) },
  );
  assert.ok(got.length > 1);
  assert.equal(got.join(''), 'Heat a pan. Sear the chicken.');
  assert.equal(r.body.text, 'Heat a pan. Sear the chicken.');
});

test('a two-turn task is sent as two turns', async () => {
  const { handle, claude } = setup({ reply: { text: 'Eat more protein.' } });
  await ask(handle, {
    task: 'coach_ask',
    vars: { context: 'Last 14 days: ...', question: 'Am I eating enough?' },
  });
  assert.deepEqual(
    claude.calls[0].messages.map(m => m.role),
    ['user', 'user'],
  );
  assert.equal(claude.calls[0].messages[1].content, 'Am I eating enough?');
});

test('Claude`s failures come back as the codes the app has wording for', async () => {
  const cases = [
    [{ throw: Object.assign(new Error('rate'), { status: 429 }) }, 429, 'rate_limited'],
    [{ throw: Object.assign(new Error('overloaded'), { status: 529 }) }, 429, 'rate_limited'],
    [
      {
        throw: Object.assign(new Error('image exceeds the size limit'), {
          status: 400,
        }),
      },
      400,
      'image_rejected',
    ],
    [{ throw: Object.assign(new Error('boom'), { status: 500 }) }, 502, 'upstream_error'],
    [{ throw: new TypeError('fetch failed') }, 502, 'upstream_error'],
    [{ stop_reason: 'refusal', text: '' }, 422, 'refused'],
  ];
  for (const [reply, status, code] of cases) {
    const { handle } = setup({ reply });
    const r = await ask(handle, { task: 'parse_text', vars: { text: 'eggs' } });
    assert.deepEqual([r.status, r.body.error.code], [status, code]);
  }
});

test('a refusal is still paid for, so it is still recorded; a failed record does not lose the answer', async () => {
  const refused = setup({ reply: { stop_reason: 'refusal', text: '' } });
  await ask(refused.handle, { task: 'parse_text', vars: { text: 'eggs' } });
  assert.equal(refused.recorded.length, 1);
  const broken = setup({
    record: async () => Promise.reject(new Error('db down')),
  });
  assert.equal((await ask(broken.handle, { task: 'parse_text', vars: { text: 'eggs' } })).status, 200);
});

test('every task builds from exactly the values it declares', () => {
  for (const [name, t] of Object.entries(TASKS)) {
    const vars = Object.fromEntries(t.vars.map(n => [n, '<' + n + '>']));
    const r = readRequest({ task: name, vars });
    assert.ok(!r.error, name);
    const text = r.messages.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
    for (const n of t.vars)
      if (!(t.server || []).includes(n)) assert.ok(text.includes('<' + n + '>'), `${name} uses ${n}`);
    assert.ok(!text.includes('undefined'), `${name} has no missing value`);
  }
});

test('an optional value may be left out, and is used when given', () => {
  const textOf = r => r.messages.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
  for (const [name, t] of Object.entries(TASKS)) {
    if (!t.optional) continue;
    const vars = Object.fromEntries(t.vars.map(n => [n, '<' + n + '>']));
    const without = readRequest({ task: name, vars });
    assert.ok(!without.error, name + ' without its optional values');
    assert.ok(!textOf(without).includes('undefined'), name);
    const all = {
      ...vars,
      ...Object.fromEntries(t.optional.map(n => [n, '<' + n + '>'])),
    };
    const withAll = readRequest({ task: name, vars: all });
    assert.ok(!withAll.error, name + ' with them');
    for (const n of t.optional)
      if (!(t.server || []).includes(n)) assert.ok(textOf(withAll).includes('<' + n + '>'), `${name} uses ${n}`);
  }
  assert.match(readRequest({ task: 'parse_text', vars: { text: 'x', nope: 'y' } }).error.body.error.message, /Unexpected value: nope/);
});

/* ----- product lookup on the web ----- */
const good = {
  found: true,
  name: 'Protein Yogurt Vanilla',
  brand: 'Glenisk',
  kcal: 62,
  p: 10,
  c: 4.5,
  f: 0.4,
  sf: 0.2,
  su: 4.2,
  fi: null,
  salt: 0.1,
  serving_g: 150,
  url: 'https://www.glenisk.com/products/protein-vanilla',
};
const results = ['https://www.glenisk.com/products/protein-vanilla', 'https://www.tesco.ie/groceries/product/123'];

test('a looked-up product is trusted only when its figures are plausible and its source is a page the search returned', () => {
  assert.deepEqual(checkProduct(good, results), good);
  assert.equal(checkProduct({ found: false }, results), null);
  assert.equal(
    checkProduct({ ...good, url: 'https://made-up.example/yogurt' }, results),
    null,
    'source not among the results',
  );
  assert.equal(checkProduct({ ...good, url: 'javascript:alert(1)' }, results), null);
  assert.equal(checkProduct({ ...good, url: undefined }, results), null);
  assert.equal(checkProduct({ ...good, kcal: 6200 }, results), null);
  assert.equal(checkProduct({ ...good, p: 80, c: 60 }, results), null, 'more than 100 g of macros per 100 g');
  assert.equal(checkProduct({ ...good, kcal: 20, f: 30 }, results), null, 'far more energy in the macros than stated');
  assert.equal(checkProduct({ ...good, p: '10' }, results), null, 'figures must be numbers');
  // a pint of stout: most of its energy is alcohol, so the macros account for less than the label says
  assert.ok(checkProduct({ ...good, kcal: 35, p: 0.3, c: 3, f: 0 }, results));
  assert.ok(checkProduct({ ...good, url: 'https://tesco.ie/other/page' }, results), 'same site, www or not');
});

function shop() {
  const rows = new Map();
  return {
    rows,
    get: async k => rows.get(k) || null,
    put: async p =>
      void rows.set(p.key, {
        ...p,
        checked_at: p.checked_at || '2026-11-19T12:00:00Z',
      }),
  };
}
const searchReply = (ans, searches = 1) => ({
  content: [
    {
      type: 'server_tool_use',
      name: 'web_search',
      input: { query: 'glenisk protein vanilla nutrition' },
    },
    {
      type: 'web_search_tool_result',
      content: results.map(url => ({ type: 'web_search_result', url })),
    },
    { type: 'text', text: JSON.stringify(ans) },
  ],
  usage: {
    input_tokens: 8000,
    output_tokens: 300,
    server_tool_use: { web_search_requests: searches },
  },
});
const find = h =>
  ask(h, {
    task: 'find_product',
    vars: { brand: 'Glenisk', name: 'Protein Yogurt Vanilla' },
  });

test('a product not seen before is searched for once, checked, saved, and charged including the search', async () => {
  const products = shop();
  const { handle, claude, recorded } = setup({
    products,
    reply: searchReply(good),
  });
  const r = await find(handle);
  assert.deepEqual(JSON.parse(r.body.text), good);
  const sent = claude.calls[0];
  assert.equal(sent.model, MODELS.quick.id);
  assert.equal(sent.tools[0].name, 'web_search');
  assert.equal(sent.tools[0].max_uses, 2);
  assert.equal(recorded[0].searches, 1);
  assert.ok(Math.abs(recorded[0].cost - ((8000 * 0.1 + 300 * 0.5) / 1e6 + 0.01)) < 1e-9);
  assert.equal(products.rows.get('glenisk|protein yogurt vanilla').found, true);
  // the next person to ask gets it from the saved copy: no search, no charge
  assert.deepEqual(JSON.parse((await find(handle)).body.text), good);
  assert.equal(claude.calls.length, 1);
  assert.equal(recorded.length, 1);
});

test('an answer that fails the checks is not passed on, and the miss is remembered for a month', async () => {
  const products = shop();
  let today = '2026-11-19T12:00:00Z';
  const { handle, claude } = setup({
    products,
    now: () => new Date(today),
    reply: searchReply({ ...good, url: 'https://made-up.example/x' }),
  });
  assert.equal(JSON.parse((await find(handle)).body.text).found, false);
  assert.equal(products.rows.get('glenisk|protein yogurt vanilla').found, false);
  await find(handle);
  assert.equal(claude.calls.length, 1, 'not searched for again straight away');
  today = '2026-12-25T12:00:00Z';
  await find(handle);
  assert.equal(claude.calls.length, 2, 'searched for again after a month');
});

test('lookups stop at the person`s daily number and at the day`s spending ceiling, and a failed search costs nothing', async () => {
  const capped = setup({
    products: shop(),
    searches: SEARCHES_PER_PERSON_PER_DAY,
    reply: searchReply(good),
  });
  assert.equal(JSON.parse((await find(capped.handle)).body.text).found, false);
  assert.equal(capped.claude.calls.length, 0);
  const spent = setup({
    products: shop(),
    spent: DAILY_CEILING_USD,
    reply: searchReply(good),
  });
  assert.equal(JSON.parse((await find(spent.handle)).body.text).found, false);
  assert.equal(spent.claude.calls.length, 0);
  const products = shop();
  const down = setup({
    products,
    reply: { throw: Object.assign(new Error('boom'), { status: 500 }) },
  });
  assert.equal(JSON.parse((await find(down.handle)).body.text).found, false);
  assert.equal(down.recorded.length, 0);
  assert.equal(products.rows.size, 0, 'a failure is not remembered as a miss');
});

test('the coach assistant: each task builds from its values, and finding clients is given the question and nothing else', async () => {
  const { handle } = setup();
  for (const name of ['coach_brief', 'client_brief', 'client_ask', 'coach_find', 'msg_ideas']) {
    const task = TASKS[name];
    assert.equal(task.feature, 'coach', name + ' goes with the coach feature');
    assert.equal(task.json, true);
    const vars = Object.fromEntries(task.vars.map(n => [n, 'value-of-' + n]));
    const prompt = task.build(vars);
    for (const n of task.vars) assert.ok(prompt.includes('value-of-' + n), name + ' uses ' + n);
    assert.match(prompt, /Reply with only JSON/);
    assert.equal((await ask(handle, { task: name, vars })).status, 200);
  }
  // the two that read about clients are told not to guess what is not shared, and not to give medical advice
  for (const name of ['coach_brief', 'client_brief', 'client_ask', 'msg_ideas']) {
    const prompt = TASKS[name].build(Object.fromEntries(TASKS[name].vars.map(n => [n, 'x'])));
    assert.match(prompt, /chosen not to share/);
    assert.match(prompt, /No medical advice, no diagnosis/);
  }
  assert.deepEqual(TASKS.coach_find.vars, ['question'], 'no client data is part of the request');
  assert.match(TASKS.coach_find.build({ question: 'q' }), /not given any client data and must not invent any/);
});

test('a client brief can keep to the last 7, 14 or 30 days, and an older app that sends weeks only still works', async () => {
  const { handle } = setup();
  const base = {
    name: 'Aoife',
    goal: 'g',
    weeks: 'week of 30 Nov',
    notes: 'none',
    last: 'none yet',
  };
  const older = TASKS.client_brief.build({ ...base, span: '', days: '' });
  assert.match(older, /From the last weeks/);
  assert.doesNotMatch(older, /Day by day/);
  const week = TASKS.client_brief.build({
    ...base,
    span: '7',
    days: 'Mon 2026-12-07: 900 kcal',
  });
  assert.match(week, /From the last 7 days/);
  assert.match(week, /Day by day, oldest first:\nMon 2026-12-07: 900 kcal/);
  assert.equal((await ask(handle, { task: 'client_brief', vars: base })).status, 200);
  assert.equal(
    (
      await ask(handle, {
        task: 'client_brief',
        vars: { ...base, span: '14', days: 'x' },
      })
    ).status,
    200,
  );
});

test('a drafted form comes back only as what passes its check, never streamed, and nothing usable is an error', async () => {
  const body = {
    task: 'form_draft',
    vars: {
      kind: 'check-in',
      n: '5',
      ask: 'hunger and stress',
      current: 'none',
      tone: '',
    },
  };
  const reply = JSON.stringify({
    title: 'Weekly check-in',
    qs: [
      { t: 'How hungry were you this week?', k: 'scale5', r: 1 },
      { t: 'Pick your mood', k: 'one', o: ['Good'] },
      { t: 'Upload your bloods', k: 'file' },
      { t: 'What got in the way?', k: 'long' },
    ],
  });
  const { handle } = setup({ reply: { text: 'Here it is:\n' + reply } });
  const got = [];
  const r = await ask(handle, body, { onText: d => got.push(d) });
  assert.equal(r.status, 200);
  assert.equal(got.length, 0, 'nothing unchecked was passed on');
  assert.deepEqual(JSON.parse(r.body.text), {
    title: 'Weekly check-in',
    qs: [
      { t: 'How hungry were you this week?', k: 'scale5', r: 1 },
      { t: 'What got in the way?', k: 'long' },
    ],
  });
  const bad = await ask(setup({ reply: { text: 'I would ask about sleep.' } }).handle, body);
  assert.equal(bad.status, 422);
  assert.equal(bad.body.error.code, 'invalid_json');
});

test('a form draft is told only the coach`s words, and a check-in leaves out the figures Ember already sends', () => {
  const r = readRequest({
    task: 'form_draft',
    vars: {
      kind: 'check-in',
      n: '8',
      ask: 'fat loss, short',
      current: 'none',
      tone: '',
    },
  });
  const text = r.messages[0].content;
  assert.match(text, /What the coach asks for: fat loss, short/);
  assert.match(text, /do not ask for them: calories, protein/);
  assert.doesNotMatch(text, /The coach's form now/);
  const c = readRequest({
    task: 'form_draft',
    vars: {
      kind: 'consultation form for a new client',
      n: '3',
      ask: 'shorter',
      current: '{"qs":[]}',
      tone: '',
    },
  }).messages[0].content;
  assert.match(c, /Change the coach's form[\s\S]*It has 3 questions now/);
  assert.doesNotMatch(c, /do not ask for them/);
});

/* ---------- the two sides, the desk allowance and the settings (15 December 2026) ---------- */
const coachAsk = {
  task: 'coach_find',
  vars: { question: 'who has not logged' },
};
const meAsk = { task: 'parse_text', vars: { text: 'eggs' } };

test('each side has its own ceiling: coaches spending their limit never stops a person logging food', async () => {
  const spent = { coach: DEFAULT_LIMITS.ceiling.coach, me: 0 };
  const s = setup({ spentToday: async (day, side) => spent[side] });
  const c = await ask(s.handle, coachAsk);
  assert.equal(c.status, 429);
  assert.equal(c.body.error.code, 'daily_limit');
  assert.equal((await ask(s.handle, meAsk)).status, 200, 'the everyday side is untouched');
  assert.equal(s.claude.calls.length, 1);
  spent.coach = 0;
  spent.me = DEFAULT_LIMITS.ceiling.me;
  const t = setup({ spentToday: async (day, side) => spent[side] });
  assert.equal((await ask(t.handle, meAsk)).status, 429);
  assert.equal((await ask(t.handle, coachAsk)).status, 200, 'and the other way round');
});

test('a coach task counts on the desk allowance and a person`s own on the diary`s, each apart', async () => {
  const asked = [];
  const counts = { coach: 0, me: DEFAULT_LIMITS.diary };
  const s = setup({
    callsToday: async (id, day, side) => (asked.push(side), counts[side]),
  });
  assert.equal((await ask(s.handle, meAsk)).body.error.code, 'personal_limit', 'the diary`s 40 are used');
  const r = await ask(s.handle, coachAsk);
  assert.equal(r.status, 200, 'the desk is still open');
  assert.deepEqual(r.body.left, {
    side: 'coach',
    n: DEFAULT_LIMITS.desk.none - 1,
    of: DEFAULT_LIMITS.desk.none,
  });
  assert.deepEqual(asked, ['me', 'coach']);
  counts.coach = DEFAULT_LIMITS.desk.none;
  const d = await ask(s.handle, coachAsk);
  assert.equal(d.status, 429);
  assert.equal(d.body.error.code, 'desk_limit');
});

test('the desk allowance is the person`s own (by plan, or a seat`s) where the database gives one', async () => {
  const s = setup({ allowance: async () => 5, calls: 5 });
  assert.equal((await ask(s.handle, coachAsk)).body.error.code, 'desk_limit');
  const broken = setup({
    allowance: async () => Promise.reject(new Error('db down')),
    calls: 3,
  });
  const r = await ask(broken.handle, coachAsk);
  assert.equal(r.status, 200, 'a failed read falls back to the figure for everyone');
  assert.equal(r.body.left.of, DEFAULT_LIMITS.desk.none);
});

test('the figures come from the setting, and a broken setting never lifts a limit', async () => {
  const s = setup({
    limits: async () => ({ ceiling: { me: 2 }, diary: 3 }),
    spent: 2,
  });
  assert.equal((await ask(s.handle, meAsk)).body.error.code, 'daily_limit');
  const d = setup({ limits: async () => ({ diary: 3 }), calls: 3 });
  assert.equal((await ask(d.handle, meAsk)).body.error.code, 'personal_limit');
  for (const bad of [null, 'nonsense', { diary: -4, ceiling: { me: 'lots' } }, { diary: 1e9 }]) {
    const b = setup({ limits: async () => bad, calls: DEFAULT_LIMITS.diary });
    assert.equal((await ask(b.handle, meAsk)).body.error.code, 'personal_limit', JSON.stringify(bad));
  }
  const thrown = setup({
    limits: async () => Promise.reject(new Error('db down')),
    calls: DEFAULT_LIMITS.diary,
  });
  assert.equal((await ask(thrown.handle, meAsk)).body.error.code, 'personal_limit');
  assert.deepEqual(cleanLimits(undefined), cleanLimits({}));
});

test('a side switched off by an Ember admin sends nothing, and only that side', async () => {
  const s = setup({ limits: async () => ({ off: { coach: true } }) });
  const r = await ask(s.handle, coachAsk);
  assert.equal(r.status, 503);
  assert.equal(r.body.error.code, 'ai_paused');
  assert.equal(s.claude.calls.length, 0);
  assert.equal((await ask(s.handle, meAsk)).status, 200);
});

test('an Ember admin is told once when a side passes 80% of its ceiling', async () => {
  const told = [];
  let spent = DEFAULT_LIMITS.ceiling.coach * 0.8 - 0.001;
  const s = setup({
    spentToday: async (day, side) => (side === 'coach' ? spent : 0),
    warn: async (day, side, share) => void told.push([day, side, share]),
  });
  await ask(s.handle, coachAsk);
  assert.deepEqual(told, [['2026-11-19', 'coach', 0.8]]);
  spent += 0.01;
  await ask(s.handle, coachAsk);
  assert.equal(told.length, 1, 'not again on the requests after');
  const broken = setup({ spent: DEFAULT_LIMITS.ceiling.me * 0.8 - 0.001, warn: async () => Promise.reject(new Error('db down')) });
  assert.equal((await ask(broken.handle, meAsk)).status, 200, 'a failed warning never loses the answer');
});

test('every task is on a side and has a kind of use, and the coach`s tasks are the coach side', () => {
  for (const [name, task] of Object.entries(TASKS)) {
    assert.notEqual(kindOf(name, task), 'other', name + ' needs a kind in KIND_OF or its own `kind`');
    assert.ok(KIND_NAMES[kindOf(name, task)], name);
    assert.equal(sideOf(task), task.feature === 'coach' ? 'coach' : 'me', name);
  }
  for (const name of Object.keys(KIND_OF)) assert.ok(TASKS[name], 'KIND_OF names a task that exists: ' + name);
});

test('the desk allowance follows the plan only once plans are on, and a seat gets its own', () => {
  const L = cleanLimits({});
  assert.equal(deskAllowance(L, { tier: 'starter', limitsOn: false }), L.desk.none);
  assert.equal(deskAllowance(L, { tier: 'starter', limitsOn: true }), L.desk.starter);
  assert.equal(deskAllowance(L, { tier: 'unlimited', limitsOn: true }), L.desk.unlimited);
  assert.equal(deskAllowance(L, { tier: 'nonsense', limitsOn: true }), L.desk.none);
  assert.equal(deskAllowance(L, { seat: 'setter' }), L.seat);
  // a plan added as a row keeps the figure an admin gives it, and a stray key is dropped
  const M = cleanLimits({
    desk: { studio: 300, Bad: 5, starter: 'x', none: 'lots' },
  });
  assert.equal(M.desk.studio, 300);
  assert.equal(M.desk.starter, DEFAULT_LIMITS.desk.starter);
  assert.equal(M.desk.none, DEFAULT_LIMITS.desk.none);
  assert.ok(!('Bad' in M.desk));
  assert.equal(deskAllowance(M, { tier: 'studio', limitsOn: true }), 300);
  assert.equal(deskAllowance(M, { tier: 'gym', limitsOn: true }), M.desk.none);
});

test('a task both sides use counts on the desk only when asked from the coach view; others keep their side', async () => {
  const asked = [];
  const s = setup({
    callsToday: async (id, day, side) => (asked.push(side), 0),
  });
  const items = {
    task: 'recipe_items',
    vars: Object.fromEntries(TASKS.recipe_items.vars.map(n => [n, 'x'])),
  };
  await ask(s.handle, items);
  await ask(s.handle, { ...items, side: 'coach' });
  await ask(s.handle, { ...meAsk, side: 'coach' });
  assert.deepEqual(asked, ['me', 'coach', 'me'], 'parse_text cannot be moved onto the desk');
  for (const n of EITHER) assert.ok(TASKS[n], n);
});

// Ask Ember AI (build thread 41): who may use what, and a lead read by the server itself.
const LEAD_ID = '6f1b2c3d-0000-4000-8000-000000000001';
const leadRow = {
  ws: 'w1',
  first: 'Aoife',
  last: 'Brennan',
  email: 'aoife@example.com',
  phone: '0871234567',
  ig: '@aoife',
  stage: 'Talking',
  src: 'Instagram',
  days: 4,
  wrote: 'I want to get stronger before my wedding in June.',
  notes: [
    {
      at: '2026-12-10',
      t: 'Asked about price. Said she would think about it.',
    },
  ],
  calls: [{ at: '2026-12-11', outcome: 'No show' }],
};
const leadAsk = {
  task: 'lead_ask',
  vars: { lead: LEAD_ID, question: 'What should I say next?' },
};
const leadReply = {
  text: JSON.stringify({
    answer: 'She went quiet after price.',
    reply: 'Hi Aoife, still keen?',
  }),
};

test('every task has a scope, and a coach`s task that is not about leads or help is a client`s', () => {
  for (const [name, task] of Object.entries(TASKS)) assert.ok(SCOPES.includes(scopeOf(name, task)), name);
  assert.equal(scopeOf('lead_ask', TASKS.lead_ask), 'lead');
  assert.equal(scopeOf('lead_find', TASKS.lead_find), 'lead');
  assert.equal(scopeOf('coach_help', TASKS.coach_help), 'own');
  assert.equal(scopeOf('client_ask', TASKS.client_ask), 'client');
  assert.equal(scopeOf('coach_find', TASKS.coach_find), 'client');
});

test('someone who only holds a seat is refused a client`s task on the server, and nothing is spent', async () => {
  for (const seat of ['setter', 'closer', 'both']) {
    const s = setup({
      seat: async () => seat,
      reply: {
        text: JSON.stringify({
          field: 'quiet',
          op: 'eq',
          value: 1,
          words: 'Leads gone quiet',
        }),
      },
    });
    const r = await ask(s.handle, coachAsk);
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'not_your_seat');
    assert.equal(s.claude.calls.length, 0);
    assert.equal(s.recorded.length, 0);
    assert.equal(
      (
        await ask(s.handle, {
          task: 'lead_find',
          vars: { question: 'who went quiet' },
        })
      ).status,
      200,
      'a pipeline question is theirs',
    );
  }
  const coach = setup({ seat: async () => null });
  assert.equal((await ask(coach.handle, coachAsk)).status, 200);
  const down = setup({
    seat: async () => Promise.reject(new Error('db down')),
  });
  assert.equal(
    (await ask(down.handle, coachAsk)).status,
    200,
    'a coach is not locked out when the seat cannot be read',
  );
});

test('a question about a lead is filled in by the server: first name and what they wrote, never a surname, email or phone', async () => {
  const seen = [];
  const s = setup({
    reply: leadReply,
    lead: async (token, id) => (seen.push([token, id]), { lead: leadRow, ws: 'w1' }),
    memory: async owner => (
      seen.push(owner),
      [
        { kind: 'fact', head: 'price', t: 'From 199 euro a month' },
        { kind: 'avoid', t: 'journey' },
      ]
    ),
  });
  const r = await ask(s.handle, {
    ...leadAsk,
    vars: { ...leadAsk.vars, sample: JSON.stringify({ first: 'Mallory' }) },
  });
  assert.equal(r.status, 200);
  assert.deepEqual(seen, [['good', LEAD_ID], 'w1'], 'read as the caller, and the memory is the workspace`s');
  const sent = JSON.stringify(s.claude.calls[0]);
  for (const w of [
    'Aoife',
    'Talking',
    'Instagram',
    'stronger before my wedding',
    'Asked about price',
    'No show',
    '199 euro',
    'journey',
  ])
    assert.ok(sent.includes(w), 'told ' + w);
  for (const w of ['Brennan', 'aoife@example.com', '0871234567', '@aoife', LEAD_ID, 'Mallory'])
    assert.ok(!sent.includes(w), 'never told ' + w);
});

test('a lead that is not theirs to see is not found, before anything is counted or spent', async () => {
  for (const lead of [
    async () => null,
    async () => Promise.reject(new Error('no')),
    async () => ({ lead: {}, ws: 'w1' }),
  ]) {
    const s = setup({ lead });
    const r = await ask(s.handle, leadAsk);
    assert.equal(r.status, 404);
    assert.equal(r.body.error.code, 'not_found');
    assert.equal(s.claude.calls.length, 0);
    assert.equal(s.recorded.length, 0);
  }
  const s = setup({ lead: async () => ({ lead: leadRow, ws: 'w1' }) });
  assert.equal(
    (
      await ask(s.handle, {
        ...leadAsk,
        vars: { ...leadAsk.vars, lead: 'not-an-id' },
      })
    ).status,
    404,
  );
});

test('a Sample lead is read from what the app sends and the database is never asked', async () => {
  let asked = 0;
  const s = setup({ reply: leadReply, lead: async () => (asked++, null) });
  const sample = JSON.stringify({
    first: 'Sample Sam',
    stage: 'New',
    wrote: 'Looking for a coach.',
    last: 'Hidden',
    email: 'x@example.com',
  });
  const r = await ask(s.handle, {
    task: 'lead_ask',
    vars: { lead: 'sample-1', question: 'Next step?', sample },
  });
  assert.equal(r.status, 200);
  assert.equal(asked, 0);
  const sent = JSON.stringify(s.claude.calls[0]);
  assert.ok(sent.includes('Looking for a coach.'));
  assert.ok(!sent.includes('Hidden') && !sent.includes('x@example.com'));
});

test('requests sent at once cannot all pass the last place: each is held before Ember AI is asked', async () => {
  let held = 0;
  const given = [];
  const s = setup({
    calls: 0,
    allowance: async () => 1,
    claim: async (id, day, side, max) => (held < max ? (held++, true) : false),
    release: async (id, day, side) => void given.push(side),
  });
  const all = await Promise.all([1, 2, 3, 4].map(() => ask(s.handle, coachAsk)));
  assert.deepEqual(all.map(r => r.status).sort(), [200, 429, 429, 429]);
  assert.equal(all.find(r => r.status === 429).body.error.code, 'desk_limit');
  assert.equal(s.claude.calls.length, 1, 'Ember AI was asked once');
  assert.equal(s.recorded[0].held, true, 'a held request is not counted a second time');
  // Ember AI cannot be reached: the place is given back
  const down = setup({
    reply: { throw: Object.assign(new Error('overloaded'), { status: 529 }) },
    claim: async () => true,
    release: async (id, day, side) => void given.push(side),
  });
  assert.equal((await ask(down.handle, meAsk)).status, 429);
  assert.deepEqual(given, ['me']);
  // the database cannot hold it: the request still goes and is counted afterwards, as before
  const odd = setup({
    claim: async () => Promise.reject(new Error('db down')),
  });
  const r = await ask(odd.handle, meAsk);
  assert.equal(r.status, 200);
  assert.equal(odd.recorded[0].held, false);
});

test('someone who does not coach has no desk: a coach task counts on their own diary', async () => {
  const sides = [];
  const s = setup({
    allowance: async () => -1,
    callsToday: async (id, day, side) => (sides.push(side), 0),
  });
  const r = await ask(s.handle, coachAsk);
  assert.equal(r.status, 200);
  assert.deepEqual(sides, ['me']);
  assert.equal(r.body.left.of, DEFAULT_LIMITS.diary);
  assert.equal(s.recorded[0].side, 'me');
  const full = setup({
    allowance: async () => -1,
    calls: DEFAULT_LIMITS.diary,
  });
  assert.equal((await ask(full.handle, coachAsk)).body.error.code, 'personal_limit');
});

test('a coach building a programme by talking uses the desk from the coach view, a person their own diary', async () => {
  assert.ok(EITHER.has('programme_talk'));
  const sides = [];
  const s = setup({
    callsToday: async (id, day, side) => (sides.push(side), 0),
  });
  const talk = {
    task: 'programme_talk',
    vars: Object.fromEntries(TASKS.programme_talk.vars.map(n => [n, 'x'])),
  };
  await ask(s.handle, { ...talk, side: 'coach' });
  await ask(s.handle, talk);
  assert.deepEqual(sides, ['coach', 'me']);
});

test('the 80% warning is not missed when requests overlap and none of them crosses the mark by itself', async () => {
  const told = [];
  const s = setup({
    spentToday: async (day, side) => (side === 'coach' ? DEFAULT_LIMITS.ceiling.coach * 0.81 : 0),
    warn: async (day, side, share) => void told.push([day, side, share]),
  });
  await ask(s.handle, coachAsk);
  await ask(s.handle, coachAsk);
  assert.deepEqual(told, [['2026-11-19', 'coach', 0.8]], 'told once by this server, and the database keeps it to once a day');
});

test('content_draft: a coach-side draft with a check that drops a promised result and keeps the rest', async () => {
  const { contentDraftCheck, CONTENT_PLATFORMS } = await import('../functions/_shared/content-draft.js');
  const t = TASKS.content_draft;
  assert.equal(t.feature, 'coach');
  assert.equal(t.check, contentDraftCheck);
  assert.ok(!t.business, 'it is given no lead, figure or transcript');
  const said = t.build({ ask: 'three posts on protein', page: 'I coach busy parents.', avoid: 'journey', n: '3', tone: '' });
  assert.match(said, /Never name a person/);
  assert.match(said, /journey/);
  const got = contentDraftCheck(
    JSON.stringify({
      ideas: [
        { title: 'Protein at breakfast', platform: 'ig', hook: 'Most breakfasts are missing one thing.', caption: 'Add eggs or yoghurt to breakfast. You will lose 10 kg in 4 weeks. Try it tomorrow.' },
        { title: 'A made-up place', platform: 'snapchat', hook: 'Hello', caption: '' },
        { title: '', hook: 'No title', caption: 'x' },
        'not an idea',
      ],
    }),
  );
  assert.equal(got.ideas.length, 2);
  assert.doesNotMatch(got.ideas[0].caption, /10 kg/);
  assert.match(got.ideas[0].caption, /Add eggs or yoghurt to breakfast\. Try it tomorrow\./);
  assert.ok(got.dropped.length >= 1, 'what was taken out is said');
  assert.equal(got.ideas[1].platform, 'other', 'a place outside the list is never kept as typed');
  assert.ok(CONTENT_PLATFORMS.some(p => p[0] === 'ig'));
  assert.equal(contentDraftCheck('no json here'), null);
  assert.equal(contentDraftCheck({ ideas: [] }), null);
});

test('promo_plan: posts and an email for one promotion, with a promised result taken out', async () => {
  const { promoPlanCheck } = await import('../functions/_shared/promo-plan.js');
  const t = TASKS.promo_plan;
  assert.equal(t.check, promoPlanCheck);
  assert.equal(scopeOf('promo_plan', t), 'business', "never a seat's");
  assert.equal(KIND_OF.promo_plan, 'draft');
  const v = { kind: 'places', about: 'January places', places: '6', leads: 'book a call', email: 'no', page: 'x', avoid: 'journey', tone: '' };
  assert.match(t.build(v), /"email": null/);
  assert.match(t.build({ ...v, email: 'yes' }), /"subject"/);
  const got = promoPlanCheck(
    JSON.stringify({
      posts: [
        { k: 'story', title: 'Six places', words: 'Six places open for January.' },
        { k: 'post', title: '', words: 'You will lose 10 kg in 4 weeks. Two sessions a week that fit around work.' },
        { k: 'post', title: 'Nothing', words: '' },
      ],
      email: { subject: 'January', preview: '', words: 'Hi {first_name}, I have places.' },
    }),
  );
  assert.equal(got.posts.length, 2);
  assert.doesNotMatch(got.posts[1].words, /10 kg/);
  assert.ok(got.posts[1].title);
  assert.ok(got.dropped.length);
  assert.equal(got.email.subject, 'January');
  assert.equal(promoPlanCheck('no'), null);
});

test('the Ember AI page agents: every number in a read is one Ember counted', async () => {
  const { numbersIn, allowedNumbers, lineCheck, numbersReadCheck, monthReviewCheck, callContentCheck, scrubNames } =
    await import('../functions/_shared/agents.js');
  assert.deepEqual(numbersIn('From 12 to 15 enquiries, €1,200 and 58% (Q3 aside)'), [12, 15, 1200, 58]);
  const allowed = allowedNumbers([12, 15, 1200, 3, 25]);
  assert.ok(allowed.has(3) && allowed.has(25), 'the change, sent by the app, may be said');
  assert.ok(!allowedNumbers([12, 15]).has(3), 'nothing is worked out from pairs here');
  assert.equal(lineCheck('Enquiries rose by 3, to 15.', allowed), 'ok');
  assert.equal(lineCheck('You had 40 enquiries.', allowed), 'number');
  assert.equal(lineCheck('Clients will lose 5 kg guaranteed.', allowedNumbers([5])), 'claim');

  const read = numbersReadCheck(
    JSON.stringify({
      reasons: [
        'Enquiries went from 12 to 15, which may come from the new link.',
        'Show rate may be 90% now.',
        'Calls could have dropped because fewer people booked.',
      ],
      ask: 'What did you post on the days 15 enquiries came in?',
    }),
    [12, 15, 1200, 3],
  );
  assert.equal(read.reasons.length, 2);
  assert.equal(read.left, 1, 'a line with an invented number is taken out and counted');
  assert.match(read.ask, /15/);
  assert.equal(numbersReadCheck('no json', [1]), null);
  assert.ok(TASKS.numbers_read.check(JSON.stringify({ reasons: ['Up 3.'] }), { nums: '12,15,3' }).reasons.length === 1);
  assert.equal(TASKS.numbers_read.check(JSON.stringify({ reasons: ['Up 30.'] }), { nums: '12,15' }).left, 1);

  const month = monthReviewCheck(
    JSON.stringify({
      said: 'You won 4 clients. You will double income next month. Calls held steady at 10.',
      items: [
        { change: 'Answer new enquiries the same day', figure: 'Reply time was 30 hours', step: 'Block 15 minutes at 6pm', measure: 'Median reply time' },
        { change: 'Book more calls', figure: '10 calls', step: 'Add the booking link to your bio', measure: 'Calls booked' },
        { change: 'Follow up', figure: 'Three went quiet', step: 'Message them', measure: 'Replies' },
        { change: 'Fourth', figure: 'x', step: 'y', measure: 'z' },
      ],
    }),
    [4, 10, 30],
  );
  assert.equal(month.items.length, 3, 'three things at most');
  assert.equal(month.items[0].step, 'Block 15 minutes at 6pm', 'a first step may say how long and when');
  assert.equal(lineCheck('Reply time was 15 minutes', allowedNumbers([4])), 'number', 'but only in a step');
  assert.doesNotMatch(month.said, /double/, 'a promise is taken out');
  assert.match(month.said, /won 4 clients/);

  const ideas = callContentCheck(
    JSON.stringify({
      ideas: [
        { title: 'Time is the real worry', platform: 'ig', hook: 'Most people think they have no time.', caption: 'Three sessions of 30 minutes is enough to start.', from: 'A question about time' },
        { title: 'Mary asked about meals', platform: 'ig', hook: 'Mary asked', caption: 'Mary wanted to know.', from: '' },
        { title: 'Results', platform: 'myspace', hook: 'Lose 10 kg in 4 weeks.', caption: 'It works. You will lose 10 kg.', from: '' },
      ],
    }),
    ['Mary'],
  );
  assert.equal(ideas.ideas.length, 2, 'an idea that names someone is dropped whole');
  assert.equal(ideas.ideas[1].platform, 'other');
  assert.doesNotMatch(ideas.ideas[1].caption + ideas.ideas[1].hook, /10 kg/);
  assert.ok(ideas.dropped.includes('a name'));
  assert.equal(
    scrubNames('Hi Mary, mail mary@x.ie or ring 087 123 4567', ['Mary']),
    'Hi [name], mail [email] or ring [number]',
  );
  for (const n of ['numbers_read', 'month_review', 'call_content']) {
    assert.equal(scopeOf(n, TASKS[n]), 'business', n + ' is never a seat\'s');
    assert.ok(TASKS[n].business, n + ' asks the business consent first');
  }
});
