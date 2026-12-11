import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { report } from './report.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const plan = JSON.parse(readFileSync(arg('plan', 'plan.json'), 'utf8'));
const dir = path.resolve(arg('dir', 'final'));
const meta = JSON.parse(readFileSync(path.join(dir, 'meta.json'), 'utf8'));
const { YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN } = process.env;

try {
  if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) throw new Error('YouTube secrets are missing');
  await report(plan.job_id, 'uploading', { message: 'Uploading to YouTube as private' });

  const tr = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: YT_CLIENT_ID, client_secret: YT_CLIENT_SECRET, refresh_token: YT_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  const tj = await tr.json();
  if (!tr.ok) throw new Error(`Token refresh failed: ${tj.error_description || tj.error}`);
  const auth = { Authorization: `Bearer ${tj.access_token}` };

  const video = readFileSync(path.join(dir, 'final.mp4'));
  const status = { privacyStatus: 'private', selfDeclaredMadeForKids: false };
  if (process.env.YT_SYNTHETIC_FLAG === '1') status.containsSyntheticMedia = true; // opt-in: only if your API access supports it
  const body = { snippet: { title: meta.title, description: meta.description.slice(0, 4900), tags: meta.tags, categoryId: process.env.YT_CATEGORY_ID || '24' }, status };

  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(video.length), 'X-Upload-Content-Type': 'video/mp4' },
    body: JSON.stringify(body),
  });
  if (!init.ok) throw new Error(`Upload init failed: HTTP ${init.status} ${await init.text()}`);
  const loc = init.headers.get('location');
  if (!loc) throw new Error('No upload location returned');

  let res, lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      res = await fetch(loc, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: video });
      if (res.ok) break;
      lastErr = new Error(`Upload failed: HTTP ${res.status} ${await res.text()}`);
      if (res.status < 500) break;
    } catch (e) { lastErr = e; }
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  if (!res || !res.ok) throw lastErr || new Error('Upload failed');
  const vid = await res.json();

  const thumb = path.join(dir, 'thumb.jpg');
  if (existsSync(thumb)) {
    const t = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${vid.id}&uploadType=media`, { method: 'POST', headers: { ...auth, 'Content-Type': 'image/jpeg' }, body: readFileSync(thumb) });
    if (!t.ok) console.warn(`Thumbnail not set (HTTP ${t.status}). Custom thumbnails need a verified channel.`);
  }
  await report(plan.job_id, 'uploaded', { video_id: vid.id, url: `https://youtu.be/${vid.id}`, message: 'Private upload ready for review', duration_sec: Math.round(meta.durationSec) });
  console.log(`Uploaded: https://youtu.be/${vid.id}`);
} catch (e) {
  console.error(e);
  await report(plan.job_id, 'failed', { message: `Upload failed: ${e.message}` });
  process.exit(1);
}
