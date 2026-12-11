import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { synthesize } from './tts.mjs';
import { readWav, mouthEnvelope } from './lib/wav.mjs';
import { splitFrames, wordTimings } from '../shared/timing.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const planFile = path.resolve(arg('plan', 'plan.json'));
const chunk = Number(arg('chunk', '0'));
const outDir = path.resolve(arg('out', 'out'));
mkdirSync(outDir, { recursive: true });
mkdirSync(path.join(root, 'remotion/public/audio'), { recursive: true });

const plan = JSON.parse(readFileSync(planFile, 'utf8'));
const idxs = plan.chunks[chunk];
if (!idxs) throw new Error(`No chunk ${chunk} in plan`);
const fps = plan.fps, PAD = Math.round(0.5 * fps), draft = !!plan.options.draft;

for (const idx of idxs) {
  const sc = plan.scenes[idx];
  const wav = path.join(root, `remotion/public/audio/${sc.id}.wav`);
  console.log(`== ${sc.id} "${sc.title}"`);
  synthesize(sc.text, wav);
  const { samples, sampleRate, durationSec } = readWav(readFileSync(wav));
  const audioFrames = Math.ceil(durationSec * fps);
  const total = audioFrames + PAD + Math.round(sc.pauseAfterSec * fps);
  const mouth = mouthEnvelope(samples, sampleRate, fps, total);
  const beatRanges = splitFrames(sc.beats.map((b) => b.text), audioFrames);
  const beats = sc.beats.map((b, i) => ({ ...b, startFrame: beatRanges[i].start, endFrame: i === sc.beats.length - 1 ? total : beatRanges[i].end }));
  const scene = {
    id: sc.id, title: sc.title, background: sc.background, backgroundImage: sc.backgroundImage, emotion: sc.emotion,
    durationInFrames: total, audioFile: `audio/${sc.id}.wav`, mouth, beats, words: wordTimings(sc.text, audioFrames),
    overlay: sc.overlay, showTitle: true,
  };
  const propsFile = path.join(outDir, `props-${sc.id}.json`);
  writeFileSync(propsFile, JSON.stringify({ scene }));
  const mp4 = path.join(outDir, `${sc.id}.mp4`);

  if (process.env.RENDER_STUB === '1') {
    // Test mode: no Remotion/Chrome, just a flat-colour clip with the narration, same codec settings.
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x203040:s=${draft ? '960x540' : '1920x1080'}:r=${fps}`, '-i', wav,
      '-af', 'apad', '-t', String(total / fps), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', mp4], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('ffmpeg stub render failed');
  } else {
    const conc = String(Math.max(1, Math.min(os.cpus().length, 8)));
    const args = ['--no-install', 'remotion', 'render', 'src/index.ts', 'Scene', mp4, `--props=${propsFile}`, `--concurrency=${conc}`, '--log=warn',
      ...(draft ? ['--scale=0.5', '--crf=32'] : ['--crf=20'])];
    const r = spawnSync('npx', args, { cwd: path.join(root, 'remotion'), stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`Remotion render failed for ${sc.id}`);
  }
  writeFileSync(path.join(outDir, `${sc.id}.json`), JSON.stringify({ id: sc.id, title: sc.title, durationFrames: total, durationSec: total / fps }));
}
console.log(`chunk ${chunk} done`);
