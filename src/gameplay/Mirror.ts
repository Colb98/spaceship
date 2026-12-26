import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from './collision';
import { Entity } from './Entity';
import type { Damage } from './Entity';
import { damp, forwardToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { MirrorBody } from './reflection';
import type { World } from './World';

/** Mirrors never break: what hits them glances off. */
const solid = (): PartModel =>
  new PartModel([{ id: 'hull', toughness: 1e6, isVital: true, armour: 1 }]);

/** Round crystal that sends light back exactly the way it came, whatever its angle. */
export class EchoCrystal extends Entity implements MirrorBody {
  readonly parts = solid();
  readonly shapes: readonly ColliderShape[];
  readonly boundingRadius: number;
  readonly reflects = 'echo';
  readonly face = new Vector3(0, 0, 1);

  constructor(readonly lightRadius = 48) {
    super('prism_echo', 'neutral');
    this.surface = 'crystal';
    this.boundingRadius = lightRadius;
    this.shapes = [
      { kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: lightRadius * 0.9 },
    ];
  }

  step(_world: World, _dt: number): void {
    // Floats in place.
  }
}

/** Angle between two rest positions of a turning mirror. The light turns twice as far. */
export const NOTCH_ANGLE = 0.1;
/** Damage times lever that moves a mirror on by one notch: four or five shots on the rim. */
const PUSH_PER_NOTCH = 13;
/** A volley of pellets or one shot of the lance must not carry the plate over several notches. */
const LATCH_SECONDS = 0.3;
const PLATE_RADIUS = 34;
/** Seen flatter than this, as a sine, the plate shows no side that could be hit. */
const EDGE_ON = 0.35;

/**
 * Mirror plate on a pivot. Shots on its rim push that side away, and it clicks from one rest
 * position to the next, so aiming the light never depends on a lucky last shot.
 */
export class TurningMirror extends Entity implements MirrorBody {
  readonly parts = solid();
  readonly shapes: readonly ColliderShape[] = [
    { kind: 'box', part: 'hull', center: Vector3.Zero(), half: new Vector3(31, 31, 3.5) },
  ];
  readonly boundingRadius = 46;
  readonly reflects = 'flat';
  readonly lightRadius = PLATE_RADIUS;
  readonly face = new Vector3(0, 0, 1);
  /** Where its light should go next, for markers and for whoever turns it. */
  lightGoal: Vector3 | null = null;

  private push = 0;
  /** Seconds left in which the plate sits tight in its new notch. */
  private latched = 0;
  private angle: number;

  constructor(
    position: Vector3,
    /** Attitude at notch 0. */
    private readonly base: Quaternion,
    /** Rest position, counted from the attitude `base`. */
    public notch: number,
    private readonly axis = new Vector3(0, 1, 0),
  ) {
    super('prism_mirror', 'neutral');
    this.surface = 'crystal';
    this.angle = notch * NOTCH_ANGLE;
    this.position.copyFrom(position);
    this.turn();
    this.rememberState();
  }

  /** Attitude of a plate that sends light from one place over `position` to another. */
  static between(position: Vector3, source: Vector3, goal: Vector3): Quaternion {
    const face = source.subtract(position).normalize();
    face.addInPlace(goal.subtract(position).normalize()).normalize();
    return Quaternion.FromLookDirectionLH(face, Vector3.UpReadOnly);
  }

  /** True while it is still moving to its rest position. */
  get isTurning(): boolean {
    return this.angle !== this.notch * NOTCH_ANGLE;
  }

  /** Direction of the light that leaves the mirror at a notch, for light from `source`. */
  outgoing(source: Vector3, notch: number): Vector3 {
    const turn = Quaternion.RotationAxis(this.axis, notch * NOTCH_ANGLE);
    const face = forwardToRef(turn.multiply(this.base), new Vector3());
    const way = this.position.subtract(source).normalize();
    return way.subtractInPlace(face.scale(2 * Vector3.Dot(way, face)));
  }

  /** Whether somebody at `from` sees the plate from its edge, where no shot can push it. */
  isEdgeOn(from: Vector3): boolean {
    from.subtractToRef(this.position, toViewer).normalize();
    return Math.abs(Vector3.Dot(toViewer, this.face)) < EDGE_ON;
  }

  /** Side of the plate to shoot at, seen from `from`, to turn it by `sign` notches. */
  rimToRef(from: Vector3, sign: number, out: Vector3): Vector3 {
    const inwards = this.position.subtract(from).normalize();
    // The push of a shot is the cross product of lever and direction along the axis.
    Vector3.CrossToRef(inwards, this.axis, out);
    const lateral = Vector3.Cross(this.axis, this.face);
    const side = Math.sign(Vector3.Dot(lateral, out)) * sign;
    return out.copyFrom(lateral.scaleInPlace(side * PLATE_RADIUS * 0.62)).addInPlace(this.position);
  }

  override onDamaged(damage: Damage, world: World): void {
    // Only the player turns mirrors: stray enemy fire must not undo the work.
    if (world.entity(damage.sourceId)?.faction !== 'player' || this.latched > 0) return;
    const lever = damage.position.subtract(this.position).scaleInPlace(1 / PLATE_RADIUS);
    this.push +=
      Vector3.Dot(Vector3.Cross(lever, damage.direction), this.axis) * Math.min(damage.amount, 24);
    if (Math.abs(this.push) < PUSH_PER_NOTCH) return;
    this.notch += Math.sign(this.push);
    this.push = 0;
    this.latched = LATCH_SECONDS;
  }

  step(_world: World, dt: number): void {
    this.latched = Math.max(0, this.latched - dt);
    const rest = this.notch * NOTCH_ANGLE;
    if (this.angle === rest) return;
    this.angle = damp(this.angle, rest, 0.12, dt);
    if (Math.abs(this.angle - rest) < 0.004) this.angle = rest;
    this.turn();
  }

  private turn(): void {
    Quaternion.RotationAxisToRef(this.axis, this.angle, turning);
    turning.multiplyToRef(this.base, this.rotation);
    forwardToRef(this.rotation, this.face);
  }
}

const turning = new Quaternion();
const toViewer = new Vector3();
