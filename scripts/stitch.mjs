import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { makeChapters } from '../shared/timing.mjs';
import { report } from './report.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const plan = JSON.parse(readFileSync(arg('plan', 'plan.json'), 'utf8'));
const inDir = path.resolve(arg('in', 'chunks'));
const outDir = path.resolve(arg('out', 'final'));
mkdirSync(outDir, { recursive: true });
const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit' });

await report(plan.job_id, 'stitching', { message: 'Joining scenes' });

const metas = plan.scenes.map((s) => {
  const mp4 = path.join(inDir, `${s.id}.mp4`), js = path.join(inDir, `${s.id}.json`);
  if (!existsSync(mp4) || !existsSync(js)) throw new Error(`Missing rendered scene ${s.id}`);
  return { ...JSON.parse(readFileSync(js, 'utf8')), mp4 };
});

const list = path.join(outDir, 'list.txt');
writeFileSync(list, metas.map((m) => `file '${m.mp4.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
const joined = path.join(outDir, 'joined.mp4');
let r = run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined]);
if (r.status !== 0) {
  console.warn('Stream copy failed, re-encoding...');
  r = run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', joined]);
  if (r.status !== 0) throw new Error('Joining scenes failed');
}

// Optional music (ducked under narration) + loudness normalisation. Video stream is copied untouched.
const musicDir = path.resolve('assets/music');
const music = process.env.MUSIC_FILE || (existsSync(musicDir) ? readdirSync(musicDir).filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f)).map((f) => path.join(musicDir, f))[0] : null);
const final = path.join(outDir, 'final.mp4');
const loud = 'loudnorm=I=-16:TP=-1.5:LRA=11';
if (music) {
  console.log(`Mixing music: ${music}`);
  r = run('ffmpeg', ['-y', '-loglevel', 'error', '-i', joined, '-stream_loop', '-1', '-i', music, '-filter_complex',
    `[0:a]asplit=2[n1][n2];[1:a]volume=0.3[mus];[mus][n1]sidechaincompress=threshold=0.03:ratio=12:attack=15:release=600[duck];[n2][duck]amix=inputs=2:duration=first:normalize=0[mix];[mix]${loud}[a]`,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', final]);
} else {
  r = run('ffmpeg', ['-y', '-loglevel', 'error', '-i', joined, '-af', loud, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', final]);
}
if (r.status !== 0) throw new Error('Final audio pass failed');

run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '2', '-i', final, '-frames:v', '1', '-q:v', '3', path.join(outDir, 'thumb.jpg')]);

const durationSec = metas.reduce((a, m) => a + m.durationSec, 0);
const chapters = makeChapters(metas.map((m) => ({ title: m.title, durationSec: m.durationSec })));
const description = [plan.description, chapters.join('\n'), process.env.DESCRIPTION_FOOTER || ''].filter(Boolean).join('\n\n');
writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify({ title: plan.title, description, tags: plan.tags, durationSec, chapters }, null, 2));
console.log(`Final video: ${final} (${Math.round(durationSec)}s, ${chapters.length} chapters)`);
