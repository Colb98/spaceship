import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { ShipPartId } from '@/contracts/parts';

import { closestOnSegmentToRef } from '../collision';
import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import { clamp, smoothstep } from '../mathUtils';
import type { World } from '../World';

/** Seconds between two bites of the spores. A single one never lowers an intact part. */
const BITE_SECONDS = 0.75;
const BITE_DAMAGE = 7;
/** Below this density a cloud is only a green haze. */
export const HARMFUL_DENSITY = 0.22;
/** The canopy is the softest place of the ship; the hull comes last. */
const EATEN_IN_ORDER: readonly ShipPartId[] = [
  'canopy',
  'weapons',
  'wingL',
  'wingR',
  'engineL',
  'engineR',
];
/** Share of a cloud of 100 m that burns per point of damage and metre of flight through it. */
const BURN_PER_SHOT = 2.1e-5;
/** Hot exhaust under boost burns a way free, density per second. */
const BURN_BY_BOOST = 0.22;
/** An explosion blows spores away far beyond its deadly radius. */
const DRAUGHT = 2.1;
/** Seconds after the last explosion in which a cloud does not grow back. */
const RECOVERY_SECONDS = 3;

export interface SporeCloudPlan {
  position: Vector3;
  /** Metres. */
  radius: number;
  /** Seconds in which it swells to its full size. */
  growth?: number;
  density?: number;
  /** Density per second that comes back after it was burnt, for clouds with a source. */
  regrowth?: number;
  /** How well it stands up to gunfire, 1 for loose clouds. Explosions work on all of them. */
  resistance?: number;
  /** The cloud hangs around this entity and dies away without it. */
  source?: Entity;
  drift?: Vector3;
  /** Seconds until it thins out by itself. */
  life?: number;
}

/** A ball of spores. The view reads it, the hazard moves it. */
export class SporeCloud {
  readonly position: Vector3;
  readonly drift: Vector3;
  readonly fullRadius: number;
  readonly source: Entity | null;
  radius: number;
  /** 0 is gone, 1 is a wall of green. */
  density: number;
  age = 0;
  /** Seconds since an explosion blew at it. */
  calm = Infinity;
  isFading = false;
  private readonly growth: number;
  private readonly regrowth: number;
  private readonly resistance: number;
  private readonly life: number;

  constructor(
    readonly id: number,
    plan: Readonly<SporeCloudPlan>,
  ) {
    this.position = plan.position.clone();
    this.drift = plan.drift?.clone() ?? Vector3.Zero();
    this.fullRadius = plan.radius;
    this.source = plan.source ?? null;
    this.growth = plan.growth ?? 0;
    this.radius = this.growth > 0 ? plan.radius * 0.15 : plan.radius;
    this.density = plan.density ?? 1;
    this.regrowth = plan.regrowth ?? 0;
    this.resistance = plan.resistance ?? 1;
    this.life = plan.life ?? Infinity;
  }

  /** What is left of it is worth neither a look nor a detour. */
  get isGone(): boolean {
    return this.density <= 0.02 && (this.regrowth === 0 || this.isFading);
  }

  /** Density at a point: full in the middle, nothing at the edge. */
  densityAt(point: Vector3): number {
    const share = Vector3.Distance(point, this.position) / this.radius;
    return share >= 1 ? 0 : this.density * (1 - smoothstep(0.6, 1, share));
  }

  /** Fire eats holes into it. */
  burn(amount: number): void {
    this.density = Math.max(0, this.density - amount / this.resistance);
  }

  /** A draught tears it apart, and it needs a moment before it grows again. */
  tear(amount: number): void {
    this.density = Math.max(0, this.density - amount);
    this.calm = 0;
  }

  step(dt: number): void {
    this.age += dt;
    this.calm += dt;
    this.position.addInPlace(this.drift.scaleToRef(dt, step));
    if (this.source) {
      if (this.source.isAlive) this.position.copyFrom(this.source.position);
      else this.isFading = true;
    }
    if (this.age > this.life) this.isFading = true;
    if (this.growth > 0) {
      const share = smoothstep(0, this.growth, this.age);
      this.radius = this.fullRadius * (0.15 + 0.85 * share);
    }
    if (this.isFading) this.density = Math.max(0, this.density - 0.4 * dt);
    else if (this.calm > RECOVERY_SECONDS) {
      this.density = Math.min(1, this.density + this.regrowth * dt);
    }
  }
}

interface Burst {
  position: Vector3;
  radius: number;
  damage: number;
  at: number;
}

/**
 * Clouds of spores, the rule of chapter 4. They eat the canopy first and then one part after the
 * other for as long as a ship stays inside. Guns burn holes into them, explosions blow them
 * away, and so does the exhaust of a boosting ship.
 */
export class SporeField implements Hazard {
  readonly kind = 'sporeField';
  isActive = true;
  readonly clouds: SporeCloud[] = [];
  /** Density around the ship of the player, for the HUD and the view. */
  density = 0;
  /** Seconds the player spent inside in one go. */
  inside = 0;

  private readonly bursts: Burst[] = [];
  private bite = BITE_SECONDS;
  private nextId = 1;

  constructor(world: World) {
    world.events.on('blast', ({ position, radius }) => {
      this.blow(position, radius * DRAUGHT);
    });
    world.events.on('explosion', ({ position, size }) => {
      this.blow(position, size * 5);
    });
  }

  /** The field of the mission, created with the first cloud. */
  static of(world: World): SporeField {
    const known = world.hazards.find((hazard) => hazard instanceof SporeField);
    if (known) return known;
    const field = new SporeField(world);
    world.hazards.push(field);
    return field;
  }

  add(plan: Readonly<SporeCloudPlan>): SporeCloud {
    const cloud = new SporeCloud(this.nextId++, plan);
    this.clouds.push(cloud);
    return cloud;
  }

  densityAt(point: Vector3): number {
    let most = 0;
    for (const cloud of this.clouds) most = Math.max(most, cloud.densityAt(point));
    return most;
  }

  /** Something bursts in a moment. It spares the player: whoever set it off meant to. */
  burst(world: World, position: Vector3, radius: number, damage: number, delay: number): void {
    this.bursts.push({ position: position.clone(), radius, damage, at: world.time + delay });
  }

  step(world: World, dt: number): void {
    for (const burst of this.bursts.filter(({ at }) => at <= world.time)) {
      this.bursts.splice(this.bursts.indexOf(burst), 1);
      const { position, radius, damage } = burst;
      world.events.emit('blast', { position, radius, damage: 'corrosive' });
      world.blast(position, radius, damage, 'corrosive', 'player', world.player?.id ?? 0);
    }
    for (const cloud of this.clouds) cloud.step(dt);
    this.burnByShots(world, dt);
    this.eat(world, dt);
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      if (this.clouds[i]?.isGone) this.clouds.splice(i, 1);
    }
  }

  /** The draught of an explosion tears the clouds around it. */
  private blow(center: Vector3, reach: number): void {
    for (const cloud of this.clouds) {
      const gap = Vector3.Distance(center, cloud.position) - cloud.radius;
      if (gap >= reach) continue;
      const share = clamp((reach - gap) / (cloud.radius + reach), 0, 1);
      const size = clamp(reach / cloud.radius, 0.12, 1);
      cloud.tear(0.85 * share * size);
    }
  }

  private burnByShots(world: World, dt: number): void {
    if (this.clouds.length === 0) return;
    for (const shot of world.projectiles.pool) {
      if (!shot.isActive || shot.faction !== 'player') continue;
      for (const cloud of this.clouds) {
        closestOnSegmentToRef(cloud.position, shot.previousPosition, shot.position, nearest);
        if (Vector3.Distance(nearest, cloud.position) > cloud.radius * 0.85) continue;
        const way = Math.min(shot.velocity.length() * dt, cloud.radius * 1.6);
        cloud.burn(shot.damage * way * BURN_PER_SHOT * (100 / cloud.radius) ** 1.5);
      }
    }
  }

  private eat(world: World, dt: number): void {
    const { player } = world;
    this.density = player?.isAlive ? this.densityAt(player.position) : 0;
    if (!player?.isAlive || this.density < HARMFUL_DENSITY || player.docking) {
      this.inside = Math.max(0, this.inside - dt * 2);
      this.bite = Math.min(BITE_SECONDS, this.bite + dt);
      return;
    }
    if (player.flight.isBoosting) {
      for (const cloud of this.clouds) {
        if (cloud.densityAt(player.position) > 0) cloud.burn(BURN_BY_BOOST * dt);
      }
    }
    this.inside += dt;
    this.bite -= dt;
    if (this.bite > 0) return;
    this.bite = BITE_SECONDS;
    const part =
      EATEN_IN_ORDER.find((id) => player.parts.stateOf(id) < PartState.Critical) ?? 'hull';
    away.copyFrom(player.velocity).scaleInPlace(-1);
    if (away.lengthSquared() < 1) away.set(0, 1, 0);
    away.normalize();
    const amount = BITE_DAMAGE * (0.5 + 0.5 * this.density);
    const at = player.position.add(away.scale(-3));
    world.damageEntity(player, part, amount, 'corrosive', at, away, away.negate(), 0);
  }
}

const step = new Vector3();
const nearest = new Vector3();
const away = new Vector3();
