let cached = { token: null, exp: 0 };

async function accessToken(env) {
  if (cached.token && Date.now() < cached.exp - 60000) return cached.token;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.YT_CLIENT_ID, client_secret: env.YT_CLIENT_SECRET, refresh_token: env.YT_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`YouTube token refresh failed: ${j.error_description || j.error}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

// visibility: 'public' | 'unlisted' | 'private'. publishAt (ISO string) schedules a private video.
export async function setVisibility(env, videoId, visibility, publishAt) {
  if (!env.YT_CLIENT_ID || !env.YT_CLIENT_SECRET || !env.YT_REFRESH_TOKEN) throw new Error('YouTube secrets are not configured on the Worker');
  const token = await accessToken(env);
  const h = { Authorization: `Bearer ${token}` };
  const g = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(videoId)}`, { headers: h });
  const gj = await g.json();
  if (!g.ok || !gj.items || !gj.items.length) throw new Error(`Video not found or not readable (HTTP ${g.status})`);
  const status = { ...gj.items[0].status };
  if (publishAt) { status.privacyStatus = 'private'; status.publishAt = new Date(publishAt).toISOString(); }
  else { status.privacyStatus = visibility; delete status.publishAt; }
  const u = await fetch('https://www.googleapis.com/youtube/v3/videos?part=status', {
    method: 'PUT', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: videoId, status }),
  });
  const uj = await u.json();
  if (!u.ok) throw new Error(`YouTube update failed: ${uj.error?.message || u.status}`);
  return uj.status;
}
