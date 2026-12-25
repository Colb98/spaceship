import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { DEPTH_GLSL, FIRE_GLSL, FRAME_GLSL, MATH_GLSL, VEIL_GLSL } from './glsl';
import { ParticleBatch } from './ParticleBatch';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

/** Shapes of light. The numbers are used by the shader. */
export const GlowKind = {
  /** Round, with a hot middle. */
  Soft: 0,
  /** Flash with irregular rays. */
  Star: 1,
  /** Edge of an expanding shell of gas. */
  Shell: 2,
  /** Tongue of flame along `axis`, for muzzles. */
  Muzzle: 3,
  /** Glow with fine hairs of light, where current touches metal. */
  Brush: 4,
  /** Molten spot lying on a surface with normal `axis`. */
  Spot: 5,
  /** Horizontal lens streak. */
  Streak: 6,
} as const;
export type GlowKind = (typeof GlowKind)[keyof typeof GlowKind];

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
attribute vec3 position;
attribute vec4 origin;
attribute vec4 drift;
attribute vec4 axis;
attribute vec4 look;
attribute vec4 tint;
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vLook;
varying float vView;
varying float vSize;
void main() {
  float age = now - origin.w;
  float x = age / drift.w;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy;
  vColor = vec4(0.0);
  vLook = vec4(look.x, x, look.w, age);
  vView = 0.0;
  vSize = 1.0;
  if (!(x >= 0.0 && x < 1.0)) return;
  float kind = look.x;
  vec3 center = origin.xyz + drift.xyz * age;
  float grow = 1.0 - (1.0 - x) * (1.0 - x);
  float size = mix(look.y, look.z, grow);
  vec3 toEye = eye - center;
  float far = length(toEye);
  vec3 forward = toEye / max(far, 1e-3);
  vec3 p;
  if (kind > 2.5 && kind < 3.5) {
    // A band along the axis that turns to the camera.
    float len = length(axis.xyz);
    vec3 along = axis.xyz / max(len, 1e-3);
    vec3 side = normalize(cross(along, forward) + vec3(1e-6));
    len *= mix(0.55, 1.0, grow);
    // Seen from behind, a tongue of flame is as wide as it is deep.
    float facing = abs(dot(along, forward));
    vec3 up = normalize(mix(along, cross(forward, side), smoothstep(0.75, 1.0, facing)));
    p = center + up * (position.y * 0.5 + 0.5 * (1.0 - facing * facing)) * len
      + side * position.x * size;
  } else if (kind > 4.5 && kind < 5.5) {
    vec3 side = normalize(cross(axis.xyz, abs(axis.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
    vec3 up = cross(axis.xyz, side);
    p = center + (side * position.x + up * position.y) * size + axis.xyz * 0.06
      + forward * min(far * 0.004, 0.5);
  } else {
    vec3 side = normalize(cross(eyeUp, forward));
    vec3 up = cross(forward, side);
    float wide = kind > 5.5 ? 1.0 : 1.0;
    float high = kind > 5.5 ? 0.05 : 1.0;
    p = center + side * position.x * size * wide + up * position.y * size * high;
  }
  gl_Position = viewProjection * vec4(p, 1.0);
  vView = dot(p - eye, eyeForward);
  vSize = size;
  float envelope = pow(1.0 - x, axis.w);
  // A flash that fills the screen would only blind the player: the larger it looks, the
  // weaker it gets.
  float apparent = size / max(far, 0.5);
  float near = smoothstep(0.0, 4.0, far)
    * (kind < 2.5 || kind > 5.5 ? 1.0 / (1.0 + 2.6 * apparent * apparent) : 1.0);
  vColor = vec4(tint.rgb * envelope * near * clearTo(center),
    kind > 0.5 && kind < 1.5 ? smoothstep(0.5, 0.14, apparent) : tint.a);
}`;

const fragmentSource = `
precision highp float;
${DEPTH_GLSL}
${MATH_GLSL}
${FIRE_GLSL}
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vLook;
varying float vView;
varying float vSize;
void main() {
  float kind = vLook.x;
  float x = vLook.y;
  float seed = vLook.z;
  float r = length(vUv);
  float px = fwidth(r);
  vec3 color = vColor.rgb;
  float light = 0.0;
  float edge = max(1.0 - r, 0.0);
  if (kind < 0.5) {
    light = edge * edge * (0.35 + 1.6 * exp(-r * r * 14.0));
  } else if (kind < 1.5) {
    // No flash is a disc: gas and light burst out further on some sides.
    vec2 way = vUv / max(r, 1e-3);
    float uneven = noise2(way * 1.9 + seed * 7.0) * 0.6 + noise2(way * 5.3 + seed * 3.0) * 0.4;
    float q = r / (0.5 + 0.95 * uneven);
    light = exp(-q * q * 30.0) * 2.1 + exp(-q * 7.5) * 0.7 * edge + edge * edge * edge * 0.1;
    // Fine rays from the lens, only while the flash is a small thing in the picture.
    if (vColor.a > 0.01) {
      float a = atan(vUv.y, vUv.x);
      float rays = noise2(vec2(a * 7.0 + seed * 7.0, seed)) * 0.55
        + noise2(vec2(a * 23.0 + seed * 3.0, seed + 4.0)) * 0.45;
      // Joins the ends of the angle, where the noise does not repeat.
      rays = mix(0.5, rays, smoothstep(3.14159, 2.6, abs(a)));
      float reach = min(0.1 + 1.7 * rays * rays * rays, 0.95);
      light += pow(max(1.0 - r / reach, 0.0), 2.6) * 0.4 * (1.0 - x) * vColor.a;
    }
    color = mix(color, vec3(dot(color, vec3(0.33))) * 1.4, exp(-q * q * 26.0) * 0.75);
  } else if (kind < 2.5) {
    // Thin shell of gas, torn by what it has run through: the line of sight is longest near the rim.
    vec2 way = vUv / max(r, 1e-3);
    float torn = noise2(way * 3.1 + seed * 5.0) * 0.6 + noise2(way * 9.0 + seed * 9.0) * 0.4;
    float inner = 0.95 + 0.03 * noise2(way * 6.0 + seed * 3.0);
    float shell = r < inner ? exp((r - inner) * 15.0) : max(1.0 - (r - inner) / 0.018, 0.0);
    float wisps = noise2(way * 26.0 + vec2(r * 9.0, seed)) * 0.5 + 0.5;
    light = shell * pow(torn, 2.4) * 2.6 * wisps * 0.5 * smoothstep(0.0, 0.25, x);
  } else if (kind < 3.5) {
    float along = vUv.y * 0.5 + 0.5;
    float flicker = noise2(vec2(vUv.x * 4.0 + seed * 9.0, along * 5.0 - vLook.w * 60.0 + seed));
    float widthAt = mix(0.25, 1.0, sqrt(along)) * (1.0 - along * along) * 1.25;
    float body = max(1.0 - abs(vUv.x) / max(widthAt * (0.55 + 0.7 * flicker), 0.02), 0.0);
    light = pow(body, 1.4) * (1.5 - along) * smoothstep(0.0, 0.16, along) + exp(-r * r * 9.0) * 0.7 * edge;
  } else if (kind < 4.5) {
    // Hairs of light that feel their way outwards, new ones about thirty times a second.
    float beat = floor(vLook.w * 30.0) + seed * 13.0;
    float hairs = 0.0;
    for (int i = 0; i < 7; i++) {
      vec3 dice = hash3(float(i) * 7.1 + beat);
      vec2 way = vec2(cos(dice.x * TAU), sin(dice.x * TAU));
      float along = dot(vUv, way);
      float reach = mix(0.25, 0.95, dice.y * dice.y);
      if (along < 0.0 || along > reach) continue;
      float x2 = along * 7.0 + dice.z * 31.0;
      float bend = (noise2(vec2(x2, beat)) - 0.5) * 0.34 + (noise2(vec2(x2 * 3.1, beat)) - 0.5) * 0.13;
      float d = abs(dot(vUv, vec2(-way.y, way.x)) - bend * smoothstep(0.0, 0.25, along));
      float w = 0.007 + px * 0.7;
      hairs += (exp(-d * d / (w * w)) + 0.14 / (1.0 + d * d / (w * w * 9.0)))
        * (1.0 - along / reach) * 0.012 / w;
    }
    float flutter = 0.55 + 0.45 * hash1(beat);
    float hot = exp(-r * r * 260.0) * 2.6;
    light = (hot + 0.05 * edge * edge / (r + 0.06) + hairs * 1.6 * edge) * flutter;
    color = mix(color, vec3(dot(color, vec3(0.34))) * 1.7, clamp(hot * 0.5 + hairs * 0.5, 0.0, 0.8));
  } else if (kind < 5.5) {
    float grain = noise2(vUv * 5.0 + seed * 11.0) * 0.6 + noise2(vUv * 13.0 + seed) * 0.4;
    float shape = max(1.0 - r * (0.75 + 0.7 * grain), 0.0);
    float heat = shape * (1.0 - x) * 1.15;
    light = 1.0;
    color = mix(color * shape * shape, heatLight(heat) * dot(color, vec3(0.4)), vColor.a)
      * smoothstep(0.0, 0.3, shape);
  } else {
    float d = abs(vUv.y);
    light = pow(max(1.0 - abs(vUv.x), 0.0), 3.0) * pow(max(1.0 - d, 0.0), 3.0);
  }
  float behind = sceneDistance() - vView;
  float seen = kind > 4.5 && kind < 5.5
    ? smoothstep(-0.6, -0.1, behind)
    : smoothstep(-vSize * 0.45, vSize * 0.3, behind);
  gl_FragColor = vec4(color * light * seen, 1.0);
}`;

/** Description of the next glow. One instance is reused: set every field that matters. */
export class GlowSpec {
  kind: GlowKind = GlowKind.Soft;
  readonly position = new Vector3();
  readonly drift = new Vector3();
  life = 0.1;
  /** Radius at birth and at death, in metres. */
  startSize = 1;
  endSize = 1;
  /** Direction and length of muzzles, unit normal of spots. */
  readonly axis = new Vector3(0, 1, 0);
  /** Exponent of the fading: 1 is even, 3 is over almost at once. */
  fade = 1.5;
  /** Linear light. */
  readonly tint = new Color3(1, 1, 1);
  /** Spots only: 1 cools like molten metal, 0 keeps the tint. */
  heatShare = 0;
}

/** Flashes, halos, muzzle flames and molten spots: everything that is only light. */
export class Glows {
  readonly spec = new GlowSpec();
  readonly batch: ParticleBatch<'origin' | 'drift' | 'axis' | 'look' | 'tint'>;
  private seed = 1;

  constructor(
    private readonly frame: VfxFrame,
    capacity: number,
  ) {
    const material = frame.createMaterial('glows', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'origin', 'drift', 'axis', 'look', 'tint'],
      alphaMode: Constants.ALPHA_ONEONE,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.batch = new ParticleBatch(
      'glows',
      capacity,
      { origin: 4, drift: 4, axis: 4, look: 4, tint: 4 },
      material,
      frame.scene,
    );
    this.batch.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.batch.quads.mesh.alphaIndex = EFFECT_ORDER.glows;
  }

  /** Adds the glow described by `spec`, born at simulation time `birth`. */
  emit(birth: number): void {
    const { spec, batch } = this;
    const { data } = batch.quads;
    // Molten metal is no flash: it stays as it is.
    const glare = spec.kind === GlowKind.Spot ? 1 : this.frame.glare;
    const i = batch.allocate(birth + spec.life);
    data[i] = spec.position.x;
    data[i + 1] = spec.position.y;
    data[i + 2] = spec.position.z;
    data[i + 3] = birth;
    data[i + 4] = spec.drift.x;
    data[i + 5] = spec.drift.y;
    data[i + 6] = spec.drift.z;
    data[i + 7] = spec.life;
    data[i + 8] = spec.axis.x;
    data[i + 9] = spec.axis.y;
    data[i + 10] = spec.axis.z;
    data[i + 11] = spec.fade;
    data[i + 12] = spec.kind;
    data[i + 13] = spec.startSize;
    data[i + 14] = spec.endSize;
    data[i + 15] = this.seed * 0.137;
    data[i + 16] = spec.tint.r * glare;
    data[i + 17] = spec.tint.g * glare;
    data[i + 18] = spec.tint.b * glare;
    data[i + 19] = spec.heatShare;
    this.seed = (this.seed % 499) + 1;
  }
}
