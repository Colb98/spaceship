import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Rng } from '@/core/Rng';
import type { Landmark } from '@/gameplay/Mission';

/**
 * Direction to the sun of Ember Forge, seen from every mission area of the chapter. The seed
 * moves the star by a degree or two, which the size of the rocks forgives.
 */
const TO_SUN = new Vector3(-0.61, 0.16, 0.78).normalize();
export const AWAY_FROM_SUN = TO_SUN.scale(-1);

/** Damage per metre of radius that breaks a small rock, as in generated belts. */
const TOUGHNESS_PER_METRE = 6;

/** Rock whose shadow falls on `place`: a harbour for ships that wait there. */
export function shadeOver(place: Vector3, radius: number, gap = 110): Landmark {
  return { position: place.add(TO_SUN.scale(radius + gap)), radius };
}

/** Loose small rocks around a place. The belt of the chapter lies far below the missions. */
export function rubble(
  seed: string,
  center: Vector3,
  spread: number,
  count: number,
  keepClear: readonly { position: Vector3; radius: number }[] = [],
): Landmark[] {
  const rng = new Rng(`ember-forge/${seed}`);
  const rocks: Landmark[] = [];
  for (let i = 0; i < count * 4 && rocks.length < count; i++) {
    const offset = new Vector3(rng.gaussian(), rng.gaussian() * 0.45, rng.gaussian());
    const position = offset.scaleInPlace(spread * 0.6).addInPlace(center);
    const radius = 7 + 20 * rng.next() ** 2.5;
    const isFree = [...keepClear, ...rocks].every(
      (solid) => Vector3.Distance(solid.position, position) > solid.radius + radius + 12,
    );
    if (isFree) rocks.push({ position, radius, toughness: radius * TOUGHNESS_PER_METRE });
  }
  return rocks;
}
