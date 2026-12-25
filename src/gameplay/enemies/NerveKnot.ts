import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Entity } from '../Entity';
import { damp } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { sphere } from './shapes';

/** Knot of nerves on the wall of a living tunnel. As long as it lives its valve stays cramped. */
export class NerveKnot extends Entity {
  readonly parts: PartModel;
  readonly shapes = [sphere('hull', [0, 4, 0], 8.5)];
  readonly boundingRadius = 13;
  /** 0 withdrawn under a fold of flesh, 1 bare, for the view. */
  bareness = 1;

  /** `isBare` tells when a shy knot comes out; the others are always bare. */
  constructor(
    position: Vector3,
    normal: Vector3,
    toughness = 120,
    private readonly isBare: (() => boolean) | null = null,
  ) {
    super('nerve_knot', 'alien');
    this.surface = 'flesh';
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    this.position.copyFrom(position);
    Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, normal, this.rotation);
  }

  step(_world: World, dt: number): void {
    const isBare = this.isBare?.() ?? true;
    this.bareness = damp(this.bareness, isBare ? 1 : 0, 0.3, dt);
    this.parts.setArmour('hull', isBare ? 0 : 0.95);
  }
}
