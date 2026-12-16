// Supabase Edge Function entry point for `ai`. All the logic is in handler.js; this file connects it to
// the real things: the person's session, the usage table, and the Anthropic API.
//
// Secrets (Supabase dashboard, Edge Functions, Secrets): ANTHROPIC_API_KEY.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
import Anthropic from 'npm:@anthropic-ai/sdk@1.10.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { createHandler } from './handler.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const claude = new Anthropic({
  apiKey: Deno.env.get('ANTHROPIC_API_KEY'),
  // the tests point this at a stand-in; unset, the SDK uses the real API
  baseURL: Deno.env.get('ANTHROPIC_BASE_URL') || undefined,
});

const handle = createHandler({
  claude,
  products: {
    async get(key: string) {
      const { data } = await admin.from('products').select('*').eq('key', key).maybeSingle();
      if (!data) return null;
      // the table's column names, back to the names the app uses
      return {
        found: data.found,
        checked_at: data.checked_at,
        name: data.name,
        brand: data.brand,
        kcal: data.kcal,
        p: data.protein,
        c: data.carbs,
        f: data.fat,
        sf: data.saturates,
        su: data.sugars,
        fi: data.fibre,
        salt: data.salt,
        serving_g: data.serving_g,
        url: data.source_url,
      };
    },
    async put(p: any) {
      const { error } = await admin.from('products').upsert({
        key: p.key,
        found: p.found,
        name: p.name || '',
        brand: p.brand || '',
        kcal: p.kcal ?? null,
        protein: p.p ?? null,
        carbs: p.c ?? null,
        fat: p.f ?? null,
        saturates: p.sf ?? null,
        sugars: p.su ?? null,
        fibre: p.fi ?? null,
        salt: p.salt ?? null,
        serving_g: p.serving_g ?? null,
        source_url: p.url ?? null,
        checked_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
  },
  async callsToday(userId: string, day: string, side: string) {
    const { data, error } = await admin.rpc('ai_calls_side', { p_user: userId, p_day: day, p_side: side });
    if (error) throw error;
    return Number(data) || 0;
  },
  async limits() {
    const { data, error } = await admin.rpc('ai_limits_raw');
    if (error) throw error;
    return data;
  },
  async allowance(userId: string) {
    const { data, error } = await admin.rpc('ai_desk_of', { p_user: userId });
    if (error) throw error;
    return Number(data);
  },
  // who only holds a seat in another coach's Sales: they get lead tasks and help, never a client task
  async seat(userId: string) {
    const { data, error } = await admin.rpc('ai_seat_of', { p_user: userId });
    if (error) throw error;
    return data || null;
  },
  // One lead, as the database hands it to THIS caller: the call is made with the person's own session, so
  // sales_sees decides, and the function returns only what Ember AI may be told (never a surname, an email or
  // a phone number).
  async lead(token: string, id: string) {
    const mine = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: 'Bearer ' + token } },
    });
    const { data, error } = await mine.rpc('sales_lead_for_ai', { p_id: id });
    if (error || !data) return null;
    return { lead: data, ws: data.ws };
  },
  async memory(ws: string) {
    const { data, error } = await admin.rpc('ai_memory_of', { p_owner: ws });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  },
  async claim(userId: string, day: string, side: string, max: number) {
    const { data, error } = await admin.rpc('ai_claim', { p_user: userId, p_day: day, p_side: side, p_max: max });
    if (error) throw error;
    return data === true;
  },
  async release(userId: string, day: string, side: string) {
    await admin.rpc('ai_release', { p_user: userId, p_day: day, p_side: side });
  },
  async warn(day: string, side: string, share: number) {
    await admin.rpc('ai_warn', { p_day: day, p_side: side, p_share: share });
  },
  async searchesToday(userId: string, day: string) {
    const { data } = await admin.from('ai_usage').select('searches').eq('user_id', userId).eq('day', day).maybeSingle();
    return data ? data.searches : 0;
  },
  async whoIs(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  async spentToday(day: string, side: string) {
    const { data, error } = await admin.rpc('ai_spend_side', { p_day: day, p_side: side });
    if (error) throw error;
    return Number(data) || 0;
  },
  async record(
    userId: string,
    day: string,
    u: { input: number; output: number; searches: number; cost: number; task: string; kind: string; side: string; held?: boolean },
  ) {
    const { error } = await admin.rpc('record_ai_use', {
      p_user: userId,
      p_day: day,
      p_task: u.task,
      p_kind: u.kind,
      p_side: u.side,
      p_input: u.input,
      p_output: u.output,
      p_searches: u.searches,
      p_cost: u.cost,
      p_held: !!u.held,
    });
    if (error) throw error;
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: { code: 'bad_request', message: 'POST only.' } });
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: { code: 'bad_request', message: 'Expected JSON.' } });
  }
  if (!body || body.stream !== true) {
    const out = await handle({ token, body });
    return json(out.status, out.body);
  }
  // Streaming: server-sent events. Each event is one JSON object: {"text": "..."} as words arrive,
  // then {"done": true, "text": the whole reply} or {"error": {...}}.
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode('data: ' + JSON.stringify(o) + '\n\n'));
      try {
        const out = await handle({ token, body, onText: (delta: string) => send({ text: delta }) });
        send(out.status === 200 ? { done: true, ...out.body } : out.body);
      } catch {
        send({ error: { code: 'upstream_error', message: 'Something went wrong.' } });
      }
      ctrl.close();
    },
  });
  return new Response(stream, {
    headers: { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
  });
});
