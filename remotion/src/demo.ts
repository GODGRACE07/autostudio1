import { RenderScene } from './types';

// Shown in Remotion Studio so you can preview without running the pipeline.
const text = 'Imagine waking up and every single choice you make has already been made for you.';
const words = text.split(' ').map((word, i) => ({ word, start: 10 + i * 11, end: 10 + (i + 1) * 11 }));
export const demoScene: RenderScene = {
  id: 'demo', title: 'The First Morning', background: 'room', emotion: 'think', durationInFrames: 240,
  mouth: Array.from({ length: 240 }, (_, f) => (f < 10 || f > 200 ? 0 : Math.round(Math.abs(Math.sin(f / 2.2)) * 3))),
  beats: [
    { text: 'Imagine waking up', emotion: 'neutral', camera: 'wide', startFrame: 0, endFrame: 80 },
    { text: 'and every single choice', emotion: 'think', camera: 'close', startFrame: 80, endFrame: 160 },
    { text: 'has already been made for you.', emotion: 'shock', camera: 'medium', startFrame: 160, endFrame: 240 },
  ],
  words, overlay: { text: 'DAY ONE' }, showTitle: true,
};
