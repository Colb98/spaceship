import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { closestOnSegmentToRef } from './collision';
import type { ColliderShape } from './collision';
import { capsule } from './enemies/shapes';
import { Entity } from './Entity';
import { lookRotationToRef, rightToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

const RING_RADIUS = 60;
const SEGMENTS = 10;

const FRAME: readonly ColliderShape[] = Array.from({ length: SEGMENTS }, (_, i) => {
  const point = (k: number): [number, number, number] => {
    const angle = (k / SEGMENTS) * Math.PI * 2;
    return [Math.cos(angle) * RING_RADIUS, Math.sin(angle) * RING_RADIUS, 0];
  };
  return capsule('hull', point(i), point(i + 1), 3);
});

/** Ring of a flight course. It is made of metal, so lightning finds it. */
export class StormGate extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1e6, isVital: true, armour: 1 }]);
  readonly shapes = FRAME;
  readonly boundingRadius = 64;
  /** Direction of the course through it. */
  readonly axis: Vector3;
  /** The ship went through. */
  isPassed = false;
  /** Metres by which the wind swings it from side to side. */
  sway = 0;
  private readonly rest = new Vector3();
  private clock = 0;

  constructor(position: Vector3, direction: Vector3) {
    super('prop_storm_gate', 'neutral');
    this.axis = direction.normalizeToNew();
    this.rest.copyFrom(position);
    this.position.copyFrom(position);
    lookRotationToRef(this.axis, Vector3.UpReadOnly, this.rotation);
    this.rememberState();
  }

  step(world: World, dt: number): void {
    this.clock += dt;
    if (this.sway > 0) {
      const swing = Math.sin(this.clock * 0.7 + this.id) * this.sway;
      rightToRef(this.rotation, side).scaleInPlace(swing).addInPlace(this.rest);
      side.subtractToRef(this.position, this.velocity).scaleInPlace(1 / dt);
      this.position.copyFrom(side);
    }
    const { player } = world;
    if (!player || this.isPassed) return;
    closestOnSegmentToRef(this.position, player.previousPosition, player.position, nearest);
    this.isPassed = Vector3.Distance(nearest, this.position) < RING_RADIUS;
  }
}

const side = new Vector3();
const nearest = new Vector3();
