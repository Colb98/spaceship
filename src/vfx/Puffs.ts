import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FLIPBOOK_CROP, FLIPBOOK_FRAMES, FLIPBOOK_GRID, FLIPBOOK_MOTION_RANGE } from './flipbooks';
import type { FlipbookLayer, Flipbooks } from './flipbooks';
import { DEPTH_GLSL, FIRE_GLSL, FRAME_GLSL, LIGHTS_GLSL, LIGHT_COUNT, VEIL_GLSL } from './glsl';
import { ParticleBatch } from './ParticleBatch';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';

const float = (value: number): string => value.toFixed(6);
const LAST = FLIPBOOK_FRAMES - 1;

const CROP_GLSL = `
float cropAt(float frame) {
  float grown = (1.0 - exp(-${float(FLIPBOOK_CROP.rate)} * frame / ${float(LAST)}))
    / ${float(1 - Math.exp(-FLIPBOOK_CROP.rate))};
  return ${float(FLIPBOOK_CROP.start)} + ${float(1 - FLIPBOOK_CROP.start)} * grown;
}`;

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
${LIGHTS_GLSL}
${CROP_GLSL}
attribute vec3 position;
attribute vec4 origin;
attribute vec4 velocity;
attribute vec4 drift;
attribute vec4 shape;
attribute vec4 anim;
attribute vec4 tint;
attribute vec4 fire;
attribute vec4 axis;
varying vec2 vUv;
varying vec4 vFrame;
varying vec4 vTint;
varying vec3 vSun;
varying vec3 vGlow;
varying vec3 vGlowWay;
varying vec4 vFire;
varying vec2 vDepth;
void main() {
  float age = now - origin.w;
  float x = age / drift.w;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = vec2(0.0);
  vFrame = vec4(0.0);
  vTint = vec4(0.0);
  vSun = vec3(0.0);
  vGlow = vec3(0.0);
  vGlowWay = vec3(0.0);
  vFire = vec4(0.0);
  vDepth = vec2(0.0, 1.0);
  if (!(x >= 0.0 && x < 1.0)) return;
  float travel = velocity.w > 0.001 ? (1.0 - exp(-velocity.w * age)) / velocity.w : age;
  vec3 center = origin.xyz + velocity.xyz * travel + drift.xyz * age;
  float ease = 1.0 - pow(1.0 - x, 2.4);
  float frame = clamp(mix(anim.y, anim.z, x), 0.0, ${float(LAST - 0.001)});
  float size = mix(shape.x, shape.y, ease) * cropAt(frame);

  vec3 toEye = eye - center;
  float far = length(toEye);
  vec3 forward = toEye / max(far, 1e-3);
  // An axis of its own instead of that of the camera: clouds must not turn when the ship rolls.
  vec3 side = normalize(cross(axis.xyz, forward) + eyeUp * 1e-3);
  vec3 up = cross(forward, side);
  // Turn of the sprite; the light is turned back, so a rotated puff is still lit from the sun.
  float angle = shape.z + shape.w * age;
  float c = cos(angle);
  float s = sin(angle);
  vec3 right2 = side * c + up * s;
  vec3 up2 = up * c - side * s;
  vec3 p = center + (right2 * position.x + up2 * position.y) * size;
  gl_Position = viewProjection * vec4(p, 1.0);

  // Seen from the camera, "side" points left: the flipbook has x to the right.
  vUv = vec2(-position.x * anim.w, position.y);
  vFrame = vec4(floor(frame), fract(frame), cropAt(frame), anim.x);
  vSun = vec3(-dot(sunDirection, right2) * anim.w, dot(sunDirection, up2),
    dot(sunDirection, forward));
  // Fires light the smoke from their side. Many of them add up to one direction.
  float weight = 0.0;
  for (int i = 0; i < ${String(LIGHT_COUNT)}; i++) {
    vec3 d = lightPlaces[i].xyz - center;
    float far2 = dot(d, d);
    vec3 light = lightColors[i].rgb / (far2 + size * size * 1.2 + 4.0);
    float power = dot(light, vec3(0.4));
    vGlow += light;
    // Inside of the cloud the light has no side.
    vGlowWay += d / sqrt(far2 + size * size * 0.35) * power;
    weight += power;
  }
  vGlowWay /= max(weight, 1e-4);
  vGlowWay = vec3(-dot(vGlowWay, right2) * anim.w, dot(vGlowWay, up2), dot(vGlowWay, forward));
  // Inside of a cloud the picture must stay clear enough to fly by.
  float near = smoothstep(size * 0.3, size * 1.7, far);
  float leave = smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.72, 1.0, x));
  vTint = vec4(tint.rgb, tint.a * near * leave * clearTo(center));
  // Gain of the heat, and how far the smoke has been eaten away.
  // White-hot for the first moments only: a real fireball is orange almost at once.
  float cooling = exp(-fire.y * x * 3.0) * (0.8 + 0.55 * exp(-x * 16.0));
  vFire = vec4(fire.x * cooling, fire.w * smoothstep(0.35, 1.0, x), fire.z, axis.w);
  vDepth = vec2(dot(p - eye, eyeForward), size);
}`;

const fragmentSource = `
precision highp float;
precision highp sampler2DArray;
${DEPTH_GLSL}
${FIRE_GLSL}
${CROP_GLSL}
${VOLUME_NOISE_GLSL}
uniform vec3 sunColor;
uniform vec3 ambientColor;
uniform highp sampler2DArray sheetMain;
uniform highp sampler2DArray sheetDetail;
varying vec2 vUv;
varying vec4 vFrame;
varying vec4 vTint;
varying vec3 vSun;
varying vec3 vGlow;
varying vec3 vGlowWay;
varying vec4 vFire;
varying vec2 vDepth;
/** Texels per period of the fine noise, and flipbook frames after which it starts anew. */
const float GRAIN = 6.0;
const float RENEWAL = 9.0;
vec3 tileAt(vec2 uv, float frame) {
  vec2 cell = vec2(mod(frame, ${float(FLIPBOOK_GRID)}), floor(frame / ${float(FLIPBOOK_GRID)}));
  vec2 inside = clamp(vec2(uv.x, 1.0 - uv.y), 0.008, 0.992);
  return vec3((cell + inside) / ${float(FLIPBOOK_GRID)}, vFrame.w);
}
vec2 motionOf(vec4 detail) {
  return (detail.zw - 0.5) * ${float(2 * FLIPBOOK_MOTION_RANGE)};
}
void main() {
  float frame = vFrame.x;
  float t = vFrame.y;
  // Both frames show a slightly different section of space: bring them to the current one.
  vec2 uvA = vUv * vFrame.z / cropAt(frame) * 0.5 + 0.5;
  vec2 uvB = vUv * vFrame.z / cropAt(frame + 1.0) * 0.5 + 0.5;
  vec2 moveA = motionOf(texture(sheetDetail, tileAt(uvA, frame)));
  vec2 moveB = motionOf(texture(sheetDetail, tileAt(uvB, frame + 1.0)));
  uvA -= moveA * t;
  uvB += moveB * (1.0 - t);

  // From close by a texel covers many pixels. Fine noise that drifts with the gas takes over
  // where the simulation has no more detail: it frays the edges and stirs the fire.
  float texels = max(length(dFdx(vUv)), length(dFdy(vUv))) * 128.0;
  float close = smoothstep(0.85, 0.28, texels);
  vec3 grain = vec3(0.0);
  if (close > 0.0) {
    vec2 place = vUv * vFrame.z * 0.5;
    vec2 move = mix(moveA, moveB, t) * vFrame.z * RENEWAL;
    float age = (frame + t) / RENEWAL + vFire.w;
    float first = fract(age);
    float second = fract(age + 0.5);
    vec3 a = vec3((place - move * (first - 0.5)) * GRAIN, floor(age) * 0.37 + vFire.w + (frame + t) * 0.006);
    vec3 b = vec3((place - move * (second - 0.5)) * GRAIN + 0.5, floor(age + 0.5) * 0.37 + vFire.w * 3.0 + (frame + t) * 0.006);
    grain = mix(textureLod(volumeNoise, a, 0.0).rgb, textureLod(volumeNoise, b, 0.0).rgb, abs(first * 2.0 - 1.0));
    grain = (grain - vec3(0.5, 0.42, 0.5)) * close;
    vec2 stir = grain.br * vec2(1.0, -1.0) * 0.022;
    uvA += stir;
    uvB += stir;
  }
  vec3 placeA = tileAt(uvA, frame);
  vec3 placeB = tileAt(uvB, frame + 1.0);
  vec4 main = mix(texture(sheetMain, placeA), texture(sheetMain, placeB), t);
  vec4 detail = mix(texture(sheetDetail, placeA), texture(sheetDetail, placeB), t);

  // Thin gas breaks up into wisps, dense gas keeps its body.
  float mass = clamp(main.g + (grain.r * 1.3 + grain.g * 0.35) * (1.0 - main.g) * smoothstep(0.0, 0.25, main.g), 0.0, 1.0);
  float eaten = vFire.y;
  float alpha = clamp((mass - eaten) / max(1.0 - eaten, 0.05), 0.0, 1.0);
  float behind = sceneDistance() - vDepth.x;
  float seen = smoothstep(-0.55, 0.45, behind / vDepth.y);
  // Smoke that reaches the border of its tile must not end in a straight cut.
  alpha *= vTint.a * seen * smoothstep(1.03, 0.8, length(vUv));
  if (alpha < 0.002) discard;

  // Folds: light falls into the noise as well, or close clouds would look like blurred photos.
  float open = clamp(main.b + (grain.r * 0.5 + grain.g * 0.12), 0.0, 1.0);
  vec3 slope = vec3(detail.xy - 0.5, main.a - 0.5);
  float sun = clamp(open + dot(slope, vSun) * 2.2, 0.0, 1.0);
  sun *= sun * 1.3;
  float glow = clamp(open * 0.75 + dot(slope, vGlowWay) * 2.2, 0.0, 1.0);
  vec3 smoke = vTint.rgb * (sunColor * sun + ambientColor * (0.12 + 1.1 * open * open)
    + vGlow * glow * glow * 0.15);
  // Outer lobes cool first and carry soot; the folds between them show the fire inside.
  float fold = clamp(1.32 - open * 1.05, 0.2, 1.3);
  float heat = pow(main.r, 2.1) * 1.55 * fold * vFire.x * (1.0 - grain.r * 1.1);
  vec3 flame = heatLight(heat) * vFire.z;
  gl_FragColor = vec4((smoke + flame) * alpha, alpha);
}`;

/** Description of the next puff. One instance is reused: set every field that matters. */
export class PuffSpec {
  layer: FlipbookLayer = 0;
  readonly position = new Vector3();
  /** Slowed down by `drag`. */
  readonly velocity = new Vector3();
  readonly drift = new Vector3();
  drag = 1.5;
  life = 1.5;
  /** Half width of the simulated area in metres. The visible cloud fills about 70% of it. */
  startSize = 1;
  endSize = 2;
  angle = 0;
  spin = 0;
  /** Part of the flipbook that is played, 0 to 1. */
  from = 0;
  to = 1;
  isMirrored = false;
  /** Colour of the smoke in white light. */
  readonly tint = new Color3(0.2, 0.2, 0.2);
  opacity = 1;
  /** Gain of the temperature; 0 leaves only smoke. */
  heat = 1;
  /** How fast the fire dies during the life of the puff. */
  cooling = 0.4;
  /** Brightness of the fire. */
  power = 9;
  /** 0 to 1: how much of the smoke has broken up into wisps at the end. */
  erosion = 0.75;
}

/** Simulated fire and smoke on sprites, lit by the sun and by the explosions around them. */
export class Puffs {
  readonly spec = new PuffSpec();
  readonly batch: ParticleBatch<
    'origin' | 'velocity' | 'drift' | 'shape' | 'anim' | 'tint' | 'fire' | 'axis'
  >;
  private seed = 0;

  /** `noise` is the block from `createVolumeNoise`. */
  constructor(
    private readonly frame: VfxFrame,
    capacity: number,
    flipbooks: Flipbooks,
    noise: BaseTexture,
  ) {
    const material = frame.createMaterial('puffs', {
      vertexSource,
      fragmentSource,
      attributes: [
        'position',
        'origin',
        'velocity',
        'drift',
        'shape',
        'anim',
        'tint',
        'fire',
        'axis',
      ],
      samplers: ['sheetMain', 'sheetDetail', 'volumeNoise'],
      alphaMode: Constants.ALPHA_PREMULTIPLIED,
      usesLights: true,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    material.setTexture('sheetMain', flipbooks.main);
    material.setTexture('sheetDetail', flipbooks.detail);
    material.setTexture('volumeNoise', noise);
    this.batch = new ParticleBatch(
      'puffs',
      capacity,
      { origin: 4, velocity: 4, drift: 4, shape: 4, anim: 4, tint: 4, fire: 4, axis: 4 },
      material,
      frame.scene,
    );
    this.batch.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.batch.quads.mesh.alphaIndex = EFFECT_ORDER.puffs;
  }

  /**
   * Adds the puff described by `spec`, born at simulation time `birth`. Later puffs are drawn
   * over earlier ones, so emit the far ones of a cloud first.
   */
  emit(birth: number): void {
    const { spec, batch } = this;
    const { data } = batch.quads;
    const i = batch.allocate(birth + spec.life);
    data[i] = spec.position.x;
    data[i + 1] = spec.position.y;
    data[i + 2] = spec.position.z;
    data[i + 3] = birth;
    data[i + 4] = spec.velocity.x;
    data[i + 5] = spec.velocity.y;
    data[i + 6] = spec.velocity.z;
    data[i + 7] = spec.drag;
    data[i + 8] = spec.drift.x;
    data[i + 9] = spec.drift.y;
    data[i + 10] = spec.drift.z;
    data[i + 11] = spec.life;
    data[i + 12] = spec.startSize;
    data[i + 13] = spec.endSize;
    data[i + 14] = spec.angle;
    data[i + 15] = spec.spin;
    data[i + 16] = spec.layer;
    data[i + 17] = spec.from * LAST;
    data[i + 18] = spec.to * LAST;
    data[i + 19] = spec.isMirrored ? -1 : 1;
    data[i + 20] = spec.tint.r;
    data[i + 21] = spec.tint.g;
    data[i + 22] = spec.tint.b;
    data[i + 23] = spec.opacity;
    data[i + 24] = spec.heat;
    data[i + 25] = spec.cooling;
    data[i + 26] = spec.power;
    data[i + 27] = spec.erosion;
    // Upright for the camera at birth, and fixed in space from then on.
    const { eye, eyeUp } = this.frame;
    spec.position.subtractToRef(eye, way).normalize();
    eyeUp.subtractToRef(way.scaleInPlace(Vector3.Dot(eyeUp, way)), way);
    if (way.lengthSquared() < 1e-4) way.set(0, 1, 0);
    way.normalize();
    data[i + 28] = way.x;
    data[i + 29] = way.y;
    data[i + 30] = way.z;
    this.seed = (this.seed + 0.618034) % 1;
    data[i + 31] = this.seed;
  }
}

const way = new Vector3();
