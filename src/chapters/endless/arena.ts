import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Rng } from '@/core/Rng';
import type { Text } from '@/contracts/text';
import type { Landmark, StationPlan } from '@/gameplay/Mission';

/** A text in both languages, Vietnamese first. */
export const t = (vi: string, en: string): Text => ({ vi, en });

export const START = new Vector3(0, 0, -1850);
export const ARENA_RADIUS = 1050;

/** Where the stations of the breaks come out of their jump. */
export const HARBOURS: readonly StationPlan[] = [
  { id: 'repair', service: 'repair', position: new Vector3(-1150, 90, -1550), yaw: 0.45 },
  { id: 'fuel', service: 'fuel', position: new Vector3(1150, 40, -1550), yaw: -0.45 },
];

/** Radii that throw a shadow in a solar storm, and that stop a charge of the Leviathan. */
const ROCK_RADII = [150, 110, 165, 120, 140, 105, 155, 125, 160] as const;

/**
 * A ring of large rocks around the arena: cover from the sun and from snipers, and something for
 * a serpent to run into. Every run has them at other places.
 */
export function ringOfRocks(seed: string): Landmark[] {
  const rng = new Rng(`${seed}/ring`);
  const turn = rng.range(0, Math.PI * 2);
  return ROCK_RADII.map((radius, i) => {
    const angle = turn + ((i + rng.range(-0.2, 0.2)) / ROCK_RADII.length) * Math.PI * 2;
    const distance = rng.range(980, 1320) + radius * 0.5;
    const position = new Vector3(
      Math.sin(angle) * distance,
      rng.range(-240, 240),
      Math.cos(angle) * distance,
    );
    return { position, radius };
  }).filter(({ position, radius }) =>
    [START, ...HARBOURS.map((harbour) => harbour.position)].every(
      (place) => Vector3.Distance(place, position) > radius + 480,
    ),
  );
}
