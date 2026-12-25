import { Constants } from '@babylonjs/core/Engines/constants';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { DEPTH_GLSL, FRAME_GLSL, MATH_GLSL, VEIL_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 96;
/** The quad is larger than the ring, for its glow. */
const MARGIN = 1.35;

/** Patterns on a flat disc in space. The numbers are used by the shader. */
export const RingKind = {
  /** One even line. */
  Line: 0,
  /** Broken line that turns, with a second, finer one inside. */
  Dashes: 1,
  /** Arrows on the rim that point through the ring along its normal. */
  Gate: 2,
  /** A fan of light that sweeps around like a radar. */
  Sweep: 3,
  /** Several lines that shrink towards the middle: something is pulled in here. */
  Inwards: 4,
  /** Notched rim with a clear middle, like a lens that opens. */
  Iris: 5,
  /** Not a ring but a glare that always faces the camera, see `flare`. */
  Flare: 6,
} as const;
export type RingKind = (typeof RingKind)[keyof typeof RingKind];

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
attribute vec3 position;
attribute vec4 place;
attribute vec4 facing;
attribute vec4 tint;
attribute vec4 state;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vState;
varying float vView;
varying float vPixel;
varying float vSoft;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = vec2(0.0);
  vColor = vec3(0.0);
  vState = state;
  vView = 0.0;
  vPixel = 1.0;
  vSoft = 1.0;
  if (place.w <= 0.0) return;
  vec3 n = facing.xyz;
  vec3 side = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 up = cross(side, n);
  float c = cos(facing.w);
  float s = sin(facing.w);
  vec2 q = position.xy * ${MARGIN.toFixed(2)};
  vec3 p = place.xyz + (side * (q.x * c - q.y * s) + up * (q.x * s + q.y * c)) * place.w;
  gl_Position = viewProjection * vec4(p, 1.0);
  vUv = q;
  float far = distance(eye, place.xyz);
  vPixel = max(far - place.w, 1.0) * pixel / place.w;
  vView = dot(p - eye, eyeForward);
  vSoft = max(place.w * 0.04, 0.3);
  vColor = tint.rgb * tint.w * clearTo(place.xyz);
}`;

const fragmentSource = `
precision highp float;
${DEPTH_GLSL}
${MATH_GLSL}
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vState;
varying float vView;
varying float vPixel;
varying float vSoft;
/** Line at radius \`at\`: sharp core, soft glow, never thinner than a pixel. */
float line(float r, float at, float width) {
  float w = max(width, vPixel * 0.8);
  float d = abs(r - at) / w;
  return (exp(-d * d * 1.3) + 0.2 / (1.0 + d * d * 0.35)) * min(width / w + 0.25, 1.0);
}
void main() {
  float kind = vState.x;
  float x = vState.y;
  float width = vState.z;
  float now2 = vState.w;
  float r = length(vUv);
  if (r > ${MARGIN.toFixed(2)}) discard;
  float a = atan(vUv.y, vUv.x) / TAU + 0.5;
  float light = 0.0;
  if (kind < 0.5) {
    light = line(r, 1.0, width) + smoothstep(0.6, 1.0, r) * step(r, 1.0) * 0.08;
  } else if (kind < 1.5) {
    float dash = smoothstep(0.0, 0.03, abs(fract(a * 12.0 + now2 * 0.12) - 0.5) - 0.12);
    float ticks = smoothstep(0.0, 0.03, abs(fract(a * 48.0 - now2 * 0.3) - 0.5) - 0.3);
    light = line(r, 1.0, width) * (0.2 + 0.8 * dash) + line(r, 0.9, width * 0.5) * 0.4 * ticks;
  } else if (kind < 2.5) {
    // Short marks run inwards from the rim, so the way through is clear from the side as well.
    float beat = fract(now2 * 0.8);
    float cell = abs(fract(a * 24.0) - 0.5) * TAU / 24.0;
    float mark = smoothstep(0.012 + vPixel, 0.012, cell)
      * smoothstep(0.045, 0.03, abs(r - 0.94 + 0.11 * beat)) * sin(beat * 3.1416);
    float run = 0.55 + 0.45 * sin((a * 8.0 - now2 * 0.5) * TAU);
    light = line(r, 1.0, width) * (0.6 + 0.6 * run) + mark * 0.4
      + smoothstep(0.55, 1.0, r) * step(r, 1.0) * 0.06;
  } else if (kind < 3.5) {
    float turn = fract(a - now2 * 0.55);
    float fan = pow(turn, 7.0) * step(r, 1.0) * smoothstep(0.02, 0.1, r);
    light = fan * (0.25 + 0.5 * r) + line(r, 1.0, width) * 0.6
      + (line(r, 0.5, width * 0.6) + line(r, 0.25, width * 0.6)) * 0.2;
  } else if (kind < 4.5) {
    for (int i = 0; i < 4; i++) {
      float y = fract(x + float(i) * 0.25);
      float at = 1.0 - y;
      light += line(r, at, width * (0.4 + at)) * smoothstep(0.0, 0.25, y) * smoothstep(1.0, 0.75, y);
    }
  } else if (kind > 5.5) {
    float edge = max(1.0 - r, 0.0);
    // Uneven rays keep a steady light from looking like a painted disc.
    float rays = noise2(vec2(a * 26.0, now2 * 0.7)) * noise2(vec2(a * 9.0 + 4.0, now2 * 0.4 + 7.0));
    rays *= smoothstep(0.0, 0.1, a) * smoothstep(1.0, 0.9, a);
    light = edge * edge * (0.22 + 0.5 * rays) + 1.5 * exp(-r * r * 40.0) + 3.0 * exp(-r * r * 420.0);
  } else {
    float notch = smoothstep(0.36, 0.42, abs(fract(a * 6.0 + now2 * 0.1) - 0.5));
    float open = mix(0.25, 1.0, x);
    light = line(r, open, width) + line(r, 1.0, width * 0.7) * notch * 1.2
      + line(r, 1.08, width * 0.4) * (1.0 - notch) * 0.5;
  }
  float seen = smoothstep(-vSoft, vSoft * 0.4, sceneDistance() - vView);
  vec3 white = vec3(dot(vColor, vec3(0.33)));
  vec3 color = mix(vColor, white, clamp(light * 0.16, 0.0, 0.45));
  gl_FragColor = vec4(color * light * seen * smoothstep(${MARGIN.toFixed(2)}, 1.12, r), 1.0);
}`;

/** Flat circles of light with a direction in space: gates, pulls, sweeps, places of arrival. */
export class Rings {
  private readonly quads: InstancedQuads<'place' | 'facing' | 'tint' | 'state'>;
  private count = 0;

  constructor(private readonly frame: VfxFrame) {
    const material = frame.createMaterial('rings', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'place', 'facing', 'tint', 'state'],
      alphaMode: Constants.ALPHA_ONEONE,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.quads = new InstancedQuads(
      'rings',
      CAPACITY,
      { place: 4, facing: 4, tint: 4, state: 4 },
      material,
      frame.scene,
    );
    this.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.quads.mesh.alphaIndex = EFFECT_ORDER.glows;
  }

  begin(): void {
    this.count = 0;
  }

  /** For this frame only. `width` is a share of the radius, `x` runs from 0 to 1. */
  add(
    kind: RingKind,
    position: Vector3,
    normal: Vector3,
    radius: number,
    color: Color3,
    power: number,
    width = 0.02,
    x = 0,
    turn = 0,
  ): void {
    if (this.count >= CAPACITY || power <= 0.001 || radius <= 0) return;
    const { data, stride } = this.quads;
    const i = this.count++ * stride;
    data[i] = position.x;
    data[i + 1] = position.y;
    data[i + 2] = position.z;
    data[i + 3] = radius;
    data[i + 4] = normal.x;
    data[i + 5] = normal.y;
    data[i + 6] = normal.z;
    data[i + 7] = turn;
    data[i + 8] = color.r;
    data[i + 9] = color.g;
    data[i + 10] = color.b;
    data[i + 11] = power;
    data[i + 12] = kind;
    data[i + 13] = x;
    data[i + 14] = width;
    data[i + 15] = this.frame.now % 1000;
  }

  /** A steady point of light with its glow, for this frame only. */
  flare(position: Vector3, radius: number, color: Color3, power: number): void {
    this.frame.eye.subtractToRef(position, toEye);
    if (toEye.lengthSquared() < 1) return;
    this.add(RingKind.Flare, position, toEye.normalize(), radius, color, power);
  }

  end(): void {
    this.quads.upload(this.count);
  }

  warmUp(): void {
    this.quads.warmUp();
  }

  dispose(): void {
    this.quads.dispose();
  }
}

const toEye = new Vector3();
