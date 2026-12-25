import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Rng } from '@/core/Rng';
import { closestOnSegmentToRef } from '@/gameplay/collision';
import type { World } from '@/gameplay/World';
import { OBSTACLE_VARIANTS } from '@/world/gen/limits';

/** The spikes of a crystal are drawn out to its radius, ships only bump into its mass. */
const SOLID_SHARE = 0.68;

export interface Cavity {
  position: Vector3;
  radius: number;
}

/** Places one large crystal by hand. */
export function addCrystal(world: World, position: Vector3, radius: number, rng: Rng): void {
  const turn = new Quaternion(rng.gaussian(), rng.gaussian(), rng.gaussian(), rng.gaussian());
  world.obstacles.add({
    id: world.takeId(),
    position: position.clone(),
    rotation: turn.normalize(),
    radius,
    shapes: [
      { kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: radius * SOLID_SHARE },
    ],
    surface: 'crystal',
    variant: rng.int(0, OBSTACLE_VARIANTS - 1),
    // Only a mission can break these.
    toughness: 1e6,
  });
}

/** Crystals listed as x, y, z and radius. */
export function addCrystals(
  world: World,
  seed: string,
  list: readonly (readonly [x: number, y: number, z: number, radius: number])[],
): void {
  const rng = new Rng(seed);
  for (const [x, y, z, radius] of list) addCrystal(world, new Vector3(x, y, z), radius, rng);
}

const GRID = 136;
/** Free space around the middle line of a lane. The ship is 13 m wide. */
export const LANE_RADIUS = 66;
const WALL = 175;

/** Grows walls of crystal around lanes, so that the lanes are the way through. */
export function growMaze(
  world: World,
  seed: string,
  lanes: readonly (readonly Vector3[])[],
  cavities: readonly Cavity[],
): void {
  const rng = new Rng(seed);
  const points = [...lanes.flat(), ...cavities.map(({ position }) => position)];
  const low = points.reduce((a, b) => Vector3.Minimize(a, b), new Vector3(1e9, 1e9, 1e9));
  const high = points.reduce((a, b) => Vector3.Maximize(a, b), new Vector3(-1e9, -1e9, -1e9));
  const margin = LANE_RADIUS + WALL;
  const place = new Vector3();
  for (let x = low.x - margin; x <= high.x + margin; x += GRID) {
    for (let y = low.y - margin; y <= high.y + margin; y += GRID) {
      for (let z = low.z - margin; z <= high.z + margin; z += GRID) {
        const radius = rng.range(76, 114);
        place.set(x + rng.range(-26, 26), y + rng.range(-26, 26), z + rng.range(-26, 26));
        const gap = roomAround(place, lanes, cavities);
        if (gap < radius * 0.84 || gap > WALL) continue;
        addCrystal(world, place, radius, rng);
      }
    }
  }
}

/** Metres from a place to the nearest open space. */
function roomAround(
  place: Vector3,
  lanes: readonly (readonly Vector3[])[],
  cavities: readonly Cavity[],
): number {
  let gap = Infinity;
  for (const lane of lanes) {
    for (let i = 1; i < lane.length; i++) {
      const [from, to] = [lane[i - 1], lane[i]];
      if (!from || !to) continue;
      closestOnSegmentToRef(place, from, to, nearest);
      gap = Math.min(gap, Vector3.Distance(place, nearest) - LANE_RADIUS);
    }
  }
  for (const { position, radius } of cavities) {
    gap = Math.min(gap, Vector3.Distance(place, position) - radius);
  }
  return gap;
}

const nearest = new Vector3();
