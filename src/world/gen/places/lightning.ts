import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { TelegraphShape } from '@/contracts/telegraph';
import { Rng } from '@/core/Rng';
import type { Hazard } from '@/gameplay/Hazard';
import type { World } from '@/gameplay/World';

/** A storm cloud one can fly through. It drifts around its place. */
export interface StormCloud {
  position: Vector3;
  radius: number;
  /** Random number from 0 to 1, for the shape and the flicker. */
  seed: number;
}

/** Where the clouds of a storm may be. */
export interface StormArea {
  center: Vector3;
  radius: number;
  count: number;
  /** Smallest and largest cloud. */
  size: readonly [number, number];
}

/** Clouds that fill the area evenly, flattened a little like a layer of weather. */
export function generateStormClouds(seed: string, area: StormArea): StormCloud[] {
  const rng = new Rng(`storm-clouds/${seed}`);
  const clouds: StormCloud[] = [];
  const { center, count, size } = area;
  for (let i = 0; i < count; i++) {
    const radius = rng.range(size[0], size[1]);
    let best: Vector3 | null = null;
    let most = -Infinity;
    // The candidate with the most room around it wins.
    for (let k = 0; k < 14; k++) {
      const yaw = rng.range(0, 2 * Math.PI);
      const away = area.radius * Math.sqrt(rng.next());
      const place = new Vector3(
        center.x + Math.cos(yaw) * away,
        center.y + rng.range(-0.28, 0.28) * area.radius,
        center.z + Math.sin(yaw) * away,
      );
      let room = Infinity;
      for (const other of clouds) {
        room = Math.min(room, Vector3.Distance(place, other.position) - other.radius - radius);
      }
      if (room > most) {
        most = room;
        best = place;
      }
    }
    if (best) clouds.push({ position: best, radius, seed: rng.next() });
  }
  return clouds;
}

/** Where a cloud is at a time. Shared by the strikes and the picture. */
export function cloudPositionToRef(cloud: StormCloud, time: number, out: Vector3): Vector3 {
  const phase = cloud.seed * 50;
  const swing = cloud.radius * 0.22;
  return out.set(
    cloud.position.x + Math.sin(time * 0.043 + phase) * swing,
    cloud.position.y + Math.sin(time * 0.031 + phase * 1.7) * swing * 0.5,
    cloud.position.z + Math.cos(time * 0.037 + phase * 0.6) * swing,
  );
}

/** How deep a point is inside the clouds, 0 outside and 1 in the middle of one. */
export function cloudDepth(clouds: readonly StormCloud[], time: number, p: Vector3): number {
  let depth = 0;
  for (const cloud of clouds) {
    cloudPositionToRef(cloud, time, middle);
    depth = Math.max(depth, 1 - Vector3.Distance(middle, p) / cloud.radius);
  }
  return depth;
}

export interface LightningOptions {
  /** Seconds between two strikes, shortest and longest. */
  pause: readonly [number, number];
  /** Seconds of red warning at normal difficulty. */
  warning: number;
  /** Radius of the deadly channel in metres. */
  radius: number;
  damage: number;
  /** Longest bolt in metres. */
  span: number;
}

export const LIGHTNING_DEFAULTS: LightningOptions = {
  pause: [1.6, 3.4],
  warning: 1.4,
  radius: 22,
  damage: 42,
  span: 2600,
};

/** Strikes between two clouds, close to where the player will be, announced by a red beam. */
export class LightningHazard implements Hazard {
  readonly kind = 'lightning';
  isActive = true;
  /** Pauses the storm, for example during a dialogue. Announced strikes still land. */
  isCalm = false;
  /** Called when a strike lands. Give the ends to `LightningView.strike`. */
  onStrike: ((from: Vector3, to: Vector3) => void) | null = null;

  private readonly options: LightningOptions;
  private wait: number;

  constructor(
    readonly clouds: readonly StormCloud[],
    options: Partial<LightningOptions> = {},
  ) {
    this.options = { ...LIGHTNING_DEFAULTS, ...options };
    this.wait = this.options.pause[1];
  }

  step(world: World, dt: number): void {
    if (this.isCalm) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    const { pause } = this.options;
    this.wait = world.rng.range(pause[0], pause[1]) * world.director.pause;
    this.announce(world);
  }

  private announce(world: World): void {
    const { player } = world;
    if (!player?.isAlive) return;
    const { options } = this;
    const delay = world.director.warningTime(options.warning);
    target.copyFrom(player.position);
    target.addInPlaceFromFloats(
      player.velocity.x * delay,
      player.velocity.y * delay,
      player.velocity.z * delay,
    );
    const pair = this.choosePair(world, target);
    if (!pair) return;
    const [from, to] = pair;
    const direction = to.subtract(from);
    const length = direction.length();
    const shape: TelegraphShape = {
      kind: 'beam',
      origin: from,
      direction: direction.scaleInPlace(1 / length),
      length,
      radius: options.radius,
    };
    world.telegraphs.warn(world, {
      ownerId: 0,
      shape,
      delay,
      onLand: () => {
        world.strike(shape, options.damage, 'electric', 'neutral', 0);
        this.onStrike?.(from, to);
      },
    });
  }

  /** One of the three pairs whose bolt comes closest to a point. */
  private choosePair(world: World, near: Vector3): [Vector3, Vector3] | null {
    const { clouds, options } = this;
    const places = clouds.map((cloud) => cloudPositionToRef(cloud, world.time, new Vector3()));
    const found: { from: Vector3; to: Vector3; gap: number }[] = [];
    for (let i = 0; i < places.length; i++) {
      for (let k = i + 1; k < places.length; k++) {
        const from = places[i];
        const to = places[k];
        if (!from || !to || Vector3.Distance(from, to) > options.span) continue;
        found.push({ from, to, gap: distanceToSegment(near, from, to) });
      }
    }
    found.sort((a, b) => a.gap - b.gap);
    const chosen = found[world.rng.int(0, Math.min(2, found.length - 1))];
    return chosen ? [chosen.from, chosen.to] : null;
  }
}

function distanceToSegment(p: Vector3, a: Vector3, b: Vector3): number {
  b.subtractToRef(a, along);
  p.subtractToRef(a, offset);
  const t = Math.min(1, Math.max(0, Vector3.Dot(offset, along) / along.lengthSquared()));
  return offset.subtractInPlace(along.scaleInPlace(t)).length();
}

const middle = new Vector3();
const target = new Vector3();
const along = new Vector3();
const offset = new Vector3();
