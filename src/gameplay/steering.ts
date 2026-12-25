import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, lookRotationToRef } from './mathUtils';

/** Turns an attitude towards a direction, upright, no faster than `rate` radians per second. */
export function turnTowards(
  rotation: Quaternion,
  direction: Vector3,
  rate: number,
  dt: number,
): void {
  if (direction.lengthSquared() < 1e-8) return;
  lookRotationToRef(direction.normalizeToRef(way), Vector3.UpReadOnly, attitude);
  const angle = 2 * Math.acos(clamp(Math.abs(Quaternion.Dot(rotation, attitude)), 0, 1));
  const share = Math.min(1, (rate * dt) / Math.max(angle, 1e-4));
  Quaternion.SlerpToRef(rotation, attitude, share, rotation);
  rotation.normalize();
}

const way = new Vector3();
const attitude = new Quaternion();
