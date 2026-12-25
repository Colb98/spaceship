import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';
import type { PlayerShip } from '@/gameplay/PlayerShip';
import type { World } from '@/gameplay/World';

/** 90 toughness of a wing times the 26% that make it scratched. */
const HEAVY = 18.2;
/** A charging body needs this long at most to run down the corridor that announced it. */
const CHARGE_SECONDS = 3;
/** Reach of the ship itself around its middle. */
const SHIP_RADIUS = 14;

interface Lane {
  origin: Vector3;
  direction: Vector3;
  length: number;
  radius: number;
  landedAt: number;
}

/**
 * Watches a fight and collects heavy hits on the player that nothing red announced, by kind of
 * damage and time. A blow has to fall at the moment its warning ends. Only a body that charges
 * may strike a little later, and then only inside the corridor that was drawn for it.
 */
export function watchSurprises(world: World, player: PlayerShip): readonly string[] {
  const surprises: string[] = [];
  let lanes: Lane[] = [];
  let landedAt = -1;
  const note = (what: string): void => {
    surprises.push(`${what} at ${world.time.toFixed(1)}`);
  };
  world.events.on('telegraphStarted', ({ telegraph }) => {
    if (telegraph.landsAt - telegraph.startsAt < MIN_TELEGRAPH_SECONDS) note('short warning');
  });
  world.events.on('telegraphEnded', ({ telegraph, wasCancelled }) => {
    if (wasCancelled) return;
    landedAt = world.time;
    const { shape } = telegraph;
    if (shape.kind !== 'corridor') return;
    const { origin, direction, length, radius } = shape;
    lanes = lanes.filter((lane) => world.time - lane.landedAt < CHARGE_SECONDS);
    lanes.push({
      origin: origin.clone(),
      direction: direction.clone(),
      length,
      radius,
      landedAt: world.time,
    });
  });
  world.events.on('hit', ({ targetId, damage, severity }) => {
    if (targetId !== player.id || damage === 'collision') return;
    // The severity is that of the attack itself, before the difficulty changes it.
    if (severity * 90 < HEAVY || landedAt === world.time) return;
    if (lanes.some((lane) => isStruckIn(lane, player.position, world.time))) return;
    note(damage);
  });
  return surprises;
}

function isStruckIn(lane: Lane, place: Vector3, now: number): boolean {
  if (now - lane.landedAt > CHARGE_SECONDS) return false;
  place.subtractToRef(lane.origin, offset);
  const along = Vector3.Dot(offset, lane.direction);
  const across = Math.sqrt(Math.max(0, offset.lengthSquared() - along * along));
  return (
    along > -SHIP_RADIUS && along < lane.length + SHIP_RADIUS && across < lane.radius + SHIP_RADIUS
  );
}

const offset = new Vector3();
