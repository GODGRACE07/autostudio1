export type Emotion = 'neutral' | 'happy' | 'sad' | 'shock' | 'angry' | 'think';
export type Camera = 'wide' | 'medium' | 'close' | 'panL' | 'panR';

export interface Beat { text: string; emotion: Emotion; camera: Camera; startFrame: number; endFrame: number }
export interface Word { word: string; start: number; end: number }
export interface Palette { skin: string; hair: string; shirt: string }

export interface RenderScene {
  id: string;
  title: string;
  background: string;
  backgroundImage?: string; // file inside remotion/public, e.g. "backgrounds/office.jpg"
  emotion: Emotion;
  durationInFrames: number;
  audioFile?: string; // file inside remotion/public
  mouth: number[]; // mouth-open level 0..3 per frame
  beats: Beat[];
  words: Word[];
  overlay?: { text: string };
  palette?: Palette;
  showTitle: boolean;
}
export interface SceneProps { scene: RenderScene }
