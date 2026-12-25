import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '../collision';
import { ScriptRunner } from '../Script';
import type { Script } from '../Script';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';

export interface Lane {
  from: Vector3;
  to: Vector3;
}

/**
 * Base of the ten bosses. A boss fights in phases; each phase is a script that strings its
 * attacks together, and ends as soon as `nextPhase` says so.
 */
export abstract class Boss extends EnemyShip {
  abstract readonly phases: number;
  /** From 1. */
  phase = 0;
  override readonly stunFactor: number = 0.25;
  protected readonly script = new ScriptRunner();
  /** Way to a weak spot that is hidden inside, in world space: fly to `from`, then along to `to`. */
  lane: Lane | null = null;
  private isDormant = false;

  /** Stands still and cannot be hurt until the fight starts. */
  sleep(): void {
    this.isDormant = true;
    this.isUntouchable = true;
  }

  wake(): void {
    this.isDormant = false;
    this.isUntouchable = false;
  }

  /** The way in as it is shown to the pilot. Usually that of the bot, see `lane`. */
  get wayIn(): Lane | null {
    return this.lane;
  }

  /** Attacks of a phase, in an endless loop. */
  protected abstract attacks(world: World, phase: number): Script;
  /** The phase the boss should be in, judged by its damage. */
  protected abstract phaseByDamage(): number;
  /** Changes armour, shape and behaviour when a phase begins. */
  protected abstract onPhase(world: World, phase: number): void;
  protected abstract move(world: World, dt: number): void;

  protected think(world: World, dt: number): void {
    if (this.isDormant) return;
    const phase = Math.max(this.phase, this.phaseByDamage(), 1);
    if (phase !== this.phase) {
      this.phase = phase;
      world.telegraphs.cancelOwner(world, this.id);
      this.onPhase(world, phase);
      world.events.emit('phaseChanged', { entityId: this.id, phase });
      this.script.start(this.attacks(world, phase));
    }
    this.script.step(dt);
    this.move(world, dt);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    this.script.stop();
  }
}

/** Collision volumes without those of parts that are gone or open. */
export function withoutParts(
  shapes: readonly ColliderShape[],
  gone: ReadonlySet<string>,
): readonly ColliderShape[] {
  return shapes.filter(({ part }) => !gone.has(part));
}
