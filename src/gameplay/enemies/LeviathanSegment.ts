import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '../collision';
import { Entity } from '../Entity';
import type { Damage } from '../Entity';
import { clamp } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { WeakSpot } from '../weakSpots';
import type { World } from '../World';
import { capsule, sphere } from './shapes';

/** Distance between two links along the body, metres. */
export const LINK_PITCH = 40;
export const JOINT_TOUGHNESS = 230;
/**
 * Speed a link reports to others, metres per second. The body moves faster when the head rams
 * or coils; reporting that would turn a touch into a crash nobody could see coming.
 */
const MAX_REPORTED_SPEED = 200;

// The origin of a link is its joint in front, so that aim assist and missiles go for the joint.
const LINK = [capsule('hull', [0, 0, -29], [0, 0, -9], 11)];
const JOINTED = [sphere('joint', [0, 0, 0], 15.5), ...LINK];
const TAIL = [capsule('hull', [0, 0, -33], [0, 0, -9], 7)];
const NOTHING: readonly ColliderShape[] = [];

/** Called when a shot lands on the joint `joint` of the body. */
export type JointHit = (joint: string, damage: Damage, world: World) => void;

/**
 * One link of the Leviathan. The head tells it where to be, on the path that it swam itself.
 * Every second link carries a glowing joint in front, the only thing on it that can break.
 */
export class LeviathanSegment extends Entity {
  readonly parts: PartModel;
  shapes: readonly ColliderShape[];
  readonly boundingRadius = 40;
  /** Place on the body, in links behind the head. Slides forward when others are lost. */
  slot: number;
  /** Where the head wants the link at the end of this step. */
  readonly nextPosition = new Vector3();
  readonly nextRotation = new Quaternion();
  private readonly solid: readonly ColliderShape[];

  constructor(
    /** Place in the unbroken chain, from 0. */
    readonly index: number,
    /** Name of its joint among the zones of the boss, or null for a plain link. */
    readonly joint: string | null,
    isTail: boolean,
    private readonly onJointHit: JointHit,
  ) {
    // Plain links are not on the side of the aliens for the targeting: neither the lock nor the
    // aim assist may settle on armour that cannot be hurt.
    super(isTail ? 'boss_leviathan_tail' : 'boss_leviathan_body', joint ? 'alien' : 'neutral');
    this.parts = new PartModel([
      { id: 'hull', toughness: 1e6, overflow: 0, armour: 1, isVital: true },
      ...(joint ? [{ id: 'joint', toughness: JOINT_TOUGHNESS, overflow: 0 }] : []),
    ]);
    this.solid = isTail ? TAIL : joint ? JOINTED : LINK;
    this.shapes = this.solid;
    this.slot = index;
  }

  /** While the body rushes past at full speed it neither collides nor stops a shot. */
  setSolid(isSolid: boolean): void {
    this.shapes = isSolid ? this.solid : NOTHING;
  }

  override onDamaged(damage: Damage, world: World): void {
    if (this.joint && damage.part === 'joint') this.onJointHit(this.joint, damage, world);
  }

  /** The panel of the boss knows this joint by its number. */
  override refineSpot(spot: WeakSpot): boolean {
    spot.zone = this.joint ?? spot.part;
    return this.joint !== null;
  }

  step(_world: World, dt: number): void {
    this.nextPosition.subtractToRef(this.position, this.velocity).scaleInPlace(1 / dt);
    const speed = this.velocity.length();
    this.velocity.scaleInPlace(clamp(MAX_REPORTED_SPEED / Math.max(speed, 1), 0, 1));
    this.position.copyFrom(this.nextPosition);
    this.rotation.copyFrom(this.nextRotation);
  }
}
