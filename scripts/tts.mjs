import { spawnSync } from 'node:child_process';
import { writeWav } from './lib/wav.mjs';

// Engines: piper (default, free, offline) or mock (silent-ish test tones, for dry runs only)
export function synthesize(text, outWav) {
  const engine = process.env.TTS_ENGINE || 'piper';
  if (engine === 'mock') return mockTts(text, outWav);
  const bin = process.env.PIPER_BIN || '.piper/piper/piper';
  const model = process.env.PIPER_MODEL || '.piper/voice.onnx';
  const args = ['--model', model, '--output_file', outWav, '--length_scale', process.env.PIPER_LENGTH_SCALE || '1.0'];
  const r = spawnSync(bin, args, { input: text.replace(/\s+/g, ' ') + '\n', encoding: 'utf8' });
  if (r.error) throw new Error(`Piper failed to start (${bin}): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`Piper exited ${r.status}: ${r.stderr}`);
}

function mockTts(text, outWav) {
  const sr = 22050, words = text.split(/\s+/).filter(Boolean);
  const out = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const w of words) {
    const n = Math.floor(sr * (0.18 + 0.03 * Math.min(w.length, 10)));
    for (let i = 0; i < n; i++) out.push(Math.sin((2 * Math.PI * 170 * i) / sr) * Math.sin((Math.PI * i) / n) * (0.35 + 0.2 * rnd()));
    const gap = Math.floor(sr * (/[.!?]$/.test(w) ? 0.45 : /[,;:]$/.test(w) ? 0.22 : 0.05));
    for (let i = 0; i < gap; i++) out.push(0);
  }
  writeWav(outWav, Float32Array.from(out), sr);
}
