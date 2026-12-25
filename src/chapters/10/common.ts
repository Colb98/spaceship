import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import type { AccretionDisc } from '@/world/gen/places/accretionStorm';
import { generateSystem } from '@/world/gen/generateSystem';
import { systemSpec } from '@/world/gen/systems';

export const t = (vi: string, en: string): Text => ({ vi, en });

export const CHAPTER = 10;

/** The burning disc of a mission, exactly where the sky of that mission shows it. */
export interface DiscFrame {
  disc: AccretionDisc;
  /** Point of the frame: metres down the stream, out of the disc, and towards the hole. */
  at: (stream: number, height: number, inwards: number) => Vector3;
  /** Unit vector from the mission to the black hole. */
  toHole: Vector3;
}

/** `thickness` and `speed` are those of the part of the disc that a mission flies through. */
export function discOf(missionId: string, thickness: number, speed: number): DiscFrame {
  // Only the star matters here, and it does not depend on the places of the mission.
  const { star } = generateSystem(systemSpec(CHAPTER), missionId);
  const hole = new Vector3(star.position.x, star.position.y, star.position.z);
  const plane = star.disc?.normal ?? { x: 0, y: 1, z: 0 };
  const normal = new Vector3(plane.x, plane.y, plane.z);
  const center = hole.subtract(normal.scale(Vector3.Dot(hole, normal)));
  const inwardsAxis = center.normalizeToNew();
  const streamAxis = Vector3.Cross(normal, inwardsAxis.scale(-1)).normalize();
  return {
    disc: { center, normal, thickness, speed },
    toHole: hole.normalizeToNew(),
    at: (stream, height, inwards) =>
      streamAxis
        .scale(stream)
        .addInPlace(normal.scale(height))
        .addInPlace(inwardsAxis.scale(inwards)),
  };
}
