import type { Camera } from '@babylonjs/core/Cameras/camera';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';

export type QualityLevel = 'low' | 'medium' | 'high';

/**
 * HDR picture chain: bloom, tone mapping, lens effects and antialiasing. Materials write
 * linear light; anything brighter than 1 blooms.
 */
export class RenderPipeline {
  readonly pipeline: DefaultRenderingPipeline;
  private aberration = 0;

  constructor(scene: Scene, camera: Camera, quality: QualityLevel = 'high') {
    const pipeline = new DefaultRenderingPipeline('picture', true, scene, [camera]);
    this.pipeline = pipeline;

    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.95;
    pipeline.bloomWeight = 0.42;
    pipeline.bloomScale = 0.5;

    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = 1.05;
    pipeline.imageProcessing.contrast = 1.12;
    // Dark skies show bands of colour without a little noise.
    pipeline.imageProcessing.ditheringEnabled = true;
    pipeline.imageProcessing.ditheringIntensity = 1 / 255;
    pipeline.imageProcessing.vignetteEnabled = true;
    pipeline.imageProcessing.vignetteWeight = 1.6;
    pipeline.imageProcessing.vignetteStretch = 0.4;

    pipeline.chromaticAberrationEnabled = true;
    pipeline.chromaticAberration.radialIntensity = 1.4;
    pipeline.chromaticAberration.aberrationAmount = 0;
    this.setQuality(quality);
  }

  setQuality(quality: QualityLevel): void {
    this.pipeline.samples = quality === 'high' ? 4 : quality === 'medium' ? 2 : 1;
    this.pipeline.fxaaEnabled = quality !== 'high';
    this.pipeline.bloomKernel = quality === 'low' ? 48 : 96;
  }

  /** Splits the colours for a moment: heavy hits, nearby explosions. */
  pulseAberration(amount: number): void {
    this.aberration = Math.max(this.aberration, amount);
  }

  update(dt: number): void {
    this.aberration *= Math.exp(-dt / 0.12);
    this.pipeline.chromaticAberration.aberrationAmount = this.aberration * 60;
  }

  dispose(): void {
    this.pipeline.dispose();
  }
}
