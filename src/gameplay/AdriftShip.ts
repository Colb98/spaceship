import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from './collision';
import { sphere } from './enemies/shapes';
import { EngineTrim } from './EngineTrim';
import { Entity } from './Entity';
import { Freighter } from './Freighter';
import type { FreighterOptions } from './Freighter';
import { GravityField } from './hazards/GravityField';
import type { Well } from './hazards/GravityField';
import { clamp, dampFactor, rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { PlayerShip } from './PlayerShip';
import { turnTowards } from './steering';
import type { World } from './World';

/** Metres between hull and ship within which the line can be shot across. */
export const HOOK_RANGE = 230;
/** Seconds next to a ship until the line holds. */
const HOOK_SECONDS = 4;
/** Nobody shoots a line to a burning ship by accident: closer, and for longer. */
const BURNING_HOOK_RANGE = 110;
const BURNING_HOOK_SECONDS = 6;
const LINE_LENGTH = 120;
/** What a ship of this size leaves of the speed of its tug, and how much depth costs on top. */
const TOW_FACTOR = 0.42;
const DEPTH_COST = 0.1;
/** Metres per second towards the core, and around it, in the time of the ship. */
const FALL_SPEED = 13;
const ORBIT_SPEED = 24;
/** Closer to the middle than this many core radii nothing comes back. */
const LOST_AT = 1.3;
const BLAST = { damage: 62, radius: 210, warning: 2.4 } as const;

export type AdriftState = 'falling' | 'towed' | 'safe' | 'lost';

/**
 * The part of a burning ship that is about to blow up. Shoot it off, and the ship is saved. It
 * hangs on the hull and lives as slowly as the ship does.
 */
export class BurningTank extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 420, isVital: true }]);
  readonly shapes: readonly ColliderShape[] = [sphere('hull', [0, 0, 0], 13)];
  readonly boundingRadius = 14;

  constructor(private readonly ship: Entity) {
    // Neutral, so that the guns of the player do not pass through it.
    super('burning_tank', 'neutral');
    this.follow();
  }

  step(world: World): void {
    if (this.ship.isAlive) this.follow();
    else world.destroy(this);
  }

  private follow(): void {
    rotateToRef(SEAT, this.ship.rotation, this.position).addInPlace(this.ship.position);
    this.rotation.copyFrom(this.ship.rotation);
    this.velocity.copyFrom(this.ship.velocity);
  }
}

/**
 * Ship without engines that falls into a gravity well on a long spiral. Far out it falls fast;
 * deep down time hardly passes for it, so the lowest one is in the least hurry. The player can
 * take it in tow, and on the line it lives in the time of the player again.
 */
export class AdriftShip extends Freighter {
  state: AdriftState = 'falling';
  /** 0 to 1 while the line is being made fast. */
  hook = 0;
  /** Seconds, in its own time, until its burning tank goes off. Null when nothing burns. */
  fuse: number | null = null;
  tank: BurningTank | null = null;
  private readonly field: GravityField;
  private tug: PlayerShip | null = null;

  constructor(
    world: World,
    readonly well: Well,
    /** Distance from the well at which its engines work again. */
    private readonly safeRadius: number,
    options: FreighterOptions = {},
  ) {
    super({ ...options, toughness: options.toughness ?? 1.6, speed: options.speed ?? 95 });
    this.field = GravityField.of(world);
  }

  /** Metres from the middle of the well. */
  get height(): number {
    return Vector3.Distance(this.position, this.well.position);
  }

  /** Lights a tank on its hull that blows up after so many seconds of its own time. */
  ignite(world: World, seconds: number): BurningTank {
    this.fuse = seconds;
    this.tank = world.spawn(new BurningTank(this));
    return this.tank;
  }

  override step(world: World, dt: number): void {
    const { player } = world;
    this.burn(world, dt);
    if (this.state === 'safe') {
      super.step(world, dt);
      return;
    }
    if (this.state === 'towed' && player) this.follow(world, player, dt);
    else this.fall(world, dt);
    this.position.addInPlace(this.velocity.scaleToRef(dt, stride));
  }

  override onDestroyed(): void {
    this.letGo();
    if (this.state !== 'safe') this.state = 'lost';
  }

  private fall(world: World, dt: number): void {
    const { well } = this;
    well.position.subtractToRef(this.position, inwards);
    const height = Math.max(inwards.length(), 1);
    inwards.scaleInPlace(1 / height);
    Vector3.CrossToRef(Vector3.UpReadOnly, inwards, around);
    if (around.lengthSquared() < 0.01) around.set(1, 0, 0);
    around.normalize();
    wanted.copyFrom(inwards).scaleInPlace(FALL_SPEED);
    wanted.addInPlace(around.scaleInPlace(ORBIT_SPEED));
    Vector3.LerpToRef(this.velocity, wanted, dampFactor(1.5, dt), this.velocity);
    // Tumbling slowly, bow first into the dark.
    turnTowards(this.rotation, wanted, 0.12, dt);
    if (height < well.core * LOST_AT) {
      this.state = 'lost';
      world.vanish(this);
      return;
    }
    this.makeFast(world);
  }

  /** The line is shot across while the player keeps close. In real time: the player does it. */
  private makeFast(world: World): void {
    const { player } = world;
    const step = 1 / 60;
    const isNear =
      player?.isAlive === true &&
      !player.docking &&
      !isTowing(world) &&
      Vector3.Distance(player.position, this.position) <
        (this.tank ? BURNING_HOOK_RANGE : HOOK_RANGE) + this.boundingRadius;
    const needed = this.tank ? BURNING_HOOK_SECONDS : HOOK_SECONDS;
    this.hook = clamp(this.hook + (isNear ? step / needed : -step), 0, 1);
    if (this.hook < 1 || !player) return;
    this.state = 'towed';
    this.field.keepsPace.add(this);
    this.tug = player;
    world.events.emit('abilityUsed', {
      entityId: this.id,
      ability: 'tow',
      position: this.position.clone(),
    });
  }

  private follow(world: World, player: PlayerShip, dt: number): void {
    if (!player.isAlive || player.docking) {
      this.cast();
      return;
    }
    player.position.subtractToRef(this.position, inwards);
    const gap = Math.max(inwards.length(), 1);
    inwards.scaleInPlace(1 / gap);
    const pull = clamp((gap - LINE_LENGTH - this.boundingRadius) / 0.55, 0, 620);
    wanted.copyFrom(inwards).scaleInPlace(pull);
    Vector3.LerpToRef(this.velocity, wanted, dampFactor(0.45, dt), this.velocity);
    turnTowards(this.rotation, inwards, 0.7, dt);
    const depth = this.well.depthAt(player.position);
    EngineTrim.of(player).set('tow', { factor: TOW_FACTOR - DEPTH_COST * depth });
    // Nobody starts an engine next to a burning tank.
    if (this.height < this.safeRadius || this.tank?.isAlive) return;
    // Out of the worst of it: her own engines take over.
    this.letGo();
    this.state = 'safe';
    const home = this.position.subtract(this.well.position).normalize().scaleInPlace(2600);
    this.sailTo(home.addInPlace(this.position));
    world.events.emit('abilityUsed', {
      entityId: this.id,
      ability: 'release',
      position: this.position.clone(),
    });
  }

  /** Lets go of the line; the ship falls again. */
  cast(): void {
    if (this.state !== 'towed') return;
    this.letGo();
    this.state = 'falling';
    this.hook = 0;
  }

  private letGo(): void {
    this.field.keepsPace.delete(this);
    if (this.tug) EngineTrim.of(this.tug).set('tow', null);
    this.tug = null;
  }

  private burn(world: World, dt: number): void {
    if (this.fuse === null) return;
    if (this.tank && !this.tank.isAlive) {
      this.fuse = null;
      this.tank = null;
      return;
    }
    const before = this.fuse;
    this.fuse -= dt;
    if (before <= 0 || this.fuse > 0) return;
    const shape = { kind: 'sphere' as const, center: this.position.clone(), radius: BLAST.radius };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(BLAST.warning),
      lockBefore: 0.6,
      onTrack: () => {
        shape.center.copyFrom(this.position);
      },
      onLand: () => {
        world.strike(shape, BLAST.damage, 'explosive', 'neutral', this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: BLAST.radius,
          damage: 'explosive',
        });
        world.destroy(this);
      },
    });
  }
}

/** Whether the player has a ship on the line already. One at a time is plenty. */
export function isTowing(world: World): boolean {
  return world.entities.some((entity) => entity instanceof AdriftShip && entity.state === 'towed');
}

/** On the back of the hull, clear of the containers. */
const SEAT = new Vector3(0, 21, -4);
const inwards = new Vector3();
const around = new Vector3();
const wanted = new Vector3();
const stride = new Vector3();
