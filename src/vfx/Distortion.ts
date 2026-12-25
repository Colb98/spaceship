import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FRAME_GLSL, MATH_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { ParticleBatch } from './ParticleBatch';
import type { VfxFrame } from './VfxFrame';

/** The field is smooth, so half the resolution of the picture is plenty. */
const RESOLUTION = 0.5;
const HAZE_CAPACITY = 64;

const DEPTH_TEST = `
varying vec4 vClip;
varying float vView;
#ifdef SCENE_DEPTH
uniform highp sampler2D sceneDepth;
#endif
float inFront(float soft) {
#ifdef SCENE_DEPTH
  float z = texture2D(sceneDepth, vClip.xy / vClip.w * 0.5 + 0.5).r;
  return z <= 0.0 ? 1.0 : smoothstep(-soft, 0.0, z - vView);
#else
  return 1.0;
#endif
}`;

const shockVertex = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec4 origin;
attribute vec4 drift;
attribute vec4 look;
varying vec2 vUv;
varying vec2 vPower;
varying vec4 vClip;
varying float vView;
void main() {
  float age = now - origin.w;
  float x = age / drift.w;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy;
  vPower = vec2(0.0);
  vClip = vec4(0.0, 0.0, 0.0, 1.0);
  vView = 0.0;
  if (!(x >= 0.0 && x < 1.0)) return;
  vec3 center = origin.xyz + drift.xyz * age;
  float size = mix(look.x, look.y, 1.0 - pow(1.0 - x, 2.2));
  vec3 toEye = eye - center;
  float far = length(toEye);
  vec3 forward = toEye / max(far, 1e-3);
  vec3 side = normalize(cross(forward, eyeUp));
  vec3 up = cross(side, forward);
  vec3 p = center + (side * position.x + up * position.y) * size;
  gl_Position = viewProjection * vec4(p, 1.0);
  vClip = gl_Position;
  vView = dot(p - eye, eyeForward);
  // Offsets are shares of the picture height, and never large enough to tear it apart.
  float apparent = size / max(far, 1.0);
  vPower = vec2(min(apparent * 0.13, 0.026) * look.z * (1.0 - x) * (1.0 - x), look.w);
}`;

const shockFragment = `
precision highp float;
varying vec2 vUv;
varying vec2 vPower;
${DEPTH_TEST}
void main() {
  float r = length(vUv);
  if (r >= 1.0) discard;
  // Compressed gas in the front bends light inwards, the thin gas behind it outwards.
  float band = (r - 0.84) / max(vPower.y, 0.02);
  float wave = -band * exp(-band * band * 1.2) * 1.5;
  float swell = 0.18 * sin(r * 3.14159);
  vec2 way = r > 1e-3 ? vUv / r : vec2(0.0);
  vec2 offset = way * (wave + swell) * vPower.x * smoothstep(1.0, 0.94, r) * inFront(8.0);
  gl_FragColor = vec4(offset, length(offset), 1.0);
}`;

const hazeVertex = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec4 origin;
attribute vec4 axis;
varying vec3 vPlace;
varying float vPower;
varying float vAcross;
varying float vAlong;
varying vec4 vClip;
varying float vView;
void main() {
  float len = length(axis.xyz);
  vec3 along = axis.xyz / max(len, 1e-3);
  vec3 middle = origin.xyz + axis.xyz * (position.y * 0.5 + 0.5);
  vec3 toEye = eye - middle;
  vec3 side = normalize(cross(along, toEye) + vec3(1e-6));
  // From behind, the band would be a line: turn it into a disc instead.
  vec3 forward = normalize(toEye);
  float facing = smoothstep(0.7, 1.0, abs(dot(along, forward)));
  vec3 up = mix(vec3(0.0), cross(forward, side) * origin.w, facing);
  vec3 p = middle + (side * position.x) * origin.w + up * position.y;
  gl_Position = viewProjection * vec4(p, 1.0);
  // Ripples in proportion to the band, or distant ones would turn into noise.
  vPlace = (p - along * now * 45.0) / max(origin.w * 0.6, 0.5);
  vPower = axis.w * min(origin.w / max(length(toEye), 1.0), 0.12);
  vAcross = position.x;
  vAlong = position.y;
  vClip = gl_Position;
  vView = dot(p - eye, eyeForward);
}`;

const hazeFragment = `
precision highp float;
${MATH_GLSL}
varying vec3 vPlace;
varying float vPower;
varying float vAcross;
varying float vAlong;
${DEPTH_TEST}
void main() {
  float mask = pow(max(1.0 - vAcross * vAcross, 0.0), 1.5) * (1.0 - vAlong * vAlong);
  vec2 ripple = vec2(noise3(vPlace * 0.9) + 0.5 * noise3(vPlace * 2.3),
    noise3(vPlace * 0.9 + 17.0) + 0.5 * noise3(vPlace * 2.3 + 9.0)) - 0.75;
  gl_FragColor = vec4(ripple * mask * vPower * inFront(2.0), 0.0, 1.0);
}`;

/**
 * Bends the picture behind shock waves and hot gas. The offsets are drawn into a small texture
 * that `RenderPipeline` applies to the finished scene.
 */
export class Distortion {
  readonly texture: RenderTargetTexture;
  /** 0 to 1. Lowered while a warning is shown: its outline has to stay exact. */
  strength = 1;
  private readonly shocks: ParticleBatch<'origin' | 'drift' | 'look'>;
  private readonly hazes: InstancedQuads<'origin' | 'axis'>;
  private hazeCount = 0;
  private isAttached = false;
  private isWarming = false;

  constructor(
    private readonly frame: VfxFrame,
    private readonly camera: Camera,
  ) {
    const { scene } = frame;
    this.texture = new RenderTargetTexture('distortion', { ratio: RESOLUTION }, scene, {
      generateMipMaps: false,
      generateDepthBuffer: false,
      type: Constants.TEXTURETYPE_HALF_FLOAT,
      samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
    });
    this.texture.clearColor = new Color4(0, 0, 0, 0);
    this.texture.activeCamera = camera;
    this.texture.ignoreCameraViewport = true;

    const shockMaterial = frame.createMaterial('shocks', {
      vertexSource: shockVertex,
      fragmentSource: shockFragment,
      attributes: ['position', 'origin', 'drift', 'look'],
      alphaMode: Constants.ALPHA_ONEONE,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.shocks = new ParticleBatch(
      'shocks',
      64,
      { origin: 4, drift: 4, look: 4 },
      shockMaterial,
      scene,
    );
    const hazeMaterial = frame.createMaterial('hazes', {
      vertexSource: hazeVertex,
      fragmentSource: hazeFragment,
      attributes: ['position', 'origin', 'axis'],
      alphaMode: Constants.ALPHA_ONEONE,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.hazes = new InstancedQuads(
      'hazes',
      HAZE_CAPACITY,
      { origin: 4, axis: 4 },
      hazeMaterial,
      scene,
    );
    // The scene itself must not draw them.
    for (const { mesh } of [this.shocks.quads, this.hazes]) scene.removeMesh(mesh);
    this.texture.renderList = [this.shocks.quads.mesh, this.hazes.mesh];
  }

  /** True while there is anything to bend. */
  get isActive(): boolean {
    return this.isAttached;
  }

  /** An expanding shell. `strength` 1 is a ship exploding; `band` is its thickness, 0 to 1. */
  shock(
    birth: number,
    position: Vector3,
    drift: Vector3,
    startSize: number,
    endSize: number,
    life: number,
    strength: number,
    band = 0.09,
  ): void {
    const { data } = this.shocks.quads;
    const i = this.shocks.allocate(birth + life);
    data[i] = position.x;
    data[i + 1] = position.y;
    data[i + 2] = position.z;
    data[i + 3] = birth;
    data[i + 4] = drift.x;
    data[i + 5] = drift.y;
    data[i + 6] = drift.z;
    data[i + 7] = life;
    data[i + 8] = startSize;
    data[i + 9] = endSize;
    data[i + 10] = strength;
    data[i + 11] = band;
  }

  beginHaze(): void {
    this.hazeCount = 0;
  }

  /** Shimmering air from `origin` along `axis`, for this frame only. */
  addHaze(origin: Vector3, axis: Vector3, length: number, width: number, strength: number): void {
    if (this.hazeCount >= HAZE_CAPACITY || strength <= 0) return;
    const { data, stride } = this.hazes;
    const i = this.hazeCount++ * stride;
    data[i] = origin.x;
    data[i + 1] = origin.y;
    data[i + 2] = origin.z;
    data[i + 3] = width;
    data[i + 4] = axis.x * length;
    data[i + 5] = axis.y * length;
    data[i + 6] = axis.z * length;
    data[i + 7] = strength;
  }

  /** See `InstancedQuads.warmUp`. Keeps the pass running until `coolDown`. */
  warmUp(): void {
    this.isWarming = true;
    this.shocks.warmUp();
    this.hazes.warmUp();
  }

  coolDown(): void {
    this.isWarming = false;
    this.shocks.coolDown();
  }

  flush(): void {
    this.shocks.flush(this.frame.now);
    if (!this.isWarming) this.hazes.upload(this.hazeCount);
    const isNeeded = this.isWarming || this.shocks.activeCount > 0 || this.hazeCount > 0;
    if (isNeeded === this.isAttached) return;
    this.isAttached = isNeeded;
    const targets = this.camera.customRenderTargets;
    if (isNeeded) targets.push(this.texture);
    else targets.splice(targets.indexOf(this.texture), 1);
  }

  clear(): void {
    this.shocks.clear();
  }

  dispose(): void {
    const { customRenderTargets } = this.camera;
    const index = customRenderTargets.indexOf(this.texture);
    if (index >= 0) customRenderTargets.splice(index, 1);
    this.isAttached = false;
    this.texture.dispose();
    this.shocks.dispose();
    this.hazes.dispose();
  }
}
