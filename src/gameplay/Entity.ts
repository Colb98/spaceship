import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { DamageKind, Faction, SurfaceKind } from '@/contracts/surfaces';

import type { ColliderShape } from './collision';
import type { PartModel } from './PartModel';
import type { WeakSpot } from './weakSpots';
import type { World } from './World';

export interface Damage {
  amount: number;
  kind: DamageKind;
  /** Part that was hit, from the collider shape. */
  part: string;
  position: Vector3;
  normal: Vector3;
  /** Travel direction of the projectile or blast, unit length. */
  direction: Vector3;
  sourceId: number;
}

/** Anything that moves and can be hit: the player, enemies, bosses, allies, stations. */
export abstract class Entity {
  id = 0;
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly rotation = new Quaternion();
  /** State at the previous step. Views blend from here to the current state. */
  readonly previousPosition = new Vector3();
  readonly previousRotation = new Quaternion();
  isAlive = true;
  /** Projectiles pass through: dodging, phasing, scripted entrances. */
  isUntouchable = false;
  surface: SurfaceKind = 'metal';
  /** Marked part by part although it is small. Large enemies always are, see `weakSpots.ts`. */
  readonly isSectioned: boolean = false;

  abstract readonly parts: PartModel;
  abstract readonly shapes: readonly ColliderShape[];
  /** Radius of the sphere around `position` that contains every shape. */
  abstract readonly boundingRadius: number;

  constructor(
    /** Name of the model file, for example `alien_drone`; `player` for the player. */
    readonly kind: string,
    readonly faction: Faction,
  ) {}

  abstract step(world: World, dt: number): void;

  /** Called after damage was applied and the events were sent. */
  onDamaged(_damage: Damage, _world: World): void {
    // Most entities only need the part model.
  }

  /**
   * Corrects a weak spot that volumes and armour alone would describe wrongly. Returns false for
   * one that is none.
   */
  refineSpot(_spot: WeakSpot): boolean {
    return true;
  }

  /** Called once when a vital part breaks. */
  onDestroyed(_world: World): void {
    // Effects follow from the explosion event.
  }

  rememberState(): void {
    this.previousPosition.copyFrom(this.position);
    this.previousRotation.copyFrom(this.rotation);
  }

  /** Moves without a visible streak between the two places. */
  teleport(position: Vector3, rotation?: Quaternion): void {
    this.position.copyFrom(position);
    if (rotation) this.rotation.copyFrom(rotation);
    this.rememberState();
  }
}
