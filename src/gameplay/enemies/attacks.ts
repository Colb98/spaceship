import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { DamageKind } from '@/contracts/surfaces';
import type { TelegraphShape } from '@/contracts/telegraph';

import type { Entity } from '../Entity';
import type { World } from '../World';

export interface HeavyAttack {
  owner: Entity;
  damage: number;
  kind: DamageKind;
  /** Warning time at normal difficulty, seconds. */
  warning: number;
}

/** Announces a beam and fires it. `track` moves the shape while it still follows its prey. */
export function announceBeam(
  world: World,
  attack: HeavyAttack,
  shape: Extract<TelegraphShape, { kind: 'beam' }>,
  options: {
    lockBefore?: number;
    seconds?: number;
    track?: (shape: Extract<TelegraphShape, { kind: 'beam' }>, dt: number) => void;
  } = {},
): void {
  const { owner, damage, kind } = attack;
  const { track } = options;
  world.telegraphs.warn(world, {
    ownerId: owner.id,
    shape,
    delay: world.director.warningTime(attack.warning),
    lockBefore: options.lockBefore ?? 0.45,
    ...(track && {
      onTrack: (_shape: TelegraphShape, dt: number) => {
        track(shape, dt);
      },
    }),
    onLand: () => {
      world.strike(shape, damage, kind, owner.faction, owner.id);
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
}

/** Announces an explosion at a place in space. */
export function announceBlast(
  world: World,
  attack: HeavyAttack,
  center: Vector3,
  radius: number,
  onLand?: () => void,
): void {
  const { owner, damage, kind } = attack;
  const shape: TelegraphShape = { kind: 'sphere', center: center.clone(), radius };
  world.telegraphs.warn(world, {
    ownerId: owner.id,
    shape,
    delay: world.director.warningTime(attack.warning),
    onLand: () => {
      world.strike(shape, damage, kind, owner.faction, owner.id);
      world.events.emit('blast', { position: shape.center.clone(), radius, damage: kind });
      onLand?.();
    },
  });
}

/** Where the prey will be in `seconds` if it keeps its course. */
export function predict(prey: Entity, seconds: number): Vector3 {
  return prey.position.add(prey.velocity.scale(seconds));
}

/** Random point in a ball. */
export function scatter(world: World, center: Vector3, radius: number): Vector3 {
  const offset = new Vector3(world.rng.gaussian(), world.rng.gaussian(), world.rng.gaussian());
  offset.normalize().scaleInPlace(radius * Math.cbrt(world.rng.next()));
  return offset.addInPlace(center);
}
