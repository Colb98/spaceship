import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PartState } from './parts';
import type { DamageKind, Faction, SurfaceKind } from './surfaces';
import type { Telegraph } from './telegraph';

/**
 * Everything the simulation tells the presentation. Vectors are owned by the event: they are
 * safe to keep, and must not be written to.
 */
export interface GameEvents {
  shotFired: {
    shooterId: number;
    faction: Faction;
    weapon: string;
    position: Vector3;
    direction: Vector3;
  };
  hit: {
    targetId: number;
    faction: Faction;
    surface: SurfaceKind;
    damage: DamageKind;
    position: Vector3;
    normal: Vector3;
    /** Travel direction of what hit, unit length. */
    direction: Vector3;
    /** 0 = a graze, 1 = the heaviest hits in the game. */
    severity: number;
  };
  explosion: {
    entityId: number;
    position: Vector3;
    velocity: Vector3;
    /** Radius of the destroyed object in metres. */
    size: number;
    surface: SurfaceKind;
  };
  partChanged: {
    entityId: number;
    /** A ShipPartId for player ships, a zone name for enemies and bosses. */
    part: string;
    previous: PartState;
    state: PartState;
    position: Vector3;
  };
  shieldChanged: { entityId: number; isUp: boolean; position: Vector3 };
  collision: {
    entityId: number;
    surface: SurfaceKind;
    position: Vector3;
    normal: Vector3;
    /** Closing speed along the normal, metres per second. */
    impactSpeed: number;
    /** True while sliding along a surface rather than crashing into it. */
    isGraze: boolean;
  };
  telegraphStarted: { telegraph: Telegraph };
  telegraphEnded: { telegraph: Telegraph; wasCancelled: boolean };
  dodged: { entityId: number; direction: Vector3 };
  boostChanged: { entityId: number; isOn: boolean };
  weaponOverheated: { entityId: number };
  /** A rock, ice block or wreck broke apart. `variant` and `radius` describe its look. */
  obstacleDestroyed: {
    obstacleId: number;
    position: Vector3;
    radius: number;
    surface: SurfaceKind;
    variant: number;
  };
  entitySpawned: { entityId: number };
  entityRemoved: { entityId: number };
  playerDestroyed: { position: Vector3; velocity: Vector3 };
}
