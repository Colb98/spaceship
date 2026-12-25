import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import type { Effect } from '@babylonjs/core/Materials/effect';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';

import type { Distortion } from './Distortion';
import { MATH_GLSL } from './glsl';

export type QualityLevel = 'low' | 'medium' | 'high';

/** Light above this starts to bloom, softly. */
const BLOOM_THRESHOLD = 0.85;
const BLOOM_WEIGHT = 0.3;
/** With fewer flashes: share of the bloom that stays, and the brightest light there is. */
const CALM = { bloom: 0.55, ceiling: 1.6 } as const;
const NO_CEILING = 1e6;
const STREAK_WEIGHT = 0.05;
const BASE_EXPOSURE = 1.05;

const COMMON = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 texel;
`;

/** Bends the picture by the distortion field; smears its rim when the ship jumps ahead. */
const WARP = `
${COMMON}
${MATH_GLSL}
uniform sampler2D field;
uniform vec4 power;
uniform float time;
void main() {
  vec2 uv = vUV;
  float aspect = power.z;
  vec3 color;
  vec2 shift = vec2(0.0);
  if (power.x > 0.0) {
    // Nothing lies beyond the border of the picture, so nothing may be fetched from there.
    vec2 inside = smoothstep(vec2(0.0), vec2(0.07), uv) * smoothstep(vec2(0.0), vec2(0.07), 1.0 - uv);
    shift = texture2D(field, uv).xy * vec2(1.0 / aspect, 1.0) * inside.x * inside.y * power.x;
  }
  if (dot(shift, shift) > 1e-9) {
    // The edge of a shock wave splits colours a little, like a prism.
    color.r = texture2D(textureSampler, uv + shift * 0.94).r;
    color.g = texture2D(textureSampler, uv + shift).g;
    color.b = texture2D(textureSampler, uv + shift * 1.07).b;
  } else {
    color = texture2D(textureSampler, uv).rgb;
  }
  if (power.y > 0.003) {
    vec2 out2 = (uv - 0.5) * vec2(aspect, 1.0);
    float r = length(out2);
    float rim = smoothstep(0.28, 0.95, r) * power.y;
    vec2 pull = (uv - 0.5) * rim * 0.085;
    float jitter = hash2d(gl_FragCoord.xy) * 0.125;
    vec3 sum = color;
    for (int i = 1; i < 8; i++) {
      sum += texture2D(textureSampler, uv - pull * (float(i) / 8.0 + jitter)).rgb;
    }
    color = sum / 8.0;
    // Fine lines that rush outwards.
    float a = atan(out2.y, out2.x);
    float lane = floor(a * 70.0);
    float dice = hash1(lane + 7.0);
    float run = fract(r * 0.9 - time * (2.2 + 2.0 * dice) + dice * 11.0);
    float thread = smoothstep(0.5, 0.0, abs(fract(a * 70.0) - 0.5)) * step(0.72, dice);
    color += vec3(0.55, 0.8, 1.1) * thread * smoothstep(0.55, 1.0, run) * rim * 0.5;
  }
  gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
}`;

/** Halves the picture with a wide filter, so that small bright points neither flicker nor blink. */
const DOWN = `
${COMMON}
#ifdef FIRST
uniform float threshold;
vec3 pick(vec2 uv) {
  vec3 c = min(texture2D(textureSampler, uv).rgb, vec3(60.0));
  float peak = max(c.r, max(c.g, c.b));
  float knee = threshold * 0.6;
  float soft = clamp(peak - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  return c * max(soft, peak - threshold) / max(peak, 1e-4);
}
float calm(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.35); }
#else
vec3 pick(vec2 uv) { return texture2D(textureSampler, uv).rgb; }
float calm(vec3 c) { return 1.0; }
#endif
void main() {
  vec2 d = texel;
  vec3 a = pick(vUV + d * vec2(-2, 2));
  vec3 b = pick(vUV + d * vec2(0, 2));
  vec3 c = pick(vUV + d * vec2(2, 2));
  vec3 e = pick(vUV + d * vec2(-2, 0));
  vec3 f = pick(vUV);
  vec3 g = pick(vUV + d * vec2(2, 0));
  vec3 h = pick(vUV + d * vec2(-2, -2));
  vec3 i = pick(vUV + d * vec2(0, -2));
  vec3 j = pick(vUV + d * vec2(2, -2));
  vec3 k = pick(vUV + d * vec2(-1, 1));
  vec3 l = pick(vUV + d * vec2(1, 1));
  vec3 m = pick(vUV + d * vec2(-1, -1));
  vec3 n = pick(vUV + d * vec2(1, -1));
  vec3 g0 = (k + l + m + n) * 0.25;
  vec3 g1 = (a + b + e + f) * 0.25;
  vec3 g2 = (b + c + f + g) * 0.25;
  vec3 g3 = (e + f + h + i) * 0.25;
  vec3 g4 = (f + g + i + j) * 0.25;
  float w0 = 0.5 * calm(g0);
  float w1 = 0.125 * calm(g1);
  float w2 = 0.125 * calm(g2);
  float w3 = 0.125 * calm(g3);
  float w4 = 0.125 * calm(g4);
  gl_FragColor = vec4((g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4)
    / (w0 + w1 + w2 + w3 + w4), 1.0);
}`;

/** Doubles a small level with a tent filter and adds the next sharper one. */
const UP = `
${COMMON}
uniform sampler2D sharper;
uniform float spread;
void main() {
  vec2 d = texel;
  vec3 sum = texture2D(textureSampler, vUV).rgb * 4.0;
  sum += (texture2D(textureSampler, vUV + vec2(d.x, 0.0)).rgb
    + texture2D(textureSampler, vUV - vec2(d.x, 0.0)).rgb
    + texture2D(textureSampler, vUV + vec2(0.0, d.y)).rgb
    + texture2D(textureSampler, vUV - vec2(0.0, d.y)).rgb) * 2.0;
  sum += texture2D(textureSampler, vUV + d).rgb + texture2D(textureSampler, vUV - d).rgb
    + texture2D(textureSampler, vUV + vec2(d.x, -d.y)).rgb
    + texture2D(textureSampler, vUV + vec2(-d.x, d.y)).rgb;
  gl_FragColor = vec4(sum / 16.0 * spread + texture2D(sharper, vUV).rgb, 1.0);
}`;

/** Smears the brightest light sideways, as an anamorphic film lens does. */
const STREAK = `
${COMMON}
uniform sampler2D source;
uniform float reach;
void main() {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = -8; i <= 8; i++) {
    float x = float(i) / 8.0;
    float w = exp(-abs(x) * 2.6);
#ifdef FIRST
    vec3 c = texture2D(source, vUV + vec2(x * reach, 0.0)).rgb;
    c = max(c - vec3(0.9), vec3(0.0));
#else
    vec3 c = texture2D(textureSampler, vUV + vec2(x * reach, 0.0)).rgb;
#endif
    sum += c * w;
    total += w;
  }
  gl_FragColor = vec4(sum / total, 1.0);
}`;

const COMPOSE = `
${COMMON}
${MATH_GLSL}
uniform sampler2D picture;
uniform sampler2D bloom;
uniform vec4 weights;
uniform float ceiling;
void main() {
  vec3 color = texture2D(picture, vUV).rgb;
  vec3 glow = texture2D(bloom, vUV).rgb * weights.x;
  color += glow;
#ifdef LENS
  // Dust and smears on the front lens, visible only where strong light falls on them.
  vec2 p = vUV * vec2(weights.z, 1.0);
  float smear = noise2(p * vec2(3.0, 5.0) + 3.0) * noise2(p * vec2(9.0, 4.0) + 11.0);
  vec2 cell = floor(p * 9.0);
  vec2 spot = vec2(hash2d(cell), hash2d(cell + 31.0));
  float size = 0.1 + 0.3 * hash2d(cell + 57.0);
  float blob = smoothstep(size, size * 0.72, length(fract(p * 9.0) - 0.25 - spot * 0.5))
    * step(0.68, hash2d(cell + 83.0));
  color += glow * (smear * 0.9 + blob * 0.28) * weights.w;
  color += texture2D(textureSampler, vUV).rgb * vec3(0.55, 0.8, 1.25) * weights.y;
#endif
  // Bends light above 1 so that it never gets past the ceiling, and keeps its colour.
  float over = max(max(color.r, max(color.g, color.b)) - 1.0, 0.0);
  color *= (1.0 + over / (1.0 + over / (ceiling - 1.0))) / (1.0 + over);
  gl_FragColor = vec4(color, 1.0);
}`;

const SHADERS = {
  vfxWarp: WARP,
  vfxBloomDown: DOWN,
  vfxBloomUp: UP,
  vfxStreak: STREAK,
  vfxCompose: COMPOSE,
} as const;

/**
 * HDR picture chain: distortion, bloom, lens effects, tone mapping, grading and antialiasing.
 * Materials write linear light; anything brighter than 1 blooms.
 */
export class RenderPipeline {
  readonly pipeline: DefaultRenderingPipeline;
  /** Set by the effects director: bends the picture behind shock waves and hot gas. */
  distortion: Distortion | null = null;
  /** For players who asked for fewer flashes: less glare, and no overexposed picture. */
  isCalm = false;
  private readonly passes: PostProcess[] = [];
  private quality: QualityLevel;
  private aberration = 0;
  private flash = 0;
  private rush = 0;
  private rushTarget = 0;
  private time = 0;
  private baseExposure = BASE_EXPOSURE;

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    quality: QualityLevel = 'high',
  ) {
    for (const [name, source] of Object.entries(SHADERS)) {
      ShaderStore.ShadersStore[`${name}FragmentShader`] = source;
    }
    this.quality = quality;
    this.buildPasses();

    // The passes above come first in the chain of the camera; this pipeline finishes the picture.
    const pipeline = new DefaultRenderingPipeline('picture', true, scene, [camera]);
    this.pipeline = pipeline;
    pipeline.bloomEnabled = false;

    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = BASE_EXPOSURE;
    pipeline.imageProcessing.contrast = 1.12;
    // Dark skies show bands of colour without a little noise.
    pipeline.imageProcessing.ditheringEnabled = true;
    pipeline.imageProcessing.ditheringIntensity = 1 / 255;
    pipeline.imageProcessing.vignetteEnabled = true;
    pipeline.imageProcessing.vignetteWeight = 1.6;
    pipeline.imageProcessing.vignetteStretch = 0.4;
    // Film stock: cool shadows, warm highlights, both barely noticeable.
    const curves = new ColorCurves();
    curves.shadowsHue = 215;
    curves.shadowsDensity = 22;
    curves.shadowsSaturation = 8;
    curves.highlightsHue = 38;
    curves.highlightsDensity = 14;
    curves.globalSaturation = 6;
    pipeline.imageProcessing.colorCurves = curves;
    pipeline.imageProcessing.colorCurvesEnabled = true;

    pipeline.chromaticAberrationEnabled = true;
    pipeline.chromaticAberration.radialIntensity = 1.4;
    pipeline.chromaticAberration.aberrationAmount = 0;
    this.setQuality(quality);
  }

  /** Normal brightness of the picture. Set this one instead of the value in `pipeline`. */
  get exposure(): number {
    return this.baseExposure;
  }

  set exposure(value: number) {
    this.baseExposure = value;
    this.pipeline.imageProcessing.exposure = value * (1 + this.flash);
  }

  setQuality(quality: QualityLevel): void {
    if (quality !== this.quality) {
      this.quality = quality;
      this.disposePasses();
      this.buildPasses();
    }
    this.pipeline.fxaaEnabled = quality !== 'high';
  }

  /** Splits the colours for a moment: heavy hits, nearby explosions. */
  pulseAberration(amount: number): void {
    this.aberration = Math.max(this.aberration, amount);
  }

  /** Overexposes the picture for a moment. 0.2 is a strong flash. */
  pulseExposure(amount: number): void {
    if (this.isCalm) return;
    this.flash = Math.min(0.5, Math.max(this.flash, amount));
  }

  /** Smears the rim of the picture outwards for a moment: boost ignition. */
  pulseRush(amount: number): void {
    this.rush = Math.max(this.rush, amount);
  }

  /** Keeps a share of the rush on for as long as the ship boosts. */
  setRush(amount: number): void {
    this.rushTarget = amount;
  }

  update(dt: number): void {
    this.time = (this.time + dt) % 1000;
    this.aberration *= Math.exp(-dt / 0.12);
    this.rush += (this.rushTarget - this.rush) * (1 - Math.exp(-dt / 0.22));
    this.pipeline.chromaticAberration.aberrationAmount = this.aberration * 60;
    if (this.flash === 0) return;
    this.flash *= Math.exp(-dt / 0.09);
    if (this.flash < 0.002) this.flash = 0;
    this.pipeline.imageProcessing.exposure = this.baseExposure * (1 + this.flash);
  }

  dispose(): void {
    this.disposePasses();
    this.pipeline.dispose();
  }

  private disposePasses(): void {
    for (const pass of this.passes) pass.dispose(this.camera);
    this.passes.length = 0;
  }

  /** `size` is the size of the input of the pass, as a share of the screen. */
  private addPass(
    shader: keyof typeof SHADERS,
    size: number,
    options: {
      uniforms?: string[];
      samplers?: string[];
      defines?: string;
      onApply?: (effect: Effect) => void;
    },
  ): PostProcess {
    const pass = new PostProcess(`${shader}${String(this.passes.length)}`, shader, {
      size,
      engine: this.scene.getEngine(),
      uniforms: ['texel', ...(options.uniforms ?? [])],
      samplers: options.samplers ?? [],
      defines: options.defines ?? null,
      samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
      textureType: Constants.TEXTURETYPE_HALF_FLOAT,
    });
    pass.onApplyObservable.add((effect) => {
      effect.setFloat2('texel', 1 / Math.max(pass.width, 1), 1 / Math.max(pass.height, 1));
      options.onApply?.(effect);
    });
    // Later passes cover every pixel, only the scene itself has to start from an empty one.
    pass.autoClear = this.passes.length === 0;
    this.camera.attachPostProcess(pass, this.passes.length);
    this.passes.push(pass);
    return pass;
  }

  private buildPasses(): void {
    const { quality } = this;
    const levels = quality === 'low' ? 4 : 6;
    const hasLens = quality !== 'low';

    const warp = this.addPass('vfxWarp', 1, {
      uniforms: ['power', 'time'],
      samplers: ['field'],
      onApply: (effect) => {
        const { distortion } = this;
        effect.setFloat4(
          'power',
          distortion?.isActive ? distortion.strength : 0,
          this.rush,
          warp.aspectRatio,
          0,
        );
        effect.setFloat('time', this.time);
        effect.setTexture('field', distortion?.isActive ? distortion.texture : null);
      },
    });
    warp.samples = quality === 'high' ? 4 : quality === 'medium' ? 2 : 1;

    const downs: PostProcess[] = [];
    for (let level = 0; level < levels; level++) {
      downs.push(
        this.addPass('vfxBloomDown', 1 / 2 ** level, {
          uniforms: ['threshold'],
          defines: level === 0 ? '#define FIRST' : '',
          onApply: (effect) => effect.setFloat('threshold', BLOOM_THRESHOLD),
        }),
      );
    }
    for (let level = levels - 1; level >= 1; level--) {
      // The output of the pass that made this level is the input of the one after it.
      const sharper = downs[level];
      this.addPass('vfxBloomUp', 1 / 2 ** (level + 1), {
        uniforms: ['spread'],
        samplers: ['sharper'],
        onApply: (effect) => {
          effect.setFloat('spread', 0.95);
          if (sharper) effect.setTextureFromPostProcess('sharper', sharper);
        },
      });
    }
    const bright = downs[4];
    let bloomHolder: PostProcess | null = null;
    if (hasLens && bright) {
      bloomHolder = this.addPass('vfxStreak', 1 / 2, {
        uniforms: ['reach'],
        samplers: ['source'],
        defines: '#define FIRST',
        onApply: (effect) => {
          effect.setFloat('reach', 0.05);
          effect.setTextureFromPostProcess('source', bright);
        },
      });
      this.addPass('vfxStreak', 1 / 8, {
        uniforms: ['reach'],
        samplers: ['source'],
        onApply: (effect) => effect.setFloat('reach', 0.2),
      });
    }
    const picture = downs[0];
    const compose = this.addPass('vfxCompose', hasLens ? 1 / 8 : 1 / 2, {
      uniforms: ['weights', 'ceiling'],
      samplers: ['picture', 'bloom'],
      defines: hasLens ? '#define LENS' : '',
      onApply: (effect) => {
        if (picture) effect.setTextureFromPostProcess('picture', picture);
        effect.setTextureFromPostProcess('bloom', bloomHolder ?? compose);
        effect.setFloat('ceiling', this.isCalm ? CALM.ceiling : NO_CEILING);
        effect.setFloat4(
          'weights',
          (BLOOM_WEIGHT / levels) * 3 * (this.isCalm ? CALM.bloom : 1),
          STREAK_WEIGHT,
          picture?.aspectRatio ?? 1,
          1,
        );
      },
    });
  }
}
