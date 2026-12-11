// Frame-timing helpers shared by the audio and render scripts.
const weight = (t) => t.length + (t.match(/[.!?]/g) || []).length * 6 + (t.match(/[,;:]/g) || []).length * 3;

// Split `total` frames across texts proportionally; returns [{start,end}]
export function splitFrames(texts, total, offset = 0) {
  const ws = texts.map(weight);
  const sum = ws.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return texts.map((_, i) => {
    const start = offset + Math.round((acc / sum) * total);
    acc += ws[i];
    const end = i === texts.length - 1 ? offset + total : offset + Math.round((acc / sum) * total);
    return { start, end };
  });
}

export function wordTimings(text, total, offset = 0) {
  const words = text.split(/\s+/).filter(Boolean);
  return splitFrames(words, total, offset).map((r, i) => ({ word: words[i], start: r.start, end: r.end }));
}

export function formatTime(sec) {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? `${h}:` : '') + `${mm}:${String(r).padStart(2, '0')}`;
}

// YouTube chapters: first at 0:00, at least 3, each at least 10s.
export function makeChapters(items) {
  const chapters = [];
  let t = 0, curStart = 0, curTitle = null, curLen = 0;
  for (const it of items) {
    if (curTitle === null) { curTitle = it.title; curStart = t; curLen = 0; }
    curLen += it.durationSec;
    t += it.durationSec;
    if (curLen >= 10) { chapters.push({ start: curStart, title: curTitle }); curTitle = null; }
  }
  if (curTitle !== null && chapters.length === 0) chapters.push({ start: curStart, title: curTitle });
  if (chapters.length < 3) return [];
  return chapters.map((c) => `${formatTime(c.start)} ${c.title}`);
}
