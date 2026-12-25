import type { Entity } from '../Entity';
import type { LightPath } from '../reflection';
import type { World } from '../World';
import type { HeavyAttack } from './attacks';

export interface FoldedAttack extends Omit<HeavyAttack, 'owner'> {
  /** Who sends the light. Nobody in particular, faction neutral, spares nobody from the start. */
  owner: Pick<Entity, 'id' | 'faction'>;
}

/** Light that was thrown back burns aliens this much more: they are built to send it. */
export const TURNED_FACTOR = 4;
/**
 * The bends of a path swing far when the aim moves a little, so a folded beam stands still for
 * longer before it lands than a straight one.
 */
export const FOLD_LOCK_SECONDS = 0.7;

/**
 * Announces a beam with all its bends and fires it: one red shape per leg, all landing
 * together. From the first bounce on the light spares nobody, not even who sent it. `track`
 * aims anew; the path keeps the number of legs it had when it was announced.
 */
export function announceFoldedBeam(
  world: World,
  attack: FoldedAttack,
  path: LightPath,
  options: { lockBefore?: number; seconds?: number; track?: () => void } = {},
): void {
  const { owner, damage, kind } = attack;
  const { track } = options;
  const legs = [...path.active];
  const struck = new Set<Entity>();
  const follow = (): void => {
    track?.();
    // Legs that the new path does not need shrink to nothing.
    for (let i = path.count; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg) continue;
      path.endToRef(leg.origin);
      leg.length = 0.01;
      leg.radius = 0.01;
    }
  };
  legs.forEach((shape, index) => {
    world.telegraphs.warn(world, {
      ownerId: owner.id,
      shape,
      delay: world.director.warningTime(attack.warning),
      lockBefore: options.lockBefore ?? FOLD_LOCK_SECONDS,
      ...(track && { onTrack: index === 0 ? follow : keep }),
      onLand: () => {
        const spares = index === 0 ? owner.faction : 'neutral';
        if (spares !== 'player') world.strike(shape, damage, kind, 'alien', owner.id, struck);
        if (spares !== 'alien') {
          world.strike(shape, damage * TURNED_FACTOR, kind, 'player', owner.id, struck);
        }
        world.events.emit('beamFired', {
          ownerId: owner.id,
          damage: kind,
          origin: shape.origin.clone(),
          end: shape.origin.add(shape.direction.scale(shape.length)),
          radius: shape.radius,
          seconds: options.seconds ?? 0.35,
        });
      },
    });
  });
}

/** The first leg moves the others. */
const keep = (): void => undefined;
