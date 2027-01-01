// The `mcp` server function: Ember as a connector for an assistant or a dashboard that speaks the Model Context
// Protocol. Read only, one account a key. The protocol is small enough here to be written out: no session, no stream,
// every request answered with one JSON object.
//   2026-07-28   every request stands alone (server/discover, the version in _meta and the headers)
//   before it    a client opens with initialize; nothing is remembered between its requests either
// https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
// What can be asked, and what is left out, is in tools.js.
import { AskError, runTool, todayIn, toolList, toolNamed } from './tools.js';

const KEY = /^[0-9a-f]{64}$/;
const MODERN = '2026-07-28',
  LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'],
  VERSIONS = [MODERN, ...LEGACY];
export const BODY_MAX = 65536;
const ME = { name: 'ember', title: 'Ember', version: '1.0.0' };
const ABOUT =
  "Ember is a food, training and habits diary. These tools read one person's own diary and change nothing. Weights are in kilograms, energy in kcal. Steps, sleep and recovery are not here: ask the person's health app. Figures marked as an estimate should be called one. General guidance only, never a diagnosis.";

/**
 * @param {{ read: (key: string, from: string, to: string) => Promise<any>, now?: () => number }} d
 *   read: that key's diary between two days, or null for a key nobody has
 */
export function createHandler({ read, now = () => Date.now() }) {
  /** @param {{ key: string, body: string, headers: { get(name: string): string | null } }} req */
  return async function handle({ key, body, headers }) {
    const k = String(key || '').toLowerCase();
    // an address that is wrong or has been replaced says nothing about whose it was
    if (!KEY.test(k)) return { status: 404, body: null };
    if (body.length > BODY_MAX) return { status: 413, body: null };
    let m;
    try {
      m = JSON.parse(body);
    } catch {
      return fail(400, null, -32700, 'That is not JSON.');
    }
    if (!m || typeof m !== 'object' || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string')
      return fail(400, null, -32600, 'One JSON-RPC request at a time.');
    const today = todayIn(now());
    // the key is asked about before anything is said, so a stranger is not told what this is
    const mine = async (from, to) => {
      const got = await read(k, from, to);
      if (!got) throw new Gone();
      return got;
    };
    try {
      if (m.id === undefined || m.id === null) {
        await mine(today, today);
        return { status: 202, body: null };
      }
      const p = m.params && typeof m.params === 'object' ? m.params : {},
        said = (p._meta || {})['io.modelcontextprotocol/protocolVersion'],
        head = headers.get('mcp-protocol-version'),
        v = said || head || LEGACY[LEGACY.length - 1],
        modern = v === MODERN;
      if (m.method !== 'tools/call') await mine(today, today);
      if (m.method === 'initialize')
        return ok(m.id, {
          protocolVersion: LEGACY.includes(p.protocolVersion) ? p.protocolVersion : LEGACY[0],
          capabilities: { tools: {} },
          serverInfo: ME,
          instructions: ABOUT,
        });
      if (!VERSIONS.includes(v))
        return fail(400, m.id, -32022, 'Unsupported protocol version', { supported: VERSIONS, requested: String(v).slice(0, 40) });
      if (modern) {
        const off =
          head !== v || said !== v
            ? 'MCP-Protocol-Version'
            : headers.get('mcp-method') !== m.method
              ? 'Mcp-Method'
              : m.method === 'tools/call' && plain(headers.get('mcp-name')) !== p.name
                ? 'Mcp-Name'
                : '';
        if (off) return fail(400, m.id, -32020, `Header mismatch: ${off} does not match the request.`);
      }
      const say = result =>
        ok(m.id, modern ? { resultType: 'complete', ...result, _meta: { 'io.modelcontextprotocol/serverInfo': ME } } : result);
      const keep = modern ? { ttlMs: 3600000, cacheScope: 'private' } : {};
      if (m.method === 'server/discover')
        return say({ supportedVersions: VERSIONS, capabilities: { tools: {} }, instructions: ABOUT, ...keep });
      if (m.method === 'ping' && !modern) return say({});
      if (m.method === 'tools/list') return say({ tools: toolList(), ...keep });
      if (m.method === 'tools/call') {
        const tool = toolNamed(p.name),
          args = p.arguments ?? {};
        if (!tool || typeof args !== 'object' || Array.isArray(args)) {
          await mine(today, today);
          return fail(modern ? 400 : 200, m.id, -32602, tool ? 'The arguments must be an object.' : 'There is no such tool.');
        }
        try {
          const out = await runTool(tool, args, today, mine);
          return say({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out, isError: false });
        } catch (e) {
          if (!(e instanceof AskError)) throw e;
          await mine(today, today);
          return say({ content: [{ type: 'text', text: e.message }], isError: true });
        }
      }
      return fail(modern ? 404 : 200, m.id, -32601, 'Method not found');
    } catch (e) {
      if (e instanceof Gone) return { status: 404, body: null };
      // never the key or anything from the diary
      console.error('mcp: failed', String((e && e.message) || '').slice(0, 120));
      return fail(500, m.id ?? null, -32603, 'Ember could not be read just now. Try again shortly.');
    }
  };
}

class Gone extends Error {}
const ok = (id, result) => ({ status: 200, body: { jsonrpc: '2.0', id, result } });
const fail = (status, id, code, message, data) => ({
  status,
  body: { jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } },
});
/** A header's value, out of the Base64 form the protocol gives one that is not plain. @param {string | null} v */
function plain(v) {
  const b = /^=\?base64\?(.*)\?=$/.exec(v || '');
  if (!b) return v;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(b[1]), c => c.charCodeAt(0)));
  } catch {
    return null;
  }
}
