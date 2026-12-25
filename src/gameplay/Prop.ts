import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Faction } from '@/contracts/surfaces';

import type { ColliderShape } from './collision';
import { Entity } from './Entity';
import { PartModel } from './PartModel';
import type { World } from './World';

/** Something that only floats there: buoys, containers, wreck pieces of a mission. */
export class Prop extends Entity {
  readonly parts: PartModel;
  readonly shapes: readonly ColliderShape[];

  constructor(
    kind: string,
    readonly boundingRadius: number,
    options: { faction?: Faction; toughness?: number; damage?: number } = {},
  ) {
    super(kind, options.faction ?? 'neutral');
    const toughness = options.toughness ?? 400;
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    if (options.damage) this.parts.damage('hull', toughness * options.damage);
    this.shapes = [
      { kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: boundingRadius * 0.7 },
    ];
  }

  step(_world: World, _dt: number): void {
    // Props hold their place.
  }
}
