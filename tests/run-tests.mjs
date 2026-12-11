// Offline tests: node tests/run-tests.mjs   (needs Node 20+ and ffmpeg on PATH)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlan, chunkIndexes, splitBeatTexts } from '../shared/plan.mjs';
import { makeChapters, formatTime, splitFrames } from '../shared/timing.mjs';
import { readWav, mouthEnvelope } from '../scripts/lib/wav.mjs';
import { synthesize } from '../scripts/tts.mjs';
import { handle } from '../worker/src/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n${e.stack}`); process.exitCode = 1; } };

const sampleScript = readFileSync('examples/sample-script.md', 'utf8');

await test('planner parses markers into scenes', () => {
  const p = buildPlan({ title: 'T', script: sampleScript });
  assert.equal(p.scenes.length, 3);
  assert.equal(p.scenes[0].title, 'The Alarm');
  assert.equal(p.scenes[0].background, 'room');
  assert.equal(p.scenes[1].background, 'city');
  assert.equal(p.scenes[1].emotion, 'shock');
  assert.equal(p.scenes[1].pauseAfterSec, 1);
  assert.ok(p.scenes.every((s) => s.beats.length >= 2 && s.beats[0].camera === 'wide'));
});

await test('planner splits an unmarked script by length', () => {
  const para = 'This is a sentence about something interesting. '.repeat(20);
  const p = buildPlan({ title: 'T', script: [para, para, para, para].join('\n\n') });
  assert.ok(p.scenes.length >= 3 && p.scenes.length <= 4, `got ${p.scenes.length}`);
  assert.ok(p.scenes[0].title.startsWith('Part'));
});

await test('planner validates input', () => {
  assert.throws(() => buildPlan({ script: 'x' }), /title/);
  assert.throws(() => buildPlan({ title: 'x' }), /script or scenes/);
  assert.throws(() => buildPlan({ title: 'x', scenes: [{ title: 'a' }] }), /no text/);
  assert.throws(() => buildPlan({ title: 'x', script: 'word '.repeat(7000) }), /too long/i);
});

await test('chunking covers every scene once, max 12 chunks', () => {
  for (const n of [1, 5, 12, 13, 25, 40]) {
    const c = chunkIndexes(n);
    assert.ok(c.length <= 12);
    assert.deepEqual(c.flat(), Array.from({ length: n }, (_, i) => i));
  }
});

await test('beats are sensible length', () => {
  const b = splitBeatTexts('Short. Another short one here. This is a much longer sentence that keeps going and going, with a comma in the middle, and then a lot more words so that it needs to be split into two parts for readability.');
  assert.ok(b.length >= 2);
  assert.ok(b.every((t) => t.split(' ').length <= 26));
});

await test('timing helpers', () => {
  const r = splitFrames(['aaaa', 'bb', 'cccccc'], 120);
  assert.equal(r[0].start, 0);
  assert.equal(r[2].end, 120);
  assert.equal(formatTime(75), '1:15');
  assert.equal(formatTime(3725), '1:02:05');
  const ch = makeChapters([{ title: 'A', durationSec: 30 }, { title: 'B', durationSec: 5 }, { title: 'C', durationSec: 8 }, { title: 'D', durationSec: 30 }, { title: 'E', durationSec: 30 }]);
  assert.equal(ch[0], '0:00 A');
  assert.equal(ch.length, 4); // A, B+C merged into one 13s chapter, D, E
  assert.equal(ch[1], '0:30 B');
  assert.deepEqual(makeChapters([{ title: 'A', durationSec: 30 }]), []);
});

await test('mock TTS -> WAV -> mouth envelope', () => {
  const dir = path.join('out-test'); mkdirSync(dir, { recursive: true });
  process.env.TTS_ENGINE = 'mock';
  synthesize('Hello there. This is a quick test of the mouth envelope code.', path.join(dir, 't.wav'));
  const { samples, sampleRate, durationSec } = readWav(readFileSync(path.join(dir, 't.wav')));
  assert.ok(durationSec > 2 && durationSec < 8);
  const frames = Math.ceil(durationSec * 24);
  const env = mouthEnvelope(samples, sampleRate, 24, frames);
  assert.equal(env.length, frames);
  assert.ok(env.some((v) => v === 0) && env.some((v) => v >= 2), 'envelope should vary');
});

// ---- Worker with in-memory KV and mocked fetch ----
const kv = new Map();
const env = {
  MCP_TOKEN: 'mcp-secret', CALLBACK_TOKEN: 'cb-secret', GITHUB_TOKEN: 'gh', GITHUB_REPO: 'me/repo', GITHUB_REF: 'main',
  YT_CLIENT_ID: 'id', YT_CLIENT_SECRET: 'sec', YT_REFRESH_TOKEN: 'rt',
  JOBS: { async get(k) { return kv.get(k) ?? null; }, async put(k, v) { kv.set(k, v); }, async list({ prefix }) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; } },
};
const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  calls.push({ url: String(url), opts });
  if (String(url).includes('api.github.com')) return new Response(null, { status: 204 });
  if (String(url).includes('oauth2.googleapis.com')) return Response.json({ access_token: 'at', expires_in: 3600 });
  if (String(url).includes('youtube/v3/videos') && (opts.method || 'GET') === 'GET') return Response.json({ items: [{ status: { privacyStatus: 'private', embeddable: true, selfDeclaredMadeForKids: false } }] });
  if (String(url).includes('youtube/v3/videos')) return Response.json({ status: JSON.parse(opts.body).status });
  return new Response('nope', { status: 500 });
};
const mcp = (body, headers = { Authorization: 'Bearer mcp-secret' }) => handle(new Request('https://w.test/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
const call = async (name, args) => (await (await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).json()).result;

await test('worker: auth', async () => {
  assert.equal((await mcp({ jsonrpc: '2.0', id: 1, method: 'ping' }, {})).status, 401);
  assert.equal((await mcp({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Authorization: 'Bearer wrong' })).status, 401);
  const viaPath = await handle(new Request('https://w.test/mcp/mcp-secret', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) }), env);
  assert.equal(viaPath.status, 200);
  assert.equal((await handle(new Request('https://w.test/mcp', { method: 'GET', headers: { Authorization: 'Bearer mcp-secret' } }), env)).status, 405);
});

await test('worker: MCP handshake and tool list', async () => {
  const init = await (await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } })).json();
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.ok(init.result.capabilities.tools);
  const note = await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(note.status, 202);
  const list = await (await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  assert.deepEqual(list.result.tools.map((t) => t.name).sort(), ['get_status', 'list_jobs', 'plan_video', 'publish', 'start_video']);
  const unknown = await (await mcp({ jsonrpc: '2.0', id: 3, method: 'nope' })).json();
  assert.equal(unknown.error.code, -32601);
});

let jobId;
await test('worker: plan_video and start_video', async () => {
  const plan = await call('plan_video', { title: 'T', script: sampleScript });
  assert.match(plan.content[0].text, /3 scenes/);
  const bad = await call('start_video', { title: 'T' });
  assert.equal(bad.isError, true);
  const r = await call('start_video', { title: 'My Video', script: sampleScript, draft: true });
  assert.ok(!r.isError, r.content?.[0]?.text);
  jobId = r.content[0].text.match(/job (\w+)/)[1];
  const gh = calls.find((c) => c.url.includes('/actions/workflows/render.yml/dispatches'));
  assert.ok(gh && JSON.parse(gh.opts.body).inputs.job_id === jobId);
  assert.ok(kv.has(`spec:${jobId}`));
});

await test('worker: spec + callbacks + status + publish', async () => {
  const unauth = await handle(new Request(`https://w.test/jobs/${jobId}/spec`), env);
  assert.equal(unauth.status, 401);
  const spec = await handle(new Request(`https://w.test/jobs/${jobId}/spec`, { headers: { Authorization: 'Bearer cb-secret' } }), env);
  assert.equal((await spec.json()).title, 'My Video');
  const cb = (body) => handle(new Request(`https://w.test/callback/${jobId}`, { method: 'POST', headers: { Authorization: 'Bearer cb-secret' }, body: JSON.stringify(body) }), env);
  assert.equal((await cb({ status: 'rendering', message: '3 scenes' })).status, 200);
  assert.equal((await cb({ status: 'bogus' })).status, 400);
  assert.match((await call('get_status', { job_id: jobId })).content[0].text, /rendering/);
  const early = await call('publish', { job_id: jobId });
  assert.equal(early.isError, true);
  assert.equal((await cb({ status: 'uploaded', video_id: 'abc123XYZ_-', duration_sec: 600 })).status, 200);
  assert.equal((await cb({ status: 'rendering' })).status, 200); // late message must not overwrite
  assert.match((await call('get_status', { job_id: jobId })).content[0].text, /uploaded[\s\S]*youtu\.be\/abc123XYZ_-/);
  const pub = await call('publish', { job_id: jobId, visibility: 'public' });
  assert.ok(!pub.isError, pub.content?.[0]?.text);
  const put = calls.filter((c) => c.opts.method === 'PUT').pop();
  const sent = JSON.parse(put.opts.body);
  assert.equal(sent.status.privacyStatus, 'public');
  assert.equal(sent.status.selfDeclaredMadeForKids, false); // existing fields preserved
  const sched = await call('publish', { job_id: jobId, publish_at: '2030-01-01T10:00:00Z' });
  assert.ok(!sched.isError);
  const sentS = JSON.parse(calls.filter((c) => c.opts.method === 'PUT').pop().opts.body);
  assert.equal(sentS.status.privacyStatus, 'private');
  assert.ok(sentS.status.publishAt.startsWith('2030-01-01'));
  assert.match((await call('list_jobs', {})).content[0].text, /My Video/);
});

// ---- Pipeline glue end to end (stub renderer: no Chrome needed) ----
await test('pipeline: plan -> render chunks -> stitch (stub renderer, mock voice)', () => {
  rmSync('out-test', { recursive: true, force: true });
  mkdirSync('out-test', { recursive: true });
  const env2 = { ...process.env, TTS_ENGINE: 'mock', RENDER_STUB: '1' };
  const run = (args) => { const r = spawnSync('node', args, { env: env2, encoding: 'utf8' }); assert.equal(r.status, 0, `${args.join(' ')}\n${r.stdout}\n${r.stderr}`); return r.stdout; };
  const spec = JSON.parse(readFileSync('examples/sample-spec.json', 'utf8'));
  spec.options.draft = false;
  writeFileSync('out-test/spec.json', JSON.stringify(spec));
  run(['scripts/plan.mjs', '--spec', 'out-test/spec.json', '--out', 'out-test/plan.json']);
  const plan = JSON.parse(readFileSync('out-test/plan.json', 'utf8'));
  plan.chunks.forEach((_, i) => run(['scripts/render-chunk.mjs', '--plan', 'out-test/plan.json', '--chunk', String(i), '--out', 'out-test/chunks']));
  run(['scripts/stitch.mjs', '--plan', 'out-test/plan.json', '--in', 'out-test/chunks', '--out', 'out-test/final']);
  assert.ok(existsSync('out-test/final/final.mp4') && existsSync('out-test/final/thumb.jpg'));
  const meta = JSON.parse(readFileSync('out-test/final/meta.json', 'utf8'));
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'out-test/final/final.mp4'], { encoding: 'utf8' });
  const dur = parseFloat(probe.stdout);
  assert.ok(Math.abs(dur - meta.durationSec) < 1.5, `duration ${dur} vs ${meta.durationSec}`);
  const props = JSON.parse(readFileSync('out-test/chunks/props-s01.json', 'utf8')).scene;
  assert.equal(props.mouth.length, props.durationInFrames);
  assert.equal(props.beats[props.beats.length - 1].endFrame, props.durationInFrames);
});

rmSync('out-test', { recursive: true, force: true });
for (const f of existsSync('remotion/public/audio') ? readdirSync('remotion/public/audio') : []) if (f.endsWith('.wav')) rmSync(`remotion/public/audio/${f}`);
console.log(`\n${passed} tests passed${process.exitCode ? ' (with failures)' : ''}`);
