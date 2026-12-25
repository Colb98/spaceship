import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Ace } from '../enemies/Ace';
import type { Entity } from '../Entity';
import { GravityField } from '../hazards/GravityField';
import type { Well } from '../hazards/GravityField';
import { clamp } from '../mathUtils';
import type { PlayerShip } from '../PlayerShip';
import type { World } from '../World';

/** Slower than this an Ace cannot roll out of the way: time to turn round and shoot. */
const EASY_PACE = 0.7;
/** Seconds after which leading somebody on becomes pointless, and the rest before a new try. */
const PATIENCE = 12;
const REST = 7;
/** Wells further away than this are not worth the way. */
const RANGE = 1500;

function fieldOf(world: World): GravityField | null {
  const field = world.hazards.find((hazard) => hazard instanceof GravityField);
  return field instanceof GravityField ? field : null;
}

/** What the bot knows about gravity wells: how to use one, and that a core is no place to be. */
export class WellSense {
  private spent = 0;

  /**
   * Leads an Ace round the nearest well until it is caught in slow time. Writes the way to fly
   * and returns true while there is nothing better to do than that.
   */
  lead(world: World, player: PlayerShip, target: Entity, dt: number, out: Vector3): boolean {
    const field = target instanceof Ace ? fieldOf(world) : null;
    const well = field && nearestWell(field, player.position);
    if (!field || !well) return false;
    const gap = Vector3.Distance(target.position, player.position);
    const isCaught = field.paceAt(target.position) < EASY_PACE;
    if (isCaught && gap < 900) {
      this.spent = Math.max(0, this.spent - dt * 2);
      return false;
    }
    this.spent += dt;
    if (this.spent > PATIENCE + REST) this.spent = 0;
    if (this.spent > PATIENCE) return false;
    orbitToRef(well, player.position, player.velocity, out);
    return true;
  }

  /** A small ship in slow time: it can neither roll out of the way nor run. */
  isCaught(world: World, target: Entity): boolean {
    return target.boundingRadius < 30 && world.paceAt(target.position) < EASY_PACE;
  }

  /** Still carried along by the speed that a well has lent. */
  isFlung(world: World): boolean {
    return (fieldOf(world)?.sling ?? 0) > 0.2;
  }

  /** Bends the course round every core on the way. True where only full thrust helps. */
  steerClear(world: World, player: PlayerShip, wanted: Vector3): boolean {
    const field = fieldOf(world);
    if (!field) return false;
    const well = field.nearest(player.position);
    const isFalling =
      well !== null &&
      field.pullAtToRef(player.position, away).length() > 38 &&
      Vector3.Dot(away, player.velocity) > 0 &&
      Vector3.Distance(player.position, well.position) < well.core * 3.2;
    for (const well of field.wells) {
      player.position.subtractToRef(well.position, away);
      const distance = Math.max(away.length(), 1);
      const margin = well.core * 1.25 + 40;
      const isHeadedIn = Vector3.Dot(away, player.velocity) < 0;
      if (distance > margin * (isHeadedIn ? 1.9 : 1.2)) continue;
      const urgency = clamp((margin * 2 - distance) / margin, 0.2, 1.6);
      wanted.normalize().addInPlace(away.scaleInPlace((urgency * 1.5) / distance));
    }
    return isFalling;
  }
}

function nearestWell(field: GravityField, place: Vector3): Well | null {
  let best: Well | null = null;
  let nearest = RANGE;
  for (const well of field.wells) {
    if (well.slowest > 0.6 || well.openness < 0.7) continue;
    const distance = Vector3.Distance(well.position, place);
    if (distance >= nearest) continue;
    nearest = distance;
    best = well;
  }
  return best;
}

/** Round the well on a circle well clear of its core, the way the ship is flying already. */
function orbitToRef(well: Well, place: Vector3, velocity: Vector3, out: Vector3): void {
  place.subtractToRef(well.position, away);
  const distance = Math.max(away.length(), 1);
  away.scaleInPlace(1 / distance);
  velocity.addToRef(away.scaleToRef(-Vector3.Dot(velocity, away), out), out);
  if (out.lengthSquared() < 100) Vector3.CrossToRef(away, Vector3.UpReadOnly, out);
  if (out.lengthSquared() < 1e-4) out.set(1, 0, 0);
  const radius = well.core * 2.6 + 20;
  out.normalize().addInPlace(away.scaleInPlace(clamp((radius - distance) / 160, -1.6, 1)));
}

const away = new Vector3();
