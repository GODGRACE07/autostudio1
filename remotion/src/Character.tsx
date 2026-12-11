import React from 'react';
import { Emotion, Palette } from './types';

export const DEFAULT_PALETTE: Palette = { skin: '#f1c9a5', hair: '#2b1d16', shirt: '#3b6fd8' };

const BROWS: Record<Emotion, { l: number; r: number; y: number; ly?: number }> = {
  neutral: { l: 0, r: 0, y: 0 }, happy: { l: -6, r: 6, y: -4 }, sad: { l: -14, r: 14, y: 0 },
  angry: { l: 16, r: -16, y: 4 }, shock: { l: 0, r: 0, y: -18 }, think: { l: -6, r: 0, y: -2, ly: -12 },
};
const CLOSED_MOUTH: Record<Emotion, string> = {
  neutral: 'M -30 80 Q 0 88 30 80', happy: 'M -40 70 Q 0 108 40 70', sad: 'M -34 92 Q 0 66 34 92',
  angry: 'M -34 86 Q 0 72 34 86', shock: '', think: 'M -24 84 L 26 78',
};

interface Props {
  frame: number; fps: number; emotion: Emotion; mouth: number;
  gesture: number; gestureSide: 'L' | 'R'; seed: number; palette?: Palette;
}

export const Character: React.FC<Props> = ({ frame, fps, emotion, mouth, gesture, gestureSide, seed, palette }) => {
  const c = palette || DEFAULT_PALETTE;
  const t = frame / fps;
  const bob = Math.sin(t * Math.PI * 2 * 0.35) * 5;
  const tilt = Math.sin(t * Math.PI * 2 * 0.18 + seed) * 1.6 + (emotion === 'sad' ? 5 : emotion === 'think' ? -5 : 0);
  const cycle = 100 + (seed % 37), p = (frame + seed * 7) % cycle;
  const blink = p < 6 ? 1 - Math.sin((p / 6) * Math.PI) : 1;
  const eyeY = Math.max(0.08, blink) * (emotion === 'shock' ? 1.3 : 1);
  const look = Math.sin(t * 0.7 + seed) * 5;
  const brow = BROWS[emotion];
  const rArm = -5 - 115 * (gestureSide === 'R' ? gesture : 0) + Math.sin(t * 1.3) * 1.5;
  const lArm = 5 + 115 * (gestureSide === 'L' ? gesture : 0) + Math.sin(t * 1.1 + 1) * 1.5;

  const Arm: React.FC<{ x: number; rot: number }> = ({ x, rot }) => (
    <g transform={`translate(${x},40) rotate(${rot})`}>
      <rect x={-44} y={-30} width={88} height={330} rx={44} fill={c.shirt} />
      <circle cy={318} r={44} fill={c.skin} />
    </g>
  );

  const open = emotion === 'shock' && mouth === 0 ? 2 : mouth;
  let mouthEl: React.ReactNode;
  if (open === 0) {
    mouthEl = CLOSED_MOUTH[emotion]
      ? <path d={CLOSED_MOUTH[emotion]} stroke="#7a3b3b" strokeWidth={7} strokeLinecap="round" fill="none" />
      : <ellipse cx={0} cy={86} rx={16} ry={22} fill="#5a1f2a" />;
  } else {
    const [rx, ry] = [[0, 0], [22, 9], [30, 20], [34, 30]][open];
    mouthEl = <g><ellipse cx={0} cy={82} rx={rx} ry={ry} fill="#5a1f2a" /><ellipse cx={0} cy={82 + ry * 0.5} rx={rx * 0.6} ry={ry * 0.4} fill="#d9606f" /></g>;
  }

  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0 }}>
      <ellipse cx={960} cy={1040} rx={330} ry={26} fill="#000" opacity={0.18} />
      <g transform={`translate(960,${610 + bob})`}>
        <Arm x={-215} rot={lArm} />
        <Arm x={215} rot={rArm} />
        <path d="M -230 520 L -230 130 Q -230 0 -110 -10 L 110 -10 Q 230 0 230 130 L 230 520 Z" fill={c.shirt} />
        <path d="M -62 -10 L 0 70 L 62 -10 Z" fill={c.skin} />
        <rect x={-46} y={-70} width={92} height={84} fill={c.skin} />
        <g transform={`translate(0,-170) rotate(${tilt})`}>
          <circle cx={-136} cy={10} r={26} fill={c.skin} /><circle cx={136} cy={10} r={26} fill={c.skin} />
          <ellipse cx={0} cy={0} rx={136} ry={158} fill={c.skin} />
          <path d="M -146 -30 Q -160 -196 0 -200 Q 160 -196 146 -30 Q 118 -118 20 -128 Q -70 -124 -146 -30 Z" fill={c.hair} />
          {[-1, 1].map((s) => (
            <g key={s} transform={`translate(${s * 56},-6)`}>
              <ellipse rx={30} ry={24 * eyeY} fill="#fff" />
              <circle cx={look} cy={0} r={Math.min(12, 12 * eyeY + 2)} fill="#2a2a38" />
              <circle cx={look + 4} cy={-4} r={3.5 * eyeY} fill="#fff" />
            </g>
          ))}
          <g transform={`translate(-56,${-58 + brow.y + (brow.ly || 0)}) rotate(${brow.l})`}><line x1={-30} x2={30} stroke={c.hair} strokeWidth={9} strokeLinecap="round" /></g>
          <g transform={`translate(56,${-58 + brow.y}) rotate(${brow.r})`}><line x1={-30} x2={30} stroke={c.hair} strokeWidth={9} strokeLinecap="round" /></g>
          <path d="M -8 20 Q 0 44 12 38" stroke="#c99b78" strokeWidth={6} strokeLinecap="round" fill="none" />
          {emotion === 'happy' ? <><ellipse cx={-92} cy={52} rx={22} ry={12} fill="#f08a8a" opacity={0.45} /><ellipse cx={92} cy={52} rx={22} ry={12} fill="#f08a8a" opacity={0.45} /></> : null}
          {mouthEl}
        </g>
      </g>
    </svg>
  );
};
