import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { EnemyShip } from './enemies/EnemyShip';
import type { Entity } from './Entity';
import type { Projectile } from './ProjectileSystem';
import type { World, WorldHit } from './World';

const BURN_SHARE = 0.3;
/** Share of the armour that still counts against piercing rounds. */
const PIERCED_ARMOUR = 0.4;
const ARC_RANGE = 170;
const ARC_SHARE = 0.4;
const ION_STUN_PER_DAMAGE = 0.012;

/** A hit with special ammunition: the plain damage plus what the ammunition adds. */
export function applyAmmo(
  world: World,
  ammo: string,
  target: Entity,
  hit: WorldHit,
  shot: Projectile,
): void {
  const { part, point, normal } = hit.contact;
  const at = point.clone();
  const away = normal.clone();
  const direction = shot.velocity.normalizeToNew();
  const { damageKind } = shot.weapon;
  const armour = target.parts.armourOf(part);

  if (ammo === 'piercing' && armour > 0 && armour < 1) {
    target.parts.setArmour(part, armour * PIERCED_ARMOUR);
    world.damageEntity(target, part, shot.damage, damageKind, at, away, direction, shot.ownerId);
    target.parts.setArmour(part, armour);
    return;
  }

  const isIon = ammo === 'ion';
  world.damageEntity(
    target,
    part,
    // Ion eats shields and circuits, but dents no metal.
    shot.damage * (isIon ? (target.parts.isShieldUp ? 2 : 0.9) : 1),
    isIon ? 'electric' : damageKind,
    at,
    away,
    direction,
    shot.ownerId,
  );
  if (!target.isAlive) return;
  if (ammo === 'thermal') {
    world.burn(target, part, shot.damage * BURN_SHARE, shot.ownerId);
  } else if (isIon && target instanceof EnemyShip) {
    target.stunned = Math.min(
      1.2,
      target.stunned + shot.damage * ION_STUN_PER_DAMAGE * target.stunFactor,
    );
  } else if (ammo === 'arc') {
    arc(world, target, at, shot);
  }
}

/** Lightning jumps from the target to the enemy next to it. */
function arc(world: World, from: Entity, at: Vector3, shot: Projectile): void {
  let nearest: Entity | null = null;
  let best = ARC_RANGE;
  for (const entity of world.entities) {
    if (entity === from || !entity.isAlive || entity.faction !== from.faction) continue;
    const gap = Vector3.Distance(entity.position, at) - entity.boundingRadius;
    if (gap >= best) continue;
    best = gap;
    nearest = entity;
  }
  if (!nearest) return;
  const jump = nearest.position.subtract(at).normalize();
  const end = nearest.position.subtract(jump.scale(nearest.boundingRadius * 0.8));
  world.events.emit('beamFired', {
    ownerId: shot.ownerId,
    damage: 'electric',
    origin: at,
    end,
    radius: 0.6,
    seconds: 0.12,
  });
  const amount = shot.damage * ARC_SHARE;
  world.damageEntity(nearest, 'hull', amount, 'electric', end, jump.scale(-1), jump, shot.ownerId);
}
