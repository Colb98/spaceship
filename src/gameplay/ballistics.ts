import { Vector3 } from '@babylonjs/core/Maths/math.vector';

/**
 * Seconds until a shot of speed `shotSpeed` from `origin` can meet a target that keeps its
 * course, or -1 when it never can.
 */
export function interceptTime(
  origin: Vector3,
  shotSpeed: number,
  targetPosition: Vector3,
  targetVelocity: Vector3,
): number {
  targetPosition.subtractToRef(origin, offset);
  const a = targetVelocity.lengthSquared() - shotSpeed * shotSpeed;
  const b = 2 * Vector3.Dot(offset, targetVelocity);
  const c = offset.lengthSquared();
  if (Math.abs(a) < 1e-6) return b < 0 ? -c / b : -1;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return -1;
  const root = Math.sqrt(discriminant);
  const t1 = (-b - root) / (2 * a);
  const t2 = (-b + root) / (2 * a);
  const early = Math.min(t1, t2);
  const late = Math.max(t1, t2);
  return early > 0 ? early : late > 0 ? late : -1;
}

/** Point to aim at so that the shot meets the target. False when it cannot be reached. */
export function leadPointToRef(
  origin: Vector3,
  shotSpeed: number,
  targetPosition: Vector3,
  targetVelocity: Vector3,
  out: Vector3,
): boolean {
  const t = interceptTime(origin, shotSpeed, targetPosition, targetVelocity);
  if (t < 0) return false;
  targetVelocity.scaleToRef(t, out);
  out.addInPlace(targetPosition);
  return true;
}

const offset = new Vector3();
