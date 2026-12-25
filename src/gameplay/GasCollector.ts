import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Entity } from './Entity';
import { box, capsule, sphere } from './enemies/shapes';
import { PartModel } from './PartModel';
import type { World } from './World';

/** Skimmer that draws gas out of the giant: a tank on a mast, wide scoops below. */
export class GasCollector extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 2300, isVital: true }]);
  readonly shapes = [
    capsule('hull', [0, -40, 0], [0, 66, 0], 11),
    sphere('hull', [0, 18, 0], 26),
    box('hull', [0, -46, 0], [62, 5, 22]),
  ];
  readonly boundingRadius = 82;

  constructor(position: Vector3, yaw: number) {
    super('gas_collector', 'player');
    this.position.copyFrom(position);
    Quaternion.RotationAxisToRef(Vector3.UpReadOnly, yaw, this.rotation);
    this.rememberState();
  }

  step(_world: World, _dt: number): void {
    // Hangs at the end of its tether.
  }
}
