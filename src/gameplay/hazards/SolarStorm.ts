import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { SHIP_PARTS } from '@/contracts/parts';

import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import { directionToSun, isShaded } from '../shade';
import { Station } from '../Station';
import type { World } from '../World';

export interface StormPlan {
  /** Seconds until the first wave is announced. */
  first: number;
  /** Quiet seconds between two waves. */
  calm: number;
  /** Seconds between the announcement and the fire. */
  warning: number;
  /** Seconds a wave burns. */
  burn: number;
}

export const DEFAULT_STORM: Readonly<StormPlan> = { first: 25, calm: 32, warning: 12, burn: 8 };

export type StormPhase = 'calm' | 'warning' | 'burning';

const TICK = 0.25;
/** Damage per second in the open. A single tick never lowers a part of an intact ship. */
const PLAYER_BURN = 19;
/** Aliens are used to the heat, freighters are not. */
const ALIEN_BURN = 8;
const ALLY_BURN = 34;

/**
 * Solar wind in waves, the rule of chapter 3. Each wave is announced well ahead and then burns
 * everything that is not in the shadow of something large, friend and foe alike.
 */
export class SolarStorm implements Hazard {
  readonly kind = 'solarStorm';
  isActive = true;
  phase: StormPhase = 'calm';
  /** Number of the current wave, from 1. */
  wave = 0;
  /** Unit vector to the star the wind comes from. */
  readonly sun: Vector3;
  /** Simulation time at which the current phase ends. */
  phaseEndsAt: number;
  /** The player stands in the open. Kept up to date for the view and the mission. */
  isPlayerExposed = true;

  private tick = 0;

  constructor(
    world: World,
    readonly plan: Readonly<StormPlan> = DEFAULT_STORM,
  ) {
    this.sun = directionToSun(world);
    this.phaseEndsAt = world.time + plan.first;
  }

  /** Time to look for cover: the wave was announced or already burns. */
  get isDangerous(): boolean {
    return this.phase !== 'calm';
  }

  isExposed(world: World, entity: Entity): boolean {
    return !isShaded(world, entity.position, this.sun, entity);
  }

  /** Announces the next wave at once, for the turn of a story. */
  hasten(world: World): void {
    if (this.phase === 'calm') this.phaseEndsAt = world.time;
  }

  step(world: World, dt: number): void {
    if (world.time >= this.phaseEndsAt) this.advance(world);
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = TICK;
    const { player } = world;
    if (player?.isAlive) this.isPlayerExposed = this.isExposed(world, player);
    if (this.phase !== 'burning') return;
    for (const entity of [...world.entities]) {
      if (!entity.isAlive || entity.isUntouchable || entity instanceof Station) continue;
      const isExposed = entity === player ? this.isPlayerExposed : this.isExposed(world, entity);
      if (isExposed) this.burn(world, entity);
    }
  }

  private advance(world: World): void {
    const { plan } = this;
    if (this.phase === 'calm') {
      this.phase = 'warning';
      this.wave++;
      this.phaseEndsAt = world.time + plan.warning;
    } else if (this.phase === 'warning') {
      this.phase = 'burning';
      this.phaseEndsAt = world.time + plan.burn;
    } else {
      this.phase = 'calm';
      this.phaseEndsAt = world.time + plan.calm;
    }
  }

  private burn(world: World, entity: Entity): void {
    const isPlayer = entity === world.player;
    const perSecond = isPlayer ? PLAYER_BURN : entity.faction === 'alien' ? ALIEN_BURN : ALLY_BURN;
    // Armour that lets nothing through does not mind the sun either.
    const open = [...entity.parts.ids()].filter((id) => entity.parts.armourOf(id) < 0.9);
    if (open.length === 0) return;
    const part = isPlayer ? world.rng.pick(SHIP_PARTS) : world.rng.pick(open);
    this.sun.scaleToRef(entity.boundingRadius * 0.6, place).addInPlace(entity.position);
    this.sun.scaleToRef(-1, wind);
    world.damageEntity(entity, part, perSecond * TICK, 'laser', place, this.sun, wind, 0);
  }
}

const place = new Vector3();
const wind = new Vector3();
