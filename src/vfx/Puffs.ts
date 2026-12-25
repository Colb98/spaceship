import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FLIPBOOK_CROP, FLIPBOOK_FRAMES, FLIPBOOK_GRID, FLIPBOOK_MOTION_RANGE } from './flipbooks';
import type { FlipbookLayer, Flipbooks } from './flipbooks';
import { DEPTH_GLSL, FIRE_GLSL, FRAME_GLSL, LIGHTS_GLSL, LIGHT_COUNT, VEIL_GLSL } from './glsl';
import { ParticleBatch } from './ParticleBatch';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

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
varying vec2 vUv;
varying vec4 vFrame;
varying vec4 vTint;
varying vec3 vSun;
varying vec3 vGlow;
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
  vec3 side = normalize(cross(eyeUp, forward));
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
  for (int i = 0; i < ${String(LIGHT_COUNT)}; i++) {
    vec3 d = lightPlaces[i].xyz - center;
    vGlow += lightColors[i].rgb / (dot(d, d) + size * size * 1.5 + 4.0);
  }
  // Inside of a cloud the picture must stay clear enough to fly by.
  float near = smoothstep(size * 0.3, size * 1.7, far);
  float leave = smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.72, 1.0, x));
  vTint = vec4(tint.rgb, tint.a * near * leave * clearTo(center));
  // Gain of the heat, and how far the smoke has been eaten away.
  // White-hot for the first moments only: a real fireball is orange almost at once.
  float cooling = exp(-fire.y * x * 3.0) * (0.8 + 0.55 * exp(-x * 16.0));
  vFire = vec4(fire.x * cooling, fire.w * smoothstep(0.35, 1.0, x), fire.z, 0.0);
  vDepth = vec2(dot(p - eye, eyeForward), size);
}`;

const fragmentSource = `
precision highp float;
precision highp sampler2DArray;
${DEPTH_GLSL}
${FIRE_GLSL}
${CROP_GLSL}
uniform vec3 sunColor;
uniform vec3 ambientColor;
uniform highp sampler2DArray sheetMain;
uniform highp sampler2DArray sheetDetail;
varying vec2 vUv;
varying vec4 vFrame;
varying vec4 vTint;
varying vec3 vSun;
varying vec3 vGlow;
varying vec4 vFire;
varying vec2 vDepth;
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
  vec3 placeA = tileAt(uvA, frame);
  vec3 placeB = tileAt(uvB, frame + 1.0);
  vec4 main = mix(texture(sheetMain, placeA), texture(sheetMain, placeB), t);
  vec4 detail = mix(texture(sheetDetail, placeA), texture(sheetDetail, placeB), t);

  float eaten = vFire.y;
  float alpha = clamp((main.g - eaten) / max(1.0 - eaten, 0.05), 0.0, 1.0);
  float behind = sceneDistance() - vDepth.x;
  float seen = smoothstep(-0.55, 0.45, behind / vDepth.y);
  // Smoke that reaches the border of its tile must not end in a straight cut.
  alpha *= vTint.a * seen * smoothstep(1.03, 0.8, length(vUv));
  if (alpha < 0.002) discard;

  vec3 slope = vec3(detail.xy - 0.5, main.a - 0.5);
  float sun = clamp(main.b + dot(slope, vSun) * 1.9, 0.0, 1.0);
  sun *= sun * 1.35;
  vec3 smoke = vTint.rgb * (sunColor * sun + ambientColor * (0.35 + main.b) + vGlow * main.b * 0.3);
  // Outer lobes cool first and carry soot; the folds between them show the fire inside.
  float fold = clamp(1.25 - main.b * 0.95, 0.25, 1.25);
  float heat = pow(main.r, 1.9) * 1.45 * fold * vFire.x;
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
    'origin' | 'velocity' | 'drift' | 'shape' | 'anim' | 'tint' | 'fire'
  >;

  constructor(frame: VfxFrame, capacity: number, flipbooks: Flipbooks) {
    const material = frame.createMaterial('puffs', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'origin', 'velocity', 'drift', 'shape', 'anim', 'tint', 'fire'],
      samplers: ['sheetMain', 'sheetDetail'],
      alphaMode: Constants.ALPHA_PREMULTIPLIED,
      usesLights: true,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    material.setTexture('sheetMain', flipbooks.main);
    material.setTexture('sheetDetail', flipbooks.detail);
    this.batch = new ParticleBatch(
      'puffs',
      capacity,
      { origin: 4, velocity: 4, drift: 4, shape: 4, anim: 4, tint: 4, fire: 4 },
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
  }
}
