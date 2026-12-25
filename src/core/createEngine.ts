import { Engine } from '@babylonjs/core/Engines/engine';

/** Rendering above this device pixel ratio costs a lot of fill rate for little visible gain. */
const MAX_DEVICE_PIXEL_RATIO = 2;

export interface GameEngine {
  engine: Engine;
  /** 1 = native resolution up to the cap; quality settings and the frame governor lower it. */
  setResolutionScale(scale: number): void;
}

/** Creates the WebGL engine for the game canvas and keeps it sized to the canvas. */
export function createEngine(canvas: HTMLCanvasElement): GameEngine {
  const engine = new Engine(canvas, false, {
    // Post processing resolves its own antialiasing, so the canvas itself needs none.
    antialias: false,
    stencil: false,
    powerPreference: 'high-performance',
    // Mission areas span 40 km: products of matrices need more than 32 bits.
    useHighPrecisionMatrix: true,
  });

  let resolutionScale = 1;
  const applyResolution = (): void => {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    engine.setHardwareScalingLevel(1 / (pixelRatio * resolutionScale));
    engine.resize();
  };

  applyResolution();
  window.addEventListener('resize', applyResolution);
  engine.onDisposeObservable.addOnce(() => {
    window.removeEventListener('resize', applyResolution);
  });

  return {
    engine,
    setResolutionScale(scale) {
      if (scale === resolutionScale) return;
      resolutionScale = scale;
      applyResolution();
    },
  };
}
