// Shared planner: turns a script (or structured scenes) into a render plan.
// Used by BOTH the Cloudflare Worker (validation / plan_video) and the GitHub workflow (plan job).
export const FPS = 24;
export const BACKGROUNDS = ['room', 'city', 'night', 'office', 'outdoors', 'void'];
export const EMOTIONS = ['neutral', 'happy', 'sad', 'shock', 'angry', 'think'];
export const CAMERAS = ['wide', 'medium', 'close', 'panL', 'panR'];
const CAMERA_CYCLE = ['medium', 'close', 'medium', 'panL', 'close', 'panR', 'wide', 'close'];
export const LIMITS = { maxWords: 6500, maxScenes: 80, maxScriptChars: 60000, maxChunks: 12 };

const BG_WORDS = {
  office: /\b(office|desk|boss|meeting|work|company|manager|cubicle)\b/i,
  night: /\b(night|midnight|dark|dream|moon|stars?|sleep)\b/i,
  city: /\b(city|street|crowd|traffic|downtown|bus|train|market)\b/i,
  room: /\b(room|home|house|kitchen|bed|apartment|sofa|door|inside)\b/i,
  outdoors: /\b(forest|mountain|field|beach|sun|river|road|garden|sky|outside)\b/i,
};
const EMO_WORDS = {
  shock: /\b(suddenly|gasp|shock|impossible|stunned|scream|unbelievable)\b/i,
  sad: /\b(sad|cry|cried|alone|lost|grief|tears|miss|lonely)\b/i,
  angry: /\b(angry|furious|rage|hate|yell|shout)\b/i,
  happy: /\b(smile|happy|laugh|win|won|joy|hug|proud|celebrate)\b/i,
  think: /\b(wonder|why|how|maybe|imagine|what if|think)\b/i,
};

export const wordCount = (s) => (String(s).match(/\S+/g) || []).length;

export function guessBackground(text, idx = 0) {
  for (const [k, re] of Object.entries(BG_WORDS)) if (re.test(text)) return k;
  return BACKGROUNDS[idx % 5];
}
export function guessEmotion(text, fallback = 'neutral') {
  for (const [k, re] of Object.entries(EMO_WORDS)) if (re.test(text)) return k;
  return fallback;
}

function parseVisual(str) {
  const out = {};
  for (const raw of String(str).split(',')) {
    const t = raw.trim().toLowerCase();
    if (!t) continue;
    if (BACKGROUNDS.includes(t)) out.background = t;
    else if (EMOTIONS.includes(t)) out.emotion = t;
    else {
      const bg = guessBackground(t, -1);
      if (bg && BG_WORDS[bg] && BG_WORDS[bg].test(t)) out.background = bg;
      else { const em = guessEmotion(t, null); if (em) out.emotion = em; }
    }
  }
  return out;
}

export function splitSentences(text) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts = clean.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/g) || [clean];
  return parts.map((s) => s.trim()).filter(Boolean);
}

function splitLong(s) {
  const words = s.split(' ');
  if (words.length <= 26) return [s];
  const mid = Math.floor(words.length / 2);
  let best = -1, bestDist = 1e9;
  words.forEach((w, i) => { if (/[,;:]$/.test(w) && Math.abs(i - mid) < bestDist) { best = i; bestDist = Math.abs(i - mid); } });
  const cut = best >= 0 ? best + 1 : mid;
  return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
}

export function splitBeatTexts(text) {
  const out = [];
  let buf = '';
  for (const s of splitSentences(text)) {
    buf = buf ? `${buf} ${s}` : s;
    if (wordCount(buf) >= 9) { out.push(...splitLong(buf)); buf = ''; }
  }
  if (buf) { if (out.length && wordCount(buf) < 5) out[out.length - 1] += ` ${buf}`; else out.push(buf); }
  return out;
}

function parseScript(script) {
  const paras = [];
  let explicit = false;
  let cur = { title: null, visual: null, pause: 0, paras: [] };
  const segments = [];
  let buf = [];
  let pendingVisual = null, pendingPause = 0;
  const flush = () => {
    if (buf.length) { paras.push({ text: buf.join(' '), visual: pendingVisual, pause: pendingPause }); cur.paras.push(paras[paras.length - 1]); buf = []; pendingVisual = null; pendingPause = 0; }
  };
  for (const line of String(script).replace(/\r/g, '').split('\n')) {
    const t = line.trim();
    let m;
    if ((m = t.match(/^\[SCENE(?::\s*(.*))?\]$/i))) {
      flush(); explicit = true;
      if (cur.paras.length) segments.push(cur);
      cur = { title: (m[1] || '').trim() || null, visual: null, pause: 0, paras: [] };
    } else if ((m = t.match(/^\[VISUAL:\s*(.*)\]$/i))) {
      if (explicit && !cur.paras.length && !buf.length) cur.visual = parseVisual(m[1]);
      else { flush(); pendingVisual = parseVisual(m[1]); }
    } else if ((m = t.match(/^\[PAUSE\s*([\d.]+)\s*s?\]$/i))) {
      flush(); pendingPause += Math.min(10, parseFloat(m[1]) || 0);
      if (cur.paras.length) cur.paras[cur.paras.length - 1].pause += pendingPause, (pendingPause = 0);
    } else if (!t) flush();
    else buf.push(t);
  }
  flush();
  if (cur.paras.length) segments.push(cur);
  return { explicit, segments, paras };
}

function fromScript(script, target = 100) {
  const { explicit, segments, paras } = parseScript(script);
  const scenes = [];
  if (explicit) {
    for (const s of segments) {
      scenes.push({
        title: s.title,
        text: s.paras.map((p) => p.text).join(' '),
        ...(s.visual || s.paras.find((p) => p.visual)?.visual || {}),
        pauseAfterSec: s.paras.reduce((a, p) => a + (p.pause || 0), 0),
      });
    }
  } else {
    let group = [];
    const emit = () => {
      if (!group.length) return;
      scenes.push({
        title: null,
        text: group.map((p) => p.text).join(' '),
        ...(group.find((p) => p.visual)?.visual || {}),
        pauseAfterSec: group.reduce((a, p) => a + (p.pause || 0), 0),
      });
      group = [];
    };
    for (const p of paras) {
      group.push(p);
      if (wordCount(group.map((g) => g.text).join(' ')) >= target) emit();
    }
    emit();
  }
  return scenes;
}

function normalizeScenes(raw) {
  if (raw.length > LIMITS.maxScenes) throw new Error(`Too many scenes (max ${LIMITS.maxScenes})`);
  let cam = 0;
  const scenes = raw.map((r, i) => {
    let text = typeof r.text === 'string' ? r.text.trim() : '';
    if (Array.isArray(r.beats) && r.beats.length) text = r.beats.map((b) => String(b.text || '').trim()).join(' ').trim();
    if (!text) throw new Error(`Scene ${i + 1} has no text`);
    const background = BACKGROUNDS.includes(r.background) ? r.background : guessBackground(text, i);
    const emotion = EMOTIONS.includes(r.emotion) ? r.emotion : guessEmotion(text);
    const beatTexts = Array.isArray(r.beats) && r.beats.length ? r.beats.map((b) => String(b.text || '').trim()).filter(Boolean) : splitBeatTexts(text);
    const beats = beatTexts.map((bt, bi) => {
      const src = Array.isArray(r.beats) ? r.beats[bi] || {} : {};
      return {
        text: bt,
        emotion: EMOTIONS.includes(src.emotion) ? src.emotion : guessEmotion(bt, emotion),
        camera: CAMERAS.includes(src.camera) ? src.camera : bi === 0 ? 'wide' : CAMERA_CYCLE[cam++ % CAMERA_CYCLE.length],
      };
    });
    const scene = {
      id: `s${String(i + 1).padStart(2, '0')}`,
      title: String(r.title || `Part ${i + 1}`).slice(0, 80),
      text, background, emotion, beats,
      pauseAfterSec: Math.max(0, Math.min(10, Number(r.pauseAfterSec ?? r.pause ?? 0) || 0)),
    };
    if (typeof r.backgroundImage === 'string' && /^[\w./-]+$/.test(r.backgroundImage) && !r.backgroundImage.includes('..')) scene.backgroundImage = r.backgroundImage;
    if (r.overlay && typeof r.overlay.text === 'string') scene.overlay = { text: r.overlay.text.slice(0, 40) };
    return scene;
  });
  return scenes;
}

export function chunkIndexes(n, maxChunks = LIMITS.maxChunks) {
  const chunks = Math.max(1, Math.min(maxChunks, n));
  const size = Math.ceil(n / chunks);
  const out = [];
  for (let i = 0; i < n; i += size) out.push(Array.from({ length: Math.min(size, n - i) }, (_, k) => i + k));
  return out;
}

export function buildPlan(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('spec must be an object');
  const title = String(spec.title || '').trim();
  if (!title) throw new Error('title is required');
  let raw;
  if (Array.isArray(spec.scenes) && spec.scenes.length) raw = spec.scenes;
  else if (typeof spec.script === 'string' && spec.script.trim()) {
    if (spec.script.length > LIMITS.maxScriptChars) throw new Error('Script too long');
    raw = fromScript(spec.script);
  } else throw new Error('Provide either script or scenes');
  const scenes = normalizeScenes(raw);
  const words = scenes.reduce((a, s) => a + wordCount(s.text), 0);
  if (words > LIMITS.maxWords) throw new Error(`Script too long: ${words} words (max ${LIMITS.maxWords})`);
  return {
    job_id: spec.job_id || null,
    title: title.slice(0, 95),
    fps: FPS, width: 1920, height: 1080,
    scenes,
    chunks: chunkIndexes(scenes.length),
    words,
    est_minutes: Math.round((words / 150 + scenes.reduce((a, s) => a + s.pauseAfterSec, 0) / 60) * 10) / 10,
    description: typeof spec.description === 'string' ? spec.description.slice(0, 4000) : '',
    tags: Array.isArray(spec.tags) ? spec.tags.map(String).slice(0, 15) : [],
    options: { draft: !!(spec.options && spec.options.draft) },
  };
}

export function summarizePlan(plan) {
  const lines = [`Plan for "${plan.title}": ${plan.scenes.length} scenes, ${plan.words} words, about ${plan.est_minutes} min, ${plan.chunks.length} parallel render jobs.`];
  for (const s of plan.scenes) lines.push(`${s.id} | ${s.title} | ${wordCount(s.text)}w | ${s.background}/${s.emotion} | ${s.beats.length} beats`);
  return lines.join('\n');
}
