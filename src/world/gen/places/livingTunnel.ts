import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Rng } from '@/core/Rng';
import type { ColliderShape } from '@/gameplay/collision';
import type { Hazard } from '@/gameplay/Hazard';
import { clamp, smoothstep } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

import { boundingRadius } from './place';
import type { PlaceObstacle } from './place';

/** Distance between two rings of the description. */
export const RING_STEP = 10;
const RINGS = 141;
/** Fat columns that stand around the tunnel and collide for its wall. */
const COLUMNS = 14;
/** Thickness of a column as a share of the tunnel radius: enough to touch its neighbours. */
const COLUMN_SHARE = 0.34;
/** Rings that share one piece of wall. */
const RINGS_PER_WALL = 2;
export const VALVE_PETALS = 8;
const PETAL_RADIUS = 7.5;
/** Radius that stays open when a valve is shut. Ships do not fit through. */
const SHUT_RADIUS = 2;

/** Cross section of the tunnel, in the space of the place. */
export interface TunnelRing {
  center: Vector3;
  /** Unit vectors: along the tunnel, and two across it that never twist. */
  tangent: Vector3;
  side: Vector3;
  up: Vector3;
  radius: number;
}

/** A muscle that closes the tunnel from time to time. All times in seconds. */
export interface TunnelValve {
  ring: number;
  period: number;
  /** Moment of the first closing. */
  offset: number;
  /** Seconds the valve takes to close, stays shut and takes to open again. */
  closing: number;
  shut: number;
  opening: number;
}

/** A glowing organ on the wall. */
export interface TunnelLantern {
  position: Vector3;
  /** Away from the wall. */
  normal: Vector3;
  size: number;
  phase: number;
}

export interface LivingTunnel {
  seed: string;
  rings: TunnelRing[];
  valves: TunnelValve[];
  lanterns: TunnelLantern[];
  /** Middle line for ships. */
  path: Vector3[];
  /** Walls first, then one obstacle for each valve, in the order of `valves`. */
  obstacles: PlaceObstacle[];
  /** Radius around the origin that a mission has to keep free. */
  radius: number;
}

export function generateLivingTunnel(seed: string): LivingTunnel {
  const rng = new Rng(`living-tunnel/${seed}`);
  const rings = growRings(rng.fork('rings'));
  const valves = placeValves(rng.fork('valves'));
  for (const { ring } of valves) {
    // The tunnel is a little narrower where a muscle sits.
    for (let i = -3; i <= 3; i++) {
      const near = rings[ring + i];
      if (near) near.radius -= (4 - Math.abs(i)) * 1.1;
    }
  }
  const obstacles = [
    ...wallObstacles(rings),
    ...valves.map((valve) => valveObstacle(rings, valve)),
  ];
  return {
    seed,
    rings,
    valves,
    lanterns: hangLanterns(rings, valves, rng.fork('lanterns')),
    path: rings.map(({ center }) => center.clone()),
    obstacles,
    radius: Math.max(...rings.map(({ center, radius }) => center.length() + radius)) + 60,
  };
}

/** 1 when a valve is wide open, 0 when it is shut. */
export function valveOpenness(valve: Readonly<TunnelValve>, time: number): number {
  const { period, offset, closing, shut, opening } = valve;
  const t = (((time - offset) % period) + period) % period;
  if (t < closing) return 1 - smoothstep(0, closing, t);
  if (t < closing + shut) return 0;
  return smoothstep(closing + shut, closing + shut + opening, t);
}

/** Seconds until a valve is wide open again, 0 when it is. For hints and the autopilot. */
export function secondsUntilOpen(valve: Readonly<TunnelValve>, time: number): number {
  const { period, offset, closing, shut, opening } = valve;
  const t = (((time - offset) % period) + period) % period;
  return Math.max(0, closing + shut + opening - t);
}

/** Free radius in a valve. */
export function valveRadius(openness: number, radius: number): number {
  return SHUT_RADIUS + (radius + 4 - SHUT_RADIUS) * clamp(openness, 0, 1);
}

/** Moves the muscles of the simulation. Add it to the world together with the obstacles. */
export class LivingTunnelHazard implements Hazard {
  readonly kind = 'livingTunnel';
  isActive = true;

  constructor(private readonly tunnel: LivingTunnel) {}

  step(world: World): void {
    const { valves, obstacles, rings } = this.tunnel;
    const first = obstacles.length - valves.length;
    for (let i = 0; i < valves.length; i++) {
      const valve = valves[i];
      const obstacle = obstacles[first + i];
      const ring = valve && rings[valve.ring];
      if (obstacle && ring) setPetals(obstacle.shapes, ring, valveOpenness(valve, world.time));
    }
  }
}

/** A line that bends slowly in changing directions, with frames that are carried along it. */
function growRings(rng: Rng): TunnelRing[] {
  const rings: TunnelRing[] = [];
  const phase = rng.range(0, 6);
  const swing = rng.chance(0.5) ? 1 : -1;
  const center = Vector3.Zero();
  let side = Vector3.Right();
  for (let i = 0; i < RINGS; i++) {
    const s = i / (RINGS - 1);
    // The ends are straight, so ships can aim into them.
    const bend = Math.sin(Math.PI * clamp(s * 1.25 - 0.125, 0, 1)) ** 0.6;
    const yaw = swing * 0.62 * bend * Math.sin(s * 9.4 + phase);
    const pitch = 0.42 * bend * Math.sin(s * 7.1 + phase * 1.7);
    const tangent = new Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );
    side = side.subtract(tangent.scale(Vector3.Dot(side, tangent))).normalize();
    const up = Vector3.Cross(tangent, side);
    // Wide mouths at both ends, and a body that swells and narrows.
    const mouth = 34 * Math.exp(-s * 26) + 26 * Math.exp(-(1 - s) * 26);
    const radius = 53 + 5 * Math.sin(s * 31 + phase) + 2.5 * Math.sin(s * 67 + phase * 2) + mouth;
    rings.push({ center: center.clone(), tangent, side: side.clone(), up, radius });
    center.addInPlace(tangent.scale(RING_STEP));
  }
  const middle = center.scale(0.5);
  for (const ring of rings) ring.center.subtractInPlace(middle);
  return rings;
}

function placeValves(rng: Rng): TunnelValve[] {
  return [0.21, 0.42, 0.63, 0.83].map((share, i) => ({
    ring: Math.round((share + rng.range(-0.025, 0.025)) * (RINGS - 1)),
    period: rng.range(8.5, 11),
    offset: 3 + i * 2.7 + rng.range(0, 2),
    closing: 1.8,
    shut: rng.range(1.3, 2),
    opening: 1.6,
  }));
}

function hangLanterns(
  rings: readonly TunnelRing[],
  valves: readonly TunnelValve[],
  rng: Rng,
): TunnelLantern[] {
  const lanterns: TunnelLantern[] = [];
  let angle = rng.range(0, 6);
  for (let i = 5; i < rings.length - 5; i += rng.int(3, 5)) {
    const ring = rings[i];
    if (!ring || valves.some((valve) => Math.abs(valve.ring - i) < 3)) continue;
    // Clusters of two to four, going round the wall.
    angle += rng.range(1.7, 2.9);
    const count = rng.int(2, 4);
    for (let k = 0; k < count; k++) {
      const a = angle + (k - count / 2) * rng.range(0.13, 0.22);
      const out = ring.side.scale(Math.cos(a)).addInPlace(ring.up.scale(Math.sin(a)));
      const size = rng.range(2.4, 5.2);
      lanterns.push({
        position: ring.center
          .add(out.scale(ring.radius - size * 0.2))
          .addInPlace(ring.tangent.scale(rng.range(-9, 9))),
        normal: out.negate(),
        size,
        phase: rng.range(0, 6.28),
      });
    }
  }
  return lanterns;
}

function wallObstacles(rings: readonly TunnelRing[]): PlaceObstacle[] {
  const obstacles: PlaceObstacle[] = [];
  for (let i = 0; i + RINGS_PER_WALL < rings.length; i += RINGS_PER_WALL) {
    const a = rings[i];
    const b = rings[i + RINGS_PER_WALL];
    if (!a || !b) continue;
    const middle = Vector3.Center(a.center, b.center);
    const shapes: ColliderShape[] = [];
    const thick = Math.max(a.radius, b.radius) * COLUMN_SHARE;
    for (let k = 0; k < COLUMNS; k++) {
      const angle = (k / COLUMNS) * 2 * Math.PI;
      const foot = (ring: TunnelRing): Vector3 =>
        ring.center
          .add(ring.side.scale(Math.cos(angle) * (ring.radius + thick)))
          .addInPlace(ring.up.scale(Math.sin(angle) * (ring.radius + thick)))
          .subtractInPlace(middle);
      shapes.push({
        kind: 'capsule',
        part: 'hull',
        from: foot(a),
        to: foot(b),
        radius: thick,
      });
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

function valveObstacle(rings: readonly TunnelRing[], valve: TunnelValve): PlaceObstacle {
  const ring = rings[valve.ring];
  if (!ring) throw new Error(`Valve on missing ring ${String(valve.ring)}`);
  const shapes: ColliderShape[] = Array.from({ length: VALVE_PETALS }, () => ({
    kind: 'capsule',
    part: 'hull',
    from: Vector3.Zero(),
    to: Vector3.Zero(),
    radius: PETAL_RADIUS,
  }));
  setPetals(shapes, ring, 1);
  return {
    position: ring.center.clone(),
    rotation: Quaternion.Identity(),
    // Room for the petals in every position.
    radius: ring.radius + 30,
    shapes,
    surface: 'flesh',
  };
}

/** Petals reach from inside the wall to the free radius of the valve. */
function setPetals(shapes: readonly ColliderShape[], ring: TunnelRing, openness: number): void {
  const reach = valveRadius(openness, ring.radius) + PETAL_RADIUS;
  const root = ring.radius + 14;
  for (let k = 0; k < shapes.length; k++) {
    const shape = shapes[k];
    if (shape?.kind !== 'capsule') continue;
    const angle = ((k + 0.5) / shapes.length) * 2 * Math.PI;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    across.set(
      ring.side.x * x + ring.up.x * y,
      ring.side.y * x + ring.up.y * y,
      ring.side.z * x + ring.up.z * y,
    );
    across.scaleToRef(root, shape.from);
    across.scaleToRef(Math.min(reach, root), shape.to);
  }
}

const across = new Vector3();
