import type { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PartState } from './parts';
import type { DamageKind, Faction, SurfaceKind } from './surfaces';
import type { Telegraph } from './telegraph';

/** Things that float in space to be collected. */
export type PickupKind = 'scrap' | 'core' | 'repairKit' | 'ammo';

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
    /** Armour stopped the shot: show a ricochet, not a wound. */
    isDeflected?: boolean;
    /** Part of the target that was hit, and who did it. Left out for rocks and domes. */
    part?: string;
    sourceId?: number;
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
  /** Sustained beam from a point to a point, alive for `seconds`. Drawn by the presentation. */
  beamFired: {
    ownerId: number;
    damage: DamageKind;
    origin: Vector3;
    end: Vector3;
    radius: number;
    seconds: number;
  };
  /** Energy blast without a wreck: bombs, mines, telegraphed spheres. */
  blast: { position: Vector3; radius: number; damage: DamageKind };
  pickupDropped: { pickupId: number };
  pickupCollected: { pickupId: number; kind: PickupKind; amount: number; position: Vector3 };
  abilityUsed: { entityId: number; ability: string; position: Vector3 };
  docked: { stationId: number; service: 'fuel' | 'repair' };
  undocked: { stationId: number };
  /** Boss entered a new phase, from 1. */
  phaseChanged: { entityId: number; phase: number };
  /** A pair of openings appears or goes away; `world.portals` holds the pair itself. */
  portalOpened: { portalId: number };
  portalClosed: { portalId: number };
  /**
   * A ship went in at `from` and came out at `to`, all in one step. Everything that trails
   * behind it (camera lag, engine trail) has to be turned by `turn` or cut.
   */
  portalPassed: {
    entityId: number;
    portalId: number;
    from: Vector3;
    to: Vector3;
    turn: Quaternion;
  };
  /** The same for a shot. `direction` is its course after it came out. */
  shotWarped: {
    portalId: number;
    faction: Faction;
    from: Vector3;
    to: Vector3;
    direction: Vector3;
  };
  /** The pull of the place will turn. It eases over within `seconds`, starting at `startsAt`. */
  gravityTurning: {
    direction: Vector3;
    /** Metres per second squared; a ship at full throttle still gets away from 85. */
    strength: number;
    startsAt: number;
    seconds: number;
    /** Point that everything will fall to, or null when it falls along `direction`. */
    well: Vector3 | null;
  };
  entitySpawned: { entityId: number };
  entityRemoved: { entityId: number };
  playerDestroyed: { position: Vector3; velocity: Vector3 };
}
