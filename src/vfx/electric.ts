import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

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
  spec.width = isHeavy ? radius * 0.075 : 0.1 + radius * 0.11;
  spec.wander = isHeavy ? radius * 0.95 : 0.8 + radius * 1.5;
  spec.arms = isHeavy ? 1 : 0.45;
  spec.life = Math.max(seconds, 0.12) * (isHeavy ? 1.35 : 1.1);
  setScaled(spec.tint, color, isHeavy ? 13 : 8);
  lightning.emit(birth);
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
  const count = kit.count(Math.min(20, 9 + radius * 0.05));
  for (let i = 0; i < count; i++) {
    kit.anyDirectionToRef(way);
    way.scaleToRef(radius * 0.06, spec.from).addInPlace(center);
    way.scaleToRef(radius * rng.range(0.72, 1), spec.to).addInPlace(center);
    spec.width = 0.12 + radius * 0.0032;
    spec.wander = radius * 0.11;
    spec.arms = 0.8;
    spec.life = rng.range(0.16, 0.34);
    setScaled(spec.tint, color, 9);
    lightning.emit(birth + rng.next() * 0.16);
  }
  flash(kit, birth, center, drift, radius * 0.55, color, 8, 0.16);
  kit.lights.flash(birth, center, drift, color, 40 * radius * radius + 2000, 0.45, 0.4);
  kit.distortion?.shock(birth, center, drift, radius * 0.15, radius * 1.15, 0.42, 0.75, 0.07);
  sparkFan(kit, birth, center, drift, {
    count: 90,
    direction: UP,
    spread: 40,
    slowest: radius * 0.7,
    fastest: radius * 3.4,
    shortest: 0.25,
    longest: 0.7,
    width: 0.05 + radius * 0.0006,
    drag: 2.6,
    tint: color,
    tintShare: 1,
    scatter: radius * 0.2,
  });
}

const STILL = new Vector3();
const UP = new Vector3(0, 1, 0);
const at = new Vector3();
const way = new Vector3();
