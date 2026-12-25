import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { smoothstep } from '@/gameplay/mathUtils';

/** The part of an accretion disc that a mission flies through. */
export interface AccretionDisc {
  /** Middle of the disc, where the black hole sits. */
  center: Vector3;
  /** Unit normal. Matter turns clockwise when seen against it. */
  normal: Vector3;
  /** Distance from the disc plane at which the storm has faded out, in metres. */
  thickness: number;
  /** Speed of the matter in metres per second. */
  speed: number;
}

/** Density of the storm at a place, from 0 outside the disc to 1 in its plane. */
export function discDensity(disc: AccretionDisc, p: Vector3): number {
  const { center, normal, thickness } = disc;
  const height =
    (p.x - center.x) * normal.x + (p.y - center.y) * normal.y + (p.z - center.z) * normal.z;
  return smoothstep(thickness, thickness * 0.25, Math.abs(height));
}

/** Unit vector in which the matter streams at a place. Multiply it by `speed` for a wind. */
export function discFlowToRef(disc: AccretionDisc, p: Vector3, out: Vector3): Vector3 {
  p.subtractToRef(disc.center, away);
  Vector3.CrossToRef(disc.normal, away, out);
  if (out.lengthSquared() < 1e-6) return out.set(1, 0, 0);
  return out.normalize();
}

const away = new Vector3();
