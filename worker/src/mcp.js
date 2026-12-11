import { buildPlan, summarizePlan } from '../../shared/plan.mjs';
import { setVisibility } from './youtube.js';

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const TTL = 60 * 60 * 24 * 7;

const specProps = {
  title: { type: 'string', description: 'Video title (max 95 chars).' },
  script: { type: 'string', description: 'Full narration script, used verbatim. Optional markers: [SCENE: Title], [VISUAL: office, shock], [PAUSE 2s]. Provide this OR scenes.' },
  scenes: {
    type: 'array', description: 'Structured scenes (preferred when Muse plans the visuals). Provide this OR script.',
    items: {
      type: 'object', required: ['text'],
      properties: {
        title: { type: 'string' }, text: { type: 'string', description: 'Narration for this scene, about 80-130 words.' },
        background: { type: 'string', enum: ['room', 'city', 'night', 'office', 'outdoors', 'void'] },
        emotion: { type: 'string', enum: ['neutral', 'happy', 'sad', 'shock', 'angry', 'think'] },
        overlay: { type: 'object', properties: { text: { type: 'string' } } },
        pauseAfterSec: { type: 'number' },
      },
    },
  },
  description: { type: 'string', description: 'YouTube description (chapters are added automatically).' },
  tags: { type: 'array', items: { type: 'string' } },
};

export const TOOLS = [
  { name: 'plan_video', description: 'Dry run: validate a script or scene list and return the scene plan and time estimate. Nothing is rendered. Use this to get the user\'s approval first.',
    inputSchema: { type: 'object', required: ['title'], properties: specProps } },
  { name: 'start_video', description: 'Start a cloud render. Returns a job_id immediately; the video renders in the background and uploads to YouTube as PRIVATE. Check progress with get_status.',
    inputSchema: { type: 'object', required: ['title'], properties: { ...specProps, draft: { type: 'boolean', description: 'Low-resolution fast preview render.' } } } },
  { name: 'get_status', description: 'Get the status of a render job.', inputSchema: { type: 'object', required: ['job_id'], properties: { job_id: { type: 'string' } } } },
  { name: 'list_jobs', description: 'List the most recent render jobs.', inputSchema: { type: 'object', properties: {} } },
  { name: 'publish', description: 'Change the visibility of an uploaded video. Only call after the user has reviewed the private video and explicitly approved.',
    inputSchema: { type: 'object', required: ['job_id'], properties: { job_id: { type: 'string' }, visibility: { type: 'string', enum: ['public', 'unlisted', 'private'] }, publish_at: { type: 'string', description: 'Optional ISO 8601 time to schedule publishing.' } } } },
];

const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });
const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

export async function rpc(msg, env) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg?.id ?? null, -32600, 'Invalid request');
  if (msg.id === undefined) return null; // notification
  switch (msg.method) {
    case 'initialize': {
      const req = msg.params?.protocolVersion;
      return ok(msg.id, { protocolVersion: PROTOCOLS.includes(req) ? req : PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'autostudio', version: '0.1.0' } });
    }
    case 'ping': return ok(msg.id, {});
    case 'tools/list': return ok(msg.id, { tools: TOOLS });
    case 'tools/call': {
      const { name, arguments: args = {} } = msg.params || {};
      try { return ok(msg.id, await callTool(name, args, env)); }
      catch (e) { return ok(msg.id, text(`Error: ${e.message}`, true)); }
    }
    default: return err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

async function getJob(env, id) {
  const raw = await env.JOBS.get(`job:${id}`);
  return raw ? JSON.parse(raw) : null;
}

async function callTool(name, a, env) {
  switch (name) {
    case 'plan_video': {
      const plan = buildPlan({ ...a, options: { draft: !!a.draft } });
      return text(summarizePlan(plan));
    }
    case 'start_video': {
      const plan = buildPlan({ ...a, options: { draft: !!a.draft } });
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
      const spec = { job_id: id, title: a.title, script: a.script, scenes: a.scenes, description: a.description, tags: a.tags, options: { draft: !!a.draft } };
      const now = new Date().toISOString();
      const job = { job_id: id, title: plan.title, status: 'queued', created_at: now, updated_at: now, scenes_total: plan.scenes.length, est_minutes: plan.est_minutes, draft: !!a.draft };
      await env.JOBS.put(`spec:${id}`, JSON.stringify(spec), { expirationTtl: TTL });
      await env.JOBS.put(`job:${id}`, JSON.stringify(job), { expirationTtl: TTL * 4 });
      const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/render.yml/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'autostudio-worker', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: env.GITHUB_REF || 'main', inputs: { job_id: id } }),
      });
      if (r.status !== 204) {
        const body = (await r.text()).slice(0, 300);
        await env.JOBS.put(`job:${id}`, JSON.stringify({ ...job, status: 'failed', message: `GitHub dispatch failed (${r.status})` }), { expirationTtl: TTL * 4 });
        throw new Error(`Could not start the GitHub workflow (HTTP ${r.status}). ${body}`);
      }
      return text(`Started job ${id}: "${plan.title}" - ${plan.scenes.length} scenes, about ${plan.est_minutes} min of video, ${plan.chunks.length} parallel render jobs. Check progress with get_status("${id}").`);
    }
    case 'get_status': {
      const job = await getJob(env, a.job_id);
      if (!job) return text('No job found with that ID (jobs expire after 28 days).', true);
      const lines = [`Job ${job.job_id}: ${job.status}`, `Title: ${job.title}`];
      if (job.message) lines.push(`Note: ${job.message}`);
      if (job.url) lines.push(`Private video: ${job.url}`);
      if (job.duration_sec) lines.push(`Length: ${Math.round(job.duration_sec / 60 * 10) / 10} min`);
      if (job.run_url) lines.push(`Workflow run: ${job.run_url}`);
      if (job.published) lines.push(`Visibility set to: ${job.published}`);
      lines.push(`Updated: ${job.updated_at}`);
      return text(lines.join('\n'));
    }
    case 'list_jobs': {
      const { keys } = await env.JOBS.list({ prefix: 'job:', limit: 10 });
      const jobs = (await Promise.all(keys.map((k) => env.JOBS.get(k.name)))).filter(Boolean).map((r) => JSON.parse(r));
      jobs.sort((x, y) => (y.created_at || '').localeCompare(x.created_at || ''));
      return text(jobs.length ? jobs.map((j) => `${j.job_id} | ${j.status} | ${j.title}`).join('\n') : 'No jobs yet.');
    }
    case 'publish': {
      const job = await getJob(env, a.job_id);
      if (!job) throw new Error('No job found with that ID');
      if (!job.video_id) throw new Error(`Job is "${job.status}" and has no uploaded video yet`);
      const vis = a.visibility || 'public';
      await setVisibility(env, job.video_id, vis, a.publish_at);
      job.published = a.publish_at ? `scheduled for ${a.publish_at}` : vis;
      job.updated_at = new Date().toISOString();
      await env.JOBS.put(`job:${a.job_id}`, JSON.stringify(job), { expirationTtl: TTL * 4 });
      return text(`Done. ${job.url} is now ${job.published}.`);
    }
    default: throw new Error(`Unknown tool: ${name}`);
  }
}
