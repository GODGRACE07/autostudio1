import { writeFileSync } from 'node:fs';

export function readWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Not a WAV file');
  let pos = 12, fmt = null, data = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    let size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    else if (id === 'data') { if (size === 0xffffffff || body + size > buf.length) size = buf.length - body; data = buf.subarray(body, body + size); break; }
    pos = body + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('Malformed WAV');
  if (fmt.format !== 1 || fmt.bits !== 16) throw new Error(`Unsupported WAV format (need 16-bit PCM, got format ${fmt.format}, ${fmt.bits} bit)`);
  const frames = Math.floor(data.length / (2 * fmt.channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < fmt.channels; c++) sum += data.readInt16LE((i * fmt.channels + c) * 2);
    samples[i] = sum / fmt.channels / 32768;
  }
  return { sampleRate: fmt.sampleRate, samples, durationSec: frames / fmt.sampleRate };
}

export function writeWav(path, samples, sampleRate = 22050) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
}

// Mouth-open level (0..3) for every video frame, from audio loudness.
export function mouthEnvelope(samples, sampleRate, fps, frames) {
  const win = sampleRate / fps;
  const rms = [];
  for (let f = 0; f < frames; f++) {
    const a = Math.floor(f * win), b = Math.min(samples.length, Math.floor((f + 1) * win));
    let s = 0;
    for (let i = a; i < b; i++) s += samples[i] * samples[i];
    rms.push(b > a ? Math.sqrt(s / (b - a)) : 0);
  }
  const sorted = rms.filter((v) => v > 0.002).sort((x, y) => x - y);
  const p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 1;
  const raw = rms.map((v) => { const r = v / p95; return r < 0.12 ? 0 : r < 0.4 ? 1 : r < 0.75 ? 2 : 3; });
  return raw.map((v, i) => { const t = [raw[i - 1] ?? v, v, raw[i + 1] ?? v].sort((x, y) => x - y); return t[1]; });
}
