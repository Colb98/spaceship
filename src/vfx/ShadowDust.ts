import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 6;
const WIDTH = 260;
const BACK = 210;
const FRONT = 1150;

const fragmentSource = `
${VOLUME_GLSL}
${VOLUME_NOISE_GLSL}
uniform vec3 sunColor;
const int STEPS = 18;
float segment(vec2 p, vec2 end) {
  float along = clamp(dot(p, end) / max(dot(end, end), 1e-3), -1.0, 1.0);
  return length(p - end * along);
}
void main() {
  Ray ray = volumeRay();
  float power = vState.x;
  float hasShadow = vState.y;
  float yaw = vState.z;
  vec3 o = ray.from;
  vec3 w = ray.way;
  // The tail is a drum around the axis of the light.
  float a = max(dot(w.xy, w.xy), 1e-6);
  float b = dot(o.xy, w.xy);
  float h = b * b - a * (dot(o.xy, o.xy) - ${(WIDTH * WIDTH).toFixed(1)});
  if (h <= 0.0) discard;
  h = sqrt(h);
  float wz = abs(w.z) < 1e-5 ? 1e-5 : w.z;
  vec2 slab = (vec2(-${BACK.toFixed(1)}, ${FRONT.toFixed(1)}) - o.z) / wz;
  float t0 = max(max((-b - h) / a, min(slab.x, slab.y)), 0.0);
  float t1 = min(min((-b + h) / a, max(slab.x, slab.y)), ray.end);
  if (t1 <= t0) discard;
  // Outline of the body as the sun sees it, in the plane across the light.
  vec2 spire = vec2(vSide.y, vUp.y) * 122.0;
  vec2 prisms[4];
  for (int i = 0; i < 4; i++) {
    float a = yaw + float(i) * 1.5707963;
    vec3 at = vec3(cos(a), 0.0, sin(a)) * 98.0;
    prisms[i] = vec2(dot(at, vSide), dot(at, vUp));
  }
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float dt = (t1 - t0) / float(STEPS);
  float t = t0 + dt * dither;
  float lit = 0.0;
  float dark = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = o + w * t;
    // A tail that is hardly wider than the body: the shadow takes most of its light away.
    float across = length(p.xy) / (92.0 + max(p.z, 0.0) * 0.03);
    float along = p.z > 0.0 ? p.z / 780.0 : p.z / -110.0;
    float dust = exp(-across * across * 1.5) * exp(-along * along * 1.7);
    // Whoever flies through the tail keeps a clear view.
    dust *= smoothstep(20.0, 260.0, t);
    if (dust < 0.004) {
      t += dt;
      continue;
    }
    vec4 wisps = textureLod(volumeNoise, p / 190.0 + vSeed + now * 0.004, 0.0);
    dust *= 0.5 + 1.0 * wisps.r * wisps.r + 0.4 * smoothstep(0.9, 1.0, wisps.a);
    // The edge of a shadow softens with the way the light has gone.
    float soft = 4.0 + max(p.z, 0.0) * 0.012;
    float body = min(length(p.xy) - 62.0, segment(p.xy, spire) - 17.0);
    for (int k = 0; k < 4; k++) body = min(body, length(p.xy - prisms[k]) - 24.0);
    float shade = smoothstep(soft, -soft, body) * smoothstep(-20.0, 30.0, p.z) * hasShadow;
    lit += dust * (1.0 - shade);
    dark += dust * shade;
    t += dt;
  }
  float light = lit * dt * power * 0.0076;
  float cover = 1.0 - exp(-dark * dt * power * 0.016);
  // Seen through its own shadow, the dust in front of it is all that still shines.
  vec3 color = vTint.rgb * sunColor * light / (1.0 + light * 0.9);
  // Shaded dust takes light away from the stars behind it: the shaft is darker than the sky.
  gl_FragColor = vec4(color, cover * 0.9);
}`;

/**
 * Bright crystal dust around the Prism Warden and its images. Only the real one throws a shadow
 * into it, a dark shaft that points away from the star.
 */
export class ShadowDust {
  private readonly boxes: VolumeBoxes;
  private readonly away = new Vector3();

  constructor(
    private readonly frame: VfxFrame,
    noise: BaseTexture,
  ) {
    this.boxes = new VolumeBoxes(
      frame,
      'shadowDust',
      CAPACITY,
      fragmentSource,
      Constants.ALPHA_PREMULTIPLIED,
      EFFECT_ORDER.clouds,
      { samplers: ['volumeNoise'] },
    );
    this.boxes.material.setTexture('volumeNoise', noise);
  }

  begin(): void {
    this.boxes.begin();
  }

  /** For this frame only. `yaw` is the turn of the body about the vertical. */
  add(position: Vector3, yaw: number, power: number, castsShadow: boolean, seed: number): void {
    if (power <= 0.005) return;
    this.frame.sunDirection.scaleToRef(-1, this.away);
    this.boxes.add(
      position,
      this.away,
      seed,
      WIDTH,
      -BACK,
      FRONT,
      0,
      DUST,
      1,
      power,
      castsShadow ? 1 : 0,
      yaw,
      0,
    );
  }

  end(): void {
    this.boxes.end();
  }

  warmUp(): void {
    this.boxes.warmUp();
  }

  dispose(): void {
    this.boxes.dispose();
  }
}

const DUST = { r: 0.8, g: 0.74, b: 1 };
