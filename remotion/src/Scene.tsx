import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Background } from './Backgrounds';
import { Character } from './Character';
import { Beat, Camera, SceneProps, Word } from './types';

const CAMS: Record<Camera, { s: number; x: number; y: number }> = {
  wide: { s: 1, x: 0, y: 0 }, medium: { s: 1.22, x: 0, y: 20 }, close: { s: 1.75, x: 0, y: 40 },
  panL: { s: 1.25, x: 90, y: 20 }, panR: { s: 1.25, x: -90, y: 20 },
};
const ease = Easing.bezier(0.4, 0, 0.2, 1);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function beatIndex(frame: number, beats: Beat[]) {
  let idx = 0;
  for (let i = 0; i < beats.length; i++) if (frame >= beats[i].startFrame) idx = i;
  return idx;
}

function cameraAt(frame: number, beats: Beat[], fps: number) {
  const i = beatIndex(frame, beats);
  const cur = CAMS[beats[i]?.camera || 'wide'], prev = i > 0 ? CAMS[beats[i - 1].camera] : cur;
  const local = frame - (beats[i]?.startFrame || 0);
  const k = interpolate(local, [0, 14], [0, 1], { ...clamp, easing: ease });
  const drift = 1 + (local / fps) * 0.012; // slow push-in during every beat
  return { s: (prev.s + (cur.s - prev.s) * k) * drift, x: prev.x + (cur.x - prev.x) * k, y: prev.y + (cur.y - prev.y) * k };
}

function phrases(words: Word[]) {
  const out: { words: Word[]; start: number }[] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= 6 || /[.!?,;:]$/.test(w.word)) { out.push({ words: cur, start: cur[0].start }); cur = []; }
  }
  if (cur.length) out.push({ words: cur, start: cur[0].start });
  return out;
}

export const SceneComp: React.FC<SceneProps> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const seed = useMemo(() => [...scene.id].reduce((a, ch) => a + ch.charCodeAt(0), 0), [scene.id]);
  const ph = useMemo(() => phrases(scene.words), [scene.words]);

  const bi = beatIndex(frame, scene.beats);
  const beat = scene.beats[bi];
  const cam = cameraAt(frame, scene.beats, fps);
  const local = frame - (beat?.startFrame || 0), len = Math.max(1, (beat?.endFrame || 1) - (beat?.startFrame || 0));
  const raise = bi % 3 === 1 ? Math.min(1, Math.min(local, len - local) / 8) : 0;
  const gesture = interpolate(raise, [0, 1], [0, 1], { ...clamp, easing: ease });
  const fade = Math.min(interpolate(frame, [0, 5], [0, 1], clamp), interpolate(frame, [durationInFrames - 5, durationInFrames], [1, 0], clamp));

  const pi = ph.reduce((a, p, i) => (frame >= p.start ? i : a), -1);
  const phrase = pi >= 0 && frame <= (scene.words[scene.words.length - 1]?.end ?? 0) + 6 ? ph[pi] : null;

  const titleIn = interpolate(frame, [4, 18], [-420, 0], { ...clamp, easing: ease });
  const titleOut = interpolate(frame, [fps * 3, fps * 3 + 12], [0, -420], { ...clamp, easing: ease });
  const ovScale = interpolate(frame, [6, 20], [0.6, 1], { ...clamp, easing: Easing.out(Easing.back(1.8)) });
  const ovOpacity = Math.min(interpolate(frame, [6, 14], [0, 1], clamp), interpolate(frame, [fps * 3, fps * 3 + 10], [1, 0], clamp));

  return (
    <AbsoluteFill style={{ background: '#000', opacity: fade }}>
      <AbsoluteFill style={{ transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`, transformOrigin: '960px 470px' }}>
        <Background kind={scene.background} frame={frame} fps={fps} image={scene.backgroundImage} />
        <Character frame={frame} fps={fps} emotion={beat?.emotion || scene.emotion} mouth={scene.mouth[frame] ?? 0}
          gesture={gesture} gestureSide={bi % 2 ? 'R' : 'L'} seed={seed} palette={scene.palette} />
      </AbsoluteFill>

      {scene.showTitle && (
        <div style={{ position: 'absolute', left: 0, top: 70, transform: `translateX(${frame < fps * 3 ? titleIn : titleOut}px)`, background: 'rgba(0,0,0,0.65)', color: '#fff', padding: '16px 40px 16px 56px', fontFamily: 'Arial, Helvetica, sans-serif', fontWeight: 800, fontSize: 44, letterSpacing: 3, textTransform: 'uppercase', borderRight: '8px solid #ffcc33' }}>
          {scene.title}
        </div>
      )}
      {scene.overlay && (
        <div style={{ position: 'absolute', top: 150, right: 80, textAlign: 'right', opacity: ovOpacity, transform: `scale(${ovScale})`, color: '#fff', fontFamily: 'Arial Black, Arial, sans-serif', fontWeight: 900, fontSize: 120, textShadow: '0 8px 30px rgba(0,0,0,0.65), 0 0 6px #000' }}>
          {scene.overlay.text}
        </div>
      )}
      {phrase && (
        <div style={{ position: 'absolute', bottom: 70, width: '100%', textAlign: 'center', fontFamily: 'Arial, Helvetica, sans-serif', fontWeight: 800, fontSize: 64, padding: '0 120px', boxSizing: 'border-box' }}>
          {phrase.words.map((w, i) => (
            <span key={i} style={{ color: frame >= w.start && frame < w.end ? '#ffd23f' : '#fff', textShadow: '0 4px 14px rgba(0,0,0,0.9), 0 0 4px #000', marginRight: 16 }}>{w.word}</span>
          ))}
        </div>
      )}
      {scene.audioFile ? <Audio src={staticFile(scene.audioFile)} /> : null}
    </AbsoluteFill>
  );
};

