import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { DamageKind, SurfaceKind } from '@/contracts/surfaces';
import type { TelegraphShape } from '@/contracts/telegraph';

import type { ColliderShape } from '../collision';
import { Entity } from '../Entity';
import { turnLocal } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { sphere } from './shapes';

const PASSING_GAP = 32;
const NOTHING: readonly ColliderShape[] = [];

export interface Throw {
  from: Vector3;
  /** Marked place where the block bursts. */
  to: Vector3;
  /** Seconds of flight, which is also the warning. */
  seconds: number;
  damage: number;
  damageKind: DamageKind;
  /** Radius of the burst, metres. */
  blastRadius: number;
}

/**
 * Something heavy that a boss hurls at a marked place. The red ball belongs to the block: shot
 * to pieces on its way it does no harm.
 */
export class ThrownBlock extends Entity {
  readonly parts: PartModel;
  shapes: readonly ColliderShape[];
  private readonly solid: readonly ColliderShape[];
  private readonly spin: number;

  constructor(
    kind: string,
    surface: SurfaceKind,
    readonly boundingRadius: number,
    toughness: number,
  ) {
    super(kind, 'alien');
    this.surface = surface;
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    this.solid = [sphere('hull', [0, 0, 0], boundingRadius)];
    this.shapes = this.solid;
    this.spin = 1.2 + (toughness % 7) * 0.2;
  }

  /** Puts the block into the world and sends it on its way. */
  launch(world: World, { from, to, seconds, damage, damageKind, blastRadius }: Throw): this {
    this.teleport(from);
    world.spawn(this);
    const shape: TelegraphShape = { kind: 'sphere', center: to.clone(), radius: blastRadius };
    const delay = world.director.warningTime(seconds);
    to.subtractToRef(from, this.velocity).scaleInPlace(1 / delay);
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      onLand: () => {
        world.strike(shape, damage, damageKind, this.faction, this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: blastRadius,
          damage: damageKind,
        });
        // It burst as intended: gone without the explosion of something shot down.
        this.isAlive = false;
      },
    });
    return this;
  }

  step(world: World, dt: number): void {
    this.shapes = isPassing(world, this) ? NOTHING : this.solid;
    this.position.addInPlace(this.velocity.scaleToRef(dt, stride));
    turnLocal(this.rotation, 'x', this.spin * dt);
    turnLocal(this.rotation, 'z', this.spin * 0.6 * dt);
  }
}

/**
 * Whether something thrown is about to touch the player. Only its marked ball may hurt, so it
 * takes no part in collisions at that moment: a crash at its speed would come without warning.
 */
export function isPassing(world: World, thrown: Entity): boolean {
  const { player } = world;
  if (!player) return false;
  const gap = Vector3.Distance(player.position, thrown.position) - thrown.boundingRadius;
  return gap < PASSING_GAP;
}

const stride = new Vector3();
