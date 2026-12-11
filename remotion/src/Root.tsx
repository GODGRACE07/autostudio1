import React from 'react';
import { Composition } from 'remotion';
import { SceneComp } from './Scene';
import { demoScene } from './demo';

export const FPS = 24;

export const Root: React.FC = () => (
  <Composition
    id="Scene"
    component={SceneComp as React.FC<any>}
    durationInFrames={demoScene.durationInFrames}
    fps={FPS}
    width={1920}
    height={1080}
    defaultProps={{ scene: demoScene }}
    calculateMetadata={({ props }: { props: any }) => ({ durationInFrames: props.scene.durationInFrames })}
  />
);
