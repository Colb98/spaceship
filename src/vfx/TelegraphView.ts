import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Telegraph } from '@/contracts/telegraph';

import { DANGER_RED } from './palette';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 48;
/** The warning opens like a shutter instead of popping in. */
const OPEN_SECONDS = 0.14;
const CLOSE_SECONDS = 0.16;

const ShapeCode = { beam: 0, corridor: 1, sphere: 2, cone: 3 } as const;

const volumeSource = `
${VOLUME_GLSL}
#ifdef ABSORB
uniform vec3 veil;
#else
uniform vec3 danger;
#endif
const float FAR = 1e9;
/** Entry and exit of a line through a capsule along z. x > y means a miss. */
vec2 meetSphere(vec3 o, vec3 w, float z, float r) {
  vec3 q = o - vec3(0.0, 0.0, z);
  float b = dot(q, w);
  float h = b * b - dot(q, q) + r * r;
  if (h < 0.0) return vec2(FAR, -FAR);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
vec2 meetCapsule(vec3 o, vec3 w, float len, float r) {
  vec2 span = vec2(FAR, -FAR);
  if (r <= 0.0) return span;
  float a = dot(w.xy, w.xy);
  float b = dot(o.xy, w.xy);
  float c = dot(o.xy, o.xy) - r * r;
  float wz = abs(w.z) < 1e-6 ? 1e-6 : w.z;
  vec2 slab = vec2(-o.z / wz, (len - o.z) / wz);
  slab = vec2(min(slab.x, slab.y), max(slab.x, slab.y));
  float h = b * b - a * c;
  if (h > 0.0 && a > 1e-9) {
    h = sqrt(h);
    vec2 tube = vec2(max((-b - h) / a, slab.x), min((-b + h) / a, slab.y));
    if (tube.x < tube.y) span = tube;
  } else if (a <= 1e-9 && c < 0.0) {
    span = slab;
  }
  vec2 start = meetSphere(o, w, 0.0, r);
  vec2 end = meetSphere(o, w, len, r);
  span.x = min(span.x, min(start.x, end.x));
  span.y = max(span.y, max(start.y, end.y));
  return span;
}
vec2 meetCone(vec3 o, vec3 w, float len, float k) {
  vec2 span = vec2(FAR, -FAR);
  if (len <= 0.0) return span;
  float a = dot(w.xy, w.xy) - k * k * w.z * w.z;
  float b = dot(o.xy, w.xy) - k * k * o.z * w.z;
  float c = dot(o.xy, o.xy) - k * k * o.z * o.z;
  float h = b * b - a * c;
  if (h > 0.0 && abs(a) > 1e-9) {
    h = sqrt(h);
    float t0 = (-b - h) / a;
    float t1 = (-b + h) / a;
    float z0 = o.z + w.z * t0;
    float z1 = o.z + w.z * t1;
    if (z0 >= 0.0 && z0 <= len) span = vec2(min(span.x, t0), max(span.y, t0));
    if (z1 >= 0.0 && z1 <= len) span = vec2(min(span.x, t1), max(span.y, t1));
  }
  float wz = abs(w.z) < 1e-6 ? 1e-6 : w.z;
  float tc = (len - o.z) / wz;
  if (length(o.xy + w.xy * tc) <= k * len) span = vec2(min(span.x, tc), max(span.y, tc));
  return span;
}
/** Smallest distance between the ray and the segment on the axis, and where it is reached. */
vec2 nearestToAxis(vec3 o, vec3 w, float len) {
  float a = dot(w.xy, w.xy);
  float t = a > 1e-9 ? -dot(o.xy, w.xy) / a : 0.0;
  float z = clamp(o.z + w.z * t, 0.0, len);
  t = max(dot(vec3(0.0, 0.0, z) - o, w), 0.0);
  z = clamp(o.z + w.z * t, 0.0, len);
  vec3 q = o + w * t - vec3(0.0, 0.0, z);
  return vec2(length(q), t);
}
float line(float distanceInPixels, float width) {
  return smoothstep(width + 0.75, width - 0.75, distanceInPixels);
}
/** Rings on the surface that run with the attack. Returns coverage of the thin lines. */
float rings(float z, float t, float spacing, float width) {
  float s = z / spacing - now * 1.6;
  float d = abs(fract(s) - 0.5) * 2.0;
  float px = t * pixel / spacing * 2.0;
  return smoothstep(1.0 - (width + 1.0) * px, 1.0 - width * px * 0.4, d)
    * smoothstep(0.35, 0.05, px);
}
void main() {
  Ray ray = volumeRay();
  float radius = vTint.x;
  float len = vTint.y;
  float slope = vTint.z;
  float open = vTint.w;
  float progress = vState.x;
  float locked = vState.y;
  float beat = vState.z;
  float close = vState.w;
  bool isCone = vExtent.w > 2.5;
  bool isBall = vExtent.w > 1.5 && !isCone;
  float reach = isBall ? 0.0 : len;

  vec2 outer = isCone ? meetCone(ray.from, ray.way, len, slope)
    : meetCapsule(ray.from, ray.way, reach, radius);
  if (outer.x > outer.y || outer.y <= 0.0 || outer.x >= ray.end) discard;
  bool isInside = outer.x <= 0.0;
  float enter = max(outer.x, 0.0);
  float leave = min(outer.y, ray.end);
  vec2 inner = isCone ? meetCone(ray.from, ray.way, len * progress, slope)
    : meetCapsule(ray.from, ray.way, reach, radius * progress);
  float thick = mix(1.5, 3.4, locked) * (1.0 + 0.35 * beat * locked);

  // Outline of the volume, a fixed number of pixels wide at every distance.
  float edge = 0.0;
  float halo = 0.0;
  float core = 0.0;
  vec3 p = ray.from + ray.way * enter;
  if (isCone) {
    float local = max(p.z * slope, 1e-3);
    vec3 n = normalize(vec3(p.xy / local, -slope));
    bool onCap = p.z > len * 0.9995;
    float facing = onCap ? 1.0 : abs(dot(n, ray.way)) / max(length(ray.way.xy), 0.05);
    float margin = local * (1.0 - sqrt(max(1.0 - facing * facing, 0.0)));
    float rim = min(abs(length(p.xy) - len * slope) + abs(p.z - len), 1e6);
    vec3 q = ray.from + ray.way * outer.y;
    float rimBack = abs(length(q.xy) - len * slope) + abs(q.z - len);
    float px = 1.0 / max(enter * pixel, 1e-4);
    float pxBack = 1.0 / max(outer.y * pixel, 1e-4);
    if (!isInside) edge = max(line(margin * px, thick), line(rim * px, thick));
    if (outer.y < ray.end) edge = max(edge, line(rimBack * pxBack, thick * 0.7) * 0.75);
    halo = exp(-margin * px / 14.0) * (isInside ? 0.0 : 1.0);
  } else {
    vec2 axis = nearestToAxis(ray.from, ray.way, reach);
    float px = 1.0 / max(axis.y * pixel, 1e-4);
    float margin = (radius - axis.x) * px;
    if (!isInside && axis.y < ray.end + radius) {
      edge = line(margin, thick);
      halo = exp(-margin / 14.0);
    }
    // The front of the growing fill has its own line: it meets the outline at the impact.
    float gap = (radius * progress - axis.x) * px;
    if (gap > 0.0 && axis.y < ray.end) {
      core = line(gap, 1.1) * 0.8 + exp(-gap / 10.0) * 0.35;
    }
  }

  float fill = 0.0;
  float a = max(inner.x, 0.0);
  float b = min(inner.y, ray.end);
  if (b > a) {
    float scale = isCone ? len * slope : radius;
    // A cone is often seen from its tip, where the way through it is long.
    fill = 1.0 - exp(-(b - a) / scale * (isCone ? 0.3 : 0.9));
    // Whoever is inside has to see the way out.
    if (isInside) fill *= 0.65;
    if (isCone) {
      vec3 q = ray.from + ray.way * a;
      vec3 r = ray.from + ray.way * b;
      float px = 1.0 / max(a * pixel, 1e-4);
// Border of the disc that runs from the tip to the far end.
      float ringA = abs(length(q.xy) - len * progress * slope) + abs(q.z - len * progress);
      float ringB = abs(length(r.xy) - len * progress * slope) + abs(r.z - len * progress);
      core = line(min(ringA, ringB) * px * 0.7, 1.5) * 0.8
        + smoothstep(len * 0.05, 0.0, len * progress - max(q.z, r.z)) * 0.1;
    }
  }

  // Lines on both walls make the shape readable, also from the inside.
  float spacing = isBall ? radius * 0.5 : max(radius * 1.6, 10.0);
  float wall = 0.0;
  vec3 q = ray.from + ray.way * outer.y;
  if (outer.y < ray.end) wall += rings(q.z, outer.y, spacing, 1.6) * (isInside ? 0.9 : 0.35);
  if (!isInside) wall += rings(p.z, enter, spacing, 1.6) * 0.4;
  float shell = 1.0 - exp(-(leave - enter) / max(isCone ? p.z * slope : radius, 1.0) * 0.5);

  // Where rock or hull enters the volume, the border lies on it as a bright line.
  float cut = 0.0;
  if (ray.end < 1e8) {
    float soft = max(ray.end * pixel * 6.0, radius * 0.015 + 0.1);
    if (!isInside) cut = smoothstep(soft, 0.0, ray.end - enter);
    cut = max(cut, smoothstep(soft, 0.0, abs(outer.y - ray.end)) * 0.9);
  }

  float alarm = 0.72 + 0.28 * beat;
  float outline = max(edge, cut * 0.8);
#ifdef ABSORB
  // Takes green and blue out of whatever is behind, so the warning is red even on white.
  float dim = 1.0 - (1.0 - min(outline, 1.0)) * (1.0 - fill * mix(0.62, 0.8, locked))
    * (1.0 - min(core, 1.0) * 0.5) * (1.0 - shell * 0.3) * (1.0 - min(wall, 1.0) * 0.55)
    * (1.0 - halo * 0.4);
  gl_FragColor = vec4(mix(vec3(1.0), veil, dim * open * close), 1.0);
#else
  float glow = outline * mix(1.5, 2.6, locked) + halo * mix(0.12, 0.3, locked)
    + core * mix(0.55, 1.0, locked) + fill * mix(0.14, 0.34, locked) + shell * 0.035
    + wall * mix(0.32, 0.6, locked);
  gl_FragColor = vec4(danger * glow * alarm * open * close, 1.0);
#endif
}`;

/** What the volume leaves of the light behind it, for a red warning. */
const RED_VEIL = new Color3(0.42, 0.012, 0.01);

interface Shown {
  telegraph: Telegraph;
  /** Time at which it ended, or infinity while it runs. */
  endedAt: number;
  wasCancelled: boolean;
  lock: number;
}

/**
 * Red warnings of heavy attacks. Every pixel solves where its line of sight enters and leaves
 * the real hit volume, so the picture is exactly what will hurt, also from the inside. A fill
 * grows from the middle and reaches the outline at the moment of impact.
 */
export class TelegraphView {
  private readonly boxes: VolumeBoxes;
  private readonly glow: ShaderMaterial;
  private readonly shown: Shown[] = [];

  constructor(private readonly frame: VfxFrame) {
    this.boxes = new VolumeBoxes(
      frame,
      'telegraphAbsorb',
      CAPACITY,
      `#define ABSORB\n${volumeSource}`,
      Constants.ALPHA_MULTIPLY,
      EFFECT_ORDER.telegraphs,
      { uniforms: ['veil', 'danger'] },
    );
    this.glow = this.boxes.addSecondPass(
      volumeSource,
      Constants.ALPHA_ONEONE,
      EFFECT_ORDER.telegraphs + 1,
    );
    this.setColour(DANGER_RED);
  }

  /** Another colour for players who find the red hard to see. */
  setColour(colour: Color3): void {
    const isRed = colour === DANGER_RED;
    this.glow.setColor3('danger', colour);
    // A dark veil in the same hue keeps the warning readable in front of something bright.
    this.boxes.material.setColor3(
      'veil',
      isRed ? RED_VEIL : colour.scale(0.3).addInPlaceFromFloats(0.05, 0.05, 0.05),
    );
  }

  /** True while any warning is on screen. */
  get isActive(): boolean {
    return this.shown.length > 0;
  }

  start(telegraph: Telegraph): void {
    this.shown.push({ telegraph, endedAt: Infinity, wasCancelled: false, lock: 0 });
  }

  end(telegraph: Telegraph, wasCancelled: boolean): void {
    const entry = this.shown.find((item) => item.telegraph.id === telegraph.id);
    if (!entry) return;
    entry.endedAt = this.frame.now;
    entry.wasCancelled = wasCancelled;
  }

  clear(): void {
    this.shown.length = 0;
  }

  /** `dt` is simulation time. */
  update(dt: number): void {
    const { now } = this.frame;
    this.boxes.begin();
    for (let i = this.shown.length - 1; i >= 0; i--) {
      const entry = this.shown[i];
      if (!entry) continue;
      const { telegraph } = entry;
      const closing = (now - entry.endedAt) / (entry.wasCancelled ? CLOSE_SECONDS * 1.6 : 0.09);
      if (closing >= 1) {
        this.shown.splice(i, 1);
        continue;
      }
      if (telegraph.isLocked) entry.lock = Math.min(1, entry.lock + dt / 0.06);
      const total = Math.max(telegraph.landsAt - telegraph.startsAt, 1e-3);
      const progress = Math.min(1, Math.max(0, (now - telegraph.startsAt) / total));
      const open = Math.min(1, Math.max(0, now - telegraph.startsAt) / OPEN_SECONDS);
      const close = closing > 0 ? 1 - closing : 1;
      const left = telegraph.landsAt - now;
      // The pulse speeds up towards the impact and turns into a strobe once locked.
      const rate = entry.lock > 0 ? 9 : 2.2 + 2.5 * progress;
      const beat = 0.5 + 0.5 * Math.cos(left * rate * Math.PI * 2);
      this.add(telegraph, open, progress, entry.lock, beat, close);
    }
    this.boxes.end();
  }

  /** See `InstancedQuads.warmUp`. Ended by the next `update`. */
  warmUp(): void {
    this.boxes.warmUp();
  }

  dispose(): void {
    this.boxes.dispose();
  }

  private add(
    telegraph: Telegraph,
    open: number,
    progress: number,
    lock: number,
    beat: number,
    close: number,
  ): void {
    const { shape } = telegraph;
    const code = ShapeCode[shape.kind];
    if (shape.kind === 'sphere') {
      const { center, radius } = shape;
      numbers.r = radius;
      numbers.g = 0;
      numbers.b = 0;
      this.boxes.add(
        center,
        UP,
        telegraph.id,
        radius,
        -radius,
        radius,
        code,
        numbers,
        open,
        progress,
        lock,
        beat,
        close,
      );
      return;
    }
    const { origin, length } = shape;
    axis.copyFrom(shape.direction).normalize();
    const slope = shape.kind === 'cone' ? Math.tan(shape.halfAngle) : 0;
    const radius = shape.kind === 'cone' ? slope * length : shape.radius;
    const caps = shape.kind === 'cone' ? 0 : radius;
    numbers.r = radius;
    numbers.g = length;
    numbers.b = slope;
    this.boxes.add(
      origin,
      axis,
      telegraph.id,
      radius,
      -caps,
      length + caps,
      code,
      numbers,
      open,
      progress,
      lock,
      beat,
      close,
    );
  }
}

const UP = new Vector3(0, 1, 0);
const axis = new Vector3();
const numbers = { r: 0, g: 0, b: 0 };
