import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Rng } from '@/core/Rng';
import type { ColliderShape } from '@/gameplay/collision';
import { smoothstep } from '@/gameplay/mathUtils';

import { RING_STEP, VALVE_PETALS } from './livingTunnel';
import type { LivingTunnel, TunnelLantern, TunnelRing } from './livingTunnel';
import { boundingRadius } from './place';
import type { PlaceObstacle } from './place';

/** Free radius along the body, from the lips of the maw to the blind end: metres in, radius. */
const PROFILE: readonly (readonly [along: number, radius: number])[] = [
  [0, 80],
  [24, 54],
  [50, 37],
  [80, 42],
  [140, 86],
  [200, 106],
  [260, 106],
  [320, 84],
  [370, 40],
  [400, 7],
];
const RINGS = 41;
/** Ring at which the muscle of the maw sits. */
export const MAW_RING = 5;
/** Metres from the lips to the middle of the stomach, where the heart hangs. */
export const HEART_ALONG = 230;
/** Metres from the wall of the stomach to the crests of the skin outside. */
export const BODY_THICKNESS = 60;
const COLUMNS = 20;
const COLUMN_SHARE = 0.21;
const MIN_COLUMN = 20;

/**
 * The hollow body of Mycelion: a maw, a throat and one large stomach. It is described like a
 * living tunnel, so the same view and the same rules work for it. The origin lies in the middle
 * of the stomach, the maw opens towards -Z.
 */
export function generateStomach(seed: string): LivingTunnel {
  const rng = new Rng(`stomach/${seed}`);
  const rings = Array.from({ length: RINGS }, (_, i): TunnelRing => {
    const along = i * RING_STEP;
    // The throat comes in a little from below.
    const dip = 1 - smoothstep(20, 200, along);
    return {
      center: new Vector3(0, -30 * dip, along - HEART_ALONG),
      tangent: new Vector3(0, 0, 1),
      side: new Vector3(1, 0, 0),
      up: new Vector3(0, 1, 0),
      radius: radiusAt(along),
    };
  });
  const maw = rings[MAW_RING];
  if (!maw) throw new Error('The maw has no ring');
  const petals: PlaceObstacle = {
    position: maw.center.clone(),
    rotation: Quaternion.Identity(),
    radius: maw.radius + 30,
    // `LivingTunnelHazard` moves them.
    shapes: Array.from({ length: VALVE_PETALS }, () => ({
      kind: 'capsule',
      part: 'hull',
      from: Vector3.Zero(),
      to: Vector3.Zero(),
      radius: 7.5,
    })),
    surface: 'flesh',
  };
  return {
    seed,
    rings,
    valves: [{ ring: MAW_RING, period: 1e7, offset: 0, closing: 1.4, shut: 1e6, opening: 1.2 }],
    lanterns: hangLanterns(rings, rng),
    path: rings.map(({ center }) => center.clone()),
    obstacles: [...walls(rings), blindEnd(rings), petals],
    radius: 300,
  };
}

/** Free radius of the stomach that many metres behind the lips. */
export function radiusAt(along: number): number {
  for (let i = 1; i < PROFILE.length; i++) {
    const [from, to] = [PROFILE[i - 1], PROFILE[i]];
    if (!from || !to || along > to[0]) continue;
    return from[1] + (to[1] - from[1]) * smoothstep(from[0], to[0], along);
  }
  return PROFILE[PROFILE.length - 1]?.[1] ?? 0;
}

function hangLanterns(rings: readonly TunnelRing[], rng: Rng): TunnelLantern[] {
  const lanterns: TunnelLantern[] = [];
  for (let i = 9; i < rings.length - 5; i += 2) {
    const ring = rings[i];
    if (!ring) continue;
    const angle = rng.range(0, 6.28);
    const count = rng.int(2, 4);
    for (let k = 0; k < count; k++) {
      const a = angle + k * rng.range(0.14, 0.24);
      const out = ring.side.scale(Math.cos(a)).addInPlace(ring.up.scale(Math.sin(a)));
      const size = rng.range(4, 8.5);
      lanterns.push({
        position: ring.center
          .add(out.scale(ring.radius - size * 0.2))
          .addInPlace(ring.tangent.scale(rng.range(-8, 8))),
        normal: out.negate(),
        size,
        phase: rng.range(0, 6.28),
      });
    }
  }
  return lanterns;
}

function walls(rings: readonly TunnelRing[]): PlaceObstacle[] {
  const obstacles: PlaceObstacle[] = [];
  for (let i = 0; i + 2 < rings.length; i += 2) {
    const [a, b] = [rings[i], rings[i + 2]];
    if (!a || !b) continue;
    const middle = Vector3.Center(a.center, b.center);
    const thick = Math.max(MIN_COLUMN, Math.max(a.radius, b.radius) * COLUMN_SHARE);
    const shapes: ColliderShape[] = [];
    for (let k = 0; k < COLUMNS; k++) {
      const angle = (k / COLUMNS) * 2 * Math.PI;
      const foot = ({ center, side, up, radius }: TunnelRing): Vector3 =>
        center
          .add(side.scale(Math.cos(angle) * (radius + thick)))
          .addInPlace(up.scale(Math.sin(angle) * (radius + thick)))
          .subtractInPlace(middle);
      shapes.push({ kind: 'capsule', part: 'hull', from: foot(a), to: foot(b), radius: thick });
    }
    obstacles.push({
      position: middle,
      rotation: Quaternion.Identity(),
      radius: boundingRadius(shapes),
      shapes,
      surface: 'flesh',
    });
  }
  return obstacles;
}

function blindEnd(rings: readonly TunnelRing[]): PlaceObstacle {
  const last = rings[rings.length - 1];
  if (!last) throw new Error('A stomach needs rings');
  return {
    position: last.center.add(last.tangent.scale(16)),
    rotation: Quaternion.Identity(),
    radius: 30,
    shapes: [{ kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: 30 }],
    surface: 'flesh',
  };
}
