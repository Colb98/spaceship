import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Entity } from './Entity';
import type { Damage } from './Entity';
import { lookRotationToRef, rotateToRef } from './mathUtils';
import { box, capsule, sphere } from './enemies/shapes';
import { PartModel } from './PartModel';
import type { World } from './World';

const LENS = new Vector3(0, 0, 78);

/** The lens gathers strong light, also when it comes from outside. */
const GLARE_FACTOR = 2;

/** Old human light station in Prism Expanse: a lamp behind a great lens on a long mast. */
export class Lighthouse extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 3900, isVital: true }]);
  readonly shapes = [
    sphere('hull', [0, 0, 18], 34),
    capsule('hull', [0, -62, -8], [0, 52, -8], 14),
    box('hull', [0, 0, -40], [46, 6, 14]),
  ];
  readonly boundingRadius = 82;
  /** Where the light leaves the lens, in world space. */
  readonly lens = new Vector3();

  constructor(position: Vector3, direction: Vector3) {
    super('station_lighthouse', 'player');
    this.position.copyFrom(position);
    lookRotationToRef(direction, Vector3.UpReadOnly, this.rotation);
    rotateToRef(LENS, this.rotation, this.lens).addInPlace(position);
    this.rememberState();
  }

  override onDamaged({ amount, kind, ...hit }: Damage, world: World): void {
    if (kind !== 'laser') return;
    const { part, position, normal, direction, sourceId } = hit;
    const glare = amount * GLARE_FACTOR;
    world.damageEntity(this, part, glare, 'plasma', position, normal, direction, sourceId);
  }

  step(_world: World, _dt: number): void {
    // Holds its place.
  }
}
