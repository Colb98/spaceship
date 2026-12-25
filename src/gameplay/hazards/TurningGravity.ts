import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { EnemyShip } from '../enemies/EnemyShip';
import { Emplacement } from '../enemies/Emplacement';
import type { Hazard } from '../Hazard';
import { clamp, smoothstep } from '../mathUtils';
import type { World } from '../World';

export interface TurnOptions {
  /** Seconds between the announcement and the turn. */
  warning?: number;
  /** Seconds the turn takes. */
  seconds?: number;
  /** Point that everything falls to from then on, instead of a direction. */
  well?: Vector3 | null;
}

interface GravityTurn {
  direction: Vector3;
  strength: number;
  startsAt: number;
  seconds: number;
  well: Vector3 | null;
}

/** Ships larger than this have engines that hold them in place. */
const LARGEST_DRAGGED = 30;
/** The pull fades out over this share of the radius. */
const SOFT_EDGE = 0.25;

/**
 * Two suns pull at the same piece of space, and now and then one of them wins: everything
 * falls in one direction, until that direction turns. Every turn is announced.
 */
export class TurningGravity implements Hazard {
  readonly kind = 'gravity';
  isActive = true;
  /** Metres per second squared at the centre. For the views: dust and debris drift this way. */
  readonly pull = new Vector3();
  /** The turn that is announced or under way. */
  turn: GravityTurn | null = null;
  /** Where everything falls to, or null while it falls in one direction. */
  well: Vector3 | null = null;

  private readonly before = new Vector3();

  constructor(
    readonly center: Vector3,
    readonly radius: number,
  ) {}

  /** True while the direction is changing. */
  isTurning(time: number): boolean {
    return this.turn !== null && time >= this.turn.startsAt;
  }

  /** Announces that down will soon be somewhere else: a direction, or a point with `well`. */
  turnTo(
    world: World,
    direction: Vector3,
    strength: number,
    { warning = 4, seconds = 4, well = null }: TurnOptions = {},
  ): void {
    this.turn = {
      direction: direction.normalizeToNew(),
      strength,
      startsAt: world.time + warning,
      seconds,
      well,
    };
    this.before.copyFrom(this.pull);
    world.events.emit('gravityTurning', {
      direction: this.turn.direction.clone(),
      strength,
      startsAt: this.turn.startsAt,
      seconds,
      well: well?.clone() ?? null,
    });
  }

  step(world: World, dt: number): void {
    const { turn } = this;
    if (turn && world.time >= turn.startsAt) {
      const share = smoothstep(0, turn.seconds, world.time - turn.startsAt);
      // The old pull dies away before the new one grows: for a moment nothing falls at all.
      if (share < 0.5) this.before.scaleToRef(1 - share * 2, this.pull);
      else {
        turn.direction.scaleToRef(turn.strength * (share * 2 - 1), this.pull);
        this.well = turn.well;
      }
      if (share >= 1) this.turn = null;
    }
    if (this.pull.lengthSquared() < 1) return;
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.boundingRadius > LARGEST_DRAGGED) continue;
      const isDragged =
        entity === world.player
          ? !world.player.docking
          : entity instanceof EnemyShip && !(entity instanceof Emplacement);
      if (!isDragged) continue;
      this.pullAtToRef(entity.position, local);
      entity.velocity.addInPlace(local.scaleInPlace(dt));
    }
  }

  /** Acceleration at a place. */
  pullAtToRef(position: Vector3, out: Vector3): Vector3 {
    const distance = Vector3.Distance(position, this.center);
    const weight = 1 - clamp((distance / this.radius - 1 + SOFT_EDGE) / SOFT_EDGE, 0, 1);
    if (!this.well) return this.pull.scaleToRef(weight, out);
    this.well.subtractToRef(position, out);
    const gap = Math.max(out.length(), 1);
    return out.scaleInPlace((weight * this.pull.length()) / gap);
  }
}

const local = new Vector3();
