import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { TelegraphShape } from '@/contracts/telegraph';

import { Contact } from '../collision';
import type { ColliderShape } from '../collision';
import { Entity } from '../Entity';
import type { Damage } from '../Entity';
import { damp, lookRotationToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';

type Corridor = Extract<TelegraphShape, { kind: 'corridor' }>;

const NOTHING: readonly ColliderShape[] = [];
/** Rock at least this large stops a charge, as it always did, metres. */
const CRASH_RADIUS = 34;
/** The largest rock that a charge breaks to pieces. */
const SHATTER_RADIUS = 170;

/**
 * Memory of a machine that was beaten long ago, made of light: it appears, does what that one
 * was known for, and is gone. Nothing can hit it, and only its announced attack can hurt.
 */
export class Echo extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1, isVital: true, armour: 1 }]);
  readonly shapes = NOTHING;
  /** 0 is not there, 1 as solid as it gets. For the view. */
  presence = 0;
  private charge: { shape: Corridor; left: number; speed: number; damage: number } | null = null;
  private isFading = false;
  private hasHit = false;

  constructor(
    /** Kind of the machine it remembers, for example `boss_leviathan`. */
    readonly memoryOf: string,
    readonly boundingRadius: number,
    private left: number,
  ) {
    super(`echo_${memoryOf.replace(/^(boss|alien)_/, '')}`, 'alien');
    this.isUntouchable = true;
  }

  override onDamaged(_damage: Damage): void {
    // Light does not bleed.
  }

  /** Stands at a place and looks along a direction. */
  pose(at: Vector3, ahead: Vector3): void {
    this.position.copyFrom(at);
    if (ahead.lengthSquared() < 1e-6) return;
    lookRotationToRef(ahead.normalizeToNew(), Vector3.UpReadOnly, this.rotation);
  }

  /** Rushes along a corridor that was announced, and hurts what it meets on the way. */
  rush(shape: Corridor, speed: number, damage: number): void {
    this.charge = { shape, left: shape.length, speed, damage };
    this.pose(shape.origin, shape.direction);
    this.left = shape.length / speed + 0.1;
  }

  fade(): void {
    this.isFading = true;
    this.left = Math.min(this.left, 0.6);
  }

  step(world: World, dt: number): void {
    this.left -= dt;
    this.isFading ||= this.left < 0.5;
    this.presence = damp(this.presence, this.isFading ? 0 : 1, this.isFading ? 0.2 : 0.35, dt);
    if (this.left <= 0) {
      world.vanish(this);
      return;
    }
    const { charge } = this;
    if (!charge) return;
    const { shape, speed, damage } = charge;
    const stride = Math.min(charge.left, speed * dt);
    if (!this.hasHit) {
      const piece = { ...shape, origin: this.position.clone(), length: stride };
      this.hasHit = world.strike(piece, damage, 'kinetic', this.faction, this.id) > 0;
    }
    shape.direction.scaleToRef(speed, this.velocity);
    this.position.addInPlace(shape.direction.scale(stride));
    charge.left -= stride;
    if (charge.left > 0) return;
    this.charge = null;
    this.velocity.setAll(0);
    this.crash(world, shape);
  }

  /** It ends at a rock: the rock pays for it. */
  private crash(world: World, shape: Corridor): void {
    this.fade();
    const reach = this.position.add(shape.direction.scale(shape.radius + 25));
    const rock = world.obstacles.sweep(this.position, reach, shape.radius, contact);
    if (!rock || rock.radius < CRASH_RADIUS) return;
    world.events.emit('blast', {
      position: contact.point.clone(),
      radius: Math.min(rock.radius, 90),
      damage: 'kinetic',
    });
    if (rock.radius <= SHATTER_RADIUS) world.damageObstacle(rock, Infinity);
  }
}

/** Shortens a corridor to the first rock that would stop a charge. */
export function endAtRock(world: World, shape: Corridor, longest: number): void {
  shape.length = longest;
  const end = shape.origin.add(shape.direction.scale(longest));
  const rock = world.obstacles.sweep(shape.origin, end, shape.radius, contact);
  if (rock && rock.radius >= CRASH_RADIUS) shape.length = Math.max(60, longest * contact.distance);
}

const contact = new Contact();
