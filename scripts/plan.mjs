import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { buildPlan, summarizePlan } from '../shared/plan.mjs';
import { report } from './report.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : undefined; };
const jobId = arg('job-id'), specFile = arg('spec'), out = arg('out') || 'plan.json';

try {
  let spec;
  if (specFile) spec = JSON.parse(readFileSync(specFile, 'utf8'));
  else {
    const r = await fetch(`${process.env.CALLBACK_URL.replace(/\/+$/, '')}/jobs/${jobId}/spec`, { headers: { Authorization: `Bearer ${process.env.CALLBACK_TOKEN}` } });
    if (!r.ok) throw new Error(`Could not fetch job spec: HTTP ${r.status}`);
    spec = await r.json();
  }
  spec.job_id = spec.job_id || jobId;
  const plan = buildPlan(spec);
  writeFileSync(out, JSON.stringify(plan));
  console.log(summarizePlan(plan));
  const matrix = JSON.stringify({ include: plan.chunks.map((_, chunk) => ({ chunk })) });
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${matrix}\n`);
  await report(plan.job_id, 'rendering', { message: `${plan.scenes.length} scenes in ${plan.chunks.length} parallel jobs`, scenes_total: plan.scenes.length });
} catch (e) {
  console.error(e);
  await report(jobId, 'failed', { message: `Planning failed: ${e.message}` });
  process.exit(1);
}
