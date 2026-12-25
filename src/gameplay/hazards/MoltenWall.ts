import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { TelegraphShape } from '@/contracts/telegraph';

import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import type { World } from '../World';

type Corridor = Extract<TelegraphShape, { kind: 'corridor' }>;

/** Thickness that still burns, metres. */
const THICKNESS = 16;
const SPEED = 175;

/**
 * A round wall of molten metal that drives down the corridor it was announced in. The red
 * corridor shrinks with it: what the wall has passed is safe again.
 */
export class MoltenWall implements Hazard {
  readonly kind = 'moltenWall';
  isActive = true;
  /** Centre of the wall. */
  readonly position: Vector3;
  readonly direction: Vector3;
  readonly radius: number;
  /** Metres per second along `direction`, for the view. */
  readonly speed = SPEED;
  private left: number;
  private hasHit = false;

  constructor(
    world: World,
    private readonly owner: Entity,
    shape: Corridor,
    private readonly damage: number,
  ) {
    this.position = shape.origin.clone();
    this.direction = shape.direction.clone();
    this.radius = shape.radius;
    this.left = shape.length;
    world.telegraphs.warn(world, {
      ownerId: owner.id,
      shape,
      delay: shape.length / SPEED,
      lockBefore: 0,
      onTrack: () => {
        shape.origin.copyFrom(this.position);
        shape.length = this.left;
      },
      onLand: () => undefined,
    });
  }

  step(world: World, dt: number): void {
    const stride = SPEED * dt;
    this.position.addInPlace(this.direction.scaleToRef(stride, offset));
    this.left -= stride;
    if (this.left <= 0 || !this.owner.isAlive) this.isActive = false;
    const { player } = world;
    if (this.hasHit || !player?.isAlive || player.isUntouchable) return;
    player.position.subtractToRef(this.position, offset);
    const along = Vector3.Dot(offset, this.direction);
    if (Math.abs(along) > THICKNESS) return;
    const across = Math.sqrt(Math.max(0, offset.lengthSquared() - along * along));
    if (across > this.radius) return;
    this.hasHit = true;
    const touch = { kind: 'sphere', center: player.position, radius: 4 } as const;
    world.strike(touch, this.damage, 'plasma', this.owner.faction, this.owner.id);
  }
}

const offset = new Vector3();
