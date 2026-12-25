import type { Text } from '@/contracts/text';

import type { AbilityId } from './abilities';
import { BASE_FLIGHT_STATS } from './FlightModel';
import type { FlightStats } from './FlightModel';
import { BASE_LOADOUT } from './PlayerShip';
import type { PlayerLoadout } from './PlayerShip';
import { PLAYER_WEAPONS } from './weapons';
import type { WeaponDef } from './weapons';

export const HULLS = ['interceptor', 'gunship', 'vanguard'] as const;
export type HullId = (typeof HULLS)[number];

export const PRIMARY_IDS = [
  'pulseCannon',
  'gatlingRail',
  'plasmaScatter',
  'beamLaser',
  'riftLance',
] as const;
export type PrimaryId = (typeof PRIMARY_IDS)[number];

export const SECONDARY_IDS = [
  'homingMissile',
  'rocketSwarm',
  'gravityMine',
  'heavyTorpedo',
] as const;
export type SecondaryId = (typeof SECONDARY_IDS)[number];

export const AMMO_IDS = ['standard', 'thermal', 'piercing', 'arc', 'ion'] as const;
export type AmmoId = (typeof AMMO_IDS)[number];

/** Parts of the ship that can be improved. Each has five levels, starting at 1. */
export const UPGRADE_IDS = ['engine', 'wings', 'hull', 'cockpit', 'reactor'] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];

export const MAX_LEVEL = 5;

/** Everything the player owns and has equipped. Part of the save file. */
export interface Hangar {
  scrap: number;
  cores: number;
  hull: HullId;
  primary: PrimaryId;
  secondary: SecondaryId;
  ammo: AmmoId;
  abilities: AbilityId[];
  upgrades: Record<UpgradeId, number>;
  /** Ids of the hulls, weapons, ammunition, abilities, paints and neon colours that were bought. */
  owned: string[];
  paint: string;
  neon: string;
}

export function createHangar(): Hangar {
  return {
    scrap: 0,
    cores: 0,
    hull: 'interceptor',
    primary: 'pulseCannon',
    secondary: 'homingMissile',
    ammo: 'standard',
    abilities: ['emp'],
    upgrades: { engine: 1, wings: 1, hull: 1, cockpit: 1, reactor: 1 },
    owned: ['interceptor', 'pulseCannon', 'homingMissile', 'standard', 'emp', 'ceramic', 'ice'],
    paint: 'ceramic',
    neon: 'ice',
  };
}

/** What finishing a chapter's boss adds to the workshop. */
export const CHAPTER_UNLOCKS: Readonly<Record<number, readonly string[]>> = {
  1: ['gatlingRail', 'shieldBurst'],
  2: ['rocketSwarm', 'decoy'],
  3: ['plasmaScatter', 'thermal'],
  4: ['gunship', 'gravityMine'],
  5: ['beamLaser', 'piercing'],
  6: ['heavyTorpedo', 'escortDrone'],
  7: ['vanguard', 'arc'],
  8: ['riftLance', 'ion'],
  9: ['overdrive'],
  10: [],
};

/**
 * Chapters to finish before a part can be raised to a level. Each level opens before a player
 * has the money for all five parts, so there is always something to save for. Level 5 waits for
 * chapter 9: something to look forward to until the end.
 */
export const LEVEL_OPENS_AFTER: Readonly<Record<number, number>> = { 2: 0, 3: 1, 4: 3, 5: 9 };

/** Highest level the workshop builds after that many chapters. */
export function levelCap(chaptersFinished: number): number {
  let cap = 1;
  for (const [level, chapters] of Object.entries(LEVEL_OPENS_AFTER)) {
    if (chaptersFinished >= chapters) cap = Math.max(cap, Number(level));
  }
  return cap;
}

export interface Price {
  scrap: number;
  cores: number;
}

/** Price of raising a ship part from `level` to the next one. */
export function upgradePrice(level: number): Price {
  const scrap = [0, 100, 320, 640, 1100][level] ?? Infinity;
  return { scrap, cores: level >= 3 ? level - 2 : 0 };
}

/** Pays for the next level of a ship part if possible. Returns whether it was bought. */
export function buyUpgrade(hangar: Hangar, id: UpgradeId, cap: number): boolean {
  const level = hangar.upgrades[id];
  if (level >= Math.min(cap, MAX_LEVEL) || !pay(hangar, upgradePrice(level))) return false;
  hangar.upgrades[id] = level + 1;
  return true;
}

/** Takes the price from the hangar. Returns false, and takes nothing, when it is too much. */
export function pay(hangar: Hangar, price: Price): boolean {
  if (hangar.scrap < price.scrap || hangar.cores < price.cores) return false;
  hangar.scrap -= price.scrap;
  hangar.cores -= price.cores;
  return true;
}

interface HullDef {
  name: Text;
  speed: number;
  turn: number;
  toughness: number;
  damage: number;
  shield: number;
  ammo: number;
}

export const HULL_DEFS: Readonly<Record<HullId, HullDef>> = {
  interceptor: {
    name: { vi: 'Interceptor', en: 'Interceptor' },
    speed: 1,
    turn: 1,
    toughness: 1,
    damage: 1,
    shield: 1,
    ammo: 1,
  },
  gunship: {
    name: { vi: 'Gunship', en: 'Gunship' },
    speed: 0.9,
    turn: 0.88,
    toughness: 1.15,
    damage: 1.2,
    shield: 0.9,
    ammo: 1.6,
  },
  vanguard: {
    name: { vi: 'Vanguard', en: 'Vanguard' },
    speed: 0.94,
    turn: 0.88,
    toughness: 1.5,
    damage: 0.95,
    shield: 1.5,
    ammo: 1,
  },
};

/** Turns the hangar into the numbers a mission starts with. */
export function buildLoadout(hangar: Hangar, aimAssist: number): PlayerLoadout {
  const hull = HULL_DEFS[hangar.hull];
  const { upgrades } = hangar;
  const step = (id: UpgradeId, perLevel: number): number => 1 + perLevel * (upgrades[id] - 1);

  const flight: FlightStats = {
    ...BASE_FLIGHT_STATS,
    maxSpeed: BASE_FLIGHT_STATS.maxSpeed * hull.speed * step('engine', 0.07),
    boostSpeed: BASE_FLIGHT_STATS.boostSpeed * hull.speed * step('engine', 0.06),
    boostBurn: BASE_FLIGHT_STATS.boostBurn / step('engine', 0.12),
    turnRate: BASE_FLIGHT_STATS.turnRate * hull.turn * step('wings', 0.06),
    strafeSpeed: BASE_FLIGHT_STATS.strafeSpeed * step('wings', 0.1),
    dodgeCooldown: BASE_FLIGHT_STATS.dodgeCooldown / step('wings', 0.09),
  };

  // A stronger reactor feeds the guns too: about 16% per level, 81% more at level 5.
  const power = hull.damage * 1.16 ** (upgrades.reactor - 1);
  const primaryBase: WeaponDef = PLAYER_WEAPONS[hangar.primary];
  const secondaryBase: WeaponDef = PLAYER_WEAPONS[hangar.secondary];
  const shield = BASE_LOADOUT.shield;
  return {
    flight,
    parts: BASE_LOADOUT.parts.map((part) => ({
      ...part,
      toughness: part.toughness * hull.toughness * step('hull', 0.16),
    })),
    shield: {
      capacity: shield.capacity * hull.shield * step('reactor', 0.2),
      rechargeDelay: shield.rechargeDelay / step('reactor', 0.1),
      rechargePerSecond: shield.rechargePerSecond * step('reactor', 0.15),
    },
    primary: {
      ...primaryBase,
      damage: primaryBase.damage * power,
      heat: primaryBase.heat / step('reactor', 0.08),
      ammo: hangar.ammo,
    },
    secondary: {
      ...secondaryBase,
      damage: secondaryBase.damage * power,
    },
    secondaryAmmo: Math.round((secondaryBase.magazine ?? 12) * hull.ammo),
    repairKits: 2 + (upgrades.hull >= 3 ? 1 : 0) + (upgrades.hull >= 5 ? 1 : 0),
    abilities: hangar.abilities.slice(0, 2),
    lockSeconds: 1 / step('cockpit', 0.2),
    aimAssist: aimAssist * step('cockpit', 0.12),
  };
}
