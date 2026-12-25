import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { sphere } from './enemies/shapes';
import { Entity } from './Entity';
import type { FlightStats } from './FlightModel';
import { dampFactor, forwardToRef, rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

/** Length of the cable, and how close a ship has to come to hook on. */
const CABLE = 17;
const BERTH = 10;
/** Where it hangs when nothing pulls at it: below the wake, in sight of the pilot. */
const REST = new Vector3(0, -6.5, -12);
export const HOOK_RANGE = 34;
/** Seconds after a release in which the hook does not catch again. */
const HOOK_PAUSE = 1.6;
/** What towing does to the ship. */
const HEAVY = { speed: 0.66, turn: 0.72, thrust: 1.7 } as const;
const DRAG_SECONDS = 2.6;

/**
 * Something precious on a cable. Whoever tows it flies slowly and cannot boost, and a roll cuts
 * it loose: so the pilot decides again and again between carrying and fighting.
 */
export class BlackBox extends Entity {
  readonly parts: PartModel;
  readonly shapes = [sphere('hull', [0, 0, 0], 4)];
  readonly boundingRadius = 5;
  /** Held in place by clamps until the mission frees it. */
  isHeld = true;
  /** The ship that tows it, or the thief that carries it. */
  carrier: Entity | null = null;
  private pause = 0;
  private normal: FlightStats | null = null;
  private spin = 0;

  constructor(position: Vector3, toughness = 320) {
    super('prop_black_box', 'player');
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    this.position.copyFrom(position);
  }

  isTowedBy(entity: Entity | null): boolean {
    return entity !== null && this.carrier === entity;
  }

  step(world: World, dt: number): void {
    this.pause = Math.max(0, this.pause - dt);
    const { player } = world;
    if (this.carrier && !this.carrier.isAlive) this.release(world);
    if (player && this.isTowedBy(player)) {
      if (player.flight.isDodging || player.docking) this.release(world);
      else player.flight.stats.boostBurn = 0;
    }
    if (!this.isHeld && !this.carrier && player?.isAlive && this.pause <= 0) {
      const gap = Vector3.Distance(player.position, this.position);
      if (gap < HOOK_RANGE && !player.flight.isDodging) this.hookTo(world, player);
    }
    if (this.isHeld) {
      this.velocity.setAll(0);
      return;
    }
    this.spin += dt;
    this.velocity.scaleInPlace(1 - dampFactor(DRAG_SECONDS, dt));
    this.position.addInPlace(this.velocity.scaleToRef(dt, offset));
    const { carrier } = this;
    if (!carrier) return;
    rotateToRef(REST, carrier.rotation, pull).addInPlace(carrier.position);
    pull.subtractInPlace(this.position).scaleInPlace(2.2 * dt);
    this.velocity.addInPlace(pull);
    // A cable only pulls: the box swings freely as long as it is slack.
    this.position.subtractToRef(carrier.position, offset);
    const length = Math.max(offset.length(), 0.1);
    offset.scaleInPlace(1 / length);
    // It never bumps into the ship that tows it.
    if (length < BERTH) this.position.addInPlace(offset.scaleToRef((BERTH - length) * 0.2, pull));
    if (length <= CABLE) return;
    const slip = Vector3.Dot(this.velocity, offset) - Vector3.Dot(carrier.velocity, offset);
    if (slip > 0) this.velocity.subtractInPlace(offset.scaleToRef(slip, pull));
    this.position.copyFrom(offset.scaleInPlace(CABLE)).addInPlace(carrier.position);
  }

  /** Puts it on the cable of a ship. The ship of the player gets heavy. */
  hookTo(world: World, carrier: Entity): void {
    this.release(world);
    this.carrier = carrier;
    this.isHeld = false;
    const { player } = world;
    if (!player || carrier !== player) return;
    const { stats } = player.flight;
    this.normal = { ...stats };
    stats.maxSpeed *= HEAVY.speed;
    stats.boostSpeed = stats.maxSpeed;
    stats.turnRate *= HEAVY.turn;
    stats.thrustResponse *= HEAVY.thrust;
    world.events.emit('pickupCollected', {
      pickupId: this.id,
      kind: 'core',
      amount: 0,
      position: this.position.clone(),
    });
  }

  release(world: World): void {
    const { carrier, normal } = this;
    if (!carrier) return;
    if (normal && world.player) Object.assign(world.player.flight.stats, normal);
    this.normal = null;
    this.carrier = null;
    this.pause = HOOK_PAUSE;
    this.velocity.copyFrom(carrier.velocity).scaleInPlace(0.5);
    // Not into the path of the ship that let go.
    this.velocity.addInPlace(forwardToRef(carrier.rotation, pull).scaleInPlace(-15));
  }

  override onDestroyed(world: World): void {
    this.release(world);
  }
}

const offset = new Vector3();
const pull = new Vector3();
