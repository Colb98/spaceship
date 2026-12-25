import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';
import type { Telegraph, TelegraphShape } from '@/contracts/telegraph';

import type { World } from './World';

export interface WarningOptions {
  ownerId: number;
  shape: TelegraphShape;
  /** Seconds between the red warning and the hit. */
  delay: number;
  /** Seconds before the hit at which the attack stops following its target. */
  lockBefore?: number;
  /** Moves the shape while it still tracks. */
  onTrack?: (shape: TelegraphShape, dt: number) => void;
  onLand: (shape: TelegraphShape) => void;
}

interface Pending {
  telegraph: Telegraph;
  options: WarningOptions;
}

/** Schedules heavy attacks behind their red warning. Nothing heavy may bypass this class. */
export class TelegraphSystem {
  private pending: Pending[] = [];
  private nextId = 1;

  get active(): readonly Telegraph[] {
    return this.pending.map((entry) => entry.telegraph);
  }

  warn(world: World, options: WarningOptions): Telegraph {
    if (options.delay < MIN_TELEGRAPH_SECONDS) {
      throw new Error(`Telegraph of ${String(options.delay)} s is too short to react to`);
    }
    const telegraph: Telegraph = {
      id: this.nextId++,
      ownerId: options.ownerId,
      shape: options.shape,
      startsAt: world.time,
      landsAt: world.time + options.delay,
      isLocked: !options.onTrack,
    };
    this.pending.push({ telegraph, options });
    world.events.emit('telegraphStarted', { telegraph });
    return telegraph;
  }

  /** Calls off the attacks of an entity that was destroyed or stunned. */
  cancelOwner(world: World, ownerId: number): void {
    this.pending = this.pending.filter(({ telegraph }) => {
      if (telegraph.ownerId !== ownerId) return true;
      world.events.emit('telegraphEnded', { telegraph, wasCancelled: true });
      return false;
    });
  }

  step(world: World, dt: number): void {
    if (this.pending.length === 0) return;
    const landed: Pending[] = [];
    this.pending = this.pending.filter((entry) => {
      const { telegraph, options } = entry;
      if (world.time >= telegraph.landsAt) {
        landed.push(entry);
        return false;
      }
      if (world.time >= telegraph.landsAt - (options.lockBefore ?? 0.35)) {
        telegraph.isLocked = true;
      }
      if (!telegraph.isLocked) options.onTrack?.(telegraph.shape, dt);
      return true;
    });
    for (const { telegraph, options } of landed) {
      world.events.emit('telegraphEnded', { telegraph, wasCancelled: false });
      options.onLand(telegraph.shape);
    }
  }
}
