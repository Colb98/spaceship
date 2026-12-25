import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Contact, sweepShapes } from './collision';
import type { Entity } from './Entity';
import type { World } from './World';

/** Rocks smaller than this give no cover from the sun. */
export const MIN_COVER_RADIUS = 45;
/** The disc of the sun is wide, so a shadow narrows by this much per metre behind its rock. */
const TAPER = 0.06;
/** Metres towards the sun within which something can throw its shadow on a ship. */
const REACH = 3000;
const PROBE_STEP = 240;
/** Ships and stations at least this large give cover as well. */
const MIN_HULL_RADIUS = 60;

/** A place in the shadow of a rock where a ship can wait. */
export interface Shelter {
  position: Vector3;
  /** Radius of the shadow at that place. */
  radius: number;
}

/** Unit vector from the mission area to the star that lights it. */
export function directionToSun(world: World): Vector3 {
  const star = world.bodies.find(({ id }) => id === 'star');
  return star ? star.position.normalizeToNew() : new Vector3(0, 1, 0);
}

/** Whether something large stands between the point and the sun. `self` throws no shadow. */
export function isShaded(world: World, point: Vector3, sun: Vector3, self?: Entity): boolean {
  for (const body of world.bodies) {
    if (body.id.startsWith('star')) continue;
    if (covers(body.position, body.radius, point, sun, Infinity, 0)) return true;
  }
  for (let along = 0; along <= REACH; along += PROBE_STEP) {
    sun.scaleToRef(along, probe).addInPlace(point);
    for (const rock of world.obstacles.near(probe, PROBE_STEP / 2)) {
      if (rock.radius < MIN_COVER_RADIUS) continue;
      if (covers(rock.position, rock.radius, point, sun, REACH, TAPER)) return true;
    }
  }
  sun.scaleToRef(REACH / 2, probe).addInPlace(point);
  for (const entity of world.entities) {
    if (entity === self || !entity.isAlive || entity.boundingRadius < MIN_HULL_RADIUS) continue;
    if (sweepShapes(point, probe, 0, entity.shapes, entity, contact)) return true;
  }
  return false;
}

/** The nearest rock shadow, or null when there is none within `range`. */
export function nearestShelter(
  world: World,
  from: Vector3,
  sun: Vector3,
  range = 2200,
): Shelter | null {
  let best: Shelter | null = null;
  let nearest = range;
  // A copy: `isBlocked` asks the field again, and that reuses the array.
  for (const rock of [...world.obstacles.near(from, range)]) {
    if (rock.radius < MIN_COVER_RADIUS) continue;
    // Close behind the rock the shadow is widest, but nobody wants to scrape along it.
    const gap = rock.radius + 90;
    sun.scaleToRef(-gap, place).addInPlace(rock.position);
    const distance = Vector3.Distance(place, from);
    // Larger shadows are worth a small detour.
    const score = distance - rock.radius;
    if (score >= nearest || isBlocked(world, place, rock.id)) continue;
    nearest = score;
    best = { position: place.clone(), radius: rock.radius - gap * TAPER };
  }
  return best;
}

function isBlocked(world: World, point: Vector3, exceptId: number): boolean {
  return world.obstacles
    .near(point, 25)
    .some(
      (rock) => rock.id !== exceptId && Vector3.Distance(rock.position, point) < rock.radius + 25,
    );
}

function covers(
  center: Vector3,
  radius: number,
  point: Vector3,
  sun: Vector3,
  reach: number,
  taper: number,
): boolean {
  center.subtractToRef(point, offset);
  const along = Vector3.Dot(offset, sun);
  if (along <= 0 || along > reach + radius) return false;
  const across = offset.lengthSquared() - along * along;
  const shadow = radius - along * taper;
  return shadow > 0 && across < shadow * shadow;
}

const probe = new Vector3();
const offset = new Vector3();
const place = new Vector3();
const contact = new Contact();
