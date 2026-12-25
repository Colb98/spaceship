import { Engine } from '@babylonjs/core/Engines/engine';

/** Rendering above this device pixel ratio costs a lot on phones for little visible gain. */
const MAX_DEVICE_PIXEL_RATIO = 2;

/** Creates the WebGL engine for the game canvas and keeps it sized to the canvas. */
export function createEngine(canvas: HTMLCanvasElement): Engine {
  const engine = new Engine(canvas, true, {
    stencil: true,
    powerPreference: 'high-performance',
  });

  const applyResolution = (): void => {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    engine.setHardwareScalingLevel(1 / pixelRatio);
    engine.resize();
  };

  applyResolution();
  window.addEventListener('resize', applyResolution);
  window.addEventListener('orientationchange', applyResolution);
  engine.onDisposeObservable.addOnce(() => {
    window.removeEventListener('resize', applyResolution);
    window.removeEventListener('orientationchange', applyResolution);
  });

  return engine;
}
