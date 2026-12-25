import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Entity } from '@/gameplay/Entity';
import type { Hazard } from '@/gameplay/Hazard';
import type { SlowTime, World } from '@/gameplay/World';

/** Pace of everything around the ship while the reflexes of an Ace work. */
const REFLEX_PACE = 0.35;

/**
 * Time in a run: gravity wells slow it down as always, a swift boss lives faster than the rest,
 * and the reflexes of an Ace stretch the last seconds of a wounded ship.
 */
export class RunClock implements Hazard, SlowTime {
  readonly kind = 'runClock';
  isActive = true;
  /** Seconds left of the reflexes. */
  reflexes = 0;
  /** Entities with a pace of their own. */
  readonly haste = new Map<Entity, number>();
  private readonly inner: SlowTime | null;

  constructor(private readonly world: World) {
    this.inner = world.slowTime;
    world.slowTime = this;
    world.hazards.push(this);
  }

  step(_world: World, dt: number): void {
    this.reflexes = Math.max(0, this.reflexes - dt);
  }

  paceAt(place: Vector3): number {
    return (this.inner?.paceAt(place) ?? 1) * this.global;
  }

  paceOf(entity: Entity): number {
    if (entity === this.world.player) return 1;
    return (this.inner?.paceOf(entity) ?? 1) * this.global * (this.haste.get(entity) ?? 1);
  }

  /** Time comes back to its normal pace gently, not with a jolt. */
  private get global(): number {
    const share = Math.min(1, this.reflexes / 1.2);
    return 1 - (1 - REFLEX_PACE) * share;
  }
}
