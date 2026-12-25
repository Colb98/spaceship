import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';
import type { Telegraph } from '@/contracts/telegraph';

import type { BeamShape } from './PortalSystem';
import { TelegraphSystem } from './TelegraphSystem';
import type { WarningOptions } from './TelegraphSystem';
import type { World } from './World';

/**
 * Warnings for a space with portals in it: a beam that enters one goes on from the other, and
 * the red line shows every piece of the way. Each piece is a telegraph of its own, so whatever
 * draws, plays or dodges warnings needs to know nothing about portals. Attacks stay unaware of
 * them as well: their `onLand` runs once per piece.
 */
export class FoldedTelegraphs extends TelegraphSystem {
  override warn(world: World, options: WarningOptions): Telegraph {
    const { shape: whole, onTrack, onLand } = options;
    if (whole.kind !== 'beam' || world.portals.active.length === 0) {
      return super.warn(world, options);
    }
    const landsAt = world.time + options.delay;
    const [first = { ...whole }, ...rest] = world.portals.fold(world, whole);
    const legs: BeamShape[] = [first];
    const follow = (leg: BeamShape): void => {
      const delay = landsAt - world.time;
      // Too late to warn anybody: the beam ends at the portal instead of striking unannounced.
      if (delay < MIN_TELEGRAPH_SECONDS - 1e-6) return;
      legs.push(leg);
      const { ownerId, lockBefore } = options;
      super.warn(world, {
        ownerId,
        shape: leg,
        delay: Math.max(delay, MIN_TELEGRAPH_SECONDS),
        ...(lockBefore !== undefined && { lockBefore }),
        // Moves along with the first piece.
        ...(onTrack && { onTrack: () => undefined }),
        onLand: () => undefined,
      });
    };
    const telegraph = super.warn(world, {
      ...options,
      shape: first,
      ...(onTrack && {
        onTrack: (_leg, dt) => {
          onTrack(whole, dt);
          const now = world.portals.fold(world, whole);
          now.forEach((leg, index) => {
            const shown = legs[index];
            if (shown) copyBeam(leg, shown);
            else follow(leg);
          });
          // A piece that is no longer part of the way vanishes.
          for (const leg of legs.slice(now.length)) {
            leg.length = 0;
            leg.radius = 0;
          }
        },
      }),
      onLand: () => {
        for (const leg of legs) {
          if (leg.length <= 0) continue;
          copyBeam(leg, whole);
          onLand(whole);
        }
      },
    });
    for (const leg of rest) follow(leg);
    return telegraph;
  }
}

function copyBeam(from: Readonly<BeamShape>, to: BeamShape): void {
  to.origin.copyFrom(from.origin);
  to.direction.copyFrom(from.direction);
  to.length = from.length;
  to.radius = from.radius;
}
