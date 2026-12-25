import type { Rng } from '@/core/Rng';

import {
  MAX_OBSTACLES,
  OBSTACLE_VARIANTS,
  PLAY_RADIUS,
  START_CLEARANCE,
  START_GIANT_CLEARANCE,
  STATION_CLEARANCE,
} from './limits';
import { SphereGrid } from './SphereGrid';
import type { BeltSpec } from './spec';
import type {
  BeltDescription,
  ObstacleDescription,
  PlanetDescription,
  StationSite,
  Vec3,
} from './types';
import {
  add,
  bearingDirection,
  distance,
  dot,
  leanedAxis,
  length,
  planeAxes,
  randomDirection,
  randomRotation,
  scale,
  subtract,
} from './vec';

/** Exponent of the size distribution: small pieces are far more common. */
const SIZE_FALLOFF = 1.75;
/** Pieces up to this radius break when shot. */
const BREAKABLE_RADIUS = 30;
const TOUGHNESS_PER_METRE = 6;

interface Solid {
  position: Vec3;
  radius: number;
}

/** Fills belts, fields and planet rings with obstacles that touch nothing else. */
export function generateObstacles(
  specs: readonly BeltSpec[],
  planets: readonly PlanetDescription[],
  stations: readonly StationSite[],
  start: Vec3,
  rng: Rng,
  clearings: readonly Solid[] = [],
): { belts: BeltDescription[]; obstacles: ObstacleDescription[] } {
  const grid = new SphereGrid();
  const solids: Solid[] = [
    // A little air above the ground, so no rock is half buried in a planet.
    ...planets.map((planet) => ({ position: planet.position, radius: planet.radius * 1.03 + 40 })),
    ...stations.map(({ position }) => ({ position, radius: STATION_CLEARANCE })),
    { position: start, radius: START_CLEARANCE },
    ...clearings,
  ];
  const belts: BeltDescription[] = [];
  const obstacles: ObstacleDescription[] = [];
  specs.forEach((spec, index) => {
    const own = rng.fork(`belt-${String(index)}`);
    const belt = describeBelt(spec, planets, index);
    if (!belt) return;
    belts.push(belt);
    const sample = createSampler(belt, spec.clumping ?? 0, own);
    const place = (radius: number, isGiant: boolean): void => {
      for (let attempt = 0; attempt < 12; attempt++) {
        const position = sample(isGiant);
        if (length(position) + radius > PLAY_RADIUS) continue;
        if (isGiant && distance(position, start) < START_GIANT_CLEARANCE + radius) continue;
        if (solids.some((solid) => distance(solid.position, position) < solid.radius + radius)) {
          continue;
        }
        if (grid.overlaps(position, radius * 1.06)) continue;
        grid.add(position, radius);
        obstacles.push({
          material: spec.material,
          position,
          rotation: randomRotation(own),
          radius,
          variant: own.int(0, OBSTACLE_VARIANTS - 1),
          toughness: radius < BREAKABLE_RADIUS ? radius * TOUGHNESS_PER_METRE : Infinity,
        });
        return;
      }
    };
    // Large pieces first, while there is still room for them.
    if (spec.giants) {
      for (let i = 0; i < spec.giants.count; i++) place(own.range(...spec.giants.size), true);
    }
    for (let i = 0; i < spec.count && obstacles.length < MAX_OBSTACLES; i++) {
      place(powerLaw(own.next(), spec.size[0], spec.size[1]), false);
    }
  });
  return { belts, obstacles };
}

function powerLaw(u: number, min: number, max: number): number {
  const ratio = (min / max) ** SIZE_FALLOFF;
  return min * (1 - u * (1 - ratio)) ** (-1 / SIZE_FALLOFF);
}

function describeBelt(
  spec: BeltSpec,
  planets: readonly PlanetDescription[],
  index: number,
): BeltDescription | null {
  const base = { id: `belt-${String(index)}`, shape: spec.shape, material: spec.material };
  if (spec.shape === 'ring') {
    const planet = planets.find(({ rings }) => rings !== null);
    if (!planet?.rings) return null;
    return {
      ...base,
      center: planet.position,
      normal: planet.axis,
      innerRadius: planet.radius * planet.rings.inner,
      outerRadius: planet.radius * planet.rings.outer,
      thickness: spec.thickness ?? 200,
      count: spec.count,
    };
  }
  const direction = bearingDirection({ yaw: spec.yaw ?? 0, pitch: spec.pitch ?? 0 });
  const [away, right] = spec.tilt ?? [0, 0];
  return {
    ...base,
    center: scale(direction, spec.distance ?? 0),
    normal: leanedAxis(away, right),
    innerRadius: spec.inner ?? 0,
    outerRadius: spec.outer ?? 4000,
    thickness: spec.thickness ?? 800,
    count: spec.count,
  };
}

/** Random places inside a belt. Part of them gather around clump centres. */
function createSampler(
  belt: BeltDescription,
  clumping: number,
  rng: Rng,
): (isGiant: boolean) => Vec3 {
  const [u, v] = planeAxes(belt.normal);
  const spread = (): Vec3 => {
    // Uniform over the area of the ring, thickest in its middle plane.
    const inner = belt.innerRadius ** 2;
    const r = Math.sqrt(inner + (belt.outerRadius ** 2 - inner) * rng.next());
    const angle = rng.range(0, 2 * Math.PI);
    const height = Math.max(-2.2, Math.min(2.2, rng.gaussian())) * belt.thickness * 0.3;
    return add(
      add(belt.center, scale(belt.normal, height)),
      add(scale(u, r * Math.cos(angle)), scale(v, r * Math.sin(angle))),
    );
  };
  const clumps: { center: Vec3; size: number }[] = [];
  if (clumping > 0) {
    const count = Math.max(6, Math.round(belt.count / 45));
    for (let i = 0; i < count; i++) clumps.push({ center: spread(), size: rng.range(180, 620) });
  }
  return (isGiant) => {
    if (isGiant || clumps.length === 0 || !rng.chance(clumping)) return spread();
    const clump = rng.pick(clumps);
    const offset = scale(randomDirection(rng), clump.size * Math.abs(rng.gaussian()));
    // Clumps are flattened along with the belt.
    const height = dot(offset, belt.normal);
    const flatness = Math.min(1, belt.thickness / 900);
    return subtract(add(clump.center, offset), scale(belt.normal, height * (1 - flatness)));
  };
}
