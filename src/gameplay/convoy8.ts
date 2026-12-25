import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from './collision';
import { Entity } from './Entity';
import { clamp, dampFactor, lookRotationToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

export interface FreighterPlan {
  /** Model, for example `ally_lander`. */
  kind: string;
  /** Course to follow. It starts at the first point. */
  route: readonly Vector3[];
  /** Metres per second. */
  speed: number;
  toughness: number;
  boundingRadius: number;
  shapes: readonly ColliderShape[];
  /** Place in the formation, to the right and above the course, metres. */
  offset?: readonly [right: number, above: number];
}

/** Turn rate of something as heavy as this, radians per second. */
const TURN_RATE = 0.22;

/** Friendly transport that follows a course and cannot defend itself. */
export class Freighter extends Entity {
  readonly parts: PartModel;
  readonly shapes: readonly ColliderShape[];
  readonly boundingRadius: number;
  /** Stops where it is: a broken engine, a closed gate. */
  isHalted = false;
  /** Factor on its speed. */
  pace = 1;
  /** Index of the point of the route it is heading for. */
  leg = 1;
  private readonly route: Vector3[];
  private readonly speed: number;

  constructor(plan: FreighterPlan) {
    super(plan.kind, 'player');
    this.parts = new PartModel([{ id: 'hull', toughness: plan.toughness, isVital: true }]);
    this.shapes = plan.shapes;
    this.boundingRadius = plan.boundingRadius;
    this.speed = plan.speed;
    const [right, above] = plan.offset ?? [0, 0];
    this.route = plan.route.map((point, i) => {
      const from = plan.route[Math.max(0, i - 1)] ?? point;
      const to = plan.route[Math.min(plan.route.length - 1, i + 1)] ?? point;
      const side = Vector3.Cross(Vector3.UpReadOnly, to.subtract(from)).normalize();
      return point.add(side.scale(right)).addInPlaceFromFloats(0, above, 0);
    });
    const [start = Vector3.Zero(), next = Vector3.Forward()] = this.route;
    const ahead = next.subtract(start).normalize();
    this.teleport(start, lookRotationToRef(ahead, Vector3.UpReadOnly, new Quaternion()));
  }

  get hasArrived(): boolean {
    return this.leg >= this.route.length;
  }

  /** 0 at the start, 1 at the end of the course. */
  get progress(): number {
    let done = 0;
    let total = 0;
    for (let i = 1; i < this.route.length; i++) {
      const from = this.route[i - 1];
      const to = this.route[i];
      if (!from || !to) continue;
      const length = Vector3.Distance(from, to);
      total += length;
      if (i < this.leg) done += length;
      else if (i === this.leg)
        done += length - Math.min(length, Vector3.Distance(this.position, to));
    }
    return total > 0 ? done / total : 1;
  }

  step(_world: World, dt: number): void {
    const goal = this.route[this.leg];
    course.setAll(0);
    if (goal && !this.isHalted) {
      goal.subtractToRef(this.position, course);
      if (course.length() < 40) this.leg++;
      course.normalize();
      lookRotationToRef(course, Vector3.UpReadOnly, attitude);
      const angle = 2 * Math.acos(clamp(Math.abs(Quaternion.Dot(this.rotation, attitude)), 0, 1));
      const share = Math.min(1, (TURN_RATE * dt) / Math.max(angle, 1e-4));
      Quaternion.SlerpToRef(this.rotation, attitude, share, this.rotation);
      course.scaleInPlace(this.speed * this.pace);
    }
    Vector3.LerpToRef(this.velocity, course, dampFactor(1.8, dt), this.velocity);
    this.position.addInPlace(this.velocity.scaleToRef(dt, course));
  }
}

const course = new Vector3();
const attitude = new Quaternion();
