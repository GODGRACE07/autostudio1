import { rpc } from './mcp.js';

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

function safeEqual(a, b) {
  const x = new TextEncoder().encode(a || ''), y = new TextEncoder().encode(b || '');
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}
const bearer = (req) => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
const STATUSES = new Set(['queued', 'planning', 'rendering', 'stitching', 'uploading', 'uploaded', 'failed']);

export async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/health') return json({ ok: true });

  // ---- MCP endpoint (Streamable HTTP, JSON responses) ----
  if (path === '/mcp' || path.startsWith('/mcp/')) {
    const pathToken = path.startsWith('/mcp/') ? decodeURIComponent(path.slice(5)) : '';
    if (!env.MCP_TOKEN || !(safeEqual(bearer(request), env.MCP_TOKEN) || safeEqual(pathToken, env.MCP_TOKEN))) return json({ error: 'unauthorized' }, 401);
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    let body;
    try { body = await request.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => rpc(m, env)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const out = await rpc(body, env);
    return out ? json(out) : new Response(null, { status: 202 });
  }

  // ---- Endpoints used by the GitHub workflow ----
  const isCallbackAuth = env.CALLBACK_TOKEN && safeEqual(bearer(request), env.CALLBACK_TOKEN);
  let m;
  if ((m = path.match(/^\/jobs\/([A-Za-z0-9_-]{6,64})\/spec$/)) && request.method === 'GET') {
    if (!isCallbackAuth) return json({ error: 'unauthorized' }, 401);
    const raw = await env.JOBS.get(`spec:${m[1]}`);
    return raw ? new Response(raw, { headers: { 'Content-Type': 'application/json' } }) : json({ error: 'not found' }, 404);
  }
  if ((m = path.match(/^\/callback\/([A-Za-z0-9_-]{6,64})$/)) && request.method === 'POST') {
    if (!isCallbackAuth) return json({ error: 'unauthorized' }, 401);
    const raw = await env.JOBS.get(`job:${m[1]}`);
    if (!raw) return json({ error: 'unknown job' }, 404);
    let b; try { b = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
    if (!STATUSES.has(b.status)) return json({ error: 'bad status' }, 400);
    const job = JSON.parse(raw);
    // A finished or failed job is never overwritten by a late "rendering" message.
    if ((job.status === 'uploaded' || job.status === 'failed') && !['uploaded', 'failed'].includes(b.status)) return json({ ok: true, ignored: true });
    const next = { ...job, status: b.status, updated_at: new Date().toISOString() };
    for (const k of ['message', 'run_url', 'scenes_total', 'duration_sec']) if (b[k] !== undefined) next[k] = typeof b[k] === 'string' ? b[k].slice(0, 300) : b[k];
    if (typeof b.video_id === 'string' && /^[\w-]{6,20}$/.test(b.video_id)) { next.video_id = b.video_id; next.url = `https://youtu.be/${b.video_id}`; }
    await env.JOBS.put(`job:${m[1]}`, JSON.stringify(next), { expirationTtl: 60 * 60 * 24 * 28 });
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}

export default { fetch: (request, env) => handle(request, env) };
