import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import { clamp, damp } from '../mathUtils';
import type { PlayerShip } from '../PlayerShip';
import type { BeamShape } from '../reflection';
import type { World } from '../World';

/** Thunderhead. Full of charge it strikes; a ship inside drinks the charge into its shield. */
export interface StormCloud {
  readonly position: Vector3;
  readonly radius: number;
  /** 0 to 1. At 1 it strikes. */
  charge: number;
  /** Charge it gathers by itself, per second. */
  gain: number;
  /** A bolt of it is announced and on its way. */
  isStriking: boolean;
}

export interface CloudPlan {
  at: Vector3;
  radius?: number;
  charge?: number;
  gain?: number;
}

/** Two clouds, by index, with lightning between them at a steady beat. */
export interface ArcPlan {
  between: readonly [number, number];
  /** Seconds from one bolt to the next. */
  period: number;
  /** Seconds before the first one. */
  offset?: number;
}

export interface GustPlan {
  /** Shortest and longest calm between two gusts, seconds. */
  calm: readonly [number, number];
  /** Metres per second squared at full strength. */
  push: number;
}

export interface StormPlan {
  clouds: readonly CloudPlan[];
  arcs?: readonly ArcPlan[];
  gusts?: GustPlan | null;
}

const BOLT_WARNING = 1.5;
const BOLT_LOCK = 0.5;
const BOLT_RADIUS = 13;
const ARC_RADIUS = 17;
const PLAYER_DAMAGE = 46;
/** Aliens have no shield against the weather. */
const ALIEN_DAMAGE = 170;
/** What a bolt does on top to the friendly structure it was drawn to. */
const STRUCTURE_DAMAGE = 170;
/** How far a cloud looks for metal. */
const REACH = 1000;
/** A ship charged with static draws bolts from further away. */
const STATIC_REACH = 1500;
const STATIC_SECONDS = 3.2;
/** Charge a ship takes out of a cloud, per second, and what its shield gets for it. */
const DRAIN = 0.42;
const SHIELD_PER_CHARGE = 75;
const GUST_RISE = 1.4;
const GUST_SECONDS = [2.2, 3.4] as const;

/**
 * Thunderstorm at the edge of a gas giant. Lightning jumps between clouds, or into the largest
 * metal object near the cloud. Clouds recharge the shield of whoever flies through them, and
 * leave a static charge that draws the next bolt. Gusts push ships sideways.
 */
export class Storm implements Hazard {
  readonly kind = 'storm';
  isActive = true;
  readonly clouds: StormCloud[];
  /** Direction of the gust, unit length. */
  readonly wind = new Vector3(1, 0, 0);
  /** 0 to 1, for streaks in the air and for the push. */
  windStrength = 0;
  /** A gust is building up and will push in a moment. */
  isGustComing = false;
  gusts: GustPlan | null;
  /** Seconds for which the ship of the player still crackles and draws lightning. */
  staticLeft = 0;
  /** Bolts that landed, by what they went into: for goals and tests. */
  readonly struck = new Map<string, number>();

  private readonly arcs: { plan: ArcPlan; clock: number }[];
  private id = 0;
  private gustClock = 6;
  private gustPhase: 'calm' | 'rise' | 'blow' = 'calm';

  constructor({ clouds, arcs = [], gusts = null }: StormPlan) {
    this.clouds = clouds.map(({ at, radius = 150, charge = 0, gain = 0 }) => ({
      position: at.clone(),
      radius,
      charge,
      gain,
      isStriking: false,
    }));
    this.arcs = arcs.map((plan) => ({ plan, clock: plan.offset ?? plan.period }));
    this.gusts = gusts;
  }

  step(world: World, dt: number): void {
    if (this.id === 0) this.id = world.takeId();
    this.staticLeft = Math.max(0, this.staticLeft - dt);
    for (const cloud of this.clouds) {
      cloud.charge = Math.min(1, cloud.charge + cloud.gain * dt);
      if (world.player) this.feed(world, cloud, world.player, dt);
      if (cloud.isStriking) continue;
      if (cloud.charge >= 1) this.strikeFrom(world, cloud, this.findTarget(world, cloud));
    }
    this.stepStatic(world);
    this.stepArcs(world, dt);
    this.stepGusts(world, dt);
  }

  /** The cloud a place lies in, if any. */
  cloudAt(place: Vector3): StormCloud | null {
    return (
      this.clouds.find(({ position, radius }) => Vector3.Distance(position, place) < radius) ?? null
    );
  }

  /** What a bolt from this cloud would go into: the largest metal thing around. */
  findTarget(world: World, cloud: StormCloud): Entity | null {
    const { player } = world;
    if (
      player?.isAlive &&
      this.staticLeft > 0 &&
      Vector3.Distance(player.position, cloud.position) < STATIC_REACH
    ) {
      return player;
    }
    let largest: Entity | null = null;
    let nearest = 0;
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.surface !== 'metal' || entity.kind === 'decoy') continue;
      if (ridesStorm(entity)) continue;
      const gap = Vector3.Distance(entity.position, cloud.position) - entity.boundingRadius;
      if (gap > REACH) continue;
      const lead = largest ? entity.boundingRadius - largest.boundingRadius : 1;
      // Of two alike it takes the nearer one.
      if (lead < 0 || (lead === 0 && gap >= nearest)) continue;
      largest = entity;
      nearest = gap;
    }
    return largest;
  }

  /** Inside a cloud the shield drinks its charge, and the hull starts to crackle. */
  private feed(world: World, cloud: StormCloud, player: PlayerShip, dt: number): void {
    if (!player.isAlive || player.docking || cloud.charge <= 0) return;
    if (Vector3.Distance(player.position, cloud.position) > cloud.radius) return;
    const drawn = Math.min(cloud.charge, DRAIN * dt);
    cloud.charge -= drawn;
    this.staticLeft = STATIC_SECONDS;
    const { parts } = player;
    const capacity = parts.shieldSpec?.capacity ?? 0;
    const wasUp = parts.isShieldUp;
    parts.shield = Math.max(
      parts.shield,
      Math.min(capacity, parts.shield + drawn * SHIELD_PER_CHARGE),
    );
    if (!wasUp && parts.shield > 0) {
      const position = player.position.clone();
      world.events.emit('shieldChanged', { entityId: player.id, isUp: true, position });
    }
  }

  /** Static on the hull calls a bolt down from the fullest cloud in reach. */
  private stepStatic(world: World): void {
    const { player } = world;
    if (!player?.isAlive || this.staticLeft <= 0 || this.staticLeft > STATIC_SECONDS - 0.4) return;
    let fullest: StormCloud | null = null;
    for (const cloud of this.clouds) {
      if (cloud.isStriking && Vector3.Distance(cloud.position, player.position) < STATIC_REACH) {
        // One bolt at a time.
        return;
      }
      if (Vector3.Distance(cloud.position, player.position) > STATIC_REACH) continue;
      if (cloud.charge > (fullest?.charge ?? 0.12)) fullest = cloud;
    }
    if (!fullest) return;
    this.staticLeft = 0;
    this.strikeFrom(world, fullest, player);
  }

  /** Announces a bolt into an entity, or into the next cloud when there is nothing metal. */
  strikeFrom(world: World, cloud: StormCloud, target: Entity | null): void {
    const other = target ? null : this.nearestCloud(cloud);
    if (!target && !other) {
      cloud.charge = 0;
      return;
    }
    const bolt: BeamShape = {
      kind: 'beam',
      origin: cloud.position.clone(),
      direction: new Vector3(0, -1, 0),
      length: 1,
      radius: BOLT_RADIUS,
    };
    const follow = (): void => {
      if (target) {
        const lead = target.boundingRadius < 40 ? BOLT_LOCK * 0.8 : 0;
        target.position.addToRef(target.velocity.scaleToRef(lead, end), end);
      } else if (other) end.copyFrom(other.position);
      end.subtractToRef(bolt.origin, bolt.direction);
      bolt.length = bolt.direction.length() + (target ? 25 : 0);
      bolt.direction.normalize();
    };
    follow();
    cloud.isStriking = true;
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape: bolt,
      delay: world.director.warningTime(BOLT_WARNING),
      lockBefore: BOLT_LOCK,
      ...(target && { onTrack: follow }),
      onLand: () => {
        cloud.isStriking = false;
        cloud.charge = 0;
        this.land(world, bolt);
        if (!target) return;
        this.struck.set(target.kind, (this.struck.get(target.kind) ?? 0) + 1);
        if (target.faction !== 'player' || target === world.player || !target.isAlive) return;
        const into = bolt.direction.clone();
        const at = target.position.clone();
        const away = into.scale(-1);
        world.damageEntity(target, 'hull', STRUCTURE_DAMAGE, 'electric', at, away, into, this.id);
      },
    });
  }

  private stepArcs(world: World, dt: number): void {
    for (const arc of this.arcs) {
      arc.clock -= dt;
      if (arc.clock > 0) continue;
      arc.clock += arc.plan.period;
      const from = this.clouds[arc.plan.between[0]];
      const to = this.clouds[arc.plan.between[1]];
      if (!from || !to) continue;
      const direction = to.position.subtract(from.position);
      const length = direction.length();
      const shape = {
        kind: 'beam',
        origin: from.position.clone(),
        direction: direction.normalize(),
        length,
        radius: ARC_RADIUS,
      } as const;
      world.telegraphs.warn(world, {
        ownerId: this.id,
        shape,
        delay: world.director.warningTime(BOLT_WARNING),
        onLand: () => {
          this.land(world, shape);
        },
      });
    }
  }

  /** Lightning takes no sides. */
  private land(world: World, shape: BeamShape): void {
    const struck = new Set<Entity>(world.entities.filter(ridesStorm));
    world.strike(shape, PLAYER_DAMAGE, 'electric', 'alien', this.id, struck);
    world.strike(shape, ALIEN_DAMAGE, 'electric', 'player', this.id, struck);
    world.events.emit('beamFired', {
      ownerId: this.id,
      damage: 'electric',
      origin: shape.origin.clone(),
      end: shape.origin.add(shape.direction.scale(shape.length)),
      radius: shape.radius,
      seconds: 0.3,
    });
  }

  private nearestCloud(cloud: StormCloud): StormCloud | null {
    let nearest: StormCloud | null = null;
    let best = Infinity;
    for (const other of this.clouds) {
      if (other === cloud) continue;
      const gap = Vector3.Distance(other.position, cloud.position);
      if (gap >= best) continue;
      best = gap;
      nearest = other;
    }
    return nearest;
  }

  private stepGusts(world: World, dt: number): void {
    const { gusts } = this;
    this.gustClock -= dt;
    if (this.gustClock <= 0) this.nextGustPhase(world);
    const wanted = gusts && this.gustPhase === 'blow' ? 1 : this.gustPhase === 'rise' ? 0.18 : 0;
    this.windStrength = damp(this.windStrength, wanted, 0.35, dt);
    this.isGustComing = this.gustPhase === 'rise';
    if (!gusts || this.windStrength < 0.02) return;
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.boundingRadius > 40 || entity.faction === 'neutral') continue;
      const isPlayer = entity === world.player;
      if (isPlayer && world.player?.docking) continue;
      const push = gusts.push * this.windStrength * dt * (isPlayer ? 1 : 0.4);
      entity.velocity.addInPlace(this.wind.scaleToRef(push, scratch));
    }
  }

  private nextGustPhase(world: World): void {
    const { gusts, gustPhase } = this;
    if (!gusts) {
      this.gustPhase = 'calm';
      this.gustClock = 3;
    } else if (gustPhase === 'calm') {
      this.gustPhase = 'rise';
      this.gustClock = GUST_RISE;
      this.chooseWind(world);
    } else if (gustPhase === 'rise') {
      this.gustPhase = 'blow';
      this.gustClock = world.rng.range(...GUST_SECONDS);
    } else {
      this.gustPhase = 'calm';
      this.gustClock = world.rng.range(...gusts.calm);
    }
  }

  /** Always across the way the player flies: a gust from behind would push nobody aside. */
  private chooseWind(world: World): void {
    const along = world.player?.velocity ?? Vector3.Zero();
    const { rng } = world;
    this.wind.set(rng.gaussian(), rng.gaussian() * 0.35, rng.gaussian());
    const speed = along.lengthSquared();
    if (speed > 1) {
      const share = Vector3.Dot(this.wind, along) / speed;
      this.wind.subtractInPlace(along.scaleToRef(clamp(share, -10, 10), scratch));
    }
    if (this.wind.lengthSquared() < 1e-4) this.wind.set(1, 0, 0);
    this.wind.normalize();
  }
}

/** Stormcallers live on lightning: it passes them by. */
function ridesStorm({ kind }: Entity): boolean {
  return kind === 'alien_stormcaller';
}

const end = new Vector3();
const scratch = new Vector3();
