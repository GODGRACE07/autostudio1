import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';

const W = 1920, H = 1080;
const rng = (seed: number) => { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

const Buildings: React.FC<{ seed: number; color: string; base: number; minH: number; maxH: number; drift: number; windows?: string }> = ({ seed, color, base, minH, maxH, drift, windows }) => {
  const r = rng(seed);
  const items: React.ReactNode[] = [];
  let x = -200;
  while (x < W + 400) {
    const w = 90 + r() * 110, h = minH + r() * (maxH - minH);
    const wins: React.ReactNode[] = [];
    if (windows) {
      for (let row = 0; row < Math.floor(h / 46); row++)
        for (let col = 0; col < Math.floor(w / 34); col++)
          if (r() > 0.55) wins.push(<rect key={`${row}-${col}`} x={x + 10 + col * 34} y={base - h + 14 + row * 46} width={16} height={24} fill={windows} opacity={0.85} />);
    }
    items.push(<g key={items.length}><rect x={x} y={base - h} width={w} height={h} fill={color} />{wins}</g>);
    x += w + r() * 14;
  }
  return <g transform={`translate(${-drift},0)`}>{items}</g>;
};

const Stars: React.FC<{ t: number }> = ({ t }) => {
  const r = rng(99);
  return <g>{Array.from({ length: 70 }).map((_, i) => <circle key={i} cx={r() * W} cy={r() * 620} r={1 + r() * 2.2} fill="#fff" opacity={0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + r()) + i))} />)}</g>;
};

const Clouds: React.FC<{ t: number; color?: string }> = ({ t, color = '#ffffff' }) => {
  const r = rng(5);
  return <g opacity={0.9}>{Array.from({ length: 5 }).map((_, i) => {
    const x = ((r() * W + t * (8 + i * 3)) % (W + 500)) - 250, y = 90 + r() * 280, s = 0.8 + r() * 0.9;
    return <g key={i} transform={`translate(${x},${y}) scale(${s})`} fill={color}><ellipse cx={0} cy={0} rx={110} ry={34} /><ellipse cx={-50} cy={-22} rx={60} ry={34} /><ellipse cx={34} cy={-30} rx={70} ry={38} /></g>;
  })}</g>;
};

const Hills: React.FC<{ color: string; base: number; amp: number; phase: number; drift: number }> = ({ color, base, amp, phase, drift }) => {
  let d = `M -300 ${H} L -300 ${base}`;
  for (let x = -300; x <= W + 300; x += 60) d += ` L ${x} ${base + Math.sin((x + phase) / 260) * amp + Math.sin((x + phase) / 110) * amp * 0.4}`;
  d += ` L ${W + 300} ${H} Z`;
  return <path d={d} fill={color} transform={`translate(${-drift},0)`} />;
};

const Room: React.FC<{ t: number }> = ({ t }) => (
  <g>
    <defs>
      <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4dcc0" /><stop offset="1" stopColor="#dcb48a" /></linearGradient>
      <linearGradient id="winSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd0ff" /><stop offset="1" stopColor="#e9f7ff" /></linearGradient>
      <radialGradient id="lampGlow"><stop offset="0" stopColor="#ffe9a8" stopOpacity="0.8" /><stop offset="1" stopColor="#ffe9a8" stopOpacity="0" /></radialGradient>
    </defs>
    <rect width={W} height={H} fill="url(#wall)" />
    <rect y={800} width={W} height={280} fill="#9a6a45" />
    <rect y={790} width={W} height={20} fill="#fff2e2" />
    <g transform="translate(230,150)">
      <rect width={440} height={400} rx={10} fill="#fff6ea" />
      <rect x={20} y={20} width={400} height={360} fill="url(#winSky)" />
      <rect x={210} y={20} width={20} height={360} fill="#fff6ea" /><rect x={20} y={190} width={400} height={20} fill="#fff6ea" />
      <path d="M-30 -10 Q 40 200 -30 420 L 20 420 L 20 -10 Z" fill="#c4525e" /><path d="M470 -10 Q 400 200 470 420 L 420 420 L 420 -10 Z" fill="#c4525e" />
    </g>
    {[0, 1, 2].map((i) => <g key={i} transform={`translate(${1180 + i * 190},${190 + (i % 2) * 40})`}><rect width={150} height={190} fill="#7a5233" /><rect x={12} y={12} width={126} height={166} fill={['#7fb6a4', '#e3a65b', '#9aa7d8'][i]} /></g>)}
    <circle cx={1650} cy={560} r={260} fill="url(#lampGlow)" />
    <rect x={1640} y={560} width={20} height={240} fill="#5b3d28" /><path d="M1590 570 L1710 570 L1680 500 L1620 500 Z" fill="#f3d58a" />
  </g>
);

const City: React.FC<{ t: number; night?: boolean }> = ({ t, night }) => (
  <g>
    <defs><linearGradient id={night ? 'nsky' : 'dsky'} x1="0" y1="0" x2="0" y2="1">
      {night ? <><stop offset="0" stopColor="#050818" /><stop offset="1" stopColor="#222a62" /></> : <><stop offset="0" stopColor="#9ec5ff" /><stop offset="1" stopColor="#f3e7d3" /></>}
    </linearGradient></defs>
    <rect width={W} height={H} fill={`url(#${night ? 'nsky' : 'dsky'})`} />
    {night ? <><Stars t={t} /><circle cx={1500} cy={220} r={80} fill="#f6f1d8" /><circle cx={1470} cy={200} r={14} fill="#e3dcb8" /><circle cx={1525} cy={245} r={10} fill="#e3dcb8" /></> : <Clouds t={t} />}
    <Buildings seed={11} color={night ? '#101638' : '#9fb2d4'} base={760} minH={220} maxH={520} drift={t * 4} windows={night ? '#ffd36b' : undefined} />
    <Buildings seed={23} color={night ? '#0a0f2a' : '#6f86b3'} base={860} minH={160} maxH={380} drift={t * 8} windows={night ? '#ffd36b' : '#d9e8ff'} />
    <rect y={860} width={W} height={220} fill={night ? '#0d1024' : '#4b5163'} />
    <rect y={960} width={W} height={10} fill={night ? '#2a3060' : '#e8e4d0'} opacity={0.6} />
  </g>
);

const Office: React.FC<{ t: number }> = ({ t }) => (
  <g>
    <rect width={W} height={H} fill="#cfd8e3" />
    <rect y={820} width={W} height={260} fill="#7e8794" />
    <g transform="translate(120,120)">
      <rect width={760} height={520} fill="#e9eef5" />
      <svg x={20} y={20} width={720} height={480} viewBox="0 0 720 480"><rect width={720} height={480} fill="#a9cdf5" /><Buildings seed={31} color="#7f9bc4" base={470} minH={150} maxH={380} drift={t * 3} windows="#e8f3ff" /></svg>
      <rect x={370} y={20} width={20} height={480} fill="#e9eef5" />
    </g>
    <g transform="translate(1180,200)"><rect width={560} height={14} y={120} fill="#8b6b4b" /><rect width={560} height={14} y={300} fill="#8b6b4b" />
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={20 + i * 85} y={i % 2 ? 70 : 50} width={60} height={i % 2 ? 50 : 70} fill={['#c96b5a', '#5a8fc9', '#d9b34e', '#6fa56d', '#8e6bc9', '#c9946b'][i]} />)}
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={30 + i * 100} y={230} width={70} height={70} fill={['#6fa56d', '#d9b34e', '#5a8fc9', '#c96b5a', '#8e6bc9'][i]} />)}</g>
    <g transform="translate(1030,720)"><rect x={-5} y={50} width={90} height={80} rx={8} fill="#a0623f" /><circle cx={40} cy={30} r={50} fill="#4f9d5d" /><circle cx={0} cy={50} r={32} fill="#3e8450" /><circle cx={82} cy={52} r={34} fill="#3e8450" /></g>
    <circle cx={950} cy={140} r={48} fill="#fff" stroke="#44506b" strokeWidth={8} /><line x1={950} y1={140} x2={950} y2={108} stroke="#44506b" strokeWidth={5} /><line x1={950} y1={140} x2={972} y2={150} stroke="#44506b" strokeWidth={5} />
  </g>
);

const Outdoors: React.FC<{ t: number }> = ({ t }) => (
  <g>
    <defs><linearGradient id="osky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7cc4ff" /><stop offset="1" stopColor="#eaf8ff" /></linearGradient><radialGradient id="sun"><stop offset="0" stopColor="#fff6c2" /><stop offset="1" stopColor="#fff6c2" stopOpacity="0" /></radialGradient></defs>
    <rect width={W} height={H} fill="url(#osky)" />
    <circle cx={1500} cy={220} r={240} fill="url(#sun)" /><circle cx={1500} cy={220} r={70} fill="#fff3a8" />
    <Clouds t={t} />
    <Hills color="#a6d98a" base={640} amp={50} phase={0} drift={t * 3} />
    <Hills color="#7fc36b" base={760} amp={60} phase={300} drift={t * 6} />
    <Hills color="#5aa859" base={880} amp={40} phase={700} drift={t * 10} />
    {[200, 520, 1500, 1780].map((x, i) => <g key={i} transform={`translate(${x - t * 6},${760 + (i % 2) * 40})`}><rect x={-14} y={0} width={28} height={120} fill="#7a5233" /><circle cy={-30} r={86} fill="#3f9a4d" /><circle cx={-50} cy={10} r={56} fill="#4aa957" /><circle cx={54} cy={6} r={58} fill="#4aa957" /></g>)}
  </g>
);

const Void: React.FC<{ t: number }> = ({ t }) => {
  const r = rng(77);
  return (
    <g>
      <defs><radialGradient id="voidg" cx="50%" cy="45%" r="75%"><stop offset="0" stopColor="#262650" /><stop offset="1" stopColor="#05050c" /></radialGradient></defs>
      <rect width={W} height={H} fill="url(#voidg)" />
      {Array.from({ length: 50 }).map((_, i) => { const x = r() * W, y0 = r() * H, sp = 8 + r() * 24, s = 2 + r() * 5; return <circle key={i} cx={x} cy={(y0 - t * sp + H * 4) % H} r={s} fill="#9aa4ff" opacity={0.25 + r() * 0.4} />; })}
    </g>
  );
};

export const Background: React.FC<{ kind: string; frame: number; fps: number; image?: string }> = ({ kind, frame, fps, image }) => {
  const t = frame / fps;
  if (image) return <AbsoluteFill><Img src={staticFile(image)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${1 + t * 0.008})` }} /></AbsoluteFill>;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
      {kind === 'room' ? <Room t={t} /> : kind === 'city' ? <City t={t} /> : kind === 'night' ? <City t={t} night /> : kind === 'office' ? <Office t={t} /> : kind === 'outdoors' ? <Outdoors t={t} /> : <Void t={t} />}
      <defs><radialGradient id="vig" cx="50%" cy="50%" r="75%"><stop offset="0.55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.38" /></radialGradient></defs>
      <rect width={W} height={H} fill="url(#vig)" />
    </svg>
  );
};
