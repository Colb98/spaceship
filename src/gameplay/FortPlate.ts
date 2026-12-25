import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Entity } from './Entity';
import { box } from './enemies/shapes';
import { lookRotationToRef, rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';

/** Half size of a plate: 260 m by 260 m, 28 m thick. */
export const PLATE_HALF = new Vector3(130, 14, 130);

/**
 * Slab of the fortress ring that guns stand on. It belongs to nobody as far as shots go: it
 * stops those of both sides, which is what makes its underside a place to hide.
 */
export class FortPlate extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1e7, isVital: true, armour: 1 }]);
  readonly shapes = [
    box('hull', [0, 0, 0], [130, 14, 130]),
    // Keel with the machinery underneath
    box('hull', [0, -24, 0], [46, 10, 88]),
  ];
  readonly boundingRadius = 190;

  constructor(position: Vector3, up: Vector3, front: Vector3 = Vector3.Forward()) {
    super('alien_plate', 'neutral');
    const right = Vector3.Cross(up, front);
    if (right.lengthSquared() < 1e-6) right.copyFrom(Vector3.Cross(up, Vector3.RightReadOnly));
    const forward = Vector3.Cross(right.normalize(), up).normalize();
    this.teleport(position, lookRotationToRef(forward, up, new Quaternion()));
  }

  /** Place on the upper side, from local x and z in metres. */
  top(x: number, z: number): Vector3 {
    return this.place(x, PLATE_HALF.y, z);
  }

  /** Any place in the frame of the plate. */
  place(x: number, y: number, z: number): Vector3 {
    return rotateToRef(new Vector3(x, y, z), this.rotation, new Vector3()).addInPlace(
      this.position,
    );
  }

  get up(): Vector3 {
    return rotateToRef(Vector3.UpReadOnly, this.rotation, new Vector3());
  }

  get front(): Vector3 {
    return rotateToRef(Vector3.LeftHandedForwardReadOnly, this.rotation, new Vector3());
  }

  step(): void {
    // Plates hold their place.
  }
}
