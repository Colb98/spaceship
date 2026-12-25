import type { DamageKind } from '@/contracts/surfaces';

/** One kind of gun or launcher. The view picks the projectile look from `id`. */
export interface WeaponDef {
  id: string;
  damageKind: DamageKind;
  damage: number;
  /** Seconds between shots. */
  interval: number;
  /** Metres per second, added to the speed of the shooter. */
  speed: number;
  /** Seconds before the projectile fades. Range is about `speed * life`. */
  life: number;
  /** Collision radius of the projectile. Generous radii make aiming forgiving. */
  radius: number;
  /** Random cone half angle, radians. */
  spread: number;
  pellets: number;
  /** Heat per shot; at 1 the weapon locks until it has cooled down. */
  heat: number;
  /** 0 for a direct hit only. */
  blastRadius: number;
  /** Turn rate towards the target in radians per second, 0 for unguided. */
  homing: number;
  /** Shots carried into a mission, for launchers. */
  magazine?: number;
  /** Special ammunition loaded into the gun, see `ammo.ts`. */
  ammo?: string;
  /** Slows down and waits for something to come near, for mines. Metres. */
  trigger?: number;
  /** Pulls enemies towards the shot, for the gravity mine. Metres. */
  pull?: number;
  /** Goes on through ships it has hit. Walls and very large hulls stop it all the same. */
  isPiercing?: boolean;
  /** Share by which the damage grows while the gun runs hot: the longer it fires, the stronger. */
  ramp?: number;
}

/** Weapons of the player at upgrade level 1. Damage is per barrel; both wing guns fire together. */
export const PLAYER_WEAPONS = {
  pulseCannon: {
    id: 'pulseCannon',
    damageKind: 'plasma',
    damage: 6,
    interval: 0.115,
    speed: 1150,
    life: 1.15,
    radius: 1.1,
    spread: 0.0025,
    pellets: 1,
    heat: 0.026,
    blastRadius: 0,
    homing: 0,
  },
  gatlingRail: {
    id: 'gatlingRail',
    damageKind: 'kinetic',
    damage: 3.3,
    interval: 0.05,
    speed: 1500,
    life: 0.85,
    radius: 0.9,
    spread: 0.006,
    pellets: 1,
    heat: 0.0125,
    blastRadius: 0,
    homing: 0,
  },
  plasmaScatter: {
    id: 'plasmaScatter',
    damageKind: 'plasma',
    damage: 7,
    interval: 0.52,
    speed: 820,
    life: 0.6,
    radius: 1.6,
    spread: 0.042,
    pellets: 6,
    heat: 0.11,
    blastRadius: 0,
    homing: 0,
  },
  riftLance: {
    id: 'riftLance',
    damageKind: 'rift',
    damage: 58,
    interval: 0.95,
    speed: 3200,
    life: 0.6,
    radius: 1.8,
    spread: 0,
    pellets: 1,
    heat: 0.24,
    blastRadius: 0,
    homing: 0,
    isPiercing: true,
  },
  homingMissile: {
    id: 'homingMissile',
    damageKind: 'explosive',
    damage: 62,
    interval: 0.9,
    speed: 420,
    life: 5,
    radius: 1.4,
    spread: 0.02,
    pellets: 1,
    heat: 0,
    blastRadius: 16,
    homing: 2.6,
    magazine: 12,
  },
  beamLaser: {
    id: 'beamLaser',
    damageKind: 'laser',
    damage: 1.8,
    interval: 1 / 30,
    speed: 9000,
    life: 0.12,
    radius: 1.2,
    spread: 0,
    pellets: 1,
    heat: 0.0085,
    blastRadius: 0,
    homing: 0,
    ramp: 0.5,
  },
  rocketSwarm: {
    id: 'rocketSwarm',
    damageKind: 'explosive',
    damage: 24,
    interval: 0.7,
    speed: 460,
    life: 2.6,
    radius: 1.3,
    spread: 0.09,
    pellets: 6,
    heat: 0,
    blastRadius: 12,
    homing: 1.5,
    magazine: 14,
  },
  gravityMine: {
    id: 'gravityMine',
    damageKind: 'rift',
    damage: 150,
    interval: 1.1,
    speed: 120,
    life: 7,
    radius: 2.5,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 90,
    homing: 0,
    magazine: 6,
    trigger: 34,
    pull: 240,
  },
  heavyTorpedo: {
    id: 'heavyTorpedo',
    damageKind: 'explosive',
    damage: 420,
    interval: 1.6,
    speed: 260,
    life: 7,
    radius: 2.4,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 55,
    homing: 0.8,
    magazine: 5,
  },
} as const satisfies Record<string, WeaponDef>;

/**
 * Weapons of the aliens. No single shot may lower an intact ship part by a state: anything
 * that strong has to be a telegraphed attack.
 */
export const ALIEN_WEAPONS = {
  alienBolt: {
    id: 'alienBolt',
    damageKind: 'plasma',
    damage: 7,
    interval: 0.16,
    speed: 520,
    life: 2,
    radius: 0.8,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 0,
    homing: 0,
  },
  alienNeedle: {
    id: 'alienNeedle',
    damageKind: 'plasma',
    damage: 9,
    interval: 0.1,
    speed: 680,
    life: 1.7,
    radius: 0.7,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 0,
    homing: 0,
  },
  alienFlak: {
    id: 'alienFlak',
    damageKind: 'plasma',
    damage: 13,
    interval: 0.5,
    speed: 360,
    life: 3.2,
    radius: 1.6,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 9,
    homing: 0,
  },
  alienMissile: {
    id: 'alienMissile',
    damageKind: 'explosive',
    damage: 17,
    interval: 0.4,
    speed: 235,
    life: 7,
    radius: 1.4,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 10,
    homing: 1.15,
  },
  spore: {
    id: 'spore',
    damageKind: 'corrosive',
    damage: 6,
    interval: 0.3,
    speed: 150,
    life: 6,
    radius: 2.2,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 14,
    homing: 0.5,
  },
  stormBolt: {
    id: 'stormBolt',
    damageKind: 'electric',
    damage: 10,
    interval: 0.4,
    speed: 460,
    life: 2.4,
    radius: 1.2,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 0,
    homing: 0,
  },
  crystalShard: {
    id: 'crystalShard',
    damageKind: 'kinetic',
    damage: 8,
    interval: 0.1,
    speed: 560,
    life: 2,
    radius: 0.9,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 0,
    homing: 0,
  },
  iceSpine: {
    id: 'iceSpine',
    damageKind: 'kinetic',
    damage: 10,
    interval: 0.12,
    speed: 430,
    life: 2.2,
    radius: 1.3,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 0,
    homing: 0,
  },
  riftBolt: {
    id: 'riftBolt',
    damageKind: 'rift',
    damage: 11,
    interval: 0.2,
    speed: 600,
    life: 2,
    radius: 1.1,
    spread: 0,
    pellets: 1,
    heat: 0,
    blastRadius: 0,
    homing: 0,
  },
} as const satisfies Record<string, WeaponDef>;
