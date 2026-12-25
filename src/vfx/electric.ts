import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Quaternion } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '@/gameplay/collision';
import { rotateToRef } from '@/gameplay/mathUtils';

import type { EffectKit } from './EffectKit';
import { GlowKind } from './Glows';
import { flash, setScaled, sparkFan } from './recipes';

/** Linear light of a strong bolt: blue-white, far away from the red of the warnings. */
export const ELECTRIC = new Color3(0.38, 0.6, 1);
/** Violet of alien machines that make their own lightning. */
export const ALIEN_ELECTRIC = new Color3(0.62, 0.42, 1);

/**
 * One stroke of lightning that fills a beam of the given radius. Thin ones are only an arc;
 * heavy ones strike twice, light up everything around them and leave glowing air behind.
 */
export function emitBolt(
  kit: EffectKit,
  birth: number,
  from: Vector3,
  to: Vector3,
  radius: number,
  seconds: number,
  color: Color3 = ELECTRIC,
): void {
  const { lightning, lights, rng } = kit;
  const { spec } = lightning;
  const isHeavy = radius >= 6;
  spec.from.copyFrom(from);
  spec.to.copyFrom(to);
  spec.width = isHeavy ? radius * 0.055 : 0.06 + radius * 0.07;
  spec.wander = isHeavy ? radius * 0.95 : 0.8 + radius * 1.5;
  spec.arms = isHeavy ? 1 : 0.45;
  spec.life = Math.max(seconds, 0.12) * (isHeavy ? 1.35 : 1.1);
  setScaled(spec.tint, color, isHeavy ? 11 : 8);
  lightning.emit(birth);
  brush(kit, birth + 0.02, to, STILL, 0.8 + radius * 0.75, color, isHeavy ? 7 : 5, 0.2);
  if (!isHeavy) {
    lights.flash(birth, Vector3.LerpToRef(from, to, 0.5, at), STILL, color, 900 * radius, 0.12);
    return;
  }
  // The second stroke follows the channel of the first, a moment later and a little weaker.
  spec.width *= 0.7;
  spec.life = 0.22;
  setScaled(spec.tint, color, 9);
  lightning.emit(birth + 0.09);
  const length = Vector3.Distance(from, to);
  const power = 260 * radius * radius;
  // Real lights stand where the player sees them: next to the camera and at both ends.
  to.subtractToRef(from, way).scaleInPlace(1 / Math.max(length, 1));
  kit.frame.eye.subtractToRef(from, at);
  const along = Math.min(length, Math.max(0, Vector3.Dot(at, way)));
  for (const place of [along, length, 0]) {
    way.scaleToRef(place, at).addInPlace(from);
    lights.flash(birth, at, STILL, color, power, 0.34, 0.5);
  }
  flash(kit, birth, to, STILL, radius * 4.6, color, 9, 0.16);
  flash(kit, birth, from, STILL, radius * 2.6, color, 5, 0.12);
  sparkFan(kit, birth, to, STILL, {
    count: 60,
    direction: way.scaleInPlace(-1),
    spread: 1.2,
    slowest: 12,
    fastest: 130,
    shortest: 0.2,
    longest: 0.8,
    width: 0.12,
    drag: 2.2,
    tint: color,
    tintShare: 0.6,
    scatter: radius * 0.4,
  });
  // Air that was torn open hangs in the channel for a moment.
  const glow = kit.glows.spec;
  const pieces = Math.min(16, Math.max(3, Math.round(length / 60)));
  for (let i = 0; i < pieces; i++) {
    Vector3.LerpToRef(from, to, (i + rng.next()) / pieces, glow.position);
    glow.kind = GlowKind.Soft;
    glow.drift.copyFrom(STILL);
    glow.life = rng.range(0.25, 0.55);
    glow.startSize = radius * 1.5;
    glow.endSize = radius * 2.6;
    glow.fade = 1.6;
    glow.heatShare = 0;
    setScaled(glow.tint, color, 0.5);
    kit.glows.emit(birth + 0.03);
  }
}

/** A ball of electricity that lets go: arcs from the middle to its border on all sides. */
export function emitDischarge(
  kit: EffectKit,
  birth: number,
  center: Vector3,
  radius: number,
  drift: Vector3 = STILL,
  color: Color3 = ELECTRIC,
): void {
  const { lightning, rng } = kit;
  const { spec } = lightning;
  const thick = 0.07 + Math.min(radius, 260) * 0.0011;
  // Few thick channels reach the border; between them many thin ones feel their way.
  const mains = kit.count(Math.min(9, 5 + radius * 0.02));
  const feelers = kit.count(Math.min(15, 9 + radius * 0.03));
  for (let i = 0; i < mains + feelers; i++) {
    const isMain = i < mains;
    const reach = isMain ? rng.range(0.7, 1) : rng.range(0.22, 0.6);
    kit.anyDirectionToRef(way);
    way.scaleToRef(radius * 0.03, spec.from).addInPlace(center);
    way.scaleToRef(radius * reach, spec.to).addInPlace(center);
    spec.width = thick * (isMain ? rng.range(0.7, 1.3) : 0.35);
    spec.wander = radius * reach * rng.range(0.1, 0.17);
    spec.arms = isMain ? 1 : 0.5;
    spec.life = rng.range(0.16, 0.4) * (isMain ? 1 : 0.7);
    spec.drift.copyFrom(drift);
    setScaled(spec.tint, color, isMain ? 7 : 5);
    lightning.emit(birth + rng.next() ** 2 * 0.2);
  }
  // Arcs ride on the front as it runs outwards, from one point of it to the next.
  const seconds = 0.3 + Math.sqrt(radius) * 0.018;
  for (let i = kit.count(Math.min(11, 5 + radius * 0.03)); i > 0; i--) {
    const wait = rng.range(0.03, 0.4) * seconds;
    // The front of `Pulses` is there at that moment, and as fast as this.
    const left = 1 - wait / seconds;
    const at2 = radius * (0.2 + 0.8 * (1 - left ** 2.4));
    const speed = ((0.8 * radius * 2.4) / seconds) * left ** 1.4;
    kit.anyDirectionToRef(way);
    kit.aroundToRef(way, 0.75, spec.to);
    way.scaleToRef(at2, spec.from).addInPlace(center);
    spec.to.scaleInPlace(at2).addInPlace(center);
    way.scaleToRef(at2 * 0.07, spec.bend);
    way.scaleToRef(speed * 0.8, spec.drift).addInPlace(drift);
    spec.width = thick * 0.5;
    spec.wander = at2 * 0.09;
    spec.arms = 0.8;
    spec.life = rng.range(0.1, 0.24);
    setScaled(spec.tint, color, 6);
    lightning.emit(birth + wait);
  }
  flash(kit, birth, center, drift, radius * 0.3, color, 6, 0.14);
  brush(kit, birth, center, drift, Math.min(radius * 0.16, 30), color, 5, 0.3);
  kit.lights.flash(birth, center, drift, color, 5 * radius * radius + 1800, 0.45, 0.4);
  kit.distortion?.shock(birth, center, drift, radius * 0.15, radius * 1.15, 0.42, 0.75, 0.07);
  sparkFan(kit, birth, center, drift, {
    count: 110,
    direction: UP,
    spread: 40,
    slowest: radius * 0.5,
    fastest: radius * 3.4,
    shortest: 0.2,
    longest: 0.8,
    width: 0.03 + Math.min(radius, 200) * 0.0004,
    drag: 2.6,
    curl: 0.05,
    tint: color,
    tintShare: 1,
    scatter: radius * 0.2,
  });
}

/** Glow and fine hairs of light where current enters or leaves a surface. */
export function brush(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  size: number,
  color: Color3,
  power: number,
  life: number,
): void {
  const { spec } = kit.glows;
  spec.kind = GlowKind.Brush;
  spec.position.copyFrom(position);
  spec.drift.copyFrom(drift);
  spec.life = life;
  spec.startSize = size;
  spec.endSize = size * 0.7;
  spec.fade = 0.7;
  spec.heatShare = 0;
  setScaled(spec.tint, color, power);
  kit.glows.emit(birth);
}

/** A hull that current runs over: its collision volumes and where they are. */
export interface ChargedHull {
  readonly shapes: readonly ColliderShape[];
  readonly position: Vector3;
  readonly rotation: Quaternion;
  readonly velocity: Vector3;
  /** Radius of the whole hull in metres. */
  readonly size: number;
}

/**
 * One arc that crawls over a hull: it leaves the metal, bows outwards and strikes again a little
 * further on, with a glow and sometimes sparks where it touches.
 */
export function emitCrawl(
  kit: EffectKit,
  birth: number,
  hull: ChargedHull,
  color: Color3 = ELECTRIC,
  power = 1,
): void {
  const { rng, lightning } = kit;
  const { spec } = lightning;
  const shape = hull.shapes[rng.int(0, hull.shapes.length - 1)];
  if (!shape) return;
  const span = Math.min(26, Math.max(0.9, hull.size * rng.range(0.3, 1.05)));
  // Start anywhere on the volume, run along it, and come down on it or on a neighbour.
  shapeMiddle(shape, rng.next(), start);
  start.addInPlace(kit.anyDirectionToRef(away).scaleInPlace(hull.size * 2));
  settle(shape, start, up);
  kit.anyDirectionToRef(way);
  Vector3.CrossToRef(way, up, way);
  if (way.lengthSquared() < 1e-4) return;
  way.normalize().scaleInPlace(span);
  start.addToRef(way, end);
  const other = rng.next() < 0.35 ? hull.shapes[rng.int(0, hull.shapes.length - 1)] : shape;
  settle(other ?? shape, end, away);
  up.addInPlace(away).normalize();
  const length = Vector3.Distance(start, end);
  if (length < 0.25 || length > hull.size * 2.2) return;
  rotateToRef(start, hull.rotation, spec.from).addInPlace(hull.position);
  rotateToRef(end, hull.rotation, spec.to).addInPlace(hull.position);
  rotateToRef(up, hull.rotation, out);
  out.scaleToRef(length * rng.range(0.08, 0.3), spec.bend);
  spec.drift.copyFrom(hull.velocity);
  const gain = Math.sqrt(kit.gainAt(hull.position));
  spec.width = Math.min(0.1, 0.014 + length * 0.0036) * gain;
  spec.wander = length * rng.range(0.1, 0.2);
  spec.arms = 0.75;
  spec.life = rng.range(0.09, 0.3);
  setScaled(spec.tint, color, 7.5 * power);
  const size = (0.2 + 0.085 * length) * gain;
  brush(kit, birth, spec.from, hull.velocity, size, color, 4 * power, spec.life);
  brush(kit, birth + 0.02, spec.to, hull.velocity, size * 1.3, color, 5 * power, spec.life);
  if (rng.next() < 0.5) {
    Vector3.LerpToRef(spec.from, spec.to, 0.5, at).addInPlace(spec.bend);
    kit.lights.flash(
      birth,
      at,
      hull.velocity,
      color,
      (22 + 9 * length * length) * power,
      0.16,
      0.6,
    );
  }
  if (rng.next() < 0.4) {
    sparkFan(kit, birth + 0.02, spec.to, hull.velocity, {
      count: 4 + 9 * rng.next(),
      direction: out,
      spread: 0.9,
      slowest: 2 * gain,
      fastest: 24 * gain,
      shortest: 0.12,
      longest: 0.5,
      width: 0.016 * gain,
      heat: 1.05,
      drag: 2.6,
      curl: 0.08,
      tint: color,
      tintShare: 0.55,
    });
  }
  lightning.emit(birth);
}

/** A point on the middle line of a volume. */
function shapeMiddle(shape: ColliderShape, share: number, into: Vector3): void {
  if (shape.kind === 'capsule') Vector3.LerpToRef(shape.from, shape.to, share, into);
  else into.copyFrom(shape.center);
}

/** Moves a point to the skin of a volume and gives the direction that points off it. */
function settle(shape: ColliderShape, point: Vector3, normal: Vector3): void {
  if (shape.kind === 'box') {
    const { center, half } = shape;
    point.subtractToRef(center, normal);
    const x = normal.x / half.x;
    const y = normal.y / half.y;
    const z = normal.z / half.z;
    const most = Math.max(Math.abs(x), Math.abs(y), Math.abs(z), 1e-4);
    const clip = (value: number): number => Math.min(1, Math.max(-1, value));
    point.set(
      center.x + clip(x) * half.x,
      center.y + clip(y) * half.y,
      center.z + clip(z) * half.z,
    );
    normal.set(
      Math.abs(x) === most ? Math.sign(x) : 0,
      Math.abs(y) === most ? Math.sign(y) : 0,
      Math.abs(z) === most ? Math.sign(z) : 0,
    );
    return;
  }
  if (shape.kind === 'capsule') {
    shape.to.subtractToRef(shape.from, line);
    point.subtractToRef(shape.from, normal);
    const share = Vector3.Dot(normal, line) / Math.max(line.lengthSquared(), 1e-6);
    shapeMiddle(shape, Math.min(1, Math.max(0, share)), line);
  } else line.copyFrom(shape.center);
  point.subtractToRef(line, normal).normalize();
  // Small hulls are thinner than the volumes that are hit for them.
  const grip = shape.radius < 6 ? 0.6 : 0.92;
  normal.scaleToRef(shape.radius * grip, point).addInPlace(line);
}

const STILL = new Vector3();
const UP = new Vector3(0, 1, 0);
const at = new Vector3();
const way = new Vector3();
const start = new Vector3();
const end = new Vector3();
const up = new Vector3();
const away = new Vector3();
const out = new Vector3();
const line = new Vector3();
