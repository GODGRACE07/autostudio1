// Posts job progress to the Worker. Silently does nothing when no callback is configured (local runs).
export async function report(jobId, status, extra = {}) {
  const base = process.env.CALLBACK_URL, token = process.env.CALLBACK_TOKEN;
  if (!base || !token || !jobId) { console.log(`[report:${status}] ${extra.message || ''}`); return; }
  try {
    const r = await fetch(`${base.replace(/\/+$/, '')}/callback/${jobId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, ...extra, run_url: process.env.RUN_URL || undefined }),
    });
    if (!r.ok) console.warn(`report failed: HTTP ${r.status}`);
  } catch (e) { console.warn('report failed:', e.message); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , jobId, status, ...msg] = process.argv;
  await report(jobId, status, { message: msg.join(' ') });
}
